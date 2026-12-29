/*
 * 关联页面与选人组件（表格选人、下拉、角色成员、消息选人、部门管理）字段权限单元测试
 *
 * @author lzl
 * @date 2026-12-21
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as VueRuntime from 'vue';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import { Modal } from 'ant-design-vue';
import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
import TableOperator from '/@/components/support/table-operator/index.vue';
import TableColumnModal from '/@/components/support/table-operator/table-column-modal.vue';
import UserTableSelectModal from '../index.vue';
import { FLAG_NUMBER_ENUM } from '/@/constants/common-const';
import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
import enumPlugin from '/@/plugins/enum-plugin';
import UserSelect from '/@/components/system/user-select/index.vue';
import RoleUserList from '/@/views/system/role/components/role-user-list/index.vue';
import MessageReceiverModal from '/@/views/support/message/components/message-receiver-modal.vue';
import MessageSendForm from '/@/views/support/message/components/message-send-form.vue';
import DepartmentList from '/@/views/system/department/list.vue';
import DepartmentForm from '/@/views/system/department/form.vue';
import { deleteRequest, getRequest, putRequest } from '/@/lib/axios';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';

const storeState = vi.hoisted(() => ({
  token: 'token-rel-1',
  permissionsReady: true,
  permissions: new Set<string>(),
  viewFields: new Set<string>(),
  editFields: new Set<string>(),
  version: 0,
}));

const sessionMocks = vi.hoisted(() => ({
  generation: 1,
  reportSessionCleanupIncomplete: vi.fn(),
}));

vi.mock('/@/lib/axios', () => ({
  getRequest: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  deleteRequest: vi.fn(),
  putEncryptRequest: vi.fn(),
}));

vi.mock('/@/store/modules/system/user', async () => {
  const { reactive: makeReactive } = await import('vue');
  const reactiveState = makeReactive(storeState);
  return {
    useUserStore: () => ({
      get getToken() {
        return reactiveState.token;
      },
      get permissionsReady() {
        return reactiveState.permissionsReady;
      },
      hasPermission: (permission: string) => {
        void reactiveState.version;
        return reactiveState.permissions.has(permission);
      },
      canViewField: (_resource: string, fieldCode: string) => {
        void reactiveState.version;
        return reactiveState.permissionsReady && reactiveState.viewFields.has(fieldCode);
      },
      canEditField: (_resource: string, fieldCode: string) => {
        void reactiveState.version;
        return reactiveState.permissionsReady && reactiveState.editFields.has(fieldCode);
      },
    }),
    __reactiveState: reactiveState,
  };
});

vi.mock('/@/lib/session-response', () => ({
  captureSession: (token?: string) => ({ token: token ?? storeState.token, generation: sessionMocks.generation }),
  isCurrentSession: (snapshot: { token: string; generation: number }, token?: string) =>
    snapshot.token === (token ?? storeState.token) && snapshot.generation === sessionMocks.generation,
  readSaveFailure: (error: any) => ({
    code: error?.data?.code ?? error?.code,
    failedUserIds: error?.data?.data?.failedUserIds ?? [],
    msg: error?.data?.msg ?? error?.message,
  }),
  reportSessionCleanupIncomplete: sessionMocks.reportSessionCleanupIncomplete,
}));

vi.mock('/@/components/framework/loading', () => ({ Loading: { show: vi.fn(), hide: vi.fn() } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/app-config', () => ({
  useAppConfigStore: () => ({ startFullScreen: vi.fn(), exitFullScreen: vi.fn() }),
}));
vi.mock('sortablejs', () => ({ default: { create: vi.fn() } }));

vi.mock('/@/components/framework/record-panel/index.vue', () => import('/@/views/system/__tests__/record-panel-stub'));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) },
  message: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
  Modal: { confirm: vi.fn() },
}));

vi.mock('/@/components/system/department-tree-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      inheritAttrs: false,
      setup(_props, { attrs, expose }) {
        expose({ queryDepartmentTree: vi.fn() });
        return () => createH('department-tree-select', attrs);
      },
    }),
  };
});

vi.mock('/@/components/system/common-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      inheritAttrs: false,
      setup(_props, { attrs }) {
        return () => createH('common-select', attrs);
      },
    }),
  };
});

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

ensureClientRender(RecordPreview as Record<string, any>, '../../../framework/record-list/record-preview.vue');
ensureClientRender(BooleanSelect as Record<string, any>, '../../../framework/boolean-select/index.vue');
ensureClientRender(TableOperator as Record<string, any>, '../../../support/table-operator/index.vue');
ensureClientRender(TableColumnModal as Record<string, any>, '../../../support/table-operator/table-column-modal.vue');
ensureClientRender(UserTableSelectModal as Record<string, any>, '../index.vue');
ensureClientRender(UserSelect as Record<string, any>, '../../user-select/index.vue');
ensureClientRender(RoleUserList as Record<string, any>, '../../../../views/system/role/components/role-user-list/index.vue');
ensureClientRender(
  MessageReceiverModal as Record<string, any>,
  '../../../../views/support/message/components/message-receiver-modal.vue'
);
ensureClientRender(MessageSendForm as Record<string, any>, '../../../../views/support/message/components/message-send-form.vue');
ensureClientRender(DepartmentList as Record<string, any>, '../../../../views/system/department/list.vue');
ensureClientRender(DepartmentForm as Record<string, any>, '../../../../views/system/department/form.vue');

const cleanups: (() => void)[] = [];

async function syncStore(patch: {
  token?: string;
  permissionsReady?: boolean;
  permissions?: string[];
  viewFields?: string[];
  editFields?: string[];
}) {
  const mod = (await import('/@/store/modules/system/user')) as unknown as { __reactiveState: typeof storeState };
  const target = mod.__reactiveState;
  if (patch.token !== undefined) target.token = patch.token;
  if (patch.permissionsReady !== undefined) target.permissionsReady = patch.permissionsReady;
  if (patch.permissions !== undefined) target.permissions = new Set(patch.permissions);
  if (patch.viewFields !== undefined) target.viewFields = new Set(patch.viewFields);
  if (patch.editFields !== undefined) target.editFields = new Set(patch.editFields);
  target.version += 1;
}

function registerAntStubs(app: ReturnType<typeof renderer.createApp>) {
  app.use(enumPlugin, { FLAG_NUMBER_ENUM });
  app.provide(ssrContextKey, { modules: new Set() });
  app.directive('privilege', () => {});
  app.config.globalProperties.$privilege = (perm: string) => storeState.permissions.has(perm);
  for (const name of [
    'a-row',
    'a-col',
    'a-form-item',
    'a-space',
    'a-card',
    'a-button',
    'a-input',
    'a-input-number',
    'a-textarea',
    'a-select',
    'a-select-option',
    'a-pagination',
    'a-tag',
    'a-switch',
    'a-empty',
    'a-descriptions',
    'a-descriptions-item',
    'a-tooltip',
    'a-alert',
    'SearchOutlined',
    'ReloadOutlined',
    'PlusOutlined',
    'fullscreen-outlined',
    'fullscreen-exit-outlined',
    'redo-outlined',
    'setting-outlined',
    'smile-outlined',
    'pushpin-outlined',
    'drag-outlined',
  ]) {
    app.component(name, container(name));
  }
  app.component(
    'a-modal',
    defineComponent({
      inheritAttrs: false,
      setup(_props, { slots, attrs }) {
        return () => (attrs.open ? h('a-modal', attrs, [...(slots.default?.() || []), ...(slots.footer?.() || [])]) : null);
      },
    })
  );
  app.component(
    'a-table',
    defineComponent({
      props: ['dataSource', 'columns', 'rowSelection'],
      setup:
        (props, { slots, attrs }) =>
        () =>
          h(
            'a-table',
            { ...attrs, rows: props.dataSource, columns: props.columns, rowSelection: props.rowSelection },
            (props.dataSource || []).flatMap((row: Record<string, unknown>) =>
              (props.columns || []).map((column: any) =>
                h(
                  'cell',
                  { field: column.dataIndex },
                  slots.bodyCell?.({ text: row[column.dataIndex], record: row, column }) || String(row[column.dataIndex] ?? '')
                )
              )
            )
          ),
    })
  );
  app.component(
    'a-form',
    defineComponent({
      props: ['model', 'rules'],
      setup(props, { slots, expose, attrs }) {
        expose({
          clearValidate: vi.fn(),
          validate: vi.fn().mockResolvedValue(undefined),
          validateFields: vi.fn().mockResolvedValue(undefined),
        });
        return () => h('form', { ...attrs, model: props.model, rules: props.rules }, slots.default?.());
      },
    })
  );
}

beforeEach(async () => {
  await syncStore({
    token: 'token-rel-1',
    permissionsReady: true,
    permissions: [
      'system:user:query',
      'system:user:disabled',
      'system:role:query',
      'system:role:user:add',
      'system:role:user:delete',
      'system:role:user:batch:delete',
      'system:message:send',
      'system:department:query',
      'system:department:add',
      'system:department:update',
      'system:department:delete',
      'support:tableColumn:query',
    ],
    viewFields: ['realName', 'phone', 'gender', 'username', 'departmentId', 'disabledFlag'],
    editFields: ['disabledFlag'],
  });
  sessionMocks.generation = 1;
});

afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.clearAllMocks();
});

describe('表格选人、人员下拉与消息选人字段权限', () => {
  it('UserTableSelectModal 使用精简部门树，按查看权过滤列和选中标签，无字段查看权时隐藏人员标识', async () => {
    vi.mocked(getRequest).mockResolvedValue({
      data: {
        list: [{ id: '8001', realName: '隐藏姓名', phone: '138****0001', departmentName: '财务部', disabledFlag: undefined }],
        total: 1,
      },
    } as never);
    // 没有任何字段查看权且无部门管理查询权
    await syncStore({
      permissions: ['system:user:query'],
      viewFields: [],
      editFields: [],
    });

    const onSelectData = vi.fn();
    const root = node('root');
    const app = renderer.createApp(UserTableSelectModal, { replaceSelection: true, onSelectData });
    registerAntStubs(app);
    const modal = app.mount(root) as unknown as { showModal: (ids?: string[], names?: string[]) => Promise<void> };
    cleanups.push(() => app.unmount());

    // 即使传入了历史名称，无权时也改用占位符
    await modal.showModal(['8001'], ['历史姓名']);
    await settle();

    expect(all(root).find((item) => item.type === 'department-tree-select')!.props.source).toBe('options');
    expect(all(root).find((item) => item.type === 'a-select' && item.props.placeholder === '请选择状态')!.props['allow-clear']).toBe(true);
    const table = all(root).find((item) => item.type === 'a-table')!;
    expect((table.props.columns as Array<{ dataIndex: string }>).map((col) => col.dataIndex)).toEqual(['hiddenPerson']);
    expect(content(root)).not.toContain('隐藏姓名');
    expect(content(root)).not.toContain('138****0001');

    table.props.rowSelection.onChange(['8001'], [{ id: '8001', realName: '隐藏姓名', phone: '138****0001' }]);
    await settle();
    all(root).find((item) => item.type === 'record-panel')!.props.onOk();
    await settle();

    expect(onSelectData).toHaveBeenCalledWith(['8001'], ['—']);
  });

  it('UserSelect 仅按可见姓名与部门拼接下拉文案，不出现 undefined 或隐藏字段', async () => {
    vi.mocked(getRequest).mockResolvedValue({
      data: [
        { id: '7001', realName: '王敏', departmentName: '运营部' },
        { id: '7002', departmentName: '研发部' },
      ],
    } as never);

    // 仅允许查看部门、不能查看姓名
    await syncStore({ viewFields: ['departmentId'] });
    const root = node('root');
    const app = renderer.createApp(UserSelect);
    registerAntStubs(app);
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();

    const options = all(root)
      .filter((item) => item.type === 'a-select-option')
      .map((item) => content(item).trim());
    expect(options).toEqual(['运营部', '研发部']);
    expect(options.join(',')).not.toContain('王敏');
    expect(options.join(',')).not.toContain('undefined');

    // 撤销全部查看权时仅显示 ID
    await syncStore({ viewFields: [] });
    await settle();
    const idOnlyOptions = all(root)
      .filter((item) => item.type === 'a-select-option')
      .map((item) => content(item).trim());
    expect(idOnlyOptions).toEqual(['—', '—']);
  });

  it('消息选人弹窗与发送表单按查看权过滤列和选中标签，取消不覆盖，撤权后标签隐藏人员标识', async () => {
    vi.mocked(getRequest).mockResolvedValue({
      data: {
        list: [{ id: '6001', realName: '保密人', phone: '139****6001' }],
        total: 1,
      },
    } as never);

    // 只允许看手机号、不可看姓名
    await syncStore({ viewFields: ['phone'] });
    const root = node('root');
    const app = renderer.createApp(MessageSendForm);
    registerAntStubs(app);
    const sendForm = app.mount(root) as unknown as { show: () => void };
    cleanups.push(() => app.unmount());

    sendForm.show();
    await settle();
    await click(root, '选择接收人');

    const receiverTable = all(root).find((item) => item.type === 'a-table')!;
    expect((receiverTable.props.columns as Array<{ dataIndex: string }>).map((col) => col.dataIndex)).toEqual(['phone']);
    receiverTable.props.rowSelection.onChange(['6001'], [{ id: '6001', realName: '保密人', phone: '139****6001' }]);
    await settle();

    // 点确定写入手机号标签，不泄露保密姓名
    const receiver = all(root).find(item => item.props.title === '推送人' && item.props.open)!;
    expect(receiver.props.onOk).toBeTypeOf('function');
    receiver.props.onOk();
    await settle();
    expect(content(root)).toContain('139****6001');
    expect(content(root)).not.toContain('保密人');

    // 撤销手机号查看权后，表单展示的已选接收人标签自动改用占位符
    await syncStore({ viewFields: [] });
    await settle();
    expect(content(root)).not.toContain('6001');
    expect(content(root)).not.toContain('139****6001');
  });
});

describe('角色成员与部门管理字段权限', () => {
  it('角色成员过滤隐藏列、限制启停字段权、保留成员增删并在 30039/超时后重查', async () => {
    // 故意不授予员工 roleIdList 修改权，验证角色成员分配沿用原分配权限
    await syncStore({
      viewFields: ['realName', 'disabledFlag'],
      editFields: [],
    });
    vi.mocked(getRequest).mockImplementation((url: string) => {
      if (url === '/admin/role/user/page') {
        return Promise.resolve({
          data: {
            list: [{ id: '5001', realName: '陈晨', phone: '138****5001', disabledFlag: false }],
            total: 1,
          },
        }) as never;
      }
      if (url.startsWith('/admin/role/user/list/')) {
        return Promise.resolve({ data: [{ id: '5001' }] }) as never;
      }
      return Promise.resolve({ data: { list: [], total: 0 } }) as never;
    });

    const selectRoleId = ref('900');
    const root = node('root');
    const app = renderer.createApp(RoleUserList);
    app.provide('selectRoleId', selectRoleId);
    registerAntStubs(app);
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();

    const table = all(root).find((item) => item.type === 'a-table')!;
    expect((table.props.columns as Array<{ dataIndex: string }>).map((col) => col.dataIndex)).toEqual([
      'realName',
      'disabledFlag',
    ]);
    // 无 disabledFlag 修改权时，定位行后仍禁止启停。
    table.props.customRow(table.props.rows[0]).onClick({ detail: 1 });
    await settle();
    expect(all(root).filter(item => item.type === 'a-switch')).toHaveLength(0);
    expect(all(root).find(item => item.type === 'a-button' && content(item).trim() === '禁用')!.props.disabled).toBe(true);

    // 移除角色成员收到 30039：报告清理未完成并重查成员列表
    vi.mocked(deleteRequest).mockRejectedValueOnce({
      data: { code: 30039, data: { failedUserIds: ['5001'] } },
    });
    const removeLink = all(root).find((item) => item.type === 'a-button' && content(item).trim() === '移除')!;
    removeLink.props.onClick();
    await vi.mocked(Modal.confirm).mock.lastCall![0].onOk!();
    await settle();

    expect(deleteRequest).toHaveBeenCalledWith('/admin/role/user', { userId: '5001', roleId: '900' });
    expect(sessionMocks.reportSessionCleanupIncomplete).toHaveBeenCalledWith(
      ['5001'],
      expect.objectContaining({ mode: 'saved' })
    );
    expect(
      vi.mocked(getRequest).mock.calls.filter(([url]) => url === '/admin/role/user/page').length
    ).toBeGreaterThanOrEqual(2);
  });

  it('部门列表无姓名权时隐藏负责人列且个人列设置无法恢复；部门表单在无姓名权或负责人越界时改备注保留原 managerId', async () => {
    vi.mocked(getRequest).mockImplementation((url: string) => {
      if (url === '/admin/department/tree') {
        return Promise.resolve({
          data: [{ id: '10', parentId: '0', departmentName: '技术部', managerId: '9001', sort: 1, remark: '旧备注' }],
        }) as never;
      }
      if (url.startsWith('/admin/tableColumn/')) {
        return Promise.resolve({
          data: JSON.stringify([
            { columnKey: 'departmentName', sort: 1, showFlag: true },
            { columnKey: 'managerName', sort: 2, showFlag: true },
          ]),
        }) as never;
      }
      return Promise.resolve({ data: null }) as never;
    });
    vi.mocked(putRequest).mockResolvedValue({ data: null } as never);

    // 场景 1：无 realName 查看权
    await syncStore({ viewFields: [] });
    const listRoot = node('root');
    const listApp = renderer.createApp(DepartmentList);
    registerAntStubs(listApp);
    listApp.mount(listRoot);
    cleanups.push(() => listApp.unmount());
    await settle();

    const deptTable = all(listRoot).find((item) => item.type === 'a-table')!;
    expect((deptTable.props.columns as Array<{ dataIndex: string }>).map((col) => col.dataIndex)).not.toContain('managerName');

    // 打开部门编辑表单：无姓名权改备注保存，不解除 managerId 关联，且上级部门树保持管理树（无 source="options"）
    const formRoot = node('root');
    const formApp = renderer.createApp(DepartmentForm);
    registerAntStubs(formApp);
    const deptForm = formApp.mount(formRoot) as unknown as {
      show: (row?: Record<string, unknown>) => void;
    };
    cleanups.push(() => formApp.unmount());

    deptForm.show({ id: '10', parentId: '0', departmentName: '技术部', managerId: '9001', remark: '旧备注', sort: 1 });
    await settle();
    expect(all(formRoot).find((item) => item.type === 'department-tree-select')!.props.source).toBeUndefined();
    const formModel = all(formRoot).find((item) => item.type === 'form')!.props.model;
    // 不回填原隐藏 managerId 给下拉避免暴露或补名
    expect(formModel.managerId).toBeUndefined();
    formModel.remark = '无姓名权修改备注';
    await settle();
    await click(formRoot, '保存');

    expect(putRequest).toHaveBeenLastCalledWith(
      '/admin/department/10',
      expect.objectContaining({ id: '10', managerId: '9001', remark: '无姓名权修改备注' })
    );

    // 场景 2：有 realName 查看权，但负责人越界导致服务端省略 managerName；列表显示 -，表单改备注保留原 managerId
    await syncStore({ viewFields: ['realName'] });
    await settle();
    const deptTableWithPerm = all(listRoot).find((item) => item.type === 'a-table')!;
    expect((deptTableWithPerm.props.columns as Array<{ dataIndex: string }>).map((col) => col.dataIndex)).toContain('managerName');
    const managerCell = all(deptTableWithPerm).find((item) => item.type === 'cell' && item.props.field === 'managerName')!;
    expect(content(managerCell).trim()).toBe('-');

    deptForm.show({ id: '10', parentId: '0', departmentName: '技术部', managerId: '9002', remark: '旧备注', sort: 1 });
    await settle();
    const formModel2 = all(formRoot).find((item) => item.type === 'form')!.props.model;
    expect(formModel2.managerId).toBeUndefined();
    formModel2.remark = '越界负责人修改备注';
    await settle();
    await click(formRoot, '保存');

    expect(putRequest).toHaveBeenLastCalledWith(
      '/admin/department/10',
      expect.objectContaining({ id: '10', managerId: '9002', remark: '越界负责人修改备注' })
    );
  });
});
