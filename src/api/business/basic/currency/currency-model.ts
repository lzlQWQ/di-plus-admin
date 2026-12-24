import type { Id } from '/@/types/id';

/** 币种档案。受控字段未获查看权时服务端省略该属性。 */
export interface BasicCurrencyVO {
  id: Id;
  version: number;
  code?: string | null;
  name?: string | null;
  symbol?: string | null;
  standardId?: Id | null;
  standardName?: string | null;
  defaultFlag?: boolean | null;
  baseFlag?: boolean | null;
  exchangeRate?: string | null;
  exchangeRateType?: string | null;
  inExchangeRate?: string | null;
  outExchangeRate?: string | null;
  beginDate?: string | null;
  endDate?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type BasicCurrencyInput = Pick<
  BasicCurrencyVO,
  | 'code'
  | 'name'
  | 'symbol'
  | 'baseFlag'
  | 'defaultFlag'
  | 'standardId'
  | 'exchangeRate'
  | 'exchangeRateType'
  | 'inExchangeRate'
  | 'outExchangeRate'
  | 'beginDate'
  | 'endDate'
>;

export interface BasicCurrencyQueryDTO {
  keyword?: string;
  periodStart?: string;
  periodEnd?: string;
  standardId?: Id;
}
