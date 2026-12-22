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
import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
import UserGroupList from '../list.vue';
import UserGroupForm from '../form.vue';
import GroupMemberDrawer from '../components/group-member-drawer.vue';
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

vi.mock('ant-design-vue', () => ({
  message: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  Modal: { confirm: vi.fn() },
}));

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

ensureClientRender(EnableSwitch as Record<string, any>, '../../../../components/framework/enable-switch/index.vue');
ensureClientRender(UserGroupList as Record<string, any>, '../list.vue');
ensureClientRender(UserGroupForm as Record<string, any>, '../form.vue');
ensureClientRender(GroupMemberDrawer as Record<string, any>, '../components/group-member-drawer.vue');
ensureClientRender(UserTableSelectModal as Record<string, any>, '../../../../components/system/user-table-select-modal/index.vue');

function registerAntStubs(app: ReturnType<typeof renderer.createApp>) {
  app.provide(ssrContextKey, { modules: new Set() });
  app.directive('privilege', () => {});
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
            { ...attrs, columns: props.columns },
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

describe('用户分组列表、表单防连点与成员管理抽屉', () => {
  it('取消启停不提交，确认后只写入主键和目标状态并按当前条件刷新', async () => {
    vi.mocked(getRequest).mockResolvedValue({ data: { list: [{ ...sampleGroup }], total: 1 } } as never);
    const root = node('root');
    const app = renderer.createApp(UserGroupList);
    registerAntStubs(app);
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();
    const toggle = all(root).find((item) => item.type === 'a-switch')!;
    expect(toggle.props.checked).toBe(true);
    toggle.props.onChange(false);
    expect(Modal.confirm).toHaveBeenCalledOnce();
    const first = vi.mocked(Modal.confirm).mock.lastCall![0];
    expect(first.content).toContain(sampleGroup.groupName);
    first.onCancel!();
    expect(putRequest).not.toHaveBeenCalled();
    toggle.props.onChange(false);
    vi.mocked(Modal.confirm).mock.lastCall![0].onOk!();
    await settle();
    expect(putRequest).toHaveBeenCalledOnce();
    expect(putRequest).toHaveBeenCalledWith('/admin/system/user-groups/status', { id: sampleGroup.id, status: 0 });
    expect(getRequest).toHaveBeenCalledTimes(2);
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

    const deleteButtons = all(root).filter((item) => item.type === 'a-button' && content(item).trim() === '删除');
    expect(deleteButtons[0].props.disabled).toBe(true);
    expect(deleteButtons[1].props.disabled).toBeUndefined();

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

    const okBtn = all(root).find((item) => item.type === 'a-button' && content(item).trim() === '确定')!;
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

  it('成员管理抽屉加载分组成员列表并支持拉入与移出成员', async () => {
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
    vi.mocked(getRequest).mockResolvedValue({ data: { list: [memberRow], total: 1 } } as never);
    vi.mocked(deleteRequest).mockResolvedValue({ data: undefined } as never);

    const onReloadList = vi.fn();
    const root = node('root');
    const app = renderer.createApp(GroupMemberDrawer, { onReloadList });
    registerAntStubs(app);
    const instance = app.mount(root) as unknown as { showModal: (group: typeof sampleGroup) => void };
    cleanups.push(() => app.unmount());

    instance.showModal(sampleGroup);
    await settle();

    expect(getRequest).toHaveBeenCalledWith(
      `/admin/system/user-groups/${sampleGroup.id}/members/page`,
      expect.objectContaining({ pageNum: 1, pageSize: 10 })
    );
    expect(content(root)).toContain('138****0001');

    const popconfirm = all(root).find((item) => item.type === 'a-popconfirm')!;
    await popconfirm.props.onConfirm();
    await settle();
    expect(deleteRequest).toHaveBeenCalledWith(`/admin/system/user-groups/${sampleGroup.id}/members/${memberRow.userId}`);
    expect(onReloadList).toHaveBeenCalledTimes(1);
  });

  it('成员管理抽屉按员工字段权限隐藏无权列，保留入组时间，缺失状态不推断启用且确认提示不泄露隐藏值', async () => {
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
    const app = renderer.createApp(GroupMemberDrawer);
    registerAntStubs(app);
    const instance = app.mount(root) as unknown as { showModal: (group: typeof sampleGroup) => void };
    cleanups.push(() => app.unmount());

    instance.showModal(sampleGroup);
    await settle();

    const tableCols = all(root).find((item) => item.type === 'a-table')!.props.columns as Array<{ dataIndex: string }>;
    expect(tableCols.map((c) => c.dataIndex)).toEqual(['status', 'createTime', 'action']);
    expect(content(root)).not.toContain('保密昵称');
    expect(content(root)).not.toContain('保密姓名');
    expect(content(root)).not.toContain('139****9999');
    expect(content(root)).toContain('2026-12-20 10:00:00');
    expect(all(root).find((item) => item.type === 'enum-tag')).toBeUndefined();

    const popconfirm = all(root).find((item) => item.type === 'a-popconfirm')!;
    expect(popconfirm.props.title).toContain(memberRow.userId);
    expect(popconfirm.props.title).not.toContain('保密姓名');
    expect(popconfirm.props.title).not.toContain('139****9999');
  });
});
