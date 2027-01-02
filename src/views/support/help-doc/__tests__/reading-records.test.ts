import { readFileSync } from 'node:fs';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Vue from 'vue';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import { idRowKey } from '/@/types/id';
import Records from '/@/views/support/help-doc/user-view/components/help-doc-view-record-list.vue';

const api = vi.hoisted(() => ({ read: vi.fn(), error: vi.fn() }));
const rights = Vue.reactive({ query: true, name: true });
const allowed = (permission: string) => permission === 'support:helpDoc:query' && rights.query;
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: allowed,
    canViewField: (resource: string, field: string) => resource === 'systemUser' && field === 'realName' && rights.name,
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.error } }));
vi.mock('/@/api/support/help-doc-api', () => ({
  // 组件会原地重置查询条件，记录发出时的值才能判断旧文档和姓名条件是否被带到下一次请求。
  helpDocApi: { queryViewRecord: (query: object) => api.read(JSON.parse(JSON.stringify(query))) },
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: Vue.ref({}) }) }, Modal: {}, message: {} }));
vi.mock('/@/components/framework/record-list/record-preview.vue', async () => ({
  default: (await import('/@/test-utils/renderer')).container('preview'),
}));
vi.mock('/@/components/support/table-operator/index.vue', async () => ({
  default: (await import('/@/test-utils/renderer')).container('operator'),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      props: ['dataSource', 'columns', 'query', 'loading'],
      setup: (props) => () => h('grid', { ...props }),
    }),
  };
});

const first = '2137828258840838146';
const second = '2137828258840838147';
const response = (id: string, userName?: string) => ({
  data: { list: [{ id, ...(userName ? { userName } : {}), pageViewCount: 1 }], total: 1 },
});
function delayNext() {
  let finish!: (result: ReturnType<typeof response>) => void;
  api.read.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  return finish;
}

let unmount: () => void;
beforeEach(() => {
  vi.resetAllMocks();
  rights.query = rights.name = true;
  api.read.mockResolvedValue({ data: { list: [], total: 0 } });
});
afterEach(() => {
  unmount?.();
  expect(api.error).not.toHaveBeenCalled();
});

async function mount(id: string | number | undefined, embedded = true) {
  const target = Records as Record<string, any>;
  if (!target.render) {
    const filename = 'src/views/support/help-doc/user-view/components/help-doc-view-record-list.vue';
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: filename });
    const { code } = compileTemplate({ source: descriptor.template!.content, filename, id: filename,
      compilerOptions: { mode: 'function', bindingMetadata: bindings } });
    target.render = new Function('Vue', code)(Vue);
  }
  const root = node('root');
  const doc = Vue.ref(id);
  const view = Vue.ref<{ onSearch: () => void }>();
  const app = renderer.createApp({
    setup: () => () => Vue.h(Records, { ref: view, helpDocId: doc.value, embedded }),
  });
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  app.config.globalProperties.$privilege = allowed;
  app.config.globalProperties.$idRowKey = idRowKey;
  app.directive('privilege', {});
  for (const name of ['form', 'form-item', 'row', 'input', 'space', 'button', 'pagination']) {
    app.component('a-' + name, container(name));
  }
  for (const name of ['SearchOutlined', 'ReloadOutlined']) app.component(name, container('icon'));
  unmount = () => app.unmount();
  app.mount(root);
  await settle();
  const get = (type: string) => all(root).find((item) => item.type === type)?.props;
  return { doc, get, grid: () => get('grid')!, search: () => view.value!.onSearch() };
}

describe('帮助文档阅读记录', () => {
  it.each([true, false])('嵌入模式 %s，管理详情只加载一次，原文等待正文就绪后手动加载', async (embedded) => {
    const { search, get } = await mount(first, embedded);
    expect(api.read).toHaveBeenCalledTimes(embedded ? 1 : 0);
    expect(get('operator')?.['show-fullscreen']).toBe(!embedded);
    if (!embedded) {
      search();
      await settle();
    }
    expect(api.read).toHaveBeenCalledTimes(1);
    expect(api.read).toHaveBeenCalledWith(expect.objectContaining({ helpDocId: first, pageNum: 1 }));
  });

  it.each([undefined, '', 0, '0', '-1', '1.5', 'abc', Number.MAX_SAFE_INTEGER + 1, '9223372036854775808'])('无效主键 %s 不展示也不请求', async (id) => {
    const { search, get } = await mount(id);
    search();
    await settle();
    expect(get('grid')).toBeUndefined();
    expect(api.read).not.toHaveBeenCalled();
  });

  it('没有帮助文档查询权时即使主键有效也不加载明细', async () => {
    rights.query = false;
    const { search, get } = await mount(first);
    search();
    await settle();
    expect(get('grid')).toBeUndefined();
    expect(api.read).not.toHaveBeenCalled();
  });

  it('姓名撤权立即清除筛选、排序和预览，忽略撤权前未完成的查询', async () => {
    api.read.mockResolvedValueOnce(response('71', '演练读者'));
    const { get, grid } = await mount(first);
    const list = get('preview')!.list;
    await list.open(grid().dataSource[0]);
    await settle();
    expect(list.previewOpen).toBe(true);
    Object.assign(grid().query, {
      keywords: '演练读者', headerFilters: [{ field: 'userName', value: '读者' }], headerSort: { field: 'userName', asc: true },
    });
    const late = delayNext();
    grid().onQueryChange();
    await settle();
    expect(grid().loading).toBe(true);
    expect(api.read).toHaveBeenLastCalledWith(expect.objectContaining({ keywords: '演练读者' }));
    api.read.mockResolvedValueOnce(response('72'));
    rights.name = false;
    await settle();
    expect(list.previewOpen).toBe(false);
    expect(list.current).toBeUndefined();
    expect(get('input')?.placeholder).toBe('IP/设备');
    expect(grid().columns.some((c: { dataIndex: string }) => c.dataIndex === 'userName')).toBe(false);
    const current = api.read.mock.calls.at(-1)![0];
    expect(current).toMatchObject({ helpDocId: first, keywords: '', pageNum: 1, headerFilters: [] });
    expect(current.headerSort).toBeUndefined();
    late(response('73', '迟到姓名'));
    await settle();
    expect(grid().dataSource).toEqual([expect.objectContaining({ id: '72' })]);
    expect(grid().dataSource[0]).not.toHaveProperty('userName');
  });

  it('切换文档清空原筛选并按新主键查询，旧文档晚到不能替换新文档的记录', async () => {
    const late = delayNext();
    const { doc, grid } = await mount(first);
    expect(grid().loading).toBe(true);
    Object.assign(grid().query, { keywords: '旧条件', pageNum: 3 });
    api.read.mockResolvedValueOnce(response('82'));
    doc.value = second;
    await settle();
    expect(api.read.mock.calls.map(([q]) => q.helpDocId)).toEqual([first, second]);
    expect(api.read).toHaveBeenLastCalledWith(expect.objectContaining({ helpDocId: second, keywords: '', pageNum: 1 }));
    expect(grid().loading).toBe(false);
    late(response('81'));
    await settle();
    expect(grid().dataSource).toEqual([expect.objectContaining({ id: '82' })]);
  });
});
