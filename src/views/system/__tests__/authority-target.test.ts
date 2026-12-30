import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as VueRuntime from 'vue';
import { defineComponent, h, ref, ssrContextKey, type Component, type VNode } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { idRowKey } from '/@/types/id';
import MenuList from '../menu/list.vue';
import RoleList from '../role/components/role-list/index.vue';

const api = vi.hoisted(() => ({
  roles: vi.fn(),
  menus: vi.fn(),
  deleteRoles: vi.fn(),
  deleteMenus: vi.fn(),
  status: vi.fn(),
  confirm: vi.fn(),
  show: vi.fn(),
  requestClose: vi.fn(),
  session: 1,
}));
vi.mock('/@/api/system/role-api', () => ({ roleApi: { queryAll: api.roles, delete: api.deleteRoles } }));
vi.mock('/@/api/system/menu-api', () => ({ menuApi: { queryList: api.menus, batchDelete: api.deleteMenus, updateStatus: api.status } }));
vi.mock('/@/api/system/login-api', () => ({ loginApi: {} }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => api.session, isCurrentSession: (session: number) => api.session === session }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ hasPermission: () => true, getToken: 'test' }) }));
vi.mock('/@/components/framework/loading', () => ({ Loading: { show: vi.fn(), hide: vi.fn() } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: (error: unknown) => { throw error; } } }));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, Modal: { confirm: api.confirm }, message: { success: vi.fn() } }));
vi.mock('@ant-design/icons-vue', () => ({ HolderOutlined: () => null, UndoOutlined: () => null, ExclamationCircleOutlined: () => null }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: () => null }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/text-ellipsis/index.vue', () => ({ default: () => null }));
vi.mock('../menu/components/menu-operate-modal.vue', () => ({ default: panel() }));
vi.mock('../role/components/role-form-modal/index.vue', () => ({ default: panel() }));

function panel() {
  return {
    inheritAttrs: false,
    setup(_: unknown, { expose }: { expose: (value: object) => void }) {
      const visible = ref(false);
      function show(row: object) {
        visible.value = true;
        api.show(row);
      }
      expose({ visible, showModal: show, showDrawer: show, requestClose: api.requestClose });
      return () => null;
    },
  };
}

const ids = ['90071992547409921', '90071992547409922', '90071992547409923'];
let unmount: () => void;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('window', { clearTimeout });
  api.requestClose.mockResolvedValue(true);
  api.roles.mockResolvedValue({ data: ids.map((id, i) => ({ id, roleName: '角色' + i })) });
  api.menus.mockResolvedValue({ data: ids.map((id, i) => ({
    id, parentId: '0', sort: i, menuName: '目录' + i, menuType: 1, disabledFlag: false, visibleFlag: true,
  })) });
});
afterEach(() => {
  unmount?.();
  vi.unstubAllGlobals();
});

async function mount(view: Component, file: string, props = {}) {
  const component = view as { render?: () => VNode };
  if (!component.render) {
    const filename = fileURLToPath(new URL('../' + file, import.meta.url));
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: file });
    const compiled = compileTemplate({
      source: descriptor.template!.content,
      filename,
      id: file,
      compilerOptions: { mode: 'function', bindingMetadata: bindings, expressionPlugins: ['typescript'] },
    });
    const code = ts.transpileModule(compiled.code, { compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.None } }).outputText;
    component.render = new Function('Vue', code)(VueRuntime);
  }
  const root = node('root');
  const app = renderer.createApp(view, props);
  app.provide(ssrContextKey, { modules: new Set() });
  app.directive('privilege', () => {});
  app.config.globalProperties.$idRowKey = idRowKey;
  for (const name of ['a-card', 'a-space', 'a-form', 'a-form-item', 'a-button', 'a-input', 'a-select', 'a-tag',
    'SearchOutlined', 'ReloadOutlined', 'MoreOutlined', 'PlusOutlined', 'DeleteOutlined']) app.component(name, container(name));
  app.component('a-table', defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () => h('a-table', attrs, (attrs.dataSource as object[]).map(record =>
      slots.bodyCell?.({ column: { dataIndex: 'menuName' }, record }))),
  }));
  app.component('a-row', defineComponent({
    setup: (_, { slots }) => () => h('row', { onVnodeBeforeMount(vnode: VNode) { Object.assign(vnode.el!, { style: {} }); } }, slots.default?.()),
  }));
  const instance = app.mount(root) as unknown as { selectRoleId?: string };
  unmount = () => app.unmount();
  await settle();
  const table = () => all(root).find(item => item.type === 'a-table')!.props;
  const row = (i: number) => (table().customRow ?? table()['custom-row'])(table().dataSource[i], i);
  const button = (text: string) => all(root).find(item => item.type === 'a-button' && content(item).trim() === text)!.props;
  const select = async (...keys: string[]) => {
    (table().rowSelection ?? table()['row-selection']).onChange(keys);
    await settle();
  };
  return { root, instance, select, row, table, button };
}

