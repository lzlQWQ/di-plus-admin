import type { Id } from '/@/types/id';

/** 合同条款档案。受控字段未获查看权时服务端省略该属性。 */
export interface BasicCovenantVO {
  id: Id;
  version: number;
  name?: string | null;
  covenantType?: string | null;
  payType?: string | null;
  defaultFlag?: boolean | null;
  covenant?: string | null;
  covenantTw?: string | null;
  covenantEn?: string | null;
  disabledFlag?: boolean | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type BasicCovenantInput = Pick<
  BasicCovenantVO,
  'name' | 'covenantType' | 'payType' | 'defaultFlag' | 'covenant' | 'covenantTw' | 'covenantEn'
>;

export interface BasicCovenantQueryDTO {
  keyword?: string;
  covenantType?: string;
  disabledFlag?: boolean;
}
