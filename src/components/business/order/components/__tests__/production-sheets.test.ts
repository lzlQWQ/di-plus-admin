/*
 * 生产订单子表与排产周期节点预览交互单元测试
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
import { defineComponent, h, ssrContextKey } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import {
  applyMilestonePreview,
  bomChildren,
  canViewBomChild,
  centimeterUnit,
  childLabel,
  cloneForDisplay,
  frozenChildren,
  isMilestoneManuallyAdjusted,
  materialChoices,
  mergeSheet,
  milestoneBasisKey,
  milestoneChangesPayload,
  orderStyles,
  revertMilestonePreview,
  sheetPayload,
  type SheetRow,
} from '../production-sheets';
import type { ProductionMilestonePreviewVO } from '/@/api/business/order/order-api';

const {
  previewMilestonesMock,
  dictGetMock,
  messageWarningMock,
  messageInfoMock,
  permState,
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
    previewMilestonesMock: vi.fn(),
    dictGetMock: vi.fn(() => []),
    messageWarningMock: vi.fn(),
    messageInfoMock: vi.fn(),
    permState: {
      permissions: new Set<string>(),
      hiddenFields: new Set<string>(),
      readonlyFields: new Set<string>(),
    },
  };
});

vi.mock('ant-design-vue', () => ({
  message: {
    warning: messageWarningMock,
    info: messageInfoMock,
    success: vi.fn(),
    error: vi.fn(),
  },
  Modal: { confirm: vi.fn() },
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
    getDictData: dictGetMock,
  }),
}));

vi.mock('/@/api/business/order/order-api', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('/@/api/business/order/order-api');
  return {
    ...actual,
    fetchOrderSheets: vi.fn(),
    orderApi: (kind: string) =>
      kind === 'productionOrder'
        ? { previewMilestones: previewMilestonesMock }
        : {},
  };
});

vi.mock('/@/api/business/supply/supply-api', () => ({
  supplyApi: () => ({ versions: vi.fn(), snapshot: vi.fn() }),
}));
vi.mock('/@/api/business/material/item/item-api', () => ({
  materialItemApi: { queryDetail: vi.fn() },
  materialAccessoryApi: { queryDetail: vi.fn() },
}));
vi.mock('/@/components/business/design/row-columns', () => ({
  useRowColumns: () => ({
    columns: () => [],
    copy: vi.fn(),
    patch: vi.fn(),
  }),
}));
vi.mock('/@/components/business/design/row-settings.vue', () => ({
  default: defineComponent({ setup: () => () => h('row-settings') }),
}));
vi.mock('/@/components/business/design/row-cell.vue', () => ({
  default: defineComponent({ setup: () => () => h('row-cell') }),
}));
vi.mock('/@/components/business/order/item-picker.vue', () => ({
  default: defineComponent({ setup: () => () => h('item-picker') }),
}));
vi.mock('/@/components/business/order/components/po-input.vue', () => ({
  default: defineComponent({ setup: () => () => h('po-input') }),
}));
vi.mock('/@/components/framework/decimal-number.vue', () => ({
  default: defineComponent({ setup: () => () => h('decimal-number') }),
}));
vi.mock('/@/components/system/common-select/index.vue', () => ({
  default: defineComponent({
    props: ['type', 'params', 'value', 'historicalLabels', 'disabled', 'placeholder'],
    emits: ['update:value'],
    setup(props, { emit }) {
      return () =>
        h('common-select', {
          type: props.type,
          params: props.params,
          value: props.value,
          historicalLabels: props.historicalLabels,
          disabled: props.disabled,
          onSelect: (v: string | undefined) => emit('update:value', v),
        });
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    props: ['columns', 'dataSource'],
    setup(props, { slots }) {
      return () =>
        h(
          'record-table',
          {},
          (props.dataSource || []).map((record: SheetRow, index: number) =>
            h(
              'table-row',
              { 'data-index': index },
              (props.columns || []).map((column: { dataIndex: string; title: string }) =>
                h('table-cell', { 'data-col': column.dataIndex }, slots.bodyCell?.({ column, record, index }))
              )
            )
          )
        );
    },
  }),
}));

import ProductionSheets from '../production-sheets.vue';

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
ensureClientRender(ProductionSheets as unknown as Record<string, unknown>, '../production-sheets.vue');

const grant = () => true;

const globalStubs = {
  'a-space': container('a-space'),
  'a-tag': container('a-tag'),
  'a-alert': defineComponent({
    props: ['message', 'type'],
    setup(props, { slots }) {
      return () => h('a-alert', { type: props.type, message: props.message }, [props.message, ...(slots.action?.() || [])]);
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
            loading: props.loading,
            onClick: () => !props.disabled && emit('click'),
          },
          slots.default?.()
        );
    },
  }),
  'a-input': defineComponent({
    props: ['value', 'disabled', 'ariaLabel', 'placeholder'],
    emits: ['update:value'],
    setup(props, { emit }) {
      return () =>
        h('input', {
          value: props.value,
          disabled: props.disabled,
          onInput: (val: string) => emit('update:value', val),
        });
    },
  }),
  'a-date-picker': defineComponent({
    props: ['value', 'disabled'],
    emits: ['update:value'],
    setup(props, { emit }) {
      return () =>
        h('date-picker', {
          value: props.value,
          disabled: props.disabled,
          onChange: (val: string | undefined) => emit('update:value', val),
        });
    },
  }),
  'a-select': container('a-select'),
  'a-auto-complete': container('a-auto-complete'),
  'a-input-number': container('a-input-number'),
  'a-list': defineComponent({
    props: ['dataSource'],
    setup(props, { slots }) {
      return () =>
        h(
          'a-list',
          {},
          (props.dataSource || []).map((item: unknown) => slots.renderItem?.({ item }))
        );
    },
  }),
  'a-list-item': container('a-list-item'),
  'a-modal': defineComponent({
    props: ['open', 'title'],
    emits: ['cancel'],
    setup(props, { slots }) {
      return () =>
        props.open ? h('a-modal', { title: props.title }, [props.title, ...(slots.default?.() || []), ...(slots.footer?.() || [])]) : null;
    },
  }),
};

function mountSheets(props: Record<string, unknown>, listeners: Record<string, (...args: unknown[]) => void> = {}) {
  const host = node('root');
  const Wrapper = defineComponent({
    setup() {
      return () => h(ProductionSheets, { ...props, ...listeners } as never);
    },
  });
  const app = renderer.createApp(Wrapper);
  app.provide(ssrContextKey, { modules: new Set() });
  for (const [name, comp] of Object.entries(globalStubs)) app.component(name, comp);
  app.mount(host);
  return { host, unmount: () => app.unmount() };
}

function grantFullMilestonePerms() {
  permState.permissions = new Set([
    'order:productionorder:query',
    'order:productionorder:update',
    'order:productionorder:add',
    'order:productionorder:apsSelect',
    'order:productionorder:milestonePreview',
    'aps:period:query',
    'aps:workflow:query',
    'aps:node:query',
  ]);
  permState.hiddenFields.clear();
  permState.readonlyFields.clear();
}

beforeEach(() => {
  vi.clearAllMocks();
  grantFullMilestonePerms();
});

it('款号候选按订单明细权限展示，隐藏的匹配条件不允许更新原有行', () => {
  const order = { lines: [{ itemId: '12', itemCode: 'K12', itemName: '隐藏' }] };
  expect(orderStyles(order, (k) => k !== 'itemName')).toEqual([{ value: '12', label: 'K12' }]);
  expect(orderStyles(order, (k) => k !== 'itemId')).toEqual([]);
  expect(() =>
    mergeSheet('measurements', [{ id: '1', itemId: '12', position: '袖口' }], [{ itemId: '12', position: '袖口' }], grant, (_, k) => k !== 'sizeCode')
  ).toThrow('查看权限');
});

describe('生产子表带入合并', () => {
  it('订单 BOM 领料子款只允许已授权的套装组成，缺少编码不泄露主键', () => {
    const part = { childItemId: '9007199254740999', childCode: 'JKT', quantity: 1, primaryFlag: true, sortOrder: 1 };
    expect(bomChildren([part, { ...part, childCode: undefined }, { ...part, childItemId: undefined }]))
      .toEqual([{ value: part.childItemId, label: 'JKT' }]);
    const order = { suitChoices: [
      { setItemId: '1', childItemId: part.childItemId, childItemCode: 'OLD' },
      { setItemId: '2', childItemId: '4', childItemCode: 'OTHER' },
    ] };
    expect(frozenChildren(order, '1')).toEqual([{ value: part.childItemId, label: 'OLD' }]);
    expect(frozenChildren(order, '3')).toEqual([]);
    expect(childLabel({})).toBe('主件');
    expect(childLabel({ childItemId: part.childItemId })).toBe('历史子款');
    const access = (deny = '') => canViewBomChild({
      hasPermission: (key) => key !== deny,
      canViewField: (r, k) => r + '.' + k !== deny,
    });
    expect(access()).toBe(true);
    for (const denied of ['product:item:query', 'productItem.parts', 'productItem.code', 'productionOrderBom.itemId', 'productionOrderBom.childItemId'])
      expect(access(denied)).toBe(false);
  });
  it('领料子款跟随原行，带入不改归属，明示清空回主件，提交权限区分新增与修改', () => {
    const line = { itemId: '1', materialId: '3', quantity: '1.2' };
    const old = { ...line, id: '5', childItemId: '9007199254740999', childItemCode: 'JKT' };
    const retained = mergeSheet('productionBom', [old], [{ ...line, quantity: '2' }], grant, grant);
    expect(retained.rows).toEqual([{ ...old, quantity: '2' }]);
    expect(() => mergeSheet('productionBom', [old, { ...line, id: '6' }], [line], grant, grant)).toThrow('子款归属');
    const copy = cloneForDisplay('productionBom', [old], grant, grant);
    expect(copy).toEqual([{ ...line, childItemId: old.childItemId, childItemCode: 'JKT' }]);
    expect(sheetPayload('productionBom', copy, [], grant)).toEqual([{ ...line, childItemId: old.childItemId }]);
    expect(sheetPayload('productionBom', copy, [], (r, k) => r !== 'productionOrderBomCreate' || k !== 'childItemId')).toEqual([line]);
    expect(sheetPayload('productionBom', [{ ...line, id: '5' }], [old], grant)).toEqual([{ id: '5', childItemId: null }]);
    expect(sheetPayload('productionBom', [{ ...line, id: '5' }], [old], (_, k) => k !== 'childItemId')).toEqual([{ id: '5' }]);
  });
  it('按套装子款带入时同料不跨子款覆盖，新增缺归属授权不能退成主件', () => {
    const row = { itemId: 'A', childItemId: 'X', materialId: 'M', quantity: '1' };
    const other = { ...row, childItemId: 'Y', id: '1' };
    const main = { ...row, childItemId: undefined, id: '2' };
    const current = { ...row, id: '3' };
    const next = { ...row, quantity: '1.25' };
    const result = mergeSheet('productionBom', [other, main, current], [next], grant, grant);
    expect(result.rows).toEqual([other, main, { ...next, id: '3' }]);
    expect(result.retained).toBe(2);
    expect(() => mergeSheet('productionBom', [other], [next], (_, field) => field !== 'childItemId', grant)).toThrow('标识字段权限');
  });
  it('匹配尺寸保留主键、备注、未授权和原资料未提供的字段，保留手工补充行', () => {
    const old = [
      { itemId: '1', id: '9007199254740994', position: '袖口', sizeCode: 'S', value: '33', tolerance: '2', remark: '手工', method: '内量' },
      { itemId: '1', id: '2', position: '胸围', value: '97' },
    ];
    const rows = [
      { itemId: '1', position: '袖口', sizeCode: 'S', value: '34', tolerance: '4', remark: '款号' },
      { itemId: '1', position: '腰围', value: '80' },
    ];
    const merged = mergeSheet('measurements', old, rows, grant, (_, k) => k !== 'tolerance');
    expect(merged).toMatchObject({ added: 1, updated: 1, retained: 1, unchanged: 0 });
    expect(merged.rows).toEqual([{ ...old[0], value: '34' }, old[1], rows[1]]);
    expect(sheetPayload('measurements', merged.rows, old, grant)).toEqual([{ id: old[0].id, value: '34' }, { id: '2' }, rows[1]]);
    expect(old[0].value).toBe('33');
  });

  it('BOM 区分 PO 和配色，原行仅按修改权限更新，新增按新增权限，重复带入不重复写入', () => {
    const line = { itemId: '2', materialId: '3', po: 'A', styleColor: '01', quantity: '1', price: '12' };
    const old = [{ ...line, id: '8', sourceVersion: 2 }];
    const source = [
      { ...line, price: '20', quantity: '3' },
      { ...line, styleColor: '02' },
      { ...line, po: 'B' },
    ];
    const allow = (res: string, k: string) => res.endsWith('Create') || k !== 'price';
    const result = mergeSheet('productionBom', old, source, allow, grant);
    expect(result.rows).toEqual([{ ...old[0], quantity: '3' }, source[1], source[2]]);
    expect(mergeSheet('productionBom', result.rows, source, allow, grant)).toMatchObject({ added: 0, updated: 0, unchanged: 3 });
    expect(() => mergeSheet('productionBom', [], source, (_, k) => k !== 'styleColor', grant)).toThrow('权限');
    expect(() => mergeSheet('productionBom', [...old, { ...old[0], id: '9' }], source, grant, grant)).toThrow('相同');
  });

  it('尺寸仅在明确为厘米时允许带入', () => {
    expect(['cm', 'CM', ' 厘米 ', '英寸', undefined, ''].map(centimeterUnit)).toEqual([true, true, true, false, false, false]);
  });

  it('规格及颜色采用授权档案选项并过滤停用色，兼容旧编码', () => {
    const data = { specifications: ['15mm', '20mm'], colors: ['01', '02', '旧色'] };
    const dict = [
      { dataValue: '01', dataLabel: '藏青' },
      { dataValue: '02', dataLabel: '旧黄', disabledFlag: true },
    ];
    expect(materialChoices(data, dict, grant)).toEqual({
      colorNumber: [{ value: '藏青 (01)' }, { value: '旧色' }],
      specName: [{ value: '15mm' }, { value: '20mm' }],
    });
    expect(materialChoices(data, dict, () => false)).toEqual({ colorNumber: [], specName: [] });
  });

  it('重带快照时忽略小数尾零，保留极小差值', () => {
    const row = { itemId: '1', materialId: '3', quantity: '1.20000000', price: '0.00000011' };
    const result = mergeSheet('productionBom', [row], [{ ...row, quantity: '1.2', price: '1.1E-7' }], grant, grant);
    expect(result.unchanged).toBe(1);
    expect(mergeSheet('productionBom', [row], [{ ...row, price: '0.00000012' }], grant, grant).updated).toBe(1);
  });
});

describe('周期节点重排草稿、人工差异与动态列保留', () => {
  const preview: ProductionMilestonePreviewVO = {
    periodId: '9001',
    periodName: '衬衫10天大货周期',
    periodVersion: 3,
    workflowId: '8001',
    workflowVersion: 5,
    nodeVersions: { '7001': 1, '7002': 2, '7003': 1 },
    startDate: '2026-12-06',
    endDate: '2026-12-16',
    added: [
      { workflowRowId: '6003', nodeId: '7003', nodeName: '整烫', plannedDate: '2026-12-16', sortOrder: 3, manualAdjustedFlag: 0 },
    ],
    updated: [
      {
        id: '1001',
        workflowRowId: '6001',
        nodeId: '7001',
        nodeName: '裁剪',
        previousPlannedDate: '2026-12-08',
        plannedDate: '2026-12-09',
        sortOrder: 1,
        manualAdjustedFlag: 0,
      },
    ],
    kept: [
      { id: '1002', nodeName: '首件确认', plannedDate: '2026-12-07', reason: '手工节点保留' },
    ],
  };

  it('确认重排只改草稿并构造完整重排载荷，人工差异与确认重排分离且保留动态列与完成信息', () => {
    const initial: SheetRow[] = [
      {
        id: '1001',
        workflowRowId: '6001',
        nodeId: '7001',
        nodeName: '裁剪',
        plannedDate: '2026-12-08',
        manualAdjustedFlag: 0,
        remark: '原备注',
      },
      {
        id: '1002',
        nodeName: '首件确认',
        plannedDate: '2026-12-07',
        actualDate: '2026-12-07',
        remark: '已完成',
      },
    ];
    const draftBefore: SheetRow[] = [
      { ...initial[0], remark: '已确认面料' },
      { ...initial[1] },
      { nodeId: '7002', nodeName: '车缝', plannedDate: '2026-12-13' },
    ];
    const basisKey = milestoneBasisKey({
      periodId: '9001',
      orderDate: '2026-12-01',
      plannedOfflineDate: '2026-12-16',
      exFactoryDate: '2026-12-18',
      deliveryDate: '2026-12-20',
      cycleDays: 10,
    });
    const applied = applyMilestonePreview(draftBefore, preview, basisKey);
    expect(applied.rows).toHaveLength(4);
    expect(applied.rows[0]).toMatchObject({ id: '1001', plannedDate: '2026-12-09', remark: '已确认面料' });
    expect(applied.rows[1]).toMatchObject({ id: '1002', actualDate: '2026-12-07', remark: '已完成' });
    expect(applied.rows[3]).toMatchObject({ workflowRowId: '6003', nodeId: '7003', nodeName: '整烫', plannedDate: '2026-12-16' });
    expect(applied.snapshot.dto).toEqual({
      periodId: '9001',
      periodVersion: 3,
      workflowId: '8001',
      workflowVersion: 5,
      nodeVersions: { '7001': 1, '7002': 2, '7003': 1 },
      added: [{ workflowRowId: '6003', nodeId: '7003', plannedDate: '2026-12-16' }],
      updated: [{ id: '1001', workflowRowId: '6001', plannedDate: '2026-12-09' }],
    });

    const patchedRowExtensions = vi.fn((row: SheetRow, _before: SheetRow | undefined, target: SheetRow) => {
      if (row.id === '1002') {
        Reflect.set(target, 'rowExtensions', { custom_tag: ['A'] });
        return true;
      }
      return false;
    });
    const changes = milestoneChangesPayload(applied.rows, initial, grant, {
      reschedule: applied.snapshot,
      patchExtensions: patchedRowExtensions,
    });
    // 1001 仅提交 remark 差异，不误提交重排后的 plannedDate；1002 保留动态列；手工新增行只传 nodeId；不混入重排新增行；绝不含 workflowRowId/manualAdjustedFlag
    expect(changes).toEqual([
      { id: '1001', remark: '已确认面料' },
      { id: '1002', rowExtensions: { custom_tag: ['A'] } },
      { nodeId: '7002', plannedDate: '2026-12-13' },
    ]);
    for (const item of changes) {
      expect(Object.hasOwn(item, 'workflowRowId')).toBe(false);
      expect(Object.hasOwn(item, 'manualAdjustedFlag')).toBe(false);
    }

    // 撤销预览恢复原计划日并移除待保存重排新增行，保留人工修改的备注与手工新增行
    const reverted = revertMilestonePreview(applied.rows, applied.snapshot);
    expect(reverted).toHaveLength(3);
    expect(reverted[0]).toMatchObject({ id: '1001', plannedDate: '2026-12-08', remark: '已确认面料' });
    expect(reverted[2]).toMatchObject({ nodeId: '7002', plannedDate: '2026-12-13' });
  });

  it('节点改手工显式提交 nodeId=null 与 nodeName；复制清理主键、自动标志与无权节点来源', () => {
    const initial: SheetRow[] = [
      { id: '1001', workflowRowId: '6001', nodeId: '7001', nodeName: '裁剪', plannedDate: '2026-12-08', manualAdjustedFlag: 0 },
    ];
    const edited: SheetRow[] = [
      { id: '1001', workflowRowId: null, nodeId: null, nodeName: '临时改手工', plannedDate: '2026-12-09', manualAdjustedFlag: null },
    ];
    expect(milestoneChangesPayload(edited, initial, grant)).toEqual([
      { id: '1001', nodeId: null, nodeName: '临时改手工', plannedDate: '2026-12-09' },
    ]);

    const copiedWithSource = cloneForDisplay('milestones', initial, grant, grant, true);
    expect(copiedWithSource).toEqual([{ nodeId: '7001', nodeName: '裁剪', plannedDate: '2026-12-08' }]);
    expect(Object.hasOwn(copiedWithSource[0], 'id')).toBe(false);
    expect(Object.hasOwn(copiedWithSource[0], 'workflowRowId')).toBe(false);
    expect(Object.hasOwn(copiedWithSource[0], 'manualAdjustedFlag')).toBe(false);

    const copiedWithoutSource = cloneForDisplay('milestones', initial, grant, grant, false);
    expect(copiedWithoutSource).toEqual([{ plannedDate: '2026-12-08' }]);
  });

  it('依据签名区分周期天数 0 与空值，自动行手调计划日返回草稿提示', () => {
    expect(milestoneBasisKey({ periodId: '1', deliveryDate: '2026-12-20', cycleDays: 0 })).not.toBe(
      milestoneBasisKey({ periodId: '1', deliveryDate: '2026-12-20', cycleDays: undefined })
    );
    const oldRow: SheetRow = { id: '1001', workflowRowId: '6001', nodeId: '7001', nodeName: '裁剪', plannedDate: '2026-12-08', manualAdjustedFlag: 0 };
    expect(isMilestoneManuallyAdjusted({ ...oldRow, plannedDate: '2026-12-10' }, oldRow)).toBe(true);
    expect(isMilestoneManuallyAdjusted({ ...oldRow, plannedDate: '2026-12-08' }, oldRow)).toBe(false);
    expect(isMilestoneManuallyAdjusted({ ...oldRow, workflowRowId: null, plannedDate: '2026-12-10' }, oldRow)).toBe(false);
  });
});

describe('ProductionSheets 节点表预览弹窗与交互', () => {
  it('展示有序候选且不读 order_stage；点击按交期排节点带防连点、分组预览，取消不改行、确认仅发草稿事件', async () => {
    const previewResponse: ProductionMilestonePreviewVO = {
      periodId: '9001',
      periodName: '大货十日周期',
      periodVersion: 2,
      workflowId: '8001',
      workflowVersion: 4,
      nodeVersions: { '7001': 1, '7002': 1 },
      startDate: '2026-12-06',
      endDate: '2026-12-16',
      added: [{ workflowRowId: '6002', nodeId: '7002', nodeName: '整烫', plannedDate: '2026-12-16' }],
      updated: [
        {
          id: '1001',
          workflowRowId: '6001',
          nodeId: '7001',
          nodeName: '裁剪',
          previousPlannedDate: '2026-12-08',
          plannedDate: '2026-12-09',
        },
      ],
      kept: [{ id: '1002', nodeName: '首件', plannedDate: '2026-12-07', reason: '手工节点保留' }],
    };
    let resolvePreview!: (v: { data: ProductionMilestonePreviewVO }) => void;
    previewMilestonesMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePreview = resolve;
        })
    );

    const onApplyReschedule = vi.fn();
    const onChange = vi.fn();
    const initialRows: SheetRow[] = [
      { id: '1001', workflowRowId: '6001', nodeId: '7001', nodeName: '裁剪', plannedDate: '2026-12-08', manualAdjustedFlag: 0 },
      { id: '1002', nodeName: '首件', plannedDate: '2026-12-07' },
    ];
    const { host, unmount } = mountSheets(
      {
        group: 'milestones',
        order: {
          id: '5001',
          version: 7,
          periodId: '9001',
          orderDate: '2026-12-01',
          plannedOfflineDate: '2026-12-16',
          exFactoryDate: '2026-12-18',
          deliveryDate: '2026-12-20',
          cycleDays: 10,
        },
        rows: initialRows.map((r) => ({ ...r })),
        initialRows,
        editable: true,
        busy: false,
        periodCandidates: [
          { workflowRowId: '6001', nodeId: '7001', nodeName: '裁剪', sortOrder: 1 },
          { workflowRowId: '6002', nodeId: '7002', nodeName: '整烫', sortOrder: 2 },
        ],
        removedMilestoneIds: ['1009'],
      },
      { onApplyReschedule, onChange }
    );
    await settle();

    // 不读旧字典 order_stage，且展示候选顺序条与 CommonSelect type="apsNode"
    expect(dictGetMock).not.toHaveBeenCalledWith('order_stage');
    expect(content(host)).toContain('方案候选顺序（不自动插行）');
    expect(content(host)).toContain('1. 裁剪');
    expect(content(host)).toContain('2. 整烫');
    const apsNodeSelect = all(host).find((el) => el.type === 'common-select' && el.props.type === 'apsNode');
    expect(apsNodeSelect?.props.params).toEqual({ applicableOrderType: 0 });

    // 连点两次按交期排节点，因防连点锁只发出一次请求
    const btn = all(host).find((el) => el.type === 'button' && content(el).trim() === '按交期排节点');
    expect(btn).toBeDefined();
    btn!.props.onClick();
    btn!.props.onClick();
    await settle();
    expect(previewMilestonesMock).toHaveBeenCalledTimes(1);
    expect(previewMilestonesMock).toHaveBeenCalledWith({
      orderId: '5001',
      version: 7,
      periodId: '9001',
      orderDate: '2026-12-01',
      plannedOfflineDate: '2026-12-16',
      exFactoryDate: '2026-12-18',
      deliveryDate: '2026-12-20',
      cycleDays: 10,
      removedMilestoneIds: ['1009'],
    });

    resolvePreview({ data: previewResponse });
    await settle();

    // 预览弹窗清晰展示新增、更新（原→新）与保留原因
    const modalText = content(host);
    expect(modalText).toContain('按交期排节点预览');
    expect(modalText).toContain('新增节点（1）');
    expect(modalText).toContain('整烫');
    expect(modalText).toContain('更新计划日期（1）');
    expect(modalText).toContain('2026-12-08 → 2026-12-09');
    expect(modalText).toContain('保留行（1）');
    expect(modalText).toContain('手工节点保留');

    // 点击取消：不改任何草稿
    await click(host, '取消');
    expect(onApplyReschedule).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(all(host).some((el) => el.type === 'a-modal')).toBe(false);

    // 再次预览并点击确认应用：只发草稿应用事件
    previewMilestonesMock.mockResolvedValueOnce({ data: previewResponse });
    await click(host, '按交期排节点');
    await click(host, '确认应用');
    expect(onApplyReschedule).toHaveBeenCalledTimes(1);
    expect(onApplyReschedule.mock.calls[0][0]).toEqual(previewResponse);

    // 切换自动行为手工输入模式：解除原 nodeId 与 workflowRowId，支持手工输入文字
    await click(host, '手工');
    const manualInput = all(host).find((el) => el.type === 'input');
    expect(manualInput).toBeDefined();
    manualInput!.props.onInput('自定义验货节点');
    await settle();
    expect(initialRows[0].nodeId).toBe('7001');
    unmount();
  });

  it('无 apsSelect 但具备 milestonePreview 与来源查看权时，已绑定方案订单的按交期排节点按钮保持可用', async () => {
    permState.permissions.delete('order:productionorder:apsSelect');
    previewMilestonesMock.mockResolvedValueOnce({
      data: {
        periodId: '9001',
        periodName: '大货十日周期',
        periodVersion: 2,
        workflowId: '8001',
        workflowVersion: 4,
        nodeVersions: { '7001': 1 },
        added: [],
        updated: [],
        kept: [{ id: '1001', nodeName: '裁剪', plannedDate: '2026-12-09', reason: '计划日期一致' }],
      },
    });
    const { host, unmount } = mountSheets({
      group: 'milestones',
      order: {
        id: '5003',
        version: 5,
        periodId: '9001',
        orderDate: '2026-12-01',
        deliveryDate: '2026-12-20',
        cycleDays: 10,
      },
      rows: [{ id: '1001', workflowRowId: '6001', nodeId: '7001', nodeName: '裁剪', plannedDate: '2026-12-09' }],
      initialRows: [{ id: '1001', workflowRowId: '6001', nodeId: '7001', nodeName: '裁剪', plannedDate: '2026-12-09' }],
      editable: true,
      busy: false,
      periodCandidates: [{ workflowRowId: '6001', nodeId: '7001', nodeName: '裁剪', sortOrder: 1 }],
      periodCandidateError: '',
    });
    await settle();
    const btn = all(host).find((el) => el.type === 'button' && content(el).trim() === '按交期排节点');
    expect(btn).toBeDefined();
    expect(btn!.props.disabled).not.toBe(true);
    await click(host, '按交期排节点');
    expect(previewMilestonesMock).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('缺少 milestonePreview 权限或处于非周期节点页签时不展示按交期排节点按钮', async () => {
    permState.permissions.delete('order:productionorder:milestonePreview');
    const first = mountSheets({
      group: 'milestones',
      order: { periodId: '9001', deliveryDate: '2026-12-20' },
      rows: [],
      editable: true,
      busy: false,
    });
    await settle();
    expect(all(first.host).some((el) => el.type === 'button' && content(el).trim() === '按交期排节点')).toBe(false);
    first.unmount();

    grantFullMilestonePerms();
    const second = mountSheets({
      group: 'productionBom',
      order: { periodId: '9001', deliveryDate: '2026-12-20', lines: [{ itemId: '1', itemCode: 'K1', itemName: '款1' }] },
      rows: [],
      editable: true,
      busy: false,
    });
    await settle();
    expect(all(second.host).some((el) => el.type === 'button' && content(el).trim() === '按交期排节点')).toBe(false);
    expect(all(second.host).some((el) => el.type === 'common-select' && el.props.type === 'apsNode')).toBe(false);
    second.unmount();
  });
});
