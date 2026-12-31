import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { configs } from '/@/api/business/supply/supply-meta';
import { designColumns, rememberDefaults } from '/@/components/business/design/company-order';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { supplyListKeys, supplyTableIds } from '/@/components/business/supply/list-columns';
import SupplyList from '/@/components/business/supply/list.vue';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(), postRequest: vi.fn(), denied: new Set<string>(), captureError: vi.fn(),
  confirm: vi.fn(), warning: vi.fn(), success: vi.fn(), current: true,
  prepare: vi.fn(), discard: vi.fn(), fields: vi.fn(),
}));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/session-response', async (original) => ({
  ...await original<typeof import('/@/lib/session-response')>(), captureSession: () => ({}), isCurrentSession: () => api.current,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: api }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) },
  Modal: { confirm: api.confirm, warning: api.warning }, message: { success: api.success, warning: api.warning, loading: () => () => {} },
}));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: () => null, SearchOutlined: () => null, ReloadOutlined: () => null }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !api.denied.has(key),
    canViewField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !api.denied.has(resource + '.edit.' + key),
  }),
}));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({ dirty: ref(false), load: api.fields, prepareDetail: api.prepare, discardLoad: api.discard, design: { schema: ref(), shown: () => true } }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/source-fields.vue', () => ({ default: container('source-fields') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({
  __esModule: true,
  default: defineComponent({
    setup(_props, { attrs, expose }) {
      expose({ detail: (_id: string, show: () => void) => show() });
      return () => h('company', attrs);
    },
  }),
}));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: container('filters') }));
vi.mock('/@/components/business/supply/inspection/links.vue', () => ({ default: container('links') }));
vi.mock('/@/components/business/workday/suggestion.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/mps/source-picker.vue', () => ({ default: () => null }));
vi.mock('/@/views/business/mps/order/access', () => ({ useMpsAccess: () => ({ view: () => true }) }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('preferences') }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: container('enum') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({ setup(_props, { attrs, expose, slots }) {
    expose({ requestClose: () => true });
    return () => h('panel', attrs, attrs.open ? [h('main', slots.default?.()), h('footer', slots.footer?.({ close: attrs.onClose }))] : undefined);
  } }),
}));

const row = { id: '9007199254740993000', number: 'K001', status: 'DRAFT', version: 3 };
const path = '/admin/supply/Subject/page';
let unmount: (() => void) | undefined;
async function mount(kind = 'Subject', inventory = false, embedded = false) {
  const root = node('root');
  const app = renderer.createApp(SupplyList, { kind, inventory, embedded });
  for (const name of ['a-button', 'a-form', 'a-form-item', 'a-input', 'a-tag', 'a-space', 'a-row', 'a-card', 'a-alert', 'a-pagination', 'a-result',
    'a-select', 'a-date-picker', 'a-textarea', 'a-descriptions', 'a-descriptions-item', 'a-tab-pane', 'a-tabs', 'a-skeleton']) {
    app.component(name, container(name));
  }

  const vm = app.mount(root) as unknown as InstanceType<typeof SupplyList>;
  unmount = () => app.unmount();
  await settle();
  const props = (type: string) => all(root).find((item) => item.type === type)!.props;
  return { root, props, vm };
}

beforeEach(() => {
  vi.resetAllMocks();
  api.current = true;
  api.denied.clear();
  api.getRequest.mockResolvedValue({ data: { list: [row], total: 71 } });
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
});

