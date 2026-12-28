import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as Vue from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { canReadFieldHistory, type Module } from '../modules';
import FieldHistory from '../field-history.vue';

const mock = vi.hoisted(() => ({ read: vi.fn(), current: true }));
vi.mock('/@/lib/axios', () => ({ getRequest: mock.read }));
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
const component = FieldHistory as unknown as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../field-history.vue', import.meta.url));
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
