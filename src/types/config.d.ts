/* * 应用默认配置 * * @author lzl
 * @date 2026-08-19
 */ /** *  语言 i18n */ export type LanguageType = 'zh_CN' | 'en_US';
/** * 四种布局: 左侧、左侧展开、顶部、混合 */ export type LayoutType = 'side' | 'side-expand' | 'top' | 'top-expand';
export type Appearance = 'system' | 'light' | 'dark';
export type ThemeType = 'light' | 'dark';
/** * 应用信息配置 */ export interface AppConfig {
  // i18n 语言选择

  language: LanguageType; // 布局

  layout: LayoutType; // 主题

  menuMode: 'auto' | 'dark'; //标签页位置

  pageTagLocation: string; // 侧边菜单宽度 ， 默认为256px

  sideMenuWidth: number;
  appearance: Appearance;
  menuSingleExpandFlag: boolean;

  pageWidth: string; // 圆角

  borderRadius: number; // 标签页

  pageTagFlag: boolean; // 标签页样式: default、 antd、naive

  pageTagStyle: string; // 面包屑

  breadCrumbFlag: boolean; // 页脚

  footerFlag: boolean; // 帮助文档

  helpDocFlag: boolean; // 帮助文档默认展开

  helpDocExpandFlag: boolean; // 水印

  watermarkFlag: boolean; // 网站名称

  websiteName: string;
  compactFlag: boolean;

  // 全屏

  fullScreenFlag: boolean;
}
