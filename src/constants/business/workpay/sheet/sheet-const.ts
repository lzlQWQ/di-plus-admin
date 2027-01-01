import Decimal from 'decimal.js';
import type { Action, Kind, Status, Item } from '/@/api/business/workpay/sheet/sheet-model';

export const resource = 'workpaySheet';
export const labels: Record<string, string> = {
  number: '工资单号',
  month: '工资月份',
  employeeId: '工资归属',
  status: '单据状态',
  includeReward: '计入绩效',
  remark: '备注',
  items: '工资工票',
  kind: '工资来源',
  sourceId: '来源工票',
  processName: '工序名称',
  quantity: '件数或工时',
  price: '核准单价',
  itemAmount: '计件金额',
  baseAmount: '工票小计',
  reward: '绩效金额',
  amount: '应结金额',
  reason: '调价说明',
  createTime: '创建时间',
  updateTime: '修改时间',
};
export const kinds: Record<Kind, string> = { CUT: '裁床工票', DISPATCH: '派工计件', QUALITY: '质检计件', TEMP: '临时工序', HOURS: '计时工资', TIMED: '计时工单' };
export const states: Record<Status, string> = { DRAFT: '草稿', APPROVED: '已审核', POSTED: '已月结', VOID: '已作废' };
export const actions: Record<Action, [Status, string]> = {
  approve: ['DRAFT', '审核'],
  revoke: ['APPROVED', '撤审'],
  post: ['APPROVED', '月结过账'],
  reverse: ['POSTED', '冲销月结'],
  void: ['DRAFT', '作废'],
};
export const linked = (kind?: Kind) => kind === 'CUT' || kind === 'DISPATCH' || kind === 'QUALITY' || kind === 'TIMED';

// 与工票服务一致，先逐行按分四舍五入。未取得数量、价格，或金额超出存储范围时不显示试算。
const Money = Decimal.clone({ precision: 60, rounding: Decimal.ROUND_HALF_UP });
export function qualityQuantity({ acceptedQty, repairedQty, badQty }: { acceptedQty?: string; repairedQty?: string; badQty?: string }) {
  if (acceptedQty == null || repairedQty == null || badQty == null || !new Money(badQty).eq(repairedQty)) return;
  return new Money(acceptedQty).plus(repairedQty).toFixed();
}
export function trialAmount(row: Item) {
  if (row.id) return row.itemAmount;
  if (!row.kind || (linked(row.kind) && !row.sourceId) || !row.quantity || !row.price) return;
  const positive = (text: string) => /^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(text) && new Money(text).gt(0);
  if (!positive(row.quantity) || !positive(row.price)) return;
  const amount = new Money(row.quantity).times(row.price).toDecimalPlaces(2);
  return amount.gt(0) && amount.lt('1e26') ? amount.toFixed() : undefined;
}
export function trialBase(rows: Item[]) {
  if (!rows.some(row => !row.id)) return;
  let total = new Money(0);
  for (const row of rows) {
    const amount = trialAmount(row);
    if (amount == null) return;
    total = total.plus(amount);
  }
  return total.lt('1e26') ? total.toFixed() : undefined;
}
export function itemInput(item: Item): Item {
  if (item.id) return { id: item.id };
  const { kind, sourceId, price, quantity, processName } = item;
  if (kind === 'TIMED') return { kind, sourceId, sourceVersion: item.sourceVersion };
  return linked(kind) ? { kind, sourceId, price } : { kind, price, quantity, processName };
}
export function eligible(status?: Status) {
  return (Object.keys(actions) as Action[]).filter((action) => actions[action][0] === status);
}
