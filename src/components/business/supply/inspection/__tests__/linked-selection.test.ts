import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { InspectionLink } from '/@/api/business/supply/supply-api';
import Links from '../links.vue';
import SavedBatch from '../../saved-batch.vue';
import { savedBatch } from '../../saved-record';

const api = vi.hoisted(() => ({
  read: vi.fn(), detail: vi.fn(), showModal: vi.fn(), denied: new Set<string>(), errors: vi.fn(),
}));
vi.mock('/@/api/business/supply/supply-api', () => ({ supplyApi: () => ({ links: api.read }) }));
vi.mock('/@/lib/session-response', async (original) => ({
  ...await original<typeof import('/@/lib/session-response')>(), captureSession: () => ({}), isCurrentSession: () => true,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.errors } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true, hasPermission: (key: string) => !api.denied.has(key),
    canViewField: (resource: string, field: string) => !api.denied.has(resource + '.' + field),
  }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, message: { warning: vi.fn() } }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/business/supply/list.vue', () => ({
  default: defineComponent({ setup(_, { expose }) { expose({ detail: api.detail }); return () => h('supply'); } }),
}));
vi.mock('/@/components/business/supply/inspection/form.vue', () => ({
  default: defineComponent({ setup(_, { expose }) { expose({ showModal: api.showModal }); return () => h('inspection'); } }),
}));

const self = { kind: 'Receipt', id: '91071992547409938', number: 'SH01', status: 'APPROVED', quantity: '4' };
const inbound = { kind: 'Inbound', id: self.id, number: 'RK01', status: 'POSTED', quantity: '2' };
const inspection = { kind: 'FabricQuality', id: '91071992547409939', number: 'JY01', status: 'DRAFT', quantity: '1' };
let unmount: () => void;
beforeEach(() => {
  api.denied.clear();
  api.read.mockResolvedValue({ data: [self, inbound, inspection] });
});
afterEach(() => unmount?.());

async function mount(readonly = false) {
  const root = node('root');
  const id = ref(self.id);
  const app = renderer.createApp({ setup: () => () => h(Links, { id: id.value, kind: self.kind, readonly }) });
  app.config.globalProperties.$privilege = () => true;
  for (const name of ['space', 'button', 'tag', 'alert', 'spin']) app.component('a-' + name, container(name));
  app.component('a-table', defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () =>
      h('table', attrs, (attrs.columns as object[]).flatMap((column) => slots.headerCell?.({ column }) ?? [])),
  }));
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  const operator = () => all(root).find((item) => item.type === 'operator');
  await vi.waitFor(() => expect(operator()).toBeDefined());
  operator()!.props.onPreferences([{ columnKey: 'number', sort: 2, showFlag: false }]);
  await settle();
  const table = () => all(root).find((item) => item.type === 'table')!.props;
  const custom = (row: InspectionLink) => table()['custom-row'](row);
  const button = () => all(root).find((item) => item.type === 'button' && content(item) === '查看关联单');
  expect(table().columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'number' }));
  return { root, table, custom, button, id };
}

it('隐藏单号后可在工具栏打开选中关联单，跨类型同键也不会打开本单', async () => {
  const { root, custom, button } = await mount();
  custom(self).onClick({ detail: 1 });
  await settle();
  expect(button()!.props.disabled).toBe(true);
  custom(inbound).onClick({ detail: 1 });
  await settle();
  await click(root, '查看关联单');
  expect(api.detail).toHaveBeenCalledWith(inbound.id);
  expect(api.showModal).not.toHaveBeenCalled();
  expect(api.errors).not.toHaveBeenCalled();
});

it('筛选清除不可见的当前行，双击可见检验行仍打开相应检验表单', async () => {
  const { root, custom, button } = await mount();
  custom(inbound).onClick({ detail: 1 });
  await settle();
  all(root).find((item) => item.type === 'header' && item.props.field === 'quantity')!.props.onFilter('1');
  await settle();
  expect(button()!.props.disabled).toBe(true);
  custom(inbound).onDblclick({});
  custom(inspection).onDblclick({});
  await vi.waitFor(() => expect(api.showModal).toHaveBeenCalledWith({ id: inspection.id }));
  expect(api.detail).not.toHaveBeenCalled();
});

it('关联单字段与查询权独立校验，禁用行入口后不得借旧行打开', async () => {
  api.denied.add('supplyInbound.number');
  api.denied.add('supply:fabricquality:query');
  const { table, custom, button } = await mount();
  expect(table().dataSource).toEqual([self]);
  custom(inspection).onDblclick({});
  custom(inbound).onDblclick({});
  await settle();
  expect(button()!.props.disabled).toBe(true);
  expect(api.detail).not.toHaveBeenCalled();
  expect(api.showModal).not.toHaveBeenCalled();
});

it('只读嵌套追溯不提供按钮或双击入口', async () => {
  const { button, table } = await mount(true);
  expect(button()).toBeUndefined();
  expect(table()['custom-row']).toBeUndefined();
});

