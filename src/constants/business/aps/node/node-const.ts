/*
 * 排产档案-生产节点常量、枚举与 53 种数据来源条件规则元数据
 *
 * @author lzl
 * @since 2026-12-28
 */

export interface EnumOption<V extends number | string = number> {
  value: V;
  desc: string;
}

/** 生产节点独立表格列持久化标识（不改动公共 table-id-const.ts，待统一登记后保持同值） */
export const APS_NODE_TABLE_ID = 30801;

/** 订单进度上报节点字典编码（前端与后端统一排除编码 009） */
export const APS_ORDER_REPORT_NODE_DICT = 'order_report_node';

/** 样板上报节点字典编码 */
export const APS_SAMPLE_NODE_DICT = 'sample_node';

/** 订单进度上报排除的历史保留编码 */
export const APS_EXCLUDED_ORDER_REPORT_CODE = '009';

/** 二值布尔枚举 */
export const APS_NODE_YES_NO_ENUM = {
  NO: { value: 0, desc: '否' },
  YES: { value: 1, desc: '是' },
} as const;

/** 节点类型选项（可空，仅 7 子流程允许下挂子项） */
export const APS_NODE_TYPE_OPTIONS: EnumOption<number>[] = [
  { value: 0, desc: '其他' },
  { value: 1, desc: '工艺' },
  { value: 2, desc: '关键事项' },
  { value: 3, desc: '自购主料齐料' },
  { value: 4, desc: '客供主料齐料' },
  { value: 5, desc: '自购辅料齐料' },
  { value: 6, desc: '客供辅料齐料' },
  { value: 7, desc: '子流程' },
  { value: 8, desc: '洗水厂' },
];

/** 适用订单类型选项（空值表示通用） */
export const APS_NODE_ORDER_TYPE_OPTIONS: EnumOption<number>[] = [
  { value: 0, desc: '订单' },
  { value: 1, desc: '板单' },
];

/** 53 种生产节点数据来源选项（严格与后端 ApsNodeEntity.SourceType 一致） */
export const APS_NODE_SOURCE_TYPE_OPTIONS: EnumOption<number>[] = [
  { value: 1, desc: '生产制单' },
  { value: 2, desc: '裁床单' },
  { value: 3, desc: '产量录入单' },
  { value: 4, desc: '车间交接单' },
  { value: 5, desc: '成品入库' },
  { value: 6, desc: '产量上报单' },
  { value: 7, desc: '上线单' },
  { value: 8, desc: '下线单-车缝' },
  { value: 9, desc: '下线单-尾部' },
  { value: 10, desc: '外协入库' },
  { value: 11, desc: '面料采购' },
  { value: 12, desc: '辅料采购' },
  { value: 13, desc: '面料入库' },
  { value: 14, desc: '辅料入库' },
  { value: 1401, desc: '车缝辅料入库' },
  { value: 1402, desc: '包装辅料入库' },
  { value: 15, desc: '面料出库' },
  { value: 16, desc: '辅料出库' },
  { value: 17, desc: '成品出库' },
  { value: 18, desc: '物料加工单（按入库）' },
  { value: 19, desc: '订单进度上报' },
  { value: 20, desc: '样板上报' },
  { value: 21, desc: '外协加工' },
  { value: 22, desc: '样板收客资料' },
  { value: 23, desc: '生产订单' },
  { value: 24, desc: '款号档案' },
  { value: 25, desc: '样品订单' },
  { value: 26, desc: '成品装箱' },
  { value: 27, desc: '加工领面料' },
  { value: 28, desc: '加工领辅料' },
  { value: 29, desc: '加工面料入库单' },
  { value: 30, desc: '加工辅料入库单' },
  { value: 31, desc: '报价单' },
  { value: 32, desc: '成品质检' },
  { value: 33, desc: '样衣入库' },
  { value: 34, desc: '样衣出库' },
  { value: 35, desc: '样衣评审' },
  { value: 36, desc: '面料BOM' },
  { value: 37, desc: '辅料BOM' },
  { value: 38, desc: '面料送货单' },
  { value: 39, desc: '辅料送货单' },
  { value: 40, desc: '工艺路线' },
  { value: 41, desc: '应收对账单' },
  { value: 42, desc: '应收收款单' },
  { value: 43, desc: '预收款单' },
  { value: 44, desc: '预约入库' },
  { value: 45, desc: '车间计划' },
  { value: 46, desc: '样品销售订单' },
  { value: 47, desc: '物料加工单' },
  { value: 48, desc: '外协领面料通知单' },
  { value: 49, desc: '外协领辅料通知单' },
  { value: 50, desc: '外协领面料单' },
  { value: 51, desc: '外协领辅料单' },
];

