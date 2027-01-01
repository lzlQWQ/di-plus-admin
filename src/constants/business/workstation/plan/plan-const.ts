export const statuses = [
  { value: 'DRAFT', desc: '草稿' },
  { value: 'APPROVED', desc: '已审核' },
  { value: 'VOID', desc: '已作废' },
] as const;
export const modes = [
  { value: 'PERSON', desc: '人员' },
  { value: 'MACHINE', desc: '机台' },
] as const;
export type Mode = (typeof modes)[number]['value'];
export type Status = (typeof statuses)[number]['value'];
export const statusOptions = statuses.map((item) => ({ ...item }));
export const modeOptions = modes.map((item) => ({ ...item }));
export const isStatus = (value?: string): value is Status => statuses.some((item) => item.value === value);
export const isMode = (value?: string): value is Mode => modes.some((item) => item.value === value);
