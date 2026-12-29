export const SRM_RULE_SCOPE_ENUM = {
  COMPANY: { value: 'COMPANY', desc: '公司通用' },
  SUPPLIER: { value: 'SUPPLIER', desc: '工厂角色 · 原料厂' },
  FACTORY: { value: 'FACTORY', desc: '工厂角色 · 加工厂' },
  FABRIC: { value: '面料', desc: '主分类 · 面料' },
  ACCESSORY: { value: '辅料', desc: '主分类 · 辅料' },
  PROCESSING: { value: '加工厂', desc: '主分类 · 加工厂' },
};
export const SRM_RULE_STATUS_ENUM = {
  DRAFT: { value: 'DRAFT', desc: '待发布' },
  ACTIVE: { value: 'ACTIVE', desc: '生效中' },
  ARCHIVED: { value: 'ARCHIVED', desc: '已替代' },
};
export const SRM_RULE_REVIEW_MODE_ENUM = {
  HALF_YEAR: { value: 'HALF_YEAR', desc: '自然半年（1 月、7 月）' },
  DAYS_180: { value: 'DAYS_180', desc: '满 180 天' },
};

export default { SRM_RULE_SCOPE_ENUM, SRM_RULE_STATUS_ENUM, SRM_RULE_REVIEW_MODE_ENUM };
