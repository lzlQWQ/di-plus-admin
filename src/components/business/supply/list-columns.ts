import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';

const tables = TABLE_ID_CONST.BUSINESS;
export const supplyTableIds: Record<string, number> = {
  Subject: tables.SUPPLY_SUBJECT,
  Receipt: tables.SUPPLY_RECEIPT,
  Quality: tables.SUPPLY_QUALITY,
  Inbound: tables.SUPPLY_INBOUND,
  Reject: tables.SUPPLY_REJECT,
  Return: tables.SUPPLY_RETURN,
  Hold: tables.SUPPLY_HOLD,
  Transit: tables.SUPPLY_TRANSIT,
  Issue: tables.SUPPLY_ISSUE,
  Extra: tables.SUPPLY_EXTRA,
  Refund: tables.SUPPLY_REFUND,
  Bom: tables.SUPPLY_BOM,
  Substitute: tables.SUPPLY_SUBSTITUTE,
  Rate: tables.SUPPLY_RATE,
  Progress: tables.SUPPLY_PROGRESS,
  Outsource: tables.SUPPLY_OUTSOURCE,
  Accept: tables.SUPPLY_ACCEPT,
  Settlement: tables.SUPPLY_SETTLEMENT,
  Payment: tables.SUPPLY_PAYMENT,
  Inventory: tables.SUPPLY_INVENTORY,
};

const inventoryKeys = ['materialId', 'balance', 'available', 'unit', 'warehouseId', 'binId', 'batch', 'spec', 'color'];

export function supplyListKeys(meta: { read: string[]; write: string[] }, inventory: boolean, view: (key: string) => boolean) {
  const candidates = inventory
    ? inventoryKeys
    : [...new Set(['number', 'name', 'status', 'quantity', 'amount', 'balance', 'available', 'batch', ...meta.write, ...meta.read])];
  return candidates.filter((key) => key !== 'revision' && meta.read.includes(key) && view(key));
}
