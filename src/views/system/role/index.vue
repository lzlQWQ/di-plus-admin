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
    display: grid;
    grid-template-columns: minmax(270px, 28%) minmax(0, 1fr);
    gap: 12px;
    align-items: start;
  }
  @media (max-width: 800px) {
    .roles {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
