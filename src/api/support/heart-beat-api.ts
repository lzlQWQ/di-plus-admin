/* * 心跳 * * @author lzl
 * @date 2026-08-19
 */ import { getRequest } from '/@/lib/axios';
export const heartBeatApi = {
  // 分页查询 @author lzl

  queryList: (param: object) => {
    return getRequest('/admin/support/heartBeat/page', param);
  },
};
