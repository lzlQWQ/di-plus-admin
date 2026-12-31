import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, reactive, ref, type App } from 'vue';
import { all, click, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import type { Action, Lot, SampleRecord } from '/@/api/business/mps/sample/sample-model';
import { mpsSampleApi } from '/@/api/business/mps/sample/sample-api';
import { COMMON_SELECT_LOADER_MAP } from '/@/components/system/common-select/loaders';
import { above, availableUnits, buildReturn, changes, draftOf, lotIssue, useSampleAccess, validQuantity } from '../access';
import { sampleReference } from '../references';
import SampleForm from '../form.vue';
import SampleList from '../list.vue';

const api = vi.hoisted(() => ({
  get: vi.fn(), post: vi.fn(), put: vi.fn(), remove: vi.fn(), user: vi.fn(), success: vi.fn(), warning: vi.fn(),
  current: vi.fn(), modal: vi.fn(), reset: vi.fn(), load: vi.fn(), validate: vi.fn(), attach: vi.fn(),
}));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get, postRequest: api.post, putRequest: api.put, deleteRequest: api.remove }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: api.user }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: api.current }));
vi.mock('ant-design-vue', () => ({
  Modal: { confirm: api.modal }, theme: { useToken: () => ({ token: ref({}) }) },
  message: { warning: api.warning, success: api.success, info: vi.fn() },
}));
vi.mock('@ant-design/icons-vue', () => ({
  DownOutlined: () => null, UpOutlined: () => null, PlusOutlined: () => null, SearchOutlined: () => null, ReloadOutlined: () => null,
}));
vi.mock('/@/constants/common-const', () => ({ PAGE_SIZE: 20, PAGE_SIZE_OPTIONS: [20, 50], showTableTotal: vi.fn() }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    design: { schema: ref(), shown: (key: string) => !formHidden.has(key), values: ref({}), actionConfig: () => undefined },
    ready: ref(true), dirty: fieldsDirty, problem: ref(''), validate: api.validate, load: api.load,
    attach: api.attach, discardLoad: vi.fn(),
  }),
}));
vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: () => ({ schema: ref(), filters: ref({}), activeCount: ref(0), searchable: ref([]) }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: defineComponent({
  setup(_, { expose, attrs }) {
    const arranged = computed(() => (attrs.columns as { dataIndex: string }[]).filter(c => !companyHidden.has(c.dataIndex)));
    expose({ detail: (_: string, open: () => void) => open(), referencesReady: true, arranged });
    return () => h('company');
  },
}) }));
vi.mock('/@/components/business/design/field-filters.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/filter-pins.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/filter-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('columns') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('common') }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: container('enum') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots, expose }) {
      expose({ resetChanges: api.reset, requestClose: () => { (attrs.onClose as () => void)(); return true; } });
      return () => h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.()] : []);
    },
  }),
}));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({ default: container('section') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      return () => {
        const rows = (attrs['data-source'] || attrs.dataSource) as Record<string, unknown>[];
        const cols = attrs.columns as { dataIndex: string }[];
        return h('table', attrs, rows.flatMap(record => cols.map(column =>
          slots.bodyCell?.({ record, column, text: record[column.dataIndex] }))));
      };
    },
  }),
}));

