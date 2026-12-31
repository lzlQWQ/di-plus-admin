import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { defineComponent, h } from 'vue';
import * as VueRuntime from 'vue';
import { all, node, renderer, settle, click, container } from '/@/test-utils/renderer';
import List from '../list.vue';

const api = vi.hoisted(() => ({
  recommend: vi.fn(),
  options: vi.fn(),
  page: vi.fn(),
  detail: vi.fn(),
  save: vi.fn(),
  loadFields: vi.fn(),
  resetChanges: vi.fn(),
  restoreScroll: vi.fn(),
  batches: vi.fn(),
  transitionReservations: vi.fn(),
  confirm: vi.fn(),
  denied: new Set<string>(),
  warning: vi.fn(),
  info: vi.fn(),
}));
vi.mock('/@/api/business/supply/supply-api', () => ({ supplyApi: () => api }));
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn() }));
vi.mock('/@/components/business/mps/source-picker.vue', () => ({ default: defineComponent({
  setup: (_, { attrs }) => () => h('execution-picker', attrs),
}) }));
vi.mock('/@/api/business/basic/warehouse-rule/warehouse-rule-api', () => ({ recommendWarehouse: api.recommend }));
vi.mock('/@/api/business/workday/workday-api', () => ({ workdayApi: { estimate: vi.fn() } }));
vi.mock('/@/components/business/workday/suggestion.vue', () => ({ default: () => null }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: VueRuntime.ref({}) }) }, message: { warning: api.warning, info: api.info, success: vi.fn() }, Modal: { confirm: api.confirm } }));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: () => null, SearchOutlined: () => null, ReloadOutlined: () => null }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    canViewField: (resource: string, field: string) => !api.denied.has(resource + '.' + field),
    canEditField: (resource: string, field: string) => !api.denied.has(resource + '.' + field),
    hasPermission: (permission: string) => !api.denied.has(permission),
  }),
}));
vi.mock('/@/components/business/design/inline', () => ({ useInlineFields: () => ({
  design: { schema: { value: undefined }, shown: () => true },
  load: api.loadFields, ready: { value: true }, problem: { value: '' },
  discardLoad: vi.fn(), prepareDetail: vi.fn(), dirty: { value: false }, validate: () => true, reset: vi.fn(), attach: (body: unknown) => body,
}) }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ __esModule: true, default: () => null }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: () => null }));
vi.mock('../inspection/links.vue', () => ({ default: container('inspection-links') }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/source-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: defineComponent({
  setup: (_, {attrs}) => () => h('decimal-number', attrs),
}) }));
vi.mock('/@/views/business/material/conversion/quantity.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: defineComponent({
  setup: (_, { attrs }) => () => h('enum-select', attrs),
}) }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: defineComponent({
  setup: (_, { attrs }) => () => h('delivery-images', attrs),
}) }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: defineComponent({
  setup: (_, { attrs }) => () => h('record-table', attrs),
}) }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('preferences') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, slots, expose }) {
      expose({ resetChanges: api.resetChanges, captureScroll: () => api.restoreScroll });
      return () => h('panel', attrs, attrs.open ? [h('main', slots.default?.()), h('footer', slots.footer?.({ close: vi.fn() }))] : []);
    },
  }),
}));

let unmount: () => void;
async function mount(embedded = false, kind = 'Receipt', create = true) {
  const close = vi.fn();
  const saved = vi.fn();
  const app = renderer.createApp(List, { kind, embedded, onClose: close, onSaved: saved });
  for (const tag of [
    'a-button',
    'a-space',
    'a-card',
    'a-row',
    'a-result',
    'a-alert',
    'a-tag',
    'a-tabs',
    'a-skeleton',
    'a-spin',
    'a-tab-pane',
    'a-input',
    'a-pagination',
    'a-form',
    'a-form-item',
    'a-select',
    'a-date-picker',
    'a-descriptions',
    'a-descriptions-item',
    'a-textarea',
  ])
    app.component(tag, container(tag));
  const root = node('root');
  const vm = app.mount(root) as unknown as InstanceType<typeof List>;
  unmount = () => app.unmount();
  await settle();
  if (!embedded && create) await click(root, '新建');
  function select(name: string) {
    return all(root).find((el) => el.type === 'a-select' && el.props.placeholder === '选择' + name)?.props;
  }
  async function change(name: string, id?: string) {
    const input = select(name)!;
    input['onUpdate:value'](id);
    input.onChange(id);
    await settle();
  }
  const form = () => all(root).find(el => el.type === 'panel')?.props.draft;
  return { select, change, vm, close, saved, form, root };
}

