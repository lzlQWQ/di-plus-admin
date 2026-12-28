import { deliverySourceWritable } from '/@/api/business/supply/delivery-source';

export const modules = {
  productCategory: { title: '款号分类', path: '/business/product/category/list', permission: 'product:category', source: 'productCategory' },
  productStyle: { title: '款式风格', path: '/business/product/style/list', permission: 'product:style', source: 'productStyle' },
  productBrand: { title: '品牌档案', path: '/business/product/brand/list', permission: 'product:brand', source: 'productBrand' },
  productColor: { title: '颜色档案', path: '/business/product/color/list', permission: 'product:color', source: 'productColor' },
  productColorCategory: { title: '颜色分类', path: '/business/product/color/list', permission: 'product:color', source: 'productColorCategory' },
  productSizeGroup: { title: '尺码组档案', path: '/business/product/size-group/list', permission: 'product:sizeGroup', source: 'productSizeGroup' },
  productSize: { title: '尺码档案', path: '/business/product/size-group/list', permission: 'product:sizeGroup', source: 'productSize' },
  productItem: { title: '款号档案', path: '/business/product/item/list', permission: 'product:item', source: 'productItem' },
  productBarcode: { title: '条码管理', path: '/business/product/barcode/list', permission: 'product:barcode', source: 'productItem' },
  productPrice: { title: '价格管理', path: '/business/product/price/list', permission: 'product:price', source: 'productItem' },
  materialCategory: { title: '物料分类', path: '/business/material/category/list', permission: 'material:category', source: 'materialCategory' },
  materialConversion: {
    title: '单位换算',
    path: '/business/material/conversion/list',
    permission: 'material:conversion',
    source: 'materialConversion',
  },
  materialItem: { title: '面料档案', path: '/business/material/item/list', permission: 'material:item', source: 'materialItem' },
  materialAccessory: { title: '辅料档案', path: '/business/material/accessory/list', permission: 'material:accessory', source: 'materialAccessory' },
  partnerFactoryCategory: {
    title: '加工厂分类',
    path: '/business/partner/factory-category/list',
    permission: 'partner:factoryCategory',
    source: 'partnerFactoryCategory',
  },
  partnerSupplierCategory: {
    title: '供应商分类',
    path: '/business/partner/supplier-category/list',
    permission: 'partner:supplierCategory',
    source: 'partnerSupplierCategory',
  },
  partnerFactory: { title: '加工厂档案', path: '/business/partner/factory/list', permission: 'partner:factory', source: 'partnerFactory' },
  partnerSupplier: { title: '供应商档案', path: '/business/partner/supplier/list', permission: 'partner:supplier', source: 'partnerSupplier' },
  basicCurrency: { title: '币种档案', path: '/business/basic/currency/list', permission: 'basic:currency', source: 'basicCurrency' },
  basicCountry: { title: '国家地区档案', path: '/business/basic/country/list', permission: 'basic:country', source: 'basicCountry' },
  basicCompany: { title: '公司档案', path: '/business/basic/company/list', permission: 'basic:company', source: 'basicCompany' },
  workday: { title: '年月周工作日历', path: '/business/workday/list', permission: 'basic:workday', source: 'workday' },
  basicTransport: { title: '运输方式档案', path: '/business/basic/transport/list', permission: 'basic:transport', source: 'basicTransport' },
  basicDeliveryAddress: {
    title: '送货地址档案',
    path: '/business/basic/delivery-address/list',
    permission: 'basic:deliveryaddress',
    source: 'basicDeliveryAddress',
  },
  basicDeliveryCategory: {
    title: '送货公司分类',
    path: '/business/basic/delivery-category/list',
    permission: 'basic:deliverycategory',
    source: 'basicDeliveryCategory',
  },
  basicDeliveryCompany: {
    title: '送货公司档案',
    path: '/business/basic/delivery-company/list',
    permission: 'basic:deliverycompany',
    source: 'basicDeliveryCompany',
  },
  partnerSupplierAddress: {
    title: '供应商地址档案',
    path: '/business/partner/supplier-address/list',
    permission: 'partner:supplieraddress',
    source: 'partnerSupplierAddress',
  },
  customer: { title: '客户档案', path: '/business/customer/list', permission: 'customer:archive', source: 'customer' },
  basicCovenant: { title: '合同条款档案', path: '/business/basic/covenant/list', permission: 'basic:covenant', source: 'basicCovenant' },
  basicBankAccount: { title: '银行账号档案', path: '/business/basic/bank-account/list', permission: 'basic:bankaccount', source: 'basicBankAccount' },
  productStandard: { title: '执行标准档案', path: '/business/product/standard/list', permission: 'product:standard', source: 'productStandard' },
  fabricPurchase: { title: '面料采购单', path: '/business/order/fabric-purchase/list', permission: 'order:fabricpurchase', source: 'fabricPurchase' },
  accessoryPurchase: {
    title: '辅料采购单',
    path: '/business/order/accessory-purchase/list',
    permission: 'order:accessorypurchase',
    source: 'accessoryPurchase',
  },
  productionOrder: {
    title: '生产订单',
    path: '/business/order/production-order/list',
    permission: 'order:productionorder',
    source: 'productionOrder',
  },
  salesOrder: { title: '销售订单', path: '/business/sales/order/list', permission: 'sales:order', source: 'salesOrder' },
  orderTask: { title: '订单任务与审批待办', path: '/business/tasks/list', permission: 'order:task', source: 'orderTask' },
  finishedInspection: { title: '成品检验单', path: '/business/quality/finished/list', permission: 'quality:finished', source: 'finishedInspection' },
  materialPricing: { title: '阶梯损耗与采购价', path: '/business/material/pricing/list', permission: 'material:pricing', source: 'materialPricing' },
  qualityPlan: { title: '品质参数与抽检方案', path: '/business/quality/plan/list', permission: 'quality:plan', source: 'qualityPlan' },
  mpsOrder: { title: '生产制单', path: '/business/mps/order/list', permission: 'mps:order', source: 'mpsOrder' },
  noticeFabric: { title: '面料领料通知单', path: '/business/notice/fabric/list', permission: 'notice:fabric', source: 'noticeFabric' },
  noticeAccessory: { title: '辅料领料通知单', path: '/business/notice/accessory/list', permission: 'notice:accessory', source: 'noticeAccessory' },
  materialPlan: { title: '订单物料计划', path: '/business/order/material-plan/list', permission: 'order:materialplan', source: 'productionOrder' },
  fabricRequisition: {
    title: '面料申购单',
    path: '/business/order/fabric-requisition/list',
    permission: 'order:fabricrequisition',
    source: 'fabricRequisition',
  },
  accessoryRequisition: {
    title: '辅料申购单',
    path: '/business/order/accessory-requisition/list',
    permission: 'order:accessoryrequisition',
    source: 'accessoryRequisition',
  },
  processGroup: { title: '工序组档案', path: '/business/process/group/list', permission: 'process:group', source: 'processGroup' },
  processOperation: { title: '工序档案', path: '/business/process/operation/list', permission: 'process:operation', source: 'processOperation' },
  processCategory: { title: '工序分类', path: '/business/process/operation/list', permission: 'process:category', source: 'processCategory' },
  processOutsource: { title: '外发工序', path: '/business/process/outsource/list', permission: 'process:outsource', source: 'processOutsource' },
  processPart: { title: '部位档案', path: '/business/process/part/list', permission: 'process:part', source: 'processPart' },
  supplySubject: { title: '凭证科目', path: '/business/supply/subject/list', permission: 'supply:subject', source: 'supplySubject' },
  supplyFabricDelivery: {
    title: '面料送货单',
    path: '/business/supply/fabric-delivery/list',
    permission: 'supply:fabricdelivery',
    source: 'supplyFabricDelivery',
  },
  supplyAccessoryDelivery: {
    title: '辅料送货单',
    path: '/business/supply/accessory-delivery/list',
    permission: 'supply:accessorydelivery',
    source: 'supplyAccessoryDelivery',
  },
  supplyReceipt: { title: '采购收货', path: '/business/supply/receipt/list', permission: 'supply:receipt', source: 'supplyReceipt' },
  supplyQuality: { title: '来料质检', path: '/business/supply/quality/list', permission: 'supply:quality', source: 'supplyQuality' },
  supplyFabricQuality: {
    title: '面料检验单',
    path: '/business/supply/fabric-quality/list',
    permission: 'supply:fabricquality',
    source: 'supplyFabricQuality',
  },
  supplyAccessoryQuality: {
    title: '辅料检验单',
    path: '/business/supply/accessory-quality/list',
    permission: 'supply:accessoryquality',
    source: 'supplyAccessoryQuality',
  },
  supplyInbound: { title: '采购入库', path: '/business/supply/inbound/list', permission: 'supply:inbound', source: 'supplyInbound' },
  supplyReject: { title: '不良退货', path: '/business/supply/reject/list', permission: 'supply:reject', source: 'supplyReject' },
  supplyReturn: { title: '采购退货', path: '/business/supply/return/list', permission: 'supply:return', source: 'supplyReturn' },
  supplyHold: { title: '库存抵扣', path: '/business/supply/hold/list', permission: 'supply:hold', source: 'supplyHold' },
  supplyTransit: { title: '在途抵扣', path: '/business/supply/transit/list', permission: 'supply:transit', source: 'supplyTransit' },
  supplyIssue: { title: '生产领料', path: '/business/supply/issue/list', permission: 'supply:issue', source: 'supplyIssue' },
  supplyExtra: { title: '生产补料', path: '/business/supply/extra/list', permission: 'supply:extra', source: 'supplyExtra' },
  supplyRefund: { title: '生产退料', path: '/business/supply/refund/list', permission: 'supply:refund', source: 'supplyRefund' },
  supplyBom: { title: 'BOM 版本', path: '/business/supply/bom/list', permission: 'supply:bom', source: 'supplyBom' },
  supplySubstitute: { title: '替代料审批', path: '/business/supply/substitute/list', permission: 'supply:substitute', source: 'supplySubstitute' },
  supplyRate: { title: '工价审批', path: '/business/supply/rate/list', permission: 'supply:rate', source: 'supplyRate' },
  supplySchedule: { title: '生产排产', path: '/business/supply/schedule/list', permission: 'supply:schedule', source: 'supplySchedule' },
  supplyProgress: { title: '生产报工', path: '/business/supply/progress/list', permission: 'supply:progress', source: 'supplyProgress' },
  supplyOutsource: { title: '外发加工', path: '/business/supply/outsource/list', permission: 'supply:outsource', source: 'supplyOutsource' },
  supplyAccept: { title: '外发验收', path: '/business/supply/accept/list', permission: 'supply:accept', source: 'supplyAccept' },
  supplySettlement: { title: '应付结算', path: '/business/supply/settlement/list', permission: 'supply:settlement', source: 'supplySettlement' },
  supplyPayment: { title: '付款登记', path: '/business/supply/payment/list', permission: 'supply:payment', source: 'supplyPayment' },
  supplyInventory: { title: '库存台账', path: '/business/supply/inventory/list', permission: 'supply:inventory', source: 'supplyInbound' },
  basicWarehouse: { title: '仓库档案', path: '/business/basic/warehouse/list', permission: 'basic:warehouse', source: 'basicWarehouse' },
  basicWarehouseRule: { title: '默认仓库规则', path: '/business/basic/warehouse-rule/list', permission: 'basic:warehouseRule', source: 'basicWarehouseRule' },
  basicLocation: { title: '货位档案', path: '/business/basic/warehouse/list', permission: 'basic:location', source: 'basicLocation' },
  productSuitPart: { title: '套装部位档案', path: '/business/product/suit-part/list', permission: 'product:suitPart', source: 'productSuitPart' },
  productSizePart: { title: '尺寸部位档案', path: '/business/product/size-part/list', permission: 'product:sizePart', source: 'productSizePart' },
  productSizePartCategory: {
    title: '尺寸部位分类',
    path: '/business/product/size-part/list',
    permission: 'product:sizePartCategory',
    source: 'productSizePartCategory',
  },
  productCraft: { title: '工艺说明', path: '/business/product/craft/list', permission: 'product:craft', source: 'productCraft' },
  productCraftCategory: {
    title: '工艺说明分类',
    path: '/business/product/craft/list',
    permission: 'product:craftCategory',
    source: 'productCraftCategory',
  },
  productItemRoute: { title: '款工艺路线', path: '/business/product/item-route/list', permission: 'product:route', source: 'productItemRoute' },
  sampleQuote: { title: '报价单', path: '/business/sample/quote/list', permission: 'sample:quote', source: 'sampleQuote' },
  sampleOrder: { title: '样品订单', path: '/business/sample/order/list', permission: 'sample:order', source: 'sampleOrder' },
  sampleSchedule: { title: '样板排期', path: '/business/sample/schedule/list', permission: 'sample:schedule', source: 'sampleSchedule' },
  sampleReview: { title: '样衣评审', path: '/business/sample/review/list', permission: 'sample:review', source: 'sampleReview' },
  sampleLoan: { title: '样衣借还', path: '/business/sample/loan/list', permission: 'sample:loan', source: 'sampleLoan' },
  sampleProgress: { title: '样板生产进度', path: '/business/sample/progress/list', permission: 'sample:progress', source: 'sampleProgress' },
  sampleCapacity: { title: '样衣产能登记', path: '/business/sample/capacity/list', permission: 'sample:capacity', source: 'sampleCapacity' },
  sampleWage: { title: '样衣工工资', path: '/business/sample/wage/list', permission: 'sample:wage', source: 'sampleWage' },
  cooperationBuy: { title: '成品外购单', path: '/business/cooperation/buy/list', permission: 'cooperation:buy', source: 'cooperationBuy' },
  cooperationBuyin: { title: '外购入库单', path: '/business/cooperation/buyin/list', permission: 'cooperation:buyin', source: 'cooperationBuyin' },
  cooperationBuyreturn: { title: '外购退货单', path: '/business/cooperation/buyreturn/list', permission: 'cooperation:buyreturn', source: 'cooperationBuyreturn' },
  cooperationProcess: { title: '外协加工单', path: '/business/cooperation/process/list', permission: 'cooperation:process', source: 'cooperationProcess' },
  cooperationFabricpick: { title: '外协领面料单', path: '/business/cooperation/fabricpick/list', permission: 'cooperation:fabricpick', source: 'cooperationFabricpick' },
  cooperationAccessorypick: { title: '外协领辅料单', path: '/business/cooperation/accessorypick/list', permission: 'cooperation:accessorypick', source: 'cooperationAccessorypick' },
  cooperationProcessin: { title: '外协入库单', path: '/business/cooperation/processin/list', permission: 'cooperation:processin', source: 'cooperationProcessin' },
  cooperationProcessreturn: { title: '外协退货单', path: '/business/cooperation/processreturn/list', permission: 'cooperation:processreturn', source: 'cooperationProcessreturn' },
  cooperationSettle: { title: '外协结算单', path: '/business/cooperation/settle/list', permission: 'cooperation:settle', source: 'cooperationSettle' },
  cooperationMaterial: { title: '物料加工单', path: '/business/cooperation/material/list', permission: 'cooperation:material', source: 'cooperationMaterial' },
  cooperationFabricissue: { title: '加工领面料单', path: '/business/cooperation/fabricissue/list', permission: 'cooperation:fabricissue', source: 'cooperationFabricissue' },
  cooperationAccessoryissue: { title: '加工领辅料单', path: '/business/cooperation/accessoryissue/list', permission: 'cooperation:accessoryissue', source: 'cooperationAccessoryissue' },
  cooperationFabricin: { title: '加工面料入库单', path: '/business/cooperation/fabricin/list', permission: 'cooperation:fabricin', source: 'cooperationFabricin' },
  cooperationAccessoryin: { title: '加工辅料入库单', path: '/business/cooperation/accessoryin/list', permission: 'cooperation:accessoryin', source: 'cooperationAccessoryin' },
  cooperationRefund: { title: '外协退料单', path: '/business/cooperation/refund/list', permission: 'cooperation:refund', source: 'cooperationRefund' },
  cooperationConsume: { title: '外协用料核销单', path: '/business/cooperation/consume/list', permission: 'cooperation:consume', source: 'cooperationConsume' },
  stockTransfer: { title: '库存调拨单', path: '/business/stock/transfer/list', permission: 'stock:transfer', source: 'stockTransfer' },
  stockCount: { title: '库存盘点单', path: '/business/stock/count/list', permission: 'stock:count', source: 'stockCount' },
  stockAdjust: { title: '库存调整单', path: '/business/stock/adjust/list', permission: 'stock:adjust', source: 'stockAdjust' },
  stockOtherin: { title: '其他入库单', path: '/business/stock/otherin/list', permission: 'stock:otherin', source: 'stockOtherin' },
  stockOtherout: { title: '其他出库单', path: '/business/stock/otherout/list', permission: 'stock:otherout', source: 'stockOtherout' },
  stockSale: { title: '成品销售出库单', path: '/business/stock/sale/list', permission: 'stock:sale', source: 'stockSale' },
  stockFactoryreject: { title: '成品次品退厂单', path: '/business/stock/factoryreject/list', permission: 'stock:factoryreject', source: 'stockFactoryreject' },
  stockAllocate: { title: '配货单', path: '/business/stock/allocate/list', permission: 'stock:allocate', source: 'stockAllocate' },
  stockSalereturn: { title: '客户退货单', path: '/business/stock/salereturn/list', permission: 'stock:salereturn', source: 'stockSalereturn' },
  stockRoll: { title: '面料卷匹登记', path: '/business/stock/roll/list', permission: 'stock:roll', source: 'stockRoll' },
  stockSafety: { title: '安全库存设置', path: '/business/stock/safety/list', permission: 'stock:safety', source: 'stockSafety' },
  stockSelfin: { title: '自制成品入库单', path: '/business/stock/selfin/list', permission: 'stock:selfin', source: 'stockSelfin' },
  financePayableopening: {
    title: '应付款期初',
    path: '/business/finance/payableopening/list',
    permission: 'finance:payableopening',
    source: 'financePayableopening',
  },
  financePayableadjust: {
    title: '应付调账单',
    path: '/business/finance/payableadjust/list',
    permission: 'finance:payableadjust',
    source: 'financePayableadjust',
  },
  financePayableexpense: {
    title: '应付异常费用单',
    path: '/business/finance/payableexpense/list',
    permission: 'finance:payableexpense',
    source: 'financePayableexpense',
  },
  financeReceivableopening: {
    title: '应收款期初',
    path: '/business/finance/receivableopening/list',
    permission: 'finance:receivableopening',
    source: 'financeReceivableopening',
  },
  financeAdvance: { title: '预收款单', path: '/business/finance/advance/list', permission: 'finance:advance', source: 'financeAdvance' },
  financeReceivableadjust: {
    title: '应收调账单',
    path: '/business/finance/receivableadjust/list',
    permission: 'finance:receivableadjust',
    source: 'financeReceivableadjust',
  },
  financeReceivablestatement: {
    title: '应收对账单',
    path: '/business/finance/receivablestatement/list',
    permission: 'finance:receivablestatement',
    source: 'financeReceivablestatement',
  },
  financePayablestatement: {
    title: '应付对账单',
    path: '/business/finance/payablestatement/list',
    permission: 'finance:payablestatement',
    source: 'financePayablestatement',
  },
  financeReceipt: { title: '收款单', path: '/business/finance/receipt/list', permission: 'finance:receipt', source: 'financeReceipt' },
  financePayout: { title: '付款单', path: '/business/finance/payout/list', permission: 'finance:payout', source: 'financePayout' },
  financePrepayment: { title: '预付款单', path: '/business/finance/prepayment/list', permission: 'finance:prepayment', source: 'financePrepayment' },
  materialControl: {
    title: '物料超数控制',
    path: '/business/material/overage-control/list',
    permission: 'material:control',
    source: 'materialControl',
  },
} as const;
export type Module = keyof typeof modules;
export type SourceModule = { [K in Module]: (typeof modules)[K]['source'] extends K ? never : K }[Module];