/** 日期类型选项（6 明细日期仅限来源 23） */
export const APS_NODE_DATE_TYPE_OPTIONS: EnumOption<number>[] = [
  { value: 1, desc: '最早' },
  { value: 2, desc: '最晚' },
  { value: 6, desc: '明细日期' },
];

/** 日期来源全量选项（1～12） */
export const APS_NODE_DATE_SOURCE_OPTIONS: EnumOption<number>[] = [
  { value: 1, desc: '开单日期' },
  { value: 2, desc: '交货日期' },
  { value: 3, desc: '指定加工厂交货日期' },
  { value: 4, desc: '指定加工厂日期' },
  { value: 5, desc: '出厂日期' },
  { value: 6, desc: '审核日期' },
  { value: 7, desc: '上报开始' },
  { value: 8, desc: '上报结束' },
  { value: 9, desc: '确认日期' },
  { value: 10, desc: '收料日期' },
  { value: 11, desc: '财审日期' },
  { value: 12, desc: '结案日期' },
];

/** 期限类型选项 */
export const APS_NODE_TERM_TYPE_OPTIONS: EnumOption<number>[] = [
  { value: 1, desc: '前期物料' },
  { value: 2, desc: '中期物料' },
  { value: 3, desc: '后期物料' },
];

/** 物料来源选项 */
export const APS_NODE_MATERIAL_SOURCE_OPTIONS: EnumOption<number>[] = [
  { value: 1, desc: '采购' },
  { value: 3, desc: '客供' },
];

/** 主料范围选项 */
export const APS_NODE_MAIN_MATERIAL_FLAG_OPTIONS: EnumOption<number>[] = [
  { value: 0, desc: '全部' },
  { value: 1, desc: '主料' },
];

/** 工序组类型选项（仅来源 3） */
export const APS_NODE_PROCESS_GROUP_TYPE_OPTIONS: EnumOption<number>[] = [
  { value: 1, desc: '裁床' },
  { value: 2, desc: '车缝' },
  { value: 3, desc: '尾部' },
];

/** 车间交接点选项（仅来源 4，1～7） */
export const APS_NODE_SEND_TYPE_OPTIONS: EnumOption<number>[] = [
  { value: 1, desc: '裁床' },
  { value: 2, desc: '裁片加工-收' },
  { value: 3, desc: '车缝' },
  { value: 4, desc: '外发加工-收' },
  { value: 5, desc: '尾部' },
  { value: 6, desc: '裁片加工-发' },
  { value: 7, desc: '外发加工-发' },
];

/** 生产工序匹配方式选项（仅来源 3、32） */
export const APS_NODE_PROCESS_MATCH_TYPE_OPTIONS: EnumOption<number>[] = [
  { value: 0, desc: '按编号' },
  { value: 1, desc: '按名称' },
];

/** 实际完成率类型选项 */
export const APS_NODE_FINISH_PERCENT_TYPE_OPTIONS: EnumOption<number>[] = [
  { value: 0, desc: '订单数' },
  { value: 1, desc: '裁剪数' },
  { value: 2, desc: '成品入库数' },
  { value: 3, desc: '成品出库数' },
];

