import { itemStageAccess } from '/@/api/business/product/item/item-stage';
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
  mpsSample: { title: '制单样衣账', path: '/business/mps/sample/list', permission: 'mps:sample', source: 'mpsSample', extensionOnly: true },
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
  processIncoming: { title: '来料加工工序', path: '/business/process/incoming/list', permission: 'process:incoming', source: 'processIncoming', extensionOnly: true },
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
  stockSelfin: { title: '成品入库单', path: '/business/stock/selfin/list', permission: 'stock:selfin', source: 'stockSelfin' },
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
  attendanceRecord: { title: '考勤与人事', path: '/business/attendance/record/list', permission: 'attendance:record', source: 'attendanceRecord', extensionOnly: true },
  attendanceRule: { title: '考勤规则', path: '/business/attendance/rule/list', permission: 'attendance:rule', source: 'attendanceRule', extensionOnly: true },
  basicAgreement: { title: '往来框架协议', path: '/business/basic/agreement/list', permission: 'basic:agreement', source: 'basicAgreement', extensionOnly: true },
  basicCapacity: { title: '工厂产能计划', path: '/business/basic/capacity/list', permission: 'basic:capacity', source: 'basicCapacity', extensionOnly: true },
  basicContractParty: { title: '合同主体', path: '/business/basic/contract-party/list', permission: 'basic:contractParty', source: 'basicContractParty', extensionOnly: true },
  basicContractTitle: { title: '合同抬头', path: '/business/basic/contract-title/list', permission: 'basic:contractTitle', source: 'basicContractTitle', extensionOnly: true },
  basicFreight: { title: '分段运价', path: '/business/basic/freight/list', permission: 'basic:freight', source: 'basicFreight', extensionOnly: true },
  basicPallet: { title: '托盘档案', path: '/business/basic/pallet/list', permission: 'basic:pallet', source: 'basicPallet', extensionOnly: true },
  basicPayMethod: { title: '付款方式', path: '/business/basic/pay-method/list', permission: 'basic:payMethod', source: 'basicPayMethod', extensionOnly: true },
  basicPurpose: { title: '结算用途', path: '/business/basic/purpose/list', permission: 'basic:purpose', source: 'basicPurpose', extensionOnly: true },
  basicTrade: { title: '港口与进出口费用', path: '/business/basic/trade/list', permission: 'basic:trade', source: 'basicTrade', extensionOnly: true },
  annualPlan: { title: '年度企划', path: '/business/annual/plan/list', permission: 'annual:plan', source: 'annualPlan', extensionOnly: true },
  annualAllocation: { title: '企划分配', path: '/business/annual/allocation/list', permission: 'annual:allocation', source: 'annualAllocation', extensionOnly: true },
  bidProject: { title: '招投标项目', path: '/business/project/bid/list', permission: 'project:bid', source: 'bidProject', extensionOnly: true },
  cooperationOutsideNote: { title: '外协在外库存台账备注', path: '/business/cooperation/outside/list', permission: 'cooperation:outside', source: 'cooperationOutsideNote', extensionOnly: true },
  costShare: { title: '成本分摊', path: '/business/cost/share/list', permission: 'cost:share', source: 'costShare', extensionOnly: true },
  cuttingPlan: { title: '裁剪计划与工票', path: '/business/cutting/plan/list', permission: 'cutting:plan', source: 'cuttingPlan', extensionOnly: true },
  designTask: { title: '设计师任务', path: '/business/project/design/list', permission: 'project:design', source: 'designTask', extensionOnly: true },
  workstationPlan: { title: '工位方案', path: '/business/workstation/plan/list', permission: 'workstation:plan', source: 'workstationPlan', extensionOnly: true },
  workstationEquipment: { title: '设备组与机台', path: '/business/workstation/equipment/list', permission: 'workstation:equipment', source: 'workstationEquipment', extensionOnly: true },
  dispatchJob: { title: '工序派工', path: '/business/dispatch/list', permission: 'dispatch:job', source: 'dispatchJob', extensionOnly: true },
  financeBook: { title: '财务账套', path: '/business/finance/book/list', permission: 'finance:book', source: 'financeBook', extensionOnly: true },
  financeLedgerNote: { title: '往来台账与季度对账备注', path: '/business/finance/ledger/list', permission: 'finance:ledger', source: 'financeLedgerNote', extensionOnly: true },
  financeMonthCost: { title: '成本盘点与金额月结', path: '/business/finance/month-cost/list', permission: 'finance:monthCost', source: 'financeMonthCost', extensionOnly: true },
  financeReceivableexpense: { title: '应收异常费用单', path: '/business/finance/receivableexpense/list', permission: 'finance:receivableexpense', source: 'financeReceivableexpense' },
  financeTemplate: { title: '制证模板', path: '/business/finance/template/list', permission: 'finance:template', source: 'financeTemplate', extensionOnly: true },
  financeTradeFee: { title: '进出口发票与费用申请', path: '/business/finance/tradefee/list', permission: 'finance:tradefee', source: 'financeTradeFee', extensionOnly: true },
  financeImportBill: { title: '进口单', path: '/business/finance/importbill/list', permission: 'finance:importbill', source: 'financeImportBill', extensionOnly: true },
  financeVoucher: { title: '记账凭证', path: '/business/finance/voucher/list', permission: 'finance:voucher', source: 'financeVoucher', extensionOnly: true },
  materialDevelopment: { title: '面料开发单', path: '/business/material/development/list', permission: 'material:development', source: 'materialDevelopment', extensionOnly: true },
  materialProcess: { title: '面料加工工序', path: '/business/material/process/list', permission: 'material:process', source: 'materialProcess', extensionOnly: true },
  materialTechnique: { title: '面料工艺目录', path: '/business/material/technique/list', permission: 'material:technique', source: 'materialTechnique', extensionOnly: true },
  materialGallery: { title: '材质图册', path: '/business/material/gallery/list', permission: 'material:gallery', source: 'materialGallery', extensionOnly: true },
  materialGalleryCategory: { title: '材质分类', path: '/business/material/gallery-category/list', permission: 'material:galleryCategory', source: 'materialGalleryCategory', extensionOnly: true },
  mpsCostNote: { title: '制单成本核算备注', path: '/business/cost/list', permission: 'mps:cost', source: 'mpsCostNote', extensionOnly: true },
  orderCustom: { title: '定制单与生产通知', path: '/business/order/custom/list', permission: 'order:custom', source: 'orderCustom', extensionOnly: true },
  orderTrackNote: { title: '生产订单进度分码备注', path: '/business/track/list', permission: 'order:track', source: 'orderTrackNote', extensionOnly: true },
  partnerAccountChange: { title: '收款账户变更', path: '/business/partner/account-change/list', permission: 'partner:accountChange', source: 'partnerAccountChange', extensionOnly: true },
  // 原业务复核身份、审批、交接和报价范围。共用菜单的主档和申请分别设计。
  srmDirectory: { title: '供货分类', path: '/business/srm/directory/list', permission: 'srm:directory', source: 'srmDirectory', extensionOnly: true },
  srmProfile: { title: '供方准入档案', path: '/business/srm/profile/list', permission: 'srm:profile', source: 'srmProfile', extensionOnly: true },
  srmProfileChange: { title: '供方准入与变更申请', path: '/business/srm/profile/list', permission: 'srm:profile', source: 'srmProfileChange', extensionOnly: true },
  srmRelation: { title: '供货组合', path: '/business/srm/relation/list', permission: 'srm:relation', source: 'srmRelation', extensionOnly: true },
  srmRelationChange: { title: '供货组合申请', path: '/business/srm/relation/list', permission: 'srm:relation', source: 'srmRelationChange', extensionOnly: true },
  srmRules: { title: '评分规则', path: '/business/srm/rules/list', permission: 'srm:rules', source: 'srmRules', extensionOnly: true },
  srmScore: { title: '分类评分', path: '/business/srm/score/list', permission: 'srm:score', source: 'srmScore', extensionOnly: true },
  srmReview: { title: '供应商待办', path: '/business/srm/review/list', permission: 'srm:review', source: 'srmReview', extensionOnly: true },
  srmBid: { title: '内部询价', path: '/business/srm/bid/list', permission: 'srm:bid', source: 'srmBid', extensionOnly: true },
  srmMigration: { title: '供应商迁移与对账', path: '/business/srm/migration/list', permission: 'srm:migration', source: 'srmMigration', extensionOnly: true },
  performanceAccount: { title: '绩效与额外奖励', path: '/business/performance/account/list', permission: 'performance:account', source: 'performanceAccount', extensionOnly: true },
  performanceRule: { title: '岗位绩效与工龄奖', path: '/business/performance/rule/list', permission: 'performance:rule', source: 'performanceRule', extensionOnly: true },
  personnelCapacity: { title: '班组日人力', path: '/business/personnel/capacity/list', permission: 'personnel:capacity', source: 'personnelCapacity', extensionOnly: true },
  personnelEmployee: { title: '业务员工', path: '/business/personnel/employee/list', permission: 'personnel:employee', source: 'personnelEmployee', extensionOnly: true },
  personnelGrade: { title: '职务等级', path: '/business/personnel/grade/list', permission: 'personnel:grade', source: 'personnelGrade', extensionOnly: true },
  personnelTeam: { title: '生产班组', path: '/business/personnel/team/list', permission: 'personnel:team', source: 'personnelTeam', extensionOnly: true },
  pieceStock: { title: '裁片与半成品专账', path: '/business/pieces/stock/list', permission: 'pieces:stock', source: 'pieceStock', extensionOnly: true },
  productApplication: { title: '款号申请', path: '/business/product/application/list', permission: 'product:application', source: 'productApplication', extensionOnly: true },
  productCraftBank: { title: '工艺库', path: '/business/product/craft-bank/list', permission: 'product:craftBank', source: 'productCraftBank', extensionOnly: true },
  productPattern: { title: '版单与版型', path: '/business/product/pattern/list', permission: 'product:pattern', source: 'productPattern', extensionOnly: true },
  purchaseProgressNote: { title: '采购明细进度备注', path: '/business/progress/list', permission: 'order:purchaseprogress', source: 'purchaseProgressNote', extensionOnly: true },
  qualityCriterion: { title: '检验项目与工艺不良', path: '/business/quality/criterion/list', permission: 'quality:criterion', source: 'qualityCriterion', extensionOnly: true },
  qualityPhysical: { title: '理化待转与物测单', path: '/business/quality/physical/list', permission: 'quality:physical', source: 'qualityPhysical', extensionOnly: true },
  qualityWorkshop: { title: '车间质检任务', path: '/business/quality/workshop/list', permission: 'quality:workshop', source: 'qualityWorkshop', extensionOnly: true },
  salesPackaging: { title: '客户包装与短溢', path: '/business/sales/packaging/list', permission: 'sales:packaging', source: 'salesPackaging', extensionOnly: true },
  stockConsumecount: { title: '易耗品盘点单', path: '/business/stock/consumecount/list', permission: 'stock:consumecount', source: 'stockConsumecount' },
  stockConsumein: { title: '易耗品入库单', path: '/business/stock/consumein/list', permission: 'stock:consumein', source: 'stockConsumein' },
  stockConsumeout: { title: '易耗品出库单', path: '/business/stock/consumeout/list', permission: 'stock:consumeout', source: 'stockConsumeout' },
  stockConsumetransfer: { title: '易耗品调拨单', path: '/business/stock/consumetransfer/list', permission: 'stock:consumetransfer', source: 'stockConsumetransfer' },
  stockFinishedNote: { title: '成品库存台账备注', path: '/business/stock/finished/list', permission: 'stock:finished', source: 'stockFinishedNote', extensionOnly: true },
  stockFrame: { title: '辅料唯一码与装框', path: '/business/stock/frame/list', permission: 'stock:frame', source: 'stockFrame' },
  stockIncoming: { title: '客供来料加工', path: '/business/stock/incoming/list', permission: 'stock:incoming', source: 'stockIncoming', extensionOnly: true },
  stockMaterialMonthNote: { title: '物料月结批次备注', path: '/business/stock/material-month/list', permission: 'stock:materialMonth', source: 'stockMaterialMonthNote', extensionOnly: true },
  stockMonthNote: { title: '成品月结批次备注', path: '/business/stock/month/list', permission: 'stock:month', source: 'stockMonthNote', extensionOnly: true },
  stockPacking: { title: '成品装箱与稽查', path: '/business/stock/packing/list', permission: 'stock:packing', source: 'stockPacking', extensionOnly: true },
  stockReportNote: { title: '收发存批次备注', path: '/business/stock/report/list', permission: 'stock:report', source: 'stockReportNote', extensionOnly: true },
  stockSummaryNote: { title: '库存汇总批次备注', path: '/business/stock/summary/list', permission: 'stock:summary', source: 'stockSummaryNote', extensionOnly: true },
  stockToolcount: { title: '工具盘点单', path: '/business/stock/toolcount/list', permission: 'stock:toolcount', source: 'stockToolcount' },
  stockToolin: { title: '工具入库单', path: '/business/stock/toolin/list', permission: 'stock:toolin', source: 'stockToolin' },
  stockToolout: { title: '工具出库单', path: '/business/stock/toolout/list', permission: 'stock:toolout', source: 'stockToolout' },
  stockTooltransfer: { title: '工具调拨单', path: '/business/stock/tooltransfer/list', permission: 'stock:tooltransfer', source: 'stockTooltransfer' },
  stockTransport: { title: '预约与装运', path: '/business/stock/transport/list', permission: 'stock:transport', source: 'stockTransport', extensionOnly: true },
  stockWarningNote: { title: '库存预警批次备注', path: '/business/stock/warning/list', permission: 'stock:warning', source: 'stockWarningNote', extensionOnly: true },
  workHours: { title: '计时工单', path: '/business/workpay/hours/list', permission: 'workpay:hours', source: 'workHours', extensionOnly: true },
  workpaySheet: { title: '工票计件与工资月结', path: '/business/workpay/sheet/list', permission: 'workpay:sheet', source: 'workpaySheet', extensionOnly: true },
  productLabel: { title: '条码打印单', path: '/business/product/label/list', permission: 'product:label', source: 'productLabel', extensionOnly: true },
  productPriceRatio: { title: '价格系数', path: '/business/product/price-ratio/list', permission: 'product:priceRatio', source: 'productPriceRatio', extensionOnly: true },
  productSizeTranslate: { title: '码制翻译', path: '/business/product/size-translate/list', permission: 'product:sizeTranslate', source: 'productSizeTranslate', extensionOnly: true },
  apsNode: { title: '生产节点', path: '/business/aps/node/list', permission: 'aps:node', source: 'apsNode' },
  apsWorkflow: { title: '生产流程', path: '/business/aps/workflow/list', permission: 'aps:workflow', source: 'apsWorkflow' },
  apsPeriod: { title: '生产周期', path: '/business/aps/period/list', permission: 'aps:period', source: 'apsPeriod' },
  materialControl: {
    title: '物料超数控制',
    path: '/business/material/overage-control/list',
    permission: 'material:control',
    source: 'materialControl',
  },
} as const;
export type Module = keyof typeof modules;
/** 仅从原业务读取扩展值，通用设计结构按页面查询权加载。 */
export function extensionOnly(resource: Module) {
  return Object.hasOwn(modules[resource], 'extensionOnly');
}
// 自动生成时没有人工输入步骤，说明只能在原业务操作中选填。
export function generatedByWorkflow(resource: Module) {
  return resource === 'srmRelation' || resource === 'srmReview';
}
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

