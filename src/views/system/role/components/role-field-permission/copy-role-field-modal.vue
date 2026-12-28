<!--
  * 从角色复制字段权限弹窗
  *
  * @author lzl
  * @date 2026-12-22
-->
<template>
  <a-modal
    :open="visible"
    title="从角色复制字段权限"
    :width="480"
    :mask-closable="!busy"
    :closable="!busy"
    :keyboard="!busy"
    @cancel="handleCancel"
  >
    <a-form layout="vertical">
      <a-form-item label="源角色" required>
        <a-select
          v-model:value="sourceRoleId"
          :options="sourceRoleOptions"
          :loading="loadingRoles"
          :disabled="submitting"
          show-search
          option-filter-prop="label"
          placeholder="请选择要复制的源角色"
        />
      </a-form-item>
      <a-form-item label="复制方式">
        <a-radio-group v-model:value="copyMode" :disabled="submitting">
          <div class="copy-mode-list">
            <a-radio value="overwrite">覆盖当前配置（替换当前字段权限草稿）</a-radio>
            <a-radio value="merge">追加合并（保留当前已勾项并补齐源角色勾选）</a-radio>
          </div>
        </a-radio-group>
      </a-form-item>
      <a-checkbox v-model:checked="copyRelated" :disabled="submitting">同时复制本人关联查看范围</a-checkbox>
    </a-form>
    <template #footer>
      <div class="modal-footer-left">
        <a-space>
          <a-button :disabled="busy" @click="handleCancel">取消</a-button>
          <a-button type="primary" :loading="submitting" :disabled="!sourceRoleId || loadingRoles" @click="handleConfirm">确定</a-button>
        </a-space>
      </div>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, inject, ref, type Ref } from 'vue';
  import { permissionApi } from '/@/api/system/permission-api';
  import { normalizeFieldPermissions, type RoleFieldPermissionGroup } from '/@/api/system/permission-model';
  import { roleApi } from '/@/api/system/role-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import type { FieldPermission } from '/@/types/user';

  export type CopyRoleFieldMode = 'overwrite' | 'merge';

  interface RoleItem {
    id: Id;
    roleName: string;
    roleCode?: string;
  }

  defineOptions({ name: 'CopyRoleFieldModal' });

  const emit = defineEmits<{
    apply: [payload: { targetRoleId: Id; fields: FieldPermission[]; mode: CopyRoleFieldMode; related?: boolean }];
  }>();

  const userStore = useUserStore();
  const injectedRoles = inject<Ref<RoleItem[]>>('roles', ref([]));

  const visible = ref(false);
  const targetRoleId = ref<Id | null>(null);
  const sourceRoleId = ref<Id | undefined>(undefined);
  const copyRelated = ref(false);
  const copyMode = ref<CopyRoleFieldMode>('overwrite');
  const fallbackRoles = ref<RoleItem[]>([]);
  const loadingRoles = ref(false);
  const submitting = ref(false);

  let roleListReqSeq = 0;
  let copyReqSeq = 0;

  const busy = computed(() => loadingRoles.value || submitting.value);

  const sourceRoleOptions = computed(() => {
    const sourceList = injectedRoles.value.length > 0 ? injectedRoles.value : fallbackRoles.value;
    return sourceList
      .filter((role) => role.id !== targetRoleId.value)
      .map((role) => ({
        value: role.id,
        label: role.roleCode ? `${role.roleName}（${role.roleCode}）` : role.roleName,
      }));
  });

  function extractFields(groups: RoleFieldPermissionGroup[] = []): FieldPermission[] {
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

  async function ensureRolesLoaded() {
    if (injectedRoles.value.length > 0) {
      loadingRoles.value = false;
      return;
    }
    const reqSeq = ++roleListReqSeq;
    const snapshot = captureSession(userStore.getToken);
    loadingRoles.value = true;
    try {
      const res = await roleApi.queryAll();
      if (reqSeq !== roleListReqSeq || !visible.value || !isCurrentSession(snapshot, userStore.getToken)) {
        return;
      }
      fallbackRoles.value = Array.isArray(res.data) ? res.data : [];
    } catch (error) {
      if (reqSeq !== roleListReqSeq || !visible.value || !isCurrentSession(snapshot, userStore.getToken)) {
        return;
      }
      fallbackRoles.value = [];
      errorReporter.captureError(error);
    } finally {
      if (reqSeq === roleListReqSeq) {
        loadingRoles.value = false;
      }
    }
  }

  function showModal(currentRoleId: Id) {
    if (submitting.value) return;
    targetRoleId.value = currentRoleId;
    sourceRoleId.value = undefined;
    copyRelated.value = false;
    copyMode.value = 'overwrite';
    visible.value = true;
    void ensureRolesLoaded();
  }

  function closeModal() {
    roleListReqSeq += 1;
    copyReqSeq += 1;
    visible.value = false;
    loadingRoles.value = false;
    submitting.value = false;
  }

  function handleCancel() {
    if (busy.value) return;
    closeModal();
  }

  async function handleConfirm() {
    if (!sourceRoleId.value || !targetRoleId.value || busy.value) return;
    const reqSeq = ++copyReqSeq;
    const expectedTargetId = targetRoleId.value;
    const selectedSourceId = sourceRoleId.value;
    const mode = copyMode.value;
    const snapshot = captureSession(userStore.getToken);
    submitting.value = true;
    try {
      const res = await permissionApi.queryRoleFields(selectedSourceId);
      if (
        reqSeq !== copyReqSeq ||
        !visible.value ||
        targetRoleId.value !== expectedTargetId ||
        !isCurrentSession(snapshot, userStore.getToken)
      ) {
        return;
      }
      const fields = extractFields(res.data?.fieldGroups || []);
      visible.value = false;
      emit('apply', { targetRoleId: expectedTargetId, fields, mode, related:copyRelated.value });
    } catch (error) {
      if (
        reqSeq !== copyReqSeq ||
        !visible.value ||
        targetRoleId.value !== expectedTargetId ||
        !isCurrentSession(snapshot, userStore.getToken)
      ) {
        return;
      }
      errorReporter.captureError(error);
    } finally {
      if (reqSeq === copyReqSeq) {
        submitting.value = false;
      }
    }
  }

  defineExpose({ showModal, closeModal });
</script>
<style scoped lang="less">
  .copy-mode-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .modal-footer-left {
    display: flex;
    justify-content: flex-start;
  }
</style>
