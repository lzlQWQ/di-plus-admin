import type { IdInput } from '/@/types/id';

/**
 * 通用下拉选项的接口返回结构。
 *
 * value 在接口边界允许为 number 或 string；组件进入状态前需转换为 Id。
 */
export interface SelectOption {
  label: string;
  value: IdInput;
}