/** 制单关联订单与款号的查看条件。制单自身的明细权限由使用场景另外检查。 */
export function mpsSourceVisible(user: FieldAccess) {
  return user.canViewField('mpsOrder', 'productionId') && user.hasPermission('order:productionorder:query') &&
    ['orderNo', 'status', 'adjustmentStatus', 'lines'].every((field) => user.canViewField('productionOrder', field)) &&
    user.canViewField('productionOrderLine', 'itemId') && user.hasPermission('product:item:query') && user.canViewField('productItem', 'code');
}

function sourceWritable(resource: Module, user: FieldAccess) {
  if (resource === 'basicWarehouseRule') {
    return user.hasPermission('basic:warehouse:query') && user.canViewField('basicWarehouse', 'code') && user.canViewField('basicWarehouse', 'name');
  }
  if (isDelivery(resource)) return deliverySourceWritable(user, resource === 'supplyFabricDelivery' ? 'FabricDelivery' : 'AccessoryDelivery');
  if (resource === 'mpsOrder') return mpsSourceVisible(user);
  return true;
}

/** 款号查询与编码已授权时，成品检验的可见范围是否会包含制单来源。 */
export function inspectionIncludesMps(user: FieldAccess) {
  return user.hasPermission('mps:order:query') &&
    ['mpsId', 'mpsLineId'].every((field) => user.canViewField('finishedInspection', field)) &&
    ['number', 'lines', 'productionLineId'].every((field) => user.canViewField('mpsOrder', field)) &&
    user.canViewField('productionOrder', 'lines') && user.canViewField('productionOrderLine', 'itemId');
}

