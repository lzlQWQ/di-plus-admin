import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { Line } from '/@/api/business/order/order-api';
import Review from '../line-price-review.vue';
import { previewLine, readPrices, reviewLine, type ArchivePrice, type LineAccess, type LineReview, type ReviewRow } from '../line-price-review';

vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ permissionsReady: false }) }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) } }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));

const full: LineAccess = { view: () => true, write: () => true, locked: () => false, adjust: true };
const original: Line = { itemId: '973776184814389839', itemName: '棉布', quantity: '2', price: '1.00000001', unitRate: '3' };
function row(index = 1, input: Line = {}, access: Partial<LineAccess> = {}) {
  return reviewLine('line-' + index, index, { ...original, ...input }, { ...full, ...access });
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  unmount = undefined;
});

function mount(options: Partial<LineReview> = {}) {
  const root = node('root');
  const confirm = vi.fn(), cancel = vi.fn();
  const source: LineReview = {
    mode: 'rate', kind: 'fabricRequisition', total: 23, rows: [row()], fromSelection: false,
    view: () => true, active: () => true, unchanged: () => true, checkOrder: vi.fn(async () => true),
    load: vi.fn(async (id: string) => ({ id, version: 2, purchasePrice: '30' })),
    ...options,
  };
  const app = renderer.createApp(Review, { source, onConfirm: confirm, onCancel: cancel });
  for (const name of ['a-button', 'a-space', 'a-modal', 'a-pagination', 'a-tag', 'a-alert', 'a-radio-group', 'a-radio-button', 'a-spin'])
    app.component(name, container(name));
  app.component('a-table', defineComponent({
    setup: (_, { attrs, slots }) => () => {
      const columns = attrs.columns as { dataIndex: string }[];
      return h('table', attrs, [
        ...columns.flatMap((column) => slots.headerCell?.({ column }) ?? []),
        ...(attrs.dataSource as ReviewRow[]).map((record) =>
          h('tr', columns.map((column) => h('td', slots.bodyCell?.({ column, record }))))
        ),
      ]);
    },
  }));
  app.mount(root);
  unmount = () => app.unmount();
  const find = (type: string, field?: string) => all(root).find((item) => item.type === type && (!field || item.props.field === field))!.props;
  const selection = () => find('table')['row-selection'];
  const choose = async (...keys: string[]) => {
    selection().onChange(keys);
    await settle();
  };
  const allowOverwrite = async () => {
    find('a-radio-group').onChange({ target: { value: true } });
    await settle();
  };
  const submit = () => all(root).find((item) => item.type === 'a-button' && item.props.type === 'primary')!.props;
  return { root, source, confirm, cancel, find, selection, choose, allowOverwrite, submit };
}

