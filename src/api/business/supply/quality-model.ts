import Decimal from 'decimal.js';
import type { Id } from '/@/types/id';
import { useUserStore } from '/@/store/modules/system/user';
import { displayDecimal } from '/@/lib/decimal';
import { SUPPLY_INSPECTION_TYPE_ENUM } from '/@/constants/business/supply/quality/quality-const';
import { configs, labels, nextActions, states } from '/@/api/business/supply/supply-meta';
import type { SupplyRow, InspectionSource } from '/@/api/business/supply/supply-api';
import { inspectionLines, isInspectionGroup, linesIssue, lineKeys, type InspectionGroup } from '/@/api/business/supply/quality-lines';

export type InspectionKind = 'FabricQuality' | 'AccessoryQuality';
export type BatchInspection = { source: InspectionSource; values: InspectionDraft };
export type InspectionDraft = Record<string, string | undefined | null> & {
  inspectorId?: Id;
  sourceId?: Id;
  inspectionType?: string;
};
export const inspectionLabels: Record<string, string> = {
  ...labels,
  number: '检验单号',
  result: '数量判定',
  bizDate: '检验日期',
  sourceId: '来源单据 / 物料',
  sourceType: '检验来源',
  defectImages: '缺陷图片',
  rollNo: '卷号',
  dyeLot: '缸号',
  shade: '色组',
  deltaE: '色差 ΔE',
  supplierUnit: '供应商单位',
  rollRate: '卷换算率',
  rateMode: '供应商转物料方向',
  inputUnit: '卷录入单位',
  supplierMeasured: '供应商实检量',
  inspectionLevel: '检验等级',
  colorLight: '色光',
  edgeDifference: '中边差',
  endDifference: '头尾差',
  skew: '纬斜',
  handFeel: '手感',
  levelValues: '级别值域',
  levelAccepted: '合格级别',
  levelActual: '实测级别',
  testName: '理化项目',
  testUnit: '单位',
  testMin: '下限',
  testMax: '上限',
  testValue: '实测值',
  testResult: '理化判定',
  rollQuantity: '实检量',
  rollRejected: '不合格数',
  flawRollNo: '所属卷号',
  flawName: '疵点名称',
  flawPosition: '位置',
  flawPoints: '扣分',
  flawQuantity: '疵点数',
  flawImages: '关联图片',
  quantity: '本批数量',
  party: '供应商',
};
export const inspectionSources = [
  { value: 'RECEIPT', desc: '收货检验', placeholder: '选择已审核的采购收货单' },
  { value: 'DELIVERY', desc: '送货前置检验', placeholder: '选择已审核的送货单' },
  { value: 'PURCHASE', desc: '采购前置检验', placeholder: '选择已审核的采购明细' },
  { value: 'MATERIAL', desc: '物料前置检验', placeholder: '选择物料档案' },
  { value: 'INBOUND', desc: '入库复检', placeholder: '选择已过账的采购入库单' },
];
export const inspectionNumbers = ['quantity', 'sampleQuantity', 'rejected', 'accepted'];
export const inspectionResultColor = (result: unknown) => result === '合格' ? 'success' : result === '不合格' ? 'error' : 'default';
const receiptFields = ['materialId', 'unit', 'spec', 'color', 'purchaseId', 'batch', 'warehouseId', 'party'];
export const limit: Record<string, number> = { inspectionItems: 2000, defect: 500, remark: 1000 };
export const planSources = {
  qualityPlanName: 'name',
  qualityDate: 'effectiveDate',
  qualityRequirement: 'requirement',
  qualityTolerance: 'tolerance',
} as const;
export const planFields = Object.keys(planSources) as (keyof typeof planSources)[];

export function inspectionDisplay(row: SupplyRow, key: string) {
  const value = row[key];
  if (key === 'status') return states[row.status] ?? '—';
  if (key === 'sourceType') return inspectionSources.find((item) => item.value === value)?.desc ?? '—';
  if (key === 'defectImages') return typeof value === 'string' && value ? value.split(',').length + ' 张' : '—';
  if (isInspectionGroup(key)) {
    const count = inspectionLines(value)?.length;
    return count ? count + (key === 'rolls' ? ' 卷' : ' 项') : '—';
  }
  if (['aqlSample', 'aqlAc', 'aqlRe', 'qualityTolerance'].includes(key)) return displayDecimal(value);
  if (key === 'inspectionType') return Object.values(SUPPLY_INSPECTION_TYPE_ENUM).find((item) => item.value === value)?.desc ?? '—';
  if (key.endsWith('Id')) {
    const label = row[key + 'Label'];
    return typeof label === 'string' && label && label !== value ? label : '—';
  }
  if (inspectionNumbers.includes(key)) return displayDecimal(value);
  if (typeof value !== 'string' || !value) return '—';
  return key.endsWith('Time') ? value.replace('T', ' ') : value;
}