beforeEach(() => {
  vi.resetAllMocks();
  api.denied.clear();
  api.options.mockResolvedValue({ data: [] });
  api.page.mockResolvedValue({ data: { list: [], total: 0 } });
  api.batches.mockImplementation((rows: unknown[]) => Promise.resolve({ data: rows.map((_, index) => String(index + 100)) }));
});
afterEach(() => unmount?.());
describe('收货单原位保存', () => {
  const id = '9007199254740993487';
  const values = { purchaseId: '701', warehouseId: '800', batch: 'B-1', quantity: '5', bizDate: '2026-12-30' };
  const record = { ...values, id, status: 'DRAFT', number: 'SH-1', version: 0, remark: '回填' };
  it('嵌入新建回填主键和动态字段，同一面板继续按最新版本修改', async () => {
    const { root, vm, form, close, saved } = await mount(true);
    await vm.open();
    await settle();
    Object.assign(form(), values);
    api.save.mockResolvedValue({ data: id });
    api.detail.mockResolvedValueOnce({ data: record }).mockResolvedValueOnce({ data: { ...record, version: 3, quantity: '6' } });
    await click(root, '保存草稿');
    expect(vm.isOpen).toBe(true);
    expect(vm.dirty).toBe(false);
    expect(form().remark).toBe('回填');
    expect(saved).toHaveBeenCalledWith(id);
    expect(api.loadFields).toHaveBeenLastCalledWith(id, 0, false, undefined, undefined, true);
    form().quantity = '6';
    await settle();
    await click(root, '保存草稿');
    expect(api.save).toHaveBeenLastCalledWith({ id, version: 0, values: { quantity: '6' } }, undefined);
    expect(api.loadFields).toHaveBeenLastCalledWith(id, 3, false, undefined, undefined, true);
    expect(api.resetChanges).toHaveBeenCalledTimes(2);
    expect(api.restoreScroll).toHaveBeenCalledTimes(2);
    expect(close).not.toHaveBeenCalled();
    expect(vm.dirty).toBe(false);
  });
  it.each(['missing', 'wrong', 'unavailable', 'version'])('保存成功后 %s 不沿用旧草稿重发', async mode => {
    const { root, vm, form, close } = await mount(true);
    api.detail.mockResolvedValue({ data: record });
    if (mode === 'version') await vm.detail(id);
    else await vm.open();
    await settle();
    Object.assign(form(), values, { quantity: '7' });
    await settle();
    api.save.mockResolvedValue({ data: mode === 'missing' ? undefined : id });
    if (mode === 'unavailable') api.detail.mockRejectedValueOnce({ response: { status: 403 } });
    if (mode === 'wrong') api.detail.mockResolvedValueOnce({ data: { ...record, id: '90' } });
    const save = all(root).find(el => el.props['data-design-button'] === '保存')!.props.onClick;
    await save();
    await settle();
    await save();
    expect(api.save).toHaveBeenCalledOnce();
    expect(vm.isOpen).toBe(true);
    expect(close).not.toHaveBeenCalled();
    expect(all(root).some(el => el.props['data-design-button'] === '保存')).toBe(false);
    expect(all(root).some(el => String(el.props.message).includes('已保存'))).toBe(true);
  });
});
describe('多框入库入口', () => {
  it('仅采购入库主列表可用，收货及嵌入明细不显示', async () => {
    const visible = async (embedded: boolean, kind: string) => {
      const { root } = await mount(embedded, kind, false);
      return all(root).some(el => el.props['data-design-button'] === '多框入库');
    };
    expect(await visible(false, 'Inbound')).toBe(true);
    unmount();
    expect(await visible(true, 'Inbound')).toBe(false);
    unmount();
    expect(await visible(false, 'Receipt')).toBe(false);
  });
  it.each(['supply:inbound:add', 'supply:inbound:transfer', 'supplyInboundCreate.materialBarcode', 'supplyInbound.binId',
    'supply:accessoryquality:query', 'supplyAccessoryQuality.accepted', 'supplyReceipt.materialBarcode', 'basic:location:query',
    'order:accessorypurchase:query'])('缺少 %s 时不显示批量入口', async key => {
    api.denied.add(key);
    const { root } = await mount(false, 'Inbound', false);
    expect(all(root).some(el => el.props['data-design-button'] === '多框入库')).toBe(false);
  });
});
describe('同仓预留转拨', () => {
  it('按原批次查询来源，换批清空原抵扣，批量保存保留已选关联', async () => {
    const { select, change, form, root } = await mount(false, 'Hold');
    expect(select('转拨来源抵扣单')?.disabled).toBe(true);
    await change('来源单据', '9007199254740999');
    await select('转拨来源抵扣单')?.onSearch('DK01');
    expect(api.options).toHaveBeenCalledWith('reservationId', { parent: '9007199254740999', keyword: 'DK01' });
    await change('转拨来源抵扣单', '705');
    await change('来源单据', '9007199254740998');
    expect(form().reservationId).toBeUndefined();
    await change('转拨来源抵扣单', '706');
    Object.assign(form(), { demand: '17/20/11', quantity: '1' });
    await click(root, '加入本批');
    await click(root, '批量保存');
    expect(api.batches.mock.calls[0][0][0].values).toMatchObject({ sourceId: '9007199254740998', reservationId: '706' });
  });
  it('无来源转拨权限仍可申请普通预留，不开放抵扣单选择', async () => {
    api.denied.add('supply:hold:allot');
    api.denied.add('supply:transit:allot');
    const { select } = await mount(false, 'Hold');
    expect(select('来源单据')).toBeDefined();
    expect(select('转拨来源抵扣单')).toBeUndefined();
  });
});
describe.each(['Hold', 'Transit'])('%s 批量抵扣', (kind) => {
  it('追加不立即写入，批量保存保留不同来源及各自数量', async () => {
    const { root, form } = await mount(false, kind);
    const key = kind === 'Hold' ? 'sourceId' : 'purchaseId';
    Object.assign(form(), { demand: '10/20/30', [key]: '601', quantity: '1.20' });
    await settle();
    await click(root, '加入本批');
    expect(api.batches).not.toHaveBeenCalled();
    expect(form().quantity).toBeUndefined();
    Object.assign(form(), { [key]: '602', quantity: '1' });
    await click(root, '批量保存');
    expect(api.batches).toHaveBeenCalledWith([
      expect.objectContaining({ values: expect.objectContaining({ demand: '10/20/30', [key]: '601', quantity: '1.20' }) }),
      expect.objectContaining({ values: expect.objectContaining({ demand: '10/20/30', [key]: '602', quantity: '1' }) }),
    ]);
  });
  it('批量流转仅传各自主键与版本', async () => {
    const rows = [{ id: '905', status: 'DRAFT', version: 0 }, { id: '906', status: 'DRAFT', version: 2 }];
    api.page.mockResolvedValue({ data: { list: rows, total: 2 } });
    const { root } = await mount(false, kind, false);
    const table = all(root).find(el => el.type === 'record-table')!;
    table.props.rowSelection.onChange(rows.map(row => row.id));
    await settle();
    await click(root, '批量作废');
    await api.confirm.mock.calls[0][0].onOk();
    expect(api.transitionReservations).toHaveBeenCalledWith('void', [{ id: '905', version: 0 }, { id: '906', version: 2 }]);
  });
  it('确认后撤回审批权不提交，不能仅依据按钮打开时的权限审核', async () => {
    const rows = [{ id: '21', status: 'DRAFT', version: 0 }, { id: '27', status: 'DRAFT', version: 1 }];
    api.page.mockResolvedValue({ data: { list: rows, total: 2 } });
    const { root } = await mount(false, kind, false);
    all(root).find(el => el.type === 'record-table')!.props.rowSelection.onChange(['21', '27']);
    await settle();
    await click(root, '批量审核');
    api.denied.add(`supply:${kind.toLowerCase()}:approve`);
    await api.confirm.mock.calls[0][0].onOk();
    expect(api.transitionReservations).not.toHaveBeenCalled();
  });
  it('追加后留空下一张，保存时不提交空行或重复行', async () => {
    const { root, form } = await mount(false, kind);
    const key = kind === 'Hold' ? 'sourceId' : 'purchaseId';
    Object.assign(form(), { demand: '10/20/30', [key]: '602', quantity: '1' });
    await click(root, '加入本批');
    await click(root, '批量保存');
    expect(api.batches.mock.calls[0][0]).toHaveLength(1);
  });
});
describe.each(['Schedule', 'Outsource'])('%s 制单配码来源', (kind) => {
  it('限定生产行，不接受不同来源，保留长主键，换行后清空旧制单', async () => {
    const { root, change, form } = await mount(false, kind);
    const productionLineId = '9007199254741001';
    const id = '9007199254741111';
    await change('生产明细', productionLineId);
    const pick = async (source: string) => {
      await click(root, '选择制单');
      const picker = all(root).find(item => item.type === 'execution-picker')!;
      expect(picker.props['production-line-id']).toBe(productionLineId);
      picker.props.onPick({ number: 'MPS001' }, [{ id, productionLineId: source }]);
      await settle();
    };
    await pick('2');
    expect(form().mpsLineId).toBeUndefined();
    await pick(productionLineId);
    expect(form().mpsLineId).toBe(id);
    await change('生产明细', '2');
    expect(form().mpsLineId).toBeUndefined();
  });
  it('未授予制单新增填写权时不显示选择入口', async () => {
    api.denied.add('supply' + kind + 'Create.mpsLineId');
    const { root, change } = await mount(false, kind);
    await change('生产明细', '2');
    expect(all(root).some(item => item.props.class === 'execution-choice')).toBe(false);
  });
});
describe('生产领补料选择制单', () => {
  it.each(['Issue', 'Extra'])('%s 未授权本单制单字段时不显示选择框', async (kind) => {
    api.denied.add('supply' + kind + '.mpsId');
    const { select } = await mount(false, kind);
    expect(select('生产制单')).toBeUndefined();
  });
  it('旧退料无数量修改权时不可更换原领料', async () => {
    api.denied.add('supplyRefund.quantity');
    api.detail.mockResolvedValue({ data: { id: '20', version: 0, status: 'DRAFT', sourceId: '11' } });
    const { select, vm, form } = await mount(true, 'Refund');
    await vm.detail('20');
    await settle();
    expect(form()?.sourceId).toBe('11');
    expect(select('来源单据')).toBeUndefined();
  });
  it('按订单需求收敛制单，并在更换用料时清空原选择', async () => {
    const { select, change } = await mount(false, 'Issue');
    expect(select('生产制单')?.disabled).toBe(true);
    await change('订单物料需求', '80/9007199254740995/9007199254740993');
    await select('生产制单')!.onDropdownVisibleChange(true);
    expect(api.options).toHaveBeenLastCalledWith('mpsId', {
      parent: '9007199254740993', bomId: '9007199254740995', keyword: undefined,
    });
    await change('生产制单', '99999999999999999');
    await change('订单物料需求', '80/2/9007199254740993');
    expect(select('生产制单')?.value).toBeUndefined();
  });
  it('补料按生产配码行筛选制单，未指定用料行', async () => {
    const { select, change } = await mount(false, 'Extra');
    await change('生产明细', '9007199254740993');
    await select('生产制单')!.onDropdownVisibleChange(true);
    expect(api.options).toHaveBeenLastCalledWith('mpsId', { parent: '9007199254740993', keyword: undefined });
  });
  it('没有制单新增填写权时保留原领料路径', async () => {
    api.denied.add('supplyIssueCreate.mpsId');
    const { select } = await mount(false, 'Issue');
    expect(select('生产制单')).toBeUndefined();
    expect(select('订单物料需求')).toBeDefined();
  });
});

