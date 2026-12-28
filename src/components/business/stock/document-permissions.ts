import { can, canView, canWrite, configs, type Kind } from '/@/api/business/stock/stock-api';

// 新建、复制和整单导入都要满足同一组必填字段。独立入库和安全库存可任选物料或成品。
export function canCreateStock(kind: Kind) {
  const writable = (field: string) => canWrite(kind, field, true);
  if (!can(kind, 'add') || !canView(kind, 'status') || !['lines', ...configs[kind].required].every(writable)) return false;
  return !!configs[kind].sourceKey || writable('materialId') || writable('styleId');
}

export function canPrintRoll() {
  return can('roll', 'export') && ['status', 'lines', 'barcode'].every((field) => canView('roll', field));
}
