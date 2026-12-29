/*
 * 排产档案-生产流程领域常量、枚举字典与表格标识
 *
 * @author lzl
 * @since 2026-12-28
 */

/** 生产流程表格列配置持久化标识（T7 统一同步至 table-id-const.ts） */
export const APS_WORKFLOW_TABLE_ID = 30802;

/** 通用选项结构 */
export interface WorkflowOptionItem {
  value: number;
  desc: string;
}

/** 适用订单类型 */
export const APS_WORKFLOW_ORDER_TYPE_OPTIONS: WorkflowOptionItem[] = [
  { value: 0, desc: '订单流程' },
  { value: 1, desc: '样板流程' },
  { value: 2, desc: '面料生产订单流程' },
];

/** 反推（倒排）日期依据 */
export const APS_WORKFLOW_REVERSE_DATE_TYPE_OPTIONS: WorkflowOptionItem[] = [
  { value: 0, desc: '出厂日期' },
  { value: 1, desc: '交货日期' },
];

/** 开始日期算法 */
export const APS_WORKFLOW_START_DATE_CALC_OPTIONS: WorkflowOptionItem[] = [
  { value: 0, desc: '完成日期减准备周期和生产周期' },
  { value: 1, desc: '完成日期减准备周期' },
];

/** 单据标签 */
export const APS_WORKFLOW_BILL_TAG_OPTIONS: WorkflowOptionItem[] = [
  { value: 0, desc: '首单' },
  { value: 1, desc: '返单' },
];

/** 汇报方式 */
export const APS_WORKFLOW_REPORT_TYPE_OPTIONS: WorkflowOptionItem[] = [
  { value: 1, desc: '按节点顺序' },
  { value: 2, desc: '不限顺序' },
];

/** 正排（顺推）日期依据（含 3 审核时间） */
export const APS_WORKFLOW_FORWARD_DATE_TYPE_OPTIONS: WorkflowOptionItem[] = [
  { value: 1, desc: '开单日期' },
  { value: 2, desc: '预计上线日' },
  { value: 3, desc: '审核时间' },
];

/** 延期天数口径 */
export const APS_WORKFLOW_DELAY_DAY_TYPE_OPTIONS: WorkflowOptionItem[] = [
  { value: 1, desc: '最新日期' },
  { value: 2, desc: '最早日期' },
];

/** 流程行排产类型 */
export const APS_WORKFLOW_SCHEDULE_TYPE_OPTIONS: WorkflowOptionItem[] = [
  { value: 1, desc: '主排产' },
  { value: 2, desc: '次要排产' },
  { value: 3, desc: '不排产' },
];

/** 子流程节点排产类型（仅允许 2/3） */
export const APS_WORKFLOW_CHILD_SCHEDULE_TYPE_OPTIONS: WorkflowOptionItem[] = [
  { value: 2, desc: '次要排产' },
  { value: 3, desc: '不排产' },
];

/** 推算起点类别 */
export const APS_WORKFLOW_CALC_START_TYPE_OPTIONS: WorkflowOptionItem[] = [
  { value: 1, desc: '流程节点' },
  { value: 2, desc: '开单日期' },
  { value: 3, desc: '倒排基准日期' },
];

/** 推算参与项方式 */
export const APS_WORKFLOW_CALC_TERM_MODE_OPTIONS: WorkflowOptionItem[] = [
  { value: 1, desc: '加周期' },
  { value: 2, desc: '减周期' },
];

/** 是/否选项 */
export const APS_WORKFLOW_YES_NO_OPTIONS: WorkflowOptionItem[] = [
  { value: 0, desc: '否' },
  { value: 1, desc: '是' },
];

/** 订单类别字典编码 */
export const APS_WORKFLOW_ORDER_CLASS_DICT = 'order_class';

/** 根据枚举值返回可读中文名称，空值或未知值返回短横线 */
export function describeWorkflowOption(options: WorkflowOptionItem[], value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return '—';
  }
  return options.find((item) => item.value === value)?.desc ?? '—';
}