type UserAccess = { permissionsReady: boolean; hasPermission: (code: string) => boolean };
type FieldAccess = UserAccess & { canViewField: (resource: string, field: string) => boolean };

export const isDelivery = (resource: string) => resource === 'supplyFabricDelivery' || resource === 'supplyAccessoryDelivery';
export const isStatement = (resource: string) => resource === 'financeReceivablestatement' || resource === 'financePayablestatement';
export const isNotice = (resource: string) => resource === 'noticeFabric' || resource === 'noticeAccessory';

export function canCreateRecord(resource: Module, user: UserAccess) {
  if (!user.permissionsReady || modules[resource].source !== resource) return false;
  const can = (action: string) => user.hasPermission(modules[resource].permission + ':' + action);
  if (resource === 'finishedInspection') return can('add') || can('recheck');
  if (resource === 'orderTask') return can('add') && can('assign');
  if (resource === 'workday') return can('generate');
  if (resource === 'productItemRoute') return can('save');
  return can('add') || can('create');
}

function sourceWritable(resource: Module, user: FieldAccess) {
  if (isDelivery(resource)) return deliverySourceWritable(user, resource === 'supplyFabricDelivery' ? 'FabricDelivery' : 'AccessoryDelivery');
  if (resource === 'mpsOrder') {
    return user.canViewField(resource, 'productionId') && user.hasPermission('order:productionorder:query') &&
      ['orderNo', 'status', 'adjustmentStatus', 'lines'].every((field) => user.canViewField('productionOrder', field)) &&
      user.canViewField('productionOrderLine', 'itemId') && user.hasPermission('product:item:query') && user.canViewField('productItem', 'code');
  }
  return true;
}

