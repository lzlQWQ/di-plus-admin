import { getDownload, postRequest } from '/@/lib/axios';
import type { MaterialLink } from '/@/constants/business/material/item/item-const';
import type { ExcelImportApi, ExcelImportRowDTO, ExcelImportColumn, ExcelImportResultVO } from '/@/components/support/excel-import/types';

export type ArchiveRow = Record<
  | MaterialLink['excel']
  | 'address'
  | 'addressEn'
  | 'addressJa'
  | 'alipayAccount'
  | 'transportId'
  | 'depart'
  | 'destination'
  | 'beginDate'
  | 'endDate'
  | 'minQty'
  | 'maxQty'
  | 'price'
  | 'arrivalDays'
  | 'bankAccountTwo'
  | 'bim'
  | 'countryId'
  | 'covenantName'
  | 'creditCode'
  | 'currencyId'
  | 'deliveryType'
  | 'email'
  | 'enterpriseTaxNumber'
  | 'exchangeRate'
  | 'factoryDeliveryAddress'
  | 'fax'
  | 'faxNumber'
  | 'invoiceType'
  | 'linkAddress'
  | 'otherAddress'
  | 'parentId'
  | 'payType'
  | 'payee'
  | 'placeOrigin'
  | 'postalCode'
  | 'purchasePeriod'
  | 'sealFileId'
  | 'standardMoney'
  | 'taxRate'
  | 'tin'
  | 'voucherSubjectName'
  | 'accountOwner'
  | 'covenant'
  | 'covenantEn'
  | 'covenantTw'
  | 'covenantType'
  | 'creditLimit'
  | 'defaultFlag'
  | 'safe'
  | 'standard'
  | 'shortName'
  | 'linkName'
  | 'linkTel'
  | 'companyAddress'
  | 'currency'
  | 'settleCurrency'
  | 'multipleVouchers'
  | 'taxNo'
  | 'bankName'
  | 'bankAccount'
  | 'bankAddress'
  | 'nameEn'
  | 'nameTw'
  | 'nameVi'
  | 'nameJa'
  | 'setFlag'
  | 'splitBrandFlag'
  | 'categoryId'
  | 'styleId'
  | 'designNo'
  | 'designer'
  | 'designDescription'
  | 'unitId'
  | 'productYear'
  | 'seasonId'
  | 'seriesId'
  | 'waveId'
  | 'genderId'
  | 'theme'
  | 'sampleStageId'
  | 'sizeGroupId'
  | 'productionType'
  | 'technologistId'
  | 'markerMakerId'
  | 'patternMakerId'
  | 'draftsmanId'
  | 'productionMinutes'
  | 'fabricSeriesId'
  | 'composition1'
  | 'composition2'
  | 'composition3'
  | 'washing'
  | 'executionStandard'
  | 'safetyCategory'
  | 'description'
  | 'referenceUrl'
  | 'tagPrice'
  | 'outPrice'
  | 'processingPrice'
  | 'developmentPrice'
  | 'bulkPrice'
  | 'brands'
  | 'sizes'
  | 'images'
  | 'parts'
  | 'materials'
  | 'measurements'
  | 'crafts'
  | 'operations'
  | 'attachments'
  | 'factories'
  | 'name'
  | 'code'
  | 'parentCode'
  | 'kind'
  | 'unit'
  | 'processUnit'
  | 'specs'
  | 'colors'
  | 'units'
  | 'seasons'
  | 'composition'
  | 'elements'
  | 'gramWeight'
  | 'fabricWidth'
  | 'shrinkWarp'
  | 'shrinkWeft'
  | 'lossRate'
  | 'supplierId'
  | 'supplierName'
  | 'supplierCode'
  | 'costPrice'
  | 'purchasePrice'
  | 'netPrice'
  | 'minOrder'
  | 'leadDays'
  | 'safetyStock'
  | 'attributes'
  | 'risks'
  | 'imageIds'
  | 'attachmentIds'
  | 'remark'
  | 'disabledFlag',
  string
>;

const materialLinkColumns: ExcelImportColumn<ArchiveRow>[] = [
  { field: 'voucherSubjectCode', title: '凭证科目编码' },
  { field: 'bindItemCode', title: '绑定款号编码' },
  { field: 'clothingCategoryCode', title: '成衣分类编码' },
  { field: 'customerCodes', title: '适用客户编码', editor: 'slot' },
];