/** 工艺路线数量来源选项（仅来源 40） */
export const APS_NODE_QTY_SOURCE_OPTIONS: EnumOption<number>[] = [
  { value: 0, desc: '工艺正品数' },
  { value: 1, desc: '转出最早' },
  { value: 2, desc: '转出最晚' },
  { value: 3, desc: '转入最早' },
  { value: 4, desc: '转入最晚' },
  { value: 5, desc: '转出累计' },
  { value: 6, desc: '转入累计' },
  { value: 7, desc: '最小序号转出累计' },
];

/** 实际达成率类型选项（仅来源 5、17） */
export const APS_NODE_ACTUAL_RATE_TYPE_OPTIONS: EnumOption<number>[] = [
  { value: 1, desc: '订单数' },
  { value: 2, desc: '裁剪数' },
];

/** 交接数量口径选项（仅来源 4） */
export const APS_NODE_HANDOVER_QTY_TYPE_OPTIONS: EnumOption<number>[] = [
  { value: 0, desc: '片数' },
  { value: 1, desc: '件数' },
];

/** 库存释放方式选项 */
export const APS_NODE_RELEASE_STOCK_TYPE_OPTIONS: EnumOption<number>[] = [
  { value: 0, desc: '面辅料' },
  { value: 1, desc: '面料' },
  { value: 2, desc: '辅料' },
];

/** 外发工序引用模式 */
export type ExternalProcessMode = 'NONE' | 'SINGLE_HANDOVER_2_4' | 'SINGLE_FABRIC_6' | 'SINGLE_ANY' | 'MULTI_ANY';

/** 物料分类引用模式 */
export type MaterialCategoryMode = 'NONE' | 'FABRIC' | 'ACCESSORY';

/** 上报节点字典模式 */
export type ReportNodeMode = 'NONE' | 'ORDER_REPORT' | 'SAMPLE_REPORT';

/** 单个数据来源的条件规则元数据 */
export interface ApsNodeSourceRule {
  allowedDateSources: number[];
  supportsDetailDateType: boolean;
  supportsMainMaterial: boolean;
  supportsCloseNeedQty: boolean;
  supportsProduceRecordExtra: boolean;
  supportsHandoverExtra: boolean;
  externalProcessMode: ExternalProcessMode;
  supportsProcess: boolean;
  materialCategoryMode: MaterialCategoryMode;
  reportNodeMode: ReportNodeMode;
  supportsQtySource: boolean;
  supportsActualRateType: boolean;
}

const STANDARD_DATES = [1, 6];
const PRODUCTION_ORDER_DATES = [1, 2, 3, 4, 5, 6, 11, 12];
const ORDER_COMMON_DATES = [1, 2, 3, 4, 5, 6];
const SAMPLE_SALES_DATES = [1, 6, 11];
const REPORT_RANGE_DATES = [7, 8];
const CONFIRM_DATES = [1, 6, 9];
const RECEIVING_DATES = [1, 6, 10];

const STANDARD_DATE_SOURCE_SET = new Set<number>([
  1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 1401, 1402, 17, 18, 21, 26, 27, 28, 29, 30, 31, 44, 45,
]);

/** 空来源时的默认规则（仅开放通用项，不显示任何来源专属项） */
export const EMPTY_SOURCE_RULE: ApsNodeSourceRule = {
  allowedDateSources: [],
  supportsDetailDateType: false,
  supportsMainMaterial: false,
  supportsCloseNeedQty: false,
  supportsProduceRecordExtra: false,
  supportsHandoverExtra: false,
  externalProcessMode: 'NONE',
  supportsProcess: false,
  materialCategoryMode: 'NONE',
  reportNodeMode: 'NONE',
  supportsQtySource: false,
  supportsActualRateType: false,
};

/**
 * 按数据来源编码解析条件显示与校验规则（覆盖全部 53 种来源，与后端 ApsNodeEntity.SourceType 严格同源）。
 */
