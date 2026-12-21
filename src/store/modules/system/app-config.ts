/* * 项目的配置信息 * * @author lzl
 * @date 2026-08-19
 */ import { defineStore } from 'pinia';
import { appDefaultConfig } from '/@/config/app-config';
import localStorageKeyConst from '/@/constants/local-storage-key-const';
import { errorReporter } from '/@/lib/error-reporter';
import { AppConfig } from '/@/types/config';
import { localRead } from '/@/utils/local-util';
let state = { ...appDefaultConfig };
const appConfigStr = localRead(localStorageKeyConst.APP_CONFIG);
let language = appDefaultConfig.language;
if (appConfigStr) {
  try {
    state = { ...appDefaultConfig, ...JSON.parse(appConfigStr) };
    language = state.language;
  } catch (e) {
    errorReporter.captureError(e);
  }
}
/** * 获取初始化的语言 */ export const getInitializedLanguage = function () {
  return language;
};
export const useAppConfigStore = defineStore({
  id: 'appConfig',
  state: (): AppConfig => ({
    // 读取 config 下的默认配置
    ...state,

    // 全屏

    fullScreenFlag: false,
  }),
  actions: {
    reset() {
      this.$patch({ ...appDefaultConfig });
    },
    showHelpDoc() {
      this.helpDocExpandFlag = true;
    },
    hideHelpDoc() {
      this.helpDocExpandFlag = false;
    },
    startFullScreen() {
      this.fullScreenFlag = true;
    },
    exitFullScreen() {
      this.fullScreenFlag = false;
    },
  },
});
