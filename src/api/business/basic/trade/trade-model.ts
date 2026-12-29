import type { Id } from '/@/types/id';

/** 港口与进出口费用。受控字段未获查看权时服务端省略该属性。 */
export interface BasicTradeVO {
  id: Id;
  version: number;
  name?: string | null;
  tradeKind?: string | null;
  parentId?: Id | null;
  parentName?: string | null;
  transportId?: Id | null;
  transportName?: string | null;
  price?: string | null;
  unit?: string | null;
  nameEn?: string | null;
  sortOrder?: number | null;
  remark?: string | null;
  disabledFlag?: boolean | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type BasicTradeInput = Pick<BasicTradeVO, 'name' | 'tradeKind' | 'parentId' | 'transportId' | 'price' | 'unit' | 'nameEn' | 'sortOrder' | 'remark'>;

export interface BasicTradeQueryDTO {
  parentId?: Id;
  keyword?: string;
  disabledFlag?: boolean;
}
