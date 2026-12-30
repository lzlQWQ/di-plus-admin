import Decimal from 'decimal.js';
import type { Id } from '/@/types/id';

export type Group = 'sale' | 'coop';
export interface SettlementRow {
  lineId: Id;
  sequence: number;
  status: 'OPEN' | 'CLOSED' | 'PENDING' | 'REVIEWED' | 'PAID';
  original: string;
  number?: string;
  amount: string;
  fee?: string;
  delta?: string;
  payment?: string;
  consumption?: string;
  readonly consumptionId?: Id;
}

export interface Settlement {
  id: Id;
  number: string;
  version: number;
  rows: SettlementRow[];
  consumptions: { id: Id; version: number; number: string; fee: string }[];
}

export const labels = {
  closeSettlement: '关闭待结',
  reopenSettlement: '恢复待结',
  transferSettlement: '批转结算',
  generateFee: '生成扣费',
  adjustSettlement: '调整结算',
  reviewSettlement: '结算财审',
  unreviewSettlement: '撤销财审',
  paySettlement: '登记内部支付',
  reversePayment: '冲销内部支付',
  cancelSettlement: '取消结算',
} as const;
export type Action = keyof typeof labels;
export type Input = Pick<Settlement, 'id' | 'version'> & { lineIds: Id[]; consumptionId?: Id; consumptionVersion?: number; delta?: string };

// 每行金额最多 20 位有效数字，批次上限 200 行。汇总全程使用十进制文本。
const Money = Decimal.clone({ precision: 24 });
export function selectedTotal(rows: SettlementRow[]) {
  return rows.reduce((total, row) => total.plus(row.amount), new Money(0)).toFixed(2);
}

/** 出货结算按原始行键校验整批，不用筛选后可见行数代替结算单总行数。 */
export function batchIssue(group: Group, rows: SettlementRow[], all: SettlementRow[]) {
  if (rows.length > 200) return '一次最多处理 200 行，请分批勾选。';
  if (group !== 'sale' || !rows.length) return;
  const first = rows[0];
  if (rows.some(row => row.status !== first.status)) return '所选行的结算状态不同，请按状态分别办理。';
  if (first.status !== 'PENDING' && first.status !== 'REVIEWED') return;
  if (!first.number || rows.some(row => row.number !== first.number)) return '一次只能处理一个结算号，请分别勾选。';
  const batch = all.filter(row => row.number === first.number);
  const ids = new Set(rows.map(row => row.lineId));
  if (batch.length !== rows.length || batch.some(row => !ids.has(row.lineId))) {
    return '当前结算号共 ' + batch.length + ' 行，请选齐后再办理。';
  }
}

/** 只允许同一结算号的完整行集进入出货财审和反向操作。 */
export function accepts(group: Group, action: Action, rows: SettlementRow[], all: SettlementRow[]) {
  if (!rows.length || batchIssue(group, rows, all) || new Set(rows.map(row => row.lineId)).size !== rows.length) return false;
  const shipping = group === 'sale';
  return rows.every(row => {
    switch (action) {
      case 'closeSettlement':
      case 'transferSettlement':
        return shipping && row.status === 'OPEN';
      case 'reopenSettlement':
        return shipping && row.status === 'CLOSED';
      case 'cancelSettlement':
        return row.status === 'PENDING';
      case 'reviewSettlement':
        return row.status === 'PENDING' || (!shipping && row.status === 'OPEN');
      case 'unreviewSettlement':
        return row.status === 'REVIEWED';
      case 'paySettlement':
        return !shipping && row.status === 'REVIEWED' && new Money(row.amount).gt(0);
      case 'reversePayment':
        return !shipping && row.status === 'PAID';
      case 'generateFee':
      case 'adjustSettlement':
        return !shipping && rows.length === 1 && ['OPEN', 'PENDING', 'REVIEWED'].includes(row.status) && (action !== 'generateFee' || !row.consumption);
    }
  });
}
