import { deliverySourceWritable } from '/@/api/business/supply/delivery-source';
import { configs } from '/@/api/business/supply/supply-meta';
import type { Line, Order, ProductionTarget } from '/@/api/business/order/order-api';
import type { PlanLine } from '/@/api/business/order/material-plan/material-plan-model';
import type { SupplyOrigin } from '/@/api/business/supply/supply-api';
import type { Id } from '/@/types/id';

export type PurchaseTarget = 'Receipt' | 'FabricDelivery' | 'AccessoryDelivery';
export type Target = ProductionTarget | PurchaseTarget;
export type PlanTarget = 'Hold' | 'Transit' | 'Issue';
type Access = {
  hasPermission: (key: string) => boolean;
  canViewField: (resource: string, key: string) => boolean;
  canEditField: (resource: string, key: string) => boolean;
};

export const productionTargets: ProductionTarget[] = ['quote', 'order', 'cooperation', 'Schedule', 'Outsource', 'Extra'];
export const planTargets: PlanTarget[] = ['Hold', 'Transit', 'Issue'];

export function hasSupplyTarget(user: Access, kind: PlanTarget | PurchaseTarget | 'Schedule' | 'Outsource' | 'Extra') {
  const resource = 'supply' + kind;
  // 收货必须指定仓库。转单入口与收货表单的仓库选项使用相同的查询和字段权限。
  if (kind === 'Receipt' && (!user.hasPermission('basic:warehouse:query') ||
    !['code', 'name'].every((key) => user.canViewField('basicWarehouse', key)))) return false;
  if ((kind === 'FabricDelivery' || kind === 'AccessoryDelivery') &&
    (!deliverySourceWritable(user, kind) || !user.canViewField(resource, 'status'))) return false;
  return (
    ['query', 'add', 'transfer'].every((op) => user.hasPermission('supply:' + kind.toLowerCase() + ':' + op)) &&
    configs[kind].required.every((key) => user.canViewField(resource, key) && user.canEditField(resource + 'Create', key))
  );
}

export function targetAllowed(user: Access, kind: Target) {
  if (kind === 'quote' || kind === 'order') {
    const resource = kind === 'quote' ? 'sampleQuote' : 'sampleOrder';
    return (
      ['query', 'add'].every((op) => user.hasPermission('sample:' + kind + ':' + op)) &&
      ['styleId', 'lines'].every((key) => user.canViewField(resource, key) && user.canEditField(resource + 'Create', key))
    );
  }
  if (kind === 'cooperation') return ['query', 'add', 'transfer'].every((op) => user.hasPermission('cooperation:process:' + op));
  return hasSupplyTarget(user, kind);
}

export function selectionIssue(target: Target, lines: Line[]) {
  if (!lines.length) return '请选择来源明细';
  if (lines.some((line) => !line.id || !line.itemId)) return '明细来源不可用，请检查档案权限';
  if (target === 'cooperation') return '';
  if (target === 'order' || target === 'quote') {
    return lines.some((line) => line.itemId !== lines[0].itemId || (line.po ?? '') !== (lines[0].po ?? '')) ? '请选择同款、同 PO 的明细' : '';
  }
  return lines.length > 1 ? '该单据一次只能选择一行' : '';
}

/** 不使用行号或款色码拼接定位。刷新后有一条来源不可见时整次取消。 */
export function resolveSelection(source: Order, latest: Order, keys: Id[], target: Target) {
  if (
    !latest.id ||
    latest.id !== source.id ||
    latest.version == null ||
    latest.version !== source.version ||
    !latest.orderNo ||
    !['APPROVED', 'FINANCED'].includes(latest.status ?? '') ||
    latest.adjustmentStatus === 'PENDING'
  )
    return;
  const ids = new Set(keys);
  const rows = (latest.lines ?? []).filter((line) => line.id && ids.has(line.id));
  if (rows.length !== keys.length || new Set(rows.map((line) => line.id)).size !== keys.length || selectionIssue(target, rows)) return;
  return rows;
}

export function planOrigin(rows: PlanLine[], grouped: boolean): SupplyOrigin | undefined {
  const line = rows[0];
  if (
    grouped ||
    rows.length !== 1 ||
    !line?.sourceOrderId ||
    !line.sourceOrderNo ||
    !line.sourceBomId ||
    line.sourceLineIds?.length !== 1 ||
    !line.sourceLineIds[0] ||
    !line.itemId
  )
    return;
  return {
    field: 'demand',
    value: [line.sourceOrderId, line.sourceBomId, line.sourceLineIds[0]].join('/'),
    keyword: line.sourceOrderNo,
  };
}
