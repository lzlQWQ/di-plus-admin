/*
 * 订单接口契约与生产订单排产方案选择、候选防竞态、复制与整单保存单元测试
 *
 * @author lzl
 * @since 2026-12-28
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as VueRuntime from 'vue';
import { createRenderer, defineComponent, h, ref, ssrContextKey } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { all, container, content, node, settle, type TestNode } from '/@/test-utils/renderer';
import type { ApsPeriodVO } from '/@/api/business/aps/period/period-model';
import { Modal } from 'ant-design-vue';
import ArchiveBrowseField from '/@/components/business/archive-browse-field.vue';
import { archiveOptions, confirmArchive, describeArchive, sampleRequest, type ArchiveRequest } from '/@/components/business/archive-options';
import { materialItemApi } from '/@/api/business/material/item/item-api';
import { customerApi } from '/@/api/business/customer/customer-api';
import { itemApi } from '/@/api/business/product/item/item-api';
import { productStyleApi } from '/@/api/business/product/style/style-api';
import { productSizeGroupApi } from '/@/api/business/product/size-group/size-group-api';
import { productCategoryApi } from '/@/api/business/product/category/category-api';
import type { Item } from '/@/api/business/product/item/item-model';
import { orderSkuPatch, orderSkuText } from '/@/api/business/order/production-sku';
import { useProductionStyle } from '/@/components/business/order/components/use-production-style';
import { changedVariants, onlyStyle, productionItemQuery, productionStyle, styleDefaults } from '/@/components/business/order/components/production-item';

const {
  getRequestMock,
  postRequestMock,
  deleteRequestMock,
  getDownloadMock,
  putRequestMock,
  queryRowsMock,
  messageWarningMock,
  messageSuccessMock,
  messageInfoMock,
  permState,
  rowPatchMock,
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
    getRequestMock: vi.fn(),
    postRequestMock: vi.fn(),
    deleteRequestMock: vi.fn(),
    getDownloadMock: vi.fn(),
    putRequestMock: vi.fn(),
    queryRowsMock: vi.fn(),
    messageWarningMock: vi.fn(),
    messageSuccessMock: vi.fn(),
    messageInfoMock: vi.fn(),
    permState: {
      permissions: new Set<string>(),
      hiddenFields: new Set<string>(),
      readonlyFields: new Set<string>(),
    },
    rowPatchMock: vi.fn((_group: string, current: Record<string, unknown>, _before: unknown, target: Record<string, unknown>) => {
      if (current.rowExtensions && Object.keys(current.rowExtensions as object).length) {
        target.rowExtensions = current.rowExtensions;
        return true;
      }
      return false;
    }),
  };
});

vi.mock('/@/lib/axios', () => ({
  getRequest: getRequestMock,
  postRequest: postRequestMock,
  deleteRequest: deleteRequestMock,
  getDownload: getDownloadMock,
  putRequest: putRequestMock,
}));

vi.mock('/@/api/business/aps/period/period-api', () => ({
  apsPeriodApi: {
    queryRows: queryRowsMock,
  },
}));

vi.mock('/@/api/business/srm/selection/selection-api', () => ({
  selectionApi: {
    status: () => Promise.resolve({ data: false }),
    candidates: () => Promise.resolve({ data: [] }),
  },
}));

vi.mock('ant-design-vue', () => ({
  message: {
    warning: messageWarningMock,
    success: messageSuccessMock,
    info: messageInfoMock,
    error: vi.fn(),
  },
  Modal: { confirm: vi.fn() },
  theme: { useToken: () => ({ token: ref({ colorBgContainer: '#fff', colorTextSecondary: '#666', colorError: '#f00' }) }) },
}));

vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (code: string) => permState.permissions.has(code),
    canViewField: (resource: string, field: string) => !permState.hiddenFields.has(`${resource}.${field}`),
    canEditField: (resource: string, field: string) => {
      const key = `${resource}.${field}`;
      return !permState.hiddenFields.has(key) && !permState.readonlyFields.has(key);
    },
  }),
}));

vi.mock('/@/store/modules/system/dict', () => ({
  useDictStore: () => ({
    getDictData: vi.fn(() => []),
  }),
}));

vi.mock('/@/components/business/design/page-design', () => {
  const key = Symbol('order-design-test');
  return {
    designKey: key,
    fieldIssue: () => null,
    provideDesign: (resource: string) => ({
      resource,
      schema: ref({ revision: 1, appearance: {} }),
      fields: ref([]),
      rowFields: ref([]),
      values: ref({}),
      initial: ref({}),
      patch: ref({}),
      writable: ref(false),
      rights: ref({ fields: false, required: false, layout: false, rows: false }),
      shown: () => false,
      reset: vi.fn(),
      opened: vi.fn(),
      refresh: vi.fn().mockResolvedValue(undefined),
      queue: vi.fn(),
      actionConfig: () => undefined,
    }),
  };
});

vi.mock('/@/components/business/design/row-columns', () => ({
  provideRowSheet: vi.fn(),
  useRowColumns: () => ({
    fields: () => [],
    columns: () => [],
    copy: vi.fn((_group: string, source: Record<string, unknown>, target: Record<string, unknown>) => {
      if (source.rowExtensions) target.rowExtensions = JSON.parse(JSON.stringify(source.rowExtensions));
    }),
    patch: rowPatchMock,
    missing: () => undefined,
  }),
}));

vi.mock('/@/components/business/design/value-rule', () => ({ mainViolation: () => undefined }));
vi.mock('/@/components/business/design/required-fields', () => ({ isRequired: () => false, missingRequired: () => undefined }));
vi.mock('/@/components/business/design/field-input.vue', () => ({ default: defineComponent({ setup: () => () => h('field-input') }) }));
vi.mock('/@/components/business/design/design-tools.vue', () => ({ default: defineComponent({ setup: () => () => h('design-tools') }) }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: defineComponent({ setup: () => () => h('row-settings') }) }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: defineComponent({ setup: () => () => h('row-cell') }) }));
vi.mock('/@/components/business/order/components/archive-fill.vue', () => ({ default: defineComponent({ setup: () => () => h('archive-fill') }) }));
vi.mock('/@/components/business/archive-text.vue', () => ({ default: defineComponent({ setup: () => () => h('archive-text') }) }));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: defineComponent({ setup: () => () => h('archive-summary') }) }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: defineComponent({ setup: () => () => h('enum-select') }) }));
vi.mock('/@/components/business/order/components/demand-shares.vue', () => ({ default: defineComponent({ setup: () => () => h('demand-shares') }) }));
vi.mock('/@/components/business/order/components/requisition-picker.vue', () => ({
  default: defineComponent({ setup: () => () => h('requisition-picker') }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: defineComponent({ setup: () => () => h('record-table') }) }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: defineComponent({ setup: () => () => h('decimal-number') }) }));
vi.mock('/@/components/business/order/components/order-pictures.vue', () => ({ default: defineComponent({ setup: () => () => h('order-pictures') }) }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: defineComponent({ setup: () => () => h('file-upload') }) }));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: defineComponent({ setup: () => () => h('partner-select') }) }));
vi.mock('/@/components/business/order/components/po-input.vue', () => ({ default: defineComponent({ setup: () => () => h('po-input') }) }));
vi.mock('/@/components/business/order/components/variant-input.vue', () => ({ default: defineComponent({ setup: () => () => h('variant-input') }) }));
vi.mock('/@/components/business/order/components/po-matrix.vue', () => ({ default: defineComponent({ setup: () => () => h('po-matrix') }) }));
vi.mock('/@/components/business/order/components/settlement.vue', () => ({ default: defineComponent({ setup: () => () => h('settlement') }) }));
vi.mock('/@/components/business/order/components/adjustment.vue', () => ({ default: defineComponent({ setup: () => () => h('adjustment') }) }));
vi.mock('/@/components/business/order/components/order-summary.vue', () => ({ default: defineComponent({ setup: () => () => h('order-summary') }) }));
vi.mock('/@/components/business/order/components/bom-picker.vue', () => ({ default: defineComponent({ setup: () => () => h('bom-picker') }) }));
vi.mock('/@/components/business/order/item-picker.vue', () => ({ default: defineComponent({ setup: () => () => h('item-picker') }) }));

vi.mock('/@/api/business/basic/country/country-api', () => ({ basicCountryApi: { queryOptions: vi.fn().mockResolvedValue({ data: [] }) } }));
vi.mock('/@/api/business/basic/transport/transport-api', () => ({ basicTransportApi: { queryOptions: vi.fn().mockResolvedValue({ data: [] }) } }));
vi.mock('/@/api/business/customer/customer-api', () => ({ customerApi: { queryPage: vi.fn(), queryDetail: vi.fn() } }));
vi.mock('/@/api/business/product/item/item-api', () => ({ itemApi: { detail: vi.fn(), page: vi.fn(), options: vi.fn() } }));
vi.mock('/@/api/business/product/style/style-api', () => ({ productStyleApi: { queryOptions: vi.fn() } }));
vi.mock('/@/api/business/product/size-group/size-group-api', () => ({ productSizeApi: {}, productSizeGroupApi: { queryOptions: vi.fn() } }));
vi.mock('/@/api/business/product/category/category-api', () => ({ productCategoryApi: { queryList: vi.fn() } }));
vi.mock('/@/views/business/product/item/form.vue', () => ({
  default: defineComponent({
    setup(_, { expose }) {
      const open = ref(false), target = ref<string>();
      expose({ open, showModal(row?: { id: string }) { target.value = row?.id; open.value = true; } });
      return () => h('style-form', { target: target.value, close: () => { open.value = false; } });
    },
  }),
}));
vi.mock('/@/api/business/material/item/item-api', () => ({
  materialItemApi: { queryDetail: vi.fn(), queryPage: vi.fn() },
  materialAccessoryApi: { queryDetail: vi.fn() },
}));
vi.mock('/@/api/business/basic/covenant/covenant-api', () => ({
  basicCovenantApi: { queryPage: vi.fn().mockResolvedValue({ data: { list: [], total: 0 } }) },
}));
vi.mock('/@/api/business/basic/delivery-address/delivery-address-api', () => ({ basicDeliveryAddressApi: { queryDetail: vi.fn() } }));
vi.mock('/@/api/business/partner/supplier-address/supplier-address-api', () => ({
  partnerSupplierAddressApi: { queryPage: vi.fn().mockResolvedValue({ data: { list: [], total: 0 } }), queryDetail: vi.fn() },
}));
vi.mock('/@/api/business/basic/currency/currency-api', () => ({ basicCurrencyApi: { queryDetail: vi.fn() } }));

vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    props: ['open', 'draft', 'saveChanges'],
    setup(props, { slots, expose }) {
      expose({ resetChanges: vi.fn(), requestClose: vi.fn().mockResolvedValue(true), dirty: false });
      return () =>
        props.open
          ? h('record-panel', { draft: props.draft, saveChanges: props.saveChanges }, [
              ...(slots.default?.() || []),
              ...(slots.footer?.({ close: vi.fn() }) || []),
            ])
          : null;
    },
  }),
}));

vi.mock('/@/components/system/common-select/index.vue', () => ({
  default: defineComponent({
    props: ['type', 'params', 'value', 'historicalLabels', 'historicalLabel', 'disabled', 'placeholder'],
    emits: ['update:value'],
    setup(props, { emit }) {
      return () =>
        h('common-select', {
          type: props.type,
          params: props.params,
          value: props.value,
          historicalLabels: props.historicalLabels,
          disabled: props.disabled,
          onPick: (v: string | undefined) => emit('update:value', v),
        });
    },
  }),
}));

vi.mock('/@/components/business/order/components/production-sheets.vue', () => ({
  default: defineComponent({
    props: [
      'group',
      'order',
      'rows',
      'initialRows',
      'editable',
      'busy',
      'periodCandidates',
      'periodCandidateLoading',
      'periodCandidateError',
      'removedMilestoneIds',
      'rescheduleSnapshot',
    ],
    emits: ['change', 'removeMilestone', 'manualMilestoneEdit', 'applyReschedule', 'revertReschedule', 'savedAction'],
    setup(props, { emit }) {
      return () =>
        h('production-sheets-stub', {
          group: props.group,
          rows: props.rows,
          periodCandidates: props.periodCandidates,
          periodCandidateError: props.periodCandidateError,
          removedMilestoneIds: props.removedMilestoneIds,
          rescheduleSnapshot: props.rescheduleSnapshot,
          onEmitChange: (rows: unknown[]) => emit('change', rows),
          onEmitRemoveMilestone: (id: string) => emit('removeMilestone', id),
          onEmitManualEdit: () => emit('manualMilestoneEdit'),
          onEmitApplyReschedule: (preview: unknown, basisKey: string) => emit('applyReschedule', preview, basisKey),
          onEmitRevertReschedule: () => emit('revertReschedule'),
        });
    },
  }),
}));

import {
  actions,
  headerKeys,
  importColumns,
  kinds,
  lineKeys,
  orderApi,
  orderImportColumns,
  transitions,
  type Kind,
  type Line,
  type Order,
  type ProductionMilestonePreviewDTO,
  type ProductionMilestonePreviewVO,
  type SampleOrigin,
} from '/@/api/business/order/order-api';
import { milestoneBasisKey } from '/@/components/business/order/components/production-sheets';
import OrderForm from '/@/components/business/order/form.vue';
import TransferDialog from '/@/components/business/order/components/transfer-dialog.vue';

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
      compilerOptions: {
        mode: 'function',
        bindingMetadata: bindings,
        expressionPlugins: ['typescript'],
        hoistStatic: false,
      },
    });
    const jsCode = ts.transpileModule(compiled.code, {
      compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.None },
    }).outputText;
    component.render = new Function('Vue', jsCode)(VueRuntime);
  }
}
ensureClientRender(OrderForm as unknown as Record<string, unknown>, '../order/form.vue');
ensureClientRender(TransferDialog as unknown as Record<string, unknown>, '../order/components/transfer-dialog.vue');

const formStubs = {
  'a-spin': container('a-spin'),
  'a-alert': container('a-alert'),
  'a-form': container('a-form'),
  'a-form-item': defineComponent({
    props: ['label', 'dataChangeField'],
    setup(props, { slots }) {
      return () => h('a-form-item', { label: props.label, field: props.dataChangeField }, slots.default?.());
    },
  }),
  'a-tabs': defineComponent({
    props: ['activeKey'],
    emits: ['update:activeKey'],
    setup(props, { slots, emit }) {
      return () =>
        h(
          'a-tabs',
          { activeKey: props.activeKey, onSwitch: (key: string) => emit('update:activeKey', key) },
          [...(slots.default?.() || []), ...(slots.rightExtra?.() || [])]
        );
    },
  }),
  'a-tab-pane': defineComponent({
    props: ['tab'],
    setup(props) {
      return () => h('a-tab-pane', { tab: props.tab });
    },
  }),
  'a-space': container('a-space'),
  'a-tag': container('a-tag'),
  'a-modal': container('a-modal'),
  'a-checkbox': container('a-checkbox'),
  'a-radio-group': container('a-radio-group'),
  'a-radio-button': container('a-radio-button'),
  'a-tree-select': container('a-tree-select'),
  'a-tree': container('a-tree'),
  'a-empty': container('a-empty'),
  'a-select': container('a-select'),
  'a-auto-complete': container('a-auto-complete'),
  'a-pagination': container('a-pagination'),
  'a-select-option': container('a-select-option'),
  'a-textarea': container('a-textarea'),
  'a-input-number': defineComponent({
    props: ['value', 'disabled'],
    emits: ['update:value'],
    setup(props, { emit }) {
      return () => h('a-input-number', { value: props.value, disabled: props.disabled, onChange: (v: number | null) => emit('update:value', v) });
    },
  }),
  'a-date-picker': defineComponent({
    props: ['value', 'disabled'],
    emits: ['update:value'],
    setup(props, { emit }) {
      return () => h('a-date-picker', { value: props.value, disabled: props.disabled, onChange: (v: string | undefined) => emit('update:value', v) });
    },
  }),
  'a-input': defineComponent({
    props: ['value', 'disabled'],
    emits: ['update:value'],
    setup(props, { emit }) {
      return () => h('a-input', { value: props.value, disabled: props.disabled, onInput: (v: string) => emit('update:value', v) });
    },
  }),
  'a-button': defineComponent({
    props: ['disabled', 'loading', 'type'],
    emits: ['click'],
    setup(props, { slots, emit }) {
      return () =>
        h(
          'button',
          {
            disabled: props.disabled,
            onClick: () => !props.disabled && emit('click'),
          },
          slots.default?.()
        );
    },
  }),
};

type StyledTestNode = TestNode & { style: Record<string, string>; closest: (selector: string) => null };
const styledNode = (type: string, text = ''): StyledTestNode => ({ ...node(type, text), style: {}, closest: () => null });
const formRenderer = createRenderer<StyledTestNode, StyledTestNode>({
  createElement: (type) => styledNode(type),
  createText: (text) => styledNode('text', text),
  createComment: (text) => styledNode('comment', text),
  setText: (target, text) => {
    target.text = text;
  },
  setElementText: (target, text) => {
    target.text = text;
    target.children = [];
  },
  patchProp: (target, key, _old, value) => {
    target.props[key] = value;
  },
  parentNode: (target) => target.parent as StyledTestNode | null,
  nextSibling: (target) => (target.parent?.children[target.parent.children.indexOf(target) + 1] as StyledTestNode | undefined) || null,
  insert(target, parent, anchor = null) {
    target.parent?.children.splice(target.parent.children.indexOf(target), 1);
    parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, target);
    target.parent = parent;
  },
  remove(target) {
    target.parent?.children.splice(target.parent.children.indexOf(target), 1);
    target.parent = null;
  },
});

function mountForm(kind: Kind, extraProps: Record<string, unknown> = {}) {
  const host = styledNode('root');
  const formRef = ref<{
    start: (row?: Order, copy?: boolean, seed?: { lines: Line[]; source?: Order; sample?: SampleOrigin }) => Promise<unknown>;
    close: () => void;
  }>();
  const Wrapper = defineComponent({
    setup() {
      return () => h(OrderForm, { ref: formRef, kind, ...extraProps });
    },
  });
  const app = formRenderer.createApp(Wrapper);
  app.directive('privilege', {});
  app.provide(ssrContextKey, { modules: new Set() });
  for (const [name, comp] of Object.entries(formStubs)) app.component(name, comp);
  app.mount(host);
  return { host, formRef, unmount: () => app.unmount() };
}

function grantProductionPerms() {
  permState.permissions = new Set([
    'order:productionorder:query',
    'order:productionorder:add',
    'order:productionorder:update',
    'order:productionorder:apsSelect',
    'order:productionorder:milestonePreview',
    'order:fabricpurchase:query',
    'order:fabricpurchase:add',
    'order:fabricrequisition:query',
    'order:fabricrequisition:add',
    'product:item:query',
    'product:item:queryFormalItem',
    'product:item:queryDesignItem',
    'product:item:editFormalItem',
    'material:item:query',
    'customer:archive:query',
    'partner:supplier:query',
    'aps:period:query',
    'aps:workflow:query',
    'aps:node:query',
  ]);
  permState.hiddenFields.clear();
  permState.readonlyFields.clear();
}

const demoStyle = (id = 'I1'): Item => ({
  id, version: 6, code: 'S01', name: '衬衫', approvedFlag: false, disabledFlag: false, designFlag: false, orderAllowedFlag: true,
  colors: [{ id: 'C1', code: 'BL', name: '蓝', nameEn: 'Blue', disabledFlag: false, sortOrder: 1 }],
  sizes: [{ id: 'N1', code: 'M', name: 'M', disabledFlag: false, sortOrder: 1 }],
  skus: [],
});
const ok = <T>(data: T) => ({ code: 0, ok: true, dataType: 1 as const, data });
async function chooseFirstStyle(host: TestNode) {
  all(host).find(node => node.type === 'button' && content(node).trim() === '浏览款号')!.props.onClick();
  await settle();
  await chooseBrowserRow(host);
}
async function chooseBrowserRow(host: TestNode) {
  const table = all(host).find(node => node.type === 'record-table' && node.props['custom-row'])!;
  const row = table.props['data-source'][0];
  table.props['custom-row'](row).onDblclick({ target: {} });
  await settle();
}
beforeEach(() => {
  vi.clearAllMocks();
  grantProductionPerms();
  vi.mocked(itemApi.page).mockResolvedValue(ok({ list: [demoStyle()], total: 1 }));
  vi.mocked(itemApi.detail).mockImplementation(async id => ok(demoStyle(id)));
});

describe('单据边界', () => {
  it.each([
    ['fabricRequisition', 'fabric-requisition'],
    ['accessoryRequisition', 'accessory-requisition'],
    ['fabricPurchase', 'fabric-purchase'],
    ['accessoryPurchase', 'accessory-purchase'],
    ['productionOrder', 'production-order'],
  ] as [Kind, string][])('%s 的查询、写入和流转隔离', (kind, slug) => {
    const api = orderApi(kind);
    const path = '/admin/order/' + slug;
    const row = { id: '860724000002042', version: 6 };
    api.detail(row.id);
    expect(getRequestMock).toHaveBeenLastCalledWith(path + '/' + row.id);
    api.save({}, false);
    expect(postRequestMock).toHaveBeenLastCalledWith(path, {});
    api.save(row, true);
    expect(putRequestMock).toHaveBeenLastCalledWith(path, row);
    api.action('delete', row);
    expect(deleteRequestMock).toHaveBeenLastCalledWith(path, row);
    for (const op of Object.keys(actions).filter((k) => k !== 'delete')) {
      api.action(op, row);
      expect(putRequestMock).toHaveBeenLastCalledWith(path + '/' + op, row);
    }
    expect('previewMilestones' in api).toBe(kind === 'productionOrder');
  });

  it('仅生产订单暴露 milestone-preview 试算接口，导入列保留生产周期与周期方案', () => {
    const dto: ProductionMilestonePreviewDTO = {
      orderId: '5001',
      version: 3,
      periodId: '9001',
      deliveryDate: '2026-12-20',
      cycleDays: 10,
    };
    orderApi('productionOrder').previewMilestones(dto);
    expect(postRequestMock).toHaveBeenLastCalledWith('/admin/order/production-order/milestone-preview', dto);

    const prodFields = orderImportColumns('productionOrder').map((c) => c.field);
    expect(prodFields).toContain('cycleDays');
    expect(prodFields).toContain('periodName');
    for (const other of ['fabricPurchase', 'accessoryPurchase', 'fabricRequisition', 'accessoryRequisition'] as Kind[]) {
      const fields = orderImportColumns(other).map((c) => c.field);
      expect(fields).not.toContain('periodName');
      expect(fields).not.toContain('cycleDays');
    }
  });

  it('五套列配置和菜单权限不混用', () => {
    const allKinds = Object.values(kinds);
    expect(new Set(allKinds.map((v) => v.tableId)).size).toBe(5);
    expect(new Set(allKinds.map((v) => v.perm)).size).toBe(5);
  });

  it('单号、状态、金额与人员审计字段只读，导入无越权列', () => {
    const writable = new Set<string>([...headerKeys, ...lineKeys]);
    for (const k of ['orderNo', 'status', 'approvedBy', 'financeBy', 'totalAmount', 'amount', 'createBy', 'updateBy'])
      expect(writable.has(k)).toBe(false);
    for (const c of importColumns) expect(c.field === 'groupKey' || writable.has(c.field)).toBe(true);
  });

  it('已审核单据不能删除，结案和作废均有逆向入口', () => {
    expect(transitions.DRAFT).toContain('delete');
    expect(transitions.APPROVED).not.toContain('delete');
    expect(transitions.FINANCED).not.toContain('delete');
    expect(transitions.CLOSED).toEqual(['reopen']);
    expect(transitions.CANCELLED).toEqual(['restore']);
  });
});

describe('业务候选浏览与原下拉联动', () => {
  function mountField(request: ArchiveRequest) {
    const host = styledNode('root');
    const disabled = ref(false);
    const owner = ref({ id: 'L1' });
    const onChoose = vi.fn();
    const app = formRenderer.createApp(defineComponent({
      setup: () => () => h(ArchiveBrowseField, { label: '测试来源', request, disabled: disabled.value, context: owner.value, onChoose },
        { default: ({ browsing }: { browsing: boolean }) => h('old-selector', { disabled: browsing }) }),
    }));
    app.provide(ssrContextKey, { modules: new Set() });
    for (const [name, comp] of Object.entries(formStubs)) app.component(name, comp);
    app.mount(host);
    const control = () => all(host).find(el => el.props.class === 'browse-control')!;
    const open = async () => {
      control().props.onDblclickCapture({ target: {}, preventDefault: vi.fn(), stopPropagation: vi.fn() });
      await settle();
    };
    return { host, disabled, owner, onChoose, control, open, unmount: () => app.unmount() };
  }

  it('销售规格沿用原接口，F4 打开时下拉暂停，翻页仅使用本次结果，按 Enter 只回填一次', async () => {
    const field = mountField({ kind: 'sales', field: 'skuId' });
    const results = Array.from({ length: 18 }, (_, i) => ({ id: '900719925474099' + i, label: '款号' + i, color: '藏蓝', size: 'M' }));
    getRequestMock.mockResolvedValueOnce(ok(results)).mockResolvedValueOnce(ok([results[10]]));
    try {
      const key = { key: 'F4', stopPropagation: vi.fn(), preventDefault: vi.fn() };
      const handler = field.control().props.onKeydown;
      if (Array.isArray(handler)) handler.forEach(fn => fn(key));
      else handler(key);
      await settle();
      expect(getRequestMock).toHaveBeenCalledWith('/admin/sales/order/skuId/options', { keyword: undefined, id: undefined });
      expect(all(field.host).find(el => el.type === 'old-selector')!.props.disabled).toBe(true);
      const pager = all(field.host).find(el => el.type === 'a-pagination')!;
      pager.props.onChange(2, 10);
      await settle();
      const table = all(field.host).find(el => el.type === 'record-table')!;
      const row = table.props['data-source'][0];
      expect(row).toMatchObject(results[10]);
      const bindings = table.props['custom-row'](row);
      const event = { target: {}, preventDefault: vi.fn(), key: 'Enter' };
      bindings.onKeydown({ ...event, currentTarget: event.target });
      bindings.onDblclick(event);
      await settle();
      expect(field.onChoose).toHaveBeenCalledTimes(1);
      expect(field.onChoose).toHaveBeenCalledWith(expect.objectContaining(results[10]));
      expect(all(field.host).find(el => el.type === 'old-selector')!.props.disabled).toBe(false);
      expect(getRequestMock).toHaveBeenCalledTimes(2);
      expect(getRequestMock).toHaveBeenLastCalledWith('/admin/sales/order/skuId/options', { keyword: undefined, id: results[10].id });
    } finally { field.unmount(); }
  });

  it.each([
    ['同名不同人', { id: '9007199254740993112', label: '同名客户' }],
    ['改名', { id: '9007199254740993111', label: '新名称' }],
    ['停用', { id: '9007199254740993111', label: '同名客户', disabledFlag: true }],
  ] as const)('销售客户复核发生%s，禁止沿用旧行或按名称替换', async (_, replacement) => {
    const field = mountField({ kind: 'sales', field: 'customerId' });
    const initial = { id: '9007199254740993111', label: '同名客户' };
    getRequestMock.mockResolvedValueOnce(ok([initial])).mockResolvedValueOnce(ok([replacement]));
    try {
      await field.open();
      await chooseBrowserRow(field.host);
      expect(getRequestMock).toHaveBeenLastCalledWith('/admin/sales/order/customerId/options', { id: initial.id, keyword: undefined });
      expect(field.onChoose).not.toHaveBeenCalled();
      expect(all(field.host).find(el => el.type === 'record-table')!.props['data-source']).toEqual([]);
    } finally { field.unmount(); }
  });
  it('制单精确重查同一来源的版本，换版不再交给下游带入', async () => {
    const source = { id: '501', version: 7, orderNo: 'M-501' };
    getRequestMock.mockResolvedValueOnce(ok([source])).mockResolvedValueOnce(ok([{ ...source, version: 8 }]));
    const field = mountField({ kind: 'mps' });
    try {
      await field.open();
      await chooseBrowserRow(field.host);
      expect(getRequestMock).toHaveBeenLastCalledWith('/admin/mps/order/options', { id: source.id, keyword: undefined });
      expect(field.onChoose).not.toHaveBeenCalled();
    } finally { field.unmount(); }
  });
  it('制单候选只查可下达来源，取消后过期响应不能重新打开或回填', async () => {
    let release!: (value: unknown) => void;
    getRequestMock.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const field = mountField({ kind: 'mps' });
    try {
      await field.open();
      expect(getRequestMock).toHaveBeenCalledWith('/admin/mps/order/options', { keyword: undefined, id: undefined });
      all(field.host).find(el => el.type === 'a-modal')!.props.onCancel();
      await settle();
      release(ok([{ id: '120', orderNo: 'PO-0120', version: 1 }]));
      await settle();
      expect(all(field.host).some(el => el.type === 'a-modal')).toBe(false);
      expect(field.onChoose).not.toHaveBeenCalled();
    } finally { field.unmount(); }
  });

  it('换行、禁用与原有控件内部按钮双击均不会回填客户', async () => {
    const field = mountField({ kind: 'sales', field: 'customerId' });
    try {
      field.control().props.onDblclickCapture({ target: { closest: () => true } });
      expect(getRequestMock).not.toHaveBeenCalled();
      getRequestMock.mockResolvedValue(ok([{ id: '10', label: '甲' }]));
      await field.open();
      expect(getRequestMock).toHaveBeenCalledWith('/admin/sales/order/customerId/options', { keyword: undefined, id: undefined });
      field.owner.value = { id: 'L2' };
      await settle();
      expect(all(field.host).some(el => el.type === 'a-modal')).toBe(false);
      await field.open();
      field.disabled.value = true;
      await settle();
      expect(all(field.host).some(el => el.type === 'a-modal')).toBe(false);
      expect(field.onChoose).not.toHaveBeenCalled();
    } finally { field.unmount(); }
  });

  it('样品款色绑定当前真实主款并在文字选项内筛选，返修和无父款不走通用窗', async () => {
    expect(sampleRequest('order', 'color')).toBeUndefined();
    expect(sampleRequest('schedule', 'repairLineId', '81')).toBeUndefined();
    const source = sampleRequest('order', 'color', '123')!;
    expect(describeArchive(source).source).toBeUndefined();
    getRequestMock.mockResolvedValueOnce(ok([{ id: '红', label: '红' }, { id: '蓝绿', label: '蓝绿' }]));
    const result = await archiveOptions(source, '蓝', 1, 10, () => true);
    expect(getRequestMock).toHaveBeenCalledWith('/admin/sample/order/options/color', { keyword: '蓝', parent: '123' });
    expect(result).toEqual({ local: true, rows: [{ id: '蓝绿', label: '蓝绿' }], total: 1 });
    getRequestMock.mockResolvedValueOnce(ok([{ id: '蓝', label: '蓝' }]));
    expect(await confirmArchive(source, result.rows[0], '蓝', 1, 10, () => true)).toBeUndefined();
    expect(getRequestMock).toHaveBeenLastCalledWith('/admin/sample/order/options/color', { keyword: '蓝', parent: '123' });
    expect(describeArchive(sampleRequest('order', 'styleId')!).source).toBe('productItem');
    expect(describeArchive(sampleRequest('order', 'factoryId')!).source).toBe('partnerFactory');
    expect(describeArchive(sampleRequest('quote', 'customerId')!).source).toBe('customer');
  });

  it('受限供应商仅按名称查询，排除停用及隐藏编码，并保留服务端分页', async () => {
    getRequestMock.mockResolvedValueOnce(ok({ list: [{ id: '11', name: '甲', code: 'A' }, { id: '12', name: '乙', status: 0 }], total: 60 }));
    const result = await archiveOptions({ kind: 'partner', field: 'supplier' }, '甲', 2, 20, (_, k) => k === 'name');
    expect(getRequestMock).toHaveBeenCalledWith('/admin/partner/supplier/page', {
      status: 1, pageNum: 2, pageSize: 20, headerFilters: [{ field: 'name', value: '甲' }],
    });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ id: '11', name: '甲', label: '甲', code: undefined });
    expect(result.total).toBe(60);
    expect(result.local).toBe(false);
  });

  it('采购物料保持供货范围和字段可见性，面辅料表格独立', async () => {
    const request: ArchiveRequest = { kind: 'material', fabric: true, showCode: true, showName: false, supplyArchiveId: '700' };
    vi.mocked(materialItemApi.queryPage).mockResolvedValueOnce(ok({ list: [{ id: '11', version: 0, code: 'F01', name: '面料甲' }], total: 57 }));
    const result = await archiveOptions(request, 'F', 3, 15, () => true);
    expect(materialItemApi.queryPage).toHaveBeenCalledWith({ keyword: 'F', pageNum: 3, pageSize: 15, supplyArchiveId: '700', disabledFlag: false });
    expect(result.rows[0]).toMatchObject({ label: 'F01', id: '11', name: undefined });
    vi.mocked(materialItemApi.queryPage).mockResolvedValueOnce(ok({ list: [{ id: '11', version: 1, code: 'F01', name: '面料甲' }], total: 57 }));
    expect(await confirmArchive(request, result.rows[0], 'F', 3, 15, () => true)).toBeUndefined();
    expect(materialItemApi.queryPage).toHaveBeenLastCalledWith({ keyword: 'F', pageNum: 3, pageSize: 15, supplyArchiveId: '700', disabledFlag: false });
    expect(describeArchive(request).tableId).not.toBe(describeArchive({ ...request, fabric: false }).tableId);
  });
});

describe('订单规格只按原始货品规格主键绑定', () => {
  function setup() {
    permState.permissions.add('product:barcode:query');
    permState.permissions.add('product:brand:query');
    const item = demoStyle();
    const common = { itemId: item.id, itemColorId: 'C1', itemSizeId: 'N1', disabledFlag: false, version: 0, subItemCode: '' };
    item.skus = [
      { ...common, id: '9007199254740994', barcode: '0001' },
      { ...common, id: '9007199254740995', barcode: '0002', subItemCode: '子款甲', version: 3 },
      { ...common, id: '5', barcode: '0003', disabledFlag: true },
      { ...common, id: '7', barcode: '0004', itemBrandId: 'B1' },
      { ...common, id: '8', barcode: '0005', itemId: '其他款号' },
    ];
    item.brands = [{ id: 'B1', brandId: '23', primaryFlag: false, brandName: '授权品牌' }];
    const draft = ref<Order>({ lines: ['A', 'B'].map(po => ({ itemId: item.id, color: '蓝', colorCode: 'BL', sizeName: 'M', po, quantity: '2' })) });
    const style = useProductionStyle({
      production: true, draft, busy: () => false, mayPick: () => true, fixed: () => false, view: () => true,
      lineView: () => true, lineWrite: () => !permState.readonlyFields.has('productionOrderLine.skuId'),
      canFill: () => true, catalog: () => { throw new Error('不得由色码推算规格'); },
    });
    style.remember(item);
    return { item, draft, style, first: draft.value.lines![0], second: draft.value.lines![1] };
  }

  it('历史单有不可见的主款时不显示残留名称，也不误报为多款', () => {
    const { style, draft } = setup();
    draft.value = { id: '12', lines: [{ itemId: '71', itemName: '原款' }, { itemId: '71', itemName: '原款' }] };
    style.reset(draft.value);
    expect(style.label.value).toBe('原款');
    draft.value.lines = [{ itemName: '受限款' }, { itemId: '71', itemName: '原款' }];
    style.reset(draft.value);
    expect(style.label.value).toBe('款号不可见或未记录');
    draft.value.lines = [{}, {}];
    expect(style.label.value).toBe('款号不可见或未记录');
    draft.value.lines = [{ itemId: '71' }, { itemId: '72' }];
    expect(style.label.value).toBe('历史明细含不同款号');
    draft.value.lines = [];
    expect(style.label.value).toBe('');
  });

  it('相同款色码的不同 PO 可选不同规格，保留前导零和大整数主键，未选择不提交', () => {
    const { first, second, style } = setup();
    const choices = style.skuChoices(first);
    expect(choices.map(row => row.label)).toEqual(['0001', '0002 · 子款甲']);
    expect(orderSkuPatch(first)).toBeUndefined();
    style.chooseSku(first, choices[0]);
    style.chooseSku(second, choices[1]);
    expect(orderSkuText(first)).toBe('0001');
    expect(orderSkuPatch(first)).toEqual({ skuId: '9007199254740994', skuVersion: 0 });
    expect(orderSkuPatch(second)).toEqual({ skuId: '9007199254740995', skuVersion: 3 });
    expect(orderSkuPatch(first, { ...first, quantity: '1' })).toBeUndefined();
    expect(orderSkuText({})).toBe('—');
    expect(orderSkuText({ skuRecorded: false })).toBe('未记录 SKU');
    const source = { salesSkuBarcode: 'S-001', skuRecorded: false };
    expect(orderSkuText(source)).toBe('未记录 SKU');
    expect(orderSkuPatch(source)).toBeUndefined();
    expect(orderSkuPatch({ ...first, ...source }, first)).toBeUndefined();
  });

  it('变更单行色码撤下原规格，其他行、数量和 PO 留存，历史原行未显式选择则保持空白', async () => {
    const { first, second, style } = setup();
    first.id = '12';
    first.skuRecorded = false;
    style.chooseSku(first, style.skuChoices(first)[0]);
    style.chooseSku(second, style.skuChoices(second)[1]);
    const before = { ...first };
    first.sizeName = 'L';
    await settle();
    expect(first.skuId).toBeUndefined();
    expect(first).toMatchObject({ po: 'A', quantity: '2', skuRecorded: false });
    expect(orderSkuPatch(first, before)).toEqual({ skuId: null, skuVersion: null });
    expect(orderSkuText(second)).toBe('0002');
    expect(style.skuChoices(first)).toEqual([]);
  });

  it('订单品牌必须与款号品牌关系一致，品牌范围、规格只读及来源锁分别生效', () => {
    const { first, draft, style } = setup();
    draft.value.brandId = '23';
    expect(style.skuChoices(first).map(row => row.label)).toContain('0004 · 授权品牌');
    draft.value.brandId = '24';
    expect(style.skuChoices(first)).toHaveLength(2);
    draft.value.brandId = '23';
    permState.hiddenFields.add('productBrand.name');
    expect(style.skuChoices(first)).toHaveLength(2);
    permState.hiddenFields.add('productBarcode.subItemCode');
    expect(style.skuChoices(first)).toHaveLength(1);
    permState.readonlyFields.add('productionOrderLine.skuId');
    expect(style.mayEditSku(first)).toBe(false);
    permState.readonlyFields.clear();
    draft.value.skuSelectionLocked = true;
    expect(style.skuChoices(first)).toHaveLength(0);
  });

  it('撤权后旧候选不能带入，旧行只改数量不重验规格版本', () => {
    const { first, style } = setup();
    const option = style.skuChoices(first)[0];
    permState.permissions.delete('product:barcode:query');
    style.chooseSku(first, option);
    expect(first.skuId).toBeUndefined();
    expect(style.skuChoices(first)).toEqual([]);
    const old = { ...first, id: '1', skuId: '99', skuVersion: 1 };
    expect(changedVariants([{ ...old, quantity: '3' }], [old])).toEqual([]);
    expect(changedVariants([{ ...old, skuId: '98', skuVersion: 2 }], [old])).toHaveLength(1);
  });
});

describe('生产主款与档案浏览', () => {
  it('候选按阶段与许可独立过滤，零值和可选查询不混淆', () => {
    expect(productionItemQuery(2, 10, ' S01 ', 'formal', false, '9007199254740994')).toEqual({
      pageNum: 2, pageSize: 10, disabledFlag: false, orderScene: 'PRODUCTION', keyword: 'S01',
      designFlag: false, orderAllowedFlag: false, customerId: '9007199254740994',
    });
    expect(productionItemQuery(1, 20, '', 'design')).toMatchObject({ designFlag: true });
    expect(productionItemQuery(1, 20, ' ', 'all')).toEqual({ pageNum: 1, pageSize: 20, disabledFlag: false, orderScene: 'PRODUCTION' });
  });

  it('设计款无 SKU 时按启用款色尺码，已有 SKU 时必须使用真实组合', () => {
    const item = demoStyle();
    item.colors!.push({ id: 'C2', code: 'RD', name: '红', sortOrder: 2, disabledFlag: false });
    item.sizes!.push({ id: 'N2', code: 'L', name: 'L', sortOrder: 2, disabledFlag: false });
    const read = () => true;
    expect(productionStyle({ ...item, designFlag: true }, read).accepts({ color: '红', sizeName: 'M' })).toBe(true);
    const sku = { version: 0, disabledFlag: false };
    item.skus = [
      { ...sku, id: '1', itemColorId: 'C1', itemSizeId: 'N1' },
      { ...sku, id: '2', itemColorId: 'C2', itemSizeId: 'N2' },
      { ...sku, id: '3', itemColorId: 'C2', itemSizeId: 'N1', disabledFlag: true },
    ];
    const style = productionStyle(item, read);
    expect(style.accepts({ color: '红', sizeName: 'M' })).toBe(false);
    expect(style.accepts({ color: '蓝', colorCode: 'RD', sizeName: 'L' })).toBe(false);
    expect(style.accepts({ color: '蓝', colorCode: 'BL', sizeName: 'M' })).toBe(true);
    expect(() => productionStyle(item, (resource, key) => resource !== 'productSku' || key !== 'disabledFlag')).toThrow('配码需查看');
    item.colors![0].disabledFlag = true;
    expect(productionStyle(item, read).item.sizes!.map(row => row.code)).toEqual(['L']);
    item.colors![1].disabledFlag = true;
    expect(() => productionStyle(item, read)).toThrow('缺少可用');
  });

  it('不同 PO 和交期可用同款同色码，历史数量修改无需重验主款', () => {
    const row = { id: '12', itemId: 'I1', color: '蓝', sizeName: 'M', quantity: '1' };
    const next = { ...row, id: undefined, po: 'P2', dueDate: '2099-12-30' };
    expect(onlyStyle([row, next])?.itemId).toBe('I1');
    expect(onlyStyle([row, { ...next, itemId: 'I2' }])).toBeUndefined();
    expect(changedVariants([{ ...row, quantity: '5' }, next], [row])).toEqual([next]);
    expect(changedVariants([{ ...row, color: '红' }], [row])).toHaveLength(1);
  });

  it('款号客户、主品牌、唯一加工厂与年份按来源查看权限带入', () => {
    const item = demoStyle();
    item.customers = [{ customerId: 'C1', customerName: '甲', customerItemCode: 'X9' }];
    item.factories = [{ factoryId: 'F1', factoryName: '加工一厂' }];
    item.brands = [{ brandId: 'B1', brandName: '品牌一', primaryFlag: true }];
    item.productYear = 2026;
    const entries = styleDefaults(item, undefined, () => true, true);
    expect(entries.map(row => row.field)).toEqual(['partyId', 'customerStyle', 'brandId', 'factoryId', 'yearName']);
    const limited = styleDefaults(item, 'C2', (_, key) => !['brands', 'productYear', 'factories'].includes(key), true);
    expect(limited).toEqual([]);
  });

  const detailedStyle = (): Item => ({
    ...demoStyle(), categoryId: '9007199254740993988', unitId: 'U1', productYear: 2026, seasonId: 'Q1',
    brands: [{ brandId: 'B1', brandName: '演练品牌', primaryFlag: true }, { brandId: 'B3', primaryFlag: false }],
    designer: '演练设计师', styleId: 'T1', waveId: 'W1', sizeGroupId: 'G1',
  });
  const browseItem = async (host: TestNode) => {
    all(host).find(node => node.type === 'button' && content(node).trim() === '浏览款号')!.props.onClick();
    await settle();
    await settle();
    return () => all(host).find(node => node.type === 'record-table' && node.props['custom-row'])!.props;
  };
  const grantStyleMetadata = () => {
    for (const source of ['category', 'brand', 'style', 'sizeGroup']) permState.permissions.add('product:' + source + ':query');
    const item = detailedStyle();
    vi.mocked(itemApi.page).mockResolvedValue(ok({ list: [item, { ...item, id: 'I2', categoryId: 'C2' }], total: 2 }));
    vi.mocked(productCategoryApi.queryList).mockResolvedValue(ok([{ id: item.categoryId!, version: 0, code: 'C01', name: '上装' }]));
    vi.mocked(productStyleApi.queryOptions).mockResolvedValue(ok([{ value: 'T1', label: '休闲' }]));
    vi.mocked(productSizeGroupApi.queryOptions).mockResolvedValue(ok([{ value: 'G1', label: '常规组' }]));
    vi.mocked(itemApi.options).mockResolvedValue(ok([
      { field: 'unitId', id: 'U1', dataLabel: '件', dataValue: 'pc', disabledFlag: false },
      { field: 'seasonId', id: 'Q1', dataLabel: '春季', dataValue: 'spring', disabledFlag: false },
      { field: 'waveId', id: 'W1', dataLabel: '第一波', dataValue: '1', disabledFlag: false },
    ]));
    return item;
  };
  it('款号浏览复用分类树与本页授权选项，分类筛选和重置不逐行拉详情', async () => {
    const item = grantStyleMetadata();
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start();
      await settle();
      const table = await browseItem(host);
      expect(table()['data-source'][0]).toMatchObject({
        categoryCode: 'C01', categoryName: '上装', unit: '件', year: 2026, season: '春季', brands: '演练品牌',
        designer: '演练设计师', style: '休闲', wave: '第一波', sizeGroup: '常规组',
      });
      expect(table()['data-source'][1].categoryName).toBeUndefined();
      expect(table().columns.map((column: { title: string }) => column.title)).toEqual(expect.arrayContaining([
        '分类编号', '分类名称', '单位', '年份', '季节', '品牌', '设计师', '款式风格', '波段', '尺码组',
      ]));
      for (const method of [itemApi.options, productStyleApi.queryOptions, productSizeGroupApi.queryOptions, productCategoryApi.queryList])
        expect(method).toHaveBeenCalledTimes(1);
      all(host).find(node => node.type === 'a-tree-select')!.props.onChange(item.categoryId);
      await settle();
      await settle();
      expect(itemApi.page).toHaveBeenLastCalledWith(expect.objectContaining({ categoryId: item.categoryId, pageNum: 1 }));
      expect(table()['data-source']).toHaveLength(1);
      all(host).find(node => node.type === 'button' && content(node).trim() === '重置')!.props.onClick();
      await settle();
      expect(vi.mocked(itemApi.page).mock.calls.at(-1)?.[0]).not.toHaveProperty('categoryId');
      expect(itemApi.detail).not.toHaveBeenCalled();
      expect(postRequestMock).not.toHaveBeenCalled();
    } finally { unmount(); }
  });
  it('撤销关联查询、来源名称和款号字段后不读取选项，不保留后端误返的品牌等值', async () => {
    grantStyleMetadata();
    permState.permissions.delete('product:category:query');
    permState.permissions.delete('product:style:query');
    for (const field of ['productBrand.name', 'productSizeGroup.name', 'productItem.unitId', 'productItem.seasonId',
      'productItem.waveId', 'productItem.designer', 'productItem.productYear']) permState.hiddenFields.add(field);
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start();
      await settle();
      const table = await browseItem(host);
      for (const method of [itemApi.options, productStyleApi.queryOptions, productSizeGroupApi.queryOptions, productCategoryApi.queryList])
        expect(method).not.toHaveBeenCalled();
      expect(all(host).some(node => node.type === 'a-tree-select')).toBe(false);
      const keys = table().columns.map((column: { dataIndex: string }) => column.dataIndex);
      for (const key of ['categoryCode', 'categoryName', 'unit', 'year', 'season', 'brands', 'designer', 'style', 'wave', 'sizeGroup']) {
        expect(keys).not.toContain(key);
        expect(table()['data-source'][0]).not.toHaveProperty(key);
      }
      expect(all(host).some(node => ['新增款号', '修改款号'].includes(content(node).trim()))).toBe(false);
    } finally { unmount(); }
  });
  it('分类仅有名称权时不生成编号列，迟到的选项不能进入新窗口', async () => {
    grantStyleMetadata();
    permState.hiddenFields.add('productCategory.code');
    let release!: (value: ReturnType<typeof ok<{ value: string; label: string }[]>>) => void;
    vi.mocked(productStyleApi.queryOptions).mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start();
      await settle();
      const first = await browseItem(host);
      expect(first()['data-source']).toHaveLength(0);
      all(host).find(node => node.type === 'a-modal' && node.props.title === '浏览款号')!.props.onCancel();
      await settle();
      const current = await browseItem(host);
      release(ok([{ value: 'T1', label: '过期款式' }]));
      await settle();
      expect(current()['data-source'][0]).toMatchObject({ categoryName: '上装', style: '休闲' });
      expect(current()['data-source'][0]).not.toHaveProperty('categoryCode');
      expect(current().columns.some((column: { dataIndex: string }) => column.dataIndex === 'categoryCode')).toBe(false);
      expect(itemApi.detail).not.toHaveBeenCalled();
    } finally { unmount(); }
  });
  it.each(['新增款号', '修改款号'])('%s 使用原档案表单，退出按原条件重新查，不能自动带入订单', async action => {
    permState.permissions.add('product:item:add');
    permState.permissions.add('product:item:update');
    vi.mocked(itemApi.page).mockResolvedValue(ok({ list: [{ ...demoStyle(), orderAllowedFlag: false }], total: 1 }));
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start();
      await settle();
      const table = await browseItem(host);
      const command = () => all(host).find(node => node.type === 'button' && content(node).trim() === action)!;
      if (action === '修改款号') {
        expect(command().props.disabled).toBe(true);
        table()['custom-row'](table()['data-source'][0]).onClick({ target: {}, detail: 1 });
        await settle();
      }
      expect(command().props.disabled).toBe(false);
      command().props.onClick();
      await vi.dynamicImportSettled();
      await settle();
      const editor = all(host).find(node => node.type === 'style-form')!;
      expect(editor.props.target).toBe(action === '修改款号' ? 'I1' : undefined);
      expect(all(host).find(node => node.type === 'a-modal' && node.props.title === '浏览款号')!.props.open).toBe(false);
      editor.props.close();
      await settle();
      expect(itemApi.page).toHaveBeenCalledTimes(2);
      expect(all(host).find(node => node.type === 'a-modal' && node.props.title === '浏览款号')!.props.open).toBe(true);
      expect(all(host).find(node => node.type === 'record-panel')!.props.draft.lines).toEqual([]);
      expect(postRequestMock).not.toHaveBeenCalled();
    } finally { unmount(); }
  });

  it('新增缺名称编辑权时隐藏，已允许下单的未审款不能从浏览窗口修改', async () => {
    permState.permissions.add('product:item:add');
    permState.permissions.add('product:item:update');
    permState.readonlyFields.add('productItem.name');
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start();
      await settle();
      const table = await browseItem(host);
      table()['custom-row'](table()['data-source'][0]).onClick({ target: {}, detail: 1 });
      await settle();
      expect(all(host).some(node => node.type === 'button' && content(node).trim() === '新增款号')).toBe(false);
      expect(all(host).find(node => node.type === 'button' && content(node).trim() === '修改款号')!.props.disabled).toBe(true);
    } finally { unmount(); }
  });
  it('单设计授权自动选设计款，挡住正式款回包，新建继承设计入口', async () => {
    permState.permissions.delete('product:item:queryFormalItem');
    permState.permissions.delete('product:item:editFormalItem');
    permState.permissions.add('product:item:add');
    permState.permissions.add('product:item:update');
    const design = { ...demoStyle('D'), designFlag: true, orderAllowedFlag: false };
    vi.mocked(itemApi.page).mockResolvedValue(ok({ list: [demoStyle('F'), design], total: 2 }));
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start();
      await settle();
      const table = await browseItem(host);
      const field = all(host).find(node => node.type === 'a-radio-group')!;
      expect(field.props).toMatchObject({ value: 'design', disabled: true });
      field.props['onUpdate:value']('formal');
      expect(itemApi.page).toHaveBeenLastCalledWith(expect.objectContaining({ designFlag: true }));
      expect(table()['data-source']).toEqual([expect.objectContaining({ id: 'D', editable: true })]);
      all(host).find(node => node.type === 'button' && content(node).trim() === '新增款号')!.props.onClick();
      await vi.dynamicImportSettled();
      await settle();
      expect(all(host).find(node => node.type === 'style-form')!.props['initial-design-flag']).toBe(true);
    } finally { unmount(); }
  });
  it('隐藏阶段不传阶段筛选，单查询仍拒绝越界记录，缺正式编辑权不开放修改', async () => {
    permState.permissions.delete('product:item:queryDesignItem');
    permState.permissions.delete('product:item:editFormalItem');
    permState.permissions.add('product:item:update');
    permState.hiddenFields.add('productItem.designFlag');
    const formal = { ...demoStyle(), designFlag: undefined, orderAllowedFlag: false };
    vi.mocked(itemApi.page).mockResolvedValue(ok({ list: [formal, { ...demoStyle('D'), designFlag: true }], total: 2 }));
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start();
      await settle();
      const table = await browseItem(host);
      expect(vi.mocked(itemApi.page).mock.calls.at(-1)?.[0]).not.toHaveProperty('designFlag');
      expect(table()['data-source']).toEqual([expect.objectContaining({ id: 'I1', editable: false, stage: undefined })]);
      expect(all(host).some(node => node.type === 'button' && content(node).trim() === '修改款号')).toBe(false);
    } finally { unmount(); }
  });
  it('无阶段查询权仍显示生产单历史款号和配码，不读取现款或复制新单', async () => {
    permState.permissions.delete('product:item:queryDesignItem');
    permState.permissions.delete('product:item:queryFormalItem');
    const line = { id: 'L1', itemId: 'I1', itemCode: 'S01', itemName: '原款', quantity: '100', color: '蓝', sizeName: 'M' };
    getRequestMock.mockResolvedValue({ data: { id: '5001', version: 4, status: 'DRAFT', lines: [line] } });
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start({ id: '5001' });
      await settle();
      expect(all(host).find(node => node.type === 'record-panel')!.props.draft.lines).toEqual([expect.objectContaining(line)]);
      expect(all(host).find(node => node.props['aria-label'] === '主款号')?.props.value).toBe('S01 · 原款');
      expect(all(host).some(node => node.type === 'button' && content(node).trim() === '浏览款号')).toBe(false);
      expect(itemApi.page).not.toHaveBeenCalled();
      expect(itemApi.detail).not.toHaveBeenCalled();
    } finally { unmount(); }
    const copy = mountForm('productionOrder');
    try {
      getRequestMock.mockClear();
      await copy.formRef.value!.start({ id: '5001' }, true);
      await settle();
      expect(getRequestMock).not.toHaveBeenCalled();
      expect(postRequestMock).not.toHaveBeenCalled();
    } finally { copy.unmount(); }
  });
  it('款号按明确布尔值核对阶段与许可，全部状态不把字符串标成正式、设计或允许下单', async () => {
    const formal = demoStyle('F');
    const design = { ...demoStyle('D'), designFlag: true, orderAllowedFlag: false };
    const invalid = { ...demoStyle('X'), designFlag: 'false', orderAllowedFlag: '1' } as unknown as Item;
    const missing = { ...demoStyle('Z'), designFlag: undefined, orderAllowedFlag: undefined };
    vi.mocked(itemApi.page).mockResolvedValue(ok({ list: [formal, design, invalid, missing], total: 4 }));
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start();
      await settle();
      all(host).find(node => node.type === 'button' && content(node).trim() === '浏览款号')!.props.onClick();
      await settle();
      const rows = () => all(host).find(node => node.type === 'record-table' && node.props['custom-row'])!.props['data-source'];
      const change = async (type: string, value: string) => {
        const field = all(host).find(node => node.type === type && (type === 'a-radio-group' || node.props['aria-label'] === '下单许可'))!;
        field.props['onUpdate:value'](value);
        await field.props.onChange();
        await settle();
      };
      expect(rows()).toEqual([expect.objectContaining({ id: 'F', stage: '正式款', allowance: '允许下单' })]);
      await change('a-radio-group', 'design');
      expect(rows()).toEqual([expect.objectContaining({ id: 'D', stage: '设计款', allowance: '未允许下单' })]);
      await change('a-radio-group', 'all');
      expect(rows()).toHaveLength(4);
      for (const row of rows().slice(2)) expect(row).toMatchObject({ stage: undefined, allowance: undefined });
      await change('a-select', 'no');
      expect(itemApi.page).toHaveBeenLastCalledWith(expect.objectContaining({ orderAllowedFlag: false }));
      expect(rows()).toEqual([expect.objectContaining({ id: 'D' })]);
      await change('a-select', 'yes');
      expect(rows()).toEqual([expect.objectContaining({ id: 'F' })]);
    } finally { unmount(); }
  });

  it.each(['stage', 'allowance', 'action', 'field', 'formalRight'])('确认详情遇到 %s 漂移，即使版本未变也不能带入', async drift => {
    let release!: (value: ReturnType<typeof ok<Item>>) => void;
    vi.mocked(itemApi.detail).mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start();
      await settle();
      await chooseFirstStyle(host);
      if (drift === 'action') permState.permissions.delete('product:item:query');
      if (drift === 'formalRight') permState.permissions.delete('product:item:queryFormalItem');
      if (drift === 'field') permState.hiddenFields.add('productItem.designFlag');
      release(ok({ ...demoStyle(), designFlag: drift === 'stage', orderAllowedFlag: drift !== 'allowance' }));
      await settle();
      expect(all(host).find(node => node.type === 'record-panel')!.props.draft.lines).toEqual([]);
      expect(postRequestMock).not.toHaveBeenCalled();
    } finally { unmount(); }
  });

  it('浏览时无阶段和许可查看权不发送筛选字段，翻页后取消不写入草稿', async () => {
    permState.hiddenFields.add('productItem.designFlag');
    permState.hiddenFields.add('productItem.orderAllowedFlag');
    vi.mocked(itemApi.page).mockResolvedValue(ok({ list: [demoStyle()], total: 42 }));
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start();
      await settle();
      const input = all(host).find(node => node.type === 'a-input' && node.props['aria-label'] === '主款号')!;
      input.props.onDblclick({ stopPropagation: vi.fn() });
      await settle();
      const pager = all(host).find(node => node.type === 'a-pagination')!;
      await pager.props.onChange(2, 10);
      await settle();
      expect(itemApi.page).toHaveBeenLastCalledWith({ pageNum: 2, pageSize: 10, disabledFlag: false, orderScene: 'PRODUCTION' });
      const table = all(host).find(node => node.type === 'record-table' && node.props['custom-row'])!;
      expect(table.props['data-source'][0]).toMatchObject({ stage: undefined, allowance: undefined });
      expect(table.props.columns.some((col: { dataIndex: string }) => ['stage', 'allowance'].includes(col.dataIndex))).toBe(false);
      all(host).find(node => node.type === 'a-modal' && node.props.title === '浏览款号')!.props.onCancel();
      await settle();
      expect(all(host).find(node => node.type === 'record-panel')!.props.draft.lines).toEqual([]);
      expect(itemApi.detail).not.toHaveBeenCalled();
    } finally { unmount(); }
  });

  it('取消浏览后迟到的详情不能回填，阶段与款号版本变化也不带入', async () => {
    let release!: (value: ReturnType<typeof ok<Item>>) => void;
    vi.mocked(itemApi.detail).mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start();
      await settle();
      await chooseFirstStyle(host);
      all(host).find(node => node.type === 'a-modal' && node.props.title === '浏览款号')!.props.onCancel();
      await settle();
      release(ok(demoStyle()));
      await settle();
      vi.mocked(itemApi.detail).mockResolvedValueOnce(ok({ ...demoStyle(), designFlag: true, version: 7 }));
      await chooseFirstStyle(host);
      expect(all(host).find(node => node.type === 'record-panel')!.props.draft.lines).toEqual([]);
      expect(itemApi.detail).toHaveBeenCalledTimes(2);
      expect(postRequestMock).not.toHaveBeenCalled();
    } finally { unmount(); }
  });

  it('主款变更须确认，取消保留明细，重新选款保留手选客户并清掉旧款配码和自动带入值', async () => {
    const customer = { id: 'X1', version: 2, status: 1, name: '手选客户', taxRate: '0' };
    vi.mocked(customerApi.queryPage).mockResolvedValueOnce(ok({ list: [customer], total: 1 }));
    vi.mocked(customerApi.queryDetail).mockResolvedValueOnce(ok(customer));
    const product = { ...demoStyle(), customers: [{ customerId: 'X2', customerName: '款号客户', customerItemCode: 'K01' }] };
    vi.mocked(itemApi.detail).mockResolvedValueOnce(ok(product));
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start();
      await settle();
      const draft = () => all(host).find(node => node.type === 'record-panel')!.props.draft as Order;
      await chooseFirstStyle(host);
      expect(draft()).toMatchObject({ partyId: 'X2', customerStyle: 'K01' });
      all(host).find(node => node.type === 'button' && node.props['aria-label'] === '浏览客户')!.props.onClick();
      await settle();
      await chooseBrowserRow(host);
      expect(draft().partyId).toBe('X1');
      expect(draft().customerStyle).toBeUndefined();
      Object.assign(draft().lines![0], { quantity: '15', po: 'A01' });
      const next = { ...demoStyle('I2'), code: 'S02' };
      vi.mocked(itemApi.page).mockResolvedValue(ok({ list: [next], total: 1 }));
      vi.mocked(itemApi.detail).mockResolvedValue(ok(next));
      await chooseFirstStyle(host);
      expect(Modal.confirm).toHaveBeenCalledTimes(1);
      expect(draft().lines![0]).toMatchObject({ itemId: 'I1', po: 'A01', quantity: '15' });
      await chooseFirstStyle(host);
      const prompt = vi.mocked(Modal.confirm).mock.calls.at(-1)![0];
      prompt.onOk?.();
      await settle();
      expect(draft().partyId).toBe('X1');
      expect(draft().lines![0].itemId).toBe('I2');
      expect(draft().lines![0].quantity).toBeUndefined();
      expect(draft().lines![0].po).toBeUndefined();
      all(host).find(node => node.type === 'button' && content(node).trim() === '清空')!.props.onClick();
      vi.mocked(Modal.confirm).mock.calls.at(-1)![0].onOk?.();
      await settle();
      expect(draft().lines).toEqual([]);
      expect(draft().partyId).toBe('X1');
      expect(postRequestMock).not.toHaveBeenCalled();
    } finally { unmount(); }
  });

  it('无规格状态查看权不能开款号浏览，多款旧单不合并复制', async () => {
    permState.hiddenFields.add('productSku.disabledFlag');
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start();
      await settle();
      const browse = all(host).find(node => node.type === 'button' && content(node).trim() === '浏览款号')!;
      expect(browse.props.disabled).toBe(true);
      browse.props.onClick();
      await settle();
      expect(itemApi.page).not.toHaveBeenCalled();
      getRequestMock.mockResolvedValueOnce({ data: { id: 'M1', lines: [{ itemId: 'S1' }, { itemId: 'S2' }] } });
      await formRef.value!.start({ id: 'M1' }, true);
      await settle();
      expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('按主款分别新建'));
    } finally { unmount(); }
  });

  it('新单先选主款，双击生成唯一真实配码，后续 PO 继承该款', async () => {
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start();
      await settle();
      const draft = () => all(host).find(el => el.type === 'record-panel')!.props.draft as Order;
      expect(draft().lines).toEqual([]);
      await chooseFirstStyle(host);
      expect(itemApi.page).toHaveBeenCalledWith(expect.objectContaining({ orderScene: 'PRODUCTION', designFlag: false }));
      expect(draft().lines).toMatchObject([{ itemId: 'I1', color: '蓝', colorCode: 'BL', colorNameEn: 'Blue', sizeName: 'M' }]);
      const matrix = all(host).find(node => node.type === 'po-matrix')!;
      expect(matrix.props['create-line']()).toMatchObject({ itemId: 'I1', color: '蓝', sizeName: 'M' });
      expect(postRequestMock).not.toHaveBeenCalled();
    } finally { unmount(); }
  });
});
describe('样单转产的用量、数量与标准尺寸', () => {
  const bom = { itemId: 'I1', materialId: '81', materialLabel: 'M001 · 织带', usageName: '前片', quantity: '1.25', lossRate: '2' };
  const measure = { itemId: 'I1', position: '胸围', sizeCode: 'XL', value: '42.50', tolerance: '1', remark: '按标准值' };
  async function prepare(withQuantity = true, modify: Partial<Order> = {}) {
    permState.permissions.add('sample:order:query');
    permState.permissions.add('sample:order:transferProduction');
    const { host, formRef, unmount } = mountForm('productionOrder');
    const panel = () => all(host).find(node => node.type === 'record-panel');
    const source: Order = {
      partyId: '3001', partyName: '客户甲', deliveryDate: '2099-12-20', sizeUnit: '英寸',
      productionBom: [{ ...bom, id: '101', styleColor: '不带' }], measurements: [{ ...measure, measured: '不带' }], ...modify,
    };
    const sample: SampleOrigin = { sampleOrderId: '7001', sampleOrderVersion: 2, sampleSections: 'productionBom,measurements' };
    const lines = [{ itemId: 'I1', itemCode: 'S01', itemName: '衬衫', color: '蓝', sizeName: 'XL', quantity: withQuantity ? '50' : undefined }];
    getRequestMock.mockResolvedValue({ data: source });
    await formRef.value!.start(undefined, false, { lines, source, sample });
    await settle();
    const draft = () => panel()!.props.draft as Order;
    const save = () => panel()!.props.saveChanges();
    const respond = (change: Partial<Order> = {}) => {
      postRequestMock.mockResolvedValue({ code: 0, data: '9999' });
      getRequestMock.mockResolvedValue({ data: {
        ...source, sampleLinked: true, id: '9999', version: 1, status: 'DRAFT', orderNo: 'DEMO-SAMPLE-002',
        lines: [{ ...lines[0], id: '21', quantity: '13' }],
        measurements: [{ ...measure, id: '22' }], productionBom: [{ ...bom, id: '23' }], ...change,
      } });
    };
    return { host, panel, draft, unmount, respond, save, sample };
  }
  it('不带数量保留配码，件数必填。尺寸不套用 cm；单耗保持原值，只提交两组固定及目标可改列', async () => {
    const { draft, save, respond, unmount, sample } = await prepare(false);
    try {
      expect(draft().lines![0]).toMatchObject({ itemId: 'I1', color: '蓝', sizeName: 'XL' });
      expect(draft().lines![0].quantity).toBeUndefined();
      expect(draft().sizeUnit).toBe('英寸');
      expect(draft().productionBom).toEqual([bom]);
      expect(draft().measurements).toEqual([measure]);
      await save();
      expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('正整数件数'));
      expect(postRequestMock).not.toHaveBeenCalled();
      draft().lines![0].quantity = '13';
      Object.assign(draft().productionBom![0], { unitName: '米', price: '2', spareFlag: false, rowExtensions: { ext_1: ['本单填写'] } });
      draft().measurements![0].method = '平量';
      respond();
      expect(await save()).toBe(true);
      expect(postRequestMock).toHaveBeenCalledOnce();
      const [url, body, config] = postRequestMock.mock.calls[0];
      expect(url).toBe('/admin/order/production-order/sample-transfers');
      expect(config.params).toEqual(sample);
      expect(body).not.toHaveProperty('sampleSections');
      expect(body.sizeUnit).toBe('英寸');
      expect(body.productionBom).toEqual([{
        itemId: 'I1', materialId: '81', usageName: '前片', quantity: '1.25', lossRate: '2',
        unitName: '米', price: '2', spareFlag: false, rowExtensions: { ext_1: ['本单填写'] },
      }]);
      expect(body.measurements).toEqual([{ ...measure, method: '平量' }]);
      expect(draft()).toMatchObject({ id: '9999', sampleLinked: true });
    } finally {
      unmount();
    }
  });
  it.each(['更换物料', '修改单耗', '指定子款', '限定 PO', '切换尺码', '撤回尺寸单位新增权', '失去来源字段', '失去新增权'])(
    '原始资料或授权变化时不发送转产请求 %s', async key => {
      const { draft, save, unmount } = await prepare();
      try {
        const first = draft().productionBom![0];
        if (key === '更换物料') first.materialId = '83';
        if (key === '修改单耗') first.quantity = '650';
        if (key === '指定子款') first.childItemId = 'I2';
        if (key === '限定 PO') first.po = 'PO-1';
        if (key === '切换尺码') draft().measurements![0].sizeCode = 'XXL';
        if (key === '撤回尺寸单位新增权') permState.readonlyFields.add('productionOrderCreate.sizeUnit');
        if (key === '失去来源字段') permState.hiddenFields.add('sampleOrder.standardValue');
        if (key === '失去新增权') permState.readonlyFields.add('productionOrderBomCreate.usageName');
        await save();
        expect(postRequestMock).not.toHaveBeenCalled();
        expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('重新核对'));
      } finally {
        unmount();
      }
    });
  it.each([{ sizeUnit: '' }, { measurements: [] }, { productionBom: [{ ...bom, itemId: 'I2' }] }])(
    '选组来源缺失时不自动退回普通生产单或补默认单位 %o', async change => {
      const { panel, unmount } = await prepare(true, change);
      try {
        expect(panel()).toBeUndefined();
        expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('技术资料'));
        expect(postRequestMock).not.toHaveBeenCalled();
      } finally {
        unmount();
      }
    });
  it.each([
    { from: '2', to: '3.4000', change: '样单 2% → 生效 3.4%' },
    { from: undefined, to: '0.0000', change: '样单 未填 → 生效 0%' },
    { from: '2', to: '2.0000', change: '' },
  ])('保存回读逐行核对阶梯损耗 $from 至 $to，未填和零分开处理', async ({ from, to, change }) => {
    const { host, save, respond, draft, unmount } = await prepare(true, { productionBom: [{ ...bom, lossRate: from }] });
    try {
      respond({ productionBom: [{ ...bom, id: '23', quantity: '1.2500', lossRate: to }] });
      expect(await save()).toBe(true);
      await settle();
      expect(draft().productionBom![0].lossRate).toBe(to);
      if (change) {
        expect(content(host)).toContain('第 1 行 · M001 · 织带');
        expect(content(host)).toContain(change);
        expect(content(host)).toContain('查看订单 BOM');
      } else expect(content(host)).not.toContain('损耗率与样单初值不同');
      expect(postRequestMock).toHaveBeenCalledOnce();
    } finally {
      unmount();
    }
  });
  it('物料主键已变不按同名物料套用损耗，要求核对保存结果', async () => {
    const { host, save, respond, unmount } = await prepare();
    try {
      respond({ productionBom: [{ ...bom, id: '23', materialId: '82', lossRate: '3' }] });
      expect(await save()).toBe(false);
      expect(content(host)).not.toContain('生效 3%');
      expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('生效损耗率'));
      expect(postRequestMock).toHaveBeenCalledOnce();
    } finally {
      unmount();
    }
  });
  it('保存后缺已选资料时锁定，禁止重发转单', async () => {
    const { save, unmount, respond } = await prepare();
    try {
      respond({ measurements: [] });
      expect(await save()).toBe(false);
      expect(postRequestMock).toHaveBeenCalledOnce();
      expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('未能读取'));
      expect(messageSuccessMock).not.toHaveBeenCalled();
    } finally {
      unmount();
    }
  });
});

describe('生产订单排产方案选择、竞态防覆盖、复制与保存载荷', () => {
  it.each(['stay', 'leave', 'mismatch'])('生产订单新增回读后按保存入口反馈，错误不报成功 %s', async (mode) => {
    const source: Order = {
      id: '5002', version: 2, status: 'DRAFT', partyId: '3001', partyName: '客户甲',
      orderDate: '2026-12-01', deliveryDate: '2099-12-20',
      lines: [{ id: 'L1', itemId: 'I1', itemCode: 'S01', itemName: '衬衫', color: '蓝', sizeName: 'M', quantity: '50' }],
    };
    getRequestMock.mockResolvedValue({ data: source });
    postRequestMock.mockResolvedValue({ code: 0, data: '9999' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start({ id: source.id }, true);
      await settle();
      const panel = () => all(host).find((el) => el.type === 'record-panel')!;
      const status = () => all(host).find((el) => el.props.role === 'status' && el.props.class === 'order-save-result');
      const live = status()!;
      expect(live.props).toMatchObject({ 'aria-live': 'polite', 'aria-atomic': 'true' });
      expect(content(live)).toBe('');
      getRequestMock.mockResolvedValue({ data: {
        ...source, id: mode === 'mismatch' ? source.id : '9999', orderNo: 'DEMO-PROD-001', version: 3,
      } });
      if (mode === 'leave') expect(await panel().props.saveChanges()).toBe(true);
      else all(host).find((el) => el.type === 'button' && content(el).trim() === '保存')!.props.onClick();
      await vi.advanceTimersByTimeAsync(0);
      await settle();
      expect(postRequestMock).toHaveBeenCalledTimes(1);
      if (mode === 'mismatch') {
        expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('未能读取最新单据'));
        expect(status()).toBeUndefined();
        expect(messageSuccessMock).not.toHaveBeenCalled();
        return;
      }
      expect(panel().props.title).toContain('DEMO-PROD-001');
      expect(status()).toBe(live);
      if (mode === 'leave') {
        expect(messageSuccessMock).toHaveBeenCalledExactlyOnceWith('保存成功');
        expect(content(live)).toBe('');
        return;
      }
      expect(messageSuccessMock).not.toHaveBeenCalled();
      expect(content(live)).toBe('保存成功');
      expect(live.props.tabindex).toBeUndefined();
      await vi.advanceTimersByTimeAsync(3000);
      expect(content(live)).toBe('');
      expect(panel().props.title).toContain('DEMO-PROD-001');
    } finally {
      unmount();
      vi.useRealTimers();
    }
  });
  it.each(['business', 'uncertain'])('写入失败时不显示面板保存反馈、不报成功且不残留定时器 %s', async (failure) => {
    const source: Order = {
      id: '5002', version: 2, status: 'DRAFT', partyId: '3001', partyName: '客户甲',
      orderDate: '2026-12-01', deliveryDate: '2099-12-20',
      lines: [{ id: 'L1', itemId: 'I1', itemCode: 'S01', itemName: '衬衫', color: '蓝', sizeName: 'M', quantity: '50' }],
    };
    getRequestMock.mockResolvedValue({ data: source });
    postRequestMock.mockRejectedValueOnce(
      failure === 'business' ? { data: { code: 30001, msg: '业务校验未通过' } } : { response: { status: 503 } }
    );
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { host, formRef, unmount } = mountForm('productionOrder');
    try {
      await formRef.value!.start({ id: source.id }, true);
      await settle();
      const status = () => all(host).find((el) => el.props.role === 'status' && el.props.class === 'order-save-result');
      const live = status()!;
      expect(content(live)).toBe('');
      const timersBefore = vi.getTimerCount();
      all(host).find((el) => el.type === 'button' && content(el).trim() === '保存')!.props.onClick();
      await vi.advanceTimersByTimeAsync(0);
      await settle();
      expect(postRequestMock).toHaveBeenCalledTimes(1);
      expect(messageSuccessMock).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(timersBefore);
      if (failure === 'business') {
        expect(status()).toBe(live);
        expect(content(live)).toBe('');
      } else {
        expect(status()).toBeUndefined();
      }
      await vi.advanceTimersByTimeAsync(3500);
      expect(messageSuccessMock).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(timersBefore);
    } finally {
      unmount();
      vi.useRealTimers();
    }
  });
  it.each(['close', 'unmount'])('面板保存成功反馈计时期间 %s 立即回收定时器', async (action) => {
    const source: Order = {
      id: '5002', version: 2, status: 'DRAFT', partyId: '3001', partyName: '客户甲',
      orderDate: '2026-12-01', deliveryDate: '2099-12-20',
      lines: [{ id: 'L1', itemId: 'I1', itemCode: 'S01', itemName: '衬衫', color: '蓝', sizeName: 'M', quantity: '50' }],
    };
    getRequestMock.mockResolvedValue({ data: source });
    postRequestMock.mockResolvedValue({ code: 0, data: '9999' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { host, formRef, unmount } = mountForm('productionOrder');
    let unmounted = false;
    const dispose = () => {
      if (!unmounted) {
        unmounted = true;
        unmount();
      }
    };
    try {
      await formRef.value!.start({ id: source.id }, true);
      await settle();
      getRequestMock.mockResolvedValue({ data: { ...source, id: '9999', orderNo: 'DEMO-PROD-002', version: 3 } });
      const timersBefore = vi.getTimerCount();
      all(host).find((el) => el.type === 'button' && content(el).trim() === '保存')!.props.onClick();
      await vi.advanceTimersByTimeAsync(0);
      await settle();
      const live = all(host).find((el) => el.props.role === 'status' && el.props.class === 'order-save-result')!;
      expect(content(live)).toBe('保存成功');
      expect(vi.getTimerCount()).toBe(timersBefore + 1);
      if (action === 'close') {
        formRef.value!.close();
        await settle();
        expect(all(host).some((el) => el.props.class === 'order-save-result')).toBe(false);
      } else {
        dispose();
      }
      expect(vi.getTimerCount()).toBe(timersBefore);
      await vi.advanceTimersByTimeAsync(3500);
      expect(messageSuccessMock).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(timersBefore);
    } finally {
      dispose();
      vi.useRealTimers();
    }
  });
  it.each(['reverse', 'sampleSeed', 'sampleLinked', 'requisition'])(
    '反向制单、样单转产、申购即使点保存按钮也走原全局提示且无面板状态位 %s',
    async (mode) => {
      const base: Order = {
        id: '5002', version: 2, status: 'DRAFT', partyId: '3001', partyName: '客户甲',
        orderDate: '2026-12-01', deliveryDate: '2099-12-20',
        lines: [{ id: 'L1', itemId: 'I1', itemCode: 'S01', itemName: '衬衫', quantity: '50' }],
      };
      const reverseMpsMock = vi.fn().mockResolvedValue({ code: 0, data: '9999' });
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const { host, formRef, unmount } = mountForm(
        mode === 'requisition' ? 'fabricRequisition' : 'productionOrder',
        mode === 'reverse' ? { reverseMps: reverseMpsMock, canReverseMps: () => true } : {}
      );
      const panel = () => all(host).find((el) => el.type === 'record-panel')!;
      const status = () => all(host).find((el) => el.props.role === 'status' && el.props.class === 'order-save-result');
      const fillField = async (code: string, value: string) => {
        const item = all(host).find((el) => el.type === 'a-form-item' && el.props.field === code);
        expect(item, `字段 ${code} 表单项存在`).toBeDefined();
        const nodes = all(item!);
        const select = nodes.find((el) => el.type === 'common-select' && el.props.onPick);
        if (select) {
          select.props.onPick(value);
          await settle();
          return;
        }
        const picker = nodes.find((el) => el.type === 'a-date-picker' && el.props.onChange);
        if (picker) {
          picker.props.onChange(value);
          await settle();
          return;
        }
        const input = nodes.find((el) => el.type === 'a-input' && el.props.onInput && !el.props.disabled);
        expect(input, `字段 ${code} 可写控件存在`).toBeDefined();
        input!.props.onInput(value);
        await settle();
      };
      try {
        getRequestMock.mockResolvedValue({ data: mode === 'sampleLinked' ? { ...base, sampleLinked: true } : base });
        if (mode === 'reverse') {
          await formRef.value!.start();
          await settle();
          await fillField('partyId', '3001');
          await fillField('orderDate', '2026-12-01');
          await fillField('deliveryDate', '2099-12-20');
          await fillField('externalNo', 'EXT-REV-001');
          await chooseFirstStyle(host);
          Object.assign((panel().props.draft as Order).lines![0]!, { quantity: '50' });
          await settle();
        } else if (mode === 'sampleSeed') {
          permState.permissions.add('sample:order:transferProduction');
          permState.permissions.add('sample:order:query');
          await formRef.value!.start(undefined, false, {
            lines: base.lines!, source: base, sample: { sampleOrderId: '7001', sampleOrderVersion: 2 },
          });
          expect((panel().props.draft as Order).partyId).toBe('3001');
          await settle();
        } else if (mode === 'sampleLinked') {
          await formRef.value!.start({ id: base.id }, false);
          await settle();
          await fillField('externalNo', 'SAMPLE-EXT-001');
        } else {
          await formRef.value!.start({ id: base.id }, true);
          await settle();
        }
        expect(status()).toBeUndefined();

        if (mode === 'reverse') {
          getRequestMock.mockResolvedValue({ data: { ...base, id: '9999', externalNo: 'EXT-REV-001', orderNo: 'DEMO-REV-001', version: 3 } });
        } else if (mode === 'sampleLinked') {
          putRequestMock.mockResolvedValue({ code: 0, data: base.id });
          getRequestMock.mockResolvedValue({ data: { ...base, sampleLinked: true, externalNo: 'SAMPLE-EXT-001', orderNo: 'DEMO-SAMPLE-LINK', version: 3 } });
        } else if (mode === 'sampleSeed') {
          postRequestMock.mockResolvedValue({ code: 0, data: '9999' });
          getRequestMock.mockResolvedValue({ data: { ...base, id: '9999', sampleLinked: true, orderNo: 'DEMO-SAMPLE-001', version: 3 } });
        } else {
          postRequestMock.mockResolvedValue({ code: 0, data: '9999' });
          getRequestMock.mockResolvedValue({ data: { ...base, id: '9999', orderNo: 'DEMO-NEW-001', version: 3 } });
        }
        const label = mode === 'reverse' ? '确认审核制单及生产订单' : '保存';
        all(host).find((el) => el.type === 'button' && content(el).trim() === label)!.props.onClick();
        await vi.advanceTimersByTimeAsync(0);
        await settle();

        const debug = JSON.stringify({ warnings: messageWarningMock.mock.calls, infos: messageInfoMock.mock.calls, post: postRequestMock.mock.calls.length, put: putRequestMock.mock.calls.length, reverse: reverseMpsMock.mock.calls.length, success: messageSuccessMock.mock.calls });
        expect(status(), debug).toBeUndefined();
        expect(messageWarningMock, debug).not.toHaveBeenCalled();
        if (mode === 'reverse') {
          expect(reverseMpsMock, debug).toHaveBeenCalledTimes(1);
          expect(postRequestMock, debug).not.toHaveBeenCalled();
          expect(putRequestMock, debug).not.toHaveBeenCalled();
          expect(messageSuccessMock, debug).toHaveBeenCalledExactlyOnceWith('保存成功');
        } else if (mode === 'sampleLinked') {
          expect(putRequestMock, debug).toHaveBeenCalledTimes(1);
          expect(postRequestMock, debug).not.toHaveBeenCalled();
          expect(messageSuccessMock, debug).toHaveBeenCalledExactlyOnceWith('保存成功');
        } else if (mode === 'sampleSeed') {
          expect(postRequestMock, debug).toHaveBeenCalledTimes(1);
          expect(String(postRequestMock.mock.calls[0][0])).toContain('sample-transfers');
          expect(messageSuccessMock, debug).toHaveBeenCalledExactlyOnceWith('已生成生产订单草稿');
        } else {
          expect(postRequestMock).toHaveBeenCalledTimes(1);
          expect(String(postRequestMock.mock.calls[0][0])).toContain('/admin/order/fabric-requisition');
          expect(messageSuccessMock).toHaveBeenCalledExactlyOnceWith('保存成功');
        }
      } finally {
        unmount();
        vi.useRealTimers();
      }
    }
  );
  it('选启用大货方案无需先填交期即展开有序候选且不插行，切换方案后迟到响应不覆盖', async () => {
    let resolveFirst!: (val: { data: ApsPeriodVO }) => void;
    let resolveSecond!: (val: { data: ApsPeriodVO }) => void;
    queryRowsMock
      .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
      .mockImplementationOnce(() => new Promise((r) => (resolveSecond = r)));

    const { host, formRef, unmount } = mountForm('productionOrder');
    await formRef.value!.start();
    await settle();

    // 切到“生产与交付”页签选方案（此时 deliveryDate 未填写）
    const tabs = all(host).find((el) => el.type === 'a-tabs')!;
    tabs.props.onSwitch('more');
    await settle();

    const periodSelect = all(host).find((el) => el.type === 'common-select' && el.props.type === 'apsPeriod');
    expect(periodSelect).toBeDefined();
    expect(periodSelect!.props.params).toEqual({ orderType: 0, onlyEnabled: true });

    // 先选方案 A，再立即切换方案 B
    periodSelect!.props.onPick('9001');
    await settle();
    periodSelect!.props.onPick('9002');
    await settle();

    expect(queryRowsMock).toHaveBeenNthCalledWith(1, { periodId: '9001', forOrder: true });
    expect(queryRowsMock).toHaveBeenNthCalledWith(2, { periodId: '9002', forOrder: true });

    // 方案 B 先返回，方案 A 迟到返回
    resolveSecond({
      data: { id: '9002', version: 1, rows: [{ workflowRowId: 'W2', nodeId: 'N2', nodeName: '新方案节点', sortOrder: 1 }] },
    });
    await settle();
    resolveFirst({
      data: {
        id: '9001',
        version: 1,
        rows: [
          { workflowRowId: 'W1', nodeId: 'N1', nodeName: '旧方案节点1', sortOrder: 1 },
          { workflowRowId: 'W9', nodeId: 'N9', nodeName: '旧方案节点2', sortOrder: 2 },
        ],
      },
    });
    await settle();

    // 切到周期节点页签验证：仅保留方案 B 候选且未向明细自动插行
    tabs.props.onSwitch('milestones');
    await settle();
    const sheet = all(host).find((el) => el.type === 'production-sheets-stub')!;
    expect(sheet.props.periodCandidates).toEqual([{ workflowRowId: 'W2', nodeId: 'N2', nodeName: '新方案节点', sortOrder: 1 }]);
    expect(sheet.props.rows).toEqual([]);
    unmount();
  });

  it('历史纯文本不按同名绑定，清空方案显式提交 periodId=null；编辑整单分开提交人工差异、删除与确认重排，改依据作废预览', async () => {
    const existingOrder: Order = {
      id: '5001',
      version: 4,
      status: 'DRAFT',
      partyId: '3001',
      partyName: '客户甲',
      orderDate: '2026-12-01',
      plannedOfflineDate: '2026-12-16',
      exFactoryDate: '2026-12-18',
      deliveryDate: '2026-12-20',
      cycleDays: 10,
      periodId: '9001',
      periodName: '大货十日周期',
      lines: [{ id: 'L1', itemId: 'I1', itemCode: 'S01', itemName: '衬衫', quantity: '100' }],
      milestones: [
        {
          id: 'M1',
          workflowRowId: 'W1',
          nodeId: 'N1',
          nodeName: '裁剪',
          plannedDate: '2026-12-08',
          manualAdjustedFlag: 0,
          remark: '旧备注',
        },
        {
          id: 'M2',
          workflowRowId: 'W2',
          nodeId: 'N2',
          nodeName: '车缝',
          plannedDate: '2026-12-12',
          manualAdjustedFlag: 0,
        },
      ],
    };
    getRequestMock.mockImplementation(() => Promise.resolve({ data: JSON.parse(JSON.stringify(existingOrder)) }));
    queryRowsMock.mockResolvedValue({
      data: {
        id: '9001',
        version: 2,
        rows: [
          { workflowRowId: 'W1', nodeId: 'N1', nodeName: '裁剪', sortOrder: 1 },
          { workflowRowId: 'W3', nodeId: 'N3', nodeName: '整烫', sortOrder: 2 },
        ],
      },
    });
    putRequestMock.mockResolvedValue({ code: 0 });

    const { host, formRef, unmount } = mountForm('productionOrder');
    await formRef.value!.start({ id: '5001' });
    await settle();

    // 切到周期节点页签：改 M1 备注 + 保留动态列、明确删除 M2、应用后端预览
    const tabs = all(host).find((el) => el.type === 'a-tabs')!;
    tabs.props.onSwitch('milestones');
    await settle();
    const sheet = all(host).find((el) => el.type === 'production-sheets-stub')!;
    const editedM1 = { ...sheet.props.rows[0], remark: '已审核', rowExtensions: { ext_note: ['加急'] } };
    sheet.props.onEmitChange([editedM1]);
    sheet.props.onEmitRemoveMilestone('M2');
    await settle();

    const preview: ProductionMilestonePreviewVO = {
      periodId: '9001',
      periodName: '大货十日周期',
      periodVersion: 2,
      workflowId: '8001',
      workflowVersion: 3,
      nodeVersions: { N1: 1, N3: 1 },
      added: [{ workflowRowId: 'W3', nodeId: 'N3', nodeName: '整烫', plannedDate: '2026-12-16' }],
      updated: [{ id: 'M1', workflowRowId: 'W1', nodeId: 'N1', nodeName: '裁剪', previousPlannedDate: '2026-12-08', plannedDate: '2026-12-09' }],
      kept: [],
    };
    const basisKey = milestoneBasisKey(existingOrder);
    sheet.props.onEmitApplyReschedule(preview, basisKey);
    await settle();

    // 点击保存，核对三段载荷分离 + 动态列保留 + 无 workflowRowId/manualAdjustedFlag
    const saveBtn = all(host).find((el) => el.type === 'button' && content(el).trim() === '保存')!;
    await saveBtn.props.onClick();
    await settle();

    expect(putRequestMock).toHaveBeenCalledWith(
      '/admin/order/production-order',
      expect.objectContaining({
        id: '5001',
        version: 4,
        milestones: [{ id: 'M1', remark: '已审核', rowExtensions: { ext_note: ['加急'] } }],
        removedMilestoneIds: ['M2'],
        milestoneReschedule: {
          periodId: '9001',
          periodVersion: 2,
          workflowId: '8001',
          workflowVersion: 3,
          nodeVersions: { N1: 1, N3: 1 },
          added: [{ workflowRowId: 'W3', nodeId: 'N3', plannedDate: '2026-12-16' }],
          updated: [{ id: 'M1', workflowRowId: 'W1', plannedDate: '2026-12-09' }],
        },
      })
    );
    const submitted = putRequestMock.mock.calls[0][1] as Record<string, unknown>;
    expect(Object.hasOwn(submitted, 'periodName')).toBe(false);
    expect(Object.hasOwn(submitted, 'periodId')).toBe(false);

    // 重新打开后应用预览再清空方案 -> 自动作废旧预览，保存显式传 periodId: null 且不带 milestoneReschedule
    await formRef.value!.start({ id: '5001' });
    await settle();
    const tabs2 = all(host).find((el) => el.type === 'a-tabs')!;
    tabs2.props.onSwitch('milestones');
    await settle();
    all(host).find((el) => el.type === 'production-sheets-stub')!.props.onEmitApplyReschedule(preview, basisKey);
    await settle();
    tabs2.props.onSwitch('more');
    await settle();
    const periodSelect = all(host).find((el) => el.type === 'common-select' && el.props.type === 'apsPeriod')!;
    // 已绑定原方案传入 historicalLabels 供已禁用回显
    expect(periodSelect.props.historicalLabels).toEqual({ '9001': '大货十日周期' });
    periodSelect.props.onPick(undefined);
    await settle();
    expect(messageInfoMock).toHaveBeenCalledWith(expect.stringContaining('作废'));

    putRequestMock.mockClear();
    await all(host).find((el) => el.type === 'button' && content(el).trim() === '保存')!.props.onClick();
    await settle();
    expect(putRequestMock).toHaveBeenCalledWith('/admin/order/production-order', {
      id: '5001',
      version: 4,
      periodId: null,
    });
    unmount();
  });

  it('复制订单清理原行键、自动标志与历史纯文本方案，不自动重排；采购与申购单不渲染排产组件', async () => {
    const legacyOrder: Order = {
      id: '5002',
      version: 2,
      status: 'DRAFT',
      partyId: '3001',
      partyName: '客户甲',
      orderDate: '2026-12-01',
      deliveryDate: '2099-12-20',
      periodId: null,
      periodName: '历史纯文本方案',
      lines: [{ id: 'L1', itemId: 'I1', itemCode: 'S01', itemName: '衬衫', color: '蓝', sizeName: 'M', quantity: '50' }],
      milestones: [
        {
          id: 'M9',
          workflowRowId: 'W9',
          nodeId: 'N9',
          nodeName: '整烫',
          plannedDate: '2099-12-16',
          manualAdjustedFlag: 1,
        },
      ],
    };
    getRequestMock.mockResolvedValue({ data: legacyOrder });
    postRequestMock.mockResolvedValue({ code: 0, data: '9999' });

    const prod = mountForm('productionOrder');
    // 非复制打开：保留历史纯文本只读提示，不自动绑定
    await prod.formRef.value!.start({ id: '5002' }, false);
    await settle();
    all(prod.host).find((el) => el.type === 'a-tabs')!.props.onSwitch('more');
    await settle();
    expect(content(prod.host)).toContain('历史方案（未绑定档案）：历史纯文本方案');
    expect(queryRowsMock).not.toHaveBeenCalled();

    // 复制新建：清理原行键、自动标志与历史纯文本方案，保存新建不夹带 periodName/id/workflowRowId/manualAdjustedFlag
    await prod.formRef.value!.start({ id: '5002' }, true);
    await settle();
    await all(prod.host).find((el) => el.type === 'button' && content(el).trim() === '保存')!.props.onClick();
    await settle();

    expect(postRequestMock).toHaveBeenCalledTimes(1);
    const created = postRequestMock.mock.calls[0][1] as Record<string, unknown>;
    expect(created.itemVersion).toBe(6);
    expect(created.lines).toMatchObject([{ itemId: 'I1', color: '蓝', sizeName: 'M', quantity: '50' }]);
    expect(Object.hasOwn(created, 'periodName')).toBe(false);
    expect(Object.hasOwn(created, 'periodId')).toBe(false);
    expect(Object.hasOwn(created, 'milestoneReschedule')).toBe(false);
    expect(created.milestones).toEqual([{ nodeId: 'N9', plannedDate: '2099-12-16' }]);
    prod.unmount();

    // 采购单与申购单不渲染 apsPeriod 选择器或排产子表
    for (const kind of ['fabricPurchase', 'fabricRequisition'] as Kind[]) {
      const other = mountForm(kind);
      await other.formRef.value!.start();
      await settle();
      all(other.host).find((el) => el.type === 'a-tabs')!.props.onSwitch('more');
      await settle();
      expect(all(other.host).some((el) => el.type === 'common-select' && el.props.type === 'apsPeriod')).toBe(false);
      expect(all(other.host).some((el) => el.type === 'production-sheets-stub')).toBe(false);
      other.unmount();
    }
  });

  it('无 apsSelect 但有 milestonePreview 与来源查看权时，编辑已绑定方案订单仍可展开候选并保存重排且不可更换方案', async () => {
    permState.permissions.delete('order:productionorder:apsSelect');
    const boundOrder: Order = {
      id: '5003',
      version: 5,
      status: 'DRAFT',
      partyId: '3001',
      partyName: '客户甲',
      orderDate: '2026-12-01',
      plannedOfflineDate: '2026-12-16',
      exFactoryDate: '2026-12-18',
      deliveryDate: '2026-12-20',
      cycleDays: 10,
      periodId: '9001',
      periodName: '大货十日周期',
      lines: [{ id: 'L1', itemId: 'I1', itemCode: 'S01', itemName: '衬衫', quantity: '100' }],
      milestones: [
        { id: 'M1', workflowRowId: 'W1', nodeId: 'N1', nodeName: '裁剪', plannedDate: '2026-12-08', manualAdjustedFlag: 0 },
      ],
    };
    const candidateRows = [
      { workflowRowId: 'W1', nodeId: 'N1', nodeName: '裁剪', sortOrder: 1 },
      { workflowRowId: 'W2', nodeId: 'N2', nodeName: '整烫', sortOrder: 2 },
    ];
    getRequestMock.mockImplementation(() => Promise.resolve({ data: JSON.parse(JSON.stringify(boundOrder)) }));
    queryRowsMock.mockResolvedValueOnce({ data: { id: '9001', version: 2, rows: candidateRows } });
    putRequestMock.mockResolvedValue({ code: 0 });

    const { host, formRef, unmount } = mountForm('productionOrder');
    await formRef.value!.start({ id: '5003' });
    await settle();

    // 已绑定方案正常展开有序候选
    expect(queryRowsMock).toHaveBeenCalledTimes(1);
    expect(queryRowsMock).toHaveBeenCalledWith({ periodId: '9001', forOrder: true });

    // 生产与交付页签不渲染 apsPeriod 下拉（无 apsSelect 禁止选换方案），只读回显原方案名
    const tabs = all(host).find((el) => el.type === 'a-tabs')!;
    tabs.props.onSwitch('more');
    await settle();
    expect(all(host).some((el) => el.type === 'common-select' && el.props.type === 'apsPeriod')).toBe(false);
    const periodReadonly = all(host).find((el) => el.type === 'a-input' && el.props.value === '大货十日周期');
    expect(periodReadonly?.props.disabled).toBe(true);

    // 周期节点页签无 periodCandidateError，候选顺序条正常透传，可应用预览并随整单提交且不提交 periodId
    tabs.props.onSwitch('milestones');
    await settle();
    const sheet = all(host).find((el) => el.type === 'production-sheets-stub')!;
    expect(sheet.props.periodCandidateError).toBe('');
    expect(sheet.props.periodCandidates).toEqual(candidateRows);

    const preview: ProductionMilestonePreviewVO = {
      periodId: '9001',
      periodName: '大货十日周期',
      periodVersion: 2,
      workflowId: '8001',
      workflowVersion: 3,
      nodeVersions: { N1: 1, N2: 1 },
      added: [{ workflowRowId: 'W2', nodeId: 'N2', nodeName: '整烫', plannedDate: '2026-12-16' }],
      updated: [{ id: 'M1', workflowRowId: 'W1', nodeId: 'N1', nodeName: '裁剪', previousPlannedDate: '2026-12-08', plannedDate: '2026-12-09' }],
      kept: [],
    };
    sheet.props.onEmitApplyReschedule(preview, milestoneBasisKey(boundOrder));
    await settle();

    await all(host).find((el) => el.type === 'button' && content(el).trim() === '保存')!.props.onClick();
    await settle();
    expect(putRequestMock).toHaveBeenCalledTimes(1);
    const submitted = putRequestMock.mock.calls[0][1] as Record<string, unknown>;
    expect(Object.hasOwn(submitted, 'periodId')).toBe(false);
    expect(submitted.milestoneReschedule).toEqual({
      periodId: '9001',
      periodVersion: 2,
      workflowId: '8001',
      workflowVersion: 3,
      nodeVersions: { N1: 1, N2: 1 },
      added: [{ workflowRowId: 'W2', nodeId: 'N2', plannedDate: '2026-12-16' }],
      updated: [{ id: 'M1', workflowRowId: 'W1', plannedDate: '2026-12-09' }],
    });
    unmount();
  });
});