describe('采购退货和未入库不良退货', () => {
  const original = { ...row, sourceId: '9007199254740993051', sourceIdLabel: '原批次', quantity: '5', bizDate: '2026-12-30',
    materialBarcode: '00083', remark: '原说明' };
  it.each(['Return', 'Reject'])('%s 换批重新确认数量，隐藏旧条码并保留备注', async kind => {
    const { root, vm, props } = await mount(kind);
    api.getRequest.mockResolvedValueOnce({ data: original });
    await vm.detail(row.id);
    await settle();
    expect(content(root)).toContain('00083');
    const source = all(root).find(item => item.type === 'a-select' && item.props.value === original.sourceId)!;
    source.props['onUpdate:value']('9007199254740993052');
    source.props.onChange('9007199254740993052');
    await settle();
    const draft = props('panel').draft;
    expect(draft.sourceId).toBe('9007199254740993052');
    expect(draft.quantity).toBeUndefined();
    expect(draft.remark).toBe(original.remark);
    expect(content(root)).not.toContain('00083');
  });
  it.each(['Return', 'Reject'])('%s 仅有来源编辑权不能移动原批数量', async kind => {
    api.denied.add('supply' + kind + '.edit.quantity');
    const { root, vm, props } = await mount(kind);
    api.getRequest.mockResolvedValueOnce({ data: original });
    await vm.detail(row.id);
    await settle();
    expect(content(root)).toContain('原批次');
    expect(props('panel').draft.quantity).toBe('5');
    expect(all(root).some(item => item.type === 'a-select' && item.props.value === original.sourceId)).toBe(false);
  });
});

