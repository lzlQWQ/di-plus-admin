<!--
  * 用户管理页面
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <UserList @open-direct-permissions="openDirectPermissions" />
  <DirectPermissionModal ref="directPermissionModalRef" />
</template>
<script setup lang="ts">
  import { ref } from 'vue';
  import type { Id } from '/@/types/id';
  import DirectPermissionModal from './components/direct-permission-modal/index.vue';
  import UserList from './components/user-list/index.vue';

  const directPermissionModalRef = ref<InstanceType<typeof DirectPermissionModal>>();

  function openDirectPermissions(userId: Id, label?: string, effective = false) {
    void directPermissionModalRef.value?.showModal(userId, label, effective);
  }
</script>
