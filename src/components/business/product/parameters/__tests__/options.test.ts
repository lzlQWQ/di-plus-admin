// 与其他选项表单一致，使用 vitest.config.ts 的 web 模式执行真实 Vue 模板。
import { beforeEach, expect, it, vi } from 'vitest';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import type { Rule } from '/@/api/business/product/price-ratio/price-ratio-model';
import { access, changes, display, issue, type Resource } from '../rules';
import Form from '../form.vue';
import List from '../list.vue';

const env = vi.hoisted(() => ({
  permits: new Set<string>(),
  rights: new Set<string>(),
  hidden: new Set<string>(),
  session: 1,
  page: vi.fn(),
  exportExcel: vi.fn(),
  enable: vi.fn(),
  confirm: vi.fn(),
  detail: vi.fn(),
  add: vi.fn(),
  update: vi.fn(),
  warehouse: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  load: vi.fn(),
}));
const user = {
  permissionsReady: true,
  hasPermission: (name: string) => !env.permits.has(name),
  canViewField: (resource: string, key: string) => !env.hidden.has(resource + '.' + key),
  canEditField: (resource: string, key: string) => !env.rights.has(resource + '.' + key),
};
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('ant-design-vue', () => ({
  message: { warning: env.warning, success: vi.fn(), info: vi.fn() },
  Modal: { confirm: env.confirm },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: container('filter') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: { render: () => null } }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: { render: () => null } }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('grid') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('tools') }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: env.error } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => env.session, isCurrentSession: (s: number) => s === env.session }));
vi.mock('/@/api/business/product/price-ratio/price-ratio-api', () => ({ priceRatioApi: env }));
vi.mock('/@/api/business/product/size-translate/size-translate-api', () => ({ sizeTranslateApi: env }));
vi.mock('/@/api/business/basic/warehouse/warehouse-api', () => ({ warehouseApi: { queryTree: env.warehouse } }));
vi.mock('/@/components/business/product/category-tree-select/index.vue', () => ({ default: { render: () => null } }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: { render: () => null } }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: { render: () => null } }));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: { render: () => null } }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    ready: { value: true },
    writable: { value: false },
    problem: { value: '' },
    dirty: { value: false },
    load: env.load,
    validate: () => true,
    attach: (value: object) => value,
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      setup(_, { slots, attrs, expose }) {
        expose({ resetChanges: vi.fn() });
        return () => h('panel', attrs, [...(slots.default?.() ?? []), ...(slots.footer?.() ?? [])]);
      },
    }),
  };
});

const row: Rule = {
  id: '121',
  version: 3,
  state: 0,
  autoCode: true,
  code: 'PX-006',
  dispatchType: '整理',
  warehouseId: '20',
  categoryId: '30',
  minQty: '0',
  maxQty: '100',
  effectiveDate: '2026-12-29',
  multiple: '0.15',
  specialType: 0,
};
beforeEach(() => {
  vi.clearAllMocks();
  env.permits.clear();
  env.hidden.clear();
  env.rights.clear();
  env.session = 1;
  env.page.mockResolvedValue({ data: { list: [row], total: 1 } });
  env.detail.mockResolvedValue({ data: row });
  env.warehouse.mockResolvedValue({ data: [{ id: '20', name: '车间仓库', root: false }] });
});

function mountList(resource: Resource) {
  const root = node('root'),
    app = renderer.createApp(List, { resource });
  for (const tag of [
    'form',
    'form-item',
    'row',
    'col',
    'spin',
    'button',
    'space',
    'input',
    'card',
    'pagination',
    'alert',
    'tag',
    'switch',
    'select',
    'date-picker',
  ]) {
    app.component('a-' + tag, container(tag));
  }
  app.mount(root);
  const find = (name: string) => all(root).find((node) => node.type === name)!.props;
  return { root, find, close: () => app.unmount() };
}