describe('采购收货仓库联动', () => {
  it.each(['Issue', 'Hold', 'Transit'])('%s 按生产单主键收敛候选并匹配完整的物料计划需求键', async (kind) => {
    const value = '9007199254740995/2/3';
    api.options.mockResolvedValue({ data: [{ value, label: '订单物料需求' }] });
    const { vm, select } = await mount(true, kind);
    await vm.open({ field:'demand', keyword:'MO01', value });
    await settle();
    expect(api.options).toHaveBeenCalledWith('demand', { parent:'9007199254740995' });
    expect(select('订单物料需求')?.value).toBe(value);
  });
  it('缺少物料计划转单权时不允许从嵌入入口新建抵扣', async () => {
    api.denied.add('order:materialplan:transfer');
    const { vm, close } = await mount(true, 'Hold');
    await vm.open({ field:'demand', keyword:'MO01', value:'12/45/67' });
    expect(close).toHaveBeenCalledOnce();
    expect(api.options).not.toHaveBeenCalled();
  });
  it('从采购行开单先在候选中精确匹配主键，按来源推荐且不加载独立列表', async () => {
    api.options.mockResolvedValue({ data: [{ value: '9007199254740993', label: '采购行' }] });
    const { vm, select } = await mount(true);
    await vm.open({ field: 'purchaseId', value: '9007199254740993', keyword: 'PO001' });
    await settle();
    expect(select('采购明细')?.value).toBe('9007199254740993');
    expect(api.options).toHaveBeenCalledWith('purchaseId', { parent: '9007199254740993' });
    expect(api.recommend).toHaveBeenCalledWith('supply', 'Receipt', { field: 'warehouseId', purchaseId: '9007199254740993' });
    expect(api.page).not.toHaveBeenCalled();
  });
  it('采购行在目标查询范围外时关闭嵌入面板，不回退到搜索结果首行', async () => {
    api.options.mockResolvedValue({ data: [{ value: 'other', label: '其他采购行' }] });
    const { vm, select, close } = await mount(true);
    await vm.open({ field: 'purchaseId', value: 'denied', keyword: 'PO001' });
    expect(close).toHaveBeenCalledOnce();
    expect(select('采购明细')).toBeUndefined();
    expect(api.recommend).not.toHaveBeenCalled();
  });
  it('先选采购行，仓库候选与推荐按同一来源校验，未手选时更换来源撤回旧推荐', async () => {
    const { select, change } = await mount();
    expect(select('仓库')?.disabled).toBe(true);
    api.recommend.mockResolvedValueOnce({ id: '9007199254740993', label: '面料仓' });
    await change('采购明细', 'line1');
    expect(select('仓库')?.value).toBe('9007199254740993');
    expect(api.recommend).toHaveBeenCalledWith('supply', 'Receipt', { field: 'warehouseId', purchaseId: 'line1' });
    await select('仓库')!.onDropdownVisibleChange(true);
    expect(api.options).toHaveBeenCalledWith('warehouseId', { keyword: undefined, parent: 'line1' });
    await change('采购明细', 'line2');
    expect(select('仓库')?.value).toBeUndefined();
  });
  it('手动选择后的迟到响应不能覆盖，换行有核对提示', async () => {
    const { select, change } = await mount();
    let resolve!: (value: unknown) => void;
    api.recommend.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      })
    );
    await change('采购明细', 'line1');
    await change('仓库', 'manual');
    resolve({ id: 'old', label: '旧推荐' });
    await settle();
    await change('采购明细', 'line2');
    expect(select('仓库')?.value).toBe('manual');
    expect(api.info).toHaveBeenCalledWith(expect.stringContaining('核对'));
    expect(api.recommend).toHaveBeenCalledOnce();
  });
  it('缺少仓库来源权时阻止开单，不请求推荐', async () => {
    api.denied.add('basicWarehouse.name');
    const { select } = await mount();
    expect(select('仓库')).toBeUndefined();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('缺少必填项'));
    expect(api.recommend).not.toHaveBeenCalled();
  });
});

