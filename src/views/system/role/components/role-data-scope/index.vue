<!--
  * 角色数据范围
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <div>
    <template v-if="loaded">
      <div class="role-query">
        <a-input v-model:value="keyword" allow-clear placeholder="搜索业务名称、说明或当前范围" class="keyword"
          ><template #prefix><SearchOutlined /></template
        ></a-input>
        <EnumSelect v-model:value="filter" :options="options" placeholder="所有数据范围" width="156px" />
        <a-checkbox v-model:checked="onlyChanged">只看变更</a-checkbox>
        <a-button @click="reset">重置</a-button>
      </div>
      <div class="table-btn-block">
        <div v-if="canEdit" class="table-operate-block">
          <EnumSelect v-model:value="target" :options="available" placeholder="批量设置范围" width="155px" />
          <DepartmentTreeSelect
            v-if="target === custom"
            source="options"
            v-model:value="departments"
            :multiple="true"
            width="200px"
            placeholder="选择指定部门"
          />
          <a-select
            v-if="target === warehouseView"
            mode="multiple"
            placeholder="选择仓库（不含下级）"
            option-filter-prop="label"
            style="width: 240px"
            :options="batchOptions"
            v-model:value="warehouses"
          />
          <a-button :disabled="!batchRows.length || target === undefined || saving" @click="batch">应用到 {{ batchRows.length }} 项</a-button>
        </div>
        <div class="table-setting-block">
          <span>匹配 {{ filtered.length }} / {{ dataScopeList.length }} 项</span>
        </div>
      </div>
    </template>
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
    <a-alert
      class="scope-tip"
      type="info"
      show-icon
      message="数据范围说明：可按业务类型配置角色的可见与可改数据范围，支持未设置、仅本人、本部门、本部门及以下、指定部门、指定仓库与全部。选仓时上下级独立，不自动包含下级。"
    />
    <a-alert v-if="loadFailed" class="scope-tip" type="error" show-icon message="角色数据范围加载失败，请刷新后重试" />
    <a-alert
      v-else-if="conflictBlocked"
      class="scope-tip"
      type="warning"
      show-icon
      message="角色数据范围已变更，当前表单已停用，请重新加载后核对再改"
    />
    <a-spin :spinning="loading">
      <div ref="list" class="role-scroll">
        <ScopeSelection
          v-model="selectedDataScopeList"
          :definitions="pageRows"
          :header-query="headerQuery"
          @query-change="page = 1"
          :warehouses="warehouseGrants"
          :changed-types="changedTypes"
          :readonly="!canEdit || !loaded || loadFailed || conflictBlocked || saving"
        />
      </div>
    </a-spin>
    <div v-if="selectRoleId && canRead" class="role-footer">
      <span v-if="canEdit">已变更 {{ changedTypes.size }} 项</span>
      <a-pagination
        v-if="filtered.length"
        v-model:current="page"
        v-model:page-size="size"
        :total="filtered.length"
        :page-size-options="sizes"
        size="small"
        show-size-changer
        show-less-items
        show-quick-jumper
        :show-total="showTableTotal"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import { queryLocal, type HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { message, Modal } from 'ant-design-vue';
  import { computed, inject, onMounted, ref, watch, type Ref } from 'vue';
  import {
    areScopeListsEqual,
    loadWarehouseGrants,
    type WarehouseGrant,
    normalizeScopeList,
    type DataScopeDefinitionVO,
  } from '/@/api/system/permission-model';
  import { roleApi, type ScopeSelection as ScopeSelectionItem } from '/@/api/system/role-api';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { DATA_SCOPE_VIEW_TYPE_ENUM } from '/@/constants/system/role-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure, reportSessionCleanupIncomplete } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import ScopeSelection from './scope-selection.vue';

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
  const hasChanges = computed(() => loaded.value && !areScopeListsEqual(originalDataScopeList.value, selectedDataScopeList.value));

  const warehouseGrants = ref(new Map<number, WarehouseGrant>());
  const warehouseView = DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_WAREHOUSES.value;
  const warehouses = ref<Id[]>([]);
  const custom = DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value;
  const options = [{ value: 'none', desc: '未设置' }, ...Object.values(DATA_SCOPE_VIEW_TYPE_ENUM)];
  const keyword = ref('');
  const filter = ref<number | string>();
  const onlyChanged = ref(false);
  const target = ref<number | string>();
  const departments = ref<Id[]>([]);
  const page = ref(1);
  // 每个指定部门选择器会加载部门树，限制同一页的并发请求量。
  const sizes = PAGE_SIZE_OPTIONS;
  const size = ref(PAGE_SIZE);
  const list = ref<HTMLElement>();

  watch(hasChanges, (value) => emit('dirty', value));
  const selections = computed(() => new Map(selectedDataScopeList.value.map((item) => [item.dataScopeType, item])));
  const changedTypes = computed(() => {
    const original = new Map(originalDataScopeList.value.map((item) => [item.dataScopeType, item]));
    const changed = new Set<number>();
    for (const { dataScopeType } of dataScopeList.value) {
      const before = original.get(dataScopeType);
      const after = selections.value.get(dataScopeType);
      if (!areScopeListsEqual(before ? [before] : [], after ? [after] : [])) changed.add(dataScopeType);
    }
    return changed;
  });
  const headerQuery = ref<HeaderQuery>({});
  const filtered = computed(() => {
    const term = keyword.value.trim().toLowerCase();
    const matches = dataScopeList.value.filter((row) => {
      const value = selections.value.get(row.dataScopeType)?.viewType ?? 'none';
      if (filter.value !== undefined && filter.value !== value) return false;
      if (onlyChanged.value && !changedTypes.value.has(row.dataScopeType)) return false;
      const name = options.find((option) => option.value === value)?.desc;
      return [row.dataScopeTypeName, row.dataScopeTypeDesc, name].join(' ').toLowerCase().includes(term);
    });
    // 表头条件同时约束分页和“应用到全部匹配项”，避免误改被筛掉的业务。
    return queryLocal(matches, headerQuery.value, (row, key) => {
      if (key === 'dataScopeTypeName') return row.dataScopeTypeName;
      if (key === 'dataScopeTypeDesc') return row.dataScopeTypeDesc;
      const value = selections.value.get(row.dataScopeType)?.viewType;
      return row.viewTypeList.find((item) => item.viewType === value)?.viewTypeName ?? '未设置';
    });
  });
  const batchRows = computed(() => filtered.value.filter((row) => !warehouseGrants.value.get(row.dataScopeType)?.locked));
  const batchOptions = computed(() => {
    const lists = batchRows.value.map((row) => warehouseGrants.value.get(row.dataScopeType)?.options ?? []);
    const others = lists.slice(1).map((list) => new Set(list.map(({ value }) => value)));
    return lists[0]?.filter(({ value }) => others.every((ids) => ids.has(value))) ?? [];
  });
  watch(batchOptions, () => {
    warehouses.value = [];
  });
  const available = computed(() =>
    options.filter(({ value }) => value === 'none' || batchRows.value.every((row) => row.viewTypeList.some((item) => item.viewType === value)))
  );
  const pageRows = computed(() => filtered.value.slice((page.value - 1) * size.value, page.value * size.value));
  watch([keyword, filter, onlyChanged, size], () => {
    page.value = 1;
    scrollTop();
  });
  watch(page, scrollTop);
  watch(filtered, (items) => {
    page.value = Math.min(page.value, Math.ceil(items.length / size.value) || 1);
    if (!available.value.some((item) => item.value === target.value)) target.value = undefined;
  });
  function scrollTop() {
    if (list.value) list.value.scrollTop = 0;
  }
  function reset() {
    headerQuery.value = {};
    keyword.value = '';
    filter.value = undefined;
    onlyChanged.value = false;
    page.value = 1;
    scrollTop();
  }

  function discard() {
    selectedDataScopeList.value = normalizeScopeList(originalDataScopeList.value);
    reset();
  }
  async function refresh() {
    if (!hasChanges.value) return getDataScope();
    const request = scopeRequestSeq;
    const snapshot = captureSession(userStore.getToken);
    const decision = await confirmChanges(['数据范围'], canEdit.value);
    if (request !== scopeRequestSeq || saving.value || !isCurrentSession(snapshot, userStore.getToken)) return;
    if (decision === 'discard') return getDataScope();
    if (decision === 'save') return updateDataScope();
  }
  function batch() {
    const value = target.value;
    const choice = available.value.find((entry) => entry.value === value);
    if (!choice || !canEdit.value || !loaded.value || !batchRows.value.length || conflictBlocked.value || saving.value) return;
    if (value === custom && !departments.value.length) return message.warning('请为指定部门范围选择部门');
    const selectedWarehouses = batchOptions.value.filter(({ value }) => warehouses.value.includes(value)).map(({ value }) => value);
    if (value === warehouseView && !selectedWarehouses.length) return message.warning('请为指定仓库范围选择仓库');
    const types = new Set(batchRows.value.map((item) => item.dataScopeType));
    const request = scopeRequestSeq;
    const snapshot = captureSession(userStore.getToken);
    Modal.confirm({
      title: '将 ' + types.size + ' 项业务设为「' + choice.desc + '」？',
      content: '应用到全部可编辑的查询结果，含其他页。保存后生效。',
      okText: '应用更改',
      cancelText: '取消',
      onOk() {
        if (request !== scopeRequestSeq || !canEdit.value || saving.value || !isCurrentSession(snapshot, userStore.getToken)) return;
        const next = selectedDataScopeList.value.filter((item) => !types.has(item.dataScopeType));
        if (typeof value === 'number') {
          types.forEach((dataScopeType) =>
            next.push({
              dataScopeType,
              viewType: value,
              departmentIds: value === custom ? [...departments.value] : [],
              ...(value === warehouseView && { warehouseIds: selectedWarehouses }),
            })
          );
        }
        selectedDataScopeList.value = next;
        target.value = undefined;
        departments.value = [];
      },
    });
  }
  /** 仅保留后端实际配置过的范围项，绝不为未设业务补默认「仅本人」。 */
  function buildScopeSelection(_definitions: DataScopeDefinitionVO[], roleScopes: ScopeSelectionItem[] = []): ScopeSelectionItem[] {
    return normalizeScopeList(roleScopes);
  }

  function resetScopeState() {
    reset();
    warehouseGrants.value.clear();
    warehouses.value = [];
    departments.value = [];
    target.value = undefined;
    originalDataScopeList.value = [];
    selectedDataScopeList.value = [];
    loaded.value = false;
    loadFailed.value = false;
    conflictBlocked.value = false;
  }

  watch([selectRoleId, canEdit, canRead, () => userStore.getToken], () => {
    void getRoleDataScope();
  });
  onMounted(() => {
    void getDataScope();
  });

  async function getRoleDataScope() {
    return getDataScope(!dataScopeList.value.length);
  }

  async function getDataScope(refreshDefinitions = true) {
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
      if (refreshDefinitions) {
        const result = await roleApi.queryScopes();
        if (requestId !== scopeRequestSeq || !isCurrentSession(snapshot, userStore.getToken)) return;
        dataScopeList.value = result.data || [];
      }
      if (!currentRoleId) {
        return;
      }
      const roleResult = await roleApi.queryRoleScope(currentRoleId);
      if (requestId !== scopeRequestSeq || selectRoleId.value !== currentRoleId || !isCurrentSession(snapshot, userStore.getToken)) {
        return;
      }
      const grants = await loadWarehouseGrants(dataScopeList.value, roleResult.data || [], { roleId: currentRoleId }, !canEdit.value);
      if (requestId !== scopeRequestSeq || selectRoleId.value !== currentRoleId || !isCurrentSession(snapshot, userStore.getToken)) return;
      warehouseGrants.value = grants;
      originalDataScopeList.value = buildScopeSelection(dataScopeList.value, roleResult.data || []);
      selectedDataScopeList.value = normalizeScopeList(originalDataScopeList.value);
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
        (item) => (item.viewType === custom && !item.departmentIds.length) || (item.viewType === warehouseView && !item.warehouseIds?.length)
      );
      if (missing) {
        reset();
        keyword.value = dataScopeList.value.find((item) => item.dataScopeType === missing.dataScopeType)?.dataScopeTypeName ?? '';
        message.warning(missing.viewType === custom ? '请为指定部门范围选择部门' : '请为指定仓库范围选择仓库');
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
          summary: '角色数据范围已保存，但部分账号会话清理未完成',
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

  defineExpose({ saving, discard, save: updateDataScope, getDataScope, getRoleDataScope, buildScopeSelection, updateDataScope });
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