describe('单据详情加载', () => {
  it.each(['Inbound', 'Receipt', 'Issue'])('%s 双击后立即可取消，主单与预读均通过前不显示内容，追溯仅在选中时加载', async (kind) => {
    const { root, props } = await mount(kind);
    let finish!: (result: unknown) => void;
    let ready!: (result: boolean) => void;
    const consume = vi.fn(() => new Promise<boolean>((resolve) => { ready = resolve; }));
    api.prepare.mockReturnValueOnce(consume);
    api.getRequest.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    props('table').customRow(row).onDblclick({});
    await settle();
    expect(api.prepare).toHaveBeenCalledExactlyOnceWith(row.id, row.version);
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/supply/' + kind + '/' + row.id);
    expect(consume).not.toHaveBeenCalled();
    expect(props('panel').open).toBe(true);
    expect(content(root)).toContain('取消加载');
    expect(props('panel').title).not.toContain('新建');
    expect(all(root).some((item) => item.type === 'a-skeleton')).toBe(true);
    const detail = { ...row, version: 4, history: [{ action: 'approve' }], movements: [] };
    finish({ data: detail });
    await settle();
    expect(consume).toHaveBeenCalledExactlyOnceWith(detail);
    expect(content(root)).not.toContain('保存草稿');
    ready(true);
    await settle();
    expect(props('panel').title).toContain(row.number);
    expect(content(root)).not.toContain('取消加载');
    expect(api.fields).not.toHaveBeenCalled();
    const links = () => all(root).find((item) => item.type === 'links');
    expect(links()).toBeUndefined();
    if (kind !== 'Issue') {
      const tabs = props('a-tabs');
      expect(tabs['active-key']).toBe('history');
      tabs['onUpdate:activeKey']('inspection');
      await settle();
      expect(links()?.props).toMatchObject({ id: row.id, kind });
      tabs['onUpdate:activeKey']('history');
      await settle();
      expect(links()).toBeUndefined();
    }
  });

  it('取消后可立即重开同一行，首轮迟到不改动内容也不触发扩展登记', async () => {
    const { root, props } = await mount('Inbound');
    let late!: (result: unknown) => void;
    const consume = vi.fn();
    api.prepare.mockReturnValueOnce(consume);
    api.getRequest.mockReturnValueOnce(new Promise((resolve) => { late = resolve; })).mockResolvedValueOnce({ data: row });
    props('table').customRow(row).onDblclick({});
    await settle();
    await click(root, '取消加载');
    expect(props('panel').open).toBe(false);
    expect(api.discard).toHaveBeenCalledOnce();
    props('table').customRow(row).onDblclick({});
    await settle();
    expect(props('panel').title).toContain(row.number);
    late({ data: { ...row, number: '旧单号' } });
    await settle();
    expect(props('panel').title).toContain(row.number);
    expect(api.fields).toHaveBeenCalledExactlyOnceWith(row.id, row.version);
    expect(consume).not.toHaveBeenCalled();
  });

  it('跨单跳转不猜测版本，响应主键不符及会话失效均不加载动态资料', async () => {
    const { vm, props } = await mount('Receipt');
    api.getRequest.mockResolvedValueOnce({ data: { ...row, id: '2' } }).mockResolvedValueOnce({ data: row });
    await vm.detail(row.id);
    expect(api.warning).toHaveBeenCalledOnce();
    api.current = false;
    await vm.detail(row.id);
    await settle();
    expect(api.warning).toHaveBeenCalledOnce();
    expect(api.prepare).not.toHaveBeenCalled();
    expect(api.fields).not.toHaveBeenCalled();
    expect(props('panel').open).toBe(false);
  });

  it('嵌入详情取消时立即通知父列表，已取消请求的迟到失败不影响下一次打开', async () => {
    const { vm, props, root } = await mount('Receipt', false, true);
    let fail!: () => void;
    api.getRequest.mockReturnValueOnce(new Promise((_resolve, reject) => { fail = () => reject(new Error('cancelled')); }));
    const released = vi.fn();
    const pending = vm.detail(row.id).then(released);
    await settle();
    await click(root, '取消加载');
    expect(released).toHaveBeenCalledOnce();
    expect(vm.busy).toBe(false);
    api.getRequest.mockResolvedValueOnce({ data: row });
    await vm.detail(row.id);
    fail();
    await pending;
    await settle();
    expect(props('panel').title).toContain(row.number);
    expect(api.prepare).not.toHaveBeenCalled();
    expect(api.fields).toHaveBeenCalledExactlyOnceWith(row.id, row.version);
  });

  it('主单读取被拒绝时释放窗口与等待状态，不登记扩展成功也不覆盖业务提示', async () => {
    const { props, vm, root } = await mount('Receipt');
    const failure = { data: { code: 30038, msg: '采购收货单已变化' } };
    const consume = vi.fn();
    api.prepare.mockReturnValueOnce(consume);
    api.getRequest.mockRejectedValueOnce(failure);
    props('table').customRow(row).onDblclick({});
    await settle();
    expect(props('panel').open).toBe(false);
    expect(vm.busy).toBe(false);
    expect(api.captureError).toHaveBeenCalledExactlyOnceWith(failure);
    expect(api.warning).not.toHaveBeenCalled();
    expect(consume).not.toHaveBeenCalled();
    expect(props('a-alert').message).toBe(failure.data.msg);
    api.getRequest.mockResolvedValueOnce({ data: row });
    await click(root, '重新加载详情');
    expect(props('panel').open).toBe(true);
    expect(props('panel').title).toContain(row.number);
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/supply/Receipt/' + row.id);
    expect(content(root)).not.toContain('重新加载详情');
  });

  it('换行后清除重读入口，旧按钮不能打开其他单据', async () => {
    const other = { ...row, id: '2' };
    api.getRequest.mockResolvedValueOnce({ data: { list: [row, other], total: 2 } }).mockRejectedValueOnce(new Error('network details'));
    const { root, props } = await mount('Inbound');
    props('table').customRow(row).onDblclick({});
    await settle();
    const retry = all(root).find((item) => item.type === 'a-button' && content(item) === '重新加载详情')!.props.onClick;
    expect(props('a-alert').message).toBe('详情加载失败，请重试');
    props('table').customRow(other).onClick({ detail: 1 });
    await settle();
    expect(content(root)).not.toContain('重新加载详情');
    await retry();
    expect(api.getRequest).toHaveBeenCalledTimes(2);
  });

  it.each([
    [{ data: { code: 30005, msg: '没有该仓库的查看权' } }, '没有该仓库的查看权'],
    [{ response: { status: 403 } }, '无权查看当前记录，请核对权限'],
    [{ data: { code: 30002 } }, '未找到当前记录，请刷新列表'],
    [{ data: { code: 30007 } }, undefined],
  ] as const)('权限不足、记录已移除或登录失效时不提示重复读取 %s', async (failure, reason) => {
    const { props, root } = await mount('Receipt');
    api.getRequest.mockRejectedValueOnce(failure);
    props('table').customRow(row).onDblclick({});
    await settle();
    expect(all(root).find((item) => item.type === 'a-alert')?.props.message).toBe(reason);
    expect(content(root)).not.toContain('重新加载详情');
    expect(props('panel').open).toBe(false);
  });
});

