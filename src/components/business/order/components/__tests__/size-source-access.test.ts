import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, type TestNode } from '/@/test-utils/renderer';
import type { Order, SheetRow } from '/@/api/business/order/order-api';
import type { PickSheet, SheetCandidate } from '/@/components/business/order/components/production-sheets';
import ProductionSheets from '/@/components/business/order/components/production-sheets.vue';

interface MockRefOptions<Row> {
  source: string | (() => string | undefined);
  slot: string;
  label: string;
  rows: () => readonly Row[];
  id: (row: Row) => string | null | undefined;
  enabled: () => boolean;
  view?: 'list' | 'detail';
}

const mock = vi.hoisted(() => ({
  detail: vi.fn(),
  fetch: vi.fn(),
  same: vi.fn(),
  versions: vi.fn(),
  approved: vi.fn(),
  warning: vi.fn(),
  current: vi.fn(),
  deny: new Set<string>(),
  hidden: new Set<string>(),
  readOnly: new Set<string>(),
  refCalls: [] as { slot: string; source: string; enabled: () => boolean; id: (row: unknown) => unknown }[],
}));

vi.mock('/@/components/business/design/reference-fields', () => ({
  useReferenceFields: <Row,>(options: MockRefOptions<Row>) => {
    const source = typeof options.source === 'string' ? options.source : options.source();
    mock.refCalls.push({ slot: options.slot, source: source || '', enabled: options.enabled, id: options.id as (row: unknown) => unknown });
    return {
      loading: computed(() => false),
      failed: computed(() => false),
      reload: async () => {},
      columns: computed(() => {
        if (!options.enabled()) return [];
        const key = 'ref.' + options.slot;
        return [{
          key, dataIndex: key, title: options.label + '·测试', width: 150,
          reference: true as const, headerQuery: 'resize' as const,
          headerValue: (row: Row) => 'v' + String(options.id(row) ?? ''),
          companyDisplay: (row: Row) => (options.id(row) ? 'v' + String(options.id(row)) : '—'),
        }];
      }),
    };
  },
}));

vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: mock.current }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (code: string) => !mock.deny.has(code),
    canViewField: (resource: string, field: string) =>
      !(resource === 'productItemSize' && (field === 'name' || field === 'code')) && !mock.hidden.has(resource + '.' + field),
    canEditField: (resource: string, field: string) => !mock.readOnly.has(resource + '.' + field),
  }),
}));
vi.mock('/@/store/modules/system/dict', () => ({ useDictStore: () => ({ getDictData: () => [] }) }));
vi.mock('/@/api/business/order/order-api', () => ({ fetchOrderSheets: mock.fetch, orderApi: vi.fn() }));
vi.mock('/@/api/business/order/production-files', () => ({ sameStyleOrder: mock.same }));
vi.mock('/@/api/business/supply/supply-api', () => ({ supplyApi: () => ({ versions: mock.versions, snapshot: mock.approved }) }));
vi.mock('/@/api/business/product/item/item-api', () => ({ itemApi: { detail: mock.detail } }));
vi.mock('/@/api/business/material/item/item-api', () => ({ materialItemApi: {}, materialAccessoryApi: {} }));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, message: { warning: mock.warning, info: vi.fn() }, Modal: {} }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header-cell') }));
vi.mock('/@/components/business/design/row-columns', () => ({ useRowColumns: () => ({ columns: () => [] }) }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('settings') }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: container('cell') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('number') }));
vi.mock('/@/components/business/order/item-picker.vue', () => ({ default: container('picker') }));
vi.mock('/@/components/business/material/pricing/preview.vue', () => ({ default: container('preview') }));
vi.mock('/@/components/business/order/components/po-input.vue', () => ({ default: container('po') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('common') }));

const item = '9007199254740996';
const order: Order = {
  id: '22', version: 4, orderNo: 'MY', sizeUnit: 'cm',
  lines: [{ itemId: item, itemCode: 'KH10', color: '咖啡', po: 'A1', sizeName: 'M' }],
};

