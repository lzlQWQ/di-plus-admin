import { defineStore } from 'pinia';
import { appDefaultConfig } from '/@/config/app-config';
import localKey from '/@/constants/local-storage-key-const';
import type { AppConfig, ThemeType } from '/@/types/config';
import { resolveAppearance, systemDark } from '/@/theme/appearance';
import { localRead, localSave } from '/@/utils/local-util';

export const useAppConfigStore = defineStore({
  id: 'appConfig',
  state: (): AppConfig => ({
    ...appDefaultConfig,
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

// 只持久化网站设置中的选项。全屏状态、站点名称和系统当前配色不属于用户偏好。
function preferences(source: Record<string, unknown>) {
  const { websiteName: _site, ...saved } = appDefaultConfig;
  for (const key of Object.keys(saved) as (keyof typeof saved)[]) {
    const value = source[key];
    if (typeof saved[key] === 'boolean' && typeof value === 'boolean') Object.assign(saved, { [key]: value });
  }
  const { appearance, language, layout, menuMode, pageTagLocation, pageTagStyle, sideMenuWidth, borderRadius, pageWidth } = source;
  if (appearance === 'system' || appearance === 'light' || appearance === 'dark') saved.appearance = appearance;
  if (language === 'zh_CN' || language === 'en_US') saved.language = language;
  if (layout === 'side' || layout === 'side-expand' || layout === 'top' || layout === 'top-expand') saved.layout = layout;
  if (menuMode === 'auto' || menuMode === 'dark') saved.menuMode = menuMode;
  if (pageTagLocation === 'top' || pageTagLocation === 'center') saved.pageTagLocation = pageTagLocation;
  if (pageTagStyle === 'default' || pageTagStyle === 'antd' || pageTagStyle === 'chrome') saved.pageTagStyle = pageTagStyle;
  if (typeof sideMenuWidth === 'number' && sideMenuWidth >= 1 && Number.isFinite(sideMenuWidth)) saved.sideMenuWidth = sideMenuWidth;
  if (typeof borderRadius === 'number' && borderRadius >= 0 && borderRadius <= 6) saved.borderRadius = borderRadius;
  if (typeof pageWidth === 'string' && /^\d+(\.\d+)?(%|px)?$/.test(pageWidth)) saved.pageWidth = pageWidth;
  return saved;
}

// 同一浏览器中的登录页、各账号和标签页共用外观。账号和权限仍走各自的会话清理流程。
export function bindAppPreferences(config: ReturnType<typeof useAppConfigStore>) {
  const key = localKey.APP_CONFIG;
  let applying = false;
  function restore() {
    applying = true;
    try {
      config.$patch(preferences(JSON.parse(localRead(key) || '{}') ?? {}));
    } catch {
      config.reset();
    } finally {
      applying = false;
    }
  }
  restore();
  const stop = config.$subscribe(
    (_, state) => {
      if (applying) return;
      try {
        localSave(key, JSON.stringify(preferences({ ...state })));
      } catch {
        // 浏览器禁用存储或配额不足时仍保留本页的选择。
      }
    },
    { flush: 'sync', detached: true }
  );
  function sync(event: StorageEvent) {
    if (event.key === key || event.key === null) restore();
  }
  window.addEventListener('storage', sync);
  return () => {
    stop();
    window.removeEventListener('storage', sync);
  };
}
