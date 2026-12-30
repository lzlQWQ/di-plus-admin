/*
 * 批量调整用户所属部门弹窗单元测试
 *
 * @author lzl
 * @date 2026-12-21
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { message } from 'ant-design-vue';
import UserDepartmentFormModal from '../user-department-form-modal/index.vue';
import { userApi } from '/@/api/system/user-api';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';

const userApiMocks = vi.hoisted(() => ({ batchUpdateUserDepartment: vi.fn() }));
const userStoreState = vi.hoisted(() => ({
  token: 'token-1',
  permissionsReady: true,
  allowPermission: (_perm: string): boolean => true,
  allowEditField: (_resource: string, _field: string): boolean => true,
}));
const sessionMocks = vi.hoisted(() => ({
  generation: 1,
  captureSession: vi.fn((token?: string) => ({ token: token ?? userStoreState.token, generation: sessionMocks.generation })),
  isCurrentSession: vi.fn(
    (snapshot: { token: string; generation: number }, token?: string) =>
      snapshot.token === (token ?? userStoreState.token) && snapshot.generation === sessionMocks.generation
  ),
  readSaveFailure: vi.fn((error: any) => ({
    code: error?.data?.code ?? error?.code,
    failedUserIds: error?.data?.data?.failedUserIds ?? [],
    msg: error?.data?.msg ?? error?.message,
  })),
  reportSessionCleanupIncomplete: vi.fn(),
}));

vi.mock('/@/api/system/user-api', () => ({ userApi: userApiMocks }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    get getToken() {
      return userStoreState.token;
    },
    get permissionsReady() {
      return userStoreState.permissionsReady;
    },
    hasPermission: (perm: string) => userStoreState.allowPermission(perm),
    canEditField: (resource: string, field: string) => userStoreState.allowEditField(resource, field),
  }),
}));
vi.mock('/@/lib/session-response', () => ({
  captureSession: sessionMocks.captureSession,
  isCurrentSession: sessionMocks.isCurrentSession,
  readSaveFailure: sessionMocks.readSaveFailure,
  reportSessionCleanupIncomplete: sessionMocks.reportSessionCleanupIncomplete,
}));
vi.mock('/@/components/framework/loading', () => ({ Loading: { show: vi.fn(), hide: vi.fn() } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/components/framework/record-panel/index.vue', () => import('/@/views/system/__tests__/record-panel-stub'));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) }, message: { warning: vi.fn(), success: vi.fn() } }));
vi.mock('/@/components/system/department-tree-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      inheritAttrs: false,
      setup:
        (_props, { attrs }) =>
        () =>
          createH('department-tree-select', attrs),
    }),
  };
});

const cleanups: (() => void)[] = [];
let validateDelay: (() => Promise<void>) | undefined;

beforeEach(() => {
  userStoreState.token = 'token-1';
  userStoreState.permissionsReady = true;
  userStoreState.allowPermission = () => true;
  userStoreState.allowEditField = () => true;
  sessionMocks.generation = 1;
  validateDelay = undefined;
});

afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.clearAllMocks();
});

async function mountModal(onRefresh = vi.fn()) {
  const root = node('root');
  const app = renderer.createApp(UserDepartmentFormModal, { onRefresh });
  for (const name of ['a-form-item', 'a-alert', 'a-space', 'a-button']) app.component(name, container(name));
  app.component(
    'a-modal',
    defineComponent({
      inheritAttrs: false,
      props: ['open', 'title'],
      setup:
        (props, { slots, attrs }) =>
        () =>
          props.open ? h('a-modal', attrs, [...(slots.default?.() || []), ...(slots.footer?.() || [])]) : null,
    })
  );
  app.component(
    'a-form',
    defineComponent({
      props: ['model'],
      setup(props, { slots, expose }) {
        expose({
          validate: vi.fn(async () => {
            if (validateDelay) await validateDelay();
          }),
          clearValidate: vi.fn(),
        });
        return () => h('form', { model: props.model }, slots.default?.());
      },
    })
  );
  const instance = app.mount(root) as unknown as { showModal: (ids: string[]) => void; closeModal: () => void };
  cleanups.push(() => app.unmount());
  return { root, instance, onRefresh };
}

describe('批量调整用户所属部门弹窗', () => {
  it('使用精简部门树选项，未选目标部门时阻止提交，选择后调用 batchUpdateUserDepartment 并刷新列表', async () => {
    userApiMocks.batchUpdateUserDepartment.mockResolvedValue({ data: null });
    const { root, instance, onRefresh } = await mountModal();

    instance.showModal(['90071992547409991', '90071992547409992']);
    await settle();

    const footerButtons = all(root)
      .filter((item) => item.type === 'a-button')
      .map((item) => content(item).trim());
    expect(footerButtons).toEqual(['取消', '确定']);

    const treeSelect = all(root).find((item) => item.type === 'department-tree-select')!;
    expect(treeSelect.props.source).toBe('options');

    await click(root, '确定');
    expect(message.warning).toHaveBeenCalledWith('请选择目标部门');
    expect(userApi.batchUpdateUserDepartment).not.toHaveBeenCalled();

    treeSelect.props['onUpdate:value']('90071992547409999');
    await settle();

    await click(root, '确定');
    expect(userApi.batchUpdateUserDepartment).toHaveBeenCalledWith({
      userIdList: ['90071992547409991', '90071992547409992'],
      departmentId: '90071992547409999',
    });
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it('缺少所属部门修改权或缺少调部门操作权时禁止打开和提交', async () => {
    userStoreState.allowEditField = () => false;
    const { root, instance } = await mountModal();

    instance.showModal(['101']);
    await settle();
    expect(all(root).find((item) => item.type === 'record-panel')).toBeUndefined();

    userStoreState.allowEditField = () => true;
    userStoreState.allowPermission = () => false;
    instance.showModal(['101']);
    await settle();
    expect(all(root).find((item) => item.type === 'record-panel')).toBeUndefined();
    expect(userApi.batchUpdateUserDepartment).not.toHaveBeenCalled();
  });

  it('校验异步期连续点击仅发一次请求，并在会话切换、30038、30039、超时时正确恢复状态', async () => {
    let release!: () => void;
    validateDelay = () => new Promise<void>((resolve) => (release = resolve));
    userApiMocks.batchUpdateUserDepartment.mockResolvedValue({ data: null });

    const { root, instance, onRefresh } = await mountModal();
    instance.showModal(['101']);
    await settle();
    all(root)
      .find((item) => item.type === 'department-tree-select')!
      .props['onUpdate:value']('2001');
    await settle();

    const okBtn = all(root).find((item) => item.type === 'a-button' && content(item).trim() === '确定')!;
    const p1 = okBtn.props.onClick();
    await settle();
    expect(okBtn.props.loading).toBe(true);
    const p2 = okBtn.props.onClick();

    // 校验期间发生会话切换，放行后不得发送请求
    sessionMocks.generation += 1;
    release();
    await Promise.all([p1, p2]);
    await settle();
    expect(userApi.batchUpdateUserDepartment).not.toHaveBeenCalled();
    expect(okBtn.props.loading).toBe(false);

    // 正常 30039：报告清理未完成，刷新且留在原目标部门，不重发
    validateDelay = undefined;
    userApiMocks.batchUpdateUserDepartment.mockRejectedValueOnce({
      data: { code: 30039, data: { failedUserIds: ['101'] } },
    });
    await click(root, '确定');
    expect(sessionMocks.reportSessionCleanupIncomplete).toHaveBeenCalledWith(
      ['101'],
      expect.objectContaining({ mode: 'saved' })
    );
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(all(root).find((item) => item.type === 'record-panel')?.props.dirty).toBe(false);
    expect(all(root).find((item) => item.type === 'a-button' && content(item).trim() === '确定')?.props.disabled).toBe(true);
    instance.closeModal();

    // 30038 冲突锁定并刷新
    instance.showModal(['101']);
    await settle();
    all(root)
      .find((item) => item.type === 'department-tree-select')!
      .props['onUpdate:value']('2001');
    await settle();
    userApiMocks.batchUpdateUserDepartment.mockRejectedValueOnce({ data: { code: 30038 } });
    await click(root, '确定');
    expect(onRefresh).toHaveBeenCalledTimes(2);
    expect(all(root).some(item => item.type === 'a-button' && content(item).trim() === '确定')).toBe(false);
    expect(all(root).find(item => item.type === 'department-tree-select')!.props.disabled).toBe(true);
    instance.closeModal();
    await settle();
    expect(all(root).find((item) => item.type === 'record-panel')).toBeUndefined();

    // 超时结果未知提示核对、锁定并刷新
    instance.showModal(['101']);
    await settle();
    all(root)
      .find((item) => item.type === 'department-tree-select')!
      .props['onUpdate:value']('2001');
    await settle();
    userApiMocks.batchUpdateUserDepartment.mockRejectedValueOnce(new Error('timeout of 10000ms exceeded'));
    await click(root, '确定');
    expect(message.warning).toHaveBeenCalledWith(
      expect.objectContaining({ content: '请求结果未知，请刷新核对后再操作' })
    );
    expect(onRefresh).toHaveBeenCalledTimes(3);
  });
});
