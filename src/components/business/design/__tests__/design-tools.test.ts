import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Vue from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import { designKey, type Designer, type Field, type FilterPreset, type provideDesign, type Visible } from '/@/components/business/design/page-design';
import DesignTools from '/@/components/business/design/design-tools.vue';
import FilterSettings from '../filter-settings.vue';

const mock = vi.hoisted(() => ({ warn: vi.fn(), confirm: vi.fn(), publish: vi.fn() }));
vi.mock('ant-design-vue', () => ({ message: { warning: mock.warn, info: vi.fn(), success: vi.fn() }, Modal: { confirm: mock.confirm } }));
vi.mock('@ant-design/icons-vue', () => ({ EditOutlined: () => null, FormOutlined: () => null, PlusOutlined: () => null, SettingOutlined: () => null }));
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({
  id: '51', permissionsReady: true, hasPermission: (key: string) => key === 'system:user:query', canViewField: () => true,
}) }));
vi.mock('/@/views/system/webhook/hooks', () => ({ hooksApi: {} }));
vi.mock('/@/views/system/webhook/binding.vue', () => ({ default: () => null }));
vi.mock('/@/views/system/webhook/delivery-log.vue', () => ({ default: () => null }));
vi.mock('../hook-rows.vue', () => ({ default: () => null }));
vi.mock('../field-input.vue', () => ({ default: () => null }));
vi.mock('../value-rule.vue', () => ({ default: () => null }));
vi.mock('../company-required.vue', () => ({ default: () => null }));

for (const [file, view] of [['design-tools', DesignTools], ['filter-settings', FilterSettings]] as const) {
  const component = view as unknown as Record<string, unknown>;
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
  component.render = new Function('Vue', template.code)(Vue);
}

let unmount: () => void;
beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => unmount?.());

it('公司默认仅可勾选当前候选中的本人，限定外部门时仍可固定该人员条件', async () => {
  const root = node('root');
  const field: Visible = {
    field: { code: 'ext_71', name: '跟单人', kind: 'USERS', anchor: 'record', active: true, inList: true, searchable: true },
    create: false, edit: false, options: [{ id: '52', label: '同名', code: '' }],
  };
  const searchable = Vue.ref([field]);
  const design = {
    resource: 'productBrand', searchable, schema: Vue.ref({ revision: 4, appearance: {} }),
    rights: Vue.ref({ layout: true, publish: true }), designing: Vue.ref(false), personal: Vue.ref(),
    filters: Vue.ref({}), defaults: Vue.ref({ pins: [], values: {} }),
  };
  const app = renderer.createApp(FilterSettings);
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  app.provide(designKey, design as unknown as ReturnType<typeof provideDesign>);
  for (const tag of ['button', 'modal', 'space', 'radio-group', 'radio-button', 'alert', 'input', 'checkbox']) app.component('a-' + tag, container(tag));
  app.mount(root);
  unmount = () => app.unmount();
  await click(root, '筛选设置');
  all(root).find(n => n.type === 'radio-group')!.props.onChange({ target: { value: true } });
  await settle();
  const checkbox = (text: string) => all(root).find(n => n.type === 'checkbox' && content(n).trim() === text)!.props;
  expect(checkbox('跟单人').disabled).not.toBe(true);
  expect(checkbox('本人').disabled).toBe(true);
  searchable.value[0].options.push({ id: '51', label: '同名', code: '' });
  await settle();
  expect(checkbox('本人').disabled).toBe(false);
  checkbox('本人').onChange({ target: { checked: true } });
  await settle();
  expect(checkbox('本人').checked).toBe(true);
  searchable.value[0].options.pop();
  await settle();
  expect(checkbox('本人')).toMatchObject({ disabled: true, checked: false });
});

