import { afterEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import RoleDataScope from '/@/views/system/role/components/role-data-scope/index.vue';
import { roleApi } from '/@/api/system/role-api';
import { DATA_SCOPE_VIEW_TYPE_ENUM } from '/@/constants/system/role-const';
import { errorReporter } from '/@/lib/error-reporter';
import { message } from 'ant-design-vue';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';

const roleMocks = vi.hoisted(() => ({ queryScopes: vi.fn(), queryRoleScope: vi.fn(), updateScope: vi.fn() }));
vi.mock('/@/api/system/role-api', () => ({ roleApi: roleMocks }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ hasPermission: () => true }) }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn(), success: vi.fn() } }));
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

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.clearAllMocks();
});

async function mount(roleIdRef = ref<string | undefined>('600'), types = [1, 2]) {
  roleMocks.queryScopes.mockResolvedValue({
    data: types.map((dataScopeType) => ({
      dataScopeType,
      dataScopeTypeName: ['系统用户', '业务单据'][dataScopeType - 1] || `业务${dataScopeType}`,
      viewTypeList: [
        DATA_SCOPE_VIEW_TYPE_ENUM.ME.value,
        DATA_SCOPE_VIEW_TYPE_ENUM.DEPARTMENT.value,
        DATA_SCOPE_VIEW_TYPE_ENUM.DEPARTMENT_AND_SUB.value,
        DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value,
        DATA_SCOPE_VIEW_TYPE_ENUM.ALL.value,
      ].map((viewType) => ({ viewType, viewTypeName: `${viewType}` })),
    })),
  });
  if (!roleMocks.queryRoleScope.getMockImplementation() && roleMocks.queryRoleScope.mock.results.length === 0) {
    roleMocks.queryRoleScope.mockResolvedValue({
      data: types.map((dataScopeType) => ({
        dataScopeType,
        viewType: DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value,
        departmentIds: ['90071992547409999'],
      })),
    });
  }
  roleMocks.updateScope.mockResolvedValue({ data: true });
  const root = node('root');
  const app = renderer.createApp(RoleDataScope);
  app.provide('selectRoleId', roleIdRef);
  app.directive('privilege', () => {});
  for (const name of [
    'a-button',
    'a-alert',
    'a-spin',
    'a-input',
    'a-checkbox',
    'a-select',
    'a-select-option',
    'a-pagination',
    'SearchOutlined',
    'a-empty',
    'a-radio-group',
    'a-radio',
  ])
    app.component(name, container(name));
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  return {
    root,
    roleIdRef,
    groups: () => all(root).filter((item) => item.type === 'a-radio-group'),
  };
}

