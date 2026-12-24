/*
 * 工序档案领域枚举、字典编码与 18 项工序标志位常量（已展开注册至 src/constants/index.ts）
 *
 * @author lzl
 * @since 2026-12-24
 */
import type { EnumDefinition } from '/@/types/enum';

/** 工序领域启停状态枚举：0 停用、1 启用（适用于工序档案、部位档案与外发工序） */
export const PROCESS_ENABLE_STATUS_ENUM: EnumDefinition<number> = {
  DISABLED: { value: 0, desc: '停用', color: 'default' },
  ENABLED: { value: 1, desc: '启用', color: 'success' },
};

/** 工序领域启停状态静态选项 */
export const PROCESS_ENABLE_STATUS_OPTIONS = [
  { value: PROCESS_ENABLE_STATUS_ENUM.ENABLED.value, desc: PROCESS_ENABLE_STATUS_ENUM.ENABLED.desc },
  { value: PROCESS_ENABLE_STATUS_ENUM.DISABLED.value, desc: PROCESS_ENABLE_STATUS_ENUM.DISABLED.desc },
];

/** 工序档案单级审核状态枚举：0 未审核、1 已审核 */
export const PROCESS_CHECK_STATE_ENUM: EnumDefinition<number> = {
  UNCHECKED: { value: 0, desc: '未审核', color: 'default' },
  CHECKED: { value: 1, desc: '已审核', color: 'green' },
};

/** 工序档案审核状态静态选项 */
export const PROCESS_CHECK_STATE_OPTIONS = [
  { value: PROCESS_CHECK_STATE_ENUM.UNCHECKED.value, desc: PROCESS_CHECK_STATE_ENUM.UNCHECKED.desc },
  { value: PROCESS_CHECK_STATE_ENUM.CHECKED.value, desc: PROCESS_CHECK_STATE_ENUM.CHECKED.desc },
];

/** 工序领域通用 0/1 布尔标志枚举 */
export const PROCESS_YES_NO_ENUM: EnumDefinition<number> = {
  NO: { value: 0, desc: '否', color: 'default' },
  YES: { value: 1, desc: '是', color: 'processing' },
};

/** 工序组类型枚举：1 裁剪、2 车缝、3 尾部（不含洗水） */
export const PROCESS_GROUP_TYPE_ENUM: EnumDefinition<number> = {
  CUTTING: { value: 1, desc: '裁剪', color: 'orange' },
  SEWING: { value: 2, desc: '车缝', color: 'blue' },
  FINISHING: { value: 3, desc: '尾部', color: 'green' },
};

/** 工序组类型静态选项 */
export const PROCESS_GROUP_TYPE_OPTIONS = [
  { value: PROCESS_GROUP_TYPE_ENUM.CUTTING.value, desc: PROCESS_GROUP_TYPE_ENUM.CUTTING.desc },
  { value: PROCESS_GROUP_TYPE_ENUM.SEWING.value, desc: PROCESS_GROUP_TYPE_ENUM.SEWING.desc },
  { value: PROCESS_GROUP_TYPE_ENUM.FINISHING.value, desc: PROCESS_GROUP_TYPE_ENUM.FINISHING.desc },
];

/** 工序组物流点枚举（0–5） */
export const PROCESS_LOGISTICS_POINT_ENUM: EnumDefinition<number> = {
  TEMPLATE: { value: 0, desc: '模板', color: 'default' },
  COMPONENT: { value: 1, desc: '零部件', color: 'blue' },
  DOWN_FILLING: { value: 2, desc: '充绒', color: 'cyan' },
  OFFLINE_FREE: { value: 3, desc: '无线外', color: 'geekblue' },
  HEAT_SEAL: { value: 4, desc: '压标', color: 'purple' },
  ASSEMBLY: { value: 5, desc: '组装', color: 'green' },
};

/** 工序组物流点静态选项 */
export const PROCESS_LOGISTICS_POINT_OPTIONS = [
  { value: PROCESS_LOGISTICS_POINT_ENUM.TEMPLATE.value, desc: PROCESS_LOGISTICS_POINT_ENUM.TEMPLATE.desc },
  { value: PROCESS_LOGISTICS_POINT_ENUM.COMPONENT.value, desc: PROCESS_LOGISTICS_POINT_ENUM.COMPONENT.desc },
  { value: PROCESS_LOGISTICS_POINT_ENUM.DOWN_FILLING.value, desc: PROCESS_LOGISTICS_POINT_ENUM.DOWN_FILLING.desc },
  { value: PROCESS_LOGISTICS_POINT_ENUM.OFFLINE_FREE.value, desc: PROCESS_LOGISTICS_POINT_ENUM.OFFLINE_FREE.desc },
  { value: PROCESS_LOGISTICS_POINT_ENUM.HEAT_SEAL.value, desc: PROCESS_LOGISTICS_POINT_ENUM.HEAT_SEAL.desc },
  { value: PROCESS_LOGISTICS_POINT_ENUM.ASSEMBLY.value, desc: PROCESS_LOGISTICS_POINT_ENUM.ASSEMBLY.desc },
];

