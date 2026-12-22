<!--
  * 角色 设置
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <a-card class="role-container">
    <a-tabs v-if="visibleTabKeys.length" v-model:activeKey="activeKey">
      <a-tab-pane v-if="canViewMenu" key="menu" tab="角色-功能权限">
        <RoleTree v-if="activeKey === 'menu'" />
      </a-tab-pane>
      <a-tab-pane v-if="canViewDataScope" key="dataScope" tab="角色-数据范围">
        <RoleDataScope v-if="activeKey === 'dataScope'" />
      </a-tab-pane>
      <a-tab-pane v-if="canViewField" key="field" tab="角色-字段权限">
        <RoleFieldPermission v-if="activeKey === 'field'" />
      </a-tab-pane>
      <a-tab-pane v-if="canViewUser" key="user" tab="角色-员工列表">
        <RoleUserList v-if="activeKey === 'user'" />
      </a-tab-pane>
    </a-tabs>
    <a-empty v-else description="暂无可查看的角色设置权限" />
  </a-card>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import RoleDataScope from '../role-data-scope/index.vue';
  import RoleFieldPermission from '../role-field-permission/index.vue';
  import RoleTree from '../role-tree/index.vue';
  import RoleUserList from '../role-user-list/index.vue';

  type RoleSettingTabKey = 'menu' | 'dataScope' | 'field' | 'user';

  defineProps({ value: Number });
  defineEmits(['update:value']);

  const userStore = useUserStore();

  const canViewMenu = computed(
    () => userStore.hasPermission('system:role:query') || userStore.hasPermission('system:role:menu:update')
  );
  const canViewDataScope = computed(
    () => userStore.hasPermission('system:role:query') || userStore.hasPermission('system:role:dataScope:update')
  );
  const canViewField = computed(
    () => userStore.hasPermission('system:role:query') || userStore.hasPermission('system:role:field:update')
  );
  const canViewUser = computed(
    () =>
      userStore.hasPermission('system:role:query') ||
      userStore.hasPermission('system:role:user:add') ||
      userStore.hasPermission('system:role:user:delete') ||
      userStore.hasPermission('system:role:user:batch:delete')
  );

  const visibleTabKeys = computed<RoleSettingTabKey[]>(() => {
    const keys: RoleSettingTabKey[] = [];
    if (canViewMenu.value) keys.push('menu');
    if (canViewDataScope.value) keys.push('dataScope');
    if (canViewField.value) keys.push('field');
    if (canViewUser.value) keys.push('user');
    return keys;
  });

  const activeKey = ref<RoleSettingTabKey | ''>(visibleTabKeys.value[0] || '');

  watch(
    visibleTabKeys,
    (keys) => {
      if (!keys.length) {
        activeKey.value = '';
      } else if (!keys.includes(activeKey.value as RoleSettingTabKey)) {
        activeKey.value = keys[0];
      }
    },
    { immediate: true }
  );
</script>
