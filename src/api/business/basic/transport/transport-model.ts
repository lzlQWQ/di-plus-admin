import type { Id } from '/@/types/id';

/** 运输方式档案。受控字段未获查看权时服务端省略该属性。 */
export interface BasicTransportVO {
  id: Id;
  version: number;
  name?: string | null;
  arrivalDays?: number | null;
  remark?: string | null;
  disabledFlag?: boolean | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type BasicTransportInput = Pick<BasicTransportVO, 'name' | 'arrivalDays' | 'remark'>;

export interface BasicTransportQueryDTO {
  keyword?: string;
  disabledFlag?: boolean;
}
