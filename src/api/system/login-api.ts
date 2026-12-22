/* *  登录 * * @author lzl * @date 2026-08-19 */
import { deleteRequest, getRequest, postRequest, type SessionRequestConfig } from '/@/lib/axios';

export const loginApi = {
  /** 登录 @author lzl */
  login: (param: unknown, config?: SessionRequestConfig) => {
    return postRequest('/admin/login', param, { ...config, sessionMode: 'anonymous' });
  },
  /** 退出登录 @author lzl */
  logout: (config?: SessionRequestConfig) => {
    return deleteRequest('/admin/login', undefined, undefined, config);
  },
  /** 获取验证码 @author lzl */
  queryCaptcha: (config?: SessionRequestConfig) => {
    return getRequest('/admin/login/captcha', undefined, { ...config, sessionMode: 'anonymous' });
  },
  /** 获取登录信息 @author lzl */
  queryInfo: (config?: SessionRequestConfig) => {
    return getRequest('/admin/login', undefined, config);
  },
  /** 仅检查当前账号的权限版本，不更新会话活跃时间。 */
  queryPermissionVersion: (config?: SessionRequestConfig) => {
    return getRequest('/admin/login/permission-version', undefined, { ...config, backgroundProbe: true });
  },
  /** 获取邮箱登录验证码 @author lzl */
  sendEmailCode: (username: string, config?: SessionRequestConfig) => {
    return postRequest(`/admin/login/email-code/${username}`, undefined, { ...config, sessionMode: 'anonymous' });
  },
  /** 获取双因子登录标识 @author lzl */
  queryTwoFactorFlag: (config?: SessionRequestConfig) => {
    return getRequest('/admin/login/two-factor', undefined, { ...config, sessionMode: 'anonymous' });
  },
};
