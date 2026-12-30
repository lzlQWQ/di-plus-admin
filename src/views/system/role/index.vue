<template>
  <div class="roles">
    <RoleList ref="roleList" :before-switch="beforeSwitch" />
    <RoleSetting ref="settings" />
  </div>
</template>
<script setup lang="ts">
  import { matchedRouteKey, onBeforeRouteLeave } from 'vue-router';
  import { computed, inject, provide, ref } from 'vue';
  import RoleList from '/@/views/system/role/components/role-list/index.vue';
  import RoleSetting from '/@/views/system/role/components/role-setting/index.vue';

  const roleList = ref<InstanceType<typeof RoleList>>();
  const settings = ref<InstanceType<typeof RoleSetting>>();
  const beforeSwitch = () => settings.value?.requestLeave() ?? true;
  if (inject(matchedRouteKey, null)) onBeforeRouteLeave(beforeSwitch);
  provide(
    'selectRoleId',
    computed(() => roleList.value?.selectRoleId)
  );
  provide(
    'roleName',
    computed(() => roleList.value?.roleName || '')
  );
  provide(
    'roles',
    computed(() => roleList.value?.roles || [])
  );
</script>
<style scoped lang="less">
  .roles {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    container: role-workspace / inline-size;
    gap: 12px;
    // 角色名称、编码及勾选列需要 298px，另为卡片内边距和原生滚动条留出空间。
    :deep(.role-list) {
      flex: 1 0 min(100%, max(346px, 28%));
    }
    :deep(.role-list .ant-table-body) {
      // 短列表不显示空滚动条，保留固定表头的滚动条占位。
      overflow-y: auto !important;
      scrollbar-gutter: stable;
    }
    :deep(.role-setting) {
      flex: 100 0 min(100%, 560px);
      min-width: 0;
    }
    @container role-workspace (width < 918px) {
      // 表格默认按整页剩余高度撑开，堆叠后须给权限设置留出首屏空间。
      :deep(.role-list .record-table) {
        min-height: 0 !important;
      }
      :deep(.role-list .ant-table-body) {
        height: auto !important;
        max-height: clamp(124px, 24dvh, 260px) !important;
      }
    }
  }
</style>
