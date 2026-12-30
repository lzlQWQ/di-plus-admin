import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Id } from '/@/types/id';
import { h, reactive, ref } from 'vue';
import * as vue from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import MaterialSupplier from '/@/views/business/material/item/components/material-supplier.vue';
import SupplierMaterials from '/@/views/business/material/item/components/supplier-materials.vue';
import SupplyCategory from '/@/views/business/material/item/components/supply-category.vue';

const mock = vi.hoisted(() => ({
  status: vi.fn(),
  candidates: vi.fn(),
  materials: vi.fn(),
  directory: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
}));
vi.mock('/@/api/business/srm/selection/selection-api', () => ({ selectionApi: mock }));
vi.mock('/@/api/business/srm/directory/directory-api', () => ({ directoryApi: { queryList: mock.directory } }));
vi.mock('/@/api/business/material/category/category-api', () => ({ materialCategoryApi: { queryList: mock.materials } }));
vi.mock('ant-design-vue', () => ({ message: mock }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: { render: () => null } }));
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: container('reference') }));
vi.mock('/@/components/business/design/reference-fields', async () => {
  const { computed } = await import('vue');
  return {
    useReferenceFields: (config: { source: string; enabled: () => boolean; id: (row: object) => string }) => ({
      columns: computed(() => config.enabled() ? [{
        dataIndex: config.source, title: config.source,
        companyDisplay: (row: object) => '参考值-' + config.id(row),
      }] : []),
    }),
  };
});
vi.mock('/@/components/business/srm/supplier-picker.vue', () => ({ default: { render: () => null } }));
vi.mock('/@/views/business/material/item/list.vue', async () => ({
  default: (await import('/@/test-utils/renderer')).container('material-list'),
}));
vi.mock('/@/views/business/material/item/components/supply-history.vue', () => ({ default: { render: () => null } }));
vi.mock('/@/api/business/order/order-api', () => ({
  kinds: { fabricPurchase: { perm: 'order:fabricPurchase' }, accessoryPurchase: { perm: 'order:accessoryPurchase' } },
}));
const denied = reactive(new Set<string>());
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (perm: string) => !denied.has(perm),
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
  }),
}));

