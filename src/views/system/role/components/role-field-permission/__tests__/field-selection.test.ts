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
import PermissionReview from '/@/views/system/role/components/permission-review.vue';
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
import CopyRoleFieldModal from '../copy-role-field-modal.vue';
import FieldSelection from '../field-selection.vue';
import RoleFieldPermission from '../index.vue';
import { captureFilters, captureRow, readFilters, restoreRow, type FieldPosition } from '../position';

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
  Modal: { confirm: ({ onOk }: { onOk: () => void }) => onOk() }, theme: { useToken: () => ({ token: { value: {} } }) }, message: { warning: vi.fn(), success: vi.fn(), error: vi.fn() } }));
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

import PermissionActions from '../../permission-actions.vue';
ensureClientRender(PermissionActions as Record<string, any>,'../../permission-actions.vue');
ensureClientRender(RoleList as Record<string, any>, '../../role-list/index.vue');
ensureClientRender(RoleSetting as Record<string, any>, '../../role-setting/index.vue');
ensureClientRender(RecordPreview as Record<string, any>, '../../../../../../components/framework/record-list/record-preview.vue');
ensureClientRender(CopyRoleFieldModal as Record<string, any>, '../copy-role-field-modal.vue');
ensureClientRender(FieldSelection as Record<string, any>, '../field-selection.vue');
ensureClientRender(RoleFieldPermission as Record<string, any>, '../index.vue');

ensureClientRender(PermissionReview as Record<string, any>, '../../permission-review.vue');

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
  vi.clearAllMocks();
  userState.token = 'token-1';
  userState.permissions = new Set(['system:role:query', 'system:role:field:update']);
});

function mountFieldSelection(
  initial: FieldPermission[] = [],
  readonly = false,
  options: {
    groups?: FieldPermissionCatalogGroup[];
    changedFields?: { resourceCode: string; fieldCode: string }[];
    defaultPageSize?: number;
    position?: FieldPosition;
  } = {}
) {
  const model = ref<FieldPermission[]>([...initial]);
  const emitSpy = vi.fn();
  const selectionRef = ref<InstanceType<typeof FieldSelection>>();
  const root = node('root');
  const app = renderer.createApp(
    defineComponent({
      setup() {
        return () =>
          h(FieldSelection, {
            ref: selectionRef,
            groups: options.groups ?? catalogGroups,
            modelValue: model.value,
            changedFields: options.changedFields,
            readonly,
            defaultPageSize: options.defaultPageSize,
            position: options.position,
            'onUpdate:modelValue': (val: FieldPermission[]) => {
              emitSpy(val);
              model.value = val;
            },
          });
      },
    })
  );
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of ['a-checkbox', 'a-tag', 'a-empty', 'a-input', 'a-pagination', 'a-select', 'a-button','a-radio-group','a-radio-button']) {
    app.component(name, container(name));
  }
  app.component('a-table', PermissionTableStub);
  app.mount(root);
  cleanups.push(() => app.unmount());
  const expandGroup = async (resourceCode: string) => {
    const toggleBtn = all(root).find((item) => item.props['data-group-toggle'] === resourceCode);
    expect(toggleBtn, `应找到模块折叠按钮 ${resourceCode}`).toBeDefined();
    if (toggleBtn!.props['aria-expanded'] !== true) {
      toggleBtn!.props.onClick();
      await settle();
    }
  };
  return {
    root,
    model,
    emitSpy,
    selectionRef,
    expandGroup,
    findBox: (fieldCode: string, action: 'view' | 'edit' | 'create') =>
      all(root).find(
        (item) =>
          item.type === 'a-checkbox' &&
          item.props['data-field'] === fieldCode &&
          item.props['data-action'] === action
      ),
    findGroupBox: (resourceCode: string, action: 'view' | 'edit') =>
      all(root).find(
        (item) =>
          item.type === 'a-checkbox' &&
          item.props['data-resource'] === resourceCode &&
          item.props['data-group-action'] === action
      ),
  };
}

