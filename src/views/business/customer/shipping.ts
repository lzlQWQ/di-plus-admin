import type { CustomerShippingRow } from '/@/api/business/customer/customer-model';

export const MAX_ADDRESSES = 50;

export interface ShippingAccess {
  view: boolean;
  viewAddress: boolean;
  viewPreferred: boolean;
  edit: boolean;
  editAddress: boolean;
  editPreferred: boolean;
}

export function shippingIssue(rows: CustomerShippingRow[], access: ShippingAccess) {
  if (!access.view || !access.edit) return;
  if (rows.length > MAX_ADDRESSES) return '收货地址最多 ' + MAX_ADDRESSES + ' 行';
  if (access.viewPreferred && rows.filter((row) => row.preferred).length > 1) return '只能选择一个默认收货地址';
  if (!access.viewAddress) return;
  const seen = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    const label = '收货地址第 ' + (index + 1) + ' 行';
    const value = row.shippingAddress?.trim();
    if (!value) return label + '不能为空';
    if (value.length > 500) return label + '不能超过 500 字';
    if (/[\r\n]/.test(value)) return label + '含有换行，请将多个地址分行录入';
    if (seen.has(value)) return label + '与第 ' + seen.get(value) + ' 行重复';
    seen.set(value, index + 1);
  }
}

/** 整组未变时省略，保留行始终带原主键，不传无权或未改的列。 */
export function shippingPatch(
  rows: CustomerShippingRow[],
  before: CustomerShippingRow[],
  access: ShippingAccess,
  patchDynamic: (row: CustomerShippingRow, original: CustomerShippingRow | undefined, output: CustomerShippingRow) => boolean
) {
  if (!access.view || !access.edit) return;
  const byId = new Map(before.map((row) => [row.id, row]));
  const structural = rows.length !== before.length || rows.some((row, index) => !row.id || row.id !== before[index]?.id);
  let changed = structural;
  const output = rows.map((row) => {
    const original = row.id ? byId.get(row.id) : undefined;
    const item: CustomerShippingRow = original ? { id: original.id } : {};
    if (access.editAddress && (!original || row.shippingAddress?.trim() !== original.shippingAddress?.trim())) {
      item.shippingAddress = row.shippingAddress?.trim() ?? '';
      changed = true;
    }
    if (access.editPreferred && !!row.preferred !== !!original?.preferred) {
      item.preferred = !!row.preferred;
      changed = true;
    }
    if (patchDynamic(row, original, item)) changed = true;
    return item;
  });
  return changed ? output : undefined;
}
