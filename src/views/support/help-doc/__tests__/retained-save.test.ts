import { readFileSync } from 'node:fs';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Vue from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import ChangeForm from '../../change-log/form.vue';
import HelpForm from '../management/components/help-doc-form-drawer.vue';
import CatalogForm from '../management/components/help-doc-catalog-form-modal.vue';

const mocks = vi.hoisted(() => ({
  add: vi.fn(), update: vi.fn(), detail: vi.fn(), catalogs: vi.fn(), reset: vi.fn(), restore: vi.fn(), recordMount: vi.fn(),
}));
const permissions = Vue.reactive(new Set<string>());
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ hasPermission: (permission: string) => permissions.has(permission) }),
}));
vi.mock('/@/api/support/help-doc-api', () => ({
  helpDocApi: { add: mocks.add, update: mocks.update, queryDetail: mocks.detail },
}));
vi.mock('/@/api/support/help-doc-catalog-api', () => ({
  helpDocCatalogApi: { create: mocks.add, update: mocks.update, queryAll: mocks.catalogs },
}));
vi.mock('/@/api/support/change-log-api', () => ({
  changeLogApi: { add: mocks.add, update: mocks.update, queryDetail: mocks.detail },
}));
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock('ant-design-vue/lib/message', () => ({ default: { warning: vi.fn() } }));
vi.mock('/@/components/framework/loading', () => ({ Loading: { show: vi.fn(), hide: vi.fn() } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/wangeditor/index.vue', () => ({
  default: { render: () => null, methods: { getHtml: () => '文档', getText: () => '文档' } },
}));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/system/menu-tree-select/index.vue', () => ({
  default: { render: () => null, methods: { getMenuListByIdList: () => [] } },
}));
vi.mock('/@/views/support/help-doc/management/components/help-doc-catalog-tree-select.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/archive-tab-bar.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      props: { tabs: { type: Array as Vue.PropType<string[]>, required: true }, modelValue: String },
      emits: ['update:modelValue'],
      setup(props, { emit }) {
        return () => props.tabs.length > 1 ? h('tabs', { active: props.modelValue }, props.tabs.map((label) =>
          h('button', { onClick: () => emit('update:modelValue', label) }, label))) : null;
      },
    }),
  };
});
vi.mock('/@/views/support/help-doc/user-view/components/help-doc-view-record-list.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      props: { helpDocId: String, embedded: Boolean },
      setup(props) {
        mocks.recordMount(props.helpDocId);
        return () => h('records', { helpDocId: props.helpDocId, embedded: props.embedded });
      },
    }),
  };
});
vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      inheritAttrs: false,
      emits: ['close'],
      setup(_, { slots, attrs, expose, emit }) {
        const requestClose = () => { emit('close'); return true; };
        expose({ resetChanges: mocks.reset, captureScroll: () => mocks.restore, requestClose });
        return () => attrs.open ? h('panel', attrs, [slots.sections?.(), slots.default?.(), slots.footer?.({ close: requestClose })]) : null;
      },
    }),
  };
});

const cases = [
  { name: '更新日志', component: ChangeForm, path: 'change-log/form.vue', field: 'updateVersion' },
  { name: '帮助目录', component: CatalogForm, path: 'help-doc/management/components/help-doc-catalog-form-modal.vue', field: 'name' },
  { name: '帮助文档', component: HelpForm, path: 'help-doc/management/components/help-doc-form-drawer.vue', field: 'title' },
];
const id = '2137828258840838146';
let unmount: () => void;
beforeEach(() => {
  vi.resetAllMocks();
  for (const area of ['changeLog', 'helpDoc']) {
    for (const action of ['add', 'query', 'update']) permissions.add('support:' + area + ':' + action);
  }
  mocks.add.mockResolvedValue({ data: id });
  mocks.update.mockResolvedValue({ data: null });
});
afterEach(() => { unmount?.(); });

