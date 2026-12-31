import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, reactive } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { Bundle, CuttingPlan } from '/@/api/business/cutting/plan/plan-model';
import { canPrintTickets, printable, ticketPreview } from '../components/ticket-labels';
import TicketLabels from '../components/ticket-labels.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), print: vi.fn(), warn: vi.fn(), session: vi.fn(), user: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get, putRequest: vi.fn(), postRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: api.session }));
vi.mock('/@/components/business/print/qr-labels', () => ({ printQrLabels: api.print }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: api.user }));
vi.mock('ant-design-vue', () => ({ QRCode: container('qr'), message: { warning: api.warn } }));

const denied = reactive(new Set<string>());
const user = reactive({
  permissionsReady: true,
  permissionRefreshing: false,
  permissionVersion: '1',
  loginStamp: 'first',
  denied,
  hasPermission: (key: string) => !denied.has(key),
  canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
  canEditField: () => false,
});

function example(total = 2) {
  const tickets: Bundle[] = Array.from({ length: total }, (_, index) => ({
    id: '9007199254741' + String(index).padStart(3, '0'),
    ticketNo: '000T' + index,
    ticketQty: 8 + index,
    seq: index + 1,
    ticketStatus: index ? 'SCANNED' : 'READY',
    reason: '未授权的旧异常说明',
  }));
  const plan: CuttingPlan = {
    id: '9007199254740997', version: 4, status: 'APPROVED', mpsNumber: 'MPS01', number: 'CUT01',
    itemCode: 'STYLE01', color: '青色', sizeName: 'XL', tickets,
  };
  const ids = tickets.map((row) => row.id);
  const load = (_url: string, query: { ticketIds: string[] }) => ({
    data: { ...plan, tickets: query.ticketIds.map((id) => ({ ...tickets.find((row) => row.id === id) })) },
  });
  api.get.mockImplementation(load);
  return { plan, tickets, ids, load };
}

let unmount: (() => void) | undefined;
beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(user, { permissionsReady: true, permissionRefreshing: false, permissionVersion: '1', loginStamp: 'first' });
  user.denied.clear();
  api.session.mockReturnValue(true);
  api.user.mockReturnValue(user);
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
});

