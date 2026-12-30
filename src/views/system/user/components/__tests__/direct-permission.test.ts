/*
 * 用户个人授权弹窗与用户管理父页联动单元测试
 *
 * @author lzl
 * @date 2026-12-21
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { message } from 'ant-design-vue';
import PermissionReview from '/@/views/system/role/components/permission-review.vue';
import PermissionTableStub from '/@/views/system/__tests__/permission-table-stub';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as VueRuntime from 'vue';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import { departmentApi } from '/@/api/system/department-api';
import { permissionApi } from '/@/api/system/permission-api';
import type { UserDirectPermissionResult, UserDirectPermissionVO } from '/@/api/system/permission-model';
import { roleApi } from '/@/api/system/role-api';
import { errorReporter } from '/@/lib/error-reporter';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { Id } from '/@/types/id';
import EnumSelect from '/@/components/framework/enum-select/index.vue';
import ScopeEditor from '/@/views/system/role/components/role-data-scope/scope-editor.vue';
import ScopeSelection from '/@/views/system/role/components/role-data-scope/scope-selection.vue';
import FieldSelection from '/@/views/system/role/components/role-field-permission/field-selection.vue';
import RoleTreeCheckbox from '/@/views/system/role/components/role-tree/role-tree-checkbox.vue';
import RoleTreeMenu from '/@/views/system/role/components/role-tree/role-tree-menu.vue';
import RoleTreePoint from '/@/views/system/role/components/role-tree/role-tree-point.vue';
import UserPage from '../../index.vue';
import DirectPermissionModal from '../direct-permission-modal/index.vue';

const warehouseMocks = vi.hoisted(() => ({ queryTree: vi.fn() }));
vi.mock('/@/api/business/basic/warehouse/warehouse-api', () => ({ warehouseApi: warehouseMocks }));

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
}));
const deptApiMocks = vi.hoisted(() => ({
  queryTree: vi.fn(),
  queryTreeOptions: vi.fn(),
}));
const userState = vi.hoisted(() => ({
  token: 'token-admin',
  // 仅具备用户列表查询与个人授权权限，没有角色与部门管理查询权
  permissions: new Set<string>(['system:user:query', 'system:user:permission:update']),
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

vi.mock('/@/api/system/permission-api', () => ({ permissionApi: permApiMocks }));
vi.mock('/@/api/system/role-api', () => ({ roleApi: roleApiMocks }));
vi.mock('/@/api/system/department-api', () => ({ departmentApi: deptApiMocks }));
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
  Modal: { confirm: ({ onOk }: { onOk: () => void }) => onOk() }, theme: { useToken: () => ({ token: { value: {} } }) }, message: { warning: vi.fn(), success: vi.fn(), error: vi.fn() } }));
vi.mock('/@/components/system/department-tree-select/index.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      inheritAttrs: false,
      setup:
        (_props, { attrs }) =>
        () =>
          h('department-tree-select', attrs),
    }),
  };
});
vi.mock('/@/views/system/user/components/user-list/index.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      emits: ['openDirectPermissions'],
      setup(_props, { emit }) {
        return () =>
          h(
            'button',
            {
              onClick: () => emit('openDirectPermissions', 'u-100'),
            },
            '触发个人授权'
          );
      },
    }),
  };
});

function buildDirectVo(userId: Id, overrides: Partial<UserDirectPermissionVO> = {}): UserDirectPermissionVO {
  return {
    userId,
    menuTreeList: [
      {
        id: '1',
        parentId: '0',
        menuName: '系统管理',
        menuType: 1,
        children: [
          {
            id: '4',
            parentId: '1',
            menuName: '用户管理',
            menuType: 2,
            children: [
              { id: '101', parentId: '4', menuName: '用户查询', menuType: 3, contextMenuId: '4' },
              { id: '102', parentId: '4', menuName: '用户编辑', menuType: 3, contextMenuId: '4' },
            ],
          },
        ],
      },
    ],
    dataScopeList: [
      {
        dataScopeType: 1,
        dataScopeTypeName: '用户管理',
        dataScopeTypeDesc: '员工数据范围',
        viewTypeList: [
          { viewType: 0, viewTypeName: '仅本人' },
          { viewType: 1, viewTypeName: '本部门' },
          { viewType: 2, viewTypeName: '本部门及以下' },
          { viewType: 3, viewTypeName: '指定部门' },
          { viewType: 10, viewTypeName: '全部' },
        ],
      },
    ],
    fieldGroups: [
      {
        resourceCode: 'systemUser',
        resourceName: '用户管理',
        fields: [
          { fieldCode: 'phone', fieldName: '手机号', editable: true },
          { fieldCode: 'createTime', fieldName: '创建时间', editable: false },
        ],
      },
    ],
    directPermissions: {
      menuIdList: ['101'],
      dataScopeItemList: [{ dataScopeType: 1, viewType: 3, departmentIds: ['d2', 'd1'] }],
      fieldPermissions: [{ resourceCode: 'systemUser', fieldCode: 'phone', canView: true, canEdit: false }],
    },
    // 角色与个人重复授予 '101' 与 'phone'，有效集合中合并去重只出现一次，且范围同时包含仅本人与指定部门
    effectivePermissions: {
      menuIdList: ['4', '101', '101'],
      dataScopeItemList: [
        { dataScopeType: 1, viewType: 0, departmentIds: [] },
        { dataScopeType: 1, viewType: 3, departmentIds: ['d1', 'd2'] },
      ],
      fieldPermissions: [
        { resourceCode: 'systemUser', fieldCode: 'phone', canView: true, canEdit: false },
        { resourceCode: 'systemUser', fieldCode: 'phone', canView: true, canEdit: false },
      ],
    },
    ...overrides,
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

ensureClientRender(UserPage as Record<string, any>, '../../index.vue');
ensureClientRender(DirectPermissionModal as Record<string, any>, '../direct-permission-modal/index.vue');
ensureClientRender(RoleTreeCheckbox as Record<string, any>, '../../../role/components/role-tree/role-tree-checkbox.vue');
ensureClientRender(RoleTreeMenu as Record<string, any>, '../../../role/components/role-tree/role-tree-menu.vue');
ensureClientRender(RoleTreePoint as Record<string, any>, '../../../role/components/role-tree/role-tree-point.vue');
ensureClientRender(EnumSelect as Record<string, any>, '../../../../../components/framework/enum-select/index.vue');
ensureClientRender(ScopeEditor as Record<string, any>, '../../../role/components/role-data-scope/scope-editor.vue');
ensureClientRender(ScopeSelection as Record<string, any>, '../../../role/components/role-data-scope/scope-selection.vue');
ensureClientRender(
  FieldSelection as Record<string, any>,
  '../../../role/components/role-field-permission/field-selection.vue'
);

ensureClientRender(PermissionReview as Record<string, any>, '../../../role/components/permission-review.vue');

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
  vi.clearAllMocks();
  userState.token = 'token-admin';
  userState.permissions = new Set(['system:user:query', 'system:user:permission:update']);
});

function mountModal() {
  const modalRef = ref<InstanceType<typeof DirectPermissionModal>>();
  const root = node('root');
  const app = renderer.createApp(
    defineComponent({
      setup() {
        return () => h(DirectPermissionModal, { ref: modalRef });
      },
    })
  );
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of [
    'a-modal',
    'a-alert',
    'a-button',
    'a-spin',
    'a-row',
    'a-col',
    'a-tabs',
    'a-tab-pane',
    'a-checkbox',
    'a-radio-group',
    'a-radio-button',
    'a-radio',
    'a-tag',
    'a-space',
    'a-empty',
    'a-input',
    'a-pagination',
    'a-select',
    'a-select-option',
    'SearchOutlined',
  ]) {
    app.component(name, container(name));
  }
  app.component('a-table', PermissionTableStub);
  app.mount(root);
  cleanups.push(() => app.unmount());
  return {
    root,
    modalRef,
    directPanel: () => all(root).find((item) => item.props.class?.includes('direct-permission-panel'))!,
    effectivePanel: () => all(root).find((item) => item.props.class?.includes('effective-permission-panel'))!,
  };
}

describe('用户管理父页与个人授权弹窗', () => {
  it('父页监听 openDirectPermissions 并打开弹窗，不调用角色和部门管理查询接口', async () => {
    permApiMocks.queryDirect.mockResolvedValue({ data: buildDirectVo('u-100') });

    const root = node('root');
    const app = renderer.createApp(UserPage);
    app.provide(ssrContextKey, { modules: new Set() });
    for (const name of [
      'a-modal',
      'a-alert',
      'a-button',
      'a-spin',
      'a-row',
      'a-col',
      'a-tabs',
      'a-tab-pane',
      'a-checkbox',
      'a-radio-group',
      'a-radio-button',
      'a-radio',
      'a-tag',
      'a-space',
      'a-empty',
      'a-input',
      'a-pagination',
    'a-select',
    'a-select-option',
    'SearchOutlined',
    ]) {
      app.component(name, container(name));
    }
    app.component('a-table', PermissionTableStub);
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();

    await click(root, '触发个人授权');
    expect(permissionApi.queryDirect).toHaveBeenCalledWith('u-100');
    expect(roleApi.queryAll).not.toHaveBeenCalled();
    expect(roleApi.queryScopes).not.toHaveBeenCalled();
    expect(departmentApi.queryTree).not.toHaveBeenCalled();

    const modalNode = all(root).find((item) => item.type === 'record-panel')!;
    expect(modalNode.props.open).toBe(true);
    expect(modalNode.props.title).toBe('个人授权');
    expect(modalNode.props.width).toBeUndefined();
    expect(modalNode.props.dirty).toBe(false);
    expect(modalNode.props.busy).toBe(false);

    // 底部按钮左对齐，取消在前、保存在后
    const footer = all(root).find((item) => item.props.class === 'modal-footer-left')!;
    const footerButtons = all(footer).filter((item) => item.type === 'a-button').map((b) => content(b).trim());
    expect(footerButtons).toEqual(['取消', '保存']);

    // 指定部门树统一使用 source="options"
    const deptSelects = all(root).filter((item) => item.type === 'department-tree-select');
    expect(deptSelects.length).toBeGreaterThanOrEqual(2);
    expect(deptSelects.every((item) => item.props.source === 'options')).toBe(true);
  });

  it('个人批量操作保留路径、未匹配和历史授权，核对变更后可撤销', async () => {
    const vo = buildDirectVo('u-100');
    vo.directPermissions.menuIdList = ['101', '999'];
    permApiMocks.queryDirect.mockResolvedValue({ data: vo });
    const view = mountModal();
    await view.modalRef.value!.showModal('u-100');
    await settle();
    const panel = view.directPanel();
    all(panel).find(item => item.type === 'a-input')!.props['onUpdate:value']('用户管理 编辑');
    await settle();
    expect(all(panel).find(item => item.props.value === '4')?.props.disabled).toBe(true);
    const selectAll = all(panel).find(item => item.type === 'a-checkbox' && content(item).includes('全选匹配项'))!;
    selectAll.props.onChange();
    await settle();
    await click(view.root, '核对变更（1）');
    const rows = all(view.root).find(item => item.props.rows?.[0]?.dimension === '功能')?.props.rows;
    expect(rows).toMatchObject([{ label: expect.stringContaining('用户编辑'), before: '未授权', after: '已授权' }]);
    await click(view.root, '个人授权');
    await click(panel, '撤销上一步');
    expect(all(view.root).find(item => item.type === 'record-panel')?.props.dirty).toBe(false);
    expect(permApiMocks.updateDirect).not.toHaveBeenCalled();
  });

  it('个人范围批量设置与撤销不影响有效权限集合', async () => {
    permApiMocks.queryDirect.mockResolvedValue({ data: buildDirectVo('u-100') });
    const view = mountModal();
    await view.modalRef.value!.showModal('u-100');
    await settle();
    const panel = view.directPanel();
    await click(panel, '批量设置');
    const target = all(panel).find(item => item.props.placeholder === '批量设置范围')!;
    target.props.onChange(1);
    await settle();
    await click(panel, '应用到 1 项');
    expect(all(panel).find(item => item.props['data-scope-choice'] != null)!.props.value).toBe(1);
    expect(content(view.effectivePanel())).toContain('指定部门');
    const scopePane = all(panel).find(item => item.type === 'a-tab-pane' && item.props.tab === '数据范围')!;
    await click(scopePane, '撤销上一步');
    expect(all(panel).find(item => item.props['data-scope-choice'] != null)!.props.value).toBe(3);
  });

  it('有效集合去重只显示一次并支持同时列出本人与部门；撤完个人权限后提交不带有效集合且保留角色授予', async () => {
    permApiMocks.queryDirect.mockResolvedValue({ data: buildDirectVo('u-100') });
    const afterSave: UserDirectPermissionResult = {
      userId: 'u-100',
      directPermissions: {
        menuIdList: [],
        dataScopeItemList: [],
        fieldPermissions: [],
      },
      effectivePermissions: {
        menuIdList: ['4', '101'],
        dataScopeItemList: [{ dataScopeType: 1, viewType: 0, departmentIds: [] }],
        fieldPermissions: [{ resourceCode: 'systemUser', fieldCode: 'phone', canView: true, canEdit: false }],
      },
    };
    permApiMocks.updateDirect.mockResolvedValue({ data: afterSave });

    const view = mountModal();
    await view.modalRef.value!.showModal('u-100');
    await settle();

    // 有效权限集合：角色和个人重复授予的菜单 '101' 与手机号字段只出现一次，且只读；范围同时列出仅本人与指定部门
    const effective = view.effectivePanel();
    const effectiveMenu101 = all(effective).filter((item) => item.type === 'a-checkbox' && item.props.value === '101');
    expect(effectiveMenu101).toHaveLength(1);
    expect(effectiveMenu101[0].props.checked).toBe(true);
    expect(effectiveMenu101[0].props.disabled).toBe(true);
    const effectiveScopeTags = all(effective)
      .filter((item) => item.type === 'a-tag')
      .map((item) => content(item).trim());
    expect(effectiveScopeTags).toEqual(expect.arrayContaining(['仅本人', '指定部门']));

    // 指定部门仅重排顺序不应算改动
    const direct = view.directPanel();
    const directDeptSelect = all(direct).find((item) => item.type === 'department-tree-select')!;
    directDeptSelect.props['onUpdate:value'](['d1', 'd2']);
    await settle();
    const saveBtn = all(view.root).find((item) => item.type === 'a-button' && content(item).trim() === '保存')!;
    expect(saveBtn.props.disabled).toBe(true);

    // 撤销全部个人权限（菜单 101、数据范围设为未设置、手机号取消查看）
    const directMenu101 = all(direct).find((item) => item.type === 'a-checkbox' && item.props.value === '101')!;
    directMenu101.props.onChange();
    const directRadioGroup = all(direct).find((item) => item.props['data-scope-choice'] != null)!;
    directRadioGroup.props.onChange(undefined);
    // 字段权限默认全部折叠，展开后取消手机号查看
    expect(
      all(direct).find((item) => item.type === 'a-checkbox' && item.props['data-field'] === 'phone' && item.props['data-action'] === 'view')
    ).toBeUndefined();
    all(direct).find((item) => item.props['data-group-toggle'] === 'systemUser')!.props.onClick();
    await settle();
    const directPhoneView = all(direct).find(
      (item) => item.type === 'a-checkbox' && item.props['data-field'] === 'phone' && item.props['data-action'] === 'view'
    )!;
    directPhoneView.props.onChange({ target: { checked: false } });
    await settle();

    await click(view.root, '保存');

    expect(permissionApi.updateDirect).toHaveBeenCalledTimes(1);
    const submitted = permApiMocks.updateDirect.mock.calls[0][0];
    expect(submitted).not.toHaveProperty('effectivePermissions');
    expect(submitted).toEqual({
      userId: 'u-100',
      changes: [
        { menuId: '101', before: true, after: false },
        {
          dataScopeType: 1,
          before: { viewType: 3, departmentIds: ['d1', 'd2'] },
          after: null,
        },
        {
          resourceCode: 'systemUser',
          fieldCode: 'phone',
          before: { canView: true, canEdit: false },
          after: { canView: false, canEdit: false },
        },
      ],
    });

    // 保存后仍能查看刚提交的直接权限和有效权限，重新打开时角色授权仍生效。
    expect(permissionApi.queryDirect).toHaveBeenCalledTimes(1);
    expect(all(view.root).some(item => item.type === 'record-panel' && !item.props.dirty)).toBe(true);
    permApiMocks.queryDirect.mockResolvedValueOnce({data: buildDirectVo('u-100', afterSave)});
    await view.modalRef.value!.showModal('u-100');
    await settle();
    expect(
      all(view.directPanel()).find((item) => item.type === 'a-checkbox' && item.props.value === '101')?.props.checked
    ).toBe(false);
    expect(
      all(view.effectivePanel()).find((item) => item.type === 'a-checkbox' && item.props.value === '101')?.props.checked
    ).toBe(true);
    all(view.effectivePanel()).find((item) => item.props['data-group-toggle'] === 'systemUser')!.props.onClick();
    await settle();
    expect(
      all(view.effectivePanel()).find(
        (item) =>
          item.type === 'a-checkbox' && item.props['data-field'] === 'phone' && item.props['data-action'] === 'view'
      )?.props.checked
    ).toBe(true);
  });

  it('交错返回两个用户结果不串用状态，覆盖加载失败、连点、30038、30039 和断网场景', async () => {
    let resolveUser1!: (val: unknown) => void;
    permApiMocks.queryDirect
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveUser1 = resolve;
          })
      )
      .mockResolvedValueOnce({
        data: buildDirectVo('u-2', {
          directPermissions: { menuIdList: ['102'], dataScopeItemList: [], fieldPermissions: [] },
        }),
      });

    const view = mountModal();
    const p1 = view.modalRef.value!.showModal('u-1');
    const p2 = view.modalRef.value!.showModal('u-2');
    await p2;
    await settle();

    // 迟到的 u-1 响应不覆盖 u-2
    resolveUser1({ data: buildDirectVo('u-1') });
    await p1;
    await settle();
    expect(
      all(view.directPanel()).find((item) => item.type === 'a-checkbox' && item.props.value === '102')?.props.checked
    ).toBe(true);
    expect(
      all(view.directPanel()).find((item) => item.type === 'a-checkbox' && item.props.value === '101')?.props.checked
    ).toBe(false);

    // 明确授予仅本人（viewType: 0）与连点防重
    let resolveSave!: (val: unknown) => void;
    permApiMocks.updateDirect.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        })
    );
    const radio = all(view.directPanel()).find((item) => item.props['data-scope-choice'] != null)!;
    radio.props.onChange(0);
    await settle();

    const saveBtn = all(view.root).find((item) => item.type === 'a-button' && content(item).trim() === '保存')!;
    const s1 = saveBtn.props.onClick();
    const s2 = saveBtn.props.onClick();
    expect(permApiMocks.updateDirect).toHaveBeenCalledTimes(1);
    expect(permApiMocks.updateDirect).toHaveBeenCalledWith({
      userId: 'u-2',
      changes: [{ dataScopeType: 1, before: null, after: { viewType: 0, departmentIds: [] } }],
    });
    resolveSave({
      data: {
        userId: 'u-2',
        directPermissions: {
          menuIdList: ['102'],
          dataScopeItemList: [{ dataScopeType: 1, viewType: 0, departmentIds: [] }],
          fieldPermissions: [],
        },
        effectivePermissions: {
          menuIdList: ['102'],
          dataScopeItemList: [{ dataScopeType: 1, viewType: 0, departmentIds: [] }],
          fieldPermissions: [],
        },
      },
    });
    await Promise.all([s1, s2]);
    await settle();

    expect(all(view.root).some(item => item.type === 'record-panel' && !item.props.dirty)).toBe(true);
    permApiMocks.queryDirect.mockResolvedValueOnce({
      data: buildDirectVo('u-2', { directPermissions: {
        menuIdList: ['102'], dataScopeItemList: [{ dataScopeType: 1, viewType: 0, departmentIds: [] }], fieldPermissions: []
      } }),
    });
    await view.modalRef.value!.showModal('u-2');
    await settle();

    // 30038 冲突：停用旧表单并重新加载
    permApiMocks.queryDirect.mockResolvedValueOnce({
      data: buildDirectVo('u-2', {
        directPermissions: { menuIdList: ['101', '102'], dataScopeItemList: [], fieldPermissions: [] },
      }),
    });
    permApiMocks.updateDirect.mockRejectedValueOnce({ data: { code: 30038 } });
    all(view.directPanel())
      .find((item) => item.type === 'a-checkbox' && item.props.value === '101')!
      .props.onChange();
    await settle();
    await click(view.root, '保存');
    expect(message.warning).toHaveBeenCalledWith(expect.stringContaining('重新加载'));

    // 30039 清理失败：上报失败账号并刷新，不重发原 PUT
    permApiMocks.queryDirect.mockResolvedValueOnce({
      data: buildDirectVo('u-2', {
        directPermissions: { menuIdList: ['101'], dataScopeItemList: [], fieldPermissions: [] },
      }),
    });
    permApiMocks.updateDirect.mockRejectedValueOnce({
      data: { code: 30039, data: { failedUserIds: ['u-2'] } },
    });
    all(view.directPanel())
      .find((item) => item.type === 'a-checkbox' && item.props.value === '102')!
      .props.onChange();
    await settle();
    const callsBefore30039 = permApiMocks.updateDirect.mock.calls.length;
    await click(view.root, '保存');
    expect(permApiMocks.updateDirect).toHaveBeenCalledTimes(callsBefore30039 + 1);
    expect(sessionMocks.reportSessionCleanupIncomplete).toHaveBeenCalledWith(
      ['u-2'],
      expect.objectContaining({ mode: 'saved' })
    );

    expect(all(view.root).some(item => item.type === 'record-panel' && !item.props.dirty)).toBe(true);
    expect(all(view.directPanel()).find(item => item.type === 'a-checkbox' && item.props.value === '101')?.props.checked).toBe(true);
    expect(all(view.directPanel()).find(item => item.type === 'a-checkbox' && item.props.value === '102')?.props.checked).toBe(false);

    // 断网：提示结果未知不自动重发
    permApiMocks.updateDirect.mockRejectedValueOnce(new Error('Network Error'));
    all(view.directPanel())
      .find((item) => item.type === 'a-checkbox' && item.props.value === '102')!
      .props.onChange();
    await settle();
    const callsBeforeNet = permApiMocks.updateDirect.mock.calls.length;
    await click(view.root, '保存');
    expect(permApiMocks.updateDirect).toHaveBeenCalledTimes(callsBeforeNet + 1);
    expect(message.warning).toHaveBeenCalledWith(
      expect.objectContaining({ content: '请求结果未知，请刷新核对后再操作' })
    );

    await view.modalRef.value!.saveChanges();
    expect(permApiMocks.updateDirect).toHaveBeenCalledTimes(callsBeforeNet + 1);
    // 断网后未保存的授权不应被重复打开覆盖。
    const oldCount = permApiMocks.queryDirect.mock.calls.length;
    await view.modalRef.value!.showModal('u-3');
    expect(permApiMocks.queryDirect).toHaveBeenCalledTimes(oldCount);
    expect(all(view.root).find(item => item.type === 'record-panel')?.props.dirty).toBe(true);
    expect(all(view.directPanel()).find(item => item.type === 'a-checkbox' && item.props.value === '102')?.props.checked).toBe(true);
    view.modalRef.value!.closeModal();
    await settle();
    // 加载失败：阻止提交
    permApiMocks.queryDirect.mockRejectedValueOnce(new Error('query failed'));
    await view.modalRef.value!.showModal('u-3');
    await settle();
    const disabledSaveBtn = all(view.root).find((item) => item.type === 'a-button' && content(item).trim() === '保存')!;
    expect(disabledSaveBtn.props.disabled).toBe(true);
    expect(errorReporter.captureError).toHaveBeenCalled();
  });
});

describe('个人仓库授权', () => {
  function warehouseVo(id: Id) {
    const data = buildDirectVo(id);
    data.dataScopeList = [{
      dataScopeType: 301, dataScopeTypeName: '仓库查询',
      viewTypeList: [{ viewType: 4, viewTypeName: '指定仓库' }, { viewType: 10, viewTypeName: '全部' }],
    }];
    data.directPermissions.dataScopeItemList = [{ dataScopeType: 301, viewType: 4, warehouseIds: ['11', '12'], departmentIds: [] }];
    data.effectivePermissions.dataScopeItemList = [{ dataScopeType: 301, viewType: 10, warehouseIds: [], departmentIds: [] }];
    return data;
  }

  it('合并预览与直接授权分离，重排无变化，只改仓库 ID 提交对应差异', async () => {
    const data = warehouseVo('u-1');
    permApiMocks.queryDirect.mockResolvedValue({ data });
    permApiMocks.updateDirect.mockResolvedValue({ data });
    warehouseMocks.queryTree.mockResolvedValue({ data: [{ id: '11', name: '总仓' }, { id: '12', name: '子仓' }] });
    const view = mountModal();
    await view.modalRef.value!.showModal('u-1');
    await settle();
    expect(warehouseMocks.queryTree).toHaveBeenCalledWith({ userId: 'u-1', purpose: 'grantRead' });
    expect(content(view.effectivePanel())).toContain('全部');
    const select = all(view.directPanel()).find((item) => item.props.placeholder === '选择仓库（不含下级）')!;
    select.props['onUpdate:value'](['12', '11', '11']);
    await settle();
    await view.modalRef.value!.saveChanges();
    expect(permApiMocks.updateDirect).not.toHaveBeenCalled();
    select.props['onUpdate:value'](['12']);
    await settle();
    await click(view.root, '核对变更（1）');
    const rows = all(view.root).find((item) => item.props.rows?.[0]?.dimension === '范围')?.props.rows;
    expect(rows).toMatchObject([{ label: '仓库查询', before: '指定仓库（2 个）', after: '指定仓库（1 个） · 仓库调整' }]);
    await view.modalRef.value!.saveChanges();
    expect(permApiMocks.updateDirect).toHaveBeenCalledWith({
      userId: 'u-1',
      changes: [{
        dataScopeType: 301,
        before: { viewType: 4, departmentIds: [], warehouseIds: ['11', '12'] },
        after: { viewType: 4, departmentIds: [], warehouseIds: ['12'] },
      }],
    });
  });

  it('切人后旧候选迟到不能覆盖新对象，切全部后撤销只提交 null', async () => {
    permApiMocks.queryDirect.mockImplementation(async (id: Id) => ({ data: warehouseVo(id) }));
    permApiMocks.updateDirect.mockResolvedValue({ data: warehouseVo('u-2') });
    let finish!: (result: unknown) => void;
    warehouseMocks.queryTree.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValue({ data: [{ id: '12', name: '新仓' }] });
    const view = mountModal();
    const first = view.modalRef.value!.showModal('u-1');
    await settle();
    await view.modalRef.value!.showModal('u-2');
    finish({ data: [{ id: '11', name: '旧仓' }] });
    await first;
    await settle();
    expect(all(view.directPanel()).find((item) => item.props.placeholder === '选择仓库（不含下级）')!.props.value).toEqual(['12']);
    const warehouseScope = all(view.directPanel()).find((item) => item.props['data-scope-choice'] === 301)!;
    warehouseScope.props.onChange(10);
    await settle();
    expect(all(view.directPanel()).some((item) => item.props.placeholder === '选择仓库（不含下级）')).toBe(false);
    warehouseScope.props.onChange(undefined);
    await settle();
    await view.modalRef.value!.saveChanges();
    expect(permApiMocks.updateDirect).toHaveBeenCalledWith({
      userId: 'u-2',
      changes: [{ dataScopeType: 301, before: { viewType: 4, departmentIds: [], warehouseIds: ['11', '12'] }, after: null }],
    });
  });
});
