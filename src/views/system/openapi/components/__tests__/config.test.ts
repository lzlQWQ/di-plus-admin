import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { RouteFields } from '/@/api/system/open-api';
import Form from '../../form.vue';

const api = vi.hoisted(() => ({
  edit: true,
  session: true,
  grants: vi.fn(),
  assign: vi.fn(),
  fieldResources: vi.fn(),
  resourceFields: vi.fn(),
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: () => true,
    canEditField: (_: string, field: string) => api.edit && field === 'routes',
    canViewField: () => true,
  }),
}));
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn() }, Modal: {} }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}),
  isCurrentSession: () => api.session,
  readSaveFailure: (error: unknown) => error,
}));
vi.mock('/@/api/business/basic/warehouse/warehouse-api', () => ({ warehouseApi: {} }));
vi.mock('/@/components/framework/record-panel/index.vue', () => import('../../../__tests__/record-panel-stub'));
vi.mock('/@/components/framework/record-list/record-table.vue', () => import('../../../__tests__/permission-table-stub'));
vi.mock('../endpoint-list.vue', async () => ({ default: (await import('/@/test-utils/renderer')).container('endpoints') }));
vi.mock('/@/api/system/open-api', () => ({ platform: api, appLabels: {}, actions: {} }));

const get = 'GET /openapi/item';
const put = 'PUT /openapi/item';
const item = { resourceCode: 'item', resourceName: '款号档案' };
const vendor = { resourceCode: 'vendor', resourceName: '供应商' };
const fields = [
  { ...item, fieldCode: 'code', fieldName: '款号', editable: true },
  { ...item, fieldCode: 'status', fieldName: '审核状态', editable: false },
  { ...item, fieldCode: 'ext_11', fieldName: '扩展分类', editable: true },
  { ...item, fieldCode: 'ext_11_new', fieldName: '扩展分类新增', editable: true },
];
const initial = { route: get, resourceCode: 'item', view: ['code'], edit: [] };
const empty = { route: put, resourceCode: 'vendor', view: [], edit: [] };
const cleanups: (() => void)[] = [];
beforeEach(() => {
  vi.clearAllMocks();
  api.edit = true;
  api.session = true;
  api.fieldResources.mockResolvedValue({ data: [item, vendor] });
  api.resourceFields.mockResolvedValue({ data: fields });
});
afterEach(() => cleanups.splice(0).forEach((fn) => fn()));

async function mount(routeFields: RouteFields[]) {
  api.grants.mockResolvedValue({ data: { routes: [get, put], routeFields, delegates: [] } });
  const root = node('root');
  const app = renderer.createApp(Form, { grant: true, row: { id: '1001', version: 6, level: 'WRITE', name: '测试应用' } });
  for (const tag of [
    'a-alert',
    'a-tabs',
    'a-tab-pane',
    'a-button',
    'a-input',
    'a-select',
    'a-input-number',
    'a-radio-group',
    'a-radio-button',
    'a-checkbox',
    'a-space',
    'a-tag',
    'a-modal',
    'a-spin',
    'a-form',
    'a-form-item',
    'a-descriptions',
    'a-descriptions-item',
    'a-typography-text',
    'a-empty',
    'a-pagination',
  ])
    app.component(tag, container(tag));
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  const nodes = (type: string) => all(root).filter((el) => el.type === type);
  const endpoints = () => nodes('endpoints')[0].props;
  const changeResource = async (value: string) => {
    nodes('a-select')
      .find((el) => el.props.placeholder === '搜索模块名称或编码')!
      .props['onUpdate:value'](value);
    await settle();
  };
  const mode = () => nodes('a-radio-group').find((el) => el.props['aria-label'] === '字段限制方式')!.props;
  const field = (code: string, action: string) =>
    nodes('a-checkbox').find((el) => el.props['data-field'] === code && el.props['data-action'] === action)!.props;
  return { root, nodes, endpoints, changeResource, mode, field };
}

