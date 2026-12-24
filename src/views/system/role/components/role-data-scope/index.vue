<!--
  * 角色数据范围
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <div>
    <div v-if="selectRoleId && canRead" class="table-btn-block">
      <div class="table-operate-block">
        <a-button :loading="loading" :disabled="saving" @click="refresh">刷新</a-button>
        <template v-if="canEdit">
          <a-button v-if="hasChanges" :disabled="saving" @click="discard">放弃更改</a-button>
          <a-button
            v-privilege="'system:role:dataScope:update'"
            type="primary"
            :loading="saving"
            :disabled="loading || !loaded || loadFailed || conflictBlocked || !hasChanges"
            @click="updateDataScope"
            >保存</a-button
          >
        </template>
      </div>
    </div>
    <a-alert v-if="loaded" class="scope-tip" type="info" message="本部门和指定部门分别授权。未设置表示本角色不授予范围，批量设置作用于全部匹配项。" />
    <a-alert v-if="loadFailed" class="scope-tip" type="error" show-icon message="角色数据范围加载失败，请刷新后重试" />
    <a-alert v-else-if="conflictBlocked" class="scope-tip" type="warning" show-icon message="授权版本或保存结果有待核对。请刷新后再修改。" />
    <a-spin :spinning="loading">
      <ScopeEditor
        v-if="loaded"
        ref="editor"
        v-model="selectedDataScopeList"
        :definitions="dataScopeList"
        :original="originalDataScopeList"
        :readonly="!canEdit || loadFailed || conflictBlocked || saving"
      />
    </a-spin>
  </div>
</template>
<script setup lang="ts">
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import { message } from 'ant-design-vue';
  import { computed, inject, onMounted, ref, watch, type Ref } from 'vue';
  import { areScopeListsEqual, buildDirectPermissionChanges, normalizeScopeList, type DataScopeDefinitionVO } from '/@/api/system/permission-model';
  import { roleApi, type ScopeSelection as ScopeSelectionItem } from '/@/api/system/role-api';
  import { DATA_SCOPE_VIEW_TYPE_ENUM } from '/@/constants/system/role-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure, reportSessionCleanupIncomplete } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import ScopeEditor from './scope-editor.vue';
  const editor = ref<InstanceType<typeof ScopeEditor>>();

  const emit = defineEmits<{ dirty: [value: boolean] }>();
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

  const canRead = computed(() => userStore.hasPermission('system:role:query') || userStore.hasPermission('system:role:dataScope:update'));
  const canEdit = computed(() => userStore.hasPermission('system:role:dataScope:update'));
  const differences = computed(() => {
    const empty = { menuIdList: [], fieldPermissions: [] };
    return loaded.value
      ? buildDirectPermissionChanges(
          [],
          { ...empty, dataScopeItemList: originalDataScopeList.value },
          { ...empty, dataScopeItemList: selectedDataScopeList.value }
        )
      : [];
  });
  const hasChanges = computed(() => loaded.value && !areScopeListsEqual(originalDataScopeList.value, selectedDataScopeList.value));

  watch(hasChanges, (value) => emit('dirty', value));
  function discard() {
    selectedDataScopeList.value = normalizeScopeList(originalDataScopeList.value);
    editor.value?.focusScope();
  }
  async function refresh() {
    if (!hasChanges.value) return getDataScope();
    const request = scopeRequestSeq;
    const snapshot = captureSession(userStore.getToken);
    const decision = await confirmChanges(['数据范围'], canEdit.value && !conflictBlocked.value);
    if (request !== scopeRequestSeq || saving.value || !isCurrentSession(snapshot, userStore.getToken)) return;
    if (decision === 'discard') return getDataScope();
    if (decision === 'save') return updateDataScope();
  }
  /** 仅保留后端实际配置过的范围项，绝不为未设业务补默认「仅本人」。 */
  function buildScopeSelection(_definitions: DataScopeDefinitionVO[], roleScopes: ScopeSelectionItem[] = []): ScopeSelectionItem[] {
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
      if (requestId !== scopeRequestSeq || selectRoleId.value !== currentRoleId || !isCurrentSession(snapshot, userStore.getToken)) {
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
      if (requestId !== scopeRequestSeq || selectRoleId.value !== currentRoleId || !isCurrentSession(snapshot, userStore.getToken)) {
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
    if (saving.value || loading.value || !loaded.value || loadFailed.value || conflictBlocked.value || !selectRoleId.value || !canEdit.value) {
      return;
    }
    const roleId = selectRoleId.value;
    const request = scopeRequestSeq;
    const snapshot = captureSession(userStore.getToken);
    saving.value = true;
    try {
      const missing = selectedDataScopeList.value.find(
        (item) => item.viewType === DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value && !item.departmentIds.length
      );
      if (missing) {
        editor.value?.focusScope(dataScopeList.value.find((item) => item.dataScopeType === missing.dataScopeType)?.dataScopeTypeName);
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
      if (request !== scopeRequestSeq || !isCurrentSession(snapshot, userStore.getToken) || selectRoleId.value !== roleId) return;
      await roleApi.updateScope(data);
      if (request !== scopeRequestSeq || !isCurrentSession(snapshot, userStore.getToken) || selectRoleId.value !== roleId) return;
      message.success('保存成功');
      await getRoleDataScope();
      return true;
    } catch (error) {
      if (request !== scopeRequestSeq || !isCurrentSession(snapshot, userStore.getToken) || selectRoleId.value !== roleId) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30038) {
        conflictBlocked.value = true;
        message.warning('角色数据范围已变更，正在重新加载最新配置，请核对后再修改');
        await getRoleDataScope();
      } else if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: '角色数据范围已保存，但部分账号权限缓存刷新未完成',
          mode: 'saved',
        });
        await getRoleDataScope();
      } else if (failure.code === 30002 || failure.code === 30005) {
        resetScopeState();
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

  defineExpose({
    conflictBlocked,
    differences,
    dataScopeList,
    saving,
    discard,
    save: updateDataScope,
    getDataScope,
    getRoleDataScope,
    buildScopeSelection,
    updateDataScope,
  });
</script>
<style scoped lang="less">
  @import '../role-tree/index.less';
  .scope-tip {
    margin: 10px 0;
  }
  .table-operate-block {
    column-gap: 10px;
  }
</style>