describe('供应商数量与单价换算', () => {
  it('按归一化换算率保留 8 位，已有数量和价格一并保护，零价是已填值', () => {
    const line = row(1, { supplierPrice: '0' });
    expect(previewLine(line, 'rate', false)).toMatchObject({
      newQty: '0.66666667', newPrice: '3.00000003', status: '需允许覆盖', patch: undefined,
    });
    expect(previewLine(line, 'rate', true).patch?.values).toEqual({ supplierQty: '0.66666667', supplierPrice: '3.00000003' });
    expect(previewLine(row(2, { price: '0', supplierPrice: '0.000' }), 'rate', false).patch?.values).toEqual({ supplierQty: '0.66666667' });
    expect(previewLine(row(3, { supplierQty: '0.66666667', price: '0' }), 'rate', false).patch?.values).toEqual({ supplierPrice: '0' });
    expect(line.supplierPrice).toBe('0');
  });

  it('换算时检查来源、字段修改权和调价权，不因单价不可改而只改数量', () => {
    for (const access of [
      { write: (key: string) => key !== 'supplierPrice' },
      { locked: (_: Line, key: string) => key === 'supplierQty' },
      { adjust: false },
    ]) {
      expect(previewLine(row(1, { supplierPrice: '5' }, access), 'rate', true).patch).toBeUndefined();
    }
    const privateRow = row(2, { supplierPrice: '8' }, { view: (field) => field !== 'price' });
    expect(privateRow.price).toBeUndefined();
    expect(previewLine(privateRow, 'rate', true).patch).toBeUndefined();
    expect(previewLine(row(3, { price: undefined }), 'rate', true).patch?.values).toEqual({ supplierQty: '0.66666667' });
  });

  it('跳过零或缺失换算率、无效数值、数量和单价越界，不截断长整数', () => {
    for (const input of [
      { unitRate: undefined }, { unitRate: '0' }, { unitRate: 'NaN' }, { quantity: '0' }, { quantity: '-1' },
      { price: '1000000000000' }, { price: '999999999999' }, { quantity: '0.00000001' },
      { quantity: '900000000000', unitRate: '0.5' }, { price: '0.00000001', unitRate: '0.1' },
    ]) expect(previewLine(row(1, input), 'rate', true).patch).toBeUndefined();
  });

  it('供应商数量可用原值筛选，按换算值精确排序，排序后仍按原单行标识写回', async () => {
    const rows = [
      row(1, { quantity: '999999999999.10000002', unitRate: '1', supplierQty: '25' }),
      row(2, { quantity: '999999999999.10000001', unitRate: '1', supplierQty: '25' }),
      row(3, { quantity: '1', unitRate: '1', supplierQty: '3' }),
    ];
    const { root, find, allowOverwrite, confirm } = mount({ rows });
    await settle();
    await allowOverwrite();
    find('header', 'newQty').onFilter('25');
    await settle();
    find('header', 'newQty').onSort();
    await settle();
    expect(find('table').dataSource.map((record: ReviewRow) => record.position)).toEqual([2, 1]);
    await click(root, '全选可改行（2）');
    await click(root, '换算所选（2）');
    expect(confirm.mock.lastCall?.[0]).toEqual([
      { key: 'line-2', values: { supplierQty: '999999999999.10000001', supplierPrice: '1.00000001' } },
      { key: 'line-1', values: { supplierQty: '999999999999.10000002', supplierPrice: '1.00000001' } },
    ]);
  });

  it('初始无勾选，按原行筛选排序并跨页勾选，过滤掉的行不会随确认写入', async () => {
    const rows = Array.from({ length: 13 }, (_, i) => row(i + 1, { itemName: i === 12 ? '衬料' : '棉布' }));
    const { root, find, choose, selection, submit, confirm } = mount({ rows });
    await settle();
    expect(submit().disabled).toBe(true);
    await choose('line-1', 'nonexistent');
    find('a-pagination').onChange(2, 10);
    await settle();
    expect(selection().selectedRowKeys).toEqual(['line-1']);
    await choose('line-1', 'line-13');
    expect(selection().selectedRowKeys).toHaveLength(2);
    find('header', 'item').onFilter('衬料');
    await settle();
    expect(submit().disabled).toBe(true);
    await click(root, '全选可改行（1）');
    expect(selection().selectedRowKeys).toEqual(['line-13']);
    await click(root, '换算所选（1）');
    expect(confirm).toHaveBeenCalledWith([{ key: 'line-13', values: { supplierQty: '0.66666667', supplierPrice: '3.00000003' } }]);
    expect(rows[12].supplierQty).toBeUndefined();
  });

  it('原表勾选的手填值不会自动覆盖，切换覆盖模式必须重新勾选，取消不写入', async () => {
    const { root, submit, selection, allowOverwrite, choose, confirm, cancel } = mount({
      rows: [row(1), row(2, { supplierQty: '2' })], fromSelection: true, kind: 'accessoryPurchase',
    });
    await settle();
    expect(selection().selectedRowKeys).toEqual(['line-1']);
    expect(content(root)).toContain('需允许覆盖');
    await allowOverwrite();
    expect(submit().disabled).toBe(true);
    await choose('line-2');
    await click(root, '取消');
    expect(cancel).toHaveBeenCalledOnce();
    expect(confirm).not.toHaveBeenCalled();
  });

  it('确认期间草稿、权限或单据版本改变时，阻止全部写入和重复点击', async () => {
    const check = deferred<boolean>();
    let current = true;
    const checkOrder = vi.fn(() => check.promise);
    const { submit, choose, confirm, find } = mount({ checkOrder, unchanged: () => current });
    await choose('line-1');
    const applying = submit().onClick();
    await submit().onClick();
    expect(checkOrder).toHaveBeenCalledOnce();
    current = false;
    check.resolve(true);
    await applying;
    await settle();
    expect(confirm).not.toHaveBeenCalled();
    expect(find('a-alert').message).toContain('单据版本或权限已变化');
  });
});

