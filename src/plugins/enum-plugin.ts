/* * 枚举插件 * 此插件为 公司 自创的插件 * * @author lzl
 * @date 2026-08-19
 */ import _ from 'lodash';
import { App } from 'vue';
import { FLAG_NUMBER_ENUM } from '/@/constants/common-const';
import { EnumDefinition, EnumRegistry, EnumItem, EnumPlugin } from '/@/types/enum';
export default {
  install: (app: App, enumRegistry: EnumRegistry<EnumItem["value"]>): void => {
    const enumPlugin = {} as EnumPlugin;
    /**     * 根据枚举值获取描述     * @param {*} constantName 枚举名     * @param {*} value          枚举值     * @returns     */ enumPlugin.getDescByValue =
      function (constantName: string, value: any): string {
        if (!enumRegistry || !Object.prototype.hasOwnProperty.call(enumRegistry, constantName)) {
          console.error('无法找到变量名称：' + constantName + '，请检查 /constants/index.js 文件中是否引入此变量！');
          return '';
        } // boolean类型需要做特殊处理

        if (constantName === 'FLAG_NUMBER_ENUM' && !_.isUndefined(value) && typeof value === 'boolean') {
          value = value ? FLAG_NUMBER_ENUM.TRUE.value : FLAG_NUMBER_ENUM.FALSE.value;
        }
const enumDefinition: EnumDefinition<EnumItem["value"]> = enumRegistry[constantName];
        for (const item in enumDefinition) {
          if (enumDefinition[item].value === value) {
            return enumDefinition[item].desc;
          }
        }
        return '';
      };
    /**     * 根据枚举名获取对应的描述键值对[{value:desc}]     * @param {*} constantName 枚举名     * @returns     */ enumPlugin.getValueDescList =
      function <T>(constantName: string): EnumItem<T>[] {
        if (!Object.prototype.hasOwnProperty.call(enumRegistry, constantName)) {
          console.error('无法找到变量名称：' + constantName + '，请检查 /constants/index.js 文件中是否引入此变量！');
          return [];
        }
const result: EnumItem<T>[] = [];
        const targetEnumDefinition = enumRegistry[constantName];
        for (const item in targetEnumDefinition) {
          result.push(targetEnumDefinition[item] as any);
        }
        return result;
      };
    /**     * 根据枚举名获取对应的value描述键值对{value:desc}     * @param {*} constantName 枚举名     * @returns     */ enumPlugin.getValueDesc =
      function (constantName: string): { [key: string]: string } {
        if (!Object.prototype.hasOwnProperty.call(enumRegistry, constantName)) {
          console.error('无法找到变量名称：' + constantName + '，请检查 /constants/index.js 文件中是否引入此变量！');
          return {};
        }
const enumDefinition = enumRegistry[constantName];
        const result = {} as { [key: string]: string };
        for (const item in enumDefinition) {
          const key: string = enumDefinition[item].value + '';
          result[key] = enumDefinition[item].desc;
        }
        return result;
      };
    app.config.globalProperties.$enumPlugin = enumPlugin;
    app.provide('enumPlugin', enumPlugin);
  },
};
