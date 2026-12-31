import { canView, canWrite, stockApi } from '/@/api/business/stock/stock-api';
import type { LotChoice } from './detail-lines';

export type TransferSide = 'IN' | 'OUT';

// 原单定位额外读取调拨号、过账状态和两仓关系。选批入口仍由表单按当前新建或修改状态控制。
export function canLocateTransfer() {
  return (canWrite('transfer', 'lotId', true) || canWrite('transfer', 'lotId', false)) &&
    ['number', 'status', 'warehouseId', 'targetWarehouseId', 'lines', 'quantity', 'available']
      .every((key) => canView('transfer', key));
}

// 不接收旧服务忽略新条件后返回的普通批次，也不允许把两个来源单或不同版本拼成一个结果。
export async function transferOptions(warehouse: string, number: string, side: TransferSide) {
  const { data } = await stockApi('transfer').options('lotId', number, undefined, warehouse, undefined, { transferSide: side });
  const first = data[0];
  if (data.length > 500 || new Set(data.map((row) => row.value)).size !== data.length ||
    data.some((row) => row.transferSide !== side || row.transferNumber !== number ||
      typeof row.transferId !== 'string' || !row.transferId || row.transferId !== first.transferId ||
      !Number.isInteger(row.transferVersion) || row.transferVersion !== first.transferVersion ||
      typeof row.value !== 'string' || !row.value || typeof row.available !== 'string' ||
      !/^-?\d+(?:\.\d+)?$/.test(row.available) || !canView('transfer', 'available', row))) {
    throw new Error('调拨单或批次信息已变化，请核对后重查');
  }
  return data;
}

// 无法把上次的手填数量应用到新批次或改变后的规格、可用量。全部可见属性一致才保留手填值。
export function confirmedTransfer(selected: LotChoice[], current: LotChoice[]) {
  const options = new Map(current.map((row) => [row.value, row]));
  const accepted: LotChoice[] = [];
  for (const row of selected) {
    const fresh = options.get(row.value);
    if (!fresh || [...new Set([...Object.keys(row), ...Object.keys(fresh)])]
      .some((key) => key !== 'take' && row[key] !== fresh[key])) return;
    accepted.push({ ...fresh, take: row.take });
  }
  return accepted;
}
