/*
 * 客户档案管理端列表、侧边表单、字段权限、图片双槽位、变更记录与防连点单元测试
 *
 * @author lzl
 * @since 2026-12-23
 */
import * as VueRuntime from 'vue';
import { defineComponent, h } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import { advanceSession, unbindTabSession } from '/@/lib/session-response';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { CustomerArchiveVO, CustomerConfigurationVO, CustomerLogVO } from '/@/api/business/customer/customer-model';
import {
  CUSTOMER_AUDIT_STATE_ENUM,
  CUSTOMER_FINANCE_STATE_ENUM,
  CUSTOMER_STATUS_ENUM,
} from '/@/constants/business/customer/customer-const';
import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import CustomerList from '../list.vue';
import CustomerForm from '../form.vue';
import type { CustomerShippingRow } from '/@/api/business/customer/customer-model';

const {
  queryConfigurationMock,
  queryPageMock,
  queryDetailMock,
  warehouseTreeMock,
  queryOptionsMock,
  querySalesmanDepartmentMock,
  createMock,
  updateMock,
  changeStatusMock,
  changeApprovalMock,
  changeFinanceApprovalMock,
  changeOrderMock,
  exportExcelMock,
  exportTranslationsMock,
  downloadImportTemplateMock,
  importExcelMock,
  importRowsMock,
  downloadTranslationTemplateMock,
  importTranslationsExcelMock,
  importTranslationRowsMock,
  queryLogsMock,
  helpDocQueryListByRelationMock,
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
    warehouseTreeMock: vi.fn(),
    queryOptionsMock: vi.fn(),
    querySalesmanDepartmentMock: vi.fn(),
    createMock: vi.fn(),
    updateMock: vi.fn(),
    changeStatusMock: vi.fn(),
    changeApprovalMock: vi.fn(),
    changeFinanceApprovalMock: vi.fn(),
    changeOrderMock: vi.fn(),
    exportExcelMock: vi.fn(),
    exportTranslationsMock: vi.fn(),
    downloadImportTemplateMock: vi.fn(),
    importExcelMock: vi.fn(),
    importRowsMock: vi.fn(),
    downloadTranslationTemplateMock: vi.fn(),
    importTranslationsExcelMock: vi.fn(),
    importTranslationRowsMock: vi.fn(),
    queryLogsMock: vi.fn(),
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
      administratorFlag: false,
    },
    formValidateState: {
      impl: async () => true as unknown,
    },
  };
});

vi.mock('vue-router', () => ({
  useRoute: () => ({ meta: { id: '30018001' } }),
  useRouter: () => ({ resolve: (to: { path: string }) => ({ href: to.path }) }),
}));

vi.mock('../../../../utils/local-util', () => ({
  localSave: vi.fn(),
  localRead: vi.fn(() => ''),
  localRemove: vi.fn(),
  localClear: vi.fn(),
}));

vi.mock('../../../../store/modules/system/app-config', () => ({
  useAppConfigStore: () => ({ startFullScreen: vi.fn(), exitFullScreen: vi.fn() }),
}));

const { readFields, writeFields } = vi.hoisted(() => ({ readFields: vi.fn(), writeFields: vi.fn() }));
vi.mock('/@/lib/axios', async () => ({
  ...(await (await import('/@/test-utils/empty-page-fields')).emptyPageFields()),
  getRequest: readFields,
  putRequest: writeFields,
}));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({ default: 'quick-filter' }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: 'row-settings' }));
vi.mock('/@/components/business/design/inline-fields.vue', async () => {
  const { useInlineRecord } = await import('/@/components/business/design/inline');
  const { h: render } = await import('vue');
  return {
    default: {
      setup() {
        const extra = useInlineRecord();
        return () => render('inline-fields', {
          value: extra.design.values.value.tag?.[0],
          onEdit: (value: string) => { extra.design.values.value.tag = [value]; },
        });
      },
    },
  };
});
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
    permissionsReady: permState.permissionsReady,
    administratorFlag: permState.administratorFlag,
    getToken: 'test-token',
    hasPermission: (code: string) => permState.permissions.has(code),
    canViewField: (resource: string, field: string) => !permState.hiddenFields.has(`${resource}.${field}`),
    canEditField: (resource: string, field: string) =>
      !permState.hiddenFields.has(`${resource}.${field}`) && !permState.readonlyFields.has(`${resource}.${field}`),
  }),
}));

vi.mock('../../../../api/business/basic/warehouse/warehouse-api', () => ({
  warehouseApi: { queryTree: warehouseTreeMock },
}));

vi.mock('../../../../api/business/customer/customer-api', () => ({
  customerApi: {
    queryConfiguration: queryConfigurationMock,
    queryPage: queryPageMock,
    queryDetail: queryDetailMock,
    queryOptions: queryOptionsMock,
    querySalesmanDepartment: querySalesmanDepartmentMock,
    create: createMock,
    update: updateMock,
    changeStatus: changeStatusMock,
    changeApproval: changeApprovalMock,
    changeFinanceApproval: changeFinanceApprovalMock,
    changeOrder: changeOrderMock,
    exportExcel: exportExcelMock,
    exportTranslations: exportTranslationsMock,
    downloadImportTemplate: downloadImportTemplateMock,
    importExcel: importExcelMock,
    importRows: importRowsMock,
    downloadTranslationTemplate: downloadTranslationTemplateMock,
    importTranslationsExcel: importTranslationsExcelMock,
    importTranslationRows: importTranslationRowsMock,
    queryLogs: queryLogsMock,
  },
  customerImportApi: {
    downloadTemplate: downloadImportTemplateMock,
    importExcel: importExcelMock,
    importRows: importRowsMock,
  },
  customerTranslationImportApi: {
    downloadTemplate: downloadTranslationTemplateMock,
    importExcel: importTranslationsExcelMock,
    importRows: importTranslationRowsMock,
  },
}));

vi.mock('../../../../api/support/help-doc-api', () => ({
  helpDocApi: {
    queryListByRelation: helpDocQueryListByRelationMock,
  },
}));

vi.mock('../../../../components/support/table-operator/index.vue', async () => {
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
            columns: props.modelValue,
            onEmitColumns: (cols: unknown[]) => emit('update:modelValue', cols),
          });
      },
    }),
  };
});

vi.mock('../../../../components/framework/record-panel/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'RecordPanel',
      props: ['open', 'title', 'dirty', 'busy', 'draft', 'saveChanges'],
      emits: ['close', 'update:open'],
      setup(props, { slots, emit, expose }) {
        expose({
          requestClose: async () => {
            emit('update:open', false);
            emit('close');
            return true;
          },
          resetChanges: () => {},
        });
        return () =>
          props.open
            ? createH('record-panel', { title: props.title, dirty: props.dirty, busy: props.busy }, [
                slots.extra?.(),
                slots.default?.(),
                slots.footer?.({ close: () => emit('close') }),
              ])
            : null;
      },
    }),
  };
});

vi.mock('../../../../components/framework/record-list/record-table.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'RecordTable',
      props: ['columns', 'dataSource', 'loading', 'rowKey', 'rowSelection', 'query', 'customRow'],
      emits: ['query-change'],
      setup(props) {
        return () =>
          createH('record-table', {
            columns: props.columns,
            dataSource: props.dataSource,
            rowSelection: props.rowSelection,
            customRow: props.customRow,
          });
      },
    }),
  };
});

