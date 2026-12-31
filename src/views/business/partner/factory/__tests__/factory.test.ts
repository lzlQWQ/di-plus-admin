/*
 * 加工厂档案与生产线前端组件、权限及接口契约单元测试
 *
 * @author lzl
 * @since 2026-12-23
 */
import { defineComponent, h } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import { advanceSession, unbindTabSession } from '/@/lib/session-response';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { PartnerConfigurationVO, PartnerFactoryLineVO, PartnerFactoryVO } from '/@/api/business/partner/factory/factory-model';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import {
  PARTNER_FACTORY_HANDOVER_POINT_ENUM,
  PARTNER_FACTORY_IMPORT_COLUMN_DEFS,
  PARTNER_FACTORY_STATUS_ENUM,
} from '/@/constants/business/partner/factory/factory-const';
import FactoryList from '../list.vue';
import FactoryForm from '../form.vue';
import FactoryLines from '../components/lines.vue';
import ArchiveImport from '../components/archive-import.vue';

const {
  queryConfigurationMock,
  queryPageMock,
  queryDetailMock,
  createMock,
  updateMock,
  changeStatusMock,
  changeExtensionMock,
  moveTypesMock,
  genCustomerMock,
  queryLinesMock,
  createLinesMock,
  updateLinesMock,
  deleteLinesMock,
  downloadImportTemplateMock,
  importExcelMock,
  importRowsMock,
  exportCurrentPageMock,
  categoryQueryTypesMock,
  categoryQueryTreeMock,
  roleQueryAllMock,
  helpDocQueryListByRelationMock,
  messageWarningMock,
  messageSuccessMock,
  messageInfoMock,
  modalConfirmMock,
  permState,
  panelCloseState,
} = vi.hoisted(() => {
  if (typeof globalThis.localStorage === 'undefined') {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, val: string) => {
          store.set(key, String(val));
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
        clear: () => {
          store.clear();
        },
      },
    });
  }
  return {
    queryConfigurationMock: vi.fn(),
    queryPageMock: vi.fn(),
    queryDetailMock: vi.fn(),
    createMock: vi.fn(),
    updateMock: vi.fn(),
    changeStatusMock: vi.fn(),
    changeExtensionMock: vi.fn(),
    moveTypesMock: vi.fn(),
    genCustomerMock: vi.fn(),
    queryLinesMock: vi.fn(),
    createLinesMock: vi.fn(),
    updateLinesMock: vi.fn(),
    deleteLinesMock: vi.fn(),
    downloadImportTemplateMock: vi.fn(),
    importExcelMock: vi.fn(),
    importRowsMock: vi.fn(),
    exportCurrentPageMock: vi.fn(),
    categoryQueryTypesMock: vi.fn(),
    categoryQueryTreeMock: vi.fn(),
    roleQueryAllMock: vi.fn(),
    helpDocQueryListByRelationMock: vi.fn(),
    messageWarningMock: vi.fn(),
    messageSuccessMock: vi.fn(),
    messageInfoMock: vi.fn(),
    modalConfirmMock: vi.fn(),
    permState: {
      permissions: new Set<string>(),
      hiddenFields: new Set<string>(),
      readonlyFields: new Set<string>(),
      permissionsReady: true,
    },
    panelCloseState: {
      allowClose: true,
    },
  };
});

vi.mock('vue-router', () => ({
  useRoute: () => ({ meta: { id: '30011001' } }),
}));

vi.mock('/@/utils/local-util', () => ({
  localSave: vi.fn(),
  localRead: vi.fn(() => ''),
  localRemove: vi.fn(),
  localClear: vi.fn(),
}));

vi.mock('/@/store/modules/system/app-config', () => ({
  useAppConfigStore: () => ({ startFullScreen: vi.fn(), exitFullScreen: vi.fn() }),
}));

vi.mock('/@/lib/axios', async () => (await import('/@/test-utils/empty-page-fields')).emptyPageFields());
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

vi.mock('/@/views/business/srm/profile/components/profile-actions.vue', () => ({
  __esModule: true,
  default: { name: 'ProfileActions', render: () => null },
}));

vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: permState.permissionsReady,
    getToken: 'test-token',
    hasPermission: (code: string) => permState.permissions.has(code),
    canViewField: (resource: string, field: string) => permState.permissionsReady && !permState.hiddenFields.has(`${resource}.${field}`),
    canEditField: (resource: string, field: string) =>
      permState.permissionsReady &&
      !permState.hiddenFields.has(`${resource}.${field}`) &&
      !permState.readonlyFields.has(`${resource}.${field}`),
  }),
}));

vi.mock('/@/store/modules/system/dict', () => ({
  useDictStore: () => ({
    getDictData: (code: string) => {
      if (code === 'partner_produce_unit') return [{ id: '1', dataLabel: '件', dataValue: 'PCS', disabledFlag: false }];
      if (code === 'partner_trade') return [{ id: '2', dataLabel: 'FOB', dataValue: 'FOB', disabledFlag: false }];
      if (code === 'partner_pay_tax_type') return [{ id: '3', dataLabel: '一般纳税人', dataValue: 'GENERAL', disabledFlag: false }];
      if (code === 'partner_factory_cert_require') return [{ id: '4', dataLabel: 'BSCI', dataValue: 'BSCI', disabledFlag: false }];
      if (code === 'partner_factory_quality_req') return [{ id: '5', dataLabel: 'AQL2.5', dataValue: 'AQL2.5', disabledFlag: false }];
      return [];
    },
  }),
}));

vi.mock('/@/api/business/partner/factory/factory-api', () => ({
  factoryApi: {
    queryConfiguration: queryConfigurationMock,
    queryPage: queryPageMock,
    queryDetail: queryDetailMock,
    create: createMock,
    update: updateMock,
    changeStatus: changeStatusMock,
    changeExtension: changeExtensionMock,
    moveTypes: moveTypesMock,
    genCustomer: genCustomerMock,
    queryLines: queryLinesMock,
    createLines: createLinesMock,
    updateLines: updateLinesMock,
    deleteLines: deleteLinesMock,
    downloadImportTemplate: downloadImportTemplateMock,
    importExcel: importExcelMock,
    importRows: importRowsMock,
    exportCurrentPage: exportCurrentPageMock,
  },
}));

vi.mock('/@/api/business/partner/category/category-api', () => ({
  categoryApi: {
    queryTypes: categoryQueryTypesMock,
    queryTree: categoryQueryTreeMock,
  },
}));

vi.mock('/@/api/system/role-api', () => ({
  roleApi: {
    queryAll: roleQueryAllMock,
  },
}));

vi.mock('/@/api/support/help-doc-api', () => ({
  helpDocApi: {
    queryListByRelation: helpDocQueryListByRelationMock,
  },
}));

vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: 'quick-filter' }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: 'inline-fields' }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: 'row-settings' }));
vi.mock('/@/components/support/table-operator/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'TableOperator',
      props: ['modelValue', 'tableId', 'refresh'],
      emits: ['update:modelValue'],
      setup(props, { emit }) {
        return () =>
          createH('table-operator', {
            tableId: props.tableId,
            refresh: props.refresh,
            columns: props.modelValue,
            onEmitColumns: (cols: unknown[]) => emit('update:modelValue', cols),
          });
      },
    }),
  };
});

vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'RecordPanel',
      props: ['open', 'title', 'dirty', 'busy', 'draft', 'saveChanges'],
      emits: ['close'],
      setup(props, { slots, emit, expose }) {
        expose({
          requestClose: async () => {
            if (!panelCloseState.allowClose) return false;
            emit('close');
            return true;
          },
          resetChanges: () => {},
        });
        return () =>
          props.open
            ? createH('record-panel', { title: props.title, dirty: props.dirty, busy: props.busy }, [
                slots.default?.(),
                slots.footer?.({ close: () => emit('close') }),
              ])
            : null;
      },
    }),
  };
});

vi.mock('/@/components/framework/record-list/record-table.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'RecordTable',
      props: ['columns', 'dataSource', 'loading', 'rowKey', 'rowSelection', 'query', 'customRow'],
      emits: ['query-change'],
      setup(props, { slots, expose }) {
        const reset = vi.fn();
        const focusRow = vi.fn();
        expose({ reset, focusRow });
        return () =>
          createH(
            'record-table',
            {
              reset,
              focusRow,
              customRow: props.customRow,
              columns: props.columns,
              dataSource: props.dataSource,
              rowSelection: props.rowSelection,
            },
            (props.columns || []).map((col: { dataIndex?: string; title?: string }) =>
              createH('record-header-cell', { field: col.dataIndex }, [
                slots.headerCell?.({ column: col, title: col.title }) ?? col.title ?? '',
              ])
            )
          );
      },
    }),
  };
});

vi.mock('/@/components/framework/enum-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'EnumSelect',
      props: ['value', 'enumName', 'options', 'disabled', 'placeholder'],
      emits: ['update:value', 'change'],
      setup(props, { emit }) {
        return () =>
          createH('enum-select', {
            value: props.value,
            enumName: props.enumName,
            options: props.options,
            disabled: props.disabled,
            onChange: (val: unknown) => {
              emit('update:value', val);
              emit('change', val);
            },
          });
      },
    }),
  };
});

vi.mock('/@/components/support/dict-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'DictSelect',
      props: ['value', 'dictCode', 'useId', 'disabled'],
      emits: ['update:value', 'change'],
      setup(props, { emit }) {
        return () =>
          createH('dict-select', {
            value: props.value,
            dictCode: props.dictCode,
            disabled: props.disabled,
            onChange: (val: unknown) => emit('update:value', val),
          });
      },
    }),
  };
});

vi.mock('/@/components/business/order/components/order-archive-browser.vue', async () => ({
  default: (await import('/@/test-utils/renderer')).container('basic-browser'),
}));

vi.mock('/@/components/system/common-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'CommonSelect',
      props: {
        type: String,
        params: Object,
        value: [String, Number, Array],
        multiple: { type: Boolean, default: false },
        disabled: { type: Boolean, default: false },
        placeholder: String,
        width: String,
        excludeValues: Array,
        historicalLabel: String,
        historicalLabels: Object,
      },
      emits: ['update:value', 'change'],
      setup(props, { emit }) {
        return () =>
          createH('common-select', {
            type: props.type,
            params: props.params,
            value: props.value,
            multiple: props.multiple,
            disabled: props.disabled,
            historicalLabels: props.historicalLabels,
            onUpdateValue: (val: unknown) => {
              emit('update:value', val);
              emit('change', val);
            },
          });
      },
    }),
  };
});

vi.mock('/@/components/support/file-upload/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'FileUpload',
      props: ['folder', 'defaultFileList', 'maxUploadSize', 'disabled'],
      emits: ['change'],
      setup(props) {
        return () => createH('file-upload', { folder: props.folder, disabled: props.disabled });
      },
    }),
  };
});

vi.mock('/@/components/support/excel-import/ExcelImport.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'ExcelImport',
      props: ['title', 'columns', 'api'],
      emits: ['success'],
      setup(props, { expose }) {
        const opened = { count: 0 };
        expose({
          open: () => {
            opened.count += 1;
          },
          getOpenCount: () => opened.count,
        });
        return () => createH('excel-import', { title: props.title, columns: props.columns });
      },
    }),
  };
});

