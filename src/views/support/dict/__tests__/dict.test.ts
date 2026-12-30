import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript';
import * as Vue from 'vue';
import { defineComponent, h, reactive, ssrContextKey } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import DictForm from '../components/dict-form-modal.vue';
import ValueForm from '../components/dict-data-form-modal.vue';

const api = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  queryPage: vi.fn(),
  createData: vi.fn(),
  updateData: vi.fn(),
  queryItemList: vi.fn(),
}));
const state = reactive({ denied: new Set<string>(), generation: 1 });
const reset = vi.fn();
const restore = vi.fn(async () => {});
const refreshData = vi.fn();
const cleanups: Array<() => void> = [];
const dictId = '9123456789012345678';
const valueId = '8123456789012345678';
const dict = { id: dictId, dictName: '服务端名称', dictCode: 'COLOR', disabledFlag: true, updateTime: '2026-12-30 10:00:00' };
const value = { id: valueId, dictId, dataLabel: '蓝', dataValue: 'BL', sortOrder: 8, dataStyle: 'primary', disabledFlag: false };

vi.mock('/@/api/support/dict-api', () => ({ dictApi: api }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ hasPermission: (key: string) => !state.denied.has(key) }),
}));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({ refreshData }) }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => state.generation,
  getSessionGeneration: () => state.generation,
  isCurrentSession: (session: number) => session === state.generation,
  readSaveFailure: (error: { code?: number }) => ({ code: error.code }),
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/framework/loading', () => ({ Loading: { show: vi.fn(), hide: vi.fn() } }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) },
  message: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('../components/dict-data-list.vue', () => ({
  default: { props: ['dictId', 'dictCode'], setup: (props: Record<string, unknown>) => () => Vue.h('values', props) },
}));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({
  default: { setup: (_props: object, { slots }: Vue.SetupContext) => () => h('section', [...(slots.meta?.() ?? []), ...(slots.default?.() ?? [])]) },
}));
vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { defineComponent, h, ref, watch, computed } = await import('vue');
  return {
    default: defineComponent({
      props: ['open', 'title', 'draft', 'saveChanges', 'navigation'],
      emits: ['cancel'],
      setup(props, { slots, emit, expose }) {
        const baseline = ref('');
        const close = () => { emit('cancel'); return true; };
        watch(() => props.open, () => (baseline.value = JSON.stringify(props.draft)));
        expose({
          requestClose: close,
          dirty: computed(() => baseline.value !== JSON.stringify(props.draft)),
          captureScroll: () => restore,
          resetChanges() {
            reset();
            baseline.value = JSON.stringify(props.draft);
          },
        });
        return () => props.open
          ? h('panel', { title: props.title, save: props.saveChanges, navigation: props.navigation },
              [...(slots.default?.() ?? []), ...(slots.footer?.({ close }) ?? [])])
          : null;
      },
    }),
  };
});