export function getApsNodeSourceRule(sourceType?: number | null): ApsNodeSourceRule {
  if (sourceType === null || sourceType === undefined) return EMPTY_SOURCE_RULE;
  let allowedDateSources: number[] = [];
  if (sourceType === 23) allowedDateSources = PRODUCTION_ORDER_DATES;
  else if (sourceType === 25 || sourceType === 43) allowedDateSources = ORDER_COMMON_DATES;
  else if (sourceType === 46) allowedDateSources = SAMPLE_SALES_DATES;
  else if (sourceType === 20) allowedDateSources = REPORT_RANGE_DATES;
  else if (sourceType === 15 || sourceType === 16) allowedDateSources = CONFIRM_DATES;
  else if (sourceType === 38 || sourceType === 39) allowedDateSources = RECEIVING_DATES;
  else if (STANDARD_DATE_SOURCE_SET.has(sourceType)) allowedDateSources = STANDARD_DATES;

  let externalProcessMode: ExternalProcessMode = 'NONE';
  if (sourceType === 3 || sourceType === 4) externalProcessMode = 'SINGLE_HANDOVER_2_4';
  else if (sourceType === 6 || sourceType === 18) externalProcessMode = 'SINGLE_FABRIC_6';
  else if (sourceType === 20 || sourceType === 21) externalProcessMode = 'SINGLE_ANY';
  else if (sourceType === 40) externalProcessMode = 'MULTI_ANY';

  let materialCategoryMode: MaterialCategoryMode = 'NONE';
  if (sourceType === 13 || sourceType === 36) materialCategoryMode = 'FABRIC';
  else if (sourceType === 14 || sourceType === 37) materialCategoryMode = 'ACCESSORY';

  let reportNodeMode: ReportNodeMode = 'NONE';
  if (sourceType === 19) reportNodeMode = 'ORDER_REPORT';
  else if (sourceType === 20) reportNodeMode = 'SAMPLE_REPORT';

  return {
    allowedDateSources,
    supportsDetailDateType: sourceType === 23,
    supportsMainMaterial: sourceType === 11 || sourceType === 12 || sourceType === 13 || sourceType === 14,
    supportsCloseNeedQty: sourceType === 11 || sourceType === 12,
    supportsProduceRecordExtra: sourceType === 3,
    supportsHandoverExtra: sourceType === 4,
    externalProcessMode,
    supportsProcess: sourceType === 3 || sourceType === 32,
    materialCategoryMode,
    reportNodeMode,
    supportsQtySource: sourceType === 40,
    supportsActualRateType: sourceType === 5 || sourceType === 17,
  };
}

/** 来源切换待清除项描述 */
export interface SourceSwitchClearItem {
  field: string;
  label: string;
  clearedValue: null | number | string[];
}

/** 来源切换检测用草稿子集 */
export interface SourceSwitchDraftLike {
  dateType?: number | null;
  dateSource?: number | null;
  mainMaterialFlag?: number | null;
  closeNeedQtyFlag?: number | null;
  processGroupType?: number | null;
  processGroupId?: string | null;
  sendType?: number | null;
  externalProcessId?: string | null;
  externalProcessIds?: string[] | null;
  processId?: string | null;
  processMatchType?: number | null;
  onlineFlag?: number | null;
  sendFactoryIds?: string[] | null;
  receiveFactoryIds?: string[] | null;
  materialCategoryIds?: string[] | null;
  reportNodeCode?: string | null;
  qtySource?: number | null;
  actualRateType?: number | null;
  handoverQtyType?: number | null;
}

/**
 * 计算数据来源从 oldSource 切换到 nextSource 时当前草稿中必须清除的不适用旧值清单。
 */
