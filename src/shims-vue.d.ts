/* * 枚举、图标、工具类 * * @author lzl * @date 2026-08-19 */ import { EnumPlugin } from '/@/types/enum';
import lodash from 'lodash';
declare module '*.vue' {
  import { Component } from 'vue';
  const component: Component;
  export default component;
} // 对vue进行类型补充说明
declare module '@vue/runtime-core' {
  interface ComponentCustomProperties {
    // 常量插件
    $enumPlugin: EnumPlugin; // 常量图标
    $privilege: (permission: string) => boolean;
    $antIcons: Readonly<Record<string, import('vue').Component | undefined>>; // lodash工具类
    $lodash: typeof lodash;
  }
}
