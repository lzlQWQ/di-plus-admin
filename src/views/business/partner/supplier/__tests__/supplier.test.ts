/*
 * 往来单位供应商档案管理端组件与契约单元测试
 *
 * @author lzl
 * @since 2026-12-23
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as VueRuntime from 'vue';
import { defineComponent, h, ssrContextKey } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, content, node, renderer, settle } from '/@/test-utils/renderer';
import { advanceSession, unbindTabSession } from '/@/lib/session-response';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type {
  PartnerConfigurationVO,
  PartnerSupplierAttachmentVO,
  PartnerSupplierPayTypeVO,
  PartnerSupplierVO,
} from '/@/api/business/partner/supplier/supplier-model';
import SupplierList from '../list.vue';
import SupplierForm from '../form.vue';
import SupplierPayTypes from '../components/pay-types.vue';
import SupplierAttachments from '../components/attachments.vue';
import ArchiveImport from '../components/archive-import.vue';

const showProfile = vi.hoisted(() => vi.fn());
vi.mock('/@/views/business/srm/profile/form.vue', async () => {
  const { defineComponent: component, h: render } = await import('vue');
  return {
    __esModule: true,
    default: component({
      emits: ['reloadList'],
      setup(_, { expose, emit }) {
        expose({ open: false, showModal: showProfile });
        return () => render('profile-editor', { onSaved: () => emit('reloadList') });
      },
    }),
  };
});

const {
  queryConfigurationMock,
  queryPageMock,
  queryDetailMock,
  createMock,
  updateMock,
  changeStatusMock,
  changeExtensionMock,
  changeOrderMock,
  changeApprovalMock,
  changeFinanceApprovalMock,
  changeAttachmentApprovalMock,
  queryPayTypesMock,
  createPayTypesMock,
  updatePayTypesMock,
  deletePayTypesMock,
  queryAttachmentsMock,
  createAttachmentsMock,
  updateAttachmentsMock,
  deleteAttachmentsMock,
  exportExcelMock,
  exportTranslationsMock,
  helpDocQueryMock,
  roleQueryAllMock,
  accountShowSelectModalMock,
  messageWarningMock,
  messageSuccessMock,
  messageInfoMock,
  modalConfirmMock,
  permState,
  dictDataState,
} = vi.hoisted(() => ({
  queryConfigurationMock: vi.fn(),
  queryPageMock: vi.fn(),
  queryDetailMock: vi.fn(),
  createMock: vi.fn(),
  updateMock: vi.fn(),
  changeStatusMock: vi.fn(),
  changeExtensionMock: vi.fn(),
  changeOrderMock: vi.fn(),
  changeApprovalMock: vi.fn(),
  changeFinanceApprovalMock: vi.fn(),
  changeAttachmentApprovalMock: vi.fn(),
  queryPayTypesMock: vi.fn(),
  createPayTypesMock: vi.fn(),
  updatePayTypesMock: vi.fn(),
  deletePayTypesMock: vi.fn(),
  queryAttachmentsMock: vi.fn(),
  createAttachmentsMock: vi.fn(),
  updateAttachmentsMock: vi.fn(),
  deleteAttachmentsMock: vi.fn(),
  exportExcelMock: vi.fn(),
  exportTranslationsMock: vi.fn(),
  helpDocQueryMock: vi.fn(),
  roleQueryAllMock: vi.fn(),
  accountShowSelectModalMock: vi.fn(),
  messageWarningMock: vi.fn(),
  messageSuccessMock: vi.fn(),
  messageInfoMock: vi.fn(),
  modalConfirmMock: vi.fn((opts: { onOk?: () => void; onCancel?: () => void }) => opts.onOk?.()),
  permState: {
    version: 0,
    grantedPermissions: new Set<string>(),
    viewFields: new Set<string>(),
    editFields: new Set<string>(),
    bump: () => {},
  },
  dictDataState: {
    partner_pay_type: [
      { id: '9001', dataLabel: '月结30天', dataValue: 'M30', disabledFlag: false },
      { id: '9002', dataLabel: '现结', dataValue: 'CASH', disabledFlag: false },
      { id: '9003', dataLabel: '停用付款', dataValue: 'OLD', disabledFlag: true },
    ],
  } as Record<string, Array<{ id: string; dataLabel: string; dataValue: string; disabledFlag: boolean }>>,
}));

vi.mock('vue-router', () => ({
  useRoute: () => ({ meta: { id: '30013' } }),
  useRouter: () => ({ resolve: (target: unknown) => ({ href: JSON.stringify(target) }) }),
}));

vi.mock('/@/utils/local-util', () => ({
  localRead: vi.fn(() => ''),
  localSave: vi.fn(),
  localRemove: vi.fn(),
  localClear: vi.fn(),
}));

vi.mock('/@/store/modules/system/app-config', () => ({
  useAppConfigStore: () => ({ startFullScreen: vi.fn(), exitFullScreen: vi.fn() }),
}));

vi.mock('/@/api/business/partner/supplier/supplier-api', () => ({
  supplierApi: {
    queryConfiguration: queryConfigurationMock,
    queryPage: queryPageMock,
    queryDetail: queryDetailMock,
    create: createMock,
    update: updateMock,
    changeStatus: changeStatusMock,
    changeExtension: changeExtensionMock,
    changeOrder: changeOrderMock,
    changeApproval: changeApprovalMock,
    changeFinanceApproval: changeFinanceApprovalMock,
    changeAttachmentApproval: changeAttachmentApprovalMock,
    queryPayTypes: queryPayTypesMock,
    createPayTypes: createPayTypesMock,
    updatePayTypes: updatePayTypesMock,
    deletePayTypes: deletePayTypesMock,
    queryAttachments: queryAttachmentsMock,
    createAttachments: createAttachmentsMock,
    updateAttachments: updateAttachmentsMock,
    deleteAttachments: deleteAttachmentsMock,
    exportExcel: exportExcelMock,
    exportTranslations: exportTranslationsMock,
  },
  supplierImportApi: {
    downloadTemplate: vi.fn(),
    importExcel: vi.fn(),
    importRows: vi.fn(),
  },
  supplierTranslationImportApi: {
    downloadTemplate: vi.fn(),
    importExcel: vi.fn(),
    importRows: vi.fn(),
  },
}));

vi.mock('/@/api/support/help-doc-api', () => ({
  helpDocApi: {
    queryListByRelation: helpDocQueryMock,
  },
}));

vi.mock('/@/api/system/role-api', () => ({
  roleApi: {
    queryAll: roleQueryAllMock,
  },
}));

vi.mock('/@/views/business/srm/profile/components/profile-actions.vue', () => ({
  __esModule: true,
  default: { name: 'ProfileActions', render: () => null },
}));

vi.mock('/@/store/modules/system/user', async () => {
  const { reactive: makeReactive } = await import('vue');
  const reactivePerm = makeReactive(permState);
  permState.bump = () => {
    reactivePerm.version += 1;
  };
  return {
    useUserStore: () => ({
      get permissionsReady() {
        void reactivePerm.version;
        return true;
      },
      hasPermission: (code: string) => {
        void reactivePerm.version;
        return reactivePerm.grantedPermissions.has(code);
      },
      canViewField: (resource: string, field: string) => {
        void reactivePerm.version;
        return reactivePerm.viewFields.has(`${resource}.${field}`);
      },
      canEditField: (resource: string, field: string) => {
        void reactivePerm.version;
        return reactivePerm.editFields.has(`${resource}.${field}`);
      },
    }),
  };
});

vi.mock('/@/store/modules/system/dict', () => ({
  useDictStore: () => ({
    getDictData: (code: string) => dictDataState[code] ?? [],
  }),
}));

vi.mock('/@/lib/error-reporter', () => ({
  errorReporter: { captureError: vi.fn() },
}));

vi.mock('/@/lib/axios', async () => (await import('/@/test-utils/empty-page-fields')).emptyPageFields());
vi.mock('ant-design-vue', () => ({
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
    useToken: () => ({ token: { value: {} } }),
  },
}));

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
      props: ['open', 'title', 'dirty', 'busy', 'navigation'],
      emits: ['close'],
      setup(props, { slots, emit, expose }) {
        expose({ requestClose: async () => true });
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
      props: ['columns', 'dataSource', 'loading', 'rowKey', 'customRow', 'rowSelection', 'query'],
      emits: ['queryChange'],
      setup(props, { slots }) {
        return () =>
          createH(
            'record-table',
            { columns: props.columns, dataSource: props.dataSource, loading: props.loading },
            [
              ...(props.columns || []).map((col: { dataIndex: string; title?: string }) =>
                createH('record-header-cell', { field: col.dataIndex }, [
                  slots.headerCell?.({ column: col, title: col.title }) ?? col.title ?? '',
                ])
              ),
              ...(props.dataSource || []).map((row: Record<string, unknown>, rowIndex: number) =>
                createH(
                  'record-row',
                  {
                    rowId: row.id ?? row.localKey,
                    onClick: () => props.customRow?.(row, rowIndex)?.onClick?.({ detail: 1 }),
                    onSelect: () => props.rowSelection?.onChange?.([row.id ?? row.localKey], [row]),
                  },
                  (props.columns || []).map((col: { dataIndex: string }) =>
                    createH('record-cell', { field: col.dataIndex }, [
                      slots.bodyCell?.({ column: col, record: row, index: rowIndex }) ?? String(row[col.dataIndex] ?? ''),
                    ])
                  )
                )
              ),
            ]
          );
      },
    }),
  };
});

vi.mock('/@/components/system/common-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      props: ['type', 'value'],
      emits: ['update:value'],
      setup(props, { emit }) {
        return () => createH('common-select', {
          type: props.type, value: props.value, onPick: (value?: Id) => emit('update:value', value),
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
      props: ['dictCode', 'useId', 'value', 'mode', 'disabled', 'placeholder', 'width'],
      emits: ['update:value', 'change'],
      setup(props, { emit }) {
        return () =>
          createH('dict-select', {
            dictCode: props.dictCode,
            value: props.value,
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

vi.mock('/@/components/support/file-upload/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'FileUpload',
      props: ['buttonText', 'multiple', 'folder', 'disabled', 'defaultFileList', 'listType', 'maxUploadSize', 'businessId'],
      emits: ['change', 'uploaded'],
      setup(props, { emit }) {
        return () =>
          createH('file-upload', {
            buttonText: props.buttonText,
            multiple: props.multiple,
            folder: props.folder,
            disabled: props.disabled,
            onMockUpload: (file: unknown) => {
              emit('uploaded', file);
              emit('change', [file]);
            },
          });
      },
    }),
  };
});

vi.mock('/@/components/support/file-preview/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'FilePreview',
      props: ['fileList', 'type'],
      setup(props) {
        return () => createH('file-preview', { fileList: props.fileList });
      },
    }),
  };
});

vi.mock('/@/components/support/excel-import/ExcelImport.vue', async () => {
  const { defineComponent: dc, h: createH, ref: makeRef } = await import('vue');
  return {
    default: dc({
      name: 'ExcelImport',
      props: ['title', 'columns', 'api'],
      emits: ['success'],
      setup(props, { expose }) {
        const opened = makeRef(false);
        expose({
          open: () => {
            opened.value = true;
          },
        });
        return () => createH('excel-import', { title: props.title, opened: opened.value, columnCount: props.columns?.length });
      },
    }),
  };
});

vi.mock('/@/views/business/partner/category/components/category-tree.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'CategoryTree',
      props: ['archiveType', 'editable', 'selectedId', 'disabled'],
      emits: ['select', 'refresh'],
      setup(props, { emit }) {
        return () =>
          createH('category-tree', {
            archiveType: props.archiveType,
            editable: props.editable,
            onSelectCategory: (id: Id | null) => emit('select', { id, node: null, descendantIds: id ? [id] : [] }),
          });
      },
    }),
  };
});

vi.mock('/@/components/framework/enum-tag/index.vue', () => ({ default: 'enum-tag' }));
vi.mock('/@/views/business/material/item/components/supplier-materials.vue', async () => {
  const { h: render } = await import('vue');
  return { __esModule: true, default: { inheritAttrs: false, setup: (_: unknown, { attrs }: { attrs: Record<string, unknown> }) =>
    () => render('supplier-materials', attrs) } };
});
vi.mock('/@/views/business/partner/account/list.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'AccountList',
      props: ['archiveType', 'mode', 'archiveId', 'archiveVersion', 'extensionVersion', 'readonly', 'archiveEditable'],
      emits: ['updated', 'selectBankName'],
      setup(props, { emit, expose }) {
        expose({
          showSelectModal: accountShowSelectModalMock,
          canOpenSupplierAccountPicker: () => true,
          requestClose: async () => true,
        });
        return () =>
          createH('account-list', {
            archiveType: props.archiveType,
            mode: props.mode,
            archiveId: props.archiveId,
            readonly: props.readonly,
            extensionVersion: props.extensionVersion,
            onMockPickBank: (bankName: string) => emit('selectBankName', bankName),
            onMockUpdated: () => emit('updated'),
          });
      },
    }),
  };
});

vi.mock('/@/views/business/partner/archive/components/archive-log.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'ArchiveLog',
      props: ['archiveType', 'archiveId'],
      setup(props) {
        return () => createH('archive-log', { archiveType: props.archiveType, archiveId: props.archiveId });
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

ensureClientRender(SupplierList as Record<string, any>, '../list.vue');
ensureClientRender(SupplierForm as Record<string, any>, '../form.vue');
ensureClientRender(SupplierPayTypes as Record<string, any>, '../components/pay-types.vue');
ensureClientRender(SupplierAttachments as Record<string, any>, '../components/attachments.vue');
ensureClientRender(ArchiveImport as Record<string, any>, '../components/archive-import.vue');

const passthrough = (tag: string) =>
  defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      return () =>
        h(tag, attrs, [
          ...(slots.default?.() || []),
          ...(slots.extra?.() || []),
          ...(slots.footer?.() || []),
        ]);
    },
  });

const stubComponents: Record<string, unknown> = {
  'a-card': passthrough('a-card'),
  'a-form': defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots, expose }) {
      expose({ validate: async () => {}, clearValidate: () => {} });
      return () => h('a-form', attrs, slots.default?.());
    },
  }),
  'a-form-item': passthrough('a-form-item'),
  'a-row': passthrough('a-row'),
  'a-col': passthrough('a-col'),
  'a-space': passthrough('a-space'),
  'a-button': defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      return () => h('a-button', attrs, slots.default?.());
    },
  }),
  'a-input': passthrough('a-input'),
  'a-input-group': passthrough('a-input-group'),
  'a-input-number': passthrough('a-input-number'),
  'a-textarea': passthrough('a-textarea'),
  'a-select': passthrough('a-select'),
  'a-tree-select': passthrough('a-tree-select'),
  'a-switch': passthrough('a-switch'),
  'a-checkbox': passthrough('a-checkbox'),
  'a-tag': passthrough('a-tag'),
  'a-alert': passthrough('a-alert'),
  'a-empty': passthrough('a-empty'),
  'a-result': passthrough('a-result'),
  'a-spin': passthrough('a-spin'),
  'a-divider': passthrough('a-divider'),
  'a-descriptions': passthrough('a-descriptions'),
  'a-descriptions-item': passthrough('a-descriptions-item'),
  'a-tabs': passthrough('a-tabs'),
  'a-tab-pane': passthrough('a-tab-pane'),
  'a-pagination': passthrough('a-pagination'),
  'a-modal': defineComponent({
    inheritAttrs: false,
    props: ['open', 'title'],
    setup(props, { attrs, slots }) {
      return () => (props.open ? h('a-modal', { ...attrs, title: props.title }, [slots.default?.(), slots.footer?.()]) : null);
    },
  }),
  'a-list': passthrough('a-list'),
  'a-list-item': passthrough('a-list-item'),
};

function okResponse<T>(data: T): ResponseModel<T> {
  return { code: 0, msg: 'ok', ok: true, dataType: 1, data };
}

function defaultConfiguration(overrides: Partial<PartnerConfigurationVO> = {}): PartnerConfigurationVO {
  return {
    autoCodeEnabled: true,
    allowDuplicateName: false,
    useIntl: false,
    certificateEnabled: false,
    importEnabled: true,
    translationImportEnabled: false,
    importColumns: [],
    importRequiredColumns: [],
    translationColumns: [],
    translationRequiredColumns: [],
    ...overrides,
  };
}

function makeSupplier(overrides: Partial<PartnerSupplierVO> = {}): PartnerSupplierVO {
  return {
    id: '1933058779095904301',
    version: 2,
    extensionVersion: 1,
    archiveType: 1,
    code: 'PS202612230001',
    name: '华盛面料供应商',
    shortName: '华盛面料',
    supplierType: 1,
    sortOrder: 10,
    status: 1,
    checkState: 0,
    financeState: 0,
    filesState: 0,
    contactName: '张三',
    contactPhone: '13800001111',
    bankName1: '招商银行深圳分行',
    bankAccount1: '6225880011223344',
    taxRate: '13.0000',
    invoiceTax: '6.5000',
    purchasePeriod: '7.50',
    discountRate: '98.5000',
    score: '95.25',
    extendStr1: '原备用1',
    remark: '正常合作',
    ...overrides,
  };
}

function grantFullSupplierAccess() {
  permState.grantedPermissions.clear();
  permState.viewFields.clear();
  permState.editFields.clear();

  [
    'partner:supplier:query',
    'partner:supplier:detail',
    'partner:supplier:create',
    'partner:supplier:update',
    'partner:supplier:rename',
    'partner:supplier:enable',
    'partner:supplier:disable',
    'partner:supplier:extension',
    'partner:supplier:up',
    'partner:supplier:down',
    'partner:supplier:approve',
    'partner:supplier:revoke',
    'partner:supplier:financeApprove',
    'partner:supplier:financeRevoke',
    'partner:supplier:attachmentApprove',
    'partner:supplier:attachmentRevoke',
    'partner:supplier:import',
    'partner:supplier:export',
    'partner:supplier:translationImport',
    'partner:supplier:translationExport',
    'partner:supplier:accountQuery',
    'partner:supplier:payTypeQuery',
    'partner:supplier:payTypeUpdate',
    'partner:supplier:attachmentList',
    'partner:supplier:attachmentQuery',
    'partner:supplier:attachmentUpdate',
    'partner:supplier:logQuery',
    'partner:supplier:settings',
    'partner:supplier:manual',
    'support:file:upload',
  ].forEach((code) => permState.grantedPermissions.add(code));

  [
    'code',
    'externalCode',
    'name',
    'shortName',
    'supplierType',
    'supplierCategory',
    'categoryIds',
    'sortOrder',
    'nameTw',
    'nameEn',
    'nameVi',
    'nameJa',
    'status',
    'checkState',
    'checkTime',
    'financeState',
    'financeName',
    'financeTime',
    'filesState',
    'filesName',
    'filesTime',
    'contactName',
    'contactPhone',
    'address',
    'payee',
    'bankName1',
    'bankAccount1',
    'payTypeId',
    'invoiceTypeId',
    'taxRate',
    'invoiceTax',
    'purchasePeriod',
    'discountRate',
    'score',
    'enterpriseTaxNumber',
    'deliveryType',
    'extendStr1',
    'extendStr2',
    'extendStr3',
    'remark',
    'pcRoleIds',
    'otherContactSlot',
    'otherContactName',
    'imageFileId1',
    'attachmentFileId',
    'createTime',
    'updateTime',
  ].forEach((field) => {
    permState.viewFields.add(`partnerSupplier.${field}`);
    permState.editFields.add(`partnerSupplier.${field}`);
  });
  permState.viewFields.add('systemUser.realName');
  permState.viewFields.add('partnerAccount.bankName');

  ['sortOrder', 'name', 'isDefault', 'remark', 'createTime', 'updateTime'].forEach((field) => {
    permState.viewFields.add(`partnerSupplierPayType.${field}`);
    permState.editFields.add(`partnerSupplierPayType.${field}`);
  });
  ['sortOrder', 'name', 'fileId', 'isErect', 'remark', 'uploadTime', 'updateTime'].forEach((field) => {
    permState.viewFields.add(`partnerSupplierAttachment.${field}`);
    permState.editFields.add(`partnerSupplierAttachment.${field}`);
  });

  permState.bump();
}

function mountComponent(component: unknown, props: Record<string, unknown> = {}) {
  const root = node('root');
  const app = renderer.createApp(component as never, props);
  app.config.warnHandler = () => {};
  app.provide(ssrContextKey, { modules: new Set() });
  Object.entries(stubComponents).forEach(([name, comp]) => app.component(name, comp as never));
  const vm = app.mount(root) as unknown as Record<string, unknown>;
  return { root, vm, unmount: () => app.unmount() };
}

describe('供应商档案管理端组件与契约测试', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    unbindTabSession();
    grantFullSupplierAccess();
    queryConfigurationMock.mockResolvedValue(okResponse(defaultConfiguration()));
    queryPageMock.mockResolvedValue(
      okResponse<PageResultModel<PartnerSupplierVO>>({
        pageNum: 1,
        pageSize: 10,
        total: 2,
        pages: 1,
        list: [
          makeSupplier({ id: '1933058779095904301', code: 'PS001', name: '华盛面料', sortOrder: 10 }),
          makeSupplier({ id: '1933058779095904302', code: 'PS002', name: '锦绣辅料', sortOrder: 20, supplierType: 2 }),
        ],
      })
    );
    queryDetailMock.mockResolvedValue(okResponse(makeSupplier()));
    changeStatusMock.mockResolvedValue(okResponse(undefined));
    changeExtensionMock.mockResolvedValue(okResponse(undefined));
    changeOrderMock.mockResolvedValue(okResponse(undefined));
    changeApprovalMock.mockResolvedValue(okResponse(undefined));
    changeFinanceApprovalMock.mockResolvedValue(okResponse(undefined));
    changeAttachmentApprovalMock.mockResolvedValue(okResponse(undefined));
    exportExcelMock.mockResolvedValue(undefined);
    exportTranslationsMock.mockResolvedValue(undefined);
    helpDocQueryMock.mockResolvedValue(okResponse([{ id: '701', title: '供应商维护指引' }]));
    roleQueryAllMock.mockResolvedValue(okResponse([{ id: '501', roleName: '采购专员' }]));
  });

  afterEach(() => {
    unbindTabSession();
  });

  it('仅勾选一行即可打开该行详情，勾选优先于其他当前行', async () => {
    const { root, unmount } = mountComponent(SupplierList);
    await settle();
    const rows = all(root).filter((item) => item.type === 'record-row');
    (rows[0].props.onClick as () => void)();
    await settle();
    (rows[1].props.onSelect as () => void)();
    await settle();
    const button = all(root).find((item) => item.type === 'a-button' && content(item).trim() === '详情');
    expect(button?.props.disabled).toBe(false);
    await (button!.props.onClick as () => Promise<void>)();
    await settle();
    expect(queryDetailMock).toHaveBeenCalledWith(rows[1].props.rowId);
    unmount();
  });

  it.each([
    ['DISPLAY', '当前仅供查看', true],
    ['MATERIAL', '暂不可采购', false],
    ['PURCHASE', '采购仍需符合本地业务规则', false],
    ['SUSPENDED', '已停用', true],
    ['REVOKED', '已撤回', true],
  ] as const)('外部 %s 供应商的主档、账户均只读，物料按核准范围授权', async (externalMode, hint, archiveReadonly) => {
    permState.grantedPermissions.add('material:item:query');
    permState.viewFields.add('materialItem.supplierName');
    const detail = makeSupplier({ externalManaged: true, externalMode });
    queryDetailMock.mockResolvedValue(okResponse(detail));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await vi.dynamicImportSettled();
    await settle();
    expect(all(root).some((n) => n.type === 'a-alert' && String(n.props.message).includes(hint))).toBe(true);
    expect(all(root).find((n) => n.type === 'a-select' && n.props.placeholder === '请选择供货类型')?.props.disabled).toBe(true);
    expect(all(root).find((n) => n.type === 'account-list' && n.props.mode === 'manage')?.props.readonly).toBe(true);
    expect(all(root).find((n) => n.type === 'supplier-materials')?.props['archive-readonly']).toBe(archiveReadonly);
    expect(content(root)).not.toContain('变更供货类型');
    unmount();
  });
  it('失去启停查看权后即使收到外部采购状态也不展示核准范围，不放开本地物料编辑', async () => {
    permState.viewFields.delete('partnerSupplier.status');
    permState.grantedPermissions.add('material:item:query');
    permState.viewFields.add('materialItem.supplierName');
    const detail = makeSupplier({ externalManaged: true, externalMode: 'PURCHASE' });
    queryDetailMock.mockResolvedValue(okResponse(detail));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await vi.dynamicImportSettled();
    await settle();
    expect(all(root).some((n) => n.type === 'a-alert' && String(n.props.message).includes('外部系统维护'))).toBe(true);
    expect(all(root).some((n) => n.type === 'enum-tag' || String(n.props.message).includes('采购'))).toBe(false);
    expect(all(root).find((n) => n.type === 'supplier-materials')?.props['archive-readonly']).toBe(true);
    unmount();
  });
  it('已准入供货类型走资料变更，保存后重读，撤销字段权后不能再次办理，未准入保留直接编辑', async () => {
    permState.grantedPermissions.add('srm:profile:query');
    permState.grantedPermissions.add('srm:profile:change');
    ['archiveType', 'admitted', 'supplyType'].forEach((field) => permState.viewFields.add('srmProfile.' + field));
    permState.editFields.add('srmProfile.supplyType');
    const detail = makeSupplier({ admitted: true });
    queryDetailMock.mockResolvedValue(okResponse(detail));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    const load = vm.openDetail as (id: Id) => Promise<void>;
    await load(detail.id);
    await vi.dynamicImportSettled();
    await settle();
    const change = () => all(root).find((item) => item.type === 'a-button' && content(item).trim() === '变更供货类型');
    const type = () => all(root).find((item) => item.type === 'a-select' && item.props.placeholder === '请选择供货类型');
    expect(type()?.props.disabled).toBe(true);
    expect(change()?.props.disabled).toBe(false);
    const trigger = change()!.props.onClick as () => Promise<void>;
    await trigger();
    expect(showProfile).toHaveBeenCalledWith(1, 'CHANGE', [detail.id]);
    expect(updateMock).not.toHaveBeenCalled();
    queryDetailMock.mockResolvedValue(okResponse({ ...detail, supplierType: 2 }));
    (all(root).find((item) => item.type === 'profile-editor')!.props.onSaved as () => void)();
    await settle();
    expect(type()?.props.value).toBe(2);
    permState.editFields.delete('srmProfile.supplyType');
    permState.bump();
    await settle();
    expect(change()).toBeUndefined();
    await trigger();
    expect(showProfile).toHaveBeenCalledTimes(1);
    queryDetailMock.mockResolvedValue(okResponse({ ...detail, admitted: false }));
    await load(detail.id);
    await settle();
    expect(type()?.props.disabled).toBe(false);
    permState.grantedPermissions.delete('partner:supplier:update');
    permState.bump();
    await settle();
    expect(type()?.props.disabled).toBe(true);
    expect(all(root).find((item) => item.type === 'a-input' && item.props.value === detail.contactName)?.props.disabled).toBe(true);
    unmount();
  });

  it('供应商启停按钮在选行前后稳定占位，已准入禁用，撤销操作权后隐藏', async () => {
    permState.grantedPermissions.add('srm:profile:query');
    permState.grantedPermissions.add('srm:profile:admit');
    permState.viewFields.add('srmProfile.archiveType');
    permState.viewFields.add('srmProfile.admitted');
    queryPageMock.mockResolvedValueOnce(okResponse({
      pageNum: 1, pageSize: 10, total: 2, pages: 1,
      list: [makeSupplier({ id: '1001', admitted: true, status: 1 }), makeSupplier({ id: '1002', admitted: false, status: 1 })],
    }));
    const { root, unmount } = mountComponent(SupplierList);
    await settle();
    const button = (label: string) => all(root).find((item) => item.type === 'a-button' && content(item).includes(label));
    const rows = all(root).filter((item) => item.type === 'record-row');
    expect(button('停用未准入档案')?.props.disabled).toBe(true);
    expect(button('启用未准入档案')?.props.disabled).toBe(true);
    (rows[0].props.onSelect as () => void)();
    await settle();
    expect(button('仅建档')).toBeDefined();
    expect(button('停用未准入档案')?.props.disabled).toBe(true);
    (rows[1].props.onSelect as () => void)();
    await settle();
    expect(button('停用未准入档案')?.props.disabled).toBe(false);
    permState.viewFields.delete('srmProfile.admitted');
    permState.bump();
    await settle();
    expect(button('停用未准入档案')).toBeUndefined();
    expect(button('停用')).toBeDefined();
    permState.grantedPermissions.delete('partner:supplier:disable');
    permState.bump();
    await settle();
    expect(button('停用')).toBeUndefined();
    unmount();
  });

  it('列表挂载左侧可维护供应商分类树、撤权不可恢复受限列并按当前页可见行列顺序导出', async () => {
    const { root, unmount } = mountComponent(SupplierList);
    await settle();

    // 验证左侧分类树为 supplier 且可维护
    const tree = all(root).find((item) => item.type === 'category-tree');
    expect(tree?.props.archiveType).toBe('supplier');
    expect(tree?.props.editable).toBe(true);

    // 撤销 enterpriseTaxNumber 查看权，再经 TableOperator 尝试推送含受限列的旧配置
    permState.viewFields.delete('partnerSupplier.enterpriseTaxNumber');
    permState.bump();
    await settle();

    const operator = all(root).find((item) => item.type === 'table-operator');
    const emitCols = operator?.props.onEmitColumns as ((cols: Array<{ dataIndex: string }>) => void) | undefined;
    emitCols?.([{ dataIndex: 'name' }, { dataIndex: 'enterpriseTaxNumber' }, { dataIndex: 'code' }]);
    await settle();

    // 导出当前页：应仅传当前可见且有权的两列，且保留用户顺序 [name, code]
    const exportBtn = all(root)
      .filter((item) => item.type === 'a-button')
      .find((btn) => content(btn).includes('导出') && !content(btn).includes('多语言'));
    (exportBtn?.props.onClick as (() => void) | undefined)?.();
    await settle();

    expect(exportExcelMock).toHaveBeenCalledTimes(1);
    expect(exportExcelMock).toHaveBeenCalledWith(
      expect.objectContaining({
        rowIds: ['1933058779095904301', '1933058779095904302'],
        columnKeys: ['name', 'code'],
      })
    );
    unmount();
  });

  it('多语言关闭时不展示多语言导入导出按钮，开启后展示并按当前筛选条件触发跨页导出', async () => {
    const first = mountComponent(SupplierList);
    await settle();
    expect(
      all(first.root)
        .filter((item) => item.type === 'a-button')
        .some((btn) => content(btn).includes('多语言导出'))
    ).toBe(false);
    first.unmount();

    queryConfigurationMock.mockResolvedValue(okResponse(defaultConfiguration({ useIntl: true, translationImportEnabled: true })));
    const second = mountComponent(SupplierList);
    await settle();

    const exportBtn = all(second.root)
      .filter((item) => item.type === 'a-button')
      .find((btn) => content(btn).includes('多语言导出'));
    expect(exportBtn).toBeDefined();
    (exportBtn?.props.onClick as (() => void) | undefined)?.();
    await settle();

    expect(exportTranslationsMock).toHaveBeenCalledTimes(1);
    second.unmount();
  });

  it('列表页全表只读展示（不渲染行内编辑控件与保存修改按钮），支持本页调序与审核流转', async () => {
    queryPageMock.mockResolvedValue(
      okResponse<PageResultModel<PartnerSupplierVO>>({
        pageNum: 1,
        pageSize: 10,
        total: 3,
        pages: 1,
        list: [
          makeSupplier({ id: '1933058779095904301', code: 'PS001', name: '启用未审一', status: 1, checkState: 0, sortOrder: 10 }),
          makeSupplier({ id: '1933058779095904302', code: 'PS002', name: '启用未审二', status: 1, checkState: 0, sortOrder: 20 }),
          makeSupplier({ id: '1933058779095904303', code: 'PS003', name: '已审核行', status: 1, checkState: 1, sortOrder: 30 }),
        ],
      })
    );

    const { root, unmount } = mountComponent(SupplierList);
    await settle();

    // 列表页不再支持行内编辑：所有行均不渲染行内输入框或供货类型下拉，顶部工具栏不渲染“保存修改”按钮
    const rows = all(root).filter((item) => item.type === 'record-row');
    expect(rows.every((row) => all(row).every((item) => item.type !== 'a-input' && item.type !== 'a-select'))).toBe(true);
    const saveRowsBtn = all(root)
      .filter((item) => item.type === 'a-button')
      .find((btn) => content(btn).includes('保存修改'));
    expect(saveRowsBtn).toBeUndefined();

    // 选中第二行执行上移，验证带双版本与当前页查询条件
    const secondRow = rows[1];
    (secondRow.props.onClick as (() => void) | undefined)?.();
    await settle();

    const upBtn = all(root)
      .filter((item) => item.type === 'a-button')
      .find((btn) => content(btn).includes('上移'));
    (upBtn?.props.onClick as (() => void) | undefined)?.();
    await settle();

    expect(changeOrderMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: '1933058779095904302',
        adjacentId: '1933058779095904301',
        direction: 'up',
      })
    );

    // 对当前行执行普通审核（先取勾选，未勾选取当前行）
    const approveBtn = all(root)
      .filter((item) => item.type === 'a-button')
      .find((btn) => content(btn).trim() === '审核');
    (approveBtn?.props.onClick as (() => void) | undefined)?.();
    await settle();

    expect(changeApprovalMock).toHaveBeenCalledWith({
      targets: [{ id: '1933058779095904302', version: 2, extensionVersion: 1 }],
      approved: true,
    });
    unmount();
  });

  it('表单回显 BigDecimal 字符串精度不失真，双击开户行/更多选本档账户仅回填 bankName1 且不带回账号不自动保存', async () => {
    const detail = makeSupplier({
      bankName1: '原开户行',
      bankAccount1: '6225000011112222',
      taxRate: '13.0000',
      purchasePeriod: '12.50',
    });
    queryDetailMock.mockResolvedValue(okResponse(detail));

    const { root, vm, unmount } = mountComponent(SupplierForm, {
      configuration: defaultConfiguration(),
      categories: [
        { id: '301', version: 1, parentId: null, code: 'ML', name: '面料类', sortOrder: 1 },
        { id: '302', version: 1, parentId: '301', code: 'ML01', name: '针织面料', sortOrder: 1 },
      ],
    });
    await (vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await settle();

    // 验证 BigDecimal 字符串原样绑定到 string-mode 数值输入框
    const taxInput = all(root)
      .filter((item) => item.type === 'a-input-number')
      .find((item) => item.props.value === '13.0000');
    expect(taxInput).toBeDefined();

    // 点击开户行右侧“更多”按钮打开本档收款账户选择器
    const moreBtn = all(root)
      .filter((item) => item.type === 'a-button')
      .find((btn) => content(btn).trim() === '更多');
    (moreBtn?.props.onClick as (() => void) | undefined)?.();
    expect(accountShowSelectModalMock).toHaveBeenCalledWith({
      archiveId: detail.id,
      archiveEditable: true,
    });

    // 模拟本档账户选择器回填新开户银行名称：仅更新 bankName1，不自动调用 update，不修改 bankAccount1
    const picker = all(root)
      .filter((item) => item.type === 'account-list')
      .find((item) => item.props.mode === 'select');
    (picker?.props.onMockPickBank as ((v: string) => void) | undefined)?.('中国银行上海分行');
    await settle();

    expect(updateMock).not.toHaveBeenCalled();
    const bankInput = all(root)
      .filter((item) => item.type === 'a-input')
      .find((item) => item.props.value === '中国银行上海分行');
    const account1Input = all(root)
      .filter((item) => item.type === 'a-input')
      .find((item) => item.props.value === '6225000011112222');
    expect(bankInput).toBeDefined();
    expect(account1Input).toBeDefined();

    // 确认无 pcRoleIds 查看权时不会请求 roleApi.queryAll
    unmount();
    roleQueryAllMock.mockClear();
    permState.viewFields.delete('partnerSupplier.pcRoleIds');
    permState.bump();
    const second = mountComponent(SupplierForm, {
      configuration: defaultConfiguration(),
      categories: [],
    });
    await (second.vm.openCreate as () => Promise<void>)();
    await settle();
    expect(roleQueryAllMock).not.toHaveBeenCalled();
    second.unmount();
  });

  it('付款方式页签支持默认单选/取消并触发主档刷新，附件页签在已审时锁批传与编辑并支持撤审', async () => {
    const payTypeRows: PartnerSupplierPayTypeVO[] = [
      { id: '801', supplierId: '1933058779095904301', version: 1, sortOrder: 1, name: '月结30天', isDefault: 1, remark: '旧备注' },
      { id: '802', supplierId: '1933058779095904301', version: 1, sortOrder: 2, name: '现结', isDefault: 0, remark: '' },
    ];
    queryPayTypesMock.mockResolvedValue(okResponse(payTypeRows));
    updatePayTypesMock.mockResolvedValue(okResponse(undefined));

    const payWrap = mountComponent(SupplierPayTypes, {
      archiveId: '1933058779095904301',
      archiveVersion: 2,
      extensionVersion: 1,
      readonly: false,
    });
    await settle();

    // 勾选第二行设为默认，第一行自动取消默认，保存时提交变更行
    const checkboxes = all(payWrap.root).filter((item) => item.type === 'a-checkbox');
    (checkboxes[1]?.props.onChange as ((e: { target: { checked: boolean } }) => void) | undefined)?.({ target: { checked: true } });
    await settle();

    const savePayBtn = all(payWrap.root)
      .filter((item) => item.type === 'a-button')
      .find((btn) => content(btn).includes('保存明细'));
    (savePayBtn?.props.onClick as (() => void) | undefined)?.();
    await settle();

    expect(updatePayTypesMock).toHaveBeenCalledWith(
      expect.objectContaining({
        archiveId: '1933058779095904301',
        rows: expect.arrayContaining([
          expect.objectContaining({ id: '801', isDefault: 0 }),
          expect.objectContaining({ id: '802', isDefault: 1 }),
        ]),
      })
    );
    payWrap.unmount();

    // 附件页签：已审核 (filesState=1) 锁定批量上传与新增按钮，允许撤销附件审核
    const attRows: PartnerSupplierAttachmentVO[] = [
      {
        id: '901',
        supplierId: '1933058779095904301',
        fileType: 2,
        version: 1,
        sortOrder: 1,
        name: '营业执照扫描件',
        fileId: '5001',
        fileKey: 'partner/a.pdf',
        fileName: 'a.pdf',
        isErect: 0,
      },
    ];
    queryAttachmentsMock.mockResolvedValue(okResponse(attRows));

    const attWrap = mountComponent(SupplierAttachments, {
      archiveId: '1933058779095904301',
      archiveVersion: 2,
      extensionVersion: 1,
      filesState: 1,
      filesName: '审核员A',
      filesTime: '2026-12-23 10:00:00',
    });
    await settle();

    expect(all(attWrap.root).filter((item) => item.type === 'file-upload').length).toBe(0);
    const revokeFilesBtn = all(attWrap.root)
      .filter((item) => item.type === 'a-button')
      .find((btn) => content(btn).includes('撤销附件审核'));
    expect(revokeFilesBtn).toBeDefined();
    (revokeFilesBtn?.props.onClick as (() => void) | undefined)?.();
    await settle();

    expect(changeAttachmentApprovalMock).toHaveBeenCalledWith({
      targets: [{ id: '1933058779095904301', version: 2, extensionVersion: 1 }],
      approved: false,
    });
    attWrap.unmount();
  });

  it('供应商凭证科目单独判断新增和修改权限，撤回来源权时清理未保存选择', async () => {
    permState.grantedPermissions.add('supply:subject:query');
    for (const key of ['number', 'name', 'status']) permState.viewFields.add('supplySubject.' + key);
    permState.viewFields.add('partnerSupplier.voucherSubjectId');
    permState.editFields.add('partnerSupplier.voucherSubjectId');
    permState.bump();
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    const choice = () => all(root).find((item) => item.type === 'common-select' && item.props.type === 'supplySubject');
    const save = async () => {
      const button = all(root).find((item) => item.type === 'a-button' && content(item).trim() === '保存');
      (button?.props.onClick as () => void)();
      await settle();
    };
    await (vm.openCreate as () => Promise<void>)();
    await settle();
    expect(choice()).toBeUndefined();
    permState.editFields.add('partnerSupplierCreate.voucherSubjectId');
    permState.grantedPermissions.delete('partner:supplier:detail');
    permState.bump();
    await settle();
    const id = '9223372036854775101';
    (choice()?.props.onPick as (value: Id) => void)(id);
    await settle();
    createMock.mockResolvedValueOnce(okResponse('9101'));
    await save();
    expect(createMock.mock.calls[0][0]).toMatchObject({ voucherSubjectId: id });
    unmount();

    permState.grantedPermissions.add('partner:supplier:detail');
    permState.editFields.delete('partnerSupplierCreate.voucherSubjectId');
    permState.bump();
    const detail = makeSupplier({ voucherSubjectId: id, voucherSubjectName: '1001 · 科目一' });
    queryDetailMock.mockResolvedValueOnce(okResponse(detail));
    const edit = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (edit.vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await settle();
    const editor = () => all(edit.root).find((item) => item.type === 'common-select' && item.props.type === 'supplySubject');
    expect(editor()?.props.value).toBe(id);
    (editor()?.props.onPick as (value: Id) => void)('9223372036854775102');
    await settle();
    permState.viewFields.delete('supplySubject.status');
    permState.bump();
    await settle();
    expect(editor()).toBeUndefined();
    permState.viewFields.add('supplySubject.status');
    permState.bump();
    await settle();
    expect(editor()?.props.value).toBe(id);
    (editor()?.props.onPick as () => void)();
    await settle();
    updateMock.mockResolvedValueOnce(okResponse(null));
    const button = all(edit.root).find((item) => item.type === 'a-button' && content(item).trim() === '保存');
    (button?.props.onClick as () => void)();
    await settle();
    expect(updateMock.mock.calls[0][0]).toMatchObject({ voucherSubjectId: null });
    edit.unmount();
  });

  it('导入组件普通模板严格 31 列、多语言模板严格 6 列，且切换会话后丢弃列表迟到响应', async () => {
    const imp = mountComponent(ArchiveImport);
    await settle();
    const imports = all(imp.root).filter((item) => item.type === 'excel-import');
    expect(imports.map((item) => item.props.columnCount)).toEqual([30, 6]);
    permState.grantedPermissions.add('supply:subject:query');
    permState.viewFields.add('partnerSupplier.voucherSubjectId');
    for (const key of ['number', 'name', 'status']) permState.viewFields.add('supplySubject.' + key);
    permState.bump();
    await settle();
    expect(imports[0].props.columnCount).toBe(30);
    permState.editFields.add('partnerSupplier.voucherSubjectId');
    permState.bump();
    await settle();
    expect(imports[0].props.columnCount).toBe(31);
    permState.editFields.delete('partnerSupplier.voucherSubjectId');
    permState.editFields.add('partnerSupplierCreate.voucherSubjectId');
    permState.bump();
    await settle();
    expect(imports.map((item) => item.props.columnCount)).toEqual([31, 6]);
    permState.viewFields.delete('supplySubject.number');
    permState.bump();
    await settle();
    expect(imports[0].props.columnCount).toBe(30);
    imp.unmount();

    // 模拟会话切换丢弃迟到分页响应
    let resolveDelayed!: (value: ResponseModel<PageResultModel<PartnerSupplierVO>>) => void;
    queryPageMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDelayed = resolve;
        })
    );

    const listWrap = mountComponent(SupplierList);
    await settle();
    advanceSession();
    resolveDelayed(
      okResponse<PageResultModel<PartnerSupplierVO>>({
        pageNum: 1,
        pageSize: 10,
        total: 1,
        pages: 1,
        list: [makeSupplier({ id: '999999', name: '旧会话迟到数据' })],
      })
    );
    await settle();

    expect(all(listWrap.root).filter((item) => item.type === 'record-row').length).toBe(0);
    listWrap.unmount();
  });

  it('表单 30004 冻结保存、无详情权保存后不查详情、子页签更新保留基本资料草稿、区分无改名权限且无角色权不请求角色接口', async () => {
    const detail = makeSupplier({
      id: '1933058779095904301',
      version: 2,
      extensionVersion: 1,
      name: '华盛面料供应商',
      remark: '原备注',
      payTypeId: '9001',
      pcRoleIds: ['501'],
      pcRoleNames: ['采购专员'],
    });
    queryDetailMock.mockResolvedValue(okResponse(detail));

    // 1. 具 pcRoleIds 查看与修改权，但缺少 RoleController.queryList 角色操作权时不请求 roleApi.queryAll，展示 pcRoleNames
    roleQueryAllMock.mockClear();
    const formWrap = mountComponent(SupplierForm, {
      configuration: defaultConfiguration(),
      categories: [],
    });
    await (formWrap.vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await settle();
    expect(roleQueryAllMock).not.toHaveBeenCalled();
    expect(content(formWrap.root)).toContain('采购专员');
    const manageAccount = all(formWrap.root)
      .filter((item) => item.type === 'account-list')
      .find((item) => item.props.mode === 'manage');
    expect(manageAccount?.props.extensionVersion).toBe(1);

    // 2. 编辑态撤销 partner:supplier:rename（保留字段修改权）时显示【无改名权限】
    permState.grantedPermissions.delete('partner:supplier:rename');
    permState.bump();
    await settle();
    expect(content(formWrap.root)).toContain('【无改名权限】');
    permState.grantedPermissions.add('partner:supplier:rename');
    permState.bump();
    await settle();

    // 3. 在基本资料修改 remark 草稿，此时子页签触发 updated：必须保留 remark 草稿并仅同步版本与未脏 payTypeId
    const remarkTextarea = all(formWrap.root).find((item) => item.type === 'a-textarea');
    (remarkTextarea?.props['onUpdate:value'] as ((v: string) => void) | undefined)?.('未保存的新备注草稿');
    await settle();

    queryDetailMock.mockResolvedValueOnce(
      okResponse(makeSupplier({ ...detail, version: 3, extensionVersion: 2, remark: '服务端旧备注', payTypeId: '9002' }))
    );
    (manageAccount?.props.onMockUpdated as (() => void) | undefined)?.();
    await settle();

    const remarkAfterSubUpdate = all(formWrap.root).find((item) => item.type === 'a-textarea');
    expect(remarkAfterSubUpdate?.props.value).toBe('未保存的新备注草稿');

    // 4. 真实 axios 响应形态 { data: { code } }：30001 业务校验失败不冻结保存且可修正后二次提交
    updateMock.mockRejectedValueOnce({ data: { code: 30001, msg: '供应商名称已存在' } });
    const saveBtn = all(formWrap.root)
      .filter((item) => item.type === 'a-button')
      .find((btn) => content(btn).trim() === '保存');
    (saveBtn?.props.onClick as (() => void) | undefined)?.();
    await settle();

    const saveBtnAfter30001 = all(formWrap.root)
      .filter((item) => item.type === 'a-button')
      .find((btn) => content(btn).trim() === '保存');
    expect(saveBtnAfter30001?.props.disabled).toBe(false);
    expect(
      all(formWrap.root)
        .filter((item) => item.type === 'a-alert')
        .some((alert) => String(alert.props.message ?? '').includes('已禁止继续提交'))
    ).toBe(false);

    // 修正后再次提交遇真实 axios 30004 重复提交：顶部展示警告并冻结保存按钮，禁止继续提交
    updateMock.mockRejectedValueOnce({ data: { code: 30004, msg: '请勿重复提交' } });
    (saveBtnAfter30001?.props.onClick as (() => void) | undefined)?.();
    await settle();

    expect(updateMock).toHaveBeenCalledTimes(2);
    const saveBtnAfterBlock = all(formWrap.root)
      .filter((item) => item.type === 'a-button')
      .find((btn) => content(btn).trim() === '保存');
    expect(saveBtnAfterBlock?.props.disabled).toBe(true);
    expect(
      all(formWrap.root)
        .filter((item) => item.type === 'a-alert')
        .some((alert) => String(alert.props.message ?? '').includes('已禁止继续提交'))
    ).toBe(true);

    // 重开详情复位状态，验证真实 axios 30038 并发冲突与无 code 网络异常分支
    queryDetailMock.mockResolvedValueOnce(okResponse(detail));
    await (formWrap.vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await settle();
    const remarkFor30038 = all(formWrap.root).find((item) => item.type === 'a-textarea');
    (remarkFor30038?.props['onUpdate:value'] as ((v: string) => void) | undefined)?.('触发并发冲突备注');
    await settle();

    updateMock.mockRejectedValueOnce({ data: { code: 30038, msg: '版本冲突' } });
    const saveBtnFor30038 = all(formWrap.root)
      .filter((item) => item.type === 'a-button')
      .find((btn) => content(btn).trim() === '保存');
    (saveBtnFor30038?.props.onClick as (() => void) | undefined)?.();
    await settle();
    expect(
      all(formWrap.root)
        .filter((item) => item.type === 'a-button')
        .find((btn) => content(btn).trim() === '保存')?.props.disabled
    ).toBe(true);
    expect(
      all(formWrap.root)
        .filter((item) => item.type === 'a-alert')
        .some((alert) => String(alert.props.message ?? '').includes('已被他人修改或状态已变化'))
    ).toBe(true);

    queryDetailMock.mockResolvedValueOnce(okResponse(detail));
    await (formWrap.vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await settle();
    const remarkForNetwork = all(formWrap.root).find((item) => item.type === 'a-textarea');
    (remarkForNetwork?.props['onUpdate:value'] as ((v: string) => void) | undefined)?.('触发网络异常备注');
    await settle();

    updateMock.mockRejectedValueOnce(new Error('Network Error'));
    const saveBtnForNetwork = all(formWrap.root)
      .filter((item) => item.type === 'a-button')
      .find((btn) => content(btn).trim() === '保存');
    (saveBtnForNetwork?.props.onClick as (() => void) | undefined)?.();
    await settle();
    expect(
      all(formWrap.root)
        .filter((item) => item.type === 'a-button')
        .find((btn) => content(btn).trim() === '保存')?.props.disabled
    ).toBe(true);
    expect(
      all(formWrap.root)
        .filter((item) => item.type === 'a-alert')
        .some((alert) => String(alert.props.message ?? '').includes('保存结果未明'))
    ).toBe(true);
    formWrap.unmount();

    // 5. 无 partner:supplier:detail 权限时新建保存成功后直接关闭且不发 queryDetail
    permState.grantedPermissions.delete('partner:supplier:detail');
    permState.bump();
    queryDetailMock.mockClear();
    createMock.mockResolvedValueOnce(okResponse('1933058779095904399'));
    const noDetailWrap = mountComponent(SupplierForm, {
      configuration: defaultConfiguration(),
      categories: [],
    });
    await (noDetailWrap.vm.openCreate as () => Promise<void>)();
    await settle();
    const createSaveBtn = all(noDetailWrap.root)
      .filter((item) => item.type === 'a-button')
      .find((btn) => content(btn).trim() === '保存');
    (createSaveBtn?.props.onClick as (() => void) | undefined)?.();
    await settle();
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(queryDetailMock).not.toHaveBeenCalled();
    noDetailWrap.unmount();
  });

  it('列表顶部 6 个筛选项受字段查看权控制，切换左侧分类树直接按分类刷新列表', async () => {
    // 撤销 6 个筛选项查看权后，顶部筛选区不再渲染对应表单项
    ['supplierType', 'supplierCategory', 'status', 'checkState', 'financeState', 'filesState'].forEach((field) => {
      permState.viewFields.delete(`partnerSupplier.${field}`);
    });
    permState.bump();

    const { root, unmount } = mountComponent(SupplierList);
    await settle();

    const filterLabels = all(root)
      .filter((item) => item.type === 'a-form-item')
      .map((item) => item.props.label);
    expect(filterLabels).not.toContain('供货类型');
    expect(filterLabels).not.toContain('供应商分类');
    expect(filterLabels).not.toContain('启停状态');
    expect(filterLabels).not.toContain('审核状态');
    expect(filterLabels).not.toContain('财务审核');
    expect(filterLabels).not.toContain('附件审核');

    // 切换左侧分类树时携带所选分类 ID 回到第一页刷新列表
    queryPageMock.mockClear();
    const tree = all(root).find((item) => item.type === 'category-tree');
    (tree?.props.onSelectCategory as ((id: Id | null) => void) | undefined)?.('301');
    await settle();

    expect(queryPageMock).toHaveBeenCalledWith(expect.objectContaining({ categoryId: '301', pageNum: 1 }));
    unmount();
  });

  it('付款方式与附件列表表头按写入权限渲染必填红星，只读供应商主列表不渲染必填红星', async () => {
    const getHeaderCell = (rootNode: ReturnType<typeof node>, field: string) =>
      all(rootNode).find((item) => item.type === 'record-header-cell' && item.props.field === field);
    const hasRequiredStar = (rootNode: ReturnType<typeof node>, field: string) => {
      const header = getHeaderCell(rootNode, field);
      return Boolean(header && all(header).some((n) => n.props.class === 'required-col-mark'));
    };

    // 1. 付款方式页签：可写态仅 name 渲染红星，只读态不渲染红星
    queryPayTypesMock.mockResolvedValue(okResponse<PartnerSupplierPayTypeVO[]>([]));
    const payWritable = mountComponent(SupplierPayTypes, {
      archiveId: '1933058779095904301',
      archiveVersion: 2,
      extensionVersion: 1,
      readonly: false,
    });
    await settle();
    const payCols = (all(payWritable.root).find((el) => el.type === 'record-table')?.props.columns ?? []) as Array<{ title: string }>;
    expect(payCols.every((c) => !c.title.includes('*'))).toBe(true);
    expect(hasRequiredStar(payWritable.root, 'name')).toBe(true);
    expect(content(getHeaderCell(payWritable.root, 'name')!)).toContain('付款方式名称');
    expect(hasRequiredStar(payWritable.root, 'sortOrder')).toBe(false);
    expect(content(getHeaderCell(payWritable.root, 'sortOrder')!)).toContain('序号');
    payWritable.unmount();

    const payReadonly = mountComponent(SupplierPayTypes, {
      archiveId: '1933058779095904301',
      archiveVersion: 2,
      extensionVersion: 1,
      readonly: true,
    });
    await settle();
    expect(hasRequiredStar(payReadonly.root, 'name')).toBe(false);
    payReadonly.unmount();

    // 2. 附件列表页签：未审本地态仅 name 渲染红星，fileId 不加红星；已审/外部只读态不渲染红星
    queryAttachmentsMock.mockResolvedValue(okResponse<PartnerSupplierAttachmentVO[]>([]));
    const attWritable = mountComponent(SupplierAttachments, {
      archiveId: '1933058779095904301',
      archiveVersion: 2,
      extensionVersion: 1,
      filesState: 0,
      external: false,
    });
    await settle();
    expect(hasRequiredStar(attWritable.root, 'name')).toBe(true);
    expect(content(getHeaderCell(attWritable.root, 'name')!)).toContain('附件名称');
    expect(hasRequiredStar(attWritable.root, 'fileId')).toBe(false);
    expect(content(getHeaderCell(attWritable.root, 'fileId')!)).toContain('附件文件');
    attWritable.unmount();

    const attApproved = mountComponent(SupplierAttachments, {
      archiveId: '1933058779095904301',
      archiveVersion: 2,
      extensionVersion: 1,
      filesState: 1,
      external: false,
    });
    await settle();
    expect(hasRequiredStar(attApproved.root, 'name')).toBe(false);
    attApproved.unmount();

    const attExternal = mountComponent(SupplierAttachments, {
      archiveId: '1933058779095904301',
      archiveVersion: 2,
      extensionVersion: 1,
      filesState: 0,
      external: true,
    });
    await settle();
    expect(hasRequiredStar(attExternal.root, 'name')).toBe(false);
    attExternal.unmount();

    // 3. 供应商主列表：已取消行内编辑，整表只读展示，任何列头均不渲染必填红星
    const listWrap = mountComponent(SupplierList);
    await settle();
    const listCols = (all(listWrap.root).find((el) => el.type === 'record-table')?.props.columns ?? []) as Array<{ title: string }>;
    expect(listCols.every((c) => !c.title.includes('*'))).toBe(true);
    expect(hasRequiredStar(listWrap.root, 'name')).toBe(false);
    expect(hasRequiredStar(listWrap.root, 'supplierType')).toBe(false);
    expect(hasRequiredStar(listWrap.root, 'code')).toBe(false);
    expect(content(getHeaderCell(listWrap.root, 'code')!)).toContain('编码');
    listWrap.unmount();
  });
});
