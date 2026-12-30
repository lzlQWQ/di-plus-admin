import { CompanyTools, TableOperator } from '/@/test-utils/reference-layout';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { PAGE_SIZE } from '/@/constants/common-const';
import type { DevelopmentLine, DevelopmentVO, TemporaryVO } from '/@/api/business/material/development/development-model';
import DevelopmentForm from '/@/views/business/material/development/form.vue';
import DevelopmentList from '/@/views/business/material/development/list.vue';
import TemporaryForm from '/@/views/business/material/development/components/temporary-form.vue';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  getDownload: vi.fn(),
  captureError: vi.fn(),
  session: 1,
  warning: vi.fn(),
  success: vi.fn(),
  temporary: vi.fn(),
  temporaryDetail: vi.fn(),
  fabrics: vi.fn(),
  restore: vi.fn(),
  baseline: vi.fn(),
  detail: vi.fn(),
  preview: vi.fn(),
  archiveFields: false,
  showMaterial: vi.fn(),
  lineFields: false,
  list: vi.fn(),
  confirm: vi.fn(),
}));
const user = reactive({
  permissionsReady: true,
  permissionVersion: 1,
  denied: new Set<string>(),
  hasPermission: (key: string) => !user.denied.has(key),
  canViewField: (scope: string, key: string) => !user.denied.has(scope + '.' + key),
  canEditField: (scope: string, key: string) => !user.denied.has('edit.' + scope + '.' + key),
});
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({ id: api.session }),
  getSessionGeneration: () => api.session,
  isCurrentSession: (s: { id: number }) => s.id === api.session,
  readSaveFailure: (error: { code?: number }) => ({ code: error.code }),
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.captureError } }));
vi.mock('ant-design-vue', () => ({
  message: { warning: api.warning, success: api.success, loading: vi.fn() },
  Modal: { confirm: api.confirm },
  theme: { useToken: () => ({ token: ref({}) }) },
}));
vi.mock('@ant-design/icons-vue', () => ({
  CloseOutlined: () => null,
  SearchOutlined: () => null,
  ReloadOutlined: () => null,
  PlusOutlined: () => null,
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/store/modules/system/dict', () => ({
  useDictStore: () => ({
    getDictData: () => [
      { id: '9121345678901234567', dataLabel: '米', dataValue: 'M' },
      { id: '4', dataLabel: '黑色', dataValue: 'BLK' },
    ],
  }),
}));
vi.mock('/@/views/business/material/item/form.vue', () => ({
  default: defineComponent({
    props: { referenceDialog: Boolean },
    setup(props, { expose }) {
      expose({ showModal: api.showMaterial });
      return () => h('formal-archive', { dialog: props.referenceDialog });
    },
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, slots, expose }) {
      expose({ captureScroll: () => api.restore, resetChanges: api.baseline, requestClose: () => true });
      return () => (attrs.open ? h('panel', attrs, [...(slots.default?.() ?? []), ...(slots.footer?.({ close: attrs.onClose }) ?? [])]) : null);
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
const showReferences = ref(false);
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: container('reference-values') }));
vi.mock('/@/components/business/design/reference-fields', () => ({
  useReferenceFields: <R,>(options: { source: string; id: (row: R) => string | null | undefined; enabled: () => boolean }) => {
    const read = (row: R) => options.id(row) ? options.source + '/' + options.id(row) : '—';
    return {
      columns: computed(() => showReferences.value && options.enabled() ? [{
        dataIndex: 'ref-' + options.source, reference: true, title: '当前档案', headerValue: read, companyDisplay: read,
      }] : []),
    };
  },
}));
vi.mock('/@/components/business/design/company-tools.vue', () => ({ default: CompanyTools }));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: container('enum') }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('row-settings') }));
vi.mock('/@/components/business/design/field-input.vue', () => ({ default: container('field-input') }));
vi.mock('/@/components/business/product/category-tree-select/index.vue', () => ({ default: container('category') }));
vi.mock('/@/components/support/dict-select/index.vue', () => ({ default: container('dict') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));

const id = '9007199254740993331',
  material = '9007199254740993332',
  first = '9007199254740993333',
  second = '9007199254740993334';
const lineId = '9007199254740993335',
  otherId = '9007199254740993336',
  category = '9007199254740993337',
  unit = '9121345678901234567';
const path = '/admin/material/development';
const source = {
  materialId: material,
  materialVersion: 0,
  materialCode: 'MF01',
  materialName: '斜纹',
  name: '斜纹',
  composition: '棉',
  spec: '两米',
  specifications: ['一米', '两米', '三米'],
  weight: '120 g/㎡',
};
const primary: TemporaryVO = {
  id: first,
  version: 0,
  temporaryCode: 'LS001',
  name: '针织',
  categoryId: category,
  purchaseUnitId: unit,
  processUnitId: unit,
  gramWeight: '100.0',
  costPrice: '40.22',
  colors: [{ code: 'BLK', name: '黑色', sortOrder: 0 }],
  temporaryEditable: true,
};
const secondary = { ...primary, id: second, version: 3, temporaryCode: 'LS002', name: '罗纹' };
function line({ id: temporaryId, version, ...data }: TemporaryVO, row: string): DevelopmentLine {
  return {
    ...data,
    id: row,
    version,
    temporaryId,
    temporaryVersion: version,
    archived: false,
    qualityAvailable: true,
    archiveAvailable: true,
    qualityState: 'PENDING',
    colorState: 'REJECTED',
    colorReason: '颜色偏深',
    priceState: 'APPROVED',
  };
}
function head(): DevelopmentVO {
  return {
    id,
    version: 9,
    number: 'MD001',
    name: '开发测试',
    fillDate: '2026-12-30',
    status: 'DRAFT',
    lines: [line(primary, lineId), line(secondary, otherId)],
  };
}
const page = (list: TemporaryVO[], total = list.length) => ({ data: { list, total } });
const field = (code: string, name: string, anchor: string, write = true) => ({
  field: { code, name, anchor, kind: 'TEXT', active: true, required: true },
  create: write,
  edit: write,
});
let unmount: (() => void) | undefined;
beforeEach(() => {
  vi.resetAllMocks();
  showReferences.value = false;
  user.denied.clear();
  api.lineFields = api.archiveFields = false;
  api.preview.mockResolvedValue({ data: source });
  api.detail.mockImplementation(() => ({ data: head() }));
  api.list.mockImplementation(() => ({ data: { list: [head()], total: 1 } }));
  api.temporary.mockResolvedValue(page([primary, secondary]));
  api.temporaryDetail.mockResolvedValue({ data: primary });
  api.restore.mockResolvedValue(undefined);
  api.fabrics.mockResolvedValue({ data: { list: [{ id: material, code: source.materialCode, name: source.materialName, version: 0 }], total: 1 } });
  api.postRequest.mockResolvedValue({ data: id });
  api.putRequest.mockResolvedValue({ data: undefined });
  api.getRequest.mockImplementation(async (url, params) => {
    if (url === '/admin/pageFields/materialDevelopment/extensions')
      return {
        data: { revision: 5, fields: api.lineFields ? [field('lab', '试样室', 'rows.lines'), field('locked', '内部标记', 'rows.lines', false)] : [] },
      };
    if (url === '/admin/material/item/extensions')
      return {
        data: { revision: 4, fields: api.archiveFields ? [field('origin', '产地', 'record'), field('private', '只读', 'record', false)] : [] },
      };
    if (url === '/admin/material/category/list') return { data: [{ id: category, name: '面料', code: 'A' }] };
    if (url === path + '/' + id) return api.detail();
    if (url === path + '/page') return api.list(params);
    if (url === path + '/temporaries/page') return api.temporary(params);
    if (url.startsWith(path + '/temporaries/')) return api.temporaryDetail(url);
    if (url === '/admin/material/item/page') return api.fabrics(params);
    if (url.startsWith(path + '/sources/')) return api.preview(url, params);
    throw new Error('未预期路径 ' + url);
  });
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
});

async function clickLink(root: ReturnType<typeof node>, label: string) {
  const link = all(root)
    .filter((item) => item.type === 'a' && content(item).trim() === label)
    .at(-1);
  expect(link).toBeDefined();
  const stopPropagation = vi.fn();
  link!.props.onClick({ stopPropagation });
  expect(stopPropagation).toHaveBeenCalledOnce();
  await settle();
}

async function mount(target: 'new' | 'saved' | 'temp' | 'browse' | 'list' = 'new') {
  const root = node('root');
  const reload = vi.fn();
  const app =
    target === 'temp'
      ? renderer.createApp(TemporaryForm, { onSaved: reload })
      : target === 'list'
      ? renderer.createApp(DevelopmentList)
      : renderer.createApp(DevelopmentForm, { onReloadList: reload });
  app.directive('privilege', {});
  for (const name of [
    'button',
    'row',
    'col',
    'space',
    'form',
    'form-item',
    'tag',
    'input',
    'textarea',
    'tabs',
    'tab-pane',
    'spin',
    'skeleton',
    'date-picker',
    'empty',
    'checkbox',
    'alert',
    'descriptions',
    'descriptions-item',
    'pagination',
    'result',
    'modal',
    'list',
    'list-item',
    'card',
  ])
    app.component('a-' + name, container(name));
  app.component(
    'a-table',
    defineComponent({
      inheritAttrs: false,
      setup:
        (_, { attrs, slots }) =>
        () => {
          const columns = attrs.columns as object[];
          return h('table', attrs, [
            ...columns.flatMap((column) => slots.headerCell?.({ column }) ?? []),
            ...(attrs.dataSource as object[]).map((record, index) =>
              h(
                'tr',
                { key: index },
                columns.map((column, cell) => h('td', { key: cell }, slots.bodyCell?.({ record, column }) ?? []))
              )
            ),
          ]);
        },
    })
  );
  const vm = app.mount(root) as unknown as InstanceType<typeof DevelopmentForm>;
  unmount = () => app.unmount();
  await settle();
  if (target !== 'temp' && target !== 'list') await vm.open(target === 'saved' ? id : undefined, target === 'browse');
  await settle();
  const items = (name: string) => all(root).filter((item) => item.type === name);
  const find = (name: string) => items(name).at(-1)!.props;
  const button = (text: string) => items('button').find((item) => content(item).trim() === text)?.props;
  const draft = () => (items('form')[0]?.props.model?.fillDate ? items('form')[0].props.model : items('panel')[0].props.draft) as DevelopmentVO;
  const table = () => find('table');
  const selection = () => table()['row-selection'] ?? table().rowSelection;
  const header = (key: string) =>
    items('header')
      .filter((item) => item.props.field === key)
      .at(-1)!.props;
  const check = async (...keys: string[]) => {
    selection().onChange(keys);
    await settle();
  };
  const pick = async () => {
    await click(root, '选择关联面料');
    await check(material);
    await click(root, '选用面料');
  };
  const tab = async (key = 'lines') => {
    find('tabs')['onUpdate:activeKey'](key);
    await settle();
  };
  const tick = async (label: string) => {
    const item = items('checkbox').find((node) => content(node).trim().startsWith(label))!;
    expect(item.props.disabled).not.toBe(true);
    item.props.onChange({ target: { checked: true } });
    await settle();
  };
  return { root, vm, reload, items, find, button, draft, table, header, selection, check, pick, tab, tick };
}

describe('开发单只读档案引用', () => {
  it('已入档链接在开发单上层打开只读档案，撤回原档查看权后卸载', async () => {
    const record = head();
    Object.assign(record.lines![1], { archived: true, materialId: material, materialCode: 'WL002' });
    api.detail.mockResolvedValueOnce({ data: record });
    const { root, items, tab } = await mount('saved');
    await tab();
    await clickLink(root, 'WL002');
    await vi.dynamicImportSettled();
    await settle();
    expect(items('formal-archive')[0].props.dialog).toBe(true);
    expect(api.showMaterial).toHaveBeenCalledWith({ id: material }, {}, true);
    user.denied.add('material:item:query');
    await settle();
    expect(items('formal-archive')).toHaveLength(0);
  });
  it('按开发单关联面料和候选档案实际主键显示，引用列不进入远程查询条件', async () => {
    showReferences.value = true;
    api.list.mockResolvedValueOnce({ data: { list: [{ ...head(), lines: [], materialId: material }], total: 1 } });
    const { table, root } = await mount('list');
    const materialColumn = () => table().columns.find((column: { dataIndex: string }) => column.dataIndex === 'ref-materialItem');
    expect(materialColumn().companyDisplay(table().dataSource[0])).toBe('materialItem/' + material);
    expect(materialColumn().headerQuery).toBe('resize');
    await click(root, '选择关联面料');
    expect(materialColumn().headerValue(table().dataSource[0])).toBe('materialItem/' + material);
    expect(materialColumn().headerQuery).toBe('resize');
  });
  it('已入档明细按正式外键显示，未入档行不借用临时主键，分类和档案授权分别撤销', async () => {
    showReferences.value = true;
    const record = head();
    Object.assign(record.lines![0], { archived: true, materialId: material });
    api.detail.mockResolvedValueOnce({ data: record });
    const { table, tab } = await mount('saved');
    await tab();
    const column = (key: string) => table().columns.find((c: { dataIndex: string }) => c.dataIndex === 'ref-' + key);
    expect(column('materialCategory').companyDisplay(table().dataSource[1])).toBe('materialCategory/' + category);
    expect(column('materialItem').companyDisplay(table().dataSource[0])).toBe('materialItem/' + material);
    expect(column('materialItem').companyDisplay(table().dataSource[1])).toBe('—');
    user.denied.add('materialDevelopment.materialId');
    await settle();
    expect(column('materialItem')).toBeUndefined();
    expect(column('materialCategory')).toBeDefined();
    user.denied.add('material:category:query');
    await settle();
    expect(column('materialCategory')).toBeUndefined();
  });
  it('预览与已选面料只读显示同一主键，清空后撤下且没有污染开发单草稿', async () => {
    const { items, pick, draft, root } = await mount();
    await pick();
    expect(items('reference-values').map((el) => el.props.id)).toEqual([material, material]);
    await click(root, '取消带入');
    expect(items('reference-values')).toHaveLength(1);
    expect(draft()).not.toHaveProperty('ref-materialItem');
    all(root).find((el) => el.props['aria-label'] === '清空关联面料')!.props.onClick();
    await settle();
    expect(items('reference-values')).toHaveLength(0);
  });
});

describe('开发单列表操作', () => {
  it('列表选料只应用最终确认，按查询条件翻页，保留服务端表头排序', async () => {
    const { root, find, header, check, button } = await mount('list');
    await click(root, '选择关联面料');
    expect(api.fabrics).toHaveBeenCalledWith(expect.objectContaining({ pageNum: 1, pageSize: PAGE_SIZE, disabledFlag: false }));
    await check(material);
    await click(root, '取消选料');
    expect(api.list).toHaveBeenCalledOnce();
    await click(root, '选择关联面料');
    find('input')['onUpdate:value'](' MF ');
    find('form').onFinish();
    await settle();
    find('input')['onUpdate:value']('未应用关键字');
    header('code').onSort();
    await settle();
    find('pagination').onChange(2, PAGE_SIZE);
    await settle();
    expect(api.fabrics.mock.lastCall?.[0]).toMatchObject({ keyword: 'MF', pageNum: 2, headerSort: { field: 'code', asc: true } });
    expect(button('选用面料')?.disabled).toBe(true);
    await check(material);
    await click(root, '选用面料');
    expect(api.list.mock.lastCall?.[0].materialId).toBe(material);
    expect(api.preview).not.toHaveBeenCalled();
  });
  it('浏览框中不可见的停用字段不参与查询，停用和缺少编码的面料不能带入', async () => {
    user.denied.add('materialItem.disabledFlag');
    user.denied.add('materialItem.colors');
    api.fabrics.mockResolvedValueOnce({
      data: {
        list: [
          { id: material, code: 'MF', name: '停用', disabledFlag: true },
          { id: second, name: '缺码' },
        ],
        total: 2,
      },
    });
    const { root, table, selection, button, check } = await mount();
    await click(root, '选择关联面料');
    expect(api.fabrics.mock.lastCall?.[0]).not.toHaveProperty('disabledFlag');
    expect(table().columns.some((column: { dataIndex: string }) => column.dataIndex === 'colors')).toBe(false);
    for (const row of table().dataSource) {
      expect(selection().getCheckboxProps(row).disabled).toBe(true);
      await check(row.id);
      expect(button('选用面料')?.disabled).toBe(true);
    }
  });
  it('双击正式面料立即进入逐项预览，取消不写来源值', async () => {
    const { root, table, draft, find } = await mount();
    await click(root, '选择关联面料');
    (table().customRow ?? table()['custom-row'])(table().dataSource[0]).onDblclick({});
    await settle();
    expect(find('panel').title).toContain('带入');
    await click(root, '取消带入');
    expect(draft().materialId).toBe(material);
    expect(draft().name).toBeUndefined();
  });
  it('审核前提醒完成入档，并在确认时核对主单版本', async () => {
    const { root, check, table } = await mount('list');
    await check(id);
    await click(root, '审核');
    expect(api.confirm.mock.lastCall?.[0].content).toContain('不能撤审');
    const confirm = api.confirm.mock.lastCall?.[0].onOk;
    table().dataSource[0] = { ...head(), version: 12 };
    await settle();
    await confirm();
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('已入档的已审核单据禁用撤审并解释原因，仍可正常结案', async () => {
    api.list.mockReturnValueOnce({ data: { list: [{ ...head(), status: 'APPROVED', revokeAllowed: false }], total: 1 } });
    const { check, button, find } = await mount('list');
    await check(id);
    expect(button('撤审')?.disabled).toBe(true);
    expect(find('alert').message).toContain('不能撤审');
    expect(button('结案')?.disabled).toBe(false);
  });
  it.each([true, undefined])('旧手工单仅关联单头，撤审提示为 %s 时仍可按权选择撤审', async (revokeAllowed) => {
    user.denied.add('materialDevelopment.lines');
    const record = { ...head(), status: 'APPROVED', materialId: material, materialCode: 'MF01', lines: undefined, revokeAllowed };
    api.list.mockReturnValueOnce({ data: { list: [record], total: 1 } });
    const { check, button, root } = await mount('list');
    await check(id);
    expect(button('撤审')?.disabled).toBe(false);
    expect(content(root)).not.toContain('有已入档明细');
    expect(api.confirm).not.toHaveBeenCalled();
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('无临时录入权的开单人可正常选择待开发，点击即显示浏览框', async () => {
    user.denied.add('material:development:temporary');
    const { root, button, find } = await mount('list');
    expect(button('新增临时面料')).toBeUndefined();
    await click(root, '待开发面料');
    expect(find('panel').title).toBe('选择待开发面料');
    expect(api.temporary).toHaveBeenCalledOnce();
  });
  it('缺字典或分类类型权时隐藏临时录入入口，字典缓存不能泄露单位，既有分类仍可按原权限显示', async () => {
    user.denied.add('materialCategory.kindId');
    const { root, button, table } = await mount('list');
    expect(button('新增临时面料')).toBeUndefined();
    expect(button('临时面料档案')).toBeDefined();
    await click(root, '待开发面料');
    expect(button('新增临时面料')).toBeUndefined();
    const column = (name: string) => table().columns.find((c: { dataIndex: string }) => c.dataIndex === name);
    const purchase = column('purchaseUnitId');
    expect(purchase.headerValue(table().dataSource[0])).toBe('米');
    user.denied.delete('materialCategory.kindId');
    await settle();
    expect(button('新增临时面料')).toBeDefined();
    user.denied.add('support:dict:query');
    await settle();
    expect(button('新增临时面料')).toBeUndefined();
    expect(column('categoryId')).toBeDefined();
    expect(column('purchaseUnitId')).toBeUndefined();
    expect(column('processUnitId')).toBeUndefined();
    expect(purchase.headerValue(table().dataSource[0])).toBe('—');
    expect(api.postRequest).not.toHaveBeenCalled();
  });
});

describe('面料开发关联档案预览', () => {
  it('新单不预勾，有值保留，仅带入选择项，保存按原主键和零版本复核', async () => {
    const { root, pick, check, selection, draft } = await mount();
    draft().name = '原开发名';
    await pick();
    expect(api.preview).toHaveBeenCalledWith(path + '/sources/' + material, { editing: false });
    expect(selection().selectedRowKeys).toEqual([]);
    await check('name', 'composition', 'spec');
    await click(root, '带入已选（2）');
    expect(draft()).toMatchObject({ name: '原开发名', composition: '棉', spec: '两米', materialId: material });
    expect(draft().weight).toBeUndefined();
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledWith(
      path,
      expect.objectContaining({
        name: '原开发名',
        composition: '棉',
        spec: '两米',
        materialId: material,
        materialVersion: 0,
      }),
      undefined
    );
  });
  it('更换规格可以取消，取消预览只保留关联，解除关联清除旧版本', async () => {
    const { root, pick, check, selection, draft } = await mount();
    draft().name = '原开发名';
    await pick();
    await click(root, '更换规格');
    expect(selection().selectedRowKeys).toEqual(['两米']);
    await check('三米');
    await click(root, '取消选规格');
    expect(content(root)).toContain('两米');
    await click(root, '取消带入');
    expect(draft().spec).toBeUndefined();
    expect(draft().materialId).toBe(material);
    await click(root, '预览带入');
    await click(root, '更换规格');
    await check('一米');
    await click(root, '确定规格');
    await click(root, '带入已选（1）');
    expect(draft().spec).toBe('一米');
    all(root)
      .find((item) => item.props['aria-label'] === '清空关联面料')!
      .props.onClick();
    await settle();
    await click(root, '保存');
    expect(api.postRequest.mock.lastCall?.[1]).not.toHaveProperty('materialVersion');
    expect(api.postRequest.mock.lastCall?.[1]).not.toHaveProperty('materialId');
  });
});
describe('保存后在原记录继续操作', () => {
  it('新建回填主键和版本，第二次只保存本次差异，表单和列表位置不变', async () => {
    const { root, draft, vm, button, reload, find } = await mount();
    const before = find('panel');
    draft().name = '第一单';
    api.detail.mockResolvedValueOnce({ data: { ...head(), name: '第一单', lines: [], version: 0 } });
    await settle();
    await click(root, '保存');
    expect(draft()).toMatchObject({ id, version: 0, name: '第一单', number: 'MD001' });
    expect(find('panel')).toBe(before);
    expect(vm.isOpen).toBe(true);
    expect(vm.dirty).toBe(false);
    expect(button('保存')?.disabled).toBe(true);
    draft().name = '第二次编辑';
    api.detail.mockResolvedValueOnce({ data: { ...head(), name: '第二次编辑', lines: [], version: 1 } });
    await settle();
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledOnce();
    expect(api.putRequest).toHaveBeenCalledExactlyOnceWith(path, { id, version: 0, name: '第二次编辑' }, undefined);
    expect(api.restore).toHaveBeenCalledTimes(2);
    expect(api.baseline).toHaveBeenCalledTimes(2);
    expect(reload.mock.calls).toEqual([[id], [id]]);
    expect(draft().version).toBe(1);
  });
  it('保留列表已应用条件、焦点和勾选，未查询的输入不改变已存单据定位', async () => {
    const { root, items, selection, check, find } = await mount('list');
    await check(id);
    items('form')[0].props.model.name = '未应用';
    await click(root, '详情');
    find('form').model.name = '新名称';
    await settle();
    await click(root, '保存');
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(api.list.mock.lastCall?.[0].name).toBeUndefined();
    expect(selection().selectedRowKeys).toEqual([id]);
    expect(find('panel').title).toContain('编辑面料开发单');
    expect(items('form')[0].props.model.name).toBe('未应用');
  });
  it.each(['缺主键', '回读失败', '错主键', '版本回退', '提交结果未知', '权限改变'])('%s 时阻止重复提交，面板留在原地给出核对提示', async (state) => {
    const { root, vm, draft, find, button, reload } = await mount(state === '版本回退' ? 'saved' : 'new');
    if (state === '缺主键') api.postRequest.mockResolvedValueOnce({ data: '' });
    if (state === '回读失败') api.detail.mockRejectedValueOnce(new Error('断网'));
    if (state === '错主键') api.detail.mockResolvedValueOnce({ data: { ...head(), id: second } });
    if (state === '版本回退') api.detail.mockResolvedValueOnce({ data: { ...head(), version: 7 } });
    if (state === '提交结果未知') api.postRequest.mockRejectedValueOnce(new Error('断网'));
    if (state === '权限改变') api.postRequest.mockRejectedValueOnce({ code: 30005 });
    draft().name = '临时名称';
    await settle();
    const save = button('保存')!.onClick;
    await click(root, '保存');
    expect(vm.isOpen).toBe(true);
    expect(button('保存')).toBeUndefined();
    expect(find('alert').message).toContain(state === '提交结果未知' ? '结果未知' : state === '权限改变' ? '权限已变化' : '已保存');
    expect(content(root)).not.toContain('临时名称');
    expect(reload).toHaveBeenCalledTimes(['权限改变', '提交结果未知'].includes(state) ? 0 : 1);
    await save();
    expect(api.postRequest.mock.calls.length + api.putRequest.mock.calls.length).toBe(1);
  });
  it('明确校验失败保留已录入草稿并允许修改后重试', async () => {
    api.postRequest.mockRejectedValueOnce({ code: 40001 });
    const { root, draft, button, vm } = await mount();
    draft().name = '待补充内容';
    await settle();
    await click(root, '保存');
    expect(vm.dirty).toBe(true);
    expect(draft().name).toBe('待补充内容');
    expect(button('保存')?.disabled).toBe(false);
    draft().name = '已调整';
    await settle();
    await click(root, '保存');
    expect(api.postRequest.mock.lastCall?.[1].name).toBe('已调整');
    expect(vm.dirty).toBe(false);
  });
  it('回读中重复保存只提交一次，切换账号后延迟响应不刷新或报成功', async () => {
    let resume!: () => void;
    api.detail.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resume = () => resolve({ data: head() });
        })
    );
    const { draft, button, reload } = await mount();
    draft().name = '延迟';
    await settle();
    const save = button('保存')!.onClick;
    const pending = save();
    await save();
    await settle();
    expect(api.postRequest).toHaveBeenCalledOnce();
    api.session++;
    resume();
    await pending;
    expect(reload).not.toHaveBeenCalled();
    expect(api.success).not.toHaveBeenCalled();
    expect(api.restore).not.toHaveBeenCalled();
  });
  it('临时料新建后读取失败仍保留面板，不能重复发码', async () => {
    api.postRequest.mockResolvedValueOnce({ data: first });
    api.temporaryDetail.mockRejectedValueOnce(new Error('权限变更'));
    const { root, find, button, reload } = await mount('temp');
    Object.assign(find('form').model, primary);
    await settle();
    const save = button('保存临时面料')!.onClick;
    await click(root, '保存临时面料');
    expect(find('alert').message).toContain('已保存');
    expect(button('保存临时面料')).toBeUndefined();
    expect(button('另建临时面料')).toBeUndefined();
    expect(reload).toHaveBeenCalledOnce();
    await save();
    expect(api.postRequest).toHaveBeenCalledOnce();
  });
});
describe('预览权限和过期响应', () => {
  it('来源成分、目的克重和默认权限分别撤销，仍可自行选规格，无权信息不显示不写入', async () => {
    user.denied.add('materialItem.composition');
    user.denied.add('edit.materialDevelopmentCreate.weight');
    user.denied.add('materialItem.defaultSpec');
    const { root, pick, table, check, selection, draft } = await mount();
    await pick();
    expect(table().dataSource.map((row: { key: string }) => row.key)).toEqual(['name', 'spec']);
    expect(content(root)).not.toContain(source.weight);
    await click(root, '选择规格');
    expect(selection().selectedRowKeys).toEqual([]);
    await check('三米');
    await click(root, '确定规格');
    await check('name', 'composition', 'weight', 'spec');
    await click(root, '带入已选（2）');
    expect(draft().spec).toBe('三米');
    await click(root, '保存');
    const body = api.postRequest.mock.lastCall?.[1];
    expect(body).toMatchObject({ name: source.name, spec: '三米' });
    expect(body).not.toHaveProperty('weight');
    expect(body).not.toHaveProperty('composition');
  });
  it('重新打开编辑时以编辑权限读取面料，只写空项，已填写的开发名不覆盖', async () => {
    const original = { ...head(), lines: [] };
    api.detail.mockResolvedValue({ data: original });
    const { root, pick, check, selection, table, draft } = await mount('saved');
    await pick();
    expect(api.preview).toHaveBeenCalledWith(path + '/sources/' + material, { editing: true });
    expect(selection().getCheckboxProps(table().dataSource[0]).disabled).toBe(true);
    await check('name', 'weight');
    await click(root, '带入已选（1）');
    expect(draft().name).toBe(original.name);
    await click(root, '保存');
    expect(api.putRequest).toHaveBeenCalledWith(path, { id, version: 9, materialId: material, materialVersion: 0, weight: source.weight }, undefined);
  });
  it.each(['取消', '会话改变', '角色撤权'])('%s 后迟到的来源响应不填值', async (state) => {
    let resolve!: () => void;
    api.preview.mockImplementation(
      () =>
        new Promise((done) => {
          resolve = () => done({ data: source });
        })
    );
    const { root, pick, draft, vm } = await mount();
    const initial = draft();
    await pick();
    if (state === '取消') await click(root, '取消带入');
    if (state === '会话改变') api.session++;
    if (state === '角色撤权') user.permissionVersion++;
    resolve();
    await settle();
    expect(initial.name).toBeUndefined();
    expect(initial.weight).toBeUndefined();
    expect(api.postRequest).not.toHaveBeenCalled();
    if (state === '角色撤权') expect(vm.isOpen).toBe(false);
  });
  it('新预览不能替换已带入值对应的原档版本', async () => {
    const { root, pick, check } = await mount();
    await pick();
    await check('name');
    await click(root, '带入已选（1）');
    api.preview.mockResolvedValueOnce({ data: { ...source, materialVersion: 1, name: '新名称' } });
    await click(root, '预览带入');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('重新选择'));
    await click(root, '保存');
    expect(api.postRequest.mock.lastCall?.[1]).toMatchObject({ materialVersion: 0, name: source.name });
  });
  it('核对来源主键不符时允许重查，失败期间不能写入', async () => {
    api.preview.mockResolvedValueOnce({ data: { ...source, materialId: first } });
    const { root, pick, button, find } = await mount();
    await pick();
    expect(find('alert').message).toContain('重新加载');
    expect(button('带入已选（0）')?.disabled).toBe(true);
    await click(root, '重新加载');
    expect(api.preview).toHaveBeenCalledTimes(2);
    expect(api.captureError).toHaveBeenCalledTimes(1);
  });
});

describe('待开发转单和明细维护', () => {
  it('多色允许同号异名，拦截空行与重复组合，按移动结果排序且不传来源主键', async () => {
    api.postRequest.mockResolvedValueOnce({ data: first });
    const { root, items, find } = await mount('temp');
    const draft = find('form').model;
    Object.assign(draft, { ...primary, colors: [{ id: otherId, code: ' BLK ', name: '黑色', sortOrder: 23 }] });
    await settle();
    await click(root, '添加颜色');
    await click(root, '保存临时面料');
    expect(api.warning).toHaveBeenLastCalledWith(expect.stringContaining('第2行'));
    const input = (label: string) => items('input').find((item) => item.props['aria-label'] === label)!.props;
    input('第2行色号')['onUpdate:value']('BLK');
    await settle();
    input('第2行颜色名称')['onUpdate:value'](' 黑色 ');
    await settle();
    await click(root, '保存临时面料');
    expect(api.warning).toHaveBeenLastCalledWith(expect.stringContaining('重复'));
    expect(api.postRequest).not.toHaveBeenCalled();
    input('第2行颜色名称')['onUpdate:value']('炭黑');
    await settle();
    items('button')
      .find((item) => item.props['aria-label'] === '上移第2色')!
      .props.onClick();
    await settle();
    await click(root, '保存临时面料');
    expect(api.postRequest.mock.lastCall?.[1].colors).toEqual([
      { code: 'BLK', name: '炭黑', sortOrder: 0 },
      { code: 'BLK', name: '黑色', sortOrder: 1 },
    ]);
    expect(find('panel').title).toContain('LS001');
    expect(api.baseline).toHaveBeenCalledOnce();
    expect(api.restore).toHaveBeenCalledOnce();
  });
  it('保存临时料留页回读，二次仅更新变更项，清空多色传 null，另建才进入新单', async () => {
    api.postRequest.mockResolvedValueOnce({ data: first });
    const { root, find, button } = await mount('temp');
    Object.assign(find('form').model, primary);
    await settle();
    await click(root, '保存临时面料');
    expect(api.temporaryDetail).toHaveBeenCalledWith(path + '/temporaries/' + first);
    expect(button('保存临时面料')?.disabled).toBe(true);
    await click(root, '移除');
    api.temporaryDetail.mockResolvedValueOnce({ data: { ...primary, version: 1, colors: undefined } });
    await click(root, '保存临时面料');
    expect(api.putRequest).toHaveBeenCalledExactlyOnceWith(path + '/temporaries', { id: first, version: 0, colors: null });
    find('form').model.name = '修改后的针织';
    await settle();
    expect(button('另建临时面料')?.disabled).toBe(true);
    api.temporaryDetail.mockResolvedValueOnce({ data: { ...primary, version: 2, name: '修改后的针织', colors: undefined } });
    await click(root, '保存临时面料');
    expect(api.putRequest.mock.lastCall?.[1]).toEqual({ id: first, version: 1, name: '修改后的针织' });
    expect(api.postRequest).toHaveBeenCalledOnce();
    await click(root, '另建临时面料');
    expect(find('panel').title).toBe('新增临时面料');
    expect(find('form').model.name).toBeUndefined();
  });
  it('临时维护权独立于开发单新增，双击已转单记录只读，未转单按字段修改', async () => {
    user.denied.add('material:development:add');
    user.denied.add('material:development:temporary');
    user.denied.add('edit.materialItem.colors');
    user.denied.add('materialItem.costPrice');
    const { root, find, button, table, tick } = await mount('list');
    expect(button('待开发面料')).toBeUndefined();
    await click(root, '临时面料档案');
    const transferred = { ...secondary, temporaryEditable: false };
    api.temporary.mockResolvedValueOnce(page([primary, transferred]));
    await tick('包含已转单');
    expect(api.temporary.mock.lastCall?.[0].includeTransferred).toBe(true);
    const open = async (key: string) => {
      const record = table().dataSource.find((row: DevelopmentLine) => row.temporaryId === key);
      expect(record).toBeDefined();
      (table().customRow ?? table()['custom-row'])(record).onDblclick({});
      await settle();
    };
    api.temporaryDetail.mockResolvedValueOnce({ data: transferred });
    await open(second);
    expect(find('panel').title).toContain('查看临时面料');
    expect(button('保存临时面料')).toBeUndefined();
    find('panel').onClose();
    await settle();
    expect(api.temporary).toHaveBeenCalledTimes(2);
    await open(first);
    expect(find('panel').title).toContain('编辑临时面料');
    expect(button('添加颜色')).toBeUndefined();
    expect(find('form').model.costPrice).toBeUndefined();
    Object.assign(find('form').model, { colors: [], name: '棉针织', costPrice: '13' });
    await settle();
    await click(root, '保存临时面料');
    expect(api.putRequest).toHaveBeenCalledExactlyOnceWith(path + '/temporaries', { id: first, version: 0, name: '棉针织' });
    expect(find('panel').title).toContain('编辑临时面料');
    expect(api.temporary).toHaveBeenCalledTimes(2);
    find('panel').onClose();
    await settle();
    expect(api.temporary.mock.lastCall?.[0].includeTransferred).toBe(true);
    expect(api.temporary).toHaveBeenCalledTimes(3);
  });
  it('无字典查看权时只维护临时料的其他授权项，分类和单位既不显示也不提交', async () => {
    user.denied.add('support:dict:query');
    const { root, items, find, button } = await mount('browse');
    await clickLink(root, 'LS001');
    expect(find('panel').title).toContain('编辑临时面料');
    expect(items('dict')).toHaveLength(0);
    expect(items('category')).toHaveLength(0);
    expect(button('另建临时面料')).toBeUndefined();
    const model = find('form').model;
    for (const key of ['categoryId', 'purchaseUnitId', 'processUnitId']) expect(model).not.toHaveProperty(key);
    Object.assign(model, { name: '条纹试样', categoryId: '4', purchaseUnitId: unit, processUnitId: unit });
    await settle();
    await click(root, '保存临时面料');
    expect(api.putRequest).toHaveBeenCalledExactlyOnceWith(path + '/temporaries', { id: first, version: 0, name: '条纹试样' });
  });
  it('新增时失去字典权限后即使调用旧按钮也不会提交已选主键', async () => {
    const { find, button, items } = await mount('temp');
    Object.assign(find('form').model, primary);
    await settle();
    const save = button('保存临时面料')!;
    expect(save.disabled).toBe(false);
    user.denied.add('support:dict:query');
    await save.onClick();
    await settle();
    expect(items('dict')).toHaveLength(0);
    expect(items('category')).toHaveLength(0);
    expect(button('保存临时面料')).toBeUndefined();
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('没有独立维护权时，新增回读只读，仍可主动另建', async () => {
    user.denied.add('material:development:temporaryEdit');
    api.postRequest.mockResolvedValueOnce({ data: first });
    const { root, find, button } = await mount('temp');
    Object.assign(find('form').model, primary);
    await settle();
    await click(root, '保存临时面料');
    expect(find('panel').title).toContain('查看临时面料');
    expect(button('保存临时面料')).toBeUndefined();
    expect(button('另建临时面料')?.disabled).toBe(false);
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('勾选后从临时码编辑，保存不关闭，主动关闭后只取消改过版本的选择', async () => {
    const { root, check, find, selection } = await mount('browse');
    await check(first, second);
    await clickLink(root, 'LS001');
    find('form').model.name = '新名称';
    await settle();
    await click(root, '保存临时面料');
    expect(find('panel').title).toContain('编辑临时面料');
    expect(api.temporary).toHaveBeenCalledOnce();
    find('panel').onClose();
    await settle();
    expect(selection().selectedRowKeys).toEqual([second]);
    expect(find('alert').message).toContain('重新选入');
    expect(api.temporary.mock.lastCall?.[0]).not.toHaveProperty('includeTransferred');
  });
  it('打开原件时已被他人修改，即使本人未保存也要重新核对该行', async () => {
    const { root, check, find, selection } = await mount('browse');
    await check(first, second);
    api.temporaryDetail.mockResolvedValueOnce({ data: { ...primary, version: 8 } });
    await clickLink(root, 'LS001');
    find('panel').onClose();
    await settle();
    expect(selection().selectedRowKeys).toEqual([second]);
    expect(api.temporary).toHaveBeenCalledTimes(2);
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('临时料必填校验，非负小数和长主键无损，不传只读成本和编码', async () => {
    api.postRequest.mockResolvedValueOnce({ data: first });
    user.denied.add('edit.materialItem.costPrice');
    const { root, find, reload } = await mount('temp');
    const draft = find('form').model;
    draft.name = '试样';
    await settle();
    await click(root, '保存临时面料');
    expect(api.warning).toHaveBeenCalledWith('请填写物料分类');
    Object.assign(draft, { ...primary, gramWeight: '0.123456789' });
    await click(root, '保存临时面料');
    expect(api.postRequest).not.toHaveBeenCalled();
    draft.gramWeight = '12345678901234.12345678';
    await click(root, '保存临时面料');
    expect(api.postRequest).toHaveBeenCalledExactlyOnceWith(path + '/temporaries', {
      name: primary.name,
      categoryId: category,
      purchaseUnitId: unit,
      processUnitId: unit,
      colors: primary.colors,
      gramWeight: draft.gramWeight,
    });
    expect(reload).toHaveBeenCalledOnce();
  });
  it('跨页勾选，核对清单可取消或移除，保存一张开发单，禁止混入正式关联', async () => {
    api.temporary.mockResolvedValueOnce(page([primary], 35)).mockResolvedValueOnce(page([secondary], 35));
    const { root, check, selection, table, find, button, draft, tab } = await mount('browse');
    expect(selection().selectedRowKeys).toEqual([]);
    expect(content(root)).toContain('A · 面料');
    expect(content(root)).toContain('米');
    expect(content(root)).not.toContain(category);
    await check(first);
    find('pagination').onChange(2, PAGE_SIZE);
    await settle();
    expect(api.temporary.mock.lastCall?.[0].pageNum).toBe(2);
    await check(second);
    await click(root, '核对已选（2）');
    expect(table().dataSource.map((row: DevelopmentLine) => row.temporaryId)).toEqual([first, second]);
    await check(first);
    await click(root, '返回待开发');
    await check(second);
    await click(root, '核对已选（2）');
    await click(root, '带入开发单（2）');
    expect(draft().lines).toHaveLength(2);
    expect(api.postRequest).not.toHaveBeenCalled();
    await tab('base');
    expect(content(root)).toContain('按开发明细分别入档');
    expect(button('预览带入')).toBeUndefined();
    draft().name = '第一批';
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledExactlyOnceWith(
      path,
      expect.objectContaining({
        name: '第一批',
        lines: [
          { temporaryId: first, temporaryVersion: 0 },
          { temporaryId: second, temporaryVersion: 3 },
        ],
      }),
      undefined
    );
    expect(api.postRequest.mock.lastCall?.[1]).not.toHaveProperty('materialId');
  });
  it('单次多选超过 100 行时完整拒绝，不截断成部分开发单', async () => {
    const list = Array.from({ length: 101 }, (_, index) => ({ ...primary, id: '81' + index, temporaryCode: 'LS' + index }));
    api.temporary.mockResolvedValueOnce(page(list));
    const { check, selection, button, find } = await mount('browse');
    await check(list[0].id);
    await check(...list.map((row) => row.id));
    expect(find('alert').message).toContain('100');
    expect(selection().selectedRowKeys).toEqual([list[0].id]);
    expect(button('核对已选（1）')?.disabled).toBe(false);
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('待开发列表加载时可取消，关闭后的迟到结果不占用新单', async () => {
    let resolve!: () => void;
    api.temporary.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = () => done(page([primary]));
        })
    );
    const { root, table, find, draft } = await mount('browse');
    expect(table().loading).toBe(true);
    find('panel').onClose();
    await settle();
    api.temporary.mockResolvedValueOnce(page([secondary]));
    await click(root, '选择待开发面料');
    resolve();
    await settle();
    expect(table().dataSource.map((row: DevelopmentLine) => row.temporaryId)).toEqual([second]);
    expect(draft().lines).toBeUndefined();
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('关联正式面料后禁止转入临时明细，解除关联才能选择', async () => {
    const { root, pick, button } = await mount();
    await pick();
    await click(root, '取消带入');
    const choose = button('选择待开发面料')!;
    expect(choose.disabled).toBe(true);
    choose.onClick();
    expect(api.temporary).not.toHaveBeenCalled();
    all(root)
      .find((item) => item.props['aria-label'] === '清空关联面料')!
      .props.onClick();
    await settle();
    await click(root, '选择待开发面料');
    expect(api.temporary).toHaveBeenCalledOnce();
  });
  it('当前已有行不可再勾，核对期间筛选隐藏行不能整批带入，移除恢复手工建单', async () => {
    const { root, check, header, selection, table, button, draft, tab, find } = await mount('browse');
    await check(first, second);
    await click(root, '核对已选（2）');
    header('name').onFilter('罗纹');
    await settle();
    expect(button('带入开发单（2）')?.disabled).toBe(true);
    await click(root, '清除筛选与排序');
    await check(first);
    await click(root, '带入开发单（1）');
    await click(root, '选择待开发面料');
    expect(selection().getCheckboxProps(table().dataSource[0]).disabled).toBe(true);
    find('panel').onClose();
    await settle();
    expect(draft().lines).toHaveLength(1);
    await check(first);
    await click(root, '移除已选');
    await tab('base');
    expect(button('选择关联面料')?.disabled).toBe(false);
  });
  it('按已查询关键字和表头翻页，同一来源版本已变化时取消其勾选', async () => {
    const { root, check, find, header, selection } = await mount('browse');
    find('input')['onUpdate:value']('  针织 ');
    find('form').onFinish();
    await settle();
    await check(first, second);
    api.temporary.mockResolvedValueOnce(page([{ ...primary, version: 2 }, secondary]));
    find('input')['onUpdate:value']('未查询');
    header('name').onSort();
    await settle();
    expect(api.temporary.mock.lastCall?.[0]).toMatchObject({ keyword: '针织', headerSort: { field: 'name', asc: true } });
    expect(find('alert').message).toContain('版本已变化');
    expect(selection().selectedRowKeys).toEqual([second]);
    await click(root, '重置');
    expect(api.temporary.mock.lastCall?.[0]).toMatchObject({ keyword: '', headerSort: undefined });
  });
  it('开发明细保存留在当前页，保留勾选并编辑同一单据，不重复建单', async () => {
    const { root, check, draft, button, selection, vm } = await mount('browse');
    await check(first, second);
    await click(root, '核对已选（2）');
    await click(root, '带入开发单（2）');
    draft().name = '整批转单';
    await check(first);
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledTimes(1);
    expect(api.detail).toHaveBeenCalledTimes(1);
    expect(button('明细审批')).toBeDefined();
    expect(draft().id).toBe(id);
    expect(vm.isOpen).toBe(true);
    expect(selection().selectedRowKeys).toEqual([first]);
    expect(api.restore).toHaveBeenCalledOnce();
    expect(api.baseline).toHaveBeenCalledOnce();
    expect(vm.dirty).toBe(false);
  });
  it('开发单动态列必填，填写后保留来源与授权值，正式入档动态字段独立', async () => {
    api.lineFields = true;
    const { root, check, items, tab, draft } = await mount('browse');
    await check(first);
    await click(root, '核对已选（1）');
    await click(root, '带入开发单（1）');
    await tab('base');
    draft().name = '验证明细';
    await click(root, '保存');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('试样室'));
    const fields = items('field-input');
    expect(fields[1].props.disabled).toBe(true);
    fields[0].props['onUpdate:value'](['A 区']);
    await settle();
    await click(root, '保存');
    expect(api.postRequest.mock.lastCall?.[1].lines).toEqual([{ temporaryId: first, temporaryVersion: 0, rowExtensions: { lab: ['A 区'] } }]);
  });
  it('动态列按原行标记实际差异，反序填入不改勾选，恢复原值撤下标记', async () => {
    api.lineFields = true;
    const saved = head();
    saved.lines![0].rowExtensions = { lab: ['初甲'] };
    saved.lines![1].rowExtensions = { lab: ['初乙'] };
    api.detail.mockResolvedValueOnce({ data: saved });
    const { root, tab, check, draft, items, selection, button } = await mount('saved');
    await tab();
    await check(first);
    const current = draft().lines!;
    // 模拟明细导入按原行键回填完成后的草稿，不使用临时码、行序号或当前勾选定位。
    const byId = new Map(current.map((line) => [line.id, line]));
    const marks = () => items('tr').filter((row) => content(row).includes('动态字段已改'));
    byId.get(otherId)!.rowExtensions = { lab: ['改乙'] };
    await settle();
    expect(marks()).toHaveLength(1);
    expect(content(marks()[0])).toContain('LS002');
    expect(content(root)).toContain('已修改 1 行动态字段');
    byId.get(lineId)!.rowExtensions = { lab: ['改甲'] };
    await settle();
    expect(content(root)).toContain('已修改 2 行动态字段');
    expect(content(root)).toContain('勾选只用于办理，保存会提交全部修改。');
    expect(marks()).toHaveLength(2);
    expect(selection().selectedRowKeys).toEqual([first]);
    expect(button('明细审批')?.disabled).toBe(true);
    byId.get(lineId)!.rowExtensions = { lab: ['初甲'] };
    await settle();
    expect(marks()).toHaveLength(1);
    expect(content(marks()[0])).toContain('LS002');
    expect(byId.get(otherId)!.rowExtensions?.lab).toEqual(['改乙']);
    expect(saved.lines![1].rowExtensions?.lab).toEqual(['初乙']);
    byId.get(otherId)!.rowExtensions = { lab: ['初乙'] };
    await settle();
    expect(marks()).toHaveLength(0);
    expect(content(root)).not.toContain('已修改 1 行动态字段');
    expect(selection().selectedRowKeys).toEqual([first]);
    expect(button('明细审批')?.disabled).toBe(false);
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('修改已保存动态列只提交原行主键、版本和差异；动态值未保存时不允许分行审批', async () => {
    api.lineFields = true;
    const saved = head();
    saved.lines![0].rowExtensions = { lab: ['旧值'], locked: ['禁止回传'] };
    api.detail.mockResolvedValueOnce({ data: saved });
    const { root, tab, items, check, button } = await mount('saved');
    await tab();
    await check(first);
    expect(button('明细审批')?.disabled).toBe(false);
    items('field-input')[0].props['onUpdate:value'](['新值']);
    await settle();
    expect(button('明细审批')?.disabled).toBe(true);
    await click(root, '保存');
    expect(saved.lines![0].rowExtensions?.lab).toEqual(['旧值']);
    expect(api.putRequest).toHaveBeenCalledExactlyOnceWith(
      path,
      {
        id,
        version: 9,
        lines: [
          { id: lineId, version: 0, rowExtensions: { lab: ['新值'] } },
          { id: otherId, version: 3 },
        ],
      },
      undefined
    );
  });
  it('移除有动态值的行需确认，改变勾选后旧确认不误删', async () => {
    api.lineFields = true;
    const { root, check, items, draft } = await mount('browse');
    await check(first, second);
    await click(root, '核对已选（2）');
    await click(root, '带入开发单（2）');
    items('field-input')[0].props['onUpdate:value'](['已填写']);
    await check(first);
    await click(root, '移除已选');
    expect(api.confirm).toHaveBeenCalledTimes(1);
    await check(second);
    api.confirm.mock.lastCall?.[0].onOk();
    expect(draft().lines).toHaveLength(2);
    await check(first);
    await click(root, '移除已选');
    api.confirm.mock.lastCall?.[0].onOk();
    await settle();
    expect(draft().lines?.map((row) => row.temporaryId)).toEqual([second]);
  });
});
describe('明细评审和正式入档', () => {
  it('窄窗能同时查看两列标识及获权状态，撤权或恢复桌面宽度不改所选行', async () => {
    let measure!: (width: number) => void;
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: (entries: object[]) => void) {
        measure = (width) => callback([{ contentRect: { width } }]);
      }
      observe = vi.fn();
      disconnect = vi.fn();
    });
    try {
      const { root, tab, check, table, selection, items } = await mount('saved');
      await tab();
      await check(second);
      const resize = async (width: number) => {
        measure(width);
        await settle();
      };
      const brief = () => items('span').filter((el) => el.props.class === 'review-brief').map(content);
      const widths = () => table().columns.slice(0, 2).map((col: { width: number }) => col.width);
      await resize(364);
      expect(widths()[0] + widths()[1] + 48 + 20).toBeLessThanOrEqual(364);
      expect(brief()).toEqual(Array(2).fill('质量待审 · 颜色驳回 · 价格通过'));
      user.denied.add('materialDevelopment.priceState');
      await settle();
      expect(brief()).toEqual(Array(2).fill('质量待审 · 颜色驳回'));
      expect(selection().selectedRowKeys).toEqual([second]);
      await resize(1186);
      expect(widths()).toEqual([190, 175]);
      expect(brief()).toHaveLength(0);
      expect(selection().selectedRowKeys).toEqual([second]);
      await click(root, '明细审批');
      await resize(364);
      const panel = items('panel').at(-1)!;
      expect(content(panel)).toContain('质量待审 · 颜色驳回');
      expect(content(panel)).not.toContain('价格通过');
      expect(api.putRequest).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('多色按行展开整表，先核对所有颜色，再以来源行标识进行整项评审', async () => {
    const record = head();
    record.lines![0].colors = [...primary.colors!, { code: 'BLK', name: '炭黑', sortOrder: 1 }];
    api.detail.mockResolvedValueOnce({ data: record });
    const { root, tab, check, table, find, tick } = await mount('saved');
    await tab();
    await check(first);
    await click(root, '明细审批');
    await clickLink(root, '查看全部 2 色');
    expect(table().dataSource.map((row: { name: string }) => row.name)).toEqual(['黑色', '炭黑']);
    find('panel').onClose();
    await settle();
    await tick('颜色');
    await click(root, '确认通过（1 行）');
    expect(api.putRequest.mock.lastCall?.[1]).toEqual({ id, version: 9, lines: [{ id: lineId, version: 0 }], dimensions: ['COLOR'] });
  });
  it('入档结果不明时锁定原单，不能再次提交建档', async () => {
    api.putRequest.mockRejectedValueOnce(new Error('断开'));
    const { root, tab, check, button, find } = await mount('saved');
    await tab();
    await check(first);
    await click(root, '正式入档');
    await click(root, '确认入档（1 行）');
    expect(find('alert').message).toContain('正式入档结果未知');
    expect(button('正式入档')).toBeUndefined();
    expect(api.putRequest).toHaveBeenCalledOnce();
  });
  it('只审批勾选项目和维度，驳回可重审，已通过维度禁重复，办理后重取主单和列表', async () => {
    const { root, check, tab, tick, items, button, reload } = await mount('saved');
    await tab();
    await check(second);
    await click(root, '明细审批');
    expect(button('确认通过（1 行）')?.disabled).toBe(true);
    expect(items('checkbox').find((item) => content(item).includes('价格'))?.props.disabled).toBe(true);
    expect(content(root)).toContain('所选项目对已勾选的 1 行生效。');
    expect(content(root)).toContain('请点“取消”返回“开发明细”重新勾选。');
    await tick('颜色');
    await tick('质量');
    await click(root, '确认通过（1 行）');
    expect(api.putRequest).toHaveBeenCalledExactlyOnceWith(path + '/lines/approvals', {
      id,
      version: 9,
      lines: [{ id: otherId, version: 3 }],
      dimensions: ['QUALITY', 'COLOR'],
    });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(api.detail).toHaveBeenCalledTimes(2);
    expect(button('明细审批')?.disabled).toBe(true);
  });
  it('驳回原因去空，按勾选行批量处理，失败保留原选项及意见以便核对', async () => {
    api.putRequest.mockRejectedValueOnce({ code: 40001, msg: '请调整驳回意见' });
    const { root, check, tab, tick, button, find } = await mount('saved');
    await tab();
    await check(first, second);
    await click(root, '明细驳回');
    await tick('质量');
    find('textarea')['onUpdate:value']('  ');
    await settle();
    expect(button('确认驳回（2 行）')?.disabled).toBe(true);
    find('textarea')['onUpdate:value']('  稳定性待复核  ');
    await settle();
    await click(root, '确认驳回（2 行）');
    expect(api.putRequest).toHaveBeenCalledExactlyOnceWith(path + '/lines/rejections', {
      id,
      version: 9,
      lines: [
        { id: lineId, version: 0 },
        { id: otherId, version: 3 },
      ],
      dimensions: ['QUALITY'],
      reason: '稳定性待复核',
    });
    expect(button('确认驳回（2 行）')?.disabled).toBe(false);
    expect(find('textarea').value).toContain('稳定性待复核');
    expect(api.detail).toHaveBeenCalledTimes(1);
  });
  it('按行权限可单独办理，主单不能改时仍可审批，撤销维度和正式新增权限会隐藏对应操作', async () => {
    user.denied.add('material:development:update');
    user.denied.add('edit.materialDevelopment.qualityState');
    user.denied.add('material:item:add');
    user.denied.add('material:development:lineReject');
    const { root, check, tab, tick, button, items } = await mount('saved');
    await tab();
    expect(content(root)).toContain('勾选后可评审颜色、价格。');
    expect(content(root)).not.toContain('入档需另行确认');
    expect(button('保存')).toBeUndefined();
    expect(button('正式入档')).toBeUndefined();
    expect(button('明细驳回')).toBeUndefined();
    await check(first);
    await click(root, '明细审批');
    expect(items('checkbox').some((item) => content(item).includes('质量'))).toBe(false);
    await tick('颜色');
    await click(root, '确认通过（1 行）');
    expect(api.putRequest.mock.lastCall?.[1].dimensions).toEqual(['COLOR']);
  });
  it('明细提示随审批、驳回、正式入档和动态列编辑权收窄', async () => {
    api.lineFields = true;
    const { root, tab } = await mount('saved');
    await tab();
    expect(content(root)).toContain('勾选后可评审质量、颜色、价格。入档需另行确认。');
    user.denied.add('material:development:lineApprove');
    user.denied.add('material:development:archive');
    user.denied.add('edit.materialDevelopment.qualityState');
    user.denied.add('edit.materialDevelopment.colorState');
    await settle();
    expect(content(root)).toContain('勾选后可驳回价格。');
    user.denied.add('material:development:lineReject');
    user.denied.delete('material:development:archive');
    await settle();
    expect(content(root)).toContain('勾选符合条件的明细，确认后正式入档。');
    user.denied.add('material:development:archive');
    await settle();
    expect(content(root)).toContain('可修改明细动态字段，修改后请保存。');
    user.denied.add('material:development:update');
    await settle();
    expect(content(root)).toContain('当前明细仅供查看。');
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('表头筛选时清除勾选，审批复核内隐藏行禁止提交', async () => {
    const { root, check, tab, tick, header, button } = await mount('saved');
    await tab();
    await check(first, second);
    header('name').onFilter('针织');
    await settle();
    expect(button('明细审批')?.disabled).toBe(true);
    await click(root, '清除筛选与排序');
    await check(first, second);
    await click(root, '明细审批');
    await tick('质量');
    header('name').onFilter('罗纹');
    await settle();
    expect(button('确认通过（2 行）')?.disabled).toBe(true);
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('审批等待期间重复点击只发一次，过期会话不刷新新用户的数据', async () => {
    let resolve!: () => void;
    api.putRequest.mockImplementation(
      () =>
        new Promise((done) => {
          resolve = () => done({ data: null });
        })
    );
    const { root, check, tab, tick, button, reload } = await mount('saved');
    await tab();
    await check(first);
    await click(root, '明细审批');
    await tick('质量');
    const submit = button('确认通过（1 行）')!.onClick;
    const pending = submit();
    await submit();
    await settle();
    expect(api.putRequest).toHaveBeenCalledTimes(1);
    expect(button('确认通过（1 行）')?.loading).toBe(true);
    api.session++;
    resolve();
    await pending;
    expect(reload).not.toHaveBeenCalled();
    expect(api.success).not.toHaveBeenCalled();
  });
  it('归档按原始行主键并携带各行正式档案的可填动态值，未通过全部维度也允许显式入档', async () => {
    api.archiveFields = true;
    user.denied.add('edit.materialDevelopment.materialId');
    user.denied.add('edit.materialItem.code');
    const { root, check, tab, items, button } = await mount('saved');
    await tab();
    await check(first, second);
    await click(root, '正式入档');
    expect(button('确认入档（2 行）')?.disabled).toBe(false);
    await click(root, '确认入档（2 行）');
    expect(api.putRequest).not.toHaveBeenCalled();
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('产地'));
    expect(items('field-input')).toHaveLength(2);
    items('field-input')[0].props['onUpdate:value'](['东区']);
    items('field-input')[1].props['onUpdate:value'](['西区']);
    await settle();
    await click(root, '确认入档（2 行）');
    expect(api.putRequest).toHaveBeenCalledExactlyOnceWith(path + '/lines/archives', {
      id,
      version: 9,
      lines: [
        { id: lineId, version: 0, extensions: { origin: ['东区'] } },
        { id: otherId, version: 3, extensions: { origin: ['西区'] } },
      ],
    });
  });
  it('缺少质量办理提示和来源颜色、成本授权时不能办理相应项目', async () => {
    user.denied.add('materialItem.colors');
    user.denied.add('materialItem.costPrice');
    const record = head();
    record.lines![0].qualityAvailable = false;
    api.detail.mockResolvedValueOnce({ data: record });
    const { root, tab, check, items, button } = await mount('saved');
    await tab();
    await check(first, second);
    await click(root, '明细审批');
    expect(items('checkbox')).toHaveLength(1);
    expect(items('checkbox')[0].props.disabled).toBe(true);
    expect(button('确认通过（2 行）')?.disabled).toBe(true);
    expect(content(root)).not.toContain('40.22');
    expect(content(root)).not.toContain('BLK');
  });
  it.each(['已入档', '撤销成本填写权', '版本变化', '后端拒绝入档'])('%s 时不允许整批入档', async (state) => {
    const record = head();
    if (state === '已入档') record.lines![0].archived = true;
    if (state === '后端拒绝入档') record.lines![0].archiveAvailable = false;
    if (state === '撤销成本填写权') user.denied.add('edit.materialItem.costPrice');
    api.detail.mockResolvedValueOnce({ data: record });
    const { root, check, tab, button, draft } = await mount('saved');
    await tab();
    await check(first, second);
    await click(root, '正式入档');
    if (state === '版本变化') draft().lines![0].version = 12;
    await settle();
    const submit = button('确认入档（2 行）')!;
    expect(submit.disabled).toBe(true);
    await submit.onClick();
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it.each(['APPROVED', 'CLOSED'] as const)('单头为 %s 不可审批和入档', async (status) => {
    api.detail.mockResolvedValueOnce({ data: { ...head(), status } });
    const { tab, button } = await mount('saved');
    await tab();
    expect(button('明细审批')).toBeUndefined();
    expect(button('正式入档')).toBeUndefined();
  });
});
