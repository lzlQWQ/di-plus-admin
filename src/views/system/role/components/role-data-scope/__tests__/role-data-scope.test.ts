/*
 * 角色数据范围与复用范围选择控件单元测试
 *
 * @author lzl
 * @date 2026-12-21
 */
import { message } from 'ant-design-vue';
import PermissionTableStub from '/@/views/system/__tests__/permission-table-stub';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import type { DataScopeDefinitionVO } from '/@/api/system/permission-model';
import { roleApi, type ScopeSelection as ScopeSelectionItem } from '/@/api/system/role-api';
import { DATA_SCOPE_VIEW_TYPE_ENUM } from '/@/constants/system/role-const';
import { errorReporter } from '/@/lib/error-reporter';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { Id } from '/@/types/id';
import RoleDataScope from '../index.vue';
import ScopeSelection from '../scope-selection.vue';

const warehouseMocks = vi.hoisted(() => ({ queryTree: vi.fn() }));
vi.mock('/@/api/business/basic/warehouse/warehouse-api', () => ({ warehouseApi: warehouseMocks }));

const roleMocks = vi.hoisted(() => ({
  queryScopes: vi.fn(),
  queryRoleScope: vi.fn(),
  updateScope: vi.fn(),
}));
const userState = vi.hoisted(() => ({
  token: 'token-1',
  permissions: new Set<string>(['system:role:query', 'system:role:dataScope:update']),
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

vi.mock('/@/api/system/role-api', () => ({ roleApi: roleMocks }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    getToken: userState.token,
    hasPermission: (perm: string) => userState.permissions.has(perm),
  }),
}));
vi.mock('/@/components/framework/enum-select/index.vue', async () => {
  const { container } = await import('/@/test-utils/renderer');
  return { default: container('enum-select') };
});
vi.mock('/@/lib/axios', () => ({
  getRequest: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
  deleteRequest: vi.fn(),
}));
vi.mock('/@/lib/session-response', () => sessionMocks);
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: { value: {} } }) }, Modal: { confirm: ({ onOk }: { onOk: () => void }) => onOk() }, message: { warning: vi.fn(), success: vi.fn(), error: vi.fn() } }));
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
  userState.token = 'token-1';
  userState.permissions = new Set(['system:role:query', 'system:role:dataScope:update']);
});

function buildDefinitions(types = [1, 2]): DataScopeDefinitionVO[] {
  return types.map((dataScopeType) => ({
    dataScopeType,
    dataScopeTypeName: ['系统用户', '业务单据'][dataScopeType - 1] || `业务${dataScopeType}`,
    dataScopeTypeDesc: `说明${dataScopeType}`,
    viewTypeList: ([301, 302].includes(dataScopeType) ? [4, 10] : [
      DATA_SCOPE_VIEW_TYPE_ENUM.ME.value,
      DATA_SCOPE_VIEW_TYPE_ENUM.DEPARTMENT.value,
      DATA_SCOPE_VIEW_TYPE_ENUM.DEPARTMENT_AND_SUB.value,
      DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value,
      DATA_SCOPE_VIEW_TYPE_ENUM.ALL.value,
    ]).map((viewType) => ({ viewType, viewTypeName: `${viewType}` })),
  }));
}

async function mount(roleIdRef = ref<string | undefined>('600'), types = [1, 2]) {
  roleMocks.queryScopes.mockResolvedValue({ data: buildDefinitions(types) });
  if (!roleMocks.queryRoleScope.getMockImplementation() && roleMocks.queryRoleScope.mock.results.length === 0) {
    roleMocks.queryRoleScope.mockResolvedValue({
      data: types.map((dataScopeType) => ({
        dataScopeType,
        viewType: DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value,
        departmentIds: ['90071992547409999'],
      })),
    });
  }
  roleMocks.updateScope.mockResolvedValue({ code: 0, ok: true, data: null });
  const root = node('root');
  const app = renderer.createApp(RoleDataScope);
  app.provide('selectRoleId', roleIdRef);
  app.directive('privilege', () => {});
  for (const name of ['a-input', 'a-select', 'SearchOutlined', 'a-checkbox', 'a-pagination', 'a-space', 'a-button', 'a-alert', 'a-spin', 'a-row', 'a-col', 'a-radio-group', 'a-radio', 'a-radio-button', 'a-tag', 'a-empty']) {
    app.component(name, container(name));
  }
  app.component('a-table', PermissionTableStub);
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  return {
    root,
    roleIdRef,
    groups: () => all(root).filter((item) => item.props['data-scope-choice'] != null),
    deptSelects: () => all(root).filter((item) => item.type === 'department-tree-select'),
  };
}