const fieldsDirty = ref(false);
const base = '/admin/mps/sample';
const id = '9223372036854775805', second = '9223372036854775806', employee = '9223372036854775807';
const loan = (key = id): SampleRecord => ({
  id: key, version: 3, number: key === id ? 'DEMO-借甲' : 'DEMO-借乙', kind: 'LOAN', status: 'APPROVED', quantity: '5',
  remainingQuantity: '4.00', returnedQuantity: '1', employeeId: employee, employeeName: '借还员', warehouseId: '31',
  date: '2026-12-31', purpose: 'PHOTO', warehouseName: '成品仓', lotId: '52', lotName: '批次甲',
  mpsLineId: '72', mpsLineName: '制单甲', styleId: '21', styleName: '款号甲', skuId: '73', skuName: '规格甲', size: 'M', color: '红',
});
const source = (): Lot => ({
  value: '52', label: '批次甲', lotName: '批次甲', available: '7.00', mpsLineId: '72', mpsLineName: '制单甲',
  styleId: '21', styleName: '款号甲', skuId: '73', skuName: '规格甲', size: 'M', color: '红',
});
const denied = reactive(new Set<string>());
const companyHidden = reactive(new Set<string>());
const formHidden = reactive(new Set<string>());
const user = reactive({
  permissionsReady: true, permissionVersion: 1, loginStamp: 'test', fieldPermissionMap: {},
  dynamicResources: new Set<string>(),
  hasPermission: (key: string) => !denied.has(key),
  canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
  canEditField: (resource: string, key: string) => !denied.has(resource + ':edit.' + key),
});
type Panel = InstanceType<typeof SampleForm>;
let app: App;
let root: TestNode;
let detail: Panel;
let records: SampleRecord[];
function mount(list = false) {
  root = node('root');
  app = renderer.createApp(list ? SampleList : SampleForm);
  for (const name of ['a-alert', 'a-modal', 'a-form', 'a-row', 'a-form-item', 'a-input', 'a-input-search', 'a-date-picker', 'a-range-picker',
    'a-textarea', 'a-button', 'a-tag', 'a-checkbox', 'a-space', 'a-card', 'a-pagination', 'a-spin']) app.component(name, container(name));
  detail = app.mount(root) as unknown as Panel;
}
const button = (label: string) => all(root).find(item => item.type === 'a-button' && content(item).trim() === label);
const control = (label: string) => all(root).find(item => item.props['aria-label'] === label)!;
async function fill(label: string, value: string | undefined) {
  control(label).props['onUpdate:value'](value);
  control(label).props.onChange?.(value);
  await settle();
}
async function confirm() {
  const modal = api.modal.mock.calls.at(-1)![0];
  await modal.onOk();
  modal.afterClose();
  await settle();
}
beforeEach(() => {
  records = [loan(), loan(second)];
  denied.clear();
  formHidden.clear();
  companyHidden.clear();
  user.dynamicResources.clear();
  fieldsDirty.value = false;
  user.permissionVersion++;
  api.user.mockReturnValue(user);
  api.validate.mockReturnValue(true);
  api.current.mockReturnValue(true);
  api.load.mockImplementation(() => { fieldsDirty.value = false; });
  api.attach.mockImplementation((body: object) => fieldsDirty.value ? { ...body, extensions: { test: ['0'] } } : body);
  api.modal.mockReturnValue({ destroy: vi.fn() });
  api.get.mockImplementation(async (url: string, query?: { ids?: string }) => {
    const module = /^\/admin\/pageFields\/(\w+)\/references$/.exec(url)?.[1];
    if (module) return { data: {
      columns: [{ code: 'ext_1', label: '补充' }],
      rows: (query?.ids?.split(',') ?? []).map(key => ({ id: key, values: { ext_1: module + '·' + key } })),
    } };
    if (url === base + '/lots') return { data: [source()] };
    if (url === base + '/page') return { data: { list: records, total: records.length } };
    return { data: records.find(row => url === base + '/' + row.id) };
  });
});
afterEach(() => {
  app?.unmount();
  api.post.mockReset();
  api.put.mockReset();
  api.remove.mockReset();
});

