/*
 * 款工艺路线与款号详情全路径嵌入单元测试
 *
 * @author lzl
 * @since 2026-12-24
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as VueRuntime from 'vue';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { advanceSession } from '/@/lib/session-response';
import { errorReporter } from '/@/lib/error-reporter';
import { Modal } from 'ant-design-vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import {
  buildRouteSavePayload,
  calcOriginalFromPrice,
  calcPriceFromOriginal,
  findDuplicateRouteRows,
  toRouteDraftRow,
  type ProductItemRouteDetailVO,
  type ProductItemRouteVO,
} from '/@/api/business/product/item-route/item-route-model';

const {
  permState,
  routeApiMock,
  itemApiMock,
  outsourceApiMock,
  partApiMock,
  currencyApiMock,
  confirmChangesMock,
  messageMock,
  previewShowMock,
} = vi.hoisted(() => ({
  permState: {
    permissions: new Set<string>([
      'product:route:query',
      'product:route:save',
      'product:route:delete',
      'product:route:copy',
      'product:route:audit',
      'product:route:unaudit',
      'product:route:logQuery',
      'product:item:query',
      'product:item:queryFormalItem',
      'product:item:queryDesignItem',
      'product:item:editFormalItem',
      'product:item:update',
      'product:item:add',
      'process:outsource:query',
      'process:part:query',
      'basic:currency:query',
      'partner:factory:query',
      'support:file:upload',
    ]),
    hiddenFields: new Set<string>(),
    readonlyFields: new Set<string>(),
  },
  routeApiMock: {
    queryItemPage: vi.fn(),
    queryDetail: vi.fn(),
    save: vi.fn(),
    copy: vi.fn(),
    audit: vi.fn(),
    unaudit: vi.fn(),
    fetchFileBlob: vi.fn(),
    downloadFile: vi.fn(),
    queryLogs: vi.fn(),
  },
  itemApiMock: {
    detail: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
  },
  outsourceApiMock: {
    queryOptions: vi.fn(),
  },
  partApiMock: {
    queryOptions: vi.fn(),
  },
  currencyApiMock: {
    effectiveRates: vi.fn(),
  },
  confirmChangesMock: vi.fn(),
  messageMock: {
    info: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
  previewShowMock: vi.fn(),
}));

vi.mock('../../../../../store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    administratorFlag: false,
    hasPermission: (code: string) => permState.permissions.has(code),
    canViewField: (resource: string, field: string) => !permState.hiddenFields.has(`${resource}.${field}`),
    canEditField: (resource: string, field: string) =>
      !permState.hiddenFields.has(`${resource}.${field}`) && !permState.readonlyFields.has(`${resource}.${field}`),
  }),
}));

vi.mock('/@/lib/axios', async () => (await import('/@/test-utils/empty-page-fields')).emptyPageFields());
vi.mock('ant-design-vue', () => ({
  message: messageMock,
  Modal: { confirm: vi.fn() },
  theme: { useToken: () => ({ token: { value: {} } }) },
}));

vi.mock('@ant-design/icons-vue', () => ({
  CheckCircleOutlined: 'icon-check',
  CopyOutlined: 'icon-copy',
  DeleteOutlined: 'icon-delete',
  HistoryOutlined: 'icon-history',
  PlusOutlined: 'icon-plus',
  RollbackOutlined: 'icon-rollback',
  SaveOutlined: 'icon-save',
  SearchOutlined: 'icon-search',
  ReloadOutlined: 'icon-reload',
}));

vi.mock('../../../../../api/business/product/item-route/item-route-api', () => ({
  itemRouteApi: routeApiMock,
}));

vi.mock('../../../../../api/business/product/item/item-api', () => ({
  itemApi: itemApiMock,
}));

vi.mock('../../../../../api/business/process/outsource/outsource-api', () => ({
  processOutsourceApi: outsourceApiMock,
}));

vi.mock('../../../../../api/business/process/part/part-api', () => ({
  processPartApi: partApiMock,
}));

vi.mock('../../../../../api/business/basic/currency/currency-api', () => ({
  basicCurrencyApi: currencyApiMock,
}));

vi.mock('../../../../../components/framework/record-panel/changes', () => ({
  confirmChanges: (...args: unknown[]) => confirmChangesMock(...args),
  snapshot: (draft?: object) => ({ ...(draft || {}) }),
  changedKeys: () => [],
  markChanges: () => [],
}));

vi.mock('../../../../../components/support/file-preview-modal/index.vue', () => ({
  default: defineComponent({
    name: 'FilePreviewModalStub',
    props: ['contentReader'],
    setup(props, { expose }) {
      const showPreview = async (file: unknown) => {
        previewShowMock(file);
        if (props.contentReader) {
          await props.contentReader(file);
        }
      };
      expose({ showPreview, close: vi.fn() });
      return () => h('file-preview-modal');
    },
  }),
}));

vi.mock('../../../../../components/support/table-operator/index.vue', () => ({
  default: defineComponent({
    name: 'TableOperatorStub',
    setup: () => () => h('table-operator'),
  }),
}));

vi.mock('../../../../../components/framework/enum-tag/index.vue', () => ({
  default: defineComponent({
    name: 'EnumTagStub',
    props: ['enumName', 'value'],
    setup: (props) => () => h('enum-tag', { value: props.value }),
  }),
}));

vi.mock('../../../../../components/support/file-upload/index.vue', () => ({
  default: defineComponent({
    name: 'FileUploadStub',
    setup: () => () => h('file-upload'),
  }),
}));

vi.mock('../../../../../components/support/data-change-log/index.vue', () => ({
  default: defineComponent({
    name: 'DataChangeLogStub',
    setup: () => () => h('data-change-log'),
  }),
}));

vi.mock('../../../../../components/business/partner/reference-select.vue', () => ({
  default: defineComponent({
    name: 'PartnerSelectStub',
    setup: () => () => h('partner-select'),
  }),
}));

vi.mock('../../../../../components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    name: 'RecordTableStub',
    props: ['columns', 'dataSource', 'rowSelection'],
    setup(props, { slots, expose }) {
      expose({ reset: vi.fn() });
      return () =>
        h(
          'record-table',
          { columns: (props.columns || []).map((c: any) => c.dataIndex), rows: props.dataSource, selection: props.rowSelection },
          (props.dataSource || []).map((record: any, idx: number) =>
            h(
              'table-row',
              { key: record.rowKey || idx },
              (props.columns || []).map((column: any) =>
                h(
                  'table-cell',
                  { 'data-col': column.dataIndex },
                  slots.bodyCell ? slots.bodyCell({ column, record, index: idx }) : String(record[column.dataIndex] ?? '')
                )
              )
            )
          )
        );
    },
  }),
}));

// 正常挂载由款号列表向详情提供页面设计上下文。此处只提供无动态字段的空布局。
vi.mock('/@/components/business/design/design-tools.vue', () => ({ default: { render: () => null } }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('row-settings') }));
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: container('reference-values') }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: container('inline-fields') }));
vi.mock('/@/components/business/design/page-design', async (importOriginal) => ({
  ...await importOriginal<typeof import('/@/components/business/design/page-design')>(),
  useDesign: () => ({
    fields: ref([]), writable: ref(false), patch: ref({}), reset: vi.fn(), actionConfig:vi.fn(),
    schema: ref(), initial: ref({}), values: ref({}), creating: ref(false),
  }),
}));

// 为 product/item/form.vue 桩掉无关子页签组件，专注验证全路径路线草稿保护
vi.mock('../../item/components/item-overview.vue', () => ({
  default: defineComponent({ name: 'ItemOverviewStub', setup: () => () => h('item-overview') }),
}));
vi.mock('../../item/detail.vue', () => ({
  default: defineComponent({ name: 'ItemSkusStub', setup: (_, { expose }) => { expose({ locked: false }); return () => h('item-skus'); } }),
}));
let nameEditCounter = 0;
vi.mock('../../item/components/item-fields.vue', () => ({
  default: defineComponent({
    name: 'ItemFieldsStub',
    props: ['modelValue'],
    emits: ['update:modelValue'],
    setup(props, { slots, emit }) {
      return () =>
        h('item-fields', {}, [
          h(
            'button',
            {
              'data-action': 'edit-item-name',
              onClick: () => emit('update:modelValue', { ...(props.modelValue || {}), name: `春秋外套-修改后-${++nameEditCounter}` }),
            },
            '改款名'
          ),
          ...(slots.adjacent?.() || []),
        ]);
    },
  }),
}));
vi.mock('../../item/components/item-variants.vue', () => ({
  default: defineComponent({ name: 'ItemVariantsStub', setup: () => () => h('item-variants') }),
}));
vi.mock('../../item/components/item-relations.vue', () => ({
  default: defineComponent({ name: 'ItemRelationsStub', setup: () => () => h('item-relations') }),
}));
vi.mock('../../item/components/item-technical.vue', () => ({
  default: defineComponent({ name: 'ItemTechnicalStub', setup: () => () => h('item-technical') }),
}));
vi.mock('../../item/components/style-materials.vue', () => ({
  default: defineComponent({ name: 'StyleMaterialsStub', setup: () => () => h('style-materials') }),
}));
vi.mock('../../item/components/set-parts.vue', () => ({
  default: defineComponent({ name: 'SetPartsStub', setup: () => () => h('set-parts') }),
}));
vi.mock('../../../../../components/business/archive-summary.vue', () => ({
  default: defineComponent({ name: 'ArchiveSummaryStub', setup: () => () => h('archive-summary') }),
}));

// 精简可控 RecordPanel 桩，真实模拟 beforeClose -> 主档 dirty confirmChanges -> saveChanges / close 的顺序
vi.mock('../../../../../components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    name: 'RecordPanelStub',
    props: ['open', 'title', 'dirty', 'beforeClose', 'saveChanges'],
    emits: ['close', 'update:open'],
    setup(props, { slots, emit, expose }) {
      const requestClose = async () => {
        if (!props.open) return true;
        if (props.beforeClose) {
          const allow = await props.beforeClose();
          if (!allow) return false;
        }
        if (props.dirty) {
          const decision = await confirmChangesMock(['款号主档'], Boolean(props.saveChanges), '保存');
          if (decision === 'stay') return false;
          if (decision === 'save') {
            if (!props.saveChanges) return false;
            if (await props.saveChanges() === false) return false;
            await VueRuntime.nextTick();
            if (props.dirty) return false;
          }
        }
        emit('update:open', false);
        emit('close');
        return true;
      };
      expose({ requestClose, resetChanges: vi.fn() });
      return () =>
        props.open
          ? h('record-panel', { title: props.title }, [
              h('button', { 'data-action': 'x-close', onClick: requestClose }, '关闭X'),
              ...(slots.default?.() || []),
              ...(slots.footer?.({ close: requestClose }) || []),
            ])
          : null;
    },
  }),
}));

import ItemRoutePanel from '../components/item-route-panel.vue';
import CopyRouteModal from '../components/copy-route-modal.vue';
import ProductItemForm from '../../item/form.vue';
import { PAGE_SIZE } from '/@/constants/common-const';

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
    // 内存渲染器没有 document，款色页签的 Teleport 只在原位承载子节点。
    component.render = new Function('Vue', compiled.code)({ ...VueRuntime, Teleport: 'teleport' });
  }
  return component;
}

ensureClientRender(ItemRoutePanel as Record<string, any>, '../components/item-route-panel.vue');
ensureClientRender(CopyRouteModal as Record<string, any>, '../components/copy-route-modal.vue');
ensureClientRender(ProductItemForm as Record<string, any>, '../../item/form.vue');

function registerAntStubs(app: ReturnType<typeof renderer.createApp>) {
  for (const name of ['a-spin', 'a-tooltip', 'a-space', 'a-tag', 'a-card', 'a-form', 'a-form-item', 'a-row', 'a-col', 'a-radio-group', 'a-radio', 'a-checkbox-group', 'a-checkbox', 'a-empty', 'a-result', 'a-alert']) {
    app.component(name, container(name));
  }
  app.component(
    'a-modal',
    defineComponent({
      inheritAttrs: false,
      props: ['open'],
      setup(props, { slots }) {
        return () => (props.open ? h('a-modal', {}, [...(slots.default?.() || []), ...(slots.footer?.() || [])]) : null);
      },
    })
  );
  app.component(
    'a-button',
    defineComponent({
      inheritAttrs: false,
      props: ['disabled', 'loading'],
      setup(props, { attrs, slots }) {
        return () => h('button', { ...attrs, disabled: props.disabled }, slots.default?.());
      },
    })
  );
  app.component(
    'a-input',
    defineComponent({
      inheritAttrs: false,
      props: ['value', 'disabled', 'placeholder'],
      emits: ['update:value'],
      setup(props, { emit }) {
        return () =>
          h('input', {
            value: props.value,
            disabled: props.disabled,
            placeholder: props.placeholder,
            onInput: (val: string) => emit('update:value', val),
          });
      },
    })
  );
  app.component(
    'a-input-number',
    defineComponent({
      inheritAttrs: false,
      props: ['value', 'disabled', 'stringMode', 'placeholder'],
      emits: ['update:value'],
      setup(props, { emit }) {
        return () =>
          h('input-number', {
            value: props.value,
            disabled: props.disabled,
            stringMode: props.stringMode,
            placeholder: props.placeholder,
            onUpdate: (val: string | number | null) => emit('update:value', val),
          });
      },
    })
  );
  app.component(
    'a-select',
    defineComponent({
      inheritAttrs: false,
      props: ['value', 'options', 'disabled', 'placeholder', 'mode'],
      emits: ['update:value', 'change'],
      setup(props, { emit }) {
        return () =>
          h('select-box', {
            value: props.value,
            options: props.options,
            disabled: props.disabled,
            placeholder: props.placeholder,
            onSelect: (val: unknown) => {
              emit('update:value', val);
              emit('change', val);
            },
          });
      },
    })
  );
  app.component(
    'a-tabs',
    defineComponent({
      inheritAttrs: false,
      props: ['activeKey'],
      emits: ['change'],
      setup(props, { emit, slots }) {
        return () =>
          h('tabs', { activeKey: props.activeKey, onSwitch: (key: string) => emit('change', key) }, slots.default?.());
      },
    })
  );
  app.component(
    'a-tab-pane',
    defineComponent({
      inheritAttrs: false,
      props: ['tab'],
      setup(props, { slots }) {
        return () => h('tab-pane', { tab: props.tab }, slots.default?.());
      },
    })
  );
  app.component('a-input-search', container('a-input-search'));
}

const sampleRoute: ProductItemRouteVO = {
  id: '910001',
  itemId: '880001',
  version: 2,
  sortOrder: 1,
  outsourceId: '3001',
  outsourceCode: 'OS01',
  outsourceName: '印花',
  currencyId: '501',
  currencyCode: 'USD',
  currencyName: '美元',
  exchangeRate: '7.1234567895',
  originalPrice: '10.0000',
  price: '71.2346',
  otherCost: '0.0000',
  colorIds: ['7001'],
  imageFileIds: ['6001'],
  imageFiles: [{ id: '6001', fileName: 'craft-front.png', fileType: 'png' }],
  colorImageFiles: [],
  positionImageFiles: [],
  attachmentFiles: [],
};

function savedRoute(version: number, changes: Partial<ProductItemRouteVO>) {
  return {
    data: {
      ...structuredClone(sampleDetail),
      header: { ...sampleDetail.header, version },
      routes: [{ ...structuredClone(sampleRoute), ...changes }],
    },
  };
}

const sampleDetail: ProductItemRouteDetailVO = {
  itemId: '880001',
  itemCode: 'ST-2026-01',
  itemName: '春秋外套',
  setFlag: true,
  header: { itemId: '880001', checkState: 0, version: 3 },
  routes: [sampleRoute],
  subItemOptions: [{ id: '880002', code: 'ST-2026-01-A', name: '内搭上衣' }],
  colorOptions: [
    { id: '7001', code: 'RED', name: '正红' },
    { id: '7002', code: 'BLK', name: '炭黑' },
  ],
};

describe('款工艺路线模型与高精度计算契约', () => {
  it('10 位高精度字符串汇率与原币单价 <-> 工价双向建议（decimal.js 四舍五入 4 位小数）', () => {
    expect(calcPriceFromOriginal('10.25', '7.1234567895')).toBe('73.0154');
    expect(calcOriginalFromPrice('73.0154', '7.1234567895')).toBe('10.25');
    expect(calcOriginalFromPrice('73.0154', '0')).toBeNull();
    expect(calcPriceFromOriginal('0', '7.1234567895')).toBe('0');
  });

  it('整款保存仅提交差异字段、支持显式清空与 0、过滤无权字段、识别同款 5 元组冲突', () => {
    const draft = toRouteDraftRow(sampleRoute);
    draft.exchangeRate = '7.1234567895'; // 未变化
    draft.price = '0'; // 有效 0
    draft.patternCode = '   '; // 原来为空，仍视为空不变
    draft.otherCost = null; // 原为 0.0000，显式清空为 null
    draft.remark = '无改权文本';

    const result = buildRouteSavePayload({
      itemId: '880001',
      headerVersion: 3,
      draftRows: [draft],
      originalRows: [sampleRoute],
      deletedItems: [{ id: '910099', version: 1 }],
      setFlag: true,
      canEdit: (f) => f !== 'remark',
      canEditSubItem: true,
      canEditColors: true,
      canDelete: true,
    });

    expect(result.hasChanges).toBe(true);
    expect(result.payload.rows).toEqual([{ id: '910001', version: 2, price: '0', otherCost: null }]);
    expect(result.payload.deleteItems).toEqual([{ id: '910099', version: 1 }]);
    expect(JSON.stringify(result.payload)).not.toContain('remark');

    // 无删除权时不夹带 deleteItems
    const noDeleteResult = buildRouteSavePayload({
      itemId: '880001',
      headerVersion: 3,
      draftRows: [toRouteDraftRow(sampleRoute)],
      originalRows: [sampleRoute],
      deletedItems: [{ id: '910099', version: 1 }],
      setFlag: true,
      canEdit: () => true,
      canEditSubItem: true,
      canEditColors: true,
      canDelete: false,
    });
    expect(noDeleteResult.hasChanges).toBe(false);
    expect(noDeleteResult.payload.deleteItems).toBeUndefined();

    // 同款 5 元组重复检测
    const r1 = toRouteDraftRow(sampleRoute);
    const r2 = { ...toRouteDraftRow(sampleRoute), rowKey: 'new-2', id: undefined, patternCode: '  ' };
    expect(findDuplicateRouteRows([r1, r2])).toEqual([2]);
  });
});

describe('款工艺路线面板权限、汇率联动与受控预览', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    permState.permissions = new Set([
      'product:route:query',
      'product:route:save',
      'product:route:delete',
      'product:route:copy',
      'product:route:audit',
      'product:route:unaudit',
      'product:route:logQuery',
      'product:item:query',
      'product:item:queryFormalItem',
      'product:item:queryDesignItem',
      'product:item:editFormalItem',
      'product:item:update',
      'process:outsource:query',
      'process:part:query',
      'basic:currency:query',
      'partner:factory:query',
      'support:file:upload',
    ]);
    permState.hiddenFields = new Set();
    permState.readonlyFields = new Set();
    routeApiMock.queryDetail.mockResolvedValue({ data: structuredClone(sampleDetail) });
    routeApiMock.save.mockResolvedValue({ data: undefined });
    routeApiMock.fetchFileBlob.mockResolvedValue(new Blob(['img'], { type: 'image/png' }));
    outsourceApiMock.queryOptions.mockResolvedValue({ data: [{ value: '3001', label: 'OS01 · 印花' }] });
    partApiMock.queryOptions.mockResolvedValue({ data: [{ value: '4001', label: 'P01 · 前片' }] });
    currencyApiMock.effectiveRates.mockResolvedValue({
      data: [
        { id: '501', version: 1, code: 'USD', name: '美元', exchangeRate: '7.1234567895' },
        { id: '502', version: 1, code: 'EUR', name: '欧元', exchangeRate: '7.8901234567' },
      ],
    });
  });

  function mountPanel() {
    const root = node('root');
    const panelRef = ref<any>();
    const app = renderer.createApp({
      render: () => h(ItemRoutePanel, { ref: panelRef, itemId: '880001', embedded: true }),
    });
    app.provide(ssrContextKey, { modules: new Set() });
    registerAntStubs(app);
    app.mount(root);
    return { root, panelRef, unmount: () => app.unmount() };
  }

  it('保存路线直接采纳服务端整款结果，保留勾选并以新头版本和行版本继续修改', async () => {
    const m = mountPanel();
    try {
      await settle();
      const table = () => all(m.root).find((n) => n.type === 'record-table')!.props;
      const row = table().rows[0];
      table().onLocalRows([row]);
      table().selection.onChange([row.id]);
      row.remark = '本次备注';
      routeApiMock.save.mockResolvedValueOnce(savedRoute(6, { version: 4, remark: '本次备注' }));
      await settle();
      await click(m.root, '保存');
      expect(m.panelRef.value.hasUnsavedChanges()).toBe(false);
      expect(table().selection.selectedRowKeys).toEqual([row.id]);
      expect(table().rows[0]).toMatchObject({ id: row.id, version: 4, remark: '本次备注' });
      expect(routeApiMock.queryDetail).toHaveBeenCalledTimes(1);
      table().rows[0].remark = '二次修改';
      routeApiMock.queryDetail.mockResolvedValueOnce(savedRoute(7, { version: 8, remark: '二次修改' }));
      await settle();
      await click(m.root, '保存');
      expect(routeApiMock.save).toHaveBeenLastCalledWith({
        itemId: '880001', headerVersion: 6, rows: [{ id: row.id, version: 4, remark: '二次修改' }],
      });
      expect(routeApiMock.queryDetail).toHaveBeenCalledTimes(2);
      expect(table().rows[0]).toMatchObject({ id: row.id, version: 8, remark: '二次修改' });
    } finally {
      m.unmount();
    }
  });

  it.each(['timeout', 30004, 30038])('路线提交结果待核对（%s），保留草稿并锁定旧工具栏和离开保存', async (reason) => {
    const m = mountPanel();
    const report = vi.spyOn(errorReporter, 'captureError').mockImplementation(() => undefined);
    try {
      await settle();
      const table = () => all(m.root).find((n) => n.type === 'record-table')!.props;
      const button = (text: string) => all(m.root).find((n) => n.type === 'button' && content(n).trim() === text)!;
      const row = table().rows[0];
      table().onLocalRows([row]);
      table().selection.onChange([row.id]);
      row.remark = '待核对的备注';
      await settle();
      const labels = ['保存', '复制工艺', '删除', '审核'];
      const callbacks = labels.map((label) => {
        expect(button(label).props.disabled).toBe(false);
        return button(label).props.onClick;
      });
      const failure = reason === 'timeout' ? new Error('timeout') : { data: { code: reason } };
      routeApiMock.save.mockRejectedValueOnce(failure);
      await click(m.root, '保存');
      expect(report).toHaveBeenCalledWith(failure);
      expect(all(m.root).find((n) => n.type === 'a-alert' && n.props.type === 'error')!.props.message).toContain('核对');
      for (const label of labels) expect(button(label).props.disabled).toBe(true);
      // 模拟锁定前已排队的回调，除了模板禁用，操作函数本身也必须保护草稿。
      for (const run of callbacks) await run();
      await settle();
      expect(routeApiMock.audit).not.toHaveBeenCalled();
      expect(confirmChangesMock).not.toHaveBeenCalled();
      expect(messageMock.warning).not.toHaveBeenCalled();
      expect(table().rows).toHaveLength(1);
      expect(table().rows[0]).toMatchObject({ id: row.id, version: 2, remark: '待核对的备注' });
      expect(m.panelRef.value.hasUnsavedChanges()).toBe(true);
      confirmChangesMock.mockResolvedValueOnce('stay');
      expect(await m.panelRef.value.requestClose()).toBe(false);
      expect(confirmChangesMock).toHaveBeenCalledWith(expect.any(Array), false, '保存工艺路线', '切换');
      expect(routeApiMock.save).toHaveBeenCalledOnce();
      expect(messageMock.success).not.toHaveBeenCalled();
    } finally {
      report.mockRestore();
      m.unmount();
    }
  });

  it('路线明确拒绝可纠正，从离开确认提交修正值并保留原版本约束', async () => {
    const m = mountPanel();
    const report = vi.spyOn(errorReporter, 'captureError').mockImplementation(() => undefined);
    try {
      await settle();
      const table = () => all(m.root).find((n) => n.type === 'record-table')!.props;
      table().rows[0].remark = '需修正';
      const failure = { response: { data: { code: 30001 } } };
      routeApiMock.save.mockRejectedValueOnce(failure);
      await settle();
      await click(m.root, '保存');
      expect(report).toHaveBeenCalledWith(failure);
      expect(table().rows[0].remark).toBe('需修正');
      expect(m.panelRef.value.hasUnsavedChanges()).toBe(true);
      expect(all(m.root).some((n) => n.type === 'a-alert' && n.props.type === 'error')).toBe(false);
      table().rows[0].remark = '已修正';
      routeApiMock.save.mockResolvedValueOnce(savedRoute(4, { version: 3, remark: '已修正' }));
      confirmChangesMock.mockResolvedValueOnce('save');
      expect(await m.panelRef.value.requestClose()).toBe(true);
      await settle();
      expect(confirmChangesMock).toHaveBeenCalledWith(expect.any(Array), true, '保存工艺路线', '切换');
      expect(routeApiMock.save).toHaveBeenCalledTimes(2);
      expect(routeApiMock.save).toHaveBeenLastCalledWith({
        itemId: '880001', headerVersion: 3, rows: [{ id: '910001', version: 2, remark: '已修正' }],
      });
      expect(table().rows[0]).toMatchObject({ version: 3, remark: '已修正' });
      expect(m.panelRef.value.hasUnsavedChanges()).toBe(false);
      expect(messageMock.success).toHaveBeenCalledOnce();
    } finally {
      report.mockRestore();
      m.unmount();
    }
  });

  it.each(['成功', '超时'])('保存期间会话切换，不接纳旧路线回执（%s）', async (result) => {
    const m = mountPanel();
    const report = vi.spyOn(errorReporter, 'captureError').mockImplementation(() => undefined);
    try {
      await settle();
      const table = () => all(m.root).find((n) => n.type === 'record-table')!.props;
      table().rows[0].remark = '当前草稿';
      await settle();
      let finish!: () => void;
      const gate = new Promise<void>((resolve) => { finish = resolve; });
      routeApiMock.save.mockImplementationOnce(async () => {
        await gate;
        if (result === '超时') throw new Error('timeout');
        return savedRoute(8, { version: 7, remark: '旧会话回执' });
      });
      const pending = click(m.root, '保存');
      await settle();
      expect(routeApiMock.save).toHaveBeenCalledOnce();
      expect(m.panelRef.value.saving).toBe(true);
      advanceSession();
      finish();
      await pending;
      expect(m.panelRef.value.saving).toBe(false);
      expect(table().rows[0]).toMatchObject({ version: 2, remark: '当前草稿' });
      expect(routeApiMock.queryDetail).toHaveBeenCalledOnce();
      expect(all(m.root).some((n) => n.type === 'a-alert' && n.props.type === 'error')).toBe(false);
      expect(messageMock.success).not.toHaveBeenCalled();
      expect(report).not.toHaveBeenCalled();
    } finally {
      report.mockRestore();
      m.unmount();
    }
  });

  it('路线落库后回读失败，清空旧行且不能重复提交', async () => {
    const m = mountPanel();
    try {
      await settle();
      const table = () => all(m.root).find((n) => n.type === 'record-table')!.props;
      table().rows[0].remark = '本次备注';
      routeApiMock.queryDetail.mockRejectedValueOnce(new Error('读取失败'));
      await settle();
      await click(m.root, '保存');
      expect(table().rows).toEqual([]);
      expect(m.panelRef.value.hasUnsavedChanges()).toBe(false);
      expect(messageMock.warning).toHaveBeenCalledWith(expect.stringContaining('已保存'));
      expect(routeApiMock.save).toHaveBeenCalledOnce();
    } finally {
      m.unmount();
    }
  });

  it('路线表头收窄后仅删除仍匹配的勾选行，隐藏行已填的修改仍随整份草稿提交', async () => {
    const second = { ...sampleRoute, id: '90071992547409992', version: 8, sortOrder: 2, patternCode: '花型乙' };
    routeApiMock.queryDetail.mockResolvedValueOnce({ data: { ...sampleDetail, routes: [sampleRoute, second] } });
    const m = mountPanel();
    try {
      await settle();
      const table = all(m.root).find((n) => n.type === 'record-table')!.props;
      const [a, b] = table.rows;
      expect(table['local-value'](a, 'outsourceId')).toContain('印花');
      expect(table['local-value'](a, 'imageFileIds')).toBe('craft-front.png');
      expect(table['local-value']({ ...a, colorNames: ['正红'], colorIds: ['7002'] }, 'colorIds')).toContain('炭黑');
      a.remark = '保存隐藏行草稿';
      table.onLocalRows([a, b]);
      table.selection.onChange([a.rowKey, b.rowKey]);
      await settle();
      table.onLocalRows([b, a]);
      await settle();
      expect(table.selection.selectedRowKeys).toEqual([a.rowKey, b.rowKey]);
      table.onLocalRows([b]);
      await settle();
      expect(table.selection.selectedRowKeys).toEqual([b.rowKey]);
      table.selection.onChange([a.rowKey, b.rowKey]);
      await settle();
      await click(m.root, '删除');
      expect(table.rows).toEqual([a]);
      routeApiMock.save.mockResolvedValueOnce(savedRoute(4, { version: 5, remark: '保存隐藏行草稿' }));
      await click(m.root, '保存');
      expect(routeApiMock.save).toHaveBeenCalledWith({
        itemId: sampleDetail.itemId,
        headerVersion: 3,
        rows: [{ id: a.id, version: a.version, remark: '保存隐藏行草稿' }],
        deleteItems: [{ id: second.id, version: second.version }],
      });
    } finally {
      m.unmount();
    }
  });

  it('外发工序选择器叠加表头和关键词，恢复显示不恢复已隐藏勾选，重复回调不能添加多余工序', async () => {
    const first = { value: '3001', label: '印花' };
    const second = { value: '90071992547409992', label: '绣花' };
    outsourceApiMock.queryOptions.mockResolvedValueOnce({ data: [first, second] });
    const m = mountPanel();
    try {
      await settle();
      await click(m.root, '新增');
      const [table, pick] = all(m.root).filter((n) => n.type === 'record-table').map((n) => n.props);
      pick.onLocalRows(pick.rows);
      pick.selection.onChange([first.value, second.value]);
      await settle();
      expect(pick.selection.selectedRowKeys).toHaveLength(2);
      const search = all(m.root).find((n) => n.type === 'a-input-search')!.props;
      search['onUpdate:value']('绣');
      await settle();
      expect(pick.rows).toEqual([second]);
      pick.onLocalRows(pick.rows);
      pick.selection.onChange([first.value, second.value]);
      await settle();
      expect(pick.selection.selectedRowKeys).toEqual([second.value]);
      search['onUpdate:value']('');
      await settle();
      pick.onLocalRows(pick.rows);
      await settle();
      await click(m.root, '添加所选（1）');
      expect(table.rows).toHaveLength(2);
      expect(table.rows[1].outsourceId).toBe(second.value);
    } finally {
      m.unmount();
    }
  });

  it('独立删除按钮严格受 product:route:delete 控制，成衣颜色按 productItem.colors 独立授权（不混用 productColor）', async () => {
    // 撤销 productColor 查看权，但保留 productItem.colors -> 成衣颜色列仍可见
    permState.hiddenFields.add('productColor.name');
    permState.hiddenFields.add('productColor.code');
    const m1 = mountPanel();
    await settle();
    const table1 = all(m1.root).find((n) => n.type === 'record-table');
    expect(table1?.props.columns).toContain('colorIds');
    expect(all(m1.root).some((n) => n.type === 'button' && content(n).trim() === '删除')).toBe(true);
    m1.unmount();

    // 撤销 product:route:delete 与 productItem.colors -> 删除按钮隐藏，成衣颜色列隐藏
    permState.permissions.delete('product:route:delete');
    permState.hiddenFields.add('productItem.colors');
    const m2 = mountPanel();
    await settle();
    const table2 = all(m2.root).find((n) => n.type === 'record-table');
    expect(table2?.props.columns).not.toContain('colorIds');
    expect(all(m2.root).some((n) => n.type === 'button' && content(n).trim() === '删除')).toBe(false);
    m2.unmount();
  });

  it('选币种仅当同时具备 basicCurrency.exchangeRate 查看权与 productItemRoute.exchangeRate 修改权才带出 10 位高精度汇率', async () => {
    // 场景 1：同时具备查看与修改权 -> 自动带出 7.8901234567 并联动工价
    const m1 = mountPanel();
    await settle();
    const currencySelect = all(m1.root)
      .find((n) => n.type === 'table-cell' && n.props['data-col'] === 'currencyId')
      ?.children.find((c) => c.type === 'select-box');
    expect(currencySelect).toBeDefined();
    currencySelect!.props.onSelect('502');
    await settle();
    const rateInput = all(m1.root)
      .find((n) => n.type === 'table-cell' && n.props['data-col'] === 'exchangeRate')
      ?.children.find((c) => c.type === 'input-number');
    expect(rateInput?.props.value).toBe('7.8901234567');
    const priceInput = all(m1.root)
      .find((n) => n.type === 'table-cell' && n.props['data-col'] === 'price')
      ?.children.find((c) => c.type === 'input-number');
    expect(priceInput?.props.value).toBe('78.9012');
    m1.unmount();

    // 场景 2：缺少 basicCurrency.exchangeRate 查看权 -> 不覆盖原汇率
    permState.hiddenFields.add('basicCurrency.exchangeRate');
    const m2 = mountPanel();
    await settle();
    const currencySelect2 = all(m2.root)
      .find((n) => n.type === 'table-cell' && n.props['data-col'] === 'currencyId')
      ?.children.find((c) => c.type === 'select-box');
    currencySelect2!.props.onSelect('502');
    await settle();
    const rateInput2 = all(m2.root)
      .find((n) => n.type === 'table-cell' && n.props['data-col'] === 'exchangeRate')
      ?.children.find((c) => c.type === 'input-number');
    expect(rateInput2?.props.value).toBe('7.1234567895');
    m2.unmount();
  });

  it('点击受保护工艺图经业务受控流式接口 fetchFileBlob 预览', async () => {
    const m = mountPanel();
    await settle();
    await click(m.root, 'craft-front.png');
    expect(previewShowMock).toHaveBeenCalledWith(expect.objectContaining({ id: '6001' }));
    expect(routeApiMock.fetchFileBlob).toHaveBeenCalledWith('6001');
    m.unmount();
  });

  it('R04：仅具备 remark 查看/修改权、无 outsourceId/subItemId/partId/patternCode 查看权时，编辑既有行 remark 不被误阻断且仅提交 remark 差异', async () => {
    // 隐藏除 remark 外的所有唯一键和业务列，模拟后端按字段查看权省略返回
    for (const hidden of ['subItemId', 'outsourceId', 'partId', 'patternCode', 'patternName', 'price']) {
      permState.hiddenFields.add(`productItemRoute.${hidden}`);
    }
    routeApiMock.queryDetail.mockResolvedValueOnce({
      data: {
        itemId: '880001',
        itemCode: 'ST-2026-01',
        itemName: '春秋外套',
        setFlag: true,
        header: { itemId: '880001', checkState: 0, version: 3 },
        routes: [
          { id: '910001', itemId: '880001', version: 2, remark: '旧备注1' },
          { id: '910002', itemId: '880001', version: 1, remark: '旧备注2' },
        ],
      },
    });
    const m = mountPanel();
    await settle();

    const remarkInputs = all(m.root)
      .filter((n) => n.type === 'table-cell' && n.props['data-col'] === 'remark')
      .map((cell) => cell.children.find((c) => c.type === 'input'))
      .filter((input): input is NonNullable<typeof input> => Boolean(input));
    expect(remarkInputs).toHaveLength(2);
    remarkInputs[0].props.onInput('部分授权修改后的备注');
    await settle();

    routeApiMock.save.mockResolvedValueOnce({
      data: {
        itemId: '880001', setFlag: true, header: { itemId: '880001', checkState: 0, version: 4 },
        routes: [
          { id: '910001', itemId: '880001', version: 3, remark: '部分授权修改后的备注' },
          { id: '910002', itemId: '880001', version: 1, remark: '旧备注2' },
        ],
      },
    });
    await click(m.root, '保存');
    expect(messageMock.warning).not.toHaveBeenCalled();
    expect(routeApiMock.save).toHaveBeenCalledTimes(1);
    expect(routeApiMock.save).toHaveBeenCalledWith({
      itemId: '880001',
      headerVersion: 3,
      rows: [{ id: '910001', version: 2, remark: '部分授权修改后的备注' }],
    });
    m.unmount();
  });
});

describe('款号档案详情全路径嵌入与路线草稿保护（R06）', () => {
  const sampleItem = {
    id: '880001',
    version: 5,
    code: 'ST-2026-01',
    name: '春秋外套',
    setFlag: true,
    colors: [{ id: '7001', version: 1, code: 'RED', name: '正红', sortOrder: 1 }],
    sizes: [{ id: '8001', version: 1, code: 'M', name: '中码', sortOrder: 1 }],
    brands: [],
    customers: [],
    factories: [],
    materials: [],
    parts: [],
    images: [],
    skus: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    permState.permissions = new Set([
      'product:route:query',
      'product:route:save',
      'product:route:delete',
      'product:item:query',
      'product:item:queryFormalItem',
      'product:item:queryDesignItem',
      'product:item:editFormalItem',
      'product:item:update',
      'product:item:add',
      'basic:currency:query',
    ]);
    permState.hiddenFields = new Set();
    permState.readonlyFields = new Set();
    itemApiMock.detail.mockResolvedValue({ data: structuredClone(sampleItem) });
    itemApiMock.update.mockResolvedValue({ data: undefined });
    routeApiMock.queryDetail.mockResolvedValue({ data: structuredClone(sampleDetail) });
    routeApiMock.save.mockResolvedValue({ data: undefined });
    currencyApiMock.effectiveRates.mockResolvedValue({ data: [] });
  });

  async function mountProductItemForm() {
    const root = node('root');
    const formRef = ref<any>();
    const onReloadList = vi.fn();
    const app = renderer.createApp({
      render: () => h(ProductItemForm, { ref: formRef, onReloadList }),
    });
    app.provide(ssrContextKey, { modules: new Set() });
    registerAntStubs(app);
    app.mount(root);
    await formRef.value.showModal({ id: '880001' });
    await settle();
    return { root, formRef, onReloadList, unmount: () => app.unmount() };
  }

  function modifyRoutePrice(root: ReturnType<typeof node>, nextPrice: string) {
    const priceCell = all(root).find((n) => n.type === 'table-cell' && n.props['data-col'] === 'price');
    const input = priceCell?.children.find((c) => c.type === 'input-number');
    expect(input).toBeDefined();
    input!.props.onUpdate(nextPrice);
  }

  it('已保存款号且有 product:route:query 时渲染款工艺路线页签；无权时隐藏', async () => {
    const m1 = await mountProductItemForm();
    expect(all(m1.root).some((n) => n.type === 'tab-pane' && n.props.tab === '款工艺路线')).toBe(true);
    m1.unmount();

    permState.permissions.delete('product:route:query');
    const m2 = await mountProductItemForm();
    expect(all(m2.root).some((n) => n.type === 'tab-pane' && n.props.tab === '款工艺路线')).toBe(false);
    m2.unmount();
  });

  it('仅路线改：切页签、底部关闭、窗口 X 关闭均触发路线草稿保护，取消留在原地，路线保存失败不关闭', async () => {
    const { root, formRef, unmount } = await mountProductItemForm();
    const tabs = all(root).find((n) => n.type === 'tabs')!;
    // 切换到款工艺路线页签并修改工价
    await tabs.props.onSwitch('route');
    await settle();
    modifyRoutePrice(root, '99.5');
    await settle();

    // 1. 切页签取消 -> 停留在 route
    confirmChangesMock.mockResolvedValueOnce('stay');
    await tabs.props.onSwitch('base');
    await settle();
    expect(tabs.props.activeKey).toBe('route');

    // 2. 底部关闭选择“保存并退出”但路线保存失败 -> 保留窗口不关闭
    routeApiMock.save.mockRejectedValueOnce(new Error('save failed'));
    confirmChangesMock.mockResolvedValueOnce('save');
    await click(root, '关闭');
    expect(formRef.value.open).toBe(true);

    // 3. 上下条切换 beforeLeave 取消 -> 返回 false
    confirmChangesMock.mockResolvedValueOnce('stay');
    expect(await formRef.value.beforeLeave()).toBe(false);

    // 4. 窗口 X 关闭选择放弃 -> 正常关闭窗口
    confirmChangesMock.mockResolvedValueOnce('discard');
    await click(root, '关闭X');
    expect(formRef.value.open).toBe(false);
    unmount();
  });

  it('两边同改：X 关闭优先处理路线草稿再处理主档草稿；主档保存成功且路线存在未保存草稿时刷新基线并保持窗口打开', async () => {
    const { root, formRef, onReloadList, unmount } = await mountProductItemForm();
    // 1. 修改款号主档名称使主档变脏
    await click(root, '改款名');
    expect(formRef.value.dirty).toBe(true);

    // 2. 切到款工艺路线页签并修改工价，形成“两边同改”
    const tabs = all(root).find((n) => n.type === 'tabs')!;
    await tabs.props.onSwitch('route');
    await settle();
    modifyRoutePrice(root, '88.8');
    await settle();

    // 3. 窗口 X 关闭时优先弹出路线确认框；若取消则绝不弹出主档确认框
    confirmChangesMock.mockResolvedValueOnce('stay');
    await click(root, '关闭X');
    expect(confirmChangesMock).toHaveBeenCalledTimes(1);
    expect(confirmChangesMock.mock.calls[0][2]).toBe('保存工艺路线');
    expect(formRef.value.open).toBe(true);

    // 4. 直接点击款号底部「保存」（最后一个“保存”按钮，跳过路线面板自身的“保存”）：
    // 主档保存成功，但路线仍有未保存草稿 -> 刷新主档基线与列表并保持窗口打开
    itemApiMock.detail.mockResolvedValueOnce({ data: { ...sampleItem, version: 6, name: `春秋外套-修改后-${nameEditCounter}` } });
    const saveButtons = all(root).filter((n) => n.props.onClick && content(n).trim() === '保存');
    const itemSaveBtn = saveButtons[saveButtons.length - 1];
    expect(itemSaveBtn).toBeDefined();
    await itemSaveBtn.props.onClick();
    await settle();
    expect(itemApiMock.update).toHaveBeenCalledTimes(1);
    expect(onReloadList).toHaveBeenCalledTimes(1);
    expect(formRef.value.open).toBe(true);
    expect(formRef.value.dirty).toBe(false);
    expect(messageMock.success).toHaveBeenCalledWith(expect.stringContaining('款工艺路线的修改仍待保存'));

    // 5. 再次改款名后，通过 X 关闭：先放弃路线草稿，再弹出主档确认框并放弃主档 -> 关闭窗口
    await click(root, '改款名');
    confirmChangesMock.mockResolvedValueOnce('discard').mockResolvedValueOnce('discard');
    await click(root, '关闭X');
    expect(confirmChangesMock).toHaveBeenCalledTimes(3);
    expect(confirmChangesMock.mock.calls[1][2]).toBe('保存工艺路线');
    expect(confirmChangesMock.mock.calls[2][2]).toBe('保存');
    expect(formRef.value.open).toBe(false);
    unmount();
  });

  it('上下条切换 beforeLeave 优先保存路线草稿，保存成功后允许离开', async () => {
    const { root, formRef, unmount } = await mountProductItemForm();
    const tabs = all(root).find((n) => n.type === 'tabs')!;
    await tabs.props.onSwitch('route');
    await settle();
    modifyRoutePrice(root, '66.6');
    await settle();

    confirmChangesMock.mockResolvedValueOnce('save');
    routeApiMock.save.mockResolvedValueOnce(savedRoute(4, { version: 3, price: '66.6' }));
    const canLeave = await formRef.value.beforeLeave();
    expect(routeApiMock.save).toHaveBeenCalledTimes(1);
    expect(canLeave).toBe(true);
    unmount();
  });
});

describe('复制工艺弹窗（CopyRouteModal）源款号独立查询契约', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    permState.hiddenFields = new Set();
    permState.readonlyFields = new Set();
    routeApiMock.queryItemPage.mockResolvedValue({
      data: {
        list: [
          { id: '880001', code: 'ST-2026-01', name: '目标款', routeCount: 1 },
          { id: '880009', code: 'ST-2026-09', name: '源外套', routeCount: 3 },
        ],
        total: 2,
      },
    });
  });

  function mountCopyModal() {
    const root = node('root');
    const modalRef = ref<any>();
    const app = renderer.createApp({
      render: () => h(CopyRouteModal, { ref: modalRef }),
    });
    app.provide(ssrContextKey, { modules: new Set() });
    registerAntStubs(app);
    app.mount(root);
    return { root, modalRef, unmount: () => app.unmount() };
  }

  it('覆盖前显示源款、目标款和被替换数量，隐藏无权查看的款名，取消不提交', async () => {
    permState.hiddenFields.add('productItem.name');
    const { root, modalRef, unmount } = mountCopyModal();
    modalRef.value.openModal({ itemId: '880001', itemCode: 'ST-2026-01', itemName: '目标款名', header: { version: 2 }, routes: [{}, {}] });
    await settle();
    all(root).find((n) => n.type === 'select-box')!.props.onSelect('880009');
    all(root).find((n) => n.type === 'a-radio-group')!.props['onUpdate:value'](true);
    await settle();
    const pending = click(root, '确定复制');
    const [confirm] = vi.mocked(Modal.confirm).mock.calls[0];
    expect(confirm.title).toContain('ST-2026-09');
    expect(confirm.title).toContain('ST-2026-01');
    expect(confirm.title).not.toMatch(/源外套|目标款名/);
    expect(confirm.content).toContain('2 条路线');
    confirm.onCancel?.();
    await pending;
    expect(routeApiMock.copy).not.toHaveBeenCalled();
    unmount();
  });

  it('复用 PAGE_SIZE 且将源款号编码与源款号名称独立传入查询，并按字段查看权裁剪输入框', async () => {
    const { root, modalRef, unmount } = mountCopyModal();
    modalRef.value.openModal({ itemId: '880001', header: { version: 2 }, routes: [{}] });
    await settle();

    expect(routeApiMock.queryItemPage).toHaveBeenCalledWith({
      pageNum: 1,
      pageSize: PAGE_SIZE,
      code: undefined,
      name: undefined,
    });

    // 仅输入源款号编码查询，不向 name 重复塞值（避免服务端 AND 过滤查空）
    const codeInput = all(root).find((n) => n.type === 'input' && n.props.placeholder === '输入源款号编码');
    const nameInput = all(root).find((n) => n.type === 'input' && n.props.placeholder === '输入源款号名称');
    expect(codeInput).toBeDefined();
    expect(nameInput).toBeDefined();

    codeInput!.props.onInput('ST-2026-09');
    await click(root, '查询');
    expect(routeApiMock.queryItemPage).toHaveBeenLastCalledWith({
      pageNum: 1,
      pageSize: PAGE_SIZE,
      code: 'ST-2026-09',
      name: undefined,
    });

    // 清空编码、仅输入源款号名称查询，不向 code 传值
    codeInput!.props.onInput('');
    nameInput!.props.onInput('源外套');
    await click(root, '查询');
    expect(routeApiMock.queryItemPage).toHaveBeenLastCalledWith({
      pageNum: 1,
      pageSize: PAGE_SIZE,
      code: undefined,
      name: '源外套',
    });
    unmount();

    // 撤销 productItem.name 查看权 -> 隐藏名称输入框且不传 name
    permState.hiddenFields.add('productItem.name');
    const m2 = mountCopyModal();
    m2.modalRef.value.openModal({ itemId: '880001', header: { version: 2 }, routes: [] });
    await settle();
    expect(all(m2.root).some((n) => n.type === 'input' && n.props.placeholder === '输入源款号编码')).toBe(true);
    expect(all(m2.root).some((n) => n.type === 'input' && n.props.placeholder === '输入源款号名称')).toBe(false);
    m2.unmount();
  });
});
