/*
 * 加工厂档案枚举、字典编码与 26 列导入常量（由 T7 统一注册至 src/constants/index.ts）
 *
 * @author lzl
 * @since 2026-12-23
 */
import type { EnumDefinition } from '/@/types/enum';

/** 加工厂交接点枚举（手工仅可选 2/4/7/8；1/3/5 为历史值只读回显） */
export const PARTNER_FACTORY_HANDOVER_POINT_ENUM = {
  CUTTING: {
    value: 1,
    desc: '裁床',
    color: 'default',
    legacy: true,
  },
  CUT_PIECE_PROCESSING: {
    value: 2,
    desc: '裁片加工',
    color: 'blue',
    legacy: false,
  },
  SEWING: {
    value: 3,
    desc: '车缝',
    color: 'default',
    legacy: true,
  },
  OUTSOURCED_PROCESSING: {
    value: 4,
    desc: '外发加工',
    color: 'geekblue',
    legacy: false,
  },
  FINISHING: {
    value: 5,
    desc: '尾部',
    color: 'default',
    legacy: true,
  },
  WASHING: {
    value: 7,
    desc: '洗水',
    color: 'cyan',
    legacy: false,
  },
  GARMENT_OUTSOURCING: {
    value: 8,
    desc: '成衣外购',
    color: 'purple',
    legacy: false,
  },
} as const;

/** 表单手工允许选择的交接点取值集合 */
export const PARTNER_FACTORY_MANUAL_HANDOVER_POINTS = [
  PARTNER_FACTORY_HANDOVER_POINT_ENUM.CUT_PIECE_PROCESSING.value,
  PARTNER_FACTORY_HANDOVER_POINT_ENUM.OUTSOURCED_PROCESSING.value,
  PARTNER_FACTORY_HANDOVER_POINT_ENUM.WASHING.value,
  PARTNER_FACTORY_HANDOVER_POINT_ENUM.GARMENT_OUTSOURCING.value,
] as const;

/** 仅历史数据回显、禁止表单手工新选的交接点取值集合 */
export const PARTNER_FACTORY_LEGACY_HANDOVER_POINTS = [
  PARTNER_FACTORY_HANDOVER_POINT_ENUM.CUTTING.value,
  PARTNER_FACTORY_HANDOVER_POINT_ENUM.SEWING.value,
  PARTNER_FACTORY_HANDOVER_POINT_ENUM.FINISHING.value,
] as const;

/** 全部交接点静态选项（供列表筛选与历史值回显标签使用） */
export const PARTNER_FACTORY_HANDOVER_POINT_OPTIONS = [
  { value: PARTNER_FACTORY_HANDOVER_POINT_ENUM.CUTTING.value, desc: PARTNER_FACTORY_HANDOVER_POINT_ENUM.CUTTING.desc },
  {
    value: PARTNER_FACTORY_HANDOVER_POINT_ENUM.CUT_PIECE_PROCESSING.value,
    desc: PARTNER_FACTORY_HANDOVER_POINT_ENUM.CUT_PIECE_PROCESSING.desc,
  },
  { value: PARTNER_FACTORY_HANDOVER_POINT_ENUM.SEWING.value, desc: PARTNER_FACTORY_HANDOVER_POINT_ENUM.SEWING.desc },
  {
    value: PARTNER_FACTORY_HANDOVER_POINT_ENUM.OUTSOURCED_PROCESSING.value,
    desc: PARTNER_FACTORY_HANDOVER_POINT_ENUM.OUTSOURCED_PROCESSING.desc,
  },
  { value: PARTNER_FACTORY_HANDOVER_POINT_ENUM.FINISHING.value, desc: PARTNER_FACTORY_HANDOVER_POINT_ENUM.FINISHING.desc },
  { value: PARTNER_FACTORY_HANDOVER_POINT_ENUM.WASHING.value, desc: PARTNER_FACTORY_HANDOVER_POINT_ENUM.WASHING.desc },
  {
    value: PARTNER_FACTORY_HANDOVER_POINT_ENUM.GARMENT_OUTSOURCING.value,
    desc: PARTNER_FACTORY_HANDOVER_POINT_ENUM.GARMENT_OUTSOURCING.desc,
  },
];

/** 加工厂外发模式枚举（0 CMT、1 FOB，与后端 PartnerFactoryEnum.OutsourceType 对齐） */
export const PARTNER_FACTORY_OUTSOURCE_TYPE_ENUM: EnumDefinition<number> = {
  CMT: { value: 0, desc: 'CMT', color: 'blue' },
  FOB: { value: 1, desc: 'FOB', color: 'purple' },
};

