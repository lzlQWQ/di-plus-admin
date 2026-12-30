import { computed, defineComponent, effectScope, h, reactive, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, content, node, renderer, settle } from '/@/test-utils/renderer';
import { bindExtraColumns, extraColumns, rememberDefaults } from '/@/components/business/design/company-order';
import ReferenceSelect from '/@/components/business/partner/reference-select.vue';
import { usePartyFields, usePartyTable } from '/@/components/business/partner/party-fields';
import { useArchiveTable } from '/@/components/business/partner/archive-fields';
import { useCategoryOptions } from '/@/components/business/partner/archive-options';
import type { ReferenceColumn } from '/@/components/business/design/reference-fields';
import { documentReference, useDocumentReferences } from '/@/components/business/finance/document-references';
import { useTradeSources } from '/@/views/business/finance/tradefee/components/source-fields';
import type { FeeSource } from '/@/api/business/finance/tradefee/tradefee-model';

const api = vi.hoisted(() => ({ factories: vi.fn(), suppliers: vi.fn(), error: vi.fn() }));
const auth = reactive({ permissionsReady: true, loginStamp: 1, permissionVersion: 1, denied: new Set<string>(), failed: false, loading: false });
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    get permissionsReady() { return auth.permissionsReady; },
    get loginStamp() { return auth.loginStamp; },
    get permissionVersion() { return auth.permissionVersion; },
    hasPermission: (op: string) => !auth.denied.has(op),
    canViewField: (kind: string, key: string) => !auth.denied.has(kind + '.' + key),
  }),
}));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => auth.loginStamp,
  isCurrentSession: (session: number) => session === auth.loginStamp,
  isStaleSessionError: () => false,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.error } }));
vi.mock('/@/api/business/partner/factory/factory-api', () => ({ factoryApi: { queryPage: api.factories } }));
vi.mock('/@/api/business/partner/supplier/supplier-api', () => ({ supplierApi: { queryPage: api.suppliers } }));
vi.mock('/@/api/business/finance/finance-model', () => ({ labelKey: (key: string) => key.replace(/Id$/, 'Name') }));
interface Lookup {
  enabled: () => boolean;
  id: (row: object) => string | undefined;
  rows: () => readonly object[];
  source: string | (() => string);
  label: string;
  slot: string;
  view?: string;
}
// 模拟批量只读服务。仅为真实已获准的主键生成测试值，保留调用方自己的行和标签。
vi.mock('/@/components/business/design/reference-fields', () => ({
  useReferenceFields: (spec: Lookup) => ({
    failed: computed(() => auth.failed), loading: computed(() => auth.loading),
    columns: computed(() => {
      if (!spec.enabled() || auth.failed || auth.loading) return [];
      const source = typeof spec.source === 'string' ? spec.source : spec.source();
      const keys = new Set(spec.rows().map(spec.id).filter(Boolean));
      const value = (row: object) => {
        const id = spec.id(row);
        return id && keys.has(id) ? [source, spec.view ?? 'list', id].join('/') : '—';
      };
      return [{ reference: true, key: spec.slot, dataIndex: spec.slot + '_ref', title: spec.label + '·地区', width: 136, companyDisplay: value, headerValue: value }];
    }),
  }),
}));

const scopes: ReturnType<typeof effectScope>[] = [];
function setup<T>(fn: () => T) {
  const scope = effectScope();
  scopes.push(scope);
  return scope.run(fn)!;
}
function mount(props: Record<string, unknown>) {
  const root = node('root');
  const app = renderer.createApp({ render: () => h(ReferenceSelect, props as InstanceType<typeof ReferenceSelect>['$props']) });
  app.component('a-select', defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () => h('select', attrs, (attrs.options as object[]).flatMap((item) => slots.option?.(item) ?? [])),
  }));
  app.component('a-popover', defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () => h('preview', attrs, [
      ...(slots.default?.() ?? []), ...(attrs.open ? slots.content?.() ?? [] : []),
    ]),
  }));
  app.mount(root);
  const find = (name: string) => all(root).find((n) => n.type === name)!.props;
  return { root, find, destroy: () => app.unmount() };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  auth.denied.clear();
  auth.loginStamp++;
  auth.failed = auth.loading = false;
});
afterEach(() => {
  for (const scope of scopes.splice(0)) scope.stop();
  vi.useRealTimers();
});

