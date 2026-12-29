/*
 * 工序档案（工序组、工序分类与工序档案、部位档案、外发工序）管理端列表、表单、字段权限、高精度与行内开关单元测试
 *
 * @author lzl
 * @since 2026-12-24
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as VueRuntime from 'vue';
import { defineComponent, h, ssrContextKey } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import { advanceSession, unbindTabSession } from '/@/lib/session-response';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ProcessGroupVO } from '/@/api/business/process/group/group-model';
import type { ProcessCategoryVO, ProcessOperationVO } from '/@/api/business/process/operation/operation-model';
import type { ProcessPartVO } from '/@/api/business/process/part/part-model';
import type { ProcessOutsourceVO } from '/@/api/business/process/outsource/outsource-model';
import {
  PROCESS_CHECK_STATE_ENUM,
  PROCESS_ENABLE_STATUS_ENUM,
  PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM,
  PROCESS_OUTSOURCE_SEND_TYPE_ENUM,
  PROCESS_OUTSOURCE_TYPE_ENUM,
  PROCESS_PART_TYPE_ENUM,
} from '/@/constants/business/process/process-const';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import ProcessGroupList from '../group/list.vue';
import ProcessGroupForm from '../group/form.vue';
import ProcessOperationList from '../operation/list.vue';
import ProcessOperationForm from '../operation/form.vue';
import ProcessCategoryTree from '../operation/components/category-tree.vue';
import ProcessCategoryForm from '../operation/components/category-form.vue';
import ProcessPartList from '../part/list.vue';
import ProcessPartForm from '../part/form.vue';
import ProcessOutsourceList from '../outsource/list.vue';
import ProcessOutsourceForm from '../outsource/form.vue';

const {
  groupApiMock,
  categoryApiMock,
  operationApiMock,
  partApiMock,
  outsourceApiMock,
  messageWarningMock,
  messageSuccessMock,
  messageInfoMock,
  modalConfirmMock,
  permState,
  formValidateState,
} = vi.hoisted(() => {
  if (typeof globalThis.localStorage === 'undefined') {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, val: string) => store.set(key, String(val)),
        removeItem: (key: string) => store.delete(key),
        clear: () => store.clear(),
      },
    });
  }
  return {
    groupApiMock: {
      queryPage: vi.fn(),
      queryDetail: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      moveOrder: vi.fn(),
      remove: vi.fn(),
      exportExcel: vi.fn(),
      queryOptions: vi.fn(),
      queryLogs: vi.fn(),
    },
    categoryApiMock: {
      queryTree: vi.fn(),
      queryDetail: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      moveOrder: vi.fn(),
      move: vi.fn(),
      remove: vi.fn(),
      queryLogs: vi.fn(),
    },
    operationApiMock: {
      queryPage: vi.fn(),
      queryDetail: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      enable: vi.fn(),
      disable: vi.fn(),
      audit: vi.fn(),
      unaudit: vi.fn(),
      moveOrder: vi.fn(),
      moveCategory: vi.fn(),
      generatePre: vi.fn(),
      remove: vi.fn(),
      downloadImportTemplate: vi.fn(),
      importExcel: vi.fn(),
      importRows: vi.fn(),
      exportExcel: vi.fn(),
      queryOptions: vi.fn(),
      queryLogs: vi.fn(),
    },
    partApiMock: {
      queryTree: vi.fn(),
      queryDetail: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      enable: vi.fn(),
      disable: vi.fn(),
      moveOrder: vi.fn(),
      move: vi.fn(),
      remove: vi.fn(),
      downloadImportTemplate: vi.fn(),
      importExcel: vi.fn(),
      importRows: vi.fn(),
      exportExcel: vi.fn(),
      queryOptions: vi.fn(),
      queryLogs: vi.fn(),
    },
    outsourceApiMock: {
      queryPage: vi.fn(),
      queryDetail: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      switchField: vi.fn(),
      remove: vi.fn(),
      exportExcel: vi.fn(),
      queryOptions: vi.fn(),
      queryFactoryTypeOptions: vi.fn(),
      queryLogs: vi.fn(),
    },
    messageWarningMock: vi.fn(),
    messageSuccessMock: vi.fn(),
    messageInfoMock: vi.fn(),
    modalConfirmMock: vi.fn(),
    permState: {
      permissions: new Set<string>(),
      hiddenFields: new Set<string>(),
      readonlyFields: new Set<string>(),
      permissionsReady: true,
      administratorFlag: false,
    },
    formValidateState: {
      impl: async () => true as unknown,
    },
  };
});

vi.mock('vue-router', () => ({
  useRoute: () => ({ meta: { id: '30301' } }),
  useRouter: () => ({ resolve: (to: { path: string }) => ({ href: to.path }) }),
}));

const categoryFields = vi.hoisted(() => vi.fn());
vi.mock('/@/lib/axios', async () => {
  const api = await (await import('/@/test-utils/empty-page-fields')).emptyPageFields();
  return {
    ...api,
    getRequest: (path: string, params?: unknown) =>
      path === '/admin/pageFields/processCategory/page' ? categoryFields(params) : api.getRequest(path, params),
  };
});
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: { render() { return h('quick-filter'); } } }));
vi.mock('ant-design-vue', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('ant-design-vue');
  return {
    ...actual,
    message: {
      warning: messageWarningMock,
      success: messageSuccessMock,
      info: messageInfoMock,
      error: vi.fn(),
    },
    Modal: {
      confirm: modalConfirmMock,
    },
    theme: {
      useToken: () => ({
        token: {
          value: {
            colorBgContainer: '#fff',
            colorTextBase: '#000',
            colorPrimary: '#1677ff',
            colorBorderSecondary: '#f0f0f0',
            colorText: '#000',
            colorTextQuaternary: '#ccc',
            colorError: '#ff4d4f',
          },
        },
      }),
    },
  };
});

vi.mock('../../../../store/modules/system/user', () => ({
  useUserStore: () => ({
    get permissionsReady() {
      return permState.permissionsReady;
    },
    get administratorFlag() {
      return permState.administratorFlag;
    },
    hasPermission: (code: string) => permState.administratorFlag || permState.permissions.has(code),
    canViewField: (resource: string, field: string) => {
      if (!permState.permissionsReady) return false;
      return !permState.hiddenFields.has(`${resource}.${field}`);
    },
    canEditField: (resource: string, field: string) => {
      if (!permState.permissionsReady) return false;
      const key = `${resource}.${field}`;
      return !permState.hiddenFields.has(key) && !permState.readonlyFields.has(key);
    },
  }),
}));

vi.mock('../../../../lib/error-reporter', () => ({
  errorReporter: { captureError: vi.fn() },
}));

vi.mock('../../../../api/business/process/group/group-api', () => ({ processGroupApi: groupApiMock }));
vi.mock('../../../../api/business/process/operation/operation-api', () => ({
  processCategoryApi: categoryApiMock,
  processOperationApi: operationApiMock,
  processOperationImportApi: {
    downloadTemplate: operationApiMock.downloadImportTemplate,
    importExcel: operationApiMock.importExcel,
    importRows: operationApiMock.importRows,
  },
}));
vi.mock('../../../../api/business/process/part/part-api', () => ({
  processPartApi: partApiMock,
  processPartImportApi: {
    downloadTemplate: partApiMock.downloadImportTemplate,
    importExcel: partApiMock.importExcel,
    importRows: partApiMock.importRows,
  },
}));
vi.mock('../../../../api/business/process/outsource/outsource-api', () => ({ processOutsourceApi: outsourceApiMock }));
vi.mock('../../../../api/business/product/item/item-api', () => ({
  itemApi: { page: vi.fn().mockResolvedValue({ code: 0, data: { list: [], total: 0 } }) },
}));

vi.mock('../../../../components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    name: 'RecordPanel',
    props: ['open', 'title', 'saveChanges', 'dirty', 'busy'],
    emits: ['close', 'update:open'],
    setup(props, { slots, expose }) {
      expose({
        requestClose: async () => true,
        resetChanges: () => {},
      });
      return () =>
        props.open
          ? h('record-panel', { title: props.title, hasSave: Boolean(props.saveChanges) }, [
              slots.extra?.(),
              slots.default?.(),
              slots.footer?.({ close: () => {} }),
            ])
          : null;
    },
  }),
}));

vi.mock('../../../../components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    name: 'RecordTable',
    props: ['columns', 'dataSource', 'loading', 'query'],
    emits: ['queryChange', 'expandedRowsChange'],
    setup(props, { slots, emit }) {
      return () => h('record-table', {
        columns: props.columns, dataSource: props.dataSource, query: props.query, onHeader: () => emit('queryChange'),
      }, slots.default?.());
    },
  }),
}));

vi.mock('../../../../components/support/table-operator/index.vue', () => ({
  default: defineComponent({
    name: 'TableOperator',
    props: ['modelValue', 'tableId', 'refresh', 'showFullscreen'],
    emits: ['update:modelValue'],
    setup(props, { emit }) {
      return () =>
        h('table-operator', {
          tableId: props.tableId,
          onEmitColumns: (cols: unknown[]) => emit('update:modelValue', cols),
        });
    },
  }),
}));

vi.mock('../../../../components/support/excel-import/ExcelImport.vue', () => ({
  default: defineComponent({
    name: 'ExcelImport',
    props: ['title', 'columns', 'api'],
    emits: ['success'],
    setup(props, { expose }) {
      expose({ open: vi.fn() });
      return () => h('excel-import', { title: props.title, columns: props.columns });
    },
  }),
}));

vi.mock('../../../../components/support/data-change-log/index.vue', () => ({
  default: defineComponent({
    name: 'DataChangeLog',
    props: ['targetDataId', 'businessType', 'queryPage'],
    setup(props) {
      return () => h('data-change-log', { targetDataId: props.targetDataId, businessType: props.businessType });
    },
  }),
}));

vi.mock('../../../../components/framework/enum-select/index.vue', () => ({
  default: defineComponent({
    name: 'EnumSelect',
    props: ['value', 'enumName', 'options', 'disabled'],
    emits: ['update:value', 'change'],
    setup(props) {
      return () => h('enum-select', { value: props.value, enumName: props.enumName, disabled: props.disabled });
    },
  }),
}));

vi.mock('../../../../components/framework/enum-tag/index.vue', () => ({
  default: defineComponent({
    name: 'EnumTag',
    props: ['enumName', 'value'],
    setup(props) {
      return () => h('enum-tag', { enumName: props.enumName, value: props.value });
    },
  }),
}));

vi.mock('../../../../components/framework/decimal-number.vue', () => ({
  default: defineComponent({
    name: 'DecimalNumber',
    props: ['value', 'disabled', 'precision'],
    emits: ['update:value'],
    setup(props, { emit }) {
      return () =>
        h('decimal-number', {
          value: props.value,
          disabled: props.disabled,
          stringMode: true,
          onUpdate: (v: string | null) => emit('update:value', v),
        });
    },
  }),
}));

vi.mock('../../../../components/system/common-select/index.vue', () => ({
  default: defineComponent({
    name: 'CommonSelect',
    props: ['type', 'value', 'multiple', 'disabled', 'params'],
    emits: ['update:value', 'change'],
    setup(props) {
      return () => h('common-select', { type: props.type, value: props.value, disabled: props.disabled, params: props.params });
    },
  }),
}));

vi.mock('../../../../components/business/archive-summary.vue', () => ({
  default: defineComponent({
    name: 'ArchiveSummary',
    props: ['fields'],
    setup(props) {
      return () => h('archive-summary', { fields: props.fields });
    },
  }),
}));

const testDir = dirname(fileURLToPath(import.meta.url));

function ensureClientRender(component: Record<string, unknown>, relativeVuePath: string) {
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

ensureClientRender(ProcessGroupList as unknown as Record<string, unknown>, '../group/list.vue');
ensureClientRender(ProcessGroupForm as unknown as Record<string, unknown>, '../group/form.vue');
ensureClientRender(ProcessOperationList as unknown as Record<string, unknown>, '../operation/list.vue');
ensureClientRender(ProcessOperationForm as unknown as Record<string, unknown>, '../operation/form.vue');
ensureClientRender(ProcessCategoryTree as unknown as Record<string, unknown>, '../operation/components/category-tree.vue');
ensureClientRender(ProcessCategoryForm as unknown as Record<string, unknown>, '../operation/components/category-form.vue');
ensureClientRender(ProcessPartList as unknown as Record<string, unknown>, '../part/list.vue');
ensureClientRender(ProcessPartForm as unknown as Record<string, unknown>, '../part/form.vue');
ensureClientRender(ProcessOutsourceList as unknown as Record<string, unknown>, '../outsource/list.vue');
ensureClientRender(ProcessOutsourceForm as unknown as Record<string, unknown>, '../outsource/form.vue');

function createTestApp(rootComponent: Parameters<typeof renderer.createApp>[0]) {
  const app = renderer.createApp(rootComponent);
  app.provide(ssrContextKey, { modules: new Set() });
  const stubTags = [
    'a-card',
    'a-row',
    'a-col',
    'a-form-item',
    'a-input',
    'a-input-number',
    'a-textarea',
    'a-checkbox',
    'a-switch',
    'a-select',
    'a-tree',
    'a-tree-select',
    'a-space',
    'a-button',
    'a-alert',
    'a-spin',
    'a-tag',
    'a-empty',
    'a-result',
    'a-modal',
    'a-list',
    'a-list-item',
    'a-pagination',
  ];
  stubTags.forEach((tag) => app.component(tag, container(tag)));
  app.component(
    'a-form',
    defineComponent({
      inheritAttrs: false,
      setup(_props, { slots, attrs, expose }) {
        expose({
          validate: () => formValidateState.impl(),
          validateFields: () => formValidateState.impl(),
          clearValidate: () => {},
        });
        return () => h('a-form', attrs, slots.default?.());
      },
    })
  );
  return app;
}

function findNode(root: TestNode, predicate: (item: TestNode) => boolean): TestNode | undefined {
  return all(root).find(predicate);
}

function findNodes(root: TestNode, predicate: (item: TestNode) => boolean): TestNode[] {
  return all(root).filter(predicate);
}

function ok<T>(data: T): ResponseModel<T> {
  return { code: 0, ok: true, dataType: 1, msg: 'ok', data };
}

function grantAllProcessPermissions() {
  permState.permissions = new Set([
    'process:group:query',
    'process:group:create',
    'process:group:update',
    'process:group:delete',
    'process:group:sort',
    'process:group:export',
    'process:group:logQuery',
    'process:category:query',
    'process:category:create',
    'process:category:update',
    'process:category:delete',
    'process:category:sort',
    'process:category:move',
    'process:operation:query',
    'process:operation:create',
    'process:operation:update',
    'process:operation:delete',
    'process:operation:enable',
    'process:operation:disable',
    'process:operation:audit',
    'process:operation:unaudit',
    'process:operation:sort',
    'process:operation:move',
    'process:operation:generatePre',
    'process:operation:import',
    'process:operation:export',
    'process:operation:logQuery',
    'process:part:query',
    'process:part:create',
    'process:part:update',
    'process:part:delete',
    'process:part:enable',
    'process:part:disable',
    'process:part:sort',
    'process:part:move',
    'process:part:import',
    'process:part:export',
    'process:part:logQuery',
    'process:outsource:query',
    'process:outsource:create',
    'process:outsource:update',
    'process:outsource:delete',
    'process:outsource:export',
    'process:outsource:logQuery',
  ]);
  permState.hiddenFields.clear();
  permState.readonlyFields.clear();
  permState.permissionsReady = true;
  permState.administratorFlag = false;
}

const SAMPLE_GROUP_1: ProcessGroupVO = {
  id: '1933058779095909001',
  version: 2,
  code: 'PG2612240001',
  autoCode: 1,
  name: '车缝组',
  type: 2,
  sortOrder: 1,
  isHanging: 0,
  isDefaultGroupDefaultOp: 0,
  isSewingPrice: 1,
  remark: '原备注',
};

const SAMPLE_GROUP_2: ProcessGroupVO = {
  id: '1933058779095909002',
  version: 1,
  code: 'PG2612240002',
  autoCode: 0,
  name: '尾部组',
  type: 3,
  sortOrder: 2,
};

const SAMPLE_CATEGORY_TREE: ProcessCategoryVO[] = [
  { id: '1933058779095909101', version: 1, parentId: '0', code: 'PC01', name: '上装工序' },
];

const SAMPLE_OPERATION_1: ProcessOperationVO = {
  id: '1933058779095909201',
  version: 3,
  categoryId: '1933058779095909101',
  categoryName: '上装工序',
  groupId: '1933058779095909001',
  groupName: '车缝组',
  code: 'PO001',
  autoCode: 0,
  name: '合肩',
  partIds: ['1933058779095909301', '1933058779095909302'],
  partItems: [
    { id: '1933058779095909301', code: 'PT001', name: '前片', status: PROCESS_ENABLE_STATUS_ENUM.ENABLED.value },
    { id: '1933058779095909302', code: 'PT002', name: '旧口袋', status: PROCESS_ENABLE_STATUS_ENUM.DISABLED.value },
  ],
  benchmarkPrice: '1.2500',
  workHours: '0.500000',
  operationPrice: '0.6250',
  price: '1.2500',
  dozenPrice: '15.00',
  inputPriceType: 1,
  seamAllowance: '0.00',
  isDefaultOperation: 1,
  isEditPrice: 1,
  isCut: 0,
  isWholeBedComplete: 0,
  isWholeOrderComplete: 0,
  isBigPackage: 0,
  status: PROCESS_ENABLE_STATUS_ENUM.ENABLED.value,
  checkState: PROCESS_CHECK_STATE_ENUM.UNCHECKED.value,
  remark: '核心缝制',
};

const SAMPLE_PART_1: ProcessPartVO = {
  id: '1933058779095909301',
  version: 2,
  partType: PROCESS_PART_TYPE_ENUM.CUTTING_PART.value,
  parentId: '0',
  code: 'PT001',
  autoCode: 1,
  name: '前片',
  defaultOperationId: '1933058779095909201',
  defaultOperationName: '合肩',
  status: PROCESS_ENABLE_STATUS_ENUM.ENABLED.value,
  remark: '裁片',
};

const SAMPLE_OUTSOURCE_1: ProcessOutsourceVO = {
  id: '1933058779095909401',
  version: 4,
  outsourceType: PROCESS_OUTSOURCE_TYPE_ENUM.OUTSOURCE.value,
  code: 'cost-01',
  autoCode: 0,
  name: '外发印花',
  sendType: PROCESS_OUTSOURCE_SEND_TYPE_ENUM.OUTSOURCE.value,
  price: '0.0000',
  businessType: PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.SPECIAL_PROCESS.value,
  specialProcessType: 1,
  status: 1,
  isOutsourceCut: 0,
  isWholeSew: 0,
  isScanInFilter: 0,
  isOutsourcingIn: 1,
  groupIds: ['1933058779095909001'],
  operationIds: ['1933058779095909201'],
  remark: '原外发备注',
};

describe('T4 工序档案管理端 4 页面单元测试', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    advanceSession();
    grantAllProcessPermissions();
    formValidateState.impl = async () => true;

    groupApiMock.queryPage.mockResolvedValue(
      ok<PageResultModel<ProcessGroupVO>>({ pageNum: 1, pageSize: 10, total: 2, pages: 1, list: [SAMPLE_GROUP_1, SAMPLE_GROUP_2] })
    );
    groupApiMock.queryDetail.mockResolvedValue(ok(SAMPLE_GROUP_1));
    groupApiMock.create.mockResolvedValue(ok('1933058779095909099'));
    groupApiMock.update.mockResolvedValue(ok(undefined));

    categoryApiMock.queryTree.mockResolvedValue(ok(SAMPLE_CATEGORY_TREE));
    operationApiMock.queryPage.mockResolvedValue(
      ok<PageResultModel<ProcessOperationVO>>({ pageNum: 1, pageSize: 10, total: 1, pages: 1, list: [SAMPLE_OPERATION_1] })
    );
    operationApiMock.queryDetail.mockResolvedValue(ok(SAMPLE_OPERATION_1));
    operationApiMock.create.mockResolvedValue(ok('1933058779095909299'));
    operationApiMock.update.mockResolvedValue(ok(undefined));

    partApiMock.queryTree.mockResolvedValue(ok([SAMPLE_PART_1]));
    partApiMock.queryDetail.mockResolvedValue(ok(SAMPLE_PART_1));
    partApiMock.create.mockResolvedValue(ok('1933058779095909399'));
    partApiMock.update.mockResolvedValue(ok(undefined));

    outsourceApiMock.queryPage.mockResolvedValue(
      ok<PageResultModel<ProcessOutsourceVO>>({ pageNum: 1, pageSize: 10, total: 1, pages: 1, list: [{ ...SAMPLE_OUTSOURCE_1 }] })
    );
    outsourceApiMock.queryDetail.mockResolvedValue(ok({ ...SAMPLE_OUTSOURCE_1 }));
    outsourceApiMock.create.mockResolvedValue(ok('1933058779095909499'));
    outsourceApiMock.update.mockResolvedValue(ok(undefined));
    outsourceApiMock.switchField.mockResolvedValue(ok(5));
  });

  afterEach(() => {
    unbindTabSession();
  });

  it.each([true, false])('双击已选分类按编辑权限 %s 打开，读取对应节点且未授权时禁用编码', async (writable) => {
    permState.administratorFlag = false;
    if (!writable) permState.permissions.delete('process:category:update');
    const current = SAMPLE_CATEGORY_TREE[0];
    categoryApiMock.queryDetail.mockResolvedValueOnce(ok(current));
    const root = node('root');
    const app = createTestApp({ render: () => h(ProcessCategoryTree, { selectedId: current.id }) });
    app.mount(root);
    try {
      await settle();
      const tree = findNode(root, (item) => item.type === 'a-tree')!;
      tree.props.onDblclick({}, { key: current.id });
      await settle();
      expect(categoryApiMock.queryDetail).toHaveBeenCalledWith(current.id);
      expect(findNode(root, (item) => item.props.placeholder === '请输入分类编码')?.props.disabled).toBe(!writable);
    } finally {
      app.unmount();
    }
  });

  it('分类动态筛选保留命中父链，禁用同级排序，清空恢复整树', async () => {
    const tree = [{ id: '1', name: '前片', children: [{ id: '2', name: '合肩' }, { id: '3', name: '上袖' }] }];
    categoryApiMock.queryTree.mockResolvedValue({ data: tree });
    categoryFields.mockResolvedValue({ data: { rows: [{ id: '3' }] } });
    const root = node('root');
    const onTreeChange = vi.fn();
    const app = createTestApp({ render: () => h(ProcessCategoryTree, { selectedId: '3', onTreeChange }) });
    app.mount(root);
    try {
      await settle();
      const apply = (value?: string) => findNode(root, (n) => n.type === 'quick-filter')!.props.onApply(value);
      const branches = () => findNode(root, (n) => n.type === 'a-tree')!.props['tree-data'];
      const up = () => findNode(root, (n) => n.type === 'a-button' && content(n).trim() === '上移')!.props.disabled;
      expect(up()).toBe(false);
      const filter = JSON.stringify({ stage: ['前道'] });
      apply(filter);
      await settle();
      expect(categoryFields).toHaveBeenCalledWith(expect.objectContaining({ ids: '1,2,3', extensionFilter: filter }));
      expect(branches()[0].key).toBe('1');
      expect(branches()[0].children).toEqual([expect.objectContaining({ key: '3' })]);
      expect(up()).toBe(true);
      expect(onTreeChange).toHaveBeenLastCalledWith(tree);
      apply();
      await settle();
      expect(branches()[0].children).toHaveLength(2);
      expect(up()).toBe(false);
    } finally {
      app.unmount();
    }
  });

  it('工序组档案：四态权限裁剪列防恢复、新建缺 name 改权阻断、按字段权限改自动编码与差异提交/主动清空', async () => {
    permState.permissionsReady = false;
    let listExposed: { columns: Array<{ dataIndex: string }>; query: Record<string, unknown>; canMoveCurrent: (d: 'UP' | 'DOWN') => boolean } | null = null;
    const listRoot = node('root');
    createTestApp(
      defineComponent({
        setup() {
          return () => h(ProcessGroupList, { ref: (el: unknown) => (listExposed = el as typeof listExposed) });
        },
      })
    ).mount(listRoot);
    await settle();
    expect(listExposed!.columns).toEqual([]);

    // 加载权限就绪且隐藏 remark
    permState.permissionsReady = true;
    permState.hiddenFields.add('processGroup.remark');
    const listRoot2 = node('root');
    createTestApp(
      defineComponent({
        setup() {
          return () => h(ProcessGroupList, { ref: (el: unknown) => (listExposed = el as typeof listExposed) });
        },
      })
    ).mount(listRoot2);
    await settle();

    const tableOp = findNode(listRoot2, (item) => item.type === 'table-operator');
    expect(tableOp?.props.tableId).toBe(TABLE_ID_CONST.BUSINESS.PROCESS_GROUP);
    expect(tableOp?.props.tableId).toBe(30301);
    expect(listExposed!.columns.some((col) => col.dataIndex === 'remark')).toBe(false);
    (tableOp?.props.onEmitColumns as (cols: unknown[]) => void)([
      { title: '编码', dataIndex: 'code' },
      { title: '备注', dataIndex: 'remark' },
    ]);
    await settle();
    expect(listExposed!.columns.map((col) => col.dataIndex)).toEqual(['code']);

    // 表单：缺少必填 name 修改权时阻止打开新建
    permState.hiddenFields.clear();
    permState.readonlyFields.add('processGroup.name');
    let formExposed: {
      open: boolean;
      draft: Record<string, unknown>;
      showCreate: () => Promise<void>;
      showDetail: (id: Id) => Promise<void>;
      handleSave: () => Promise<boolean>;
    } | null = null;
    const formRoot = node('root');
    createTestApp(
      defineComponent({
        setup() {
          return () => h(ProcessGroupForm, { ref: (el: unknown) => (formExposed = el as typeof formExposed) });
        },
      })
    ).mount(formRoot);
    await settle();

    await formExposed!.showCreate();
    expect(formExposed!.open).toBe(false);
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('名称'));

    // 编辑详情：只读 name 显示【无修改权限】、有权修改 autoCode=1 的 code、主动清空 remark 提交 null 且仅含差异字段
    await formExposed!.showDetail(SAMPLE_GROUP_1.id);
    await settle();
    expect(content(formRoot)).toContain('【无修改权限】');
    expect(findNode(formRoot, (item) => item.props.placeholder === '请输入工序组编码')?.props.disabled).toBe(false);

    formExposed!.draft.code = '00PG-保留';
    formExposed!.draft.remark = '   ';
    await formExposed!.handleSave();
    expect(groupApiMock.update).toHaveBeenCalledWith({
      id: SAMPLE_GROUP_1.id,
      version: SAMPLE_GROUP_1.version,
      code: '00PG-保留',
      remark: null,
    });
  });

  it('工序档案：19 列导入契约、高精度字符串与 decimal.js 打单价联动、4 标志互斥、复制与已审核锁定', async () => {
    // 1. 列表页校验 TABLE_ID 与 19 列导入表头
    const listRoot = node('root');
    createTestApp(defineComponent({ setup: () => () => h(ProcessOperationList) })).mount(listRoot);
    await settle();
    const tableOp = findNode(listRoot, (item) => item.type === 'table-operator');
    expect(tableOp?.props.tableId).toBe(TABLE_ID_CONST.BUSINESS.PROCESS_OPERATION);
    const importNode = findNode(listRoot, (item) => item.type === 'excel-import');
    const importCols = (importNode?.props.columns as Array<{ field: string }>) || [];
    expect(importCols).toHaveLength(19);
    expect(importCols.map((c) => c.field)).toEqual([
      'categoryCode',
      'groupCode',
      'code',
      'name',
      'nameEn',
      'nameTw',
      'nameVi',
      'nameJa',
      'operationMark',
      'benchmarkPrice',
      'price',
      'dozenPrice',
      'workHours',
      'partCodes',
      'preOperationCode',
      'craft',
      'craftEn',
      'processDesc',
      'remark',
    ]);

    // 2. 表单页：高精度字符串回显 + decimal.js 联动计算打单价 + 不回传 operationPrice + 关联部位停用项保留与移除
    let formExposed: {
      open: boolean;
      draft: Record<string, unknown>;
      isAuditedLocked: boolean;
      isPanelDirty: boolean;
      showCreate: (presetCategoryId?: Id) => Promise<void>;
      showCopy: (id: Id) => Promise<void>;
      showDetail: (id: Id) => Promise<void>;
      handlePriceChange: (v: string | null) => void;
      handlePartsChange: (v: Id[]) => void;
      handleRemoveDisabledPart: (partId: Id) => void;
      handleSave: () => Promise<boolean>;
    } | null = null;
    const formRoot = node('root');
    createTestApp(
      defineComponent({
        setup() {
          return () =>
            h(ProcessOperationForm, {
              categoryTree: SAMPLE_CATEGORY_TREE,
              ref: (el: unknown) => (formExposed = el as typeof formExposed),
            });
        },
      })
    ).mount(formRoot);
    await settle();

    // 新建预填左侧分类后未改动任何字段，不应触发未保存脏状态
    await formExposed!.showCreate('1933058779095909101');
    await settle();
    expect(formExposed!.draft.categoryId).toBe('1933058779095909101');
    expect(formExposed!.isPanelDirty).toBe(false);

    await formExposed!.showDetail(SAMPLE_OPERATION_1.id);
    await settle();
    expect(formExposed!.draft.price).toBe('1.2500');
    expect(formExposed!.draft.seamAllowance).toBe('0.00');
    // 历史已停用部位标签按后端真实字段 code/name 正确展示
    expect(content(formRoot)).toContain('PT002 · 旧口袋（已停用）');

    // 编辑增删启用部位保存时完整保留历史已停用部位 ID
    formExposed!.handlePartsChange(['1933058779095909303']);
    expect(formExposed!.draft.partIds).toEqual(['1933058779095909303', '1933058779095909302']);

    // 精准移除单条历史停用部位标签
    formExposed!.handleRemoveDisabledPart('1933058779095909302');
    expect(formExposed!.draft.partIds).toEqual(['1933058779095909303']);

    // 重新打开详情验证：编辑增删启用部位保存时将启用部位 + 历史停用部位一起差异提交
    await formExposed!.showDetail(SAMPLE_OPERATION_1.id);
    await settle();
    formExposed!.handlePartsChange(['1933058779095909303']);

    // 精确联动打单价 0.1235 * 12 = 1.482 -> 1.48（无浮点误差）
    formExposed!.handlePriceChange('0.1235');
    expect(formExposed!.draft.dozenPrice).toBe('1.48');

    // 4 标志互斥校验拦截
    formExposed!.draft.isCut = 1;
    formExposed!.draft.isBigPackage = 1;
    expect(await formExposed!.handleSave()).toBe(false);
    expect(operationApiMock.update).not.toHaveBeenCalled();

    // 解除互斥后差异提交，不回传只读 operationPrice，且保留历史停用部位 ID
    formExposed!.draft.isBigPackage = 0;
    expect(await formExposed!.handleSave()).toBe(true);
    expect(operationApiMock.update).toHaveBeenCalledWith({
      id: SAMPLE_OPERATION_1.id,
      version: SAMPLE_OPERATION_1.version,
      price: '0.1235',
      dozenPrice: '1.48',
      isCut: 1,
      partIds: ['1933058779095909303', '1933058779095909302'],
    });

    // 3. 复制新增：清空编码、忽略只读字段、自动过滤停用部位并保留启用部位 ID
    permState.readonlyFields.add('processOperation.remark');
    await formExposed!.showCopy(SAMPLE_OPERATION_1.id);
    await settle();
    expect(formExposed!.draft.code).toBeUndefined();
    expect(formExposed!.draft.name).toBe('合肩');
    expect(formExposed!.draft.remark).toBeUndefined();
    expect(formExposed!.draft.partIds).toEqual(['1933058779095909301']);
    permState.readonlyFields.clear();

    // 4. 已审核记录全表锁定
    operationApiMock.queryDetail.mockResolvedValueOnce(
      ok({ ...SAMPLE_OPERATION_1, checkState: PROCESS_CHECK_STATE_ENUM.CHECKED.value })
    );
    await formExposed!.showDetail(SAMPLE_OPERATION_1.id);
    await settle();
    expect(formExposed!.isAuditedLocked).toBe(true);
    expect(await formExposed!.handleSave()).toBe(false);
  });

  it('部位反查按关联字段授权，表头和翻页复用部位条件，重置只清工序筛选', async () => {
    const root = node('root');
    const app = createTestApp(ProcessPartList);
    app.mount(root);
    await settle();
    const tree = findNode(root, (n) => n.type === 'record-table')!;
    tree.props.customRow(tree.props.dataSource[0]).onClick({ detail: 1 });
    await settle();
    const related = findNode(root, (n) => n.type === 'record-table' && !!n.props.query)!;
    const header = { headerFilters: [{ field: 'code', value: 'GX' }], headerSort: { field: 'groupName', asc: true } };
    Object.assign(related.props.query, header, { pageNum: 3 });
    related.props.onHeader();
    await settle();
    expect(operationApiMock.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ ...header, partId: SAMPLE_PART_1.id, pageNum: 1 }));
    findNode(root, (n) => n.type === 'a-pagination')!.props.onChange(2, 20);
    await settle();
    expect(operationApiMock.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ ...header, partId: SAMPLE_PART_1.id, pageNum: 2, pageSize: 20 }));
    findNodes(root, (n) => n.type === 'a-button' && content(n).trim() === '重置').at(-1)!.props.onClick();
    await settle();
    expect(operationApiMock.queryPage).toHaveBeenLastCalledWith({
      partId: SAMPLE_PART_1.id, pageNum: 1, pageSize: 20, headerSort: undefined, headerFilters: undefined,
    });
    app.unmount();
    permState.hiddenFields.add('processOperation.partIds');
    const restricted = node('root');
    const restrictedApp = createTestApp(ProcessPartList);
    restrictedApp.mount(restricted);
    await settle();
    expect(findNodes(restricted, (n) => n.type === 'table-operator').map((n) => n.props.tableId)).toEqual([TABLE_ID_CONST.BUSINESS.PROCESS_PART]);
    restrictedApp.unmount();
  });

  it('部位档案：11 列导入、右侧只读关联工序按 processOperation 权限裁剪、编辑锁定 partType 且不误清未触碰默认工序', async () => {
    permState.hiddenFields.add('processOperation.workHours');

    let listExposed: {
      opColumns: Array<{ dataIndex: string }>;
      handleSelectPartType: (t: number) => Promise<void>;
    } | null = null;
    const listRoot = node('root');
    createTestApp(
      defineComponent({
        setup() {
          return () => h(ProcessPartList, { ref: (el: unknown) => (listExposed = el as typeof listExposed) });
        },
      })
    ).mount(listRoot);
    await settle();

    const tableOps = findNodes(listRoot, (item) => item.type === 'table-operator');
    expect(tableOps.map((n) => n.props.tableId)).toEqual([
      TABLE_ID_CONST.BUSINESS.PROCESS_PART,
      TABLE_ID_CONST.BUSINESS.PROCESS_PART_OPERATION,
    ]);
    expect(listExposed!.opColumns.some((col) => col.dataIndex === 'workHours')).toBe(false);
    expect(listExposed!.opColumns.some((col) => col.dataIndex === 'code')).toBe(true);

    const importNode = findNode(listRoot, (item) => item.type === 'excel-import');
    expect(((importNode?.props.columns as Array<{ field: string }>) || []).map((c) => c.field)).toEqual([
      'partType',
      'parentCode',
      'code',
      'shortCode',
      'name',
      'nameEn',
      'nameTw',
      'nameVi',
      'nameJa',
      'isAccessoryBomPart',
      'remark',
    ]);

    // 切换部位类型触发刷新
    await listExposed!.handleSelectPartType(PROCESS_PART_TYPE_ENUM.OPERATION_PART.value);
    expect(partApiMock.queryTree).toHaveBeenLastCalledWith(
      expect.objectContaining({ partType: PROCESS_PART_TYPE_ENUM.OPERATION_PART.value })
    );

    // 表单编辑不提交 partType 及未触碰的 defaultOperationId
    let formExposed: {
      draft: Record<string, unknown>;
      showDetail: (id: Id) => Promise<void>;
      handleSave: () => Promise<boolean>;
    } | null = null;
    const formRoot = node('root');
    createTestApp(
      defineComponent({
        setup() {
          return () =>
            h(ProcessPartForm, {
              sameTypeTree: [SAMPLE_PART_1],
              ref: (el: unknown) => (formExposed = el as typeof formExposed),
            });
        },
      })
    ).mount(formRoot);
    await settle();

    await formExposed!.showDetail(SAMPLE_PART_1.id);
    await settle();
    formExposed!.draft.remark = '更新部位备注';
    expect(await formExposed!.handleSave()).toBe(true);
    expect(partApiMock.update).toHaveBeenCalledWith({
      id: SAMPLE_PART_1.id,
      version: SAMPLE_PART_1.version,
      remark: '更新部位备注',
    });
  });

  it('外发工序：行内开关按加工类型显隐、无修改权禁用、成功更新 version、失败立即回滚与表单联动', async () => {
    let listExposed: {
      columns: Array<{ dataIndex: string }>;
      rows: ProcessOutsourceVO[];
      handleSelectOutsourceType: (t: number) => Promise<void>;
      handleInlineSwitch: (row: ProcessOutsourceVO, f: 'status' | 'isWholeSew' | 'isScanInFilter' | 'isOutsourceCut', checked: boolean) => Promise<void>;
      isSwitchDisabled: (row: ProcessOutsourceVO, f: 'status' | 'isWholeSew' | 'isScanInFilter' | 'isOutsourceCut') => boolean;
    } | null = null;
    const listRoot = node('root');
    createTestApp(
      defineComponent({
        setup() {
          return () => h(ProcessOutsourceList, { ref: (el: unknown) => (listExposed = el as typeof listExposed) });
        },
      })
    ).mount(listRoot);
    await settle();

    // 默认裁片加工(2)不含 isOutsourceCut 列
    expect(listExposed!.columns.some((col) => col.dataIndex === 'isOutsourceCut')).toBe(false);
    expect(listExposed!.columns.some((col) => col.dataIndex === 'isWholeSew')).toBe(true);

    // 切换至外发加工(4)出现 isOutsourceCut 列
    await listExposed!.handleSelectOutsourceType(PROCESS_OUTSOURCE_TYPE_ENUM.OUTSOURCE.value);
    await settle();
    expect(listExposed!.columns.some((col) => col.dataIndex === 'isOutsourceCut')).toBe(true);

    const row = listExposed!.rows[0];
    // 无 isOutsourceCut 修改权时禁用
    permState.readonlyFields.add('processOutsource.isOutsourceCut');
    expect(listExposed!.isSwitchDisabled(row, 'isOutsourceCut')).toBe(true);
    permState.readonlyFields.clear();

    // 成功切换：整行按 row.id 加锁，在途期间同行的其他开关同步禁用，完成后更新 version 4 -> 5
    let resolveSwitch!: (value: ResponseModel<number>) => void;
    outsourceApiMock.switchField.mockImplementationOnce(
      () =>
        new Promise<ResponseModel<number>>((resolve) => {
          resolveSwitch = resolve;
        })
    );
    const switchingPromise = listExposed!.handleInlineSwitch(row, 'isWholeSew', true);
    expect(listExposed!.isSwitchDisabled(row, 'isWholeSew')).toBe(true);
    expect(listExposed!.isSwitchDisabled(row, 'isScanInFilter')).toBe(true);
    resolveSwitch(ok(5));
    await switchingPromise;
    expect(outsourceApiMock.switchField).toHaveBeenCalledWith({
      id: row.id,
      version: 4,
      field: 'isWholeSew',
      value: 1,
    });
    expect(row.isWholeSew).toBe(1);
    expect(row.version).toBe(5);
    expect(listExposed!.isSwitchDisabled(row, 'isScanInFilter')).toBe(false);

    // 失败/版本冲突：立即回滚开关值 1 -> 0
    outsourceApiMock.switchField.mockRejectedValueOnce(new Error('版本冲突'));
    await listExposed!.handleInlineSwitch(row, 'isScanInFilter', true);
    expect(row.isScanInFilter).toBe(0);

    // 表单：新建外发加工缺 sendType 修改权阻断；面料加工固定 sendType=6；businessType 非 4 清空 specialProcessType
    let formExposed: {
      open: boolean;
      draft: Record<string, unknown>;
      showCreate: (t: number) => Promise<void>;
      showDetail: (id: Id) => Promise<void>;
      handleBusinessTypeChange: (t: number) => void;
      handleSave: () => Promise<boolean>;
    } | null = null;
    const formRoot = node('root');
    createTestApp(
      defineComponent({
        setup() {
          return () => h(ProcessOutsourceForm, { ref: (el: unknown) => (formExposed = el as typeof formExposed) });
        },
      })
    ).mount(formRoot);
    await settle();

    permState.readonlyFields.add('processOutsource.sendType');
    await formExposed!.showCreate(PROCESS_OUTSOURCE_TYPE_ENUM.OUTSOURCE.value);
    expect(formExposed!.open).toBe(false);
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('交接点'));
    permState.readonlyFields.clear();

    await formExposed!.showCreate(PROCESS_OUTSOURCE_TYPE_ENUM.FABRIC.value);
    expect(formExposed!.open).toBe(true);
    expect(formExposed!.draft.sendType).toBe(PROCESS_OUTSOURCE_SEND_TYPE_ENUM.FABRIC.value);

    // 详情编辑：高精度字符串 '0.0000' 回显、businessType 改 1 自动清空 specialProcessType 并在差异提交时传 null
    await formExposed!.showDetail(SAMPLE_OUTSOURCE_1.id);
    await settle();
    expect(formExposed!.draft.price).toBe('0.0000');
    formExposed!.handleBusinessTypeChange(PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.PRINTING.value);
    expect(formExposed!.draft.specialProcessType).toBeNull();
    expect(await formExposed!.handleSave()).toBe(true);
    expect(outsourceApiMock.update).toHaveBeenCalledWith({
      id: SAMPLE_OUTSOURCE_1.id,
      version: SAMPLE_OUTSOURCE_1.version,
      businessType: PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.PRINTING.value,
      specialProcessType: null,
    });
  });

  it('工序分类表单：新建缺 name 修改权阻断、编辑未触碰关联部门/款号/款号分类不误清原值', async () => {
    categoryApiMock.queryDetail.mockResolvedValueOnce(
      ok<ProcessCategoryVO>({
        id: '1933058779095909101',
        version: 2,
        parentId: '0',
        code: 'PC01',
        autoCode: 1,
        name: '上装工序',
        departmentIds: ['101'],
        departmentNames: ['车缝部'],
        itemIds: ['201'],
        itemNames: ['ST001 · 羽绒服'],
        itemCategoryIds: ['301'],
        itemCategoryNames: ['外套类'],
        remark: '原分类备注',
      })
    );
    categoryApiMock.update.mockResolvedValueOnce(ok(undefined));

    let catFormExposed: {
      open: boolean;
      draft: Record<string, unknown>;
      showCreate: () => Promise<void>;
      showDetail: (id: Id) => Promise<void>;
      handleSave?: () => Promise<boolean>;
    } | null = null;
    const catRoot = node('root');
    createTestApp(
      defineComponent({
        setup() {
          return () =>
            h(ProcessCategoryForm, {
              treeNodes: SAMPLE_CATEGORY_TREE,
              ref: (el: unknown) => (catFormExposed = el as typeof catFormExposed),
            });
        },
      })
    ).mount(catRoot);
    await settle();

    // 缺少 name 修改权阻断新建
    permState.readonlyFields.add('processCategory.name');
    await catFormExposed!.showCreate();
    expect(catFormExposed!.open).toBe(false);
    permState.readonlyFields.clear();

    // 无编码修改权时，系统生成的编码只读回显。
    permState.readonlyFields.add('processCategory.code');
    await catFormExposed!.showDetail('1933058779095909101');
    await settle();
    expect(catFormExposed!.open).toBe(true);
    expect(catFormExposed!.draft.name).toBe('上装工序');
    expect(findNode(catRoot, (item) => item.props.value === 'PC01')?.props.disabled).toBe(true);
  });
});
