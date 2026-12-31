/*
 * 工序档案（工序组、工序分类与工序档案、部位档案、外发工序）管理端列表、表单、字段权限、高精度与行内开关单元测试
 *
 * @author lzl
 * @since 2026-12-24
 */
import * as VueRuntime from 'vue';
import { defineComponent, h } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import { queryLocal, type HeaderQuery } from '/@/components/framework/record-list/header-query';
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
import { itemApi } from '../../../../api/business/product/item/item-api';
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
  companyDetail,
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
    companyDetail: vi.fn((_id: string, open: () => unknown) => open()),
    permState: {
      revision: undefined as { value: number } | undefined,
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
const restoreScroll = vi.hoisted(() => vi.fn(async () => {}));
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
    get permissionVersion() {
      return permState.revision?.value;
    },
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

vi.mock('/@/components/business/design/company-tools.vue', () => ({
  __esModule: true,
  default: defineComponent({
    setup(_props, { expose }) {
      expose({ detail: companyDetail });
      return () => h('company-tools');
    },
  }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({
  __esModule: true,
  default: defineComponent({ setup: () => () => h('inline-fields') }),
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
        captureScroll: () => restoreScroll,
      });
      return () =>
        props.open
          ? h('record-panel', { title: props.title, hasSave: Boolean(props.saveChanges), dirty: props.dirty }, [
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
    emits: ['queryChange', 'expandedRowsChange', 'localRows'],
    setup(props, { slots, emit, attrs, expose }) {
      const hasQuery = VueRuntime.ref(false);
      const owner = Symbol();
      function local(header: HeaderQuery = {}) {
        hasQuery.value = !!header.headerFilters?.length || !!header.headerSort;
        const rows = queryLocal(props.dataSource, header);
        (attrs.recordView as ((owner: symbol, items?: readonly object[]) => void) | undefined)?.(owner, hasQuery.value ? rows : undefined);
        emit('localRows', rows);
      }
      expose({ hasQuery, reset: () => local() });
      return () => h('record-table', {
        columns: props.columns, dataSource: props.dataSource, query: props.query, onHeader: () => emit('queryChange'),
        onLocal: local, onExpand: (keys: string[]) => emit('expandedRowsChange', keys),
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

function createTestApp(rootComponent: Parameters<typeof renderer.createApp>[0]) {
  const app = renderer.createApp(rootComponent);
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
    permState.revision = VueRuntime.ref(0);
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

  async function openNewGroup() {
    const root = node('root');
    const form = VueRuntime.ref<InstanceType<typeof ProcessGroupForm>>();
    const reload = vi.fn();
    const app = createTestApp({ render: () => h(ProcessGroupForm, { ref: form, onReloadList: reload }) });
    app.mount(root);
    await settle();
    await form.value!.showCreate();
    form.value!.draft.name = '新组';
    return { form: form.value!, panel: () => findNode(root, (item) => item.type === 'record-panel')?.props, reload, app };
  }

  it('工序组新建后保留弹窗和服务器编码，连续编辑使用回读版本，未修改不再写入', async () => {
    const id = '1933058779095909099';
    const saved = { ...SAMPLE_GROUP_1, id, version: 7, name: '新组', code: 'PG0099' };
    groupApiMock.queryDetail.mockResolvedValueOnce(ok(saved)).mockResolvedValueOnce(ok({ ...saved, name: '整烫组', version: 12 }));
    const { form, panel, reload, app } = await openNewGroup();
    expect(await form.handleSave()).toBe(true);
    expect(form.open).toBe(true);
    expect(form.draft.code).toBe('PG0099');
    expect(panel()).toMatchObject({ hasSave: true, dirty: false });
    expect(groupApiMock.queryDetail).toHaveBeenCalledWith(id);
    expect(reload).toHaveBeenCalledWith(id);
    form.draft.name = '整烫组';
    expect(await form.handleSave()).toBe(true);
    expect(groupApiMock.update).toHaveBeenCalledWith({ id, version: 7, name: '整烫组' });
    expect(form.original?.version).toBe(12);
    expect(panel()?.dirty).toBe(false);
    expect(await form.handleSave()).toBe(true);
    expect(groupApiMock.create).toHaveBeenCalledOnce();
    expect(groupApiMock.update).toHaveBeenCalledOnce();
    expect(restoreScroll).toHaveBeenCalledTimes(2);
    expect(reload).toHaveBeenCalledTimes(2);
    expect(form.open).toBe(true);
    app.unmount();
  });

  it.each(['缺少新编号', '详情异常', '返回其他记录', '无查看权'])('工序组新增已写入但%s时禁止再次提交', async (cause) => {
    if (cause === '缺少新编号') groupApiMock.create.mockResolvedValueOnce(ok(null));
    if (cause === '详情异常') groupApiMock.queryDetail.mockRejectedValueOnce(new Error('读取失败'));
    if (cause === '无查看权') permState.permissions.delete('process:group:query');
    const { form, panel, app } = await openNewGroup();
    expect(await form.handleSave()).toBe(false);
    expect(form.open).toBe(true);
    expect(form.draft).toEqual({});
    expect(panel()).toMatchObject({ hasSave: false, dirty: false });
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('已保存'));
    expect(await form.handleSave()).toBe(false);
    expect(groupApiMock.create).toHaveBeenCalledOnce();
    if (cause === '缺少新编号' || cause === '无查看权') expect(groupApiMock.queryDetail).not.toHaveBeenCalled();
    app.unmount();
  });

  it('只有新增权时回读已保存的工序组并切换为只读详情', async () => {
    permState.permissions.delete('process:group:update');
    const id = '1933058779095909099';
    groupApiMock.queryDetail.mockResolvedValueOnce(ok({ ...SAMPLE_GROUP_1, id }));
    const { form, panel, app } = await openNewGroup();
    expect(await form.handleSave()).toBe(true);
    expect(form.open).toBe(true);
    expect(form.original?.id).toBe(id);
    expect(panel()?.hasSave).toBe(false);
    expect(await form.handleSave()).toBe(false);
    expect(groupApiMock.create).toHaveBeenCalledOnce();
    expect(groupApiMock.update).not.toHaveBeenCalled();
    app.unmount();
  });

  it('写请求发出后撤权，不回显原草稿，核对已成功且不再请求详情', async () => {
    const { form, panel, app } = await openNewGroup();
    groupApiMock.create.mockImplementationOnce(async () => {
      permState.permissions.delete('process:group:query');
      permState.revision!.value++;
      return ok('1933058779095909099');
    });
    expect(await form.handleSave()).toBe(false);
    expect(form.open).toBe(true);
    expect(form.draft).toEqual({});
    expect(panel()?.hasSave).toBe(false);
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('已保存'));
    expect(groupApiMock.queryDetail).not.toHaveBeenCalled();
    app.unmount();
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

  it.each([
    { label: '工序组', kind: 'group', component: ProcessGroupList, api: groupApiMock, first: SAMPLE_GROUP_1 },
    { label: '工序', kind: 'operation', component: ProcessOperationList, api: operationApiMock, first: SAMPLE_OPERATION_1 },
    { label: '部位', kind: 'part', component: ProcessPartList, api: partApiMock, first: SAMPLE_PART_1 },
    { label: '外发工序', kind: 'outsource', component: ProcessOutsourceList, api: outsourceApiMock, first: SAMPLE_OUTSOURCE_1 },
  ])('$label 工具栏只采用唯一目标，双击明确行，勾选变化或撤权不删除', async ({ kind, component, api, first }) => {
    const second = { ...first, id: '1933058779095909511', name: '第二条', version: 17 };
    const third = { ...first, id: '1933058779095909512', name: '第三条', version: 20 };
    const records = [first, second, third];
    if ('queryPage' in api) api.queryPage.mockResolvedValue(ok({ list: records, total: records.length }));
    else api.queryTree.mockResolvedValue(ok(records));
    api.queryDetail.mockImplementation((id: string) => Promise.resolve(ok(records.find((row) => row.id === id))));
    const app = createTestApp(component);
    const root = node('root');
    app.mount(root);
    await settle();
    await settle();
    const table = () => findNode(root, (n) => n.type === 'record-table' && n.props.dataSource?.[0]?.id === first.id)!.props;
    const button = (text: string) => findNodes(root, (n) => n.type === 'a-button' && content(n).trim() === text).at(-1)!.props;
    const select = async (...ids: string[]) => { table().rowSelection.onChange(ids); await settle(); };
    await select(second.id);
    expect(button('详情').disabled).toBe(false);
    table().customRow(first).onClick({ detail: 1 });
    await settle();
    await select(second.id, third.id);
    expect(button('详情').disabled).toBe(true);
    await button('详情').onClick();
    expect(api.queryDetail).not.toHaveBeenCalled();
    await select(second.id);
    button('删除').onClick();
    const pending = modalConfirmMock.mock.calls.at(-1)![0];
    expect(pending.content).toContain(second.name);
    await select(third.id);
    await pending.onOk();
    await select(second.id);
    button('删除').onClick();
    permState.permissions.delete('process:' + kind + ':delete');
    await modalConfirmMock.mock.calls.at(-1)![0].onOk();
    expect(api.remove).not.toHaveBeenCalled();
    await button('详情').onClick();
    await settle();
    expect(api.queryDetail).toHaveBeenLastCalledWith(second.id);
    expect(companyDetail).toHaveBeenLastCalledWith(second.id, expect.any(Function));
    table().customRow(third).onDblclick({ detail: 2 });
    await settle();
    expect(api.queryDetail).toHaveBeenLastCalledWith(third.id);
    app.unmount();
  });

  it('工序组移位以勾选行和真实相邻版本为准，确认后失效的查排结果不能调序', async () => {
    const app = createTestApp(ProcessGroupList);
    const root = node('root');
    app.mount(root);
    await settle();
    const table = () => findNode(root, (n) => n.type === 'record-table')!.props;
    const up = () => findNode(root, (n) => n.type === 'a-button' && content(n).trim() === '上移')!.props;
    table().customRow(SAMPLE_GROUP_1).onClick({ detail: 1 });
    await settle();
    table().rowSelection.onChange([SAMPLE_GROUP_2.id]);
    await settle();
    expect(up().disabled).toBe(false);
    await up().onClick();
    expect(groupApiMock.moveOrder).toHaveBeenCalledWith({
      id: SAMPLE_GROUP_2.id, version: SAMPLE_GROUP_2.version, direction: 'UP',
      adjacentId: SAMPLE_GROUP_1.id, adjacentVersion: SAMPLE_GROUP_1.version,
    });
    table().query.name = '组';
    table().onHeader();
    await settle();
    table().query.name = undefined;
    table().rowSelection.onChange([SAMPLE_GROUP_2.id]);
    await settle();
    expect(up().disabled).toBe(true);
    await up().onClick();
    expect(groupApiMock.moveOrder).toHaveBeenCalledOnce();
    app.unmount();
  });

  async function mountPrerequisites(total = 2) {
    const rows = [SAMPLE_OPERATION_1, { ...SAMPLE_OPERATION_1, id: '1933058779095909202', name: '包边', version: 8 }];
    operationApiMock.queryPage.mockResolvedValue(ok({ total, list: rows }));
    operationApiMock.generatePre.mockResolvedValue(ok(undefined));
    const root = node('root');
    const app = createTestApp(ProcessOperationList);
    app.mount(root);
    await settle();
    const table = () => findNode(root, (n) => n.type === 'record-table' && !!n.props.query)!.props;
    const query = table().query;
    query.categoryId = SAMPLE_OPERATION_1.categoryId;
    table().onHeader();
    await settle();
    const button = (name: string) => findNodes(root, (n) => n.type === 'a-button' && content(n).trim() === name).at(-1)!.props;
    const select = async (...ids: string[]) => {
      table().rowSelection.onChange(ids);
      await settle();
    };
    const selected = () => button('生成所选前置工序');
    const category = () => button('整类生成前置工序');
    const confirm = () => modalConfirmMock.mock.calls[modalConfirmMock.mock.calls.length - 1][0];
    return { root, app, table, button, query, rows, select, selected, category, confirm };
  }

  function moveDialog(root: TestNode) {
    const modal = () => findNode(root, (n) => n.type === 'a-modal' && n.props.open)!;
    const tree = () => findNode(modal(), (n) => n.type === 'a-tree-select')!.props;
    async function submit(id: string) {
      tree()['onUpdate:value'](id);
      await settle();
      await click(modal(), '确定');
      expect(modal().props.open).toBe(true);
    }
    return { modal, tree, submit };
  }

  it('批量改工序分类后保留原勾选和新版本，原记录离开列表则留窗锁定', async () => {
    const target = { ...SAMPLE_CATEGORY_TREE[0], id: '1933058779095909112', name: '下装工序' };
    categoryApiMock.queryTree.mockResolvedValue(ok([...SAMPLE_CATEGORY_TREE, target]));
    const { app, root, rows, select } = await mountPrerequisites();
    await select(...rows.map((row) => row.id));
    await click(root, '移动分类');
    const dialog = moveDialog(root);
    const changed = rows.map((row, index) => ({ ...row, categoryId: target.id, version: 19 + index }));
    operationApiMock.queryPage.mockResolvedValueOnce(ok({ total: 2, list: changed }));
    await dialog.submit(target.id);
    expect(operationApiMock.moveCategory).toHaveBeenLastCalledWith({
      items: rows.map(({ id, version }) => ({ id, version })), targetCategoryId: target.id,
    });
    expect(dialog.tree().disabled).toBe(false);
    operationApiMock.queryPage.mockResolvedValueOnce(ok({ total: 0, list: [] }));
    await dialog.submit(SAMPLE_CATEGORY_TREE[0].id);
    expect(operationApiMock.moveCategory).toHaveBeenLastCalledWith({
      items: changed.map(({ id, version }) => ({ id, version })), targetCategoryId: SAMPLE_CATEGORY_TREE[0].id,
    });
    expect(dialog.tree().disabled).toBe(true);
    expect(content(dialog.modal())).toContain('关闭');
    app.unmount();
  });

  it('分类改上级回读后可原位再移到顶级，始终提交同一条分类', async () => {
    const first = SAMPLE_CATEGORY_TREE[0];
    const parent = { ...first, id: '1933058779095909112', name: '大类' };
    categoryApiMock.queryTree.mockResolvedValue(ok([first, parent]));
    const root = node('root');
    const app = createTestApp({ render: () => h(ProcessCategoryTree, { selectedId: first.id }) });
    app.mount(root);
    await settle();
    await click(root, '移动');
    const dialog = moveDialog(root);
    categoryApiMock.queryTree.mockResolvedValueOnce(ok([{ ...parent, children: [{ ...first, version: 6, parentId: parent.id }] }]));
    await dialog.submit(parent.id);
    expect(categoryApiMock.move).toHaveBeenLastCalledWith({ id: first.id, version: first.version, targetParentId: parent.id });
    expect(dialog.tree().disabled).toBe(false);
    categoryApiMock.queryTree.mockResolvedValueOnce(ok([{ ...first, version: 9 }, parent]));
    await dialog.submit('0');
    expect(categoryApiMock.move).toHaveBeenLastCalledWith({ id: first.id, version: 6, targetParentId: '0' });
    app.unmount();
  });

  it('部位改上级回读不完整时保留结果，禁止改动列表中的另一条记录', async () => {
    const parent = { ...SAMPLE_PART_1, id: '1933058779095909398', name: '衣身' };
    partApiMock.queryTree.mockResolvedValue(ok([SAMPLE_PART_1, parent]));
    const root = node('root');
    const app = createTestApp(ProcessPartList);
    app.mount(root);
    await settle();
    const table = findNode(root, (n) => n.type === 'record-table')!.props;
    table.rowSelection.onChange([SAMPLE_PART_1.id]);
    await settle();
    await click(root, '移动');
    const dialog = moveDialog(root);
    partApiMock.queryTree.mockResolvedValueOnce(ok([parent]));
    await dialog.submit(parent.id);
    expect(partApiMock.move).toHaveBeenCalledExactlyOnceWith({ id: SAMPLE_PART_1.id, version: SAMPLE_PART_1.version, targetParentId: parent.id });
    expect(dialog.tree().disabled).toBe(true);
    app.unmount();
  });

  it('工序调序绑定勾选目标和相邻行，撤销字段修改权后不可移动或更改状态', async () => {
    const { app, table, button, rows, query, select, confirm } = await mountPrerequisites();
    table().customRow(rows[0]).onClick({ detail: 1 });
    await settle();
    await select(rows[1].id);
    await button('上移').onClick();
    expect(operationApiMock.moveOrder).toHaveBeenCalledWith({
      id: rows[1].id, version: rows[1].version, direction: 'UP', categoryId: query.categoryId,
      adjacentId: rows[0].id, adjacentVersion: rows[0].version,
    });
    await select(rows[1].id);
    button('停用').onClick();
    permState.readonlyFields.add('processOperation.status');
    await confirm().onOk();
    permState.readonlyFields.add('processOperation.sortOrder');
    await button('上移').onClick();
    expect(operationApiMock.disable).not.toHaveBeenCalled();
    expect(operationApiMock.moveOrder).toHaveBeenCalledOnce();
    app.unmount();
  });

  it('整类前置按系统每页条数复读，跨页重复不写入，按页顺序提交每行版本', async () => {
    const { app, table, rows, query, category, confirm } = await mountPrerequisites(6);
    const records = [...rows, ...Array.from({ length: 4 }, (_, i) => ({ ...rows[1], id: '193305877909590921' + i }))];
    const firstPage = ok({ total: records.length, list: records.slice(0, 5) });
    operationApiMock.queryPage.mockResolvedValue(firstPage);
    query.pageSize = 5;
    table().onHeader();
    await settle();
    category().onClick();
    operationApiMock.queryPage.mockResolvedValueOnce(firstPage).mockResolvedValueOnce(ok({ total: 6, list: [records[0]] }));
    await confirm().onOk();
    expect(operationApiMock.generatePre).not.toHaveBeenCalled();
    operationApiMock.queryPage.mockClear();
    category().onClick();
    operationApiMock.queryPage.mockResolvedValueOnce(firstPage).mockResolvedValueOnce(ok({ total: 6, list: [records[5]] }));
    await confirm().onOk();
    expect(operationApiMock.queryPage).toHaveBeenNthCalledWith(1, expect.objectContaining({ pageSize: 5, pageNum: 1 }));
    expect(operationApiMock.queryPage).toHaveBeenNthCalledWith(2, expect.objectContaining({ pageSize: 5, pageNum: 2 }));
    expect(operationApiMock.generatePre).toHaveBeenCalledWith({
      categoryId: query.categoryId, items: records.map(({ id, version }) => ({ id, version })),
    });
    app.unmount();
  });

  it('所选前置工序不能以空选或单行改整类，确认后再次检查勾选与授权，按长 ID 及版本提交', async () => {
    const { app, rows, query, selected, category, select, confirm } = await mountPrerequisites();
    const ids = rows.map((row) => row.id);
    expect(selected().disabled).toBe(true);
    selected().onClick();
    await select(ids[0]);
    expect(selected().disabled).toBe(true);
    expect(category().disabled).toBe(true);
    category().onClick();
    expect(modalConfirmMock).not.toHaveBeenCalled();
    await select(...ids);
    selected().onClick();
    expect(confirm().title).toContain('勾选的 2 条工序');
    await select();
    await confirm().onOk();
    await select(...ids);
    selected().onClick();
    permState.readonlyFields.add('processOperation.preOperationId');
    await confirm().onOk();
    expect(operationApiMock.generatePre).not.toHaveBeenCalled();
    permState.readonlyFields.clear();
    selected().onClick();
    const accepted = confirm();
    await accepted.onOk();
    await accepted.onOk();
    expect(operationApiMock.generatePre).toHaveBeenCalledOnce();
    expect(operationApiMock.generatePre).toHaveBeenCalledWith({
      categoryId: query.categoryId,
      items: rows.map(({ id, version }) => ({ id, version })),
    });
    app.unmount();
  });

  it('整类生成阻止筛选残留、确认期间换类、跨页审核项或版本过期，核实整类后才批量提交', async () => {
    const { app, table, rows, query, category, confirm } = await mountPrerequisites(3);
    query.headerFilters = [{ field: 'name', value: '包' }];
    table().onHeader();
    await settle();
    expect(category().disabled).toBe(true);
    query.headerFilters = undefined;
    await settle();
    expect(category().disabled).toBe(true);
    table().onHeader();
    await settle();
    category().onClick();
    expect(confirm().title).toContain('全部 3 条工序（含其他页）');
    query.categoryId = '1933058779095909102';
    await confirm().onOk();
    query.categoryId = SAMPLE_OPERATION_1.categoryId;
    const other = { ...rows[0], id: '1933058779095909203', name: '锁眼' };
    category().onClick();
    operationApiMock.queryPage.mockResolvedValueOnce(ok({ total: 3, list: [{ ...rows[0], version: 7 }, rows[1], other] }));
    await confirm().onOk();
    category().onClick();
    operationApiMock.queryPage.mockResolvedValueOnce(ok({
      total: 3, list: [...rows, { ...other, checkState: PROCESS_CHECK_STATE_ENUM.CHECKED.value }],
    }));
    await confirm().onOk();
    expect(operationApiMock.generatePre).not.toHaveBeenCalled();
    category().onClick();
    operationApiMock.queryPage.mockResolvedValueOnce(ok({ total: 3, list: [...rows, other] }));
    await confirm().onOk();
    expect(operationApiMock.generatePre).toHaveBeenCalledWith({
      categoryId: query.categoryId, items: [...rows, other].map(({ id, version }) => ({ id, version })),
    });
    app.unmount();
  });

  it('超过批量上限须明确确认整类，分类总数变化时终止', async () => {
    const { app, rows, query, category, confirm } = await mountPrerequisites(201);
    category().onClick();
    expect(confirm().okText).toBe('确认整类生成');
    expect(confirm().title).toContain('全部 201 条工序');
    operationApiMock.queryPage.mockResolvedValueOnce(ok({ total: 202, list: rows }));
    await confirm().onOk();
    expect(operationApiMock.generatePre).not.toHaveBeenCalled();
    category().onClick();
    await confirm().onOk();
    expect(operationApiMock.generatePre).toHaveBeenCalledWith({ categoryId: query.categoryId, items: undefined });
    app.unmount();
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

    const copyId = '1933058779095909299';
    const copy = { ...SAMPLE_OPERATION_1, id: copyId, code: 'PO099', version: 7 };
    operationApiMock.queryDetail.mockResolvedValueOnce(ok(copy)).mockResolvedValueOnce(
      ok({ ...copy, version: 9, name: '合肩调整', checkState: PROCESS_CHECK_STATE_ENUM.CHECKED.value })
    );
    expect(await formExposed!.handleSave()).toBe(true);
    expect(operationApiMock.queryDetail).toHaveBeenLastCalledWith(copyId);
    expect(formExposed!.draft.code).toBe('PO099');
    formExposed!.draft.name = '合肩调整';
    expect(await formExposed!.handleSave()).toBe(true);
    expect(operationApiMock.create).toHaveBeenCalledOnce();
    expect(operationApiMock.update).toHaveBeenLastCalledWith({ id: copyId, version: 7, name: '合肩调整' });
    expect(formExposed!.isAuditedLocked).toBe(true);
    expect(await formExposed!.handleSave()).toBe(false);

    // 4. 已审核记录全表锁定
    operationApiMock.queryDetail.mockResolvedValueOnce(
      ok({ ...SAMPLE_OPERATION_1, checkState: PROCESS_CHECK_STATE_ENUM.CHECKED.value })
    );
    await formExposed!.showDetail(SAMPLE_OPERATION_1.id);
    await settle();
    expect(formExposed!.isAuditedLocked).toBe(true);
    expect(await formExposed!.handleSave()).toBe(false);
  });

  it('部位表头筛选、排序和未重新查询的筛选结果均禁止调序，清除后按唯一勾选行操作', async () => {
    const rows = [SAMPLE_PART_1, { ...SAMPLE_PART_1, id: '1933058779095909302', name: '口袋' },
      { ...SAMPLE_PART_1, id: '1933058779095909303', name: '后片' }];
    partApiMock.queryTree.mockResolvedValue(ok(rows));
    const root = node('root');
    const app = createTestApp(ProcessPartList);
    const vm = app.mount(root) as unknown as { query: { name?: string }; handleSearch(): Promise<void>; handleReset(): Promise<void> };
    await settle();
    const table = () => findNode(root, (n) => n.type === 'record-table' && !n.props.query)!.props;
    const button = (label: string) => findNode(root, (n) => n.type === 'a-button' && content(n).trim() === label)!.props;
    table().customRow(rows[0]).onClick({ detail: 1 });
    await settle();
    expect(button('下移').disabled).toBe(false);
    for (const header of [{ headerFilters: [{ field: 'name', value: '片' }] }, { headerSort: { field: 'name', asc: false } }]) {
      table().onLocal(header);
      await settle();
      expect(button('下移').disabled).toBe(true);
      expect(button('上移').disabled).toBe(true);
      await button('下移').onClick();
      button('清除表头筛选和排序').onClick();
      await settle();
      expect(button('下移').disabled).toBe(false);
    }
    vm.query.name = '片';
    await vm.handleSearch();
    vm.query.name = undefined;
    await settle();
    expect(button('下移').disabled).toBe(true);
    await button('下移').onClick();
    expect(partApiMock.moveOrder).not.toHaveBeenCalled();
    table().onLocal({ headerSort: { field: 'code', asc: true } });
    await vm.handleReset();
    table().rowSelection.onChange([rows[1].id]);
    await settle();
    expect(button('下移').disabled).toBe(false);
    await button('下移').onClick();
    expect(partApiMock.moveOrder).toHaveBeenCalledWith({ id: rows[1].id, version: rows[1].version, direction: 'DOWN' });
    app.unmount();
  });

  it('部位删除排除筛掉和收起的子项，确认期间可见选择变化则取消提交', async () => {
    const hidden = { ...SAMPLE_PART_1, id: '1933058779095909302', name: '口袋', parentId: SAMPLE_PART_1.id };
    const shown = { ...hidden, id: '1933058779095909303', name: '后片' };
    partApiMock.queryTree.mockResolvedValue(ok([{ ...SAMPLE_PART_1, children: [hidden, shown] }]));
    const root = node('root');
    const app = createTestApp(ProcessPartList);
    app.mount(root);
    await settle();
    const table = () => findNode(root, (n) => n.type === 'record-table' && !n.props.query)!.props;
    const remove = () => findNode(root, (n) => n.type === 'a-button' && content(n).trim() === '删除')!.props;
    table().rowSelection.onChange([shown.id, hidden.id]);
    table().onLocal({ headerFilters: [{ field: 'name', value: '片' }] });
    await settle();
    remove().onClick();
    const confirm = modalConfirmMock.mock.calls[0][0];
    expect(confirm.title).toContain('1 条');
    expect(confirm.content).toContain('后片');
    expect(confirm.content).not.toContain('口袋');
    table().onExpand([]);
    await settle();
    expect(remove().disabled).toBe(true);
    await confirm.onOk();
    expect(partApiMock.remove).not.toHaveBeenCalled();
    table().onExpand([SAMPLE_PART_1.id]);
    await settle();
    expect(remove().disabled).toBe(true);
    table().rowSelection.onChange([shown.id, hidden.id]);
    await settle();
    remove().onClick();
    await modalConfirmMock.mock.calls[1][0].onOk();
    expect(partApiMock.remove).toHaveBeenCalledWith({ items: [{ id: shown.id, version: shown.version }] });
    app.unmount();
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
    await listExposed!.handleInlineSwitch({ ...row }, 'isWholeSew', true);
    permState.permissions.delete('process:outsource:update');
    await listExposed!.handleInlineSwitch(row, 'isWholeSew', true);
    expect(outsourceApiMock.switchField).not.toHaveBeenCalled();
    permState.permissions.add('process:outsource:update');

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
      handleSave: () => Promise<boolean>;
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

    // 仅有款号基础权限也保留原单据快照，不发起实时选款请求。
    permState.permissions.add('product:item:query');
    vi.mocked(itemApi.page).mockClear();
    permState.readonlyFields.add('processCategory.code');
    await catFormExposed!.showDetail('1933058779095909101');
    await settle();
    expect(catFormExposed!.open).toBe(true);
    expect(catFormExposed!.draft.name).toBe('上装工序');
    expect(catFormExposed!.draft.itemIds).toEqual(['201']);
    expect(itemApi.page).not.toHaveBeenCalled();
    expect(findNode(catRoot, (item) => item.props.value === 'PC01')?.props.disabled).toBe(true);
    catFormExposed!.draft.name = '上装细分';
    const id = '1933058779095909101';
    categoryApiMock.queryDetail.mockResolvedValueOnce(ok({ id, version: 6, parentId: '0', name: '上装细分', departmentIds: ['101'] }));
    expect(await catFormExposed!.handleSave()).toBe(true);
    expect(categoryApiMock.update).toHaveBeenCalledWith({ id, version: 2, name: '上装细分' });
    expect(catFormExposed!.open).toBe(true);
    expect(catFormExposed!.draft.departmentIds).toEqual(['101']);
  });
});
