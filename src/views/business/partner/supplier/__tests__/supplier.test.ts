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
  const { defineComponent: component, h: render, ref } = await import('vue');
  return {
    __esModule: true,
    default: component({
      emits: ['reloadList'],
      setup(_, { expose, emit }) {
        const open = ref(false);
        expose({ open, showModal: (...args: unknown[]) => { open.value = true; showProfile(...args); } });
        return () => render('profile-editor', {
          open: open.value,
          onSaved: () => emit('reloadList'),
          onClose: () => { open.value = false; },
        });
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
vi.mock('/@/views/business/srm/profile/components/primary-relation.vue', () => ({ __esModule: true, default: { render: () => null } }));
vi.mock('/@/views/business/srm/relation/list.vue', () => ({ __esModule: true, default: { render: () => h('archive-relations') } }));
vi.mock('/@/views/business/srm/score/components/archive-scores.vue', () => ({ __esModule: true, default: { render: () => h('archive-scores') } }));
vi.mock('/@/views/business/srm/review/list.vue', () => ({ __esModule: true, default: { render: () => h('archive-reviews') } }));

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
      setup(props, { slots, expose }) {
        const reset = vi.fn();
        const focusRow = vi.fn();
        expose({ reset, focusRow });
        return () =>
          createH(
            'record-table',
            { columns: props.columns, dataSource: props.dataSource, loading: props.loading, rowSelection: props.rowSelection, reset, focusRow },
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
                    current: props.customRow?.(row, rowIndex)?.['aria-current'],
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

vi.mock('/@/components/business/order/components/order-archive-browser.vue', async () => ({
  default: (await import('/@/test-utils/renderer')).container('basic-browser'),
}));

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
            placeholder: props.placeholder,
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
            archiveVersion: props.archiveVersion,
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
    basicWritable: true,
    codeWritable: true,
    supplierTypeWritable: true,
    attachmentWritable: true,
    payTypeWritable: true,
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

function supplyTypeSelect(root: ReturnType<typeof node>) {
  const field = all(root).find((n) => n.type === 'a-form-item' && n.props.name === 'supplierType');
  return field && all(field).find((n) => n.type === 'a-select');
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
    ['DISPLAY', '尚未核准供货', true],
    ['MATERIAL', '暂不可采购', false],
    ['PURCHASE', '采购仍需符合本地业务规则', false],
    ['SUSPENDED', '已暂停供货', true],
    ['REVOKED', '已撤回', true],
  ] as const)('外部 %s 供应商按权限修改主档、账户、附件，核准范围只限制新增物料', async (externalMode, hint, blockCreate) => {
    permState.grantedPermissions.add('material:item:query');
    permState.viewFields.add('materialItem.supplierName');
    const detail = makeSupplier({ externalManaged: true, externalMode, status: blockCreate ? 0 : 1 });
    queryAttachmentsMock.mockResolvedValue(okResponse([]));
    queryPayTypesMock.mockResolvedValue(okResponse([]));
    queryDetailMock.mockResolvedValue(okResponse(detail));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await vi.dynamicImportSettled();
    await settle();
    expect(all(root).some((n) => n.type === 'a-alert' && String(n.props.message).includes(hint))).toBe(true);
    const supplierType = supplyTypeSelect(root);
    expect(supplierType?.props.disabled).toBe(false);
    expect(all(root).find((n) => n.type === 'account-list' && n.props.mode === 'manage')?.props.readonly).toBeFalsy();
    expect(content(root)).toContain('新增附件行');
    expect(content(root)).toContain('审核附件');
    const materials = all(root).find((n) => n.type === 'supplier-materials');
    expect(materials?.props['block-create']).toBe(blockCreate);
    expect(materials?.props['archive-readonly']).toBeUndefined();
    expect(content(root)).not.toContain('变更供货类型');
    (supplierType!.props['onUpdate:value'] as (value: number) => void)(3);
    updateMock.mockResolvedValueOnce(okResponse(null));
    queryDetailMock.mockResolvedValueOnce(okResponse({ ...detail, version: 3, extensionVersion: 2, supplierType: 3 }));
    const save = all(root).find((n) => n.type === 'a-button' && content(n).trim() === '保存');
    await (save!.props.onClick as () => Promise<void>)();
    await settle();
    expect(updateMock).toHaveBeenCalledExactlyOnceWith({ id: detail.id, version: 2, extensionVersion: 1, supplierType: 3 });
    expect(supplyTypeSelect(root)?.props.value).toBe(3);
    expect(all(root).some((n) => n.type === 'a-alert' && String(n.props.message).includes(hint))).toBe(true);
    expect(vm.open).toBe(true);
    expect(save!.props.disabled).toBe(true);
    (supplyTypeSelect(root)!.props['onUpdate:value'] as (value: number) => void)(2);
    await settle();
    queryDetailMock.mockResolvedValueOnce(okResponse({ ...detail, version: 9, extensionVersion: 7, supplierType: 2, basicWritable: false }));
    updateMock.mockResolvedValueOnce(okResponse(null));
    await (save!.props.onClick as () => Promise<void>)();
    await settle();
    expect(updateMock).toHaveBeenLastCalledWith({ id: detail.id, version: 3, extensionVersion: 2, supplierType: 2 });
    expect(vm.open).toBe(true);
    expect(supplyTypeSelect(root)?.props.disabled).toBe(true);
    expect(all(root).find((n) => n.type === 'a-button' && content(n).trim() === '保存')).toBeUndefined();
    unmount();
  });
  it('准入页转入未准入原档时复用当次完整详情，按最新审核锁控制修改', async () => {
    const detail = makeSupplier({ admitted: false, basicWritable: false, supplierTypeWritable: false, extensionVersion: 6 });
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (vm.openDetail as (id: Id, tab: string, initial: PartnerSupplierVO) => Promise<void>)(detail.id, 'basic', detail);
    await settle();
    expect(queryDetailMock).not.toHaveBeenCalled();
    expect(supplyTypeSelect(root)?.props.disabled).toBe(true);
    expect(all(root).find((n) => n.type === 'a-input' && n.props.value === detail.name)?.props.disabled).toBe(true);
    unmount();
  });

  it('历史来源档案可按授权改名和改供货类型，撤销字段或操作权后旧按钮不能越权提交', async () => {
    const detail = makeSupplier({ sourceTenantId: 'DEMO-ERP', sourceId: 'SUP-DEMO-01' });
    queryDetailMock.mockResolvedValue(okResponse(detail));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await settle();
    const name = all(root).find((n) => n.type === 'a-input' && n.props.value === detail.name);
    const type = () => supplyTypeSelect(root);
    expect(name?.props.disabled).toBe(false);
    expect(type()?.props.disabled).toBe(false);
    expect(type()?.props.placeholder).toBe('请选择供货类型');
    (name!.props['onUpdate:value'] as (value: string) => void)('DEMO 供应商');
    (type()!.props['onUpdate:value'] as (value: number) => void)(3);
    permState.editFields.delete('partnerSupplier.supplierType');
    permState.bump();
    await settle();
    expect(type()?.props.disabled).toBe(true);
    expect(type()?.props.placeholder).toBe('—');
    const save = all(root).find((n) => n.type === 'a-button' && content(n).trim() === '保存')!.props.onClick as () => Promise<void>;
    updateMock.mockResolvedValueOnce(okResponse(null));
    queryDetailMock.mockResolvedValueOnce(okResponse({ ...detail, name: 'DEMO 供应商', version: 4 }));
    await save();
    await settle();
    expect(updateMock).toHaveBeenCalledExactlyOnceWith({ id: detail.id, version: 2, extensionVersion: 1, name: 'DEMO 供应商' });
    permState.grantedPermissions.delete('partner:supplier:update');
    permState.bump();
    await settle();
    expect(all(root).some((n) => n.type === 'a-button' && content(n).trim() === '保存')).toBe(false);
    expect(all(root).some((n) => n.type === 'a-alert' && String(n.props.message).includes('无供应商修改权限'))).toBe(true);
    await save();
    expect(updateMock).toHaveBeenCalledTimes(1);
    unmount();
  });
  it.each([
    [true, true, false],
    [true, false, true],
    [false, false, true],
  ])('审核及准入不可见时，基本资料 %s、直接改码和类型 %s、附件 %s 由各自能力控制', async (basic, direct, files) => {
    for (const key of ['checkState', 'filesState']) permState.viewFields.delete('partnerSupplier.' + key);
    const detail = makeSupplier({
      externalManaged: true, externalMode: 'MATERIAL', admitted: undefined, checkState: undefined, filesState: undefined,
      basicWritable: basic, codeWritable: direct, supplierTypeWritable: direct, attachmentWritable: files, payTypeWritable: basic,
    });
    queryDetailMock.mockResolvedValue(okResponse(detail));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await vi.dynamicImportSettled();
    await settle();
    expect(all(root).find((n) => n.type === 'a-input' && n.props.value === detail.code)?.props.disabled).toBe(!direct);
    expect(supplyTypeSelect(root)?.props.disabled).toBe(!direct);
    expect(all(root).find((n) => n.type === 'a-input' && n.props.value === detail.name)?.props.disabled).toBe(!basic);
    expect(content(root).includes('新增附件行')).toBe(files);
    const basicSave = () => all(root).find((n) => n.type === 'a-button' && content(n).trim() === '保存');
    if (basic) expect(basicSave()?.props.disabled).toBe(true);
    if (direct) {
      const field = supplyTypeSelect(root)!;
      const change = field.props['onUpdate:value'] as (value: number) => void;
      change(2);
      await settle();
      expect(basicSave()?.props.disabled).toBe(false);
      change(1);
      await settle();
      expect(basicSave()?.props.disabled).toBe(true);
    }
    expect(content(root)).not.toContain('准入后编码固定');
    expect(content(root)).not.toContain('变更供货类型');
    expect(content(root)).not.toContain('审核附件');
    expect(all(root).some((n) => n.type === 'a-alert' && String(n.props.message).includes('供应商已审核'))).toBe(false);
    unmount();
  });
  it('仅授付款方式维护权时不依赖普通档案编辑权，撤销子表操作权后即时收回入口', async () => {
    permState.grantedPermissions.delete('partner:supplier:update');
    permState.viewFields.delete('partnerSupplier.checkState');
    const detail = makeSupplier({ basicWritable: undefined, checkState: undefined, payTypeWritable: true });
    queryDetailMock.mockResolvedValue(okResponse(detail));
    queryPayTypesMock.mockResolvedValue(okResponse([]));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await vi.dynamicImportSettled();
    await settle();
    expect(all(root).find((n) => n.type === 'a-input' && n.props.value === detail.name)?.props.disabled).toBe(true);
    expect(content(root)).toContain('保存明细');
    permState.grantedPermissions.delete('partner:supplier:payTypeUpdate');
    permState.bump();
    await settle();
    expect(content(root)).not.toContain('保存明细');
    unmount();
  });
  it('已审核外部档案明确提示撤审，基本资料锁定且附件独立控制', async () => {
    const detail = makeSupplier({ externalManaged: true, externalMode: 'MATERIAL', checkState: 1 });
    queryDetailMock.mockResolvedValue(okResponse(detail));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await settle();
    expect(all(root).some((n) => n.type === 'a-alert' && String(n.props.message).includes('先撤销普通审核'))).toBe(true);
    expect(all(root).some((n) => n.type === 'a-button' && content(n).trim() === '保存')).toBe(false);
    expect(content(root)).toContain('新增附件行');
    unmount();
  });
  it('少量基础字段可见时不显示空分组，无权子表不挂载，缺失的关联来源不生成空卡片', async () => {
    permState.viewFields.clear();
    for (const field of ['code', 'name', 'supplierType', 'nameEn', 'covenantId', 'otherContactName']) {
      permState.viewFields.add('partnerSupplier.' + field);
    }
    for (const action of ['accountQuery', 'logQuery', 'attachmentList', 'payTypeQuery']) {
      permState.grantedPermissions.delete('partner:supplier:' + action);
    }
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: { ...defaultConfiguration(), useIntl: false }, categories: [] });
    await (vm.openDetail as (id: Id) => Promise<void>)(makeSupplier().id);
    await settle();
    expect(all(root).filter((n) => n.props.class === 'form-section-title').map(content)).toEqual(['基础信息']);
    expect(all(root).some((n) => n.type === 'archive-log' || (n.type === 'account-list' && n.props.mode === 'manage'))).toBe(false);
    expect(queryAttachmentsMock).not.toHaveBeenCalled();
    expect(queryPayTypesMock).not.toHaveBeenCalled();
    unmount();
  });

  it.each([
    [true, '编辑供应商档案'],
    [false, '供应商档案详情'],
  ] as const)('只有供货类型修改权时按本档可办性显示标题和保存，允许直改 %s', async (supplierTypeWritable, title) => {
    const detail = makeSupplier({ supplierTypeWritable });
    permState.viewFields.clear();
    permState.editFields.clear();
    for (const field of ['code', 'name', 'supplierType']) permState.viewFields.add('partnerSupplier.' + field);
    permState.editFields.add('partnerSupplier.supplierType');
    queryDetailMock.mockResolvedValueOnce(okResponse(detail));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await settle();
    expect(all(root).find((n) => n.type === 'record-panel')?.props.title).toBe(`${title} · ${detail.code}`);
    expect(all(root).some((n) => n.props['data-design-button'] === '保存')).toBe(supplierTypeWritable);
    const tabs = () => all(root).find((n) => n.type === 'a-tabs')!.props;
    expect(tabs().class).toContain('partner-basic-tab');
    (tabs()['onUpdate:activeKey'] as (key: string) => void)('changes');
    await settle();
    expect(tabs().class).toBe('partner-archive-tabs');
    unmount();
  });

  it('只读空简称不再邀请录入，历史付款方式原名仍可核对', async () => {
    const detail = makeSupplier({ shortName: null, payTypeId: null, payTypeName: '旧档月结' });
    permState.grantedPermissions.delete('partner:supplier:update');
    permState.viewFields.delete('partnerSupplier.code');
    permState.viewFields.delete('partnerSupplier.name');
    queryDetailMock.mockResolvedValueOnce(okResponse(detail));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await settle();
    expect(all(root).find((n) => n.type === 'record-panel')?.props.title).toBe('供应商档案详情');
    const item = all(root).find((n) => n.type === 'a-form-item' && n.props.name === 'shortName');
    expect(all(item!).find((n) => n.type === 'a-input')?.props).toMatchObject({ disabled: true, placeholder: '—' });
    expect(all(root).some((n) => n.type === 'dict-select' && n.props.placeholder === '历史原名：旧档月结')).toBe(true);
    unmount();
  });

  it('仅有审核状态权，无人员姓名或附件审核时间权时不回显元数据', async () => {
    for (const field of ['checkBy', 'financeName', 'filesName', 'filesTime']) permState.viewFields.delete('partnerSupplier.' + field);
    const detail = makeSupplier({ checkState: 1, financeState: 1, filesState: 1,
      checkByName: '普通审员样例', financeName: '财务审员样例', filesName: '附件审员样例', filesTime: '2026-12-30 11:12:13' });
    queryDetailMock.mockResolvedValue(okResponse(detail));
    queryAttachmentsMock.mockResolvedValue(okResponse([]));
    queryPayTypesMock.mockResolvedValue(okResponse([]));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await settle();
    expect(content(root)).toContain('已审核');
    expect(content(root)).not.toMatch(/审员样例|2026-12-30 11:12:13/);
    unmount();
  });

  it.each([
    [false, null, 0, true],
    [true, 'SUSPENDED', 0, true],
    [true, 'DISPLAY', 1, true],
    [true, 'MATERIAL', 1, false],
    [true, 'PURCHASE', 1, false],
    [false, null, 1, false],
  ] as const)('供货相关页签仅按已知业务状态限制生效操作，外部 %s 范围 %s 启停 %s', async (externalManaged, externalMode, status, blocked) => {
    for (const module of ['relation', 'score', 'review']) permState.grantedPermissions.add('srm:' + module + ':query');
    for (const resource of ['srmRelation', 'srmScore', 'srmReview']) permState.viewFields.add(resource + '.archiveId');
    const detail = makeSupplier({ externalManaged, externalMode, status });
    queryDetailMock.mockResolvedValue(okResponse(detail));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await vi.dynamicImportSettled();
    await settle();
    const checkTabs = (expected: boolean) => {
      for (const tab of ['archive-relations', 'archive-scores', 'archive-reviews']) {
        const entry = all(root).find((item) => item.type === tab);
        expect(entry?.props['archive-id']).toBe(detail.id);
        expect(entry?.props['supply-blocked']).toBe(expected);
        expect(entry?.props['archive-readonly']).toBeUndefined();
      }
    };
    checkTabs(blocked);
    permState.viewFields.delete('partnerSupplier.status');
    permState.bump();
    await settle();
    // 状态不可见时，不能由来源身份推断停用。各业务页签按节点和操作权限复核。
    checkTabs(false);
    permState.grantedPermissions.delete('srm:review:query');
    permState.bump();
    await settle();
    expect(all(root).some((item) => item.type === 'archive-reviews')).toBe(false);
    unmount();
  });
  it('缺启停查看权时不展示核准范围，不允许从供应商新增物料，保留原有物料操作权', async () => {
    permState.viewFields.delete('partnerSupplier.status');
    permState.grantedPermissions.add('material:item:query');
    permState.viewFields.add('materialItem.supplierName');
    const detail = makeSupplier({ externalManaged: true, externalMode: 'PURCHASE' });
    queryDetailMock.mockResolvedValue(okResponse(detail));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await vi.dynamicImportSettled();
    await settle();
    expect(all(root).some((n) => n.type === 'a-alert' && String(n.props.message).includes('保留来源关联'))).toBe(true);
    expect(supplyTypeSelect(root)?.props.disabled).toBe(false);
    expect(all(root).some((n) => n.type === 'enum-tag' || String(n.props.message).includes('采购'))).toBe(false);
    const materials = all(root).find((n) => n.type === 'supplier-materials');
    expect(materials?.props['block-create']).toBe(true);
    expect(materials?.props['archive-readonly']).toBeUndefined();
    unmount();
  });
  it.each([false, true])('已准入供货类型走资料变更，保存后重读，撤销字段权后不能再次办理，未准入保留直接编辑（外部引入 %s）', async (externalManaged) => {
    permState.grantedPermissions.add('srm:profile:query');
    permState.grantedPermissions.add('srm:profile:change');
    ['archiveType', 'admitted', 'supplyType'].forEach((field) => permState.viewFields.add('srmProfile.' + field));
    permState.editFields.add('srmProfile.supplyType');
    for (const field of ['action', 'reason']) {
      permState.viewFields.add('srmProfileChange.' + field);
      permState.editFields.add('srmProfileChangeCreate.' + field);
    }
    const detail = makeSupplier({ admitted: true, supplierTypeChangeAllowed: true, externalManaged, externalMode: externalManaged ? 'MATERIAL' : null });
    queryDetailMock.mockResolvedValue(okResponse(detail));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    const load = vm.openDetail as (id: Id) => Promise<void>;
    await load(detail.id);
    await vi.dynamicImportSettled();
    await settle();
    const change = () => all(root).find((item) => item.type === 'a-button' && content(item).trim() === '变更供货类型');
    const type = () => supplyTypeSelect(root);
    expect(type()?.props.disabled).toBe(true);
    expect(change()?.props.disabled).toBe(false);
    const trigger = change()!.props.onClick as () => Promise<void>;
    // 申请原因权被收回时，已挂载的按钮和旧回调都不应继续办理。
    permState.editFields.delete('srmProfileChangeCreate.reason');
    permState.bump();
    await settle();
    expect(change()).toBeUndefined();
    await trigger();
    expect(showProfile).not.toHaveBeenCalled();
    permState.editFields.add('srmProfileChangeCreate.reason');
    permState.bump();
    await vi.dynamicImportSettled();
    await settle();
    await trigger();
    expect(showProfile).toHaveBeenCalledWith(1, 'CHANGE', [detail.id]);
    expect(updateMock).not.toHaveBeenCalled();
    await settle();
    queryDetailMock.mockResolvedValue(okResponse({ ...detail, supplierType: 2 }));
    const editor = all(root).find((item) => item.type === 'profile-editor')!;
    const reads = queryDetailMock.mock.calls.length;
    (editor.props.onSaved as () => void)();
    (editor.props.onSaved as () => void)();
    await settle();
    expect(editor.props.open).toBe(true);
    expect(queryDetailMock.mock.calls).toHaveLength(reads);
    (editor.props.onClose as () => void)();
    await settle();
    expect(queryDetailMock.mock.calls).toHaveLength(reads + 1);
    expect(vm.open).toBe(true);
    expect(type()?.props.value).toBe(2);
    // 服务端因清退、在审或申请范围关闭入口时，仍允许维护无关主档字段。
    queryDetailMock.mockResolvedValue(okResponse({ ...detail, supplierTypeChangeAllowed: false }));
    await load(detail.id);
    await settle();
    expect(change()).toBeUndefined();
    expect(type()?.props.disabled).toBe(true);
    expect(content(root)).toContain('当前档案暂不能办理供货类型变更');
    expect(content(root)).not.toContain('已清退');
    expect(content(root)).not.toContain('在审申请');
    expect(all(root).find((n) => n.type === 'a-input' && n.props.value === detail.name)?.props.disabled).toBe(false);
    await trigger();
    expect(showProfile).toHaveBeenCalledTimes(1);
    queryDetailMock.mockResolvedValue(okResponse(detail));
    await load(detail.id);
    await vi.dynamicImportSettled();
    await settle();
    expect(change()?.props.disabled).toBe(false);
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

  it.each([
    ['MATERIAL', ''],
    ['PURCHASE', ''],
    ['DISPLAY', '尚未核准供货'],
    ['SUSPENDED', '已暂停供货'],
    ['REVOKED', '已撤回供货'],
  ] as const)('外部 %s 供应商修改资料不改变启用条件，未核准的范围不会通过原档启用', async (externalMode, issue) => {
    const detail = makeSupplier({ externalManaged: true, externalMode, status: 0, admitted: false });
    queryPageMock.mockResolvedValue(okResponse({ pageNum: 1, pageSize: 10, total: 1, pages: 1, list: [detail] }));
    const { root, unmount } = mountComponent(SupplierList);
    await settle();
    (all(root).find((n) => n.type === 'record-row')!.props.onSelect as () => void)();
    await settle();
    const button = (label: string) => all(root).find((n) => n.type === 'a-button' && content(n).trim() === label)!;
    const enable = button('启用');
    expect(enable.props.disabled).toBe(!!issue);
    if (issue) expect(enable.props.title).toContain(issue);
    expect(button('修改备用字段1').props.disabled).toBe(false);
    expect(button('审核').props.disabled).toBe(false);
    (enable.props.onClick as () => void)();
    await settle();
    if (issue) expect(changeStatusMock).not.toHaveBeenCalled();
    else expect(changeStatusMock).toHaveBeenCalledExactlyOnceWith({
      targets: [{ id: detail.id, version: detail.version, extensionVersion: detail.extensionVersion }],
      status: 1,
    });
    unmount();
  });

  it.each([
    { reason: '审核锁生效', result: { version: 9, checkState: 1 as const } },
    { reason: '主版本未推进', result: { version: 8 } },
  ])('供应商备用字段保留原批次，回填新版本后可再次保存，$reason 后旧按钮不能提交', async ({ result }) => {
    const detail = makeSupplier({ externalManaged: true, externalMode: 'MATERIAL', admitted: true });
    const page = (row: PartnerSupplierVO) => okResponse({ pageNum: 1, pageSize: 10, total: 1, pages: 1, list: [row] });
    queryPageMock.mockResolvedValueOnce(page(detail));
    const { root, unmount } = mountComponent(SupplierList);
    await settle();
    (all(root).find((n) => n.type === 'record-row')!.props.onSelect as () => void)();
    await settle();
    const button = (label: string) => all(root).find((n) => n.type === 'a-button' && content(n).trim() === label)!;
    (button('修改备用字段1').props.onClick as () => void)();
    await settle();
    const modal = () => all(root).find((n) => n.type === 'a-modal' && n.props.title === '批量修改备用字段 1')!;
    const value = () => all(modal()).find((n) => n.type === 'a-input')!;
    const save = button('保存').props.onClick as () => Promise<void>;
    const latest = { ...detail, version: 8, extensionVersion: 6, extendStr1: '第一次' };
    queryPageMock.mockResolvedValueOnce(page(latest));
    (value().props['onUpdate:value'] as (input: string) => void)(' 第一次 ');
    await settle();
    await save();
    await settle();
    expect(value().props.value).toBe('第一次');
    expect(button('保存').props.disabled).toBe(true);
    await save();
    expect(changeExtensionMock).toHaveBeenCalledTimes(1);
    (value().props['onUpdate:value'] as (input: string) => void)('第二次');
    queryPageMock.mockResolvedValueOnce(page({ ...latest, ...result, extendStr1: '第二次' }));
    await settle();
    await save();
    await settle();
    expect(changeExtensionMock).toHaveBeenLastCalledWith({
      targets: [{ id: detail.id, version: 8, extensionVersion: 6 }], extendStr1: '第二次',
    });
    expect(all(modal()).some((n) => String(n.props.message ?? '').includes('已保存'))).toBe(true);
    await save();
    expect(changeExtensionMock).toHaveBeenCalledTimes(2);
    unmount();
  });

  it('外部已审档案可按权财审，确认期间撤权或换账号不再提交', async () => {
    const detail = makeSupplier({ externalManaged: true, externalMode: 'PURCHASE', checkState: 1 });
    queryPageMock.mockResolvedValue(okResponse({ pageNum: 1, pageSize: 10, total: 1, pages: 1, list: [detail] }));
    const { root, unmount } = mountComponent(SupplierList);
    await settle();
    (all(root).find((n) => n.type === 'record-row')!.props.onSelect as () => void)();
    await settle();
    const button = (label: string) => all(root).find((n) => n.type === 'a-button' && content(n).trim() === label)!;
    expect(button('审核').props.disabled).toBe(true);
    expect(button('撤审').props.disabled).toBe(false);
    expect(button('财务审核').props.disabled).toBe(false);
    expect(button('修改备用字段1').props.disabled).toBe(true);
    modalConfirmMock.mockImplementationOnce(() => undefined);
    (button('财务审核').props.onClick as () => void)();
    permState.grantedPermissions.delete('partner:supplier:financeApprove');
    permState.bump();
    await settle();
    await modalConfirmMock.mock.calls[0][0].onOk?.();
    expect(changeFinanceApprovalMock).not.toHaveBeenCalled();
    modalConfirmMock.mockImplementationOnce(() => undefined);
    (button('撤审').props.onClick as () => void)();
    advanceSession();
    await modalConfirmMock.mock.calls[1][0].onOk?.();
    expect(changeApprovalMock).not.toHaveBeenCalled();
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

  it.each([false, true])('列表页支持本页调序与审核流转（外部引入 %s）', async (externalManaged) => {
    queryPageMock.mockResolvedValue(
      okResponse<PageResultModel<PartnerSupplierVO>>({
        pageNum: 1,
        pageSize: 10,
        total: 3,
        pages: 1,
        list: [
          makeSupplier({ id: '1933058779095904301', code: 'PS001', name: '启用未审一', status: 1, checkState: 0, sortOrder: 10 }),
          makeSupplier({ id: '1933058779095904302', code: 'PS002', name: '启用未审二', status: 1, checkState: 0, sortOrder: 20, externalManaged, externalMode: externalManaged ? 'MATERIAL' : null }),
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

  it.each([
    ['新增行', SupplierPayTypes],
    ['新增附件行', SupplierAttachments],
  ] as const)('%s 后勾选第二条草稿只移除该条，未选行时不自动删除第一条', async (add, component) => {
    queryPayTypesMock.mockResolvedValue(okResponse<PartnerSupplierPayTypeVO[]>([]));
    queryAttachmentsMock.mockResolvedValue(okResponse<PartnerSupplierAttachmentVO[]>([]));
    const { root, unmount } = mountComponent(component, {
      archiveId: '1933058779095904301', archiveVersion: 2, extensionVersion: 1, filesState: 0,
    });
    const button = (label: string) => all(root).find((n) => n.type === 'a-button' && content(n).trim() === label)!;
    const rows = () => all(root).filter((n) => n.type === 'record-row');
    await settle();
    for (let i = 0; i < 2; i++) {
      button(add).props.onClick();
      await settle();
    }
    expect(button('删除').props.disabled).toBe(true);
    expect(rows()).toHaveLength(2);
    const first = rows()[0].props.rowId;
    rows()[1].props.onSelect();
    await settle();
    expect(button('删除').props.disabled).toBe(false);
    await button('删除').props.onClick();
    await settle();
    expect(rows().map((n) => n.props.rowId)).toEqual([first]);
    expect(button('删除').props.disabled).toBe(true);
    rows()[0].props.onSelect();
    await settle();
    await button('删除').props.onClick();
    await settle();
    expect(rows()).toHaveLength(0);
    expect(button('删除').props.disabled).toBe(true);
    button(add).props.onClick();
    await settle();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].props.current).toBe(true);
    expect(all(root).find(n => n.type === 'record-table')!.props.focusRow).toHaveBeenLastCalledWith(rows()[0].props.rowId, 'name', true);
    expect(rows()[0].props.rowId).not.toBe(first);
    expect(button('删除').props.disabled).toBe(true);
    const operator = all(root).find(n => n.type === 'table-operator')!.props;
    const columns = operator.columns;
    rows()[0].props.onSelect();
    operator.onEmitColumns([]);
    await settle();
    expect(button('删除').props.disabled).toBe(true);
    button(add).props.onClick();
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('列设置'));
    operator.onEmitColumns(columns);
    await settle();
    expect(rows()).toHaveLength(1);
    expect(button('删除').props.disabled).toBe(true);
    expect(deletePayTypesMock).not.toHaveBeenCalled();
    expect(deleteAttachmentsMock).not.toHaveBeenCalled();
    unmount();
  });

  it.each([
    ['付款方式', SupplierPayTypes, queryPayTypesMock],
    ['附件', SupplierAttachments, queryAttachmentsMock],
  ] as const)('%s 修改第一行后不允许删除另一已存行，刷新取消时原值仍可编辑', async (_, component, query) => {
    query.mockResolvedValue(okResponse([
      { id: '71', name: '甲', version: 1, remark: '修改前' },
      { id: '72', name: '乙', version: 2 },
    ]));
    const { root, unmount } = mountComponent(component, {
      archiveId: '1933058779095904301', archiveVersion: 2, extensionVersion: 1, filesState: 0,
    });
    await settle();
    const note = all(root).find(n => n.type === 'a-input' && n.props.value === '修改前')!;
    note.props['onUpdate:value']('尚未保存');
    note.props.onChange();
    all(root).find(n => n.type === 'record-row' && n.props.rowId === '72')!.props.onSelect();
    await settle();
    await all(root).find(n => n.type === 'a-button' && content(n).trim() === '删除')!.props.onClick();
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('先保存或放弃'));
    expect(modalConfirmMock).not.toHaveBeenCalled();
    modalConfirmMock.mockImplementationOnce(() => undefined);
    const refresh = all(root).find(n => n.type === 'table-operator')!.props.refresh();
    modalConfirmMock.mock.calls[0][0].onCancel?.();
    await refresh;
    await settle();
    expect(query).toHaveBeenCalledTimes(1);
    expect(all(root).some(n => n.type === 'a-input' && n.props.value === '尚未保存')).toBe(true);
    expect(deletePayTypesMock).not.toHaveBeenCalled();
    expect(deleteAttachmentsMock).not.toHaveBeenCalled();
    unmount();
  });

  it('批量上传附件只在取得有效文件后清空查排和旧勾选并定位新增行', async () => {
    queryAttachmentsMock.mockResolvedValue(okResponse([{ id: '71', version: 1, name: '原附件' }]));
    const { root, unmount } = mountComponent(SupplierAttachments, {
      archiveId: '1933058779095904301', archiveVersion: 2, extensionVersion: 1, filesState: 0,
    });
    await settle();
    const table = () => all(root).find(n => n.type === 'record-table')!;
    const upload = all(root).find(n => n.type === 'file-upload' && n.props.multiple)!.props.onMockUpload;
    all(root).find(n => n.type === 'record-row')!.props.onSelect();
    upload({ fileName: '无文件编号' });
    await settle();
    expect(table().props.reset).not.toHaveBeenCalled();
    expect(table().props.rowSelection.selectedRowKeys).toEqual(['71']);
    upload({ fileName: '补充附件', fileId: '100' });
    await settle();
    expect(table().props.reset).toHaveBeenCalledTimes(1);
    expect(table().props.rowSelection.selectedRowKeys).toEqual([]);
    expect(table().props.dataSource[1]).toMatchObject({ name: '补充附件', fileId: '100' });
    expect(table().props.focusRow).toHaveBeenCalledExactlyOnceWith(table().props.dataSource[1].localKey, undefined, false);
    expect(all(root).filter(n => n.type === 'record-row')[1].props.current).toBe(true);
    unmount();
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

  it('供应商往来浏览带回后撤销条款和币种来源权，再次授权仍为原档值，另改字段不夹带', async () => {
    for (const key of ['basic:currency:query', 'basic:covenant:query', 'supply:subject:query']) permState.grantedPermissions.add(key);
    for (const key of ['basicCurrency.name', 'basicCurrency.code', 'basicCovenant.name', 'basicCovenant.covenantType',
      'supplySubject.number', 'supplySubject.name', 'supplySubject.status']) permState.viewFields.add(key);
    for (const key of ['covenantId', 'currencyId', 'voucherSubjectId']) {
      permState.viewFields.add('partnerSupplier.' + key);
      permState.editFields.add('partnerSupplier.' + key);
    }
    permState.bump();
    const detail = makeSupplier({ currencyId: '41', covenantId: '42' });
    queryDetailMock.mockResolvedValueOnce(okResponse(detail));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await settle();
    const select = (type: string) => all(root).find(item => item.type === 'common-select' && item.props.type === type);
    for (const label of ['合同条款', '币种']) {
      all(root).find(item => item.props['aria-label'] === '浏览' + label)!.props.onClick({ stopPropagation: vi.fn() });
      await settle();
      const picker = all(root).find(item => item.type === 'basic-browser')!;
      expect(picker.props.request.owner).toBe('partnerSupplier');
      picker.props.onChoose({ id: '9123456789012345678', label: '演练' + label });
      await settle();
    }
    expect(select('basicCurrency')!.props.value).toBe('9123456789012345678');
    expect(select('basicCovenant')!.props.value).toBe('9123456789012345678');
    permState.viewFields.delete('basicCovenant.name');
    permState.viewFields.delete('basicCurrency.code');
    permState.bump();
    await settle();
    expect(select('basicCurrency')).toBeUndefined();
    expect(select('basicCovenant')).toBeUndefined();
    permState.viewFields.add('basicCovenant.name');
    permState.viewFields.add('basicCurrency.code');
    permState.bump();
    await settle();
    expect(select('basicCurrency')!.props.value).toBe('41');
    expect(select('basicCovenant')!.props.value).toBe('42');
    select('supplySubject')!.props.onPick('712');
    await settle();
    updateMock.mockResolvedValueOnce(okResponse(null));
    all(root).find(item => item.type === 'a-button' && content(item).trim() === '保存')!.props.onClick();
    await settle();
    const submitted = updateMock.mock.calls[0][0];
    expect(submitted.voucherSubjectId).toBe('712');
    expect(submitted).not.toHaveProperty('covenantId');
    expect(submitted).not.toHaveProperty('currencyId');
    expect(submitted).not.toHaveProperty('exchangeRate');
    unmount();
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

    // 3. 本地修改备注，子页签只更新默认付款方式。备注仍可按新版本保存。
    const remarkTextarea = all(formWrap.root).find((item) => item.type === 'a-textarea');
    (remarkTextarea?.props['onUpdate:value'] as ((v: string) => void) | undefined)?.('未保存的新备注草稿');
    await settle();

    queryDetailMock.mockResolvedValueOnce(
      okResponse(makeSupplier({ ...detail, version: 3, extensionVersion: 2, payTypeId: '9002' }))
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

    // 5. 无详情权时保留已保存提示，不发查询，也不能通过旧按钮再次新建。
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
    expect(noDetailWrap.vm.open).toBe(true);
    expect(all(noDetailWrap.root).some((item) => String(item.props.message ?? '').includes('档案已保存'))).toBe(true);
    (createSaveBtn?.props.onClick as (() => void) | undefined)?.();
    await settle();
    expect(createMock).toHaveBeenCalledTimes(1);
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

    // 2. 附件列表页签仅可编辑名称显示必填标记，审核和权限限制分别生效。
    queryAttachmentsMock.mockResolvedValue(okResponse<PartnerSupplierAttachmentVO[]>([]));
    const attWritable = mountComponent(SupplierAttachments, {
      archiveId: '1933058779095904301',
      archiveVersion: 2,
      extensionVersion: 1,
      filesState: 0,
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
    });
    await settle();
    expect(hasRequiredStar(attApproved.root, 'name')).toBe(false);
    attApproved.unmount();

    permState.grantedPermissions.delete('partner:supplier:attachmentUpdate');
    permState.bump();
    const attReadonly = mountComponent(SupplierAttachments, {
      archiveId: '1933058779095904301',
      archiveVersion: 2,
      extensionVersion: 1,
      filesState: 0,
    });
    await settle();
    expect(hasRequiredStar(attReadonly.root, 'name')).toBe(false);
    attReadonly.unmount();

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

  it.each([
    ['同字段并发修改', { name: '来源更正名称', version: 3, extensionVersion: 2 }],
    ['档案改为只读', { basicWritable: false, version: 3, extensionVersion: 2 }],
    ['错误记录', { id: '1933058779095904302' }],
    ['主档版本倒退', { version: 1 }],
    ['扩展版本倒退', { extensionVersion: 0 }],
  ] as const)('供应商子表回读遇到%s，保留草稿并拦截旧保存入口', async (_, incoming) => {
    const detail = makeSupplier({ id: '1933058779095904301', externalManaged: true, externalMode: 'MATERIAL' });
    queryDetailMock.mockResolvedValueOnce(okResponse(detail)).mockResolvedValueOnce(okResponse({ ...detail, ...incoming }));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await settle();
    const name = all(root).find((item) => item.type === 'a-input' && item.props.value === detail.name)!;
    (name.props['onUpdate:value'] as (v: string) => void)('网页名称草稿');
    const save = all(root).find((n) => n.type === 'a-button' && content(n).trim() === '保存')!.props.onClick as () => Promise<void>;
    const child = all(root).find((n) => n.type === 'account-list' && n.props.mode === 'manage')!;
    (child.props.onMockUpdated as () => void)();
    await save();
    await settle();
    expect(all(root).some((n) => n.type === 'a-alert' && String(n.props.message).includes('暂停保存'))).toBe(true);
    expect(all(root).some((n) => n.type === 'a-input' && n.props.value === '网页名称草稿')).toBe(true);
    expect(child.props.extensionVersion).toBe(detail.extensionVersion);
    await save();
    expect(updateMock).not.toHaveBeenCalled();
    unmount();
  });

  it('供应商子表回读时刷新其他系统改过的名称，只提交本地改动及最新两级版本', async () => {
    const detail = makeSupplier({ externalManaged: true, externalMode: 'MATERIAL' });
    const latest = { ...detail, name: '来源更正名称', version: 5, extensionVersion: 4 };
    queryDetailMock.mockResolvedValueOnce(okResponse(detail)).mockResolvedValueOnce(okResponse(latest));
    const { root, vm, unmount } = mountComponent(SupplierForm, { configuration: defaultConfiguration(), categories: [] });
    await (vm.openDetail as (id: Id) => Promise<void>)(detail.id);
    await settle();
    const type = supplyTypeSelect(root)!;
    (type.props['onUpdate:value'] as (value: number) => void)(3);
    const child = all(root).find((n) => n.type === 'account-list' && n.props.mode === 'manage')!;
    (child.props.onMockUpdated as () => void)();
    await settle();
    expect(all(root).some((n) => n.type === 'a-input' && n.props.value === latest.name)).toBe(true);
    expect(child.props.extensionVersion).toBe(4);
    const save = all(root).find((n) => n.type === 'a-button' && content(n).trim() === '保存')!.props.onClick as () => Promise<void>;
    updateMock.mockResolvedValueOnce(okResponse(null));
    queryDetailMock.mockResolvedValueOnce(okResponse({ ...latest, version: 9, supplierType: 3 }));
    await save();
    expect(updateMock).toHaveBeenCalledExactlyOnceWith({ id: detail.id, version: 5, extensionVersion: 4, supplierType: 3 });
    expect(vm.open).toBe(true);
    expect(child.props.archiveVersion).toBe(9);
    unmount();
  });
});
