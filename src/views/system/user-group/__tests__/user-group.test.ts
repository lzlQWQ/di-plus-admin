/*
 * 用户分组管理与 UserTableSelectModal USER 域扩展单元测试
 *
 * @author lzl
 * @date 2026-12-09
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as VueRuntime from 'vue';
import { defineComponent, h, ssrContextKey } from 'vue';
import { Modal } from 'ant-design-vue';
import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
import UserGroupList from '../list.vue';
import RecordSection from '../../../../components/framework/record-panel/record-section.vue';
import UserGroupForm from '../form.vue';
import GroupMemberList from '../components/group-member-list.vue';
import UserTableSelectModal from '/@/components/system/user-table-select-modal/index.vue';
import { userGroupApi } from '/@/api/system/user-group/user-group-api';
import { COMMON_SELECT_LOADER_MAP } from '/@/components/system/common-select/loaders';
import allConstants from '/@/constants/index';
import userGroupConst, { USER_GROUP_STATUS_ENUM } from '/@/constants/system/user-group-const';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';

const userState = vi.hoisted(() => ({
  token: 'token-group-1',
  permissionsReady: true,
  allow: (_permission: string): boolean => true,
  allowViewField: (_resource: string, _field: string): boolean => true,
  allowEditField: (_resource: string, _field: string): boolean => true,
  administratorFlag: true,
}));

const sessionState = vi.hoisted(() => ({
  generation: 1,
}));

vi.mock('/@/lib/session-response', () => ({
  captureSession: (token?: string) => ({ token: token ?? userState.token, generation: sessionState.generation }),
  isCurrentSession: (snapshot: { token: string; generation: number }, token?: string) =>
    snapshot.token === (token ?? userState.token) && snapshot.generation === sessionState.generation,
  readSaveFailure: (error: any) => ({
    code: error?.data?.code ?? error?.code,
    failedUserIds: error?.data?.data?.failedUserIds ?? [],
    msg: error?.data?.msg ?? error?.message,
  }),
  reportSessionCleanupIncomplete: vi.fn(),
}));

vi.mock('/@/lib/axios', () => ({
  getRequest: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  deleteRequest: vi.fn(),
  getDownload: vi.fn(),
}));

vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    get getToken() {
      return userState.token;
    },
    get permissionsReady() {
      return userState.permissionsReady;
    },
    hasPermission: (permission: string) => userState.allow(permission),
    canViewField: (resource: string, field: string) => userState.allowViewField(resource, field),
    canEditField: (resource: string, field: string) => userState.allowEditField(resource, field),
    administratorFlag: userState.administratorFlag,
  }),
}));

vi.mock('/@/lib/error-reporter', () => ({
  errorReporter: { captureError: vi.fn() },
}));

vi.mock('@ant-design/icons-vue', () => ({
  PlusOutlined: { render: () => null },
  ReloadOutlined: { render: () => null },
  SearchOutlined: { render: () => null },
  UserAddOutlined: { render: () => null },
}));

vi.mock('/@/components/framework/record-panel/index.vue', () => import('/@/views/system/__tests__/record-panel-stub'));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) },
  message: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  Modal: { confirm: vi.fn() },
}));

vi.mock('/@/components/framework/record-list/record-header.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return { default: defineComponent({ inheritAttrs: false, setup: (_, { attrs }) => () => h('record-header', attrs) }) };
});

vi.mock('/@/components/framework/enum-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return { default: dc({ inheritAttrs: false, setup: (_p, { attrs }) => () => createH('enum-select', attrs) }) };
});

vi.mock('/@/components/framework/enum-radio/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return { default: dc({ inheritAttrs: false, setup: (_p, { attrs }) => () => createH('enum-radio', attrs) }) };
});

vi.mock('/@/components/framework/enum-tag/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return { default: dc({ inheritAttrs: false, setup: (_p, { attrs }) => () => createH('enum-tag', attrs) }) };
});

vi.mock('/@/components/system/department-tree-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return { default: dc({ inheritAttrs: false, setup: (_p, { attrs }) => () => createH('department-tree-select', attrs) }) };
});

vi.mock('/@/components/system/common-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return { default: dc({ inheritAttrs: false, setup: (_p, { attrs }) => () => createH('common-select', attrs) }) };
});

vi.mock('/@/components/support/table-operator/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return { default: dc({ inheritAttrs: false, setup: (_p, { attrs }) => () => createH('table-operator', attrs) }) };
});

const cleanups: (() => void)[] = [];
const testDir = dirname(fileURLToPath(import.meta.url));
let validateDelay: (() => Promise<void>) | undefined;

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

ensureClientRender(RecordPreview as Record<string, any>, '../../../../components/framework/record-list/record-preview.vue');
ensureClientRender(UserGroupList as Record<string, any>, '../list.vue');
ensureClientRender(RecordSection as Record<string, any>, '../../../../components/framework/record-panel/record-section.vue');
ensureClientRender(UserGroupForm as Record<string, any>, '../form.vue');
ensureClientRender(GroupMemberList as Record<string, any>, '../components/group-member-list.vue');
ensureClientRender(UserTableSelectModal as Record<string, any>, '../../../../components/system/user-table-select-modal/index.vue');

function registerAntStubs(app: ReturnType<typeof renderer.createApp>) {
  app.provide(ssrContextKey, { modules: new Set() });
  app.directive('privilege', () => {});
  for (const name of [
    'a-row',
    'a-col',
    'a-alert',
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
    'a-popconfirm',
    'SearchOutlined',
    'ReloadOutlined',
  ]) {
    app.component(name, container(name));
  }
  app.component(
    'a-drawer',
    defineComponent({
      inheritAttrs: false,
      setup(_props, { slots, attrs }) {
        return () => (attrs.open ? h('a-drawer', attrs, [...(slots.default?.() || []), ...(slots.footer?.() || [])]) : null);
      },
    })
  );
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
      props: ['dataSource', 'columns'],
      setup:
        (props, { slots, attrs }) =>
        () =>
          h(
            'a-table',
            { ...attrs, rows: props.dataSource, columns: props.columns },
            [
              ...(props.columns || []).map((column: any) => slots.headerCell?.({ column })),
              ...(props.dataSource || []).flatMap((row: Record<string, unknown>) =>
              (props.columns || []).map((column: any) =>
                h(
                  'cell',
                  { field: column.dataIndex },
                  slots.bodyCell?.({ text: row[column.dataIndex], record: row, column }) || String(row[column.dataIndex] ?? '')
                )
              )
            )]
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
          async validateFields() {
            if (validateDelay) await validateDelay();
            const rulesMap = (props.rules || {}) as Record<string, Array<Record<string, any>>>;
            for (const [field, fieldRules] of Object.entries(rulesMap)) {
              const value = props.model?.[field];
              for (const rule of fieldRules) {
                if (rule.validator) {
                  await rule.validator(rule, value);
                } else if (rule.required) {
                  const empty =
                    value === undefined || value === null || value === '' || (rule.whitespace && typeof value === 'string' && value.trim() === '');
                  if (empty) throw new Error(rule.message || `${field} required`);
                }
              }
            }
          },
        });
        return () => h('form', { ...attrs, model: props.model, rules: props.rules }, slots.default?.());
      },
    })
  );
}

const sampleGroup = {
  id: '1900000000000000101',
  groupName: '高潜体检人群',
  remark: '用于定向发券',
  sortOrder: 10,
  status: 1,
  memberCount: 2,
  createTime: '2026-12-09 09:00:00',
};

beforeEach(() => {
  userState.token = 'token-group-1';
  userState.permissionsReady = true;
  userState.allow = () => true;
  userState.allowViewField = () => true;
  userState.allowEditField = () => true;
  userState.administratorFlag = true;
  sessionState.generation = 1;
  validateDelay = undefined;
});

afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
  vi.clearAllMocks();
});

describe('用户分组常量、表格 ID、API 与 CommonSelect loader 契约', () => {
  it('注册 USER_GROUP 表格 ID 与全局枚举常量', () => {
    expect(TABLE_ID_CONST.SYSTEM.USER_GROUP).toBe(10006);
    expect(userGroupConst.USER_GROUP_STATUS_ENUM).toBe(USER_GROUP_STATUS_ENUM);
    expect(allConstants.USER_GROUP_STATUS_ENUM).toBe(USER_GROUP_STATUS_ENUM);
  });

  it('用户分组接口路径与方法严格匹配契约且保留字符串主键', async () => {
    const groupId = '1900000000000000101';
    const userId = '1900000000000000901';
    vi.mocked(getRequest).mockResolvedValue({ data: { list: [], total: 0 } } as never);
    vi.mocked(postRequest).mockResolvedValue({ data: groupId } as never);
    vi.mocked(putRequest).mockResolvedValue({ data: undefined } as never);
    vi.mocked(deleteRequest).mockResolvedValue({ data: undefined } as never);

    await userGroupApi.queryPage({ pageNum: 1, pageSize: 10, groupName: '高潜', status: 1 });
    expect(getRequest).toHaveBeenLastCalledWith('/admin/system/user-groups/page', { pageNum: 1, pageSize: 10, groupName: '高潜', status: 1 });

    const options = [{ value: groupId, label: '高潜体检人群' }];
    vi.mocked(getRequest).mockResolvedValueOnce({ data: options } as never);
    expect(await COMMON_SELECT_LOADER_MAP.userGroup()).toBe(options);
    expect(getRequest).toHaveBeenLastCalledWith('/admin/system/user-groups/options');

    await userGroupApi.create({ groupName: '测试组', sortOrder: 0, status: 1 });
    expect(postRequest).toHaveBeenLastCalledWith('/admin/system/user-groups', { groupName: '测试组', sortOrder: 0, status: 1 });

    await userGroupApi.update({ id: groupId, groupName: '新组名', sortOrder: 1, status: 0 });
    expect(putRequest).toHaveBeenLastCalledWith('/admin/system/user-groups', { id: groupId, groupName: '新组名', sortOrder: 1, status: 0 });

    await userGroupApi.delete(groupId);
    expect(deleteRequest).toHaveBeenLastCalledWith(`/admin/system/user-groups/${groupId}`);

    await userGroupApi.queryMembersPage(groupId, { pageNum: 1, pageSize: 10, keywords: '138' });
    expect(getRequest).toHaveBeenLastCalledWith(`/admin/system/user-groups/${groupId}/members/page`, {
      pageNum: 1,
      pageSize: 10,
      keywords: '138',
    });

    await userGroupApi.addMembers(groupId, { userIds: [userId] });
    expect(postRequest).toHaveBeenLastCalledWith(`/admin/system/user-groups/${groupId}/members`, { userIds: [userId] });

    await userGroupApi.removeMember(groupId, userId);
    expect(deleteRequest).toHaveBeenLastCalledWith(`/admin/system/user-groups/${groupId}/members/${userId}`);
  });
});

describe('UserTableSelectModal 按部门筛选与启用过滤', () => {
  it('支持按部门筛选并展示所属部门列，enabledOnly 模式下仅查询启用用户', async () => {
    vi.mocked(getRequest).mockResolvedValue({
      data: {
        list: [{ id: '1900000000000000901', realName: '林敏', phone: '138****0001', departmentName: '研发部', disabledFlag: false }],
        total: 1,
      },
    } as never);

    const root = node('root');
    const app = renderer.createApp(UserTableSelectModal, { enabledOnly: true, replaceSelection: true });
    registerAntStubs(app);
    const instance = app.mount(root) as unknown as { showModal: (ids?: string[], names?: string[]) => Promise<void> };
    cleanups.push(() => app.unmount());

    await instance.showModal();
    await settle();

    expect(getRequest).toHaveBeenLastCalledWith('/admin/user/page', expect.objectContaining({ disabledFlag: false }));
    const deptSelect = all(root).find((item) => item.type === 'department-tree-select');
    expect(deptSelect).toBeDefined();
    expect(deptSelect!.props.source).toBe('options');

    const tableCols = all(root).find((item) => item.type === 'a-table')!.props.columns as Array<{ dataIndex: string }>;
    expect(tableCols.map((c) => c.dataIndex)).toEqual(['realName', 'phone', 'gender', 'username', 'departmentName', 'disabledFlag']);
    expect(content(root)).toContain('138****0001');
  });
});

describe('用户分组列表、表单防连点与成员列表', () => {
  it('表头排序与筛选均从第一页联查，重置清空表头，重新查询不携带上页勾选', async () => {
    vi.mocked(getRequest).mockImplementation(async () => ({ data: { list: [{ ...sampleGroup }], total: 21 } }) as never);
    const root = node('root');
    const app = renderer.createApp(UserGroupList);
    registerAntStubs(app);
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();
    const table = all(root).find(item => item.type === 'a-table')!;
    const pagination = all(root).find(item => item.type === 'a-pagination')!;
    const header = () => all(root).find(item => item.type === 'record-header' && item.props.field === 'groupName')!;
    pagination.props['onUpdate:current'](2);
    await pagination.props.onChange();
    await settle();
    expect(getRequest).toHaveBeenLastCalledWith('/admin/system/user-groups/page', expect.objectContaining({ pageNum: 2 }));
    table.props.rowSelection.onChange([sampleGroup.id]);
    await settle();
    expect(table.props.rowSelection.selectedRowKeys).toEqual([sampleGroup.id]);
    header().props.onSort();
    await settle();
    expect(table.props.rowSelection.selectedRowKeys).toEqual([]);
    expect(getRequest).toHaveBeenLastCalledWith('/admin/system/user-groups/page', expect.objectContaining({
      pageNum: 1,
      headerSort: { field: 'groupName', asc: true },
    }));
    header().props.onFilter('高潜');
    await settle();
    expect(getRequest).toHaveBeenLastCalledWith('/admin/system/user-groups/page', expect.objectContaining({
      pageNum: 1,
      headerSort: { field: 'groupName', asc: true },
      headerFilters: [{ field: 'groupName', value: '高潜' }],
    }));
    all(root).find(item => item.type === 'a-button' && content(item).trim() === '重置')!.props.onClick();
    await settle();
    expect(getRequest).toHaveBeenLastCalledWith('/admin/system/user-groups/page', expect.objectContaining({
      pageNum: 1, headerSort: undefined, headerFilters: undefined,
    }));
  });

  it('取消启停不提交，确认后只写入主键和目标状态并按当前条件刷新', async () => {
    vi.mocked(getRequest).mockResolvedValue({ data: { list: [{ ...sampleGroup }], total: 1 } } as never);
    const root = node('root');
    const app = renderer.createApp(UserGroupList);
    registerAntStubs(app);
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();
    const table = all(root).find(item => item.type === 'a-table')!;
    expect(table.props.columns.map((column: any) => column.dataIndex)).not.toContain('action');
    expect(all(root).filter(item => item.type === 'a-switch')).toHaveLength(0);
    table.props.customRow(table.props.rows[0]).onClick({ detail: 1 });
    await settle();
    const toggle = all(root).find(item => item.type === 'a-button' && content(item).trim() === '禁用')!;
    expect(toggle.props.disabled).toBe(false);
    expect(table.props.rowSelection.selectedRowKeys).toEqual([]);
    toggle.props.onClick();
    expect(Modal.confirm).toHaveBeenCalledOnce();
    const first = vi.mocked(Modal.confirm).mock.lastCall![0];
    expect(first.content).toContain(sampleGroup.groupName);
    first.onCancel!();
    expect(putRequest).not.toHaveBeenCalled();
    toggle.props.onClick();
    vi.mocked(Modal.confirm).mock.lastCall![0].onOk!();
    await settle();
    expect(putRequest).toHaveBeenCalledOnce();
    expect(putRequest).toHaveBeenCalledWith('/admin/system/user-groups/status', { id: sampleGroup.id, status: 0 });
    expect(getRequest).toHaveBeenCalledTimes(2);
  });

  it('分组启停及删除按单勾目标确认，换选、刷新或切换会话后旧确认无效', async () => {
    const second = { ...sampleGroup, id: '1900000000000000102', groupName: '第二组', memberCount: 0 };
    vi.mocked(getRequest).mockImplementation(async () => ({ data: { list: [{ ...sampleGroup }, { ...second }], total: 2 } }) as never);
    const root = node('root');
    const app = renderer.createApp(UserGroupList);
    registerAntStubs(app);
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();
    const table = all(root).find(item => item.type === 'a-table')!;
    const open = (name: string) => {
      const button = all(root).find(item => item.type === 'a-button' && content(item).trim() === name)!;
      expect(button.props.disabled).toBe(false);
      button.props.onClick();
      return vi.mocked(Modal.confirm).mock.lastCall![0];
    };
    table.props.customRow(table.props.rows[0]).onClick({ detail: 1 });
    await settle();
    table.props.rowSelection.onChange([second.id]);
    await settle();
    const toggle = open('禁用');
    expect(toggle.content).toContain(second.groupName);
    table.props.rowSelection.onChange([]);
    await settle();
    await toggle.onOk!();
    expect(putRequest).not.toHaveBeenCalled();
    table.props.rowSelection.onChange([second.id]);
    await settle();
    const pending = open('删除');
    expect(pending.title).toContain(second.groupName);
    await all(root).find(item => item.type === 'a-pagination')!.props.onChange();
    await settle();
    await pending.onOk!();
    expect(deleteRequest).not.toHaveBeenCalled();
    const stale = open('禁用');
    sessionState.generation++;
    await stale.onOk!();
    expect(putRequest).not.toHaveBeenCalled();
  });

  it('列表页绑定 USER_GROUP 表格 ID，非空分组禁用删除按钮，无权限时隐藏操作列', async () => {
    vi.mocked(getRequest).mockResolvedValue({
      data: {
        list: [sampleGroup, { ...sampleGroup, id: '1900000000000000102', groupName: '空分组', memberCount: 0 }],
        total: 2,
      },
    } as never);

    const root = node('root');
    const app = renderer.createApp(UserGroupList);
    registerAntStubs(app);
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();

    expect(all(root).find((item) => item.type === 'table-operator')!.props['table-id']).toBe(TABLE_ID_CONST.SYSTEM.USER_GROUP);
    const newBtn = all(root).find((item) => item.type === 'a-button' && content(item).trim() === '新建')!;
    expect(newBtn.props.size).toBeUndefined();

    const table = all(root).find(item => item.type === 'a-table')!;
    const remove = () => all(root).find(item => item.type === 'a-button' && content(item).trim() === '删除')!;
    expect(remove().props.disabled).toBe(true);
    table.props.customRow(table.props.rows[0]).onClick({ detail: 1 });
    await settle();
    expect(remove().props.disabled).toBe(true);
    expect(all(root).some(item => item.type === 'record-panel')).toBe(false);
    table.props.customRow(table.props.rows[0]).onDblclick({});
    await settle();
    expect(all(root).find(item => item.type === 'record-panel')?.props.title).toBe('用户分组详情');
    const currentForm = () => all(root).find(item => item.type === 'form' && item.props.model?.groupName !== undefined)!;
    expect(currentForm().props.model.groupName).toBe(sampleGroup.groupName);
    expect(currentForm().props.disabled).toBe(false);
    expect(getRequest).toHaveBeenCalledWith(
      `/admin/system/user-groups/${sampleGroup.id}/members/page`, expect.objectContaining({ pageNum: 1 })
    );
    expect(all(root).some(item => item.type === 'a-button' && content(item).trim() === '编辑')).toBe(false);
    currentForm().props.model.remark = '未保存的备注';
    await settle();
    table.props.customRow(table.props.rows[1]).onClick({ detail: 1 });
    await settle();
    expect(currentForm().props.model.groupName).toBe(sampleGroup.groupName);
    expect(currentForm().props.model.remark).toBe('未保存的备注');
    expect(remove().props.disabled).toBe(true);
    currentForm().props.model.remark = sampleGroup.remark || '';
    await settle();
    table.props.customRow(table.props.rows[1]).onClick({ detail: 1 });
    await settle();
    expect(remove().props.disabled).toBe(false);
    expect(currentForm().props.model.groupName).toBe('空分组');
    expect(currentForm().props.model.groupName).not.toBe(sampleGroup.groupName);
    table.props.rowSelection.onChange([sampleGroup.id]);
    await settle();
    expect(remove().props.disabled).toBe(true);
    expect(currentForm().props.model.groupName).toBe('空分组');

    vi.mocked(getRequest).mockClear();
    userState.allow = (permission) => permission === 'system:userGroup:query';
    const readonlyRoot = node('root');
    const readonlyApp = renderer.createApp(UserGroupList);
    registerAntStubs(readonlyApp);
    readonlyApp.mount(readonlyRoot);
    cleanups.push(() => readonlyApp.unmount());
    await settle();
    const readonlyTable = all(readonlyRoot).find(item => item.type === 'a-table')!;
    readonlyTable.props.customRow(readonlyTable.props.rows[0]).onDblclick({});
    await settle();
    const detail = all(readonlyRoot).find(item => item.type === 'record-panel')!;
    expect(all(detail).find(item => item.type === 'form')!.props.disabled).toBe(true);
    expect(content(detail)).not.toContain('分组成员');
    expect(getRequest).not.toHaveBeenCalledWith(expect.stringContaining('/members/page'), expect.anything());
    expect(all(detail).some(item => item.type === 'a-button' && content(item).trim() === '保存')).toBe(false);
    expect(putRequest).not.toHaveBeenCalled();

    vi.clearAllMocks();
    userState.allow = () => false;
    const noPermRoot = node('root');
    const noPermApp = renderer.createApp(UserGroupList);
    registerAntStubs(noPermApp);
    noPermApp.mount(noPermRoot);
    cleanups.push(() => noPermApp.unmount());
    await settle();
    expect(getRequest).not.toHaveBeenCalled();
    const cols = all(noPermRoot).find((item) => item.type === 'a-table')!.props.columns as Array<{ dataIndex: string }>;
    expect(cols.some((c) => c.dataIndex === 'action')).toBe(false);
  });

  it('保存新组后留在同组，继续修改只更新原主键，失去回读结果时不重建', async () => {
    userState.allow = (key) => key !== 'system:userGroup:member';
    vi.mocked(postRequest).mockResolvedValueOnce({ data: sampleGroup.id } as never);
    vi.mocked(getRequest).mockResolvedValueOnce({ data: { list: [sampleGroup], total: 1 } } as never)
      .mockRejectedValueOnce(new Error('read failed'));
    vi.mocked(putRequest).mockResolvedValueOnce({ data: null } as never);
    const root = node('root');
    const app = renderer.createApp(UserGroupForm);
    registerAntStubs(app);
    const instance = app.mount(root) as unknown as { showModal: () => void };
    cleanups.push(() => app.unmount());
    instance.showModal();
    await settle();
    const form = () => all(root).find(item => item.type === 'form')!.props;
    const save = () => all(root).find(item => item.type === 'a-button' && content(item).trim() === '保存');
    form().model.groupName = sampleGroup.groupName;
    await settle();
    await save()!.props.onClick();
    await settle();
    expect(form().model.id).toBe(sampleGroup.id);
    expect(form().model.sortOrder).toBe(sampleGroup.sortOrder);
    expect(all(root).find(item => item.type === 'record-panel')?.props.dirty).toBe(false);
    form().model.remark = '再次更新';
    await settle();
    await save()!.props.onClick();
    await settle();
    expect(postRequest).toHaveBeenCalledTimes(1);
    expect(putRequest).toHaveBeenCalledWith('/admin/system/user-groups', expect.objectContaining({ id: sampleGroup.id, remark: '再次更新' }));
    expect(form().disabled).toBe(true);
    expect(save()).toBeUndefined();
  });

  it('表单校验异步期置位 loading 防连点，校验失败无条件复位', async () => {
    let release!: () => void;
    let calls = 0;
    validateDelay = () => {
      calls += 1;
      return new Promise<void>((resolveFn) => {
        release = resolveFn;
      });
    };

    const root = node('root');
    const app = renderer.createApp(UserGroupForm);
    registerAntStubs(app);
    const instance = app.mount(root) as unknown as { showModal: (row?: typeof sampleGroup) => void };
    cleanups.push(() => app.unmount());

    instance.showModal();
    await settle();

    const okBtn = all(root).find((item) => item.type === 'a-button' && content(item).trim() === '保存')!;
    const p1 = okBtn.props.onClick();
    await settle();
    expect(okBtn.props.loading).toBe(true);
    const p2 = okBtn.props.onClick();
    expect(calls).toBe(1);

    release();
    await Promise.all([p1, p2]);
    await settle();

    expect(postRequest).not.toHaveBeenCalled();
    expect(okBtn.props.loading).toBe(false);

    // 校验分组名称(50)与备注(200)长度规则与后端/表结构契约一致
    const formNode = all(root).find((item) => item.type === 'form')!;
    expect(formNode.props.rules.groupName).toEqual(expect.arrayContaining([expect.objectContaining({ max: 50 })]));
    expect(formNode.props.rules.remark).toEqual(expect.arrayContaining([expect.objectContaining({ max: 200 })]));
    const nameInput = all(root).find((item) => item.type === 'a-input')!;
    const remarkInput = all(root).find((item) => item.type === 'a-textarea')!;
    expect(nameInput.props.maxlength).toBe(50);
    expect(remarkInput.props.maxlength).toBe(200);
  });

  it('成员列表加载分组成员列表并支持拉入与移出成员', async () => {
    const memberRow = {
      id: '1900000000000000501',
      userGroupId: sampleGroup.id,
      userId: '1900000000000000901',
      nickName: '林女士',
      actualName: '林敏',
      phone: '138****0001',
      status: 1,
      createTime: '2026-12-09 09:30:00',
    };
    const other = { ...memberRow, id: '1900000000000000502', userId: '1900000000000000902', actualName: '张琳' };
    vi.mocked(getRequest).mockResolvedValue({ data: { list: [memberRow, other], total: 2 } } as never);
    vi.mocked(deleteRequest).mockResolvedValue({ data: undefined } as never);

    const onReloadList = vi.fn();
    const root = node('root');
    const app = renderer.createApp(GroupMemberList, { group: sampleGroup, onReloadList });
    registerAntStubs(app);
    app.mount(root);
    cleanups.push(() => app.unmount());

    await settle();

    expect(getRequest).toHaveBeenCalledWith(
      `/admin/system/user-groups/${sampleGroup.id}/members/page`,
      expect.objectContaining({ pageNum: 1, pageSize: 10 })
    );
    expect(content(root)).toContain('138****0001');

    const memberTable = all(root).find(item => item.type === 'a-table')!;
    memberTable.props.customRow(memberTable.props.rows[0]).onClick({ detail: 1 });
    await settle();
    const popconfirm = all(root).find((item) => item.type === 'a-popconfirm')!;
    popconfirm.props.onOpenChange(true);
    await settle();
    expect(popconfirm.props.open).toBe(true);
    memberTable.props.rowSelection.onChange([other.id]);
    await settle();
    expect(popconfirm.props.open).toBe(false);
    await popconfirm.props.onConfirm();
    expect(deleteRequest).not.toHaveBeenCalled();
    memberTable.props.rowSelection.onChange([]);
    await settle();
    popconfirm.props.onOpenChange(true);
    await settle();
    await popconfirm.props.onConfirm();
    await settle();
    expect(deleteRequest).toHaveBeenCalledWith(`/admin/system/user-groups/${sampleGroup.id}/members/${memberRow.userId}`);
    expect(onReloadList).toHaveBeenCalledTimes(1);
  });

  it('成员列表按员工字段权限隐藏无权列，保留入组时间，缺失状态不推断启用且确认提示不泄露隐藏值', async () => {
    userState.allowViewField = (_resource, field) => field === 'disabledFlag';
    const memberRow = {
      id: '1900000000000000502',
      userGroupId: sampleGroup.id,
      userId: '1900000000000000902',
      nickName: '保密昵称',
      actualName: '保密姓名',
      phone: '139****9999',
      status: undefined,
      createTime: '2026-12-20 10:00:00',
    };
    vi.mocked(getRequest).mockResolvedValue({ data: { list: [memberRow], total: 1 } } as never);

    const root = node('root');
    const app = renderer.createApp(GroupMemberList, { group: sampleGroup });
    registerAntStubs(app);
    app.mount(root);
    cleanups.push(() => app.unmount());

    await settle();

    const tableCols = all(root).find((item) => item.type === 'a-table')!.props.columns as Array<{ dataIndex: string }>;
    expect(tableCols.map((c) => c.dataIndex)).toEqual(['status', 'createTime']);
    expect(content(root)).not.toContain('保密昵称');
    expect(content(root)).not.toContain('保密姓名');
    expect(content(root)).not.toContain('139****9999');
    expect(content(root)).toContain('2026-12-20 10:00:00');
    expect(all(root).find((item) => item.type === 'enum-tag')).toBeUndefined();

    const memberTable = all(root).find(item => item.type === 'a-table')!;
    memberTable.props.customRow(memberTable.props.rows[0]).onClick({ detail: 1 });
    await settle();
    const popconfirm = all(root).find((item) => item.type === 'a-popconfirm')!;
    expect(popconfirm.props.title).not.toContain(memberRow.userId);
    expect(popconfirm.props.title).not.toContain('保密姓名');
    expect(popconfirm.props.title).not.toContain('139****9999');
  });
});
