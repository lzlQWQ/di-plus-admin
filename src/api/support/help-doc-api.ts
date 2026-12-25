/* * 帮助文档 * * @author lzl
 * @date 2026-08-19
 */ import { postRequest, getRequest, putRequest, deleteRequest } from '/@/lib/axios';
import { toId, type IdInput } from '/@/types/id';
export const helpDocApi = {
  // 【管理】帮助文档-分页查询 @author lzl

  query: (param: object) => {
    return getRequest('/admin/support/helpDoc/page', param);
  }, //【管理】帮助文档-更新 @author lzl

  update: (param: object) => {
    return putRequest('/admin/support/helpDoc', param);
  }, // 【管理】帮助文档-添加 @author lzl

  add: (param: object) => {
    return postRequest('/admin/support/helpDoc', param);
  }, //【管理】帮助文档-删除 @author lzl

  delete: (id: IdInput) => {
    return deleteRequest(`/admin/support/helpDoc/${toId(id)}`);
  }, //【管理】帮助文档-获取详情 @author lzl

  queryDetail: (id: IdInput) => {
    return getRequest(`/admin/support/helpDoc/${toId(id)}`);
  }, //【管理】帮助文档-根据关联id查询 @author lzl

  queryListByRelation: (relationId: IdInput) => {
    return getRequest(`/admin/support/helpDoc/list/${toId(relationId)}`);
  }, //----------------------- 用户相关 --------------------------------
  //【用户】帮助文档-查询全部 @author lzl

  queryUserList() {
    return getRequest('/admin/support/helpDoc/user/list');
  }, //【用户】帮助文档-查询全部 @author lzl

  queryUserDetail(id: IdInput) {
    return getRequest(`/admin/support/helpDoc/user/${toId(id)}`);
  }, //【用户】帮助文档-查询 查看记录 @author lzl

  queryViewRecord(param: object) {
    return getRequest('/admin/support/helpDoc/user/record', param);
  },
};