it('筛选设置连续保存保留个人或公司作用域，回读下一版本且优先使用个人条件', async () => {
  const root = node('root');
  const apply = vi.fn();
  const personal = Vue.ref<FilterPreset>();
  const empty = { pins: [], values: {}, base: {} };
  const schema = Vue.ref({ revision: 4, appearance: { preset: empty as FilterPreset } });
  const design = {
    resource: 'productItem', schema, personal, rights: Vue.ref({ layout: true, publish: true }),
    designing: Vue.ref(false), searchable: Vue.ref([]), filters: Vue.ref({}),
    defaults: Vue.computed(() => personal.value ?? schema.value.appearance.preset),
    savePersonal: (value?: FilterPreset) => { personal.value = value; },
    configure: async () => ({ data: { page: { revision: schema.value.revision, appearance: {} } } }),
    publish: vi.fn(async (page: Designer['page']) => {
      schema.value = { revision: page.revision + 2, appearance: { preset: page.appearance.preset! } };
      return { page: schema.value };
    }),
  };
  const app = renderer.createApp(FilterSettings, { base: { status: 'DRAFT' }, onApply: apply });
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  app.provide(designKey, design as unknown as ReturnType<typeof provideDesign>);
  for (const tag of ['button', 'modal', 'space', 'radio-group', 'radio-button', 'alert', 'input', 'checkbox']) app.component('a-' + tag, container(tag));
  app.mount(root);
  unmount = () => app.unmount();
  await click(root, '筛选设置');
  await click(root, '保存个人默认');
  expect(apply).toHaveBeenCalledWith({ status: 'DRAFT' });
  const scope = () => all(root).find(n => n.type === 'radio-group')!;
  scope().props.onChange({ target: { value: true } });
  await settle();
  await click(root, '使用当前条件');
  await click(root, '发布公司默认');
  expect(scope().props.value).toBe(true);
  await click(root, '移除单据条件');
  await click(root, '发布公司默认');
  expect(design.publish.mock.calls.map(([page]) => page.revision)).toEqual([4, 6]);
  expect(apply).toHaveBeenCalledOnce();
  scope().props.onChange({ target: { value: false } });
  await settle();
  await click(root, '恢复公司默认');
  expect(apply).toHaveBeenLastCalledWith({});
  expect(scope().props.value).toBe(false);
});

async function mount(options: { section?: string; code?: string; layoutOnly?: boolean; empty?: boolean; picked?: string } = {}) {
  const root = node('root');
  const item: Field = { code: 'ext_brand', name: '品牌要求', anchor: 'name', kind: 'TEXT', active: true, inList: true, searchable: true };
  const fields: Field[] = [
    { ...item, code: 'ext_rolls', name: '卷数', anchor: 'rows.materials', kind: 'NUMBER' },
    { ...item, code: 'ext_price', name: '单价', anchor: 'rows.materials', kind: 'NUMBER' },
    ...(options.empty ? [] : [
      item,
      { ...item, code: 'ext_month', name: '交货日期', anchor: 'code', kind: 'DATE' as const, required: true },
      { ...item, code: 'ext_supplier', name: '外部分类', anchor: 'name', kind: 'SINGLE' as const, dictionary: 'classes', active: false },
    ]),
  ];
  const data: Designer = {
    page: { revision: 10, fields, actions: [], appearance: { order: [], hidden: [], buttons: [], formHidden: [] } },
    dictionaries: [{ id: '1', code: 'classes', label: '客户分类' }], events: [], targets: [], usedFields: ['ext_brand'],
  };
  const manage = !options.layoutOnly;
  const rights = Vue.ref({ edit: true, layout: true, fields: manage, required: manage, rows: manage, remove: manage, publish: manage, buttons: false });
  const design = {
    rights, resource: 'productItem', callable: () => false,
    designing: Vue.ref(false), anchor: Vue.ref(''), busy: Vue.ref(false), schema: Vue.ref(),
    configure: vi.fn(async () => ({ data: structuredClone(data) })), publish: mock.publish,
  };
  const anchors = options.section ? [{ value: 'rows.materials', label: '面辅料' }] :
    [{ value: 'name', label: '款名 后' }, { value: 'code', label: '款号 后' }];
  const app = renderer.createApp(DesignTools, { embedded: true, disabled: false, anchors, section: options.section });
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  app.provide(designKey, design as unknown as ReturnType<typeof provideDesign>);
  for (const name of ['button', 'input', 'select', 'checkbox', 'drawer', 'spin', 'tabs', 'tab-pane', 'form', 'form-item', 'radio-group',
    'alert', 'empty', 'tag', 'switch', 'space', 'typography-text', 'list', 'list-item', 'collapse', 'collapse-panel']) app.component('a-' + name, container(name));
  const editor = app.mount(root) as unknown as InstanceType<typeof DesignTools>;
  unmount = () => app.unmount();
  const target = options.picked ? { field: options.picked, label: '交货日期' } : undefined;
  await editor.openEditor(undefined, options.code ?? options.picked, undefined, target);
  await settle();
  const choices = () => all(root).filter(n => n.props.role === 'option');
  const active = () => choices().find(n => n.props['aria-selected'])!;
  const input = () => all(root).find(n => n.props['aria-label'] === '查找动态字段');
  const search = async (text: string) => {
    input()!.props['onUpdate:value'](text);
    await settle();
  };
  const name = () => all(root).find(n => n.props.placeholder === '例如 IP');
  return { root, choices, active, input, search, name, rights, design };
}
async function keydown(entry: TestNode, key: string) {
  const event = { key, preventDefault: vi.fn() };
  for (const onKey of [entry.props.onKeydown].flat()) onKey(event);
  expect(event.preventDefault).toHaveBeenCalledOnce();
  await settle();
}

