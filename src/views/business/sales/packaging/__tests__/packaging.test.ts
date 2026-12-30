import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { defineComponent, h, reactive, ref, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container, type TestNode } from '/@/test-utils/renderer';
import { CompanyTools, TableOperator } from '/@/test-utils/reference-layout';
import { changes, tolerance, display, schemeTree, lineChanges, historyFields } from '/@/constants/business/sales/packaging/packaging-const';
import type { Visible } from '/@/components/business/design/page-design';
import type { Packaging, PackagingLine } from '/@/api/business/sales/packaging/packaging-model';
import type { ReferenceColumn } from '/@/components/business/design/reference-fields';
import ReferenceValues from '/@/components/business/design/reference-values.vue';
import PackagingHint from '../components/packaging-hint.vue';
import Form from '../form.vue';
import List from '../list.vue';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  detail: vi.fn(),
  references: vi.fn(),
  reset: vi.fn(),
  restore: vi.fn(),
  restoreTable: vi.fn(),
  success: vi.fn(),
}));
vi.mock('/@/lib/axios', () => ({ getRequest: mocks.get, postRequest: mocks.post, putRequest: mocks.put, deleteRequest: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('ant-design-vue', () => ({
  message: { success: mocks.success, error: vi.fn(), warning: vi.fn() },
  Modal: { confirm: vi.fn() },
  theme: { useToken: () => ({ token: ref({}) }) },
}));
vi.mock('@ant-design/icons-vue', () => ({ SearchOutlined: () => null, ReloadOutlined: () => null, PlusOutlined: () => null }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, expose, slots }) {
      const close = () => {
        (attrs.onClose as () => void)();
        return true;
      };
      expose({ requestClose: close, resetChanges: mocks.reset, captureScroll: () => mocks.restore });
      return () => h('panel', attrs, attrs.open ? [...(slots.default?.() ?? []), ...(slots.footer?.({ close }) ?? [])] : []);
    },
  }),
}));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({ default: container('section') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, expose }) {
      expose({ captureScroll: () => mocks.restoreTable });
      return () => h('table', attrs);
    },
  }),
}));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: container('boolean') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: container('supplier') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('customer') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));
vi.mock('/@/components/support/dict-label/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: container('summary') }));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: CompanyTools }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: container('extra') }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/filter-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/filter-pins.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/field-filters.vue', () => ({ default: () => null }));
vi.mock('/@/views/business/material/overage-control/components/material-picker-modal.vue', () => ({ default: container('picker') }));

