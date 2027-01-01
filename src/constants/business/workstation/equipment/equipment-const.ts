export const equipmentTypes = [
  { value: 'ENABLED', desc: '启用' },
  { value: 'DISABLED', desc: '停用' },
] as const;

export type EquipmentStatus = (typeof equipmentTypes)[number]['value'];
export const statusOptions = equipmentTypes.map((item) => ({ ...item }));
export const isStatus = (value?: string): value is EquipmentStatus => equipmentTypes.some((item) => item.value === value);
