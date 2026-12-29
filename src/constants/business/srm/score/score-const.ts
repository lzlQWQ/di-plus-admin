export const SRM_SCORE_CENTER_ENUM = {
  DEV: { value: 'DEV', desc: '开发中心' },
  SUPPLY: { value: 'SUPPLY', desc: '供应链中心' },
};
export const SRM_SCORE_STATUS_ENUM = {
  PENDING: { value: 'PENDING', desc: '审批中' },
  APPROVED: { value: 'APPROVED', desc: '已批准' },
  RETURNED: { value: 'RETURNED', desc: '已退回' },
  REJECTED: { value: 'REJECTED', desc: '已驳回' },
  WITHDRAWN: { value: 'WITHDRAWN', desc: '已撤回' },
  CANCELLED: { value: 'CANCELLED', desc: '已终止' },
};
export const scoreGrades = ['S', 'A', 'B', 'C', 'D', 'E'].map((value) => ({ value, desc: value }));

export const SRM_SCORE_GRADE_ENUM = Object.fromEntries(scoreGrades.map((g) => [g.value, g]));
export default { SRM_SCORE_CENTER_ENUM, SRM_SCORE_STATUS_ENUM, SRM_SCORE_GRADE_ENUM };

export const gradeSources: Record<string, string> = {
  INITIAL: '初始化（暂定）',
  AUTO: '自动',
  FORCED: '强制',
  PAUSED: '暂停定级',
  PENDING: '待评分',
};
export const scoreOperations: Record<string, string> = {
  INIT: '初始化',
  APPROVED: '评分批准',
  ELIMINATED: '淘汰归零',
  RECALCULATED: '重新计算',
  IMPORTED: '受控导入',
};
