/* * 字典 * * @author lzl
 * @date 2026-08-19
 */ import { postRequest, getRequest, putRequest, deleteRequest, type SessionRequestConfig } from '/@/lib/axios';
import { toId, toIdList, type IdInput, type IdListInput } from '/@/types/id';
export const dictApi = {
  // 获取所有字典code @author lzl

  queryList: () => {
    return getRequest('/admin/support/dict/list');
  }, // 获取全部字典数据 @author lzl

  queryDataList: (config?: SessionRequestConfig) => {
    return getRequest('/admin/support/dict/data/list', undefined, config);
  }, // 分页查询 @author lzl

  queryPage: (param: object) => {
    return getRequest('/admin/support/dict/page', param);
  }, // 添加 @author lzl

  create: (param: object) => {
    return postRequest('/admin/support/dict', param);
  }, // 更新 @author lzl

  update: (param: object) => {
    return putRequest('/admin/support/dict', param);
  }, // 字典-删除- @author lzl

  batchDelete: (idList: IdListInput) => {
    return deleteRequest('/admin/support/dict', toIdList(idList));
  }, // 字典 启用 禁用 @author lzl

  updateStatus: (id: IdInput) => {
    return putRequest('/admin/support/dict/status', { id: toId(id) });
  }, // ------------- 查询字典数据 -------------
  // 字典数据 分页查询 @author lzl

  queryItemList: (dictId: IdInput) => {
    return getRequest(`/admin/support/dict/data/list/${toId(dictId)}`);
  }, // 字典数据 添加 - @author lzl

  createData: (param: object) => {
    return postRequest('/admin/support/dict/data', param);
  }, // 字典数据 更新- @author lzl

  updateData: (param: object) => {
    return putRequest('/admin/support/dict/data', param);
  }, // 字典数据-删除- @author lzl

  batchDeleteData: (idList: IdListInput) => {
    return deleteRequest('/admin/support/dict/data', toIdList(idList));
  }, // 字典数据 启用 禁用 @author lzl

  updateDataStatus: (id: IdInput) => {
    return putRequest('/admin/support/dict/data/status', { id: toId(id) });
  },
};