describe('页面设计的动态字段导航', () => {
  it('另一个窗口发布后不允许用旧版本覆盖公司布局，保留输入并确认放弃', async () => {
    const { root, name, design } = await mount();
    name()!.props['onUpdate:value']('待核对的字段');
    design.schema.value = { revision: 11, appearance: {} };
    await settle();
    const button = all(root).find(n => n.type === 'button' && content(n).trim() === '发布页面')!;
    expect(button.props.disabled).toBe(true);
    await button.props.onClick();
    expect(mock.publish).not.toHaveBeenCalled();
    expect(name()!.props.value).toBe('待核对的字段');
    await click(root, '取消');
    expect(mock.confirm).toHaveBeenCalledOnce();
    expect(all(root).find(n => n.type === 'drawer')?.props.open).toBe(true);
  });

  it('连续发布保留抽屉、筛选与选中字段，第二次提交使用服务端编码及新版本', async () => {
    const { root, active, search, input, name, design } = await mount();
    await click(root, '新增字段');
    name()!.props['onUpdate:value']('任务编号');
    await search('任务');
    const { data } = await design.configure();
    const generated = { ...data.page.fields[2], code: 'ext_generated', name: '任务编号', anchor: 'name' };
    data.page.fields.unshift(generated);
    data.page.revision = 16;
    mock.publish.mockResolvedValueOnce(data);
    await click(root, '发布页面');
    expect(all(root).find(n => n.type === 'drawer')?.props.open).toBe(true);
    expect(input()?.props.value).toBe('任务');
    expect(content(active())).toContain('任务编号');
    expect(content(active())).not.toContain('未发布');
    await click(root, '发布页面');
    expect(mock.publish).toHaveBeenCalledOnce();
    name()!.props['onUpdate:value']('任务号');
    mock.publish.mockResolvedValueOnce({ ...data, page: { ...data.page, revision: 19 } });
    await click(root, '发布页面');
    const page = mock.publish.mock.calls[1][0] as Designer['page'];
    expect(page.revision).toBe(16);
    expect(page.fields.filter(f => f.code === 'ext_generated')).toEqual([expect.objectContaining({ name: '任务号' })]);
    expect(page.fields.filter(f => f.anchor === 'rows.materials')).toHaveLength(2);
    await click(root, '取消');
    expect(mock.confirm).not.toHaveBeenCalled();
    expect(all(root).find(n => n.type === 'drawer')?.props.open).toBe(false);
  });

  it('已发布但无法回读时留窗锁定，不能重复发布', async () => {
    const { root, name } = await mount();
    name()!.props['onUpdate:value']('新名称');
    mock.publish.mockResolvedValueOnce(undefined);
    await click(root, '发布页面');
    const button = all(root).find(n => n.type === 'button' && content(n).trim() === '发布页面')!;
    expect(button.props.disabled).toBe(true);
    await button.props.onClick();
    expect(mock.publish).toHaveBeenCalledOnce();
    expect(all(root).find(n => n.type === 'drawer')?.props.open).toBe(true);
    await click(root, '取消');
    expect(mock.confirm).not.toHaveBeenCalled();
  });

  it('发布时撤权，迟到的回读不能恢复抽屉字段', async () => {
    const { root, rights, choices, design, name } = await mount();
    name()!.props['onUpdate:value']('新名称');
    let resolve!: (data: Designer) => void;
    mock.publish.mockImplementationOnce(() => new Promise<Designer>(done => { resolve = done; }));
    const pending = click(root, '发布页面');
    rights.value = { ...rights.value, edit: false };
    await settle();
    resolve((await design.configure()).data);
    await pending;
    expect(choices()).toHaveLength(0);
    expect(name()).toBeUndefined();
  });
  it('一次列出主字段的名称、类型、位置与状态，打开指定项并用方向键切换', async () => {
    const { root, choices, active, name } = await mount({ code: 'ext_supplier' });
    expect(choices().map(content)).toEqual(['1品牌要求文本启用款名 后', '2交货日期日期启用款号 后 · 必填', '3外部分类字典单选停用款名 后']);
    expect(content(root)).not.toMatch(/卷数|单价|ext_/);
    expect(active()).toBe(choices()[2]);
    expect(active().props.tabindex).toBe(0);
    expect(all(root).find(n => n.props.placeholder === '选择已启用的数据字典')?.props.disabled).toBe(true);
    expect(all(root).find(n => n.type === 'radio-group')?.props.disabled).toBe(true);
    await keydown(active(), 'Home');
    expect(name()?.props.value).toBe('品牌要求');
    expect(content(root)).toContain('已有数据，只能停用');
    await keydown(active(), 'ArrowDown');
    expect(name()?.props.value).toBe('交货日期');
    await keydown(active(), 'End');
    expect(name()?.props.value).toBe('外部分类');
    await keydown(active(), 'ArrowUp');
    expect(name()?.props.value).toBe('交货日期');
  });

  it('可按名称、类型、插入位置及启停搜索，改名后仍选中原字段，无匹配时不展示无关编辑器', async () => {
    const { root, choices, active, search, input, name, design } = await mount();
    const preventDefault = vi.fn();
    input()!.props.onPressEnter({ isComposing: true, preventDefault });
    input()!.props.onPressEnter({ keyCode: 229, preventDefault });
    expect(preventDefault).not.toHaveBeenCalled();
    input()!.props.onPressEnter({ preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
    await search('停用');
    expect(choices().map(content)).toEqual(['3外部分类字典单选停用款名 后']);
    await search(' 款名 ');
    expect(choices().map(content)).toHaveLength(2);
    expect(content(active())).toContain('外部分类');
    await search('字典单选');
    expect(choices()).toHaveLength(1);
    await search('交货');
    expect(name()?.props.value).toBe('交货日期');
    expect(content(root)).not.toMatch(/上移|下移/);
    name()!.props['onUpdate:value']('计划日期');
    await settle();
    expect(input()?.props.value).toBe('');
    expect(choices()).toHaveLength(3);
    expect(active()).toBe(choices()[1]);
    await search('不存在的字段');
    expect(choices()).toHaveLength(0);
    expect(name()).toBeUndefined();
    await click(root, '清空搜索');
    expect(name()?.props.value).toBe('计划日期');
    expect(design.configure).toHaveBeenCalledOnce();
  });

  it('从虚线设计入口返回同一字段时，不沿用其他字段的搜索及选中状态', async () => {
    const { root, input, search, name } = await mount({ picked: 'ext_month' });
    await click(root, '编辑字段与插入位置');
    await search('外部分类');
    expect(name()?.props.value).toBe('外部分类');
    await click(root, '编辑字段与插入位置');
    expect(input()?.props.value).toBe('');
    expect(name()?.props.value).toBe('交货日期');
  });

  it('停用筛选命中的项目重新启用后仍选中，删除确认改变目标时不移除其他项', async () => {
    const { root, choices, active, search, input, name } = await mount();
    await search('停用');
    all(root).find(n => n.type === 'switch')!.props['onUpdate:checked'](true);
    await settle();
    expect(input()?.props.value).toBe('');
    expect(content(active())).toContain('外部分类字典单选启用');
    await search('字典');
    await click(root, '删除字段');
    await search('交货');
    mock.confirm.mock.calls[0][0].onOk();
    await settle();
    expect(name()?.props.value).toBe('交货日期');
    await search('字典');
    await click(root, '删除字段');
    mock.confirm.mock.calls[1][0].onOk();
    await settle();
    expect(choices().map(content)).toEqual(['1品牌要求文本启用款名 后', '2交货日期日期启用款号 后 · 必填']);
    await click(root, '发布页面');
    expect(mock.publish.mock.calls[0][0].removed).toEqual(['ext_supplier']);
  });

  it('新增和发布校验均定位原项，筛选与重排不丢同组及其他组的草稿', async () => {
    const { root, choices, active, search, input, name } = await mount();
    await search('品牌');
    await click(root, '新增字段');
    expect(input()?.props.value).toBe('');
    expect(content(active())).toContain('未发布');
    expect(all(root).find(n => n.type === 'radio-group')?.props.disabled).toBe(false);
    await search('停用');
    await click(root, '发布页面');
    expect(mock.publish).not.toHaveBeenCalled();
    expect(mock.warn).toHaveBeenCalledOnce();
    expect(active()).toBe(choices()[3]);
    name()!.props['onUpdate:value']('任务编号');
    await click(root, '上移');
    expect(active()).toBe(choices()[2]);
    expect(name()?.props.value).toBe('任务编号');
    await search('交货日期');
    await click(root, '发布页面');
    const page = mock.publish.mock.calls[0][0] as Designer['page'];
    expect(page.fields.map(item => item.name)).toEqual(['卷数', '单价', '品牌要求', '交货日期', '任务编号', '外部分类']);
    expect(page.fields[4]).not.toHaveProperty('key');
    expect(page.fields[4]).not.toHaveProperty('index');
  });

  it('无动态主字段时可新增，多条未发布草稿可移动和移除，保持字段身份', async () => {
    const { root, input, choices, active, name } = await mount({ empty: true });
    expect(input()).toBeUndefined();
    await click(root, '新增字段');
    name()!.props['onUpdate:value']('草稿一');
    await click(root, '新增字段');
    name()!.props['onUpdate:value']('草稿二');
    const entry = active();
    await click(root, '上移');
    expect(active()).toBe(entry);
    expect(content(choices()[0])).toContain('草稿二');
    await click(root, '移除未发布字段');
    expect(choices()).toHaveLength(1);
    expect(name()?.props.value).toBe('草稿一');
  });

  it('仅有布局权时不能新增、改名称或发布，撤权后清空可见项', async () => {
    const { root, name, choices, rights } = await mount({ layoutOnly: true });
    expect(choices()).toHaveLength(3);
    expect(name()?.props.disabled).toBe(true);
    expect(content(root)).not.toMatch(/新增字段|发布页面|删除字段/);
    expect(content(root)).toContain('仅预览');
    rights.value = { ...rights.value, edit: false };
    await settle();
    expect(choices()).toHaveLength(0);
    expect(name()).toBeUndefined();
  });

  it('明细列保留原组的拖放排序，主档字段不混入', async () => {
    const { root, input, name } = await mount({ section: 'materials' });
    expect(input()).toBeUndefined();
    expect(name()?.props.value).toBe('卷数');
    expect(content(root)).not.toContain('品牌要求');
    const columns = all(root).filter(n => n.props.draggable);
    columns[0].props.onDragstart();
    columns[1].props.onDrop({ preventDefault: vi.fn() });
    await settle();
    expect(all(root).filter(n => n.props.draggable).map(content)).toEqual(['单价', '卷数']);
    expect(name()?.props.value).toBe('卷数');
  });
});
