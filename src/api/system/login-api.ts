/* *  登录 * * @author lzl * @date 2026-08-19 */ import { getRequest, postRequest, deleteRequest } from '/@/lib/axios';
export const loginApi = {
  /**   * 登录 @author lzl   */ login: (param) => {
    return postRequest('/admin/login', param);
  },
  /**   * 退出登录 @author lzl   */ logout: () => {
    return deleteRequest('/admin/login');
  },
  /**   * 获取验证码 @author lzl   */ queryCaptcha: () => {
    return getRequest('/admin/login/captcha');
  },
  /**   * 获取登录信息 @author lzl   */ queryInfo: () => {
    return getRequest('/admin/login');
  },
  /**   * 获取邮箱登录验证码 @author lzl   */ sendEmailCode: (username) => {
    return postRequest(`/admin/login/email-code/${username}`);
  },
  /**   * 获取双因子登录标识 @author lzl   */ queryTwoFactorFlag: () => {
    return getRequest('/admin/login/two-factor');
  },
};