export function workspaceRights(resource: Module, user: FieldAccess) {
  const meta = modules[resource];
  const source = modules[meta.source];
  const can = (op: string) => user.hasPermission(meta.permission + ':' + op);
  const query = user.permissionsReady && user.hasPermission(source.permission + ':query') &&
    (resource !== 'orderTask' || user.canViewField(resource, 'productionId') && user.hasPermission('order:productionorder:query') &&
      ['orderNo', 'status', 'adjustmentStatus'].every((field) => user.canViewField('productionOrder', field))) &&
    (resource !== 'finishedInspection' || user.hasPermission('mps:order:query') &&
      ['mpsId', 'mpsLineId'].every((field) => user.canViewField(resource, field)) &&
      ['number', 'lines', 'productionLineId'].every((field) => user.canViewField('mpsOrder', field)) &&
      user.canViewField('productionOrder', 'lines') && user.canViewField('productionOrderLine', 'itemId') &&
      user.hasPermission('product:item:query') && user.canViewField('productItem', 'code')) &&
    (resource !== 'workday' || user.canViewField(resource, 'day')) &&
    (resource === 'supplyInventory' ? user.hasPermission('supply:inbound:inventory') : can('query')) &&
    (meta.source !== 'productItem' || resource === 'productItem' || user.canViewField('productItem', 'skus'));
  const inspection = resource === 'supplyFabricQuality' || resource === 'supplyAccessoryQuality';
  // 工作簿批改与原单共用制单来源及状态保护。各行是否已锁排由原单服务判定。
  const execution = ['supplySchedule', 'supplyProgress', 'supplyOutsource', 'supplyAccept', 'supplyIssue', 'supplyExtra', 'supplyRefund'].includes(resource);
  const checkStatus = ['orderTask', 'materialPricing', 'finishedInspection'].includes(resource) || execution || inspection || isDelivery(resource) || isNotice(resource) || resource === 'mpsOrder' || resource === 'salesOrder' ||
    resource.startsWith('finance') || resource.startsWith('stock');
  const transfer = execution || inspection || isDelivery(resource) || ['stockFactoryreject', 'stockSalereturn', 'stockSelfin'].includes(resource);
  const financialSource = isStatement(resource) || resource === 'financeReceipt' || resource === 'financePayout' || resource === 'financePrepayment';
  const update = query && sourceWritable(resource, user) && meta.source === resource && can(resource === 'productItemRoute' ? 'save' : 'update') &&
    (resource !== 'qualityPlan' || user.canViewField(resource, 'published')) &&
    (!checkStatus || user.canViewField(resource, 'status')) && (!transfer || can('transfer')) && (!financialSource || can('source'));
  return {
    query,
    update,
    import: update && can('import'),
    export: query && can('export') && user.hasPermission(source.permission + ':export'),
  };
}

export function canReadFieldHistory(resource: Module, user: FieldAccess) {
  return modules[resource].source === resource && workspaceRights(resource, user).query &&
    user.hasPermission('support:dataChangeLog:query') && user.hasPermission('support:dataChangeLog:detail');
}

export function designRights(resource: Module, user: UserAccess) {
  const meta = modules[resource];
  const can = (operation: string) => user.hasPermission(`design:${resource}:${operation}`);
  const edit = user.permissionsReady && meta.source === resource && user.hasPermission(meta.permission + ':query') && can('edit');
  return {
    edit,
    fields: edit && can('fields'),
    layout: edit && can('layout'),
    required: edit && can('required'),
    buttons: edit && can('buttons'),
    rows: edit && can('rows'),
    remove: edit && can('remove'),
    publish: edit && can('publish'),
  };
}
