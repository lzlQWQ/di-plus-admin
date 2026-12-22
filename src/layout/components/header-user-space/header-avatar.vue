<!--  * 头像  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-dropdown class="header-trigger" :get-popup-container="getPopupContainer">
    <div class="wrapper">
      <img class="avatar-image" :src="avatar" v-if="avatar" />
      <a-avatar v-else style="margin: 0 5px" :size="20" id="adminAvatar"> {{ avatarName }} </a-avatar> <span class="name">{{ realName }}</span>
    </div>
    <template #overlay>
      <a-menu :class="['avatar-menu']">
        <a-menu-item @click="toAccount()"> <span>个人中心</span> </a-menu-item>
        <a-menu-item @click="toAccount(ACCOUNT_MENU.PASSWORD.menuId)"> <span>修改密码</span> </a-menu-item>
        <a-menu-item @click="onLogout"> <span>退出登录</span> </a-menu-item>
      </a-menu>
    </template>
  </a-dropdown>
  <HeaderResetPassword ref="resetPasswordRef" />
</template>
<script setup lang="ts">
  import { computed, onMounted, ref } from 'vue';
  import { useRouter } from 'vue-router';
  import { loginApi } from '/@/api/system/login-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { clearDynamicRoutes } from '/@/router';
  import { useUserStore } from '/@/store/modules/system/user';
  import { ACCOUNT_MENU } from '/@/views/system/account/account-menu';
  import HeaderResetPassword from './header-reset-password-modal/index.vue';

  const AVATAR_BACKGROUND_COLOR_ARRAY = ['#87d068', '#00B853', '#f56a00', '#1890ff'];
  const router = useRouter();
  const resetPasswordRef = ref();
  const avatarName = ref('');
  const avatar = computed(() => useUserStore().avatar);
  const realName = computed(() => useUserStore().realName);

  async function onLogout() {
    const snapshot = captureSession();
    try {
      await loginApi.logout({ sessionSnapshot: snapshot });
    } catch (e) {
      if (!isStaleSessionError(e)) {
        errorReporter.captureError(e);
      }
    } finally {
      if (isCurrentSession(snapshot)) {
        useUserStore().logout(snapshot);
        clearDynamicRoutes();
        router.replace('/login');
      }
    }
  }

  function toAccount(menuId) {
    router.push({ path: '/account', query: { menuId } });
  }

  function getPopupContainer() {
    return document.body;
  }

  function showUpdatePwdModal() {
    resetPasswordRef.value.showModal();
  }

  function updateAvatar() {
    if (!useUserStore().realName) {
      return;
    }
    avatarName.value = useUserStore().realName.substr(0, 1);
    const avatarElement = document.getElementById('adminAvatar');
    if (avatarElement) {
      avatarElement.style.backgroundColor = AVATAR_BACKGROUND_COLOR_ARRAY[hashcode(avatarName.value) % 4];
    }
  }

  function hashcode(str) {
    let hash = 1;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return hash;
  }

  onMounted(updateAvatar);
</script>
<style lang="less" scoped>
  .wrapper {
    cursor: pointer;
    display: flex;
    align-items: center;
    .avatar-image {
      width: 20px;
      height: 20px;
      object-fit: cover;
      border-radius: 50%;
    }
  }
  .header-trigger {
    height: @header-user-height;
    line-height: @header-user-height;
    .avatar {
      vertical-align: middle;
    }
    .name {
      margin-left: 5px;
      font-weight: 500;
    }
  }
</style>
