/*
 * 往来单位分类列表、分类树组件、加工类型组件与接口契约单元测试
 *
 * @author lzl
 * @since 2026-12-23
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as VueRuntime from 'vue';
import { reactive, ssrContextKey } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { unbindTabSession } from '/@/lib/session-response';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import {
  buildCategoryTree,
  collectCategorySubtreeIds,
  formatCategoryLabel,
  isExternalCategory,
  type PartnerCategoryVO,
  type PartnerFactoryTypeVO,
} from '/@/api/business/partner/category/category-model';
import { categoryApi } from '/@/api/business/partner/category/category-api';
import CategoryList from '../list.vue';
import CategoryForm from '../form.vue';
import CategoryTree from '../components/category-tree.vue';
import FactoryType from '../../factory/components/factory-type.vue';

const {
  getRequestMock,
  postRequestMock,
  putRequestMock,
  deleteRequestMock,
  modalConfirmMock,
  messageWarningMock,
  messageSuccessMock,
  routeState,
  userState,
} = vi.hoisted(() => ({
  getRequestMock: vi.fn(),
  postRequestMock: vi.fn(),
  putRequestMock: vi.fn(),
  deleteRequestMock: vi.fn(),
  modalConfirmMock: vi.fn(),
  messageWarningMock: vi.fn(),
  messageSuccessMock: vi.fn(),
  routeState: { path: '/business/partner/factory-category/list' },
  userState: {
    permissionsReady: true,
    perms: new Set<string>([
      'partner:factoryCategory:query',
      'partner:factoryCategory:create',
      'partner:factoryCategory:update',
      'partner:factoryCategory:delete',
      'partner:factoryCategory:move',
      'partner:factoryCategory:up',
      'partner:factoryCategory:down',
      'partner:supplierCategory:query',
      'partner:supplierCategory:create',
      'partner:supplierCategory:update',
      'partner:supplierCategory:delete',
      'partner:supplierCategory:move',
      'partner:supplierCategory:up',
      'partner:supplierCategory:down',
      'partner:factoryType:query',
      'partner:factoryType:create',
      'partner:factoryType:update',
      'partner:factoryType:delete',
    ]),
    viewFields: new Set<string>([
      'partnerFactoryCategory:name',
      'partnerFactoryCategory:code',
      'partnerFactoryCategory:parentId',
      'partnerFactoryCategory:sortOrder',
      'partnerFactoryCategory:erpMappingId',
      'partnerFactoryCategory:nameEn',
      'partnerSupplierCategory:name',
      'partnerSupplierCategory:code',
      'partnerSupplierCategory:parentId',
      'partnerSupplierCategory:sortOrder',
      'partnerFactoryType:name',
      'partnerFactoryType:sortOrder',
      'partnerFactoryType:remark',
    ]),
    editFields: new Set<string>([
      'partnerFactoryCategory:name',
      'partnerFactoryCategory:code',
      'partnerFactoryCategory:parentId',
      'partnerFactoryCategory:sortOrder',
      'partnerSupplierCategory:name',
      'partnerSupplierCategory:code',
      'partnerSupplierCategory:parentId',
      'partnerSupplierCategory:sortOrder',
      'partnerFactoryType:name',
      'partnerFactoryType:sortOrder',
      'partnerFactoryType:remark',
    ]),
  },
}));

vi.mock('/@/store/modules/system/app-config', () => ({
  useAppConfigStore: () => ({ startFullScreen: vi.fn(), exitFullScreen: vi.fn() }),
}));

vi.mock('/@/utils/local-util', () => ({
  localRead: vi.fn(() => ''),
  localSave: vi.fn(),
  localRemove: vi.fn(),
  localClear: vi.fn(),
}));

vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      name: 'RecordPanelStub',
      props: { open: Boolean, title: String },
      emits: ['close'],
      setup(props, { slots, expose, emit }) {
        const close = () => emit('close');
        expose({ requestClose: async () => { close(); return true; } });
        return () =>
          props.open
            ? h('record-panel', { title: props.title }, [
                slots.default?.(),
                slots.footer?.({ close }),
              ])
            : null;
      },
    }),
  };
});

vi.mock('/@/components/framework/record-list/record-table.vue', async () => ({
  default: (await import('/@/test-utils/renderer')).container('record-table'),
}));

vi.mock('/@/components/support/table-operator/index.vue', async () => ({
  default: (await import('/@/test-utils/renderer')).container('table-operator'),
}));

vi.mock('/@/lib/axios', () => ({
  getRequest: getRequestMock,
  postRequest: postRequestMock,
  putRequest: putRequestMock,
  deleteRequest: deleteRequestMock,
}));

vi.mock('vue-router', () => ({
  useRoute: () => reactive(routeState),
  matchedRouteKey: Symbol('matchedRoute'),
  onBeforeRouteLeave: vi.fn(),
}));

vi.mock('ant-design-vue', () => ({
  Modal: { confirm: modalConfirmMock },
  message: {
    warning: messageWarningMock,
    success: messageSuccessMock,
    error: vi.fn(),
    info: vi.fn(),
  },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));

vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    get permissionsReady() {
      return userState.permissionsReady;
    },
    hasPermission: (code: string) => userState.perms.has(code),
    canViewField: (res: string, field: string) => userState.permissionsReady && userState.viewFields.has(`${res}:${field}`),
    canEditField: (res: string, field: string) => userState.permissionsReady && userState.editFields.has(`${res}:${field}`),
  }),
}));

vi.mock('/@/lib/error-reporter', () => ({
  errorReporter: { captureError: vi.fn() },
}));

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

ensureClientRender(CategoryForm as Record<string, any>, '../form.vue');
ensureClientRender(CategoryList as Record<string, any>, '../list.vue');
ensureClientRender(CategoryTree as Record<string, any>, '../components/category-tree.vue');
ensureClientRender(FactoryType as Record<string, any>, '../../factory/components/factory-type.vue');

function registerAntStubs(app: ReturnType<typeof renderer.createApp>) {
  app.config.warnHandler = () => {};
  app.provide(ssrContextKey, { modules: new Set() });
  app.component('a-form', VueRuntime.defineComponent({
    setup(_, { slots, expose, attrs }) {
      expose({ validateFields: async () => {} });
      return () => VueRuntime.h('a-form', attrs, slots.default?.());
    },
  }));
  for (const name of [
    'a-row',
    'a-col',
    'a-form-item',
    'a-input',
    'a-input-number',
    'a-textarea',
    'a-button',
    'a-space',
    'a-card',
    'a-alert',
    'a-spin',
    'a-tree',
    'a-tree-select',
    'a-modal',
    'a-empty',
    'a-result',
    'a-tag',
    'a-descriptions',
    'a-descriptions-item',
    'a-list',
    'a-list-item',
    'PlusOutlined',
    'ReloadOutlined',
    'SearchOutlined',
  ]) {
    app.component(name, container(name));
  }
}

let unmount: () => void = () => {};

afterEach(() => {
  unmount();
  unmount = () => {};
  getRequestMock.mockReset();
  postRequestMock.mockReset();
  putRequestMock.mockReset();
  deleteRequestMock.mockReset();
  modalConfirmMock.mockReset();
  messageWarningMock.mockReset();
  messageSuccessMock.mockReset();
  routeState.path = '/business/partner/factory-category/list';
  userState.permissionsReady = true;
  userState.viewFields.add('partnerFactoryType:remark');
  userState.editFields.add('partnerFactoryType:name');
  userState.editFields.add('partnerFactoryCategory:name');
  userState.editFields.add('partnerFactoryCategory:code');
  userState.editFields.add('partnerFactoryCategory:sortOrder');
  userState.perms.add('partner:factoryCategory:update');
  unbindTabSession();
});

describe('往来单位分类与加工类型', () => {
  it('纯函数正确构树、排除移动目标整棵子树、收集后代主键并按查看权格式化标签', () => {
    const rows: PartnerCategoryVO[] = [
      { id: '1933058779095905001', version: 1, parentId: null, code: 'A', name: '大类A', sortOrder: 0 },
      { id: '1933058779095905002', version: 1, parentId: '1933058779095905001', code: 'A1', name: '中类A1', sortOrder: 0 },
      { id: '1933058779095905003', version: 1, parentId: '1933058779095905002', code: 'A1-1', name: '小类A1-1', sortOrder: 0 },
      { id: '1933058779095905004', version: 1, parentId: null, code: 'B', name: '大类B', sortOrder: 1, sourceTenantId: 'ext-1' },
    ];

    const fullTree = buildCategoryTree(rows, (r) => formatCategoryLabel(r, true, true), true);
    expect(fullTree).toHaveLength(2);
    expect(fullTree[0].children?.[0].children?.[0].id).toBe('1933058779095905003');

    // 移动大类 A 时，排除自身及全部后代，防止前端选中自身子树形成环
    const moveCandidates = buildCategoryTree(rows, (r) => r.name || r.id, true, '1933058779095905001');
    expect(moveCandidates.map((n) => n.id)).toEqual(['1933058779095905004']);

    // 收集含自身在内的全部后代供父类筛选
    expect(collectCategorySubtreeIds(rows, '1933058779095905001')).toEqual([
      '1933058779095905001',
      '1933058779095905002',
      '1933058779095905003',
    ]);

    // 无查看权时仅展示主键 ID，不泄露名称或编码
    expect(formatCategoryLabel(rows[0], false, false)).toBe('1933058779095905001');
    expect(isExternalCategory(rows[3])).toBe(true);
    expect(isExternalCategory(rows[0])).toBe(false);
  });

  it('categoryApi 严格按固定身份分发字面量路径且加工类型固定访问专属路径', async () => {
    getRequestMock.mockResolvedValue({ code: 0, ok: true, data: [] });
    postRequestMock.mockResolvedValue({ code: 0, ok: true, data: '1' });
    putRequestMock.mockResolvedValue({ code: 0, ok: true });
    deleteRequestMock.mockResolvedValue({ code: 0, ok: true });

    await categoryApi.queryConfiguration('factory');
    await categoryApi.queryTree('factory');
    await categoryApi.create('factory', { code: 'F1', name: '厂分类' });
    await categoryApi.update('factory', { id: '1', version: 0, name: '新名' });
    await categoryApi.move('factory', { id: '1', version: 0, parentId: null });
    await categoryApi.changeOrder('factory', { id: '1', version: 0, adjacentId: '2', adjacentVersion: 0, direction: 'up' });
    await categoryApi.delete('factory', { id: '1', version: 0 });

    await categoryApi.queryConfiguration('supplier');
    await categoryApi.queryTree('supplier');
    await categoryApi.move('supplier', { id: '10', version: 1, parentId: '20' });

    await categoryApi.queryTypes();
    await categoryApi.createType({ name: '洗水', sortOrder: 1 });
    await categoryApi.updateType({ id: '99', originalName: '洗水', name: '特种洗水' });
    await categoryApi.deleteType({ id: '99', originalName: '特种洗水' });

    expect(getRequestMock).toHaveBeenCalledWith('/admin/partner/factory/category/configuration');
    expect(getRequestMock).toHaveBeenCalledWith('/admin/partner/factory/category/tree');
    expect(postRequestMock).toHaveBeenCalledWith('/admin/partner/factory/category', { code: 'F1', name: '厂分类' });
    expect(putRequestMock).toHaveBeenCalledWith('/admin/partner/factory/category', { id: '1', version: 0, name: '新名' });
    expect(putRequestMock).toHaveBeenCalledWith('/admin/partner/factory/category/parent', { id: '1', version: 0, parentId: null });
    expect(putRequestMock).toHaveBeenCalledWith('/admin/partner/factory/category/order', {
      id: '1',
      version: 0,
      adjacentId: '2',
      adjacentVersion: 0,
      direction: 'up',
    });
    expect(deleteRequestMock).toHaveBeenCalledWith('/admin/partner/factory/category', { id: '1', version: 0 });
    expect(getRequestMock).toHaveBeenCalledWith('/admin/partner/supplier/category/configuration');
    expect(getRequestMock).toHaveBeenCalledWith('/admin/partner/supplier/category/tree');
    expect(putRequestMock).toHaveBeenCalledWith('/admin/partner/supplier/category/parent', { id: '10', version: 1, parentId: '20' });
    expect(getRequestMock).toHaveBeenCalledWith('/admin/partner/factory/type/list');
    expect(postRequestMock).toHaveBeenCalledWith('/admin/partner/factory/type', { name: '洗水', sortOrder: 1 });
    expect(putRequestMock).toHaveBeenCalledWith('/admin/partner/factory/type', {
      id: '99',
      originalName: '洗水',
      name: '特种洗水',
    });
    expect(deleteRequestMock).toHaveBeenCalledWith('/admin/partner/factory/type', { id: '99', originalName: '特种洗水' });
  });

  it.each(['supplier', 'factory'])('%s 分类详情优先唯一勾选行，多选禁用按钮，双击仍以所在行为准', async (kind) => {
    routeState.path = '/business/partner/' + kind + '-category/list';
    const categories = [
      { id: '101', version: 1, code: 'L-01', name: '本地类别', sortOrder: 0 },
      { id: '102', version: 1, code: 'E-01', name: '上级下发', sourceTenantId: '200', sortOrder: 1 },
    ];
    getRequestMock.mockImplementation(async (url: string) => ({
      code: 0,
      ok: true,
      data: url.endsWith('/tree') ? categories : { useIntl: false, importEnabled: false },
    }));
    const app = renderer.createApp(CategoryList);
    registerAntStubs(app);
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();
    const table = all(root).find((item) => item.type === 'record-table')!.props;
    const rows = table['data-source'] ?? table.dataSource;
    const button = (text: string) => all(root).find((item) => item.type === 'a-button' && content(item).trim() === text);
    const local = rows.find((item: PartnerCategoryVO) => item.id === '101');
    const rowEvent = { target: { closest: () => null }, detail: 1 };
    table.customRow(local).onClick(rowEvent);
    await settle();
    expect(button('详情')?.props.disabled).toBe(false);
    // 相邻节点的来源不应影响本地用户在未筛选树中的调序权限。
    expect(button('下移')?.props.disabled).toBe(false);
    table.rowSelection.onChange(['101', '102']);
    await settle();
    expect(button('详情')?.props.disabled).toBe(true);
    expect(button('移动')?.props.disabled).toBe(true);
    expect(button('删除')?.props.disabled).toBe(false);
    await button('详情')!.props.onClick();
    expect(all(root).some((item) => item.type === 'record-panel')).toBe(false);

    table.rowSelection.onChange(['102']);
    await settle();
    expect(button('详情')?.props.disabled).toBe(false);
    await button('详情')!.props.onClick();
    await settle();
    expect(all(root).find((item) => item.type === 'a-input' && item.props.value === '上级下发')?.props.disabled).toBe(false);
    expect(button('保存')).toBeDefined();
    expect(button('移动')?.props.disabled).toBe(false);
    expect(button('上移')?.props.disabled).toBe(false);
    expect(button('删除')?.props.disabled).toBe(false);

    table.customRow(local).onDblclick(rowEvent);
    await settle();
    expect(all(root).some((item) => item.type === 'a-input' && item.props.value === '本地类别')).toBe(true);
    expect(button('保存')).toBeDefined();
    expect(postRequestMock).not.toHaveBeenCalled();
    expect(putRequestMock).not.toHaveBeenCalled();
  });

  it('外部分类双击可按字段权限保存差异，不回写来源，缺操作权限时只展示详情', async () => {
    const row = { id: '102', version: 3, code: 'EXT-01', name: '外部分类', sourceTenantId: '200', sourceId: 'KEY-01' };
    getRequestMock.mockImplementation(async (url: string) => ({
      code: 0,
      ok: true,
      data: url.endsWith('/tree') ? [row] : { fields: [], layout: {}, useIntl: false },
    }));
    putRequestMock.mockResolvedValue({ code: 0, ok: true });
    userState.editFields.delete('partnerFactoryCategory:code');
    const app = renderer.createApp(CategoryList);
    registerAntStubs(app);
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();
    const openExternal = async () => {
      const table = all(root).find((item) => item.type === 'record-table')!.props;
      const external = (table['data-source'] ?? table.dataSource)[0];
      table.customRow(external).onDblclick({ target: { closest: () => null }, detail: 2 });
      await settle();
    };
    await openExternal();
    const input = (value: string) => all(root).find((item) => item.type === 'a-input' && item.props.value === value);
    const save = () => all(root).find((item) => item.type === 'a-button' && content(item).trim() === '保存');
    const panelTitle = () => all(root).find((item) => item.type === 'record-panel')?.props.title;
    expect(panelTitle()).toBe('编辑加工厂分类');
    expect(all(root).find((item) => item.type === 'a-tree-select' && item.props.placeholder === '一级分类')?.props.disabled).toBe(true);
    expect(input('EXT-01')?.props.disabled).toBe(true);
    expect(input('外部分类')?.props.disabled).toBe(false);
    input('外部分类')!.props['onUpdate:value'](' 新分类 ');
    await settle();
    getRequestMock.mockResolvedValueOnce({ code: 0, ok: true, data: [{ ...row, name: '新分类', version: 7 }] });
    await save()!.props.onClick();
    await settle();
    expect(putRequestMock).toHaveBeenCalledWith('/admin/partner/factory/category', { id: '102', version: 3, name: '新分类' });
    expect(panelTitle()).toBe('编辑加工厂分类');
    expect(input('新分类')?.props.disabled).toBe(false);
    expect(input('EXT-01')?.props.disabled).toBe(true);
    await all(root).find((item) => item.type === 'a-button' && content(item).trim() === '取消')!.props.onClick();
    await settle();
    expect(panelTitle()).toBeUndefined();
    userState.perms.delete('partner:factoryCategory:update');
    await openExternal();
    expect(content(root)).toContain('新分类');
    expect(content(root)).toContain('EXT-01');
    expect(panelTitle()).toBe('加工厂分类详情');
    expect(save()).toBeUndefined();
    expect(putRequestMock).toHaveBeenCalledTimes(1);
  });

  it('独立分类列表页按固定路由绑定身份与 TABLE_ID，无分类导入按钮，且按多语言开关裁剪译名列', async () => {
    routeState.path = '/business/partner/supplier-category/list';
    getRequestMock.mockImplementation((url: string) => {
      if (url.endsWith('/configuration')) {
        return Promise.resolve({ code: 0, ok: true, data: { useIntl: false, importEnabled: false } });
      }
      return Promise.resolve({
        code: 0,
        ok: true,
        data: [{ id: '2001', version: 1, parentId: null, code: 'S1', name: '面料', sortOrder: 0 }],
      });
    });

    const app = renderer.createApp(CategoryList);
    registerAntStubs(app);
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();

    expect(getRequestMock).toHaveBeenCalledWith('/admin/partner/supplier/category/configuration');
    expect(getRequestMock).toHaveBeenCalledWith('/admin/partner/supplier/category/tree');

    const operator = all(root).find((el) => el.type === 'table-operator');
    expect(operator?.props['table-id'] ?? operator?.props.tableId).toBe(
      TABLE_ID_CONST.BUSINESS.PARTNER_SUPPLIER_CATEGORY
    );

    // 确认无导入按钮
    const buttons = all(root).filter((el) => el.type === 'a-button');
    expect(buttons.some((btn) => content(btn).includes('导入'))).toBe(false);
    // 重置全部筛选只重取一次配置和树，避免重复请求同一批分类。
    getRequestMock.mockClear();
    await buttons.find((btn) => content(btn).trim() === '重置')!.props.onClick();
    await settle();
    expect(getRequestMock).toHaveBeenCalledTimes(2);
    expect(getRequestMock).toHaveBeenCalledWith('/admin/partner/supplier/category/configuration');
    expect(getRequestMock).toHaveBeenCalledWith('/admin/partner/supplier/category/tree');

    // 确认无多语言译名列，且模拟 TableOperator 传回受限列时被过滤
    const table = all(root).find((el) => el.type === 'record-table');
    const colKeys = (table?.props.columns || []).map((c: { dataIndex: string }) => c.dataIndex);
    expect(colKeys).toContain('name');
    expect(colKeys).toContain('code');
    expect(colKeys).not.toContain('nameEn');

    // 撤权 erpMappingId 后即便列配置传回该列，也不应重新出现在表格列中
    userState.viewFields.delete('partnerSupplierCategory:erpMappingId');
    operator?.props['onUpdate:modelValue']?.([
      { title: '分类名称', dataIndex: 'name', width: 260 },
      { title: '外部映射编号', dataIndex: 'erpMappingId', width: 180 },
    ]);
    await settle();
    const afterColKeys = (table?.props.columns || []).map((c: { dataIndex: string }) => c.dataIndex);
    expect(afterColKeys).not.toContain('erpMappingId');
  });

  it('category-tree.vue 在 T5 只读模式不展示维护按钮，在 T6 可维护模式支持选点与仅移动分类树', async () => {
    const factoryCategories: PartnerCategoryVO[] = [
      { id: '3001', version: 1, parentId: null, code: 'F1', name: '针织厂', sortOrder: 0 },
      { id: '3002', version: 1, parentId: '3001', code: 'F1-1', name: '圆机针织', sortOrder: 0 },
    ];
    getRequestMock.mockResolvedValue({ code: 0, ok: true, data: factoryCategories });

    // T5 只读浏览模式
    const onSelect = vi.fn();
    const readOnlyApp = renderer.createApp(CategoryTree, {
      archiveType: 'factory',
      editable: false,
      onSelect,
    });
    registerAntStubs(readOnlyApp);
    const readOnlyRoot = node('root');
    const vm = readOnlyApp.mount(readOnlyRoot) as any;
    await settle();

    // 不应请求 configuration，只读模式无“新建”“删除”按钮
    expect(getRequestMock).toHaveBeenCalledWith('/admin/partner/factory/category/tree');
    const readOnlyButtons = all(readOnlyRoot).filter((el) => el.type === 'a-button');
    expect(readOnlyButtons.some((btn) => content(btn).includes('新建'))).toBe(false);

    // 触发选中父节点，返回含后代 ID 列表
    const treeNode = all(readOnlyRoot).find((el) => el.type === 'a-tree');
    treeNode?.props.onSelect?.(['3001']);
    await settle();
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({
        id: '3001',
        descendantIds: ['3001', '3002'],
      })
    );

    // 调用 clearSelection 清除选择并通知父页
    vm.clearSelection();
    await settle();
    expect(onSelect).toHaveBeenLastCalledWith({ id: null, node: null, descendantIds: [] });
    readOnlyApp.unmount();

    // T6 可维护供应商分类树模式
    getRequestMock.mockImplementation((url: string) => {
      if (url.endsWith('/configuration')) {
        return Promise.resolve({ code: 0, ok: true, data: { useIntl: false, importEnabled: false } });
      }
      return Promise.resolve({
        code: 0,
        ok: true,
        data: [
          { id: '4001', version: 2, parentId: null, code: 'S1', name: '面料', sortOrder: 0, sourceId: 'S1-EXT' },
          { id: '4002', version: 1, parentId: null, code: 'S2', name: '辅料', sortOrder: 1 },
        ],
      });
    });

    const editableApp = renderer.createApp(CategoryTree, {
      archiveType: 'supplier',
      editable: true,
      selectedId: '4001',
    });
    registerAntStubs(editableApp);
    const editableRoot = node('root');
    editableApp.mount(editableRoot);
    unmount = () => editableApp.unmount();
    await settle();

    const editableButtons = all(editableRoot).filter((el) => el.type === 'a-button');
    expect(editableButtons.some((btn) => content(btn).includes('新建'))).toBe(true);
    for (const label of ['编辑', '移动', '下移', '删除']) {
      expect(editableButtons.find((btn) => content(btn).trim() === label)?.props.disabled).toBe(false);
    }
    putRequestMock.mockResolvedValue({ code: 0, ok: true });
    await editableButtons.find((btn) => content(btn).trim() === '下移')!.props.onClick();
    await settle();
    expect(putRequestMock).toHaveBeenCalledWith('/admin/partner/supplier/category/order', {
      id: '4001', version: 2, adjacentId: '4002', adjacentVersion: 1, direction: 'down',
    });
    await editableButtons.find((btn) => content(btn).trim() === '编辑')!.props.onClick();
    await settle();
    expect(all(editableRoot).find((el) => el.type === 'a-input' && el.props.value === '面料')?.props.disabled).toBe(false);
  });

  it('侧栏移动分类后留窗，返回根级时沿用同一分类的新版本', async () => {
    const source = { id: '4001', version: 3, parentId: null as string | null, name: '面料' };
    const target = { id: '4002', version: 1, parentId: null, name: '分类组' };
    getRequestMock.mockImplementation(async (url: string) => ({
      data: url.endsWith('/tree') ? [{ ...source }, target] : { fields: [], useIntl: false },
    }));
    putRequestMock.mockImplementation(async (_url: string, body: { parentId: string | null }) => {
      source.parentId = body.parentId;
      source.version += 4;
      return { code: 0, ok: true };
    });
    const app = renderer.createApp(CategoryTree, { archiveType: 'supplier', editable: true, selectedId: source.id });
    registerAntStubs(app);
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();
    const button = (label: string) => all(root).find((el) => el.type === 'a-button' && content(el).trim() === label)!;
    await button('移动').props.onClick();
    await settle();
    const modal = () => all(root).find((el) => el.type === 'a-modal' && el.props.title === '移动分类')!;
    for (const next of [target.id, undefined]) {
      const version = source.version;
      all(modal()).find((el) => el.type === 'a-tree-select')!.props['onUpdate:value'](next);
      await settle();
      await all(modal()).find((el) => el.type === 'a-button' && content(el).trim() === '确定')!.props.onClick();
      await settle();
      expect(putRequestMock).toHaveBeenLastCalledWith('/admin/partner/supplier/category/parent', {
        id: source.id, version, parentId: next ?? null,
      });
      expect(modal().props.open).toBe(true);
      expect(all(modal()).find((el) => el.type === 'a-button' && content(el).trim() === '确定')?.props.disabled).toBe(true);
    }
    expect(putRequestMock).toHaveBeenCalledTimes(2);
  });

  it('加工类型新增后读取原值，继续修改只能发送更新', async () => {
    const rows: PartnerFactoryTypeVO[] = [];
    getRequestMock.mockImplementation(async () => ({ data: rows.map((row) => ({ ...row })) }));
    postRequestMock.mockImplementation(async () => {
      rows.push({ id: '55', name: '打样', sortOrder: 6, remark: null });
      return { data: '55' };
    });
    putRequestMock.mockImplementation(async () => {
      rows[0].name = '打样加工';
      return { code: 0, ok: true };
    });
    const app = renderer.createApp(FactoryType);
    registerAntStubs(app);
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();
    const button = (label: string) => all(root).find((el) => el.type === 'a-button' && content(el).trim() === label)!;
    await button('新建').props.onClick();
    await settle();
    for (const name of ['打样', '打样加工']) {
      const modal = all(root).find((el) => el.type === 'a-modal')!;
      all(modal).find((el) => el.type === 'a-input')!.props['onUpdate:value'](name);
      await settle();
      await button('保存').props.onClick();
      await settle();
      expect(modal.props.open).toBe(true);
      expect(modal.props.title).toBe('编辑加工类型');
      expect(all(modal).find((el) => el.type === 'a-input-number')?.props.value).toBe(6);
    }
    expect(postRequestMock).toHaveBeenCalledTimes(1);
    expect(putRequestMock).toHaveBeenCalledWith('/admin/partner/factory/type', expect.objectContaining({
      id: '55', originalName: '打样', originalSortOrder: 6, name: '打样加工',
    }));
  });

  it('factory-type.vue 维护专管加工类型，删除仅传可见原值，缺必填修改权阻止新增', async () => {
    const types: PartnerFactoryTypeVO[] = [
      { id: '5001', name: '外发车缝', sortOrder: 1, remark: '隐藏备注' },
    ];
    getRequestMock.mockResolvedValue({ code: 0, ok: true, data: types });
    deleteRequestMock.mockResolvedValue({ code: 0, ok: true });

    // 收回 remark 查看权，验证删除时不会附带 originalRemark
    userState.viewFields.delete('partnerFactoryType:remark');

    const onSelect = vi.fn();
    const app = renderer.createApp(FactoryType, {
      selectedId: '5001',
      onSelect,
    });
    registerAntStubs(app);
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();

    expect(getRequestMock).toHaveBeenCalledWith('/admin/partner/factory/type/list');

    // 点击删除触发 Modal.confirm 并确认执行
    const deleteBtn = all(root).find((el) => el.type === 'a-button' && content(el).includes('删除'));
    expect(deleteBtn).toBeDefined();
    deleteBtn?.props.onClick?.();
    expect(modalConfirmMock).toHaveBeenCalledTimes(1);
    const confirmConfig = modalConfirmMock.mock.calls[0][0];
    await confirmConfig.onOk();
    await settle();

    expect(deleteRequestMock).toHaveBeenCalledWith('/admin/partner/factory/type', {
      id: '5001',
      originalName: '外发车缝',
      originalSortOrder: 1,
    });

    // 收回 name 修改权后点击新建，应阻止打开并提示缺少必填字段修改权限
    userState.editFields.delete('partnerFactoryType:name');
    const createBtn = all(root).find((el) => el.type === 'a-button' && content(el).includes('新建'));
    createBtn?.props.onClick?.();
    expect(messageWarningMock).toHaveBeenCalledWith('缺少必填字段修改权限：加工类型名称');
  });

  it('新增只要求分类名称修改权，留空由系统发号，已有编码按当前分类的修改权编辑', async () => {
    getRequestMock.mockResolvedValue({ code: 0, ok: true, data: { fields: [], layout: {} } });
    putRequestMock.mockResolvedValue({ code: 0, ok: true });
    const rows: PartnerCategoryVO[] = [
      { id: '6001', version: 3, parentId: null, code: 'F-01', name: '原分类', sortOrder: 1, erpMappingId: 'ERP1' },
    ];

    // 没有名称修改权仍不可新建。
    userState.editFields.delete('partnerFactoryCategory:name');
    userState.editFields.delete('partnerFactoryCategory:code');
    const app = renderer.createApp(CategoryForm, {
      archiveType: 'factory',
      categories: rows,
      useIntl: false,
    });
    registerAntStubs(app);
    const root = node('root');
    const vm = app.mount(root) as any;
    unmount = () => app.unmount();

    await vm.showModal();
    expect(vm.open).toBe(false);
    expect(messageWarningMock).toHaveBeenCalledWith('缺少必填字段修改权限：分类名称');

    // 无编码修改权时不带入旧码，不阻止新建。
    userState.editFields.add('partnerFactoryCategory:name');
    await vm.showModal(undefined, { code: '旧码', name: '新分类' });
    await settle();
    expect(vm.open).toBe(true);
    const codeInput = all(root).find((el) => el.type === 'a-input' && el.props.placeholder === '保存时自动生成');
    expect(codeInput?.props.disabled).toBe(true);
    expect(codeInput?.props.value).toBeUndefined();

    await vm.showModal(rows[0]);
    await settle();
    expect(all(root).find((el) => el.type === 'a-input' && el.props.value === 'F-01')?.props.disabled).toBe(true);

    // 2. 只改编码，保留前导零、大小写以及主键版本。
    userState.editFields.add('partnerFactoryCategory:code');
    userState.editFields.delete('partnerFactoryCategory:sortOrder');
    await vm.showModal(rows[0]);
    await settle();
    expect(vm.open).toBe(true);
    expect(content(root)).toContain('【无修改权限】');
    const existing = all(root).find((el) => el.type === 'a-input' && el.props.value === 'F-01');
    expect(existing?.props.disabled).toBe(false);
    existing!.props['onUpdate:value'](' 00-xY ');
    await settle();
    const latest = { ...rows[0], version: 8, code: '00-xY' };
    getRequestMock.mockResolvedValueOnce({ code: 0, ok: true, data: [latest] });
    await all(root).find((el) => el.type === 'a-button' && content(el).trim() === '保存')!.props.onClick();
    await settle();
    expect(putRequestMock).toHaveBeenCalledWith('/admin/partner/factory/category', { id: '6001', version: 3, code: '00-xY' });
    expect(vm.open).toBe(true);
    expect(vm.dirty).toBe(false);
    const next = all(root).find((el) => el.type === 'a-input' && el.props.value === '00-xY');
    next!.props['onUpdate:value']('00-xZ');
    await settle();
    getRequestMock.mockResolvedValueOnce({ code: 0, ok: true, data: [{ ...latest, version: 10, code: '00-xZ' }] });
    await all(root).find((el) => el.type === 'a-button' && content(el).trim() === '保存')!.props.onClick();
    await settle();
    expect(putRequestMock).toHaveBeenLastCalledWith('/admin/partner/factory/category', { id: '6001', version: 8, code: '00-xZ' });
  });
});
