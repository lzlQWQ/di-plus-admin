/**
 * 不同环境下的配置信息
 */
interface ImportMetaEnv {
  // 后端接口地址

  VITE_APP_API_URL: string;
  // 项目标题

  VITE_APP_TITLE: string;
  // 项目环境：dev, sit, pre, prod

  VITE_APP_PROFILE: string;
  // 前后端接口加密密钥

  VITE_API_ENCRYPT_KEY: string;
}
