import type { Id } from '/@/types/id';

/** 分段运价。受控字段未获查看权时服务端省略该属性。 */
export interface BasicFreightVO {
  id: Id;
  version: number;
  name?: string | null;
  supplierId?: Id | null;
  supplierName?: string | null;
  transportId?: Id | null;
  transportName?: string | null;
  depart?: string | null;
  destination?: string | null;
  beginDate?: string | null;
  endDate?: string | null;
  minQty?: number | null;
  maxQty?: number | null;
  unit?: string | null;
  price?: string | null;
  arrivalDays?: number | null;
  remark?: string | null;
  approvedFlag?: boolean | null;
  disabledFlag?: boolean | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type BasicFreightInput = Pick<BasicFreightVO, 'name' | 'supplierId' | 'transportId' | 'depart' | 'destination' | 'beginDate' | 'endDate' | 'minQty' | 'maxQty' | 'unit' | 'price' | 'arrivalDays' | 'remark'>;

export interface BasicFreightQueryDTO {
  keyword?: string;
  disabledFlag?: boolean;
}

export interface BasicFreightMatch {
  supplierId: Id;
  transportId: Id;
  depart: string;
  destination: string;
  unit: string;
  date: string;
  qty: number;
}
