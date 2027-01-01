export const statuses = [
  { value: 'DRAFT', desc: '草稿' },
  { value: 'APPROVED', desc: '已审核' },
  { value: 'VOID', desc: '已作废' },
] as const;
export type Status = (typeof statuses)[number]['value'];
export const statusOptions = statuses.map((item) => ({ ...item }));
export const isStatus = (value?: string): value is Status => statuses.some((item) => item.value === value);