let dispose: () => void;
afterEach(() => dispose?.());
beforeEach(() => {
  vi.clearAllMocks();
  mock.refCalls.length = 0;
  mock.current.mockReturnValue(true);
  mock.deny.clear();
  mock.hidden.clear();
  mock.readOnly.clear();
});

function mount(group: PickSheet, rows: SheetRow[] = [], extra: Partial<Order> = {}) {
  const root = node('root');
  const state = reactive({
    group,
    order: { ...order, lines: order.lines?.map((line) => ({ ...line })), ...extra },
    rows,
    editable: true,
    busy: false,
  });
  const updated = vi.fn((next: SheetRow[]) => { state.rows = next; });
  const saved = vi.fn();
  const app = renderer.createApp({ setup: () => () => h(ProductionSheets, { ...state, onChange: updated, onSavedAction: saved }) });
  for (const tag of [
    'space', 'button', 'modal', 'select', 'space-compact', 'input', 'alert', 'checkbox',
    'date-picker', 'input-number', 'auto-complete', 'spin', 'pagination', 'tag', 'list', 'list-item',
  ]) {
    app.component('a-' + tag, container(tag));
  }
  app.component(
    'a-table',
    defineComponent({
      inheritAttrs: false,
      setup:
        (_, { attrs, slots }) =>
        () => {
          const columns = (attrs.columns as { dataIndex: string }[] | undefined) ?? [];
          const data = (attrs.dataSource as SheetCandidate[] | undefined) ?? [];
          return h('table', attrs, [
            ...columns.flatMap((column) => slots.headerCell?.({ column }) ?? []),
            ...data.map((record) =>
              h('line', { key: record.key }, columns.flatMap((column) => slots.bodyCell?.({ column, record }) ?? []))
            ),
          ]);
        },
    })
  );
  app.mount(root);
  dispose = () => app.unmount();
  const find = (type: string, where: TestNode = root) => all(where).find((n) => n.type === type)!;
  const modal = () => find('modal');
  const table = () => find('table', modal()).props;
  const button = (label: string) => all(root).find((n) => n.type === 'button' && content(n).trim().startsWith(label));
  return { root, modal, table, button, candidates: () => table().dataSource as SheetCandidate[] };
}

describe('配比尺码带入对 PLAIN 字段权限的真实兼容', () => {
  it('productItemSize.name 属 PLAIN 恒不可见时，按款号生成尺码组按钮仍可见且弹窗 productSize 来源列正常启用', async () => {
    // 显式验证 PLAIN 模拟生效：即便其它权限全开，productItemSize.name 的 canViewField 仍为 false
    const m = mount('ratioPlans', []);
    expect(mock.hidden.has('productItemSize.name')).toBe(false);
    const btn = m.button('按款号生成尺码组');
    expect(btn, '未找到按款号生成尺码组按钮（旧 PLAIN 死门禁会隐藏它）').toBeTruthy();
    mock.detail.mockResolvedValue({ data: { id: item, disabledFlag: false, sizes: [
      { id: '11', sizeId: '9027199254740998', name: 'M', disabledFlag: false },
      { id: '12', name: 'L', disabledFlag: false },
    ] } });
    await click(m.root, '按款号生成尺码组');
    expect(m.candidates().some(entry => entry.kind === '新增' && entry.sizeId === '9027199254740998')).toBe(true);
    const sizeHook = mock.refCalls.filter(call => call.slot === 'planSize').at(-1)!;
    expect(sizeHook).toBeTruthy();
    expect(sizeHook.source).toBe('productSize');
    expect(sizeHook.enabled()).toBe(true);
    const cols = m.table().columns as { dataIndex: string }[];
    expect(cols.some(c => c.dataIndex === 'ref.planSize')).toBe(true);
    const linked = m.candidates().find(entry => entry.sizeId)!;
    const manual = m.candidates().find(entry => entry.kind === '新增' && !entry.sizeId)!;
    expect(sizeHook.id(linked)).toBe('9027199254740998');
    expect(sizeHook.id(manual)).toBeUndefined();
  });
});