/** 工序档案工价录入方式枚举（默认 1 录入单价） */
export const PROCESS_INPUT_PRICE_TYPE_ENUM: EnumDefinition<number> = {
  PRICE_ADJUST_AMOUNT: { value: 0, desc: '单价调整幅度', color: 'default' },
  INPUT_UNIT_PRICE: { value: 1, desc: '录入单价', color: 'blue' },
  PRICE_ADJUST_RATIO: { value: 2, desc: '单价调整比例', color: 'cyan' },
  MULTIPLIER: { value: 3, desc: '倍率', color: 'purple' },
};

/** 工序档案工价录入方式静态选项 */
export const PROCESS_INPUT_PRICE_TYPE_OPTIONS = [
  { value: PROCESS_INPUT_PRICE_TYPE_ENUM.PRICE_ADJUST_AMOUNT.value, desc: PROCESS_INPUT_PRICE_TYPE_ENUM.PRICE_ADJUST_AMOUNT.desc },
  { value: PROCESS_INPUT_PRICE_TYPE_ENUM.INPUT_UNIT_PRICE.value, desc: PROCESS_INPUT_PRICE_TYPE_ENUM.INPUT_UNIT_PRICE.desc },
  { value: PROCESS_INPUT_PRICE_TYPE_ENUM.PRICE_ADJUST_RATIO.value, desc: PROCESS_INPUT_PRICE_TYPE_ENUM.PRICE_ADJUST_RATIO.desc },
  { value: PROCESS_INPUT_PRICE_TYPE_ENUM.MULTIPLIER.value, desc: PROCESS_INPUT_PRICE_TYPE_ENUM.MULTIPLIER.desc },
];

/** 工序档案交接点枚举：3 车缝、4 外发加工、5 尾部 */
export const PROCESS_OPERATION_SEND_TYPE_ENUM: EnumDefinition<number> = {
  SEWING: { value: 3, desc: '车缝', color: 'blue' },
  OUTSOURCE_PROCESSING: { value: 4, desc: '外发加工', color: 'geekblue' },
  FINISHING: { value: 5, desc: '尾部', color: 'green' },
};

/** 工序档案交接点静态选项 */
export const PROCESS_OPERATION_SEND_TYPE_OPTIONS = [
  { value: PROCESS_OPERATION_SEND_TYPE_ENUM.SEWING.value, desc: PROCESS_OPERATION_SEND_TYPE_ENUM.SEWING.desc },
  {
    value: PROCESS_OPERATION_SEND_TYPE_ENUM.OUTSOURCE_PROCESSING.value,
    desc: PROCESS_OPERATION_SEND_TYPE_ENUM.OUTSOURCE_PROCESSING.desc,
  },
  { value: PROCESS_OPERATION_SEND_TYPE_ENUM.FINISHING.value, desc: PROCESS_OPERATION_SEND_TYPE_ENUM.FINISHING.desc },
];

/** 工序档案分组完工枚举：zj 专机、zt 整烫、wc 尾查、bz 包装 */
export const PROCESS_GROUP_COMPLETION_ENUM: EnumDefinition<string> = {
  SPECIAL_MACHINE: { value: 'zj', desc: '专机', color: 'blue' },
  IRONING: { value: 'zt', desc: '整烫', color: 'orange' },
  FINAL_INSPECTION: { value: 'wc', desc: '尾查', color: 'purple' },
  PACKAGING: { value: 'bz', desc: '包装', color: 'green' },
};

/** 工序档案分组完工静态选项 */
export const PROCESS_GROUP_COMPLETION_OPTIONS = [
  { value: PROCESS_GROUP_COMPLETION_ENUM.SPECIAL_MACHINE.value, desc: PROCESS_GROUP_COMPLETION_ENUM.SPECIAL_MACHINE.desc },
  { value: PROCESS_GROUP_COMPLETION_ENUM.IRONING.value, desc: PROCESS_GROUP_COMPLETION_ENUM.IRONING.desc },
  { value: PROCESS_GROUP_COMPLETION_ENUM.FINAL_INSPECTION.value, desc: PROCESS_GROUP_COMPLETION_ENUM.FINAL_INSPECTION.desc },
  { value: PROCESS_GROUP_COMPLETION_ENUM.PACKAGING.value, desc: PROCESS_GROUP_COMPLETION_ENUM.PACKAGING.desc },
];