it('追溯内保存后更新关联记录，子单不卸载，手动关闭后才可打开下一张', async () => {
  const { root, custom, button } = await mount();
  custom(inbound).onClick({ detail: 1 });
  await settle();
  await click(root, '查看关联单');
  const child = () => all(root).find(item => item.type === 'supply');
  const first = child()!;
  api.read.mockResolvedValueOnce({ data: [self, { ...inbound, quantity: '1' }, inspection] });
  await first.props.onSaved(inbound.id);
  await settle();
  expect(child()).toBe(first);
  expect(button()!.props.disabled).toBe(true);
  first.props.onClose();
  await settle();
  expect(child()).toBeUndefined();
  expect(button()!.props.disabled).toBe(false);
});

it.each(['Inbound', 'FabricQuality'])('%s 批量保存结果只打开明确选中的长主键，子单保存不关闭', async kind => {
  const root = node('root');
  const result = savedBatch([inbound.id, inspection.id], 2);
  const onSaved = vi.fn();
  const app = renderer.createApp(SavedBatch, { kind, result, onSaved });
  for (const name of ['space', 'button', 'alert', 'select', 'spin']) app.component('a-' + name, container(name));
  app.mount(root);
  unmount = () => app.unmount();
  const button = () => all(root).find(item => item.type === 'button')!;
  expect(button().props.disabled).toBe(true);
  const select = all(root).find(item => item.type === 'select')!;
  select.props['onUpdate:value'](inspection.id);
  await settle();
  await click(root, '打开已保存单据');
  const quality = kind === 'FabricQuality';
  if (quality) expect(api.showModal).toHaveBeenCalledExactlyOnceWith({ id: inspection.id });
  else expect(api.detail).toHaveBeenCalledExactlyOnceWith(inspection.id);
  const child = () => all(root).find(item => item.type === (quality ? 'inspection' : 'supply'));
  const first = child()!;
  first.props[quality ? 'onReloadList' : 'onSaved']();
  await settle();
  expect(onSaved).toHaveBeenCalledExactlyOnceWith(inspection.id);
  expect(child()).toBe(first);
  first.props.onClose();
  await settle();
  expect(button().props.disabled).toBe(false);
  expect(select.props.value).toBe(inspection.id);
});

it('已保存批次拒绝重复、缺失和非法主键，查询撤权不渲染详情入口', async () => {
  expect(savedBatch([self.id, self.id], 2).ids).toEqual([]);
  expect(savedBatch([self.id], 2).ids).toEqual([]);
  expect(savedBatch(['0'], 1).ids).toEqual([]);
  api.denied.add('supply:inbound:query');
  const root = node('root');
  const app = renderer.createApp(SavedBatch, { kind: 'Inbound', result: savedBatch([self.id], 1) });
  for (const name of ['space', 'button', 'alert', 'select', 'spin']) app.component('a-' + name, container(name));
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  expect(content(root)).toContain('已保存 1 张单据');
  expect(content(root)).not.toContain('打开已保存单据');
});

it('追溯等待时禁止重复查询，切换来源后忽略上轮迟到响应', async () => {
  const { root, id, table } = await mount();
  let finish!: (result: unknown) => void;
  api.read.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; })).mockResolvedValueOnce({ data: [inspection] });
  const refresh = all(root).find((item) => item.type === 'button' && content(item) === '刷新关联')!;
  const status = all(root).find((item) => item.props.role === 'status')!;
  expect(status.props['aria-live']).toBe('polite');
  expect(content(status)).toBe('');
  expect(refresh.props['aria-label']).toBe('刷新关联');
  const first = refresh.props.onClick();
  await settle();
  expect(refresh.props.disabled).toBe(true);
  expect(refresh.props['aria-busy']).toBe(true);
  expect(refresh.props['aria-label']).toBe(content(refresh));
  expect(content(status)).toBe('正在查询关联记录…');
  expect(content(refresh)).toContain('正在查询关联记录');
  await refresh.props.onClick();
  expect(api.read).toHaveBeenCalledTimes(2);
  id.value = '7';
  await settle();
  expect(api.read).toHaveBeenLastCalledWith('7');
  finish({ data: [self, inbound] });
  await first;
  expect(refresh.props['aria-busy']).toBe(false);
  expect(refresh.props['aria-label']).toBe('刷新关联');
  expect(content(status)).toBe('');
  expect(table().dataSource).toEqual([inspection]);
});

it('业务拒绝保留原提示且可重新读取，网络异常不暴露底层错误', async () => {
  const { root, table } = await mount();
  api.read.mockRejectedValueOnce({ data: { code: 30038, msg: '采购行已变化，请刷新采购单' } });
  await click(root, '刷新关联');
  const alert = () => all(root).find((item) => item.type === 'alert');
  expect(alert()?.props.message).toBe('采购行已变化，请刷新采购单');
  api.read.mockRejectedValueOnce(new Error('network details'));
  await click(root, '刷新关联');
  expect(alert()?.props.message).toBe('关联记录加载失败，请刷新重试');
  await click(root, '刷新关联');
  expect(alert()).toBeUndefined();
  expect(table().dataSource).toEqual([self, inbound, inspection]);
});
