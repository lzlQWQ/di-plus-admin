import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import OrderForm from '../../../form.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), pick: vi.fn(), warning: vi.fn(), queue: vi.fn(), saved: vi.fn(), reset: vi.fn(), clean: vi.fn(), restore: vi.fn() }));
const opening = vi.hoisted(() => ({ choices: false, production: false, current: true, adjust: false, adding: false, readOnly: false }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get, postRequest: api.post, putRequest: api.put }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => opening.current, readSaveFailure: (e: { code?: number }) => e }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (p: string) =>
      opening.readOnly && p === 'order:fabricpurchase:update' ? false :
      (opening.adding && ['order:fabricpurchase:add', 'stock:warning:query', 'stock:warning:purchase'].includes(p)) ||
      (opening.adjust && p === 'material:pricing:adjust') ||
      (opening.production && ['order:productionorder:query', 'basic:country:query', 'basic:transport:query'].includes(p)) ||
      (opening.choices && ['basic:contractTitle:query', 'basic:covenant:query'].includes(p)) ||
      ['order:fabricpurchase:query', 'order:fabricpurchase:update', 'srm:selection:select', 'material:item:query', 'partner:supplier:query'].includes(
        p
      ),
    canEditField: () => true,
    canViewField: (r: string, k: string) =>
      r.startsWith('productionOrder') ? ['countryName', 'transportName'].includes(k) :
      (opening.adding && ['orderDate', 'deliveryDate', 'unitName', 'warehouse', 'colorCode'].includes(k)) ||
      (opening.adjust && ['unitRate', 'supplierQty', 'supplierPrice'].includes(k)) ||
      (opening.choices && ['covenantId', 'contractTitleId'].includes(k)) ||
      !r.startsWith('fabricPurchase') ||
      ['partyId', 'lines', 'itemId', 'itemCode', 'price', 'quantity', 'selectionConfirmed', 'selectionReason'].includes(k),
  }),
}));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({ getDictData: () => [] }) }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) },
  message: { success: vi.fn(), warning: api.warning, info: vi.fn() },
}));
vi.mock('/@/components/business/design/page-design', () => ({
  designKey: Symbol(),
  fieldIssue: () => undefined,
  provideDesign: () => ({
    fields: ref([]),
    schema: ref(),
    rights: ref({}),
    values: ref({}),
    patch: ref({}),
    reset: api.reset,
    writable: ref(false),
    initial: ref({}),
    opened: vi.fn(),
    actionConfig: vi.fn(),
    queue: api.queue,
  }),
}));
vi.mock('/@/components/business/design/row-columns', () => ({
  provideRowSheet: vi.fn(),
  useRowColumns: () => ({ columns: () => [], missing: vi.fn(), patch: vi.fn(), copy: vi.fn() }),
}));
vi.mock('/@/components/business/design/design-tools.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/archive-text.vue', () => ({ default: container('archive') }));
vi.mock('/@/components/business/order/components/archive-fill.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/order/components/requisition-picker.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/order/components/transfer-dialog.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/srm/supplier-picker.vue', () => ({
  default: defineComponent({
    setup(_, { expose, attrs }) {
      expose({ showModal: api.pick });
      return () => h('supplier', attrs);
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { expose, attrs, slots }) {
      expose({ resetChanges: api.clean, captureScroll: () => api.restore });
      return () => h('panel', attrs, attrs.open ? slots.default?.() : []);
    },
  }),
}));

