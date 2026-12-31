import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { usePartnerBasic } from '/@/views/business/partner/basic-references';
import { basicOptions, brandRequest, partnerRequest, type BrandRequest } from '/@/components/business/partner-options';
import { archiveOptions, confirmArchive, describeArchive } from '/@/components/business/archive-options';
import ArchiveBrowseField from '/@/components/business/archive-browse-field.vue';
import BrandBrowser from '/@/views/business/customer/components/brand-browser.vue';

const api = vi.hoisted(() => ({
  brands: vi.fn(), currency: vi.fn(), covenant: vi.fn(), rate: vi.fn(), seed: vi.fn(), session: 1,
}));
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => api.session, isCurrentSession: (stamp: number) => stamp === api.session,
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/components/system/common-select/loaders', () => ({
  COMMON_SELECT_LOADER_MAP: { productBrand: api.brands, basicCurrency: api.currency, basicCovenant: api.covenant },
}));
vi.mock('/@/api/business/basic/currency/currency-api', () => ({
  basicCurrencyApi: { queryDetail: api.rate, defaultCurrency: api.seed },
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('table') }));
vi.mock('/@/components/business/design/reference-fields', () => ({
  useReferenceFields: () => ({ loading: ref(false), failed: ref(false), columns: ref([]) }),
}));
const denied = reactive(new Set<string>());
const user = reactive({
  loginStamp: 'first', permissionVersion: 'one', permissionsReady: true,
  hasPermission: (key: string) => !denied.has(key),
  canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
  canEditField: (resource: string, key: string) => !denied.has(resource + '.' + key + '.write'),
});
const first = { value: '9100000000000000001', label: '001 · 演练品牌' };
const second = { value: '9100000000000000002', label: '002 · 演练品牌' };
const removed = { value: '9100000000000000003', label: '003 · 历史停用' };
const brandRows = [first, second, removed, ...Array.from({ length: 10 }, (_, i) => ({ value: '80' + i, label: '基准' + i }))];
const money = { value: '9200000000000000001', label: 'EUR · 欧元（组甲）' };
const term = { value: '9300000000000000001', label: '采购 · 月结' };
const dispose: Array<() => void> = [];

beforeEach(() => {
  denied.clear();
  Object.assign(user, { permissionsReady: true, loginStamp: 'first', permissionVersion: 'one' });
  api.brands.mockReset().mockResolvedValue(brandRows);
  api.currency.mockReset().mockResolvedValue([money]);
  api.covenant.mockReset().mockResolvedValue([term]);
  api.rate.mockReset();
  api.seed.mockReset();
});
afterEach(() => dispose.splice(0).forEach(fn => fn()));
async function flush() {
  await settle();
  await vi.dynamicImportSettled();
  await settle();
}
function pending() {
  let finish!: (data: unknown) => void;
  const promise = new Promise(resolve => { finish = resolve; });
  return { promise, finish };
}

function mount(field: 'brands' | 'covenantId' | 'currencyId' = 'brands', initial = [first.value]) {
  const state = reactive({ value: initial, disabled: false, context: {} });
  const host = node('root'), choose = vi.fn();
  const app = renderer.createApp(defineComponent({
    setup: () => () => h(ArchiveBrowseField, {
      request: field === 'brands' ? brandRequest(false, [removed.value]) : partnerRequest('partnerFactory', field, false),
      value: field === 'brands' ? state.value : undefined, label: '资料', context: state.context, disabled: state.disabled,
      onChoose: choose, onChooseMany: choose,
    }, {
      default: ({ browsing }: { browsing: boolean }) => h('select', { disabled: browsing }),
      multiple: (slot: { request: BrandRequest; choose: (ids: string[]) => void; cancel: () => void }) =>
        h(BrandBrowser, { initial: state.value, disabled: state.disabled, request: slot.request, onChoose: slot.choose, onClose: slot.cancel }),
    }),
  }));
  app.config.warnHandler = () => {};
  for (const name of ['a-modal', 'a-button', 'a-input', 'a-pagination', 'a-alert', 'a-space']) app.component(name, container(name));
  app.mount(host);
  dispose.push(() => app.unmount());
  const find = (type: string) => all(host).find(t => t.type === type)?.props;
  const button = (label: string) => all(host).find(t => t.type === 'a-button' && content(t).includes(label))!.props;
  const control = () => all(host).find(t => t.props.class === 'browse-control')?.props;
  const open = async () => {
    control()!.onDblclickCapture({ target: {}, stopPropagation: vi.fn(), preventDefault: vi.fn() });
    await flush();
  };
  const enter = async (word: string, composing = false) => {
    const input = find('a-input')!;
    input['onUpdate:value'](word);
    await settle();
    await input.onKeydown({ key: 'Enter', keyCode: composing ? 229 : 13, isComposing: composing,
      preventDefault: vi.fn(), stopPropagation: vi.fn() });
    await flush();
  };
  const doubleClick = async (i: number) => {
    const table = find('table')!;
    table['custom-row'](table['data-source'][i]).onDblclick({ target: {}, stopPropagation: vi.fn(), preventDefault: vi.fn() });
    await flush();
  };
  const selection = () => find('table')!['row-selection'];
  return { state, host, find, control, choose, open, enter, button, doubleClick, selection };
}