export function inspectionAccess(kind: InspectionKind) {
  const user = useUserStore();
  const fabric = kind === 'FabricQuality';
  const resource: `supply${InspectionKind}` = fabric ? 'supplyFabricQuality' : 'supplyAccessoryQuality';
  const purchase = fabric ? 'fabricPurchase' : 'accessoryPurchase';
  const material = fabric ? 'materialItem' : 'materialAccessory';
  const delivery = fabric ? 'supplyFabricDelivery' : 'supplyAccessoryDelivery';
  const meta = configs[kind];
  const can = (action: string) => user.permissionsReady && user.hasPermission('supply:' + kind.toLowerCase() + ':' + action);
  const fields = (name: string, ...keys: string[]) => keys.every((key) => user.canViewField(name, key));
  const canReadPlan = (...keys: string[]) => user.permissionsReady && user.hasPermission('quality:plan:query') && fields('qualityPlan', ...keys);
  const canReadMaterial = () => user.hasPermission(fabric ? 'material:item:query' : 'material:accessory:query') && fields(material, 'code', 'name');
  const canReadPurchase = () =>
    user.hasPermission('order:' + purchase.toLowerCase() + ':query') &&
    fields(purchase, 'orderNo', 'lines', 'status') &&
    fields(purchase + 'Line', 'itemId', 'quantity', 'itemName');
  const canReadSource = () =>
    user.hasPermission('supply:receipt:query') &&
    fields('supplyReceipt', 'number', 'status', 'quantity', 'materialId') &&
    canReadMaterial() &&
    canReadPurchase();
  function sourceAllowed(type: string) {
    if (type === 'RECEIPT') return canReadSource();
    if (!fields(resource, 'sourceType') || !canReadMaterial()) return false;
    if (type === 'MATERIAL') return true;
    if (type === 'PURCHASE') return canReadPurchase();
    if (type === 'DELIVERY') return user.hasPermission(fabric ? 'supply:fabricdelivery:query' : 'supply:accessorydelivery:query') &&
      fields(delivery, 'number', 'status', 'quantity', 'materialId') && canReadPurchase();
    return (
      type === 'INBOUND' &&
      user.hasPermission('supply:inbound:query') &&
      fields('supplyInbound', 'status', 'number', 'quantity', 'materialId') &&
      canReadPurchase()
    );
  }
  const view = (key: string) => viewForSource(key, 'RECEIPT');
  const canExempt = () => can('exempt') && view('inspectionType') && user.hasPermission('material:category:query') &&
    fields('materialCategory', 'inspectionFree', 'disabledFlag') && fields(material, 'categoryId');
  function viewForSource(key: string, sourceType: string) {
    if (!can('query') || !meta.read.includes(key) || !fields(resource, key)) return false;
    if (receiptFields.includes(key)) {
      if (!sourceAllowed(sourceType)) return false;
      if (sourceType === 'RECEIPT' && !fields('supplyReceipt', key)) return false;
      if (sourceType === 'DELIVERY' && (key === 'warehouseId' || !fields(delivery, key))) return false;
      if (sourceType === 'INBOUND' && !fields('supplyInbound', key)) return false;
    }
    if (key === 'inspectorId') return user.hasPermission('system:user:query') && fields('systemUser', 'realName');
    if (key === 'qualityCustomerId') return canReadPlan('customerId') && user.hasPermission('customer:archive:query') && fields('customer', 'name');
    if (key === 'qualityPlanId') return canReadPlan();
    if (key.startsWith('aql')) return canReadPlan('kind', 'effectiveDate', 'published', 'samplingLevel', 'qualityLevel',
      'firstQty', 'lastQty', 'sampleQty', 'acceptLimit', 'rejectLimit');
    if (Object.hasOwn(planSources, key)) return canReadPlan(planSources[key as keyof typeof planSources]);
    if (key === 'sourceId') return sourceAllowed(sourceType);
    if (key === 'warehouseId') return viewWarehouse();
    if (key === 'party') return fields(purchase, 'partyId') && user.hasPermission('partner:supplier:query') && fields('partnerSupplier', 'name');
    if (key === 'color') return fields(purchase + 'Line', 'color', 'colorCode');
    if (key === 'spec') return fields(purchase + 'Line', 'spec');
    if (key === 'unit') return fields(purchase + 'Line', 'unitName');
    return true;
  }
  function editable(row?: SupplyRow) {
    return can('transfer') && view('status') && (row ? row.status === 'DRAFT' && row.submitted !== '已提交' && can('update') : can('add'));
  }
  const write = (key: string, row?: SupplyRow, sourceType = 'RECEIPT') =>
    editable(row) &&
    meta.write.includes(key) &&
    viewForSource(key, sourceType) &&
    (key !== 'sourceId' || ['PURCHASE', 'MATERIAL', 'DELIVERY'].includes(sourceType) || viewWarehouse()) &&
    user.canEditField(resource + (row ? '' : 'Create'), key);
  const lineView = (group: InspectionGroup, column: string) => view(group) &&
    lineKeys(kind, group).includes(column) && fields(resource, column) && (column !== 'flawImages' || view('defectImages')) &&
    (column !== 'testResult' || fields(resource, 'testMin', 'testMax', 'testValue')
      || fields(resource, 'levelValues', 'levelAccepted', 'levelActual'));
  const lineWrite = (group: InspectionGroup, column: string, row?: SupplyRow) =>
    column !== 'testResult' && lineView(group, column) && write(group, row) && user.canEditField(resource + (row ? '' : 'Create'), column);
  const canStatistics = () => can('statistics') && ['bizDate', 'status', 'inspectionType', 'result', 'rejected'].every(view);
  function statisticVisible(field: string) {
    if (!canStatistics()) return false;
    if (field === 'dyeLots') return fabric && lineView('rolls', 'dyeLot');
    if (field === 'testedItems') return lineView('tests', 'testName');
    if (field === 'failedItems') return lineView('tests', 'testName') && lineView('tests', 'testResult')
      && fields(resource, 'testMin', 'testMax', 'testValue', 'levelValues', 'levelAccepted', 'levelActual');
    return ['bizDate', 'batches', 'failedBatches', 'exemptBatches'].includes(field);
  }
  function viewWarehouse() {
    return user.hasPermission('basic:warehouse:query') && fields('basicWarehouse', 'name', 'code');
  }
  const canCount = () => fabric && can('shortageCount') && sourceAllowed('INBOUND')
    && fields(resource, 'countNumber', 'sourceId', 'sourceType', 'inspectionType', 'quantity', 'bizDate', 'warehouseId', 'rolls', 'rollNo', 'rollQuantity')
    && fields('supplyInbound', 'materialBarcode', 'quantity', 'warehouseId', 'balance', 'available', 'materialId')
    && ['stock:count:query', 'stock:count:add', 'stock:count:fabric'].every(key => user.hasPermission(key));
  function operations(row?: SupplyRow) {
    if (!row || !view('status')) return [];
    let options = nextActions(meta, row.status);
    if (row.status === 'APPROVED' && row.sourceType === 'INBOUND' && row.inspectionType === 'FULL' && !row.countNumber && canCount()) {
      options = [...options, 'shortageCount'];
    }
    // 管理员停用提交后，已提交草稿仍可撤回。历史普通草稿没有提交状态。
    if (row.status === 'DRAFT' && view('submitted')) {
      if (row.submitted === '已提交') options = ['unsubmit', 'approve'];
      if (row.submitted === '未提交') options = ['submit', 'void'];
    }
    return options.filter(op => can(op) && (!['approve', 'submit'].includes(op) || row.inspectionType !== 'EXEMPT' || canExempt()));
  }
  return { user, resource, meta, can, canCount, canExempt, canReadPlan, canStatistics, statisticVisible, view, viewForSource, editable, write, lineView, lineWrite, operations, sourceAllowed } as const;
}

