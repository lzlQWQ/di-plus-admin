/* * 缓存 * * @author lzl
 * @date 2026-08-19
 */ import { getRequest, deleteRequest } from '/@/lib/axios';
export const cacheApi = {
  // 获取某个缓存的所有key @author lzl

  queryKeys: (cacheName) => {
    return getRequest(`/admin/support/cache/keys/${cacheName}`);
  }, // 移除某个缓存 @author lzl

  remove: (cacheName) => {
    return deleteRequest(`/admin/support/cache/${cacheName}`);
  }, // 获取所有缓存 @author lzl

  queryNames: () => {
    return getRequest('/admin/support/cache/names');
  },
};
