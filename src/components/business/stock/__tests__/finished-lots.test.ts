import { TableOperator } from '/@/test-utils/reference-layout';
import { defineComponent, h } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { PAGE_SIZE } from '/@/constants/common-const';
import { finishedLotApi } from '/@/api/business/stock/finished-lot-api';
import { allowed } from '/@/api/business/stock/stock-api';
import { canCreateStock } from '/@/components/business/stock/document-permissions';
import FinishedLots from '../components/finished-lots.vue';

const access = vi.hoisted(() => ({ denied: new Set<string>(), sources: new Set<string>(), current: true, get: vi.fn(), put: vi.fn(), post: vi.fn(), error: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: access.get, putRequest: access.put, postRequest: access.post }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => access.current }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: access.error } }));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: { value: {} } }) }, message: {}, Modal: {} }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup: (_, { slots, attrs }) => () => h('panel', {}, [...(slots.default?.() ?? []), ...(slots.footer?.({ close: attrs.onClose }) ?? [])]),
  }),
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    dynamicResources: access.sources,
    hasPermission: (key: string) => !access.denied.has(key),
    canViewField: (resource: string, key: string) => !access.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !access.denied.has(resource + '.' + key),
  }),
}));

describe('成品批次管理', () => {
  const lots = [
    { id: '901234567891234567', batch: 'A-1', revision: '1', eventMark: '2' },
    { id: '2', batch: 'A-2', revision: '0', eventMark: '8' },
  ];
  beforeEach(() => access.denied.clear());
  it('SKC 下钻保持条件和长整型分组键，来源追溯使用原批次', () => {
    const query = { pageNum: 1, pageSize: 20, keyword: '蓝', warehouseId: '10' };
    finishedLotApi.skc(query);
    finishedLotApi.lots({ ...query, groupKey: lots[0].id });
    finishedLotApi.trace(lots[0].id);
    expect(access.get).toHaveBeenCalledWith('/admin/stock/finished/skc', query);
    expect(access.get).toHaveBeenCalledWith('/admin/stock/finished/skc/lots', { ...query, groupKey: lots[0].id });
    expect(access.get).toHaveBeenCalledWith('/admin/stock/finished/trace', { lotId: lots[0].id });
  });
  it('多列窗口筛选按 Spring 下标展开，保留同名台账列、降序值和原始关键字', () => {
    const ledger = { pageNum: 2, pageSize: 20, headerFilters: [{ field: 'itemCode', value: 'DEMO' }], headerSort: { field: 'batch', asc: true } };
    const view = { headerFilters: [{ field: 'itemCode', value: '零+号&1' }, { field: 'balance', value: '0' }], headerSort: { field: 'balance', asc: false } };
    finishedLotApi.skc(ledger, view);
    expect(access.get).toHaveBeenCalledWith('/admin/stock/finished/skc', {
      ...ledger, 'viewFilters[0].field': 'itemCode', 'viewFilters[0].value': '零+号&1',
      'viewFilters[1].field': 'balance', 'viewFilters[1].value': '0', 'viewSort.field': 'balance', 'viewSort.asc': false,
    });
    expect(Object.keys(ledger)).not.toContain('viewSort.field');
  });
  it('保留改批及合并确认版本，不提交数量或过账标识', () => {
    finishedLotApi.snapshots(lots.map((lot) => lot.id));
    finishedLotApi.rebatch(lots, 'A-3');
    finishedLotApi.merge(lots, lots[0].id);
    expect(access.get).toHaveBeenCalledWith('/admin/stock/finished/snapshots', { ids: lots[0].id + ',2' });
    expect(access.put).toHaveBeenCalledWith('/admin/stock/finished/batches', { lots, newBatch: 'A-3' });
    expect(access.post).toHaveBeenCalledWith('/admin/stock/finished/merges', { lots, targetId: lots[0].id });
  });
  it('合并单只能作废，审批与过账按调整单独立授权', () => {
    const row = { id: '1', status: 'DRAFT', version: 1, manualEditLocked: true };
    expect(allowed('adjust', row, 'delete')).toBe(false);
    expect(allowed('adjust', row, 'approve')).toBe(true);
    expect(allowed('adjust', row, 'void')).toBe(true);
    expect(canCreateStock('adjust')).toBe(true);
    access.denied.add('stockAdjustCreate.quantity');
    access.denied.add('stock:adjust:post');
    expect(canCreateStock('adjust')).toBe(false);
    expect(allowed('adjust', { ...row, status: 'APPROVED' }, 'post')).toBe(false);
  });
});