describe('采购收货引用送货单', () => {
  const deliveryId = '9007199254740999';
  const delivery = { value: deliveryId, label: 'FD01', remaining: '1.500000001', batch: 'B-1' };
  const purchase = { value: 'line', label: '采购行' };
  const origin = { field: 'purchaseId' as const, value: 'line', keyword: 'FD01', deliveryId };
  it('精确匹配送货来源后带入剩余数量与批次，保留手动调整', async () => {
    api.options.mockResolvedValueOnce({ data: [purchase] }).mockResolvedValueOnce({ data: [delivery] });
    const { vm, form, change } = await mount(true);
    await vm.open(origin);
    await settle();
    expect(api.options).toHaveBeenLastCalledWith('sourceId', {parent:'line', keyword:'FD01'});
    expect(form()).toMatchObject({ purchaseId:'line', sourceId: deliveryId, quantity:delivery.remaining, batch:'B-1' });
    form().quantity = '1';
    await change('采购明细', 'other');
    expect(form().quantity).toBe('1');
    expect(form().batch).toBeUndefined();
    expect(form().sourceId).toBeUndefined();
  });
  it('剩余额度为零时阻断转单，不降级为直接收货', async () => {
    api.options.mockResolvedValueOnce({data:[purchase]}).mockResolvedValueOnce({data:[{...delivery,remaining:'0'}]});
    const {vm,close} = await mount(true);
    await vm.open(origin);
    expect(close).toHaveBeenCalledOnce();
    expect(api.recommend).not.toHaveBeenCalled();
  });
  it('缺少来源批次查看权时可直接收货但禁止关联送货', async () => {
    api.denied.add('supplyFabricDelivery.batch');
    api.denied.add('supplyAccessoryDelivery.batch');
    const { select } = await mount();
    expect(select('采购明细')).toBeDefined();
    expect(select('送货单')).toBeUndefined();
  });
  it('更换采购明细后不接收旧送货候选', async () => {
    const { select, change } = await mount();
    await change('采购明细', 'line');
    let resolve!: (value: unknown) => void;
    api.options.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    const lookup = select('送货单')!.onDropdownVisibleChange(true);
    await change('采购明细', 'line2');
    resolve({data:[delivery]});
    await lookup;
    expect(select('送货单')!.options).toEqual([]);
  });
});