vi.mock('../components/factory-type.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'FactoryType',
      props: ['selectedId', 'disabled'],
      emits: ['select', 'refresh'],
      setup(props, { emit, expose }) {
        const clearSelection = vi.fn(() => emit('select', { id: null, item: null }));
        expose({ clearSelection, refresh: vi.fn() });
        return () =>
          createH('factory-type-stub', {
            selectedId: props.selectedId,
            onPickType: (id: Id | null) => emit('select', { id, item: id ? { id, name: '车缝加工' } : null }),
            onEmitRefresh: (items: unknown[]) => emit('refresh', items),
          });
      },
    }),
  };
});

vi.mock('../../category/components/category-tree.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'CategoryTree',
      props: ['archiveType', 'editable', 'selectedId', 'disabled'],
      emits: ['select', 'refresh'],
      setup(props, { emit, expose }) {
        const clearSelection = vi.fn(() => emit('select', { id: null, node: null, descendantIds: [] }));
        expose({ clearSelection, refresh: vi.fn() });
        return () =>
          createH('category-tree-stub', {
            archiveType: props.archiveType,
            editable: props.editable,
            selectedId: props.selectedId,
            onPickCategory: (id: Id | null) => emit('select', { id, node: null, descendantIds: [] }),
          });
      },
    }),
  };
});

vi.mock('../../account/list.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'AccountList',
      props: ['archiveType', 'archiveId', 'archiveVersion', 'extensionVersion'],
      emits: ['updated'],
      setup(props, { emit, expose }) {
        expose({ requestClose: async () => true, refresh: vi.fn() });
        return () =>
          createH('account-list-stub', {
            archiveType: props.archiveType,
            archiveId: props.archiveId,
            archiveVersion: props.archiveVersion,
            extensionVersion: props.extensionVersion,
            onTriggerUpdated: () => emit('updated'),
          });
      },
    }),
  };
});

vi.mock('../../archive/components/archive-log.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'ArchiveLog',
      props: ['archiveType', 'archiveId'],
      setup(props) {
        return () => createH('archive-log-stub', { archiveType: props.archiveType, archiveId: props.archiveId });
      },
    }),
  };
});

