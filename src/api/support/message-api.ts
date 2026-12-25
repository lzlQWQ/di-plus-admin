import { getRequest, postRequest, putRequest, deleteRequest } from '/@/lib/axios';
import { toId, type IdInput } from '/@/types/id';
export const messageApi = {
  // 通知消息-分页查询
  queryPage: (param: object) => {
    return getRequest('/admin/support/message/page', param);
  }, // 通知消息-查询未读消息数
  queryUnreadCount: () => {
    return getRequest('/admin/support/message/unread-count');
  }, // 通知消息-标记已读
  markRead: (id: IdInput) => {
    return putRequest('/admin/support/message/status', { id: toId(id) });
  }, //通知消息-分页查询   @author lzl

  queryAdminPage: (param: object) => {
    return getRequest('/admin/message/page', param);
  }, //通知消息-新建  @author lzl

  send: (param: object) => {
    return postRequest('/admin/message', param);
  }, //通知消息-删除 @author lzl

  delete: (id: IdInput) => {
    return deleteRequest(`/admin/message/${toId(id)}`);
  },
};
