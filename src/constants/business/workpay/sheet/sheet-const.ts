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
export const kinds: Record<Kind, string> = { CUT: '裁床工票', DISPATCH: '派工计件', QUALITY: '质检计件', TEMP: '临时工序', HOURS: '计时工资' };
export const states: Record<Status, string> = { DRAFT: '草稿', APPROVED: '已审核', POSTED: '已月结', VOID: '已作废' };
export const actions: Record<Action, [Status, string]> = {
  approve: ['DRAFT', '审核'],
  revoke: ['APPROVED', '撤审'],
  post: ['APPROVED', '月结过账'],
  reverse: ['POSTED', '冲销月结'],
  void: ['DRAFT', '作废'],
};
export const linked = (kind?: Kind) => kind === 'CUT' || kind === 'DISPATCH' || kind === 'QUALITY';
export function itemInput(item: Item): Item {
  if (item.id) return { id: item.id };
  const { kind, sourceId, price, quantity, processName } = item;
  return linked(kind) ? { kind, sourceId, price } : { kind, price, quantity, processName };
}
export function eligible(status?: Status) {
  return (Object.keys(actions) as Action[]).filter((action) => actions[action][0] === status);
}