// Vitest 的 SSR 加载方式下也使用真实表单模板。
function client(component: Record<string, any>, file: string) {
  if (component.render || !component.ssrRender) return;
  const filename = fileURLToPath(new URL(file, import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: file });
  const { code, errors } = compileTemplate({
    source: descriptor.template!.content, filename, id: file, ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  expect(errors).toEqual([]);
  // 字典值模板含主题色的 TypeScript 类型断言，函数构造器只接受 JavaScript。
  const { outputText } = transpileModule(code, { compilerOptions: { target: ScriptTarget.ESNext, module: ModuleKind.None } });
  component.render = new Function('Vue', outputText)(Vue);
}
client(DictForm, '../components/dict-form-modal.vue');
client(ValueForm, '../components/dict-data-form-modal.vue');

beforeEach(() => {
  state.denied.clear();
  for (const fn of Object.values(api)) fn.mockReset();
  api.create.mockResolvedValue({ data: dictId });
  api.createData.mockResolvedValue({ data: valueId });
  api.update.mockResolvedValue({ data: null });
  api.updateData.mockResolvedValue({ data: null });
  api.queryPage.mockResolvedValue({ data: { list: [dict] } });
  api.queryItemList.mockResolvedValue({ data: [value] });
});
afterEach(() => {
  cleanups.splice(0).forEach((close) => close());
  vi.clearAllMocks();
});

async function mount(item = false) {
  const root = node('root');
  const onReloadList = vi.fn();
  const app = renderer.createApp(item ? ValueForm : DictForm, { onReloadList, navigation: { position: '2 / 3' } });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of [
    'a-alert', 'a-tag', 'a-descriptions', 'a-descriptions-item', 'a-row', 'a-col', 'a-form-item',
    'a-button', 'a-space', 'a-textarea', 'a-input', 'a-input-number', 'a-select', 'a-select-option',
  ]) app.component(name, container(name));
  app.component('a-form', defineComponent({
    props: ['model'],
    setup(props, { slots, expose }) {
      expose({ validate: vi.fn().mockResolvedValue(undefined), clearValidate: vi.fn() });
      return () => h('form', { model: props.model }, slots.default?.());
    },
  }));
  const vm = app.mount(root) as unknown as { showModal(row?: object, id?: string, code?: string): Promise<void> };
  cleanups.push(() => app.unmount());
  await vm.showModal(undefined, item ? dictId : undefined, item ? 'COLOR' : undefined);
  await settle();
  const find = (type: string) => all(root).find((n) => n.type === type);
  const model = find('form')!.props.model;
  Object.assign(model, item ? { dataLabel: '蓝', dataValue: ' BL ' } : { dictCode: 'COLOR', dictName: '颜色' });
  await settle();
  return { root, onReloadList, find, model, save: () => click(root, '保存') };
}

describe('字典原地保存', () => {
  it.each(['保存', '保存并维护字典值'])('%s后使用返回主键与最新编码，第二次提交更新同一目录', async (action) => {
    const page = await mount();
    await click(page.root, action);
    expect(page.find('panel')?.props.title).toBe('字典详情');
    expect(page.find('panel')?.props.navigation).toBeUndefined();
    expect(page.find('values')?.props).toMatchObject({ dictId, dictCode: 'COLOR' });
    expect(api.queryPage).toHaveBeenCalledWith(expect.objectContaining({ headerFilters: [{ field: 'id', value: dictId }] }));
    expect(page.model).toMatchObject({ id: dictId, dictName: '服务端名称' });
    expect(content(page.root)).toContain('停用');
    expect(all(page.root).find((n) => n.type === 'a-button' && content(n).trim() === '保存')?.props.disabled).toBe(true);
    page.model.dictCode = 'NEW_COLOR';
    api.queryPage.mockResolvedValueOnce({ data: { list: [{ ...dict, dictCode: 'NEW_COLOR' }] } });
    await settle();
    await page.save();
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(api.update).toHaveBeenCalledWith(expect.objectContaining({ id: dictId, dictCode: 'NEW_COLOR' }));
    expect(page.find('values')?.props.dictCode).toBe('NEW_COLOR');
    expect(reset).toHaveBeenCalledTimes(2);
    expect(restore).toHaveBeenCalledTimes(2);
    expect(page.onReloadList).toHaveBeenCalledTimes(2);
  });

  it('字典值新增后回填规范化值与顺序，保存修改仍使用原所属目录', async () => {
    const page = await mount(true);
    await page.save();
    expect(api.createData).toHaveBeenCalledWith(expect.objectContaining({ dictId, dataValue: ' BL ' }));
    expect(api.queryItemList).toHaveBeenCalledWith(dictId);
    expect(page.model).toMatchObject({ id: valueId, dataValue: 'BL', sortOrder: 8, dataStyle: 'primary', dictId, dictCode: 'COLOR' });
    expect(page.find('panel')?.props.title).toContain('字典值详情');
    page.model.sortOrder = 15;
    api.queryItemList.mockResolvedValueOnce({ data: [{ ...value, sortOrder: 15 }] });
    await settle();
    await page.save();
    expect(api.createData).toHaveBeenCalledTimes(1);
    expect(api.updateData).toHaveBeenCalledWith(expect.objectContaining({ id: valueId, dictId, dictCode: 'COLOR', sortOrder: 15 }));
    expect(page.onReloadList).toHaveBeenLastCalledWith([{ ...value, sortOrder: 15 }]);
    expect(reset).toHaveBeenCalledTimes(2);
  });

  it('没有新增主键时保留已保存窗口，阻止二次新增', async () => {
    api.create.mockResolvedValueOnce({ data: null });
    const page = await mount();
    const save = page.find('panel')!.props.save;
    await page.save();
    expect(page.find('a-alert')?.props.message).toContain('已保存');
    expect(page.find('panel')?.props.save).toBeUndefined();
    expect(await save()).toBe(false);
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(api.queryPage).not.toHaveBeenCalled();
  });

  it('没有查询权限时不能回读或继续编辑', async () => {
    state.denied.add('support:dict:query');
    const page = await mount();
    await page.save();
    expect(api.queryPage).not.toHaveBeenCalled();
    expect(page.find('panel')?.props.save).toBeUndefined();
    expect(page.model.dictName).toBe('');
    expect(page.find('values')).toBeUndefined();
    expect(refreshData).not.toHaveBeenCalled();
  });

  it('仅有新增权限时回读为只读详情，不能再次提交', async () => {
    state.denied.add('support:dictData:update');
    const page = await mount(true);
    await page.save();
    expect(page.model.id).toBe(valueId);
    expect(page.find('panel')?.props.save).toBeUndefined();
  });

  it('不能采用其他字典值回填，读取失败时保留提示且不能重发', async () => {
    api.queryItemList.mockResolvedValueOnce({ data: [{ ...value, dictId: '19' }] });
    const page = await mount(true);
    await page.save();
    expect(page.find('a-alert')?.props.message).toContain('已保存');
    expect(page.find('panel')?.props.save).toBeUndefined();
    expect(page.model.dataValue).toBe(' BL ');
  });

  it('保存后回读超时不按提交失败处理', async () => {
    api.queryPage.mockRejectedValueOnce(new Error('timeout'));
    const page = await mount();
    await page.save();
    expect(page.find('a-alert')?.props.message).toContain('已保存');
    expect(page.find('panel')?.props.save).toBeUndefined();
    expect(page.onReloadList).toHaveBeenCalledTimes(1);
  });

  it('写入超时保留当前输入，恢复响应前不重复提交', async () => {
    const page = await mount();
    const save = page.find('panel')!.props.save;
    api.create.mockRejectedValueOnce(new Error('timeout'));
    await page.save();
    expect(page.model.dictName).toBe('颜色');
    expect(page.find('a-alert')?.props.message).toContain('核对上次保存结果');
    expect(await save()).toBe(false);
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();
  });

  it('业务校验未通过可更正后重新保存', async () => {
    const page = await mount();
    api.create.mockRejectedValueOnce({ code: 30001 });
    await page.save();
    expect(page.find('a-alert')).toBeUndefined();
    expect(page.model.dictName).toBe('颜色');
    expect(reset).not.toHaveBeenCalled();
    page.model.dictName = '更正';
    await settle();
    await page.save();
    expect(page.model.id).toBe(dictId);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('拦截校验期连点，切换会话后不回填旧请求', async () => {
    let resolve!: (response: unknown) => void;
    api.create.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const page = await mount();
    const save = page.find('panel')!.props.save;
    const pending = save();
    expect(await save()).toBe(false);
    await settle();
    expect(api.create).toHaveBeenCalledTimes(1);
    state.generation++;
    resolve({ data: dictId });
    await pending;
    await settle();
    expect(page.find('panel')).toBeUndefined();
    expect(page.onReloadList).not.toHaveBeenCalled();
    expect(api.queryPage).not.toHaveBeenCalled();
  });
});