function createTestApp(rootComponent: Parameters<typeof renderer.createApp>[0]) {
  const app = renderer.createApp(rootComponent);
  const stubTags = [
    'a-card',
    'a-row',
    'a-col',
    'a-form-item',
    'a-form-item-rest',
    'a-input',
    'a-input-number',
    'a-textarea',
    'a-select',
    'a-tree-select',
    'a-radio-group',
    'a-radio-button',
    'a-switch',
    'a-space',
    'a-button',
    'a-alert',
    'a-spin',
    'a-tabs',
    'a-tab-pane',
    'a-tag',
    'a-empty',
    'a-result',
    'a-modal',
    'a-list',
    'a-list-item',
    'a-pagination',
    'router-link',
  ];
  stubTags.forEach((tag) => app.component(tag, container(tag)));
  app.component(
    'a-form',
    defineComponent({
      inheritAttrs: false,
      setup(_props, { slots, attrs, expose }) {
        expose({
          validate: async () => true,
          validateFields: async () => true,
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

const BASE_CONFIG: PartnerConfigurationVO = {
  autoCodeEnabled: true,
  allowDuplicateName: false,
  useIntl: false,
  certificateEnabled: false,
  importEnabled: true,
  translationImportEnabled: false,
  importColumns: PARTNER_FACTORY_IMPORT_COLUMN_DEFS.map((col) => col.field),
  importRequiredColumns: ['name', 'code'],
  translationColumns: [],
  translationRequiredColumns: [],
};

const SAMPLE_FACTORY: PartnerFactoryVO = {
  id: '1933058779095905001',
  version: 2,
  extensionVersion: 3,
  codeWritable: true,
  nameWritable: true,
  code: 'PF2612230001',
  name: '顺德制衣厂',
  shortName: '顺德制衣',
  status: PARTNER_FACTORY_STATUS_ENUM.ENABLED.value,
  typeIds: ['2933058779095906001'],
  typeNames: ['车缝加工'],
  categoryIds: ['3933058779095907001'],
  categoryNames: ['华南加工厂'],
  handoverPoint: PARTNER_FACTORY_HANDOVER_POINT_ENUM.CUTTING.value,
  email: 'factory@example.com',
  contactName: '陈厂长',
  contactPhone: '13800138000',
  address: '佛山市顺德区工业大道 88 号',
  produceEfficiency: '1.25',
  taxRate: '13.0000',
  invoiceTax: '13.0000',
  workLineQty: 8,
  scheduleCount: null,
  apsIdx: 0,
  isAutoAps: 0,
  sendRefuse: 0,
  returnRefuse: 0,
  isGroupSchedule: null,
  isFactorySchedule: null,
  extendStr1: '原备用1',
};

interface FactoryListExposed {
  queryPage: () => Promise<void>;
  handleSearch: () => Promise<void>;
  handleReset: () => Promise<void>;
  handlePageChange: (page: number, pageSize: number) => Promise<void>;
  handleCreate: () => Promise<void>;
  handleGenCustomer: () => void;
  handleSwitchLeftPanel: (nextMode?: 'type' | 'category') => Promise<void>;
  handleExportCurrentPage: () => Promise<void>;
  leftPanelMode: 'type' | 'category';
  selectedTypeId: Id | null;
  selectedCategoryId: Id | null;
}

interface FactoryFormExposed {
  open: boolean;
  saving: boolean;
  draft: Record<string, unknown>;
  showCreate: (seedTypeId?: Id | null) => Promise<void>;
  showDetail: (id: Id, detailOnly?: boolean, initial?: PartnerFactoryVO) => Promise<void>;
  handleSave: () => Promise<boolean>;
  requestClose: () => Promise<boolean>;
  close: () => void;
}

function ok<T>(data: T): ResponseModel<T> {
  return { code: 0, ok: true, dataType: 1, msg: 'ok', data };
}

function grantAllFactoryPermissions() {
  permState.permissionsReady = true;
  permState.permissions = new Set([
    'partner:factory:query',
    'partner:factory:detail',
    'partner:factory:create',
    'partner:factory:update',
    'partner:factory:rename',
    'partner:factory:enable',
    'partner:factory:disable',
    'partner:factory:extension',
    'partner:factory:move',
    'partner:factory:genCustomer',
    'partner:factory:import',
    'partner:factory:export',
    'customer:archive:query',
    'process:outsource:query',
    'aps:node:query',
    'partner:factory:lineQuery',
    'partner:factory:accountQuery',
    'partner:factory:lineCreate',
    'partner:factory:lineUpdate',
    'partner:factory:lineDelete',
    'partner:factory:logQuery',
    'partner:factory:settings',
    'partner:factory:manual',
    'partner:factoryType:query',
    'partner:factoryCategory:query',
  ]);
  permState.hiddenFields.clear();
  permState.readonlyFields.clear();
}

describe('T5 加工厂档案与生产线前端单元测试', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    panelCloseState.allowClose = true;
    advanceSession();
    grantAllFactoryPermissions();
    queryConfigurationMock.mockResolvedValue(ok(BASE_CONFIG));
    queryPageMock.mockResolvedValue(
      ok<PageResultModel<PartnerFactoryVO>>({
        pageNum: 1,
        pageSize: 10,
        total: 1,
        pages: 1,
        list: [SAMPLE_FACTORY],
      })
    );
    queryDetailMock.mockResolvedValue(ok(SAMPLE_FACTORY));
    categoryQueryTypesMock.mockResolvedValue(ok([{ id: '2933058779095906001', name: '车缝加工', sortOrder: 1 }]));
    categoryQueryTreeMock.mockResolvedValue(
      ok([
        { id: '3933058779095907001', version: 0, parentId: null, code: 'FC01', name: '华南加工厂' },
        { id: '3933058779095907002', version: 0, parentId: '3933058779095907001', code: 'FC0101', name: '广东制衣厂' },
      ])
    );
    roleQueryAllMock.mockResolvedValue(ok([{ id: '7001', roleName: '工厂跟单员' }]));
    queryLinesMock.mockResolvedValue(ok<PartnerFactoryLineVO[]>([]));
    createLinesMock.mockResolvedValue(ok(undefined));
    deleteLinesMock.mockResolvedValue(ok(undefined));
    // 普通保存留在原档，回读接口返回同一主键和服务端新版本。独立打开仍使用各用例自己的详情。
    updateMock.mockImplementation(async (payload: Partial<PartnerFactoryVO>) => {
      const detail = (await queryDetailMock.mock.results.at(-1)?.value)?.data ?? SAMPLE_FACTORY;
      queryDetailMock.mockResolvedValueOnce(ok({
        ...detail, ...payload, version: detail.version + 2, extensionVersion: detail.extensionVersion + 3,
      }));
      return ok(undefined);
    });
    genCustomerMock.mockResolvedValue(ok(undefined));
    exportCurrentPageMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    unbindTabSession();
  });

  it('26 列导入模板顺序与字段严格一致且不含分类列', async () => {
    const root = node('root');
    const app = createTestApp({ render: () => h(ArchiveImport) });
    app.mount(root);
    await settle();

    const importNode = findNode(root, (item) => item.type === 'excel-import');
    expect(importNode).toBeTruthy();
    const cols = (importNode?.props.columns ?? []) as Array<{ field: string; title: string }>;
    expect(cols).toHaveLength(26);
    expect(cols.map((col) => col.title)).toEqual([
      '名称',
      '编码',
      '简称',
      '交接点',
      '类型',
      '开户银行',
      '银行账号',
      '开户银行2',
      '银行账号2',
      '收款人',
      '联系电话',
      '联系地址',
      '联系人',
      '税号',
      '付款方式',
      '税率',
      '票点',
      '发票类型',
      '备用字段1',
      '备用字段3',
      '付款公司',
      '汇率',
      '接单公司',
      '币种',
      '国家地区',
      '合同条款',
    ]);
    expect(cols.some((col) => col.title.includes('分类'))).toBe(false);
    app.unmount();
  });

  it('混选原类型与新类型工厂，移动后沿用未变化行的版本，移出筛选时锁定旧按钮', async () => {
    const unchanged = { ...SAMPLE_FACTORY, id: '1933058779095905002', version: 4, extensionVersion: 8, typeIds: ['82'] };
    queryPageMock.mockResolvedValueOnce(ok({ list: [SAMPLE_FACTORY, unchanged], total: 2 }));
    const root = node('root');
    const app = createTestApp(FactoryList);
    app.mount(root);
    await settle();
    const selection = findNode(root, (n) => n.type === 'record-table')!.props.rowSelection as { onChange: (keys: Id[]) => void };
    selection.onChange([SAMPLE_FACTORY.id, unchanged.id]);
    await settle();
    const launch = findNode(root, (n) => n.type === 'a-button' && content(n).trim() === '移动加工类型')!;
    (launch.props.onClick as () => void)();
    await settle();
    const modal = () => findNode(root, (n) => n.type === 'a-modal' && n.props.title === '移动加工类型')!;
    const setType = (key: string) => (findNode(modal(), (n) => n.type === 'a-select')!.props['onUpdate:value'] as (key: string) => void)(key);
    const save = () => findNode(modal(), (n) => n.type === 'a-button' && content(n).trim() === '保存')!;
    const latest = { ...SAMPLE_FACTORY, version: 7, extensionVersion: 11, typeIds: ['82'] };
    queryPageMock.mockResolvedValueOnce(ok({ list: [latest, unchanged], total: 2 }));
    setType('82');
    await settle();
    await (save().props.onClick as () => Promise<void>)();
    await settle();
    expect(modal().props.open).toBe(true);
    expect(save().props.disabled).toBe(true);
    setType('83');
    await settle();
    expect(save().props.disabled).toBe(false);
    queryPageMock.mockResolvedValueOnce(ok({ list: [], total: 0 }));
    await (save().props.onClick as () => Promise<void>)();
    await settle();
    expect(moveTypesMock).toHaveBeenLastCalledWith({
      targets: [
        { id: SAMPLE_FACTORY.id, version: 7, extensionVersion: 11 },
        { id: unchanged.id, version: 4, extensionVersion: 8 },
      ],
      typeId: '83',
    });
    expect(modal().props.open).toBe(true);
    expect(findNode(modal(), (n) => String(n.props.message ?? '').includes('已保存'))).toBeDefined();
    setType('84');
    await (save().props.onClick as () => Promise<void>)();
    expect(moveTypesMock).toHaveBeenCalledTimes(2);
    app.unmount();
  });

  it('加工厂批改备用字段时只允许同值行保留版本，变更行未推进时阻止重复提交', async () => {
    const same = { ...SAMPLE_FACTORY, id: '1933058779095905002', extendStr1: '现货' };
    queryPageMock.mockResolvedValueOnce(ok({ list: [SAMPLE_FACTORY, same], total: 2 }));
    const root = node('root');
    const app = createTestApp(FactoryList);
    app.mount(root);
    await settle();
    const selection = findNode(root, (n) => n.type === 'record-table')!.props.rowSelection as { onChange: (keys: Id[]) => void };
    selection.onChange([SAMPLE_FACTORY.id, same.id]);
    await settle();
    const launch = findNode(root, (n) => n.type === 'a-button' && content(n).trim() === '修改备用字段1')!;
    (launch.props.onClick as () => void)();
    await settle();
    const modal = () => findNode(root, (n) => n.type === 'a-modal' && n.props.title === '快捷修改备用字段1')!;
    const input = () => findNode(modal(), (n) => n.type === 'a-input')!.props['onUpdate:value'] as (key: string) => void;
    const save = () => findNode(modal(), (n) => n.type === 'a-button' && content(n).trim() === '保存')!;
    const latest = { ...SAMPLE_FACTORY, version: 7, extendStr1: '现货' };
    queryPageMock.mockResolvedValueOnce(ok({ list: [latest, same], total: 2 }));
    input()(' 现货 ');
    await settle();
    await (save().props.onClick as () => Promise<void>)();
    await settle();
    expect(modal().props.open).toBe(true);
    expect(save().props.disabled).toBe(true);
    input()('次日发');
    await settle();
    expect(save().props.disabled).toBe(false);
    queryPageMock.mockResolvedValueOnce(ok({ list: [{ ...latest, extendStr1: '次日发' }, { ...same, version: 4, extendStr1: '次日发' }], total: 2 }));
    await (save().props.onClick as () => Promise<void>)();
    await settle();
    expect(changeExtensionMock).toHaveBeenLastCalledWith({
      targets: [
        { id: SAMPLE_FACTORY.id, version: 7, extensionVersion: SAMPLE_FACTORY.extensionVersion },
        { id: same.id, version: same.version, extensionVersion: same.extensionVersion },
      ],
      extendStr1: '次日发',
    });
    expect(findNode(modal(), (n) => String(n.props.message ?? '').includes('已保存'))).toBeDefined();
    input()('预定');
    await (save().props.onClick as () => Promise<void>)();
    expect(changeExtensionMock).toHaveBeenCalledTimes(2);
    app.unmount();
  });

  it('列表页：未选加工类型阻断新建、选型带入、切树清空选择重查、当前页导出裁去无权列', async () => {
    // 隐藏 taxNumber 查看权，核验导出与 TableOperator 均不会暴露该列
    permState.hiddenFields.add('partnerFactory.taxNumber');

    let listExposed: FactoryListExposed | null = null;
    const setListExposed = (el: unknown) => {
      listExposed = el as FactoryListExposed | null;
    };
    const root = node('root');
    const app = createTestApp(
      defineComponent({
        setup() {
          return () => h(FactoryList, { ref: setListExposed });
        },
      })
    );
    app.mount(root);
    await settle();

    // 核对 TableOperator 使用 TABLE_ID_CONST.BUSINESS.PARTNER_FACTORY (30011)
    const tableOp = findNode(root, (item) => item.type === 'table-operator');
    expect(tableOp?.props.tableId).toBe(TABLE_ID_CONST.BUSINESS.PARTNER_FACTORY);
    expect(tableOp?.props.tableId).toBe(30011);

    // 1. 未选加工类型直接点新建：必须阻断并提示，不打开表单
    expect(listExposed).not.toBeNull();
    const listApi = listExposed!;
    await listApi.handleCreate();
    await settle();
    expect(messageWarningMock).toHaveBeenCalledTimes(1);
    expect(findNode(root, (item) => item.type === 'record-panel')).toBeUndefined();

    // 2. 在左侧选中加工类型后重查，点击新建自动带入该 typeId
    const typeStub = findNode(root, (item) => item.type === 'factory-type-stub');
    (typeStub?.props.onPickType as (id: Id | null) => void)('2933058779095906001');
    await settle();
    expect(queryPageMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        pageNum: 1,
        typeId: '2933058779095906001',
        categoryId: undefined,
      })
    );

    await listApi.handleCreate();
    await settle();
    expect(findNode(root, (item) => item.type === 'record-panel')).toBeTruthy();

    // 3. 左侧从“加工类型”切换到“加工厂分类”：清空原已选加工类型、渲染只读分类树并重查
    await listApi.handleSwitchLeftPanel('category');
    await settle();
    expect(listApi.selectedTypeId).toBeNull();
    const catStub = findNode(root, (item) => item.type === 'category-tree-stub');
    expect(catStub?.props.archiveType).toBe('factory');
    expect(catStub?.props.editable).toBe(false);
    expect(queryPageMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        pageNum: 1,
        typeId: undefined,
        categoryId: undefined,
      })
    );

    // 4. 当前页受控导出：提交 query、rowIds 与去除无权列 taxNumber 的 columnKeys
    await listApi.handleExportCurrentPage();
    await settle();
    expect(exportCurrentPageMock).toHaveBeenCalledTimes(1);
    const exportPayload = exportCurrentPageMock.mock.calls[0][0];
    expect(exportPayload.rowIds).toEqual(['1933058779095905001']);
    expect(exportPayload.columnKeys).toContain('code');
    expect(exportPayload.columnKeys).toContain('name');
    expect(exportPayload.columnKeys).not.toContain('taxNumber');

    app.unmount();
  });

  it.each([true, false])('加工厂详情复用当次权威原档，类型已加载 %s 时区分空表和未加载', async (loaded) => {
    const detail = { ...SAMPLE_FACTORY, archiveType: 2, admitted: false, codeWritable: false, nameWritable: true };
    let form: FactoryFormExposed | null = null;
    const root = node('root');
    const app = createTestApp(defineComponent({
      setup() {
        return () => h(FactoryForm, {
          configuration: BASE_CONFIG, factoryTypes: loaded ? [] : undefined,
          ref: (value: unknown) => { form = value as FactoryFormExposed | null; },
        });
      },
    }));
    app.mount(root);
    await settle();
    await form!.showDetail(detail.id, false, detail);
    await settle();
    expect(queryDetailMock).not.toHaveBeenCalled();
    expect(categoryQueryTypesMock).toHaveBeenCalledTimes(loaded ? 0 : 1);
    expect(findNode(root, (n) => n.type === 'a-input' && n.props.value === detail.code)?.props.disabled).toBe(true);
    expect(findNode(root, (n) => n.type === 'a-input' && n.props.value === detail.name)?.props.disabled).toBe(false);
    app.unmount();
  });

  it.each([[false, true], [false, false], [true, true]])('加工厂准入和客户绑定状态隐藏时，改码 %s 和改名 %s 分别复核', async (codeWritable, nameWritable) => {
    queryDetailMock.mockResolvedValue(ok({ ...SAMPLE_FACTORY, codeWritable, nameWritable, isGenCustomer: undefined, admitted: undefined }));
    let form: FactoryFormExposed | null = null;
    const root = node('root');
    const app = createTestApp(defineComponent({
      setup() {
        return () => h(FactoryForm, {
          configuration: BASE_CONFIG, factoryTypes: [],
          ref: (value: unknown) => { form = value as FactoryFormExposed | null; },
        });
      },
    }));
    app.mount(root);
    await settle();
    await form!.showDetail(SAMPLE_FACTORY.id);
    await settle();
    expect(findNode(root, (n) => n.type === 'a-input' && n.props.value === SAMPLE_FACTORY.code)?.props.disabled).toBe(!codeWritable);
    expect(findNode(root, (n) => n.type === 'a-input' && n.props.value === SAMPLE_FACTORY.name)?.props.disabled).toBe(!nameWritable);
    expect(findNode(root, (n) => n.type === 'a-button' && content(n).trim() === '保存')?.props.disabled).toBe(true);
    expect(content(root)).not.toContain('修改关联客户编码需要');
    app.unmount();
  });

  it('详情表单：无改名权禁用名称与简称、无修改权红字提示、保留历史交接点与存量 NULL 排产开关', async () => {
    permState.permissions.delete('partner:factory:rename');
    permState.readonlyFields.add('partnerFactory.address');

    let formExposed: FactoryFormExposed | null = null;
    const setFormExposed = (el: unknown) => {
      formExposed = el as FactoryFormExposed | null;
    };
    const root = node('root');
    const app = createTestApp(
      defineComponent({
        setup() {
          return () =>
            h(FactoryForm, {
              configuration: BASE_CONFIG,
              factoryTypes: [{ id: '2933058779095906001', name: '车缝加工', sortOrder: 1 }],
              ref: setFormExposed,
            });
        },
      })
    );
    app.mount(root);
    await settle();

    expect(formExposed).not.toBeNull();
    await formExposed!.showDetail('1933058779095905001');
    await settle();

    // 实测多层分类树：buildCategoryTree 按父子层级正确嵌套并按 formatCategoryLabel 格式化标题
    const treeSelect = findNode(root, (item) => item.type === 'a-tree-select');
    const treeData = (treeSelect?.props['tree-data'] ?? treeSelect?.props.treeData ?? []) as Array<{
      id: Id;
      title: string;
      children?: Array<{ id: Id; title: string }>;
    }>;
    expect(treeData).toHaveLength(1);
    expect(treeData[0].id).toBe('3933058779095907001');
    expect(treeData[0].title).toBe('华南加工厂【FC01】');
    expect(treeData[0].children).toHaveLength(1);
    expect(treeData[0].children?.[0].id).toBe('3933058779095907002');
    expect(treeData[0].children?.[0].title).toBe('广东制衣厂【FC0101】');

    // 验证页面出现无改名权限与无修改权限红字提示
    const tips = findNodes(root, (item) => item.props.class === 'field-readonly-tip');
    const tipTexts = tips.map((item) => content(item));
    expect(tipTexts.some((txt) => txt.includes('【无改名权限】'))).toBe(true);
    expect(tipTexts.some((txt) => txt.includes('【无修改权限】'))).toBe(true);

    // 核对收款账户与操作日志子组件固定传入 archiveType="factory" 及正确 archiveId
    const accountStub = findNode(root, (item) => item.type === 'account-list-stub');
    expect(accountStub?.props.archiveType).toBe('factory');
    expect(accountStub?.props.archiveId).toBe('1933058779095905001');

    const logStub = findNode(root, (item) => item.type === 'archive-log-stub');
    expect(logStub?.props.archiveType).toBe('factory');
    expect(logStub?.props.archiveId).toBe('1933058779095905001');

    app.unmount();
  });

  it('加工厂往来浏览改合同，原币种复选保留手工汇率，保存只交合同差异', async () => {
    permState.permissions.add('basic:covenant:query');
    permState.permissions.add('basic:currency:query');
    const origin = { ...SAMPLE_FACTORY, covenantId: '310', currencyId: '312', exchangeRate: '1.0000000001' };
    queryDetailMock.mockResolvedValueOnce(ok(origin));
    const root = node('root');
    let form!: FactoryFormExposed;
    const app = createTestApp(defineComponent({
      setup: () => () => h(FactoryForm, {
        configuration: BASE_CONFIG, factoryTypes: [{ id: SAMPLE_FACTORY.typeIds![0], name: '演练加工', sortOrder: 1 }],
        ref: (el: unknown) => { form = el as FactoryFormExposed; },
      }),
    }));
    app.mount(root);
    await form.showDetail(origin.id);
    await settle();
    const choose = async (label: string, id: Id) => {
      all(root).find(item => item.props['aria-label'] === '浏览' + label)!.props.onClick({ stopPropagation: vi.fn() });
      await settle();
      const picker = all(root).find(item => item.type === 'basic-browser')!;
      expect(picker.props.request.owner).toBe('partnerFactory');
      picker.props.onChoose({ id, label: '演练' + label });
      await settle();
    };
    await choose('币种', origin.currencyId);
    expect(form.draft.exchangeRate).toBe(origin.exchangeRate);
    await choose('合同条款', '9100000000000000003');
    expect(form.draft.covenantId).toBe('9100000000000000003');
    expect(updateMock).not.toHaveBeenCalled();
    await form.handleSave();
    expect(updateMock.mock.calls[0][0]).toEqual({ id: origin.id, version: origin.version, extensionVersion: origin.extensionVersion,
      covenantId: '9100000000000000003' });
    app.unmount();
  });

  it('加工厂不显示整组无权的图片备注、账户、生产线和操作日志', async () => {
    permState.hiddenFields.add('partnerFactory.code');
    permState.hiddenFields.add('partnerFactory.name');
    for (const field of ['imageFileId1', 'imageFileId2', 'imageFileId3', 'extendStr1', 'extendStr2', 'extendStr3', 'remark']) {
      permState.hiddenFields.add('partnerFactory.' + field);
    }
    for (const action of ['accountQuery', 'lineQuery', 'logQuery']) permState.permissions.delete('partner:factory:' + action);
    let form: FactoryFormExposed | null = null;
    const root = node('root');
    const app = createTestApp(defineComponent({
      setup() {
        return () => h(FactoryForm, { configuration: BASE_CONFIG, factoryTypes: [],
          ref: (value: unknown) => { form = value as FactoryFormExposed | null; } });
      },
    }));
    app.mount(root);
    await settle();
    await form!.showDetail('1933058779095905001');
    await settle();
    expect(content(root)).toContain('基本资料');
    expect(findNode(root, (item) => item.type === 'record-panel')?.props.title).toBe('编辑加工厂档案');
    expect(findNode(root, (item) => item.type === 'a-tabs')?.props.class).toContain('partner-basic-tab');
    expect(content(root)).not.toContain('基本图片与备注');
    expect(findNode(root, (item) => item.type === 'account-list-stub' || item.type === 'archive-log-stub')).toBeUndefined();
    expect(findNode(root, (item) => item.props.tab === '生产线')).toBeUndefined();
    app.unmount();
  });

  it.each([
    ['pcRoleIds', '', false],
    ['pcRoleIds', 'system:role:query', true],
    ['covenantId', '', false],
    ['orderCompanyIds', '', false],
    ['otherContactPhone', '', false],
    ['remark', '', true],
  ] as const)('仅可修改 %s，来源授权为 %s 时标题和保存按实际控件可用性判断', async (field, grant, editable) => {
    if (grant) permState.permissions.add(grant);
    const restricted = vi.spyOn(permState.readonlyFields, 'has').mockImplementation((key) => key !== 'partnerFactory.' + field);
    let form: FactoryFormExposed | null = null;
    const root = node('root');
    const app = createTestApp({
      render: () => h(FactoryForm, { configuration: BASE_CONFIG, factoryTypes: [],
        ref: (value: unknown) => { form = value as FactoryFormExposed | null; } }),
    });
    app.mount(root);
    try {
      queryDetailMock.mockResolvedValueOnce(ok({ ...SAMPLE_FACTORY, otherContacts: [] }));
      await form!.showDetail(SAMPLE_FACTORY.id);
      await settle();
      const title = editable ? '编辑加工厂档案' : '加工厂档案详情';
      expect(findNode(root, (item) => item.type === 'record-panel')?.props.title).toBe(`${title} · ${SAMPLE_FACTORY.name}`);
      expect(!!findNode(root, (item) => item.type === 'a-button' && content(item).trim() === '保存')).toBe(editable);
    } finally {
      app.unmount();
      restricted.mockRestore();
    }
  });

  it('生产线新增定位时清空旧勾选，未选中的修改和草稿不会因删除或取消刷新而丢失', async () => {
    queryLinesMock.mockResolvedValue(ok([
      { id: '71', version: 1, factoryPremises: '厂区甲', groupName: '一组' },
      { id: '72', version: 2, factoryPremises: '厂区乙', groupName: '二组' },
    ]));
    const root = node('root');
    const app = createTestApp({
      render: () => h(FactoryLines, { archiveId: SAMPLE_FACTORY.id, archiveVersion: 2, extensionVersion: 3 }),
    });
    app.mount(root);
    await settle();
    const table = () => findNode(root, n => n.type === 'record-table')!.props;
    const button = (label: string) => findNode(root, n => n.type === 'a-button' && content(n).trim() === label)!.props;
    table().rowSelection.onChange(['72']);
    button('新增行').onClick();
    await settle();
    expect(table().reset).toHaveBeenCalledTimes(1);
    expect(table().rowSelection.selectedRowKeys).toEqual([]);
    const draft = table().dataSource[2];
    expect(table().focusRow).toHaveBeenCalledExactlyOnceWith(draft._rowKey, 'factoryPremises', true);
    expect(table().customRow(draft)['aria-current']).toBe(true);
    table().rowSelection.onChange(['72']);
    await settle();
    await button('删除').onClick();
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('先保存或放弃'));
    table().rowSelection.onChange([draft._rowKey]);
    await settle();
    await button('删除').onClick();
    await settle();
    expect(table().dataSource).toHaveLength(2);
    table().dataSource[0].groupName = '手改组别';
    table().rowSelection.onChange(['72']);
    await settle();
    await button('删除').onClick();
    expect(messageWarningMock).toHaveBeenCalledTimes(2);
    expect(modalConfirmMock).not.toHaveBeenCalled();
    const refresh = findNode(root, n => n.type === 'table-operator')!.props.refresh();
    modalConfirmMock.mock.calls[0][0].onCancel();
    await refresh;
    await settle();
    expect(table().dataSource[0].groupName).toBe('手改组别');
    expect(queryLinesMock).toHaveBeenCalledTimes(1);
    expect(deleteLinesMock).not.toHaveBeenCalled();
    app.unmount();
  });

  it('生产线页签：使用 TABLE_ID 30012、按两位小数字符串契约加载并独立维护不改基本信息线数', async () => {
    const sampleLines: PartnerFactoryLineVO[] = [
      {
        id: '4933058779095908001',
        factoryId: '1933058779095905001',
        version: 1,
        sortOrder: 1,
        factoryPremises: '一厂区',
        groupName: '车缝一组',
        peopleQty: 28,
        defaultWorkingHours: '10.50',
        defaultDays: '26.00',
        defaultAttendanceRate: '95.50',
        averageEfficiency: '82.25',
        remark: '主力线',
      },
    ];
    queryLinesMock.mockResolvedValue(ok(sampleLines));

    const root = node('root');
    const app = createTestApp({
      render: () =>
        h(FactoryLines, {
          archiveId: '1933058779095905001',
          archiveVersion: 2,
          extensionVersion: 3,
        }),
    });
    app.mount(root);
    await settle();

    expect(queryLinesMock).toHaveBeenCalledWith('1933058779095905001');
    const tableOp = findNode(root, (item) => item.type === 'table-operator');
    expect(tableOp?.props.tableId).toBe(TABLE_ID_CONST.BUSINESS.PARTNER_FACTORY_LINE);
    expect(tableOp?.props.tableId).toBe(30012);

    const recordTable = findNode(root, (item) => item.type === 'record-table');
    const rows = (recordTable?.props.dataSource ?? []) as PartnerFactoryLineVO[];
    expect(rows).toHaveLength(1);
    expect(rows[0].defaultWorkingHours).toBe('10.50');
    expect(rows[0].averageEfficiency).toBe('82.25');

    app.unmount();
  });

  it('审核回归：AccountList 监听 updated、无角色管理权不调 roleApi、导入缺项局部编辑可保存', async () => {
    // 场景 A：无角色管理操作权（system:role:* / system:user:add/update）时绝不请求 roleApi.queryAll()
    const importedFactory: PartnerFactoryVO = {
      ...SAMPLE_FACTORY,
      shortName: null,
      email: null,
      contactName: null,
      contactPhone: null,
      address: null,
      pcRoleIds: ['7001'],
      pcRoleNames: ['工厂跟单员'],
      extendStr1: '旧备用1',
    };
    queryDetailMock.mockResolvedValue(ok(importedFactory));
    const reloadSpy = vi.fn();

    let formExposed: FactoryFormExposed | null = null;
    const setFormExposed = (el: unknown) => {
      formExposed = el as FactoryFormExposed | null;
    };
    const root = node('root');
    const app = createTestApp(
      defineComponent({
        setup() {
          return () =>
            h(FactoryForm, {
              configuration: BASE_CONFIG,
              factoryTypes: [{ id: '2933058779095906001', name: '车缝加工', sortOrder: 1 }],
              onReloadList: reloadSpy,
              ref: setFormExposed,
            });
        },
      })
    );
    app.mount(root);
    await settle();

    await formExposed!.showDetail('1933058779095905001');
    await settle();

    // 1. 无角色管理权绝不请求 roleApi.queryAll()，且页面直接展示 pcRoleNames
    expect(roleQueryAllMock).not.toHaveBeenCalled();
    const pcRoleInputs = findNodes(root, (item) => item.type === 'a-input' && item.props.value === '工厂跟单员');
    expect(pcRoleInputs.length).toBeGreaterThan(0);

    // 2. AccountList 传入完整 extensionVersion 且触发 updated 事件时联动 handleChildReload
    const accountStub = findNode(root, (item) => item.type === 'account-list-stub');
    expect(accountStub?.props.archiveVersion).toBe(2);
    expect(accountStub?.props.extensionVersion).toBe(3);
    queryDetailMock.mockClear();
    (accountStub?.props.onTriggerUpdated as () => void)();
    await settle();
    expect(reloadSpy).toHaveBeenCalledTimes(1);
    expect(queryDetailMock).toHaveBeenCalledWith('1933058779095905001');

    // 3. 编辑导入缺项加工厂：5 项原空标星字段规则不强制 required，仅改 extendStr1 可局部保存
    const formItems = findNodes(root, (item) => item.type === 'a-form-item');
    for (const fieldName of ['shortName', 'email', 'contactName', 'contactPhone', 'address']) {
      const itemNode = formItems.find((item) => item.props.name === fieldName);
      const rules = (itemNode?.props.rules ?? []) as Array<{ required?: boolean }>;
      expect(rules.some((rule) => rule.required === true)).toBe(false);
    }
    formExposed!.draft.extendStr1 = '局部编辑新备用1';
    const saved = await formExposed!.handleSave();
    await settle();
    expect(saved).toBe(true);
    expect(updateMock).toHaveBeenCalledWith({
      id: '1933058779095905001',
      version: 2,
      extensionVersion: 3,
      extendStr1: '局部编辑新备用1',
    });

    // 4. 授予 system:role:query 角色管理权后，编辑态应正常加载角色列表
    permState.permissions.add('system:role:query');
    await formExposed!.showDetail('1933058779095905001', false);
    await settle();
    expect(roleQueryAllMock).toHaveBeenCalledTimes(1);

    app.unmount();
  });

  it('审核回归：列表页在编辑面板未确认关闭时（requestClose=false）阻断切树、查询、重置与翻页', async () => {
    let listExposed: FactoryListExposed | null = null;
    const setListExposed = (el: unknown) => {
      listExposed = el as FactoryListExposed | null;
    };
    const root = node('root');
    const app = createTestApp(
      defineComponent({
        setup() {
          return () => h(FactoryList, { ref: setListExposed });
        },
      })
    );
    app.mount(root);
    await settle();

    // 先选加工类型并打开新建面板
    const listApi = listExposed!;
    const typeStub = findNode(root, (item) => item.type === 'factory-type-stub');
    (typeStub?.props.onPickType as (id: Id | null) => void)('2933058779095906001');
    await settle();
    await listApi.handleCreate();
    await settle();
    expect(findNode(root, (item) => item.type === 'record-panel')).toBeTruthy();

    // 模拟用户取消放弃草稿（requestClose 返回 false）
    panelCloseState.allowClose = false;
    queryPageMock.mockClear();

    await listApi.handleSearch();
    await listApi.handleReset();
    await listApi.handlePageChange(2, 20);
    await listApi.handleSwitchLeftPanel('category');
    await settle();

    // 全部操作均被拦截：未重查列表，且保留原加工类型树与原选中类型 ID
    expect(queryPageMock).not.toHaveBeenCalled();
    expect(listApi.leftPanelMode).toBe('type');
    expect(listApi.selectedTypeId).toBe('2933058779095906001');
    expect(findNode(root, (item) => item.type === 'record-panel')).toBeTruthy();

    app.unmount();
  });

  it('只读详情态 7 项标星字段规则均为空不误显红星，生产线表头按写权渲染红星且不污染列名', async () => {
    const requiredFields = ['code', 'name', 'shortName', 'email', 'contactName', 'contactPhone', 'address'];

    // 1. 纯只读详情态（detailOnly=true）：7 项规则全为空数组
    let formExposed: FactoryFormExposed | null = null;
    const setFormExposed = (el: unknown) => {
      formExposed = el as FactoryFormExposed | null;
    };
    const readonlyRoot = node('root');
    const readonlyApp = createTestApp(
      defineComponent({
        setup() {
          return () =>
            h(FactoryForm, {
              configuration: BASE_CONFIG,
              factoryTypes: [{ id: '2933058779095906001', name: '车缝加工', sortOrder: 1 }],
              ref: setFormExposed,
            });
        },
      })
    );
    readonlyApp.mount(readonlyRoot);
    await settle();

    await formExposed!.showDetail('1933058779095905001', true);
    await settle();
    const readonlyItems = findNodes(readonlyRoot, (item) => item.type === 'a-form-item');
    const shortNamePlaceholder = (root: TestNode) => {
      const item = findNode(root, (n) => n.type === 'a-form-item' && n.props.name === 'shortName');
      return findNode(item!, (n) => n.type === 'a-input')?.props.placeholder;
    };
    expect(shortNamePlaceholder(readonlyRoot)).toBe('—');
    expect(findNode(readonlyRoot, (item) => item.type === 'record-panel')?.props.title).toBe(`加工厂档案详情 · ${SAMPLE_FACTORY.name}`);
    for (const fieldName of requiredFields) {
      const itemNode = readonlyItems.find((item) => item.props.name === fieldName);
      expect(itemNode?.props.rules).toEqual([]);
    }

    // 对比可编辑详情态（原值均非空）：7 项规则均含 required: true
    await formExposed!.showDetail('1933058779095905001', false);
    await settle();
    const editableItems = findNodes(readonlyRoot, (item) => item.type === 'a-form-item');
    expect(shortNamePlaceholder(readonlyRoot)).toBe('请输入加工厂简称');
    expect(findNode(readonlyRoot, (item) => item.type === 'record-panel')?.props.title).toBe(`编辑加工厂档案 · ${SAMPLE_FACTORY.name}`);
    for (const fieldName of requiredFields) {
      const itemNode = editableItems.find((item) => item.props.name === fieldName);
      const rules = (itemNode?.props.rules ?? []) as Array<{ required?: boolean }>;
      expect(rules.some((r) => r.required === true)).toBe(true);
    }
    readonlyApp.unmount();

    // 2. 无 partner:factory:update 权限进入详情：同样视作只读态，7 项规则均为空数组
    permState.permissions.delete('partner:factory:update');
    let noUpdateExposed: FactoryFormExposed | null = null;
    const noUpdateRoot = node('root');
    const noUpdateApp = createTestApp(
      defineComponent({
        setup() {
          return () =>
            h(FactoryForm, {
              configuration: BASE_CONFIG,
              factoryTypes: [{ id: '2933058779095906001', name: '车缝加工', sortOrder: 1 }],
              ref: (el: unknown) => {
                noUpdateExposed = el as FactoryFormExposed | null;
              },
            });
        },
      })
    );
    noUpdateApp.mount(noUpdateRoot);
    await settle();
    queryDetailMock.mockResolvedValueOnce(ok({ ...SAMPLE_FACTORY, shortName: null }));
    await noUpdateExposed!.showDetail('1933058779095905001', false);
    await settle();
    expect(shortNamePlaceholder(noUpdateRoot)).toBe('—');
    const noUpdateItems = findNodes(noUpdateRoot, (item) => item.type === 'a-form-item');
    for (const fieldName of requiredFields) {
      const itemNode = noUpdateItems.find((item) => item.props.name === fieldName);
      expect(itemNode?.props.rules).toEqual([]);
    }
    noUpdateApp.unmount();

    // 3. 生产线页签：有写权时仅 factoryPremises / groupName 表头渲染红星，非必填列标题完整，原始 column.title 不含 *
    grantAllFactoryPermissions();
    const linesRoot = node('root');
    const linesApp = createTestApp({
      render: () =>
        h(FactoryLines, {
          archiveId: '1933058779095905001',
          archiveVersion: 2,
          extensionVersion: 3,
        }),
    });
    linesApp.mount(linesRoot);
    await settle();

    const recordTable = findNode(linesRoot, (item) => item.type === 'record-table');
    const cols = (recordTable?.props.columns ?? []) as Array<{ dataIndex: string; title: string }>;
    expect(cols.every((col) => !col.title.includes('*'))).toBe(true);

    const headerCells = findNodes(linesRoot, (item) => item.type === 'record-header-cell');
    const findHeader = (field: string) => headerCells.find((cell) => cell.props.field === field);
    expect(findNodes(findHeader('factoryPremises')!, (n) => n.props.class === 'required-col-mark')).toHaveLength(1);
    expect(content(findHeader('factoryPremises')!)).toContain('厂区');
    expect(findNodes(findHeader('groupName')!, (n) => n.props.class === 'required-col-mark')).toHaveLength(1);
    expect(content(findHeader('groupName')!)).toContain('组别');
    expect(findNodes(findHeader('sortOrder')!, (n) => n.props.class === 'required-col-mark')).toHaveLength(0);
    expect(content(findHeader('sortOrder')!)).toContain('序号');
    expect(findNodes(findHeader('remark')!, (n) => n.props.class === 'required-col-mark')).toHaveLength(0);
    expect(content(findHeader('remark')!)).toContain('备注');
    linesApp.unmount();

    // 4. 生产线无写入权或字段只读时：不渲染红星
    permState.permissions.delete('partner:factory:lineCreate');
    permState.permissions.delete('partner:factory:lineUpdate');
    const roLinesRoot = node('root');
    const roLinesApp = createTestApp({
      render: () =>
        h(FactoryLines, {
          archiveId: '1933058779095905001',
          archiveVersion: 2,
          extensionVersion: 3,
        }),
    });
    roLinesApp.mount(roLinesRoot);
    await settle();
    expect(findNodes(roLinesRoot, (n) => n.props.class === 'required-col-mark')).toHaveLength(0);
    roLinesApp.unmount();
  });

  it('已准入加工厂与旧档混选不允许基础启停，只选旧档时仍可操作', async () => {
    permState.permissions.add('srm:profile:query');
    permState.permissions.add('srm:profile:admit');
    const base = { ...SAMPLE_FACTORY, admitted: false };
    const admitted = { ...SAMPLE_FACTORY, id: '1933058779095905002', admitted: true };
    queryPageMock.mockResolvedValueOnce(ok({ pageNum: 1, pageSize: 10, total: 2, pages: 1, list: [base, admitted] }));
    const root = node('root');
    const app = createTestApp(FactoryList);
    app.mount(root);
    await settle();
    const button = (label: string) => findNode(root, (item) => item.type === 'a-button' && content(item).includes(label));
    const table = findNode(root, (item) => item.type === 'record-table');
    const selection = table?.props.rowSelection as { onChange: (keys: string[]) => void };
    expect(button('启用未准入档案')?.props.disabled).toBe(true);
    expect(button('停用未准入档案')?.props.disabled).toBe(true);
    selection.onChange([base.id, admitted.id]);
    await settle();
    expect(button('详情')?.props.disabled).toBe(true);
    expect(button('仅建档')).toBeDefined();
    expect(button('停用未准入档案')?.props.disabled).toBe(true);
    selection.onChange([base.id]);
    await settle();
    expect(button('详情')?.props.disabled).toBe(false);
    expect(button('停用未准入档案')?.props.disabled).toBe(false);
    app.unmount();
    permState.permissions.delete('partner:factory:disable');
    const limited = createTestApp(FactoryList);
    limited.mount(root);
    await settle();
    expect(button('停用未准入档案')).toBeUndefined();
    expect(button('启用未准入档案')).toBeDefined();
    limited.unmount();
  });

  it('B02 列表页：生成客户按钮与客户码名列受操作权与字段权限双重裁剪，批量调用 genCustomer', async () => {
    // 1. 具备完整权限时展示「生成客户」按钮及客户编码/名称列
    const mountedRoot = node('root');
    const mounted = createTestApp(FactoryList);
    const listInst = mounted.mount(mountedRoot) as unknown as FactoryListExposed;
    await settle();

    const genBtn = findNodes(mountedRoot, (item) => item.type === 'a-button').find((item) =>
      content(item).includes('生成客户')
    );
    expect(genBtn).toBeDefined();

    const tableOp = findNode(mountedRoot, (item) => item.type === 'table-operator');
    const colKeys = ((tableOp?.props.columns ?? []) as Array<{ dataIndex: string }>).map((c) => c.dataIndex);
    expect(colKeys).toContain('isGenCustomer');
    expect(colKeys).toContain('customerCode');
    expect(colKeys).toContain('customerName');

    // 勾选当前页行并点击批量生成客户，弹窗确认后携带两级版本号调用 genCustomer
    modalConfirmMock.mockImplementationOnce((opts: { onOk?: () => Promise<void> }) => opts.onOk?.());
    const tableNode = findNode(mountedRoot, (item) => item.type === 'record-table');
    const rowSelection = tableNode?.props.rowSelection as { onChange?: (keys: string[]) => void } | undefined;
    rowSelection?.onChange?.([SAMPLE_FACTORY.id]);
    await settle();

    listInst.handleGenCustomer();
    await settle();
    expect(genCustomerMock).toHaveBeenCalledTimes(1);
    expect(genCustomerMock).toHaveBeenCalledWith({
      targets: [
        {
          id: SAMPLE_FACTORY.id,
          version: SAMPLE_FACTORY.version,
          extensionVersion: SAMPLE_FACTORY.extensionVersion,
        },
      ],
    });
    mounted.unmount();

    // 2. 撤去 customer:archive:query 与 partner:factory:genCustomer 时，隐藏按钮与客户码名列
    permState.permissions.delete('customer:archive:query');
    permState.permissions.delete('partner:factory:genCustomer');
    const restrictedRoot = node('root');
    const restricted = createTestApp(FactoryList);
    restricted.mount(restrictedRoot);
    await settle();

    const hiddenGenBtn = findNodes(restrictedRoot, (item) => item.type === 'a-button').find((item) =>
      content(item).includes('生成客户')
    );
    expect(hiddenGenBtn).toBeUndefined();

    const restrictedTableOp = findNode(restrictedRoot, (item) => item.type === 'table-operator');
    const restrictedCols = ((restrictedTableOp?.props.columns ?? []) as Array<{ dataIndex: string }>).map((c) => c.dataIndex);
    expect(restrictedCols).not.toContain('customerCode');
    expect(restrictedCols).not.toContain('customerName');
    restricted.unmount();
  });

  it('B02 详情表单：是否生成客户开关按操作权与字段修改权控制，关联客户码名只读回显并随客户查询权裁剪', async () => {
    const boundFactory: PartnerFactoryVO = {
      ...SAMPLE_FACTORY,
      isGenCustomer: 1,
      customerId: '1933058779095909001',
      customerCode: 'CU2612230001',
      customerName: '华南外贸客户',
    };
    queryDetailMock.mockResolvedValue(ok(boundFactory));

    // 1. 有完整权限时展示只读关联客户码名，可切换开关并仅提交变更字段 isGenCustomer
    const fullRoot = node('root');
    const full = createTestApp(FactoryForm);
    const fullExposed = full.mount(fullRoot) as unknown as FactoryFormExposed;
    await fullExposed.showDetail(boundFactory.id);
    await settle();

    const labels = findNodes(fullRoot, (item) => item.type === 'a-form-item').map((item) => String(item.props.label ?? ''));
    expect(labels).toContain('是否生成客户');
    expect(labels).toContain('关联客户编码');
    expect(labels).toContain('关联客户名称');

    const switchNode = findNode(fullRoot, (item) => item.type === 'a-switch');
    expect(switchNode).toBeDefined();
    expect(switchNode?.props.checked).toBe(true);
    expect(switchNode?.props.disabled).toBe(false);
    const codeInput = () => findNode(fullRoot, (item) => item.type === 'a-input' && item.props.value === boundFactory.code);
    expect(codeInput()?.props.disabled).toBe(true);
    expect(content(fullRoot)).toContain('修改关联客户编码需要客户档案编辑权和编码修改权');

    // 切换取消生成客户并保存，仅提交定位版本与 isGenCustomer: 0
    fullExposed.draft.isGenCustomer = 0;
    await settle();
    expect(codeInput()?.props.disabled).toBe(false);
    await fullExposed.handleSave();
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock.mock.calls[0][0]).toEqual({
      id: boundFactory.id,
      version: boundFactory.version,
      extensionVersion: boundFactory.extensionVersion,
      isGenCustomer: 0,
    });
    full.unmount();

    // 2. 缺少 partner:factory:genCustomer 与 customer:archive:query 时：开关禁用并提示无生成客户权限，隐藏关联客户码名
    permState.permissions.delete('partner:factory:genCustomer');
    permState.permissions.delete('customer:archive:query');
    const limitedRoot = node('root');
    const limited = createTestApp(FactoryForm);
    const limitedExposed = limited.mount(limitedRoot) as unknown as FactoryFormExposed;
    await limitedExposed.showDetail(boundFactory.id);
    await settle();

    const limitedLabels = findNodes(limitedRoot, (item) => item.type === 'a-form-item').map((item) =>
      String(item.props.label ?? '')
    );
    expect(limitedLabels).toContain('是否生成客户');
    expect(limitedLabels).not.toContain('关联客户编码');
    expect(limitedLabels).not.toContain('关联客户名称');

    const disabledSwitch = findNode(limitedRoot, (item) => item.type === 'a-switch');
    expect(disabledSwitch?.props.disabled).toBe(true);
    expect(content(limitedRoot)).toContain('【无生成客户权限】');
    limited.unmount();
  });

  it('B06 列表页：外发工序筛选与列表列受三项跨模块权限共同门禁，无权彻底隐藏且列设置不可恢复', async () => {
    // 1. 具备 partnerFactory.processIds + process:outsource:query + processOutsource.name 时：渲染筛选项、列表列并支持筛选/重置/导出
    const fullRoot = node('root');
    const fullApp = createTestApp(FactoryList);
    const listInst = fullApp.mount(fullRoot) as unknown as FactoryListExposed;
    await settle();

    const outsourceSelect = findNode(fullRoot, (item) => item.type === 'common-select' && item.props.type === 'processOutsource');
    expect(outsourceSelect).toBeDefined();
    expect(outsourceSelect?.props.params).toEqual({ onlyEnabled: false });

    const tableOp = findNode(fullRoot, (item) => item.type === 'table-operator');
    const colKeys = ((tableOp?.props.columns ?? []) as Array<{ dataIndex: string }>).map((c) => c.dataIndex);
    expect(colKeys).toContain('processNames');

    // 选择外发工序筛选并查询、重置清空 processId
    queryPageMock.mockClear();
    (outsourceSelect?.props.onUpdateValue as (val: unknown) => void)('9001');
    await listInst.handleSearch();
    await settle();
    expect(queryPageMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        pageNum: 1,
        processId: '9001',
      })
    );

    await listInst.handleReset();
    await settle();
    expect(queryPageMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        pageNum: 1,
        processId: undefined,
      })
    );

    // 当前页导出包含 processNames 列
    exportCurrentPageMock.mockClear();
    await listInst.handleExportCurrentPage();
    await settle();
    expect(exportCurrentPageMock).toHaveBeenCalledTimes(1);
    expect(exportCurrentPageMock.mock.calls[0][0].columnKeys).toContain('processNames');
    fullApp.unmount();

    // 2. 分别缺少 process:outsource:query、partnerFactory.processIds、processOutsource.name 或 permissionsReady=false 时彻底隐藏
    const cases: Array<() => void> = [
      () => permState.permissions.delete('process:outsource:query'),
      () => permState.hiddenFields.add('partnerFactory.processIds'),
      () => permState.hiddenFields.add('processOutsource.name'),
      () => {
        permState.permissionsReady = false;
      },
    ];
    for (const restrict of cases) {
      grantAllFactoryPermissions();
      restrict();
      queryPageMock.mockClear();

      const restrictedRoot = node('root');
      const restrictedApp = createTestApp(FactoryList);
      restrictedApp.mount(restrictedRoot);
      await settle();

      expect(findNode(restrictedRoot, (item) => item.type === 'common-select' && item.props.type === 'processOutsource')).toBeUndefined();

      const rTableOp = findNode(restrictedRoot, (item) => item.type === 'table-operator');
      if (rTableOp) {
        const rCols = ((rTableOp.props.columns ?? []) as Array<{ dataIndex: string }>).map((c) => c.dataIndex);
        expect(rCols).not.toContain('processNames');
        // 模拟个人列设置尝试强行注入 processNames，仍须被过滤掉
        (rTableOp.props.onEmitColumns as (cols: unknown[]) => void)([
          { title: '编码', dataIndex: 'code', width: 150 },
          { title: '外发工序', dataIndex: 'processNames', width: 180 },
        ]);
        await settle();
        const afterCols = ((rTableOp.props.columns ?? []) as Array<{ dataIndex: string }>).map((c) => c.dataIndex);
        expect(afterCols).not.toContain('processNames');
      }
      expect(queryPageMock).toHaveBeenCalledWith(expect.objectContaining({ processId: undefined }));
      restrictedApp.unmount();
    }
  });

  it('B06 表单页：有序多选差异提交、未改动省略、主动清空 []、权限四态及跨模块无权隐藏拒绝提交', async () => {
    const factoryWithOutsource: PartnerFactoryVO = {
      ...SAMPLE_FACTORY,
      processIds: ['9001', '9002'],
      processNames: ['裁片印花', '特种水洗'],
    };
    queryDetailMock.mockResolvedValue(ok(factoryWithOutsource));
    createMock.mockResolvedValue(ok('1933058779095905999'));

    // 1. 完整权限：有序多选提交、未改动省略不提交、主动清空提交 []
    const fullRoot = node('root');
    const fullApp = createTestApp(FactoryForm);
    const fullForm = fullApp.mount(fullRoot) as unknown as FactoryFormExposed;
    await fullForm.showDetail(factoryWithOutsource.id);
    await settle();

    const selectNode = findNode(fullRoot, (item) => item.type === 'common-select' && item.props.type === 'processOutsource');
    expect(selectNode).toBeDefined();
    expect(selectNode?.props.multiple).toBe(true);
    expect(selectNode?.props.params).toEqual({ onlyEnabled: true });
    expect(selectNode?.props.value).toEqual(['9001', '9002']);

    // 1a. 仅修改其他字段，未改 processIds：提交载荷绝不含 processIds
    updateMock.mockClear();
    fullForm.draft.extendStr1 = '仅改备用字段';
    await settle();
    expect(await fullForm.handleSave()).toBe(true);
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock.mock.calls[0][0]).toEqual({
      id: factoryWithOutsource.id,
      version: factoryWithOutsource.version,
      extensionVersion: factoryWithOutsource.extensionVersion,
      extendStr1: '仅改备用字段',
    });
    expect('processIds' in updateMock.mock.calls[0][0]).toBe(false);

    // 1b. 调整选择顺序并新增项：按选择顺序提交 processIds
    await fullForm.showDetail(factoryWithOutsource.id);
    await settle();
    const selectNode2 = findNode(fullRoot, (item) => item.type === 'common-select' && item.props.type === 'processOutsource');
    updateMock.mockClear();
    (selectNode2?.props.onUpdateValue as (val: unknown) => void)(['9002', '9001', '9003']);
    await settle();
    expect(await fullForm.handleSave()).toBe(true);
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock.mock.calls[0][0]).toEqual({
      id: factoryWithOutsource.id,
      version: factoryWithOutsource.version,
      extensionVersion: factoryWithOutsource.extensionVersion,
      processIds: ['9002', '9001', '9003'],
    });

    // 1c. 主动清空全部外发工序：提交 processIds: []
    await fullForm.showDetail(factoryWithOutsource.id);
    await settle();
    const selectNode3 = findNode(fullRoot, (item) => item.type === 'common-select' && item.props.type === 'processOutsource');
    updateMock.mockClear();
    (selectNode3?.props.onUpdateValue as (val: unknown) => void)([]);
    await settle();
    expect(await fullForm.handleSave()).toBe(true);
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock.mock.calls[0][0]).toEqual({
      id: factoryWithOutsource.id,
      version: factoryWithOutsource.version,
      extensionVersion: factoryWithOutsource.extensionVersion,
      processIds: [],
    });
    fullApp.unmount();

    // 2. 仅有查看权无修改权（只读态）：不渲染 CommonSelect，只读展示已有外发工序名称与【无修改权限】，编辑其他字段不提交 processIds
    grantAllFactoryPermissions();
    permState.readonlyFields.add('partnerFactory.processIds');
    const roRoot = node('root');
    const roApp = createTestApp(FactoryForm);
    const roForm = roApp.mount(roRoot) as unknown as FactoryFormExposed;
    await roForm.showDetail(factoryWithOutsource.id);
    await settle();

    expect(findNode(roRoot, (item) => item.type === 'common-select' && item.props.type === 'processOutsource')).toBeUndefined();
    const roInput = findNode(roRoot, (item) => item.type === 'a-input' && item.props.value === '裁片印花、特种水洗');
    expect(roInput).toBeDefined();
    expect(roInput?.props.disabled === '' || roInput?.props.disabled === true).toBe(true);
    expect(content(roRoot)).toContain('【无修改权限】');

    updateMock.mockClear();
    roForm.draft.processIds = [];
    roForm.draft.extendStr1 = '只读态改其他字段';
    expect(await roForm.handleSave()).toBe(true);
    expect(updateMock.mock.calls[0][0]).toEqual({
      id: factoryWithOutsource.id,
      version: factoryWithOutsource.version,
      extensionVersion: factoryWithOutsource.extensionVersion,
      extendStr1: '只读态改其他字段',
    });
    roApp.unmount();

    // 3. 无 process:outsource:query 或无 partnerFactory.processIds 查看权或未加载：隐藏表单项、不渲染 CommonSelect 且绝不提交 processIds
    for (const scenario of ['noOutsourcePerm', 'noFieldView', 'notReady'] as const) {
      grantAllFactoryPermissions();
      if (scenario === 'noOutsourcePerm') permState.permissions.delete('process:outsource:query');
      if (scenario === 'noFieldView') permState.hiddenFields.add('partnerFactory.processIds');
      if (scenario === 'notReady') permState.permissionsReady = false;

      const hiddenRoot = node('root');
      const hiddenApp = createTestApp(FactoryForm);
      const hiddenForm = hiddenApp.mount(hiddenRoot) as unknown as FactoryFormExposed;
      await hiddenForm.showDetail(factoryWithOutsource.id);
      await settle();

      const labels = findNodes(hiddenRoot, (item) => item.type === 'a-form-item').map((item) => String(item.props.label ?? ''));
      expect(labels).not.toContain('外发工序');
      expect(findNode(hiddenRoot, (item) => item.type === 'common-select' && item.props.type === 'processOutsource')).toBeUndefined();

      if (scenario !== 'notReady') {
        updateMock.mockClear();
        hiddenForm.draft.processIds = [];
        hiddenForm.draft.extendStr1 = `场景-${scenario}`;
        expect(await hiddenForm.handleSave()).toBe(true);
        expect(updateMock.mock.calls[0][0]).toEqual({
          id: factoryWithOutsource.id,
          version: factoryWithOutsource.version,
          extensionVersion: factoryWithOutsource.extensionVersion,
          extendStr1: `场景-${scenario}`,
        });
        expect('processIds' in updateMock.mock.calls[0][0]).toBe(false);
      }
      hiddenApp.unmount();
    }
  });

  it('B06 表单页：历史已停用外发工序回显标识、编辑其他字段保留、新增启用项保序保留、支持主动移除与清空', async () => {
    const legacyFactory: PartnerFactoryVO = {
      ...SAMPLE_FACTORY,
      processIds: ['9001', '9002', '9003'],
      processNames: ['裁片印花', '老款绣花（已停用）', '特种水洗'],
    };
    queryDetailMock.mockResolvedValue(ok(legacyFactory));

    const root = node('root');
    const app = createTestApp(FactoryForm);
    const form = app.mount(root) as unknown as FactoryFormExposed;
    await form.showDetail(legacyFactory.id);
    await settle();

    // 1. 下拉仅加载启用项（禁止新选停用项），其已选值不含历史停用 ID，下方标签清晰标示停用项
    const selectNode = findNode(root, (item) => item.type === 'common-select' && item.props.type === 'processOutsource');
    expect(selectNode?.props.params).toEqual({ onlyEnabled: true });
    expect(selectNode?.props.value).toEqual(['9001', '9003']);

    const disabledTag = findNodes(root, (item) => item.type === 'a-tag').find((item) => content(item).includes('老款绣花（已停用）'));
    expect(disabledTag).toBeDefined();
    expect(disabledTag?.props.closable).toBe(true);

    // 2. 编辑其他字段未改动外发工序时，不误清、不提交 processIds
    updateMock.mockClear();
    form.draft.remark = '不改动外发工序';
    expect(await form.handleSave()).toBe(true);
    expect(updateMock.mock.calls[0][0]).toEqual({
      id: legacyFactory.id,
      version: legacyFactory.version,
      extensionVersion: legacyFactory.extensionVersion,
      remark: '不改动外发工序',
    });

    // 3. 新增启用项 '9004' 时，原历史停用项 '9002' 保留在原相对位置
    await form.showDetail(legacyFactory.id);
    await settle();
    const selectNode2 = findNode(root, (item) => item.type === 'common-select' && item.props.type === 'processOutsource');
    updateMock.mockClear();
    (selectNode2?.props.onUpdateValue as (val: unknown) => void)(['9001', '9003', '9004']);
    await settle();
    expect(await form.handleSave()).toBe(true);
    expect(updateMock.mock.calls[0][0]).toEqual({
      id: legacyFactory.id,
      version: legacyFactory.version,
      extensionVersion: legacyFactory.extensionVersion,
      processIds: ['9001', '9002', '9003', '9004'],
    });

    // 4. 主动移除历史停用项并清空启用项，提交 processIds: []
    await form.showDetail(legacyFactory.id);
    await settle();
    const selectNode3 = findNode(root, (item) => item.type === 'common-select' && item.props.type === 'processOutsource');
    const disabledTag3 = findNodes(root, (item) => item.type === 'a-tag').find((item) => content(item).includes('老款绣花（已停用）'));
    updateMock.mockClear();
    (disabledTag3?.props.onClose as () => void)();
    (selectNode3?.props.onUpdateValue as (val: unknown) => void)([]);
    await settle();
    expect(await form.handleSave()).toBe(true);
    expect(updateMock.mock.calls[0][0]).toEqual({
      id: legacyFactory.id,
      version: legacyFactory.version,
      extensionVersion: legacyFactory.extensionVersion,
      processIds: [],
    });

    app.unmount();
  });

  it('T3B 列表页：生产节点反查筛选、重置、三权门禁、列设置防恢复及当前页导出隔离', async () => {
    // 1. 完整权限：通过 CommonSelect(type="apsNode") 选择节点反查、重置清空 nodeId、列展示 nodeNames 但不污染当前页导出列
    const fullRoot = node('root');
    const fullApp = createTestApp(FactoryList);
    const listInst = fullApp.mount(fullRoot) as unknown as FactoryListExposed;
    await settle();

    const apsNodeSelect = findNode(fullRoot, (item) => item.type === 'common-select' && item.props.type === 'apsNode');
    expect(apsNodeSelect).toBeDefined();

    const tableOp = findNode(fullRoot, (item) => item.type === 'table-operator');
    const colKeys = ((tableOp?.props.columns ?? []) as Array<{ dataIndex: string }>).map((c) => c.dataIndex);
    expect(colKeys).toContain('nodeNames');

    queryPageMock.mockClear();
    (apsNodeSelect?.props.onUpdateValue as (val: unknown) => void)('5933058779095901001');
    await listInst.handleSearch();
    await settle();
    expect(queryPageMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        pageNum: 1,
        nodeId: '5933058779095901001',
      })
    );

    await listInst.handleReset();
    await settle();
    expect(queryPageMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        pageNum: 1,
        nodeId: undefined,
      })
    );

    exportCurrentPageMock.mockClear();
    await listInst.handleExportCurrentPage();
    await settle();
    expect(exportCurrentPageMock).toHaveBeenCalledTimes(1);
    expect(exportCurrentPageMock.mock.calls[0][0].columnKeys).not.toContain('nodeNames');
    fullApp.unmount();

    // 2. 分别缺少 aps:node:query、partnerFactory.nodeIds、apsNode.name 或 permissionsReady=false 时彻底隐藏且个人列设置无法恢复
    const cases: Array<() => void> = [
      () => permState.permissions.delete('aps:node:query'),
      () => permState.hiddenFields.add('partnerFactory.nodeIds'),
      () => permState.hiddenFields.add('apsNode.name'),
      () => {
        permState.permissionsReady = false;
      },
    ];
    for (const restrict of cases) {
      grantAllFactoryPermissions();
      restrict();
      queryPageMock.mockClear();

      const restrictedRoot = node('root');
      const restrictedApp = createTestApp(FactoryList);
      restrictedApp.mount(restrictedRoot);
      await settle();

      expect(findNode(restrictedRoot, (item) => item.type === 'common-select' && item.props.type === 'apsNode')).toBeUndefined();

      const rTableOp = findNode(restrictedRoot, (item) => item.type === 'table-operator');
      if (rTableOp) {
        const rCols = ((rTableOp.props.columns ?? []) as Array<{ dataIndex: string }>).map((c) => c.dataIndex);
        expect(rCols).not.toContain('nodeNames');
        (rTableOp.props.onEmitColumns as (cols: unknown[]) => void)([
          { title: '编码', dataIndex: 'code', width: 150 },
          { title: '生产节点', dataIndex: 'nodeNames', width: 180 },
        ]);
        await settle();
        const afterCols = ((rTableOp.props.columns ?? []) as Array<{ dataIndex: string }>).map((c) => c.dataIndex);
        expect(afterCols).not.toContain('nodeNames');
      }
      expect(queryPageMock).toHaveBeenCalledWith(expect.objectContaining({ nodeId: undefined }));
      restrictedApp.unmount();
    }
  });

  it('T3B 表单页：新建多选 nodeIds、编辑精准提交 addedNodeIds/removedNodeIds 差异与权限四态保护', async () => {
    const factoryWithNodes: PartnerFactoryVO = {
      ...SAMPLE_FACTORY,
      nodeIds: ['5001', '5002'],
      nodeNames: ['裁剪', '车缝'],
    };
    queryDetailMock.mockResolvedValue(ok(factoryWithNodes));
    createMock.mockResolvedValue(ok('1933058779095905998'));

    // 1. 新建加工厂多选生产节点：通过 CommonSelect(type="apsNode", multiple) 提交 nodeIds
    const createRoot = node('root');
    const createApp = createTestApp(FactoryForm);
    const createForm = createApp.mount(createRoot) as unknown as FactoryFormExposed;
    await createForm.showCreate('2933058779095906001');
    await settle();

    const createNodeSelect = findNode(createRoot, (item) => item.type === 'common-select' && item.props.type === 'apsNode');
    expect(createNodeSelect).toBeDefined();
    expect(createNodeSelect?.props.multiple).toBe(true);
    createForm.draft.name = '新建节点工厂';
    createForm.draft.shortName = '节点厂';
    createForm.draft.email = 'node@factory.com';
    createForm.draft.contactName = '李四';
    createForm.draft.contactPhone = '13900001111';
    createForm.draft.address = '广州市白云区';
    (createNodeSelect?.props.onUpdateValue as (val: unknown) => void)(['5001', '5002']);
    await settle();
    createMock.mockClear();
    queryDetailMock.mockResolvedValueOnce(ok({
      ...factoryWithNodes, id: '1933058779095905998', version: 6, extensionVersion: 8, code: 'PF-002', name: '新建节点工厂',
    }));
    expect(await createForm.handleSave()).toBe(true);
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        name: '新建节点工厂',
        nodeIds: ['5001', '5002'],
      })
    );
    expect(createForm.open).toBe(true);
    expect(createForm.draft.code).toBe('PF-002');
    createForm.draft.remark = '新建后再次编辑';
    expect(await createForm.handleSave()).toBe(true);
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({
      id: '1933058779095905998', version: 6, extensionVersion: 8, remark: '新建后再次编辑',
    }));
    createApp.unmount();

    // 2. 编辑加工厂：仅改其他字段或仅调换顺序不提交节点差异；增删变化仅提交 addedNodeIds / removedNodeIds（绝不传全量 nodeIds）
    const editRoot = node('root');
    const editApp = createTestApp(FactoryForm);
    const editForm = editApp.mount(editRoot) as unknown as FactoryFormExposed;
    await editForm.showDetail(factoryWithNodes.id);
    await settle();

    const editNodeSelect = findNode(editRoot, (item) => item.type === 'common-select' && item.props.type === 'apsNode');
    expect(editNodeSelect).toBeDefined();
    expect(editNodeSelect?.props.value).toEqual(['5001', '5002']);
    expect(editNodeSelect?.props.historicalLabels).toEqual({ '5001': '裁剪', '5002': '车缝' });

    // 2a. 仅调换节点顺序并改备注：集合无变化，不提交 addedNodeIds / removedNodeIds / nodeIds
    updateMock.mockClear();
    (editNodeSelect?.props.onUpdateValue as (val: unknown) => void)(['5002', '5001']);
    editForm.draft.remark = '仅改备注不改节点集合';
    await settle();
    expect(await editForm.handleSave()).toBe(true);
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock.mock.calls[0][0]).toEqual({
      id: factoryWithNodes.id,
      version: factoryWithNodes.version,
      extensionVersion: factoryWithNodes.extensionVersion,
      remark: '仅改备注不改节点集合',
    });
    expect('nodeIds' in updateMock.mock.calls[0][0]).toBe(false);
    expect('addedNodeIds' in updateMock.mock.calls[0][0]).toBe(false);
    expect('removedNodeIds' in updateMock.mock.calls[0][0]).toBe(false);

    // 2b. 移除 5001 并新增 5003：精准提交 addedNodeIds=['5003'], removedNodeIds=['5001']
    await editForm.showDetail(factoryWithNodes.id);
    await settle();
    const editNodeSelect2 = findNode(editRoot, (item) => item.type === 'common-select' && item.props.type === 'apsNode');
    updateMock.mockClear();
    (editNodeSelect2?.props.onUpdateValue as (val: unknown) => void)(['5002', '5003']);
    await settle();
    expect(await editForm.handleSave()).toBe(true);
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock.mock.calls[0][0]).toEqual({
      id: factoryWithNodes.id,
      version: factoryWithNodes.version,
      extensionVersion: factoryWithNodes.extensionVersion,
      addedNodeIds: ['5003'],
      removedNodeIds: ['5001'],
    });
    expect('nodeIds' in updateMock.mock.calls[0][0]).toBe(false);

    // 2c. 移除全部可见节点：仅提交 removedNodeIds=['5001', '5002']（保护跨部门不可见节点不被清空）
    await editForm.showDetail(factoryWithNodes.id);
    await settle();
    const editNodeSelect3 = findNode(editRoot, (item) => item.type === 'common-select' && item.props.type === 'apsNode');
    updateMock.mockClear();
    (editNodeSelect3?.props.onUpdateValue as (val: unknown) => void)([]);
    await settle();
    expect(await editForm.handleSave()).toBe(true);
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock.mock.calls[0][0]).toEqual({
      id: factoryWithNodes.id,
      version: factoryWithNodes.version,
      extensionVersion: factoryWithNodes.extensionVersion,
      removedNodeIds: ['5001', '5002'],
    });
    expect('addedNodeIds' in updateMock.mock.calls[0][0]).toBe(false);
    editApp.unmount();

    // 3. 只读态（仅有查看权无修改权）：不渲染 CommonSelect，只读展示名称与【无修改权限】，改其他字段不提交差异
    grantAllFactoryPermissions();
    permState.readonlyFields.add('partnerFactory.nodeIds');
    const roRoot = node('root');
    const roApp = createTestApp(FactoryForm);
    const roForm = roApp.mount(roRoot) as unknown as FactoryFormExposed;
    await roForm.showDetail(factoryWithNodes.id);
    await settle();

    expect(findNode(roRoot, (item) => item.type === 'common-select' && item.props.type === 'apsNode')).toBeUndefined();
    const roInput = findNode(roRoot, (item) => item.type === 'a-input' && item.props.value === '裁剪、车缝');
    expect(roInput).toBeDefined();
    expect(roInput?.props.disabled === '' || roInput?.props.disabled === true).toBe(true);
    expect(content(roRoot)).toContain('【无修改权限】');

    updateMock.mockClear();
    roForm.draft.nodeIds = [];
    roForm.draft.extendStr1 = '只读节点改其他字段';
    expect(await roForm.handleSave()).toBe(true);
    expect(updateMock.mock.calls[0][0]).toEqual({
      id: factoryWithNodes.id,
      version: factoryWithNodes.version,
      extensionVersion: factoryWithNodes.extensionVersion,
      extendStr1: '只读节点改其他字段',
    });
    roApp.unmount();

    // 4. 缺少 aps:node:query、partnerFactory.nodeIds 查看权、apsNode.name 查看权或未就绪：隐藏表单项且绝不提交节点差异
    for (const scenario of ['noNodePerm', 'noFieldView', 'noNodeNameView', 'notReady'] as const) {
      grantAllFactoryPermissions();
      if (scenario === 'noNodePerm') permState.permissions.delete('aps:node:query');
      if (scenario === 'noFieldView') permState.hiddenFields.add('partnerFactory.nodeIds');
      if (scenario === 'noNodeNameView') permState.hiddenFields.add('apsNode.name');
      if (scenario === 'notReady') permState.permissionsReady = false;

      const hiddenRoot = node('root');
      const hiddenApp = createTestApp(FactoryForm);
      const hiddenForm = hiddenApp.mount(hiddenRoot) as unknown as FactoryFormExposed;
      await hiddenForm.showDetail(factoryWithNodes.id);
      await settle();

      const labels = findNodes(hiddenRoot, (item) => item.type === 'a-form-item').map((item) => String(item.props.label ?? ''));
      expect(labels).not.toContain('生产节点');
      expect(findNode(hiddenRoot, (item) => item.type === 'common-select' && item.props.type === 'apsNode')).toBeUndefined();

      if (scenario !== 'notReady') {
        updateMock.mockClear();
        hiddenForm.draft.nodeIds = [];
        hiddenForm.draft.extendStr1 = `隐藏场景-${scenario}`;
        expect(await hiddenForm.handleSave()).toBe(true);
        expect(updateMock.mock.calls[0][0]).toEqual({
          id: factoryWithNodes.id,
          version: factoryWithNodes.version,
          extensionVersion: factoryWithNodes.extensionVersion,
          extendStr1: `隐藏场景-${scenario}`,
        });
        expect('addedNodeIds' in updateMock.mock.calls[0][0]).toBe(false);
        expect('removedNodeIds' in updateMock.mock.calls[0][0]).toBe(false);
      }
      hiddenApp.unmount();
    }
  });

  it.each([true, false])('加工厂独立保存子表后按原始值核对草稿，冲突场景 %s', async (conflict) => {
    const detail = { ...SAMPLE_FACTORY, remark: '打开时的备注' };
    const latest = { ...detail, version: 5, extensionVersion: 7, name: '新版名称', remark: conflict ? '另一人已修改' : detail.remark };
    queryDetailMock.mockResolvedValueOnce(ok(detail)).mockResolvedValueOnce(ok(latest));
    const root = node('root');
    const app = createTestApp(FactoryForm);
    const form = app.mount(root) as unknown as FactoryFormExposed;
    await form.showDetail(detail.id);
    await settle();
    form.draft.remark = '本地修改';
    const account = findNode(root, (item) => item.type === 'account-list-stub')!;
    (account.props.onTriggerUpdated as () => void)();
    expect(await form.handleSave()).toBe(false);
    await settle();
    expect(form.draft.remark).toBe('本地修改');
    if (conflict) {
      expect(findNode(root, (n) => n.type === 'a-alert' && String(n.props.message).includes('暂停保存'))).toBeTruthy();
      expect(account.props.archiveVersion).toBe(detail.version);
      expect(await form.handleSave()).toBe(false);
      expect(updateMock).not.toHaveBeenCalled();
    } else {
      expect(form.draft.name).toBe(latest.name);
      expect(await form.handleSave()).toBe(true);
      expect(updateMock).toHaveBeenCalledExactlyOnceWith({ id: detail.id, version: 5, extensionVersion: 7, remark: '本地修改' });
    }
    app.unmount();
  });

  it('加工厂子表回读迟于下一条详情时，不覆盖新目标及其输入', async () => {
    const root = node('root');
    const app = createTestApp(FactoryForm);
    const form = app.mount(root) as unknown as FactoryFormExposed;
    await form.showDetail(SAMPLE_FACTORY.id);
    await settle();
    const next = { ...SAMPLE_FACTORY, id: '1933058779095905998', version: 8, name: '下一条' };
    let finish!: (v: unknown) => void;
    queryDetailMock.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; })).mockResolvedValueOnce(ok(next));
    const account = findNode(root, (item) => item.type === 'account-list-stub')!;
    (account.props.onTriggerUpdated as () => void)();
    await form.showDetail(next.id);
    form.draft.remark = '新目标的草稿';
    finish(ok({ ...SAMPLE_FACTORY, version: 11, extensionVersion: 14 }));
    await settle();
    expect(form.draft.name).toBe(next.name);
    expect(form.draft.remark).toBe('新目标的草稿');
    await form.handleSave();
    expect(updateMock).toHaveBeenCalledExactlyOnceWith({
      id: next.id, version: 8, extensionVersion: next.extensionVersion, remark: '新目标的草稿',
    });
    app.unmount();
  });

  it('加工厂子表回读发现改名权已丢失时，不能忽略名称只保存其他字段', async () => {
    const root = node('root');
    const app = createTestApp(FactoryForm);
    const form = app.mount(root) as unknown as FactoryFormExposed;
    await form.showDetail(SAMPLE_FACTORY.id);
    await settle();
    form.draft.name = '新名称';
    form.draft.remark = '待提交备注';
    queryDetailMock.mockResolvedValueOnce(ok({ ...SAMPLE_FACTORY, nameWritable: false, extensionVersion: 5 }));
    const account = findNode(root, (item) => item.type === 'account-list-stub')!;
    (account.props.onTriggerUpdated as () => void)();
    await settle();
    expect(form.draft.name).toBe('新名称');
    expect(form.draft.remark).toBe('待提交备注');
    expect(await form.handleSave()).toBe(false);
    expect(updateMock).not.toHaveBeenCalled();
    app.unmount();
  });
});
