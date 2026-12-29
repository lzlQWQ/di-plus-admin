import Decimal from 'decimal.js';
import type { Id } from '/@/types/id';

// 单价最多 18 位有效数，计费数量最多 10 位，先精确相乘再按分四舍五入。
const FreightDecimal = Decimal.clone({ precision: 28 });

export function freightAmount(price: string, quantity: number) {
  return new FreightDecimal(price).times(quantity).toFixed(2, Decimal.ROUND_HALF_UP);
}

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
  currencyId?: Id | null;
  currencyName?: string | null;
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

export type BasicFreightInput = Pick<BasicFreightVO, 'name' | 'supplierId' | 'transportId' | 'depart' | 'destination' | 'beginDate' | 'endDate' | 'minQty' | 'maxQty' | 'unit' | 'price' | 'currencyId' | 'arrivalDays' | 'remark'>;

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
  currencyId?: Id;
}
