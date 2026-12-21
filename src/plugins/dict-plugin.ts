/* * 字典插件 * 此插件为 公司 自创的插件 * * @author lzl * @date 2026-08-19 */ import { useDictStore } from '/@/store/modules/system/dict';
export default {
  install: (app) => {
    const dictPlugin = {};
    /**     * 根据枚举值获取描述     * @param {*} dictCode   字典编码     * @param {*} value     值     * @returns     */ dictPlugin.getDataLabels =
      function (dictCode, value) {
        return useDictStore().getDataLabels(dictCode, value);
      };
    app.config.globalProperties.$dictPlugin = dictPlugin;
    app.provide('dictPlugin', dictPlugin);
  },
};