describe.each(['FabricDelivery', 'AccessoryDelivery'])('采购行开 %s 送货单', kind => {
  const origin = {field:'purchaseId' as const, value:'9007199254740999', keyword:'PO-1'};
  it('按明细主键精确带入，仅打开草稿，不请求仓库且不写入数据库', async () => {
    api.options.mockResolvedValueOnce({data:[{value: origin.value, label: '采购明细 1'}]});
    const {vm, select, form,root} = await mount(true,kind);
    await vm.open(origin);
    await settle();
    expect(select('采购明细')?.value).toBe(origin.value);
    expect(select('仓库')).toBeUndefined();
    expect(form().quantity).toBeUndefined();
    const numbers = all(root).filter(el => el.type === 'decimal-number');
    expect(numbers).toHaveLength(4);
    numbers[0].props['onUpdate:value']('0.0000000001');
    numbers[1].props['onUpdate:value']('0');
    expect(form().giftQuantity).toBe('0');
    const pictures = all(root).find(el => el.type === 'delivery-images');
    pictures!.props.onChange([{ id: '9007199254740998' }]);
    expect(form().deliveryImages).toBe('9007199254740998');
    expect(form().quantity).toBe('0.0000000001');
    expect(api.recommend).not.toHaveBeenCalled();
    expect(api.options).toHaveBeenCalledWith('purchaseId',{parent:origin.value});
  });
  it('采购送货嵌入入口先复核供应商名称权限', async () => {
    api.denied.add('partnerSupplier.name');
    const {vm, close} = await mount(true, kind);
    await vm.open(origin);
    expect(close).toHaveBeenCalledOnce();
    expect(api.options).not.toHaveBeenCalled();
  });
  it('缺少送货转单权时不拉采购候选', async () => {
    api.denied.add('supply:' + kind.toLowerCase() + ':transfer');
    const {vm, close} = await mount(true, kind);
    await vm.open(origin);
    expect(close).toHaveBeenCalledOnce();
    expect(api.options).not.toHaveBeenCalled();
  });
});