describe('制单样衣账的接口与字段', () => {
  it('限定人员和仓库选择上下文，批次单独按仓库浏览', async () => {
    api.get.mockResolvedValueOnce({ data: [{ value: employee, label: '经办人' }] });
    await COMMON_SELECT_LOADER_MAP.mpsSampleEmployee({ keyword: '办' });
    expect(api.get).toHaveBeenCalledWith(base + '/options', { field: 'employeeId', keyword: '办', selectedId: undefined });
    api.get.mockResolvedValueOnce({ data: [] });
    await COMMON_SELECT_LOADER_MAP.mpsSampleWarehouse({ keyword: '成品' });
    expect(api.get).toHaveBeenCalledWith(base + '/options', { field: 'warehouseId', keyword: '成品', selectedId: undefined });
    await mpsSampleApi.lots({ warehouseId: id, selectedId: second });
    expect(api.get).toHaveBeenCalledWith(base + '/lots', { warehouseId: id, selectedId: second });
  });
  it('已选项精确补查不覆盖改选列表', async () => {
    api.get.mockResolvedValueOnce({ data: [{ value: '10', label: '新仓' }] })
      .mockResolvedValueOnce({ data: [{ value: second, label: '历史仓' }, { value: '9', label: '无关仓' }] });
    const list = await COMMON_SELECT_LOADER_MAP.mpsSampleWarehouse({ keyword: '新', selectedId: second });
    expect(api.get).toHaveBeenNthCalledWith(2, base + '/options', { field: 'warehouseId', selectedId: second });
    expect(list.map(entry => entry.value)).toEqual(['10', second]);
  });
  it('小数库存保留原精度，按整件判断借用上限', () => {
    const { view } = useSampleAccess();
    expect(lotIssue({ ...source(), available: '0.999' }, view)).toContain('可用数量');
    expect(lotIssue({ ...source(), available: '1.5000000' }, view)).toBe('');
    expect(above('1', availableUnits('1.50'))).toBe(false);
    expect(above('2', availableUnits('1.50'))).toBe(true);
    expect(above('999999999999', availableUnits('999999999998.999999999999'))).toBe(true);
  });
  it('审核、反审核和删除仅提交定位与版本', async () => {
    for (const action of ['approve', 'revoke', 'delete'] as Action[]) await mpsSampleApi.transition(action, records);
    const batch = { records: [{ id, version: 3 }, { id: second, version: 3 }] };
    expect(api.put).toHaveBeenCalledWith(base + '/approvals', batch);
    expect(api.put).toHaveBeenCalledWith(base + '/revocations', batch);
    expect(api.remove).toHaveBeenCalledWith(base, batch);
  });
  it('保留原始长主键，空数量为整单归还，可逐单指定部分件数', () => {
    expect(buildReturn(records, { date: '2026-12-31', employeeId: employee, remark: '  备注  ' }, { [second]: '2' }, false, false))
      .toEqual({ date: '2026-12-31', employeeId: employee, records: [{ id, version: 3 }, { id: second, version: 3, quantity: '2' }] });
    expect(buildReturn(records, { date: '2026-12-31', employeeId: employee }, { [id]: '5' }, true, true)).toContain('第 1 张');
  });
  it.each(['-1', '0', '0001', '12.5', '1000000000000', '1e5'])('拒绝件数 %s', value => {
    expect(validQuantity(value)).toBe(false);
    expect(validQuantity('999999999999')).toBe(true);
  });
  it('已审借出、至多五张、排除重复单据和用完余额', () => {
    const { actionIssue } = useSampleAccess();
    expect(actionIssue('return', records)).toBe('');
    expect(actionIssue('return', [loan(), loan()])).toContain('重复');
    expect(actionIssue('return', Array.from({ length: 6 }, (_, index) => loan('1' + index)))).toContain('5');
    expect(actionIssue('return', [{ ...loan(), remainingQuantity: '0.000' }])).toContain('待还');
    expect(actionIssue('return', [{ ...loan(), kind: 'RETURN' }])).toContain('借出单');
    expect(actionIssue('return', [{ ...loan(), status: 'DRAFT' }])).toContain('已审核');
    expect(actionIssue('revoke', records)).toContain('归还');
  });
  it('归还与库存审撤分别授权，部分批次字段隐藏时不可回填', () => {
    const { canBrowse, newIssue, autoIssue, view, actionIssue } = useSampleAccess();
    denied.add('stock:otherin:post');
    expect(newIssue(true)).toBe('');
    expect(autoIssue()).toContain('入库');
    denied.add('stock:otherout:reverse');
    expect(actionIssue('revoke', [{ ...loan(), returnedQuantity: '0' }])).toContain('冲销');
    denied.add('mpsSample.po');
    expect(lotIssue({ ...source(), po: '只限持权者' }, view)).toContain('查看权');
    expect(lotIssue(source(), view)).toBe('');
    denied.add('product:item:queryFormalItem');
    denied.add('product:item:queryDesignItem');
    expect(canBrowse()).toBe(false);
    expect(newIssue()).toContain('成品批次');
    denied.add('mpsSampleCreate:edit.sourceId');
    expect(newIssue(true)).toContain('原借出单');
  });
  it.each(['kind', 'quantity', 'returnedQuantity'])('不可由隐藏的 %s 推断待还数量', key => {
    const { view, actionIssue } = useSampleAccess();
    denied.add('mpsSample.' + key);
    expect(view('remainingQuantity')).toBe(false);
    expect(actionIssue('return', records)).toBeTruthy();
    if (key === 'kind') expect(view('returnedQuantity')).toBe(false);
  });
  it('只由送检改为拍照时清空已填的送检类型，归还草稿不可改来源', () => {
    const { view, canEdit } = useSampleAccess();
    const row = { ...loan(), kind: 'RETURN', status: 'DRAFT' } as SampleRecord;
    const before = draftOf({ ...loan(), purpose: 'INSPECTION', inspection: 'HQ' }, view);
    expect(changes({ ...before, purpose: 'PHOTO' }, before, () => true)).toEqual({ purpose: 'PHOTO', inspection: null });
    expect(changes({ ...before, quantity: '3', warehouseId: '33', lotId: '45', purpose: 'PHOTO' }, before, key => canEdit(key, row)))
      .toEqual({ quantity: '3' });
    denied.add('systemUser.realName');
    expect(draftOf(row, view).employeeId).toBeUndefined();
  });
});

