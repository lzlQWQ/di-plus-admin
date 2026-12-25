/* * 项目启动入口方法 * * @author lzl
 * @date 2026-08-19
 */ import { createApp, watch } from 'vue';
import { bindAppPreferences, useAppConfigStore } from '/@/store/modules/system/app-config';
import Antd from 'ant-design-vue';
import * as antIcons from '@ant-design/icons-vue';
import lodash from 'lodash';
import JsonViewer from 'vue3-json-viewer';
import 'vue3-json-viewer/dist/index.css';
import App from './App.vue';
import { errorReporter } from '/@/lib/error-reporter';
import { loginApi } from '/@/api/system/login-api';
import constantsInfo from '/@/constants/index';
import { privilegeDirective } from '/@/directives/privilege';
import i18n from '/@/i18n/index';
import privilegePlugin from '/@/plugins/privilege-plugin';
import dictPlugin from '/@/plugins/dict-plugin';
import enumPlugin from '/@/plugins/enum-plugin';
import { buildRoutes, router } from '/@/router';
import { store } from '/@/store';
import { useUserStore } from '/@/store/modules/system/user';
import 'ant-design-vue/dist/reset.css';
import '/@/theme/index.less';
import { localRead } from '/@/utils/local-util';
import LocalStorageKeyConst from '/@/constants/local-storage-key-const';
import '/@/utils/ployfill';
import { useDictStore } from '/@/store/modules/system/dict';
import { dictApi } from '/@/api/support/dict-api';
import {
  captureSession,
  getCurrentLoginStamp,
  getSessionGeneration,
  isCurrentSession,
  isStaleSessionError,
  type SessionSnapshot,
} from '/@/lib/session-response';
import { startPermissionSync } from '/@/lib/permission-sync';
import { idRowKey } from '/@/types/id';

async function getLoginInfo(bootstrapToken: string, bootstrapStamp: string) {
  const bootstrapSnapshot: SessionSnapshot = {
    token: bootstrapToken,
    generation: getSessionGeneration(),
    loginStamp: bootstrapStamp,
  };
  try {
    // 获取登录用户信息，启动校验只绑定核实过的标记，不算新登录
    const res = await loginApi.queryInfo({
      sessionMode: 'bootstrap',
      sessionSnapshot: bootstrapSnapshot,
    });
    if (
      localRead(LocalStorageKeyConst.USER_TOKEN) !== bootstrapToken ||
      getCurrentLoginStamp() !== bootstrapStamp ||
      getSessionGeneration() !== bootstrapSnapshot.generation
    ) {
      await initVue();
      return;
    }
    useUserStore(store).setUserLoginInfo(res.data, { loginStamp: bootstrapStamp });
    buildRoutes();
    const activeSnapshot = captureSession();
    if (useUserStore(store).hasPermission('support:dict:query')) {
      try {
        const dictRes = await dictApi.queryDataList();
        if (isCurrentSession(activeSnapshot)) {
          useDictStore(store).initData(dictRes.data);
        }
      } catch (error) {
        if (!isStaleSessionError(error)) {
          errorReporter.captureError(error);
        }
      }
    }
    await initVue();
  } catch (e) {
    if (!isStaleSessionError(e)) {
      errorReporter.captureError(e);
    }
    await initVue();
  }
}
async function initVue() {
  const vueApp = createApp(App);
  const app = vueApp
    .use(router)
    .use(store)
    .use(i18n)
    .use(Antd)
    .use(enumPlugin, constantsInfo)
    .use(privilegePlugin)
    .use(dictPlugin)
    .use(JsonViewer); //注入权限

  app.directive('privilege', {
    mounted(el, binding) {
      privilegeDirective(el, binding);
    },
  }); // 注册图标组件

  Object.keys(antIcons).forEach((key) => {
    app.component(key, antIcons[key as keyof typeof antIcons]);
  }); //全局

  app.config.globalProperties.$antIcons = antIcons;
  app.config.globalProperties.$lodash = lodash; //挂载
  app.config.globalProperties.$idRowKey = idRowKey;

  const config = useAppConfigStore(store);
  const stopPreferences = bindAppPreferences(config);
  const stopLanguage = watch(() => config.language, (language) => {
    i18n.global.locale.value = language;
  }, { immediate: true, flush: 'sync' });
  if (import.meta.hot) import.meta.hot.dispose(() => {
    stopPreferences();
    stopLanguage();
  });
  app.mount('#app');
  const stopPermissionSync = startPermissionSync();
  if (import.meta.hot) import.meta.hot.dispose(stopPermissionSync);
} //不需要获取用户信息、用户菜单、用户菜单动态路由，直接初始化vue即可
const token = localRead(LocalStorageKeyConst.USER_TOKEN);
if (!token) {
  await initVue();
} else {
  await getLoginInfo(token, getCurrentLoginStamp());
}