describe('裁剪工票的打印资料', () => {
  it.each([
    'cutting:plan:print', 'cutting:plan:query', 'mps:order:query', 'order:productionorder:query', 'product:item:query',
    'cuttingPlan.status', 'cuttingPlan.mpsLineId', 'cuttingPlan.tickets', 'cuttingPlan.ticketNo', 'cuttingPlan.ticketQty',
    'cuttingPlan.ticketStatus', 'mpsOrder.number', 'mpsOrder.status', 'mpsOrder.productionLineId', 'mpsOrder.productionId', 'mpsOrder.quantity',
    'mpsOrder.lines', 'productionOrder.orderNo', 'productionOrder.status', 'productionOrder.adjustmentStatus', 'productionOrder.lines',
    'productionOrderLine.itemId', 'productionOrderLine.quantity', 'productItem.code',
  ])('缺少 %s 不读打印数据', async (permission) => {
    const { plan, ids } = example();
    user.denied.add(permission);
    expect(canPrintTickets(user)).toBe(false);
    expect(await ticketPreview(user, plan, ids, api.session)).toEqual([]);
    expect(api.get).not.toHaveBeenCalled();
  });

  it('旧角色未获得款类查询权时拒绝，单款类由服务端按实际来源过滤', () => {
    user.denied.add('product:item:queryFormalItem');
    expect(canPrintTickets(user)).toBe(true);
    user.denied.add('product:item:queryDesignItem');
    expect(canPrintTickets(user)).toBe(false);
    user.denied.clear();
    user.permissionsReady = false;
    expect(canPrintTickets(user)).toBe(false);
  });

  it('按表头顺序和原号读取，无权的列不装入标签，已扫码可按原号补打', async () => {
    const { plan, ids } = example();
    for (const key of ['cuttingPlan.seq', 'cuttingPlan.number', 'productionOrderLine.itemCode', 'productItem.colors']) user.denied.add(key);
    const selected = [...ids].reverse();
    const result = await ticketPreview(user, plan, selected, api.session);
    expect(api.get).toHaveBeenCalledWith('/admin/cutting/plan/' + plan.id + '/ticket-labels',
      { version: 4, ticketIds: selected }, { headers: { 'Cache-Control': 'no-cache' } });
    expect(result).toEqual([
      { id: ids[1], label: { code: '000T1', order: 'MPS01', item: 'XL', quantity: '9 件 · 已扫码' } },
      { id: ids[0], label: { code: '000T0', order: 'MPS01', item: 'XL', quantity: '8 件 · 待扫码' } },
    ]);
  });

  it.each([{ ticketStatus: 'VOID' }, { ticketStatus: 'EXCEPTION' }, { ticketStatus: 'OTHER' }, { id: '9223372036854775808' },
    { ticketNo: ' ' }, { ticketNo: ' T' }, { ticketNo: '1234567890123456789' }, { ticketQty: 0 }, { ticketQty: 1.5 }])(
    '无效工票 %j 不能进入选票或打印', async (patch) => {
      const { plan, ids, tickets } = example();
      Object.assign(tickets[0], patch);
      expect(printable(tickets[0])).toBe(false);
      expect(await ticketPreview(user, plan, ids, api.session)).toEqual([]);
      expect(api.get).not.toHaveBeenCalled();
    });

  it('无选择、重复选择、无关票和撤审的旧计划均不发起请求', async () => {
    const { plan, ids } = example();
    for (const selected of [[], [ids[0], ids[0]], [ids[0], '999']]) {
      expect(await ticketPreview(user, plan, selected, api.session)).toEqual([]);
    }
    plan.status = 'DRAFT';
    expect(await ticketPreview(user, plan, ids, api.session)).toEqual([]);
    expect(api.get).not.toHaveBeenCalled();
  });

  it('拒绝范围外缺行、跨计划、旧版本、状态和行内容变化，不能跳过任一张', async () => {
    const { plan, ids, tickets } = example();
    for (const change of [{ id: '9' }, { version: 5 }, { status: 'DRAFT' }, { mpsNumber: '' }, { tickets: tickets.slice(1) },
      { tickets: [...tickets].reverse() }, { tickets: [tickets[0], { ...tickets[1], ticketNo: 'NEW' }] },
      { tickets: [tickets[0], { ...tickets[1], ticketQty: 4 }] }, { tickets: [tickets[0], { ...tickets[1], ticketStatus: 'READY' }] }]) {
      api.get.mockResolvedValueOnce({ data: { ...plan, ...change } });
      expect(await ticketPreview(user, plan, ids, api.session)).toEqual([]);
    }
  });

  it('超过 100 张按序分批读取，不能混入相同票号或少返回的无权工票', async () => {
    const { plan, ids, tickets, load } = example(101);
    const all = await ticketPreview(user, plan, ids, api.session);
    expect(all.map((card) => card.id)).toEqual(ids);
    expect(api.get.mock.calls.map((call) => call[1].ticketIds.length)).toEqual([100, 1]);
    tickets[100].ticketNo = tickets[0].ticketNo;
    expect(await ticketPreview(user, plan, ids, api.session)).toEqual([]);
    api.get.mockImplementationOnce(load).mockResolvedValueOnce({ data: { ...plan, tickets: [] } });
    expect(await ticketPreview(user, plan, ids, api.session)).toEqual([]);
  });
});

async function mountPreview(total = 2) {
  const fixture = example(total);
  const props = reactive({ plan: fixture.plan, ids: fixture.ids, selected: true, blocked: false, filtered: false, skipped: 2 });
  const app = renderer.createApp({ render: () => h(TicketLabels, { ...props }) });
  for (const tag of ['a-modal', 'a-button']) app.component(tag, container(tag));
  const root = node('root');
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  const open = () => click(root, '打印勾选工票（' + props.ids.length + '）');
  return { ...fixture, props, root, open };
}

