/*
 * 往来单位供应商档案枚举与字典编码常量（由 T7 统一注册至 src/constants/index.ts）
 *
 * @author lzl
 * @since 2026-12-23
 */

/** 持久化值 3 对应面料和辅料，与供方资料一致，避免与筛选项“全部类型”混淆。 */
export const PARTNER_SUPPLIER_TYPE_ENUM = {
  FABRIC: {
    value: 1,
    desc: '面料',
    color: 'blue',
  },
  ACCESSORY: {
    value: 2,
    desc: '辅料',
    color: 'cyan',
  },
  ALL: {
    value: 3,
    desc: '面辅料',
    color: 'geekblue',
  },
} as const;

/** 供应商启停状态枚举：0 停用、1 启用 */
export const PARTNER_SUPPLIER_STATUS_ENUM = {
  DISABLED: {
    value: 0,
    desc: '停用',
    color: 'default',
  },
  ENABLED: {
    value: 1,
    desc: '启用',
    color: 'success',
  },
} as const;

/** 外部系统负责准入的供应商，独立于本地审核状态。 */
export const PARTNER_SUPPLIER_EXTERNAL_MODE_ENUM = {
  DISPLAY: { value: 'DISPLAY', desc: '外部展示', color: 'default' },
  MATERIAL: { value: 'MATERIAL', desc: '外部核准物料', color: 'blue' },
  PURCHASE: { value: 'PURCHASE', desc: '外部核准采购', color: 'green' },
  SUSPENDED: { value: 'SUSPENDED', desc: '外部停用', color: 'orange' },
  REVOKED: { value: 'REVOKED', desc: '外部撤回', color: 'red' },
} as const;

/** 供应商通用审核状态枚举（普通审核、财务审核、附件审核共用）：0 未审核、1 已审核 */
export const PARTNER_SUPPLIER_AUDIT_STATE_ENUM = {
  UNCHECKED: {
    value: 0,
    desc: '未审核',
    color: 'default',
  },
  CHECKED: {
    value: 1,
    desc: '已审核',
    color: 'green',
  },
} as const;

/** 供应商条码绑定方向枚举：1 入库、2 出库 */
export const PARTNER_SUPPLIER_BIND_TYPE_ENUM = {
  INBOUND: {
    value: 1,
    desc: '入库',
    color: 'blue',
  },
  OUTBOUND: {
    value: 2,
    desc: '出库',
    color: 'purple',
  },
} as const;

/** 供应商通用 0/1 开关标志枚举 */
export const PARTNER_SUPPLIER_FLAG_ENUM = {
  NO: {
    value: 0,
    desc: '否',
    color: 'default',
  },
  YES: {
    value: 1,
    desc: '是',
    color: 'processing',
  },
} as const;

/** 纳税信用评估等级白名单枚举（A、B、C、D、E、M） */
export const PARTNER_SUPPLIER_TAX_CREDIT_ENUM = {
  A: { value: 'A', desc: 'A 级' },
  B: { value: 'B', desc: 'B 级' },
  C: { value: 'C', desc: 'C 级' },
  D: { value: 'D', desc: 'D 级' },
  E: { value: 'E', desc: 'E 级' },
  M: { value: 'M', desc: 'M 级' },
} as const;

/** 供应商模块使用的 13 个平台字典目录编码（与 T1 字典脚本对齐，不含证书字典） */
export const PARTNER_SUPPLIER_DICT_CODE = {
  PAY_TYPE: 'partner_pay_type',
  INVOICE_TYPE: 'partner_invoice_type',
  TAX_RATE: 'partner_tax_rate',
  TRADE: 'partner_trade',
  PAY_TAX_TYPE: 'partner_pay_tax_type',
  SUPPLIER_CATEGORY: 'partner_supplier_category',
  DELIVERY_TYPE: 'partner_delivery_type',
  IS_SPECIFY: 'partner_supplier_is_specify',
  DEV_CAP: 'partner_supplier_dev_cap',
  COOP_DEGREE: 'partner_supplier_coop_degree',
  QUALITY_GRADE: 'partner_supplier_quality_grade',
  PRICE_TIER: 'partner_supplier_price_tier',
  GRADE: 'partner_supplier_grade',
} as const;

