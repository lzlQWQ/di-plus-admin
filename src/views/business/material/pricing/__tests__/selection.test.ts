import { expect, it, vi } from 'vitest';
import { TableOperator } from '/@/test-utils/reference-layout';
import { defineComponent, h, reactive } from 'vue';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import PricingForm from '/@/views/business/material/pricing/form.vue';
import DevelopmentForm from '/@/views/business/material/development/form.vue';
import PricingPreview from '/@/components/business/material/pricing/preview.vue';
vi.mock('/@/components/business/design/reference-fields', () => import('./reference-fixture'));
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: container('reference') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('grid') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));

const api = vi.hoisted(() => ({
  rule: vi.fn(), detail: vi.fn(), categories: vi.fn(), create: vi.fn(), update: vi.fn(), history: vi.fn(), matches: vi.fn(),
  load: vi.fn(), restore: vi.fn(async () => {}), reset: vi.fn(), capture: vi.fn((error: unknown): void => { throw error; }),
}));
const user = reactive({
  permissionsReady: true,
  loginStamp: 'A',
  permissionVersion: 1,
  hasPermission: () => true,
  canViewField: () => true,
  canEditField: () => true,
});
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({ getDictData: () => [] }) }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => user.loginStamp,
  getSessionGeneration: () => 1,
  isCurrentSession: (stamp: string) => stamp === user.loginStamp,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.capture } }));
vi.mock('/@/api/business/material/item/item-api', () => ({ materialItemApi: { queryDetail: api.detail }, materialAccessoryApi: {} }));
vi.mock('/@/api/business/material/category/category-api', () => ({ materialCategoryApi: { queryList: api.categories } }));
vi.mock('/@/api/business/material/pricing/pricing-api', () => ({
  materialPricingApi: { queryDetail: api.rule, create: api.create, update: api.update, history: api.history, matches: api.matches },
}));
vi.mock('/@/api/business/material/development/development-api', () => ({
  developmentApi: { queryDetail: api.rule, create: api.create, update: api.update },
}));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    design: { schema: {}, shown: () => true, actionConfig: () => undefined }, discardLoad: vi.fn(),
    patch: {}, dirty: { value: false }, load: api.load, ready: { value: true },
    problem: { value: '' }, attach: (payload: object) => payload, validate: () => true,
  }),
}));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn(), success: vi.fn(), info: vi.fn() } }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { slots, expose }) {
      expose({ resetChanges: api.reset, captureScroll: () => api.restore });
      return () => h('panel', slots.default?.());
    },
  }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: container('inline') }));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: container('partner') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('currency') }));
vi.mock('/@/components/business/order/item-picker.vue', () => ({ default: container('picker') }));

function mount(development = false) {
  const root = node('root');
  const saved = vi.fn();
  const app = development ? renderer.createApp(DevelopmentForm, { onReloadList: saved }) : renderer.createApp(PricingForm, { onSaved: saved });
  for (const name of ['spin', 'form', 'form-item', 'row', 'col', 'alert', 'tag', 'button', 'select', 'space', 'auto-complete',
    'date-picker', 'textarea', 'input', 'descriptions', 'descriptions-item', 'form-item-rest', 'radio-group', 'radio-button', 'tabs', 'tab-pane', 'skeleton'])
    app.component('a-' + name, container(name));
  const vm = app.mount(root) as unknown as InstanceType<typeof PricingForm>;
  const props = (name: string) => all(root).find((el) => el.type === name)!.props;
  return { root, app, saved, vm, props };
}

it.each(['阶梯损耗', '面料开发单'])('%s 新增后留在原记录，再保存用最新版本。已审核时自动转为只读', async (kind) => {
  vi.clearAllMocks();
  const development = kind === '面料开发单';
  const { app, saved, vm, props } = mount(development);
  const id = '900719925474099312';
  try {
    await vm.open();
    await settle();
    const draft = props('form').model;
    Object.assign(draft, development ? { name: '春季样布' } : { materialId: '101', lossRate: '2', unitName: '米' });
    api.create.mockResolvedValue({ data: id });
    const record = { ...draft, id, version: 7, status: 'DRAFT' };
    api.rule.mockResolvedValue({ data: record });
    await props('panel')['save-changes']();
    await settle();
    expect(api.rule).toHaveBeenCalledWith(id);
    expect(saved).toHaveBeenCalledWith(id);
    expect(vm.isOpen).toBe(true);
    expect(vm.dirty).toBe(false);
    expect(props('form').model).toMatchObject(record);
    expect(api.reset).toHaveBeenCalledOnce();
    expect(api.restore).toHaveBeenCalledOnce();
    props('form').model.remark = '再次保存';
    api.update.mockResolvedValue({ data: id });
    api.rule.mockResolvedValue({ data: { ...record, remark: '再次保存', version: 10, status: 'APPROVED' } });
    await props('panel')['save-changes']();
    await settle();
    expect(api.create).toHaveBeenCalledOnce();
    const updated = { id, version: 7, remark: '再次保存' };
    if (development) expect(api.update).toHaveBeenCalledExactlyOnceWith(updated, undefined);
    else expect(api.update).toHaveBeenCalledExactlyOnceWith(updated);
    expect(props('form').model.version).toBe(10);
    expect(vm.isOpen).toBe(true);
    expect(props('panel')['save-changes']).toBeUndefined();
  } finally {
    app.unmount();
  }
});