describe('角色部门数据范围', () => {
  it('保存回读保留模块和页码，只读取服务器重新返回的授权', async () => {
    const types = Array.from({ length: 12 }, (_, index) => 721 + index);
    roleMocks.queryRoleScope
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({ data: [{ dataScopeType: 731, viewType: 1, departmentIds: [] }] });
    const view = await mount(ref('600'), [714, ...types, 733]);
    const selector = () => all(view.root).find(item => item.type === 'a-select' && item.props.placeholder === '全部模块')!;
    const pager = () => all(view.root).find(item => item.type === 'a-pagination')!;
    selector().props['onUpdate:value'](['库存管理']);
    await settle();
    pager().props['onUpdate:current'](2);
    await settle();
    view.groups()[0].props['onUpdate:value'](0);
    await settle();
    await click(view.root, '保存');
    await settle();
    expect(roleApi.updateScope).toHaveBeenCalledOnce();
    expect(selector().props.value).toEqual(['库存管理']);
    expect(pager().props.current).toBe(2);
    expect(view.groups()[0].props.value).toBe(1);
    expect(content(view.root)).not.toContain('业务733');
  });

  it.each([true, false])('数据范围写入后按同一角色回读，保存回调返回 %s', async (refreshed) => {
    const scope = { dataScopeType: 1, viewType: DATA_SCOPE_VIEW_TYPE_ENUM.DEPARTMENT.value, departmentIds: [] };
    roleMocks.queryRoleScope.mockResolvedValueOnce({ data: [] });
    const view = await mount(ref('600'), [1]);
    view.groups()[0].props['onUpdate:value'](scope.viewType);
    await settle();
    const button = () => all(view.root).find((item) => item.type === 'a-button' && content(item).trim() === '保存')!;
    const save = button().props.onClick;
    expect(button().props.disabled).not.toBe(true);
    if (refreshed) roleMocks.queryRoleScope.mockResolvedValueOnce({ data: [scope] });
    else roleMocks.queryRoleScope.mockRejectedValueOnce(new Error('范围回读失败'));
    expect(await save()).toBe(refreshed);
    await settle();
    if (refreshed) {
      expect(message.success).toHaveBeenCalledWith('保存成功');
      expect(message.warning).not.toHaveBeenCalled();
      expect(view.groups()[0].props.value).toBe(scope.viewType);
    } else {
      expect(message.warning).toHaveBeenCalledWith('数据范围已保存，未能读取最新配置，请刷新后核对');
      expect(message.success).not.toHaveBeenCalled();
      expect(button().props.disabled).toBe(true);
      await save();
    }
    expect(roleApi.updateScope).toHaveBeenCalledExactlyOnceWith({ roleId: '600', beforeDataScopeItemList: [], dataScopeItemList: [scope] });
    expect(roleMocks.queryRoleScope.mock.calls).toEqual([['600'], ['600']]);
    expect(roleMocks.updateScope.mock.invocationCallOrder[0]).toBeLessThan(roleMocks.queryRoleScope.mock.invocationCallOrder[1]);
  });

  it('库存单据分开设置部门和本人范围，报表仓库授权另行维护', async () => {
    const types = Array.from({ length: 12 }, (_, index) => 721 + index);
    roleMocks.queryRoleScope.mockResolvedValueOnce({ data: [] });
    warehouseMocks.queryTree.mockResolvedValue({ data: [] });
    const view = await mount(ref('600'), [301, 714, 720, ...types, 733]);
    const selector = all(view.root).find((item) => item.type === 'a-select' && item.props.placeholder === '全部模块')!;
    expect(selector.props.options).toContainEqual({ label: '库存管理 · 12', value: '库存管理' });
    selector.props['onUpdate:value'](['库存管理']);
    await settle();
    expect(content(view.root)).toContain('业务721');
    expect(content(view.root)).toContain('业务729');
    const pager = all(view.root).find((item) => item.type === 'a-pagination')!;
    pager.props['onUpdate:current'](2);
    await settle();
    expect(content(view.root)).toContain('业务732');
    expect(content(view.root)).not.toContain('业务733');
    expect(content(view.root)).not.toContain('业务714');
    expect(content(view.root)).not.toContain('业务301');
    expect(roleApi.updateScope).not.toHaveBeenCalled();
  });

  it('往来财务和面辅料检验可分别筛选，未混入月报或原来料质检', async () => {
    const view = await mount(ref('600'), [506, 732, 740, 741, 742, 743, 744, 745, 746, 747, 751, 752, 753]);
    const selector = all(view.root).find((item) => item.type === 'a-select' && item.props.placeholder === '全部模块')!;
    expect(selector.props.options).toContainEqual({ label: '往来财务 · 6', value: '往来财务' });
    expect(selector.props.options).toContainEqual({ label: '面辅料检验 · 2', value: '面辅料检验' });
    selector.props['onUpdate:value'](['面辅料检验']);
    await settle();
    expect(content(view.root)).toContain('业务751');
    expect(content(view.root)).toContain('业务752');
    expect(content(view.root)).not.toContain('业务506');
    expect(content(view.root)).not.toContain('业务746');
  });

  it('单独筛选十六类外协单据，不包含生产外发、验收和相邻编号', async () => {
    const types = Array.from({ length: 16 }, (_, index) => 701 + index);
    const view = await mount(ref('600'), [520, 521, 700, ...types, 717]);
    const selector = all(view.root).find((item) => item.type === 'a-select' && item.props.placeholder === '全部模块')!;
    expect(selector.props.options).toContainEqual({ label: '外协管理 · 16', value: '外协管理' });
    selector.props['onUpdate:value'](['外协管理']);
    await settle();
    expect(content(view.root)).toContain('业务701');
    const pager = all(view.root).find((item) => item.type === 'a-pagination')!;
    pager.props['onUpdate:current'](2);
    await settle();
    expect(content(view.root)).toContain('业务715');
    expect(content(view.root)).toContain('业务716');
    expect(content(view.root)).not.toContain('业务717');
    expect(content(view.root)).not.toContain('业务520');
    expect(content(view.root)).not.toContain('业务700');
    expect(roleApi.updateScope).not.toHaveBeenCalled();
  });

  it('指定部门使用 source=options 精简树，单项设为未设置不写成 0 且提交前后原值', async () => {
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
    expect(view.deptSelects()[0].props).toMatchObject({
      source: 'options',
      multiple: true,
      value: ['90071992547409999'],
    });
    const options = view.groups()[0].props.options;
    expect(options.map((item:{value:number|string}) => item.value)).toEqual(['none', 0, 1, 2, 3, 10]);

    view.groups()[0].props['onUpdate:value'](undefined);
    await settle();
    await click(view.root, '保存');
    expect(roleApi.updateScope).toHaveBeenCalledWith({
      roleId: '600',
      beforeDataScopeItemList: [
        { dataScopeType: 1, viewType: 3, departmentIds: ['90071992547409999'] },
        { dataScopeType: 2, viewType: 3, departmentIds: ['90071992547409999'] },
      ],
      dataScopeItemList: [{ dataScopeType: 2, viewType: 3, departmentIds: ['90071992547409999'] }],
    });
  });

  it('仅有角色查询权时允许只读查看但不展示保存按钮', async () => {
    userState.permissions = new Set(['system:role:query']);
    roleMocks.queryRoleScope.mockResolvedValue({
      data: [{ dataScopeType: 1, viewType: 0, departmentIds: [] }],
    });
    const view = await mount();
    expect(roleMocks.queryScopes).toHaveBeenCalledTimes(1);
    expect(roleMocks.queryRoleScope).toHaveBeenCalledWith('600');
    expect(view.groups()[0].props.disabled).toBe(true);
    expect(all(view.root).some((item) => item.type === 'a-button' && content(item).trim() === '保存')).toBe(false);
  });

  it('所有业务均可设为未设置清空整栏，提交时仍带 beforeDataScopeItemList 与空目标数组', async () => {
    roleMocks.queryRoleScope.mockResolvedValue({
      data: [1, 2].map((dataScopeType) => ({ dataScopeType, viewType: 3, departmentIds: ['90071992547409999'] })),
    });
    const view = await mount();
    view.groups().forEach((group) => group.props['onUpdate:value'](undefined));
    await settle();
    await click(view.root, '保存');
    expect(roleApi.updateScope).toHaveBeenCalledWith({
      roleId: '600',
      beforeDataScopeItemList: [
        { dataScopeType: 1, viewType: 3, departmentIds: ['90071992547409999'] },
        { dataScopeType: 2, viewType: 3, departmentIds: ['90071992547409999'] },
      ],
      dataScopeItemList: [],
    });
  });

  it('指定部门仅调整顺序时不发保存请求，切换为本部门或本部门及以下自动清空部门数组', async () => {
    roleMocks.queryRoleScope.mockResolvedValue({
      data: [{ dataScopeType: 1, viewType: 3, departmentIds: ['20', '10'] }],
    });
    const view = await mount(ref<string | undefined>('600'), [1]);

    // 仅调整部门顺序 -> 无实际差异，保存按钮禁用且不发请求
    view.deptSelects()[0].props['onUpdate:value'](['10', '20']);
    await settle();
    const saveBtn = all(view.root).find((item) => item.type === 'a-button' && content(item).trim() === '保存')!;
    expect(saveBtn.props.disabled).toBe(true);
    await saveBtn.props.onClick();
    expect(roleApi.updateScope).not.toHaveBeenCalled();

    // 切换为本部门 -> 保存自动清空 departmentIds
    view.groups()[0].props['onUpdate:value'](DATA_SCOPE_VIEW_TYPE_ENUM.DEPARTMENT.value);
    await settle();
    await click(view.root, '保存');
    expect(roleApi.updateScope).toHaveBeenCalledWith({
      roleId: '600',
      beforeDataScopeItemList: [{ dataScopeType: 1, viewType: 3, departmentIds: ['10', '20'] }],
      dataScopeItemList: [{ dataScopeType: 1, viewType: 1, departmentIds: [] }],
    });
  });

  it('未设置不补为 0，指定部门未选择部门时提示并阻止保存', async () => {
    roleMocks.queryRoleScope.mockResolvedValue({ data: [] });
    const view = await mount();
    expect(view.groups()[0].props.value).toBeUndefined();
    view.groups()[0].props['onUpdate:value'](DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value);
    await settle();
    await click(view.root, '保存');
    expect(message.warning).toHaveBeenCalledWith('请为指定部门范围选择部门');
    expect(roleApi.updateScope).not.toHaveBeenCalled();
  });

  it('异步查询失败由 errorReporter 捕获并正常复位加载状态，同时阻止保存', async () => {
    const error = new Error('查询失败');
    roleMocks.queryRoleScope.mockRejectedValueOnce(error);
    const view = await mount();
    expect(errorReporter.captureError).toHaveBeenCalledWith(error);
    expect(all(view.root).find((item) => item.type === 'a-spin')!.props.spinning).toBe(false);
    const saveBtn = all(view.root).find((item) => item.type === 'a-button' && content(item).trim() === '保存')!;
    expect(saveBtn.props.disabled).toBe(true);
  });

  it('快速切换角色先清空旧原值并忽略迟到旧角色响应', async () => {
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

  it('支持连点防重、30038 冲突重载、30039 清理失败刷新与断网结果未知提示', async () => {
    roleMocks.queryRoleScope.mockResolvedValue({
      data: [{ dataScopeType: 1, viewType: 0, departmentIds: [] }],
    });
    const view = await mount(ref<string | undefined>('600'), [1]);

    // 30038 冲突：重新加载最新范围
    roleMocks.queryRoleScope.mockResolvedValueOnce({
      data: [{ dataScopeType: 1, viewType: 2, departmentIds: [] }],
    });
    roleMocks.updateScope.mockRejectedValueOnce({ data: { code: 30038 } });
    view.groups()[0].props['onUpdate:value'](1);
    await settle();
    await click(view.root, '保存');
    expect(message.warning).toHaveBeenCalledWith(expect.stringContaining('重新加载'));
    expect(view.groups()[0].props.value).toBe(2);

    // 30039 清理失败：上报失败账号并刷新，不重发原 PUT
    roleMocks.queryRoleScope.mockResolvedValueOnce({
      data: [{ dataScopeType: 1, viewType: 10, departmentIds: [] }],
    });
    roleMocks.updateScope.mockRejectedValueOnce({
      data: { code: 30039, data: { failedUserIds: ['u9'] } },
    });
    view.groups()[0].props['onUpdate:value'](10);
    await settle();
    const callsBefore = roleMocks.updateScope.mock.calls.length;
    await click(view.root, '保存');
    expect(roleMocks.updateScope).toHaveBeenCalledTimes(callsBefore + 1);
    expect(sessionMocks.reportSessionCleanupIncomplete).toHaveBeenCalledWith(
      ['u9'],
      expect.objectContaining({ mode: 'saved' })
    );

    // 断网：提示结果未知不自动重发
    roleMocks.updateScope.mockRejectedValueOnce(new Error('timeout'));
    view.groups()[0].props['onUpdate:value'](0);
    await settle();
    const callsBeforeNet = roleMocks.updateScope.mock.calls.length;
    await click(view.root, '保存');
    expect(roleMocks.updateScope).toHaveBeenCalledTimes(callsBeforeNet + 1);
    expect(message.warning).toHaveBeenCalledWith(
      expect.objectContaining({ content: '请求结果未知，请刷新核对后再操作' })
    );
  });

  it('批量设置覆盖所有匹配页，保留筛选外范围和整栏原值', async () => {
    const original = [{ dataScopeType: 1, viewType: 0, departmentIds: [] }];
    roleMocks.queryRoleScope.mockResolvedValue({ data: original });
    const view = await mount(ref('600'), Array.from({ length: 13 }, (_, i) => i + 1));
    const search = all(view.root).find((item) => item.type === 'a-input')!;
    search.props['onUpdate:value']('业务');
    await settle();
    expect(view.groups()).toHaveLength(10);
    await click(view.root,'批量设置');
    const target = all(view.root).find((item) => item.props.placeholder === '批量设置范围')!;
    target.props['onUpdate:value'](1);
    await settle();
    await click(view.root, '应用到 12 项');
    await click(view.root, '保存');
    expect(roleMocks.updateScope).toHaveBeenCalledWith({
      roleId: '600',
      beforeDataScopeItemList: original,
      dataScopeItemList: [
        ...original,
        ...Array.from({ length: 12 }, (_, i) => ({ dataScopeType: i + 2, viewType: 1, departmentIds: [] })),
      ],
    });
  });

  it('只读有效范围模式可同时列出仅本人和指定部门', async () => {
    const effectiveList: ScopeSelectionItem[] = [
      { dataScopeType: 1, viewType: 0, departmentIds: [] },
      { dataScopeType: 1, viewType: 3, departmentIds: ['101', '102'] },
    ];
    const root = node('root');
    const app = renderer.createApp(
      defineComponent({
        setup() {
          const defs = buildDefinitions([1]);
          return () =>
            h(ScopeSelection, {
              definitions: defs,
              modelValue: effectiveList,
              readonly: true,
              effectiveMode: true,
            });
        },
      })
    );
    for (const name of ['a-row', 'a-col', 'a-tag', 'a-empty', 'a-radio-group', 'a-radio', 'a-select', 'a-button']) {
      app.component(name, container(name));
    }
    app.component('a-table', PermissionTableStub);
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();

    const tags = all(root).filter((item) => item.type === 'a-tag').map((item) => content(item).trim());
    expect(tags).toEqual(['0', '3']);
    const deptSelect = all(root).find((item) => item.type === 'department-tree-select');
    expect(deptSelect?.props).toMatchObject({
      source: 'options',
      disabled: true,
      value: ['101', '102'],
    });
  });
});

describe('角色仓库范围', () => {
  const read = { dataScopeType: 301, viewType: 4, departmentIds: [], warehouseIds: ['11'] };
  const operate = { dataScopeType: 302, viewType: 10, departmentIds: [], warehouseIds: [] };
  const rows = [{ id: '11', name: '总仓' }, { id: '12', name: '子仓', parentId: '11' }];

  it('仅查询角色只看交集标签和全部，不取全部栏候选或显示保存', async () => {
    userState.permissions.delete('system:role:dataScope:update');
    roleMocks.queryRoleScope.mockResolvedValue({ data: [read, operate] });
    warehouseMocks.queryTree.mockResolvedValue({ data: rows });
    const view = await mount(ref('600'), [301, 302]);
    await settle();
    expect(warehouseMocks.queryTree.mock.calls).toEqual([[{ roleId: '600', purpose: 'grantRead' }]]);
    const tags = all(view.root).filter((item) => item.type === 'a-tag').map((item) => content(item).trim());
    expect(tags).toEqual(['总仓', '全部']);
    expect(content(view.root)).not.toContain('保存');
    expect(view.groups()).toHaveLength(0);
  });

  it('父子仓独立，拒绝候选外的 ID，已授全部的操作范围也可编辑', async () => {
    roleMocks.queryRoleScope.mockResolvedValue({ data: [read, operate] });
    warehouseMocks.queryTree.mockResolvedValue({ data: rows });
    const view = await mount(ref('600'), [301, 302]);
    await settle();
    expect(view.groups()).toHaveLength(2);
    expect(warehouseMocks.queryTree).toHaveBeenCalledWith({ roleId: '600', purpose: 'grantOperate' });
    const select = all(view.root).find((item) => item.props.placeholder === '选择仓库（不含下级）')!;
    expect(select.props.value).toEqual(['11']);
    select.props['onUpdate:value'](['12', '999']);
    await settle();
    await click(view.root, '保存');
    expect(roleMocks.updateScope).toHaveBeenCalledWith({
      roleId: '600',
      beforeDataScopeItemList: [read, operate],
      dataScopeItemList: [{ ...read, warehouseIds: ['12'] }, operate],
    });
  });

  it('批量选仓只列两类候选的交集，不把查询范围带入操作范围', async () => {
    roleMocks.queryRoleScope.mockResolvedValue({ data: [] });
    warehouseMocks.queryTree.mockImplementation(({ purpose }) => ({ data: purpose === 'grantRead' ? rows : rows.slice(1) }));
    const view = await mount(ref('600'), [301, 302]);
    await settle();
    await click(view.root, '批量设置');
    all(view.root).find((item) => item.props.placeholder === '批量设置范围')!.props['onUpdate:value'](4);
    await settle();
    const batch = all(view.root).find((item) => item.props.placeholder === '批量选择仓库（不含下级）')!;
    expect(batch.props.options).toEqual([{ label: '子仓', value: '12' }]);
    batch.props['onUpdate:value'](['11', '12']);
    await settle();
    await click(view.root, '应用到 2 项');
    await click(view.root, '保存');
    expect(roleMocks.updateScope).toHaveBeenCalledWith({
      roleId: '600',
      beforeDataScopeItemList: [],
      dataScopeItemList: [301, 302].map((dataScopeType) => ({ dataScopeType, viewType: 4, warehouseIds: ['12'], departmentIds: [] })),
    });
  });

  it('候选失败后禁止提交，刷新后可单独移除失效仓库', async () => {
    const previous = { ...read, warehouseIds: ['11', '99'] };
    roleMocks.queryRoleScope.mockResolvedValue({ data: [{ ...previous, invalidWarehouseIds: ['99'] }] });
    warehouseMocks.queryTree.mockRejectedValueOnce(new Error('加载失败')).mockResolvedValue({ data: rows });
    const view = await mount(ref('600'), [301]);
    await settle();
    expect(all(view.root).find((item) => content(item).trim() === '保存' && item.type === 'a-button')?.props.disabled).toBe(true);
    await click(view.root, '刷新');
    await settle();
    const invalid = all(view.root).find((item) => item.type === 'a-tag' && content(item).includes('已失效仓库'))!;
    invalid.props.onClose({ preventDefault: vi.fn() });
    await settle();
    await click(view.root, '保存');
    expect(roleMocks.updateScope).toHaveBeenCalledWith({
      roleId: '600', beforeDataScopeItemList: [previous], dataScopeItemList: [read],
    });
  });
});
