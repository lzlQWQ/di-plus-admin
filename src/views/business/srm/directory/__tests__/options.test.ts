import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import DirectoryForm from '/@/views/business/srm/directory/form.vue';

// 内存渲染器没有 DOM 样式，页签可见性由浏览器验收。
vi.mock('vue', async (importOriginal) => ({ ...(await importOriginal<typeof import('vue')>()), vShow: {} }));

const api = vi.hoisted(() => ({ queryDetail: vi.fn(), update: vi.fn(), create: vi.fn() }));
const denied = reactive(new Set<string>());
const extended = ref(false);
const warn = vi.fn();
vi.mock('/@/api/business/srm/directory/directory-api', () => ({ directoryApi: api }));
vi.mock('/@/api/business/material/category/category-api', () => ({ materialCategoryApi: {} }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !denied.has(resource + '.' + key + '.edit'),
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, readSaveFailure: () => ({ code: 30004 }) }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn(), info: vi.fn(), warning: (text: string) => warn(text) } }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    ready: ref(true),
    dirty: extended,
    writable: ref(true),
    problem: ref(''),
    load: vi.fn(),
    validate: () => true,
    design: { reset: vi.fn(), values: ref({}), schema: ref(), shown: () => true, actionConfig: vi.fn() },
    attach: (body: object) => (extended.value ? { ...body, extensions: { memo: ['说明'] } } : body),
  }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: container('extensions') }));
vi.mock('/@/components/business/product/category-tree-select/index.vue', () => ({ default: container('materials') }));
vi.mock('/@/components/business/archive-tab-bar.vue', () => ({ default: container('tabs') }));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: container('summary') }));
vi.mock('/@/views/business/srm/directory/components/craft-picker.vue', () => ({ default: container('crafts') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_props, { slots, attrs }) {
      return () => h('panel', attrs, [...(slots.default?.() ?? []), ...(slots.footer?.({ close: vi.fn() }) ?? [])]);
    },
  }),
}));

const source = {
  id: '9007199254740993031',
  version: 3,
  mainName: '面料',
  firstName: '针织',
  name: '网纱',
  importance: 2,
  code: '0001',
  codeLocked: true,
  materialCategoryIds: ['17', '19'],
  materialCategoryNames: ['细网', '素网'],
};
let cleanup: () => void;
afterEach(() => {
  cleanup?.();
  denied.clear();
  extended.value = false;
  vi.clearAllMocks();
});

async function mount(create = false, row = source) {
  api.queryDetail.mockResolvedValue({ data: row });
  api.create.mockResolvedValue({ data: source.id });
  api.update.mockResolvedValue({ data: null });
  const reload = vi.fn();
  const app = renderer.createApp(DirectoryForm, { onReloadList: reload });
  for (const tag of ['form', 'form-item', 'input', 'textarea', 'tag', 'select', 'space', 'button']) app.component('a-' + tag, container(tag));
  const root = node('root');
  const vm = app.mount(root) as InstanceType<typeof DirectoryForm>;
  cleanup = () => app.unmount();
  await vm.showModal(create ? undefined : source.id, { mainName: '面料', firstName: '针织' });
  await settle();
  const by = (kind: string) => all(root).filter((item) => item.type === kind);
  return { root, vm, by, reload };
}

describe('供货分类详情', () => {
  it('缺少必填新增权限时阻断表单，不能借用修改权限', async () => {
    denied.add('srmDirectoryCreate.name.edit');
    const { vm } = await mount(true);
    expect(vm.open).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('二级分类'));
  });
  it('旧编码保留原文，超长时不发请求，通过后使用已选上级', async () => {
    const { root, by, reload } = await mount(true);
    by('input')[0].props['onUpdate:value']('1'.repeat(61));
    by('input')[2].props['onUpdate:value']('网纱');
    by('select')[1].props['onUpdate:value'](2);
    await click(root, '保存');
    expect(api.create).not.toHaveBeenCalled();
    by('input')[0].props['onUpdate:value']('0001');
    await click(root, '保存');
    expect(api.create).toHaveBeenCalledWith({ code: '0001', mainName: '面料', firstName: '针织', name: '网纱', importance: 2 }, undefined);
    expect(reload).toHaveBeenCalledWith(source.id);
  });
  it('未被引用的自动编码可以按字段权限修改，不传发号来源，不能清空', async () => {
    const available = { ...source, autoCode: true, codeLocked: false };
    const { root, by } = await mount(false, available);
    const input = by('input')[0];
    expect(input.props.disabled).toBe(false);
    input.props['onUpdate:value']('');
    await settle();
    await click(root, '保存');
    expect(api.update).not.toHaveBeenCalled();
    input.props['onUpdate:value']('0002');
    await settle();
    await click(root, '保存');
    expect(api.update).toHaveBeenCalledWith({ id: source.id, version: 3, code: '0002' }, undefined);
  });
  it('有分类修改权但无编码修改权时，仅能改其他字段', async () => {
    denied.add('srmDirectory.code.edit');
    const { root, by } = await mount(false, { ...source, codeLocked: false });
    expect(by('input')[0].props.disabled).toBe(true);
    by('input')[0].props['onUpdate:value']('非法');
    by('input')[2].props['onUpdate:value']('细网纱');
    await settle();
    await click(root, '保存');
    expect(api.update).toHaveBeenCalledWith({ id: source.id, version: 3, name: '细网纱' }, undefined);
  });
  it('已用编码锁定，优先节点切换和扩展字段一次提交，不回传名称与其他字段', async () => {
    const { root, by } = await mount();
    expect(by('input')[0].props.disabled).toBe(true);
    expect(by('select')[0].props.disabled).toBe(true);
    expect(content(root)).toContain('细网');
    by('input')[0].props['onUpdate:value']('伪造');
    await click(root, '设为首选');
    extended.value = true;
    await click(root, '保存');
    expect(api.update).toHaveBeenCalledWith(
      { id: source.id, version: 3, materialCategoryIds: ['19', '17'], extensions: { memo: ['说明'] } },
      undefined
    );
  });
  it('无来源权时不显示物料信息，纯动态编辑只提交扩展与定位版本', async () => {
    denied.add('material:category:query');
    const { root, by } = await mount();
    expect(by('materials')).toHaveLength(0);
    expect(content(root)).not.toContain('细网');
    extended.value = true;
    await settle();
    await click(root, '保存');
    expect(api.update).toHaveBeenCalledWith({ id: source.id, version: 3, extensions: { memo: ['说明'] } }, undefined);
  });
  it('保存连点只发一次，未明结果关闭并刷新列表', async () => {
    const { root, by, reload, vm } = await mount();
    by('input')[2].props['onUpdate:value']('网布');
    await settle();
    api.update.mockRejectedValueOnce(new Error('timeout'));
    const submit = all(root).find((item) => item.type === 'button' && content(item) === '保存')!.props.onClick;
    await Promise.all([submit(), submit()]);
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(vm.open).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
