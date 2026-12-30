<!--
  * 员工密码结果弹窗
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <a-modal :open="visible" @cancel="closeModal" :z-index="9999" :width="500" title="提示" :closable="false" :mask-closable="false">
    <ul>
      <li v-if="displayUsername">登录名: {{ displayUsername }}</li>
      <li>密码: {{ showLoginPassword }}</li>
    </ul>
    <template #footer>
      <a-button type="primary" class="account-copy" :data-clipboard-text="clipboardText" size="middle" @click="copy">
        复制密码并关闭
      </a-button>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { message } from 'ant-design-vue';
  import Clipboard from 'clipboard';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';

  const userStore = useUserStore();
  const visible = ref(false);
  const showUsername = ref('');
  const showLoginPassword = ref('');

  const canViewUsername = computed(
    () => Boolean(userStore.permissionsReady) && userStore.canViewField('systemUser', 'username')
  );
  const displayUsername = computed(() => (canViewUsername.value && showUsername.value ? showUsername.value : ''));
  const clipboardText = computed(() =>
    displayUsername.value ? `登录名：${displayUsername.value} 密码：${showLoginPassword.value}` : `密码：${showLoginPassword.value}`
  );

  function showModal(username?: string, loginPassword?: string) {
    showUsername.value = canViewUsername.value && username ? username : '';
    showLoginPassword.value = loginPassword || '';
    visible.value = true;
  }

  function closeModal() {
    visible.value = false;
    showUsername.value = '';
    showLoginPassword.value = '';
  }

  onBeforeUnmount(closeModal);
  watch([() => userStore.getToken, () => userStore.permissionVersion, () => userStore.permissionsReady], closeModal);
  function handleCopy() {
    const textToCopy = clipboardText.value;
    const clipboard = new Clipboard('.account-copy', {
      text: () => textToCopy,
    });
    clipboard.on('success', () => {
      message.info('复制成功');
      clipboard.destroy();
    });
    clipboard.on('error', () => {
      message.error('浏览器不支持复制，请您手动选择复制');
      clipboard.destroy();
    });
  }

  function copy() {
    handleCopy();
    closeModal();
  }

  defineExpose({ showModal, closeModal });
</script>

<style lang="less" scoped>
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    padding-left: 32%;
    li {
      font-weight: bold;
      font-size: 16px;
    }
  }
</style>
