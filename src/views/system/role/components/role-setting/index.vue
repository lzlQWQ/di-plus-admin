<template>
  <a-card class="role-setting" :class="{ 'permissions-active': roleId && (active === 'menu' || active === 'scope' || active === 'field') }">
    <a-tabs v-if="roleId && (menu || scope || field || users)" v-model:active-key="active" class="role-tabs">
      <template #rightExtra
        ><strong class="current-role" :title="roleName">{{ roleName }}</strong></template
      >
      <a-tab-pane v-if="menu" key="menu" :tab="menuDirty ? '功能权限 •' : '功能权限'">
        <RoleTree ref="menuPanel" :position="menuPosition" @position-applied="menuPosition = undefined" @dirty="menuDirty = $event" />
      </a-tab-pane>
      <a-tab-pane v-if="scope" key="scope" :tab="scopeDirty ? '数据范围 •' : '数据范围'">
        <RoleDataScope ref="scopePanel" :position="scopePosition" @position-applied="scopePosition = undefined" @dirty="scopeDirty = $event" />
      </a-tab-pane>
      <a-tab-pane v-if="field" key="field" :tab="fieldDirty ? '字段权限 •' : '字段权限'">
        <RoleFieldPermission ref="fieldPanel" :position="fieldPosition" @position-applied="fieldPosition = undefined" @dirty="fieldDirty = $event" />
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
  import { computed, inject, ref, shallowRef, watch, type Ref } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import PermissionReview from '/@/views/system/role/components/permission-review.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import RoleDataScope from '/@/views/system/role/components/role-data-scope/index.vue';
  import RoleUserList from '/@/views/system/role/components/role-user-list/index.vue';
  import RoleFieldPermission from '/@/views/system/role/components/role-field-permission/index.vue';
  import RoleTree from '/@/views/system/role/components/role-tree/index.vue';
  import type { RolePosition, RoleTab } from '../../role-position';

  const roleId = inject<Ref<Id | undefined>>('selectRoleId')!;
  const roleName = inject<Ref<string>>('roleName', ref(''));
  const user = useUserStore();
  const has = (action: string) => user.hasPermission('system:role:' + action);
  const menu = computed(() => has('query') || has('menu:update'));
  const scope = computed(() => has('query') || has('dataScope:update'));
  const field = computed(() => has('query') || has('field:update'));
  const fieldDirty = ref(false);
  const users = computed(() => has('query') || has('user:add') || has('user:delete') || has('user:batch:delete'));
  const props = defineProps<{ resume?: RolePosition }>();
  const emit = defineEmits<{ restored: [] }>();
  const active = ref<RoleTab>();
  const menuPosition = shallowRef<RolePosition['menu']>();
  const scopePosition = shallowRef<RolePosition['scope']>();
  const fieldPosition = shallowRef<RolePosition['field']>();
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
  function capturePosition() {
    return {
      tab: active.value,
      menu: active.value === 'menu' ? menuPanel.value?.capturePosition() : undefined,
      scope: active.value === 'scope' ? scopePanel.value?.capturePosition() : undefined,
      field: active.value === 'field' ? fieldPanel.value?.capturePosition() : undefined,
    };
  }
  watch(roleId, (id) => {
    menuPosition.value = undefined;
    scopePosition.value = undefined;
    fieldPosition.value = undefined;
    if (!id) return;
    const visible = { menu: menu.value, scope: scope.value, field: field.value, users: users.value, review: menu.value || scope.value || field.value };
    const initial = props.resume?.roleId === id ? props.resume : undefined;
    const tab = initial?.tab;
    if (tab && visible[tab]) {
      active.value = tab;
      if (tab === 'menu') menuPosition.value = initial?.menu;
      if (tab === 'scope') scopePosition.value = initial?.scope;
      if (tab === 'field') fieldPosition.value = initial?.field;
    } else if (props.resume || !active.value || active.value === 'review' || !visible[active.value]) {
      active.value = (['menu', 'scope', 'field', 'users'] as const).find((key) => visible[key]);
    }
    if (props.resume) emit('restored');
  }, { immediate: true });

  function pendingPanels() {
    return ([
      { key: 'menu', label: '功能权限', action: 'menu:update', panel: menuPanel.value, dirty: menuDirty.value },
      { key: 'scope', label: '数据范围', action: 'dataScope:update', panel: scopePanel.value, dirty: scopeDirty.value },
      { key: 'field', label: '字段权限', action: 'field:update', panel: fieldPanel.value, dirty: fieldDirty.value },
    ] as const).filter((item) => item.dirty);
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
          // 完成后保留核对页，用户仍可切回各授权栏。
        } finally {
          applying.value = false;
        }
      },
    });
  }
  async function requestLeave(targetName?: string) {
    if (busy.value || applying.value) return false;
    leaving.value = true;
    const role = roleId.value;
    const session = captureSession(user.getToken);
    const current = () => role === roleId.value && isCurrentSession(session, user.getToken);
    try {
      if (members.value && !(await members.value.requestLeave())) return false;
      const pending = pendingPanels();
      if (!pending.length) return current();
      const canSave = pending.every((item) => item.panel && !item.panel.conflictBlocked && has(item.action));
      const target = targetName ? '即将切换到「' + targetName + '」。' : '';
      const decision = await confirmChanges(
        pending.map((item) => item.label),
        canSave,
        '保存',
        targetName ? '切换' : '离开',
        target + (canSave ? '' : '权限已变化或不可编辑，无法直接保存。') + '未保存的权限修改将丢失。'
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
  defineExpose({ requestLeave, capturePosition });
</script>
<style scoped lang="less">
  .role-setting {
    container: role-permissions / inline-size;
  }
  .role-setting :deep(.ant-card-body) {
    padding: 4px 20px 18px;
  }
  // 以导航和页脚之间的实际内容高度为界。窄屏时角色列表和权限卡上下排列，各自仍可完整滚入视口。
  .role-setting.permissions-active {
    height: 100%;
    display: flex;
    flex-direction: column;

    > :deep(.ant-card-body),
    :deep(.role-tabs),
    :deep(.role-tabs > .ant-tabs-content-holder),
    :deep(.role-tabs > .ant-tabs-content-holder > .ant-tabs-content),
    :deep(.role-tabs > .ant-tabs-content-holder > .ant-tabs-content > .ant-tabs-tabpane-active),
    :deep(.permission-pane),
    :deep(.permission-pane > .ant-spin-container),
    :deep(.permission-pane > .ant-spin-nested-loading),
    :deep(.permission-pane > .ant-spin-nested-loading > .ant-spin-container),
    :deep(.permission-pane .field-selection),
    :deep(.permission-pane .scope-editor) {
      display: flex;
      flex-direction: column;
      min-height: 0;
      min-width: 0;
      flex: 1 1 0;
    }
    > :deep(.ant-card-body) {
      padding-bottom: 10px;
    }
    :deep(.role-tabs > .ant-tabs-nav) {
      margin-bottom: 10px;
    }
    :deep(.role-tabs > .ant-tabs-content-holder > .ant-tabs-content > .ant-tabs-tabpane-active) {
      overflow: auto;
    }
    :deep(.permission-pane) {
      min-height: 332px;
    }
    :deep(.permission-actions),
    :deep(.role-footer) {
      flex: none;
      max-height: 84px;
      overflow: auto;
    }
    :deep(.permission-actions) {
      margin-bottom: 8px;
      padding-block: 2px;
    }
    :deep(.permission-tools) {
      min-height: 50px;
      flex: 0 1 auto;
      overflow: auto;
      padding: 2px;
    }
    :deep(.permission-tools .table-btn-block),
    :deep(.permission-tools .field-toolbar) {
      margin-bottom: 8px;
    }
    :deep(.permission-tools .table-operate-block) {
      max-height: none;
      overflow: visible;
      min-width: 0;
    }
    :deep(.permission-pane .field-group-stats) {
      flex-wrap: wrap;
      max-width: 100%;
    }
    :deep(.permission-pane .role-scroll),
    :deep(.permission-pane .field-group-list) {
      flex: 1 0 112px;
      min-height: 0;
      max-height: none;
      overflow: auto;
    }
    :deep(.role-footer) {
      margin-top: 0;
      padding-top: 8px;
      gap: 4px 8px;
      color: var(--di-secondary);
    }
    :deep(.role-footer .ant-pagination),
    :deep(.role-footer .ant-pagination-options) {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      row-gap: 4px;
      max-width: 100%;
      min-width: 0;
    }
    @media (max-height: 580px) {
      :deep(.permission-pane) {
        min-height: 250px;
      }
      :deep(.permission-actions) {
        max-height: 40px;
      }
      :deep(.role-footer) {
        max-height: 60px;
      }
      :deep(.permission-pane .role-scroll),
      :deep(.permission-pane .field-group-list) {
        flex-basis: 92px;
      }
    }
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
  @container role-permissions (max-width: 841px) {
    .role-setting :deep(.ant-card-body) {
      padding-inline: 10px;
    }
  }
  @container role-permissions (max-width: 600px) {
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