async function mount({ component, path }: typeof cases[number], row?: object) {
  const target = component as Record<string, any>;
  if (!target.render) {
    const filename = 'src/views/support/' + path;
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: filename });
    const { code } = compileTemplate({ source: descriptor.template!.content, filename, id: filename,
      compilerOptions: { mode: 'function', bindingMetadata: bindings } });
    target.render = new Function('Vue', code)(Vue);
  }
  const root = node('root');
  const reload = vi.fn();
  const app = renderer.createApp(component, { onReloadList: reload, onRefresh: reload });
  unmount = () => app.unmount();
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  app.config.globalProperties.$privilege = () => true;
  for (const name of ['input', 'button', 'space', 'date-picker', 'textarea', 'input-number', 'radio-group',
    'radio-button', 'alert', 'form-item', 'descriptions', 'descriptions-item']) app.component('a-' + name, container(name));
  app.component('a-form', Vue.defineComponent({
    inheritAttrs: false,
    setup(_, { slots, expose, attrs }) {
      expose({ clearValidate: vi.fn(), validateFields: vi.fn(), validate: vi.fn() });
      return () => Vue.h('form', attrs, slots.default?.());
    },
  }));
  const vm = app.mount(root) as unknown as { show?: () => Promise<void>; showModal: (data?: object) => Promise<void> };
  if (vm.show) await vm.show();
  else await vm.showModal(component === CatalogForm ? { parentId: '0' } : row);
  await settle();
  const get = (type: string) => all(root).find((t) => t.type === type)?.props;
  return { root, reload, get, model: () => get('form')!.model, showModal: vm.showModal };
}