export function inspectionValue(key: string, draft: InspectionDraft) {
  const value = draft[key]?.trim();
  if (!value) return null;
  if (isInspectionGroup(key)) {
    const rows = inspectionLines(value);
    if (rows) return JSON.stringify(rows.map(row => Object.fromEntries(Object.entries(row)
      .filter(([field]) => field !== 'testResult' && field !== 'draftKey'))));
  }
  return inspectionNumbers.includes(key) ? displayDecimal(value) : value;
}

export function inspectionChanges(
  kind: InspectionKind,
  draft: InspectionDraft,
  initial: InspectionDraft | undefined,
  write: (key: string) => boolean
) {
  const values: Record<string, string | null> = {};
  for (const key of configs[kind].write) {
    if (!write(key) || (key === 'sampleQuantity' && draft.inspectionType !== 'SAMPLE')) continue;
    if (!initial && key === 'sourceType' && draft.sourceType === 'RECEIPT') continue;
    const value = inspectionValue(key, draft);
    // 新来源需要再次确认客户。重新选择原客户也要显式发送，不能由服务端继承。
    const reselected = key === 'qualityCustomerId' && initial?.qualityCustomerId &&
      (initial.sourceId !== draft.sourceId || initial.sourceType !== draft.sourceType);
    if (value !== (initial ? inspectionValue(key, initial) : null) || (key === 'sourceId' && initial && initial.sourceType !== draft.sourceType) || reselected)
      values[key] = value;
  }
  return values;
}

