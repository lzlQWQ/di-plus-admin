<!--
  * 角色字段权限配置
  *
  * @author lzl
  * @date 2026-12-21
-->
<template>
  <div class="permission-pane">
    <PermissionActions v-if="selectRoleId && canRead" :loading="loading" :saving="saving" :editable="canEdit" :dirty="hasChanges" :count="pendingChanges.length" @refresh="reloadRoleFields" @discard="discard">
        <template #save><a-button
          v-if="canEdit"
          v-privilege="'system:role:field:update'"
          type="primary"
          :loading="saving"
          :disabled="loading || !loaded || loadFailed || conflictBlocked || !hasChanges"
          @click="saveRoleFields"
        >
          保存
        </a-button></template>
        <template #extra><a-button
          v-if="canEdit"
          :disabled="loading || !loaded || loadFailed || conflictBlocked || saving"
          @click="openCopyModal"
        >
          从角色复制
        </a-button>
      </template>
      </PermissionActions>
    <a-alert v-if="loadFailed" type="error" show-icon message="角色字段权限加载失败，请刷新后重试" style="margin-bottom: 12px" />
    <a-alert
      v-else-if="conflictBlocked"
      type="warning"
      show-icon
      message="授权版本或保存结果有待核对。请刷新后再修改。"
      style="margin-bottom: 12px"
    />
    <a-spin :spinning="loading">
      <FieldSelection
        v-if="loaded"
        ref="selection"
        :key="selectRoleId ?? 'empty'"
        :position="position"
        @position-applied="emit('positionApplied')"
        v-model="currentFields"
        :changed-fields="pendingChanges"
        :groups="fieldGroups"
        :readonly="!canEdit || !loaded || loadFailed || conflictBlocked || saving"
      >
        <template #notice>
          <p class="field-tip-text">按业务字段配置角色的查看和修改权限，勾选修改自动勾选查看，业务只读字段不可授予修改。</p>
        </template>
      </FieldSelection>
    </a-spin>
    <CopyRoleFieldModal ref="copyModalRef" @apply="handleCopyApply" />
  </div>