function compile(component: Record<string, unknown>, id: string) {
  if (component.render || !component.ssrRender) return;
  const filename = fileURLToPath(new URL('../components/' + id + '.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id });
  const template = compileTemplate({
    id,
    filename,
    source: descriptor.template!.content,
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', template.code)(vue);
}
compile(MaterialSupplier, 'material-supplier');
compile(SupplierMaterials, 'supplier-materials');
compile(SupplyCategory, 'supply-category');

const archiveId = '90071992547409991';
const candidate = {
  archiveId,
  name: '供方甲',
  stamp: 's1',
  website: 'https://shop.example.org/path',
  lines: [{ categoryId: '12', mainName: '面料', firstName: '纱类', categoryName: '网纱', grade: 'A', state: 'FORMAL' }],
};
const response = { data: { enabled: true, candidates: [candidate] } };
const noMatch = { data: { enabled: true, candidates: [] } };
const cleanups: (() => void)[] = [];
beforeEach(() => {
  denied.clear();
  vi.clearAllMocks();
  mock.status.mockResolvedValue({ data: true });
  mock.candidates.mockResolvedValue(response);
});
afterEach(() => cleanups.splice(0).forEach((fn) => fn()));

function supplier(library = false) {
  const el = ref<InstanceType<typeof MaterialSupplier>>();
  const state = reactive<{ category: string; id: string | null; name: string | null }>({ category: '1', id: archiveId, name: '供方甲' });
  const root = node('root');
  const app = renderer.createApp({
    render: () =>
      h(MaterialSupplier, {
        ref: el,
        library,
        active: true,
        showCategory: true,
        editable: true,
        disabled: false,
        accessory: false,
        categoryId: state.category,
        value: state.id,
        name: state.name,
        originalCategory: '1',
        originalId: archiveId,
        'onUpdate:value': (id: Id | null) => {
          state.id = id;
        },
        'onUpdate:name': (name: string | null) => {
          state.name = name;
        },
      }),
  });
  for (const key of ['a-button', 'a-tag', 'a-input']) app.component(key, container(key));
  app.provide(vue.ssrContextKey, { modules: new Set() });
  app.mount(root);
  cleanups.push(() => app.unmount());
  return { state, root, el };
}

describe('面辅料选商', () => {
  it('已选供应商和可供分类读取各自的档案键，不把物料分类 ID 或供应商原名当成档案', async () => {
    const { root, state } = supplier();
    await settle();
    const details = () => all(root).find((el) => el.type === 'reference');
    expect(details()?.props).toMatchObject({ source: 'partnerSupplier', id: archiveId, enabled: true });
    expect(content(root)).toContain('参考值-12');
    denied.add('srm:directory:query');
    await settle();
    expect(content(root)).not.toContain('参考值-12');
    state.id = null;
    await settle();
    expect(details()).toBeUndefined();
  });
  it('供方停用或类型不符只阻断新建，已有物料保持自身授权，撤销查询权后不挂载列表', async () => {
    const root = node('root');
    const props = reactive({ archiveId, supplierType: 3, blockCreate: true });
    const app = renderer.createApp({ render: () => h(SupplierMaterials, props) });
    app.component('a-tabs', container('tabs'));
    app.component('a-tab-pane', container('pane'));
    app.provide(vue.ssrContextKey, { modules: new Set() });
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();
    const list = () => all(root).find((n) => n.type === 'material-list');
    expect(list()?.props['block-create']).toBe(true);
    expect(list()?.props['archive-readonly']).toBeUndefined();
    props.blockCreate = false;
    await settle();
    expect(list()?.props['block-create']).toBe(false);
    props.supplierType = 2;
    await settle();
    expect(list()?.props['block-create']).toBe(true);
    denied.add('material:item:query');
    await settle();
    expect(list()?.props.accessory).toBe(true);
    expect(list()?.props['block-create']).toBe(false);
    denied.add('partnerSupplier.name');
    await settle();
    expect(list()).toBeUndefined();
  });

  it('未更换分类和供方时可编辑物料本身，换分类时重新核验供货资格', async () => {
    mock.candidates.mockResolvedValue(noMatch);
    const { state, el } = supplier();
    await settle();
    expect(state.id).toBe(archiveId);
    expect(el.value?.validate()).toBeUndefined();
    state.category = '2';
    await settle();
    expect(state.id).toBeNull();
    expect(mock.warning).toHaveBeenCalledOnce();
  });

  it('切换分类后无供货关系，清空ID与名称并提示，同时不能手填绕过', async () => {
    const { state, root } = supplier();
    await settle();
    expect(content(root)).toContain('网纱');
    expect(content(root)).toContain('shop.example.org');
    expect(content(root)).not.toContain('转手填');
    mock.candidates.mockResolvedValue(noMatch);
    state.category = '2';
    await settle();
    expect(state).toMatchObject({ id: null, name: null });
    expect(mock.warning).toHaveBeenCalledTimes(1);
  });
  it('迟到的旧分类结果不覆盖新候选，低等级须重新确认', async () => {
    let release!: (response: typeof noMatch) => void;
    mock.candidates.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      })
    );
    const { state, el } = supplier();
    await settle();
    state.category = '2';
    await settle();
    release(noMatch);
    await settle();
    expect(state.id).toBe(archiveId);
    expect(el.value?.choice?.stamp).toBe('s1');
    mock.candidates.mockResolvedValue({ data: { enabled: true, candidates: [{ ...candidate, warning: true, website: 'javascript:alert(1)' }] } });
    state.category = '3';
    await settle();
    expect(el.value?.choice).toBeUndefined();
    expect(el.value?.validate()).toContain('重新确认');
  });
  it('无转供权限不得自动解除已有绑定，旧库开关关闭时仍沿用原入口', async () => {
    denied.add('material:item:transfer');
    const { state, root } = supplier();
    await settle();
    mock.candidates.mockResolvedValue(noMatch);
    state.category = '2';
    await settle();
    expect(state.id).toBe(archiveId);
    expect(content(root)).toContain('转供权限');
    mock.status.mockResolvedValue({ data: false });
    state.category = '3';
    await settle();
    expect(content(root)).toContain('转手填');
  });
  it('新库仅能选择实际档案，禁用分类选商也不开放手填', async () => {
    mock.status.mockResolvedValue({ data: false });
    const { root } = supplier(true);
    await settle();
    expect(content(root)).not.toContain('转手填');
    expect(all(root).some((n) => n.type === 'a-input')).toBe(false);
    expect(mock.candidates).not.toHaveBeenCalled();
  });
  it('多个供货分类共用物料节点时，回读用真实分类主键，映射失效不误选首项', async () => {
    mock.directory.mockResolvedValue({ data: [
      { id: '12', mainName: '面料', firstName: '纱类', name: '网纱', enabled: true, materialCategoryIds: ['3'] },
      { id: '13', mainName: '面料', firstName: '绒类', name: '针织绒布', enabled: true, materialCategoryIds: ['3'] },
    ] });
    mock.materials.mockResolvedValue({ data: [{ id: '3', name: '共用节点' }] });
    const root = node('root');
    const existingCategoryId = ref('12');
    const onChange = vi.fn();
    const app = renderer.createApp({
      render: () => h(SupplyCategory, {
        mainName: '面料', editable: true, disabled: false, value: '3',
        existingCategoryId: existingCategoryId.value, 'onUpdate:value': onChange,
      }),
    });
    app.component('a-select', container('select'));
    app.component('a-button', container('a-button'));
    app.provide(vue.ssrContextKey, { modules: new Set() });
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();
    const selected = () => all(root).filter((n) => n.type === 'select').map((n) => n.props.value);
    expect(selected()).toEqual(['纱类', '12']);
    existingCategoryId.value = '13';
    await settle();
    expect(selected()).toEqual(['绒类', '13']);
    existingCategoryId.value = '14';
    await settle();
    expect(selected()).toEqual([undefined, undefined]);
    expect(onChange).not.toHaveBeenCalled();
  });
  it('从供方建档只显示本类型可供的映射，多节点必须显式选择', async () => {
    mock.directory.mockResolvedValue({
      data: [
        { id: '12', mainName: '面料', firstName: '纱类', name: '网纱', enabled: true, materialCategoryIds: ['3', '4', '8'] },
        { id: '13', mainName: '面料', firstName: '绒类', name: '针织绒布', enabled: true, materialCategoryIds: ['5'] },
        { id: '14', mainName: '辅料', firstName: '其他', name: '扣', enabled: true, materialCategoryIds: ['6'] },
      ],
    });
    mock.materials.mockResolvedValue({
      data: [
        { id: '3', name: '网纱甲' },
        { id: '4', name: '网纱乙' },
        { id: '5', name: '绒布' },
        { id: '7', name: '停用父级', disabledFlag: true },
        { id: '8', name: '不可用别名', parentId: '7' },
      ],
    });
    const root = node('root');
    const value = ref<string | null>();
    const app = renderer.createApp({
      render: () =>
        h(SupplyCategory, {
          mainName: '面料',
          archiveId,
          editable: true,
          disabled: false,
          value: value.value,
          'onUpdate:value': (id?: Id | null) => {
            value.value = id;
          },
        }),
    });
    app.component('a-select', container('select'));
    app.component('a-button', container('a-button'));
    app.provide(vue.ssrContextKey, { modules: new Set() });
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();
    const selects = () => all(root).filter((n) => n.type === 'select');
    expect(selects()[0].props.options).toEqual([{ label: '纱类', value: '纱类' }]);
    selects()[0].props.onChange('纱类');
    await settle();
    selects()[1].props.onChange('12');
    await settle();
    expect(value.value).toBeNull();
    expect(selects()[2].props.options).toHaveLength(2);
    selects()[2].props.onChange('4');
    await settle();
    expect(value.value).toBe('4');
  });
});
