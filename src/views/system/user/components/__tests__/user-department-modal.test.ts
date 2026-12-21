import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import UserDepartmentFormModal from '../user-department-form-modal/index.vue';
import { userApi } from '/@/api/system/user-api';
import { message } from 'ant-design-vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';

const userApiMocks = vi.hoisted(() => ({ batchUpdateUserDepartment: vi.fn() }));
vi.mock('/@/api/system/user-api', () => ({ userApi: userApiMocks }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ hasPermission: () => true }) }));
vi.mock('/@/components/framework/loading', () => ({ Loading: { show: vi.fn(), hide: vi.fn() } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn(), success: vi.fn() } }));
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
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.clearAllMocks();
});

async function mountModal(onRefresh = vi.fn()) {
  const root = node('root');
  const app = renderer.createApp(UserDepartmentFormModal, { onRefresh });
  for (const name of ['a-form-item', 'a-space', 'a-button']) app.component(name, container(name));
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
        expose({ validate: vi.fn().mockResolvedValue(undefined), clearValidate: vi.fn() });
        return () => h('form', { model: props.model }, slots.default?.());
      },
    })
  );
  const instance = app.mount(root) as unknown as { showModal: (ids: string[]) => void };
  cleanups.push(() => app.unmount());
  return { root, instance, onRefresh };
}

describe('批量调整用户所属部门弹窗', () => {
  it('未选择目标部门时阻止提交，选择部门后调用 batchUpdateUserDepartment 并刷新列表', async () => {
    userApiMocks.batchUpdateUserDepartment.mockResolvedValue({ data: true });
    const { root, instance, onRefresh } = await mountModal();

    instance.showModal(['90071992547409991', '90071992547409992']);
    await settle();

    const footerButtons = all(root)
      .filter((item) => item.type === 'a-button')
      .map((item) => content(item).trim());
    expect(footerButtons).toEqual(['取消', '确定']);

    await click(root, '确定');
    expect(message.warning).toHaveBeenCalledWith('请选择目标部门');
    expect(userApi.batchUpdateUserDepartment).not.toHaveBeenCalled();

    const treeSelect = all(root).find((item) => item.type === 'department-tree-select')!;
    treeSelect.props['onUpdate:value']('90071992547409999');
    await settle();

    await click(root, '确定');
    expect(userApi.batchUpdateUserDepartment).toHaveBeenCalledWith({
      userIdList: ['90071992547409991', '90071992547409992'],
      departmentId: '90071992547409999',
    });
    expect(onRefresh).toHaveBeenCalledOnce();
  });
});