it('列表导出复用刚查询的表头条件、关键词和动态列，过滤被撤权的开关', async () => {
  env.hidden.add('productSizeTranslate.addNumber');
  const vm = mountList('productSizeTranslate');
  try {
    await settle();
    const query = vm.find('grid').query;
    const filters = [{ field: 'translation', value: '加大' }];
    Object.assign(query, { keyword: 'XL2', headerFilters: filters, addNumber: true, addClothingNotes: false, extensionFilter: 'ext_test' });
    await vm.find('form').onFinish();
    await settle();
    query.keyword = '未经查询';
    await click(vm.root, '导出');
    expect(env.exportExcel).toHaveBeenCalledWith(
      expect.objectContaining({
        keyword: 'XL2',
        headerFilters: filters,
        addNumber: undefined,
        addClothingNotes: false,
        extensionFilter: 'ext_test',
      })
    );
    expect(vm.find('grid').columns.map((column: { dataIndex: string }) => column.dataIndex)).not.toContain('addNumber');
  } finally {
    vm.close();
  }
});

it('确认启用时再次判断权限，拒绝撤权后提交', async () => {
  const vm = mountList('productPriceRatio');
  try {
    await settle();
    vm.find('grid').rowSelection.onChange([row.id]);
    await settle();
    await click(vm.root, '启用');
    env.permits.add('product:priceRatio:enable');
    await env.confirm.mock.calls[0][0].onOk();
    expect(env.enable).not.toHaveBeenCalled();
  } finally {
    vm.close();
  }
});

function mount(resource: Resource) {
  const root = node('root'),
    app = renderer.createApp(Form, { resource });
  for (const name of ['form', 'form-item', 'row', 'col', 'spin', 'button', 'space', 'switch', 'input', 'select', 'date-picker', 'alert'])
    app.component('a-' + name, container(name));
  const form = app.mount(root) as unknown as { open: (id?: string) => Promise<void> };
  const model = () => all(root).find((item) => item.type === 'form')!.props.model as Partial<Rule>;
  return { form, root, model, close: () => app.unmount() };
}

it('规则需要当前查询、来源和来源名称权限，码制翻译不依赖仓库和分类', () => {
  const ratio = access('productPriceRatio', user);
  expect(ratio.can('add')).toBe(true);
  env.permits.add('basic:warehouse:query');
  expect(ratio.can('add')).toBe(false);
  expect(access('productSizeTranslate', user).can('add')).toBe(true);
  env.permits.clear();
  env.hidden.add('productCategory.name');
  expect(ratio.can('query')).toBe(false);
  expect(ratio.permitted('enable', row)).toBe(false);
});

it('系数编码按修改权限编辑，隐藏、只读和未修改项都不回传', () => {
  const ratio = access('productPriceRatio', user);
  env.hidden.add('productPriceRatio.link');
  env.rights.add('productPriceRatio.dispatchType');
  expect(ratio.write('code', row)).toBe(true);
  expect(ratio.write('code', { ...row, autoCode: false })).toBe(true);
  expect(ratio.write('code', { ...row, state: 1 })).toBe(false);
  env.rights.add('productPriceRatio.code');
  const patch = changes({ ...row, code: '越权', link: '隐藏', dispatchType: '改动', multiple: '0.2' }, row, ratio.editable, (key) =>
    ratio.write(key, row)
  );
  expect(patch).toEqual({ multiple: '0.2' });
  expect(ratio.write('code', { ...row, autoCode: false })).toBe(false);
  expect(display(row, 'warehouseId')).toBe('—');
});