describe('成品台账款色和批次弹层', () => {
  const ledger = {
    pageNum: 3, pageSize: 50, warehouseId: '10', keyword: '春季', noteSort: 'ext_101', noteAsc: false,
    headerFilters: [{ field: 'batch', value: 'B-' }],
  };
  const row = { id: '9007199254740993', itemCode: '春季-01', balance: '19', color: '天蓝', warehouseName: '一号仓' };
  const result = (total = 43) => ({ data: { list: [row], total } });
  let close: () => void;
  beforeEach(() => {
    access.denied.clear();
    access.sources.clear();
    access.current = true;
    access.get.mockReset().mockResolvedValue(result());
  });
  afterEach(() => close?.());

  function mount() {
    const root = node('root');
    const app = renderer.createApp(FinishedLots, { rows: [row], query: () => ledger });
    for (const tag of ['button', 'space', 'alert', 'empty', 'pagination', 'spin', 'form', 'form-item', 'radio-group', 'input', 'radio'])
      app.component('a-' + tag, container(tag));
    // 仅替换依赖 DOM 的表格外壳，实际 RecordTable 产生表头事件及表体数据。
    app.component('a-table', defineComponent({
      setup: (_, { attrs, slots }) => () => {
        const columns = attrs.columns as { dataIndex: string }[];
        return h('table', attrs, [
          ...columns.map((column) => slots.headerCell?.({ column })),
          ...(attrs.dataSource as Record<string, unknown>[]).flatMap((record) =>
            columns.map((column) => slots.bodyCell?.({ column, record, text: record[column.dataIndex] }))),
        ]);
      },
    }));
    app.mount(root);
    close = () => app.unmount();
    const find = (type: string) => all(root).filter((item) => item.type === type);
    const head = (field: string) => find('header').find((item) => item.props.field === field)!.props;
    const footer = () => find('pagination')[0].props;
    const drill = async () => {
      find('a')[0].props.onClick({ stopPropagation: vi.fn() });
      await settle();
    };
    return { root, find, head, footer, drill };
  }
  function params() {
    return access.get.mock.calls.at(-1)![1];
  }

  it('跨页筛选回到第一页，排序、明细和返回分别保留本层条件及台账备注', async () => {
    const { root, head, footer, drill, find } = mount();
    await click(root, 'SKC 看板');
    expect(params()).toMatchObject({ ...ledger, pageNum: 1, pageSize: PAGE_SIZE });
    footer().onChange(2, PAGE_SIZE);
    await settle();
    expect(params().pageNum).toBe(2);
    head('itemCode').onFilter('春季');
    await settle();
    expect(params()).toMatchObject({ pageNum: 1, 'viewFilters[0].field': 'itemCode', 'viewFilters[0].value': '春季' });
    head('balance').onSort();
    await settle();
    head('balance').onSort();
    await settle();
    expect(params()).toMatchObject({ 'viewSort.field': 'balance', 'viewSort.asc': false });
    footer().onChange(2, PAGE_SIZE);
    await settle();
    expect(footer().total).toBe(43);
    await drill();
    expect(access.get).toHaveBeenLastCalledWith('/admin/stock/finished/skc/lots', {
      ...ledger, pageNum: 1, pageSize: PAGE_SIZE, groupKey: row.id,
    });
    head('batch').onFilter('B-9');
    await settle();
    expect(params()).toMatchObject({ headerFilters: ledger.headerFilters, 'viewFilters[0].field': 'batch', 'viewFilters[0].value': 'B-9' });
    footer().onChange(1, 20);
    await settle();
    expect(params()).toMatchObject({ pageNum: 1, pageSize: 20, 'viewFilters[0].value': 'B-9' });
    await click(root, '返回款色');
    expect(footer().current).toBe(2);
    expect(params()).toMatchObject({ pageNum: 2, pageSize: PAGE_SIZE, 'viewSort.asc': false, 'viewFilters[0].value': '春季' });
    expect(head('balance').ascending).toBe(false);
    await click(root, '清空表头条件');
    expect(params()).toEqual({ ...ledger, pageNum: 1, pageSize: PAGE_SIZE, groupKey: undefined });
    await drill();
    expect(find('table')).toHaveLength(1);
    expect(params()['viewFilters[0].field']).toBeUndefined();
  });

  it('明细请求晚于返回也不能覆盖款色，页数缩减时回到最后有效页', async () => {
    const { root, footer, drill } = mount();
    await click(root, 'SKC 看板');
    footer().onChange(3, PAGE_SIZE);
    await settle();
    let finish!: (data: ReturnType<typeof result>) => void;
    access.get.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    await drill();
    access.get.mockResolvedValue(result(1));
    await click(root, '返回款色');
    expect(footer().current).toBe(1);
    finish(result(999));
    await settle();
    expect(footer().total).toBe(1);
    expect(params().groupKey).toBeUndefined();
  });

  it('列被隐藏后不会带入旧筛选，读取失败可清除本层条件重试', async () => {
    const { root, head, find, footer } = mount();
    await click(root, 'SKC 看板');
    head('itemCode').onFilter('春季');
    await settle();
    const op = find('operator')[0].props;
    const columns = op.modelValue;
    op['onUpdate:modelValue']([]);
    await settle();
    expect(params()['viewFilters[0].field']).toBeUndefined();
    op['onUpdate:modelValue'](columns);
    await settle();
    access.get.mockRejectedValueOnce(new Error('读取失败'));
    head('balance').onSort();
    await settle();
    expect(find('table')).toHaveLength(0);
    expect(access.error).toHaveBeenCalledOnce();
    await click(root, '清空表头条件');
    expect(footer().total).toBe(43);
    expect(params()['viewSort.field']).toBeUndefined();
    expect(ledger.headerFilters[0].value).toBe('B-');
  });

  it('隐藏无查看权的相关列，不能借看板查询库位和尺码', async () => {
    access.denied.add('basic:location:query');
    access.denied.add('productItem.sizes');
    const { root, drill, find } = mount();
    await click(root, 'SKC 看板');
    await drill();
    const fields = find('header').map((header) => header.props.field);
    expect(fields).toContain('batch');
    expect(fields).not.toContain('size');
    expect(fields).not.toContain('binName');
  });

  it('关闭并重开后不保留旧表头或目标，迟到错误不遮挡新查询', async () => {
    const { root, head, find } = mount();
    await click(root, 'SKC 看板');
    let reject!: (error: Error) => void;
    access.get.mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
    head('itemCode').onFilter('上一款');
    await settle();
    await click(root, '关闭');
    await click(root, 'SKC 看板');
    reject(new Error('已关闭的请求失败'));
    await settle();
    expect(access.error).not.toHaveBeenCalled();
    expect(params()['viewFilters[0].value']).toBeUndefined();
    expect(find('table')[0].props.dataSource).toEqual([row]);
  });

  it('无款色操作权时保留原台账动作且不请求看板', () => {
    access.denied.add('stock:finished:skc');
    const { root } = mount();
    expect(content(root)).not.toContain('SKC 看板');
    expect(content(root)).toContain('占用与追溯');
    expect(access.get).not.toHaveBeenCalled();
  });

  it('追溯仍按全量本地筛选，使用可见状态文案，不重复请求', async () => {
    const { root, head, find } = mount();
    access.get.mockResolvedValueOnce({ data: [{ id: '91', sourceStatus: 'POSTED' }, { id: '92', sourceStatus: 'DRAFT' }] });
    await click(root, '占用与追溯');
    head('sourceStatus').onFilter('已过账');
    await settle();
    expect(find('table')[0].props.dataSource.map((r: { id: string }) => r.id)).toEqual(['91']);
    expect(access.get).toHaveBeenCalledTimes(1);
    expect(content(root)).toContain('已过账');
    expect(content(root)).not.toContain('草稿');
  });

  it('沿用款色和批次授权档案列，拒绝错误类别和缺权字段，不以分组键或规格键请求原档', async () => {
    access.sources.add('productItem');
    access.denied.add('productItem.ext_8');
    const extensionColumns = ['productItem_ext_7', 'productItem_ext_8', 'materialItem_ext_7'].map(key =>
      ({ key, title: '来源', searchable: true, numeric: false }));
    const extensions = { productItem_ext_7: '可见的成品资料', productItem_ext_8: '隐藏列', materialItem_ext_7: '错误类别' };
    access.get.mockResolvedValue({ data: { list: [{ ...row, extensions, skuId: '81' }], total: 1, extensionColumns } });
    const { root, drill, find } = mount();
    await click(root, 'SKC 看板');
    expect(content(root)).toContain('可见的成品资料');
    expect(content(root)).not.toContain('隐藏列');
    expect(content(root)).not.toContain('错误类别');
    await drill();
    expect(content(root)).toContain('可见的成品资料');
    expect(find('header').find(h => h.props.field === 'productItem_ext_7')?.props.resizeOnly).toBe(true);
    expect(access.get).toHaveBeenCalledTimes(2);
  });

  it('追溯按来源模块与单据主键分离同号记录，不读改批流水、缺少原单键或无单号的记录', async () => {
    access.sources.add('stockAdjust');
    access.sources.add('stockSale');
    const assigned = { sourceNumber: '测试', sourceKind: '库存调整', referenceModule: 'stockAdjust', documentId: '800' };
    access.get.mockResolvedValueOnce({ data: [
      { ...assigned, id: '70' },
      { ...assigned, id: '71', sourceKind: '销售出库', referenceModule: 'stockSale' },
      { ...assigned, id: '72', sourceNumber: undefined, documentId: '801' },
      { ...assigned, id: '73', documentId: undefined },
      { id: '74', sourceKind: '改批', oldBatch: '原批号' },
    ] });
    access.get.mockImplementation(async (url: string) => ({
      data: { columns: [{ code: 'ext_9', label: '标记' }], rows: [{ id: '800', values: { ext_9: url.split('/')[3] + '来源值' } }] },
    }));
    const { root } = mount();
    await click(root, '占用与追溯');
    await settle();
    expect(access.get).toHaveBeenCalledTimes(3);
    for (const source of ['stockAdjust', 'stockSale']) {
      expect(access.get).toHaveBeenCalledWith('/admin/pageFields/' + source + '/references', { ids: '800', view: 'list' });
      expect(content(root).split(source + '来源值')).toHaveLength(2);
    }
    expect(content(root)).toContain('原批号');
  });
});