/** 供货类型静态下拉选项 */
export const PARTNER_SUPPLIER_TYPE_OPTIONS = [
  { value: PARTNER_SUPPLIER_TYPE_ENUM.FABRIC.value, desc: PARTNER_SUPPLIER_TYPE_ENUM.FABRIC.desc },
  { value: PARTNER_SUPPLIER_TYPE_ENUM.ACCESSORY.value, desc: PARTNER_SUPPLIER_TYPE_ENUM.ACCESSORY.desc },
  { value: PARTNER_SUPPLIER_TYPE_ENUM.ALL.value, desc: PARTNER_SUPPLIER_TYPE_ENUM.ALL.desc },
];

/** 启停状态静态下拉选项 */
export const PARTNER_SUPPLIER_STATUS_OPTIONS = [
  { value: PARTNER_SUPPLIER_STATUS_ENUM.ENABLED.value, desc: PARTNER_SUPPLIER_STATUS_ENUM.ENABLED.desc },
  { value: PARTNER_SUPPLIER_STATUS_ENUM.DISABLED.value, desc: PARTNER_SUPPLIER_STATUS_ENUM.DISABLED.desc },
];

/** 审核状态静态下拉选项 */
export const PARTNER_SUPPLIER_AUDIT_STATE_OPTIONS = [
  { value: PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.value, desc: PARTNER_SUPPLIER_AUDIT_STATE_ENUM.UNCHECKED.desc },
  { value: PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.value, desc: PARTNER_SUPPLIER_AUDIT_STATE_ENUM.CHECKED.desc },
];

/** 条码绑定方向静态下拉选项 */
export const PARTNER_SUPPLIER_BIND_TYPE_OPTIONS = [
  { value: PARTNER_SUPPLIER_BIND_TYPE_ENUM.INBOUND.value, desc: PARTNER_SUPPLIER_BIND_TYPE_ENUM.INBOUND.desc },
  { value: PARTNER_SUPPLIER_BIND_TYPE_ENUM.OUTBOUND.value, desc: PARTNER_SUPPLIER_BIND_TYPE_ENUM.OUTBOUND.desc },
];

/** 纳税信用评估静态下拉选项 */
export const PARTNER_SUPPLIER_TAX_CREDIT_OPTIONS = [
  { value: PARTNER_SUPPLIER_TAX_CREDIT_ENUM.A.value, desc: PARTNER_SUPPLIER_TAX_CREDIT_ENUM.A.desc },
  { value: PARTNER_SUPPLIER_TAX_CREDIT_ENUM.B.value, desc: PARTNER_SUPPLIER_TAX_CREDIT_ENUM.B.desc },
  { value: PARTNER_SUPPLIER_TAX_CREDIT_ENUM.C.value, desc: PARTNER_SUPPLIER_TAX_CREDIT_ENUM.C.desc },
  { value: PARTNER_SUPPLIER_TAX_CREDIT_ENUM.D.value, desc: PARTNER_SUPPLIER_TAX_CREDIT_ENUM.D.desc },
  { value: PARTNER_SUPPLIER_TAX_CREDIT_ENUM.E.value, desc: PARTNER_SUPPLIER_TAX_CREDIT_ENUM.E.desc },
  { value: PARTNER_SUPPLIER_TAX_CREDIT_ENUM.M.value, desc: PARTNER_SUPPLIER_TAX_CREDIT_ENUM.M.desc },
];

export default {
  PARTNER_SUPPLIER_TYPE_ENUM,
  PARTNER_SUPPLIER_STATUS_ENUM,
  PARTNER_SUPPLIER_EXTERNAL_MODE_ENUM,
  PARTNER_SUPPLIER_AUDIT_STATE_ENUM,
  PARTNER_SUPPLIER_BIND_TYPE_ENUM,
  PARTNER_SUPPLIER_FLAG_ENUM,
  PARTNER_SUPPLIER_TAX_CREDIT_ENUM,
};