describe('系统授权列表', () => {
  it('勾选角色不切走授权草稿。点详情通过离开确认后切到该角色，并阻止旧删除确认', async () => {
    const beforeSwitch = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const { root, instance, select } = await mount(RoleList, 'role/components/role-list/index.vue', { beforeSwitch });
    expect(instance.selectRoleId).toBe(ids[0]);
    await select(ids[1]);
    expect(instance.selectRoleId).toBe(ids[0]);
    await click(root, '详情');
    expect(api.show).not.toHaveBeenCalled();
    expect(instance.selectRoleId).toBe(ids[0]);
    await click(root, '详情');
    expect(api.show).toHaveBeenLastCalledWith(expect.objectContaining({ id: ids[1] }));
    expect(instance.selectRoleId).toBe(ids[1]);
    await click(root, '删除');
    const confirmation = api.confirm.mock.lastCall![0];
    await select(ids[2]);
    await confirmation.onOk();
    expect(api.deleteRoles).not.toHaveBeenCalled();
  });

  it('单勾菜单后按所选项展示、移动和启停，换选后未确认的操作不会写入', async () => {
    const { root, select, row, table, button } = await mount(MenuList, 'menu/list.vue');
    Object.assign(all(root).find(item => item.props.class === 'menu-work')!, { querySelector: () => null });
    const move = () => all(root).find(item => item.type === 'a-select' && item.props['aria-label'] === '移至目录')!.props;
    row(0).onClick({ detail: 1 });
    await settle();
    await select(ids[1]);
    expect(move().options.map((item: { value: string }) => item.value)).toEqual(['0', ids[0], ids[2]]);
    await click(root, '禁用');
    const confirm = api.confirm.mock.lastCall![0];
    expect(confirm.content).toContain('目录1');
    await select(ids[0], ids[1]);
    expect(button('详情').disabled).toBe(true);
    expect(move().disabled).toBe(true);
    await confirm.onOk();
    expect(api.status).not.toHaveBeenCalled();
    await click(root, '批量删除');
    const pending = api.confirm.mock.lastCall![0];
    await select(ids[1]);
    await pending.onOk();
    expect(api.deleteMenus).not.toHaveBeenCalled();
    await click(root, '详情');
    expect(api.show).toHaveBeenLastCalledWith(expect.objectContaining({ id: ids[1] }));
    await select();
    expect(move().options.map((item: { value: string }) => item.value)).toEqual(['0', ids[0], ids[2]]);
    api.requestClose.mockResolvedValueOnce(false);
    row(2).onDblclick({ detail: 2 });
    await settle();
    expect(api.show).toHaveBeenCalledTimes(1);
    api.requestClose.mockResolvedValueOnce(false);
    row(2).onClick({ detail: 1 });
    await settle();
    expect(move().options.map((item: { value: string }) => item.value)).toEqual(['0', ids[0], ids[2]]);
    move().onSelect(ids[2]);
    await settle();
    expect(table().dataSource.map((item: { id: string }) => item.id)).toEqual([ids[0], ids[2]]);
    expect(table().dataSource[1].children[0].id).toBe(ids[1]);
    expect(button('详情').disabled).toBe(true);
    await click(root, '撤销');
    expect(table().dataSource.map((item: { id: string }) => item.id)).toEqual(ids);
    // 直接在第一行手柄上用快捷键，重建树后仍应聚焦移动的第一行。
    const handle = all(root).find(item => item.props['aria-label'] === '移动目录0')!;
    for (const listener of handle.props.onKeydown) {
      listener({ key: 'ArrowDown', altKey: true, preventDefault: vi.fn(), stopPropagation: vi.fn() });
    }
    await settle();
    expect(table().dataSource.map((item: { id: string }) => item.id)).toEqual([ids[1], ids[0], ids[2]]);
    expect(move().options.map((item: { value: string }) => item.value)).toEqual(['0', ids[1], ids[2]]);
  });
});
