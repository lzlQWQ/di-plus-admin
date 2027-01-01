import type { Appearance } from './page-design';
import { isDelivery, isNotice } from './modules';

// 采购与外协按往来类型分支，不能对所有异常费用单强制同一来源。
export function companyRuleAvailable(resource: string, key: string) {
  if (resource === 'supplyFabricQuality' || resource === 'supplyAccessoryQuality') {
    return !['sampleQuantity', 'samplingLevel', 'qualityLevel', 'rolls', 'flaws', 'tests'].includes(key);
  }
  return resource !== 'financePayableexpense' || !['fabricPurchaseId', 'accessoryPurchaseId', 'processId', 'processInId'].includes(key);
}

// 系统必填及编码生成规则由原业务维护，不纳入管理员可取消的配置。
export function systemFields(resource: string) {
  switch (resource) {
    case 'srmDirectory':
      return ['code', 'mainName', 'firstName', 'name', 'importance'];
    case 'srmProfile':
      return ['archiveType', 'supplyType', 'invoiceAbility'];
    case 'srmProfileChange':
      return ['number', 'archiveType', 'action', 'reason'];
    case 'srmRelation':
      return ['archiveId', 'categoryId'];
    case 'srmRelationChange':
      return ['number', 'archiveId', 'action', 'reason'];
    case 'srmRules':
      return ['name', 'scope', 'effectiveDate', 'devWeight', 'supplyWeight', 'minCoverage', 'items', 'grades'];
    case 'srmScore':
      return ['applicationNo', 'relationId', 'ruleId', 'center', 'items'];
    case 'srmReview':
      return ['reason'];
    case 'srmBid':
      return ['bidNo', 'sampleId', 'designerId', 'teamName', 'processNo', 'needSample', 'deadline', 'lines', 'quotes'];
    case 'srmMigration':
      return ['batchNo', 'sourceSystem', 'objectType', 'templateVersion', 'cutoffTime', 'lines'];
    case 'basicWarehouseRule':
      return ['name', 'business', 'warehouseId'];
    case 'workday':
      return ['day', 'kind'];
    case 'productItem':
      return ['code', 'name'];
    case 'materialItem':
    case 'materialAccessory':
      return ['code', 'name', 'categoryId', 'purchaseUnitId', 'processUnitId'];
    case 'stockTooltransfer':
    case 'stockConsumetransfer':
    case 'stockTransfer':
      return ['number', 'date', 'warehouseId', 'targetWarehouseId', 'lines'];
    case 'stockAdjust':
      return ['number', 'date', 'warehouseId', 'reason', 'lines'];
    case 'stockFactoryreject':
      return ['number', 'date', 'warehouseId', 'factoryId', 'lines'];
    case 'stockAllocate':
    case 'stockSalereturn':
    case 'stockSale':
      return ['number', 'date', 'warehouseId', 'customerId', 'lines'];
    case 'stockToolin':
    case 'stockToolout':
    case 'stockToolcount':
    case 'stockConsumein':
    case 'stockConsumeout':
    case 'stockConsumecount':
    case 'stockFrame':
    case 'stockCount':
    case 'stockOtherin':
    case 'stockOtherout':
    case 'stockRoll':
    case 'stockSafety':
    case 'stockSelfin':
      return ['number', 'date', 'warehouseId', 'lines'];
    case 'financePayableopening':
    case 'financePayableadjust':
    case 'financePayableexpense':
    case 'financeReceivableopening':
    case 'financeReceivableadjust':
    case 'financeReceivableexpense':
    case 'financeReceivablestatement':
    case 'financePayablestatement':
      return ['number', 'date', 'partnerType', 'partnerId', 'currencyId', 'exchangeRate', 'lines'];
    case 'financeAdvance':
    case 'financeReceipt':
    case 'financePayout':
    case 'financePrepayment':
      return ['number', 'date', 'partnerType', 'partnerId', 'currencyId', 'exchangeRate', 'accountId', 'lines'];
    case 'orderTask':
      return ['number', 'productionId', 'title', 'assigneeId', 'dueDate'];
    case 'finishedInspection':
      // 制单或样单及对应配码由送检表单按当前来源校验。
      return ['number', 'date', 'batchQty', 'inspectionQty', 'badQty', 'lines'];
    case 'materialTechnique':
      return ['kind', 'code', 'name'];
    case 'materialGallery':
      return ['name', 'categoryId'];
    case 'materialGalleryCategory':
      return ['name'];
    case 'materialProcess':
      return ['ownerKind', 'ownerId'];
    case 'workstationPlan':
      return ['mode', 'mpsId', 'lines'];
    case 'workHours':
      return ['employeeId', 'workDate', 'price', 'taskName', 'hours', 'manualHours', 'startTime', 'endTime'];
    case 'workstationEquipment':
      return ['status', 'name'];
    case 'personnelGrade':
    case 'processIncoming':
      return ['code', 'name'];
    case 'materialPricing':
      return ['materialId', 'unitName', 'minQty', 'validFrom'];
    case 'qualityPlan':
      return ['name', 'kind', 'effectiveDate'];
    case 'financeImportBill':
      return ['number', 'billDate', 'voyage', 'departurePortId', 'arrivalPortId', 'lines'];
    case 'annualPlan':
      return ['name', 'productYear', 'seasonId', 'lines'];
    case 'annualAllocation':
      return ['planId', 'lines'];
    case 'mpsSample':
      return ['number', 'kind', 'date', 'purpose', 'employeeId', 'warehouseId', 'lotId', 'quantity'];
    case 'mpsOrder':
      return ['number', 'date', 'productionId', 'dueDate', 'lines'];
    case 'noticeFabric':
    case 'noticeAccessory':
      return ['number', 'date', 'sourceType', 'sourceId', 'warehouseId', 'lines'];
    case 'costShare':
      return ['number', 'date', 'subject', 'expense', 'projects'];
    case 'cuttingPlan':
      return ['number', 'mpsLineId', 'cutDate', 'quantity'];
    case 'salesOrder':
      return ['number', 'date', 'customerId', 'dueDate', 'lines'];
    case 'supplySchedule':
      return ['number', 'bizDate', 'productionId', 'factoryId', 'lineId', 'capacity', 'quantity'];
    case 'supplyHold':
    case 'supplyTransit':
      return ['number', 'bizDate', resource === 'supplyHold' ? 'sourceId' : 'purchaseId', 'demand', 'quantity'];
    case 'supplyFabricDelivery':
    case 'supplyAccessoryDelivery':
      return ['number', 'bizDate', 'purchaseId', 'batch', 'quantity'];
    case 'supplyFabricQuality':
    case 'supplyAccessoryQuality':
      return ['number', 'bizDate', 'sourceId', 'quantity', 'rejected', 'inspectorId', 'inspectionType'];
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
    case 'apsNode':
      return ['name'];
    case 'apsWorkflow':
      return ['name', 'orderType'];
    case 'apsPeriod':
      return ['name', 'workflowId'];
    default:
      return [];
  }
}

