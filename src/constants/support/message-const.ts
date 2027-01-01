export const BUSINESS_MESSAGE_CHANNEL_ENUM = {
  MAIL: { value: 1, desc: '站内信' },
};
export const BUSINESS_MESSAGE_BUSINESS_TYPE_ENUM = {
  GENERAL: { value: 0, desc: '通用消息' },
  ORDER_TASK: { value: 1, desc: '订单任务' },
  APPROVAL_COPY: { value: 2, desc: '订单审批抄送' },
  PURCHASE_REMINDER: { value: 3, desc: '采购站内催复' },
};
export const MESSAGE_RECEIVE_TYPE_ENUM = { EMPLOYEE: { value: 1, desc: '员工' } };
export default { BUSINESS_MESSAGE_CHANNEL_ENUM, BUSINESS_MESSAGE_BUSINESS_TYPE_ENUM, MESSAGE_RECEIVE_TYPE_ENUM };
