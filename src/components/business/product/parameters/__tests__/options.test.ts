// 与其他选项表单一致，使用 vitest.config.ts 的 web 模式执行真实 Vue 模板。
import { beforeEach, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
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
  saved: vi.fn(),
  reset: vi.fn(),
  restore: vi.fn(),
}));
const extension = ref<string>();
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
vi.mock('/@/components/business/design/company-tools.vue', () => ({
  default: { methods: { detail: (_id: string, show: () => unknown) => show() }, render: () => null },
}));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: { render: () => null } }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('grid') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('tools') }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: env.error } }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => env.session,
  isCurrentSession: (s: number) => s === env.session,
  readSaveFailure: (error: unknown) => error,
}));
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
    dirty: { get value() { return extension.value !== undefined; } },
    discardLoad: vi.fn(),
    load: env.load,
    validate: () => true,
    attach: (value: object) => extension.value === undefined ? value : { ...value, extensions: { extra: [extension.value] } },
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      setup(_, { slots, attrs, expose }) {
        expose({ resetChanges: env.reset, captureScroll: () => env.restore, requestClose: () => attrs.onClose && (attrs.onClose as () => void)() });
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
  extension.value = undefined;
  env.load.mockImplementation(async () => { extension.value = undefined; });
  env.page.mockResolvedValue({ data: { list: [row], total: 1 } });
  env.detail.mockResolvedValue({ data: row });
  env.add.mockResolvedValue({ data: row.id });
  env.update.mockResolvedValue({ data: null });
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
    app = renderer.createApp(Form, { resource, onSaved: env.saved });
  for (const name of ['form', 'form-item', 'row', 'col', 'spin', 'button', 'space', 'switch', 'input', 'select', 'date-picker', 'alert'])
    app.component('a-' + name, container(name));
  const form = app.mount(root) as unknown as { open: (id?: string) => Promise<void>; isOpen: boolean; dirty: boolean; busy: boolean; recordId?: string };
  const model = () => all(root).find((item) => item.type === 'form')!.props.model as Partial<Rule>;
  const submit = () => all(root).find((item) => item.type === 'form')!.props.onFinish();
  const panel = () => all(root).find((item) => item.type === 'panel')!.props;
  return { form, root, model, submit, panel, close: () => app.unmount() };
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

const translation: Rule = {
  id: '9223372036854775806', version: 2, sizeCode: 'XL2', translation: '加大', addNumber: false, addClothingNotes: false,
};
it('码制翻译新增保存两项 false，提交去空格，回读后继续编辑同一条且未查询仓库', async () => {
  const vm = mount('productSizeTranslate');
  try {
    env.add.mockResolvedValueOnce({ data: translation.id });
    env.detail.mockResolvedValueOnce({ data: translation });
    await vm.form.open();
    await settle();
    expect(env.error).not.toHaveBeenCalled();
    Object.assign(vm.model(), { sizeCode: ' XL2 ', translation: '加大' });
    await click(vm.root, '保存');
    expect(env.add).toHaveBeenCalledWith({ sizeCode: 'XL2', translation: '加大', addNumber: false, addClothingNotes: false });
    expect(env.detail).toHaveBeenCalledWith(translation.id);
    expect(env.load).toHaveBeenLastCalledWith(translation.id, 2, false, translation, true);
    expect(vm.form.isOpen).toBe(true);
    expect(vm.form.dirty).toBe(false);
    expect(vm.panel().title).toBe('编辑码制翻译');
    expect(vm.model().sizeCode).toBe('XL2');
    expect(env.reset).toHaveBeenCalledTimes(2);
    expect(env.restore).toHaveBeenCalledOnce();
    expect(env.saved).toHaveBeenCalledWith(translation.id);
    vm.model().addClothingNotes = true;
    await settle();
    env.detail.mockResolvedValueOnce({ data: { ...translation, version: 4, addClothingNotes: true } });
    await click(vm.root, '保存');
    expect(env.add).toHaveBeenCalledOnce();
    expect(env.update).toHaveBeenCalledWith({ id: translation.id, version: 2, addClothingNotes: true });
    expect(vm.form.dirty).toBe(false);
    expect(vm.form.isOpen).toBe(true);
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
    await settle();
    await click(vm.root, '保存');
    expect(env.warning).toHaveBeenCalledWith('系数编码不可清空');
    expect(env.update).not.toHaveBeenCalled();
    Object.assign(vm.model(), { multiple: '0.9000', code: ' 001-a ', state: 1 });
    const updated = { ...row, code: '001-a', version: 6, multiple: '0.9', extensions: { extra: ['新值'] } };
    env.detail.mockResolvedValueOnce({ data: updated });
    await settle();
    await click(vm.root, '保存');
    expect(env.update).toHaveBeenCalledWith({ id: row.id, version: 3, multiple: '0.9000', code: '001-a' });
    expect(env.load).toHaveBeenCalledWith(row.id, 3, false, row, true);
    expect(env.load).toHaveBeenLastCalledWith(row.id, 6, false, updated, true);
    expect(vm.model().multiple).toBe('0.9');
    expect(vm.panel().open).toBe(true);
    expect(vm.form.dirty).toBe(false);
    extension.value = '再改';
    await settle();
    expect(vm.form.dirty).toBe(true);
    env.detail.mockResolvedValueOnce({ data: { ...updated, version: 8, extensions: { extra: ['再改'] } } });
    await click(vm.root, '保存');
    expect(env.update).toHaveBeenLastCalledWith({ id: row.id, version: 6, extensions: { extra: ['再改'] } });
    expect(vm.form.dirty).toBe(false);
  } finally {
    vm.close();
  }
});

it('新建价格系数读回生成编码，启用后的记录留在原面板并按状态转为只读', async () => {
  const vm = mount('productPriceRatio');
  try {
    await vm.form.open();
    Object.assign(vm.model(), { dispatchType: '整理', warehouseId: '20', categoryId: '30', maxQty: '100' });
    const active = { ...row, state: 1 };
    env.detail.mockResolvedValueOnce({ data: active });
    await click(vm.root, '保存');
    expect(env.add.mock.calls[0][0]).not.toHaveProperty('code');
    expect(env.load).toHaveBeenLastCalledWith(active.id, active.version, false, active, false);
    expect(vm.panel().open).toBe(true);
    expect(vm.panel().title).toBe('价格系数详情');
    expect(vm.model().code).toBe(row.code);
    expect(content(vm.root)).not.toContain('保存');
    await vm.submit();
    expect(env.update).not.toHaveBeenCalled();
  } finally {
    vm.close();
  }
});

it('只有新增权限时保存后只能查看，不能继续按新增授权写入', async () => {
  env.permits.add('product:sizeTranslate:update');
  const vm = mount('productSizeTranslate');
  try {
    await vm.form.open();
    Object.assign(vm.model(), { sizeCode: 'XL2', translation: '加大' });
    env.add.mockResolvedValueOnce({ data: translation.id });
    env.detail.mockResolvedValueOnce({ data: translation });
    await click(vm.root, '保存');
    expect(vm.panel().open).toBe(true);
    expect(vm.panel().title).toBe('码制翻译详情');
    expect(env.load).toHaveBeenLastCalledWith(translation.id, 2, false, translation, false);
    expect(await vm.submit()).toBe(false);
    expect(env.add).toHaveBeenCalledOnce();
    expect(env.update).not.toHaveBeenCalled();
  } finally {
    vm.close();
  }
});

it('回填的历史字段两端有空格时也保持干净，保存其他字段不夹带历史值', async () => {
  const vm = mount('productSizeTranslate');
  try {
    env.detail.mockResolvedValueOnce({ data: { ...translation, translation: ' 加大 ' } });
    await vm.form.open(translation.id);
    expect(vm.form.dirty).toBe(false);
    vm.model().addNumber = true;
    env.detail.mockResolvedValueOnce({ data: { ...translation, addNumber: true, version: 4 } });
    await vm.submit();
    expect(env.update).toHaveBeenCalledWith({ id: translation.id, version: 2, addNumber: true });
  } finally {
    vm.close();
  }
});

it('新增成功后回读超时，只重试读取，不能重复新增，表单切入编辑态', async () => {
  const vm = mount('productSizeTranslate');
  try {
    await vm.form.open();
    Object.assign(vm.model(), { sizeCode: 'XL2', translation: '加大' });
    const submit = all(vm.root).find((item) => item.type === 'form')!.props.onFinish;
    env.add.mockResolvedValueOnce({ data: translation.id });
    env.detail.mockRejectedValueOnce(new Error('暂时不可用')).mockResolvedValueOnce({ data: translation });
    expect(await submit()).toBe(false);
    await settle();
    expect(vm.panel().open).toBe(true);
    expect(all(vm.root).find((item) => item.type === 'alert')?.props.message).toContain('已保存');
    expect(env.saved).toHaveBeenCalledWith(translation.id);
    expect(await submit()).toBe(false);
    await click(vm.root, '重新读取');
    expect(env.detail).toHaveBeenCalledTimes(2);
    expect(env.detail).toHaveBeenLastCalledWith(translation.id);
    expect(env.add).toHaveBeenCalledOnce();
    expect(vm.form.dirty).toBe(false);
    expect(vm.form.recordId).toBe(translation.id);
    expect(vm.panel().title).toBe('编辑码制翻译');
  } finally {
    vm.close();
  }
});

it('新增返回空主键时不以原表再次提交，不查猜测的最新一条', async () => {
  const vm = mount('productSizeTranslate');
  try {
    await vm.form.open();
    Object.assign(vm.model(), { sizeCode: 'XL2', translation: '加大' });
    env.add.mockResolvedValueOnce({ data: '' });
    await click(vm.root, '保存');
    expect(vm.panel().open).toBe(true);
    expect(vm.panel().title).toBe('码制翻译');
    expect(all(vm.root).find((item) => item.type === 'alert')?.props.message).toContain('已保存');
    expect(content(vm.root)).not.toContain('保存');
    expect(env.detail).not.toHaveBeenCalled();
    expect(env.add).toHaveBeenCalledOnce();
    expect(env.saved).toHaveBeenCalledOnce();
  } finally {
    vm.close();
  }
});

it('更新成功后拒收其他记录或旧版本，重新读取也只查原目标', async () => {
  const vm = mount('productPriceRatio');
  try {
    await vm.form.open(row.id);
    vm.model().multiple = '0.3';
    env.detail.mockResolvedValueOnce({ data: { ...row, id: '999' } })
      .mockResolvedValueOnce({ data: { ...row, version: row.version - 1 } })
      .mockResolvedValueOnce({ data: { ...row, version: 7, multiple: '0.3' } });
    expect(await vm.submit()).toBe(false);
    await settle();
    expect(vm.panel().open).toBe(true);
    expect(all(vm.root).find((item) => item.type === 'form')).toBeUndefined();
    await click(vm.root, '重新读取');
    expect(all(vm.root).find((item) => item.type === 'form')).toBeUndefined();
    await click(vm.root, '重新读取');
    expect(env.update).toHaveBeenCalledOnce();
    expect(env.detail.mock.calls.map(([id]) => id)).toEqual([row.id, row.id, row.id, row.id]);
    expect(vm.model().multiple).toBe('0.3');
    expect(vm.form.dirty).toBe(false);
  } finally {
    vm.close();
  }
});

it('业务拒绝保存保留草稿，网络结果不明阻止重发', async () => {
  const vm = mount('productPriceRatio');
  try {
    await vm.form.open(row.id);
    vm.model().multiple = '0.3';
    env.update.mockRejectedValueOnce({ code: 30001 }).mockRejectedValueOnce({ code: 30004 });
    expect(await vm.submit()).toBe(false);
    expect(vm.form.dirty).toBe(true);
    expect(vm.model().multiple).toBe('0.3');
    expect(vm.form.busy).toBe(false);
    expect(await vm.submit()).toBe(false);
    await settle();
    expect(vm.panel().open).toBe(true);
    expect(all(vm.root).find((item) => item.type === 'alert')?.props.message).toContain('结果未知');
    expect(await vm.submit()).toBe(false);
    expect(env.update).toHaveBeenCalledTimes(2);
    expect(env.saved).not.toHaveBeenCalled();
  } finally {
    vm.close();
  }
});

it.each([true, false])('撤回查看权后清空敏感字段，区分回读和提交失败，已写入=%s', async (saved) => {
  const vm = mount('productPriceRatio');
  try {
    await vm.form.open(row.id);
    vm.model().multiple = '0.3';
    const endpoint = saved ? env.detail : env.update;
    endpoint.mockRejectedValueOnce({ code: 30005 });
    expect(await vm.submit()).toBe(false);
    await settle();
    expect(vm.panel().open).toBe(true);
    expect(vm.panel().draft).toEqual({});
    expect(all(vm.root).find((item) => item.type === 'alert')?.props.message.includes('已保存')).toBe(saved);
    expect(content(vm.root)).not.toContain('重新读取');
    expect(vm.panel()['save-changes'] ?? vm.panel().saveChanges).toBeUndefined();
  } finally {
    vm.close();
  }
});

it('写入在途禁止重复提交，换公司后忽略旧回包和旧详情', async () => {
  const vm = mount('productSizeTranslate');
  try {
    await vm.form.open();
    Object.assign(vm.model(), { sizeCode: 'XL2', translation: '加大' });
    let complete!: (response: { data: string }) => void;
    env.add.mockReturnValueOnce(new Promise((resolve) => { complete = resolve; }));
    const pending = vm.submit();
    expect(vm.form.busy).toBe(true);
    expect(await vm.submit()).toBe(false);
    expect(env.add).toHaveBeenCalledOnce();
    env.session++;
    complete({ data: translation.id });
    expect(await pending).toBe(false);
    expect(env.detail).not.toHaveBeenCalled();
    expect(env.saved).not.toHaveBeenCalled();
    expect(vm.form.busy).toBe(false);
  } finally {
    vm.close();
  }
});

it('保存后列表更新，原记录和勾选跟随主键，导航位置按新顺序更新', async () => {
  const other = { ...translation, id: '991', sizeCode: 'M' };
  const updated = { ...translation, version: 5, translation: '已更新' };
  env.page.mockResolvedValueOnce({ data: { list: [translation, other], total: 2 } })
    .mockResolvedValueOnce({ data: { list: [other, updated], total: 2 } });
  env.detail.mockResolvedValueOnce({ data: translation }).mockResolvedValueOnce({ data: updated });
  const vm = mountList('productSizeTranslate');
  try {
    await settle();
    vm.find('grid').rowSelection.onChange([translation.id]);
    await settle();
    await click(vm.root, '详情');
    expect(vm.find('panel').navigation.position).toBe('1 / 2');
    vm.find('grid').query.keyword = '未应用的搜索条件';
    vm.find('panel').draft.translation = '已更新';
    await settle();
    await click(vm.root, '保存');
    await settle();
    expect(vm.find('panel').open).toBe(true);
    expect(vm.find('panel').navigation.position).toBe('2 / 2');
    expect(vm.find('grid').rowSelection.selectedRowKeys).toEqual([translation.id]);
    expect(env.page).toHaveBeenCalledTimes(2);
    expect(env.page.mock.calls[1][0].keyword).toBeUndefined();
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
