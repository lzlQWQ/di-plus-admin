import { warehouseFlags } from '/@/constants/business/basic/warehouse/warehouse-const';
import { materialLinks } from '/@/constants/business/material/item/item-const';
import { computed, ref, watch } from 'vue';

const languages = ['nameEn', 'nameTw', 'nameVi', 'nameJa'];
const material = {
  基本信息: [
    'code',
    'name',
    'categoryId',
    'composition',
    'gramWeight',
    'fabricWidth',
    'colors',
    'purchaseUnitId',
    'processUnitId',
    'shrinkWarp',
    'shrinkWeft',
    'lossRate',
  ],
  年份季节: ['seasons'],
  规格明细: ['specifications'],
  货位: ['locations'],
  辅助单位: ['units'],
  成分明细: ['composition'],
  扩展属性: ['attributes'],
  风险评估: ['risks'],
  采购与库存: ['supplierName', 'supplierCode', 'costPrice', 'purchasePrice', 'netPrice', 'minOrder', 'leadDays', 'safetyStock'],
  业务关联: materialLinks.map(({ key }) => key),
  图片列表: ['imageIds'],
  附件与备注: ['attachmentIds', 'remark'],
};
const groups: Record<string, Record<string, string[]>> = {
  materialItem: material,
  materialAccessory: material,
  basicCountry: {
    地区信息: ['name', 'parentId', 'shortCode', 'enName', 'sortOrder', 'categoryIdentification'],
    产地证明与标签: ['gspFormName', 'gspFormNo', 'mainLabel', 'washedLabel', 'sizeLabel', 'listingLabel', 'tagCategory'],
    多语言名称: languages,
  },
  basicFreight: { 计价条件: ['name', 'supplierId', 'transportId', 'depart', 'destination', 'beginDate', 'endDate', 'minQty', 'maxQty', 'unit', 'price', 'arrivalDays', 'remark', 'currencyId'] },
  basicTrade: { 费用档案: ['name', 'tradeKind', 'parentId', 'transportId', 'price', 'unit', 'nameEn', 'sortOrder', 'remark'] },
  basicTransport: { 运输方式: ['name', 'arrivalDays', 'remark'] },
  basicDeliveryAddress: {
    收货信息: ['code', 'name', 'shortName', 'factoryDeliveryAddress', 'address', 'linkName', 'linkTel', 'postalCode', 'fax', 'remark'],
    多语言: ['nameEn', 'addressEn', 'nameJa', 'addressJa'],
  },
  basicDeliveryCategory: { 分类信息: ['code', 'name', 'parentId'] },
  basicDeliveryCompany: {
    公司信息: ['code', 'name', 'categoryId', 'shortName', 'linkName', 'linkTel', 'address', 'remark'],
    英文资料与印章: ['nameEn', 'addressEn', 'bim', 'tin', 'sealFileId'],
  },
  partnerSupplierAddress: {
    联系地址: ['supplierId', 'name', 'linkAddress', 'linkName', 'linkTel', 'email', 'faxNumber', 'otherAddress', 'remark'],
    交付与结算: [
      'countryId',
      'placeOrigin',
      'purchasePeriod',
      'deliveryType',
      'payType',
      'invoiceType',
      'taxRate',
      'currencyId',
      'exchangeRate',
      'standardMoney',
      'voucherSubjectName',
      'covenantName',
    ],
    收款账户: ['payee', 'bankName', 'bankAccount', 'bankAccountTwo', 'alipayAccount', 'creditCode', 'enterpriseTaxNumber'],
  },
  basicCovenant: {"条款信息": ["name", "covenantType", "payType", "defaultFlag", "covenant"], "多语言": ["covenantTw", "covenantEn"]},
  basicBankAccount: {"银行账号": ["name", "bankName", "bankAccount", "accountOwner", "creditLimit", "voucherSubjectName", "remark"]},
  productStandard: {"执行标准": ["name", "standard", "safe"]},
  basicWarehouse: {
    基本信息: [
      'parentId',
      'code',
      'name',
      'type',
      'warehouseType',
      'customerId',
      'companyId',
      'departmentId',
      'produceUnit',
      'floor',
      'heavyGoodsMaxLayerNo',
      'warehouseInId',
      'locationInId',
      'remark',
      'enabled',
    ],
    库存与业务: Object.keys(warehouseFlags).filter((field) => field !== 'enabled'),
    外部编号: ['jstWarehouseMainCode', 'jstWarehouseCode', 'oracleNsErpId'],
  },
  basicCompany: {
    公司信息: ['name', 'code', 'shortName', 'companyAddress', 'linkName', 'linkTel'],
    结算与开票: ['currencyId', 'settleCurrencyId', 'multipleVouchers', 'taxNo', 'bankName', 'bankAccount', 'bankAddress'],
    公司印章: ['sealFileId'],
    多语言名称: languages,
  },
  materialCategory: {
    分类信息: ['code', 'name', 'parentId', 'kindId', 'sortOrder', 'remark'],
    检验与管理: [
      'inspectionFree',
      'shelfLife',
      'qualifiedLine',
      'weaveType',
      'inspectionMinutes',
      'readyMaterials',
      'seasonal',
      'fancyShape',
      'sizeRuleType',
    ],
    多语言名称: languages,
  },
};

// 页签只负责筛选已授权分区。表单仍由各档案控制字段读写、数据加载和提交。
export function useArchiveTabs(resource: string, visible: (key: string, label?: string) => boolean) {
  const definition = groups[resource] ?? {};
  const tabs = computed(() => Object.keys(definition).filter((label) => definition[label].some(key => visible(key, label))));
  const tab = ref('');
  const resetTab = () => {
    tab.value = tabs.value[0] ?? '';
  };
  watch(
    tabs,
    (list) => {
      if (!list.includes(tab.value)) resetTab();
    },
    { immediate: true, flush: 'sync' }
  );
  function revealField(key: string) {
    const target = tabs.value.find((label) => definition[label].includes(key));
    if (target && visible(key)) tab.value = target;
  }
  return { tab, tabs, resetTab, revealField };
}
