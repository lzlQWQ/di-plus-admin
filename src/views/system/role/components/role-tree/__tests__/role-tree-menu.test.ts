/*
 * 角色功能权限树与配置容器单元测试
 *
 * @author lzl
 * @date 2026-12-21
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { createPinia } from 'pinia';
import { message } from 'ant-design-vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as VueRuntime from 'vue';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import type { PermissionMenuNode } from '/@/api/system/permission-model';
import { roleMenuApi } from '/@/api/system/role-menu-api';
import { errorReporter } from '/@/lib/error-reporter';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { Id } from '/@/types/id';
import type { MenuPosition } from '../../../permission-position';
import SearchMenu from '../search-menu.vue';
import SearchCheckbox from '../search-checkbox.vue';
import RoleTree from '../index.vue';
import RoleTreeCheckbox from '../role-tree-checkbox.vue';
import RoleTreeMenu from '../role-tree-menu.vue';
import RoleTreePoint from '../role-tree-point.vue';

const menuMocks = vi.hoisted(() => ({
  querySelected: vi.fn(),
  update: vi.fn(),
}));
const permissionState = vi.hoisted(() => ({
  token: 'token-1',
  permissions: new Set<string>(['system:role:query', 'system:role:menu:update']),
}));
const sessionMocks = vi.hoisted(() => {
  let generation = 0;
  return {
    advance: () => {
      generation += 1;
    },
    captureSession: vi.fn((token = '') => ({ token, generation })),
    isCurrentSession: vi.fn((snapshot: { token: string; generation: number }, token = '') => {
      return snapshot.token === token && snapshot.generation === generation;
    }),
    readSaveFailure: vi.fn((error: unknown) => {
      const data = (error as { data?: { code?: number; msg?: string; data?: { failedUserIds?: Id[] } } })?.data;
      return {
        code: data?.code,
        msg: data?.msg,
        failedUserIds: data?.data?.failedUserIds || [],
      };
    }),
    reportSessionCleanupIncomplete: vi.fn(),
  };
});

vi.mock('/@/api/system/role-menu-api', () => ({ roleMenuApi: menuMocks }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    getToken: permissionState.token,
    hasPermission: (perm: string) => permissionState.permissions.has(perm),
  }),
}));
vi.mock('/@/components/framework/enum-select/index.vue', async () => {
  const { h } = await import('vue');
  return { default: { inheritAttrs: false, setup: () => () => h('enum-select') } };
});
vi.mock('/@/lib/axios', () => ({
  getRequest: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  deleteRequest: vi.fn(),
}));
vi.mock('/@/lib/session-response', () => sessionMocks);
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({
  Modal: { confirm: ({ onOk }: { onOk: () => void }) => onOk() },
  message: { warning: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

const sampleTree: PermissionMenuNode[] = [
  {
    id: '1',
    parentId: '0',
    menuName: '系统管理',
    menuType: 1,
    children: [
      { id: '2', parentId: '1', menuName: '系统概览查询', menuType: 3, contextMenuId: '10' },
      {
        id: '10',
        parentId: '1',
        menuName: '关联页面',
        menuType: 2,
      },
      {
        id: '3',
        parentId: '1',
        menuName: '人员管理',
        menuType: 2,
        children: [
          { id: '4', parentId: '3', menuName: '人员查询', menuType: 3, contextMenuId: '10' },
          { id: '8', parentId: '3', menuName: '人员编辑', menuType: 3, contextMenuId: '3' },
        ],
      },
      {
        id: '5',
        parentId: '1',
        menuName: '角色目录',
        menuType: 1,
        children: [
          {
            id: '6',
            parentId: '5',
            menuName: '角色管理',
            menuType: 2,
            children: [{ id: '7', parentId: '6', menuName: '角色授权', menuType: 3 }],
          },
        ],
      },
    ],
  },
];

const testDir = dirname(fileURLToPath(import.meta.url));
function ensureClientRender(component: Record<string, any>, relativeVuePath: string) {
  if (!component.render && component.ssrRender) {
    const filename = resolve(testDir, relativeVuePath);
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: relativeVuePath });
    const compiled = compileTemplate({
      source: descriptor.template!.content,
      filename,
      id: relativeVuePath,
      ssr: false,
      compilerOptions: { mode: 'function', bindingMetadata: bindings },
    });
    component.render = new Function('Vue', compiled.code)(VueRuntime);
  }
  return component;
}

import PermissionActions from '../../permission-actions.vue';
ensureClientRender(PermissionActions as Record<string, any>,'../../permission-actions.vue');
ensureClientRender(SearchMenu as Record<string, any>, '../search-menu.vue');
ensureClientRender(SearchCheckbox as Record<string, any>, '../search-checkbox.vue');
ensureClientRender(RoleTree as Record<string, any>, '../index.vue');
ensureClientRender(RoleTreeCheckbox as Record<string, any>, '../role-tree-checkbox.vue');
ensureClientRender(RoleTreeMenu as Record<string, any>, '../role-tree-menu.vue');
ensureClientRender(RoleTreePoint as Record<string, any>, '../role-tree-point.vue');

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
  vi.clearAllMocks();
  permissionState.token = 'token-1';
  permissionState.permissions = new Set(['system:role:query', 'system:role:menu:update']);
});

function mountTreeMenu(initialSelected: Id[] = [], readonly = false) {
  const selected = ref<Id[]>([...initialSelected]);
  const root = node('root');
  const app = renderer.createApp(
    defineComponent({
      setup() {
        return () =>
          h(RoleTreeMenu, {
            tree: sampleTree,
            modelValue: selected.value,
            readonly,
            'onUpdate:modelValue': (val: Id[]) => {
              selected.value = val;
            },
          });
      },
    })
  );
  app.provide(ssrContextKey, { modules: new Set() });
  app.component('a-checkbox', container('a-checkbox'));
  app.mount(root);
  cleanups.push(() => app.unmount());
  return {
    root,
    selected,
    checkboxes: () => all(root).filter((item) => item.type === 'a-checkbox'),
    toggle: async (id: Id) => {
      if (!all(root).some(item => item.type === 'a-checkbox' && item.props.value === id) && all(root).some(item => content(item).trim() === '展开功能')) {
        await click(root, '展开功能');
      }
      const box = all(root).find((item) => item.type === 'a-checkbox' && item.props.value === id);
      expect(box, `应找到菜单复选框 ${id}`).toBeDefined();
      box!.props.onChange();
      await settle();
    },
  };
}

async function mountRoleTree(roleIdRef = ref<Id | null>('100'), position?: MenuPosition) {
  const root = node('root');
  const app = renderer.createApp(RoleTree, { position });
  app.use(createPinia());
  for (const name of ['a-input', 'a-select', 'a-pagination', 'a-radio-group', 'a-radio-button', 'SearchOutlined']) {
    app.component(name, container(name));
  }
  app.provide(ssrContextKey, { modules: new Set() });
  app.provide('selectRoleId', roleIdRef);
  app.directive('privilege', () => {});
  for (const name of ['a-space', 'a-button', 'a-alert', 'a-spin', 'a-checkbox', 'a-empty', 'a-tag']) {
    app.component(name, container(name));
  }
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  return {
    root,
    roleIdRef,
    toggle: async (id: Id) => {
      if (!all(root).some(item => item.type === 'a-checkbox' && item.props.value === id) && all(root).some(item => content(item).trim() === '展开功能')) {
        await click(root, '展开功能');
      }
      const box = all(root).find((item) => item.type === 'a-checkbox' && item.props.value === id);
      expect(box, `应找到菜单复选框 ${id}`).toBeDefined();
      box!.props.onChange();
      await settle();
    },
  };
}

describe('角色功能权限树与单选不联动', () => {
  it('同层操作、关联页面与下级子节点全部可见，目录仅导航不渲染复选框', () => {
    const view = mountTreeMenu(['1', '999']);
    const text = content(view.root);
    for (const name of [
      '系统管理',
      '系统概览查询',
      '关联页面',
      '人员管理',
      '人员查询',
      '人员编辑',
      '角色目录',
      '角色管理',
      '角色授权',
    ]) {
      expect(text).toContain(name);
    }
    const checkboxValues = view.checkboxes().map((item) => item.props.value).sort();
    expect(checkboxValues).toEqual(['10', '2', '3', '4', '6', '7', '8']);
    expect(checkboxValues).not.toContain('1');
    expect(checkboxValues).not.toContain('5');
  });

  it('单选不联动父子、同级或 contextMenuId，且原样保留历史目录和暂不可选历史项', async () => {
    const view = mountTreeMenu(['1', '999', '3', '4']);
    // 勾选带 contextMenuId='10' 的操作 '4' 不应已勾选关联页面 '10'；再勾选 '8' 仅增加 '8'
    await view.toggle('8');
    expect(view.selected.value).toEqual(expect.arrayContaining(['1', '999', '3', '4', '8']));
    expect(view.selected.value).not.toContain('10');

    // 取消页面 '3' 不清除下级操作 '4' 与 '8'，也不抹掉历史目录 '1' 和历史项 '999'
    await view.toggle('3');
    expect(view.selected.value).not.toContain('3');
    expect(view.selected.value).toEqual(expect.arrayContaining(['1', '999', '4', '8']));

    // 勾选页面 '6' 不联动勾选其下操作 '7' 或上级目录 '5'
    await view.toggle('6');
    expect(view.selected.value).toContain('6');
    expect(view.selected.value).not.toContain('5');
    expect(view.selected.value).not.toContain('7');
  });

  it('只读模式禁用所有复选框且点击不修改选中值', async () => {
    const view = mountTreeMenu(['3'], true);
    expect(view.checkboxes().every((item) => item.props.disabled === true)).toBe(true);
    await view.toggle('4');
    expect(view.selected.value).toEqual(['3']);
  });
});

describe('角色功能权限保存、竞态与异常处理', () => {
  it('换权后按最新菜单和授权定位，保存回读不跳回第一页，不保留勾选草稿', async () => {
    const menuTreeList = Array.from({ length: 12 }, (_, index) => ({
      id: String(index + 1), parentId: null, menuName: '工序' + (index + 1), menuType: 2,
    }));
    menuMocks.querySelected
      .mockResolvedValueOnce({ data: { roleId: '100', menuTreeList, selectedMenuId: ['11'] } })
      .mockResolvedValueOnce({ data: { roleId: '100', menuTreeList, selectedMenuId: ['12'] } });
    menuMocks.update.mockResolvedValueOnce({ code: 0 });
    const view = await mountRoleTree(ref('100'), {
      modules: ['999'], words: [{ id: '11', start: 0, length: 2 }], state: 'all', showCode: false, expand: false,
      disclosures: [], size: 5, page: 2, row: { key: '11', top: 0 }, scroll: 0,
    });
    const input = () => all(view.root).find(item => item.type === 'a-input')!;
    const pager = () => all(view.root).find(item => item.type === 'a-pagination')!;
    const box = (id: Id) => all(view.root).find(item => item.type === 'a-checkbox' && item.props.value === id)!;
    expect(input().props.value).toBe('工序');
    expect(pager().props.current).toBe(3);
    expect(box('11').props.checked).toBe(true);
    await view.toggle('12');
    await click(view.root, '保存');
    await settle();
    expect(roleMenuApi.update).toHaveBeenCalledOnce();
    expect(pager().props.current).toBe(3);
    expect(input().props.value).toBe('工序');
    expect(box('11').props.checked).toBe(false);
    expect(box('12').props.checked).toBe(true);
  });

  it.each([true, false])('功能权限写入后按同一角色回读，保存回调返回 %s', async (refreshed) => {
    const data = { roleId: '100', menuTreeList: sampleTree, selectedMenuId: ['3'] };
    menuMocks.querySelected.mockResolvedValueOnce({ data });
    menuMocks.update.mockResolvedValueOnce({ code: 0 });
    const view = await mountRoleTree();
    await click(view.root, '清空全部功能');
    const button = () => all(view.root).find((item) => item.type === 'a-button' && content(item).trim() === '保存');
    const save = button()!.props.onClick;
    expect(button()!.props.disabled).not.toBe(true);
    if (refreshed) menuMocks.querySelected.mockResolvedValueOnce({ data: { ...data, selectedMenuId: [] } });
    else menuMocks.querySelected.mockRejectedValueOnce(new Error('功能回读失败'));
    expect(await save()).toBe(refreshed);
    await settle();
    if (refreshed) {
      expect(message.success).toHaveBeenCalledWith('功能权限已保存');
      expect(message.warning).not.toHaveBeenCalled();
      expect(button()!.props.disabled).toBe(true);
    } else {
      expect(message.warning).toHaveBeenCalledWith('功能权限已保存，未能读取最新配置，请刷新后核对');
      expect(message.success).not.toHaveBeenCalled();
      expect(button()).toBeUndefined();
      await save();
    }
    expect(roleMenuApi.update).toHaveBeenCalledExactlyOnceWith({ roleId: '100', beforeMenuIdList: ['3'], menuIdList: [] });
    expect(menuMocks.querySelected.mock.calls).toEqual([['100'], ['100']]);
    expect(menuMocks.update.mock.invocationCallOrder[0]).toBeLessThan(menuMocks.querySelected.mock.invocationCallOrder[1]);
  });

  it('仅查询权只读查看无保存按钮；有写权限时整栏替换传打开原值，清空整栏仍传两组数组', async () => {
    permissionState.permissions = new Set(['system:role:query']);
    menuMocks.querySelected.mockResolvedValue({
      data: { roleId: '100', menuTreeList: sampleTree, selectedMenuId: ['1', '3', '4'] },
    });
    const readonlyView = await mountRoleTree();
    expect(all(readonlyView.root).some((item) => item.type === 'a-button' && content(item).trim() === '保存')).toBe(
      false
    );
    expect(all(readonlyView.root).filter((item) => item.type === 'a-checkbox').every((b) => b.props.disabled)).toBe(
      true
    );

    // 切换为可编辑权限
    permissionState.permissions = new Set(['system:role:menu:update']);
    menuMocks.querySelected.mockResolvedValue({
      data: { roleId: '100', menuTreeList: sampleTree, selectedMenuId: ['1', '3', '4'] },
    });
    menuMocks.update.mockResolvedValue({ code: 0, ok: true, data: null });
    const editView = await mountRoleTree();

    await click(editView.root, '清空全部功能');
    await click(editView.root, '保存');

    expect(roleMenuApi.update).toHaveBeenCalledTimes(1);
    expect(roleMenuApi.update).toHaveBeenCalledWith({
      roleId: '100',
      beforeMenuIdList: ['1', '3', '4'],
      menuIdList: [],
    });
  });

  it('交错返回两个角色结果时忽略迟到旧响应，加载失败禁止保存', async () => {
    let resolveFirst!: (val: unknown) => void;
    menuMocks.querySelected
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          })
      )
      .mockResolvedValueOnce({
        data: { roleId: '200', menuTreeList: sampleTree, selectedMenuId: ['6'] },
      });

    const roleIdRef = ref<Id | null>('100');
    const view = await mountRoleTree(roleIdRef);
    roleIdRef.value = '200';
    await settle();

    // 迟到的角色 100 响应不污染角色 200
    resolveFirst({ data: { roleId: '100', menuTreeList: sampleTree, selectedMenuId: ['3', '4'] } });
    await settle();

    const box6 = all(view.root).find((item) => item.type === 'a-checkbox' && item.props.value === '6');
    const box3 = all(view.root).find((item) => item.type === 'a-checkbox' && item.props.value === '3');
    // 仅保存页面本身，子功能 7 未选中时必须为半选。
    expect(box6?.props.indeterminate).toBe(true);
    expect(box6?.props.checked).toBe(false);
    expect(box3?.props.checked).toBe(false);

    // 加载失败时禁用保存按钮
    menuMocks.querySelected.mockRejectedValueOnce(new Error('load failed'));
    roleIdRef.value = '300';
    await settle();
    const saveBtn = all(view.root).find((item) => item.type === 'a-button' && content(item).trim() === '保存');
    expect(saveBtn).toBeUndefined();
    expect(all(view.root).some((item) => item.type === 'a-checkbox')).toBe(false);
    expect(errorReporter.captureError).toHaveBeenCalled();
  });

  it('连点仅发一次请求，分别正确处理 30038 冲突重载、30039 清理失败与断网结果未知', async () => {
    menuMocks.querySelected.mockResolvedValue({
      data: { roleId: '100', menuTreeList: sampleTree, selectedMenuId: ['3'] },
    });
    const view = await mountRoleTree();

    // 连点防重
    let resolveUpdate!: (val: unknown) => void;
    menuMocks.update.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUpdate = resolve;
        })
    );
    await view.toggle('4');
    const saveBtn = all(view.root).find((item) => item.type === 'a-button' && content(item).trim() === '保存')!;
    const p1 = saveBtn.props.onClick();
    const p2 = saveBtn.props.onClick();
    expect(roleMenuApi.update).toHaveBeenCalledTimes(1);
    resolveUpdate({ code: 0, ok: true, data: null });
    await Promise.all([p1, p2]);
    await settle();

    // 30038 冲突：停用旧表单并重载最新数据
    menuMocks.querySelected.mockResolvedValueOnce({
      data: { roleId: '100', menuTreeList: sampleTree, selectedMenuId: ['8'] },
    });
    menuMocks.update.mockRejectedValueOnce({ data: { code: 30038, msg: '权限原值已变更' } });
    await view.toggle('4');
    await click(view.root, '保存');
    expect(message.warning).toHaveBeenCalledWith(expect.stringContaining('重新加载'));
    expect(all(view.root).find((item) => item.type === 'a-checkbox' && item.props.value === '8')?.props.checked).toBe(
      true
    );

    // 30039 已保存但清理失败：上报失败账号、按已保存刷新、不重发原 PUT
    menuMocks.querySelected.mockResolvedValueOnce({
      data: { roleId: '100', menuTreeList: sampleTree, selectedMenuId: ['8', '4'] },
    });
    menuMocks.update.mockRejectedValueOnce({
      data: { code: 30039, data: { failedUserIds: ['u1', 'u2'] } },
    });
    await view.toggle('4');
    const callsBefore30039 = menuMocks.update.mock.calls.length;
    await click(view.root, '保存');
    expect(menuMocks.update).toHaveBeenCalledTimes(callsBefore30039 + 1);
    expect(sessionMocks.reportSessionCleanupIncomplete).toHaveBeenCalledWith(
      ['u1', 'u2'],
      expect.objectContaining({ mode: 'saved' })
    );

    // 断网（无 code）：提示结果未知且不重发
    menuMocks.update.mockRejectedValueOnce(new Error('Network Error'));
    await view.toggle('6');
    const callsBeforeNet = menuMocks.update.mock.calls.length;
    await click(view.root, '保存');
    expect(menuMocks.update).toHaveBeenCalledTimes(callsBeforeNet + 1);
    expect(message.warning).toHaveBeenCalledWith(
      expect.objectContaining({ content: '请求结果未知，请刷新核对后再操作' })
    );
  });
});