let unmount: () => void;
afterEach(() => {
  unmount?.();
  opening.current = true;
  opening.choices = false;
  opening.production = false;
  opening.adjust = false;
  opening.adding = opening.readOnly = false;
  api.put.mockReset();
  vi.clearAllMocks();
  vi.useRealTimers();
});
const choice = {
  archiveId: '7',
  name: '乙',
  grade: 'C',
  warning: true,
  confirmed: true,
  stamp: 'all',
  lines: ['10', '12'].map((itemId, i) => ({ itemId, grade: i ? 'C' : 'A', state: 'FORMAL', categoryName: i ? '绒布' : '网纱', stamp: itemId })),
};
async function open(referenceOnly = false, options?: (url: string) => Promise<unknown>, kind: 'fabricPurchase' | 'productionOrder' = 'fabricPurchase', mode?: 'add' | 'copy' | 'warning') {
  vi.useFakeTimers();
  opening.choices = !!options;
  opening.production = kind === 'productionOrder';
  opening.adding = !!mode;
  const root = node('root');
  const lines = choice.lines.map(({ itemId }) => ({ id: itemId, itemId, itemCode: 'ML' + itemId, price: '8.1', quantity: '3' }));
  api.get.mockImplementation(async (url: string) => {
    if (options && url.startsWith('/admin/basic/')) return options(url);
    return { data: url.endsWith('/selection/status') ? !mode : { id: '90', version: 1, status: 'DRAFT', partyId: '7', partyName: '乙', lines } };
  });
  api.post.mockResolvedValue({ data: { enabled: true, candidates: [choice], conflicts: [] } });
  const app = renderer.createApp(OrderForm, { kind, referenceOnly, onSaved: api.saved });
  app.directive('privilege', {});
  for (const name of [
    'a-form',
    'a-form-item',
    'a-space',
    'a-tag',
    'a-checkbox',
    'a-select',
    'a-input',
    'a-button',
    'a-tabs',
    'a-tab-pane',
    'a-modal',
    'a-spin',
    'a-pagination',
    'a-radio-group',
    'a-radio-button',
    'a-input-number',
    'a-alert',
    'a-auto-complete',
    'a-date-picker',
    'a-textarea',
    'a-tooltip',
    'a-popover',
  ])
    app.component(name, container(name));
  const editor = app.mount(root) as unknown as {
    start: (row?: { id: string }, copy?: boolean) => Promise<void>;
    startWarning: (row: object) => Promise<void>;
    close(): void;
  };
  unmount = () => app.unmount();
  if (mode === 'warning') await editor.startWarning({ id: '51', itemId: '10', category: '面料', warehouseName: '主仓', suggestedQuantity: '3', unit: '米' });
  else await editor.start(mode === 'add' ? undefined : { id: '90' }, mode === 'copy');
  await vi.advanceTimersByTimeAsync(200);
  await settle();
  const props = (name: string) => all(root).find((n) => n.type === name)!.props;
  const select = async () => {
    await click(root, '复核当前供应商');
    props('supplier').onSelect(choice);
    await settle();
  };
  return { root, props, select, editor, save: () => props('panel')['save-changes']() };
}
describe('保存后留在同一采购单', () => {
  const id = '920000000000000001';
  const lineId = '920000000000000002';
  const saved = (version: number, warningLinked = false) => ({
    id, version, orderNo: 'PO123', status: 'DRAFT', partyId: '7', partyName: '乙', warningLinked, warehouse: '主仓',
    orderDate: '2027-01-02', deliveryDate: '2027-04-30', extensions: { ext_1: ['最新'] },
    lines: [{ id: lineId, itemId: '10', itemCode: 'ML10', quantity: '3.000000', unitName: '米', rowExtensions: { ext_2: ['0'] } }],
  });
  async function create(mode: 'add' | 'copy' | 'warning' = 'add') {
    const result = await open(false, undefined, 'fabricPurchase', mode);
    const model = result.props('a-form').model;
    Object.assign(model, { partyId: '7', orderDate: '2027-01-02', deliveryDate: '2027-04-30' });
    model.lines.splice(1);
    Object.assign(model.lines[0], { itemId: '10', itemCode: 'ML10', quantity: '3', unitName: '米' });
    await settle();
    api.post.mockResolvedValue({ data: id });
    api.get.mockImplementation(async (url: string) => ({ data: url.endsWith('/selection/status') ? false : saved(0, mode === 'warning') }));
    return result;
  }
  it.each(['add', 'copy', 'warning'] as const)('%s 首次保存回读服务端主键、行键与动态列，第二次只更新本单', async mode => {
    const { root, props, save } = await create(mode);
    const columns = props('table').columns as { dataIndex: string; width: number }[];
    expect(columns.find(c => c.dataIndex === 'unitName')?.width).toBeGreaterThanOrEqual(110);
    expect(columns.find(c => c.dataIndex === 'colorCode')?.width).toBeGreaterThanOrEqual(204);
    Object.assign(all(root).find(n => n.type === 'section')!, { closest: () => null });
    props('a-tabs')['onUpdate:activeKey']('more');
    await settle();
    await Promise.all([save(), save()]);
    await settle();
    expect(api.post).toHaveBeenCalledOnce();
    expect(api.post.mock.calls[0][0]).toBe('/admin/order/fabric-purchase' + (mode === 'warning' ? '/warnings/51' : ''));
    expect(api.post.mock.calls[0][1]).not.toHaveProperty('id');
    expect(api.get).toHaveBeenCalledWith('/admin/order/fabric-purchase/' + id);
    expect(api.reset).toHaveBeenLastCalledWith(expect.objectContaining({ id, extensions: { ext_1: ['最新'] } }), false);
    expect(props('panel').open).toBe(true);
    expect(props('a-tabs').activeKey ?? props('a-tabs')['active-key']).toBe('more');
    expect(props('panel').draft).toMatchObject({ id, version: 0, orderNo: 'PO123', lines: [{ id: lineId, rowExtensions: { ext_2: ['0'] } }] });
    expect(api.restore).toHaveBeenCalledOnce();
    expect(api.clean).toHaveBeenCalledTimes(2);
    expect(api.saved).toHaveBeenCalledOnce();
    if (mode === 'warning') {
      expect(props('a-alert').message).toContain('库存预警转采购');
      props('a-form').model.deliveryDate = '2027-05-01';
    } else props('panel').draft.lines[0].quantity = '4';
    api.put.mockResolvedValue({ data: null });
    api.get.mockImplementation(async (url: string) => ({ data: url.endsWith('/selection/status') ? false : saved(4, mode === 'warning') }));
    await save();
    await settle();
    expect(api.post).toHaveBeenCalledOnce();
    expect(api.put).toHaveBeenCalledWith('/admin/order/fabric-purchase', {
      id, version: 0, ...(mode === 'warning' ? { deliveryDate: '2027-05-01' } : { lines: [{ id: lineId, quantity: '4' }] }),
    });
    expect(props('panel').draft.version).toBe(4);
    await save();
    expect(api.put).toHaveBeenCalledOnce();
  });
  it.each(['missing', 'denied', 'wrong'] as const)('新增已写入但回读异常 %s，保留窗口并阻止重复提交', async failure => {
    const { props, save } = await create();
    const retry = props('panel')['save-changes'];
    if (failure === 'missing') api.post.mockResolvedValueOnce({ data: null });
    if (failure === 'denied') api.get.mockRejectedValueOnce({ response: { status: 403 } });
    if (failure === 'wrong') api.get.mockResolvedValueOnce({ data: { ...saved(0), id: '99' } });
    expect(await save()).toBe(false);
    await settle();
    expect(props('panel').open).toBe(true);
    expect(props('panel')['save-changes']).toBeUndefined();
    expect(props('a-alert').message).toContain('已保存');
    expect(api.saved).toHaveBeenCalledOnce();
    await retry();
    expect(api.post).toHaveBeenCalledOnce();
    expect(api.put).not.toHaveBeenCalled();
  });
  it('只有新增权时保存后回读为只读，不能重复新增', async () => {
    opening.readOnly = true;
    const { props, save } = await create();
    await save();
    await settle();
    expect(props('panel').draft.id).toBe(id);
    expect(props('panel')['save-changes']).toBeUndefined();
    expect(api.post).toHaveBeenCalledOnce();
  });
  it('可修正错误不丢草稿，结果未知不可重发', async () => {
    const { props, save } = await create();
    api.post.mockRejectedValueOnce({ code: 40001 });
    await save();
    expect(props('panel').draft.lines[0].quantity).toBe('3');
    expect(props('panel')['save-changes']).toBeDefined();
    api.post.mockRejectedValueOnce({ code: 30004 });
    await save();
    await settle();
    expect(props('panel').open).toBe(true);
    expect(props('panel')['save-changes']).toBeUndefined();
    expect(api.saved).not.toHaveBeenCalled();
  });
  it('关闭后迟到的回读不覆盖新打开的记录', async () => {
    const { editor, props, save } = await create();
    let finish!: (value: object) => void;
    api.get.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const pending = save();
    await settle();
    editor.close();
    api.get.mockResolvedValueOnce({ data: { ...saved(2), id: '92' } });
    await editor.start({ id: '92' });
    finish({ data: saved(0) });
    await pending;
    await settle();
    expect(props('panel').draft.id).toBe('92');
    expect(api.saved).not.toHaveBeenCalled();
  });
});
describe('采购草稿按范围更新档案价', () => {
  async function preview(preselect: boolean) {
    opening.adjust = true;
    const { root, props } = await open();
    const draft = props('panel').draft;
    const table = props('table');
    table.onLocalRows(preselect ? draft.lines : [draft.lines[1]]);
    if (preselect) table['row-selection'].onChange(['12']);
    await settle();
    api.get.mockClear().mockImplementation(async (url: string) => ({
      data: url.endsWith('/material/item/12') ? { id: '12', version: 8, purchasePrice: '13.0500' }
        : { id: '90', version: 1, status: 'DRAFT' },
    }));
    await click(root, '更新单价');
    const mode = all(root).find((n) => n.type === 'a-radio-group' && n.props.onChange)!;
    mode.props.onChange({ target: { value: true } });
    await settle();
    const review = all(root).find((n) => n.type === 'table' && n.props['row-key'] === 'key')!.props;
    expect(review['data-source'].map((line: { position: number }) => line.position)).toEqual([2]);
    review['row-selection'].onChange(['10', '12']);
    await settle();
    return { root, draft };
  }
  it.each([false, true])('仅写回筛选或勾选行，只有确认后才登记保存联动，原表勾选为 %s', async (preselect) => {
    const { root, draft } = await preview(preselect);
    expect(api.queue).not.toHaveBeenCalled();
    await click(root, '更新所选单价（1）');
    expect(draft.lines.map((line: { price: string }) => line.price)).toEqual(['8.1', '13.05']);
    expect(api.get.mock.calls.filter(([url]) => url.includes('/material/item/')).map(([url]) => url))
      .toEqual(['/admin/material/item/12', '/admin/material/item/12']);
    expect(api.queue).toHaveBeenCalledOnce();
    expect(api.queue).toHaveBeenCalledWith('详情·更新单价');
    expect(api.put).not.toHaveBeenCalled();
  });
  it('来源版本变动时不将原预览应用到新来源，也不触发联动', async () => {
    const { root, draft } = await preview(false);
    draft.lines[1].sourceOrderVersion = 3;
    await click(root, '更新所选单价（1）');
    expect(draft.lines[1].price).toBe('8.1');
    expect(api.queue).not.toHaveBeenCalled();
    expect(api.get).toHaveBeenCalledOnce();
  });
  it('原单已被其他人修改时连同全部所选行停止写入', async () => {
    const { root, draft } = await preview(true);
    api.get.mockResolvedValueOnce({ data: { id: '12', version: 8, purchasePrice: '13.0500' } })
      .mockResolvedValueOnce({ data: { id: '90', version: 2, status: 'DRAFT' } });
    await click(root, '更新所选单价（1）');
    expect(draft.lines[1].price).toBe('8.1');
    expect(api.get).toHaveBeenCalledTimes(3);
    expect(api.queue).not.toHaveBeenCalled();
  });
  it('换算可从原表勾选起步，取消保留草稿，确认只换算勾选行数量和单价', async () => {
    opening.adjust = true;
    const { root, props } = await open();
    const draft = props('panel').draft;
    for (const line of draft.lines) line.unitRate = '2';
    const groups = all(root).find((n) => n.type === 'a-radio-group' && n.props.class === 'line-groups')!;
    groups.props['onUpdate:value']('supply');
    await settle();
    props('table').onLocalRows(draft.lines);
    props('table')['row-selection'].onChange(['12']);
    await settle();
    await click(root, '按采购量换算');
    all(root).find((n) => n.type === 'a-modal' && n.props.title?.startsWith('按采购量换算'))!.props.onCancel();
    await settle();
    expect(draft.lines[1].supplierQty).toBeUndefined();
    expect(draft.lines[1].supplierPrice).toBeUndefined();
    await click(root, '按采购量换算');
    await click(root, '换算所选（1）');
    expect(draft.lines[1]).toMatchObject({ quantity: '3', price: '8.1', supplierQty: '1.5', supplierPrice: '16.2' });
    expect(draft.lines[0].supplierQty).toBeUndefined();
    expect(draft.lines[0].supplierPrice).toBeUndefined();
    expect(api.queue).not.toHaveBeenCalled();
  });
});
describe('订单打开时的候选加载', () => {
  it('生产订单国家候选慢且失败时不阻塞运输方式或主单', async () => {
    let fail!: (reason: Error) => void;
    const country = new Promise((_, reject) => { fail = reject; });
    const options = vi.fn(async (url: string) => (url.endsWith('/country/options') ? country : { data: [] }));
    const { props } = await open(false, options, 'productionOrder');
    expect(props('panel').open).toBe(true);
    const requested = options.mock.calls.map(([url]) => url);
    fail(new Error('国家候选不可用'));
    await settle();
    expect(requested).toEqual(['/admin/basic/country/options', '/admin/basic/transport/options']);
    expect(props('panel').open).toBe(true);
  });
  it('合同抬头请求未结束时已并行读取条款，一项失败仍保留另一项', async () => {
    let reject!: (reason: Error) => void;
    const titles = new Promise((_, fail) => { reject = fail; });
    const options = vi.fn(async (url: string) =>
      url.endsWith('/contract-title/options') ? titles : { data: { total: 1, list: [{ id: '22', name: '采购协议' }] } }
    );
    const pending = open(false, options);
    await settle();
    const requested = options.mock.calls.map(([url]) => url);
    reject(new Error('抬头暂不可用'));
    const { root, props } = await pending;
    expect(requested).toEqual(['/admin/basic/contract-title/options', '/admin/basic/covenant/page']);
    expect(props('panel').open).toBe(true);
    Object.assign(all(root).find((n) => n.type === 'section')!, { closest: () => null });
    props('a-tabs')['onUpdate:activeKey']('terms');
    await settle();
    expect(props('a-select').options).toContainEqual({ value: '22', label: '采购协议' });
  });
  it('候选返回时会话失效，不再翻页或打开旧单', async () => {
    const options = vi.fn(async (url: string) => {
      if (url.endsWith('/contract-title/options')) return { data: [] };
      opening.current = false;
      return { data: { total: 2, list: [{ id: '22', name: '采购协议' }] } };
    });
    const { props } = await open(false, options);
    expect(options).toHaveBeenCalledTimes(2);
    expect(props('panel').open).toBe(false);
  });
});
describe('采购单选商复核', () => {
  it('供货物料回查只读，即使原单草稿可编辑也不加载候选或提供保存', async () => {
    const { props } = await open(true);
    expect(props('panel').draft.partyId).toBe('7');
    expect(props('panel')['save-changes']).toBeUndefined();
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.post).not.toHaveBeenCalled();
  });
  it('两条明细按行顺序求交集，变价后必须重新确认，单独复核只提交单头版本与确认', async () => {
    const { props, select, save } = await open();
    expect(api.post).toHaveBeenCalledWith('/admin/srm/selection/previews', { scene: 'PURCHASE', archiveId: '7', itemIds: ['10', '12'] });
    await select();
    expect(api.pick).toHaveBeenCalledWith(expect.objectContaining({ archiveId: '7', itemIds: '10,12' }));
    props('panel').draft.lines[1].price = '7.95';
    await save();
    expect(api.put).not.toHaveBeenCalled();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('8.1 → 7.95'));
    props('panel').draft.lines[1].price = '8.1';
    await select();
    await save();
    expect(api.put).toHaveBeenCalledWith('/admin/order/fabric-purchase', { id: '90', version: 1, selectionStamp: 'all', selectionConfirmed: true });
  });
  it('复核后供方暂停时保留原单，不能发写请求', async () => {
    const { props, select, save } = await open();
    await select();
    api.post.mockResolvedValueOnce({ data: { enabled: true, candidates: [], conflicts: ['第 2 行已暂停合作'] } });
    await save();
    await settle();
    expect(api.put).not.toHaveBeenCalled();
    expect(props('panel').draft.partyId).toBe('7');
    expect(props('a-alert').message).toContain('第 2 行已暂停合作');
  });
  it('供方返回的组内行号按实际请求次序还原，跳过空行并区分重复物料', async () => {
    const { props } = await open();
    api.post.mockResolvedValueOnce({ data: { enabled: true, candidates: [], conflicts: ['第1行暂停合作', '第 2 行无供货关系'] } });
    props('panel').draft.lines.splice(0, 2, {}, { itemId: '10' }, {}, { itemId: '10' });
    await vi.advanceTimersByTimeAsync(200);
    await settle();
    expect(api.post).toHaveBeenLastCalledWith('/admin/srm/selection/previews', { scene: 'PURCHASE', archiveId: '7', itemIds: ['10', '10'] });
    expect(props('a-alert').message).toContain('原单第 2 行暂停合作；原单第 4 行无供货关系');
  });
  it('新增物料行作废旧确认，不替换原供方，重新求交集并提示冲突', async () => {
    const { props, select, save } = await open();
    await select();
    api.post.mockResolvedValueOnce({ data: { enabled: true, candidates: [], conflicts: ['第 3 行无供货关系'] } });
    props('panel').draft.lines.push({ itemId: '15', quantity: '8', price: '9' });
    await vi.advanceTimersByTimeAsync(200);
    await settle();
    expect(api.post).toHaveBeenLastCalledWith('/admin/srm/selection/previews', { scene: 'PURCHASE', archiveId: '7', itemIds: ['10', '12', '15'] });
    expect(props('a-alert').message).toContain('第 3 行无供货关系');
    expect(props('panel').draft.reviewedSupplier).toBeUndefined();
    expect(props('panel').draft.partyId).toBe('7');
    await save();
    expect(api.put).not.toHaveBeenCalled();
  });
});