describe('样衣账引用与目标字段联动', () => {
  const refs = (module: string) => '/admin/pageFields/' + module + '/references';
  const table = () => all(root).find(item => item.type === 'table')!;
  const columns = () => table().props.columns as { title: string; reference?: boolean; companyDisplay: (row: SampleRecord) => string }[];
  const column = (title: string) => columns().find(col => col.title === title + '·补充');
  const returned = (): SampleRecord => ({
    ...loan(second), kind: 'RETURN', number: 'DEMO-还乙', sourceId: id, sourceName: 'DEMO-借甲', stockId: '77', stockName: 'DEMO-入乙',
  });

  it('无关联标签、行键冒充主键、原单指向自身或方向不符时不生成读取键', () => {
    const item = returned();
    expect(sampleReference('loan', item)).toBe(id);
    expect(sampleReference('loan', { ...item, sourceId: second })).toBeUndefined();
    expect(sampleReference('loan', { ...item, id: undefined })).toBeUndefined();
    expect(sampleReference('loan', { ...item, sourceName: '—' })).toBeUndefined();
    expect(sampleReference('loan', { ...item, kind: 'LOAN' })).toBeUndefined();
    expect(sampleReference('style', { ...item, styleId: undefined })).toBeUndefined();
    expect(sampleReference('bin', { ...item, binId: '32', binName: '32' })).toBeUndefined();
    expect(sampleReference('inbound', item)).toBe('77');
    expect(sampleReference('outbound', item)).toBeUndefined();
    expect(sampleReference('outbound', { ...item, kind: undefined })).toBeUndefined();
    expect(sampleReference('returning', item)).toBeUndefined();
  });
  it('主列表按公司及个人显示原列取值，借出和归还的同键库存不串行，隐藏后旧回调失效', async () => {
    user.dynamicResources = new Set(['mpsSample', 'productItem', 'basicLocation', 'basicWarehouse', 'stockOtherout', 'stockOtherin']);
    records = [{ ...loan(), binId: '25', binName: '库位甲', stockId: '77', stockName: 'DEMO-出甲' }, returned()];
    companyHidden.add('styleName');
    mount(true);
    await settle();
    const settings = all(root).find(item => item.type === 'columns')!;
    expect(api.get).toHaveBeenCalledTimes(1);
    settings.props.onColumnsState([{ columnKey: 'sourceName', showFlag: false }]);
    await settle();
    expect(column('原借出单')).toBeUndefined();
    expect(column('款号')).toBeUndefined();
    expect(column('库位')?.companyDisplay(records[0])).toBe('basicLocation·25');
    expect(column('仓库')?.companyDisplay(records[0])).toBe('basicWarehouse·31');
    expect(column('其他出库单')?.companyDisplay(records[0])).toBe('stockOtherout·77');
    expect(column('其他入库单')?.companyDisplay(records[0])).toBe('—');
    expect(column('其他出库单')?.companyDisplay(records[1])).toBe('—');
    expect(column('其他入库单')?.companyDisplay(records[1])).toBe('stockOtherin·77');
    settings.props.onColumnsState([]);
    companyHidden.clear();
    await settle();
    expect(api.get).toHaveBeenCalledWith(refs('mpsSample'), { ids: id, view: 'list' });
    expect(api.get).toHaveBeenCalledWith(refs('productItem'), { ids: '21', view: 'list' });
    const old = column('原借出单')!;
    expect(old.companyDisplay(records[0])).toBe('—');
    expect(old.companyDisplay(records[1])).toBe('mpsSample·' + id);
    companyHidden.add('sourceName');
    expect(old.companyDisplay(records[1])).toBe('—');
    await settle();
    expect(column('原借出单')).toBeUndefined();
    denied.add('mpsSample.kind');
    await settle();
    expect(column('其他入库单')).toBeUndefined();
    expect(column('其他出库单')).toBeUndefined();
    expect(records.some(row => Object.keys(row).some(k => k.startsWith('reference.')))).toBe(false);
  });
  it('归还详情只读原借出单及其他入库单，隐藏或撤权后立即收回', async () => {
    user.dynamicResources = new Set(['mpsSample', 'stockOtherout', 'stockOtherin', 'basicWarehouse']);
    records = [returned()];
    mount();
    await detail.showModal(second);
    await settle();
    expect(api.get).toHaveBeenCalledWith(refs('mpsSample'), { ids: id, view: 'detail' });
    expect(content(root)).toContain('原借出单·补充');
    expect(content(root)).toContain('mpsSample·' + id);
    expect(content(root)).toContain('stockOtherin·77');
    expect(content(root)).toContain('basicWarehouse·31');
    expect(content(root)).not.toContain('stockOtherout');
    formHidden.add('sourceId');
    denied.add('stockOtherin.number');
    await settle();
    expect(content(root)).not.toContain('mpsSample·');
    expect(content(root)).not.toContain('stockOtherin·');
    expect(api.post).not.toHaveBeenCalled();
    expect(api.put).not.toHaveBeenCalled();
  });
  it('归还草稿依两张借出单分别显示，隐藏编号后撤回', async () => {
    user.dynamicResources.add('mpsSample');
    mount();
    await detail.showModal(undefined, records);
    await settle();
    expect(column('原借出单')).toBeUndefined();
    table().props.onColumnVisibility(['number', 'styleName']);
    await settle();
    expect(api.get).toHaveBeenCalledWith(refs('mpsSample'), { ids: id + ',' + second, view: 'detail' });
    const old = column('原借出单')!;
    expect(old.companyDisplay(records[0])).toBe('mpsSample·' + id);
    expect(old.companyDisplay(records[1])).toBe('mpsSample·' + second);
    table().props.onColumnVisibility(['styleName']);
    await settle();
    expect(old.companyDisplay(records[1])).toBe('—');
    expect(column('原借出单')).toBeUndefined();
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe('样衣账页面办理', () => {
  it('先选仓库后选择批次，更换仓库清空真实来源并按所选可用量校验', async () => {
    user.dynamicResources.add('productItem');
    mount();
    await detail.showModal();
    await settle();
    expect(button('浏览批次')?.props.disabled).toBe(true);
    await fill('经办人', employee);
    await fill('仓库', '31');
    await fill('用途', 'INSPECTION');
    expect(control('送检类型')).toBeDefined();
    await fill('送检类型', 'HQ');
    await click(root, '浏览批次');
    expect(api.get).toHaveBeenCalledWith(base + '/lots', { warehouseId: '31', keyword: undefined });
    const table = all(root).find(item => item.type === 'table')!;
    table.props.onColumnVisibility(['styleName']);
    await settle();
    expect(api.get).toHaveBeenCalledWith('/admin/pageFields/productItem/references', { ids: '21', view: 'list' });
    const choose = table.props['custom-row'](table.props['data-source'][0], 0);
    choose.onClick({ detail: 1 });
    await settle();
    await click(root, '带入所选');
    expect(api.get).toHaveBeenCalledWith(base + '/lots', { warehouseId: '31', selectedId: '52' });
    expect(content(root)).toContain('款号甲');
    expect(content(root)).toContain('productItem·21');
    await fill('数量', '8');
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('可用量'));
    expect(api.post).not.toHaveBeenCalled();
    await fill('仓库', '32');
    expect(content(root)).not.toContain('款号甲');
    expect(content(root)).not.toContain('productItem·21');
    await click(root, '保存草稿');
    expect(api.post).not.toHaveBeenCalled();
    await fill('用途', 'PHOTO');
    expect(control('送检类型')).toBeUndefined();
  });
  it('新单只发可写资料，保存同单回读，连续保存走更新并限定版本', async () => {
    mount();
    await detail.showModal();
    await settle();
    await fill('经办人', employee);
    await fill('仓库', '31');
    await fill('用途', 'PHOTO');
    await fill('业务日期', '2026-12-31');
    await fill('数量', '5');
    await click(root, '浏览批次');
    const table = all(root).find(item => item.type === 'table')!;
    table.props['custom-row'](table.props['data-source'][0]).onDblclick({});
    await settle();
    records = [{ ...loan(), status: 'DRAFT', version: 0 }];
    api.post.mockResolvedValue({ data: id });
    await click(root, '保存草稿');
    expect(api.post).toHaveBeenCalledWith(base, {
      date: '2026-12-31', employeeId: employee, warehouseId: '31', lotId: '52', purpose: 'PHOTO', quantity: '5',
    }, undefined);
    expect(detail.visible).toBe(true);
    expect(button('保存草稿')?.props.disabled).toBe(true);
    expect(api.load).toHaveBeenLastCalledWith(id, 0, false, records[0], true, true);
    await fill('备注', ' 本次变更 ');
    expect(button('审核')?.props.disabled).toBe(true);
    api.put.mockImplementation(async () => {
      records = [{ ...records[0], version: 1, remark: '本次变更' }];
      return { data: id };
    });
    await click(root, '保存草稿');
    expect(api.put).toHaveBeenCalledWith(base, { id, version: 0, remark: '本次变更' }, undefined);
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(button('审核')?.props.disabled).toBe(false);
    expect(api.reset).toHaveBeenCalledTimes(3);
  });
  it('白名单审核动作独立于正文编辑，已审单可看不可改', async () => {
    mount();
    await detail.showModal(id);
    await settle();
    expect(button('保存草稿')).toBeUndefined();
    expect(control('经办人')).toBeUndefined();
    expect(content(root)).toContain('借还员');
    expect(button('归还样衣')?.props.disabled).toBe(false);
    expect(button('反审核')?.props.disabled).toBe(true);
    expect(api.load).toHaveBeenCalledWith(id, 3, false, records[0], false, false);
    await click(root, '归还样衣');
    expect(control('本次归还数量 DEMO-借甲')).toBeDefined();
    expect(control('仓库')).toBeUndefined();
    expect(control('用途')).toBeUndefined();
  });
  it('只改动态资料也携带原版本，失败保留输入，成功后不因回读失败重放', async () => {
    records[0].status = 'DRAFT';
    mount();
    await detail.showModal(id);
    fieldsDirty.value = true;
    await settle();
    api.put.mockRejectedValueOnce({ data: { code: 40025 } });
    await click(root, '保存草稿');
    expect(detail.visible).toBe(true);
    expect(api.put).toHaveBeenCalledWith(base, { id, version: 3, extensions: { test: ['0'] } }, undefined);
    api.put.mockResolvedValueOnce({ data: id });
    api.get.mockRejectedValueOnce(new Error('读取失败'));
    await click(root, '保存草稿');
    expect(button('保存草稿')).toBeUndefined();
    records[0].version = 4;
    await click(root, '重新读取');
    expect(api.put).toHaveBeenCalledTimes(2);
    expect(button('保存草稿')?.props.disabled).toBe(true);
    expect(api.post).not.toHaveBeenCalled();
  });
  it('提交结果未明时禁止重复提交，撤权立即关闭并清空内容', async () => {
    records[0].status = 'DRAFT';
    mount();
    await detail.showModal(id);
    await settle();
    await fill('备注', '不会重放');
    api.put.mockRejectedValueOnce({ data: { code: 30004 } });
    await click(root, '保存草稿');
    expect(button('保存草稿')).toBeUndefined();
    expect(button('重新读取')).toBeUndefined();
    expect(api.put).toHaveBeenCalledTimes(1);
    user.permissionVersion++;
    await settle();
    expect(detail.visible).toBe(false);
    expect(content(root)).not.toContain('不会重放');
  });
  it('整单和部分归还同批提交，不勾选默认不入库，并逐一回读核对', async () => {
    user.dynamicResources.add('mpsSample');
    mount();
    await detail.showModal(undefined, records);
    await settle();
    const currentTable = all(root).find(item => item.type === 'table')!;
    currentTable.props.onColumnVisibility(['number']);
    await settle();
    expect(api.get).toHaveBeenCalledWith('/admin/pageFields/mpsSample/references', { ids: id + ',' + second, view: 'detail' });
    expect(currentTable.props.columns.some((col: { reference?: boolean }) => col.reference)).toBe(true);
    await fill('经办人', employee);
    await fill('业务日期', '2026-12-31');
    await fill('本次归还数量 DEMO-借乙', '9');
    await click(root, '生成归还草稿');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('第 2 张'));
    expect(api.modal).not.toHaveBeenCalled();
    await fill('本次归还数量 DEMO-借乙', '3');
    api.post.mockImplementation(async () => {
      records = records.map((row, index) => ({
        ...row, id: '9' + index, version: 0, sourceId: row.id, kind: 'RETURN', quantity: index === 0 ? '4' : '3', status: 'DRAFT',
      }));
      return { data: ['90', '91'] };
    });
    const submit = button('生成归还草稿')!.props.onClick();
    button('生成归还草稿')!.props.onClick();
    await settle();
    expect(api.modal).toHaveBeenCalledTimes(1);
    expect(api.modal.mock.calls[0][0].content).toContain('4 件');
    await confirm();
    await submit;
    await settle();
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith(base + '/returns', {
      date: '2026-12-31', employeeId: employee, records: [{ id, version: 3 }, { id: second, version: 3, quantity: '3' }],
    }, undefined);
    expect(api.get).toHaveBeenCalledWith(base + '/90');
    expect(api.get).toHaveBeenCalledWith(base + '/91');
    expect(control('仓库')).toBeUndefined();
    expect(control('用途')).toBeUndefined();
    expect(control('数量')).toBeDefined();
    expect(button('保存草稿')?.props.disabled).toBe(true);
  });
  it('归还入库可取消，确认前若撤回库存权限禁止联网', async () => {
    mount();
    await detail.showModal(undefined, [loan()]);
    await settle();
    await fill('经办人', employee);
    const checkbox = all(root).find(item => item.type === 'a-checkbox')!;
    checkbox.props['onUpdate:checked'](true);
    await settle();
    const submit = button('确认归还并入库')!.props.onClick();
    await settle();
    api.modal.mock.calls[0][0].onCancel();
    api.modal.mock.calls[0][0].afterClose();
    await submit;
    await settle();
    expect(api.post).not.toHaveBeenCalled();
    const secondSubmit = button('确认归还并入库')!.props.onClick();
    await settle();
    denied.add('stock:otherin:post');
    await confirm();
    await secondSubmit;
    expect(api.post).not.toHaveBeenCalled();
  });
  it('无单号权按原单主键核对，勾选归还入库后须检查目标库存回执且不可重放', async () => {
    denied.add('mpsSample.number');
    mount();
    await detail.showModal(undefined, [loan()]);
    await settle();
    expect(content(root)).not.toContain('DEMO-借甲');
    await fill('经办人', employee);
    all(root).find(item => item.type === 'a-checkbox')!.props['onUpdate:checked'](true);
    await settle();
    api.post.mockImplementation(async () => {
      records = [{ ...loan(), id: '123', sourceId: id, kind: 'RETURN', quantity: '4', version: 1 }];
      return { data: ['123'] };
    });
    const submit = button('确认归还并入库')!.props.onClick();
    await settle();
    await confirm();
    await submit;
    await settle();
    expect(api.post).toHaveBeenCalledWith(base + '/returns', expect.objectContaining({
      autoApprove: true, employeeId: employee, records: [{ id, version: 3 }],
    }), undefined);
    expect(button('重新读取')).toBeDefined();
    records[0].stockId = '987';
    records[0].stockName = '成品入库单';
    await click(root, '重新读取');
    expect(content(root)).toContain('成品入库单');
    expect(api.post).toHaveBeenCalledTimes(1);
  });
  it('来源版本或剩余量变化时不打开归还表单', async () => {
    mount();
    await detail.showModal(undefined, [{ ...loan(), version: 2 }]);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('重新选择'));
    expect(api.post).not.toHaveBeenCalled();
    expect(detail.visible).toBe(false);
  });
  it('新会话不接收上个会话迟到的详情', async () => {
    mount();
    let resolve!: (value: unknown) => void;
    api.get.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    const opened = detail.showModal(id);
    user.permissionVersion++;
    await settle();
    resolve({ data: loan() });
    await opened;
    await settle();
    expect(detail.visible).toBe(false);
    expect(api.load).not.toHaveBeenCalled();
  });
  it('列表勾选优先，审核时复核所选版本，隐藏字段不出现在列偏好', async () => {
    records[0].status = 'DRAFT';
    records[1].status = 'DRAFT';
    denied.add('mpsSample.employeeId');
    mount(true);
    await settle();
    expect(api.get).toHaveBeenCalledWith(base + '/page', expect.objectContaining({ pageNum: 1, pageSize: 20 }));
    expect(content(root)).not.toContain('借还员');
    const table = all(root).find(item => item.type === 'table')!;
    expect(table.props.columns.map((column: { dataIndex: string }) => column.dataIndex)).not.toContain('employeeName');
    expect(button('审核')?.props.disabled).toBe(true);
    denied.delete('mpsSample.employeeId');
    user.permissionVersion++;
    await settle();
    const loaded = all(root).find(item => item.type === 'table')!;
    loaded.props.rowSelection.onChange([id, second]);
    await settle();
    await click(root, '审核');
    expect(api.modal.mock.calls[0][0].title).toContain('2 张');
    records[0].version = 4;
    await confirm();
    expect(api.put).not.toHaveBeenCalled();
    await click(root, '审核');
    api.put.mockResolvedValueOnce({ data: [id, second] });
    await confirm();
    expect(api.put).toHaveBeenCalledWith(base + '/approvals', { records: [{ id, version: 4 }, { id: second, version: 3 }] });
  });
});