/** 工序档案数量来源枚举：0 版单裤筒数量 */
export const PROCESS_QTY_SOURCE_ENUM: EnumDefinition<number> = {
  PATTERN_TROUSER_QTY: { value: 0, desc: '版单裤筒数量', color: 'blue' },
};

/** 工序档案数量来源静态选项 */
export const PROCESS_QTY_SOURCE_OPTIONS = [
  { value: PROCESS_QTY_SOURCE_ENUM.PATTERN_TROUSER_QTY.value, desc: PROCESS_QTY_SOURCE_ENUM.PATTERN_TROUSER_QTY.desc },
];

/** 部位档案固定部位类型枚举：1 裁床部位、2 工序部位、3 来料部位、5 整件部位（不含 4 冲裁部位） */
export const PROCESS_PART_TYPE_ENUM: EnumDefinition<number> = {
  CUTTING_PART: { value: 1, desc: '裁床部位', color: 'orange' },
  OPERATION_PART: { value: 2, desc: '工序部位', color: 'blue' },
  INCOMING_PART: { value: 3, desc: '来料部位', color: 'cyan' },
  WHOLE_GARMENT_PART: { value: 5, desc: '整件部位', color: 'green' },
};

/** 部位档案固定部位类型静态选项 */
export const PROCESS_PART_TYPE_OPTIONS = [
  { value: PROCESS_PART_TYPE_ENUM.CUTTING_PART.value, desc: PROCESS_PART_TYPE_ENUM.CUTTING_PART.desc },
  { value: PROCESS_PART_TYPE_ENUM.OPERATION_PART.value, desc: PROCESS_PART_TYPE_ENUM.OPERATION_PART.desc },
  { value: PROCESS_PART_TYPE_ENUM.INCOMING_PART.value, desc: PROCESS_PART_TYPE_ENUM.INCOMING_PART.desc },
  { value: PROCESS_PART_TYPE_ENUM.WHOLE_GARMENT_PART.value, desc: PROCESS_PART_TYPE_ENUM.WHOLE_GARMENT_PART.desc },
];

/** 部位档案部位标识枚举：1 数码印、2 素片 */
export const PROCESS_PART_IDENTIFICATION_ENUM: EnumDefinition<number> = {
  DIGITAL_PRINT: { value: 1, desc: '数码印', color: 'purple' },
  PLAIN_FABRIC: { value: 2, desc: '素片', color: 'default' },
};

/** 部位档案部位标识静态选项 */
export const PROCESS_PART_IDENTIFICATION_OPTIONS = [
  { value: PROCESS_PART_IDENTIFICATION_ENUM.DIGITAL_PRINT.value, desc: PROCESS_PART_IDENTIFICATION_ENUM.DIGITAL_PRINT.desc },
  { value: PROCESS_PART_IDENTIFICATION_ENUM.PLAIN_FABRIC.value, desc: PROCESS_PART_IDENTIFICATION_ENUM.PLAIN_FABRIC.desc },
];

/** 外发工序固定加工类型枚举：2 裁片加工、4 外发加工、6 面料加工 */
export const PROCESS_OUTSOURCE_TYPE_ENUM: EnumDefinition<number> = {
  CUT_PIECE: { value: 2, desc: '裁片加工', color: 'blue' },
  OUTSOURCE: { value: 4, desc: '外发加工', color: 'geekblue' },
  FABRIC: { value: 6, desc: '面料加工', color: 'purple' },
};

/** 外发工序加工类型静态选项 */
export const PROCESS_OUTSOURCE_TYPE_OPTIONS = [
  { value: PROCESS_OUTSOURCE_TYPE_ENUM.CUT_PIECE.value, desc: PROCESS_OUTSOURCE_TYPE_ENUM.CUT_PIECE.desc },
  { value: PROCESS_OUTSOURCE_TYPE_ENUM.OUTSOURCE.value, desc: PROCESS_OUTSOURCE_TYPE_ENUM.OUTSOURCE.desc },
  { value: PROCESS_OUTSOURCE_TYPE_ENUM.FABRIC.value, desc: PROCESS_OUTSOURCE_TYPE_ENUM.FABRIC.desc },
];

