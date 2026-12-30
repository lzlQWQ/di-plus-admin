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
      <a-tab-pane v-if="changes.length || active === 'review'" key="review" :tab="'核对变更（' + changes.length + '）'">
        <div class="review-actions">
          <a-button type="primary" :loading="applying" :disabled="!changes.length || busy || blocked" @click="savePending"> 保存所有更改 </a-button>
          <span>按功能、范围、字段分别保存。中途停止时，已保存的部分保留。</span>
        </div>
        <a-alert v-if="blocked" type="warning" message="上次保存结果有待核对。请先刷新提示异常的权限栏。" />
        <PermissionReview
          :menu="menuPanel?.catalog || []"
          :scopes="scopePanel?.dataScopeList || []"
          :fields="fieldPanel?.fieldGroups || []"
          :changes="changes"
        />
      </a-tab-pane>
    </a-tabs>
    <a-empty v-else-if="roleId" description="无权查看此角色的设置" /><a-empty v-else description="请选择角色" />
  </a-card>
</template>
<script setup lang="ts">
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import { computed, inject, ref, watch, type Ref } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import PermissionReview from '/@/views/system/role/components/permission-review.vue';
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
  const applying = ref(false);
  const blocked = computed(() => menuPanel.value?.conflictBlocked || fieldPanel.value?.conflictBlocked || scopePanel.value?.conflictBlocked);
  const busy = computed(() => leaving.value || menuPanel.value?.saving || scopePanel.value?.saving || fieldPanel.value?.saving);
  const changes = computed(() => [
    ...(menu.value ? menuPanel.value?.differences || [] : []),
    ...(scope.value ? scopePanel.value?.differences || [] : []),
    ...(field.value ? fieldPanel.value?.pendingChanges || [] : []),
  ]);
  watch(roleId, () => {
    if (active.value === 'review') active.value = menu.value ? 'menu' : scope.value ? 'scope' : field.value ? 'field' : 'users';
  });

  function pendingPanels() {
    return [
      { key: 'menu', label: '功能权限', action: 'menu:update', panel: menuPanel.value, dirty: menuDirty.value },
      { key: 'scope', label: '数据范围', action: 'dataScope:update', panel: scopePanel.value, dirty: scopeDirty.value },
      { key: 'field', label: '字段权限', action: 'field:update', panel: fieldPanel.value, dirty: fieldDirty.value },
    ].filter((item) => item.dirty);
  }
  function savePending() {
    if (blocked.value || applying.value || busy.value || !changes.value.length || !roleId.value) return;
    const target = roleId.value;
    const session = captureSession(user.getToken);
    const current = () => roleId.value === target && isCurrentSession(session, user.getToken);
    const batch = pendingPanels();
    const review = changes.value;
    if (!batch.length || batch.some((item) => !has(item.action))) return;
    Modal.confirm({
      title: '保存「' + roleName.value + '」的 ' + review.length + ' 项变更？',
      content: batch.map((item) => item.label).join('、') + '将依次保存，包含筛选外的更改。功能权限需单独确认关联影响。',
      okText: '确认保存',
      cancelText: '取消',
      async onOk() {
        if (!current() || applying.value || busy.value || review !== changes.value) return;
        applying.value = true;
        try {
          for (const item of batch) {
            if (!current()) return;
            if (!has(item.action) || !(await item.panel?.save())) {
              if (current()) {
                active.value = item.key;
                message.warning('已在「' + item.label + '」停止，请核对该栏，后续未提交。');
              }
              return;
            }
          }
          if (current()) active.value = batch[0].key;
        } finally {
          applying.value = false;
        }
      },
    });
  }
  async function requestLeave() {
    if (busy.value || applying.value) return false;
    leaving.value = true;
    const role = roleId.value;
    const session = captureSession(user.getToken);
    const current = () => role === roleId.value && isCurrentSession(session, user.getToken);
    try {
      if (members.value && !(await members.value.requestLeave())) return false;
      const pending = pendingPanels();
      if (!pending.length) return current();
      const decision = await confirmChanges(
        pending.map((item) => item.label),
        pending.every((item) => item.panel && !item.panel.conflictBlocked && has(item.action))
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
  .role-setting :deep(:is(.role-query,.field-toolbar-left)) {
    display:flex; flex-wrap:wrap; align-items:center; gap:8px;
    width:100%; margin:0 0 12px; padding:10px 12px;
    background:var(--di-muted); border:1px solid var(--di-line); border-radius:8px;
    .ant-input-affix-wrapper {width:auto; flex:1 1 220px; max-width:380px;min-width:0}
    .ant-select {max-width:100%}
    .ant-radio-group{display:flex;flex-wrap:wrap;row-gap:4px}
    .ant-radio-button-wrapper{padding-inline:10px}
  }
  .role-setting :deep(.field-toolbar){display:block;background:none;border:none;padding:0}
  .role-setting :deep(.field-match){order:2;margin-inline-start:auto}
  .role-setting :deep(.field-action-btn){font-size:14px;padding-inline:14px}
  .role-setting :deep(.table-btn-block){display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between}
  .review-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    margin-bottom: 12px;
    color: var(--di-secondary);
  }
  .current-role {
    display: block;
    max-width: min(180px, 18vw);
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
      column-gap: 8px;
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
      margin-left: 0;
    }
    // 换行后 Ant 的指示条仍固定在末行，改为由选中项自身标记。
    .role-setting :deep(.ant-tabs-ink-bar) {
      display: none;
    }
    .role-setting :deep(.ant-tabs-tab-active) {
      box-shadow: inset 0 -2px var(--di-link);
    }
    .role-setting :deep(.ant-tabs-nav) {
      flex-wrap: wrap;
    }
    .current-role {
      max-width: 100%;
    }
  }
</style>
