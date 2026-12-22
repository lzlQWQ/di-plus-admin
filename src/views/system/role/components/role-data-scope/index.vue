<!--
  * 角色数据范围
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <div>
    <div class="btn-group">
      <a-space v-if="selectRoleId && canRead">
        <a-button :loading="loading" :disabled="saving" @click="getDataScope">刷新</a-button>
        <a-button
          v-if="canEdit"
          v-privilege="'system:role:dataScope:update'"
          type="primary"
          :loading="saving"
          :disabled="loading || !loaded || loadFailed || conflictBlocked || !hasChanges"
          @click="updateDataScope"
        >
          保存
        </a-button>
      </a-space>
    </div>
    <a-alert
      class="scope-tip"
      type="info"
      show-icon
      message="数据范围说明：可按业务类型配置角色的可见与可改数据范围，支持未设置、仅本人、本部门、本部门及以下、指定部门与全部。"
    />
    <a-alert
      v-if="loadFailed"
      class="scope-tip"
      type="error"
      show-icon
      message="角色数据范围加载失败，请刷新后重试"
    />
    <a-alert
      v-else-if="conflictBlocked"
      class="scope-tip"
      type="warning"
      show-icon
      message="角色数据范围已变更，当前表单已停用，请重新加载后核对再改"
    />
    <a-spin :spinning="loading">
      <div class="data-container">
        <ScopeSelection
          v-model="selectedDataScopeList"
          :definitions="dataScopeList"
          :readonly="!canEdit || !loaded || loadFailed || conflictBlocked || saving"
        />
      </div>
    </a-spin>
  </div>