export function inspectionIssue(
  kind: InspectionKind,
  draft: InspectionDraft,
  initial: InspectionDraft | undefined,
  write: (key: string) => boolean,
  required: (key: string) => boolean
) {
  const meta = configs[kind];
  if (draft.inspectionType === 'EXEMPT') {
    if (draft.sourceType && draft.sourceType !== 'RECEIPT') return { key: 'inspectionType', message: '仅收货检验可选免检' };
    if (/[1-9]/.test(draft.rejected || '')) return { key: 'rejected', message: '免检时不合格数须为零' };
  }
  for (const key of meta.write) {
    if (!write(key) || (key === 'sampleQuantity' && draft.inspectionType !== 'SAMPLE')) continue;
    const value = inspectionValue(key, draft);
    if (!value && required(key) && (meta.required.includes(key) || !initial || initial[key] || key === 'defect' || key === 'sampleQuantity'))
      return { key, message: '请填写' + inspectionLabels[key] };
    if (!value) continue;
    if (limit[key] && value.length > limit[key]) return { key, message: inspectionLabels[key] + '最多填写' + limit[key] + '字' };
    if (inspectionNumbers.includes(key)) {
      if (!/^\d{1,14}(\.\d{1,10})?$/.test(value)) return { key, message: inspectionLabels[key] + '应为非负数，最多14位整数、10位小数' };
      if (key !== 'rejected' && new Decimal(value).isZero()) return { key, message: inspectionLabels[key] + '须大于零' };
    }
  }
  const quantity = inspectionValue('quantity', draft);
  const sample = inspectionValue('sampleQuantity', draft);
  const rejected = inspectionValue('rejected', draft);
  const sampling = draft.inspectionType === 'SAMPLE';
  if (sampling && sample && quantity && (write('sampleQuantity') || write('quantity') || write('inspectionType')) && new Decimal(sample).gt(quantity))
    return { key: write('sampleQuantity') ? 'sampleQuantity' : 'quantity', message: '抽检数量不能超过本批数量' };
  const maximum = sampling ? sample : quantity;
  if (sampling && write('samplingLevel') && write('qualityLevel') && !!draft.samplingLevel !== !!draft.qualityLevel)
    return { key: draft.samplingLevel ? 'qualityLevel' : 'samplingLevel', message: '检验水平与 AQL 需要同时填写或同时清空' };
  if (sampling && draft.samplingLevel && draft.qualityLevel) {
    if (write('quantity') && quantity && !/^(?:[2-9]|[1-9]\d{1,7})$/.test(quantity))
      return { key: 'quantity', message: 'AQL 批量应为 2 至 99999999 的整数，超出范围请改用全检' };
    if (write('rejected') && rejected && !/^\d+$/.test(rejected))
      return { key: 'rejected', message: 'AQL 不合格数须为整数' };
  }
  if (
    maximum &&
    rejected &&
    (write('rejected') || write(sampling ? 'sampleQuantity' : 'quantity') || write('inspectionType')) &&
    new Decimal(rejected).gt(maximum)
  )
    return {
      key: write('rejected') ? 'rejected' : sampling ? 'sampleQuantity' : 'quantity',
      message: '不合格数不能超过' + (sampling ? '抽检数量' : '本批数量'),
    };
  return linesIssue(kind, draft, write);
}