// 与销售订单列表用例一致，兼容 Vitest 在 Node 下默认生成的 SSR 模板。
for (const [file, definition] of [
  ['form', Form],
  ['list', List],
  ['components/packaging-hint', PackagingHint],
  ['../../../../components/business/design/reference-values', ReferenceValues],
] as const) {
  const component = definition as unknown as Record<string, unknown>;
  if (component.render || !component.ssrRender) continue;
  const filename = fileURLToPath(new URL('../' + file + '.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const template = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: filename,
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', template.code)({ ...VueRuntime, vShow: {} });
}

const denied = reactive(new Set<string>());
const user = reactive({
  permissionsReady: true,
  dynamicResources: new Set<string>(),
  fieldPermissionMap: new Map(),
  permissionVersion: '1',
  loginStamp: 'user',
  hasPermission: (key: string) => !denied.has(key),
  canViewField: (resource: string, field: string) => !denied.has(resource + '.' + field),
  canEditField: (resource: string, field: string) => !denied.has(resource + '.write.' + field),
});

describe('包装方案', () => {
  const row: Packaging = {
    id: '991200000000000010',
    version: 2,
    minimumQty: '97',
    maximumQty: '102',
    formula: 'BasePrice',
    remark: 'A',
    upLimit: '3',
  };
  it('按版本展示获权的主表动态值，保留零值且不把包装物字段放入方案', () => {
    const column = (code: string, anchor = 'name', active = true): Visible => ({
      field: { code, name: '限额', anchor, active, kind: 'NUMBER', inList: false, searchable: false },
      create: false,
      edit: false,
      options: [],
    });
    const fields = [column('a'), column('b', 'rows.lines'), column('c', 'name', false), column('d')];
    const version = { ...row, extensions: { a: ['0'], b: ['2'], c: ['3'], revoked: ['4'] } };
    expect(historyFields(version, fields)).toEqual([fields[0]]);
    expect(historyFields(row, fields)).toEqual([]);
    expect(historyFields(version, [])).toEqual([]);
  });
  it('同名客户不能混成一个分组，通用方案独立展示', () => {
    const nodes = schemeTree([
      { ...row, name: '公版' },
      { ...row, id: '2', customerId: '12', customerName: '同名' },
      { ...row, id: '3', customerId: '13', customerName: '同名' },
    ]);
    expect(nodes.map((n) => n.value)).toEqual(['general', 'customer:12', 'customer:13']);
    expect(nodes[0].children[0].value).toBe('scheme:' + row.id);
  });
  it('原物料键不变，只提交授权变化，不传成本快照', () => {
    const before = { id: '99', materialId: '1', usageQty: '1', lineRemark: '旧备注', unitPrice: '200' };
    expect(lineChanges([{ ...before, lineRemark: '', usageQty: '0' }], [before], (k) => k !== 'usageQty')).toEqual([{ id: '99', lineRemark: '' }]);
    expect(lineChanges([{ ...before, id: undefined }], [], () => true)).toEqual([{ materialId: '1', usageQty: '1', lineRemark: '旧备注' }]);
  });
  it('按闭区间提示，缺权不推断', () => {
    expect(tolerance(row, '96.9999')).toBe('低于下限');
    expect(tolerance(row, '97')).toBe('在允许范围内');
    expect(tolerance(row, '102')).toBe('在允许范围内');
    expect(tolerance(row, '102.0001')).toBe('超过上限');
    expect(tolerance({ ...row, maximumQty: undefined }, '100')).toBe('');
    expect(tolerance(row, null)).toBe('');
  });
  it('编辑只提交变更，保留零、明确清空和字符串主键', () => {
    expect(changes({ ...row, upLimit: '0', remark: undefined, formula: '0', boxPrice: '10' }, row, (k) => k !== 'formula')).toEqual({
      id: row.id,
      version: 2,
      upLimit: '0',
      remark: null,
    });
  });
  it('新增不提交身份、状态、计算与审计字段', () => {
    expect(changes({ ...row, disabledFlag: false, createByName: '外部', boxPrice: '9' }, undefined, () => true)).toEqual({
      upLimit: '3',
      formula: 'BasePrice',
      remark: 'A',
    });
  });
  it('旧包装方式和包材类型按原编码展示', () => {
    expect(display('packMethod', 4)).toBe('单色单码');
    expect(display('boxType', 2)).toBe('天地板');
  });
});

describe('包装方案保存后留在原记录', () => {
  const base = '/admin/sales/packaging';
  const fields = {
    name: '方案甲', packMethod: 2, qtyStart: '1', qtyEnd: '100', lowLimit: '3', upLimit: '2', capacity: 10,
    boxType: 1, unit: 'cm', length: '30', width: '10', height: '20', basePrice: '2', formula: 'BasePrice',
  };
  const from = { ...fields, id: '9007199254740993101', version: 4, disabledFlag: true };
  const target = { ...from, id: '9007199254740993102', name: '已停用目标', version: 6 };
  const created = {
    ...from,
    id: '9007199254740993103',
    code: 'BZ0003',
    version: 0,
    extensions: { label: ['服务端值'] },
    lines: [{ id: '9007199254740993201', materialId: '19', materialCode: 'M19', usageQty: '1', unitPrice: '5', rowExtensions: { kind: ['甲'] } }],
  };
  const definition = (code: string, anchor: string) => ({
    field: { code, name: code, kind: 'TEXT', anchor, active: true, searchable: false, inList: false },
    create: true, edit: true, options: [],
  });
  const projections: Record<string, Record<string, string>> = {
    customer: { '31': '客户分组' },
    partnerSupplier: { '41': '供方现状' },
    materialItem: { '19': '面料说明' },
    materialAccessory: { '20': '辅料说明' },
    salesPackaging: { [from.id]: '方案甲期限', [target.id]: '目标期限', [created.id]: '新方案期限' },
    salesOrder: { '51': '订单提示' },
  };
  const referencePath = (source: string) => '/admin/pageFields/' + source + '/references';
  let pageRows: Packaging[];
  let unmount: (() => void) | undefined;
  beforeEach(() => {
    denied.clear();
    user.dynamicResources.clear();
    user.permissionVersion = '1';
    user.loginStamp = 'user';
    pageRows = [from, target];
    mocks.references.mockReset().mockImplementation(async (path: string, params: { ids?: string }) => {
      const values = projections[path.split('/')[3]];
      return {
        data: {
          columns: [{ code: 'ext_hint', label: '备注' }],
          rows: (params.ids?.split(',') ?? []).filter((id) => values?.[id]).map((id) => ({ id, values: { ext_hint: values[id] } })),
        },
      };
    });
    mocks.get.mockReset().mockImplementation(async (path: string, params?: unknown) => {
      if (path.endsWith('/references')) return mocks.references(path, params);
      if (path.endsWith('/extensions')) return { data: { revision: 1, fields: [definition('label', 'record'), definition('kind', 'rows.lines')] } };
      if (path === base + '/tree') return { data: pageRows.map((row) => ({ ...row })) };
      if (path === base + '/page') return { data: { list: pageRows.map((row) => ({ ...row })), total: 66 } };
      return mocks.detail(path);
    });
    mocks.detail.mockReset().mockResolvedValue({ data: structuredClone(created) });
    mocks.post.mockReset().mockResolvedValue({ data: created.id });
    mocks.put.mockReset().mockResolvedValue({ data: created.id });
  });
  afterEach(() => unmount?.());
  const find = (root: TestNode, type: string) => all(root).find((item) => item.type === type)!;
  const panel = (root: TestNode) => find(root, 'panel');
  const model = (root: TestNode) => find(panel(root), 'form').props.model;
  const filter = (root: TestNode) => all(panel(root)).find((item) => item.props.placeholder === '按物料编码或名称筛选')!;
  async function mount(orderId?: string) {
    const app = orderId ? renderer.createApp(PackagingHint, { orderId }) : renderer.createApp(List);
    app.provide(ssrContextKey, { modules: new Set() });
    for (const name of [
      'form', 'form-item', 'row', 'spin', 'input', 'input-number', 'textarea', 'radio-group', 'radio-button', 'select',
      'button', 'space', 'card', 'pagination', 'modal', 'popconfirm', 'tag', 'alert', 'empty', 'collapse', 'collapse-panel',
      'descriptions', 'descriptions-item', 'list', 'list-item',
    ]) app.component('a-' + name, container(name));
    app.component('a-tree-select', defineComponent({
      inheritAttrs: false,
      setup(_, { slots, attrs }) {
        type Entry = { title: string; value: string };
        return () => {
          const groups = attrs['tree-data'] as (Entry & { children: Entry[] })[];
          // 每个树节点单独承载标题插槽。直接拼接多个插槽会把各自的 v-if 分支键放进同一层。
          return h('tree-select', attrs, groups.flatMap((group) => [group, ...group.children].map((row) =>
            h('tree-node', { key: row.value, value: row.value }, slots.title?.(row) ?? [])
          )));
        };
      },
    }));
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();
    return root;
  }
  async function selectSource(root: TestNode) {
    find(root, 'table').props.rowSelection.onChange([from.id]);
    await settle();
  }
  async function createDraft(root: TestNode) {
    await click(root, '新建');
    Object.assign(model(root), fields);
    await settle();
  }
  const references = <Row = Packaging>(root: TestNode) =>
    (find(root, 'table').props.columns as ReferenceColumn<Row>[]).filter((column) => column.reference);
  async function settleReferences() {
    // 先渲染可见节点，再等待引用批读及回填。
    await settle();
    await settle();
  }
  it('列表客户和箱材供应商按真实外键只读显示，同名空键不补值，撤权同时废止旧回调', async () => {
    user.dynamicResources.add('customer').add('partnerSupplier');
    pageRows = [
      { ...from, customerName: '同名', customerId: '31', supplierName: '同名', supplierId: '41' },
      { ...target, customerName: '同名', supplierName: '同名' },
    ];
    const root = await mount();
    await settleReferences();
    expect(mocks.references).toHaveBeenCalledWith(referencePath('customer'), { view: 'list', ids: '31' });
    expect(mocks.references).toHaveBeenCalledWith(referencePath('partnerSupplier'), { view: 'list', ids: '41' });
    const [customer, supplier] = references(root);
    expect(customer.title).toBe('客户·备注');
    expect(customer.companyDisplay(pageRows[0])).toBe('客户分组');
    expect(supplier.companyDisplay(pageRows[0])).toBe('供方现状');
    expect(customer.companyDisplay(pageRows[1])).toBe('—');
    expect(supplier.companyDisplay(pageRows[1])).toBe('—');
    expect(JSON.stringify(find(root, 'table').props['data-source'])).not.toContain('客户分组');
    denied.add('partnerSupplier.ext_hint');
    await settleReferences();
    expect(supplier.companyDisplay(pageRows[0])).toBe('—');
    expect(references(root).map((column) => column.title)).toEqual(['客户·备注']);
  });
  it('方案树按授权节点批读，通用节点不查档案，替换候选排除来源，选中后读取详情', async () => {
    user.dynamicResources.add('salesPackaging').add('customer');
    pageRows = [{ ...from, customerId: '31', customerName: '某客户' }, target];
    const root = await mount();
    const tree = find(root, 'tree-select');
    tree.props.onDropdownVisibleChange(true);
    await settleReferences();
    // 不同分支可能按相反顺序挂载。要求一次批读且主键集合精确匹配，再逐节点验证值的归属。
    const batches = mocks.references.mock.calls.filter(([path]) => path === referencePath('salesPackaging'));
    expect(batches).toHaveLength(1);
    expect(batches[0][1].view).toBe('list');
    expect(batches[0][1].ids.split(',').sort()).toEqual([from.id, target.id].sort());
    const nodeText = (key: string) => content(all(tree).find((item) => item.type === 'tree-node' && item.props.value === key)!).trim();
    expect(nodeText('customer:31')).toContain('客户分组');
    expect(nodeText('scheme:' + from.id)).toContain('方案甲期限');
    expect(nodeText('scheme:' + target.id)).toContain('目标期限');
    expect(nodeText('general')).toBe('通用方案');
    tree.props.onDropdownVisibleChange(false);
    tree.props['onUpdate:value']('general');
    await settleReferences();
    expect(mocks.references.mock.calls.some(([, params]) => params.view === 'detail')).toBe(false);
    tree.props['onUpdate:value']('scheme:' + from.id);
    await settleReferences();
    expect(mocks.references).toHaveBeenCalledWith(referencePath('salesPackaging'), { view: 'detail', ids: from.id });
    await selectSource(root);
    await click(root, '复制方案');
    const modal = find(root, 'modal');
    const replacement = find(modal, 'tree-select');
    replacement.props.onDropdownVisibleChange(true);
    await settleReferences();
    expect(content(modal)).toContain('方案甲期限');
    expect(content(replacement)).toContain('目标期限');
    expect(content(replacement)).not.toContain('方案甲期限');
    replacement.props['onUpdate:value']('scheme:' + target.id);
    await settleReferences();
    expect(mocks.references).toHaveBeenCalledWith(referencePath('salesPackaging'), { view: 'detail', ids: target.id });
    expect(mocks.post).not.toHaveBeenCalled();
  });
  it('只读方案回显客户和供应商详情，缺少来源姓名查看权的引用不请求，草稿仍干净', async () => {
    user.dynamicResources.add('customer').add('partnerSupplier');
    denied.add('sales:packaging:update');
    denied.add('partnerSupplier.name');
    mocks.detail.mockResolvedValueOnce({ data: { ...from, customerId: '31', customerName: '某客户', supplierId: '41' } });
    const root = await mount();
    await selectSource(root);
    await click(root, '详情');
    await settleReferences();
    expect(content(panel(root))).toContain('客户分组');
    expect(content(panel(root))).not.toContain('供方现状');
    expect(mocks.references.mock.calls.some(([path]) => path === referencePath('partnerSupplier'))).toBe(false);
    expect(panel(root).props.dirty).toBe(false);
    expect(JSON.stringify(panel(root).props.draft)).not.toContain('客户分组');
  });
  it('新选面辅料按类别和可见主键读取，引用值与类别均不进入行草稿和保存请求', async () => {
    user.dynamicResources.add('materialItem').add('materialAccessory');
    const root = await mount();
    await createDraft(root);
    expect(mocks.references).not.toHaveBeenCalled();
    const picker = find(panel(root), 'picker');
    expect(picker.props['reference-context']).toBe('salesPackaging');
    find(panel(root), 'radio-group').props['onUpdate:value']('lines');
    picker.props.onConfirm([{ id: '19', code: 'M19', accessoryFlag: 0 }, { id: '20', code: 'M20', accessoryFlag: 1 }]);
    await settleReferences();
    expect(mocks.references).toHaveBeenCalledWith(referencePath('materialItem'), { view: 'detail', ids: '19' });
    expect(mocks.references).toHaveBeenCalledWith(referencePath('materialAccessory'), { view: 'detail', ids: '20' });
    const [fabric, accessory] = references<PackagingLine>(panel(root));
    const lines = model(root).lines;
    expect(fabric.companyDisplay(lines[0])).toBe('面料说明');
    expect(fabric.companyDisplay(lines[1])).toBe('—');
    expect(accessory.companyDisplay(lines[1])).toBe('辅料说明');
    expect(JSON.stringify(lines)).not.toMatch(/ext_hint|面料说明|辅料说明|accessoryFlag/);
    await click(root, '保存');
    expect(mocks.post).toHaveBeenCalledWith(base, {
      ...fields, lines: [{ materialId: '19', usageQty: '1' }, { materialId: '20', usageQty: '1' }],
    });
  });
  it('已存混合包装物按 materialId 批读，保留行扩展，筛选及撤权后不泄露旧引用', async () => {
    user.dynamicResources.add('materialItem').add('materialAccessory');
    denied.add('materialItem.disabledFlag');
    const lines = [...created.lines, { id: '9007199254740993202', materialId: '20', materialCode: 'M20' }];
    mocks.detail.mockResolvedValueOnce({ data: { ...from, lines } });
    const root = await mount();
    await selectSource(root);
    await click(root, '详情');
    expect(mocks.references).not.toHaveBeenCalled();
    find(panel(root), 'radio-group').props['onUpdate:value']('lines');
    await settleReferences();
    expect(mocks.references).toHaveBeenCalledExactlyOnceWith(referencePath('materialAccessory'), { view: 'detail', ids: '19,20' });
    const [column] = references<PackagingLine>(panel(root));
    expect(column.companyDisplay(lines[0])).toBe('—');
    expect(column.companyDisplay(lines[1])).toBe('辅料说明');
    expect(model(root).lines[0].rowExtensions).toEqual({ kind: ['甲'] });
    filter(root).props['onUpdate:value']('M19');
    await settleReferences();
    expect(mocks.references).toHaveBeenLastCalledWith(referencePath('materialAccessory'), { view: 'detail', ids: '19' });
    expect(column.companyDisplay(lines[1])).toBe('—');
    expect(panel(root).props.dirty).toBe(false);
    denied.add('salesPackaging.materialId');
    await settleReferences();
    expect(find(panel(root), 'table')).toBeUndefined();
    expect(mocks.references).toHaveBeenCalledTimes(2);
  });
  it('订单试算区分订单、方案、客户和供应商，按各自来源读详情，未进行试算时不预取', async () => {
    user.dynamicResources.add('salesOrder').add('salesPackaging').add('customer').add('partnerSupplier');
    mocks.detail.mockResolvedValueOnce({ data: [{ ...from, customerId: '31', supplierId: '41' }] });
    const root = await mount('51');
    expect(mocks.references).not.toHaveBeenCalled();
    await click(root, '包装试算');
    await settleReferences();
    for (const [source, ids] of [['salesOrder', '51'], ['salesPackaging', from.id], ['customer', '31'], ['partnerSupplier', '41']]) {
      expect(mocks.references).toHaveBeenCalledWith(referencePath(source), { view: 'detail', ids });
      expect(content(root)).toContain(projections[source][ids]);
    }
    denied.add('sales:order:query');
    await settleReferences();
    expect(content(root)).not.toMatch(/订单提示|方案甲期限|客户分组|供方现状/);
  });
  it('来源读取失败时隐藏引用列，原入口可重试', async () => {
    user.dynamicResources.add('customer');
    pageRows = [{ ...from, customerId: '31' }];
    mocks.references.mockRejectedValueOnce(new Error('disconnected'));
    const root = await mount();
    await settleReferences();
    expect(references(root)).toEqual([]);
    await click(root, '关联档案字段加载失败，重试');
    await settleReferences();
    expect(references(root)[0].companyDisplay(pageRows[0])).toBe('客户分组');
  });
  it('新增回填真实行键、动态列和编码，保留页签、筛选、勾选及滚动，再次保存只更新同一方案的差异', async () => {
    const root = await mount();
    const table = find(root, 'table');
    table.props.query.keyword = '方案';
    table.props.onQueryChange();
    await settle();
    find(root, 'pagination').props.onChange(2, 10);
    await settle();
    await selectSource(root);
    await createDraft(root);
    model(root).lines = [{ materialId: '19', materialCode: 'M19', usageQty: '1', rowExtensions: { kind: ['甲'] } }];
    panel(root).props.draft.extensions.label = ['输入值'];
    find(panel(root), 'radio-group').props['onUpdate:value']('lines');
    filter(root).props['onUpdate:value']('M19');
    await settle();
    const originalPanel = panel(root);
    await click(root, '保存');
    expect(mocks.post).toHaveBeenCalledWith(base, {
      ...fields, extensions: { label: ['输入值'] }, lines: [{ materialId: '19', usageQty: '1', rowExtensions: { kind: ['甲'] } }],
    });
    expect(mocks.detail).toHaveBeenCalledWith(base + '/' + created.id);
    expect(panel(root)).toBe(originalPanel);
    expect(panel(root).props).toMatchObject({ open: true, dirty: false, draft: created });
    expect(find(panel(root), 'radio-group').props.value).toBe('lines');
    expect(filter(root).props.value).toBe('M19');
    expect(mocks.reset).toHaveBeenCalledTimes(1);
    expect(mocks.restore).toHaveBeenCalledTimes(1);
    expect(mocks.restoreTable).toHaveBeenCalledTimes(1);
    expect(mocks.get).toHaveBeenCalledWith(base + '/page', expect.objectContaining({ pageNum: 2, keyword: '方案' }));
    expect(find(root, 'pagination').props.current).toBe(2);
    expect(find(root, 'table').props.rowSelection.selectedRowKeys).toEqual([from.id]);
    expect(await panel(root).props['save-changes']()).toBe(false);
    model(root).lines[0].usageQty = '3';
    model(root).lines[0].rowExtensions.kind = ['乙'];
    const latest = { ...created, version: 5, lines: [{ ...created.lines[0], usageQty: '3', rowExtensions: { kind: ['乙'] } }] };
    mocks.detail.mockResolvedValue({ data: latest });
    await settle();
    await click(root, '保存');
    expect(mocks.put).toHaveBeenCalledWith(base, {
      id: created.id, version: 0, lines: [{ id: created.lines[0].id, usageQty: '3', rowExtensions: { kind: ['乙'] } }],
    });
    expect(panel(root).props).toMatchObject({ open: true, dirty: false, draft: latest });
    model(root).length = '30.00';
    await settle();
    await click(root, '保存');
    expect(mocks.put).toHaveBeenLastCalledWith(base, { id: created.id, version: 5, length: '30.00' });
    expect(panel(root).props).toMatchObject({ open: true, dirty: false, draft: { version: 5, length: '30' } });
    expect(mocks.post).toHaveBeenCalledTimes(1);
  });
  it('校验和业务失败保留草稿，成功但回读失败时只可重新读取，不再新增', async () => {
    const root = await mount();
    await click(root, '新建');
    await click(root, '保存');
    expect(mocks.post).not.toHaveBeenCalled();
    Object.assign(model(root), fields);
    mocks.post.mockRejectedValueOnce({ data: { code: 30002 } });
    await click(root, '保存');
    expect(panel(root).props).toMatchObject({ open: true, dirty: true, busy: false, draft: fields });
    expect(mocks.success).not.toHaveBeenCalled();
    mocks.detail.mockRejectedValueOnce({ data: { code: 30005 } });
    await click(root, '保存');
    expect(find(panel(root), 'alert').props.message).toContain('方案已保存');
    expect(panel(root).props['save-changes']).toBeUndefined();
    expect(panel(root).props.draft.name).toBeUndefined();
    await click(root, '重新读取方案');
    expect(panel(root).props).toMatchObject({ open: true, dirty: false, draft: created });
    expect(mocks.post).toHaveBeenCalledTimes(2);
    expect(mocks.detail).toHaveBeenCalledTimes(2);
  });
  it('新增权不代替修改权，新增后已启用的方案也保持只读', async () => {
    denied.add('sales:packaging:update');
    const root = await mount();
    await createDraft(root);
    await click(root, '保存');
    expect(panel(root).props).toMatchObject({ open: true, dirty: false, draft: created });
    expect(panel(root).props['save-changes']).toBeUndefined();
    await click(root, '关闭');
    denied.clear();
    mocks.detail.mockResolvedValueOnce({ data: { ...from, disabledFlag: false } });
    await selectSource(root);
    await click(root, '详情');
    expect(panel(root).props.open).toBe(true);
    expect(panel(root).props['save-changes']).toBeUndefined();
    expect(mocks.put).not.toHaveBeenCalled();
  });
  it('连点只提交一次，权限变化后旧响应不会回填或通知成功', async () => {
    const root = await mount();
    await createDraft(root);
    let finish!: (value: unknown) => void;
    mocks.post.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const save = panel(root).props['save-changes'];
    const pending = save();
    expect(await save()).toBe(false);
    user.permissionVersion = '2';
    await settle();
    finish({ data: created.id });
    expect(await pending).toBe(false);
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.detail).not.toHaveBeenCalled();
    expect(mocks.success).not.toHaveBeenCalled();
    expect(panel(root).props.open).toBe(false);
    expect(panel(root).props.draft.name).toBeUndefined();
  });
  it('写入成功但缺少主键时留在回执，禁止再次提交', async () => {
    const root = await mount();
    await createDraft(root);
    mocks.post.mockResolvedValueOnce({ data: '' });
    const save = panel(root).props['save-changes'];
    await click(root, '保存');
    expect(find(panel(root), 'alert').props.message).toContain('方案已保存');
    expect(await save()).toBe(false);
    expect(mocks.detail).not.toHaveBeenCalled();
    expect(mocks.post).toHaveBeenCalledTimes(1);
  });
  it('复制留在原弹窗，打开失败可继续读取同一主键，进入详情后只发修改请求', async () => {
    const root = await mount();
    find(root, 'pagination').props.onChange(2, 10);
    await settle();
    await selectSource(root);
    await click(root, '复制方案');
    const modal = find(root, 'modal');
    find(modal, 'input').props['onUpdate:value']('新包装');
    await settle();
    const submit = all(modal).find((item) => item.type === 'button' && content(item) === '复制为停用方案')!.props.onClick;
    await Promise.all([submit(), submit()]);
    await settle();
    expect(mocks.post).toHaveBeenCalledWith(base + '/copies', expect.objectContaining({ id: from.id, version: 4, name: '新包装' }));
    expect(find(root, 'modal')).toBe(modal);
    expect(find(modal, 'alert').props.message).toContain('已复制为停用方案');
    expect(content(modal)).not.toContain('复制为停用方案');
    expect(find(root, 'pagination').props.current).toBe(2);
    expect(find(root, 'table').props.rowSelection.selectedRowKeys).toEqual([from.id]);
    mocks.detail.mockRejectedValueOnce(new Error('disconnected'));
    await click(root, '打开已保存方案');
    expect(find(root, 'modal')).toBe(modal);
    expect(find(modal, 'alert').props.message).toContain('方案已保存');
    await submit();
    await click(root, '打开已保存方案');
    expect(mocks.detail.mock.calls).toEqual([[base + '/' + created.id], [base + '/' + created.id]]);
    expect(find(root, 'modal')).toBeUndefined();
    expect(panel(root).props).toMatchObject({ open: true, dirty: false, draft: created });
    model(root).remark = '复核完成';
    mocks.detail.mockResolvedValueOnce({ data: { ...created, version: 1, remark: '复核完成' } });
    await settle();
    await click(root, '保存');
    expect(mocks.put).toHaveBeenCalledWith(base, { id: created.id, version: 0, remark: '复核完成' });
    expect(mocks.post).toHaveBeenCalledTimes(1);
  });
  it('替换包装物仅接受停用目标的真实主键和新版本，旧详情不能继续保存', async () => {
    const root = await mount();
    await selectSource(root);
    await click(root, '复制方案');
    const modal = find(root, 'modal');
    find(modal, 'tree-select').props['onUpdate:value']('scheme:' + target.id);
    await settle();
    await find(modal, 'popconfirm').props.onConfirm();
    await settle();
    expect(mocks.post).toHaveBeenCalledWith(base + '/copies', expect.objectContaining({
      id: from.id, version: from.version, targetId: target.id, targetVersion: target.version,
    }));
    expect(find(modal, 'alert').props.message).toContain('未取得正确的方案标识');
    expect(content(modal)).not.toContain('打开已保存方案');
    await click(root, '关闭');
    await click(root, '复制方案');
    find(find(root, 'modal'), 'tree-select').props['onUpdate:value']('scheme:' + target.id);
    await settle();
    mocks.post.mockResolvedValueOnce({ data: target.id });
    await find(root, 'popconfirm').props.onConfirm();
    await settle();
    expect(find(root, 'alert').props.message).toContain('包装物已替换');
    mocks.detail.mockResolvedValueOnce({ data: target }).mockResolvedValueOnce({ data: { ...target, version: 7, lines: created.lines } });
    await click(root, '打开已保存方案');
    expect(panel(root).props.open).toBe(false);
    await click(root, '打开已保存方案');
    expect(mocks.detail).toHaveBeenLastCalledWith(base + '/' + target.id);
    expect(panel(root).props).toMatchObject({ open: true, dirty: false, draft: { id: target.id, version: 7, lines: created.lines } });
    expect(mocks.post).toHaveBeenCalledTimes(2);
  });
  it('复制业务失败可修正，写入结果未知时阻止重复复制', async () => {
    const root = await mount();
    await selectSource(root);
    await click(root, '复制方案');
    const modal = find(root, 'modal');
    find(modal, 'input').props['onUpdate:value']('副本');
    await settle();
    mocks.post.mockRejectedValueOnce({ data: { code: 30002 } }).mockRejectedValueOnce({ data: { code: 30004 } });
    await click(root, '复制为停用方案');
    expect(find(modal, 'input').props.value).toBe('副本');
    await click(root, '复制为停用方案');
    expect(find(modal, 'alert').props.message).toContain('结果未知');
    expect(content(modal)).not.toContain('复制为停用方案');
    expect(content(modal)).not.toContain('打开已保存方案');
    expect(mocks.post).toHaveBeenCalledTimes(2);
  });
  it('弹窗打开后撤销目标修改权，旧确认不能替换或退化成新建', async () => {
    const root = await mount();
    await selectSource(root);
    await click(root, '复制方案');
    const modal = find(root, 'modal');
    find(modal, 'tree-select').props['onUpdate:value']('scheme:' + target.id);
    await settle();
    const confirm = find(modal, 'popconfirm').props.onConfirm;
    denied.add('salesPackaging.write.lines');
    await confirm();
    expect(mocks.post).not.toHaveBeenCalled();
  });
});
