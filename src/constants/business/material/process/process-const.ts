import type { Group, OwnerKind, ProcessSource, ProcessStatus, RowKey } from '/@/api/business/material/process/process-model';

export const resource = 'materialProcess';
export const title = '面料加工工序';
export const ownerKinds = [
  { value: 'DEVELOPMENT', desc: '面料开发单' },
  { value: 'FABRIC', desc: '正式面料' },
] as const;
export const statuses = [
  { value: 'DRAFT', desc: '草稿' },
  { value: 'APPROVED', desc: '已审核' },
] as const;
export const ownerOptions = ownerKinds.map((item) => ({ ...item }));
export const statusOptions = statuses.map((item) => ({ ...item }));
export const isStatus = (value: unknown): value is ProcessStatus => statuses.some((row) => row.value === value);
export const isOwner = (value: unknown): value is OwnerKind => ownerKinds.some((row) => row.value === value);
export const sourceInfo: Record<ProcessSource, { module: string; permission: string }> = {
  DEVELOPMENT: { module: 'materialDevelopment', permission: 'material:development' },
  FABRIC: { module: 'materialItem', permission: 'material:item' },
  ACCESSORY: { module: 'materialAccessory', permission: 'material:accessory' },
  OUTSOURCE: { module: 'processOutsource', permission: 'process:outsource' },
  STYLE: { module: 'productItem', permission: 'product:item' },
  SUPPLIER: { module: 'partnerSupplier', permission: 'partner:supplier' },
  FACTORY: { module: 'partnerFactory', permission: 'partner:factory' },
};
export const groupLabels: Record<Group, string> = {
  steps: '加工工序',
  materials: '加工用料',
  crafts: '工艺明细',
};
export const groups = Object.keys(groupLabels) as Group[];
export const rowKeys: Record<Group, RowKey[]> = {
  steps: ['operationId', 'inputType', 'processingMaterialId', 'recipientKind', 'recipientId', 'price', 'wasteRate', 'ratioNote', 'requirement', 'stepRemark'],
  materials: ['materialKind', 'materialId', 'styleId', 'supplierId', 'colorCode', 'colorName', 'ratio', 'quantity', 'unit', 'fabricColorMatch', 'buckleSpec', 'orientation', 'lengthNote', 'compositeSpec', 'generateOrder', 'model', 'weight', 'lineRemark'],
  crafts: ['craft', 'craftRemark'],
};
export const rowLabels: Record<RowKey, string> = {
  operationId: '外发工序',
  inputType: '录入方式',
  processingMaterialId: '加工面料',
  recipientKind: '加工方类型',
  recipientId: '供应商或加工厂',
  price: '加工单价',
  wasteRate: '损耗率',
  ratioNote: '原料配比说明',
  requirement: '工序要求',
  stepRemark: '工序备注',
  materialKind: '原料类别',
  materialId: '原料',
  styleId: '款号',
  supplierId: '原料供应商',
  colorCode: '原料色号',
  colorName: '原料颜色',
  ratio: '原料比例',
  quantity: '原料用量',
  unit: '用料单位',
  fabricColorMatch: '面料配色',
  buckleSpec: '扣具规格',
  orientation: '扣向',
  lengthNote: '原料长度',
  compositeSpec: '复合规格',
  generateOrder: '生成采购单标记',
  model: '原料型号',
  weight: '原料重量',
  lineRemark: '用料备注',
  craft: '工艺内容',
  craftRemark: '工艺备注',
};
export const limits: Partial<Record<RowKey, number>> = {
  recipientKind: 12,
  ratioNote: 240,
  requirement: 500,
  stepRemark: 500,
  materialKind: 12,
  colorCode: 80,
  colorName: 100,
  unit: 40,
  fabricColorMatch: 100,
  buckleSpec: 100,
  orientation: 100,
  lengthNote: 100,
  compositeSpec: 150,
  model: 100,
  lineRemark: 500,
  craft: 160,
  craftRemark: 500,
};
export const digits: Partial<Record<RowKey, [number, number]>> = {
  price: [14, 6],
  wasteRate: [6, 6],
  ratio: [3, 6],
  quantity: [14, 6],
  weight: [14, 6],
};
export const rowChoices: Partial<Record<RowKey, { value: number | string; desc: string }[]>> = {
  inputType: [{ value: 1, desc: '按比例' }, { value: 2, desc: '按用量' }],
  materialKind: [{ value: 'FABRIC', desc: '面料' }, { value: 'ACCESSORY', desc: '辅料' }],
  recipientKind: [{ value: 'SUPPLIER', desc: '供应商' }, { value: 'FACTORY', desc: '加工厂' }],
};
export const craftDictionary = 'material_process_craft';