describe('客户品牌多选', () => {
  it('原已选勾选、停用项隔离，跨页与筛选保持，双击只切换，明确确认后整体重查', async () => {
    const ui = mount();
    await ui.open();
    expect(ui.find('select')!.disabled).toBe(true);
    expect(ui.selection().selectedRowKeys).toEqual([first.value]);
    expect(ui.find('table')!['data-source'].some((row: { id: string }) => row.id === removed.value)).toBe(false);
    ui.find('a-pagination')!.onChange(2, 10);
    await settle();
    ui.selection().onChange(['809', removed.value, '999', 8]);
    await settle();
    expect(ui.selection().selectedRowKeys).toEqual(['809']);
    await ui.enter('002', true);
    expect(ui.button('带入所选').disabled).toBe(true);
    await ui.enter('002');
    await ui.enter('002');
    expect(ui.selection().selectedRowKeys).toEqual([second.value]);
    await click(ui.host, '重置');
    expect(ui.find('a-pagination')!.current).toBe(1);
    expect(ui.selection().selectedRowKeys).toEqual([first.value, second.value]);
    await ui.doubleClick(0);
    expect(ui.choose).not.toHaveBeenCalled();
    await click(ui.host, '带入所选（2）');
    expect(api.brands).toHaveBeenCalledTimes(2);
    expect(ui.choose).toHaveBeenCalledExactlyOnceWith(['809', second.value]);
    expect(ui.find('a-modal')).toBeUndefined();
  });
  it('清空可选项需要明确确认，取消保持草稿，不能通过模糊词或同码自动选中', async () => {
    const ui = mount();
    await ui.open();
    await ui.enter('演练');
    expect(ui.selection().selectedRowKeys).toEqual([first.value]);
    ui.selection().onChange([]);
    await settle();
    await click(ui.host, '取消');
    expect(ui.choose).not.toHaveBeenCalled();
    api.brands.mockResolvedValue([first, second, { value: '50', label: '002 · 同码' }]);
    await ui.open();
    await ui.enter('002');
    expect(ui.selection().selectedRowKeys).toEqual([]);
    await click(ui.host, '重置');
    ui.selection().onChange([]);
    await settle();
    await click(ui.host, '移除已选启用品牌');
    expect(ui.choose).toHaveBeenCalledExactlyOnceWith([]);
  });
  it.each(['session', 'revision', 'field', 'code', 'context', 'disabled', 'initial', 'cancel'] as const)('复查迟到且 %s 时不回填', async reason => {
    const ui = mount();
    await ui.open();
    await ui.doubleClick(1);
    const awaiter = pending();
    api.brands.mockReturnValueOnce(awaiter.promise);
    const action = ui.button('带入所选');
    const result = action.onClick();
    void action.onClick();
    await settle();
    if (reason === 'field') denied.add('customer.brandIds.write');
    if (reason === 'code') denied.add('productBrand.code');
    if (reason === 'revision') user.permissionVersion = 'two';
    if (reason === 'context') ui.state.context = {};
    if (reason === 'initial') ui.state.value = [];
    if (reason === 'disabled') ui.state.disabled = true;
    if (reason === 'session') api.session++;
    if (reason === 'cancel') ui.find('a-modal')!.onCancel();
    await settle();
    awaiter.finish(brandRows);
    await result;
    await flush();
    expect(api.brands.mock.calls.length).toBeLessThanOrEqual(2);
    expect(ui.choose).not.toHaveBeenCalled();
    if (reason !== 'session') expect(ui.find('a-modal')).toBeUndefined();
  });
  it('原选项离开范围及重名换键时不默默清空或改带同名记录', async () => {
    const ui = mount();
    api.brands.mockResolvedValueOnce([second]);
    await ui.open();
    expect(ui.find('a-alert')!.message).toContain('原选品牌');
    await click(ui.host, '取消');
    await ui.open();
    await ui.doubleClick(1);
    api.brands.mockResolvedValueOnce([first, { ...second, value: '35' }]);
    await click(ui.host, '带入所选（2）');
    expect(ui.choose).not.toHaveBeenCalled();
    expect(ui.find('a-alert')!.message).toContain('已变化');
  });
  it('只有编码可见时按编码查找，两字段都不可见时不请求，原始主键和重复键不进入显示', async () => {
    denied.add('productBrand.name');
    api.brands.mockResolvedValue([{ ...first, label: '001' }, { ...second, label: second.value }, { ...removed, disabled: true },
      { value: '44', label: 'A' }, { value: '44', label: 'B' }]);
    const request = brandRequest(false, [])!;
    expect(await basicOptions(request)).toEqual([{ id: first.value, label: '001' }]);
    const ui = mount('brands', []);
    await ui.open();
    await ui.enter('001');
    expect(ui.selection().selectedRowKeys).toEqual([first.value]);
    denied.add('productBrand.code');
    await settle();
    expect(ui.control()).toBeUndefined();
    expect(await basicOptions(request)).toEqual([]);
    expect(api.brands).toHaveBeenCalledTimes(2);
  });
});