describe('往来档案的只读关联字段', () => {
  it('历史筛选区分同名档案和停用状态，已选回显在重搜后仍按键查看动态列，撤权立即隐藏', async () => {
    const id = '9223372036854775806';
    const picked = vi.fn();
    const props = reactive({ kind: 'supplier', placeholder: '已有档案', archiveFilter: true, includeDisabled: true, value: '', onPick: picked });
    api.suppliers.mockResolvedValueOnce({ data: { total: 6, list: [
      { id, name: '同名', code: 'A', status: 0, extensions: { hidden: '不传' } },
      { id: '2', name: '同名', code: 'B', status: 1 },
      { id: '3', name: '同名', code: 'C' },
      { id: '4', name: '同名', code: 'D', status: null },
      { id: 17, name: '旧数字键' },
      { id: '0', name: '无档案' },
    ] } }).mockResolvedValue({ data: { total: 0, list: [] } });
    const { root, find, destroy } = mount(props);
    expect(api.suppliers).not.toHaveBeenCalled();
    find('select').onDropdownVisibleChange(true);
    await vi.runAllTimersAsync();
    await settle();
    expect(api.suppliers.mock.lastCall?.[0].status).toBeUndefined();
    expect(find('select').options.map((item: { label: string }) => item.label)).toEqual([
      '（停用）A · 同名', 'B · 同名', 'C · 同名', 'D · 同名',
    ]);
    expect(content(root)).toContain('partnerSupplier/list/' + id);
    find('select').onChange(id);
    expect(picked).toHaveBeenCalledExactlyOnceWith({ id, name: '同名', code: undefined });
    props.value = id;
    await settle();
    find('select').onSearch('其他');
    await vi.runAllTimersAsync();
    await settle();
    expect(find('select').value).toBe(id);
    expect(find('select').options).toEqual([{ value: id, label: '（停用）A · 同名', disabled: false }]);
    find('select').onDropdownVisibleChange(false);
    find('preview').onOpenChange(true);
    await settle();
    expect(content(root)).toContain('partnerSupplier/detail/' + id);
    auth.denied.add('partnerSupplier.status');
    await settle();
    expect(find('select').options[0].label).toBe('A · 同名');
    auth.denied.add('partnerSupplier.code');
    await settle();
    expect(find('select').options[0].label).toBe('同名');
    auth.denied.add('partnerSupplier.name');
    await settle();
    expect(all(root).some((item) => item.type === 'select')).toBe(false);
    expect(content(root)).not.toContain('partnerSupplier/');
    destroy();
  });
  it('筛选禁用时不查询，恢复后选择加工厂只发原事件，迟到的历史结果不替换新搜索', async () => {
    let finish!: (result: object) => void;
    api.factories.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValue({ data: { total: 1, list: [{ id: '41', name: '甲厂', code: 'A', status: 0 }] } });
    const picked = vi.fn();
    const props = reactive({ kind: 'factory', placeholder: '已有档案', archiveFilter: true, includeDisabled: true, disabled: true, onPick: picked });
    const { root, find, destroy } = mount(props);
    find('select').onDropdownVisibleChange(true);
    await vi.runAllTimersAsync();
    expect(api.factories).not.toHaveBeenCalled();
    props.disabled = false;
    await settle();
    find('select').onDropdownVisibleChange(true);
    await vi.advanceTimersByTimeAsync(1);
    find('select').onSearch('甲厂');
    await vi.runAllTimersAsync();
    finish({ data: { total: 1, list: [{ id: '71', code: 'B', name: '迟到的工厂' }] } });
    await settle();
    expect(find('select').options).toMatchObject([{ value: '41', label: '（停用）A · 甲厂' }]);
    expect(find('select').options[0].disabled).not.toBe(true);
    expect(content(root)).not.toContain('迟到的工厂');
    find('select').onChange('41');
    expect(picked).toHaveBeenCalledExactlyOnceWith({ id: '41', name: '甲厂', code: 'A' });
    destroy();
  });
  it.each([
    ['supplier', 'partnerSupplier.code'],
    ['supplier', 'partnerSupplier.shortName'],
    ['supplier', 'partnerSupplier.externalCode'],
    ['supplier', 'partnerSupplier.contactName'],
    ['supplier', 'partnerSupplier.contactPhone'],
    ['supplier', 'partnerSupplier.enterpriseTaxNumber'],
    ['factory', 'partnerFactory.shortName'],
    ['factory', 'partnerFactory.externalCode'],
  ])('筛选 %s 缺 %s 权限时只用名称表头检索', async (kind, key) => {
    auth.denied.add(key);
    const endpoint = kind === 'supplier' ? api.suppliers : api.factories;
    endpoint.mockResolvedValue({ data: { total: 0, list: [] } });
    const { find, destroy } = mount({ kind, placeholder: '编码或名称', archiveFilter: true, includeDisabled: true });
    expect(find('select').placeholder).toBe('档案名称');
    find('select').onDropdownVisibleChange(true);
    find('select').onSearch('  甲乙  ');
    await vi.runAllTimersAsync();
    expect(endpoint).toHaveBeenCalledTimes(1);
    const query = endpoint.mock.lastCall?.[0];
    expect(query.keyword).toBeUndefined();
    expect(query.headerFilters).toEqual([{ field: 'name', value: '甲乙' }]);
    expect(query.status).toBeUndefined();
    destroy();
  });
  it.each(['supplier', 'factory'])('历史筛选 %s 完整可见时仍可综合搜索，状态无权不影响查询', async (kind) => {
    auth.denied.add(kind === 'supplier' ? 'partnerSupplier.status' : 'partnerFactory.status');
    const endpoint = kind === 'supplier' ? api.suppliers : api.factories;
    endpoint.mockResolvedValue({ data: { total: 1, list: [{ id: '801', code: 'A', name: '甲', status: 0 }] } });
    const { find, destroy } = mount({ kind, placeholder: '编码或名称', archiveFilter: true, includeDisabled: true });
    find('select').onDropdownVisibleChange(true);
    find('select').onSearch('  DEMO_%  ');
    await vi.runAllTimersAsync();
    await settle();
    const query = endpoint.mock.lastCall?.[0];
    expect(query.keyword).toBe('DEMO_%');
    expect(query.headerFilters).toBeUndefined();
    expect(query.status).toBeUndefined();
    expect(find('select').options).toMatchObject([{ value: '801', label: 'A · 甲' }]);
    destroy();
  });

  it('候选查询中撤回企业税号权限会拒绝旧响应，重新输入后仅按名称查找', async () => {
    let finish!: (result: object) => void;
    api.suppliers.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValue({ data: { total: 1, list: [{ id: '802', name: '新档案' }] } });
    const { root, find, destroy } = mount({ kind: 'supplier', placeholder: '档案', archiveFilter: true, includeDisabled: true });
    find('select').onDropdownVisibleChange(true);
    find('select').onSearch('DEMO');
    await vi.advanceTimersByTimeAsync(251);
    expect(api.suppliers.mock.lastCall?.[0].keyword).toBe('DEMO');
    auth.denied.add('partnerSupplier.enterpriseTaxNumber');
    await settle();
    find('select').onSearch('  新档案  ');
    await vi.runAllTimersAsync();
    finish({ data: { total: 1, list: [{ id: '801', name: '过期档案' }] } });
    await settle();
    expect(api.suppliers).toHaveBeenCalledTimes(2);
    const query = api.suppliers.mock.lastCall?.[0];
    expect(query.keyword).toBeUndefined();
    expect(query.headerFilters).toEqual([{ field: 'name', value: '新档案' }]);
    expect(find('select').options).toMatchObject([{ value: '802', label: '新档案' }]);
    expect(content(root)).not.toContain('过期档案');
    expect(content(root)).not.toContain('partnerSupplier/list/801');
    expect(content(root)).toContain('partnerSupplier/list/802');
    destroy();
  });

  it('普通选择沿用既有综合查询和启用范围，不携带历史筛选表头', async () => {
    auth.denied.add('partnerSupplier.contactPhone');
    api.suppliers.mockResolvedValue({ data: { total: 0, list: [] } });
    const { find, destroy } = mount({ kind: 'supplier', placeholder: '供方' });
    find('select').onDropdownVisibleChange(true);
    find('select').onSearch('  DEMO  ');
    await vi.runAllTimersAsync();
    const query = api.suppliers.mock.lastCall?.[0];
    expect(query.keyword).toBe('DEMO');
    expect(query.status).toBe(1);
    expect(query.headerFilters).toBeUndefined();
    destroy();
  });

  it('普通供应商选择不增加筛选专用编码、状态提示或事件属性', async () => {
    const picked = vi.fn();
    api.suppliers.mockResolvedValue({ data: { total: 1, list: [{ id: '61', name: '乙厂', code: 'B', status: 0 }] } });
    const { find, destroy } = mount({ kind: 'supplier', placeholder: '供方', includeDisabled: true, onPick: picked });
    find('select').onDropdownVisibleChange(true);
    await vi.runAllTimersAsync();
    await settle();
    expect(find('select').options[0].label).toBe('乙厂');
    find('select').onChange('61');
    expect(picked).toHaveBeenCalledExactlyOnceWith({ id: '61', name: '乙厂', code: undefined });
    destroy();
  });
  it('候选只展示有效键，选中后读取详情，控件事件和历史标签不掺入动态值', async () => {
    const picked = vi.fn();
    const props = reactive({ kind: 'factory', placeholder: '加工厂', exclude: ['2'], value: '3', label: '既有档案', onPick: picked });
    api.factories.mockResolvedValue({ data: { total: 2, list: [
      { id: '1', name: '甲厂', code: 'A', extensions: { secret: '不带入' } }, { id: '2', name: '乙厂', code: 'B' },
    ] } });
    const { root, find, destroy } = mount(props);
    await settle();
    expect(content(root)).not.toContain('partnerFactory');
    find('select').onDropdownVisibleChange(true);
    await vi.runAllTimersAsync();
    await settle();
    expect(content(root)).toContain('partnerFactory/list/1');
    expect(content(root)).not.toContain('partnerFactory/list/2');
    expect(JSON.stringify(find('select').options)).not.toContain('partnerFactory');
    find('select').onChange('1');
    expect(picked).toHaveBeenCalledExactlyOnceWith({ id: '1', name: '甲厂', code: 'A' });
    find('select').onDropdownVisibleChange(false);
    find('preview').onOpenChange(true);
    await settle();
    expect(content(root)).toContain('partnerFactory/detail/3');
    expect(find('select').options.find((o: { value: string }) => o.value === '3').label).toBe('既有档案');
    auth.denied.add('partnerFactory.code');
    await settle();
    expect(all(root).some((n) => n.type === 'select')).toBe(false);
    expect(content(root)).not.toContain('partnerFactory');
    destroy();
  });

  it('多选已停用历史值保序，来源切换、迟到结果和读回错误不会串档', async () => {
    let finish!: (result: object) => void;
    api.factories.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const values = vi.fn();
    const props = reactive({
      kind: 'factory', multiple: true, values: ['7', '3'], placeholder: '供方',
      historicalLabels: { '7': '历史七', '3': '历史三' }, 'onUpdate:values': values,
    });
    const { root, find, destroy } = mount(props);
    find('preview').onOpenChange(true);
    await settle();
    expect(content(root)).toContain('partnerFactory/detail/3');
    expect(content(root).indexOf('partnerFactory/detail/7')).toBeLessThan(content(root).indexOf('partnerFactory/detail/3'));
    find('select').onDropdownVisibleChange(true);
    await vi.advanceTimersByTimeAsync(1);
    props.kind = 'supplier';
    await settle();
    finish({ data: { total: 1, list: [{ id: '3', name: '迟到工厂', code: 'L' }] } });
    await settle();
    expect(content(root)).not.toContain('迟到工厂');
    find('preview').onOpenChange(true);
    await settle();
    expect(content(root)).toContain('partnerSupplier/detail/7');
    auth.failed = true;
    await settle();
    expect(content(root)).not.toContain('partnerSupplier/');
    expect(find('select').value).toEqual(['7', '3']);
    expect(values).not.toHaveBeenCalled();
    destroy();
  });

  it('混合台账中的相同主键按类型分离，缺键、类型或任一侧权限时不补值', () => {
    const rows = [
      { partnerId: '8', partnerType: 'FACTORY' },
      { partnerId: '8', partnerType: 'SUPPLIER' },
      { partnerId: '8', partnerType: 'CUSTOMER' },
      { partnerType: 'SUPPLIER' },
      { partnerId: '8' },
    ];
    const columns = setup(() => usePartyFields(() => rows, (type) => !auth.denied.has('target.' + type)));
    expect(columns.value).toHaveLength(3);
    for (const [i, expected] of ['partnerFactory', 'partnerSupplier', 'customer'].entries()) {
      expect(columns.value.map((c) => c.companyDisplay(rows[i])).filter((v) => v !== '—')).toEqual([expected + '/list/8']);
    }
    expect(columns.value.every((c) => c.companyDisplay(rows[3]) === '—' && c.companyDisplay(rows[4]) === '—')).toBe(true);
    auth.denied.add('partner:factory:query');
    auth.denied.add('partnerSupplier.name');
    auth.denied.add('target.CUSTOMER');
    expect(columns.value).toHaveLength(0);
  });

  it('财务单头只展示当前已授权的真实关联，个人设置不覆盖公司原扩展，不改草稿', async () => {
    const doc = { id: '999', partnerType: 'SUPPLIER', partnerId: '1', currencyId: '2', accountId: '3', advanceSalesId: '4', processInId: '5' };
    const original = JSON.stringify(doc);
    const native = [{ title: '往来对象', dataIndex: 'partnerName' }, { title: '币种', dataIndex: 'currencyName' }];
    const saved = [{ columnKey: 'currencyId_ref', showFlag: false, sort: 2 }];
    const base = ref(rememberDefaults(native, native, saved));
    const visible = ref(true);
    const table = setup(() => {
      bindExtraColumns(() => base.value, () => [{ dataIndex: 'ext_original', title: '原扩展' }]);
      const refs = useDocumentReferences(() => [doc], (field) => ['partnerId', 'currencyId'].includes(field),
        (_field, type) => !type || type === 'SUPPLIER');
      return usePartyTable(() => base.value, () => visible.value ? base.value : [base.value[1]], () => refs.value);
    });
    await settle();
    expect(table.columns.value.map((c) => c.dataIndex)).toEqual(['partnerName', 'currencyName']);
    table.changed(saved);
    expect(table.columns.value.map((c) => c.dataIndex)).toEqual(['partnerName', 'partnerSupplier_ref', 'currencyName']);
    expect(extraColumns(table.settings.value).map((c) => c.dataIndex)).toEqual(['ext_original', 'partnerSupplier_ref', 'currencyId_ref']);
    expect(extraColumns(base.value).map((c) => c.dataIndex)).toEqual(['ext_original']);
    visible.value = false;
    expect(table.columns.value.map((c) => c.dataIndex)).toEqual(['currencyName']);
    expect(documentReference(doc, 'partnerId')).toMatchObject({ id: '1', source: 'partnerSupplier' });
    expect(documentReference(doc, 'advanceSalesId')).toBeUndefined();
    expect(documentReference(doc, 'processInId')).toBeUndefined();
    expect(documentReference({ ...doc, partnerType: 'CUSTOMER' }, 'advanceSalesId')).toMatchObject({ id: '4', source: 'salesOrder' });
    expect(documentReference({ ...doc, partnerType: 'FACTORY' }, 'processInId')).toMatchObject({ id: '5', source: 'cooperationProcessin' });
    expect(documentReference({ fabricPurchaseId: '8' }, 'fabricPurchaseId')).toBeUndefined();
    expect(documentReference({ partnerName: '历史名称' }, 'partnerId')).toBeUndefined();
    expect(documentReference(doc, 'id')).toBeUndefined();
    expect(JSON.stringify(doc)).toBe(original);
  });

  it('贸易费来源随真实类型和目标权限变化，出库单头、货品行及客户主键不可混用', () => {
    const row: FeeSource = { sourceId: '41', sourceLineId: '52', customerId: '63', sourceNumber: 'A', goods: '甲', quantity: '0.50', sourceVersion: 1 };
    const kind = ref('出口发票');
    const itemized = ref(true);
    const columns = setup(() => useTradeSources(() => [row], () => kind.value, () => itemized.value, true, () => true));
    const read = () => columns.value.map((c) => c.headerValue(row));
    expect(read()).toEqual(['stockSale/list/41', 'customer/list/63']);
    auth.denied.add('customer.name');
    expect(read()).toEqual([]);
    itemized.value = false;
    expect(read()).toEqual(['stockSale/list/41']);
    auth.denied.add('stockSale.customerId');
    expect(read()).toEqual([]);
    kind.value = '进口费用';
    expect(read()).toEqual(['supplyInbound/list/41']);
    auth.denied.add('supply:inbound:inventory');
    expect(read()).toEqual([]);
    kind.value = '费用申请';
    expect(read()).toEqual(['qualityWorkshop/list/41']);
    auth.denied.add('financeTradeFee.sourceId');
    expect(read()).toEqual([]);
  });

  it('客户总公司使用客户主键，仓库与品牌按原顺序投影，隐藏或撤权立即移除', () => {
    const row = { parentCompanyId: '3', warehouseId: '4', brandIds: ['7', null, '5'], brandNames: ['原名称'] };
    const initial = JSON.stringify(row);
    const columns = ['parentCompanyName', 'warehouseName', 'brandNames'].map((dataIndex) => ({ dataIndex, title: dataIndex }));
    const arranged = ref(columns);
    const ready = ref(false);
    const table = setup(() => useArchiveTable('customer', () => [row], () => columns, () => arranged.value, () => ready.value));
    const attached = () => table.columns.value.filter((col): col is ReferenceColumn<typeof row> => 'companyDisplay' in col);
    const read = () => attached().map((col) => col.companyDisplay(row));
    table.changed([]);
    expect(read()).toEqual([]);
    ready.value = true;
    const prior = attached()[0];
    expect(read()).toEqual(['customer/list/3', 'basicWarehouse/list/4', 'productBrand/list/7、—、productBrand/list/5']);
    arranged.value = arranged.value.slice(1);
    expect(prior.companyDisplay(row)).toBe('—');
    auth.denied.add('customer.warehouseId');
    expect(read()).toEqual(['productBrand/list/7、—、productBrand/list/5']);
    auth.denied.add('productBrand.name');
    expect(read()).toEqual([]);
    expect(JSON.stringify(row)).toBe(initial);
  });

  it('加工厂接单、付款公司独立，历史国家文字不读档案，分类同号不混用', () => {
    const row = { categoryIds: ['7'], orderCompanyIds: ['5'], payCompanyId: '6', countryRegion: '旧地址', customerId: '4' };
    const columns = ['categoryNames', 'orderCompanyNames', 'payCompanyName', 'countryRegion', 'customerName']
      .map((dataIndex) => ({ dataIndex, title: dataIndex }));
    const factory = setup(() => useArchiveTable('partnerFactory', () => [row], () => columns, () => columns));
    const supplier = setup(() => useArchiveTable('partnerSupplier', () => [row], () => columns, () => columns));
    factory.changed([]);
    supplier.changed([]);
    const read = (table: typeof factory) => table.columns.value
      .filter((col): col is ReferenceColumn<typeof row> => 'companyDisplay' in col).map((col) => col.companyDisplay(row));
    expect(read(factory)).toEqual(['partnerFactoryCategory/list/7', 'basicCompany/list/5', 'basicCompany/list/6', '—', 'customer/list/4']);
    expect(read(supplier)).toEqual(['partnerSupplierCategory/list/7', 'basicCompany/list/5']);
    auth.denied.add('partnerFactory.customerId');
    auth.denied.add('partnerFactory.payCompanyId');
    auth.denied.add('partner:factoryCategory:query');
    expect(read(factory)).toEqual(['basicCompany/list/5', '—']);
    auth.denied.add('partner:supplier:query');
    expect(read(supplier)).toEqual([]);
  });

  it('分类树仅在展开且有权限时显示真实候选，根节点及已排除分类不补值', () => {
    const source = ref<'partnerFactoryCategory' | 'partnerSupplierCategory'>('partnerFactoryCategory');
    const active = ref(true);
    const items = [{ value: '0', children: [{ value: '5', title: '旧分类' }] }];
    const options = setup(() => useCategoryOptions(() => source.value, () => items, () => active.value));
    expect(options.describe('5')).toBeUndefined();
    options.opened.value = true;
    expect(options.describe('5')).toContain('partnerFactoryCategory/list/5');
    expect(options.describe('0')).toBeUndefined();
    expect(options.describe('6')).toBeUndefined();
    source.value = 'partnerSupplierCategory';
    expect(options.describe('5')).toContain('partnerSupplierCategory/list/5');
    auth.denied.add('partner:supplierCategory:query');
    expect(options.describe('5')).toBeUndefined();
    auth.denied.clear();
    active.value = false;
    expect(options.describe('5')).toBeUndefined();
    expect(items[0].children[0].title).toBe('旧分类');
  });
});
