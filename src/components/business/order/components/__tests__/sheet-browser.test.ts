import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import { PAGE_SIZE } from '/@/constants/common-const';
import type { Order, SheetRow } from '/@/api/business/order/order-api';
import type { PickSheet, SheetCandidate } from '/@/components/business/order/components/production-sheets';
import ProductionSheets from '/@/components/business/order/components/production-sheets.vue';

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
}));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: mock.current }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (code: string) => !mock.deny.has(code),
    canViewField: (resource: string, field: string) => !mock.hidden.has(resource + '.' + field),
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
const child = '9007199254740998';
const bom = { itemId: item, materialId: '9007199254740995', materialName: '斜纹棉布', accessoryFlag: false, quantity: '1.23', usageName: '衣身' };
const plan = { itemId: item, planName: '款号尺码组', po: 'A1', color: '咖啡', sizeName: 'M', ratio: '9' };
const order: Order = {
  id: '22',
  version: 4,
  orderNo: 'MY',
  sizeUnit: 'cm',
  lines: [
    { itemId: item, itemCode: 'KH10', color: '咖啡', po: 'A1', sizeName: 'M' },
    { itemId: item, itemCode: 'KH10', color: '藏蓝', po: 'A2', sizeName: 'M' },
  ],
};
const sizeSource = (names = ['S', 'M', 'L']) => ({
  data: { id: item, disabledFlag: false, sizes: [...names.map((name) => ({ name, disabledFlag: false })), { name: '停用', disabledFlag: true }] },
});
let dispose: () => void;
afterEach(() => dispose?.());
beforeEach(() => {
  vi.clearAllMocks();
  mock.current.mockReturnValue(true);
  mock.deny.clear();
  mock.hidden.clear();
  mock.readOnly.clear();
  mock.detail.mockResolvedValue(sizeSource());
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
  const updated = vi.fn((next: SheetRow[]) => {
      state.rows = next;
    }),
    saved = vi.fn();
  const app = renderer.createApp({ setup: () => () => h(ProductionSheets, { ...state, onChange: updated, onSavedAction: saved }) });
  for (const tag of [
    'space',
    'button',
    'modal',
    'select',
    'space-compact',
    'input',
    'alert',
    'checkbox',
    'date-picker',
    'input-number',
    'auto-complete',
    'spin',
    'pagination',
    'tag',
    'list',
    'list-item',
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
          const columns = attrs.columns as { dataIndex: string }[];
          return h('table', attrs, [
            ...columns.flatMap((column) => slots.headerCell?.({ column }) ?? []),
            ...(columns.some((c) => c.dataIndex === 'kind')
              ? (attrs.dataSource as SheetCandidate[]).map((record) =>
                  h(
                    'line',
                    { key: record.key },
                    columns.flatMap((column) => slots.bodyCell?.({ column, record }) ?? [])
                  )
                )
              : (attrs.dataSource as SheetRow[]).map((record) => h('idx', slots.bodyCell?.({ column: { dataIndex: 'idx' }, record })))),
          ]);
        },
    })
  );
  app.mount(root);
  dispose = () => app.unmount();
  const find = (type: string, where: TestNode = root) => all(where).find((n) => n.type === type)!;
  const modal = () => find('modal');
  const table = () => find('table', modal()).props;
  const candidates = () => table().dataSource as SheetCandidate[];
  const select = async (...indexes: number[]) => {
    const keys = indexes.map((i) => candidates()[i].key);
    table()['row-selection'].onChange(keys);
    await settle();
  };
  const button = (label: string) => all(root).find((n) => n.type === 'button' && content(n).trim().startsWith(label))!;
  const confirm = async () => {
    const target = button('带入所选') || button('整版带入');
    expect(target.props.disabled).toBe(false);
    await target.props.onClick();
    await settle();
  };
  const search = async (value: string) => {
    const form = find('form', modal());
    find('input', form).props['onUpdate:value'](value);
    form.props.onSubmit({ preventDefault() {}, stopPropagation() {} });
    await settle();
  };
  const field = (needle: string) => all(root).find((n) => n.props.placeholder?.includes(needle))!.props;
  const header = (name: string) => all(modal()).find((n) => n.type === 'header-cell' && n.props.field === name)!.props;
  return { root, state, updated, saved, modal, table, candidates, button, find, field, header, select, search, confirm };
}

