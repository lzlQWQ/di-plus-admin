import type { Id } from '/@/types/id';

/** 款式风格。受控字段未获查看权时服务端省略该属性。 */
export interface ProductStyleVO {
  id: Id;
  version: number;
  name?: string | null;
  workMinutes?: string | null;
  remark?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type ProductStyleInput = Pick<ProductStyleVO, 'name' | 'workMinutes' | 'remark'>;

export interface ProductStyleQueryDTO {
  keyword?: string;
}