export const archives = {
  productItem: {
    title: '款号',
    api: {
      downloadTemplate: () => getDownload('/admin/product/item/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/product/item/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/product/item/imports', { rows })),
    },
    permission: 'product:item',
    columns: [
      { field: 'nameEn', title: '英文名' },
      { field: 'nameTw', title: '繁体中文名' },
      { field: 'nameVi', title: '越南语名' },
      { field: 'nameJa', title: '日文名' },
      { field: 'setFlag', title: '套装标记' },
      { field: 'splitBrandFlag', title: '品牌分规格标记' },
      { field: 'categoryId', title: '款号分类ID' },
      { field: 'styleId', title: '风格ID' },
      { field: 'designNo', title: '设计款号' },
      { field: 'designer', title: '设计师' },
      { field: 'designDescription', title: '设计说明' },
      { field: 'unitId', title: '计量单位' },
      { field: 'productYear', title: '产品年份' },
      { field: 'seasonId', title: '季节' },
      { field: 'seriesId', title: '系列' },
      { field: 'waveId', title: '波段' },
      { field: 'genderId', title: '适用性别' },
      { field: 'theme', title: '主题' },
      { field: 'sampleStageId', title: '样衣阶段' },
      { field: 'sizeGroupId', title: '尺码组ID' },
      { field: 'productionType', title: '生产类型' },
      { field: 'technologistId', title: '工艺师' },
      { field: 'markerMakerId', title: '排版师' },
      { field: 'patternMakerId', title: '打版师' },
      { field: 'draftsmanId', title: '绘图师' },
      { field: 'productionMinutes', title: '生产工时（分钟/计量单位）' },
      { field: 'fabricSeriesId', title: '面料系列' },
      { field: 'composition1', title: '成分说明 1' },
      { field: 'composition2', title: '成分说明 2' },
      { field: 'composition3', title: '成分说明 3' },
      { field: 'washing', title: '洗涤说明' },
      { field: 'executionStandard', title: '执行标准' },
      { field: 'safetyCategory', title: '安全类别' },
      { field: 'description', title: '款号说明' },
      { field: 'referenceUrl', title: '参考链接' },
      { field: 'remark', title: '备注' },
      { field: 'tagPrice', title: '吊牌价（元）' },
      { field: 'outPrice', title: '出货价（元）' },
      { field: 'costPrice', title: '成本价（元）' },
      { field: 'processingPrice', title: '指定加工单价（元）' },
      { field: 'developmentPrice', title: '开发核价（元，手填）' },
      { field: 'bulkPrice', title: '大货核价（元，手填）' },
      { field: 'brands', title: '款号品牌明细' },
      { field: 'colors', title: '款色明细' },
      { field: 'sizes', title: '款码明细' },
      { field: 'images', title: '款号图片明细' },
      { field: 'parts', title: '套装组成明细' },
      { field: 'materials', title: '面辅料用量' },
      { field: 'measurements', title: '尺寸表' },
      { field: 'crafts', title: '工艺说明' },
      { field: 'operations', title: '二次工艺' },
      { field: 'attachments', title: '技术附件' },
      { field: 'factories', title: '指定加工厂' },
    ],
  },
  basicFreight: {
    title: '分段运价',
    api: {
      downloadTemplate: () => getDownload('/admin/basic/freight/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/basic/freight/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/basic/freight/imports', { rows })),
    },
    permission: 'basic:freight',
    columns: [
      { field: 'name', title: '运价名称' },
      { field: 'supplierId', title: '供应商编码' },
      { field: 'transportId', title: '运输方式' },
      { field: 'depart', title: '出发地' },
      { field: 'destination', title: '目的地' },
      { field: 'beginDate', title: '生效日期' },
      { field: 'endDate', title: '截止日期' },
      { field: 'minQty', title: '起始数量' },
      { field: 'maxQty', title: '截止数量' },
      { field: 'unit', title: '计价单位' },
      { field: 'price', title: '单价' },
      { field: 'arrivalDays', title: '运输天数' },
      { field: 'remark', title: '备注' },
      { field: 'currencyId', title: '报价币种' },
    ],
  },
  basicTransport: {
    title: '运输方式',
    api: {
      downloadTemplate: () => getDownload('/admin/basic/transport/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/basic/transport/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/basic/transport/imports', { rows })),
    },
    permission: 'basic:transport',
    columns: [
      { field: 'name', title: '运输方式' },
      { field: 'arrivalDays', title: '到货天数' },
      { field: 'remark', title: '备注' },
    ],
  },
  basicDeliveryAddress: {
    title: '送货地址',
    api: {
      downloadTemplate: () => getDownload('/admin/basic/delivery-address/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/basic/delivery-address/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/basic/delivery-address/imports', { rows })),
    },
    permission: 'basic:deliveryaddress',
    columns: [
      { field: 'code', title: '地址编码' },
      { field: 'name', title: '地址名称' },
      { field: 'shortName', title: '简称' },
      { field: 'address', title: '送货地址' },
      { field: 'linkName', title: '联系人' },
      { field: 'linkTel', title: '联系电话' },
      { field: 'fax', title: '传真' },
      { field: 'postalCode', title: '邮编' },
      { field: 'factoryDeliveryAddress', title: '工厂送货地址' },
      { field: 'nameEn', title: '英文名称' },
      { field: 'addressEn', title: '英文地址' },
      { field: 'nameJa', title: '日文名称' },
      { field: 'addressJa', title: '日文地址' },
      { field: 'remark', title: '备注' },
    ],
  },
  basicDeliveryCategory: {
    title: '送货公司分类',
    api: {
      downloadTemplate: () => getDownload('/admin/basic/delivery-category/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/basic/delivery-category/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/basic/delivery-category/imports', { rows })),
    },
    permission: 'basic:deliverycategory',
    columns: [
      { field: 'code', title: '分类编码' },
      { field: 'name', title: '分类名称' },
      { field: 'parentId', title: '上级分类' },
    ],
  },
  basicDeliveryCompany: {
    title: '送货公司',
    api: {
      downloadTemplate: () => getDownload('/admin/basic/delivery-company/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/basic/delivery-company/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/basic/delivery-company/imports', { rows })),
    },
    permission: 'basic:deliverycompany',
    columns: [
      { field: 'code', title: '公司编码' },
      { field: 'name', title: '公司名称' },
      { field: 'categoryId', title: '公司分类' },
      { field: 'shortName', title: '简称' },
      { field: 'linkName', title: '联系人' },
      { field: 'linkTel', title: '联系电话' },
      { field: 'address', title: '公司地址' },
      { field: 'nameEn', title: '英文名称' },
      { field: 'addressEn', title: '英文地址' },
      { field: 'bim', title: '商业识别号（BIM）' },
      { field: 'tin', title: '税号（TIN）' },
      { field: 'remark', title: '备注' },
    ],
  },
  partnerSupplierAddress: {
    title: '供应商地址',
    api: {
      downloadTemplate: () => getDownload('/admin/partner/supplier-address/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/partner/supplier-address/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/partner/supplier-address/imports', { rows })),
    },
    permission: 'partner:supplieraddress',
    columns: [
      { field: 'supplierId', title: '供应商' },
      { field: 'name', title: '地址名称' },
      { field: 'linkAddress', title: '联系地址' },
      { field: 'linkName', title: '联系人' },
      { field: 'linkTel', title: '联系电话' },
      { field: 'email', title: '邮箱' },
      { field: 'faxNumber', title: '传真' },
      { field: 'otherAddress', title: '其他地址' },
      { field: 'countryId', title: '国家地区' },
      { field: 'placeOrigin', title: '产地' },
      { field: 'purchasePeriod', title: '采购周期（天）' },
      { field: 'deliveryType', title: '交付方式' },
      { field: 'payType', title: '付款方式' },
      { field: 'invoiceType', title: '开票类型' },
      { field: 'taxRate', title: '税率（%）' },
      { field: 'currencyId', title: '币种' },
      { field: 'exchangeRate', title: '汇率' },
      { field: 'standardMoney', title: '本位币' },
      { field: 'payee', title: '收款人' },
      { field: 'bankName', title: '开户银行' },
      { field: 'bankAccount', title: '银行账号' },
      { field: 'bankAccountTwo', title: '银行账号二' },
      { field: 'alipayAccount', title: '支付宝账号' },
      { field: 'creditCode', title: '信用代码' },
      { field: 'enterpriseTaxNumber', title: '企业税号' },
      { field: 'voucherSubjectName', title: '凭证科目' },
      { field: 'covenantName', title: '合同约定' },
      { field: 'remark', title: '备注' },
    ],
  },
  basicCovenant: {
    title: '合同条款',
    api: {
      downloadTemplate: () => getDownload('/admin/basic/covenant/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/basic/covenant/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/basic/covenant/imports', { rows })),
    },
    permission: 'basic:covenant',
    columns: [
      { field: 'name', title: '条款名称' },
      { field: 'covenantType', title: '适用单据' },
      { field: 'payType', title: '付款方式' },
      { field: 'defaultFlag', title: '默认条款' },
      { field: 'covenant', title: '条款正文' },
      { field: 'covenantTw', title: '繁体正文' },
      { field: 'covenantEn', title: '英文正文' },
    ],
  },
  basicBankAccount: {
    title: '银行账号',
    api: {
      downloadTemplate: () => getDownload('/admin/basic/bank-account/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/basic/bank-account/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/basic/bank-account/imports', { rows })),
    },
    permission: 'basic:bankaccount',
    columns: [
      { field: 'name', title: '账户简称' },
      { field: 'bankName', title: '开户银行' },
      { field: 'bankAccount', title: '银行账号' },
      { field: 'accountOwner', title: '账户户名' },
      { field: 'creditLimit', title: '授信额度' },
      { field: 'voucherSubjectName', title: '凭证科目' },
      { field: 'remark', title: '备注' },
    ],
  },
  productStandard: {
    title: '执行标准',
    api: {
      downloadTemplate: () => getDownload('/admin/product/standard/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/product/standard/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/product/standard/imports', { rows })),
    },
    permission: 'product:standard',
    columns: [
      { field: 'name', title: '标准名称' },
      { field: 'standard', title: '执行标准' },
      { field: 'safe', title: '安全类别' },
    ],
  },
  basicCompany: {
    title: '公司',
    api: {
      downloadTemplate: () => getDownload('/admin/basic/company/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/basic/company/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/basic/company/imports', { rows })),
    },
    permission: 'basic:company',
    columns: [
      { field: 'shortName', title: '简称' },
      { field: 'linkName', title: '联系人' },
      { field: 'linkTel', title: '联系电话' },
      { field: 'companyAddress', title: '公司地址' },
      { field: 'currency', title: '本位币' },
      { field: 'settleCurrency', title: '委外结算币种' },
      { field: 'multipleVouchers', title: '多张凭证' },
      { field: 'taxNo', title: '税号' },
      { field: 'bankName', title: '开户银行' },
      { field: 'bankAccount', title: '银行账号' },
      { field: 'bankAddress', title: '开户地址' },
      { field: 'nameEn', title: '英文名' },
      { field: 'nameTw', title: '繁体中文名' },
      { field: 'nameJa', title: '日文名' },
      { field: 'nameVi', title: '越南语名' },
    ],
  },
  productBrand: {
    title: '品牌',
    api: {
      downloadTemplate: () => getDownload('/admin/product/brand/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/product/brand/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/product/brand/imports', { rows })),
    },
    permission: 'product:brand',
    columns: [],
  },
  productCategory: {
    title: '款号分类',
    api: {
      downloadTemplate: () => getDownload('/admin/product/category/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/product/category/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/product/category/imports', { rows })),
    },
    permission: 'product:category',
    columns: [{ field: 'parentCode', title: '上级分类编码' }],
  },
  productColorCategory: {
    title: '颜色分类',
    api: {
      downloadTemplate: () => getDownload('/admin/product/color-category/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/product/color-category/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/product/color-category/imports', { rows })),
    },
    permission: 'product:color',
    columns: [{ field: 'parentCode', title: '上级分类编码' }],
  },
  productColor: {
    title: '颜色',
    api: {
      downloadTemplate: () => getDownload('/admin/product/color/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/product/color/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/product/color/imports', { rows })),
    },
    permission: 'product:color',
    columns: [{ field: 'parentCode', title: '分类编码' }],
  },
  productSizeGroup: {
    title: '尺码组',
    api: {
      downloadTemplate: () => getDownload('/admin/product/size-group/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/product/size-group/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/product/size-group/imports', { rows })),
    },
    permission: 'product:sizeGroup',
    columns: [],
  },
  productSize: {
    title: '尺码',
    api: {
      downloadTemplate: () => getDownload('/admin/product/size/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/product/size/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/product/size/imports', { rows })),
    },
    permission: 'product:sizeGroup',
    columns: [{ field: 'parentCode', title: '尺码组编码' }],
  },
  materialCategory: {
    title: '物料分类',
    api: {
      downloadTemplate: () => getDownload('/admin/material/category/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/material/category/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/material/category/imports', { rows })),
    },
    permission: 'material:category',
    columns: [
      { field: 'parentCode', title: '上级分类编码' },
      { field: 'kind', title: '物料类型' },
    ],
  },
  materialItem: {
    title: '面料',
    api: {
      downloadTemplate: () => getDownload('/admin/material/item/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/material/item/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/material/item/imports', { rows })),
    },
    permission: 'material:item',
    columns: [
      { field: 'parentCode', title: '分类编码' },
      { field: 'unit', title: '计量单位' },
      { field: 'processUnit', title: '工艺单位' },
      { field: 'specs', title: '规格明细' },
      { field: 'colors', title: '颜色色号' },
      { field: 'units', title: '辅助单位' },
      { field: 'seasons', title: '年份季节' },
      { field: 'composition', title: '成分摘要' },
      { field: 'elements', title: '成分明细' },
      { field: 'gramWeight', title: '克重（g/㎡）' },
      { field: 'fabricWidth', title: '幅宽（cm）' },
      { field: 'shrinkWarp', title: '经缩率（%）' },
      { field: 'shrinkWeft', title: '纬缩率（%）' },
      { field: 'lossRate', title: '损耗率（%）' },
      { field: 'supplierName', title: '供应商' },
      { field: 'supplierCode', title: '供应商料号' },
      { field: 'costPrice', title: '成本价' },
      { field: 'purchasePrice', title: '含税采购价' },
      { field: 'netPrice', title: '未税采购价' },
      { field: 'minOrder', title: '起订量' },
      { field: 'leadDays', title: '采购周期（天）' },
      { field: 'safetyStock', title: '安全库存' },
      { field: 'attributes', title: '扩展属性' },
      { field: 'risks', title: '风险评估' },
      { field: 'imageIds', title: '物料图片' },
      { field: 'attachmentIds', title: '附件' },
      { field: 'remark', title: '备注' },
      { field: 'disabledFlag', title: '状态' },
      { field: 'supplierId', title: '供应商档案ID' },
      ...materialLinkColumns,
    ],
  },
  materialAccessory: {
    title: '辅料',
    api: {
      downloadTemplate: () => getDownload('/admin/material/accessory/import-template'),
      importExcel: (file: File) => result(postRequest('/admin/material/accessory/imports/excel', upload(file))),
      importRows: (rows: ExcelImportRowDTO<ArchiveRow>[]) => result(postRequest('/admin/material/accessory/imports', { rows })),
    },
    permission: 'material:accessory',
    columns: [
      { field: 'parentCode', title: '分类编码' },
      { field: 'unit', title: '计量单位' },
      { field: 'processUnit', title: '工艺单位' },
      { field: 'specs', title: '规格明细' },
      { field: 'colors', title: '颜色色号' },
      { field: 'units', title: '辅助单位' },
      { field: 'seasons', title: '年份季节' },
      { field: 'composition', title: '成分摘要' },
      { field: 'elements', title: '成分明细' },
      { field: 'gramWeight', title: '克重（g/㎡）' },
      { field: 'fabricWidth', title: '幅宽（cm）' },
      { field: 'shrinkWarp', title: '经缩率（%）' },
      { field: 'shrinkWeft', title: '纬缩率（%）' },
      { field: 'lossRate', title: '损耗率（%）' },
      { field: 'supplierName', title: '供应商' },
      { field: 'supplierCode', title: '供应商料号' },
      { field: 'costPrice', title: '成本价' },
      { field: 'purchasePrice', title: '含税采购价' },
      { field: 'netPrice', title: '未税采购价' },
      { field: 'minOrder', title: '起订量' },
      { field: 'leadDays', title: '采购周期（天）' },
      { field: 'safetyStock', title: '安全库存' },
      { field: 'attributes', title: '扩展属性' },
      { field: 'risks', title: '风险评估' },
      { field: 'imageIds', title: '物料图片' },
      { field: 'attachmentIds', title: '附件' },
      { field: 'remark', title: '备注' },
      { field: 'disabledFlag', title: '状态' },
      { field: 'supplierId', title: '供应商档案ID' },
      ...materialLinkColumns,
    ],
  },
} satisfies Record<string, { title: string; api: ExcelImportApi<ArchiveRow>; permission: string; columns: ExcelImportColumn<ArchiveRow>[] }>;

function upload(file: File) {
  const body = new FormData();
  body.append('file', file);
  return body;
}

async function result(request: ReturnType<typeof postRequest>) {
  return (await request).data as ExcelImportResultVO<ArchiveRow>;
}
