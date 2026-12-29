export const SRM_RELATION_STATE_ENUM = {
  OBSERVING: { value: 'OBSERVING', desc: '待考察', color: 'default' },
  SAMPLING: { value: 'SAMPLING', desc: '打样中', color: 'cyan' },
  TRIAL: { value: 'TRIAL', desc: '试单中', color: 'blue' },
  FORMAL: { value: 'FORMAL', desc: '正式合作', color: 'green' },
  LIMITED: { value: 'LIMITED', desc: '限制合作', color: 'orange' },
  PAUSED: { value: 'PAUSED', desc: '暂停合作', color: 'red' },
  ELIMINATED: { value: 'ELIMINATED', desc: '已淘汰', color: 'volcano' },
} as const;

export const SRM_RELATION_ACTION_ENUM = {
  ADD: { value: 'ADD', desc: '追加分类' },
  PRIMARY: { value: 'PRIMARY', desc: '设为主要分类' },
  REMOVE: { value: 'REMOVE', desc: '解除关联' },
  RESTORE: { value: 'RESTORE', desc: '恢复关联' },
  STATE: { value: 'STATE', desc: '变更合作状态' },
  TRANSFER: { value: 'TRANSFER', desc: '移交维护人' },
} as const;

export const SRM_RELATION_STATUS_ENUM = {
  PENDING: { value: 'PENDING', desc: '待处理', color: 'blue' },
  APPROVED: { value: 'APPROVED', desc: '已通过', color: 'green' },
  REJECTED: { value: 'REJECTED', desc: '已驳回', color: 'red' },
  RETURNED: { value: 'RETURNED', desc: '已退回', color: 'orange' },
  WITHDRAWN: { value: 'WITHDRAWN', desc: '已撤回', color: 'default' },
} as const;

export default { SRM_RELATION_STATE_ENUM, SRM_RELATION_ACTION_ENUM, SRM_RELATION_STATUS_ENUM };