describe('工价逐单批量审核', () => {
  async function selectRates(submitted = '已提交') {
    const list = [1, 2, 3].map(i => ({ ...row, id: '900719925474099300' + i, number: 'R00' + i, version: i - 1, submitted }));
    api.getRequest.mockResolvedValue({ data: { list, total: list.length } });
    const { root, props } = await mount('Rate');
    props('table').rowSelection.onChange(list.map(r => r.id).reverse());
    await settle();
    const button = (name: string) => all(root).find(item => item.type === 'a-button' && content(item).trim() === name);
    return { list, props, button, approve: () => button('批量审核')!.props.onClick() };
  }
  it('按列表顺序串行审核直接草稿，仅发送原始 ID 和版本，重复点击和重复确认都不重发', async () => {
    const { list, props, approve, button } = await selectRates('');
    expect(button('批量审核')!.props.disabled).toBe(false);
    expect(button('工价财审')!.props.disabled).toBe(true);
    expect(button('批量工价财审')).toBeUndefined();
    let resolve!: () => void;
    api.postRequest.mockReturnValueOnce(new Promise<void>(done => { resolve = done; }));
    const pending = approve();
    approve();
    expect(api.confirm).toHaveBeenCalledOnce();
    const confirm = api.confirm.mock.calls[0][0];
    expect(confirm.title).toContain('3 条');
    expect(confirm.content).toContain('逐张审核');
    confirm.onOk();
    confirm.onOk();
    await settle();
    expect(api.postRequest).toHaveBeenCalledOnce();
    resolve();
    await pending;
    await settle();
    expect(api.postRequest.mock.calls).toEqual(list.map(({ id, version }) => ['/admin/supply/Rate/transitions/approve', { id, version }]));
    expect(api.success).toHaveBeenCalledWith('已审核工价 3 条');
    expect(api.getRequest).toHaveBeenCalledTimes(2);
    expect(props('table').rowSelection.selectedRowKeys).toEqual([]);
  });
  it.each([
    [{ data: { code: 30038, msg: '版本已变化' } }, '审核失败。版本已变化'],
    [{ data: { code: 30004 } }, '结果未知'],
    [new Error('timeout'), '结果未知'],
  ] as const)('第二张中止后准确区分成功、异常与未处理，刷新且不重放 %s', async (failure, reason) => {
    const { approve, props } = await selectRates();
    api.postRequest.mockResolvedValueOnce({}).mockRejectedValueOnce(failure);
    const pending = approve();
    api.confirm.mock.calls[0][0].onOk();
    await pending;
    await settle();
    expect(api.postRequest).toHaveBeenCalledTimes(2);
    const text = api.warning.mock.calls[0][0].content.children;
    expect(text).toContain('已成功 1 张 R001');
    expect(text).toContain('「R002」' + reason);
    expect(text).toContain('未处理 1 张 R003');
    expect(api.success).not.toHaveBeenCalled();
    expect(api.getRequest).toHaveBeenCalledTimes(2);
    expect(props('table').rowSelection.selectedRowKeys).toEqual([]);
  });
  it.each(['版本', '权限'])('确认前%s变化时整批未处理，禁看编号时按序号提示', async change => {
    api.denied.add('supplyRate.number');
    const { list, approve } = await selectRates();
    const pending = approve();
    expect(api.confirm.mock.calls[0][0].content).not.toContain('R001');
    if (change === '版本') list[2].version++;
    else api.denied.add('supply:rate:approve');
    api.confirm.mock.calls[0][0].onOk();
    await pending;
    expect(api.postRequest).not.toHaveBeenCalled();
    const text = api.warning.mock.calls[0][0].content.children;
    expect(text).toContain('未处理 3 张');
    expect(text).not.toContain('R00');
  });
  it('取消确认释放锁，首张后会话失效时不继续、不提示、不刷新', async () => {
    const { approve } = await selectRates();
    const cancel = approve();
    api.confirm.mock.calls[0][0].onCancel();
    await cancel;
    expect(api.postRequest).not.toHaveBeenCalled();
    api.postRequest.mockImplementationOnce(() => { api.current = false; });
    const pending = approve();
    api.confirm.mock.calls[1][0].onOk();
    await pending;
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.success).not.toHaveBeenCalled();
    expect(api.warning).not.toHaveBeenCalled();
    expect(api.getRequest).toHaveBeenCalledOnce();
  });
  it('含未提交单据时禁用批审，送审及退回仍为单笔操作', async () => {
    const { button, approve } = await selectRates('未提交');
    expect(button('批量审核')!.props.disabled).toBe(true);
    expect(button('批量提交')).toBeUndefined();
    expect(button('批量驳回')).toBeUndefined();
    await approve();
    expect(api.confirm).not.toHaveBeenCalled();
    expect(api.postRequest).not.toHaveBeenCalled();
  });
});

