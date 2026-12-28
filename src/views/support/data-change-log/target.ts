import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';

/** 只接受已注册业务的单条记录，保留字符串主键精度。 */
export function changeLogTarget(businessType: unknown, targetDataId: unknown) {
  if (typeof targetDataId !== 'string' || !/^[1-9]\d{0,18}$/.test(targetDataId)) return;
  const entry = Object.values(DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM).find((type) => String(type.value) === businessType);
  // 动态字段历史必须在原资源和原记录上下文中查询，不能只凭目标主键跳转。
  if (entry && entry !== DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.PAGE_EXTENSION) return { businessType: entry.value, targetDataId };
}