/** 外发模式静态下拉选项 */
export const PARTNER_FACTORY_OUTSOURCE_TYPE_OPTIONS = [
  { value: PARTNER_FACTORY_OUTSOURCE_TYPE_ENUM.CMT.value, desc: PARTNER_FACTORY_OUTSOURCE_TYPE_ENUM.CMT.desc },
  { value: PARTNER_FACTORY_OUTSOURCE_TYPE_ENUM.FOB.value, desc: PARTNER_FACTORY_OUTSOURCE_TYPE_ENUM.FOB.desc },
];

/** 加工厂启停状态枚举：0 停用、1 启用 */
export const PARTNER_FACTORY_STATUS_ENUM: EnumDefinition<number> = {
  DISABLED: { value: 0, desc: '停用', color: 'default' },
  ENABLED: { value: 1, desc: '启用', color: 'success' },
};

/** 加工厂启停状态静态选项 */
export const PARTNER_FACTORY_STATUS_OPTIONS = [
  { value: PARTNER_FACTORY_STATUS_ENUM.ENABLED.value, desc: PARTNER_FACTORY_STATUS_ENUM.ENABLED.desc },
  { value: PARTNER_FACTORY_STATUS_ENUM.DISABLED.value, desc: PARTNER_FACTORY_STATUS_ENUM.DISABLED.desc },
];

/** 加工厂排产/拒收布尔标志枚举：0 否、1 是 */
export const PARTNER_FACTORY_YES_NO_ENUM: EnumDefinition<number> = {
  NO: { value: 0, desc: '否', color: 'default' },
  YES: { value: 1, desc: '是', color: 'processing' },
};

/** 加工厂布尔标志静态选项 */
export const PARTNER_FACTORY_YES_NO_OPTIONS = [
  { value: PARTNER_FACTORY_YES_NO_ENUM.YES.value, desc: PARTNER_FACTORY_YES_NO_ENUM.YES.desc },
  { value: PARTNER_FACTORY_YES_NO_ENUM.NO.value, desc: PARTNER_FACTORY_YES_NO_ENUM.NO.desc },
];

/** 加工厂档案关联字典编码集合（与 T1 字典迁移脚本完全对齐） */
export const PARTNER_FACTORY_DICT_CODES = {
  FACTORY_TYPE: 'partner_factory_type',
  PAY_TYPE: 'partner_pay_type',
  INVOICE_TYPE: 'partner_invoice_type',
  TAX_RATE: 'partner_tax_rate',
  TRADE: 'partner_trade',
  PAY_TAX_TYPE: 'partner_pay_tax_type',
  PRODUCE_UNIT: 'partner_produce_unit',
  CERT_REQUIRE: 'partner_factory_cert_require',
  QUALITY_REQ: 'partner_factory_quality_req',
} as const;

/** 加工厂 26 列固定导入列顺序定义（严禁多出 6 个分类列） */
export const PARTNER_FACTORY_IMPORT_COLUMN_DEFS = [
  { field: 'name', title: '名称', width: 200 },
  { field: 'code', title: '编码', width: 160 },
  { field: 'shortName', title: '简称', width: 160 },
  { field: 'handoverPoint', title: '交接点', width: 140 },
  { field: 'factoryType', title: '类型', width: 180 },
  { field: 'bankName1', title: '开户银行', width: 180 },
  { field: 'bankAccount1', title: '银行账号', width: 180 },
  { field: 'bankName2', title: '开户银行2', width: 180 },
  { field: 'bankAccount2', title: '银行账号2', width: 180 },
  { field: 'payee', title: '收款人', width: 150 },
  { field: 'contactPhone', title: '联系电话', width: 160 },
  { field: 'address', title: '联系地址', width: 220 },
  { field: 'contactName', title: '联系人', width: 140 },
  { field: 'taxNumber', title: '税号', width: 180 },
  { field: 'payType', title: '付款方式', width: 150 },
  { field: 'taxRate', title: '税率', width: 120 },
  { field: 'invoiceTax', title: '票点', width: 120 },
  { field: 'invoiceType', title: '发票类型', width: 150 },
  { field: 'extendStr1', title: '备用字段1', width: 160 },
  { field: 'extendStr3', title: '备用字段3', width: 160 },
    { field: 'payCompany', title: '付款公司',width:170 },
    { field: 'exchangeRate', title: '汇率',width:170 },
    { field: 'orderCompanies', title: '接单公司',width:170 },
    { field: 'currency', title: '币种',width:170 },
    { field: 'country', title: '国家地区',width:170 },
    { field: 'covenantName', title: '合同条款',width:170 },
] as const;

export default {
  PARTNER_FACTORY_HANDOVER_POINT_ENUM,
  PARTNER_FACTORY_OUTSOURCE_TYPE_ENUM,
  PARTNER_FACTORY_STATUS_ENUM,
  PARTNER_FACTORY_YES_NO_ENUM,
};