export function getSourceSwitchClearableFields(
  oldSource: number | null | undefined,
  nextSource: number | null | undefined,
  draft: SourceSwitchDraftLike
): SourceSwitchClearItem[] {
  if ((oldSource ?? null) === (nextSource ?? null)) return [];
  const oldRule = getApsNodeSourceRule(oldSource);
  const nextRule = getApsNodeSourceRule(nextSource);
  const items: SourceSwitchClearItem[] = [];

  if (draft.dateType === 6 && !nextRule.supportsDetailDateType) {
    items.push({ field: 'dateType', label: '日期类型（明细日期重置为最晚）', clearedValue: 2 });
  }
  if (draft.dateSource != null && !nextRule.allowedDateSources.includes(draft.dateSource)) {
    items.push({ field: 'dateSource', label: '日期来源', clearedValue: null });
  }
  if (draft.mainMaterialFlag != null && !nextRule.supportsMainMaterial) {
    items.push({ field: 'mainMaterialFlag', label: '主料或全部', clearedValue: null });
  }
  if (draft.closeNeedQtyFlag != null && !nextRule.supportsCloseNeedQty) {
    items.push({ field: 'closeNeedQtyFlag', label: '结案取需求数', clearedValue: null });
  }
  if (draft.processGroupType != null && !nextRule.supportsProduceRecordExtra) {
    items.push({ field: 'processGroupType', label: '工序组类型', clearedValue: null });
  }
  if (draft.processGroupId && !nextRule.supportsProduceRecordExtra) {
    items.push({ field: 'processGroupId', label: '工序组', clearedValue: null });
  }
  if (draft.onlineFlag === 1 && !nextRule.supportsProduceRecordExtra) {
    items.push({ field: 'onlineFlag', label: '上线工序', clearedValue: 0 });
  }
  if (draft.sendType != null && !nextRule.supportsHandoverExtra) {
    items.push({ field: 'sendType', label: '交接点', clearedValue: null });
  }
  if ((draft.sendFactoryIds?.length ?? 0) > 0 && !nextRule.supportsHandoverExtra) {
    items.push({ field: 'sendFactoryIds', label: '发出部门', clearedValue: [] });
  }
  if ((draft.receiveFactoryIds?.length ?? 0) > 0 && !nextRule.supportsHandoverExtra) {
    items.push({ field: 'receiveFactoryIds', label: '接收部门', clearedValue: [] });
  }
  if (draft.handoverQtyType != null && !nextRule.supportsHandoverExtra) {
    items.push({ field: 'handoverQtyType', label: '交接数量口径', clearedValue: null });
  }
  if (
    draft.externalProcessId &&
    (nextRule.externalProcessMode === 'NONE' ||
      nextRule.externalProcessMode === 'MULTI_ANY' ||
      oldRule.externalProcessMode !== nextRule.externalProcessMode)
  ) {
    items.push({ field: 'externalProcessId', label: '单选加工工序', clearedValue: null });
  }
  if ((draft.externalProcessIds?.length ?? 0) > 0 && nextRule.externalProcessMode !== 'MULTI_ANY') {
    items.push({ field: 'externalProcessIds', label: '多选加工工序', clearedValue: [] });
  }
  if (draft.qtySource != null && !nextRule.supportsQtySource) {
    items.push({ field: 'qtySource', label: '数量来源', clearedValue: null });
  }
  if (draft.processId && !nextRule.supportsProcess) {
    items.push({ field: 'processId', label: '生产工序', clearedValue: null });
  }
  if (draft.processMatchType != null && !nextRule.supportsProcess) {
    items.push({ field: 'processMatchType', label: '生产工序匹配方式', clearedValue: null });
  }
  if (
    (draft.materialCategoryIds?.length ?? 0) > 0 &&
    (nextRule.materialCategoryMode === 'NONE' || oldRule.materialCategoryMode !== nextRule.materialCategoryMode)
  ) {
    items.push({ field: 'materialCategoryIds', label: '物料分类', clearedValue: [] });
  }
  if (
    draft.reportNodeCode &&
    (nextRule.reportNodeMode === 'NONE' || oldRule.reportNodeMode !== nextRule.reportNodeMode)
  ) {
    items.push({ field: 'reportNodeCode', label: '订单或样板节点', clearedValue: null });
  }
  if (draft.actualRateType != null && !nextRule.supportsActualRateType) {
    items.push({ field: 'actualRateType', label: '实际达成率类型', clearedValue: null });
  }
  return items;
}

/** 通用选项值转中文文本（未命中返回占位符） */
export function describeOption(options: EnumOption<number>[], value?: number | null, emptyText = '—'): string {
  if (value === null || value === undefined) return emptyText;
  return options.find((item) => item.value === value)?.desc ?? emptyText;
}