/** 送检来源二选一，工作簿只展示业务接口按实际来源复核过的单据。 */
function inspectionSourceVisible(user: FieldAccess) {
  if (!user.hasPermission('product:item:query') || !user.canViewField('productItem', 'code')) return false;
  return inspectionIncludesMps(user) || user.hasPermission('sample:order:query') && user.canViewField('productItem', 'name') &&
    ['sampleId', 'sampleLineId'].every((field) => user.canViewField('finishedInspection', field)) &&
    ['number', 'status', 'lines', 'quantity', 'styleId'].every((field) => user.canViewField('sampleOrder', field));
}

/** 只约束来源动态字段的筛选、工作簿和引用，普通业务列沿用各页面自己的权限。 */
function projectionVisible(resource: Module, user: FieldAccess) {
  const view = (module: Module, ...fields: string[]) => fields.every((field) => user.canViewField(module, field));
  switch (resource) {
    case 'productBarcode':
    case 'productPrice':
      return view(resource, 'itemId') && view('productItem', 'skus', 'code');
    case 'materialPlan':
      return view(resource, 'orderNo') && view('productionOrder', 'orderNo', 'status');
    case 'supplyInventory':
      return user.hasPermission('basic:warehouse:query') && view('basicWarehouse', 'code', 'name') &&
        view('supplyInbound', 'warehouseId', 'materialId');
    default:
      return true;
  }
}

