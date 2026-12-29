import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { Values } from '/@/components/business/design/page-design';

export interface ContractInput {
  number?: string | null;
  companyId?: Id | null;
  name?: string | null;
  shortName?: string | null;
  nameEn?: string | null;
  nameTw?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  legalRepresentative?: string | null;
  companyAddress?: string | null;
  linkName?: string | null;
  linkTel?: string | null;
  disabledFlag?: boolean | null;
  sharedIds?: Id[] | null;
  remark?: string | null;
  createTime?: string | null;
  updateTime?: string | null;
  partyId?: Id | null;
  taxNo?: string | null;
  bankName?: string | null;
  bankAccount?: string | null;
  supplierId?: Id | null;
  factoryId?: Id | null;
  beginDate?: string | null;
  endDate?: string | null;
  terms?: string | null;
  approved?: boolean | null;
  lineId?: Id | null;
  periodStart?: string | null;
  peopleQty?: number | null;
  hours?: string | null;
  days?: string | null;
  attendance?: string | null;
  efficiency?: string | null;
  smv?: string | null;
  capacityQty?: string | null;
  id?: Id;
  version?: number;
  companyName?: string;
  partyName?: string;
  factoryName?: string;
  supplierName?: string;
  lineName?: string;
  extensions?: Values;
}
export type ContractRow = ContractInput & { id: Id; version: number };
export type ContractResource = 'basicContractParty' | 'basicContractTitle' | 'basicAgreement' | 'basicCapacity';
export interface ContractQuery extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  extensionFilter?: string;
}
export interface ContractField {
  key: keyof ContractInput;
  label: string;
  required?: boolean;
  max?: number;
  kind: 'ref' | 'readonly' | 'switch' | 'integer' | 'decimal' | 'date' | 'text';
}
export interface ContractDefinition {
  title: string;
  permission: string;
  tableId: number;
  fields: ContractField[];
}

/** 独立操作不允许借用普通更新，且只提交有权变更的差异。 */
export function contractPatch(fields: ContractField[], current: ContractInput, old: ContractInput, writable: (field: ContractField) => boolean) {
  const changes: ContractInput = {};
  for (const field of fields) {
    if (field.kind === 'readonly' || !writable(field)) continue;
    const key = field.key;
    const value = current[key] === '' ? null : current[key] ?? null;
    if (value !== (old[key] ?? null)) Object.assign(changes, { [key]: value });
  }
  return changes;
}
