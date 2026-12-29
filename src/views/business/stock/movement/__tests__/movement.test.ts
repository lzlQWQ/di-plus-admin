import { expect, it } from 'vitest';
import { movementColumns, movementStatus, sources } from '/@/api/business/stock/movement/movement-model';

it('盘点显示已提交，配货显示已关闭，其他单据不显示专属状态', () => {
  expect(sources.filter((kind) => movementStatus(kind, 'SUBMITTED'))).toEqual(['count']);
  expect(sources.filter((kind) => movementStatus(kind, 'CLOSED'))).toEqual(['allocate']);
  expect(sources.every((kind) => movementStatus(kind, 'APPROVED'))).toBe(true);
});

const input = ['number', 'amount', 'difference', 'pendingOut', 'sale_ext_12', 'otherin_ext_12'].map((key) => ({
  key, title: key, searchable: key !== 'sale_ext_12', numeric: key === 'amount',
}));
const all = () => true;
it('可见列还要检查原单、数量、单价与账面数量，来源列不得跨原单', () => {
  const visible = movementColumns(input, 'sale', 'detail', (key) => !['price', 'bookQuantity'].includes(key),
    (key) => !['number', 'quantity'].includes(key));
  expect(visible).toEqual([expect.objectContaining({ dataIndex: 'sale_ext_12', headerQuery: 'sort' })]);
});
it('汇总不复制任一来源明细的动态值', () => {
  for (const mode of ['item', 'document'] as const) {
    expect(movementColumns(input, 'sale', mode, all, all).map((c) => c.dataIndex)).toEqual([
      'number', 'amount', 'difference', 'pendingOut',
    ]);
  }
});
it('原单撤权与报表撤权分别立即隐藏列', () => {
  expect(movementColumns(input, 'sale', 'detail', all, () => false)).toEqual([]);
  expect(movementColumns(input.slice(0, 4), 'sale', 'detail', () => false, all)).toEqual([]);
});
