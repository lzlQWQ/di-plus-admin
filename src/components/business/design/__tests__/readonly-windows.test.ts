import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as Vue from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import PrintPreview from '../../print/print-preview.vue';
import FieldHistory from '../field-history.vue';
import HookRows from '../hook-rows.vue';
import { published } from '../published';

const api = vi.hoisted(() => ({ preview: vi.fn(), history: vi.fn(), rows: vi.fn(), send: vi.fn() }));
vi.mock('/@/api/business/print/print-api', () => ({ printApi: { preview: api.preview } }));
vi.mock('/@/api/support/data-change-log-api', () => ({ dataChangeLogApi: { fieldHistory: api.history } }));
vi.mock('/@/views/system/webhook/hooks', () => ({ hooksApi: { rows: api.rows } }));
vi.mock('/@/components/framework/record-panel/index.vue', async () => ({ default: (await import('/@/test-utils/renderer')).container('panel') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: {
  inheritAttrs: false, props: ['dataSource'],
  setup(props: { dataSource: { label: string }[] }) {
    return () => Vue.h('choices', props.dataSource.map(row => row.label).join(' '));
  },
} }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true, getSessionGeneration: () => 1 }));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn(), error: vi.fn() } }));
vi.mock('@ant-design/icons-vue', () => ({ PrinterOutlined: () => null, HistoryOutlined: () => null }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('../page-design', () => ({
  rowLabel: () => '明细',
  useDesign: () => ({
    resource: 'salesOrder', busy: Vue.ref(false), designing: Vue.ref(false), layoutStale: stale,
    schema: Vue.ref({ appearance: { flows: { '明细·lines': {} } } }),
    callable: () => !stale.value, runHook: api.send,
  }),
}));
const stale = Vue.ref(false);
const denied = Vue.reactive(new Set<string>());
const user = Vue.reactive({
  permissionsReady: true, permissionVersion: 'v1', sessionGeneration: 1,
  fieldPermissionMap: new Map<string, boolean>(), fieldPermissions: [] as string[],
  hasPermission: (key: string) => !denied.has(key), canViewField: () => true,
});

let unmount: (() => void) | undefined;
function mount(render: () => Vue.VNode) {
  const root = node('root');
  const app = renderer.createApp({ render });
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  for (const tag of ['button', 'space', 'checkbox', 'pagination', 'timeline', 'timeline-item', 'alert', 'empty', 'modal', 'input']) {
    app.component('a-' + tag, container(tag));
  }
  app.mount(root);
  unmount = () => app.unmount();
  return root;
}
function response(current: string, old?: string) {
  const fields = [{ label: '备注', value: current }];
  if (old) fields.push({ label: '备注 · 动态', value: old });
  return { data: { title: '演示', documents: [{ fields, sections: [] }] } };
}
const invoice = () => mount(() => Vue.h(PrintPreview, { module: 'financeTradeFee', ids: ['17'] }));
const history = () => mount(() => Vue.h(FieldHistory, { resource: 'customer', recordId: '27' }));
const change = { data: { items: [{ id: '1', operation: '修改', changes: [
  { code: 'ext_1', section: '主表', title: '演示字段', beforeCount: 0, afterCount: 1 },
] }] } };
beforeEach(() => {
  vi.resetAllMocks();
  denied.clear();
  stale.value = false;
  published.value = {};
  user.fieldPermissionMap.set('customer:ext_1', true);
  user.fieldPermissions = ['customer:ext_1'];
});
afterEach(() => { unmount?.(); unmount = undefined; });

it('公司发布只关闭本来源的旧预览。重开保留同名业务字段，不自动补入隐藏扩展，也不自动重发', async () => {
  api.preview.mockResolvedValueOnce(response('业务备注', '旧扩展')).mockResolvedValueOnce(response('业务备注'));
  const root = invoice();
  await click(root, '打印预览');
  expect(content(root)).toContain('旧扩展');
  published.value.productBrand = 8;
  await settle();
  expect(content(root)).toContain('业务备注');
  published.value.financeTradeFee = 5;
  await settle();
  expect(content(root)).not.toMatch(/业务备注|旧扩展|重新预览/);
  expect(api.preview).toHaveBeenCalledExactlyOnceWith('financeTradeFee', ['17']);
  await click(root, '打印预览');
  expect(content(root)).toContain('业务备注');
  expect(content(root)).not.toContain('旧扩展');
  expect(api.preview).toHaveBeenCalledTimes(2);
});

it('上版票面迟到不能覆盖新版。撤销来源查询后清空预览', async () => {
  let finish!: (r: ReturnType<typeof response>) => void;
  api.preview.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce(response('新版'));
  const root = invoice();
  const button = all(root).find(item => item.props.onClick && content(item).trim() === '打印预览')!;
  void button.props.onClick();
  expect(api.preview).toHaveBeenCalledOnce();
  published.value.financeTradeFee = 6;
  await settle();
  await click(root, '打印预览');
  expect(content(root)).toContain('新版');
  finish(response('过期'));
  await settle();
  expect(content(root)).not.toContain('过期');
  expect(content(root)).toContain('新版');
  denied.add('finance:tradefee:query');
  await settle();
  expect(content(root)).toBe('');
});

it('动态授权原地收窄时，历史摘要清除旧标题和计数，不依赖权限版本或 Map 身份变化', async () => {
  api.history.mockResolvedValueOnce(change);
  const root = history();
  await click(root, '动态字段变更记录');
  expect(content(root)).toContain('演示字段');
  const same = user.fieldPermissionMap;
  user.fieldPermissionMap.delete('customer:ext_1');
  user.fieldPermissions = [];
  await settle();
  expect(user.fieldPermissionMap).toBe(same);
  expect(content(root)).not.toMatch(/演示字段|0 项|收起变更记录/);
  expect(api.history).toHaveBeenCalledOnce();
});

it('同源发布后，旧历史请求不能恢复已撤下的摘要', async () => {
  let finish!: (r: typeof change) => void;
  api.history.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const root = history();
  await click(root, '动态字段变更记录');
  expect(api.history).toHaveBeenCalledOnce();
  published.value.customer = 4;
  finish(change);
  await settle();
  expect(content(root)).not.toMatch(/演示字段|0 项|收起变更记录/);
});

it('旧公司配置失效时立即关闭 Webhook 明细，迟到选项不可重现，不发送消息', async () => {
  let finish!: (r: { label: string; id: string }[]) => void;
  api.rows.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const root = mount(() => Vue.h(HookRows, { id: '37', disabled: false }));
  const modal = () => all(root).find(n => n.type === 'modal')!.props.open;
  const show = all(root).find(n => n.props.onClick && content(n).trim() === '发送明细')!;
  void show.props.onClick();
  await settle();
  expect(modal()).toBe(true);
  expect(api.rows).toHaveBeenCalledExactlyOnceWith('salesOrder', '37', 'lines');
  stale.value = true;
  finish([{ label: '过时的明细', id: '11' }]);
  await settle();
  expect(modal()).toBe(false);
  expect(content(root)).not.toContain('过时的明细');
  expect(api.send).not.toHaveBeenCalled();
});
