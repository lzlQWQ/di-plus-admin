<!--
  * 角色 功能权限配置
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <div>
    <div class="tree-header">
      <p>设置角色对应的页面访问和操作权限，目录仅作导航不参与联动勾选</p>
      <a-space v-if="selectRoleId && canRead">
        <a-button :loading="loading" :disabled="saving" @click="getRoleSelectedMenu">刷新</a-button>
        <a-button
          v-if="canEdit"
          :disabled="loading || saving || !loaded || loadFailed || conflictBlocked || !checkedMenuIds.length"
          @click="clearSelection"
        >
          清空
        </a-button>
        <a-button
          v-if="canEdit"
          v-privilege="'system:role:menu:update'"
          type="primary"
          :loading="saving"
          :disabled="loading || !loaded || loadFailed || conflictBlocked || !hasChanges"
          @click="saveChange"
        >
          保存
        </a-button>
      </a-space>
    </div>
    <a-alert
      v-if="loadFailed"
      type="error"
      show-icon
      message="角色功能权限加载失败，请刷新后重试"
      style="margin-bottom: 12px"
    />
    <a-alert
      v-else-if="conflictBlocked"
      type="warning"
      show-icon
      message="角色功能权限已发生变更，当前表单已停用，请重新加载后核对再改"
      style="margin-bottom: 12px"
    />
    <a-spin :spinning="loading">
      <RoleTreeCheckbox
        v-model="checkedMenuIds"
        :tree="tree"
        :readonly="!canEdit || !loaded || loadFailed || conflictBlocked || saving"
      />
    </a-spin>
  </div>
</template>
<script setup lang="ts">
  import { message } from 'ant-design-vue';
  import { computed, inject, ref, watch, type Ref } from 'vue';
  import { areIdSetsEqual, normalizeIdList, type PermissionMenuNode } from '/@/api/system/permission-model';
  import { roleMenuApi } from '/@/api/system/role-menu-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import {
    captureSession,
    isCurrentSession,
    readSaveFailure,
    reportSessionCleanupIncomplete,
  } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import RoleTreeCheckbox from './role-tree-checkbox.vue';

  const userStore = useUserStore();
  const selectRoleId = inject<Ref<Id | null | undefined>>('selectRoleId', ref(null));

  const tree = ref<PermissionMenuNode[]>([]);
  const originalMenuIds = ref<Id[]>([]);
  const checkedMenuIds = ref<Id[]>([]);
  const loaded = ref(false);
  const loadFailed = ref(false);
  const loading = ref(false);
  const saving = ref(false);
  const conflictBlocked = ref(false);
  let menuRequestSeq = 0;

  const canRead = computed(
    () => userStore.hasPermission('system:role:query') || userStore.hasPermission('system:role:menu:update')
  );
  const canEdit = computed(() => userStore.hasPermission('system:role:menu:update'));
  const hasChanges = computed(() => loaded.value && !areIdSetsEqual(originalMenuIds.value, checkedMenuIds.value));

  function resetRoleState() {
    originalMenuIds.value = [];
    checkedMenuIds.value = [];
    loaded.value = false;
    loadFailed.value = false;
    conflictBlocked.value = false;
  }

  watch(
    () => selectRoleId.value,
    () => {
      void getRoleSelectedMenu();
    },
    { immediate: true }
  );

  async function getRoleSelectedMenu() {
    const requestId = ++menuRequestSeq;
    resetRoleState();
    const roleId = selectRoleId.value;
    if (!roleId || !canRead.value) {
      loading.value = false;
      tree.value = [];
      return;
    }
    const snapshot = captureSession(userStore.getToken);
    loading.value = true;
    try {
      const res = await roleMenuApi.querySelected(roleId);
      if (requestId !== menuRequestSeq || selectRoleId.value !== roleId || !isCurrentSession(snapshot, userStore.getToken)) {
        return;
      }
      const data = res.data;
      const selected = normalizeIdList(data?.selectedMenuId || []);
      tree.value = data?.menuTreeList || [];
      originalMenuIds.value = [...selected];
      checkedMenuIds.value = [...selected];
      loaded.value = true;
      loadFailed.value = false;
      conflictBlocked.value = false;
    } catch (error) {
      if (requestId !== menuRequestSeq || selectRoleId.value !== roleId || !isCurrentSession(snapshot, userStore.getToken)) {
        return;
      }
      loadFailed.value = true;
      loaded.value = false;
      errorReporter.captureError(error);
    } finally {
      if (requestId === menuRequestSeq) {
        loading.value = false;
      }
    }
  }

  function clearSelection() {
    if (!canEdit.value || !loaded.value || loadFailed.value || conflictBlocked.value || saving.value) return;
    checkedMenuIds.value = [];
  }

  async function saveChange() {
    if (
      !canEdit.value ||
      saving.value ||
      loading.value ||
      !loaded.value ||
      loadFailed.value ||
      conflictBlocked.value ||
      !selectRoleId.value ||
      !hasChanges.value
    ) {
      return;
    }
    const roleId = selectRoleId.value;
    const snapshot = captureSession(userStore.getToken);
    saving.value = true;
    try {
      const params = {
        roleId,
        beforeMenuIdList: [...originalMenuIds.value],
        menuIdList: normalizeIdList(checkedMenuIds.value),
      };
      if (!isCurrentSession(snapshot, userStore.getToken) || selectRoleId.value !== roleId) return;
      await roleMenuApi.update(params);
      if (!isCurrentSession(snapshot, userStore.getToken) || selectRoleId.value !== roleId) return;
      message.success('保存成功');
      await getRoleSelectedMenu();
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken) || selectRoleId.value !== roleId) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30038) {
        conflictBlocked.value = true;
        message.warning('角色功能权限已变更，正在重新加载最新配置，请核对后再修改');
        await getRoleSelectedMenu();
      } else if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: '角色功能权限已保存，但部分受影响账号下线或缓存清理未完成',
          mode: 'saved',
        });
        await getRoleSelectedMenu();
      } else if (failure.code === 30002 || failure.code === 30005) {
        resetRoleState();
        errorReporter.captureError(error);
      } else if (failure.code === 30001 || failure.code === 30003) {
        errorReporter.captureError(error);
      } else if (failure.code === 30004 || !failure.code) {
        message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
        errorReporter.captureError(error);
      } else {
        errorReporter.captureError(error);
      }
    } finally {
      saving.value = false;
    }
  }

  defineExpose({ getRoleSelectedMenu, saveChange });
</script>
<style scoped lang="less">
  @import 'index.less';
</style>
