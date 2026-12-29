/*
 * 排产档案-生产周期领域常量、枚举选项与表格标识
 *
 * @author lzl
 * @since 2026-12-28
 */

/** 生产周期表格列配置持久化标识（T7 统一同步至 table-id-const.ts） */
export const APS_PERIOD_TABLE_ID = 30803;

/** 通用选项结构 */
export interface PeriodOptionItem {
  value: number;
  desc: string;
}

/** 生产周期启禁用状态选项（0 启用、1 禁用） */
export const APS_PERIOD_DISABLED_OPTIONS: PeriodOptionItem[] = [
  { value: 0, desc: '启用' },
  { value: 1, desc: '禁用' },
];

/** 类型 7 子流程串并行计算方式选项（0 串行、1 并行） */
export const APS_PERIOD_PARALLEL_OPTIONS: PeriodOptionItem[] = [
  { value: 0, desc: '串行' },
  { value: 1, desc: '并行' },
];

/** 子流程子节点参与汇总计算选项（0 不参与、1 参与） */
export const APS_PERIOD_SELECTED_OPTIONS: PeriodOptionItem[] = [
  { value: 0, desc: '不参与' },
  { value: 1, desc: '参与' },
];

/** 来源流程适用订单类型选项 */
export const APS_PERIOD_ORDER_TYPE_OPTIONS: PeriodOptionItem[] = [
  { value: 0, desc: '订单流程' },
  { value: 1, desc: '样板流程' },
  { value: 2, desc: '面料生产订单流程' },
];

/** 流程行排产类型选项（只读回显） */
export const APS_PERIOD_SCHEDULE_TYPE_OPTIONS: PeriodOptionItem[] = [
  { value: 1, desc: '主排产' },
  { value: 2, desc: '次要排产' },
  { value: 3, desc: '不排产' },
];

/** 根据枚举值返回可读中文名称，空值或未知值返回短横线 */
export function describePeriodOption(options: PeriodOptionItem[], value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return '—';
  }
  return options.find((item) => item.value === value)?.desc ?? '—';
}
