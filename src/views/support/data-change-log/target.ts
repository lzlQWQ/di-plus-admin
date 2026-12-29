import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';

/** 只接受已注册业务的单条记录，保留字符串主键精度。 */
export function changeLogTarget(businessType: unknown, targetDataId: unknown) {
  if (typeof targetDataId !== 'string' || !/^[1-9]\d{0,18}$/.test(targetDataId)) return;
  const entry = Object.values(DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM).find((type) => String(type.value) === businessType);
  // 动态字段、样衣及客户价格历史须在原单核验资源和记录范围，不能只凭目标主键跳转。
  if (entry && !Object.hasOwn(entry, 'documentHistory') && entry !== DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.PAGE_EXTENSION &&
    entry !== DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.SAMPLE && entry !== DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.PRODUCT_CUSTOMER_PRICE) {
    return { businessType: entry.value, targetDataId };
  }
}