/** 同步 PageRecords 的款类范围。BOM 和工艺路线仍按各自原有业务授权进入。 */
function stageVisible(resource: Module, user: FieldAccess) {
  if (modules[resource].source !== 'productItem' && resource !== 'productItemRoute' &&
      resource !== 'supplyBom' && resource !== 'supplySubstitute') return true;
  const { formal, design } = itemStageAccess(user);
  return formal || design;
}

export function workspaceRights(resource: Module, user: FieldAccess) {
  const meta = modules[resource];
  const source = modules[meta.source];
  const can = (op: string) => user.hasPermission(meta.permission + ':' + op);
  const query = user.permissionsReady && user.hasPermission(source.permission + ':query') && stageVisible(resource, user) &&
    (resource !== 'orderTask' || user.canViewField(resource, 'productionId') && user.hasPermission('order:productionorder:query') &&
      ['orderNo', 'status', 'adjustmentStatus'].every((field) => user.canViewField('productionOrder', field))) &&
    (resource !== 'finishedInspection' || inspectionSourceVisible(user)) &&
    (resource !== 'workday' || user.canViewField(resource, 'day')) &&
    (resource !== 'basicLocation' || user.hasPermission('basic:warehouse:query')) &&
    (resource !== 'partnerSupplierAddress' || user.hasPermission('partner:supplier:query') &&
      user.canViewField('partnerSupplier', 'name') && user.canViewField(resource, 'supplierId')) &&
    (resource === 'supplyInventory' ? user.hasPermission('supply:inbound:inventory') : can('query')) &&
    projectionVisible(resource, user);
  if (extensionOnly(resource) || resource.startsWith('aps')) return { query, update: false, import: false, export: false };
  // 工作簿沿用 PageRecords 的状态限制。来源、仓库和锁定状态仍逐单复核。
  const supply = resource.startsWith('supply') && resource !== 'supplyInventory';
  const cooperation = resource.startsWith('cooperation');
  const checkStatus = ['orderTask', 'materialPricing', 'finishedInspection'].includes(resource) || supply || cooperation || resource.startsWith('sample') ||
    isNotice(resource) || resource === 'mpsOrder' || resource === 'salesOrder' ||
    resource.startsWith('finance') || resource.startsWith('stock');
  const transfer = supply && !['supplySubject', 'supplyBom', 'supplyRate'].includes(resource) ||
    cooperation && !['cooperationBuy', 'cooperationProcess', 'cooperationMaterial'].includes(resource) ||
    ['stockFactoryreject', 'stockSalereturn', 'stockSelfin'].includes(resource);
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
  return !extensionOnly(resource) && modules[resource].source === resource && workspaceRights(resource, user).query &&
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
