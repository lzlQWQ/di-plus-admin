import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import type { FieldSpec, CatalogRow } from '../product/catalog';
import type { CommonSelectType } from '/@/components/system/common-select/loaders';

export interface DeliveryField extends FieldSpec {
  group: string;
  max?: number;
  kind?: 'int' | 'bool' | 'tax' | 'rate' | 'date' | 'price' | 'tradeKind' | 'ref' | 'file';
  source?: CommonSelectType;
  label?: keyof CatalogRow;
}

export const tradeKinds = ['港口', '港杂费', '船东', '运费', '进口费用', '出口费用', '外贸费用'].map((value) => ({ value }));

export const covenantTypes = ['面料采购单', '辅料采购单', '预付款单', '外协加工单', '成品外购单', '物料加工单'].map((value) => ({ value }));

export const deliveryArchives = {
  basicCovenant: {
    tableId: TABLE_ID_CONST.BUSINESS.BASIC_COVENANT,
    businessType: 309,
    keyword: '条款 / 单据 / 付款方式',
    fields: [
      { key: 'name', title: '条款名称', group: '条款信息', required: true, max: 160 },
      { key: 'covenantType', title: '适用单据', group: '条款信息', required: true, max: 40 },
      { key: 'payType', title: '付款方式', group: '条款信息', max: 80 },
      { key: 'defaultFlag', title: '默认条款', group: '条款信息', kind: 'bool' },
      { key: 'covenant', title: '条款正文', group: '条款信息', required: true, max: 8000 },
      { key: 'covenantTw', title: '繁体正文', group: '多语言', max: 8000 },
      { key: 'covenantEn', title: '英文正文', group: '多语言', max: 8000 },
    ],
  },
  basicBankAccount: {
    tableId: TABLE_ID_CONST.BUSINESS.BASIC_BANK_ACCOUNT,
    businessType: 310,
    keyword: '简称 / 开户行 / 户名',
    fields: [
      { key: 'name', title: '账户简称', group: '银行账号', required: true, max: 100 },
      { key: 'bankName', title: '开户银行', group: '银行账号', required: true, max: 160 },
      { key: 'bankAccount', title: '银行账号', group: '银行账号', required: true, max: 100 },
      { key: 'accountOwner', title: '账户户名', group: '银行账号', max: 160 },
      { key: 'creditLimit', title: '授信额度', group: '银行账号', kind: 'rate' },
      { key: 'voucherSubjectName', linkedId: 'voucherSubjectId', title: '凭证科目', group: '银行账号', max: 160 },
      { key: 'remark', title: '备注', group: '银行账号', max: 500 },
    ],
  },
  productStandard: {
    tableId: TABLE_ID_CONST.BUSINESS.PRODUCT_STANDARD,
    businessType: 311,
    keyword: '名称 / 标准 / 安全类别',
    fields: [
      { key: 'name', title: '标准名称', group: '执行标准', required: true, max: 160 },
      { key: 'standard', title: '执行标准', group: '执行标准', required: true, max: 300 },
      { key: 'safe', title: '安全类别', group: '执行标准', max: 160, required: true },
    ],
  },

  basicFreight: {
    tableId: TABLE_ID_CONST.BUSINESS.BASIC_FREIGHT,
    businessType: 1038,
    keyword: '名称 / 出发地 / 目的地',
    fields: [
      { key: 'name', title: '运价名称', group: '计价条件', required: true, max: 100 },
      { key: 'supplierId', title: '供应商', group: '计价条件', required: true, kind: 'ref', source: 'freightSupplier', label: 'supplierName' },
      { key: 'transportId', title: '运输方式', group: '计价条件', required: true, kind: 'ref', source: 'basicTransport', label: 'transportName' },
      { key: 'depart', title: '出发地', group: '计价条件', required: true, max: 100 },
      { key: 'destination', title: '目的地', group: '计价条件', required: true, max: 100 },
      { key: 'beginDate', title: '生效日期', group: '计价条件', required: true, kind: 'date' },
      { key: 'endDate', title: '截止日期', group: '计价条件', required: true, kind: 'date' },
      { key: 'minQty', title: '起始数量', group: '计价条件', required: true, kind: 'int' },
      { key: 'maxQty', title: '截止数量', group: '计价条件', required: true, kind: 'int' },
      { key: 'unit', title: '计价单位', group: '计价条件', required: true, max: 20 },
      { key: 'price', title: '单价', group: '计价条件', required: true, kind: 'price' },
      { key: 'arrivalDays', title: '运输天数', group: '计价条件', kind: 'int' },
      { key: 'remark', title: '备注', group: '计价条件', max: 500 },
      { key: 'currencyId', title: '报价币种', group: '计价条件', kind: 'ref', source: 'basicCurrency', label: 'currencyName' },
    ],
  },
  basicTrade: {
    tableId: TABLE_ID_CONST.BUSINESS.BASIC_TRADE,
    businessType: 1138,
    keyword: '名称 / 类别 / 备注',
    fields: [
      { key: 'name', title: '项目名称', group: '费用档案', required: true, max: 100 },
      { key: 'tradeKind', title: '项目类别', group: '费用档案', required: true, kind: 'tradeKind' },
      { key: 'parentId', title: '上级项目', group: '费用档案', kind: 'ref', source: 'basicTrade', label: 'parentName' },
      { key: 'transportId', title: '运输方式', group: '费用档案', kind: 'ref', source: 'basicTransport', label: 'transportName' },
      { key: 'price', title: '费用单价', group: '费用档案', kind: 'price' },
      { key: 'unit', title: '计价单位', group: '费用档案', max: 20 },
      { key: 'nameEn', title: '英文名称', group: '费用档案', max: 160 },
      { key: 'sortOrder', title: '同级顺序', group: '费用档案', kind: 'int' },
      { key: 'remark', title: '备注', group: '费用档案', max: 500 },
    ],
  },
  basicTransport: {
    tableId: TABLE_ID_CONST.BUSINESS.BASIC_TRANSPORT,
    businessType: 304,
    keyword: '运输方式 / 备注',
    fields: [
      { key: 'name', title: '运输方式', group: '运输方式', required: true, max: 100 },
      { key: 'arrivalDays', title: '到货天数', group: '运输方式', kind: 'int' },
      { key: 'remark', title: '备注', group: '运输方式', max: 500 },
    ],
  },
  basicDeliveryAddress: {
    tableId: TABLE_ID_CONST.BUSINESS.BASIC_DELIVERY_ADDRESS,
    businessType: 305,
    keyword: '编码 / 名称 / 地址 / 联系人',
    fields: [
      { key: 'code', title: '地址编码', group: '收货信息', max: 48 },
      { key: 'name', title: '地址名称', group: '收货信息', required: true, max: 160 },
      { key: 'shortName', title: '简称', group: '收货信息', max: 80 },
      { key: 'factoryDeliveryAddress', title: '工厂送货地址', group: '收货信息', kind: 'bool' },
      { key: 'address', title: '送货地址', group: '收货信息', required: true, max: 500 },
      { key: 'linkName', title: '联系人', group: '收货信息', max: 80 },
      { key: 'linkTel', title: '联系电话', group: '收货信息', max: 64 },
      { key: 'postalCode', title: '邮编', group: '收货信息', max: 32 },
      { key: 'fax', title: '传真', group: '收货信息', max: 64 },
      { key: 'remark', title: '备注', group: '收货信息', max: 500 },
      { key: 'nameEn', title: '英文名称', group: '多语言', max: 160 },
      { key: 'addressEn', title: '英文地址', group: '多语言', max: 500 },
      { key: 'nameJa', title: '日文名称', group: '多语言', max: 160 },
      { key: 'addressJa', title: '日文地址', group: '多语言', max: 500 },
    ],
  },
  basicDeliveryCategory: {
    tableId: TABLE_ID_CONST.BUSINESS.BASIC_DELIVERY_CATEGORY,
    businessType: 306,
    keyword: '编码 / 分类名称',
    fields: [
      { key: 'code', title: '分类编码', group: '分类信息', max: 48 },
      { key: 'name', title: '分类名称', group: '分类信息', required: true, max: 100 },
      { key: 'parentId', title: '上级分类', group: '分类信息', kind: 'ref', source: 'basicDeliveryCategory', label: 'parentName' },
    ],
  },
  basicDeliveryCompany: {
    tableId: TABLE_ID_CONST.BUSINESS.BASIC_DELIVERY_COMPANY,
    businessType: 307,
    keyword: '编码 / 公司名称 / 联系人',
    fields: [
      { key: 'code', title: '公司编码', group: '公司信息', max: 48 },
      { key: 'name', title: '公司名称', group: '公司信息', required: true, max: 160 },
      { key: 'categoryId', title: '公司分类', group: '公司信息', kind: 'ref', source: 'basicDeliveryCategory', label: 'categoryName' },
      { key: 'shortName', title: '简称', group: '公司信息', max: 80 },
      { key: 'linkName', title: '联系人', group: '公司信息', max: 80 },
      { key: 'linkTel', title: '联系电话', group: '公司信息', max: 64 },
      { key: 'address', title: '公司地址', group: '公司信息', max: 500 },
      { key: 'remark', title: '备注', group: '公司信息', max: 500 },
      { key: 'nameEn', title: '英文名称', group: '英文资料与印章', max: 160 },
      { key: 'addressEn', title: '英文地址', group: '英文资料与印章', max: 500 },
      { key: 'bim', title: '商业识别号（BIM）', group: '英文资料与印章', max: 80 },
      { key: 'tin', title: '税号（TIN）', group: '英文资料与印章', max: 80 },
      { key: 'sealFileId', title: '公司印章', group: '英文资料与印章', kind: 'file' },
    ],
  },
  partnerSupplierAddress: {
    tableId: TABLE_ID_CONST.BUSINESS.PARTNER_SUPPLIER_ADDRESS,
    businessType: 308,
    keyword: '地址 / 联系人 / 电话',
    fields: [
      { key: 'supplierId', title: '供应商', group: '联系地址', required: true, kind: 'ref', source: 'deliverySupplier', label: 'supplierName' },
      { key: 'name', title: '地址名称', group: '联系地址', max: 160 },
      { key: 'linkAddress', title: '联系地址', group: '联系地址', max: 500 },
      { key: 'linkName', title: '联系人', group: '联系地址', max: 80 },
      { key: 'linkTel', title: '联系电话', group: '联系地址', max: 64 },
      { key: 'email', title: '邮箱', group: '联系地址', max: 160 },
      { key: 'faxNumber', title: '传真', group: '联系地址', max: 64 },
      { key: 'otherAddress', title: '其他地址', group: '联系地址', max: 500 },
      { key: 'remark', title: '备注', group: '联系地址', max: 500 },
      { key: 'countryId', title: '国家地区', group: '交付与结算', kind: 'ref', source: 'basicCountry', label: 'countryName' },
      { key: 'placeOrigin', title: '产地', group: '交付与结算', max: 128 },
      { key: 'purchasePeriod', title: '采购周期（天）', group: '交付与结算', kind: 'int' },
      { key: 'deliveryType', title: '交付方式', group: '交付与结算', max: 80 },
      { key: 'payType', title: '付款方式', group: '交付与结算', max: 80 },
      { key: 'invoiceType', title: '开票类型', group: '交付与结算', max: 80 },
      { key: 'taxRate', title: '税率（%）', group: '交付与结算', kind: 'tax' },
      { key: 'currencyId', title: '币种', group: '交付与结算', kind: 'ref', source: 'basicCurrency', label: 'currencyName' },
      { key: 'exchangeRate', title: '汇率', group: '交付与结算', kind: 'rate' },
      { key: 'standardMoney', title: '本位币', group: '交付与结算', max: 80 },
      { key: 'voucherSubjectName', linkedId: 'voucherSubjectId', title: '凭证科目', group: '交付与结算', max: 128 },
      { key: 'covenantName', linkedId: 'covenantId', title: '合同约定', group: '交付与结算', max: 160 },
      { key: 'payee', title: '收款人', group: '收款账户', max: 100 },
      { key: 'bankName', title: '开户银行', group: '收款账户', max: 160 },
      { key: 'bankAccount', title: '银行账号', group: '收款账户', max: 100 },
      { key: 'bankAccountTwo', title: '银行账号二', group: '收款账户', max: 100 },
      { key: 'alipayAccount', title: '支付宝账号', group: '收款账户', max: 100 },
      { key: 'creditCode', title: '信用代码', group: '收款账户', max: 80 },
      { key: 'enterpriseTaxNumber', title: '企业税号', group: '收款账户', max: 80 },
    ],
  },
} satisfies Record<string, { tableId: number; businessType: number; keyword: string; fields: DeliveryField[] }>;
export type DeliveryResource = keyof typeof deliveryArchives;
