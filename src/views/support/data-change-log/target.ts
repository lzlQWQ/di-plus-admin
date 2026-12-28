import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';

/** 只接受已注册业务的单条记录，保留字符串主键精度。 */
export function changeLogTarget(businessType: unknown, targetDataId: unknown) {
  if (typeof targetDataId !== 'string' || !/^[1-9]\d{0,18}$/.test(targetDataId)) return;
  const entry = Object.values(DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM).find((type) => String(type.value) === businessType);
  if (entry) return { businessType: entry.value, targetDataId };
}