it.each(['阶梯损耗', '面料开发单'])('%s 新增已成功但详情读取失败时不退出、不允许重复提交', async (kind) => {
  vi.clearAllMocks();
  const development = kind === '面料开发单';
  const { app, saved, vm, props, root } = mount(development);
  try {
    await vm.open();
    await settle();
    Object.assign(props('form').model, development ? { name: '春季样布' } : { materialId: '101', lossRate: '2', unitName: '米' });
    api.create.mockResolvedValue({ data: '21' });
    const failure = new Error('详情不可用');
    api.rule.mockRejectedValueOnce(failure);
    if (development) api.capture.mockImplementationOnce((error) => { expect(error).toBe(failure); });
    const save = props('panel')['save-changes'];
    expect(await save()).toBe(false);
    await settle();
    await save();
    expect(vm.isOpen).toBe(true);
    expect(saved).toHaveBeenCalledWith('21');
    if (development) expect(api.capture).toHaveBeenCalledExactlyOnceWith(failure);
    expect(api.create).toHaveBeenCalledOnce();
    expect(props('alert').message).toContain('已保存');
    expect(all(root).some((el) => el.type === 'form')).toBe(false);
  } finally {
    app.unmount();
  }
});

it('只读采购价按明确辅料、供应商及币种主键回显，物料类别缺失时不猜面料', async () => {
  const { app, root, vm } = mount();
  const rule = { id: '11', version: 2, status: 'APPROVED', price: '8', materialId: '20', supplierId: '7', currencyId: '010' };
  const references = () => all(root).filter(n => n.type === 'reference' && n.props.enabled).map(n => [n.props.source, n.props.id]);
  try {
    api.rule.mockResolvedValueOnce({ data: { ...rule, accessoryFlag: true } });
    await vm.open(rule.id);
    await settle();
    expect(references()).toEqual(expect.arrayContaining([['materialAccessory', '20'], ['partnerSupplier', '7'], ['basicCurrency', '010']]));
    api.rule.mockResolvedValueOnce({ data: rule });
    await vm.open(rule.id);
    await settle();
    expect(references().some(([source]) => source === 'materialAccessory' || source === 'materialItem')).toBe(false);
  } finally {
    app.unmount();
  }
});

it('价格试算读取当前匹配规则，历史价按行主键对应的档案展示，单号不充当原单主键', async () => {
  const app = renderer.createApp(PricingPreview);
  for (const name of ['modal', 'typography-paragraph', 'form', 'row', 'col', 'form-item', 'input', 'date-picker', 'space', 'button', 'statistic', 'result'])
    app.component('a-' + name, container(name));
  const root = node('root');
  const vm = app.mount(root) as unknown as InstanceType<typeof PricingPreview>;
  const query = { materialId: '41', supplierId: '009', currencyId: '3', unitName: '件', quantity: '1', date: '2026-12-30' };
  try {
    vm.open({ title: '纽扣', query, trial: true, accessory: true, price: true, allowed: () => true });
    await settle();
    api.matches.mockResolvedValue({ data: { ...query, id: '77', price: '1.25', version: 4 } });
    await click(root, '试算');
    expect(all(root).find(n => n.type === 'reference' && n.props.source === 'materialPricing')?.props.id).toBe('77');
    api.history.mockResolvedValue({ data: [{ ...query, orderNo: '012', price: '0.18' }] });
    await click(root, '历史采购价');
    const grid = all(root).find(n => n.type === 'grid')!.props;
    const [line] = grid['data-source'];
    const columns = grid.columns.filter((c: { companyDisplay?: unknown }) => c.companyDisplay);
    expect(columns.map((c: { companyDisplay: (row: unknown) => string }) => c.companyDisplay(line)))
      .toEqual(['materialAccessory/41', 'partnerSupplier/009', 'basicCurrency/3']);
    expect(line.price).toBe('0.18');
  } finally {
    app.unmount();
  }
});

it('定价详情不预取物料与全量分类，按需共用同次请求，权限变化丢弃迟到的分类响应', async () => {
  vi.clearAllMocks();
  const rule = { id: '11', version: 2, status: 'DRAFT', materialId: '20', categoryId: '30', categoryName: '已选分类' };
  api.rule.mockResolvedValue({ data: rule });
  api.detail.mockResolvedValue({ data: { id: '20', categoryId: '30', specs: [{ name: 'S' }] } });
  api.categories.mockResolvedValue({ data: [{ id: '30', name: '分类A' }] });
  const { root, app, vm } = mount();
  const control = (field: string, type: string) => {
    const item = all(root).find((n) => n.type === 'form-item' && n.props.name === field)!;
    expect(item, field).toBeDefined();
    return all(item).find((n) => n.type === type)!.props;
  };
  const choose = () => control('categoryId', 'select');
  try {
    await vm.open('11');
    await settle();
    expect(choose().options[0].label).toBe('已选分类');
    expect(api.detail).not.toHaveBeenCalled();
    expect(api.categories).not.toHaveBeenCalled();
    control('unitName', 'auto-complete').onFocus();
    expect(api.detail).not.toHaveBeenCalled();
    control('spec', 'auto-complete').onFocus();
    control('colorCode', 'auto-complete').onFocus();
    await settle();
    expect(api.detail).toHaveBeenCalledTimes(1);
    expect(api.categories).not.toHaveBeenCalled();
    choose().onDropdownVisibleChange(true);
    user.permissionVersion++;
    await settle();
    expect(choose().options[0].label).toBe('已选分类');
    choose().onDropdownVisibleChange(true);
    await settle();
    expect(choose().options[0].label).toBe('分类A');
    choose().onDropdownVisibleChange(true);
    expect(api.categories).toHaveBeenCalledTimes(2);
    expect(api.detail).toHaveBeenCalledTimes(2);
  } finally {
    app.unmount();
  }
});
