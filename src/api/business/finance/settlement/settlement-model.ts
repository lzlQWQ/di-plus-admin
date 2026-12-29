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

/** 只允许同一结算号的完整行集进入出货财审和反向操作。 */
export function accepts(group: Group, action: Action, rows: SettlementRow[], all: SettlementRow[]) {
  if (!rows.length || rows.length > 200 || new Set(rows.map(row => row.lineId)).size !== rows.length) return false;
  const shipping = group === 'sale';
  const first = rows[0];
  if (shipping && ['reviewSettlement', 'unreviewSettlement', 'cancelSettlement'].includes(action)) {
    if (!first.number || !rows.every(row => row.number === first.number) || all.filter(row => row.number === first.number).length !== rows.length) return false;
  }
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
        return !shipping && row.status === 'REVIEWED';
      case 'reversePayment':
        return !shipping && row.status === 'PAID';
      case 'generateFee':
      case 'adjustSettlement':
        return !shipping && rows.length === 1 && ['OPEN', 'PENDING', 'REVIEWED'].includes(row.status) && (action !== 'generateFee' || !row.consumption);
    }
  });
}
