import type { Appearance } from './page-design';

// 系统必填及编码生成规则由原业务维护，不纳入管理员可取消的配置。
export function systemFields(resource: string) {
  switch (resource) {
    case 'basicWarehouseRule':
      return ['name', 'business', 'warehouseId'];
    case 'productItem':
      return ['code', 'name'];
    case 'materialItem':
    case 'materialAccessory':
      return ['code', 'name', 'categoryId', 'purchaseUnitId', 'processUnitId'];
    case 'stockTransfer':
      return ['number', 'date', 'warehouseId', 'targetWarehouseId', 'lines'];
    case 'stockAdjust':
      return ['number', 'date', 'warehouseId', 'reason', 'lines'];
    case 'stockSale':
      return ['number', 'date', 'warehouseId', 'customerId', 'lines'];
    case 'stockCount':
    case 'stockOtherin':
    case 'stockOtherout':
    case 'stockRoll':
    case 'stockSafety':
    case 'stockSelfin':
      return ['number', 'date', 'warehouseId', 'lines'];
    case 'cooperationBuy':
      return ['number', 'date', 'supplierId', 'dueDate', 'lines'];
    case 'cooperationProcess':
    case 'cooperationMaterial':
      return ['number', 'date', 'factoryId', 'dueDate', 'lines'];
    case 'cooperationSettle':
      return ['number', 'date', 'sourceId', 'lines'];
    case 'cooperationBuyin':
    case 'cooperationBuyreturn':
    case 'cooperationFabricpick':
    case 'cooperationAccessorypick':
    case 'cooperationProcessin':
    case 'cooperationProcessreturn':
    case 'cooperationFabricissue':
    case 'cooperationAccessoryissue':
    case 'cooperationFabricin':
    case 'cooperationAccessoryin':
    case 'cooperationRefund':
    case 'cooperationConsume':
      return ['number', 'date', 'sourceId', 'warehouseId', 'lines'];
    case 'sampleQuote':
      return ['number','date','styleId','lines'];
    case 'sampleOrder':
      return ['number','date','styleId','customerId','dueDate','sampleType','lines'];
    case 'sampleSchedule':
    case 'sampleProgress':
    case 'sampleCapacity':
      return ['number','date','sourceId','lines'];
    case 'sampleReview':
      return ['number','date','sourceId','employeeId','result','lines'];
    case 'sampleLoan':
      return ['number','date','sourceId','employeeId','dueDate','lines'];
    case 'sampleWage':
      return ['number','date','employeeId','lines'];
    case 'productionOrder':
    case 'fabricPurchase':
    case 'accessoryPurchase':
      return ['partyId', 'orderDate', 'deliveryDate'];
    case 'fabricRequisition':
    case 'accessoryRequisition':
      return ['requestType', 'orderDate', 'deliveryDate'];
    default:
      return [];
  }
}

export function systemRequired(resource: string, key: string) {
  return systemFields(resource).includes(key);
}

export function isRequired(appearance: Appearance | undefined, key: string) {
  return appearance?.requiredFields?.includes(key) ?? false;
}

export function setRequired(appearance: Appearance, key: string, required: boolean) {
  if (required && appearance.formHidden.includes(key)) return;
  const keys = new Set(appearance.requiredFields);
  if (required) keys.add(key);
  else {
    keys.delete(key);
    appearance.clientOnlyFields = appearance.clientOnlyFields?.filter((k) => k !== key) ?? [];
  }
  appearance.requiredFields = [...keys];
}

export function setServerValidation(appearance: Appearance, key: string, enabled: boolean) {
  if (!isRequired(appearance, key)) return;
  const keys = new Set(appearance.clientOnlyFields);
  if (enabled) keys.delete(key);
  else keys.add(key);
  appearance.clientOnlyFields = [...keys];
}

function empty(value: unknown) {
  return value == null || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && value.length === 0);
}

// 检查完整表单。新增/复制必须填写，旧记录只阻止将非空值改为空，0 和 false 都有效。
export function missingRequired(
  appearance: Appearance | undefined,
  draft: object,
  original: object | undefined,
  canWrite: (key: string) => boolean
) {
  return appearance?.requiredFields?.find(
    (key) => canWrite(key) && empty(Reflect.get(draft, key)) && (!original || !empty(Reflect.get(original, key)))
  );
}
