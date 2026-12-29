export const SRM_PROFILE_ACTION_ENUM = {
  ADMIT: { value: 'ADMIT', desc: '准入' },
  CHANGE: { value: 'CHANGE', desc: '资料变更' },
  ENABLE: { value: 'ENABLE', desc: '启用' },
  DISABLE: { value: 'DISABLE', desc: '停用' },
  EXIT: { value: 'EXIT', desc: '清退' },
} as const;
export const SRM_PROFILE_ABILITY_ENUM = {
  YES: { value: 'YES', desc: '可开票', color: 'success' },
  NO: { value: 'NO', desc: '不可开票', color: 'error' },
  UNKNOWN: { value: 'UNKNOWN', desc: '待确认', color: 'warning' },
} as const;
export const SRM_PROFILE_KIND_ENUM = {
  SPECIAL: { value: 'SPECIAL', desc: '专票' },
  NORMAL: { value: 'NORMAL', desc: '普票' },
  NONE: { value: 'NONE', desc: '无' },
} as const;
export const SRM_PROFILE_SUPPLY_ENUM = {
  FABRIC: { value: 'FABRIC', desc: '面料' },
  TRIM: { value: 'TRIM', desc: '辅料' },
  BOTH: { value: 'BOTH', desc: '面辅料' },
  FACTORY: { value: 'FACTORY', desc: '加工厂' },
} as const;
export const SRM_PROFILE_STATUS_ENUM = {
  PENDING: { value: 'PENDING', desc: '审批中', color: 'processing' },
  APPROVED: { value: 'APPROVED', desc: '已通过', color: 'success' },
  REJECTED: { value: 'REJECTED', desc: '已驳回', color: 'error' },
  RETURNED: { value: 'RETURNED', desc: '已退回', color: 'warning' },
  WITHDRAWN: { value: 'WITHDRAWN', desc: '已撤回' },
} as const;
export const SRM_PROFILE_STAGE_ENUM = {
  DIRECTOR1: { value: 'DIRECTOR1', desc: '供应链总监' },
  DIRECTOR2: { value: 'DIRECTOR2', desc: '设计总监' },
  FINANCE: { value: 'FINANCE', desc: '财务复核' },
  ARCHIVE: { value: 'ARCHIVE', desc: '已归档', color: 'success' },
} as const;
export default {
  SRM_PROFILE_ACTION_ENUM,
  SRM_PROFILE_ABILITY_ENUM,
  SRM_PROFILE_KIND_ENUM,
  SRM_PROFILE_SUPPLY_ENUM,
  SRM_PROFILE_STATUS_ENUM,
  SRM_PROFILE_STAGE_ENUM,
};
