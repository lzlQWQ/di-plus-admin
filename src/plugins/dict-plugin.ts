import type { App } from 'vue';
import { useDictStore } from '/@/store/modules/system/dict';
export default {
  install: (app: App) => {
    const dictPlugin: Pick<ReturnType<typeof useDictStore>, 'getDataLabels'> = {
      getDataLabels: (code, value) => useDictStore().getDataLabels(code, value),
    };
    app.config.globalProperties.$dictPlugin = dictPlugin;
    app.provide('dictPlugin', dictPlugin);
  },
};