/** 外发工序交接点枚举：1 裁床、2 裁片加工、3 车缝、4 外发加工、5 尾部、6 面料加工（不含洗水） */
export const PROCESS_OUTSOURCE_SEND_TYPE_ENUM: EnumDefinition<number> = {
  CUTTING: { value: 1, desc: '裁床', color: 'orange' },
  CUT_PIECE: { value: 2, desc: '裁片加工', color: 'blue' },
  SEWING: { value: 3, desc: '车缝', color: 'cyan' },
  OUTSOURCE: { value: 4, desc: '外发加工', color: 'geekblue' },
  FINISHING: { value: 5, desc: '尾部', color: 'green' },
  FABRIC: { value: 6, desc: '面料加工', color: 'purple' },
};

/** 外发工序交接点静态选项 */
export const PROCESS_OUTSOURCE_SEND_TYPE_OPTIONS = [
  { value: PROCESS_OUTSOURCE_SEND_TYPE_ENUM.CUTTING.value, desc: PROCESS_OUTSOURCE_SEND_TYPE_ENUM.CUTTING.desc },
  { value: PROCESS_OUTSOURCE_SEND_TYPE_ENUM.CUT_PIECE.value, desc: PROCESS_OUTSOURCE_SEND_TYPE_ENUM.CUT_PIECE.desc },
  { value: PROCESS_OUTSOURCE_SEND_TYPE_ENUM.SEWING.value, desc: PROCESS_OUTSOURCE_SEND_TYPE_ENUM.SEWING.desc },
  { value: PROCESS_OUTSOURCE_SEND_TYPE_ENUM.OUTSOURCE.value, desc: PROCESS_OUTSOURCE_SEND_TYPE_ENUM.OUTSOURCE.desc },
  { value: PROCESS_OUTSOURCE_SEND_TYPE_ENUM.FINISHING.value, desc: PROCESS_OUTSOURCE_SEND_TYPE_ENUM.FINISHING.desc },
  { value: PROCESS_OUTSOURCE_SEND_TYPE_ENUM.FABRIC.value, desc: PROCESS_OUTSOURCE_SEND_TYPE_ENUM.FABRIC.desc },
];

/** 外发工序业务类型枚举（1–6） */
export const PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM: EnumDefinition<number> = {
  PRINTING: { value: 1, desc: '印花', color: 'magenta' },
  EMBROIDERY: { value: 2, desc: '绣花', color: 'purple' },
  WASHING: { value: 3, desc: '水洗', color: 'cyan' },
  SPECIAL_PROCESS: { value: 4, desc: '特殊工艺', color: 'orange' },
  GEN_PRODUCTION_ORDER: { value: 5, desc: '生成生产订单', color: 'blue' },
  GEN_FABRIC_PRODUCTION_ORDER: { value: 6, desc: '生成面料生产订单', color: 'geekblue' },
};

/** 外发工序业务类型静态选项 */
export const PROCESS_OUTSOURCE_BUSINESS_TYPE_OPTIONS = [
  { value: PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.PRINTING.value, desc: PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.PRINTING.desc },
  { value: PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.EMBROIDERY.value, desc: PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.EMBROIDERY.desc },
  { value: PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.WASHING.value, desc: PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.WASHING.desc },
  { value: PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.SPECIAL_PROCESS.value, desc: PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.SPECIAL_PROCESS.desc },
  {
    value: PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.GEN_PRODUCTION_ORDER.value,
    desc: PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.GEN_PRODUCTION_ORDER.desc,
  },
  {
    value: PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.GEN_FABRIC_PRODUCTION_ORDER.value,
    desc: PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.GEN_FABRIC_PRODUCTION_ORDER.desc,
  },
];

/** 外发工序特殊工艺类型枚举（仅业务类型为 4 特殊工艺时可选） */
export const PROCESS_SPECIAL_PROCESS_TYPE_ENUM: EnumDefinition<number> = {
  PRINTING_ARCHIVE: { value: 1, desc: '印花档案', color: 'magenta' },
  EMBROIDERY_ARCHIVE: { value: 2, desc: '绣花档案', color: 'purple' },
  WASHING_ARCHIVE: { value: 3, desc: '水洗档案', color: 'cyan' },
  OTHER_PROCESSING_ARCHIVE: { value: 4, desc: '其他加工档案', color: 'default' },
};

