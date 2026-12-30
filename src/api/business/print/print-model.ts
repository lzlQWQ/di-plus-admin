import type { Id } from '/@/types/id';
import { modules, workspaceRights, type Module } from '/@/components/business/design/modules';

/** 与服务端明示名单逐项对照，新业务模块不会自动取得打印入口。 */
export const printableModules: readonly Module[] = [
  'productCategory',
  'productStyle',
  'productBrand',
  'productColor',
  'productSizeGroup',
  'productItem',
  'materialCategory',
  'materialConversion',
  'materialItem',
  'materialAccessory',
  'basicCurrency',
  'basicCountry',
  'basicCompany',
  'basicTransport',
  'basicWarehouseRule',
  'basicDeliveryAddress',
  'basicDeliveryCategory',
  'basicDeliveryCompany',
  'basicCovenant',
  'basicBankAccount',
  'productStandard',
  'fabricPurchase',
  'accessoryPurchase',
  'productionOrder',
  'fabricRequisition',
  'accessoryRequisition',
  'supplyReceipt',
  'supplyQuality',
  'supplyFabricQuality',
  'supplyAccessoryQuality',
  'supplyFabricDelivery',
  'supplyAccessoryDelivery',
  'supplyInbound',
  'supplyReject',
  'supplyReturn',
  'supplyHold',
  'supplyTransit',
  'supplyIssue',
  'supplyExtra',
  'supplyRefund',
  'supplyBom',
  'supplySubstitute',
  'supplyRate',
  'supplySchedule',
  'supplyProgress',
  'supplyOutsource',
  'supplyAccept',
  'supplySettlement',
  'supplyPayment',
  'salesOrder',
  'orderTask',
  'materialPricing',
  'qualityPlan',
  'qualityCriterion',
  'mpsOrder',
  'noticeFabric',
  'noticeAccessory',
  'sampleQuote',
  'sampleOrder',
  'sampleSchedule',
  'sampleReview',
  'sampleLoan',
  'sampleProgress',
  'sampleCapacity',
  'sampleWage',
  'cooperationBuy',
  'cooperationBuyin',
  'cooperationBuyreturn',
  'cooperationProcess',
  'cooperationFabricpick',
  'cooperationAccessorypick',
  'cooperationProcessin',
  'cooperationProcessreturn',
  'cooperationSettle',
  'cooperationMaterial',
  'cooperationFabricissue',
  'cooperationAccessoryissue',
  'cooperationFabricin',
  'cooperationAccessoryin',
  'cooperationRefund',
  'cooperationConsume',
  'stockTransfer',
  'stockAdjust',
  'stockOtherin',
  'stockOtherout',
  'stockSale',
  'stockRoll',
  'stockSafety',
  'stockSelfin',
  'stockFactoryreject',
  'stockAllocate',
  'stockSalereturn',
  'financeReceivablestatement',
  'financePayablestatement',
  'financeReceipt',
  'financePayout',
  'financePrepayment',
  'financePayableopening',
  'financePayableadjust',
  'financePayableexpense',
  'financeReceivableopening',
  'financeAdvance',
  'financeReceivableadjust',
  'materialControl',
  'financeReceivableexpense',
  'financeTradeFee',
  'stockFrame',
  'stockConsumecount',
  'stockConsumein',
  'stockConsumeout',
  'stockConsumetransfer',
  'stockToolcount',
  'stockToolin',
  'stockToolout',
  'stockTooltransfer',
];

export function canPreview(module: Module, user: Parameters<typeof workspaceRights>[1]) {
  if (!printableModules.includes(module) || !workspaceRights(module, user).query || !user.hasPermission(modules[module].permission + ':print')) return false;
  if (module === 'financeTradeFee') return ['number', 'kind', 'status'].every(key => user.canViewField(module, key));
  if (!module.startsWith('stock')) return true;
  return user.hasPermission('basic:warehouse:query') && user.canViewField('basicWarehouse', 'code') && user.canViewField('basicWarehouse', 'name');
}

export function selectionError(ids: readonly Id[]) {
  if (!ids.length) return '请先选择已保存的记录';
  if (ids.length > 20) return '每次最多预览 20 条记录';
  if (new Set(ids).size !== ids.length || ids.some(id => !/^[1-9]\d{0,18}$/.test(id))) return '选中记录无效，请刷新后重新选择';
  return '';
}

export interface PrintSelection {
  id: Id;
  code?: string;
  label?: string;
}

export interface PrintPreviewVO {
  title: string;
  documents: {
    fields: { label: string; value: string }[];
    sections: { title: string; columns: string[]; rows: string[][] }[];
  }[];
}

/** 专项预览只裁剪服务器返回的单据，禁止用编辑中的行或主档标识填补缺失内容。 */
export function standardPackPage(data: PrintPreviewVO, count: number): PrintPreviewVO | undefined {
  if (data.documents.length !== 1 || count <= 0) return;
  const { fields, sections } = data.documents[0];
  const standard = sections.filter((section) => section.title === '款号标准包装');
  if (standard.length !== 1 || standard[0].rows.length !== count || !standard[0].columns.length) return;
  return {
    title: '标准包装',
    documents: [{ fields: fields.filter(({ label }) => label === '款号' || label === '款名'), sections: standard }],
  };
}
