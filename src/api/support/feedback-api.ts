/* * 意见反馈 * * @author lzl
 * @date 2026-08-19
 */ import { postRequest, getRequest } from '/@/lib/axios';
export const feedbackApi = {
  // 意见反馈-新增

  create: (params: object) => {
    return postRequest('/admin/support/feedback', params);
  }, // 意见反馈-分页查询

  queryPage: (params: object) => {
    return getRequest('/admin/support/feedback/page', params);
  },
};
