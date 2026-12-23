/* * 项目的配置信息 * * @author lzl
 * @date 2026-08-19
 */ import { defineStore } from 'pinia';
import { appDefaultConfig } from '/@/config/app-config';
import localStorageKeyConst from '/@/constants/local-storage-key-const';
import { errorReporter } from '/@/lib/error-reporter';
import type { AppConfig, ThemeType } from '/@/types/config';
import { resolveAppearance, systemDark } from '/@/theme/appearance';
import { localRead } from '/@/utils/local-util';
let state = { ...appDefaultConfig };
const appConfigStr = localRead(localStorageKeyConst.APP_CONFIG);
let language = appDefaultConfig.language;
if (appConfigStr) {
  try {
    const saved = JSON.parse(appConfigStr);
    // 只恢复当前配置，旧版固定色号及默认关闭夜间模式不应阻止跟随系统。
    const current = Object.keys(appDefaultConfig).filter((key) => Object.prototype.hasOwnProperty.call(saved, key));
    state = { ...appDefaultConfig, ...Object.fromEntries(current.map((key) => [key, saved[key]])) };
    if (!['light', 'dark', 'system'].includes(state.appearance)) state.appearance = 'system';
    if (state.menuMode !== 'dark') state.menuMode = 'auto';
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
  getters: {
    appearanceMode: (state): ThemeType => resolveAppearance(state.appearance, systemDark.value),
    menuLogo(): string {
      return this.sideMenuTheme === 'dark' ? '/brand/mark-white.svg' : '/brand/mark.svg';
    },
    sideMenuTheme(): ThemeType {
      return this.menuMode === 'dark' ? 'dark' : this.appearanceMode;
    },
  },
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