describe('往来单选与换币', () => {
  it.each(['partnerFactory', 'partnerSupplier'] as const)('%s 合同使用独立新建权，币种不可沿用该权，同名异键与版本分开复核', async owner => {
    denied.add(owner + 'Create.covenantId.write');
    expect(partnerRequest(owner, 'covenantId', true)).toBeUndefined();
    expect(partnerRequest(owner, 'currencyId', true)).toBeDefined();
    const request = partnerRequest(owner, 'covenantId', false)!;
    expect(describeArchive(request).source).toBe('basicCovenant');
    api.covenant.mockResolvedValueOnce([{ ...term, version: 1 }, { ...money, disabledFlag: true }]);
    const rows = (await archiveOptions(request, '月结', 1, 10, user.canViewField)).rows;
    expect(rows).toEqual([{ id: term.value, version: 1, label: term.label }]);
    api.covenant.mockResolvedValueOnce([{ ...term, version: 2 }]);
    expect(await confirmArchive(request, rows[0], '月结', 1, 10, user.canViewField)).toBeUndefined();
    denied.add('basicCovenant.covenantType');
    expect(await basicOptions(request)).toEqual([]);
    expect(api.covenant).toHaveBeenCalledTimes(2);
    expect(api.currency).not.toHaveBeenCalled();
  });
  it('合同类别不能代替编码回填，唯一币种精确编码可带入，重复币种只允许人工确认', async () => {
    const contract = mount('covenantId');
    await contract.open();
    await contract.enter('采购');
    expect(contract.choose).not.toHaveBeenCalled();
    await contract.doubleClick(0);
    expect(contract.choose).toHaveBeenCalledExactlyOnceWith({ id: term.value, label: term.label });
    const unit = mount('currencyId');
    await unit.open();
    api.currency.mockResolvedValueOnce([money, { value: '111', label: 'EUR · 欧元（组乙）' }]);
    await unit.enter('EUR');
    expect(unit.choose).not.toHaveBeenCalled();
    await unit.enter('EUR');
    expect(unit.choose).toHaveBeenCalledExactlyOnceWith({ id: money.value, label: money.label });
  });
  it.each(['scope', 'session', 'version', 'currency', 'rate', 'manual', 'wrong', 'current'] as const)('异步汇率响应 %s 不能覆盖其他记录、权限或手填值', async reason => {
    const row = { currencyId: money.value, exchangeRate: '1' as string | null };
    let scope = 1;
    const apiState = usePartnerBasic('partnerSupplier', () => row, () => true, () => scope, () => ({ currencyId: money.value }));
    const awaiter = pending();
    api.rate.mockReturnValueOnce(awaiter.promise);
    const result = apiState.selectMoney(money.value);
    expect(row.exchangeRate).toBeNull();
    if (reason === 'scope') scope++;
    if (reason === 'session') api.session++;
    if (reason === 'version') user.permissionVersion = 'v2';
    if (reason === 'currency') denied.add('partnerSupplier.currencyId.write');
    if (reason === 'rate') denied.add('basicCurrency.exchangeRate');
    if (reason === 'manual') row.exchangeRate = '0.0000000001';
    awaiter.finish({ data: { id: reason === 'wrong' ? '909' : money.value, exchangeRate: '7.1812345678' } });
    await result;
    expect(row.exchangeRate).toBe(reason === 'current' ? '7.1812345678' : reason === 'manual' ? '0.0000000001' : null);
    expect(apiState.loadingRate.value).toBe(false);
  });
  it('默认币种迟到且权限变化不写入，撤回汇率权后切换币种也不读取或覆盖原汇率', async () => {
    const row = { currencyId: undefined as string | undefined, exchangeRate: '1.0000000001' };
    const apiState = usePartnerBasic('partnerFactory', () => row, () => true, () => 1, () => ({ exchangeRate: '1.0000000001' }));
    const awaiter = pending();
    api.seed.mockReturnValueOnce(awaiter.promise);
    const result = apiState.seedCurrency(() => true);
    denied.add('basicCurrency.defaultFlag');
    awaiter.finish({ data: { id: money.value, exchangeRate: '2' } });
    await result;
    expect(row.currencyId).toBeUndefined();
    denied.add('partnerFactory.exchangeRate.write');
    row.currencyId = money.value;
    await apiState.selectMoney(money.value);
    expect(api.rate).not.toHaveBeenCalled();
    expect(row.exchangeRate).toBe('1.0000000001');
  });
});
