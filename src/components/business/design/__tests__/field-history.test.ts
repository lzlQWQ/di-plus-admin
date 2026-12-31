import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as Vue from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { canReadFieldHistory, type Module } from '../modules';
import FieldHistory from '../field-history.vue';
import Workspace from '../workspace.vue';
import { provideDesign } from '../page-design';

const mock = vi.hoisted(() => ({ read: vi.fn(), write: vi.fn(), current: true }));
vi.mock('/@/lib/axios', () => ({ getRequest: mock.read, putRequest: mock.write }));
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn(), warning: vi.fn() }, Modal: { confirm: vi.fn() } }));
vi.mock('/@/components/framework/record-list/header-filters', () => ({ provideHeaderFilters: vi.fn() }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: {
    props: ['dataSource'],
    inheritAttrs: false,
    setup(props: { dataSource: unknown[] }, { attrs, slots }: Vue.SetupContext) {
      return () => Vue.h('record-table', attrs, props.dataSource.flatMap(record => slots.bodyCell?.({ column: { key: 'action' }, record }) ?? []));
    },
  },
}));
vi.mock('../field-filters.vue', () => ({ default: () => null }));
vi.mock('../field-input.vue', () => ({ default: { inheritAttrs: false, setup: (_: unknown, { attrs }: Vue.SetupContext) => () => Vue.h('field', attrs) } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => mock.current }));
vi.mock('@ant-design/icons-vue', () => ({ HistoryOutlined: () => null }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
const denied = Vue.reactive(new Set<string>());
const user = Vue.reactive({
  permissionsReady: true,
  permissionVersion: 'v1',
  hasPermission: (key: string) => !denied.has(key),
  canViewField: () => true,
});
for (const [file, view] of [['field-history', FieldHistory], ['workspace', Workspace]] as const) {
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
const id = '9012345678912345678';
const cursor = '9012345678912345666';
const event = {
  id: cursor,
  occurTime: '2026-12-28 19:20:00',
  operatorName: '测试甲',
  operation: '修改动态字段',
  changes: [
    { code: 'hidden_key', title: '对照号', section: '主表', beforeCount: 0, afterCount: 1, value: '不应展示的历史值' },
    { code: 'part', title: '部位', section: '组成', rowId: id, beforeCount: 2, afterCount: 1 },
    { code: 'notes', title: '部位备注', section: '组成', rowId: id, beforeCount: 1, afterCount: 0 },
  ],
};
let unmount: () => void;
function mount(resource: Module = 'customer') {
  const record = Vue.ref(id);
  const root = node('root');
  const app = renderer.createApp({ render: () => Vue.h(FieldHistory, { resource, recordId: record.value }) });
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  for (const name of ['button', 'timeline', 'timeline-item', 'alert', 'empty']) app.component('a-' + name, container(name));
  app.mount(root);
  unmount = () => app.unmount();
  return { root, record, view: () => click(root, '动态字段变更记录') };
}
beforeEach(() => {
  denied.clear();
  user.permissionsReady = true;
  user.permissionVersion = 'v1';
  mock.current = true;
  mock.read.mockReset().mockResolvedValue({ data: { items: [event], next: cursor } });
});
afterEach(() => unmount?.());

it('专用款号目录在双无时不加载，新增单权可读，不授历史，撤权清理迟到内容，回授后重新读取', async () => {
  const formal = 'product:item:queryFormalItem';
  const design = 'product:item:queryDesignItem';
  denied.add(formal);
  denied.add(design);
  const root = node('root');
  const app = renderer.createApp({
    setup() {
      const state = provideDesign('productItem');
      return () => Vue.h('div', String(state.schema.value?.revision ?? '空'));
    },
  });
  let finish!: (res: unknown) => void;
  mock.read.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValue({ data: { revision: 5, fields: [] } });
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  expect(mock.read).not.toHaveBeenCalled();
  denied.add('product:item:query');
  denied.delete(design);
  await settle();
  expect(mock.read.mock.calls[0]?.[0]).toBe('/admin/product/item/extensions');
  expect(canReadFieldHistory('productItem', user)).toBe(false);
  denied.add(design);
  await settle();
  finish({ data: { revision: 4, fields: [] } });
  await settle();
  expect(content(root)).toBe('空');
  denied.add('product:item:add');
  denied.delete('product:item:query');
  await settle();
  expect(mock.read).toHaveBeenCalledTimes(1);
  denied.delete(formal);
  await settle();
  expect(mock.read).toHaveBeenCalledTimes(2);
  expect(content(root)).toBe('5');
  expect(canReadFieldHistory('productItem', user)).toBe(true);
  denied.add(formal);
  await settle();
  expect(content(root)).toBe('空');
  expect(canReadFieldHistory('productItem', user)).toBe(false);
});

it('动态工作簿按原主键回读并保留展开的变更记录，下一次保存使用最新版本，回读串单则锁定', async () => {
  const root = node('root');
  const saved = vi.fn();
  const close = vi.fn();
  const row = (version: number, value: string) => ({ id, version, editable: true, extensions: { ext_note: [value] } });
  const latest = row(9, '最新值');
  const page = { rows: [row(2, '旧值')], total: 1 };
  mock.write.mockReset().mockResolvedValue({});
  mock.read.mockImplementation(async (path: string, params?: { ids?: string }) => {
    if (path.endsWith('/extensions')) return { data: { revision: 4, fields: [{
      field: { code: 'ext_note', name: '备注信息', kind: 'TEXT', anchor: 'record', active: true },
      edit: true, create: false, options: [],
    }] } };
    if (path.endsWith('/history')) return { data: { items: [{ ...event, operatorName: mock.write.mock.calls.length ? '测试乙' : '测试甲' }] } };
    if (params?.ids === id) return { data: { rows: [mock.write.mock.calls.length === 1 ? latest : { ...latest, id: '2' }] } };
    return { data: mock.write.mock.calls.length ? { rows: [], total: 0 } : page };
  });
  const app = renderer.createApp({
    setup() {
      const design = provideDesign('customer', true);
      return () => design.schema.value ? Vue.h(Workspace, { onSaved: saved, onClose: close }) : null;
    },
  });
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  for (const name of ['button', 'timeline', 'timeline-item', 'alert', 'empty', 'drawer', 'pagination', 'form', 'form-item', 'row', 'input']) {
    app.component('a-' + name, container(name));
  }
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  await click(root, '编辑');
  await click(root, '动态字段变更记录');
  expect(content(root)).toContain('测试甲');
  const input = () => all(root).find(n => n.type === 'field');
  input()!.props['onUpdate:value'](['首次']);
  await settle();
  await click(root, '保存修改');
  expect(saved).toHaveBeenCalledOnce();
  expect(input()?.props.value).toEqual(['最新值']);
  expect(content(root)).toContain('测试乙');
  expect(all(root).find(n => n.type === 'button' && content(n) === '保存修改')?.props.disabled).toBe(true);
  input()!.props['onUpdate:value'](['再次']);
  await settle();
  await click(root, '保存修改');
  expect(mock.write).toHaveBeenLastCalledWith('/admin/pageFields/customer/values', { id, version: 9, revision: 4, values: { ext_note: ['再次'] } });
  expect(input()).toBeUndefined();
  expect(content(root)).not.toContain('保存修改');
  expect(all(root).filter(n => n.type === 'drawer' && n.props.open)).toHaveLength(2);
  expect(close).not.toHaveBeenCalled();
});

it.each(['support:dataChangeLog:query', 'support:dataChangeLog:detail', 'customer:archive:query'])('缺少 %s 时不出现入口也不加载', (permission) => {
  denied.add(permission);
  const { root } = mount();
  expect(content(root)).toBe('');
  expect(mock.read).not.toHaveBeenCalled();
});
it('来源投影和无权查看的来源记录不能打开历史', () => {
  const { root } = mount('productBarcode');
  expect(content(root)).toBe('');
  expect(canReadFieldHistory('orderTask', { ...user, canViewField: () => false })).toBe(false);
  expect(canReadFieldHistory('customer', { ...user, permissionsReady: false })).toBe(false);
});
it('按需加载并保持游标精度，仅显示授权摘要和明细标记', async () => {
  const { root, view } = mount();
  expect(mock.read).not.toHaveBeenCalled();
  await view();
  expect(mock.read).toHaveBeenCalledWith('/admin/pageFields/customer/' + id + '/history', { before: undefined });
  expect(content(root)).toContain('测试甲');
  expect(content(root)).toContain('组成（行 1） · 部位备注');
  expect(content(root)).toContain('0 项 → 1 项');
  expect(content(root)).not.toMatch(/hidden_key|不应展示的历史值|90123456789/);
  mock.read.mockResolvedValueOnce({ data: { items: [{ ...event, id: '3', operatorName: '测试乙' }] } });
  await click(root, '加载更早记录');
  expect(mock.read).toHaveBeenLastCalledWith('/admin/pageFields/customer/' + id + '/history', { before: cursor });
  expect(content(root)).toContain('测试乙');
  expect(content(root)).not.toContain('加载更早记录');
  denied.add('support:dataChangeLog:detail');
  await settle();
  expect(content(root)).toBe('');
});
it('换行后丢弃迟到响应，收起后清空摘要', async () => {
  const { root, view, record } = mount();
  let finish!: (result: unknown) => void;
  mock.read.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  await view();
  record.value = '2';
  await settle();
  finish({ data: { items: [event] } });
  await settle();
  expect(content(root)).not.toContain('测试甲');
  await view();
  expect(mock.read).toHaveBeenLastCalledWith('/admin/pageFields/customer/2/history', { before: undefined });
  await click(root, '收起变更记录');
  expect(content(root)).not.toContain('测试甲');
});
it('失败可重试，授权版本变化后删除已显示的摘要', async () => {
  mock.read.mockRejectedValueOnce(new Error('读取失败'));
  const { root, view } = mount();
  await view();
  expect(all(root).some((item) => item.type === 'alert')).toBe(true);
  await click(root, '重试');
  expect(content(root)).toContain('测试甲');
  user.permissionVersion = 'v2';
  await settle();
  expect(content(root)).not.toContain('测试甲');
});
