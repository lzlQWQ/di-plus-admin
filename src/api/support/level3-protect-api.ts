/** * 三级等保 api 封装 * * @author lzl * @date 2026-08-19 */ import { getRequest, putRequest } from '/@/lib/axios';
export const level3ProtectApi = {
  /**   * 查询 三级等保配置 @author lzl   */ queryConfig: () => {
    return getRequest('/admin/support/protect/level3protect/config');
  },
  /**   * 更新三级等保配置 @author lzl   */ update: (form: object): Promise<{ data: unknown; msg?: string }> => {
    return putRequest('/admin/support/protect/level3protect/config', form);
  },
};
