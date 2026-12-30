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
vi.mock('/@/api/business/product/item/item-api', () => ({ itemApi: { detail: vi.fn() } }));
vi.mock('/@/api/business/material/item/item-api', () => ({
  materialItemApi: { queryDetail: vi.fn() },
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
  'a-select': container('a-select'),
  'a-auto-complete': container('a-auto-complete'),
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

beforeEach(() => {
  vi.clearAllMocks();
  grantProductionPerms();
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

describe('生产订单排产方案选择、竞态防覆盖、复制与保存载荷', () => {
  it.each(['stay', 'leave', 'mismatch'])('生产订单新增回读后按保存入口反馈，错误不报成功 %s', async (mode) => {
    const source: Order = {
      id: '5002', version: 2, status: 'DRAFT', partyId: '3001', partyName: '客户甲',
      orderDate: '2026-12-01', deliveryDate: '2099-12-20',
      lines: [{ id: 'L1', itemId: 'I1', itemCode: 'S01', itemName: '衬衫', quantity: '50' }],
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
      lines: [{ id: 'L1', itemId: 'I1', itemCode: 'S01', itemName: '衬衫', quantity: '50' }],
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
      lines: [{ id: 'L1', itemId: 'I1', itemCode: 'S01', itemName: '衬衫', quantity: '50' }],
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
          Object.assign((panel().props.draft as Order).lines![0]!, { itemId: 'I1', itemCode: 'S01', itemName: '衬衫', quantity: '50' });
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
      lines: [{ id: 'L1', itemId: 'I1', itemCode: 'S01', itemName: '衬衫', quantity: '50' }],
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
