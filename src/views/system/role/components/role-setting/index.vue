<template>
  <a-card class="role-setting">
    <a-tabs v-if="roleId && (menu || scope || field || users)" v-model:active-key="active">
      <template #rightExtra
        ><strong class="current-role" :title="roleName">{{ roleName }}</strong></template
      >
      <a-tab-pane v-if="menu" key="menu" :tab="menuDirty ? '功能权限 •' : '功能权限'">
        <RoleTree ref="menuPanel" @dirty="menuDirty = $event" />
      </a-tab-pane>
      <a-tab-pane v-if="scope" key="scope" :tab="scopeDirty ? '数据范围 •' : '数据范围'">
        <RoleDataScope ref="scopePanel" @dirty="scopeDirty = $event" />
      </a-tab-pane>
      <a-tab-pane v-if="field" key="field" :tab="fieldDirty ? '字段权限 •' : '字段权限'">
        <RoleFieldPermission ref="fieldPanel" @dirty="fieldDirty = $event" />
      </a-tab-pane>
      <a-tab-pane v-if="users" key="users" tab="员工列表"><RoleUserList ref="members" /></a-tab-pane>
    </a-tabs>
    <a-empty v-else-if="roleId" description="无权查看此角色的设置" /><a-empty v-else description="请选择角色" />
  </a-card>
</template>
<script setup lang="ts">
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import { computed, inject, ref, type Ref } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import RoleDataScope from '/@/views/system/role/components/role-data-scope/index.vue';
  import RoleUserList from '/@/views/system/role/components/role-user-list/index.vue';
  import RoleFieldPermission from '/@/views/system/role/components/role-field-permission/index.vue';
  import RoleTree from '/@/views/system/role/components/role-tree/index.vue';

  const roleId = inject<Ref<Id | undefined>>('selectRoleId')!;
  const roleName = inject<Ref<string>>('roleName', ref(''));
  const user = useUserStore();
  const has = (action: string) => user.hasPermission('system:role:' + action);
  const menu = computed(() => has('query') || has('menu:update'));
  const scope = computed(() => has('query') || has('dataScope:update'));
  const field = computed(() => has('query') || has('field:update'));
  const fieldDirty = ref(false);
  const users = computed(() => has('query') || has('user:add') || has('user:delete') || has('user:batch:delete'));
  const active = ref<string>();
  const menuDirty = ref(false);
  const scopeDirty = ref(false);
  const menuPanel = ref<InstanceType<typeof RoleTree>>();
  const scopePanel = ref<InstanceType<typeof RoleDataScope>>();
  const fieldPanel = ref<InstanceType<typeof RoleFieldPermission>>();
  const members = ref<InstanceType<typeof RoleUserList>>();
  const leaving = ref(false);
  async function requestLeave() {
    if (leaving.value || menuPanel.value?.saving || scopePanel.value?.saving || fieldPanel.value?.saving) return false;
    leaving.value = true;
    const role = roleId.value;
    const session = captureSession(user.getToken);
    const current = () => role === roleId.value && isCurrentSession(session, user.getToken);
    try {
      if (members.value && !(await members.value.requestLeave())) return false;
      const pending = [
        { label: '功能权限', action: 'menu:update', panel: menuPanel.value, dirty: menuDirty.value },
        { label: '数据范围', action: 'dataScope:update', panel: scopePanel.value, dirty: scopeDirty.value },
        { label: '字段权限', action: 'field:update', panel: fieldPanel.value, dirty: fieldDirty.value },
      ].filter((item) => item.dirty);
      if (!pending.length) return current();
      const decision = await confirmChanges(
        pending.map((item) => item.label),
        pending.every((item) => item.panel && has(item.action))
      );
      if (decision === 'stay' || !current()) return false;
      for (const { panel, action } of pending) {
        if (decision === 'discard') panel?.discard();
        else if (!has(action) || !(await panel?.save()) || !current()) return false;
      }
      return true;
    } finally {
      leaving.value = false;
    }
  }
  defineExpose({ requestLeave });
</script>
<style scoped lang="less">
  .role-setting :deep(.ant-card-body) {
    padding: 4px 20px 18px;
  }
  .current-role {
    display: block;
    max-width: 22vw;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  @container role-workspace (max-width: 841px) {
    .role-setting :deep(.ant-card-body) {
      padding-inline: 10px;
    }
  }
  @container role-workspace (max-width: 600px) {
    .role-setting :deep(.ant-tabs-nav-list) {
      flex-wrap: wrap;
      transform: none !important;
      width: 100%;
    }
    .role-setting :deep(.ant-tabs-nav-wrap) {
      flex-basis: 100%;
    }
    .role-setting :deep(.ant-tabs-tab) {
      padding-block: 6px;
    }
    .role-setting :deep(.ant-tabs-tab + .ant-tabs-tab) {
      margin-left: 12px;
    }
    .role-setting :deep(.ant-tabs-nav) {
      flex-wrap: wrap;
    }
    .current-role {
      max-width: 100%;
    }
  }
</style>