describe('裁剪工票本地预览', () => {
  it('仅预览不触发打印，确认后再读取一次，原二维码和标签按同一顺序传入隔离窗口', async () => {
    const { root, open } = await mountPreview();
    await open();
    expect(api.print).not.toHaveBeenCalled();
    expect(content(root)).toContain('已排除 2 张');
    expect(content(root)).not.toContain('未授权的旧异常说明');
    expect(all(root).filter((child) => child.type === 'qr').map((child) => child.props.value)).toEqual(['000T0', '000T1']);
    await click(root, '打印工票');
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(api.print).toHaveBeenCalledTimes(1);
    expect(api.print.mock.calls[0][0]).toEqual([
      { code: '000T0', order: 'MPS01 · CUT01', item: 'STYLE01 · 青色 · XL', quantity: '第 1 扎 · 8 件 · 待扫码' },
      { code: '000T1', order: 'MPS01 · CUT01', item: 'STYLE01 · 青色 · XL', quantity: '第 2 扎 · 9 件 · 已扫码' },
    ]);
    await click(root, '取消');
    expect(content(root)).not.toContain('000T0');
  });

  it('无勾选时明确区分筛选结果和全部有效票，切换选票即清预览', async () => {
    const { root, props } = await mountPreview();
    props.selected = false;
    props.filtered = true;
    await settle();
    await click(root, '打印筛选结果（2）');
    props.ids = props.ids.slice(1);
    await settle();
    expect(content(root)).not.toContain('000T0');
    props.filtered = false;
    await settle();
    expect(content(root)).toContain('打印全部有效工票（1）');
    props.blocked = true;
    await settle();
    expect(all(root).some((child) => child.props.disabled)).toBe(true);
    expect(api.print).not.toHaveBeenCalled();
  });

  it.each(['撤审', '撤审后再审版本变化', '标签变更', '失去权限', '服务失败'])('预览后%s，重新核对后整批停止并清空', async (reason) => {
    const { plan, root, open } = await mountPreview();
    await open();
    if (reason === '撤审') api.get.mockResolvedValueOnce({ data: { ...plan, status: 'DRAFT' } });
    if (reason === '撤审后再审版本变化') api.get.mockResolvedValueOnce({ data: { ...plan, version: 6 } });
    if (reason === '标签变更') api.get.mockResolvedValueOnce({ data: { ...plan, color: '新色' } });
    if (reason === '失去权限') api.get.mockResolvedValueOnce({ data: { ...plan, tickets: plan.tickets?.slice(1) } });
    if (reason === '服务失败') api.get.mockRejectedValueOnce(new Error('拒绝'));
    await click(root, '打印工票');
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(api.print).not.toHaveBeenCalled();
    expect(api.warn).toHaveBeenCalledTimes(1);
    expect(content(root)).not.toContain('000T0');
  });

  it('第二批回读失败，不能将前 100 张送印', async () => {
    const { root, open, load } = await mountPreview(101);
    await open();
    expect(api.get).toHaveBeenCalledTimes(2);
    api.get.mockImplementationOnce(load).mockRejectedValueOnce(new Error('无权查看'));
    await click(root, '打印工票');
    expect(api.get).toHaveBeenCalledTimes(4);
    expect(api.print).not.toHaveBeenCalled();
    expect(content(root)).not.toContain('000T0');
  });

  it.each(['取消', '会话', '权限版本', '权限刷新', '可选字段', '查询权限', '撤审', '重新加载'])('确认等待期间发生%s，忽略迟到响应并消除原预览', async (reason) => {
    const { root, props, open, plan } = await mountPreview();
    await open();
    let done!: () => void;
    api.get.mockImplementationOnce(() => new Promise((resolve) => { done = () => resolve({ data: plan }); }));
    const request = click(root, '打印工票');
    await settle();
    if (reason === '取消') await click(root, '取消');
    if (reason === '会话') api.session.mockReturnValue(false);
    if (reason === '权限版本') user.permissionVersion = '2';
    if (reason === '权限刷新') user.permissionRefreshing = true;
    if (reason === '可选字段') user.denied.add('mpsOrder.color');
    if (reason === '查询权限') user.denied.add('cutting:plan:query');
    if (reason === '撤审') props.plan.status = 'DRAFT';
    if (reason === '重新加载') props.blocked = true;
    await settle();
    done();
    await request;
    expect(api.print).not.toHaveBeenCalled();
    expect(api.warn).not.toHaveBeenCalled();
    expect(content(root)).not.toContain('000T0');
  });
});

