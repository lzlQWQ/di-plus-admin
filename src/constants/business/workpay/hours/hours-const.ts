export const hoursStates = [
  { value: 'DRAFT', desc: '草稿' },
  { value: 'APPROVED', desc: '已审核' },
  { value: 'FINANCED', desc: '已财核' },
  { value: 'VOID', desc: '已作废' },
] as const;

export type HoursStatus = (typeof hoursStates)[number]['value'];
export const statusOptions = hoursStates.map((item) => ({ ...item }));
export const isStatus = (value?: string): value is HoursStatus => hoursStates.some((item) => item.value === value);
export const transitions = [
  { key: 'approve', label: '审核', from: 'DRAFT' },
  { key: 'revoke', label: '撤审', from: 'APPROVED' },
  { key: 'finance', label: '财核', from: 'APPROVED' },
  { key: 'unfinance', label: '撤销财核', from: 'FINANCED' },
  { key: 'void', label: '作废', from: 'DRAFT' },
] as const;
export type HoursAction = (typeof transitions)[number]['key'];
