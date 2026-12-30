/*
 * 员工表单、用户列表与密码弹窗字段权限单元测试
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
import { defineComponent, h, ssrContextKey } from 'vue';
import { message, Modal } from 'ant-design-vue';
import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
import TableOperator from '/@/components/support/table-operator/index.vue';
import TableColumnModal from '/@/components/support/table-operator/table-column-modal.vue';
import UserDepartmentFormModal from '../user-department-form-modal/index.vue';
import UserList from '../user-list/index.vue';
import UserFormModal from '../user-form-modal/index.vue';
import UserPasswordDialog from '../user-password-dialog/index.vue';
import { userApi, type UserVO } from '/@/api/system/user-api';
import { FLAG_NUMBER_ENUM } from '/@/constants/common-const';
import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
import enumPlugin from '/@/plugins/enum-plugin';
import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';

const ALL_VIEW_FIELDS = [
  'realName',
  'phone',
  'departmentId',
  'username',
  'email',
  'gender',
  'disabledFlag',
  'positionId',
  'roleIdList',
  'remark',
  'nickname',
  'avatar',
  'administratorFlag',
  'createTime',
  'updateTime',
];
const ALL_EDIT_FIELDS = [
  'realName',
  'phone',
  'departmentId',
  'username',
  'email',
  'gender',
  'disabledFlag',
  'positionId',
  'roleIdList',
  'remark',
];

const storeState = vi.hoisted(() => ({
  token: 'token-user-1',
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

const clipboardState = vi.hoisted(() => ({
  lastText: '',
  instances: 0,
}));

const mountStats = vi.hoisted(() => ({
  deptTreeMounts: 0,
  positionMounts: 0,
  tableOperatorMounts: 0,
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

vi.mock('@ant-design/icons-vue', () => ({
  ExclamationCircleOutlined: { render: () => null },
  SearchOutlined: { render: () => null },
  ReloadOutlined: { render: () => null },
}));

vi.mock('clipboard', () => {
  return {
    default: class MockClipboard {
      constructor(_selector: string, options?: { text?: () => string }) {
        clipboardState.instances += 1;
        clipboardState.lastText = options?.text ? options.text() : '';
      }
      on() {
        return this;
      }
      destroy() {}
    },
  };
});

vi.mock('/@/components/system/department-tree-select/index.vue', async () => {
  const { defineComponent: dc, h: createH, onMounted } = await import('vue');
  return {
    default: dc({
      inheritAttrs: false,
      setup(_props, { attrs }) {
        onMounted(() => {
          mountStats.deptTreeMounts += 1;
        });
        return () => createH('department-tree-select', attrs);
      },
    }),
  };
});

vi.mock('/@/components/system/position-select/index.vue', async () => {
  const { defineComponent: dc, h: createH, onMounted } = await import('vue');
  return {
    default: dc({
      inheritAttrs: false,
      setup(_props, { attrs }) {
        onMounted(() => {
          mountStats.positionMounts += 1;
        });
        return () => createH('position-select', attrs);
      },
    }),
  };
});

vi.mock('/@/components/framework/enum-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      inheritAttrs: false,
      setup(_props, { attrs }) {
        return () => createH('enum-select', attrs);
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

ensureClientRender(RecordPreview as Record<string, any>, '../../../../../components/framework/record-list/record-preview.vue');
ensureClientRender(BooleanSelect as Record<string, any>, '../../../../../components/framework/boolean-select/index.vue');
ensureClientRender(TableOperator as Record<string, any>, '../../../../../components/support/table-operator/index.vue');
ensureClientRender(TableColumnModal as Record<string, any>, '../../../../../components/support/table-operator/table-column-modal.vue');
ensureClientRender(UserDepartmentFormModal as Record<string, any>, '../user-department-form-modal/index.vue');
ensureClientRender(UserList as Record<string, any>, '../user-list/index.vue');
ensureClientRender(UserFormModal as Record<string, any>, '../user-form-modal/index.vue');
ensureClientRender(UserPasswordDialog as Record<string, any>, '../user-password-dialog/index.vue');

const cleanups: (() => void)[] = [];
let validateDelay: (() => Promise<void>) | undefined;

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
    'a-typography-paragraph',
    'a-space',
    'a-card',
    'a-button',
    'a-input',
    'a-input-number',
    'a-textarea',
    'a-select',
    'a-select-option',
    'a-radio-group',
    'a-radio-button',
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
          async validate() {
            if (validateDelay) await validateDelay();
            const rulesMap = (props.rules || {}) as Record<string, Array<Record<string, any>>>;
            for (const [field, fieldRules] of Object.entries(rulesMap)) {
              const value = props.model?.[field];
              for (const rule of fieldRules) {
                if (rule.validator) {
                  await rule.validator(rule, value);
                } else if (rule.required) {
                  const empty =
                    value === undefined ||
                    value === null ||
                    value === '' ||
                    (rule.whitespace && typeof value === 'string' && value.trim() === '');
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

const sampleUser: UserVO = {
  id: '1900000000000000101',
  departmentId: '10',
  departmentName: '研发部',
  realName: '张三',
  username: 'zhangsan',
  phone: '13800138000',
  email: 'zs@example.com',
  gender: 1,
  disabledFlag: false,
  positionId: '20',
  positionName: '高级工程师',
  roleIdList: ['30', '31'],
  roleNameList: ['开发', '测试'],
  remark: '原备注',
  administratorFlag: false,
};

beforeEach(async () => {
  await syncStore({
    token: 'token-user-1',
    permissionsReady: true,
    permissions: [
      'system:user:query',
      'system:user:add',
      'system:user:update',
      'system:user:delete',
      'system:user:disabled',
      'system:user:updateDepartment',
      'system:user:password:reset',
      'system:user:permission:update',
      'support:tableColumn:query',
    ],
    viewFields: ALL_VIEW_FIELDS,
    editFields: ALL_EDIT_FIELDS,
  });
  sessionMocks.generation = 1;
  clipboardState.lastText = '';
  clipboardState.instances = 0;
  mountStats.deptTreeMounts = 0;
  mountStats.positionMounts = 0;
  mountStats.tableOperatorMounts = 0;
  validateDelay = undefined;
  vi.mocked(getRequest).mockImplementation((url: string) => {
    if (url === '/admin/role/list') {
      return Promise.resolve({
        data: [
          { id: '30', roleName: '开发' },
          { id: '31', roleName: '测试' },
        ],
      }) as never;
    }
    if (url === '/admin/user/page') {
      return Promise.resolve({ data: { list: [sampleUser], total: 1 } }) as never;
    }
    if (url.startsWith('/admin/tableColumn/')) {
      return Promise.resolve({ data: '' }) as never;
    }
    return Promise.resolve({ data: null }) as never;
  });
});

afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.clearAllMocks();
});

async function mountUserForm(props: Record<string, unknown> = {}) {
  const root = node('root');
  const app = renderer.createApp(UserFormModal, props);
  registerAntStubs(app);
  const instance = app.mount(root) as unknown as { showDrawer: (row?: UserVO) => Promise<void>; onClose: () => void };
  cleanups.push(() => app.unmount());
  return { root, instance };
}

describe('员工 API 与表单字段权限、差异提交与防重', () => {
  it('启停下拉以数字展示，表单保持布尔类型且必填状态不可清空', async () => {
    const { root, instance } = await mountUserForm();
    await instance.showDrawer(sampleUser);
    await settle();
    const status = all(root).find((item) => item.type === 'a-select' && item.props.placeholder === '请选择状态')!;
    const form = all(root).find((item) => item.type === 'form')!.props.model;
    expect(status.props.value).toBe(0);
    expect(status.props['allow-clear']).toBe(false);
    expect(all(status).filter((item) => item.type === 'a-select-option').map((item) => [item.props.value, content(item)])).toEqual([
      [1, '禁用'],
      [0, '启用'],
    ]);
    status.props.onChange(1);
    await settle();
    expect(form.disabledFlag).toBe(true);
    status.props.onChange(0);
    await settle();
    expect(form.disabledFlag).toBe(false);
  });

  it('revokeSessions 向 DELETE /admin/user/sessions 发送 { id }', async () => {
    vi.mocked(deleteRequest).mockResolvedValueOnce({ data: null } as never);
    await userApi.revokeSessions('1900000000000000101');
    expect(deleteRequest).toHaveBeenCalledWith('/admin/user/sessions', { id: '1900000000000000101' });
  });

  it.each([
    ['realName', '姓名'],
    ['phone', '手机号'],
    ['departmentId', '所属部门'],
    ['username', '登录账号'],
    ['disabledFlag', '状态'],
  ])('新增时缺少必填字段 %s 修改权则拒绝打开表单并列明缺项', async (missingCode, expectedLabel) => {
    await syncStore({
      editFields: ALL_EDIT_FIELDS.filter((code) => code !== missingCode),
    });
    const { root, instance } = await mountUserForm();
    await instance.showDrawer();
    await settle();
    expect(all(root).find((item) => item.type === 'record-panel')).toBeUndefined();
    expect(message.warning).toHaveBeenCalledWith(expect.stringContaining(expectedLabel));
    expect(postRequest).not.toHaveBeenCalled();
  });

  it('仅缺性别修改权时可新增且不传页面预选性别；状态 false 与性别 0 均作为实际值提交，保存并继续添加清空初值', async () => {
    vi.mocked(postRequest).mockResolvedValue({ data: 'InitPwd@123' } as never);
    const onShowAccount = vi.fn();
    await syncStore({
      viewFields: ALL_VIEW_FIELDS,
      editFields: ['realName', 'phone', 'departmentId', 'username', 'disabledFlag'],
    });
    const { root, instance } = await mountUserForm({ onShowAccount });
    await instance.showDrawer();
    await settle();

    // 性别控件处于只读禁用且显示【无修改权限】，无预选默认值
    const genderSelect = all(root).find((item) => item.type === 'enum-select')!;
    expect(genderSelect.props.disabled).toBe(true);
    expect(genderSelect.props.value).toBeUndefined();
    expect(content(root)).toContain('【无修改权限】');

    // 所属部门使用精简选项树，无职务/角色写权时不挂载 PositionSelect、不请求角色列表
    expect(all(root).find((item) => item.type === 'department-tree-select')!.props.source).toBe('options');
    expect(mountStats.positionMounts).toBe(0);
    expect(getRequest).not.toHaveBeenCalledWith('/admin/role/list');

    const formNode = all(root).find((item) => item.type === 'form')!;
    formNode.props.model.realName = '李四';
    formNode.props.model.phone = ' 13900139000 ';
    formNode.props.model.departmentId = '10';
    formNode.props.model.username = 'lisi';
    formNode.props.model.disabledFlag = false;
    await settle();

    await click(root, '保存并继续添加');
    expect(postRequest).toHaveBeenCalledWith('/admin/user', {
      departmentId: '10',
      realName: '李四',
      username: 'lisi',
      phone: '13900139000',
      disabledFlag: false,
    });
    expect(vi.mocked(postRequest).mock.calls[0][1]).not.toHaveProperty('gender');
    expect(onShowAccount).toHaveBeenCalledWith('lisi', 'InitPwd@123');
    // 保存并继续添加后清空初值并保持抽屉打开
    expect(formNode.props.model.realName).toBeUndefined();
    expect(formNode.props.model.gender).toBeUndefined();
    expect(all(root).find((item) => item.type === 'record-panel')).toBeDefined();

    // 开启性别修改权后，显式选择 0（未知）应提交 gender: 0
    await syncStore({ editFields: ['realName', 'phone', 'departmentId', 'username', 'disabledFlag', 'gender'] });
    await settle();
    formNode.props.model.realName = '王五';
    formNode.props.model.phone = '13700137000';
    formNode.props.model.departmentId = '10';
    formNode.props.model.username = 'wangwu';
    formNode.props.model.disabledFlag = false;
    formNode.props.model.gender = 0;
    await settle();

    await click(root, '保存');
    expect(postRequest).toHaveBeenLastCalledWith('/admin/user', {
      departmentId: '10',
      realName: '王五',
      username: 'wangwu',
      phone: '13700137000',
      disabledFlag: false,
      gender: 0,
    });
  });

  it('编辑只读字段按可见名称回显且不请求候选，不可见项不渲染；只改备注仅传 id 与 remark', async () => {
    vi.mocked(putRequest).mockResolvedValue({ data: null } as never);
    // 可看部门/职务/角色/备注，仅可改备注；不可看手机号与邮箱
    await syncStore({
      viewFields: ['departmentId', 'positionId', 'roleIdList', 'remark'],
      editFields: ['remark'],
    });
    const { root, instance } = await mountUserForm();
    await instance.showDrawer(sampleUser);
    await settle();

    expect(mountStats.deptTreeMounts).toBe(0);
    expect(mountStats.positionMounts).toBe(0);
    expect(getRequest).not.toHaveBeenCalledWith('/admin/role/list');

    const renderedLabels = all(root)
      .filter((item) => item.type === 'a-form-item')
      .map((item) => item.props.label);
    expect(renderedLabels).toEqual(['所属部门', '职务', '角色', '备注']);

    const disabledInputs = all(root).filter((item) => item.type === 'a-input' && item.props.disabled !== undefined);
    expect(disabledInputs.map((item) => item.props.value)).toEqual(['研发部', '高级工程师', '开发，测试']);
    expect(all(root).filter((item) => item.type === 'p' && content(item).includes('【无修改权限】')).length).toBe(3);

    const formNode = all(root).find((item) => item.type === 'form')!;
    formNode.props.model.remark = '更新后的备注';
    await settle();

    await click(root, '保存');
    expect(putRequest).toHaveBeenCalledTimes(1);
    expect(putRequest).toHaveBeenCalledWith('/admin/user', {
      id: sampleUser.id,
      remark: '更新后的备注',
    });
  });

  it('新建后用完整账号定位并回读唯一员工，下一次提交只更新此员工', async () => {
    const { root, instance } = await mountUserForm();
    await instance.showDrawer();
    await settle();
    const model = () => all(root).find(item => item.type === 'form')!.props.model;
    Object.assign(model(), { realName: sampleUser.realName, username: sampleUser.username, phone: sampleUser.phone, departmentId: '10' });
    vi.mocked(postRequest).mockResolvedValueOnce({ data: null } as never);
    vi.mocked(getRequest).mockImplementation(async (url) => {
      if (url === '/admin/user/page') return { data: { list: [sampleUser], total: 1 } } as never;
      if (url === '/admin/user/' + sampleUser.id) return { data: sampleUser } as never;
      return { data: [] } as never;
    });
    await settle();
    await click(root, '保存');
    expect(model().id).toBe(sampleUser.id);
    expect(model().remark).toBe('原备注');
    expect(all(root).find(item => item.type === 'record-panel')?.props.dirty).toBe(false);
    model().remark = '二次编辑';
    await settle();
    await click(root, '保存');
    expect(postRequest).toHaveBeenCalledTimes(1);
    expect(putRequest).toHaveBeenCalledWith('/admin/user', { id: sampleUser.id, remark: '二次编辑' });
  });

  it.each(['未查全', '匹配不唯一', '详情账号不匹配'])('新增成功但%s时保留回执，旧按钮也不能重复创建', async (reason) => {
    const { root, instance } = await mountUserForm();
    await instance.showDrawer();
    await settle();
    const model = all(root).find(item => item.type === 'form')!.props.model;
    Object.assign(model, { realName: sampleUser.realName, username: sampleUser.username, phone: sampleUser.phone, departmentId: '10' });
    vi.mocked(postRequest).mockResolvedValueOnce({ data: null } as never);
    const detail = vi.fn();
    vi.mocked(getRequest).mockImplementation(async (url) => {
      if (url === '/admin/user/page') {
        const list = reason === '匹配不唯一' ? [sampleUser, { ...sampleUser, id: '567' }] : [sampleUser];
        return { data: { list, total: reason === '未查全' ? 2 : list.length } } as never;
      }
      if (url === '/admin/user/' + sampleUser.id) {
        detail();
        return { data: { ...sampleUser, username: 'other' } } as never;
      }
      return { data: [] } as never;
    });
    await settle();
    const submit = all(root).find(item => item.type === 'a-button' && content(item).trim() === '保存')!.props.onClick;
    await submit();
    await settle();
    expect(detail).toHaveBeenCalledTimes(reason === '详情账号不匹配' ? 1 : 0);
    expect(all(root).find(item => item.type === 'record-panel')?.props.dirty).toBe(false);
    expect(all(root).find(item => item.type === 'form')!.props.disabled).toBe(true);
    await submit();
    expect(postRequest).toHaveBeenCalledTimes(1);
    expect(putRequest).not.toHaveBeenCalled();
  });

  it('专号登录名和姓名由平台维护，未填手机号也能独立修改角色', async () => {
    vi.mocked(putRequest).mockResolvedValue({ data: null } as never);
    const { root, instance } = await mountUserForm();
    const dedicated = {
      ...sampleUser,
      username: 'api' + 'f'.repeat(32),
      usernameManaged: true,
      realName: '甲'.repeat(40) + '（API）',
      realNameManaged: true,
      phone: undefined,
    };
    await instance.showDrawer(dedicated);
    await settle();
    const form = all(root).find((item) => item.type === 'form')!;
    for (const field of ['realName', 'username'] as const) {
      expect(all(root).find((item) => item.type === 'a-input' && item.props.value === dedicated[field])?.props.disabled).toBe(true);
      expect(form.props.rules[field]).toBeUndefined();
      form.props.model[field] = '不应提交';
    }
    form.props.model.roleIdList = ['31'];
    form.props.model.phone = '错误手机号';
    await settle();
    await click(root, '保存');
    expect(putRequest).not.toHaveBeenCalled();
    form.props.model.phone = '';
    await settle();
    await click(root, '保存');
    expect(putRequest).toHaveBeenCalledTimes(1);
    expect(putRequest).toHaveBeenCalledWith('/admin/user', { id: dedicated.id, roleIdList: ['31'] });

    await instance.showDrawer(sampleUser);
    await settle();
    const ordinary = all(root).find((item) => item.type === 'form')!;
    expect(ordinary.props.rules.username).toContainEqual(expect.objectContaining({ max: 30 }));
    expect(ordinary.props.rules.realName).toContainEqual(expect.objectContaining({ max: 30 }));
    ordinary.props.model.phone = '';
    ordinary.props.model.roleIdList = [];
    await settle();
    await click(root, '保存');
    expect(putRequest).toHaveBeenCalledTimes(1);
  });

  it('编辑主动清空邮箱、职务、备注发 null，清空角色发 []，仅重排角色不发请求', async () => {
    vi.mocked(putRequest).mockResolvedValue({ data: null } as never);
    // 去掉 system:role:query 验证员工编辑按员工编辑权拉角色候选
    await syncStore({
      permissions: ['system:user:update'],
      viewFields: ALL_VIEW_FIELDS,
      editFields: ALL_EDIT_FIELDS,
    });
    const { root, instance } = await mountUserForm();
    await instance.showDrawer(sampleUser);
    await settle();
    expect(getRequest).toHaveBeenCalledWith('/admin/role/list');

    const formNode = all(root).find((item) => item.type === 'form')!;
    // 仅重排角色不发请求
    formNode.props.model.roleIdList = ['31', '30'];
    await settle();
    await click(root, '保存');
    expect(putRequest).not.toHaveBeenCalled();

    // 改备注同时重排角色，payload 不含 roleIdList
    formNode.props.model.remark = '仅备注变化';
    await settle();
    await click(root, '保存');
    expect(putRequest).toHaveBeenLastCalledWith('/admin/user', {
      id: sampleUser.id,
      remark: '仅备注变化',
    });

    // 重新打开，主动清空邮箱、职务、备注、角色
    await instance.showDrawer(sampleUser);
    await settle();
    formNode.props.model.email = '   ';
    formNode.props.model.positionId = undefined;
    formNode.props.model.remark = '';
    formNode.props.model.roleIdList = [];
    await settle();

    await click(root, '保存');
    expect(putRequest).toHaveBeenLastCalledWith('/admin/user', {
      id: sampleUser.id,
      email: null,
      positionId: null,
      remark: null,
      roleIdList: [],
    });
  });

  it.each(['新增', '编辑'])('%s员工遇到防重拦截时覆盖统一提示、保留草稿且不会重发', async (mode) => {
    await syncStore({ permissions: ['system:user:add', 'system:user:update'], viewFields: ALL_VIEW_FIELDS, editFields: ALL_EDIT_FIELDS });
    const onRefresh = vi.fn();
    const onShowAccount = vi.fn();
    const { root, instance } = await mountUserForm({ onRefresh, onShowAccount });
    const creating = mode === '新增';
    await instance.showDrawer(creating ? undefined : sampleUser);
    await settle();
    const model = all(root).find(item => item.type === 'form')!.props.model;
    if (creating) Object.assign(model, { realName: '演练', phone: '13600136000', departmentId: '10', username: 'teststaff', disabledFlag: false });
    model.remark = '保留当前备注';
    await settle();
    const request = creating ? postRequest : putRequest;
    vi.mocked(request).mockRejectedValueOnce({ data: { code: 30004 } });
    await click(root, '保存');
    const warning = '已拦截重复提交。请等上次保存完成后，重新打开核对。';
    expect(message.warning).toHaveBeenCalledWith({ key: 'request-error', content: warning });
    expect(message.warning).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'network-error' }));
    expect(all(root).find(item => item.type === 'a-alert')?.props.message).toBe(warning);
    expect(all(root).find(item => item.type === 'form')?.props.model.remark).toBe('保留当前备注');
    expect(all(root).some(item => item.type === 'a-button' && content(item).trim() === '保存')).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
    expect(onShowAccount).not.toHaveBeenCalled();
    expect(onRefresh).toHaveBeenCalledTimes(1);
    instance.onClose();
    await settle();
    await instance.showDrawer(sampleUser);
    await settle();
    expect(all(root).some(item => item.type === 'a-alert' && item.props.message === warning)).toBe(false);
  });

  it('仅有字段权无操作权不能提交；校验异步期连点仅发一次请求；30039/30038/超时按规处理', async () => {
    // 仅有全部字段修改权，但无 system:user:update 操作权
    await syncStore({ permissions: [], viewFields: ALL_VIEW_FIELDS, editFields: ALL_EDIT_FIELDS });
    const denied = await mountUserForm();
    await denied.instance.showDrawer(sampleUser);
    await settle();
    expect(all(denied.root).find((item) => item.type === 'record-panel')).toBeUndefined();
    expect(putRequest).not.toHaveBeenCalled();

    await syncStore({ permissions: ['system:user:query'], viewFields: ALL_VIEW_FIELDS, editFields: ALL_EDIT_FIELDS });
    const readonly = await mountUserForm();
    await readonly.instance.showDrawer(sampleUser);
    await settle();
    expect(all(readonly.root).find(item => item.type === 'form')!.props.disabled).toBe(true);
    expect(all(readonly.root).some(item => item.type === 'a-button' && content(item).trim() === '保存')).toBe(false);
    expect(putRequest).not.toHaveBeenCalled();

    // 恢复操作权，验证校验期防连点
    await syncStore({ permissions: ['system:user:add', 'system:user:update'] });
    let release!: () => void;
    validateDelay = () => new Promise<void>((resolve) => (release = resolve));
    vi.mocked(putRequest).mockResolvedValueOnce({ data: null } as never);
    const onRefresh = vi.fn();
    const onShowAccount = vi.fn();
    const { root, instance } = await mountUserForm({ onRefresh, onShowAccount });
    await instance.showDrawer(sampleUser);
    await settle();
    const formNode = all(root).find((item) => item.type === 'form')!;
    formNode.props.model.remark = '防连点备注';
    await settle();

    const saveBtn = all(root).find((item) => item.type === 'a-button' && content(item).trim() === '保存')!;
    const p1 = saveBtn.props.onClick();
    await settle();
    expect(saveBtn.props.loading).toBe(true);
    const p2 = saveBtn.props.onClick();
    release();
    await Promise.all([p1, p2]);
    await settle();
    expect(putRequest).toHaveBeenCalledTimes(1);
    // 缺少查询权时保留成功回执，不盲目重发。
    expect(all(root).find((item) => item.type === 'record-panel')?.props.dirty).toBe(false);
    expect(all(root).find(item => item.type === 'form')!.props.disabled).toBe(true);
    instance.onClose();
    await settle();

    // 再次打开表单时 loading 已无条件复位，且发生超时（结果未知）时提示核对、锁定并刷新
    validateDelay = undefined;
    await instance.showDrawer(sampleUser);
    await settle();
    const reopenedSaveBtn = all(root).find((item) => item.type === 'a-button' && content(item).trim() === '保存')!;
    expect(reopenedSaveBtn.props.loading).toBe(false);
    all(root).find((item) => item.type === 'form')!.props.model.remark = '超时测试';
    await settle();
    vi.mocked(putRequest).mockRejectedValueOnce(new Error('timeout of 10000ms exceeded'));
    await click(root, '保存');
    expect(message.warning).toHaveBeenCalledWith(
      expect.objectContaining({ content: '请求结果未知，请刷新核对后再操作' })
    );
    expect(all(root).find(item => item.type === 'form')!.props.model.remark).toBe('超时测试');
    expect(all(root).some(item => item.type === 'a-button' && content(item).trim() === '保存')).toBe(false);
    instance.onClose();
    await settle();
    expect(all(root).find((item) => item.type === 'record-panel')).toBeUndefined();

    // 30038 冲突保留草稿、锁定表单并刷新
    await instance.showDrawer(sampleUser);
    await settle();
    all(root).find((item) => item.type === 'form')!.props.model.remark = '冲突测试';
    await settle();
    vi.mocked(putRequest).mockRejectedValueOnce({ data: { code: 30038 } });
    await click(root, '保存');
    expect(all(root).find(item => item.type === 'form')!.props.model.remark).toBe('冲突测试');
    expect(all(root).some(item => item.type === 'a-button' && content(item).trim() === '保存')).toBe(false);
    instance.onClose();
    await settle();
    expect(all(root).find((item) => item.type === 'record-panel')).toBeUndefined();

    // 新增收到 30039：不弹密码窗、不重发、带 passwordUnavailable: true 报告清理未完成并保留回执
    vi.mocked(postRequest).mockRejectedValueOnce({
      data: { code: 30039, data: { failedUserIds: ['9001'] } },
    });
    await instance.showDrawer();
    await settle();
    const createForm = all(root).find((item) => item.type === 'form')!;
    createForm.props.model.realName = '赵六';
    createForm.props.model.phone = '13600136000';
    createForm.props.model.departmentId = '10';
    createForm.props.model.username = 'zhaoliu';
    createForm.props.model.disabledFlag = false;
    await settle();
    await click(root, '保存');
    expect(onShowAccount).not.toHaveBeenCalled();
    expect(sessionMocks.reportSessionCleanupIncomplete).toHaveBeenCalledWith(
      ['9001'],
      expect.objectContaining({ passwordUnavailable: true, mode: 'saved' })
    );
    expect(all(root).find((item) => item.type === 'record-panel')?.props.dirty).toBe(false);
    expect(all(root).find(item => item.type === 'form')!.props.disabled).toBe(true);
    expect(onRefresh).toHaveBeenCalledTimes(4);
  });
});

describe('员工列表列设置、快捷操作、个人授权与密码弹窗', () => {
  it('先过滤列再交 TableOperator，撤销查看权后个人列配置不能恢复隐藏列，且重建实例并清空旧选择', async () => {
    vi.mocked(getRequest).mockImplementation((url: string) => {
      if (url === '/admin/user/page') {
        return Promise.resolve({
          data: {
            list: [
              sampleUser,
              { id: '1900000000000000102', realName: '无状态员工', disabledFlag: undefined, administratorFlag: undefined },
            ],
            total: 2,
          },
        }) as never;
      }
      if (url.startsWith('/admin/tableColumn/')) {
        // 个人列设置仍包含已持久化的 phone 列
        return Promise.resolve({
          data: JSON.stringify([
            { columnKey: 'phone', sort: 1, width: 140, showFlag: true },
            { columnKey: 'realName', sort: 2, width: 100, showFlag: true },
            { columnKey: 'disabledFlag', sort: 3, width: 96, showFlag: true },
            { columnKey: 'operate', sort: 4, width: 210, showFlag: true },
          ]),
        }) as never;
      }
      return Promise.resolve({ data: null }) as never;
    });

    const onOpenDirectPermissions = vi.fn();
    const root = node('root');
    const app = renderer.createApp(UserList, { onOpenDirectPermissions });
    registerAntStubs(app);
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();

    // 筛选部门树使用 options 源
    expect(all(root).find((item) => item.type === 'department-tree-select')!.props.source).toBe('options');

    // 勾选第一行，再点击「个人授权」发出 openDirectPermissions(userId)
    const tableNode = all(root).find((item) => item.type === 'a-table')!;
    tableNode.props.rowSelection.onChange([sampleUser.id], [sampleUser]);
    await settle();
    expect(tableNode.props.rowSelection.selectedRowKeys).toEqual([sampleUser.id]);

    await click(root, '个人授权');
    expect(onOpenDirectPermissions).toHaveBeenCalledWith(sampleUser.id, sampleUser.realName, false);
    expect(tableNode.props.columns.some((column:any)=>column.dataIndex === 'permissionLookup')).toBe(true);

    // 第二行缺失状态字段，不允许发起启停。勾选和当前行分离。
    expect(all(root).filter(item => item.type === 'a-switch')).toHaveLength(0);
    expect(tableNode.props.columns.map((column: any) => column.dataIndex)).not.toContain('operate');
    tableNode.props.customRow(tableNode.props.rows[1]).onClick({ detail: 1 });
    await settle();
    expect(tableNode.props.rowSelection.selectedRowKeys).toEqual([sampleUser.id]);
    tableNode.props.rowSelection.onChange([]);
    await settle();
    const statusButton = all(root).find(item => item.type === 'a-button' && content(item).trim() === '禁用')!;
    expect(statusButton.props.disabled).toBe(true);
    statusButton.props.onClick();
    expect(Modal.confirm).not.toHaveBeenCalled();
    tableNode.props.rowSelection.onChange([sampleUser.id]);
    await settle();

    // 撤销 phone 查看权后，即使个人列设置含 phone 也绝不恢复，且清空旧选择
    await syncStore({ viewFields: ALL_VIEW_FIELDS.filter((field) => field !== 'phone') });
    await settle();
    const updatedTable = all(root).find((item) => item.type === 'a-table')!;
    const colKeys = (updatedTable.props.columns as Array<{ dataIndex: string }>).map((col) => col.dataIndex);
    expect(colKeys).not.toContain('phone');
    expect(updatedTable.props.rowSelection.selectedRowKeys).toEqual([]);
  });

  it('定位与勾选不同时，员工详情、授权和启停目标一致，旧确认不能跨选中项提交', async () => {
    const other = { ...sampleUser, id: '1900000000000000102', realName: '第二人' };
    vi.mocked(getRequest).mockImplementation(async (url: string) => ({
      data: url === '/admin/user/page' ? { list: [sampleUser, other], total: 2 } : [],
    }) as never);
    const onOpenDirectPermissions = vi.fn();
    const root = node('root');
    const app = renderer.createApp(UserList, { onOpenDirectPermissions });
    registerAntStubs(app);
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();
    const table = all(root).find(item => item.type === 'a-table')!;
    table.props.customRow(table.props.rows[0]).onClick({ detail: 1 });
    await settle();
    table.props.rowSelection.onChange([other.id]);
    await settle();
    await click(root, '个人授权');
    expect(onOpenDirectPermissions).toHaveBeenCalledWith(other.id, other.realName, false);
    await click(root, '禁用');
    const pending = vi.mocked(Modal.confirm).mock.lastCall![0];
    expect(pending.content).toContain(other.realName);
    table.props.rowSelection.onChange([sampleUser.id, other.id]);
    await settle();
    await pending.onOk!();
    expect(putRequest).not.toHaveBeenCalled();
    for (const name of ['详情', '个人授权', '禁用', '重置密码']) {
      expect(all(root).find(item => item.type === 'a-button' && content(item).trim() === name)!.props.disabled).toBe(true);
    }
    table.props.rowSelection.onChange([other.id]);
    await settle();
    await click(root, '详情');
    expect(all(root).some(item => item.type === 'form' && item.props.model?.realName === other.realName)).toBe(true);
  });

  it('列表启停检查状态修改权，缺少超管标记不代替服务端判断；重置密码收到 30039 不弹旧密码', async () => {
    await syncStore({
      viewFields: ['realName', 'disabledFlag'],
      editFields: [],
    });
    vi.mocked(getRequest).mockImplementation((url: string) => {
      if (url === '/admin/user/page') {
        return Promise.resolve({
          data: {
            list: [{ id: '1900000000000000105', realName: '普通员', disabledFlag: false }],
            total: 1,
          },
        }) as never;
      }
      return Promise.resolve({ data: '' }) as never;
    });

    const root = node('root');
    const app = renderer.createApp(UserList);
    registerAntStubs(app);
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();

    // 无 disabledFlag 修改权时即使已定位员工也禁止启停。
    const table = all(root).find(item => item.type === 'a-table')!;
    table.props.customRow(table.props.rows[0]).onClick({ detail: 1 });
    await settle();
    const disabledSwitch = all(root).find((item) => item.type === 'a-button' && content(item).trim() === '禁用')!;
    expect(disabledSwitch.props.disabled).toBe(true);

    // 授予 disabledFlag 修改权且缺少 administratorFlag 时可点击启停
    await syncStore({ editFields: ['disabledFlag'] });
    await settle();
    const enabledSwitch = all(root).find((item) => item.type === 'a-button' && content(item).trim() === '禁用')!;
    expect(enabledSwitch.props.disabled).toBe(false);

    // 启停收到 30039 报告清理失败并刷新列表
    vi.mocked(putRequest).mockRejectedValueOnce({
      data: { code: 30039, data: { failedUserIds: ['1900000000000000105'] } },
    });
    enabledSwitch.props.onClick();
    await vi.mocked(Modal.confirm).mock.lastCall![0].onOk!();
    await settle();
    expect(putRequest).toHaveBeenCalledWith('/admin/user/status', { id: '1900000000000000105' });
    expect(sessionMocks.reportSessionCleanupIncomplete).toHaveBeenCalledWith(
      ['1900000000000000105'],
      expect.objectContaining({ mode: 'saved' })
    );

    // 重置密码收到 30039：不弹密码窗、不重发、带 passwordUnavailable: true 报告清理未完成
    vi.mocked(putRequest).mockRejectedValueOnce({
      data: { code: 30039, data: { failedUserIds: ['1900000000000000105'] } },
    });
    await click(root, '重置密码');
    expect(vi.mocked(Modal.confirm).mock.lastCall![0].content).toContain('普通员');
    expect(vi.mocked(Modal.confirm).mock.lastCall![0].content).not.toContain('1900000000000000105');
    await vi.mocked(Modal.confirm).mock.lastCall![0].onOk!();
    await settle();
    expect(putRequest).toHaveBeenLastCalledWith('/admin/user/defaultPassword', { id: '1900000000000000105' });
    expect(sessionMocks.reportSessionCleanupIncomplete).toHaveBeenLastCalledWith(
      ['1900000000000000105'],
      expect.objectContaining({ passwordUnavailable: true, mode: 'saved' })
    );
    expect(all(root).find((item) => item.type === 'a-modal')).toBeUndefined();

    // 会话切换后，旧重置密码确认弹窗点击确定不发请求
    await click(root, '重置密码');
    const staleConfirm = vi.mocked(Modal.confirm).mock.lastCall![0];
    sessionMocks.generation += 1;
    const beforeCalls = vi.mocked(putRequest).mock.calls.length;
    await staleConfirm.onOk!();
    await settle();
    expect(vi.mocked(putRequest).mock.calls.length).toBe(beforeCalls);
  });

  it('密码结果弹窗和剪贴板仅在具备 username 查看权时包含登录名', async () => {
    const root = node('root');
    const app = renderer.createApp(UserPasswordDialog);
    registerAntStubs(app);
    const dialog = app.mount(root) as unknown as { showModal: (username?: string, password?: string) => void };
    cleanups.push(() => app.unmount());

    // 有 username 查看权
    await syncStore({ viewFields: ['username'] });
    dialog.showModal('zhangsan', 'Secret#99');
    await settle();
    expect(content(root)).toContain('登录名: zhangsan');
    expect(content(root)).toContain('密码: Secret#99');
    const copyBtnWithName = all(root).find((item) => item.type === 'a-button' && content(item).includes('复制密码并关闭'))!;
    expect(copyBtnWithName.props['data-clipboard-text']).toBe('登录名：zhangsan 密码：Secret#99');
    await copyBtnWithName.props.onClick();
    await settle();
    expect(clipboardState.lastText).toBe('登录名：zhangsan 密码：Secret#99');

    // 无 username 查看权：即使传入了登录名，弹窗和剪贴板均不得包含
    await syncStore({ viewFields: [] });
    dialog.showModal('zhangsan', 'Secret#88');
    await settle();
    expect(content(root)).not.toContain('zhangsan');
    expect(content(root)).not.toContain('登录名');
    expect(content(root)).toContain('密码: Secret#88');
    const copyBtnNoName = all(root).find((item) => item.type === 'a-button' && content(item).includes('复制密码并关闭'))!;
    expect(copyBtnNoName.props['data-clipboard-text']).toBe('密码：Secret#88');
    await copyBtnNoName.props.onClick();
    await settle();
    expect(clipboardState.lastText).toBe('密码：Secret#88');
  });
});