describe('生产订单浏览后按选中候选带入草稿', () => {
  it('没有款号阶段查询权时保留原配比，不能按现款生成尺码组', async () => {
    mock.deny.add('product:item:queryFormalItem');
    mock.deny.add('product:item:queryDesignItem');
    const m = mount('ratioPlans', [plan]);
    const source = m.button('按款号生成尺码组');
    expect(!source || source.props.disabled).toBe(true);
    expect(mock.detail).not.toHaveBeenCalled();
    expect(m.updated).not.toHaveBeenCalled();
  });
  it('只查设计款时拒绝用意外返回的正式款尺码创建新配比', async () => {
    mock.deny.add('product:item:queryFormalItem');
    const m = mount('ratioPlans', [plan]);
    const row = { ...sizeSource().data, designFlag: false };
    mock.detail.mockResolvedValueOnce({ data: row });
    await click(m.root, '按款号生成尺码组');
    expect(mock.detail).toHaveBeenCalledWith(item);
    expect(m.updated).not.toHaveBeenCalled();
    expect(m.button('带入所选')?.props.disabled ?? true).toBe(true);
  });
  it('真实尺码键只供新候选浏览，已有配比与无来源款码不按名称补键', async () => {
    mock.detail.mockResolvedValueOnce({ data: { id: item, disabledFlag: false, sizes: [
      { id: '11', sizeId: '9027199254740998', name: 'M', disabledFlag: false },
      { id: '12', name: 'L', disabledFlag: false },
    ] } });
    const m = mount('ratioPlans', [plan]);
    await click(m.root, '按款号生成尺码组');
    expect(m.candidates().map(entry => [entry.kind, entry.sizeId])).toEqual([
      ['已有', undefined], ['新增', undefined], ['新增', '9027199254740998'], ['新增', undefined],
    ]);
    expect(m.candidates().every(entry => !('sizeId' in entry.row))).toBe(true);
    await m.select(2);
    await m.confirm();
    expect(m.updated).toHaveBeenCalledExactlyOnceWith([plan, { ...plan, po: 'A2', color: '藏蓝', ratio: '1' }]);
  });
  it('已有款码可核对但不能重加，默认空选，取消不触发变更，按查询结果选中 PO 和尺码', async () => {
    const m = mount('ratioPlans', [plan]);
    await click(m.root, '按款号生成尺码组');
    expect(mock.detail).toHaveBeenCalledWith(item);
    expect(m.candidates()).toHaveLength(6);
    expect(m.button('带入所选').props.disabled).toBe(true);
    expect(m.table()['row-selection'].getCheckboxProps(m.candidates()[1]).disabled).toBe(true);
    expect(content(m.modal())).toContain('已有');
    expect(content(m.modal())).not.toContain('停用');
    await m.select(0, 2);
    await click(m.root, '取消');
    expect(m.updated).not.toHaveBeenCalled();
    expect(m.saved).not.toHaveBeenCalled();
    await click(m.root, '按款号生成尺码组');
    expect(m.table()['row-selection'].selectedRowKeys).toEqual([]);
    await m.search('a2');
    expect(m.candidates().map((item) => item.row.sizeName)).toEqual(['S', 'M', 'L']);
    await m.select(0, 2);
    await m.confirm();
    expect(m.updated).toHaveBeenCalledExactlyOnceWith([
      plan,
      { ...plan, po: 'A2', color: '藏蓝', sizeName: 'S', ratio: '1' },
      { ...plan, po: 'A2', color: '藏蓝', sizeName: 'L', ratio: '1' },
    ]);
    expect(m.saved).toHaveBeenCalledExactlyOnceWith('详情·配比方案·按款号生成尺码组');
  });

  it('表头排序改变浏览顺序，筛选清理不可见项，提交仍按原始 PO 和尺码顺序', async () => {
    const m = mount('ratioPlans');
    await click(m.root, '按款号生成尺码组');
    await m.select(0, 1, 3, 4, 5);
    m.header('po').onFilter('A2');
    await settle();
    expect(m.table()['row-selection'].selectedRowKeys).toHaveLength(3);
    m.header('sizeName').onSort();
    await settle();
    expect(m.candidates().map((entry) => entry.row.sizeName)).toEqual(['L', 'M', 'S']);
    await m.select(0, 2);
    await m.confirm();
    expect(m.updated.mock.calls[0][0].map((r: SheetRow) => r.po + '/' + r.sizeName)).toEqual(['A2/S', 'A2/L']);
  });

  it('双击或按回车只切换候选勾选，已有行不受影响，未经确认不写草稿', async () => {
    const m = mount('ratioPlans', [plan]);
    await click(m.root, '按款号生成尺码组');
    const handlers = (index: number) => m.table()['custom-row'](m.candidates()[index], index);
    handlers(1).onDblclick({});
    await settle();
    expect(m.table()['row-selection'].selectedRowKeys).toEqual([]);
    handlers(2).onDblclick({});
    await settle();
    expect(m.table()['row-selection'].selectedRowKeys).toEqual([m.candidates()[2].key]);
    handlers(2).onKeydown({ key: 'Enter', preventDefault() {} });
    await settle();
    expect(m.table()['row-selection'].selectedRowKeys).toEqual([]);
    expect(m.updated).not.toHaveBeenCalled();
  });

  it('允许明确全选所有命中页或只选部分，清空后禁止确认', async () => {
    mock.detail.mockResolvedValue(sizeSource(['M', ...Array.from({ length: PAGE_SIZE }, (_, i) => 'L' + i)]));
    const m = mount('ratioPlans');
    await click(m.root, '按款号生成尺码组');
    await click(m.root, '全选查询结果（' + (PAGE_SIZE + 1) * 2 + '）');
    expect(m.table()['row-selection'].selectedRowKeys).toHaveLength((PAGE_SIZE + 1) * 2);
    await click(m.root, '清空已选');
    expect(m.button('带入所选').props.disabled).toBe(true);
    await m.select(0);
    const key = m.candidates()[0].key;
    m.find('pagination', m.modal()).props.onChange(2, PAGE_SIZE);
    await settle();
    expect(m.table()['row-selection'].selectedRowKeys).toEqual([key]);
    m.table()['row-selection'].onChange([key, m.candidates()[1].key]);
    await settle();
    await m.confirm();
    expect(m.updated.mock.calls[0][0].map((r: SheetRow) => [r.po, r.sizeName])).toEqual([
      ['A1', 'M'],
      ['A2', 'M'],
    ]);
  });

  it('候选总数超出剩余容量仍允许少量带入，超限时保留现场', async () => {
    const existing = Array.from({ length: 999 }, (_, i) => ({ ...plan, po: 'PO' + i }));
    const m = mount('ratioPlans', existing);
    await click(m.root, '按款号生成尺码组');
    expect(m.button('全选查询').props.disabled).toBe(true);
    await m.select(0, 2);
    expect(m.button('带入所选').props.disabled).toBe(true);
    expect(content(m.modal())).toContain('最多还可新增 1 行');
    await m.select(0);
    await m.confirm();
    expect(m.updated.mock.calls[0][0]).toHaveLength(1000);
    expect(existing).toHaveLength(999);
  });

  it('加载中取消后重新打开，不使用旧响应，也不误关闭新窗口', async () => {
    let release!: (value: ReturnType<typeof sizeSource>) => void;
    mock.detail.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        })
    );
    const m = mount('ratioPlans');
    const pending = m.button('按款号生成尺码组').props.onClick();
    await settle();
    expect(content(m.modal())).toContain('正在读取');
    await click(m.root, '取消');
    await click(m.root, '按款号生成尺码组');
    release(sizeSource(['M', '过期']));
    await pending;
    await settle();
    expect(content(m.modal())).not.toContain('过期');
    expect(m.updated).not.toHaveBeenCalled();
  });

  it('大量明细只渲染当前页。带入后清除草稿筛选，定位第一条新增行并保留单内行号', async () => {
    const old = Array.from({ length: PAGE_SIZE + 1 }, (_, i) => ({ ...plan, po: 'OLD-' + i }));
    const m = mount('ratioPlans', old);
    expect(m.find('table').props.dataSource).toHaveLength(PAGE_SIZE);
    const filter = all(m.root).find((n) => n.type === 'header-cell' && n.props.field === 'po')!.props;
    filter.onFilter('OLD-0');
    await settle();
    expect(m.find('table').props.dataSource).toHaveLength(1);
    await click(m.root, '按款号生成尺码组');
    await m.select(0);
    await m.confirm();
    expect(m.find('pagination').props.current).toBe(2);
    expect(m.find('table').props.dataSource).toEqual([old[PAGE_SIZE], { ...plan, sizeName: 'S', ratio: '1' }]);
    expect(
      all(m.root)
        .filter((n) => n.type === 'idx')
        .map((n) => content(n))
    ).toEqual([String(PAGE_SIZE + 1), String(PAGE_SIZE + 2)]);
    expect(m.state.rows).toHaveLength(old.length + 1);
  });

  it('失败时关闭加载框，提示重试并允许重新选择', async () => {
    mock.detail.mockRejectedValueOnce(new Error('private debug data'));
    const m = mount('ratioPlans');
    await click(m.root, '按款号生成尺码组');
    expect(m.modal()).toBeUndefined();
    expect(mock.warning).toHaveBeenCalledExactlyOnceWith('资料加载失败，请重新选择');
    await click(m.root, '按款号生成尺码组');
    expect(m.candidates()).toHaveLength(6);
    expect(m.updated).not.toHaveBeenCalled();
  });

  it.each(['数据', '会话', '编辑权', '状态'])('%s 发生变化时旧选择不能写入', async (change) => {
    const m = mount('ratioPlans');
    await click(m.root, '按款号生成尺码组');
    await m.select(0);
    const commit = m.button('带入所选').props.onClick;
    if (change === '数据') m.state.order.lines![0].po = '已调整';
    if (change === '会话') mock.current.mockReturnValue(false);
    if (change === '编辑权') m.state.editable = false;
    if (change === '状态') m.state.busy = true;
    await settle();
    await commit();
    expect(m.updated).not.toHaveBeenCalled();
    expect(m.saved).not.toHaveBeenCalled();
  });

  it('分码尺寸只更新勾选的原行，保留未选手工行、备注、动态值和只读列', async () => {
    const a = { itemId: item, position: '袖口', sizeCode: 'M', value: '13.0' };
    const keep = { ...a, position: '腰围', value: '73' };
    const before = { ...a, id: '9066677775555000', remark: '手填', tolerance: '2', rowExtensions: { detail: ['A'] } };
    mock.readOnly.add('productionOrderMeasurement.tolerance');
    mock.fetch.mockResolvedValue({
      data: {
        measurements: [
          { ...a, value: '14.2', tolerance: '1', remark: '不覆盖' },
          { ...keep, value: '72' },
          { ...a, position: '胸围', value: '98' },
        ],
      },
    });
    const m = mount('measurements', [keep, before as unknown as SheetRow]);
    await click(m.root, '从款号带入');
    expect(content(m.modal())).toContain('13 →');
    expect(m.candidates().map((entry) => entry.kind)).toEqual(['更新', '更新', '新增']);
    await m.select(2, 0);
    expect(content(m.modal())).toContain('新增 1 行，更新 1 行，保留原表 1 行');
    await m.confirm();
    expect(m.updated.mock.calls[0][0]).toEqual([keep, { ...before, value: '14.2' }, { ...a, position: '胸围', value: '98' }]);
    expect(m.saved).toHaveBeenCalledExactlyOnceWith('详情·分码尺寸·从款号带入');
  });

  it('确认时重新核对具体列的修改权，撤权后不留下半批结果', async () => {
    const original = { itemId: item, position: '袖长', sizeCode: 'M', value: '42', id: '984' };
    mock.fetch.mockResolvedValue({
      data: {
        measurements: [
          { ...original, value: '46' },
          { itemId: item, position: '衣长', sizeCode: 'M', value: '61' },
        ],
      },
    });
    const m = mount('measurements', [original]);
    await click(m.root, '从款号带入');
    await m.select(0, 1);
    mock.readOnly.add('productionOrderMeasurement.value');
    await m.confirm();
    expect(m.modal()).toBeUndefined();
    expect(mock.warning).toHaveBeenCalledWith('资料或权限已变化，请重新操作');
    expect(m.updated).not.toHaveBeenCalled();
    expect(m.state.rows).toEqual([original]);
  });

  it('同款单存在不属于当前款号的 PO 时拦截整批，保障适用范围', async () => {
    mock.same.mockResolvedValue({
      data: {
        orderNo: 'SK1',
        productionBom: [
          { ...bom, po: 'A1' },
          { ...bom, po: 'B2' },
        ],
      },
    });
    const m = mount('productionBom');
    m.field('同款已审生产单号')['onUpdate:value']('SK1');
    await settle();
    await click(m.root, '从同款单带入');
    expect(m.modal()).toBeUndefined();
    expect(mock.warning).toHaveBeenCalledWith(expect.stringContaining('不存在的 PO'));
    expect(m.updated).not.toHaveBeenCalled();
  });

  it('同键来源的第二行应按整批匹配时的新增结果带入，不能覆盖第一行', async () => {
    const existing = { ...bom, id: '7000000000000003' };
    mock.fetch.mockResolvedValue({ data: { productionBom: [bom, { ...bom, quantity: '1.75' }] } });
    const m = mount('productionBom', [existing]);
    await click(m.root, '从款号带入');
    expect(m.candidates().map((entry) => entry.kind)).toEqual(['相同', '新增']);
    await m.select(1);
    await m.confirm();
    expect(m.updated.mock.calls[0][0]).toEqual([existing, expect.objectContaining({ quantity: '1.75' })]);
    expect(m.updated.mock.calls[0][0][1].id).toBeUndefined();
  });

  it('已审核类别不可再选，隐藏价格不能从浏览框或回填读取', async () => {
    mock.hidden.add('productionOrderBom.price');
    mock.fetch.mockResolvedValue({
      data: { productionBom: [bom, { ...bom, accessoryFlag: true, materialId: '1', price: '990099', materialName: '纽扣' }] },
    });
    const m = mount('productionBom', [], { productionReview: { fabric: true } });
    await click(m.root, '从款号带入');
    expect(m.candidates().map((entry) => entry.kind)).toEqual(['已审核', '新增']);
    expect(content(m.modal())).not.toContain('990099');
    expect(m.table().columns.map((col: { dataIndex: string }) => col.dataIndex)).not.toContain('price');
    await m.select(0, 1);
    await m.confirm();
    expect(m.updated.mock.calls[0][0]).toHaveLength(1);
    expect(m.updated.mock.calls[0][0][0]).toMatchObject({ materialId: '1' });
    expect(m.updated.mock.calls[0][0][0].price).toBeUndefined();
  });

  it('指定子款只对照本子款，不覆盖同一主件或其他子款', async () => {
    const parentRow = { ...bom, id: '1' };
    const sibling = { ...bom, id: '2', childItemId: '567' };
    const target = { ...bom, id: '3', childItemId: child, childItemCode: 'CC' };
    mock.fetch.mockResolvedValue({ data: { productionBom: [{ ...target, quantity: '3.51' }] } });
    const m = mount('productionBom', [parentRow, sibling, target], { suitChoices: [{ setItemId: item, childItemId: child, childItemCode: 'CC' }] });
    m.field('选择领料子款').onDropdownVisibleChange(true);
    await settle();
    m.field('选择领料子款')['onUpdate:value'](child);
    await settle();
    await click(m.root, '带入子款用料');
    expect(mock.fetch).toHaveBeenCalledWith(item, child);
    expect(content(m.modal())).toContain('每套件数');
    await m.select(0);
    await m.confirm();
    expect(m.updated.mock.calls[0][0]).toEqual([parentRow, sibling, { ...target, quantity: '3.51' }]);
  });

  it('同款单限定来源单号、尺寸单位和选择范围', async () => {
    const first = { itemId: item, position: '衣长', value: '60' };
    const next = { itemId: item, position: '袖长', value: '40' };
    mock.same.mockResolvedValueOnce({ data: { orderNo: 'A0', sizeUnit: 'mm', measurements: [first] } });
    mock.same.mockResolvedValueOnce({ data: { orderNo: 'A0', sizeUnit: 'cm', measurements: [first, next] } });
    const m = mount('measurements');
    m.field('同款已审生产单号')['onUpdate:value']('A0');
    await settle();
    await click(m.root, '从同款单带入');
    expect(mock.warning).toHaveBeenCalledWith(expect.stringContaining('不是厘米'));
    expect(m.modal()).toBeUndefined();
    await click(m.root, '从同款单带入');
    await m.select(1);
    await m.confirm();
    expect(m.updated).toHaveBeenCalledExactlyOnceWith([next]);
    expect(m.saved).toHaveBeenCalledExactlyOnceWith('详情·分码尺寸·从同款单带入');
  });

  it('审核版本须完整核对，筛选只供查看，清除后方能整版带入', async () => {
    mock.versions.mockResolvedValue({ data: [{ value: '33', label: '已审版本 A' }] });
    const first = { ...bom, accessoryFlag: 'false', sourceVersion: '8' };
    const next = { ...first, materialName: '纽扣', materialId: '5', accessoryFlag: 'true' };
    mock.approved.mockResolvedValue({ data: [first, next] });
    const m = mount('productionBom');
    await m.field('审核版本').onDropdownVisibleChange(true);
    await settle();
    m.field('审核版本')['onUpdate:value']('33');
    await settle();
    await click(m.root, '按版本带入');
    expect(m.table()['row-selection']).toBeUndefined();
    expect(m.candidates()).toHaveLength(2);
    await m.search('纽扣');
    expect(m.button('整版带入').props.disabled).toBe(true);
    await click(m.root, '重置');
    await m.confirm();
    expect(m.updated.mock.calls[0][0]).toEqual([
      expect.objectContaining({ materialId: bom.materialId, accessoryFlag: false, sourceVersion: 8 }),
      expect.objectContaining({ materialId: '5', accessoryFlag: true, sourceVersion: 8 }),
    ]);
  });
});