async function mountRoleFieldPage(
  roleIdRef = ref<Id | null>('10'),
  rolesRef = ref<{ id: Id; roleName: string; roleCode?: string }[]>([])
) {
  const root = node('root');
  const app = renderer.createApp(RoleFieldPermission);
  app.provide(ssrContextKey, { modules: new Set() });
  app.provide('selectRoleId', roleIdRef);
  app.provide('roles', rolesRef);
  app.directive('privilege', () => {});
  for (const name of [
    'a-space',
    'a-button',
    'a-alert',
    'a-spin',
    'a-checkbox',
    'a-tag',
    'a-empty',
    'a-input',
    'a-modal',
    'a-form',
    'a-form-item',
    'a-select',
    'a-radio-group',
    'a-radio-button',
    'a-radio',
    'a-pagination',
  ]) {
    app.component(name, container(name));
  }
  app.component('a-table', PermissionTableStub);
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  const expandGroup = async (resourceCode: string) => {
    const toggleBtn = all(root).find((item) => item.props['data-group-toggle'] === resourceCode);
    if (toggleBtn && toggleBtn.props['aria-expanded'] !== true) {
      toggleBtn.props.onClick();
      await settle();
    }
  };
  return {
    root,
    roleIdRef,
    rolesRef,
    expandGroup,
    toggle: async (fieldCode: string, action: 'view' | 'edit', checked: boolean, resourceCode = 'systemUser') => {
      await expandGroup(resourceCode);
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
  it('按新目录恢复模块、筛选与展开位置，勾选仅取服务器结果，不恢复原草稿', async () => {
    const view = mountFieldSelection();
    await view.expandGroup('systemUser');
    view.findBox('phone', 'edit')!.props.onChange({ target: { checked: true } });
    all(view.root).find((item) => item.type === 'a-input')!.props['onUpdate:value']('用户 手机');
    all(view.root).find((item) => item.type === 'a-select')!.props['onUpdate:value'](['systemUser']);
    await settle();
    expect(view.findBox('phone', 'edit')!.props.checked).toBe(true);
    const position = view.selectionRef.value!.capturePosition();
    expect(JSON.stringify(position)).not.toMatch(/用户|手机|canView|canEdit|modelValue|previous/);
    const latest = mountFieldSelection([{ resourceCode: 'systemUser', fieldCode: 'phone', canView: true, canEdit: false }], false, { position });
    await settle();
    expect(all(latest.root).find((item) => item.type === 'a-input')!.props.value).toBe('用户 手机');
    expect(all(latest.root).find((item) => item.type === 'a-select')!.props.value).toEqual(['systemUser']);
    expect(latest.findBox('phone', 'view')!.props.checked).toBe(true);
    expect(latest.findBox('phone', 'edit')!.props.checked).toBe(false);
    expect(latest.findBox('remark', 'view')).toBeUndefined();
    expect(latest.emitSpy).not.toHaveBeenCalled();
    const other = mountFieldSelection([], true, {
      position, groups: [{ resourceCode: 'other', resourceName: '其他', fields: [{ fieldCode: 'other', fieldName: '其他', editable: false }] }],
    });
    await settle();
    expect(other.selectionRef.value!.capturePosition().modules).toEqual([]);
    expect(other.selectionRef.value!.capturePosition().expanded).toEqual([]);
    expect(all(other.root).find((item) => item.type === 'a-input')!.props.value).toBe('');
    expect(other.findBox('phone', 'view')).toBeUndefined();
  });

  it('字段状态和翻页按当前目录校准，撤销及未提交的勾选不进入恢复对象', async () => {
    const groups = Array.from({ length: 13 }, (_, i) => ({ ...catalogGroups[0], resourceCode: 'item' + i }));
    const view = mountFieldSelection([], false, { groups, defaultPageSize: 5 });
    all(view.root).find((item) => item.type === 'a-radio-group')!.props['onUpdate:value']('unauthorized');
    await settle();
    all(view.root).find((item) => item.type === 'a-pagination')!.props.onChange(3, 5);
    await settle();
    const position = view.selectionRef.value!.capturePosition();
    expect(position).toMatchObject({ status: 'unauthorized', page: 3, size: 5 });
    const latest = mountFieldSelection([], false, { groups: groups.slice(0, 7), position });
    await settle();
    expect(latest.selectionRef.value!.capturePosition()).toMatchObject({ status: 'unauthorized', page: 2, size: 5 });
  });

  it('忽略任意用户输入，表头筛选只按重新可见的字段还原', () => {
    const query = captureFilters(catalogGroups, '任意敏感输入', {
      systemUser: { headerFilters: [{ field: 'fieldName', value: '备注' }, { field: 'canView', value: '是' }] },
    });
    expect(JSON.stringify(query)).not.toMatch(/任意敏感输入|备注/);
    const position: FieldPosition = { ...query, page: 1, size: 10, related: false, modules: [], expanded: [], collapsed: [], status: 'all' };
    const restored = readFilters(catalogGroups, position);
    expect(restored.keyword).toBe('');
    expect(restored.headers.systemUser.headerFilters).toEqual([{ field: 'fieldName', value: '备注' }, { field: 'canView', value: '是' }]);
    expect(Object.keys(readFilters([], position).headers)).toEqual([]);
  });

  it('按可见字段位置恢复滚动，不使用勾选值或角色名，字段消失时定位到当前模块', () => {
    const field = { dataset: { field: 'phone' }, getBoundingClientRect: () => ({ top: 85, bottom: 103 }) };
    const group = { dataset: { resourceGroup: 'systemUser' }, getBoundingClientRect: () => ({ top: 24, bottom: 190 }), querySelectorAll: () => [field] };
    const list = { scrollTop: 18, getBoundingClientRect: () => ({ top: 50, bottom: 200 }), querySelectorAll: () => [group] } as unknown as HTMLElement;
    const row = captureRow(list);
    expect(row).toEqual({ resource: 'systemUser', field: 'phone', top: 35 });
    field.getBoundingClientRect = () => ({ top: 142, bottom: 160 });
    restoreRow(list, row);
    expect(list.scrollTop).toBe(75);
    group.querySelectorAll = () => [];
    restoreRow(list, row);
    expect(list.scrollTop).toBe(49);
  });
  it('没有新增权限定义时仅展示查看和修改，并保留尚未载入的授权', async () => {
    const resourceCode = 'srmReview';
    const previous = { resourceCode, fieldCode: 'ext_456_new', canView: true, canEdit: true };
    const view = mountFieldSelection([previous], false, { groups: [{ resourceCode, resourceName: '评估待办', fields: [
      { fieldCode: 'ext_123', fieldName: '说明 · 动态', editable: true },
    ] }] });
    await view.expandGroup(resourceCode);
    expect(view.findBox('ext_123', 'create')).toBeUndefined();
    view.findBox('ext_123', 'edit')!.props.onChange({ target: { checked: true } });
    await settle();
    expect(view.findBox('ext_123', 'view')!.props.checked).toBe(true);
    expect(view.model.value).toContainEqual(previous);
  });

  it('询价等历史版本不可修改，仍能单独授予新增填写', async () => {
    const resourceCode = 'srmBid';
    const view = mountFieldSelection([], false, { groups: [{ resourceCode, resourceName: '内部询价', fields: [
      { fieldCode: 'ext_123', fieldName: '报价说明 · 动态', editable: false },
      { fieldCode: 'ext_123_new', fieldName: '报价说明 · 新增填写', editable: true },
    ] }] });
    await view.expandGroup(resourceCode);
    expect(view.findBox('ext_123', 'edit')!.props.disabled).toBe(true);
    view.findBox('ext_123', 'create')!.props.onChange({ target: { checked: true } });
    await settle();
    expect(view.findBox('ext_123', 'view')!.props.checked).toBe(true);
    expect(view.findBox('ext_123', 'edit')!.props.checked).toBe(false);
    expect(view.model.value.find((field) => field.fieldCode === 'ext_123_new')?.canEdit).toBe(true);
  });

  it('动态字段新增独立于修改，撤查看同时撤两项写权限', async () => {
    const resourceCode = 'productItem';
    const view = mountFieldSelection([], false, { groups: [{ resourceCode, resourceName: '款号档案', fields: [
      {fieldCode:'ext_123',fieldName:'IP · 动态',editable:true},
      {fieldCode:'ext_123_new',fieldName:'IP · 新增填写',editable:true},
    ] }] });
    await view.expandGroup(resourceCode);
    expect(view.findBox('ext_123_new','view')).toBeUndefined();
    view.findBox('ext_123','create')!.props.onChange({target:{checked:true}});
    await settle();
    expect(view.findBox('ext_123','view')!.props.checked).toBe(true);
    expect(view.findBox('ext_123','edit')!.props.checked).toBe(false);
    expect(view.model.value.find(f => f.fieldCode==='ext_123_new')?.canEdit).toBe(true);
    view.findBox('ext_123','edit')!.props.onChange({target:{checked:true}});
    await settle();
    view.findBox('ext_123','view')!.props.onChange({target:{checked:false}});
    await settle();
    expect(view.model.value).toEqual([]);
  });

  it('Webhook 映射的新增、查看、修改配对及撤权', async () => {
    const resourceCode = 'systemWebhook';
    const view = mountFieldSelection([], false, { groups: [{ resourceCode, resourceName: 'Webhook 管理', fields: [
      {fieldCode:'ext_mapping',fieldName:'JSON · 动态',editable:true},
      {fieldCode:'ext_mapping_new',fieldName:'JSON · 新增填写',editable:true},
    ] }] });
    await view.expandGroup(resourceCode);
    expect(view.findBox('ext_mapping_new','view')).toBeUndefined();
    view.findBox('ext_mapping','create')!.props.onChange({target:{checked:true}});
    await settle();
    expect(view.findBox('ext_mapping','view')!.props.checked).toBe(true);
    expect(view.findBox('ext_mapping','edit')!.props.checked).toBe(false);
    expect(view.model.value.find(f => f.fieldCode==='ext_mapping_new')?.canEdit).toBe(true);
    view.findBox('ext_mapping','edit')!.props.onChange({target:{checked:true}});
    await settle();
    view.findBox('ext_mapping','view')!.props.onChange({target:{checked:false}});
    await settle();
    expect(view.model.value).toEqual([]);
  });

  it.each([
    ['生产订单', '业务单据·生产订单', 'productionOrder', 'orderNo'],
    ['款号', '款号主档', 'productItem', 'name'],
  ])('模块选择和跨页字段搜索优先命中 %s，清空后保留原目录、授权和同级顺序', async (query, resourceName, resourceCode, fieldCode) => {
    const fields = [
      { fieldCode: 'other' + fieldCode, fieldName: '引用', editable: true },
      { fieldCode, fieldName: '本项', editable: true },
    ];
    const children = Array.from({ length: 9 }, (_, i) => ({
      resourceName: query + '明细' + i,
      resourceCode: resourceCode + 'Line' + i,
      fields,
    }));
    const groups = [...children, { resourceName, resourceCode, fields }];
    const original = groups.map(group => group.resourceCode);
    const view = mountFieldSelection([], false, { groups, defaultPageSize: 1 });
    const selector = () => all(view.root).find(item => item.props.placeholder === '全部模块')!.props;
    const options = () => selector().options.map((option: { value: string }) => option.value);
    const input = all(view.root).find(item => item.type === 'a-input')!;
    const firstGroup = () => all(view.root).find(item => item.props['data-resource-group'])?.props['data-resource-group'];
    expect(options()).toEqual(original);
    selector().onSearch('  ' + query + ' ');
    await settle();
    expect(options()).toEqual([resourceCode, ...original.slice(0, -1)]);
    expect(firstGroup()).toBe(original[0]);
    const filter = selector()['filter-option'] ?? selector().filterOption;
    expect(filter(resourceCode.toUpperCase(), selector().options[0])).toBe(true);
    expect(filter('无关编码', selector().options[0])).toBe(false);
    selector().onSearch(resourceCode.toUpperCase());
    await settle();
    expect(options()[0]).toBe(resourceCode);
    selector().onBlur();
    input.props['onUpdate:value'](resourceCode.toUpperCase() + ' ' + fieldCode);
    await settle();
    expect(options()).toEqual(original);
    expect(firstGroup()).toBe(resourceCode);
    const visible = all(view.root).filter(item => item.props['data-action'] === 'view').map(item => item.props['data-field']);
    expect(visible).toEqual([fieldCode, 'other' + fieldCode]);
    input.props['onUpdate:value']('   ');
    await settle();
    expect(firstGroup()).toBe(original[0]);
    expect(groups.map(group => group.resourceCode)).toEqual(original);
    expect(view.model.value).toEqual([]);
  });

  it('多模块和空格关键字仅对匹配项批量授予，可撤销到原值', async () => {
    const groups = [
      ...catalogGroups,
      { ...catalogGroups[0], resourceCode: 'customer', resourceName: '客户档案' },
      { ...catalogGroups[0], resourceCode: 'supplier', resourceName: '供应商档案' },
    ];
    const view = mountFieldSelection([], false, { groups });
    const selector = all(view.root).find(item => item.props.placeholder === '全部模块')!;
    selector.props['onUpdate:value'](['systemUser', 'supplier']);
    all(view.root).find(item => item.type === 'a-input')!.props['onUpdate:value']('档案 手机');
    await settle();
    await click(view.root, '批量可改');
    expect(view.model.value).toEqual([{ resourceCode: 'supplier', fieldCode: 'phone', canView: true, canEdit: true }]);
    await click(view.root, '撤销上一步');
    expect(view.model.value).toEqual([]);
    await click(view.root, '重置');
    expect(all(view.root).filter(item => item.props['data-resource-group'])).toHaveLength(3);
  });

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
    await view.expandGroup('systemUser');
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

  it('模块级全选查看/全选修改支持半选、跳过只读字段、撤查看同步撤修改并单次 emit', async () => {
    const multiGroups: FieldPermissionCatalogGroup[] = [
      ...catalogGroups,
      {
        resourceCode: 'auditLog',
        resourceName: '审计日志',
        fields: [{ fieldCode: 'ip', fieldName: '来源IP', editable: false }],
      },
    ];
    const view = mountFieldSelection(
      [{ resourceCode: 'systemUser', fieldCode: 'phone', canView: true, canEdit: true }],
      false,
      { groups: multiGroups }
    );

    // 初始半选状态
    expect(view.findGroupBox('systemUser', 'view')?.props.checked).toBe(false);
    expect(view.findGroupBox('systemUser', 'view')?.props.indeterminate).toBe(true);
    expect(view.findGroupBox('systemUser', 'edit')?.props.checked).toBe(false);
    expect(view.findGroupBox('systemUser', 'edit')?.props.indeterminate).toBe(true);
    // 无可编辑字段的分组，全选修改应禁用
    expect(view.findGroupBox('auditLog', 'edit')?.props.disabled).toBe(true);

    // 勾选组级全选修改 -> 仅作用于可编辑字段 phone/remark，跳过只读 createTime，且单次 emit
    view.emitSpy.mockClear();
    view.findGroupBox('systemUser', 'edit')!.props.onChange({ target: { checked: true } });
    await settle();
    expect(view.emitSpy).toHaveBeenCalledTimes(1);
    expect(view.model.value).toEqual(
      expect.arrayContaining([
        { resourceCode: 'systemUser', fieldCode: 'phone', canView: true, canEdit: true },
        { resourceCode: 'systemUser', fieldCode: 'remark', canView: true, canEdit: true },
      ])
    );
    expect(view.model.value.find((item) => item.fieldCode === 'createTime')).toBeUndefined();
    expect(view.findGroupBox('systemUser', 'edit')?.props.checked).toBe(true);
    expect(view.findGroupBox('systemUser', 'edit')?.props.indeterminate).toBe(false);

    // 勾选组级全选查看 -> 补齐只读字段 createTime 查看权，保留 phone/remark 修改权
    view.emitSpy.mockClear();
    view.findGroupBox('systemUser', 'view')!.props.onChange({ target: { checked: true } });
    await settle();
    expect(view.emitSpy).toHaveBeenCalledTimes(1);
    expect(view.model.value).toEqual(
      expect.arrayContaining([
        { resourceCode: 'systemUser', fieldCode: 'phone', canView: true, canEdit: true },
        { resourceCode: 'systemUser', fieldCode: 'remark', canView: true, canEdit: true },
        { resourceCode: 'systemUser', fieldCode: 'createTime', canView: true, canEdit: false },
      ])
    );
    expect(view.findGroupBox('systemUser', 'view')?.props.checked).toBe(true);

    // 取消组级全选查看 -> 同步撤销修改权
    view.emitSpy.mockClear();
    view.findGroupBox('systemUser', 'view')!.props.onChange({ target: { checked: false } });
    await settle();
    expect(view.emitSpy).toHaveBeenCalledTimes(1);
    expect(view.model.value).toEqual([]);
  });

  it('模块级全部仅看/清空与折叠展开正常工作', async () => {
    const multiGroups: FieldPermissionCatalogGroup[] = [
      ...catalogGroups,
      {
        resourceCode: 'orderInfo',
        resourceName: '订单管理',
        fields: [{ fieldCode: 'amount', fieldName: '金额', editable: true }],
      },
    ];
    const view = mountFieldSelection(
      [
        { resourceCode: 'systemUser', fieldCode: 'phone', canView: true, canEdit: true },
        { resourceCode: 'orderInfo', fieldCode: 'amount', canView: true, canEdit: true },
      ],
      false,
      { groups: multiGroups }
    );

    // 模块级全部仅看仅修改该模块
    const groupViewOnlyBtn = all(view.root).find(
      (item) => item.props['data-resource'] === 'systemUser' && item.props['data-group-quick'] === 'view-only'
    )!;
    groupViewOnlyBtn.props.onClick();
    await settle();
    expect(view.model.value).toEqual(
      expect.arrayContaining([
        { resourceCode: 'systemUser', fieldCode: 'phone', canView: true, canEdit: false },
        { resourceCode: 'systemUser', fieldCode: 'remark', canView: true, canEdit: false },
        { resourceCode: 'systemUser', fieldCode: 'createTime', canView: true, canEdit: false },
        { resourceCode: 'orderInfo', fieldCode: 'amount', canView: true, canEdit: true },
      ])
    );

    // 模块级清空仅清空该模块
    const groupClearBtn = all(view.root).find(
      (item) => item.props['data-resource'] === 'systemUser' && item.props['data-group-quick'] === 'clear'
    )!;
    groupClearBtn.props.onClick();
    await settle();
    expect(view.model.value).toEqual([{ resourceCode: 'orderInfo', fieldCode: 'amount', canView: true, canEdit: true }]);

    // 默认全部折叠：初始不渲染字段复选框，顶部按钮显示“全部展开”
    expect(view.findBox('phone', 'view')).toBeUndefined();
    expect(view.findBox('amount', 'view')).toBeUndefined();
    const collapseAllBtn = all(view.root).find((item) => item.props['data-batch-action'] === 'toggle-collapse-all')!;
    expect(content(collapseAllBtn).trim()).toBe('全部展开');

    // 展开单个模块，再收起
    const toggleBtn = all(view.root).find((item) => item.props['data-group-toggle'] === 'systemUser')!;
    toggleBtn.props.onClick();
    await settle();
    expect(view.findBox('phone', 'view')).toBeDefined();
    expect(view.findBox('amount', 'view')).toBeUndefined();

    // 全部展开 / 全部收起
    collapseAllBtn.props.onClick();
    await settle();
    expect(view.findBox('phone', 'view')).toBeDefined();
    expect(view.findBox('amount', 'view')).toBeDefined();
    expect(content(collapseAllBtn).trim()).toBe('全部收起');

    collapseAllBtn.props.onClick();
    await settle();
    expect(view.findBox('phone', 'view')).toBeUndefined();
    expect(view.findBox('amount', 'view')).toBeUndefined();
    expect(content(collapseAllBtn).trim()).toBe('全部展开');
  });

  it('前端按模块分页切片、切页、搜索回第一页，且全局批量覆盖跨页匹配模块', async () => {
    const pagedGroups: FieldPermissionCatalogGroup[] = [
      {
        resourceCode: 'modA',
        resourceName: '模块A',
        fields: [{ fieldCode: 'fA', fieldName: '字段A', editable: true }],
      },
      {
        resourceCode: 'modB',
        resourceName: '模块B',
        fields: [{ fieldCode: 'fB', fieldName: '字段B', editable: true }],
      },
      {
        resourceCode: 'modC',
        resourceName: '模块C',
        fields: [{ fieldCode: 'fC', fieldName: '字段C', editable: false }],
      },
    ];
    const view = mountFieldSelection([], false, { groups: pagedGroups, defaultPageSize: 2 });

    // 第 1 页仅展示模块A、模块B，且默认折叠
    expect(all(view.root).filter((item) => item.props['data-resource-group']).map((n) => n.props['data-resource-group'])).toEqual([
      'modA',
      'modB',
    ]);
    expect(view.findBox('fA', 'view')).toBeUndefined();

    // 切换到第 2 页展示模块C
    const pagination = all(view.root).find((item) => item.type === 'a-pagination')!;
    expect(pagination.props.total).toBe(3);
    pagination.props.onChange(2, 2);
    await settle();
    expect(all(view.root).filter((item) => item.props['data-resource-group']).map((n) => n.props['data-resource-group'])).toEqual([
      'modC',
    ]);

    // 搜索关键词自动回到第 1 页并自动展开命中模块
    const searchInput = all(view.root).find((item) => item.type === 'a-input')!;
    searchInput.props['onUpdate:value']('字段A');
    await settle();
    expect(all(view.root).filter((item) => item.props['data-resource-group']).map((n) => n.props['data-resource-group'])).toEqual([
      'modA',
    ]);
    expect(view.findBox('fA', 'view')).toBeDefined();

    // 清空关键词后，点击全局“全部可改”应覆盖所有页的匹配模块（含第 2 页只读字段 fC 仅授查看）
    searchInput.props['onUpdate:value']('');
    await settle();
    all(view.root)
      .find((item) => item.props['data-batch-action'] === 'all-edit')!
      .props.onClick();
    await settle();
    expect(view.model.value).toEqual(
      expect.arrayContaining([
        { resourceCode: 'modA', fieldCode: 'fA', canView: true, canEdit: true },
        { resourceCode: 'modB', fieldCode: 'fB', canView: true, canEdit: true },
        { resourceCode: 'modC', fieldCode: 'fC', canView: true, canEdit: false },
      ])
    );
  });

  it('搜索与状态筛选正确过滤，筛选态批量操作仅作用于可见字段', async () => {
    const view = mountFieldSelection(
      [{ resourceCode: 'systemUser', fieldCode: 'phone', canView: true, canEdit: false }],
      false,
      { changedFields: [{ resourceCode: 'systemUser', fieldCode: 'phone' }] }
    );

    // 初始默认折叠，不渲染字段复选框
    expect(view.findBox('phone', 'view')).toBeUndefined();

    // 按字段编码不区分大小写搜索 REM -> 仅命中 remark，且自动展开
    const searchInput = all(view.root).find((item) => item.type === 'a-input')!;
    searchInput.props['onUpdate:value']('REM');
    await settle();
    expect(view.findBox('remark', 'view')).toBeDefined();
    expect(view.findBox('phone', 'view')).toBeUndefined();

    // 筛选态下点全局“全部可改”，只修改可见字段 remark，不修改隐藏的 phone 和 createTime
    all(view.root)
      .find((item) => item.props['data-batch-action'] === 'all-edit')!
      .props.onClick();
    await settle();
    expect(view.model.value).toEqual(
      expect.arrayContaining([
        { resourceCode: 'systemUser', fieldCode: 'phone', canView: true, canEdit: false },
        { resourceCode: 'systemUser', fieldCode: 'remark', canView: true, canEdit: true },
      ])
    );
    expect(view.model.value.find((item) => item.fieldCode === 'createTime')).toBeUndefined();

    // 无匹配关键词展示空状态
    searchInput.props['onUpdate:value']('not-exists-xyz');
    await settle();
    expect(all(view.root).find((item) => item.type === 'a-empty')?.props.description).toBe('暂无匹配的字段');

    // 清空关键词并切换状态筛选：已修改 / 仅查看 / 未授权
    searchInput.props['onUpdate:value']('');
    await settle();
    all(view.root).find(item=>item.type==='a-radio-group')!.props['onUpdate:value']('changed');
    await settle();
    expect(view.findBox('phone', 'view')).toBeDefined();
    expect(view.findBox('remark', 'view')).toBeUndefined();

    all(view.root).find(item=>item.type==='a-radio-group')!.props['onUpdate:value']('unauthorized');
    await settle();
    expect(view.findBox('createTime', 'view')).toBeDefined();
    expect(view.findBox('phone', 'view')).toBeUndefined();

    all(view.root).find(item=>item.type==='a-radio-group')!.props['onUpdate:value']('viewOnly');
    await settle();
    expect(view.findBox('phone', 'view')).toBeDefined();
    expect(view.findBox('remark', 'view')).toBeUndefined();
  });

  it('全局批量操作遵循只读字段约束，只读态隐藏全部批量控件', async () => {
    const view = mountFieldSelection();
    all(view.root)
      .find((item) => item.props['data-batch-action'] === 'all-edit')!
      .props.onClick();
    await settle();
    expect(view.model.value).toEqual(
      expect.arrayContaining([
        { resourceCode: 'systemUser', fieldCode: 'phone', canView: true, canEdit: true },
        { resourceCode: 'systemUser', fieldCode: 'remark', canView: true, canEdit: true },
        { resourceCode: 'systemUser', fieldCode: 'createTime', canView: true, canEdit: false },
      ])
    );

    all(view.root)
      .find((item) => item.props['data-batch-action'] === 'all-view')!
      .props.onClick();
    await settle();
    expect(view.model.value.every((item) => item.canView && !item.canEdit)).toBe(true);

    all(view.root)
      .find((item) => item.props['data-batch-action'] === 'clear-all')!
      .props.onClick();
    await settle();
    expect(view.model.value).toEqual([]);

    // 只读态不展示全局与组级批量控件
    const roView = mountFieldSelection([], true);
    expect(all(roView.root).find((item) => item.props['data-batch-action'] === 'all-edit')).toBeUndefined();
    expect(roView.findGroupBox('systemUser', 'view')).toBeUndefined();
    expect(roView.findGroupBox('systemUser', 'edit')).toBeUndefined();
  });
});

describe('角色字段权限页与角色设置按权加载', () => {
  it.each([true, false])('重建后仅恢复仍可见的字段页签，字段可见 %s', async (allowed) => {
    userState.permissions = new Set(allowed ? ['system:role:field:update', 'system:role:menu:update'] : ['system:role:menu:update']);
    const root = node('root');
    const app = renderer.createApp(RoleSetting, { resume: { roleId: '20', tab: 'field' } });
    app.provide(ssrContextKey, { modules: new Set() });
    app.provide('selectRoleId', ref<Id>('20'));
    for (const name of ['a-card', 'a-tab-pane', 'a-button', 'a-alert', 'a-empty']) app.component(name, container(name));
    app.component('a-tabs', defineComponent({
      inheritAttrs: false,
      setup: (_props, { attrs }) => () => h('a-tabs', { ...attrs }),
    }));
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();
    const attrs = all(root).find((item) => item.type === 'a-tabs')!.props;
    expect(attrs.activeKey ?? attrs['active-key']).toBe(allowed ? 'field' : 'menu');
  });
  it('回读角色标识不一致时不显示他人授权，不允许继续提交', async () => {
    permApiMocks.queryRoleFields.mockResolvedValueOnce({ data: makeRoleFieldVo('20', true, true) });
    const view = await mountRoleFieldPage(ref<Id | null>('10'));
    expect(all(view.root).some((item) => item.props['data-group-toggle'] === 'systemUser')).toBe(false);
    expect(all(view.root).some((item) => item.props.message === '角色字段权限加载失败，请刷新后重试')).toBe(true);
    expect(permissionApi.updateRoleFields).not.toHaveBeenCalled();
  });

  it.each([['20', '20'], ['30', null]])('刷新权限后只恢复原角色 %s，失去可见性则不改选首个角色', async (target, expected) => {
    userState.permissions = new Set(['system:role:field:update']);
    roleApiMocks.queryAll.mockResolvedValueOnce({ data: [{ id: '10', roleName: '第一组' }, { id: '20', roleName: '第二组' }] });
    const listRef = ref<InstanceType<typeof RoleList>>();
    const root = node('root');
    const app = renderer.createApp(defineComponent({
      setup: () => () => h(RoleList, { ref: listRef, resumeRoleId: target! }),
    }));
    app.provide(ssrContextKey, { modules: new Set() });
    app.directive('privilege', () => {});
    for (const name of ['a-card', 'a-space', 'a-button', 'a-input', 'SearchOutlined', 'a-modal', 'a-form']) {
      app.component(name, container(name));
    }
    app.component('a-table', PermissionTableStub);
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();
    expect(listRef.value?.selectRoleId).toBe(expected);
  });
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
      'a-input',
      'a-modal',
      'a-form',
      'a-form-item',
      'a-select',
      'a-radio-group',
      'a-radio-button',
      'a-radio',
      'a-pagination',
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
    all(root).find(item => item.props['data-group-toggle'] === 'systemUser')!.props.onClick();
    await settle();
    all(root).find(item => item.props['data-field'] === 'phone' && item.props['data-action'] === 'edit')!.props.onChange({ target: { checked: true } });
    await settle();
    expect(all(root).filter(item => item.type === 'a-tab-pane').map(item => item.props.tab)).toContain('核对变更（1）');
    permApiMocks.updateRoleFields.mockResolvedValue({ data: makeRoleFieldVo('10', true, true) });
    await click(root, '保存所有更改');
    expect(permApiMocks.updateRoleFields).toHaveBeenCalledTimes(1);
    expect(permApiMocks.updateDirect).not.toHaveBeenCalled();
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
    await view.expandGroup('systemUser');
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

  it('角色字段权限页支持待保存计数、放弃更改及从角色复制（覆盖/合并、仅改草稿、切角丢弃过期响应）', async () => {
    permApiMocks.queryRoleFields.mockResolvedValueOnce({ data: makeRoleFieldVo('10', true, false) });
    const rolesRef = ref([
      { id: '10', roleName: '当前角色', roleCode: 'CUR' },
      { id: '20', roleName: '模板角色', roleCode: 'TPL' },
    ]);
    const roleIdRef = ref<Id | null>('10');
    const view = await mountRoleFieldPage(roleIdRef, rolesRef);

    // 勾选修改后展示待保存计数，放弃更改可恢复原状
    await view.toggle('phone', 'edit', true);
    expect(all(view.root).some((item) => item.type === 'a-tag' && content(item).trim() === '待保存 1 项')).toBe(true);
    await click(view.root, '放弃更改');
    expect(all(view.root).some((item) => item.type === 'a-tag' && content(item).includes('待保存'))).toBe(false);
    expect(
      all(view.root).find((item) => item.type === 'a-checkbox' && item.props['data-field'] === 'phone' && item.props['data-action'] === 'edit')?.props.checked
    ).toBe(false);

    // 打开从角色复制弹窗，底部按钮左对齐取消在前确定在后，不重复查 roleApi.queryAll
    await click(view.root, '从角色复制');
    expect(roleApi.queryAll).not.toHaveBeenCalled();
    const modal = all(view.root).find((item) => item.type === 'a-modal')!;
    expect(modal.props.open).toBe(true);
    const footer = all(modal).find((item) => item.props.class === 'modal-footer-left')!;
    expect(all(footer).filter((item) => item.type === 'a-button').map((b) => content(b).trim())).toEqual(['取消', '确定']);

    // 覆盖模式：源角色只勾了 remark(edit) 和 createTime(view+错误edit)，应用后覆盖 phone 并剥离 createTime 修改权，不直接发保存请求
    const sourceVo: RoleFieldPermissionVO = {
      roleId: '20',
      fieldGroups: [
        {
          resourceCode: 'systemUser',
          resourceName: '用户管理',
          fields: [
            { fieldCode: 'phone', fieldName: '手机号', editable: true, canView: false, canEdit: false },
            { fieldCode: 'remark', fieldName: '备注', editable: true, canView: true, canEdit: true },
            { fieldCode: 'createTime', fieldName: '创建时间', editable: false, canView: true, canEdit: true },
          ],
        },
      ],
    };
    permApiMocks.queryRoleFields.mockResolvedValueOnce({ data: sourceVo });
    const select = all(modal).find((item) => item.type === 'a-select')!;
    expect(select.props.options).toEqual([{ value: '20', label: '模板角色（TPL）' }]);
    select.props['onUpdate:value']('20');
    await settle();
    await click(modal, '确定');

    expect(permissionApi.updateRoleFields).not.toHaveBeenCalled();
    expect(
      all(view.root).find((item) => item.type === 'a-checkbox' && item.props['data-field'] === 'phone' && item.props['data-action'] === 'view')?.props.checked
    ).toBe(false);
    expect(
      all(view.root).find((item) => item.type === 'a-checkbox' && item.props['data-field'] === 'remark' && item.props['data-action'] === 'edit')?.props.checked
    ).toBe(true);
    expect(
      all(view.root).find((item) => item.type === 'a-checkbox' && item.props['data-field'] === 'createTime' && item.props['data-action'] === 'view')?.props.checked
    ).toBe(true);
    expect(
      all(view.root).find((item) => item.type === 'a-checkbox' && item.props['data-field'] === 'createTime' && item.props['data-action'] === 'edit')?.props.checked
    ).toBe(false);
    expect(all(view.root).some((item) => item.type === 'a-tag' && content(item).trim() === '待保存 3 项')).toBe(true);

    // 撤销后验证追加合并模式：保留当前 phone(view)，并补齐源角色的 remark(edit)
    await click(view.root, '放弃更改');
    await click(view.root, '从角色复制');
    permApiMocks.queryRoleFields.mockResolvedValueOnce({ data: sourceVo });
    const modal2 = all(view.root).find((item) => item.type === 'a-modal')!;
    all(modal2).find((item) => item.type === 'a-select')!.props['onUpdate:value']('20');
    all(modal2).find((item) => item.type === 'a-radio-group')!.props['onUpdate:value']('merge');
    await settle();
    await click(modal2, '确定');
    expect(permissionApi.updateRoleFields).not.toHaveBeenCalled();
    expect(
      all(view.root).find((item) => item.type === 'a-checkbox' && item.props['data-field'] === 'phone' && item.props['data-action'] === 'view')?.props.checked
    ).toBe(true);
    expect(
      all(view.root).find((item) => item.type === 'a-checkbox' && item.props['data-field'] === 'remark' && item.props['data-action'] === 'edit')?.props.checked
    ).toBe(true);

    // 切换角色后，过期复制响应必须被丢弃
    await click(view.root, '从角色复制');
    let resolveStaleCopy!: (val: unknown) => void;
    permApiMocks.queryRoleFields.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStaleCopy = resolve;
        })
    );
    const modal3 = all(view.root).find((item) => item.type === 'a-modal')!;
    all(modal3).find((item) => item.type === 'a-select')!.props['onUpdate:value']('20');
    await settle();
    const confirmBtn = all(modal3).find((item) => item.type === 'a-button' && content(item).trim() === '确定')!;
    const copyPromise = confirmBtn.props.onClick();

    // 在复制请求未返回前切换目标角色到 20
    permApiMocks.queryRoleFields.mockResolvedValueOnce({ data: makeRoleFieldVo('20', false, false) });
    roleIdRef.value = '20';
    await settle();

    // 过期复制响应到达，不应污染角色 20
    resolveStaleCopy({ data: sourceVo });
    await copyPromise;
    await settle();
    await view.expandGroup('systemUser');
    expect(
      all(view.root).find((item) => item.type === 'a-checkbox' && item.props['data-field'] === 'remark' && item.props['data-action'] === 'edit')?.props.checked
    ).toBe(false);
  });
});
