import enumPlugin from '/@/plugins/enum-plugin';
import { FLAG_NUMBER_ENUM } from '/@/constants/common-const';
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import { renderer, node, container, all, click, content, settle } from '/@/test-utils/renderer';
import type { BidVO, BidLine, Quote } from '/@/api/business/srm/bid/bid-model';
import BidWorkflow from '/@/views/business/srm/bid/components/bid-workflow.vue';

const { post, warning, processPage } = vi.hoisted(() => ({ post: vi.fn(), warning: vi.fn(), processPage: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ postRequest: post }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('ant-design-vue', () => ({ message: { warning, success: vi.fn() }, theme: { useToken: () => ({ token: { value: {} } }) } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs, slots }) =>
      () =>
        attrs.open ? h('panel', attrs, [slots.default?.(), slots.footer?.()]) : null,
  }),
}));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/srm/supplier-picker.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      ctx.expose({ close: vi.fn() });
      return () => null;
    },
  }),
}));
vi.mock('/@/api/business/sample/sample-api', () => ({ sampleApi: vi.fn() }));
vi.mock('/@/views/business/srm/bid/components/price-entry.vue', () => ({
  default: defineComponent({
    setup(_, ctx) {
      const edit = reactive({ spec: '' });
      ctx.expose({
        payload: () => ({ materialId: '99', minQty: '1' }),
        get dirty() { return !!edit.spec; },
        get tracked() { return edit; },
      });
      return () => h('price-editor', { edit });
    },
  }),
}));
vi.mock('/@/views/business/srm/evidence/components/source-detail.vue', async () => ({
  default: (await import('/@/test-utils/renderer')).container('source'),
}));
vi.mock('/@/views/business/srm/evidence/form.vue', () => ({ default: () => null }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/file-preview/index.vue', () => ({ default: () => null }));
vi.mock('/@/api/business/cooperation/cooperation-api', () => ({ canView: () => true, cooperationApi: () => ({ page: processPage }) }));
vi.mock('/@/api/business/srm/selection/selection-model', () => ({
  canSelect: () => true,
  stateLabel: (s: string) => s,
  gradeLabel: (s: string) => s,
}));
vi.mock('/@/components/business/material/pricing/rules', () => ({ pricingAccess: () => ({ write: () => true, material: () => true }) }));
vi.mock('/@/components/business/design/row-columns', () => ({
  useRowColumns: () => ({ columns: () => [], missing: () => undefined, patch: vi.fn() }),
}));
vi.mock('/@/components/business/design/detail-page', () => ({ detailHeader: () => ({}) }));

const denied = reactive(new Set<string>());
const user = {
  permissionsReady: true,
  hasPermission: (p: string) => !denied.has(p),
  canViewField: (r: string, k: string) => !denied.has(r + '.' + k),
  canEditField: (r: string, k: string) => !denied.has(r + '.' + k) && !denied.has('write:' + r + '.' + k),
};
const q: Quote = {
  id: '32',
  lineId: '21',
  roundNo: 1,
  archiveName: '甲',
  price: '2',
  taxIncluded: true,
  total: '2500',
  moldFee: '500',
  delta: '200',
  current: true,
  canTransferPricing: true,
};
const doc: BidVO = {
  id: '9007199254740994',
  version: 0,
  status: 'OPEN',
  quotes: [q, { ...q, id: '33', total: '2300', delta: '0', archiveName: '乙' }, { ...q, id: '34', current: false }],
  events: [{ id: '70', lineId: '21', action: 'CHANGE', canApprove: true, quoteId: '32', oldQuoteId: '33' }],
};
const line: BidLine = { id: '21', lineStatus: 'QUOTED', lowestQuoteId: '33', roundNo: 1 };
const awarded: BidLine = { ...line, kind: 'EMBROIDERY', lineStatus: 'AWARDED', awardId: q.id, canLinkCooperation: true };
const awardedDoc = { ...doc, quotes: [{ ...q, archiveId: '91' }] };
const processOrder = { id: '975310012345678912', number: '外协样例', factoryId: '91', processId: '92', status: 'APPROVED' };
let unmount: (() => void) | undefined;
function mount(current: BidLine, record = doc, referenceOnly = false, refreshDocument?: () => Promise<boolean>) {
  const root = node('root');
  const app = renderer.createApp({ render: () => h(BidWorkflow, { doc: record, line: current, disabled: false, referenceOnly, refreshDocument }) });
  // 使用真实 RecordTable。主列表保留选行入口，审批对照表通过实际表头和单元格插槽渲染。
  app.component(
    'a-table',
    defineComponent({
      inheritAttrs: false,
      setup(_, { attrs, slots }) {
        return () => {
          const columns = attrs.columns as { dataIndex: string; title: string }[];
          const rows = attrs.dataSource as object[];
          const props = { ...attrs, 'data-source': rows };
          if (attrs['custom-row']) return h('grid', props);
          return h('grid', props, [
            ...columns.map((column) => h('heading', slots.headerCell?.({ column }) ?? column.title)),
            ...rows.map((row) =>
              h(
                'row',
                columns.map((column) => h('cell', slots.bodyCell?.({ column, record: row })))
              )
            ),
          ]);
        };
      },
    })
  );
  for (const tag of [
    'modal',
    'row',
    'pagination',
    'button',
    'tabs',
    'tab-pane',
    'space',
    'checkbox',
    'form',
    'form-item',
    'form-item-rest',
    'descriptions',
    'descriptions-item',
    'spin',
    'alert',
    'textarea',
    'input',
    'select',
    'select-option',
    'input-number',
    'date-picker',
    'tag',
  ])
    app.component('a-' + tag, container(tag));
  app.use(enumPlugin, { FLAG_NUMBER_ENUM });
  app.mount(root);
  unmount = () => app.unmount();
  const find = (name: string) => all(root).find((item) => item.type === name)!;
  const tab = async (name: string) => {
    find('tabs').props['onUpdate:activeKey'](name);
    await settle();
  };
  const select = async () => {
    const grid = find('grid');
    grid.props['custom-row'](grid.props['data-source'][0]).onClick({ target: {}, detail: 1 });
    await settle();
  };
  return { root, find, tab, select };
}
async function approval() {
  const context = mount({ ...line, lineStatus: 'PENDING', awardId: '33', pendingId: '70' }, { ...doc, autoDraft: true });
  const { root, find } = context;
  await click(root, '审批');
  const model = find('form').props.model;
  const choice = () => all(find('form')).find((item) => item.type === 'select')!;
  const pick = async (value?: number) => {
    choice().props['onUpdate:value'](value);
    choice().props.onChange(value);
    await settle();
  };
  const generate = async (value: boolean) => {
    const checkbox = all(root).find((item) => item.type === 'checkbox' && content(item).includes('一并生成'))!;
    checkbox.props['onUpdate:checked'](value);
    await settle();
  };
  return { ...context, model, choice, pick, generate };
}
beforeEach(() => {
  denied.clear();
  processPage.mockReset().mockResolvedValue({ data: { list: [processOrder], total: 1 } });
  post.mockReset().mockResolvedValue({ data: '9' });
  warning.mockReset();
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
});
describe('询价办理窗口', () => {
  it('加工厂报价和旧响应均不提供转价，外协权限独立决定关联入口', async () => {
    const current = reactive({ ...awarded });
    const record = reactive({ ...awardedDoc, quotes: [{ ...q, archiveId: '91', canTransferPricing: false }] });
    const { root } = mount(current, record);
    expect(content(root)).not.toContain('转采购价草稿');
    expect(content(root)).toContain('关联外协加工单');
    current.canLinkCooperation = false;
    Reflect.deleteProperty(record.quotes[0], 'canTransferPricing');
    await settle();
    expect(content(root)).not.toMatch(/转采购价草稿|关联外协加工单/);
  });
  it('换标审批依据拟中标报价，不从原中标供应商继承转价资格', async () => {
    const { root, find, tab } = mount(
      { ...line, lineStatus: 'PENDING', awardId: '33', pendingId: '70' },
      { ...doc, autoDraft: true, quotes: [{ ...q, canTransferPricing: false }, { ...q, id: '33' }] }
    );
    await tab('events');
    await click(root, '审批');
    find('form').props.model.approved = true;
    await settle();
    expect(content(root)).not.toContain('一并生成采购价草稿');
  });
  it('供应商中标或旧响应缺少可关联标识时，保留转价，隐藏外协入口', async () => {
    const current = reactive({ ...awarded, canLinkCooperation: false });
    const { root } = mount(current, awardedDoc);
    expect(content(root)).toContain('转采购价草稿');
    expect(content(root)).not.toContain('关联外协加工单');
    Reflect.deleteProperty(current, 'canLinkCooperation');
    await settle();
    expect(content(root)).not.toContain('关联外协加工单');
    current.canLinkCooperation = true;
    current.kind = undefined;
    await settle();
    expect(content(root)).not.toContain('关联外协加工单');
    current.kind = 'EMBROIDERY';
    await settle();
    expect(content(root)).toContain('关联外协加工单');
    for (const field of ['srmBid.kind', 'srmBid.cooperationId', 'processOutsource.businessType', 'srm:bid:transfer']) {
      denied.add(field);
      await settle();
      expect(content(root)).not.toContain('关联外协加工单');
      denied.delete(field);
    }
  });
  it('绣花只查同工厂已审核绣花加工单，翻页保留工艺，拒绝异厂或无工序行', async () => {
    const { root, find } = mount(awarded, awardedDoc);
    await click(root, '关联外协加工单');
    await click(root, '选择已审核加工单');
    expect(find('modal').props.title).toContain('仅绣花工序');
    const filter = { factoryId: '91', status: 'APPROVED', requiredProcess: 'EMBROIDERY' };
    expect(processPage).toHaveBeenCalledWith(expect.objectContaining({ ...filter, pageNum: 1 }));
    const list = [{ ...processOrder, id: '1', factoryId: '12' }, { ...processOrder, id: '2', processId: undefined }, processOrder];
    processPage.mockResolvedValueOnce({ data: { list, total: 23 } });
    find('pagination').props.onChange(2, 20);
    await settle();
    expect(processPage).toHaveBeenLastCalledWith(expect.objectContaining({ ...filter, pageNum: 2, pageSize: 20 }));
    const grid = all(find('modal')).find((item) => item.type === 'grid')!;
    for (const row of grid.props['data-source']) {
      grid.props['custom-row'](row).onDblclick({ target: {} });
      await settle();
    }
    expect(warning).toHaveBeenCalledTimes(2);
    expect(find('modal')).toBeUndefined();
    find('form').props.model.confirmed = true;
    await click(root, '确认关联外协加工单');
    expect(post).toHaveBeenCalledWith('/admin/srm/bid/transfer', {
      id: doc.id,
      version: 0,
      lineId: line.id,
      confirmed: true,
      cooperationId: processOrder.id,
    });
  });
  it('其他工艺要求有工序，切换工艺后关闭旧选择，不接收迟到的加工单', async () => {
    const current = reactive<BidLine>({ ...awarded, kind: 'METAL' });
    const { root, find } = mount(current, awardedDoc);
    let finish!: () => void;
    processPage.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ data: { list: [{ ...processOrder, id: 'old' }], total: 1 } });
        })
    );
    await click(root, '关联外协加工单');
    await click(root, '选择已审核加工单');
    expect(processPage).toHaveBeenCalledWith(expect.objectContaining({ requiredProcess: 'ANY', factoryId: '91', status: 'APPROVED' }));
    current.kind = 'EMBROIDERY';
    await settle();
    expect(find('modal')).toBeUndefined();
    await click(root, '关联外协加工单');
    await click(root, '选择已审核加工单');
    finish();
    await settle();
    expect(find('modal').props.title).toContain('仅绣花工序');
    const grid = all(find('modal')).find((item) => item.type === 'grid')!;
    expect(grid.props['data-source']).toEqual([processOrder]);
    denied.add('srmBid.cooperationId');
    await settle();
    expect(find('modal')).toBeUndefined();
    expect(find('panel')).toBeUndefined();
    expect(post).not.toHaveBeenCalled();
  });
  it('切换需求行后丢弃旧加工单及确认，不可提交至新行', async () => {
    const current = reactive<BidLine>({ ...awarded, kind: 'TRIM' });
    const { root, find } = mount(current, awardedDoc);
    await click(root, '关联外协加工单');
    await click(root, '选择已审核加工单');
    const grid = all(find('modal')).find((item) => item.type === 'grid')!;
    grid.props['custom-row'](grid.props['data-source'][0]).onDblclick({ target: {} });
    await settle();
    expect(content(root)).toContain(processOrder.number);
    current.id = '22';
    await settle();
    expect(find('panel')).toBeUndefined();
    expect(content(root)).not.toContain(processOrder.number);
    expect(post).not.toHaveBeenCalled();
  });
  it('代录后按返回报价主键和当前需求行显示实际成交口径，禁止旧按钮重复报价', async () => {
    const pending: BidLine = { ...line, kind: 'METAL', lineStatus: 'WAITING', deadline: '2099-12-31 12:00:00', unitName: '套', quantity: '12' };
    const assignment = { id: '18', lineId: line.id, roundNo: 1, archiveId: '90', archiveName: '乙', withdrawn: false };
    const record = reactive<BidVO>({ ...doc, assignments: [assignment], quotes: [] });
    const refresh = vi.fn(async () => {
      record.version = 5;
      record.quotes = [
        { ...q, id: '11', assignmentId: '20', total: '9999' },
        { ...q, id: '9', assignmentId: assignment.id, total: '1526.32' },
      ];
      return true;
    });
    const { root, find, select } = mount(pending, record, false, refresh);
    await select();
    await click(root, '代录报价');
    Object.assign(find('form').props.model, { price: '120', currencyId: '1', taxIncluded: true, deliveryDate: '2099-12-31', proofId: '23' });
    await settle();
    const send = all(root).find((n) => n.type === 'button' && content(n).trim() === '确认代录报价')!.props.onClick;
    await send();
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(find('panel').props.title).toBe('报价详情');
    expect(content(find('panel'))).toContain('1526.32');
    expect(content(find('panel'))).not.toContain('9999');
    expect(content(find('panel'))).not.toContain('确认代录报价');
    await send();
    expect(post).toHaveBeenCalledTimes(1);
  });
  it('按需求行状态定位审批、比价或分配，已报价时默认展示比价', async () => {
    const { find, root } = mount(line);
    expect(find('tabs').props['active-key']).toBe('quotes');
    expect(find('grid').props['data-source']).toHaveLength(2);
    expect(content(root)).toContain('选中有效报价');
    expect(content(root)).toContain('整张询价单');
    expect(content(root)).not.toContain('最低总价 · 乙 · 轮次 1 · 单价');
    denied.add('srmBid.quotes');
    await settle();
    expect(find('tabs').props['active-key']).toBe('assignments');
    expect(content(root)).not.toContain('最低总价');
  });
  it('无原因填写权时不能发起必须说明的定标', async () => {
    denied.add('srmBid.reason');
    const { root, select } = mount(line);
    await select();
    const action = all(root).find((item) => item.type === 'button' && content(item) === '申请定标')!;
    expect(action.props.disabled).toBe(true);
    expect(content(root)).toContain('请联系管理员开通原因填写权限');
    await action.props.onClick();
    expect(all(root).some((item) => item.type === 'panel')).toBe(false);
    expect(post).not.toHaveBeenCalled();
  });
  it('重报审批必须可查看截止时间和原因，且待审行默认打开审批页签', async () => {
    const { root, find } = mount(
      { ...line, lineStatus: 'PENDING', pendingId: '70' },
      { ...doc, events: [{ id: '70', lineId: '21', action: 'REOPEN', canApprove: true }] }
    );
    expect(find('tabs').props['active-key']).toBe('events');
    expect(content(root)).toContain('审批');
    denied.add('srmBid.deadline');
    await settle();
    expect(content(root)).not.toContain('审批');
    expect(post).not.toHaveBeenCalled();
  });
  it('同一行最新审批在前，不混入其他行或改变原始历史', async () => {
    const events = [
      { id: '65', lineId: '21', action: 'REOPEN' },
      { id: '66', lineId: '21', action: 'REJECT' },
      { id: '67', lineId: '22', action: 'REOPEN' },
      { id: '68', action: 'VOID' },
    ];
    const { find, tab } = mount(line, { ...doc, events, status: 'VOID' });
    await tab('events');
    expect(find('grid').props['data-source']).toEqual([events[3], events[1], events[0]]);
    expect(events.map((event) => event.id)).toEqual(['65', '66', '67', '68']);
  });
  it('受限用户默认查看本人报价，不提供当前有效、差额和最低总价', () => {
    denied.add('srmBid.allocated');
    const { root, find } = mount(line, { ...doc, quotes: [{ ...q, current: undefined }] });
    expect(find('grid').props.columns.map((col: { dataIndex: string }) => col.dataIndex)).not.toContain('current');
    expect(find('grid').props.columns.map((col: { dataIndex: string }) => col.dataIndex)).not.toContain('delta');
    expect(content(root)).not.toContain('最低总价');
  });
  it('供应商历史入口保留比价但不允许从原单分配、重报、定标或终止', async () => {
    const { root, find, tab } = mount({ ...line, categoryId: '8' }, doc, true);
    await tab('quotes');
    expect(find('grid').props['data-source']).toHaveLength(2);
    expect(content(root)).not.toMatch(/分配供方|申请重报|申请定标|强制结束|作废/);
  });
  it('供应商历史入口即使已定标也不能转价或换标', async () => {
    const { root, tab } = mount({ ...line, lineStatus: 'AWARDED', awardId: '33' }, doc, true);
    await tab('quotes');
    expect(content(root)).toContain('已定标');
    expect(content(root)).not.toMatch(/转采购价草稿|关联外协加工单|申请换标/);
  });
  it('自动转草稿需明确选择和确认，传同一主单版本，审批中防连点', async () => {
    const { root, find, tab } = mount({ ...line, lineStatus: 'PENDING', awardId: '33', pendingId: '70' }, { ...doc, autoDraft: true });
    await tab('events');
    await click(root, '审批');
    const model = find('form').props.model;
    model.approved = true;
    await settle();
    const check = all(root).find((item) => item.type === 'checkbox' && content(item).includes('一并生成'));
    expect(check).toBeDefined();
    check!.props['onUpdate:checked'](true);
    await settle();
    await click(root, '确认审批');
    expect(post).not.toHaveBeenCalled();
    model.confirmed = true;
    let finish!: () => void;
    post.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        })
    );
    expect(find('panel').props['save-changes']).toBeUndefined();
    const save = all(root).find((node) => content(node) === '确认审批' && node.props.onClick)!.props.onClick;
    const first = save();
    await save();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith('/admin/srm/bid/approve', {
      id: doc.id,
      version: 0,
      requestId: '70',
      approved: true,
      transfer: { id: doc.id, version: 0, lineId: line.id, confirmed: true, materialId: '99', minQty: '1' },
    });
    finish();
    await first;
  });
  it.each(['current', 'assignments', 'delta', 'difference', 'lowestQuoteId'])('缺少 %s 权时不允许通过或联动转价，保留合法驳回', async (field) => {
    denied.add('srmBid.' + field);
    const { root, model, choice, pick } = await approval();
    expect(all(choice()).find((item) => item.type === 'select-option' && item.props.value === 1)?.props.disabled).toBe(true);
    await pick(1);
    expect(model.approved).toBeUndefined();
    model.approved = true;
    await settle();
    expect(content(root)).not.toContain('一并生成采购价草稿');
    await click(root, '确认审批');
    expect(post).not.toHaveBeenCalled();
    await pick(0);
    model.reason = '请核对报价';
    await click(root, '确认审批');
    expect(post).toHaveBeenCalledWith('/admin/srm/bid/approve', { id: doc.id, version: 0, requestId: '70', approved: false, reason: '请核对报价' });
  });
  it('只有审批意见查看权时保留合法通过，不能选择驳回', async () => {
    denied.add('write:srmBid.reason');
    const { root, model, choice, pick } = await approval();
    expect(all(choice()).find((item) => item.type === 'select-option' && item.props.value === 0)?.props.disabled).toBe(true);
    await pick(0);
    expect(model.approved).toBeUndefined();
    await pick(1);
    await click(root, '确认审批');
    expect(post).toHaveBeenCalledWith('/admin/srm/bid/approve', { id: doc.id, version: 0, requestId: '70', approved: true });
  });
  it('缺少原申请原因查看权时不能办理换标审批', async () => {
    denied.add('srmBid.reason');
    const { root } = mount({ ...line, lineStatus: 'PENDING', pendingId: '70' });
    expect(all(root).some((item) => item.type === 'button' && content(item) === '审批')).toBe(false);
    expect(post).not.toHaveBeenCalled();
  });
  it.each(['uncheck', 'reject', 'clear'])('切换 %s 时须先处理未保存的采购价资料，保留意见且不会误提交', async (operation) => {
    const { root, find, model, choice, pick, generate } = await approval();
    await pick(1);
    await generate(true);
    const edit = find('price-editor').props.edit;
    edit.spec = '小号';
    model.reason = '请核实';
    model.confirmed = true;
    const change = () => operation === 'uncheck' ? generate(false) : pick(operation === 'reject' ? 0 : undefined);
    await change();
    expect(find('modal').props.title).toContain('放弃已填写的采购价草稿');
    expect(find('panel').props.busy).toBe(true);
    expect(find('panel').props['save-changes']).toBeUndefined();
    const confirm = all(root).find((node) => content(node) === '确认审批' && node.props.onClick)!;
    expect(confirm.props.disabled).toBe(true);
    await confirm.props.onClick();
    expect(post).not.toHaveBeenCalled();
    await click(root, '继续编辑');
    expect(choice().props.value).toBe(1);
    expect(find('price-editor').props.edit).toBe(edit);
    expect(find('panel').props.draft.spec).toBe('小号');
    expect(model.confirmed).toBe(true);
    await change();
    await click(root, '放弃并切换');
    expect(find('modal')).toBeUndefined();
    expect(find('price-editor')).toBeUndefined();
    expect(model.approved).toBe(operation === 'clear' ? undefined : operation === 'uncheck');
    expect(model.confirmed).toBeUndefined();
    expect(model.reason).toBe('请核实');
    expect(post).not.toHaveBeenCalled();
    if (operation === 'clear') await pick(1);
    await click(root, '确认审批');
    expect(post).toHaveBeenCalledWith('/admin/srm/bid/approve', {
      id: doc.id, version: 0, requestId: '70', approved: operation !== 'reject', reason: '请核实',
    });
  });
  it('空白草稿直接切换，失去转价权时关闭确认并重选审批结论', async () => {
    const { root, find, model, pick, generate } = await approval();
    await pick(1);
    await generate(true);
    await generate(false);
    expect(find('modal')).toBeUndefined();
    expect(find('price-editor')).toBeUndefined();
    await generate(true);
    find('price-editor').props.edit.spec = '小号';
    await pick(0);
    expect(find('modal')).toBeDefined();
    denied.add('srm:bid:transfer');
    await settle();
    expect(find('modal')).toBeUndefined();
    expect(find('price-editor')).toBeUndefined();
    expect(model.approved).toBeUndefined();
    await click(root, '确认审批');
    expect(post).not.toHaveBeenCalled();
  });
  it('单据已执行时不开放换标、转价或作废，保留有效报价', async () => {
    const executed = { ...line, lineStatus: 'TRANSFERRED' as const, awardId: '33', pricingId: '77' };
    const { root, tab, find } = mount(executed, { ...doc, lines: [executed] });
    await tab('quotes');
    expect(content(root)).toContain('已转采购价草稿');
    await click(root, '核对下游单据');
    expect(find('source').props.row).toEqual({ id: line.id, sourceKind: 'MATERIAL_PRICING', sourceId: '77' });
    denied.add('material:pricing:query');
    await settle();
    expect(find('source')).toBeUndefined();
    expect(content(root)).not.toMatch(/申请换标|作废|确认转采购价草稿/);
  });
  it('切换报价页、选择非最低价后先拦截空理由，再只提交版本和选中的报价', async () => {
    const record = reactive<BidVO>({ ...doc });
    const { root, find, tab, select } = mount(line, record, false, async () => {
      record.version = 3;
      record.events = [{ id: '9', lineId: line.id, action: 'AWARD', reason: '回读申请原因' }];
      return true;
    });
    await tab('quotes');
    expect(find('grid').props['data-source']).toHaveLength(2);
    await select();
    await click(root, '申请定标');
    const model = find('form').props.model;
    model.confirmed = true;
    await click(root, '确认申请定标');
    expect(post).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalled();
    model.reason = '交样较快';
    await click(root, '确认申请定标');
    expect(post).toHaveBeenCalledWith('/admin/srm/bid/award', { id: doc.id, version: 0, quoteId: '32', confirmed: true, reason: '交样较快' });
    expect(find('panel').props.title).toBe('申请记录');
    expect(content(find('panel'))).toContain('回读申请原因');
    expect(content(find('panel'))).not.toContain('确认申请定标');
    expect(find('tabs').props['active-key']).toBe('quotes');
  });
  it('无比价权保留服务端返回的本人代录报价，不能比较或定标', async () => {
    denied.add('srm:bid:compare');
    const { root, tab, find } = mount(line, { ...doc, quotes: [{ ...q, current: undefined }] });
    await tab('quotes');
    expect(find('grid').props['data-source']).toHaveLength(1);
    expect(content(root)).not.toContain('申请定标');
    expect(content(root)).not.toContain('最低总价');
  });
  it('换标审批显示新旧报价，驳回必填意见，不创建下游草稿', async () => {
    const { root, find, tab } = mount({ ...line, lineStatus: 'PENDING', awardId: '33', pendingId: '70' }, { ...doc, autoDraft: true });
    await tab('events');
    await click(root, '审批');
    expect(content(find('panel'))).toContain('原中标报价');
    expect(content(find('panel'))).toContain('拟中标报价');
    const comparison = all(find('panel')).filter((item) => item.type === 'row');
    expect(comparison.map((row) => row.children.filter((item) => item.type === 'cell').map(content))).toEqual(
      expect.arrayContaining([
        ['供方', '乙', '甲'],
        ['本批总价', '2300', '2500'],
        ['开模费', '500', '500'],
      ])
    );
    const model = find('form').props.model;
    model.approved = false;
    await click(root, '确认审批');
    expect(warning).toHaveBeenCalledWith('请填写审批意见');
    expect(post).not.toHaveBeenCalled();
    model.reason = '交期无优势';
    await click(root, '确认审批');
    expect(post).toHaveBeenCalledWith('/admin/srm/bid/approve', { id: doc.id, version: 0, requestId: '70', approved: false, reason: '交期无优势' });
  });
});
