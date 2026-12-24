<!--
  * 用户个人授权弹窗（可编辑个人权限 + 只读有效权限集合）
  *
  * @author lzl
  * @date 2026-12-21
-->
<template>
  <RecordPanel
    ref="panel"
    :draft="draftDirect"
    :change-labels="{ menuIdList: '功能权限', dataScopeItemList: '数据范围', fieldPermissions: '字段权限' }"
    :tracking-ready="loaded && !loading"
    :save-changes="canSave ? saveChanges : undefined"
    title="个人授权"
    :open="visible"
    :busy="saving"
    :dirty="hasChanges"
    @close="closeModal"
  >
    <template #extra
      ><span v-if="userStore.administratorFlag">用户 ID {{ targetUserId }}</span></template
    >
    <div class="direct-permission-body">
      <div class="direct-toolbar">
        <a-alert
          type="info"
          show-icon
          message="个人授权独立于角色授权并按维度取并集；此处仅修改该用户的直接授权，清空个人权限不影响其角色授权。"
          class="direct-alert"
        />
        <a-button :loading="loading" :disabled="saving || !targetUserId" @click="reloadDirectPermissions">刷新</a-button>
      </div>

      <a-alert v-if="loadFailed" type="error" show-icon message="个人授权加载失败，请刷新后重试" class="direct-status-alert" />
      <a-alert
        v-else-if="conflictBlocked"
        type="warning"
        show-icon
        message="该用户的个人授权已变更，当前表单已停用，请重新加载后核对再改"
        class="direct-status-alert"
      />

      <a-spin :spinning="loading">
        <a-row :gutter="[16, 16]">
          <a-col :xs="24" :xl="12">
            <section class="permission-panel direct-permission-panel">
              <div class="panel-header">
                <div class="panel-title">个人权限（{{ canEdit ? '可编辑' : '只读' }}）</div>
                <div class="panel-subtitle">仅展示与保存该用户的直接授权项</div>
              </div>
              <a-tabs v-model:activeKey="activeTab">
                <a-tab-pane key="menu" tab="功能权限">
                  <div data-change-field="menuIdList">
                    <RoleTreeCheckbox v-model="draftDirect.menuIdList" :tree="menuTreeList" :readonly="!canSave || saving" />
                  </div>
                </a-tab-pane>
                <a-tab-pane key="scope" tab="数据范围">
                  <div data-change-field="dataScopeItemList">
                    <ScopeSelection
                      v-model="draftDirect.dataScopeItemList"
                      :definitions="dataScopeList"
                      :warehouses="warehouseGrants"
                      :readonly="!canSave || saving"
                    />
                  </div>
                </a-tab-pane>
                <a-tab-pane key="field" tab="字段权限">
                  <div data-change-field="fieldPermissions">
                    <FieldSelection
                      :key="targetUserId ?? 'empty'"
                      v-model="draftDirect.fieldPermissions"
                      :changed-fields="changedFields"
                      :groups="fieldGroups"
                      :readonly="!canSave || saving"
                    />
                  </div>
                </a-tab-pane>
              </a-tabs>
            </section>
          </a-col>

          <a-col :xs="24" :xl="12">
            <section class="permission-panel effective-permission-panel">
              <div class="panel-header">
                <div class="panel-title">有效权限集合（只读）</div>
                <div class="panel-subtitle">合并该用户所有有效角色与个人授权后的实际结果</div>
              </div>
              <a-tabs v-model:activeKey="activeTab">
                <a-tab-pane key="menu" tab="功能权限">
                  <RoleTreeCheckbox :tree="menuTreeList" :model-value="effectivePermissions.menuIdList" :readonly="true" />
                </a-tab-pane>
                <a-tab-pane key="scope" tab="数据范围">
                  <ScopeSelection
                    :definitions="dataScopeList"
                    :warehouses="warehouseGrants"
                    :model-value="effectivePermissions.dataScopeItemList"
                    :readonly="true"
                    :effective-mode="true"
                  />
                </a-tab-pane>
                <a-tab-pane key="field" tab="字段权限">
                  <FieldSelection
                    :key="targetUserId ?? 'empty'"
                    :groups="fieldGroups"
                    :model-value="effectivePermissions.fieldPermissions"
                    :readonly="true"
                  />
                </a-tab-pane>
              </a-tabs>
            </section>
          </a-col>
        </a-row>
      </a-spin>
    </div>

    <template #footer="{ close }">
      <div class="modal-footer-left">
        <a-space>
          <a-button :disabled="saving" @click="close">取消</a-button>
          <a-button type="primary" :loading="saving" v-if="canEdit" :disabled="!canSave || !hasChanges" @click="saveChanges"> 保存 </a-button>
        </a-space>
      </div>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { message } from 'ant-design-vue';
  import { computed, ref, watch } from 'vue';
  import { permissionApi } from '/@/api/system/permission-api';
  import {
    buildDirectPermissionChanges,
    normalizeFieldPermissions,
    normalizeIdList,
    normalizeScopeList,
    loadWarehouseGrants,
    type WarehouseGrant,
    type DataScopeDefinitionVO,
    type FieldPermissionCatalogGroup,
    type PermissionGrantSet,
    type PermissionMenuNode,
    type UserDirectPermissionResult,
    type UserDirectPermissionVO,
  } from '/@/api/system/permission-model';
  import { DATA_SCOPE_VIEW_TYPE_ENUM } from '/@/constants/system/role-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure, reportSessionCleanupIncomplete } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import ScopeSelection from '/@/views/system/role/components/role-data-scope/scope-selection.vue';
  import FieldSelection from '/@/views/system/role/components/role-field-permission/field-selection.vue';
  import RoleTreeCheckbox from '/@/views/system/role/components/role-tree/role-tree-checkbox.vue';

  defineOptions({ name: 'DirectPermissionModal' });

  function createEmptyGrantSet(): PermissionGrantSet {
    return {
      menuIdList: [],
      dataScopeItemList: [],
      fieldPermissions: [],
    };
  }

  function cloneDirectGrantSet(source?: PermissionGrantSet | null): PermissionGrantSet {
    return {
      menuIdList: normalizeIdList(source?.menuIdList),
      dataScopeItemList: normalizeScopeList(source?.dataScopeItemList),
      fieldPermissions: normalizeFieldPermissions(source?.fieldPermissions).map((item) => ({ ...item })),
    };
  }

  /** 有效集合允许同一业务同时存在「仅本人」和「指定部门」两项，保留各自独立条目并去重部门 ID。 */
  function cloneEffectiveGrantSet(source?: PermissionGrantSet | null): PermissionGrantSet {
    const scopeSeen = new Set<string>();
    const scopes = (source?.dataScopeItemList || [])
      .filter((item) => item.viewType !== undefined && item.viewType !== null)
      .map((item) => normalizeScopeList([item])[0])
      .filter((item) => {
        const key = `${item.dataScopeType}:${item.viewType}:${item.departmentIds.join(',')}:${item.warehouseIds?.join(',')}`;
        if (scopeSeen.has(key)) return false;
        scopeSeen.add(key);
        return true;
      });
    return {
      menuIdList: normalizeIdList(source?.menuIdList),
      dataScopeItemList: scopes,
      fieldPermissions: normalizeFieldPermissions(source?.fieldPermissions).map((item) => ({ ...item })),
    };
  }

  const userStore = useUserStore();

  const panel = ref<{ requestClose(): Promise<boolean> }>();
  const visible = ref(false);
  const activeTab = ref<'menu' | 'scope' | 'field'>('menu');
  const targetUserId = ref<Id | null>(null);
  const menuTreeList = ref<PermissionMenuNode[]>([]);
  const warehouseGrants = ref(new Map<number, WarehouseGrant>());
  const dataScopeList = ref<DataScopeDefinitionVO[]>([]);
  const fieldGroups = ref<FieldPermissionCatalogGroup[]>([]);
  const originalDirect = ref<PermissionGrantSet>(createEmptyGrantSet());
  const draftDirect = ref<PermissionGrantSet>(createEmptyGrantSet());
  const effectivePermissions = ref<PermissionGrantSet>(createEmptyGrantSet());
  const loaded = ref(false);
  const loadFailed = ref(false);
  const conflictBlocked = ref(false);
  const loading = ref(false);
  const saving = ref(false);
  let directRequestSeq = 0;

  const canEdit = computed(() => userStore.hasPermission('system:user:permission:update'));
  const canSave = computed(() => canEdit.value && loaded.value && !loading.value && !loadFailed.value && !conflictBlocked.value);
  const pendingChanges = computed(() =>
    loaded.value ? buildDirectPermissionChanges(fieldGroups.value, originalDirect.value, draftDirect.value) : []
  );
  const changedFields = computed(() => pendingChanges.value.filter((item) => 'fieldCode' in item));
  const hasChanges = computed(() => pendingChanges.value.length > 0);

  watch([canEdit, () => userStore.getToken], () => {
    if (visible.value) closeModal();
  });

  function resetPermissionState(clearCatalog: boolean) {
    warehouseGrants.value.clear();
    originalDirect.value = createEmptyGrantSet();
    draftDirect.value = createEmptyGrantSet();
    effectivePermissions.value = createEmptyGrantSet();
    loaded.value = false;
    loadFailed.value = false;
    conflictBlocked.value = false;
    if (clearCatalog) {
      menuTreeList.value = [];
      dataScopeList.value = [];
      fieldGroups.value = [];
    }
  }

  function applyQueryResult(data: UserDirectPermissionVO) {
    menuTreeList.value = data.menuTreeList || [];
    dataScopeList.value = data.dataScopeList || [];
    fieldGroups.value = data.fieldGroups || [];
    applyGrantResult(data);
  }

  function applyGrantResult(data: UserDirectPermissionResult) {
    const direct = cloneDirectGrantSet(data.directPermissions);
    originalDirect.value = cloneDirectGrantSet(direct);
    draftDirect.value = cloneDirectGrantSet(direct);
    effectivePermissions.value = cloneEffectiveGrantSet(data.effectivePermissions);
    loaded.value = true;
    loadFailed.value = false;
    conflictBlocked.value = false;
  }

  async function loadDirectPermissions(userId: Id, clearCatalog = false): Promise<void> {
    const requestId = ++directRequestSeq;
    resetPermissionState(clearCatalog);
    if (!userStore.hasPermission('system:user:permission:update') || !userId) {
      loading.value = false;
      return;
    }
    const snapshot = captureSession(userStore.getToken);
    loading.value = true;
    try {
      const res = await permissionApi.queryDirect(userId);
      if (requestId !== directRequestSeq || !visible.value || targetUserId.value !== userId || !isCurrentSession(snapshot, userStore.getToken)) {
        return;
      }
      const grants = await loadWarehouseGrants(res.data.dataScopeList, res.data.directPermissions.dataScopeItemList, { userId }, false);
      if (requestId !== directRequestSeq || !visible.value || targetUserId.value !== userId || !isCurrentSession(snapshot, userStore.getToken))
        return;
      warehouseGrants.value = grants;
      applyQueryResult(res.data);
    } catch (error) {
      if (requestId !== directRequestSeq || !visible.value || targetUserId.value !== userId || !isCurrentSession(snapshot, userStore.getToken)) {
        return;
      }
      loadFailed.value = true;
      loaded.value = false;
      errorReporter.captureError(error);
    } finally {
      if (requestId === directRequestSeq) {
        loading.value = false;
      }
    }
  }

  async function showModal(userId: Id): Promise<void> {
    if (!userStore.hasPermission('system:user:permission:update') || !userId) return;
    if (saving.value) return;
    if (visible.value && hasChanges.value && !(await panel.value?.requestClose())) return;
    if (!canEdit.value) return;
    const switchedTarget = targetUserId.value !== userId;
    targetUserId.value = userId;
    activeTab.value = 'menu';
    visible.value = true;
    await loadDirectPermissions(userId, switchedTarget);
  }

  async function reloadDirectPermissions() {
    const id = targetUserId.value;
    if (!id || saving.value) return;
    if (hasChanges.value) return showModal(id);
    await loadDirectPermissions(id);
  }

  function closeModal() {
    directRequestSeq += 1;
    visible.value = false;
    targetUserId.value = null;
    loading.value = false;
    resetPermissionState(true);
  }

  async function saveChanges(): Promise<void> {
    if (
      !userStore.hasPermission('system:user:permission:update') ||
      saving.value ||
      loading.value ||
      !loaded.value ||
      loadFailed.value ||
      conflictBlocked.value ||
      !targetUserId.value
    ) {
      return;
    }
    const userId = targetUserId.value;
    const snapshot = captureSession(userStore.getToken);
    saving.value = true;
    try {
      if (
        draftDirect.value.dataScopeItemList.some(
          (item) => item.viewType === DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_WAREHOUSES.value && !item.warehouseIds?.length
        )
      ) {
        activeTab.value = 'scope';
        message.warning('请为指定仓库范围选择仓库');
        return;
      }
      const missingDept = draftDirect.value.dataScopeItemList.find(
        (item) => item.viewType === DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value && !item.departmentIds.length
      );
      if (missingDept) {
        message.warning('请为指定部门范围选择部门');
        return;
      }
      const changes = buildDirectPermissionChanges(fieldGroups.value, originalDirect.value, draftDirect.value);
      if (!changes.length) {
        return;
      }
      if (!visible.value || targetUserId.value !== userId || !isCurrentSession(snapshot, userStore.getToken)) {
        return;
      }
      const res = await permissionApi.updateDirect({ userId, changes });
      if (!visible.value || targetUserId.value !== userId || !isCurrentSession(snapshot, userStore.getToken)) {
        return;
      }
      applyGrantResult(res.data);
      message.success('保存成功');
      closeModal();
    } catch (error) {
      if (!visible.value || targetUserId.value !== userId || !isCurrentSession(snapshot, userStore.getToken)) {
        return;
      }
      const failure = readSaveFailure(error);
      if (failure.code === 30038) {
        conflictBlocked.value = true;
        message.warning('个人授权已变更，正在重新加载最新配置，请核对后再修改');
        await loadDirectPermissions(userId, false);
      } else if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: '个人授权已保存，但部分账号会话清理未完成',
          mode: 'saved',
        });
        closeModal();
      } else if (failure.code === 30002 || failure.code === 30005) {
        errorReporter.captureError(error);
        closeModal();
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

  defineExpose({ showModal, saveChanges, closeModal });
</script>
<style scoped lang="less">
  .direct-permission-body {
    background: var(--di-muted);
    padding: 16px;
    border-radius: 6px;
  }
  .direct-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 12px;
  }
  .direct-alert {
    flex: 1;
    min-width: 240px;
  }
  .direct-status-alert {
    margin-bottom: 12px;
  }
  .permission-panel {
    background: var(--di-surface);
    border-radius: 6px;
    padding: 16px;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
    height: 100%;
  }
  .panel-header {
    margin-bottom: 12px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--di-line);
  }
  .panel-title {
    font-size: 15px;
    font-weight: 600;
    color: var(--di-text);
  }
  .panel-subtitle {
    margin-top: 4px;
    font-size: 12px;
    color: var(--di-subtle);
  }
  .modal-footer-left {
    text-align: left;
  }
</style>
