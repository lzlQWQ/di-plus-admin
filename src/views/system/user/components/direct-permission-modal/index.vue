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
    :title="targetLabel ? '个人授权 · ' + targetLabel : '个人授权'"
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
        <div role="group" aria-label="授权视图" class="direct-switch">
          <a-button :type="view === 'direct' ? 'primary' : 'default'" :aria-pressed="view === 'direct'" @click="view = 'direct'">个人授权</a-button>
          <a-button :type="view === 'effective' ? 'primary' : 'default'" :aria-pressed="view === 'effective'" @click="view = 'effective'"
            >有效权限</a-button
          >
          <a-button :type="view === 'review' ? 'primary' : 'default'" :aria-pressed="view === 'review'" @click="view = 'review'">
            核对变更（{{ pendingChanges.length }}）
          </a-button>
        </div>
        <a-button :loading="loading" :disabled="saving || !targetUserId" @click="reloadDirectPermissions">刷新</a-button>
      </div>

      <a-alert v-if="loadFailed" type="error" show-icon message="个人授权加载失败，请刷新后重试" class="direct-status-alert" />
      <a-alert
        v-else-if="conflictBlocked"
        type="warning"
        show-icon
        message="授权版本或保存结果有待核对。请刷新后再修改。"
        class="direct-status-alert"
      />

      <a-spin :spinning="loading">
        <div v-if="loaded" :key="targetUserId ?? 'empty'">
          <section :hidden="view !== 'direct'" class="permission-panel direct-permission-panel">
            <div class="panel-header">
              <div class="panel-title">个人权限（{{ canEdit ? '可编辑' : '只读' }}）</div>
              <div class="panel-subtitle">仅修改个人直接授权。撤销个人授权后，员工仍可使用角色已授予的权限。</div>
            </div>
            <a-tabs v-model:activeKey="activeTab">
              <a-tab-pane key="menu" tab="功能权限">
                <div data-change-field="menuIdList">
                  <RoleTreeCheckbox
                    :original="originalDirect.menuIdList"
                    v-model="draftDirect.menuIdList"
                    :tree="menuTreeList"
                    :readonly="!canSave || saving"
                  />
                </div>
              </a-tab-pane>
              <a-tab-pane key="scope" tab="数据范围">
                <div data-change-field="dataScopeItemList">
                  <ScopeEditor
                    ref="scopeEditor"
                    :original="originalDirect.dataScopeItemList"
                    v-model="draftDirect.dataScopeItemList"
                    :warehouses="warehouseGrants"
                    :definitions="dataScopeList"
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

          <section :hidden="view !== 'effective'" class="permission-panel effective-permission-panel">
            <div class="panel-header">
              <div class="panel-title">有效权限集合（只读）</div>
              <div class="panel-subtitle">角色和个人授权合并后的已保存结果。不含本次未保存的变更。</div>
            </div>
            <a-tabs v-model:activeKey="activeTab">
              <a-tab-pane key="menu" tab="功能权限">
                <RoleTreeCheckbox :tree="menuTreeList" :model-value="effectivePermissions.menuIdList" :readonly="true" :granted-only="true" />
              </a-tab-pane>
              <a-tab-pane key="scope" tab="数据范围">
                <ScopeEditor
                  :original="effectivePermissions.dataScopeItemList"
                  :warehouses="warehouseGrants"
                  :definitions="dataScopeList"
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

          <section v-if="view === 'review'" class="permission-panel">
            <PermissionReview :menu="menuTreeList" :fields="fieldGroups" :scopes="dataScopeList" :changes="pendingChanges" />
          </section>
        </div>
      </a-spin>
    </div>

    <template #footer="{ close }">
      <div class="modal-footer-left">
        <a-space wrap>
          <a-button :disabled="saving" @click="close">取消</a-button>
          <a-button type="primary" :loading="saving" v-if="canEdit && view !== 'effective'" :disabled="!canSave || !hasChanges" @click="saveChanges">
            保存
          </a-button>
          <span v-if="hasChanges" class="direct-count"
            >功能 {{ menuChanges }} · 范围 {{ scopeChanges }} · 字段 {{ changedFields.length }} 项待保存</span
          >
        </a-space>
      </div>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { message } from 'ant-design-vue';
  import { computed, nextTick, ref, watch } from 'vue';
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
  import ScopeEditor from '/@/views/system/role/components/role-data-scope/scope-editor.vue';
  import PermissionReview from '/@/views/system/role/components/permission-review.vue';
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

  const panel = ref<InstanceType<typeof RecordPanel>>();
  const visible = ref(false);
  const targetLabel = ref('');
  const scopeEditor = ref<InstanceType<typeof ScopeEditor>>();
  const view = ref<'direct' | 'effective' | 'review'>('direct');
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
  const menuChanges = computed(() => pendingChanges.value.filter((item) => 'menuId' in item).length);
  const scopeChanges = computed(() => pendingChanges.value.filter((item) => 'dataScopeType' in item).length);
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

  async function showModal(userId: Id, label = '', effective = false): Promise<void> {
    if (!userStore.hasPermission('system:user:permission:update') || !userId) return;
    if (saving.value) return;
    const openSession = captureSession(userStore.getToken);
    if (visible.value && hasChanges.value && !(await panel.value?.requestClose())) return;
    if (!canEdit.value || !isCurrentSession(openSession, userStore.getToken)) return;
    targetLabel.value = label;
    view.value = effective ? 'effective' : 'direct';
    const switchedTarget = targetUserId.value !== userId;
    targetUserId.value = userId;
    activeTab.value = 'menu';
    visible.value = true;
    await loadDirectPermissions(userId, switchedTarget);
  }

  async function reloadDirectPermissions() {
    const id = targetUserId.value;
    if (!id || saving.value) return;
    if (hasChanges.value) return showModal(id, targetLabel.value);
    await loadDirectPermissions(id);
  }

  function closeModal() {
    directRequestSeq += 1;
    visible.value = false;
    targetUserId.value = null;
    targetLabel.value = '';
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
    const restore = panel.value?.captureScroll?.();
    const turn = directRequestSeq;
    saving.value = true;
    try {
      const missing = draftDirect.value.dataScopeItemList.find(
        (item) => (item.viewType === DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value && !item.departmentIds.length) ||
          (item.viewType === DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_WAREHOUSES.value && !item.warehouseIds?.length)
      );
      if (missing) {
        activeTab.value = 'scope';
        view.value = 'direct';
        scopeEditor.value?.focusScope(dataScopeList.value.find((item) => item.dataScopeType === missing.dataScopeType)?.dataScopeTypeName);
        message.warning(missing.viewType === DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_WAREHOUSES.value ? '请为指定仓库范围选择仓库' : '请为指定部门范围选择部门');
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
      if (turn !== directRequestSeq || !canEdit.value) return;
      applyGrantResult(res.data);
      message.success('保存成功');
      await nextTick();
      if (turn !== directRequestSeq || !visible.value || !canEdit.value) return;
      panel.value?.resetChanges?.();
      await restore?.();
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
        await loadDirectPermissions(userId, false);
        await nextTick();
        if (targetUserId.value === userId && loaded.value && canEdit.value) panel.value?.resetChanges?.();
      } else if (failure.code === 30002 || failure.code === 30005) {
        errorReporter.captureError(error);
        closeModal();
      } else if (failure.code === 30001 || failure.code === 30003) {
        errorReporter.captureError(error);
      } else if (failure.code === 30004 || !failure.code) {
        conflictBlocked.value = true;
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
    container: role-workspace / inline-size;
    min-width: 0;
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
  .direct-switch {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .direct-count {
    color: var(--di-secondary);
  }
  .direct-status-alert {
    margin-bottom: 12px;
  }
  .permission-panel {
    background: var(--di-surface);
    border-radius: 6px;
    padding: 0;

    height: 100%;
  }
  .panel-header {
    margin-bottom: 12px;
    padding-bottom: 8px;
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