vi.mock('../../../../components/framework/enum-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'EnumSelect',
      props: ['value', 'enumName', 'options', 'disabled'],
      emits: ['update:value', 'change'],
      setup(props, { emit }) {
        return () =>
          createH('enum-select', {
            value: props.value,
            enumName: props.enumName,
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

vi.mock('/@/views/business/customer/components/brand-browser.vue', async () => ({
  default: (await import('/@/test-utils/renderer')).container('brand-browser'),
}));

vi.mock('../../../../components/system/common-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'CommonSelect',
      props: ['type', 'params', 'value', 'multiple', 'disabled', 'placeholder'],
      emits: ['update:value', 'change'],
      setup(props, { emit }) {
        return () =>
          createH('common-select', {
            type: props.type,
            params: props.params,
            value: props.value,
            multiple: props.multiple,
            disabled: props.disabled,
            onPick: (val: unknown) => {
              emit('update:value', val);
              emit('change', val);
            },
          });
      },
    }),
  };
});

vi.mock('../../../../components/system/department-tree-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'DepartmentTreeSelect',
      props: ['value', 'source', 'disabled'],
      emits: ['update:value', 'change'],
      setup(props, { emit }) {
        return () =>
          createH('department-tree-select', {
            value: props.value,
            source: props.source,
            disabled: props.disabled,
            onPick: (val: unknown) => {
              emit('update:value', val);
              emit('change', val);
            },
          });
      },
    }),
  };
});

vi.mock('../../../../components/support/dict-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'DictSelect',
      props: ['value', 'dictCode', 'mode', 'disabled'],
      emits: ['update:value', 'change'],
      setup(props, { emit }) {
        return () =>
          createH('dict-select', {
            value: props.value,
            dictCode: props.dictCode,
            mode: props.mode,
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

vi.mock('../../../../components/support/dict-label/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'DictLabel',
      props: ['dictCode', 'dataValue'],
      setup(props) {
        return () => createH('dict-label', { dictCode: props.dictCode, dataValue: props.dataValue });
      },
    }),
  };
});

vi.mock('../../../../components/support/file-upload/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'FileUpload',
      props: ['folder', 'defaultFileList', 'maxUploadSize', 'disabled', 'buttonText', 'businessId'],
      emits: ['change', 'pending'],
      setup(props, { emit }) {
        return () =>
          createH('file-upload', {
            folder: props.folder,
            defaultFileList: props.defaultFileList,
            disabled: props.disabled,
            buttonText: props.buttonText,
            onTriggerChange: (files: unknown[]) => emit('change', files),
            onTriggerPending: (state: boolean) => emit('pending', state),
          });
      },
    }),
  };
});

vi.mock('../../../../components/support/data-change-log/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'DataChangeLog',
      props: ['targetDataId', 'businessType', 'queryPage'],
      setup(props) {
        return () =>
          createH('data-change-log', {
            targetDataId: props.targetDataId,
            businessType: props.businessType,
            queryPage: props.queryPage,
          });
      },
    }),
  };
});