/** 外发工序特殊工艺类型静态选项 */
export const PROCESS_SPECIAL_PROCESS_TYPE_OPTIONS = [
  { value: PROCESS_SPECIAL_PROCESS_TYPE_ENUM.PRINTING_ARCHIVE.value, desc: PROCESS_SPECIAL_PROCESS_TYPE_ENUM.PRINTING_ARCHIVE.desc },
  { value: PROCESS_SPECIAL_PROCESS_TYPE_ENUM.EMBROIDERY_ARCHIVE.value, desc: PROCESS_SPECIAL_PROCESS_TYPE_ENUM.EMBROIDERY_ARCHIVE.desc },
  { value: PROCESS_SPECIAL_PROCESS_TYPE_ENUM.WASHING_ARCHIVE.value, desc: PROCESS_SPECIAL_PROCESS_TYPE_ENUM.WASHING_ARCHIVE.desc },
  {
    value: PROCESS_SPECIAL_PROCESS_TYPE_ENUM.OTHER_PROCESSING_ARCHIVE.value,
    desc: PROCESS_SPECIAL_PROCESS_TYPE_ENUM.OTHER_PROCESSING_ARCHIVE.desc,
  },
];

/** 外发工序列表行内快捷开关白名单枚举（与后端 ProcessEnums.OutsourceSwitchField 一致） */
export const PROCESS_OUTSOURCE_SWITCH_FIELD_ENUM: EnumDefinition<string> = {
  STATUS: { value: 'status', desc: '是否启用' },
  IS_WHOLE_SEW: { value: 'isWholeSew', desc: '是否整件缝制' },
  IS_SCAN_IN_FILTER: { value: 'isScanInFilter', desc: '是否扫码入库时过滤' },
  IS_OUTSOURCE_CUT: { value: 'isOutsourceCut', desc: '是否外厂裁剪' },
};

/** 工序领域复用的字典目录编码 */
export const PROCESS_DICT_CODES = {
  FACTORY_TYPE: 'partner_factory_type',
} as const;

/** 工序档案 18 项生产可见布尔标志位定义（与后端 process_operation 表列及实体字段完全一致） */
export const PROCESS_OPERATION_FLAG_ITEMS = [
  { field: 'isGroupLast', label: '组末工序', defaultValue: 0 },
  { field: 'isInspect', label: '检验工序', defaultValue: 0 },
  { field: 'isWholeBedComplete', label: '整床完工', defaultValue: 0 },
  { field: 'isWholeOrderComplete', label: '整单完工', defaultValue: 0 },
  { field: 'isCut', label: '裁剪工序', defaultValue: 0 },
  { field: 'isKeyOperation', label: '关键工序', defaultValue: 0 },
  { field: 'isFinalOperation', label: '最末工序', defaultValue: 0 },
  { field: 'isOffline', label: '线外工序', defaultValue: 0 },
  { field: 'isMatchingCut', label: '配套裁剪', defaultValue: 0 },
  { field: 'isDefaultOperation', label: '默认工序', defaultValue: 1 },
  { field: 'isKnitting', label: '织造工序', defaultValue: 0 },
  { field: 'isBigPackage', label: '大包工序', defaultValue: 0 },
  { field: 'isOnline', label: '上线工序', defaultValue: 0 },
  { field: 'isEditPrice', label: '编辑单价', defaultValue: 1 },
  { field: 'isGstIssued', label: '是否 GST 下发', defaultValue: 0 },
  { field: 'hasVideo', label: '是否有视频', defaultValue: 0 },
  { field: 'isSpecial', label: '特殊工序', defaultValue: 0 },
  { field: 'isGenerateFabricOut', label: '生成面料出库单', defaultValue: 0 },
] as const;

export default {
  PROCESS_ENABLE_STATUS_ENUM,
  PROCESS_CHECK_STATE_ENUM,
  PROCESS_YES_NO_ENUM,
  PROCESS_GROUP_TYPE_ENUM,
  PROCESS_LOGISTICS_POINT_ENUM,
  PROCESS_INPUT_PRICE_TYPE_ENUM,
  PROCESS_OPERATION_SEND_TYPE_ENUM,
  PROCESS_GROUP_COMPLETION_ENUM,
  PROCESS_QTY_SOURCE_ENUM,
  PROCESS_PART_TYPE_ENUM,
  PROCESS_PART_IDENTIFICATION_ENUM,
  PROCESS_OUTSOURCE_TYPE_ENUM,
  PROCESS_OUTSOURCE_SEND_TYPE_ENUM,
  PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM,
  PROCESS_SPECIAL_PROCESS_TYPE_ENUM,
  PROCESS_OUTSOURCE_SWITCH_FIELD_ENUM,
};
