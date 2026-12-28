import type { Id } from '/@/types/id';

/** 银行账号档案。受控字段未获查看权时服务端省略该属性。 */
export interface BasicBankAccountVO {
  id: Id;
  version: number;
  name?: string | null;
  bankName?: string | null;
  bankAccount?: string | null;
  accountOwner?: string | null;
  creditLimit?: string | null;
  voucherSubjectId?: Id | null;
  voucherSubjectName?: string | null;
  remark?: string | null;
  disabledFlag?: boolean | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type BasicBankAccountInput = Pick<
  BasicBankAccountVO,
  'name' | 'bankName' | 'bankAccount' | 'accountOwner' | 'creditLimit' | 'voucherSubjectId' | 'voucherSubjectName' | 'remark'
>;

export interface BasicBankAccountQueryDTO {
  keyword?: string;
  disabledFlag?: boolean;
}