describe('物料档案单价更新', () => {
  it('只读允许更新的档案，去重、区分大主键，未填价不清空原值，确认只复核所选行', async () => {
    const next = '973776184814389840';
    const rows = [
      row(1), row(2), row(3, { itemId: next }), row(4, { itemId: '4' }, { locked: () => true }),
      row(5, { itemId: '5' }, { adjust: false }), row(6, { itemId: '6' }, { write: () => false }),
    ];
    const load = vi.fn(async (id: string) => ({ id, version: 3, purchasePrice: id === next ? null : '0.00000000' }));
    const { root, choose, allowOverwrite, confirm } = mount({ rows, load, mode: 'price', kind: 'fabricPurchase' });
    await settle();
    expect(load.mock.calls).toEqual([[original.itemId], [next]]);
    expect(content(root)).toContain('档案未填采购价');
    await allowOverwrite();
    await choose('line-1', 'line-3', 'line-4', 'line-5', 'line-6');
    await click(root, '更新所选单价（1）');
    expect(load.mock.calls).toEqual([[original.itemId], [next], [original.itemId]]);
    expect(confirm).toHaveBeenCalledWith([{ key: 'line-1', values: { price: '0' } }]);
  });

  it.each([{ version: 3, purchasePrice: '7' }, { version: 2, purchasePrice: '8' }])('档案版本或价格变化后必须重新核对 $version / $purchasePrice', async (latest) => {
    const load = vi.fn(async (id: string) => ({ id, ...latest }))
      .mockResolvedValueOnce({ id: original.itemId!, version: 2, purchasePrice: '7' });
    const { root, choose, allowOverwrite, confirm, find, submit } = mount({ mode: 'price', kind: 'accessoryRequisition', load });
    await settle();
    await allowOverwrite();
    await choose('line-1');
    await click(root, '更新所选单价（1）');
    expect(confirm).not.toHaveBeenCalled();
    expect(find('a-alert').message).toContain('档案版本或单价已变化');
    await click(root, '重新预览');
    expect(submit().disabled).toBe(true);
  });

  it('读档失败时标记不可选，取消后不会继续请求或写入', async () => {
    const pending = deferred<ArchivePrice>();
    const load = vi.fn(() => pending.promise);
    const rows = Array.from({ length: 10 }, (_, i) => row(i, { itemId: 'm-' + i }));
    const { root, confirm } = mount({ mode: 'price', rows, load });
    await settle();
    expect(content(root)).toContain('正在读取');
    expect(load).toHaveBeenCalledTimes(4);
    await click(root, '取消');
    pending.resolve({ id: 'm-0', version: 2, purchasePrice: '1' });
    await settle();
    expect(load).toHaveBeenCalledTimes(4);
    expect(confirm).not.toHaveBeenCalled();
    const result = await readPrices(rows, async () => { throw new Error('unavailable'); }, () => true, vi.fn());
    expect(result.failed).toBe(10);
    expect(result.prices.size).toBe(0);
  });
});