// 列表和详情的必填设置共用相同文案，优先使用业务页给出的字段名。
export function systemFieldOptions(resource: string, anchors: { value: string; label: string }[]) {
  const finance = resource.startsWith('finance');
  const inspection = resource === 'supplyFabricQuality' || resource === 'supplyAccessoryQuality';
  const delivery = isDelivery(resource);
  const notice = isNotice(resource);
  const payout = resource === 'financePayout' || resource === 'financePrepayment';
  const labels: Record<string, string> = {
    day: '日期', kind: '日期类型', productionId: '生产订单', sourceType: '来源类型',
    name: '名称', business: '业务类型', warehouseId: ['stockTransfer', 'stockTooltransfer', 'stockConsumetransfer'].includes(resource) ? '调出仓库' : notice ? '发料仓' : '仓库',
    number: inspection ? '检验单号' : delivery ? '送货单号' : '单据编号',
    date: finance || notice || resource === 'mpsOrder' || resource === 'salesOrder' ? '开单日期' : '业务日期',
    targetWarehouseId: '调入仓库', reason: '原因', lines: finance ? '单据明细' : '明细',
    factoryId: '加工厂', customerId: '客户', supplierId: '供应商', sourceId: inspection ? '检验来源' : '来源单据', dueDate: '交期',
    partnerType: '往来类型', partnerId: '往来对象', currencyId: '币种', exchangeRate: '汇率', accountId: payout ? '付款账户' : '收款账户',
    bizDate: delivery ? '送货日期' : '检验日期', quantity: delivery ? '送货数量' : '本批数量', purchaseId: '采购明细', batch: '批号',
    rejected: '不合格数', inspectorId: '检验员', inspectionType: '检验方式',
    styleId: '款号', sampleType: '样品类型', employeeId: '人员', result: '评审结果', requestType: '申购类型',
    partyId: resource === 'productionOrder' ? '客户' : '供应商', orderDate: '开单日期', deliveryDate: '交货日期',
    ...(resource === 'srmDirectory' ? { code: '分类编码', mainName: '主分类', firstName: '一级分类', name: '二级分类', importance: '重要性' } : {}),
    ...(resource === 'srmProfile' ? { archiveType: '档案身份', supplyType: '供货类型', invoiceAbility: '开票能力' } : {}),
    ...(resource === 'srmProfileChange' ? { number: '申请单号', archiveType: '档案身份', action: '申请类型' } : {}),
    ...(resource === 'srmRelation' ? { archiveId: '供方档案', categoryId: '供货分类' } : {}),
    ...(resource === 'srmRelationChange' ? { number: '申请单号', archiveId: '供方档案', action: '申请类型' } : {}),
    ...(resource === 'srmRules' ? { name: '规则名称', scope: '适用范围', effectiveDate: '生效日期', devWeight: '开发中心权重',
      supplyWeight: '供应链中心权重', minCoverage: '供应链最低覆盖率', items: '评分项目', grades: '等级门槛' } : {}),
    ...(resource === 'srmScore' ? { applicationNo: '申请单号', relationId: '供货组合', ruleId: '评分规则', center: '评分中心', items: '评分项目' } : {}),
    ...(resource === 'srmBid' ? { bidNo: '询价单号', sampleId: '样单', designerId: '设计师', teamName: '组别', processNo: '工艺编号',
      needSample: '是否需样', deadline: '报价截止时间', lines: '需求明细', quotes: '报价明细' } : {}),
    ...(resource === 'srmMigration' ? { batchNo: '迁移批次号', sourceSystem: '来源系统', objectType: '对象类型',
      templateVersion: '模板版本', cutoffTime: '截止时间', lines: '批次明细' } : {}),
    ...(resource === 'orderTask' ? { number: '任务单号', title: '任务名称', assigneeId: '责任人', dueDate: '截止日期' } : {}),
    ...(resource === 'finishedInspection' ? { number: '检验单号', date: '送检日期', batchQty: '送检件数', inspectionQty: '实检件数', badQty: '不良件数', lines: '检验项目' } : {}),
    ...(resource === 'materialTechnique' ? { kind: '工艺类别', code: '编码', name: '名称' } : {}),
    ...(resource === 'materialGallery' ? { categoryId: '所属分类', name: '材质名称' } : {}),
    ...(resource === 'materialGalleryCategory' ? { name: '分类名称' } : {}),
    ...(resource === 'materialProcess' ? { ownerKind: '原档类型', ownerId: '原档' } : {}),
    ...(resource === 'workstationPlan' ? { mode: '方案类型', mpsId: '制单', lines: '工位分配' } : {}),
    ...(resource === 'workHours' ? {
      employeeId: '计时员工', workDate: '计时日期', price: '计时单价', taskName: '计时事项', hours: '核定工时',
      manualHours: '手填小时', startTime: '开始时间', endTime: '结束时间',
    } : {}),
    ...(resource === 'workstationEquipment' ? { status: '设备状态', name: '名称' } : {}),
    ...(resource === 'personnelGrade' ? { code: '等级编码', name: '等级名称' } : {}),
    ...(resource === 'processIncoming' ? { code: '工序编码', name: '工序名称' } : {}),
    ...(resource === 'materialPricing' ? { materialId: '物料', unitName: '计价单位', minQty: '起始数量', validFrom: '生效日期' } : {}),
    ...(resource === 'financeImportBill' ? { number: '进口单号', billDate: '填单日期', voyage: '船名航次或航班', departurePortId: '起运港', arrivalPortId: '到达港', lines: '进口明细' } : {}),
    ...(resource === 'mpsSample' ? { number: '样衣单号', kind: '借还类型', purpose: '用途', employeeId: '经办人', lotId: '成品批次', quantity: '件数' } : {}),
    ...(resource === 'qualityPlan' ? { kind: '方案类型', effectiveDate: '生效日期' } : {}),
    ...(resource === 'supplySchedule' ? { bizDate: '排产日期', productionId: '生产明细', lineId: '生产线', capacity: '日产能', quantity: '排产数量' } : {}),
    ...(resource === 'costShare' ? { subject: '分摊项目', expense: '费用', projects: '制造项目' } : {}),
    ...(resource === 'cuttingPlan' ? { number: '裁剪计划号', mpsLineId: '制单配码行', cutDate: '计划裁剪日', quantity: '计划件数' } : {}),
    ...(resource === 'annualPlan' ? { name: '企划名称', productYear: '年度', seasonId: '季节', lines: '企划额度' } : {}),
    ...(resource === 'annualAllocation' ? { planId: '年度企划', lines: '设计师分配' } : {}),
    ...(['supplyHold', 'supplyTransit'].includes(resource) ? { bizDate: '抵扣日期', sourceId: '库存来源', demand: '需求明细', quantity: '抵扣数量' } : {}),
    orderType: '适用订单类型', workflowId: '生产流程',
  };
  return systemFields(resource).map((value) => ({
    value,
    label: anchors.find((a) => a.value === value)?.label.replace(/ 后$/, '') ?? labels[value] ?? value,
  }));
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