describe('角色部门数据范围', () => {
  it('展示部门数据范围说明，指定部门使用部门树多选，单项未授权从保存数据中省略', async () => {
    roleMocks.queryRoleScope.mockResolvedValue({
      data: [1, 2].map((dataScopeType) => ({
        dataScopeType,
        viewType: DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value,
        departmentIds: ['90071992547409999'],
      })),
    });
    const view = await mount();
    const alertNode = all(view.root).find((item) => item.type === 'a-alert')!;
    expect(alertNode.props.message).toContain('本部门');
    expect(alertNode.props.message).toContain('指定部门');
    expect(all(view.root).find((item) => item.type === 'department-tree-select')!.props).toMatchObject({
      multiple: true,
      value: ['90071992547409999'],
    });
    const options = all(view.groups()[0]).filter((item) => item.type === 'a-radio');
    expect(options.map((item) => item.props.value)).toEqual([undefined, 0, 1, 2, 3, 10]);
    view.groups()[0].props['onUpdate:value'](undefined);
    await settle();
    await click(view.root, '保存');
    expect(roleApi.updateScope).toHaveBeenCalledWith({
      roleId: '600',
      dataScopeItemList: [{ dataScopeType: 2, viewType: 3, departmentIds: ['90071992547409999'] }],
    });
  });

  it('所有业务均可设为未授权并提交空数组', async () => {
    roleMocks.queryRoleScope.mockResolvedValue({
      data: [1, 2].map((dataScopeType) => ({ dataScopeType, viewType: 3, departmentIds: ['90071992547409999'] })),
    });
    const view = await mount();
    view.groups().forEach((group) => group.props['onUpdate:value'](undefined));
    await settle();
    await click(view.root, '保存');
    expect(roleApi.updateScope).toHaveBeenCalledWith({ roleId: '600', dataScopeItemList: [] });
  });

  it('切换为本部门或本部门及以下时，保存自动清空指定部门数组', async () => {
    roleMocks.queryRoleScope.mockResolvedValue({
      data: [1, 2].map((dataScopeType) => ({ dataScopeType, viewType: 3, departmentIds: ['90071992547409999'] })),
    });
    const view = await mount();
    view.groups()[0].props['onUpdate:value'](DATA_SCOPE_VIEW_TYPE_ENUM.DEPARTMENT.value);
    view.groups()[1].props['onUpdate:value'](DATA_SCOPE_VIEW_TYPE_ENUM.DEPARTMENT_AND_SUB.value);
    await settle();
    await click(view.root, '保存');
    expect(roleApi.updateScope).toHaveBeenCalledWith({
      roleId: '600',
      dataScopeItemList: [
        { dataScopeType: 1, viewType: 1, departmentIds: [] },
        { dataScopeType: 2, viewType: 2, departmentIds: [] },
      ],
    });
  });

  it('指定部门未选择部门时提示并阻止保存', async () => {
    roleMocks.queryRoleScope.mockResolvedValueOnce({ data: [] });
    const view = await mount();
    view.groups()[0].props['onUpdate:value'](DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value);
    await settle();
    await click(view.root, '保存');
    expect(message.warning).toHaveBeenCalledWith('请为指定部门范围选择部门');
    expect(roleApi.updateScope).not.toHaveBeenCalled();
  });

  it('异步查询失败由 errorReporter 捕获并正常复位加载状态', async () => {
    const error = new Error('查询失败');
    roleMocks.queryRoleScope.mockRejectedValueOnce(error);
    const view = await mount();
    expect(errorReporter.captureError).toHaveBeenCalledWith(error);
    expect(all(view.root).find((item) => item.type === 'a-spin')!.props.spinning).toBe(false);
  });

  it('快速切换角色时忽略先发后至的旧角色范围响应，防止竞态覆盖', async () => {
    roleMocks.queryRoleScope.mockResolvedValueOnce({
      data: [{ dataScopeType: 1, viewType: 10, departmentIds: [] }],
    });
    const roleIdRef = ref<string | undefined>('600');
    const view = await mount(roleIdRef);

    let resolveStale!: (value: unknown) => void;
    roleMocks.queryRoleScope
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStale = resolve;
          })
      )
      .mockResolvedValueOnce({
        data: [{ dataScopeType: 1, viewType: 2, departmentIds: [] }],
      });

    roleIdRef.value = '601';
    await settle();
    roleIdRef.value = '602';
    await settle();

    expect(view.groups()[0].props.value).toBe(2);

    resolveStale({ data: [{ dataScopeType: 1, viewType: 0, departmentIds: [] }] });
    await settle();

    expect(view.groups()[0].props.value).toBe(2);
    expect(all(view.root).find((item) => item.type === 'a-spin')!.props.spinning).toBe(false);
  });
  it('搜索后编辑第二项再保存，保留被筛掉的第一项和仅本人范围', async () => {
    roleMocks.queryRoleScope.mockResolvedValueOnce({ data: [{ dataScopeType: 1, viewType: 0, departmentIds: [] }] });
    const view = await mount();
    const input = all(view.root).find((item) => item.type === 'a-input')!;
    input.props['onUpdate:value']('业务单据');
    await settle();
    expect(view.groups()).toHaveLength(1);
    expect(view.groups()[0].props.value).toBeUndefined();
    view.groups()[0].props['onUpdate:value'](2);
    await settle();
    await click(view.root, '保存');
    expect(roleApi.updateScope).toHaveBeenCalledWith({
      roleId: '600',
      dataScopeItemList: [
        { dataScopeType: 1, viewType: 0, departmentIds: [] },
        { dataScopeType: 2, viewType: 2, departmentIds: [] },
      ],
    });
  });
});
