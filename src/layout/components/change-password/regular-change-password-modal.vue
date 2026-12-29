<!--  *  定期强制修改密码  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-modal :open="visible" centered width="min(620px, 96vw)" :footer="null" :body-style="{ maxHeight: 'calc(90dvh - 56px)', overflow: 'auto' }"
    title="" :closable="false" :maskClosable="true">
    <a-alert style="width: min(550px, 100%); overflow-wrap: anywhere" message="根据《网络安全法》和《数据安全法》要求，需要定期修改密码保障数据安全！" type="warning" show-icon />
    <Password @on-success="refresh" />
  </a-modal>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import Password from '/@/views/system/account/components/password/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { loginApi } from '/@/api/system/login-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { Loading } from '/@/components/framework/loading/index';
  /**   * 修改密码弹窗   */ const visible = computed(() => {
    return useUserStore().$state.needUpdatePwdFlag;
  });
  /**   * 刷新   */ async function refresh() {
    const snapshot = captureSession();
    try {
      Loading.show(); //获取登录用户信息
      const res = await loginApi.queryInfo({ sessionSnapshot: snapshot }); //更新用户信息到pinia
      if (!isCurrentSession(snapshot)) return;
      useUserStore().setUserLoginInfo(res.data);
    } catch (e) {
      if (!isStaleSessionError(e)) {
        errorReporter.captureError(e);
      }
    } finally {
      Loading.hide();
    }
  }
</script>
