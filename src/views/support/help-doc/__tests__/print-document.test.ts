import { readFileSync } from 'node:fs';
import { compileScript, compileStyleAsync, compileTemplate, parse } from '@vue/compiler-sfc';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Vue from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import DocumentView from '../user-view/help-doc-user-view.vue';

const api = vi.hoisted(() => ({ detail: vi.fn(), records: vi.fn(), print: vi.fn() }));
const id = '9007199254740993';
const state = Vue.reactive({ allowed: true, session: true, query: { id } });
vi.mock('vue-router', () => ({ useRoute: () => state }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ hasPermission: (permission: string) => state.allowed && permission === 'support:helpDoc:query' }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => state.session }));
vi.mock('/@/api/support/help-doc-api', () => ({ helpDocApi: { queryUserDetail: api.detail } }));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn() } }));
vi.mock('/@/components/framework/loading', () => ({ Loading: { show: vi.fn(), hide: vi.fn() } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/support/file-preview/index.vue', () => ({ default: () => null }));
vi.mock('../user-view/components/help-doc-view-record-list.vue', () => ({
  default: { props: { helpDocId: String }, methods: { onSearch: api.records }, render: () => '阅读记录表' },
}));

const filename = 'src/views/support/help-doc/user-view/help-doc-user-view.vue';
const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
const scope = 'data-v-document';
const example = { id, title: '工作日历', contentHtml: '<p>正文</p>', attachment: ['文档附件'] };
let unmount: (() => void) | undefined;

// 生产构建移除模板注释，打印范围必须由正文节点决定。
async function mount() {
  const { bindings } = compileScript(descriptor, { id: scope, isProd: true });
  const template = compileTemplate({
    source: descriptor.template!.content, filename, id: scope, isProd: true,
    compilerOptions: { mode: 'function', comments: false, bindingMetadata: bindings },
  });
  expect(template.errors).toEqual([]);
  const view = { ...DocumentView, render: new Function('Vue', template.code)(Vue) };
  const root = node('root');
  const app = renderer.createApp(view);
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  for (const tag of ['card', 'button', 'divider']) app.component('a-' + tag, container(tag));
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  return root;
}

beforeEach(() => {
  state.query.id = id;
  state.allowed = true;
  state.session = true;
  api.detail.mockResolvedValue({ data: example });
  vi.stubGlobal('window', { print: api.print });
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
  vi.unstubAllGlobals();
});

describe('帮助文档打印', () => {
  it('移除注释后保留正文，附件与阅读记录在正文外，打印不重复登记阅读', async () => {
    const root = await mount();
    const paper = all(root).find((item) => item.type === 'article')!;
    expect(content(paper)).toContain(example.title);
    expect(all(paper).find((item) => item.props.class === 'content-html')?.props.innerHTML).toBe(example.contentHtml);
    expect(content(root)).toContain('附件');
    expect(content(root)).toContain('阅读记录表');
    expect(content(paper)).not.toMatch(/附件|阅读记录表/);
    await click(root, '打印本页');
    expect(api.print).toHaveBeenCalledTimes(1);
    expect(api.detail).toHaveBeenCalledExactlyOnceWith(id);
    expect(api.records).toHaveBeenCalledTimes(1);
  });

  it('打印样式排除正文以外的内容和操作按钮', async () => {
    const style = descriptor.styles[0];
    const result = await compileStyleAsync({
      source: style.content, filename, id: scope, scoped: true, isProd: true, preprocessLang: 'less',
    });
    expect(result.errors).toEqual([]);
    const media = result.code.split('@media print')[1];
    expect(media).toContain('body:has(.help-doc-paper) :not(');
    expect(media).toMatch(/\.help-doc-print\[data-v-document\]\s*\{\s*display:\s*none\s*!important/);
  });

  it.each(['撤回查询权', '切换会话', '切换文档'])('%s 后旧按钮不能打印', async (reason) => {
    const root = await mount();
    const action = all(root).find((item) => item.type === 'button')!.props.onClick;
    if (reason === '撤回查询权') state.allowed = false;
    if (reason === '切换会话') state.session = false;
    if (reason === '切换文档') state.query.id = '8';
    action();
    await settle();
    expect(api.print).not.toHaveBeenCalled();
    expect(all(root).some((item) => item.type === 'article')).toBe(false);
  });

  it('拒绝错配的详情响应，避免打印另一篇文档或查询其阅读记录', async () => {
    api.detail.mockResolvedValueOnce({ data: { ...example, id: '8' } });
    const root = await mount();
    expect(content(root)).not.toContain('打印本页');
    expect(api.records).not.toHaveBeenCalled();
  });
});
