/** *  数据脱敏api * * @author lzl * @date 2026-08-19 */ import { getRequest } from '/@/lib/axios';
export const dataMaskingApi = {
  /**   * 查询脱敏数据   */ query: () => {
    return getRequest('/admin/support/dataMasking/demo');
  },
};