describe('标签打印页的隔离和回收', () => {
  const options = { frame: '裁剪工票打印窗口', title: '裁剪工票', missing: '二维码未就绪' };
  const labels = [{ code: '000T0', order: 'MPS01', item: '<b>只作文本</b>', quantity: '8 件' }];
  afterEach(() => { vi.unstubAllGlobals(); });

  function fakePage() {
    const output: { tag: string; textContent: string; append: ReturnType<typeof vi.fn> }[] = [];
    const page = {
      createElement(tag: string) {
        const el = { tag, textContent: '', append: vi.fn() };
        output.push(el);
        return el;
      },
      importNode: vi.fn(() => ({})),
      head: { append: vi.fn() },
      body: { append: vi.fn() },
    };
    const target = { addEventListener: vi.fn(), print: vi.fn() };
    const frame = { contentDocument: page, contentWindow: target, remove: vi.fn(), style: {}, isConnected: true };
    const create = vi.fn(() => frame);
    const timeout = vi.fn();
    vi.stubGlobal('document', { body: { append: vi.fn() }, createElement: create });
    vi.stubGlobal('window', { setTimeout: timeout });
    const svg = { nodeName: 'svg' };
    const preview = { querySelectorAll: () => [svg] } as unknown as HTMLElement;
    return { create, page, frame, target, output, svg, preview, timeout };
  }

  it('二维码数量不符时不创建打印页面', async () => {
    const { printQrLabels } = await vi.importActual<typeof import('/@/components/business/print/qr-labels')>('/@/components/business/print/qr-labels');
    const { create, preview } = fakePage();
    expect(() => printQrLabels([], preview, options)).toThrow(options.missing);
    expect(() => printQrLabels([...labels, ...labels], preview, options)).toThrow(options.missing);
    expect(create).not.toHaveBeenCalled();
  });

  it('独立页面只导入本地二维码与纯文本，结束后回收', async () => {
    const { printQrLabels } = await vi.importActual<typeof import('/@/components/business/print/qr-labels')>('/@/components/business/print/qr-labels');
    const { create, page, frame, output, target, svg, preview, timeout } = fakePage();
    printQrLabels(labels, preview, options);
    expect(create).toHaveBeenCalledWith('iframe');
    expect(frame).not.toHaveProperty('src');
    expect(page.importNode).toHaveBeenCalledWith(svg, true);
    expect(output.filter((el) => el.textContent && el.tag !== 'style').map((el) => el.textContent)).toEqual(Object.values(labels[0]));
    expect(output.some((el) => 'innerHTML' in el)).toBe(false);
    expect(target.print).toHaveBeenCalledTimes(1);
    expect(target.addEventListener).toHaveBeenCalledWith('afterprint', expect.any(Function), { once: true });
    expect(timeout).toHaveBeenCalledWith(expect.any(Function), 60000);
    target.addEventListener.mock.calls[0][1]();
    expect(frame.remove).toHaveBeenCalledTimes(1);
  });

  it('模拟打印窗口失败也立即移除隔离页', async () => {
    const { printQrLabels } = await vi.importActual<typeof import('/@/components/business/print/qr-labels')>('/@/components/business/print/qr-labels');
    const { target, preview, frame } = fakePage();
    target.print.mockImplementationOnce(() => { throw new Error('拒绝弹窗'); });
    expect(() => printQrLabels(labels, preview, options)).toThrow('拒绝弹窗');
    expect(frame.remove).toHaveBeenCalledTimes(1);
  });
});
