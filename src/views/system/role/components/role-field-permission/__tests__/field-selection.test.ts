/*
 * 字段权限选择控件、角色字段配置页与角色设置按权加载单元测试
 *
 * @author lzl
 * @date 2026-12-21
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { message } from 'ant-design-vue';
import PermissionTableStub from '/@/views/system/__tests__/permission-table-stub';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as VueRuntime from 'vue';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import { permissionApi } from '/@/api/system/permission-api';
import type { FieldPermissionCatalogGroup, RoleFieldPermissionVO } from '/@/api/system/permission-model';
import { roleApi } from '/@/api/system/role-api';
import { roleMenuApi } from '/@/api/system/role-menu-api';
import { errorReporter } from '/@/lib/error-reporter';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { Id } from '/@/types/id';
import type { FieldPermission } from '/@/types/user';
import RoleList from '../../role-list/index.vue';
import RoleSetting from '../../role-setting/index.vue';
import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
import FieldSelection from '../field-selection.vue';
import RoleFieldPermission from '../index.vue';

const permApiMocks = vi.hoisted(() => ({
  queryRoleFields: vi.fn(),
  updateRoleFields: vi.fn(),
  queryDirect: vi.fn(),
  updateDirect: vi.fn(),
}));
const roleApiMocks = vi.hoisted(() => ({
  queryAll: vi.fn(),
  queryScopes: vi.fn(),
  queryRoleScope: vi.fn(),
  queryUserPage: vi.fn(),
}));
const roleMenuApiMocks = vi.hoisted(() => ({
  querySelected: vi.fn(),
}));
const userState = vi.hoisted(() => ({
  token: 'token-1',
  permissions: new Set<string>(['system:role:query', 'system:role:field:update']),
}));
const sessionMocks = vi.hoisted(() => {
  const generation = 0;
  return {
    captureSession: vi.fn((token = '') => ({ token, generation, loginStamp: 's1' })),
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

vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: { render: () => null } }));
vi.mock('/@/api/system/permission-api', () => ({ permissionApi: permApiMocks }));
vi.mock('/@/api/system/role-api', () => ({ roleApi: roleApiMocks }));
vi.mock('/@/api/system/role-menu-api', () => ({ roleMenuApi: roleMenuApiMocks }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    getToken: userState.token,
    hasPermission: (perm: string) => userState.permissions.has(perm),
  }),
}));
vi.mock('/@/lib/axios', () => ({
  getRequest: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  deleteRequest: vi.fn(),
}));
vi.mock('/@/lib/session-response', () => sessionMocks);
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/framework/record-panel/index.vue', () => import('/@/views/system/__tests__/record-panel-stub'));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) }, message: { warning: vi.fn(), success: vi.fn(), error: vi.fn() } }));
vi.mock('/@/views/system/role/components/role-form-modal/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      inheritAttrs: false,
      setup:
        (_props, { attrs }) =>
        () =>
          createH('role-form-modal', attrs),
    }),
  };
});

const catalogGroups: FieldPermissionCatalogGroup[] = [
  {
    resourceCode: 'systemUser',
    resourceName: '用户管理',
    fields: [
      { fieldCode: 'phone', fieldName: '手机号', editable: true },
      { fieldCode: 'remark', fieldName: '备注', editable: true },
      { fieldCode: 'createTime', fieldName: '创建时间', editable: false },
    ],
  },
];

function makeRoleFieldVo(roleId: Id, phoneView = false, phoneEdit = false): RoleFieldPermissionVO {
  return {
    roleId,
    fieldGroups: [
      {
        resourceCode: 'systemUser',
        resourceName: '用户管理',
        fields: [
          { fieldCode: 'phone', fieldName: '手机号', editable: true, canView: phoneView, canEdit: phoneEdit },
          { fieldCode: 'remark', fieldName: '备注', editable: true, canView: false, canEdit: false },
          { fieldCode: 'createTime', fieldName: '创建时间', editable: false, canView: false, canEdit: false },
        ],
      },
    ],
  };
}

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

ensureClientRender(RoleList as Record<string, any>, '../../role-list/index.vue');
ensureClientRender(RoleSetting as Record<string, any>, '../../role-setting/index.vue');
ensureClientRender(RecordPreview as Record<string, any>, '../../../../../../components/framework/record-list/record-preview.vue');
ensureClientRender(FieldSelection as Record<string, any>, '../field-selection.vue');
ensureClientRender(RoleFieldPermission as Record<string, any>, '../index.vue');

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
  vi.clearAllMocks();
  userState.token = 'token-1';
  userState.permissions = new Set(['system:role:query', 'system:role:field:update']);
});

function mountFieldSelection(initial: FieldPermission[] = [], readonly = false) {
  const model = ref<FieldPermission[]>([...initial]);
  const selectionRef = ref<InstanceType<typeof FieldSelection>>();
  const root = node('root');
  const app = renderer.createApp(
    defineComponent({
      setup() {
        return () =>
          h(FieldSelection, {
            ref: selectionRef,
            groups: catalogGroups,
            modelValue: model.value,
            readonly,
            'onUpdate:modelValue': (val: FieldPermission[]) => {
              model.value = val;
            },
          });
      },
    })
  );
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of ['a-checkbox', 'a-tag', 'a-empty']) {
    app.component(name, container(name));
  }
  app.component('a-table', PermissionTableStub);
  app.mount(root);
  cleanups.push(() => app.unmount());
  return {
    root,
    model,
    selectionRef,
    findBox: (fieldCode: string, action: 'view' | 'edit') =>
      all(root).find(
        (item) =>
          item.type === 'a-checkbox' &&
          item.props['data-field'] === fieldCode &&
          item.props['data-action'] === action
      ),
  };
}

async function mountRoleFieldPage(roleIdRef = ref<Id | null>('10')) {
  const root = node('root');
  const app = renderer.createApp(RoleFieldPermission);
  app.provide(ssrContextKey, { modules: new Set() });
  app.provide('selectRoleId', roleIdRef);
  app.directive('privilege', () => {});
  for (const name of ['a-space', 'a-button', 'a-alert', 'a-spin', 'a-checkbox', 'a-tag', 'a-empty']) {
    app.component(name, container(name));
  }
  app.component('a-table', PermissionTableStub);
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  return {
    root,
    roleIdRef,
    toggle: async (fieldCode: string, action: 'view' | 'edit', checked: boolean) => {
      const box = all(root).find(
        (item) =>
          item.type === 'a-checkbox' &&
          item.props['data-field'] === fieldCode &&
          item.props['data-action'] === action
      );
      expect(box, `应找到字段复选框 ${fieldCode}.${action}`).toBeDefined();
      box!.props.onChange({ target: { checked } });
      await settle();
    },
  };
}

describe('字段权限选择控件 FieldSelection', () => {
  it('勾修改自动勾查看，撤查看同时撤修改，单独撤修改保留查看，只改当前项', async () => {
    const view = mountFieldSelection([{ resourceCode: 'systemUser', fieldCode: 'remark', canView: true, canEdit: false }]);

    // 勾手机号修改 -> 自动勾查看，不影响 remark
    view.selectionRef.value!.changeField('systemUser', 'phone', false, true);
    await settle();
    expect(view.model.value).toEqual(
      expect.arrayContaining([
        { resourceCode: 'systemUser', fieldCode: 'remark', canView: true, canEdit: false },
        { resourceCode: 'systemUser', fieldCode: 'phone', canView: true, canEdit: true },
      ])
    );

    // 单独取消修改 -> 保留查看
    view.selectionRef.value!.changeField('systemUser', 'phone', true, false);
    await settle();
    expect(view.model.value).toEqual(
      expect.arrayContaining([{ resourceCode: 'systemUser', fieldCode: 'phone', canView: true, canEdit: false }])
    );

    // 重新勾修改后再撤查看 -> 同时撤修改
    view.selectionRef.value!.changeField('systemUser', 'phone', true, true);
    await settle();
    view.selectionRef.value!.changeField('systemUser', 'phone', false, true);
    await settle();
    expect(view.model.value.find((item) => item.fieldCode === 'phone')).toBeUndefined();
    expect(view.model.value).toEqual([{ resourceCode: 'systemUser', fieldCode: 'remark', canView: true, canEdit: false }]);
  });

  it('只读业务字段禁止授予修改，只读控件不可操作', async () => {
    const view = mountFieldSelection();
    const createTimeEditBox = view.findBox('createTime', 'edit');
    expect(createTimeEditBox?.props.disabled).toBe(true);

    // 直接调用 changeField 尝试给只读字段授予修改，不应生效
    view.selectionRef.value!.changeField('systemUser', 'createTime', false, true);
    await settle();
    expect(view.model.value).toEqual([]);

    // 但允许授予查看
    view.selectionRef.value!.changeField('systemUser', 'createTime', true, true);
    await settle();
    expect(view.model.value).toEqual([
      { resourceCode: 'systemUser', fieldCode: 'createTime', canView: true, canEdit: false },
    ]);
  });
});

describe('角色字段权限页与角色设置按权加载', () => {
  it('只有字段写权限时，角色设置仅加载字段权限栏，不请求菜单、范围和成员接口', async () => {
    userState.permissions = new Set(['system:role:field:update']);
    permApiMocks.queryRoleFields.mockResolvedValue({ data: makeRoleFieldVo('10') });

    const root = node('root');
    const app = renderer.createApp(RoleSetting);
    app.provide(ssrContextKey, { modules: new Set() });
    app.provide('selectRoleId', ref<Id>('10'));
    app.directive('privilege', () => {});
    for (const name of [
      'a-card',
      'a-tabs',
      'a-tab-pane',
      'a-empty',
      'a-space',
      'a-button',
      'a-alert',
      'a-spin',
      'a-checkbox',
      'a-tag',
    ]) {
      app.component(name, container(name));
    }
    app.component('a-table', PermissionTableStub);
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();

    const tabPanes = all(root).filter((item) => item.type === 'a-tab-pane');
    expect(tabPanes.map((p) => p.props.tab)).toEqual(['字段权限']);
    expect(permissionApi.queryRoleFields).toHaveBeenCalledWith('10');
    expect(roleMenuApi.querySelected).not.toHaveBeenCalled();
    expect(roleApi.queryScopes).not.toHaveBeenCalled();
    expect(roleApi.queryUserPage).not.toHaveBeenCalled();
  });

  it('按项提交 changes 且成功直接用响应更新配置，不额外重查', async () => {
    permApiMocks.queryRoleFields.mockResolvedValue({ data: makeRoleFieldVo('10', true, false) });
    permApiMocks.updateRoleFields.mockResolvedValue({ data: makeRoleFieldVo('10', true, true) });
    const view = await mountRoleFieldPage();

    await view.toggle('phone', 'edit', true);
    await click(view.root, '保存');

    expect(permissionApi.updateRoleFields).toHaveBeenCalledWith({
      roleId: '10',
      changes: [
        {
          resourceCode: 'systemUser',
          fieldCode: 'phone',
          before: { canView: true, canEdit: false },
          after: { canView: true, canEdit: true },
        },
      ],
    });
    // 成功直接采用响应结果更新，不重复调用 queryRoleFields
    expect(permissionApi.queryRoleFields).toHaveBeenCalledTimes(1);
    const saveBtn = all(view.root).find((item) => item.type === 'a-button' && content(item).trim() === '保存')!;
    expect(saveBtn.props.disabled).toBe(true);
  });

  it('交错切换角色不串用状态，并正确处理 30038、30039 与断网', async () => {
    let resolveStale!: (value: unknown) => void;
    permApiMocks.queryRoleFields
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStale = resolve;
          })
      )
      .mockResolvedValueOnce({ data: makeRoleFieldVo('20', false, false) });

    const roleIdRef = ref<Id | null>('10');
    const view = await mountRoleFieldPage(roleIdRef);
    roleIdRef.value = '20';
    await settle();

    resolveStale({ data: makeRoleFieldVo('10', true, true) });
    await settle();
    expect(
      all(view.root).find((item) => item.type === 'a-checkbox' && item.props['data-field'] === 'phone' && item.props['data-action'] === 'view')?.props.checked
    ).toBe(false);

    // 30038 冲突重载
    permApiMocks.queryRoleFields.mockResolvedValueOnce({ data: makeRoleFieldVo('20', true, false) });
    permApiMocks.updateRoleFields.mockRejectedValueOnce({ data: { code: 30038 } });
    await view.toggle('phone', 'view', true);
    await click(view.root, '保存');
    expect(message.warning).toHaveBeenCalledWith(expect.stringContaining('重新加载'));

    // 30039 清理失败上报并刷新，不重发 PUT
    permApiMocks.queryRoleFields.mockResolvedValueOnce({ data: makeRoleFieldVo('20', true, true) });
    permApiMocks.updateRoleFields.mockRejectedValueOnce({
      data: { code: 30039, data: { failedUserIds: ['u3'] } },
    });
    await view.toggle('phone', 'edit', true);
    const callsBefore = permApiMocks.updateRoleFields.mock.calls.length;
    await click(view.root, '保存');
    expect(permApiMocks.updateRoleFields).toHaveBeenCalledTimes(callsBefore + 1);
    expect(sessionMocks.reportSessionCleanupIncomplete).toHaveBeenCalledWith(
      ['u3'],
      expect.objectContaining({ mode: 'saved' })
    );

    // 断网提示结果未知
    permApiMocks.updateRoleFields.mockRejectedValueOnce(new Error('Network Error'));
    await view.toggle('remark', 'view', true);
    const callsBeforeNet = permApiMocks.updateRoleFields.mock.calls.length;
    await click(view.root, '保存');
    expect(permApiMocks.updateRoleFields).toHaveBeenCalledTimes(callsBeforeNet + 1);
    expect(message.warning).toHaveBeenCalledWith(
      expect.objectContaining({ content: '请求结果未知，请刷新核对后再操作' })
    );

    // 加载失败由 errorReporter 捕获且阻止保存
    permApiMocks.queryRoleFields.mockRejectedValueOnce(new Error('load failed'));
    roleIdRef.value = '30';
    await settle();
    expect(errorReporter.captureError).toHaveBeenCalled();
    const saveBtn = all(view.root).find((item) => item.type === 'a-button' && content(item).trim() === '保存')!;
    expect(saveBtn.props.disabled).toBe(true);
  });

  it('角色列表在仅字段写权限时允许加载，空列表清除原选择', async () => {
    userState.permissions = new Set(['system:role:field:update']);
    roleApiMocks.queryAll.mockResolvedValueOnce({
      data: [{ id: '10', roleName: '审核员', roleCode: 'AUDITOR' }],
    });
    const listRef = ref<InstanceType<typeof RoleList>>();
    const root = node('root');
    const app = renderer.createApp(
      defineComponent({
        setup() {
          return () => h(RoleList, { ref: listRef });
        },
      })
    );
    app.provide(ssrContextKey, { modules: new Set() });
    app.directive('privilege', () => {});
    for (const name of ['a-card', 'a-descriptions', 'a-descriptions-item', 'a-space', 'a-button', 'a-spin', 'a-empty', 'SearchOutlined', 'MoreOutlined', 'a-popover', 'a-modal', 'a-form', 'a-form-item', 'a-input', 'a-textarea']) {
      app.component(name, container(name));
    }
    app.component('a-table', PermissionTableStub);
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();

    expect(roleApi.queryAll).toHaveBeenCalledTimes(1);
    expect(listRef.value?.selectRoleId).toBe('10');

    // 重新刷新返回空列表时应清除原选择
    roleApiMocks.queryAll.mockResolvedValueOnce({ data: [] });
    const modalNode = all(root).find((item) => item.props.onRefresh);
    expect(modalNode).toBeDefined();
    await modalNode!.props.onRefresh();
    await settle();
    expect(listRef.value?.selectRoleId).toBeNull();
  });
});