describe('开放应用逐接口授权', () => {
  it('搜索模块优先精确命中，清空后仍按已限制优先展示，不改变当前接口或授权', async () => {
    api.fieldResources.mockResolvedValueOnce({ data: [vendor, { resourceCode: 'itemCreate', resourceName: '款号档案·新增' }, item] });
    api.resourceFields.mockResolvedValueOnce({ data: [{ ...vendor, fieldCode: 'code', fieldName: '供应商编码', editable: false }] });
    const { nodes, field } = await mount([{ ...initial, resourceCode: 'vendor' }]);
    const selector = () => nodes('a-select').find(el => el.props.placeholder === '搜索模块名称或编码')!.props;
    const options = () => selector().options.map((option: { value: string }) => option.value);
    expect(options()).toEqual(['vendor', 'itemCreate', 'item']);
    selector().onSearch('款号');
    await settle();
    expect(options()).toEqual(['item', 'vendor', 'itemCreate']);
    expect(selector().value).toBe('vendor');
    selector().onBlur();
    await settle();
    expect(options()).toEqual(['vendor', 'itemCreate', 'item']);
    expect(selector().value).toBe('vendor');
    expect(field('code', 'view').checked).toBe(true);
    expect(api.assign).not.toHaveBeenCalled();
  });

  it('核对时可按多个词搜索或清空，保存仍提交完整变更', async () => {
    const { root, nodes, endpoints } = await mount([]);
    const routes = [get, 'POST /openapi/material', 'GET /openapi/material'];
    endpoints()['onUpdate:modelValue'](routes);
    await settle();
    await click(root, '核对变更');
    const filter = nodes('a-input').find((el) => el.props['aria-label'] === '搜索变更内容')!;
    const search = async (value: string) => {
      filter.props['onUpdate:value'](value);
      await settle();
    };
    await search('未匹配内容');
    expect(content(root)).toContain('显示 0 / 3 项');
    await click(root, '清除筛选');
    expect(content(root)).toContain('显示 3 / 3 项');
    await search('  post   MATERIAL ');
    expect(content(root)).toContain('显示 1 / 3 项');
    expect(content(root)).toContain('新增 · POST /openapi/material');
    expect(content(root)).not.toContain('移除 · ' + put);
    await click(root, '保存');
    expect(api.assign).toHaveBeenCalledWith('1001', { version: 6, routes });
  });

  it('单模块搜索只匹配字段名称或编码，批量选择只作用于匹配项，重置恢复完整列表', async () => {
    const product = { resourceName: '款号主档', resourceCode: 'productItem' };
    api.fieldResources.mockResolvedValueOnce({ data: [product] });
    api.resourceFields.mockResolvedValueOnce({
      data: [
        { ...product, fieldName: '款号', fieldCode: 'code', editable: true },
        ...Array.from({ length: 70 }, (_, i) => ({ ...product, fieldName: '其他字段' + i, fieldCode: 'attr' + i, editable: true })),
      ],
    });
    const { root, nodes } = await mount([{ ...initial, resourceCode: product.resourceCode, view: [] }]);
    const search = async (keyword: string) => {
      nodes('a-input')
        .find((el) => el.props.placeholder === '搜索字段名称或编码')!
        .props['onUpdate:value'](keyword);
      await settle();
    };
    const shown = () => nodes('a-checkbox').filter((el) => el.props['data-action'] === 'view');
    expect(shown()).toHaveLength(71);
    await search('款号');
    expect(shown().map((el) => el.props['data-field'])).toEqual(['code']);
    await click(root, '全部仅看');
    await search('productItem');
    expect(shown()).toHaveLength(0);
    await search('ATTR69');
    expect(shown().map((el) => el.props['data-field'])).toEqual(['attr69']);
    await click(root, '重置');
    expect(shown()).toHaveLength(71);
    expect(
      shown()
        .filter((el) => el.props.checked)
        .map((el) => el.props['data-field'])
    ).toEqual(['code']);
  });

  it('按模块加载，允许空名单；编辑、查看、动态字段新增联动，不得编辑只读字段', async () => {
    const { root, changeResource, mode, field } = await mount([]);
    expect(api.resourceFields).not.toHaveBeenCalled();
    expect(content(root)).toContain('所有接口均拒绝名单外人员代办');
    expect(content(root)).toContain('档案互通的接收与回执查询仅限应用自己的账号调用');
    await changeResource('item');
    expect(api.resourceFields).toHaveBeenCalledWith('item');
    expect(mode().value).toBe(false);
    expect(field('code', 'edit').disabled).toBe(true);
    mode().onChange({ target: { value: true } });
    await settle();
    expect(content(root)).toContain('全部屏蔽');
    expect(field('status', 'edit').disabled).toBe(true);
    field('code', 'edit').onChange(true);
    await settle();
    expect(field('code', 'view').checked).toBe(true);
    field('ext_11', 'create').onChange(true);
    await settle();
    expect(field('ext_11', 'view').checked).toBe(true);
    field('ext_11', 'view').onChange(false);
    await settle();
    expect(field('ext_11', 'create').checked).toBe(false);
    field('code', 'view').onChange(false);
    await settle();
    expect(field('code', 'edit').checked).toBe(false);
    await click(root, '核对变更');
    expect(api.assign).not.toHaveBeenCalled();
    await click(root, '保存');
    expect(api.assign).toHaveBeenCalledWith('1001', { version: 6, routeFields: [{ route: get, resourceCode: 'item', view: [], edit: [] }] });
  });

  it('回显并保留其他接口的限制，取消接口后恢复草稿，明确核对解除限制', async () => {
    const { root, endpoints, mode, field, nodes } = await mount([initial, empty]);
    expect(field('code', 'view').checked).toBe(true);
    endpoints()['onUpdate:modelValue']([put]);
    await settle();
    expect(content(root)).toContain('随接口移除');
    endpoints()['onUpdate:modelValue']([get, put]);
    await settle();
    endpoints().onFields(get);
    await settle();
    expect(nodes('a-empty').some((el) => el.props.description === '没有待保存的修改')).toBe(true);
    expect(field('code', 'view').checked).toBe(true);
    mode().onChange({ target: { value: false } });
    await settle();
    expect(content(root)).toContain('→ 继承账号权限');
    await click(root, '核对变更');
    await click(root, '保存');
    expect(api.assign).toHaveBeenCalledWith('1001', { version: 6, routeFields: [empty] });
  });

  it('查看者不能提交或篡改字段，按接口搜索与查看仍可用', async () => {
    api.edit = false;
    const { mode, field, nodes } = await mount([initial]);
    expect(mode().disabled).toBe(true);
    expect(field('code', 'view').disabled).toBe(true);
    mode().onChange({ target: { value: false } });
    await settle();
    expect(nodes('a-empty').some((el) => el.props.description === '没有待保存的修改')).toBe(true);
    expect(nodes('a-button').map(content)).not.toContain('保存');
    expect(api.assign).not.toHaveBeenCalled();
  });

  it('目录失败可重试，迟到的其他模块字段不得覆盖当前模块', async () => {
    let resolve!: (value: unknown) => void;
    api.fieldResources.mockRejectedValueOnce(new Error());
    api.resourceFields.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        })
    );
    const { root, changeResource, field } = await mount([]);
    await click(root, '重试');
    await changeResource('vendor');
    await changeResource('item');
    resolve({ data: [{ ...vendor, fieldCode: 'name', fieldName: '供应商名称', editable: false }] });
    await settle();
    expect(field('code', 'view').disabled).toBe(true);
    expect(content(root)).not.toContain('供应商名称');
  });

  it('仅新增接口时不重写字段，最后一项限制恢复继承时明确提交空数组', async () => {
    const { root, endpoints } = await mount([initial]);
    const routes = [get, put, 'PUT /openapi/material'];
    endpoints()['onUpdate:modelValue'](routes);
    await settle();
    await click(root, '核对变更');
    await click(root, '保存');
    expect(api.assign).toHaveBeenCalledWith('1001', { version: 6, routes });
    const other = await mount([initial]);
    expect(other.mode().value).toBe(true);
    other.mode().onChange({ target: { value: false } });
    await settle();
    await click(other.root, '核对变更');
    await click(other.root, '保存');
    expect(api.assign).toHaveBeenLastCalledWith('1001', { version: 6, routeFields: [] });
  });

  it('清理失效字段保留可见字段，保存途中连击与结果未知时都禁止重复提交', async () => {
    const { root, nodes, mode } = await mount([{ ...initial, view: ['code', 'status', 'expired'], edit: ['status'] }]);
    await click(root, '移除失效权限');
    await click(root, '核对变更');
    let reject!: (value: Error) => void;
    api.assign.mockImplementationOnce(
      () =>
        new Promise((_, r) => {
          reject = r;
        })
    );
    const submit = nodes('a-button').find((el) => content(el) === '保存')!.props.onClick;
    const pending = submit();
    await submit();
    await settle();
    expect(mode().disabled).toBe(true);
    reject(new Error());
    await pending;
    await settle();
    expect(nodes('a-alert').some((el) => el.props.message.includes('结果未知'))).toBe(true);
    await submit();
    expect(api.assign).toHaveBeenCalledOnce();
    expect(api.assign).toHaveBeenCalledWith('1001', { version: 6, routeFields: [{ ...initial, view: ['code', 'status'] }] });
  });
});