it('新增及修改逐字段授权，启停动作独立，启用后拒绝修改删除', () => {
  const ratio = access('productPriceRatio', user);
  env.rights.add('productPriceRatioCreate.multiple');
  expect(ratio.write('multiple')).toBe(false);
  expect(ratio.write('multiple', row)).toBe(true);
  env.permits.add('product:priceRatio:enable');
  expect(ratio.permitted('enable', row)).toBe(false);
  const active = { ...row, state: 1 };
  expect(ratio.permitted('disable', active)).toBe(true);
  expect(ratio.permitted('delete', active)).toBe(false);
  expect(ratio.permitted('update', active)).toBe(false);
  expect(ratio.write('multiple', active)).toBe(false);
  expect(ratio.permitted('delete', { ...row, state: 2 })).toBe(true);
});

it('按十进制校验下限不含、上限含，避免浮点误判和超精度', () => {
  const validate = (r: Partial<Rule>) => issue({ ...row, ...r }, access('productPriceRatio', user).required, () => true);
  expect(validate({ minQty: '9999999999.999998', maxQty: '9999999999.999999' })).toBeUndefined();
  expect(validate({ maxQty: '0' })).toContain('大于零');
  expect(validate({ minQty: '100' })).toContain('小于');
  expect(validate({ minQty: '1.1234567' })).toContain('6 位');
  expect(validate({ multiple: '1.12345' })).toContain('4 位');
  expect(validate({ dispatchType: ' ' })).toContain('派工类型');
});

it('码制翻译新增保存两项 false，提交去空格，未查询仓库', async () => {
  const vm = mount('productSizeTranslate');
  try {
    await vm.form.open();
    await settle();
    expect(env.error).not.toHaveBeenCalled();
    Object.assign(vm.model(), { sizeCode: ' XL2 ', translation: '加大' });
    await click(vm.root, '保存');
    expect(env.add).toHaveBeenCalledWith({ sizeCode: 'XL2', translation: '加大', addNumber: false, addClothingNotes: false });
    expect(env.warehouse).not.toHaveBeenCalled();
  } finally {
    vm.close();
  }
});

it('价格系数只上传改动字段及原主键版本，仓库来源限制 material', async () => {
  const vm = mount('productPriceRatio');
  try {
    await vm.form.open(row.id);
    await settle();
    expect(env.warehouse).toHaveBeenCalledWith({ purpose: 'material' });
    expect(all(vm.root).find((node) => node.type === 'select')?.props.options).toEqual([{ value: '20', label: '车间仓库' }]);
    Object.assign(vm.model(), { code: ' ' });
    await click(vm.root, '保存');
    expect(env.warning).toHaveBeenCalledWith('系数编码不可清空');
    expect(env.update).not.toHaveBeenCalled();
    Object.assign(vm.model(), { multiple: '0.9000', code: ' 001-a ', state: 1 });
    await click(vm.root, '保存');
    expect(env.update).toHaveBeenCalledWith({ id: row.id, version: 3, multiple: '0.9000', code: '001-a' });
    expect(env.load).toHaveBeenCalledWith(row.id, 3, false, row, true);
  } finally {
    vm.close();
  }
});

it('有操作权但无可修改字段时价格系数只读，不提供保存', async () => {
  for (const key of access('productPriceRatio', user).editable) env.rights.add('productPriceRatio.' + key);
  const vm = mount('productPriceRatio');
  try {
    await vm.form.open(row.id);
    await settle();
    expect(all(vm.root).find((item) => item.type === 'panel')?.props.title).toBe('价格系数详情');
    expect(all(vm.root).find((item) => item.type === 'input' && item.props.value === row.code)?.props.disabled).toBeDefined();
    expect(all(vm.root).filter((item) => item.type === 'button')).toHaveLength(1);
    expect(env.warehouse).not.toHaveBeenCalled();
  } finally {
    vm.close();
  }
});

it('切换公司后不再提交之前打开的参数', async () => {
  const vm = mount('productSizeTranslate');
  try {
    await vm.form.open();
    await settle();
    Object.assign(vm.model(), { sizeCode: 'M', translation: '中码' });
    env.session++;
    await click(vm.root, '保存');
    expect(env.add).not.toHaveBeenCalled();
  } finally {
    vm.close();
  }
});