</template>
<script setup lang="ts">
  import PermissionActions from '../permission-actions.vue';
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import { message } from 'ant-design-vue';
  import { computed, inject, ref, watch, type Ref } from 'vue';
  import { permissionApi } from '/@/api/system/permission-api';
  import {
    buildFieldPermissionChanges,
    normalizeFieldPermissions,
    type FieldPermissionCatalogGroup,
    type RoleFieldPermissionGroup,
    type RoleFieldPermissionVO,
  } from '/@/api/system/permission-model';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure, reportSessionCleanupIncomplete } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import type { FieldPermission } from '/@/types/user';
  import CopyRoleFieldModal, { type CopyRoleFieldMode } from './copy-role-field-modal.vue';
  import FieldSelection from './field-selection.vue';
  import type { FieldPosition } from './position';

  defineProps<{ position?: FieldPosition }>();
  const selection = ref<InstanceType<typeof FieldSelection>>();
  const capturePosition = () => selection.value?.capturePosition();
  const userStore = useUserStore();
  const selectRoleId = inject<Ref<Id | null | undefined>>('selectRoleId', ref(null));

  const fieldGroups = ref<FieldPermissionCatalogGroup[]>([]);
  const originalFields = ref<FieldPermission[]>([]);
  const currentFields = ref<FieldPermission[]>([]);
  const loaded = ref(false);
  const loadFailed = ref(false);
  const conflictBlocked = ref(false);
  const loading = ref(false);
  const saving = ref(false);
  const copyModalRef = ref<InstanceType<typeof CopyRoleFieldModal>>();
  let fieldRequestSeq = 0;

  const canRead = computed(() => userStore.hasPermission('system:role:query') || userStore.hasPermission('system:role:field:update'));
  const canEdit = computed(() => userStore.hasPermission('system:role:field:update'));
  const pendingChanges = computed(() =>
    loaded.value ? buildFieldPermissionChanges(fieldGroups.value, originalFields.value, currentFields.value) : []
  );
  const hasChanges = computed(() => pendingChanges.value.length > 0);

  const emit = defineEmits<{ dirty: [value: boolean]; positionApplied: [] }>();
  watch(hasChanges, (value) => {
    emit('dirty', value);
  });

  function extractRoleFields(groups: RoleFieldPermissionGroup[] = []): FieldPermission[] {
    const list: FieldPermission[] = [];
    for (const group of groups) {
      for (const field of group.fields || []) {
        if (field.canView || field.canEdit) {
          list.push({
            resourceCode: group.resourceCode,
            fieldCode: field.fieldCode,
            canView: Boolean(field.canView) || Boolean(field.canEdit),
            canEdit: Boolean(field.canEdit),
          });
        }
      }
    }
    return normalizeFieldPermissions(list);
  }

  function applyRoleFieldResponse(data?: RoleFieldPermissionVO) {
    const groups = data?.fieldGroups || [];
    const granted = extractRoleFields(groups);
    fieldGroups.value = groups.map((group) => ({
      resourceCode: group.resourceCode,
      resourceName: group.resourceName,
      fields: (group.fields || []).map((field) => ({
        fieldCode: field.fieldCode,
        fieldName: field.fieldName,
        editable: Boolean(field.editable),
      })),
    }));
    originalFields.value = granted.map((item) => ({ ...item }));
    currentFields.value = granted.map((item) => ({ ...item }));
    loaded.value = true;
    loadFailed.value = false;
    conflictBlocked.value = false;
  }

  function resetRoleFieldState() {
    originalFields.value = [];
    currentFields.value = [];
    loaded.value = false;
    loadFailed.value = false;
    conflictBlocked.value = false;
  }

  watch(
    () => selectRoleId.value,
    (roleId) => {
      copyModalRef.value?.closeModal();
      if (roleId) {
        void loadRoleFields(roleId);
      } else {
        fieldRequestSeq += 1;
        resetRoleFieldState();
        fieldGroups.value = [];
        loading.value = false;
      }
    },
    { immediate: true }
  );

  async function reloadRoleFields() {
    const role = selectRoleId.value;
    if (!role) return;
    if (!hasChanges.value) return loadRoleFields(role);
    const request = fieldRequestSeq;
    const snapshot = captureSession(userStore.getToken);
    const decision = await confirmChanges(['字段权限'], canEdit.value && !conflictBlocked.value, '保存', '刷新');
    if (request !== fieldRequestSeq || saving.value || !isCurrentSession(snapshot, userStore.getToken)) return;
    if (decision === 'discard') return loadRoleFields(role);
    if (decision === 'save') return saveRoleFields();
  }

  async function loadRoleFields(roleId: Id): Promise<void> {
    const requestId = ++fieldRequestSeq;
    resetRoleFieldState();
    if (!roleId || !canRead.value) {
      loading.value = false;
      fieldGroups.value = [];
      return;
    }
    const snapshot = captureSession(userStore.getToken);
    loading.value = true;
    try {
      const res = await permissionApi.queryRoleFields(roleId);
      if (requestId !== fieldRequestSeq || selectRoleId.value !== roleId || !isCurrentSession(snapshot, userStore.getToken)) {
        return;
      }
      if (!canRead.value || res.data?.roleId !== roleId || !Array.isArray(res.data.fieldGroups)) {
        fieldGroups.value = [];
        loadFailed.value = true;
        return;
      }
      applyRoleFieldResponse(res.data);
    } catch (error) {
      if (requestId !== fieldRequestSeq || selectRoleId.value !== roleId || !isCurrentSession(snapshot, userStore.getToken)) {
        return;
      }
      loadFailed.value = true;
      loaded.value = false;
      errorReporter.captureError(error);
    } finally {
      if (requestId === fieldRequestSeq) {
        loading.value = false;
      }
    }
  }

  async function saveRoleFields() {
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
    const requestId = fieldRequestSeq;
    const changes = pendingChanges.value;
    const snapshot = captureSession(userStore.getToken);
    saving.value = true;
    try {
      if (requestId !== fieldRequestSeq || !isCurrentSession(snapshot, userStore.getToken) || selectRoleId.value !== roleId) return;
      const res = await permissionApi.updateRoleFields({ roleId, changes });
      if (requestId !== fieldRequestSeq || !isCurrentSession(snapshot, userStore.getToken) || selectRoleId.value !== roleId) return;
      if (!canRead.value || res.data?.roleId !== roleId || !Array.isArray(res.data.fieldGroups)) {
        message.warning('字段权限已保存，请核对重新读取的配置');
        await loadRoleFields(roleId);
        return false;
      }
      applyRoleFieldResponse(res.data);
      message.success('保存成功');
      return true;
    } catch (error) {
      if (requestId !== fieldRequestSeq || !isCurrentSession(snapshot, userStore.getToken) || selectRoleId.value !== roleId) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30038) {
        conflictBlocked.value = true;
        message.warning('角色字段权限已变更，正在重新加载最新配置，请核对后再修改');
        await loadRoleFields(roleId);
      } else if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: '角色字段权限已保存，但部分账号权限缓存刷新未完成',
          mode: 'saved',
        });
        await loadRoleFields(roleId);
      } else if (failure.code === 30002 || failure.code === 30005) {
        resetRoleFieldState();
        errorReporter.captureError(error);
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

  function openCopyModal() {
    if (!canEdit.value || !selectRoleId.value || loading.value || !loaded.value || loadFailed.value || conflictBlocked.value || saving.value) {
      return;
    }
    copyModalRef.value?.showModal(selectRoleId.value);
  }

  function handleCopyApply(payload: { targetRoleId: Id; fields: FieldPermission[]; mode: CopyRoleFieldMode; related?: boolean }) {
    if (
      !canEdit.value ||
      !loaded.value ||
      loadFailed.value ||
      conflictBlocked.value ||
      saving.value ||
      selectRoleId.value !== payload.targetRoleId
    ) {
      return;
    }

    const catalogMap = new Map<string, boolean>();
    for (const group of fieldGroups.value) {
      for (const field of group.fields) {
        catalogMap.set(`${group.resourceCode}\0${field.fieldCode}`, field.editable);
      }
    }

    const sanitizedSource: FieldPermission[] = [];
    for (const item of payload.fields) {
      if (!payload.related && item.resourceCode.endsWith('Related')) continue;
      const key = `${item.resourceCode}\0${item.fieldCode}`;
      const editable = catalogMap.get(key);
      if (editable === undefined) continue;
      const canEditField = editable && Boolean(item.canEdit);
      const canViewField = Boolean(item.canView) || canEditField;
      if (canViewField) {
        sanitizedSource.push({
          resourceCode: item.resourceCode,
          fieldCode: item.fieldCode,
          canView: true,
          canEdit: canEditField,
        });
      }
    }

    if (payload.mode === 'overwrite') {
      if (!payload.related) sanitizedSource.push(...currentFields.value.filter(item => item.resourceCode.endsWith('Related')));
      currentFields.value = normalizeFieldPermissions(sanitizedSource);
      message.success('已覆盖当前字段权限草稿，请核对后保存');
      return;
    }

    const mergedMap = new Map<string, FieldPermission>();
    for (const item of currentFields.value) {
      const key = `${item.resourceCode}\0${item.fieldCode}`;
      const editable = catalogMap.get(key);
      if (editable === undefined) continue;
      const canEditField = editable && Boolean(item.canEdit);
      const canViewField = Boolean(item.canView) || canEditField;
      if (canViewField) {
        mergedMap.set(key, {
          resourceCode: item.resourceCode,
          fieldCode: item.fieldCode,
          canView: true,
          canEdit: canEditField,
        });
      }
    }
    for (const item of sanitizedSource) {
      const key = `${item.resourceCode}\0${item.fieldCode}`;
      const prev = mergedMap.get(key);
      mergedMap.set(key, {
        resourceCode: item.resourceCode,
        fieldCode: item.fieldCode,
        canView: true,
        canEdit: Boolean(prev?.canEdit) || item.canEdit,
      });
    }

    currentFields.value = normalizeFieldPermissions([...mergedMap.values()]);
    message.success('已追加合并字段权限草稿，请核对后保存');
  }

  function discard() {
    currentFields.value = normalizeFieldPermissions(originalFields.value);
  }
  defineExpose({ capturePosition, conflictBlocked, fieldGroups, pendingChanges, loadRoleFields, saveRoleFields, saving, discard, save: saveRoleFields });
</script>
<style scoped lang="less">
  .field-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin: 4px 0 12px;
  }
  .field-tip-text {
    margin: 0 0 12px;
    color: var(--di-secondary);
  }
</style>