</template>
<script setup lang="ts">
  import { message } from 'ant-design-vue';
  import { computed, inject, onMounted, ref, watch, type Ref } from 'vue';
  import {
    areScopeListsEqual,
    normalizeScopeList,
    type DataScopeDefinitionVO,
  } from '/@/api/system/permission-model';
  import { roleApi, type ScopeSelection as ScopeSelectionItem } from '/@/api/system/role-api';
  import { DATA_SCOPE_VIEW_TYPE_ENUM } from '/@/constants/system/role-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import {
    captureSession,
    isCurrentSession,
    readSaveFailure,
    reportSessionCleanupIncomplete,
  } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import ScopeSelection from './scope-selection.vue';

  defineProps({ value: Number });
  defineEmits(['update:value']);

  const userStore = useUserStore();
  const selectRoleId = inject<Ref<Id | null | undefined>>('selectRoleId', ref(null));

  const dataScopeList = ref<DataScopeDefinitionVO[]>([]);
  const originalDataScopeList = ref<ScopeSelectionItem[]>([]);
  const selectedDataScopeList = ref<ScopeSelectionItem[]>([]);
  const loaded = ref(false);
  const loadFailed = ref(false);
  const conflictBlocked = ref(false);
  const loading = ref(false);
  const saving = ref(false);
  let scopeRequestSeq = 0;

  const canRead = computed(
    () => userStore.hasPermission('system:role:query') || userStore.hasPermission('system:role:dataScope:update')
  );
  const canEdit = computed(() => userStore.hasPermission('system:role:dataScope:update'));
  const hasChanges = computed(
    () => loaded.value && !areScopeListsEqual(originalDataScopeList.value, selectedDataScopeList.value)
  );

  /** 仅保留后端实际配置过的范围项，绝不为未设业务补默认「仅本人」。 */
  function buildScopeSelection(
    _definitions: DataScopeDefinitionVO[],
    roleScopes: ScopeSelectionItem[] = []
  ): ScopeSelectionItem[] {
    return normalizeScopeList(roleScopes).map((item) => ({
      dataScopeType: item.dataScopeType,
      viewType: item.viewType,
      departmentIds: [...item.departmentIds],
    }));
  }

  function resetScopeState() {
    originalDataScopeList.value = [];
    selectedDataScopeList.value = [];
    loaded.value = false;
    loadFailed.value = false;
    conflictBlocked.value = false;
  }

  watch(
    () => selectRoleId.value,
    () => {
      void getRoleDataScope();
    }
  );
  onMounted(() => {
    void getDataScope();
  });

  async function getDataScope() {
    const requestId = ++scopeRequestSeq;
    resetScopeState();
    if (!canRead.value) {
      loading.value = false;
      dataScopeList.value = [];
      return;
    }
    const currentRoleId = selectRoleId.value;
    const snapshot = captureSession(userStore.getToken);
    loading.value = true;
    try {
      const result = await roleApi.queryScopes();
      if (requestId !== scopeRequestSeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      const definitions: DataScopeDefinitionVO[] = result.data || [];
      dataScopeList.value = definitions;
      if (!currentRoleId) {
        return;
      }
      const roleResult = await roleApi.queryRoleScope(currentRoleId);
      if (
        requestId !== scopeRequestSeq ||
        selectRoleId.value !== currentRoleId ||
        !isCurrentSession(snapshot, userStore.getToken)
      ) {
        return;
      }
      const configured = buildScopeSelection(definitions, roleResult.data || []);
      originalDataScopeList.value = configured.map((item) => ({
        ...item,
        departmentIds: [...item.departmentIds],
      }));
      selectedDataScopeList.value = configured.map((item) => ({
        ...item,
        departmentIds: [...item.departmentIds],
      }));
      loaded.value = true;
      loadFailed.value = false;
      conflictBlocked.value = false;
    } catch (error) {
      if (requestId === scopeRequestSeq && isCurrentSession(snapshot, userStore.getToken)) {
        loadFailed.value = true;
        loaded.value = false;
        errorReporter.captureError(error);
      }
    } finally {
      if (requestId === scopeRequestSeq) {
        loading.value = false;
      }
    }
  }

  async function getRoleDataScope() {
    const currentRoleId = selectRoleId.value;
    if (!canRead.value) {
      scopeRequestSeq += 1;
      resetScopeState();
      loading.value = false;
      return;
    }
    if (!currentRoleId) {
      scopeRequestSeq += 1;
      resetScopeState();
      loading.value = false;
      return;
    }
    if (!dataScopeList.value.length) {
      await getDataScope();
      return;
    }
    const requestId = ++scopeRequestSeq;
    resetScopeState();
    const snapshot = captureSession(userStore.getToken);
    loading.value = true;
    try {
      const result = await roleApi.queryRoleScope(currentRoleId);
      if (
        requestId !== scopeRequestSeq ||
        selectRoleId.value !== currentRoleId ||
        !isCurrentSession(snapshot, userStore.getToken)
      ) {
        return;
      }
      const configured = buildScopeSelection(dataScopeList.value, result.data || []);
      originalDataScopeList.value = configured.map((item) => ({
        ...item,
        departmentIds: [...item.departmentIds],
      }));
      selectedDataScopeList.value = configured.map((item) => ({
        ...item,
        departmentIds: [...item.departmentIds],
      }));
      loaded.value = true;
      loadFailed.value = false;
      conflictBlocked.value = false;
    } catch (error) {
      if (requestId === scopeRequestSeq && isCurrentSession(snapshot, userStore.getToken)) {
        loadFailed.value = true;
        loaded.value = false;
        errorReporter.captureError(error);
      }
    } finally {
      if (requestId === scopeRequestSeq) {
        loading.value = false;
      }
    }
  }

  async function updateDataScope() {
    if (
      saving.value ||
      loading.value ||
      !loaded.value ||
      loadFailed.value ||
      conflictBlocked.value ||
      !selectRoleId.value ||
      !canEdit.value
    ) {
      return;
    }
    const roleId = selectRoleId.value;
    const snapshot = captureSession(userStore.getToken);
    saving.value = true;
    try {
      const missing = selectedDataScopeList.value.find(
        (item) =>
          item.viewType === DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value && !item.departmentIds.length
      );
      if (missing) {
        message.warning('请为指定部门范围选择部门');
        return;
      }
      if (!hasChanges.value) {
        return;
      }
      const data = {
        roleId,
        beforeDataScopeItemList: normalizeScopeList(originalDataScopeList.value),
        dataScopeItemList: normalizeScopeList(selectedDataScopeList.value),
      };
      if (!isCurrentSession(snapshot, userStore.getToken) || selectRoleId.value !== roleId) return;
      await roleApi.updateScope(data);
      if (!isCurrentSession(snapshot, userStore.getToken) || selectRoleId.value !== roleId) return;
      message.success('保存成功');
      await getRoleDataScope();
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken) || selectRoleId.value !== roleId) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30038) {
        conflictBlocked.value = true;
        message.warning('角色数据范围已变更，正在重新加载最新配置，请核对后再修改');
        await getRoleDataScope();
      } else if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: '角色数据范围已保存，但部分受影响账号下线或缓存清理未完成',
          mode: 'saved',
        });
        await getRoleDataScope();
      } else if (failure.code === 30002 || failure.code === 30005) {
        resetScopeState();
        errorReporter.captureError(error);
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

  defineExpose({ getDataScope, getRoleDataScope, buildScopeSelection, updateDataScope });
</script>
<style scoped lang="less">
  .btn-group {
    text-align: right;
  }
  .scope-tip {
    margin: 10px 0;
  }
  .data-container {
    max-height: 680px;
    overflow-y: auto;
  }
</style>
