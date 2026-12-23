/* *  key  常量 * * @author lzl
 * @date 2026-08-19
 */ /** * key前缀 */ const KEY_PREFIX = `di-plus-admin:${import.meta.env.MODE}:`;
/** * localStorageKey集合 */ export default {
  // 用户token
  USER_TOKEN: `${KEY_PREFIX}user_token`,
  // 跨标签共享登录标记
  LOGIN_STAMP: `${KEY_PREFIX}login_stamp`, // 用户权限点

  USER_POINTS: `${KEY_PREFIX}user_points`, // 用户的tag列表

  USER_TAG_NAV: `${KEY_PREFIX}user_tag_nav`, // app config 配置信息

  APP_CONFIG: `${KEY_PREFIX}app_config`, // 浏览器级网站设置，退出登录时保留

  HOME_QUICK_ENTRY: `${KEY_PREFIX}home_quick_entry`, // 通知信息已读

  NOTICE_READ: `${KEY_PREFIX}notice_read`, // 待办

  TO_BE_DONE: `${KEY_PREFIX}to_be_done`,
};