vi.mock('../../../../components/support/excel-import/ExcelImport.vue', async () => {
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

function createTestApp(rootComponent: Parameters<typeof renderer.createApp>[0]) {
  const app = renderer.createApp(rootComponent);
  const stubTags = [
    'a-card',
    'a-tabs',
    'a-tab-pane',
    'a-row',
    'a-col',
    'a-form-item',
    'a-form-item-rest',
    'a-input',
    'a-input-number',
    'a-textarea',
    'a-checkbox',
    'a-select',
    'a-radio-group',
    'a-radio-button',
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
    'a-descriptions',
    'a-descriptions-item',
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

const SAMPLE_CUSTOMER_1: CustomerArchiveVO = {
  id: '1933058779095908001',
  version: 2,
  code: 'CU2612230001',
  autoCode: 0,
  name: '星辰服饰有限公司',
  historicalName: '星辰服饰有限公司',
  shortName: '星辰服饰',
  sortOrder: 1,
  isParentCompany: 0,
  parentCompanyId: '1933058779095908099',
  parentCompanyCode: 'CU-PARENT',
  parentCompanyName: '星辰集团母公司',
  delayDays: 3,
  salesmanUserId: '88001',
  salesmanName: '张业务',
  salesmanDepartmentId: '99001',
  salesmanDepartmentName: '华南销售一部',
  teamDepartmentId: '99002',
  teamDepartmentName: '大客户团队',
  brandIds: ['77001', '77002'],
  brandNames: ['自有品牌A', '旧品牌B（已停用）'],
  disabledBrandIds: ['77002'],
  // 严格使用后端真实 BigDecimal 字符串形态样本
  creditLimit: '500000.00',
  taxRate: '13.0000',
  fabricWasteRate: '2.5000',
  accessoryWasteRate: '1.2500',
  receivableRate: '30.0000',
  receivableDays: -7,
  discountRate: '95.5000',
  boxLength: '60.5000',
  boxWidth: '40.2500',
  boxHeight: '35.0000',
  profitUp: '45.0000',
  profitDown: '15.0000',
  isSingleCode: 1,
  isSubGenMps: 0,
  isFactoryAudit: 1,
  isUseRfid: 0,
  isSelfFactory: 0,
  workshopOffline: 0,
  factoryCertificationRequire: ['BSCI'],
  imageFileId1: '55001',
  imageFile1: { id: '55001', fileKey: 'private/customer/archive/a.png', fileName: '图一.png', fileUrl: '/img/a.png' },
  imageFileId2: '55002',
  imageFile2: { id: '55002', fileKey: 'private/customer/archive/b.png', fileName: '图二.png', fileUrl: '/img/b.png' },
  remark: '核心老客户',
  isFactoryGenCustomer: 0,
  status: CUSTOMER_STATUS_ENUM.ENABLED.value,
  checkState: CUSTOMER_AUDIT_STATE_ENUM.UNCHECKED.value,
  financeState: CUSTOMER_FINANCE_STATE_ENUM.UNCHECKED.value,
};

const SAMPLE_CUSTOMER_2: CustomerArchiveVO = {
  id: '1933058779095908002',
  version: 1,
  code: 'CU2612230002',
  autoCode: 1,
  name: '海蓝外贸集团',
  historicalName: '海蓝外贸集团',
  sortOrder: 2,
  status: CUSTOMER_STATUS_ENUM.ENABLED.value,
  checkState: CUSTOMER_AUDIT_STATE_ENUM.UNCHECKED.value,
  financeState: CUSTOMER_FINANCE_STATE_ENUM.UNCHECKED.value,
};

interface CustomerListExposed {
  queryPage: () => Promise<void>;
  handleSearch: () => Promise<void>;
  handleReset: () => Promise<void>;
  handleChangeOrder: (direction: 'UP' | 'DOWN') => Promise<void>;
  handleExportExcel: () => Promise<void>;
  handleExportTranslations: () => Promise<void>;
  canMoveCurrent: (direction: 'UP' | 'DOWN') => boolean;
  query: Record<string, unknown>;
  columns: Array<{ dataIndex: string }>;
  rows: CustomerArchiveVO[];
}

interface CustomerFormExposed {
  open: boolean;
  saving: boolean;
  uploading: boolean;
  draft: Record<string, unknown>;
  original: CustomerArchiveVO | null;
  imageFileList1: Array<{ id?: string }>;
  imageFileList2: Array<{ id?: string }>;
  salesmanDepartmentDisplay: string;
  logPanelOpen: boolean;
  showCreate: () => Promise<void>;
  showDetail: (id: Id) => Promise<void>;
  handleSave: () => Promise<boolean>;
  handleImageChange: (slot: 1 | 2, files: Array<{ id?: string; fileName?: string }>) => void;
  handleImagePending: (slot: 1 | 2, pending: boolean) => void;
  handleSwapImages: () => void;
  handleSalesmanChange: (val: Id | undefined) => Promise<void>;
  handleBrandsChange: (val?: Id | Id[]) => void;
  handleRemoveDisabledBrand: (brandId: Id) => void;
  handleQueryLogs: (param: Record<string, unknown>) => Promise<unknown>;
  openLogPanel: () => void;
  close: () => void;
}

function grantAllCustomerPermissions() {
  permState.permissions = new Set([
    'customer:archive:query',
    'customer:archive:create',
    'customer:archive:update',
    'customer:archive:enable',
    'customer:archive:disable',
    'customer:archive:approve',
    'customer:archive:revoke',
    'customer:archive:financeApprove',
    'customer:archive:financeRevoke',
    'customer:archive:up',
    'customer:archive:down',
    'customer:archive:import',
    'customer:archive:export',
    'customer:archive:translationExport',
    'customer:archive:translationImport',
    'customer:archive:logQuery',
    'customer:archive:settings',
    'customer:archive:manual',
    'system:user:query',
    'product:brand:query',
    'partner:factory:query',
  ]);
  permState.hiddenFields.clear();
  permState.readonlyFields.clear();
  permState.permissionsReady = true;
  permState.administratorFlag = false;
}

describe('T3 客户档案管理端列表与表单单元测试', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    advanceSession();
    grantAllCustomerPermissions();
    readFields.mockResolvedValue({ data: { fields: [], revision: 1 } });
    writeFields.mockResolvedValue(ok(undefined));
    formValidateState.impl = async () => true;
    queryConfigurationMock.mockResolvedValue(ok<CustomerConfigurationVO>({ useIntl: true }));
    queryPageMock.mockResolvedValue(
      ok<PageResultModel<CustomerArchiveVO>>({
        pageNum: 1,
        pageSize: 10,
        total: 2,
        pages: 1,
        list: [SAMPLE_CUSTOMER_1, SAMPLE_CUSTOMER_2],
      })
    );
    queryDetailMock.mockResolvedValue(ok(SAMPLE_CUSTOMER_1));
    querySalesmanDepartmentMock.mockResolvedValue(ok({ value: '99008', label: '华东销售二部' }));
    createMock.mockResolvedValue(ok('1933058779095908999'));
    updateMock.mockResolvedValue(ok(undefined));
    changeOrderMock.mockResolvedValue(ok(undefined));
    exportExcelMock.mockResolvedValue(undefined);
    exportTranslationsMock.mockResolvedValue(undefined);
    queryLogsMock.mockResolvedValue(
      ok<PageResultModel<CustomerLogVO>>({
        pageNum: 1,
        pageSize: 10,
        total: 1,
        pages: 1,
        list: [{ id: '6001', targetDataId: SAMPLE_CUSTOMER_1.id, businessType: 6, changeSummary: '更新客户备注' }],
      })
    );
  });

  afterEach(() => {
    unbindTabSession();
  });

  it('列表页：裁去无权列防列设置恢复、29列普通导入/6列多语言模板严格一致、仅默认排序开放上下移', async () => {
    permState.hiddenFields.add('customer.creditLimit');

    let listExposed: CustomerListExposed | null = null;
    const root = node('root');
    const app = createTestApp(
      defineComponent({
        setup() {
          return () => h(CustomerList, { ref: (el: unknown) => (listExposed = el as CustomerListExposed | null) });
        },
      })
    );
    app.mount(root);
    await settle();

    // 1. TableOperator 绑定 TABLE_ID_CONST.BUSINESS.CUSTOMER_ARCHIVE (30026)，且不可见列 creditLimit 不可经列设置恢复
    const tableOp = findNode(root, (item) => item.type === 'table-operator');
    expect(tableOp?.props.tableId).toBe(TABLE_ID_CONST.BUSINESS.CUSTOMER_ARCHIVE);
    expect(tableOp?.props.tableId).toBe(30026);
    expect(tableOp?.props.tableId).not.toBe(TABLE_ID_CONST.BUSINESS.BASIC_CURRENCY);
    expect(listExposed!.columns.some((col) => col.dataIndex === 'creditLimit')).toBe(false);
    (tableOp?.props.onEmitColumns as (cols: unknown[]) => void)([
      { title: '编码', dataIndex: 'code' },
      { title: '授信额度', dataIndex: 'creditLimit' },
    ]);
    await settle();
    expect(listExposed!.columns.map((col) => col.dataIndex)).toEqual(['code']);

    // 2. 核对按钮区不含删除/移动/合并/下发，且包含导出多语言/导入多语言（useIntl = true）
    const buttonTexts = findNodes(root, (item) => item.type === 'a-button').map((btn) => content(btn));
    expect(buttonTexts.some((txt) => txt.includes('导出多语言'))).toBe(true);
    expect(buttonTexts.some((txt) => txt.includes('导入多语言'))).toBe(true);
    expect(buttonTexts.some((txt) => ['删除', '移动', '合并', '下发'].some((banned) => txt.includes(banned)))).toBe(false);

    // 3. 核对普通导入属性名及表头顺序
    const importNodes = findNodes(root, (item) => item.type === 'excel-import');
    expect(importNodes).toHaveLength(2);
    const stdCols = importNodes[0].props.columns as Array<{ field: string; title: string }>;
    expect(stdCols).toHaveLength(29);
    expect(stdCols.map((c) => c.field)).toEqual([
      'code',
      'shortName',
      'salesmanName',
      'name',
      'contactName',
      'delayDays',
      'contactPhone',
      'address',
      'parentCompanyName',
      'creditLimit',
      'brandNames',
      'customerGrade',
      'payType',
      'email',
      'englishAddress',
      'remark',
      'taxRate',
      'fabricWasteRate',
      'accessoryWasteRate',
      'receivableRate',
      'receivableDays',
      'isSubGenMps',
      'countryName',
      'defaultCurrencyName',
      'warehouseName',
      'voucherSubjectName',
      'mainCategories',
      'shippingAddress',
      'shippingPreferred',
    ]);
    expect(stdCols.map((c) => c.title)).toEqual([
      '客户编号',
      '客户简称',
      '业务员',
      '客户全称',
      '联系人',
      '交期延后（天）',
      '联系电话',
      '联系地址',
      '总公司',
      '授信额度',
      '品牌',
      '客户等级',
      '付款方式',
      '邮箱地址',
      '英文联系地址',
      '备注',
      '税率%',
      '面料损耗率%',
      '辅料损耗率%',
      '预收比例%',
      '预收天数',
      '按子款生成制单',
      '所属国家地区',
      '默认币种',
      '默认仓库',
      '凭证科目',
      '主营分类',
      '收货地址明细',
      '默认收货行号',
    ]);
    expect(stdCols.map((c) => c.title)).not.toContain('所属地区');
    expect(stdCols.map((c) => c.title)).not.toContain('科目');
    const intlCols = importNodes[1].props.columns as Array<{ field: string; title: string }>;
    expect(intlCols).toHaveLength(6);
    expect(intlCols.map((c) => c.title)).toEqual(['编码', '名称', '繁体中文', '英语', '越南语', '日语']);

    // 4. 上下移：统一发送大写 UP / DOWN，选中第一行可下移不可上移、选中第二行可上移；开启表头排序后禁用
    const tableNode = findNode(root, (item) => item.type === 'record-table');
    const customRow = tableNode?.props.customRow as (row: CustomerArchiveVO, idx: number) => { onClick?: (e: unknown) => void };
    customRow(SAMPLE_CUSTOMER_1, 0).onClick?.({ target: null, detail: 1 });
    await settle();
    expect(listExposed!.canMoveCurrent('UP')).toBe(false);
    expect(listExposed!.canMoveCurrent('DOWN')).toBe(true);

    await listExposed!.handleChangeOrder('DOWN');
    expect(changeOrderMock).toHaveBeenCalledWith(
      expect.objectContaining({
        currentTarget: { id: SAMPLE_CUSTOMER_1.id, version: SAMPLE_CUSTOMER_1.version },
        adjacentTarget: { id: SAMPLE_CUSTOMER_2.id, version: SAMPLE_CUSTOMER_2.version },
        direction: 'DOWN',
        query: expect.objectContaining({ pageNum: 1 }),
      })
    );

    customRow(SAMPLE_CUSTOMER_2, 1).onClick?.({ target: null, detail: 1 });
    await settle();
    expect(listExposed!.canMoveCurrent('UP')).toBe(true);
    expect(listExposed!.canMoveCurrent('DOWN')).toBe(false);
    await listExposed!.handleChangeOrder('UP');
    expect(changeOrderMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        currentTarget: { id: SAMPLE_CUSTOMER_2.id, version: SAMPLE_CUSTOMER_2.version },
        adjacentTarget: { id: SAMPLE_CUSTOMER_1.id, version: SAMPLE_CUSTOMER_1.version },
        direction: 'UP',
      })
    );

    listExposed!.query.headerSort = { field: 'code', asc: true };
    await settle();
    expect(listExposed!.canMoveCurrent('UP')).toBe(false);
    expect(listExposed!.canMoveCurrent('DOWN')).toBe(false);

    // 5. 跨页全量导出与多语言导出携带当前查询条件
    await listExposed!.handleExportExcel();
    expect(exportExcelMock).toHaveBeenCalledWith(expect.objectContaining({ pageNum: 1, headerSort: { field: 'code', asc: true } }));
    await listExposed!.handleExportTranslations();
    expect(exportTranslationsMock).toHaveBeenCalledWith(
      expect.objectContaining({ pageNum: 1, headerSort: { field: 'code', asc: true } })
    );

    app.unmount();
  });

  it('默认仓与自动建仓独立提交，旧停用仓可回显、清空，切换客户重置勾选', async () => {
    permState.permissions.add('basic:warehouse:query');
    permState.permissions.add('basic:warehouse:add');
    permState.hiddenFields.add('basicWarehouse.code');
    warehouseTreeMock.mockResolvedValue(ok([{ id: '100', name: '成品仓' }]));
    const saved = { ...SAMPLE_CUSTOMER_1, warehouseId: '99', warehouseName: '旧仓', warehouseEnabled: false };
    queryDetailMock.mockResolvedValue(ok(saved));
    let form: CustomerFormExposed | null = null;
    const root = node('root');
    const app = createTestApp(
      defineComponent({
        setup() {
          return () => h(CustomerForm, { ref: (el: unknown) => (form = el as CustomerFormExposed | null) });
        },
      })
    );
    app.mount(root);
    await settle();
    await form!.showDetail(saved.id);
    await settle();
    const select = findNode(root, (item) => item.type === 'a-select')!;
    expect(select.props.options).toEqual([{ value: '99', label: '旧仓（停用）', disabled: true }]);
    await (select.props.onDropdownVisibleChange as (visible: boolean) => Promise<void>)(true);
    expect(warehouseTreeMock).toHaveBeenCalledWith({ purpose: 'customer' });
    expect(select.props.options).toContainEqual({ value: '100', label: '成品仓', disabled: false });
    form!.draft.createWarehouse = true;
    await form!.handleSave();
    expect(updateMock).toHaveBeenLastCalledWith({ id: saved.id, version: saved.version, createWarehouse: true });

    await form!.showDetail(saved.id);
    expect(form!.draft.createWarehouse).toBe(false);
    form!.draft.warehouseId = undefined;
    await form!.handleSave();
    expect(updateMock).toHaveBeenLastCalledWith({ id: saved.id, version: saved.version, warehouseId: null });

    await form!.showCreate();
    form!.draft.name = '客户';
    form!.draft.warehouseId = '100';
    form!.draft.createWarehouse = true;
    await form!.handleSave();
    expect(createMock).toHaveBeenCalledWith(expect.objectContaining({ warehouseId: '100', createWarehouse: true }));
    app.unmount();
  });

  it('收货明细按客户新增权限过滤，主营分类新增与修改互不通用', async () => {
    permState.hiddenFields.add('customerCreate.mainCategories');
    permState.readonlyFields.add('customerCreate.shippingPreferred');
    let form!: CustomerFormExposed;
    const root = node('root');
    const app = createTestApp(defineComponent({
      setup: () => () => h(CustomerForm, { ref: (el: unknown) => (form = el as CustomerFormExposed) }),
    }));
    app.mount(root);
    await form.showCreate();
    await settle();
    expect(findNode(root, (item) => item.props.name === 'mainCategories')).toBeUndefined();
    expect(findNode(root, (item) => item.props.type === 'basicDeliveryAddress')).toBeUndefined();
    form.draft.name = '新客户';
    form.draft.mainCategories = ['禁止提交'];
    form.draft.addresses = [{ shippingAddress: ' 甲仓 ', preferred: true }];
    const created = {
      ...SAMPLE_CUSTOMER_1, id: '1933058779095908999', version: 8, name: '新客户', code: 'C-0007',
      addresses: [{ id: '88001', shippingAddress: '甲仓', preferred: false }],
    };
    queryDetailMock.mockResolvedValueOnce(ok(created));
    expect(await form.handleSave()).toBe(true);
    expect(createMock.mock.calls[0][0].addresses).toEqual([{ shippingAddress: '甲仓' }]);
    expect(createMock.mock.calls[0][0]).not.toHaveProperty('mainCategories');
    expect(form.open).toBe(true);
    expect(form.draft.code).toBe('C-0007');
    expect(form.original?.id).toBe(created.id);
    const rows = form.draft.addresses as CustomerShippingRow[];
    expect(rows[0].id).toBe('88001');
    rows[0].shippingAddress = '乙仓';
    queryDetailMock.mockResolvedValueOnce(ok({ ...created, version: 13, addresses: [{ ...created.addresses[0], shippingAddress: '乙仓' }] }));
    expect(await form.handleSave()).toBe(true);
    expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({
      id: created.id, version: 8, addresses: [{ id: '88001', shippingAddress: '乙仓' }],
    }));
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(form.original?.version).toBe(13);
    app.unmount();
  });

  it('单独保存动态字段后同一窗口回读版本，二次修改不重提主表', async () => {
    const row = { ...SAMPLE_CUSTOMER_1, version: 4 };
    let value = '旧标记';
    readFields.mockImplementation(async (path: string) => path.endsWith('/extensions')
      ? { data: { revision: 8, fields: [
        { field: { code: 'tag', name: '标签', anchor: 'record', active: true, kind: 'TEXT', searchable: false }, create: true, edit: true, options: [] },
      ] } }
      : { data: { rows: [{ id: row.id, version: row.version, editable: true, extensions: { tag: [value] } }] } });
    queryDetailMock.mockImplementation(async () => ok({ ...row }));
    writeFields.mockImplementation(async (_url: string, input: { values: { tag: string[] } }) => {
      row.version += 3;
      value = input.values.tag[0].trim();
      return ok(undefined);
    });
    const root = node('root');
    const app = createTestApp(CustomerForm);
    const form = app.mount(root) as unknown as CustomerFormExposed;
    await form.showDetail(row.id);
    await settle();
    const field = () => findNode(root, (item) => item.type === 'inline-fields')!;
    expect(field().props.value).toBe('旧标记');
    for (const next of ['首轮', '再次更新']) {
      const version = row.version;
      (field().props.onEdit as (input: string) => void)(next);
      await settle();
      expect(await form.handleSave()).toBe(true);
      expect(form.open).toBe(true);
      expect(writeFields).toHaveBeenLastCalledWith('/admin/pageFields/customer/values', {
        id: row.id, version, revision: 8, values: { tag: [next] },
      });
      expect(field().props.value).toBe(next);
      expect(form.original?.version).toBe(row.version);
    }
    expect(updateMock).not.toHaveBeenCalled();
    expect(createMock).not.toHaveBeenCalled();
    app.unmount();
  });

  it('客户新增已成功但返回其他档案时，禁止串单与二次新增', async () => {
    const root = node('root');
    const app = createTestApp(CustomerForm);
    const form = app.mount(root) as unknown as CustomerFormExposed;
    await form.showCreate();
    form.draft.name = '新客户';
    createMock.mockResolvedValueOnce(ok('90001'));
    queryDetailMock.mockResolvedValueOnce(ok(SAMPLE_CUSTOMER_1));
    expect(await form.handleSave()).toBe(false);
    expect(form.open).toBe(true);
    expect(form.original).toBeNull();
    expect(form.draft.name).toBe('新客户');
    expect(await form.handleSave()).toBe(false);
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(updateMock).not.toHaveBeenCalled();
    expect(findNode(root, (n) => String(n.props.message ?? '').includes('客户档案已保存'))).toBeDefined();
    app.unmount();
  });

  it('多地址校验、保留历史文字、变更提交不带只读默认值，原始明细不被修改', async () => {
    permState.readonlyFields.add('customer.shippingPreferred');
    permState.permissions.add('basic:deliveryaddress:query');
    const saved = {
      ...SAMPLE_CUSTOMER_1,
      deliveryAddress: '原收货文字',
      mainCategories: ['A'],
      addresses: [{ id: '100001', shippingAddress: '甲仓', preferred: true }, { id: '100002', shippingAddress: '乙仓' }],
    };
    queryDetailMock.mockResolvedValueOnce(ok(saved));
    let form!: CustomerFormExposed;
    const root = node('root');
    const app = createTestApp(defineComponent({
      setup: () => () => h(CustomerForm, { ref: (el: unknown) => (form = el as CustomerFormExposed) }),
    }));
    app.mount(root);
    await form.showDetail(saved.id);
    await settle();
    expect(findNode(root, (item) => item.props.type === 'basicDeliveryAddress')).toBeDefined();
    const rows = form.draft.addresses as CustomerShippingRow[];
    form.draft.mainCategories = ['A', 'B'];
    rows[0].preferred = false;
    rows[1].shippingAddress = ' 甲仓 ';
    expect(await form.handleSave()).toBe(false);
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('重复'));
    expect(updateMock).not.toHaveBeenCalled();
    rows[1].shippingAddress = '丙仓';
    queryDetailMock.mockResolvedValueOnce(ok({ ...saved, version: saved.version + 3,
      addresses: [saved.addresses[0], { ...saved.addresses[1], shippingAddress: '丙仓' }], mainCategories: ['A', 'B'] }));
    expect(await form.handleSave()).toBe(true);
    expect(saved.addresses[1].shippingAddress).toBe('乙仓');
    expect(updateMock).toHaveBeenCalledWith({
      id: saved.id, version: saved.version, mainCategories: ['A', 'B'],
      addresses: [{ id: '100001' }, { id: '100002', shippingAddress: '丙仓' }],
    });
    app.unmount();
  });

  it('表单页：新建缺必填 name 修改权拦截；BigDecimal 字符串形态回显与 string-mode；编辑差异提交不误清不可见旧业务员与品牌', async () => {
    let formExposed: CustomerFormExposed | null = null;
    const root = node('root');
    const app = createTestApp(
      defineComponent({
        setup() {
          return () => h(CustomerForm, { ref: (el: unknown) => (formExposed = el as CustomerFormExposed | null) });
        },
      })
    );
    app.mount(root);
    await settle();

    // 1. 新建缺少 name 修改权时拦截打开
    permState.readonlyFields.add('customer.name');
    await formExposed!.showCreate();
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('客户名称'));
    expect(formExposed!.open).toBe(false);

    // 2. 恢复 name 权限，隐藏 taxNumber、将 address 设为只读后打开详情
    permState.readonlyFields.clear();
    permState.hiddenFields.add('customer.taxNumber');
    permState.readonlyFields.add('customer.address');
    // 模拟当前操作者缺少员工与品牌查询权，无法查看旧业务员和旧品牌列表
    permState.permissions.delete('system:user:query');
    permState.permissions.delete('product:brand:query');

    await formExposed!.showDetail(SAMPLE_CUSTOMER_1.id);
    await settle();

    // 核对 BigDecimal 字符串形态完整保留，所有 string-mode 数值输入框均开启
    expect(formExposed!.draft.creditLimit).toBe('500000.00');
    expect(formExposed!.draft.taxRate).toBe('13.0000');
    expect(formExposed!.draft.receivableDays).toBe(-7);
    const decimalInputs = findNodes(
      root,
      (item) => item.type === 'a-input-number' && (item.props['string-mode'] === true || item.props.stringMode === true)
    );
    expect(decimalInputs.length).toBe(11);

    // 不可查看字段不渲染；只读字段展示红字提示；无 product:brand:query 时不挂载品牌下拉且不误清 brandIds
    const taxNumberItem = findNode(root, (item) => item.type === 'a-form-item' && item.props.name === 'taxNumber');
    expect(taxNumberItem).toBeUndefined();
    expect(findNode(root, (item) => item.type === 'common-select' && item.props.type === 'productBrand')).toBeUndefined();
    const readonlyTips = findNodes(root, (item) => item.type === 'p' && content(item).includes('【无修改权限】'));
    expect(readonlyTips.length).toBeGreaterThanOrEqual(1);
    formExposed!.handleRemoveDisabledBrand('77002');
    expect(formExposed!.draft.brandIds).toEqual(['77001', '77002']);

    // 3. 仅修改 remark（并保持 taxRate 数值等价 '13'），编辑提交仅含 id/version/remark，不误清旧业务员与品牌
    formExposed!.draft.taxRate = '13';
    formExposed!.draft.remark = '更新后备注';
    await formExposed!.handleSave();
    expect(updateMock).toHaveBeenCalledTimes(1);
    const updatePayload = updateMock.mock.calls[0][0];
    expect(updatePayload).toEqual({
      id: SAMPLE_CUSTOMER_1.id,
      version: SAMPLE_CUSTOMER_1.version,
      remark: '更新后备注',
    });
    expect('salesmanUserId' in updatePayload).toBe(false);
    expect('brandIds' in updatePayload).toBe(false);
    expect('taxRate' in updatePayload).toBe(false);

    app.unmount();

    // 4. 授予 product:brand:query 后，可见停用历史品牌标明“已停用”且允许主动移除，启用品牌下拉仅含启用项
    permState.permissions.add('product:brand:query');
    let formExposed2: CustomerFormExposed | null = null;
    const root2 = node('root');
    const app2 = createTestApp(
      defineComponent({
        setup() {
          return () => h(CustomerForm, { ref: (el: unknown) => (formExposed2 = el as CustomerFormExposed | null) });
        },
      })
    );
    app2.mount(root2);
    await formExposed2!.showDetail(SAMPLE_CUSTOMER_1.id);
    await settle();
    const brandSelect = findNode(root2, (item) => item.type === 'common-select' && item.props.type === 'productBrand');
    expect(brandSelect).toBeTruthy();
    expect(brandSelect?.props.value).toEqual(['77001']);
    const disabledBrandTag = findNode(root2, (item) => item.type === 'a-tag' && content(item).includes('旧品牌B（已停用）'));
    expect(disabledBrandTag).toBeTruthy();

    formExposed2!.handleRemoveDisabledBrand('77002');
    await settle();
    expect(formExposed2!.draft.brandIds).toEqual(['77001']);
    await formExposed2!.handleSave();
    expect(updateMock).toHaveBeenLastCalledWith({
      id: SAMPLE_CUSTOMER_1.id,
      version: SAMPLE_CUSTOMER_1.version,
      brandIds: ['77001'],
    });

    app2.unmount();
  });

  it('客户品牌浏览带回启用项仍保留原有停用品牌，明确移除后才从提交中去掉', async () => {
    const root = node('root');
    const app = createTestApp(CustomerForm);
    const form = app.mount(root) as unknown as CustomerFormExposed;
    await form.showDetail(SAMPLE_CUSTOMER_1.id);
    await settle();
    const button = all(root).find(item => item.props['aria-label'] === '浏览品牌');
    expect(button).toBeDefined();
    button!.props.onClick({ stopPropagation: vi.fn() });
    await settle();
    const browser = all(root).find(item => item.type === 'brand-browser')!;
    expect(browser.props.initial).toEqual(['77001']);
    expect(browser.props.request.excluded).toEqual(['77002']);
    const next = '9012345678901234567';
    browser.props.onChoose(['77001', next]);
    await settle();
    expect(form.draft.brandIds).toEqual(['77001', '77002', next]);
    expect(updateMock).not.toHaveBeenCalled();
    form.handleRemoveDisabledBrand('77002');
    await form.handleSave();
    expect(updateMock).toHaveBeenCalledWith({ id: SAMPLE_CUSTOMER_1.id, version: SAMPLE_CUSTOMER_1.version, brandIds: ['77001', next] });
    app.unmount();
  });

  it('表单页：母公司清空并禁用总公司、CommonSelect 透传母公司排除参数、业务员查部门与清空联动', async () => {
    let formExposed: CustomerFormExposed | null = null;
    const root = node('root');
    const app = createTestApp(
      defineComponent({
        setup() {
          return () => h(CustomerForm, { ref: (el: unknown) => (formExposed = el as CustomerFormExposed | null) });
        },
      })
    );
    app.mount(root);
    await formExposed!.showDetail(SAMPLE_CUSTOMER_1.id);
    await settle();

    // 1. 总公司 CommonSelect 透传 parentCompanyOnly: true 与 excludeId
    const customerSelect = findNode(
      root,
      (item) => item.type === 'common-select' && item.props.type === 'customer'
    );
    expect(customerSelect).toBeTruthy();
    expect(customerSelect?.props.params).toEqual({
      parentCompanyOnly: true,
      excludeId: SAMPLE_CUSTOMER_1.id,
    });

    // 2. 勾选母公司：同步清空总公司并禁用总公司下拉
    const parentCheckbox = findNode(
      root,
      (item) => item.type === 'a-checkbox' && content(item).includes('标记为母公司')
    );
    (parentCheckbox?.props.onChange as (ev: { target: { checked: boolean } }) => void)({ target: { checked: true } });
    await settle();
    expect(formExposed!.draft.isParentCompany).toBe(1);
    expect(formExposed!.draft.parentCompanyId).toBeUndefined();
    expect(findNode(root, (item) => item.type === 'common-select' && item.props.type === 'customer')).toBeUndefined();

    // 3. 切换业务员经受控接口带出业务部门；清空业务员同步清空业务部门
    await formExposed!.handleSalesmanChange('88002');
    expect(querySalesmanDepartmentMock).toHaveBeenCalledWith('88002');
    expect(formExposed!.salesmanDepartmentDisplay).toBe('华东销售二部');

    await formExposed!.handleSalesmanChange(undefined);
    expect(formExposed!.salesmanDepartmentDisplay).toBe('');

    app.unmount();
  });

  it('表单页：图片 1/2 双位权限门禁互换、禁双绑同一文件、独立清空与上传中阻塞保存', async () => {
    let formExposed: CustomerFormExposed | null = null;
    const root = node('root');
    const app = createTestApp(
      defineComponent({
        setup() {
          return () => h(CustomerForm, { ref: (el: unknown) => (formExposed = el as CustomerFormExposed | null) });
        },
      })
    );
    app.mount(root);

    // 1. 仅具备图片 1 权限、缺少图片 2 修改权时：不开放互换按钮，直接调用互换不生效
    permState.readonlyFields.add('customer.imageFileId2');
    await formExposed!.showDetail(SAMPLE_CUSTOMER_1.id);
    await settle();
    expect(findNode(root, (item) => item.type === 'a-button' && content(item).includes('互换图片'))).toBeUndefined();
    formExposed!.handleSwapImages();
    expect(formExposed!.draft.imageFileId1).toBe('55001');
    expect(formExposed!.draft.imageFileId2).toBe('55002');
    app.unmount();

    // 2. 恢复图片 1/2 完整查看与修改权：开放互换按钮，互换后不双绑同一文件
    permState.readonlyFields.clear();
    let formExposed2: CustomerFormExposed | null = null;
    const root2 = node('root');
    const app2 = createTestApp(
      defineComponent({
        setup() {
          return () => h(CustomerForm, { ref: (el: unknown) => (formExposed2 = el as CustomerFormExposed | null) });
        },
      })
    );
    app2.mount(root2);
    await formExposed2!.showDetail(SAMPLE_CUSTOMER_1.id);
    await settle();

    const uploadNodes = findNodes(root2, (item) => item.type === 'file-upload');
    expect(uploadNodes).toHaveLength(2);
    expect(uploadNodes[0].props.folder).toBe(FILE_FOLDER_TYPE_ENUM.CUSTOMER_ARCHIVE.value);
    expect(uploadNodes[1].props.folder).toBe(FILE_FOLDER_TYPE_ENUM.CUSTOMER_ARCHIVE.value);
    expect(findNode(root2, (item) => item.type === 'a-button' && content(item).includes('互换图片'))).toBeTruthy();

    // 禁止两位绑定同一文件：尝试把图 2 的文件直接写入图 1 必须拦截并告警
    formExposed2!.handleImageChange(1, [{ id: '55002', fileName: '图二.png' }]);
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('不能绑定同一文件'));
    expect(formExposed2!.draft.imageFileId1).toBe('55001');
    expect(formExposed2!.draft.imageFileId2).toBe('55002');

    // 通过双位互换按钮互换图片 1 与图片 2
    formExposed2!.handleSwapImages();
    expect(formExposed2!.draft.imageFileId1).toBe('55002');
    expect(formExposed2!.draft.imageFileId2).toBe('55001');
    expect(formExposed2!.imageFileList1[0]?.id).toBe('55002');
    expect(formExposed2!.imageFileList2[0]?.id).toBe('55001');

    // 图片上传 pending 时阻塞保存
    formExposed2!.handleImagePending(1, true);
    expect(formExposed2!.uploading).toBe(true);
    expect(await formExposed2!.handleSave()).toBe(false);
    expect(updateMock).not.toHaveBeenCalled();

    formExposed2!.handleImagePending(1, false);
    expect(formExposed2!.uploading).toBe(false);
    await formExposed2!.handleSave();
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: SAMPLE_CUSTOMER_1.id,
        version: SAMPLE_CUSTOMER_1.version,
        imageFileId1: '55002',
        imageFileId2: '55001',
      })
    );

    // 独立清空图片 1 不影响图片 2
    await formExposed2!.showDetail(SAMPLE_CUSTOMER_1.id);
    await settle();
    formExposed2!.handleImageChange(1, []);
    expect(formExposed2!.draft.imageFileId1).toBeNull();
    expect(formExposed2!.draft.imageFileId2).toBe('55002');
    expect(formExposed2!.imageFileList1).toEqual([]);
    expect(formExposed2!.imageFileList2).toHaveLength(1);

    app2.unmount();
  });

  it('加载客户详情时立即提示，切换期间不显示上条客户或新建表单，也无法提交', async () => {
    let form: CustomerFormExposed | null = null;
    const root = node('root');
    const app = createTestApp(
      defineComponent({
        setup: () => () => h(CustomerForm, { ref: (el: unknown) => (form = el as CustomerFormExposed | null) }),
      })
    );
    app.mount(root);
    const panel = () => findNode(root, (item) => item.type === 'record-panel');
    for (const record of [SAMPLE_CUSTOMER_1, SAMPLE_CUSTOMER_2]) {
      let finish!: () => void;
      queryDetailMock.mockReturnValueOnce(new Promise((resolve) => { finish = () => resolve(ok(record)); }));
      const opened = form!.showDetail(record.id);
      await settle();
      expect(panel()?.props).toMatchObject({ title: '客户档案详情', busy: true });
      expect(findNode(root, (item) => item.type === 'a-form')).toBeUndefined();
      expect(findNode(root, (item) => item.type === 'a-spin')?.props.tip).toBe('正在加载客户资料');
      expect(await form!.handleSave()).toBe(false);
      finish();
      await opened;
      await settle();
      expect(panel()?.props.busy).toBe(false);
      expect(findNode(root, (item) => item.type === 'a-form')).toBeDefined();
    }
    expect(updateMock).not.toHaveBeenCalled();
    expect(createMock).not.toHaveBeenCalled();
    app.unmount();
  });

  it('外部客户按原档权限保存差异，来源标识不回传，字段只读和已审限制仍生效', async () => {
    const imported = { ...SAMPLE_CUSTOMER_2, sourceTenantId: 'DEMO', sourceId: 'C01' };
    permState.readonlyFields.add('customer.code');
    let form: CustomerFormExposed | null = null;
    const root = node('root');
    const app = createTestApp(
      defineComponent({
        setup: () => () => h(CustomerForm, { ref: (el: unknown) => (form = el as CustomerFormExposed | null) }),
      })
    );
    app.mount(root);
    queryDetailMock.mockResolvedValueOnce(ok(imported));
    await form!.showDetail(imported.id);
    await settle();
    expect(findNode(root, (item) => item.type === 'record-panel')?.props.title).toBe(`编辑客户档案 · ${imported.name}`);
    expect(findNode(root, (item) => item.props.placeholder === '请输入客户编码')?.props.disabled).toBe(true);
    form!.draft.code = '不可改码';
    form!.draft.remark = '本地维护';
    await form!.handleSave();
    expect(updateMock).toHaveBeenCalledWith({ id: imported.id, version: imported.version, remark: '本地维护' });

    queryDetailMock.mockResolvedValueOnce(ok({ ...imported, checkState: CUSTOMER_AUDIT_STATE_ENUM.CHECKED.value }));
    await form!.showDetail(imported.id);
    await settle();
    expect(findNode(root, (item) => item.type === 'record-panel')?.props.title).toBe(`客户档案详情 · ${imported.name}`);
    expect(findNodes(root, (item) => item.type === 'a-button' && content(item).includes('保存'))).toHaveLength(0);
    expect(await form!.handleSave()).toBe(false);
    expect(updateMock).toHaveBeenCalledTimes(1);
    app.unmount();
  });

  it('外部客户缺少原档修改权限时只能查看', async () => {
    permState.permissions.delete('customer:archive:update');
    queryDetailMock.mockResolvedValueOnce(ok({ ...SAMPLE_CUSTOMER_2, sourceTenantId: 'DEMO' }));
    let form: CustomerFormExposed | null = null;
    const root = node('root');
    const app = createTestApp(
      defineComponent({
        setup: () => () => h(CustomerForm, { ref: (el: unknown) => (form = el as CustomerFormExposed | null) }),
      })
    );
    app.mount(root);
    await form!.showDetail(SAMPLE_CUSTOMER_2.id);
    await settle();
    expect(findNode(root, (item) => item.props.placeholder === '请输入客户编码')?.props.disabled).toBe(true);
    expect(await form!.handleSave()).toBe(false);
    expect(updateMock).not.toHaveBeenCalled();
    app.unmount();
  });

  it('外部客户可与本地客户调序，启停和两级审核按当前状态开放', async () => {
    const active = { ...SAMPLE_CUSTOMER_1, sourceTenantId: 'DEMO' };
    const checked = {
      ...SAMPLE_CUSTOMER_2,
      id: '1933058779095908009',
      sourceTenantId: 'DEMO',
      status: CUSTOMER_STATUS_ENUM.DISABLED.value,
      checkState: CUSTOMER_AUDIT_STATE_ENUM.CHECKED.value,
    };
    const approved = { ...checked, id: '1933058779095908010', financeState: CUSTOMER_FINANCE_STATE_ENUM.CHECKED.value };
    const rows = [active, SAMPLE_CUSTOMER_2, checked, approved];
    queryPageMock.mockResolvedValue(ok({ pageNum: 1, pageSize: 10, total: rows.length, pages: 1, list: rows }));
    const root = node('root');
    const app = createTestApp(CustomerList);
    app.mount(root);
    await settle();
    const rowProps = findNode(root, (item) => item.type === 'record-table')?.props.customRow as (
      row: CustomerArchiveVO, index: number
    ) => { onClick: (e: unknown) => void };
    const disabled = (name: string) => findNode(root, (item) => item.type === 'a-button' && content(item).trim() === name)?.props.disabled;
    rowProps(active, 0).onClick({ target: null, detail: 1 });
    await settle();
    expect(disabled('下移')).toBe(false);
    expect(disabled('停用')).toBe(false);
    expect(disabled('启用')).toBe(true);
    expect(disabled('批量审核')).toBe(false);
    expect(disabled('批量财审')).toBe(true);
    rowProps(checked, 2).onClick({ target: null, detail: 1 });
    await settle();
    expect(disabled('启用')).toBe(false);
    expect(disabled('上移')).toBe(true);
    expect(disabled('批量撤审')).toBe(false);
    expect(disabled('批量财审')).toBe(false);
    rowProps(approved, 3).onClick({ target: null, detail: 1 });
    await settle();
    expect(disabled('批量撤审')).toBe(true);
    expect(disabled('批量撤财审')).toBe(false);
    app.unmount();
  });

  it('定位客户甲并单勾乙时，详情、调序都取乙，多勾后禁用单条操作', async () => {
    const root = node('root');
    const app = createTestApp(CustomerList);
    app.mount(root);
    await settle();
    const table = () => findNode(root, (item) => item.type === 'record-table')!.props;
    const button = (label: string) => findNode(root, (item) => item.type === 'a-button' && content(item).trim() === label)!.props;
    const check = async (...ids: string[]) => {
      (table().rowSelection as { onChange: (ids: Id[]) => void }).onChange(ids);
      await settle();
    };
    const focus = table().customRow as (item: CustomerArchiveVO) => { onClick: (event: unknown) => void };
    focus(SAMPLE_CUSTOMER_1).onClick({ target: null, detail: 1 });
    await settle();
    await check(SAMPLE_CUSTOMER_1.id, SAMPLE_CUSTOMER_2.id);
    for (const label of ['上移', '下移', '详情']) expect(button(label).disabled).toBe(true);
    await check(SAMPLE_CUSTOMER_2.id);
    expect(button('上移').disabled).toBe(false);
    expect(button('下移').disabled).toBe(true);
    await (button('上移').onClick as () => Promise<void>)();
    await settle();
    expect(changeOrderMock).toHaveBeenCalledWith(expect.objectContaining({
      currentTarget: { id: SAMPLE_CUSTOMER_2.id, version: SAMPLE_CUSTOMER_2.version },
      adjacentTarget: { id: SAMPLE_CUSTOMER_1.id, version: SAMPLE_CUSTOMER_1.version },
    }));
    await check(SAMPLE_CUSTOMER_2.id);
    queryDetailMock.mockResolvedValueOnce(ok(SAMPLE_CUSTOMER_2));
    await (button('详情').onClick as () => Promise<void>)();
    await settle();
    expect(queryDetailMock).toHaveBeenCalledWith(SAMPLE_CUSTOMER_2.id);
    app.unmount();
  });

  it('客户确认框拒绝跨会话、撤权、选行和版本变化，页面关闭后不再提交', async () => {
    permState.permissions = VueRuntime.reactive(new Set(permState.permissions));
    permState.readonlyFields = VueRuntime.reactive(new Set<string>());
    const active = { ...SAMPLE_CUSTOMER_1, sourceTenantId: 'DEMO' };
    const other = { ...active, id: '1933058779095908011' };
    const checked = { ...active, id: '1933058779095908012', checkState: CUSTOMER_AUDIT_STATE_ENUM.CHECKED.value };
    const rows = [active, other, checked];
    queryPageMock.mockResolvedValue(ok({ pageNum: 1, pageSize: 10, total: rows.length, pages: 1, list: rows }));
    const root = node('root');
    const app = createTestApp(CustomerList);
    app.mount(root);
    await settle();
    const rowProps = findNode(root, (item) => item.type === 'record-table')?.props.customRow as (
      row: CustomerArchiveVO, index: number
    ) => { onClick: (e: unknown) => void };
    const choose = async (index: number) => {
      rowProps(rows[index], index).onClick({ target: null, detail: 1 });
      await settle();
    };
    const ask = (label: string): (() => Promise<void>) => {
      const button = findNode(root, (item) => item.type === 'a-button' && content(item).trim() === label);
      const count = modalConfirmMock.mock.calls.length;
      (button?.props.onClick as () => void)();
      expect(modalConfirmMock).toHaveBeenCalledTimes(count + 1);
      return modalConfirmMock.mock.calls[count][0].onOk;
    };
    await choose(0);
    const previousSession = ask('停用');
    advanceSession();
    await previousSession();
    const lostField = ask('停用');
    permState.readonlyFields.add('customer.status');
    await lostField();
    permState.readonlyFields.delete('customer.status');
    const changedRow = ask('批量审核');
    await choose(1);
    await changedRow();
    const changedVersion = ask('批量审核');
    other.version += 1;
    await changedVersion();
    await choose(2);
    const lostPermission = ask('批量财审');
    permState.permissions.delete('customer:archive:financeApprove');
    await lostPermission();
    permState.permissions.add('customer:archive:financeApprove');
    await settle();
    expect(changeFinanceApprovalMock).not.toHaveBeenCalled();
    await ask('批量财审')();
    expect(changeFinanceApprovalMock).toHaveBeenCalledWith({ targets: [{ id: checked.id, version: checked.version }], approved: true });
    await choose(2);
    const staleBox = ask('批量财审');
    app.unmount();
    await staleBox();
    expect(changeStatusMock).not.toHaveBeenCalled();
    expect(changeApprovalMock).not.toHaveBeenCalled();
    expect(changeFinanceApprovalMock).toHaveBeenCalledTimes(1);
  });

  it('自动生成的客户编码仍可按修改权编辑，提交时保留前导零', async () => {
    let form: CustomerFormExposed | null = null;
    const root = node('root');
    const app = createTestApp(
      defineComponent({
        setup: () => () => h(CustomerForm, { ref: (el: unknown) => (form = el as CustomerFormExposed | null) }),
      })
    );
    app.mount(root);
    queryDetailMock.mockResolvedValueOnce(ok(SAMPLE_CUSTOMER_2));
    await form!.showDetail(SAMPLE_CUSTOMER_2.id);
    await settle();
    expect(findNodes(root, (item) => item.props.placeholder === '请输入客户编码')[0]?.props.disabled).toBe(false);
    form!.draft.code = '00CU-新';
    await form!.handleSave();
    expect(updateMock).toHaveBeenCalledWith({ id: SAMPLE_CUSTOMER_2.id, version: SAMPLE_CUSTOMER_2.version, code: '00CU-新' });
    app.unmount();
  });

  it('表单页：审核锁与加工厂生成锁行为正确；变更记录切档丢弃迟到响应；防连点与结果未明不自动重试', async () => {
    let formExposed: CustomerFormExposed | null = null;
    const root = node('root');
    const app = createTestApp(
      defineComponent({
        setup() {
          return () => h(CustomerForm, { ref: (el: unknown) => (formExposed = el as CustomerFormExposed | null) });
        },
      })
    );
    app.mount(root);

    // 1. 已业务审核锁定全表单，不发保存请求
    queryDetailMock.mockResolvedValueOnce(ok({ ...SAMPLE_CUSTOMER_1, checkState: 1 }));
    await formExposed!.showDetail(SAMPLE_CUSTOMER_1.id);
    await settle();
    expect(findNodes(root, (item) => item.type === 'a-button' && content(item).includes('保存'))).toHaveLength(0);
    expect(await formExposed!.handleSave()).toBe(false);
    expect(updateMock).not.toHaveBeenCalled();

    // 2. 加工厂生成客户禁改编码与名称，但允许改备注
    queryDetailMock.mockResolvedValueOnce(ok({ ...SAMPLE_CUSTOMER_1, isFactoryGenCustomer: 1 }));
    await formExposed!.showDetail(SAMPLE_CUSTOMER_1.id);
    await settle();
    const tips = findNodes(root, (item) => item.type === 'p' && content(item).includes('加工厂生成客户'));
    expect(tips).toHaveLength(2);
    formExposed!.draft.code = 'TRY-HACK';
    formExposed!.draft.name = 'TRY-HACK-NAME';
    formExposed!.draft.remark = '加工厂客户备注更新';
    await formExposed!.handleSave();
    expect(updateMock).toHaveBeenCalledWith({
      id: SAMPLE_CUSTOMER_1.id,
      version: SAMPLE_CUSTOMER_1.version,
      remark: '加工厂客户备注更新',
    });

    // 3. 变更记录包装分页与切档丢弃迟到响应
    queryDetailMock.mockResolvedValueOnce(ok(SAMPLE_CUSTOMER_1));
    await formExposed!.showDetail(SAMPLE_CUSTOMER_1.id);
    await settle();
    formExposed!.openLogPanel();
    await settle();
    const logComp = findNode(root, (item) => item.type === 'data-change-log');
    expect(logComp?.props.targetDataId).toBe(SAMPLE_CUSTOMER_1.id);
    expect(logComp?.props.businessType).toBe(6);

    let resolveLateLog!: (val: ResponseModel<PageResultModel<CustomerLogVO>>) => void;
    queryLogsMock.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolveLateLog = res;
        })
    );
    const latePromise = formExposed!.handleQueryLogs({ pageNum: 1, pageSize: 10 });

    // 切到客户 2，使客户 1 的在途日志请求失效
    queryDetailMock.mockResolvedValueOnce(ok(SAMPLE_CUSTOMER_2));
    await formExposed!.showDetail(SAMPLE_CUSTOMER_2.id);
    resolveLateLog(
      ok({
        pageNum: 1,
        pageSize: 10,
        total: 1,
        pages: 1,
        list: [{ id: '9999', targetDataId: SAMPLE_CUSTOMER_1.id, businessType: 6, changeSummary: '过期日志' }],
      })
    );
    expect(await latePromise).toBeUndefined();

    // 4. 防连点（异步校验前即置位 saving）与结果未明（30004）提示刷新核对且不自动重试
    await formExposed!.showCreate();
    formExposed!.draft.name = '新测试客户';
    let releaseValidate!: () => void;
    formValidateState.impl = () =>
      new Promise((res) => {
        releaseValidate = () => res(true);
      });
    createMock.mockRejectedValueOnce({ code: 30004, msg: '超时' });

    const firstSave = formExposed!.handleSave();
    expect(formExposed!.saving).toBe(true);
    // 校验尚未完成时第二次点击直接拦截
    expect(await formExposed!.handleSave()).toBe(false);
    releaseValidate();
    expect(await firstSave).toBe(false);
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(formExposed!.saving).toBe(false);
    await settle();
    const alertNode = findNode(root, (item) => item.type === 'a-alert' && String(item.props.message).includes('请求结果未知'));
    expect(alertNode).toBeTruthy();

    app.unmount();
  });
});