describe('供应列表和库存台账', () => {
  it('工价仅按当前草稿状态提供送审、审核和退回，驳回与撤回独立授权', async () => {
    const waiting = { ...row, submitted: '已提交' };
    const draft = { ...row, id: '9007199254740993001', submitted: '未提交' };
    api.denied.add('supply:rate:unsubmit');
    api.getRequest.mockResolvedValueOnce({ data: { list: [waiting, draft], total: 2 } });
    const { props, root } = await mount('Rate');
    const action = (name: string) => all(root).find((item) => item.type === 'a-button' && content(item).trim() === name);
    props('table').rowSelection.onChange([draft.id]);
    await settle();
    expect(action('提交')?.props.disabled).toBe(false);
    expect(action('审核')?.props.disabled).toBe(true);
    expect(action('驳回')?.props.disabled).toBe(true);
    expect(action('撤回')).toBeUndefined();
    props('table').rowSelection.onChange([waiting.id]);
    await settle();
    expect(action('审核')?.props.disabled).toBe(false);
    expect(action('驳回')?.props.disabled).toBe(false);
    expect(action('提交')?.props.disabled).toBe(true);
    expect(action('作废')?.props.disabled).toBe(true);
    expect(configs.Rate.write).not.toContain('submitted');
  });

  it('已审核的工价独立财审，财审后禁止直接冲销，操作名称与入库分开', async () => {
    const approved = { ...row, status: 'APPROVED', financeChecked: false };
    const checked = { ...approved, id: '9007199254740993001', financeChecked: true };
    api.getRequest.mockResolvedValueOnce({ data: { list: [approved, checked], total: 2 } });
    const { props, root } = await mount('Rate');
    const action = (name: string) => all(root).find((item) => item.type === 'a-button' && content(item).trim() === name);
    props('table').rowSelection.onChange([approved.id]);
    await settle();
    expect(action('工价财审')?.props.disabled).toBe(false);
    expect(action('撤销工价财审')?.props.disabled).toBe(true);
    expect(action('入库财审')).toBeUndefined();
    props('table').rowSelection.onChange([checked.id]);
    await settle();
    expect(action('冲销')?.props.disabled).toBe(true);
    expect(action('工价财审')?.props.disabled).toBe(true);
    expect(action('撤销工价财审')?.props.disabled).toBe(false);
  });

  it('未开启工价送审时沿用草稿直接审核', async () => {
    const { props, root } = await mount('Rate');
    props('table').rowSelection.onChange([row.id]);
    await settle();
    const action = (name: string) => all(root).find((item) => item.type === 'a-button' && content(item).trim() === name);
    expect(action('审核')?.props.disabled).toBe(false);
    expect(action('提交')).toBeUndefined();
    expect(action('驳回')).toBeUndefined();
  });

  it('各单据的偏好编号全局独立，授权列不含版本明细，库存只显示台账字段', () => {
    const ids = Object.values(TABLE_ID_CONST).flatMap((group) => Object.values(group));
    const kinds = Object.keys(configs).filter((k) => !/^(Fabric|Accessory)(Quality|Delivery)$|^Schedule$/.test(k));
    expect(Object.keys(supplyTableIds).sort()).toEqual([...kinds, 'Inventory'].sort());
    for (const id of Object.values(supplyTableIds)) expect(ids.filter((candidate) => candidate === id)).toHaveLength(1);
    for (const kind of kinds) {
      const { read } = configs[kind];
      expect(supplyListKeys(configs[kind], false, (key) => key !== 'remark').sort())
        .toEqual(read.filter((key) => key !== 'remark' && key !== 'revision').sort());
    }
    expect(supplyListKeys(configs.Inbound, true, (key) => key !== 'binId')).toEqual([
      'materialId', 'balance', 'available', 'unit', 'warehouseId', 'batch', 'spec', 'color',
    ]);
  });

  it('凭证科目使用跨页排序筛选；动态条件共存，重置保留条数并清除两类条件', async () => {
    const { root, props } = await mount();
    expect(props('preferences')['table-id']).toBe(supplyTableIds.Subject);
    expect(props('table').columns.every((column: { headerQuery: boolean }) => column.headerQuery === true)).toBe(true);
    const extensionFilter = '{"extra":["A"]}';
    props('filters').onApplyDefaults({ keyword: 'K', status: 'APPROVED' }, extensionFilter);
    await settle();
    props('a-pagination').onChange(3, 50);
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith(path, expect.objectContaining({ pageNum: 3, pageSize: 50, extensionFilter }));
    const headerFilters = [{ field: 'category', value: '资产' }];
    const headerSort = { field: 'createTime', asc: false };
    Object.assign(props('table').query, { headerFilters, headerSort });
    props('table').onQueryChange();
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith(path, {
      pageNum: 1, pageSize: 50, keyword: 'K', status: 'APPROVED', extensionFilter, headerFilters, headerSort,
    });
    await click(root, '重置');
    expect(api.getRequest).toHaveBeenLastCalledWith(path, {
      pageNum: 1, pageSize: 50, extensionFilter: undefined, headerFilters: undefined, headerSort: undefined,
    });
  });

  it('隐藏当前查排列后回到首页，保留可见列和动态字段的条件', async () => {
    const { props } = await mount();
    const extensionFilter = '{"extra":["A"]}';
    const keep = { field: 'number', value: 'ABC' };
    Object.assign(props('table').query, {
      pageNum: 3, extensionFilter,
      headerSort: { field: 'createTime', asc: false },
      headerFilters: [keep, { field: 'category', value: '资产' }],
    });
    api.getRequest.mockClear();
    props('preferences')['onUpdate:modelValue']([{ dataIndex: 'number' }]);
    await settle();
    expect(api.getRequest).toHaveBeenCalledExactlyOnceWith(path, expect.objectContaining({
      pageNum: 1, headerFilters: [keep], extensionFilter, headerSort: undefined,
    }));
    props('preferences')['onUpdate:modelValue']([{ dataIndex: 'number', width: 250 }]);
    await settle();
    expect(api.getRequest).toHaveBeenCalledTimes(1);
  });

  it('收回查看和审核授权后，列偏好回写不能恢复禁看列，审核按钮不可见', async () => {
    api.denied.add('supplySubject.category');
    api.denied.add('supply:subject:approve');
    const { props, root } = await mount();
    expect(content(root)).not.toContain('审核');
    const next = [{ dataIndex: 'category' }, { dataIndex: 'id' }, { dataIndex: 'number' }];
    props('preferences')['onUpdate:modelValue'](next);
    await settle();
    expect(props('table').columns).toEqual([{ dataIndex: 'number' }]);
  });

  it('个人仅保留动态列时，公司设计仍可找回原授权列', async () => {
    const { props } = await mount();
    const original = props('table').columns;
    props('preferences')['onUpdate:modelValue'](rememberDefaults([], original));
    await settle();
    expect(props('table').columns).toHaveLength(0);
    expect(designColumns(props('table').columns)).toEqual(original);
  });

  it('无编号查看权限时不展示编号搜索，保存过的关键字也不得带入请求', async () => {
    api.denied.add('supplySubject.number');
    const { props, root } = await mount();
    expect(all(root).some((item) => item.type === 'a-input')).toBe(false);
    props('filters').onApplyDefaults({ keyword: 'K001', status: 'APPROVED' });
    await settle();
    const request = api.getRequest.mock.calls.at(-1)?.[1];
    expect(request.status).toBe('APPROVED');
    expect(request.keyword).toBeUndefined();
  });

  it.each([true, false])('台账和采购入库按流水展示可见来源，原单缺权时不补猜单号，台账模式 %s', async (inventory) => {
    const { props, root } = await mount('Inbound', inventory);
    const detail = { ...row, status: 'POSTED', movements: [
      { time: '2026-12-31 08:00:00', action: 'stock-revout', delta: '2.3', movementSource: '库存调拨单 · DB001', recordId: '77', sourceKind: 'transfer' },
      { time: '2026-12-31 08:00:00', action: 'stock-out', delta: '-2.3' },
      { time: '2026-12-31 07:59:00', action: 'coop-reverse', delta: '-0.01', movementSource: '外协退料单 · 00005' },
    ] };
    api.getRequest.mockResolvedValueOnce({ data: inventory ? { list: [detail], total: 1 } : detail });
    props('table').customRow(row).onDblclick({});
    await settle();
    const movements = all(root).find((item) => item.type === 'table' &&
      (item.props['table-id'] ?? item.props.tableId) === TABLE_ID_CONST.EMBEDDED.SUPPLY_MOVEMENTS)!.props;
    expect(movements.columns.map((column: { title: string }) => column.title)).toEqual(['操作时间', '处理动作', '来源单据', '库存变化']);
    const entries = movements['data-source'] ?? movements.dataSource;
    expect(entries).toEqual([
      { _key: '0', time: '2026-12-31 08:00:00', action: '出库冲销', movementSource: '库存调拨单 · DB001', delta: '2.3' },
      { _key: '1', time: '2026-12-31 08:00:00', action: '出库过账', movementSource: '—', delta: '-2.3' },
      { _key: '2', time: '2026-12-31 07:59:00', action: '外协冲销', movementSource: '外协退料单 · 00005', delta: '-0.01' },
    ]);
  });

  it.each(['旧服务', '空白单号', 'supplyInbound.batch', 'basic:warehouse:query', 'supplyInbound.quantity', 'supplyInbound.materialId'])(
    '%s 仍保留原流水，隐藏来源列和单号', async (mode) => {
      if (!['旧服务', '空白单号'].includes(mode)) api.denied.add(mode);
      const { props, root } = await mount('Inbound', true);
      const movement = { action: 'post', delta: '1', time: '2026-12-31 07:50:00',
        ...(mode === '旧服务' ? {} : { movementSource: mode === '空白单号' ? '   ' : '采购入库 · RK1' }) };
      api.getRequest.mockResolvedValueOnce({ data: { list: [{ ...row, movements: [movement] }], total: 1 } });
      props('table').customRow(row).onDblclick({});
      await settle();
      const movements = all(root).find((item) => item.type === 'table' &&
        (item.props['table-id'] ?? item.props.tableId) === TABLE_ID_CONST.EMBEDDED.SUPPLY_MOVEMENTS)!.props;
      expect(movements.columns.map((column: { key: string }) => column.key)).toEqual(['time', 'action', 'delta']);
      expect((movements['data-source'] ?? movements.dataSource)[0]).not.toHaveProperty('movementSource');
    }
  );

  it('能查采购入库却不能查库存时，不显示返回值中的来源单据', async () => {
    api.denied.add('supply:inbound:inventory');
    const { props, root } = await mount('Inbound');
    const movements = [{ time: '2026-12-31 09:00:00', action: 'post', delta: '1', movementSource: '采购入库 · RK1' }];
    api.getRequest.mockResolvedValueOnce({ data: { ...row, status: 'POSTED', movements } });
    props('table').customRow(row).onDblclick({});
    await settle();
    const table = all(root).find((item) => item.type === 'table' &&
      (item.props['table-id'] ?? item.props.tableId) === TABLE_ID_CONST.EMBEDDED.SUPPLY_MOVEMENTS)!.props;
    expect(table.columns.map((column: { key: string }) => column.key)).toEqual(['time', 'action', 'delta']);
    expect((table['data-source'] ?? table.dataSource)[0]).not.toHaveProperty('movementSource');
  });

  it('入库切换库存使用独立偏好并清空单据条件，仓库权限控制台账列', async () => {
    api.denied.add('basic:warehouse:query');
    const { props, root } = await mount('Inbound');
    props('filters').onApplyDefaults({ status: 'POSTED' }, '{"extra":["A"]}');
    await settle();
    expect(props('preferences')['table-id']).toBe(supplyTableIds.Inbound);
    await click(root, '库存台账');
    expect(props('preferences')['table-id']).toBe(supplyTableIds.Inventory);
    expect(props('filters').module).toBe('supplyInventory');
    expect(props('table').columns.map((column: { dataIndex: string }) => column.dataIndex))
      .toEqual(['materialId', 'balance', 'available', 'unit', 'batch', 'spec', 'color']);
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/supply/Inbound/inventory', {
      pageNum: 1, pageSize: props('table').query.pageSize, extensionFilter: undefined, headerSort: undefined, headerFilters: undefined,
    });
    await click(root, '返回入库单');
    expect(props('filters').module).toBe('supplyInbound');
  });

  it('无库存查询权限时不调用台账', async () => {
    api.denied.add('supply:inbound:inventory');
    const { props } = await mount('Inbound', true);
    expect(props('a-result').status).toBe('403');
    expect(api.getRequest).not.toHaveBeenCalled();
  });

  it.each([
    ['采购批次', true, true, true],
    ['内部批次', undefined, true, false],
    ['采购查询权已撤回', true, false, false],
  ] as const)('库存台账打开%s时按详情授权决定是否加载入库扩展', async (_, flag, query, visible) => {
    if (!query) api.denied.add('supply:inbound:query');
    const { props, root } = await mount('Inbound', true);
    api.getRequest.mockResolvedValueOnce({ data: { list: [{ id: row.id, canReadInboundExtensions: flag }], total: 1 } });
    props('table').rowSelection.onChange([row.id]);
    await settle();
    await click(root, '详情');
    expect(props('panel').open).toBe(true);
    const source = all(root).find((item) => item.type === 'source-fields');
    if (visible) expect(source?.props).toMatchObject({ module: 'supplyInventory', id: row.id });
    else expect(source).toBeUndefined();
  });

  it('多选不能直接审核或查看详情，单选详情使用原始长整型文本并显示页内位置', async () => {
    const other = { ...row, id: '9007199254740993001' };
    api.getRequest.mockResolvedValueOnce({ data: { list: [row, other], total: 2 } }).mockResolvedValueOnce({ data: other });
    const { props, root } = await mount();
    const disabled = (name: string) => all(root).find((item) => item.type === 'a-button' && content(item).trim() === name)?.props.disabled;
    props('table').rowSelection.onChange([row.id, other.id]);
    await settle();
    expect(disabled('详情')).toBe(true);
    expect(disabled('审核')).toBe(true);
    props('table').rowSelection.onChange([other.id]);
    await settle();
    expect(disabled('审核')).toBe(false);
    await click(root, '详情');
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/supply/Subject/' + other.id);
    expect(props('panel').navigation.position).toBe('2 / 2');
  });

  it('切换筛选后加载失败时移除旧表格，刷新可恢复', async () => {
    const { props, root } = await mount();
    api.getRequest.mockRejectedValueOnce(new Error('load'));
    props('table').onQueryChange();
    await settle();
    expect(all(root).some((item) => item.type === 'table')).toBe(false);
    expect(props('a-alert').type).toBe('error');
    await props('preferences').refresh();
    await settle();
    expect(props('table')['data-source']).toEqual([row]);
  });
});