describe('单框入库来源与数量联动', () => {
  const frame = { value: '9007199254740997', label: '辅料检验单', remaining: '14.0000000001' };
  async function ready() {
    const panel = await mount(false, 'Inbound');
    const mode = async (value?: string) => {
      const input = all(panel.root).find((el) => el.type === 'enum-select' && el.props.placeholder === '合格入库')!.props;
      input['onUpdate:value'](value);
      input.onChange?.(value);
      await settle();
    };
    await mode('FRAME');
    api.options.mockResolvedValueOnce({ data: [frame] });
    await panel.select('来源单据')!.onSearch('000A');
    await settle();
    expect(api.options).toHaveBeenCalledWith('sourceId', { keyword: '000A', parent: undefined, inboundMode: 'FRAME' });
    await panel.change('来源单据', frame.value);
    expect(panel.form()?.quantity).toBe(frame.remaining);
    Object.assign(panel.form(), { materialBarcode: '000A', binId: '大库' });
    return { ...panel, mode };
  }
  it('清空整框来源同步撤回带入量、框码和库位', async () => {
    const { change, form } = await ready();
    await change('来源单据');
    for (const key of ['sourceId', 'quantity', 'materialBarcode', 'binId']) expect(form()[key]).toBeUndefined();
    expect(api.save).not.toHaveBeenCalled();
  });
  it.each([undefined, 'UNTESTED', 'DEVIATION', 'REENTRY'])('离开整框入库切换至 %s 不夹带旧框量', async mode => {
    const { form, mode: switchMode, change } = await ready();
    await switchMode(mode);
    await change('来源单据', '普通来源');
    expect(form().sourceId).toBe('普通来源');
    for (const key of ['quantity', 'materialBarcode', 'binId']) expect(form()[key]).toBeUndefined();
  });
  it('换框时只接受新候选的全量，未返回数量时不沿用旧框量', async () => {
    const { change, form, select } = await ready();
    const second = { value: '9007199254740999', label: '辅料检验单二', remaining: '2.03' };
    api.options.mockResolvedValueOnce({ data: [second, { value: 'other', label: '无授权数量' }] });
    await select('来源单据')!.onSearch('000B');
    await settle();
    await change('来源单据', second.value);
    expect(form().quantity).toBe('2.03');
    await change('来源单据', 'other');
    expect(form().quantity).toBeUndefined();
  });
  it('普通入库自行填入的数量仍可在普通来源间复核调整', async () => {
    const { form, change } = await mount(false, 'Inbound');
    await change('来源单据', 'A');
    form().quantity = '1.25';
    await change('来源单据', 'B');
    expect(form().quantity).toBe('1.25');
  });
  it('去掉整框方式后旧查询响应不能恢复来源候选和数量', async () => {
    const { form, mode, select } = await ready();
    let resolve!: (value: unknown) => void;
    api.options.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    const request = select('来源单据')!.onSearch('000C');
    await mode();
    resolve({ data: [frame] });
    await request;
    await settle();
    expect(select('来源单据')!.options).toEqual([]);
    expect(form().quantity).toBeUndefined();
  });
  it('既有整框单无数量权限时不更换入库方式和检验单', async () => {
    api.denied.add('supplyInbound.quantity');
    api.detail.mockResolvedValue({ data: {
      id: '20', status: 'DRAFT', version: 1, inboundMode: 'FRAME', sourceId: frame.value, quantity: frame.remaining,
    } });
    const { select, vm, root, form } = await mount(true, 'Inbound');
    await vm.detail('20');
    await settle();
    expect(form()?.sourceId).toBe(frame.value);
    expect(select('来源单据')).toBeUndefined();
    expect(all(root).some(el => el.props.placeholder === '合格入库')).toBe(false);
    expect(api.save).not.toHaveBeenCalled();
  });
  it('普通入库无数量权限时禁选整框，不影响普通入库的其他选项', async () => {
    api.denied.add('supplyInbound.quantity');
    api.detail.mockResolvedValue({ data: { id: '20', status: 'DRAFT', version: 1, sourceId: '100' } });
    const { vm, root, form } = await mount(true, 'Inbound');
    await vm.detail('20');
    await settle();
    const input = all(root).find(el => el.props.placeholder === '合格入库')!.props;
    expect(input['disabled-option']).toEqual(['FRAME']);
    input['onUpdate:value']('FRAME');
    expect(form()?.sourceId).toBe('100');
    expect(form()?.inboundMode).toBeUndefined();
  });
});
