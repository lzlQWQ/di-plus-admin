import { ConfigProvider, theme } from 'ant-design-vue';
import type { ThemeConfig } from 'ant-design-vue/es/config-provider/context';
import { computed, onScopeDispose, watchEffect } from 'vue';
import { observeAppearance } from '/@/theme/appearance';
import type { useAppConfigStore } from '/@/store/modules/system/app-config';

// 《品牌色彩规范》2.1–2.3。原色用于标志和强调，小字号文字使用高对比度延展色。
export const brand = { purple: '#9f82fd', yellow: '#fede45' };

const light = {
  canvas: '#f6f5fa',
  surface: '#ffffff',
  raised: '#ffffff',
  muted: '#f7f6fb',
  text: '#252136',
  secondary: '#615d73',
  subtle: '#706a81',
  line: '#e7e4ef',
  border: '#d4d0df',
  link: '#6541c8',
  hover: '#7652da',
  active: '#5030a7',
  selected: '#f1ecff',
  highlight: '#fff7ce',
  onHighlight: '#714d00',
  danger: '#bc272f',
  success: '#126944',
};
const dark = {
  canvas: '#14131b',
  surface: '#1e1c29',
  raised: '#282534',
  muted: '#262432',
  text: '#f3f1fc',
  secondary: '#c2bdd4',
  subtle: '#a7a1ba',
  line: '#373344',
  border: '#514c64',
  link: '#c2acff',
  hover: '#d3c3ff',
  active: '#ae91ff',
  selected: '#3c315b',
  highlight: '#4b3c21',
  onHighlight: '#ffe586',
  danger: '#ff959b',
  success: '#7edfb7',
};

export function brandTheme(isDark: boolean, menuDark: boolean, compact: boolean, borderRadius: number): ThemeConfig {
  const p = isDark ? dark : light;
  const menu = menuDark ? dark : light;
  const algorithm = [isDark ? theme.darkAlgorithm : theme.defaultAlgorithm];
  if (compact) algorithm.push(theme.compactAlgorithm);
  return {
    algorithm,
    token: {
      borderRadius,
      colorPrimary: p.link,
      colorPrimaryHover: p.hover,
      colorPrimaryActive: p.active,
      colorPrimaryBg: p.selected,
      colorPrimaryBgHover: isDark ? '#473968' : '#e7dfff',
      colorPrimaryBorder: brand.purple,
      colorPrimaryText: p.link,
      colorPrimaryTextHover: p.hover,
      colorLink: p.link,
      colorLinkActive: p.active,
      colorLinkHover: p.hover,
      colorInfo: p.link,
      colorText: p.text,
      colorTextHeading: p.text,
      colorTextSecondary: p.secondary,
      colorTextTertiary: p.subtle,
      colorTextPlaceholder: p.subtle,
      colorTextDisabled: isDark ? '#898398' : '#928da1',
      colorBgLayout: p.canvas,
      colorBgContainer: p.surface,
      colorBgElevated: p.raised,
      colorBorder: p.border,
      colorBorderSecondary: p.line,
      colorSplit: p.line,
      controlItemBgActive: p.selected,
      controlOutline: 'rgba(159,130,253,.25)',
    },
    components: {
      Radio: { colorTextLightSolid: isDark ? dark.canvas : light.surface },
      Switch: { colorTextLightSolid: isDark ? dark.canvas : light.surface },
      Checkbox: { colorWhite: isDark ? dark.canvas : light.surface },
      Button: {
        colorPrimary: isDark ? brand.purple : p.link,
        colorPrimaryHover: isDark ? '#b69fff' : p.hover,
        colorPrimaryActive: isDark ? '#9576fc' : p.active,
        colorTextLightSolid: isDark ? '#171027' : '#ffffff',
      },
      Menu: {
        colorItemBg: menu.surface,
        colorSubItemBg: menu.surface,
        colorItemText: menu.secondary,
        colorItemTextHover: menu.text,
        colorItemBgHover: menu.muted,
        colorItemTextSelected: menu.link,
        colorItemBgSelected: menu.selected,
        colorItemTextSelectedHorizontal: menu.link,
        colorItemBgSelectedHorizontal: menu.selected,
      },
      Table: { colorFillAlter: p.muted, controlItemBgActive: p.selected },
    },
  };
}

export function useBrandTheme(store: ReturnType<typeof useAppConfigStore>) {
  const stop = observeAppearance(window.matchMedia?.('(prefers-color-scheme: dark)'));
  onScopeDispose(stop);
  const config = computed(() => brandTheme(store.appearanceMode === 'dark', store.sideMenuTheme === 'dark', store.compactFlag, store.borderRadius));
  watchEffect(() => {
    const html = document.documentElement;
    html.dataset.theme = store.appearanceMode;
    html.style.colorScheme = store.appearanceMode;
    const palette = store.appearanceMode === 'dark' ? dark : light;
    const menu = store.sideMenuTheme === 'dark' ? dark : light;
    const colors = {
      ...brand,
      ...palette,
      'text-secondary': palette.secondary,
      primary: palette.link,
      'menu-bg': menu.surface,
      'menu-text': menu.text,
      'menu-muted': menu.muted,
      'menu-border': menu.border,
      'menu-secondary': menu.secondary,
    };
    for (const [key, color] of Object.entries(colors)) html.style.setProperty('--di-' + key, color);
    // 静态 Modal、message 和 notification 在根组件之外渲染。
    ConfigProvider.config({ theme: { ...config.value, primaryColor: palette.link } });
  });
  return config;
}
