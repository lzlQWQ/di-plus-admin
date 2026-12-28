/*
 * 客户档案枚举、字典编码与导入模板列常量（已展开注册至 src/constants/index.ts）
 *
 * @author lzl
 * @since 2026-12-23
 */
import type { EnumDefinition } from '/@/types/enum';

/** 客户启停状态枚举：0 停用、1 启用 */
export const CUSTOMER_STATUS_ENUM: EnumDefinition<number> = {
  DISABLED: { value: 0, desc: '停用', color: 'default' },
  ENABLED: { value: 1, desc: '启用', color: 'success' },
};

/** 客户启停状态静态下拉选项 */
export const CUSTOMER_STATUS_OPTIONS = [
  { value: CUSTOMER_STATUS_ENUM.ENABLED.value, desc: CUSTOMER_STATUS_ENUM.ENABLED.desc },
  { value: CUSTOMER_STATUS_ENUM.DISABLED.value, desc: CUSTOMER_STATUS_ENUM.DISABLED.desc },
];

/** 客户业务审核状态枚举：0 未审核、1 已审核 */
export const CUSTOMER_AUDIT_STATE_ENUM: EnumDefinition<number> = {
  UNCHECKED: { value: 0, desc: '未审核', color: 'default' },
  CHECKED: { value: 1, desc: '已审核', color: 'green' },
};

/** 客户财务审核状态枚举：0 未财审、1 已财审 */
export const CUSTOMER_FINANCE_STATE_ENUM: EnumDefinition<number> = {
  UNCHECKED: { value: 0, desc: '未财审', color: 'default' },
  CHECKED: { value: 1, desc: '已财审', color: 'green' },
};

/** 客户通用 0/1 开关标志枚举 */
export const CUSTOMER_YES_NO_ENUM: EnumDefinition<number> = {
  NO: { value: 0, desc: '否', color: 'default' },
  YES: { value: 1, desc: '是', color: 'processing' },
};

/** 列表查询区审核状态单选组选项（映射到 checkState / financeState） */
export const CUSTOMER_AUDIT_FILTER_OPTIONS = [
  { value: 'all', label: '全部' },
  { value: 'unchecked', label: '未审核' },
  { value: 'checked', label: '已审核' },
  { value: 'financeChecked', label: '已财审' },
] as const;

export type CustomerAuditFilterValue = (typeof CUSTOMER_AUDIT_FILTER_OPTIONS)[number]['value'];

/** 客户档案关联 17 个平台字典目录编码（4 个复用 partner_* + 13 个 customer_*） */
export const CUSTOMER_DICT_CODES = {
  // 4 个复用既有往来单位字典
  PAY_TYPE: 'partner_pay_type',
  TAX_RATE: 'partner_tax_rate',
  DELIVERY_TYPE: 'partner_delivery_type',
  FACTORY_CERT_REQUIRE: 'partner_factory_cert_require',
  // 13 个客户档案专属字典（与 V20261223.18__customer_dictionaries.sql 严格对齐）
  CUSTOMER_GRADE: 'customer_grade',
  CUSTOMER_TYPE: 'customer_type',
  FREIGHT_PAYMENT_TYPE: 'customer_freight_pay_type',
  RECEIVE_TYPE: 'customer_receive_type',
  PRICE_TYPE: 'customer_price_type',
  TRADE_MODE: 'customer_trade_mode',
  ORDER_TYPE_PREFERENCE: 'customer_order_preference',
  MAIN_SALES_CHANNELS: 'customer_sales_channel',
  PRICE_TIER: 'customer_price_tier',
  QUANTITY_TIER: 'customer_quantity_tier',
  CREDIT_INSURANCE_STATUS: 'customer_credit_ins_status',
  INTL_TRADE_PAY_METHOD: 'customer_intl_pay_method',
  INSPECTION_REQUIREMENTS: 'customer_inspection_req',
} as const;

/** 客户档案普通 Excel 导入列顺序（末尾扩展多地址，兼容旧模板） */
export const CUSTOMER_IMPORT_COLUMN_DEFS = [
  { field: 'code', title: '客户编号', width: 160 },
  { field: 'shortName', title: '客户简称', width: 150 },
  { field: 'salesmanName', title: '业务员', width: 130 },
  { field: 'name', title: '客户全称', width: 200 },
  { field: 'contactName', title: '联系人', width: 130 },
  { field: 'delayDays', title: '交期延后（天）', width: 140 },
  { field: 'contactPhone', title: '联系电话', width: 150 },
  { field: 'address', title: '联系地址', width: 220 },
  { field: 'parentCompanyName', title: '总公司', width: 180 },
  { field: 'creditLimit', title: '授信额度', width: 140 },
  { field: 'brandNames', title: '品牌', width: 180 },
  { field: 'customerGrade', title: '客户等级', width: 130 },
  { field: 'payType', title: '付款方式', width: 140 },
  { field: 'email', title: '邮箱地址', width: 180 },
  { field: 'englishAddress', title: '英文联系地址', width: 220 },
  { field: 'remark', title: '备注', width: 200 },
  { field: 'taxRate', title: '税率%', width: 120 },
  { field: 'fabricWasteRate', title: '面料损耗率%', width: 140 },
  { field: 'accessoryWasteRate', title: '辅料损耗率%', width: 140 },
  { field: 'receivableRate', title: '预收比例%', width: 130 },
  { field: 'receivableDays', title: '预收天数', width: 120 },
  { field: 'isSubGenMps', title: '按子款生成制单', width: 150 },
  { field: 'countryName', title: '所属国家地区', width: 160 },
  { field: 'defaultCurrencyName', title: '默认币种', width: 180 },
  { field: 'warehouseName', title: '默认仓库', width: 180 },
  { field: 'voucherSubjectName', title: '凭证科目', width: 180 },
  { field: 'mainCategories', title: '主营分类', width: 180 },
  { field: 'shippingAddress', title: '收货地址明细', width: 300 },
  { field: 'shippingPreferred', title: '默认收货行号', width: 150 },
] as const;

/** 客户档案 6 列多语言 Excel 导入列顺序 */
export const CUSTOMER_TRANSLATION_IMPORT_COLUMN_DEFS = [
  { field: 'code', title: '编码', width: 160 },
  { field: 'name', title: '名称', width: 200 },
  { field: 'nameTw', title: '繁体中文', width: 200 },
  { field: 'nameEn', title: '英语', width: 220 },
  { field: 'nameVi', title: '越南语', width: 220 },
  { field: 'nameJa', title: '日语', width: 220 },
] as const;

export default {
  CUSTOMER_STATUS_ENUM,
  CUSTOMER_AUDIT_STATE_ENUM,
  CUSTOMER_FINANCE_STATE_ENUM,
  CUSTOMER_YES_NO_ENUM,
};