describe('帮助文档管理详情的阅读记录', () => {
  it('新建未保存时没有阅读入口，保存回读后按服务端主键懒加载', async () => {
    const { root, get, model } = await mount(cases[2]);
    model().title = '演练文档';
    expect(content(root)).not.toContain('阅读记录');
    expect(get('records')).toBeUndefined();
    mocks.detail.mockResolvedValueOnce({ data: { id, title: '演练文档' } });
    await click(root, '保存');
    expect(get('tabs')?.active).toBe('基本信息');
    expect(mocks.recordMount).not.toHaveBeenCalled();
    await click(root, '阅读记录');
    expect(get('records')).toMatchObject({ helpDocId: id, embedded: true });
    expect(mocks.recordMount.mock.calls).toEqual([[id]]);
    expect(mocks.add).toHaveBeenCalledTimes(1);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('仅查询权也能查看已存文档，切换文档回到基本信息，撤权后移除阅读入口和明细', async () => {
    permissions.delete('support:helpDoc:add');
    permissions.delete('support:helpDoc:update');
    const { root, get, showModal } = await mount(cases[2], { id, title: '第一份文档' });
    expect(get('form')?.disabled).toBe(true);
    expect(all(root).some((t) => t.type === 'button' && content(t).trim() === '保存')).toBe(false);
    expect(mocks.recordMount).not.toHaveBeenCalled();
    await click(root, '阅读记录');
    expect(get('records')).toMatchObject({ helpDocId: id, embedded: true });
    const nextId = '2137828258840838147';
    await showModal({ id: nextId, title: '第二份文档' });
    await settle();
    expect(get('tabs')?.active).toBe('基本信息');
    expect(get('records')).toBeUndefined();
    expect(mocks.recordMount.mock.calls).toEqual([[id]]);
    await click(root, '阅读记录');
    expect(get('records')?.helpDocId).toBe(nextId);
    expect(mocks.recordMount.mock.calls).toEqual([[id], [nextId]]);
    permissions.delete('support:helpDoc:query');
    await settle();
    expect(content(root)).not.toContain('阅读记录');
    expect(get('records')).toBeUndefined();
    expect(mocks.detail).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('编辑中切到阅读记录再返回，保留原表单和未保存的标题与正文', async () => {
    const row = { id, title: '原标题', contentHtml: '<p>原文</p>' };
    mocks.detail.mockResolvedValueOnce({ data: row });
    const { root, get, model } = await mount(cases[2], row);
    const form = all(root).find((t) => t.type === 'form')!;
    const draft = { title: '新标题', contentHtml: '<p>修订稿</p>' };
    Object.assign(model(), draft);
    await click(root, '阅读记录');
    expect(get('tabs')?.active).toBe('阅读记录');
    expect(get('records')?.helpDocId).toBe(id);
    expect(all(root).find((t) => t.type === 'form')).toBe(form);
    expect(form.style?.display).toBe('none');
    expect(all(root).some((t) => t.type === 'button' && content(t).trim() === '保存')).toBe(false);
    await click(root, '基本信息');
    expect(get('tabs')?.active).toBe('基本信息');
    expect(all(root).find((t) => t.type === 'form')).toBe(form);
    expect(form.style?.display).not.toBe('none');
    expect(get('records')).toBeUndefined();
    expect(model()).toMatchObject({ id, ...draft });
    expect(mocks.detail.mock.calls).toEqual([[id]]);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.add).not.toHaveBeenCalled();
  });
});

describe('支持模块原位保存', () => {
  it.each(cases)('$name 新建后按服务端主键回读，下一次保存只更新原记录', async (example) => {
    const { root, reload, model, get } = await mount(example);
    const field = example.field;
    const row = { id, [field]: '回读内容', sort: 9, parentId: '0', relationList: [{ relationId: '7', relationName: '已关联菜单' }] };
    mocks.detail.mockResolvedValue({ data: row });
    mocks.catalogs.mockResolvedValue({ data: [{ ...row, id: '7', name: '其他目录' }, row] });
    model()[field] = '第一次';
    await click(root, '保存');
    expect(model()).toMatchObject({ id, [field]: '回读内容' });
    expect(get('panel')).toBeDefined();
    expect(mocks.reset).toHaveBeenCalledTimes(1);
    expect(mocks.restore).toHaveBeenCalledTimes(1);
    if (example.component === CatalogForm) expect(reload).toHaveBeenCalledWith(id, expect.arrayContaining([row]));
    else expect(reload).toHaveBeenCalledWith(id);
    model()[field] = '第二次';
    await click(root, '保存');
    expect(mocks.add).toHaveBeenCalledTimes(1);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ id, [field]: '第二次' }));
    if (example.component === HelpForm) {
      expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ sort: 9, relationList: row.relationList }));
    }
    expect(mocks.reset).toHaveBeenCalledTimes(2);
  });

  it.each(['缺少主键', '回读失败', '回读串单', '未授权回读'])('%s 时保留已保存说明且不能再次新增', async (scenario) => {
    if (scenario === '缺少主键') mocks.add.mockResolvedValue({ data: null });
    if (scenario === '未授权回读') permissions.delete('support:helpDoc:query');
    if (scenario === '回读失败') mocks.detail.mockRejectedValueOnce(new Error('timeout'));
    if (scenario === '回读串单') mocks.detail.mockResolvedValueOnce({ data: { id: '7', title: '其他记录' } });
    const { root, get, model } = await mount(cases[2]);
    model().title = '已提交';
    await click(root, '保存');
    expect(get('panel')).toBeDefined();
    expect(get('alert')?.message).toContain('已保存');
    expect(model().title).not.toBe('其他记录');
    expect(all(root).some((t) => t.type === 'button' && content(t).trim() === '保存')).toBe(false);
    expect(mocks.reset).not.toHaveBeenCalled();
    if (scenario === '未授权回读' || scenario === '缺少主键') expect(mocks.detail).not.toHaveBeenCalled();
  });

  it('业务校验失败允许修正，网络结果未明后阻止重复提交', async () => {
    const { root, get, model } = await mount(cases[0]);
    mocks.add.mockRejectedValueOnce({ data: { code: 30001 } }).mockRejectedValueOnce(new Error('timeout'));
    model().content = '保留草稿';
    await click(root, '保存');
    expect(model().content).toBe('保留草稿');
    model().content = '修正草稿';
    await click(root, '保存');
    expect(get('alert')?.message).toContain('结果未知');
    expect(mocks.add).toHaveBeenCalledTimes(2);
    expect(mocks.detail).not.toHaveBeenCalled();
    expect(mocks.reset).not.toHaveBeenCalled();
    expect(all(root).some((t) => t.type === 'button' && content(t).trim() === '保存')).toBe(false);
  });

  it('回读期间撤销编辑权限，清理旧文档且不回填晚到详情', async () => {
    const { root, model, get } = await mount(cases[2]);
    let done!: (value: unknown) => void;
    mocks.detail.mockReturnValueOnce(new Promise((resolve) => { done = resolve; }));
    model().title = '草稿';
    const pending = click(root, '保存');
    await settle();
    expect(mocks.detail).toHaveBeenCalledWith(id);
    permissions.delete('support:helpDoc:update');
    done({ data: { id, title: '晚到值' } });
    await pending;
    expect(model().title).toBeUndefined();
    expect(get('alert')?.message).toContain('权限');
    expect(mocks.reset).not.toHaveBeenCalled();
  });
});
