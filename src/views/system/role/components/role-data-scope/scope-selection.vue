<!--
  * 数据范围选择与只读展示组件（角色与个人授权共用）
  *
  * @author lzl
  * @date 2026-12-21
-->
<template>
  <div class="scope-selection">
    <RecordTable
      v-if="props.definitions.length || props.headerQuery"
      :data-source="props.definitions"
      :columns="columns"
      :query="props.headerQuery"
      :local-value="scopeValue"
      @query-change="emit('query-change')"
      row-key="dataScopeType"
      :pagination="false"
      size="small"
      bordered
    >
      <template #bodyCell="{ column, record: item }">
        <template v-if="column.dataIndex === 'dataScopeTypeName'"
          >{{ item.dataScopeTypeName }}
          <a-tag v-if="props.changedTypes?.has(item.dataScopeType)" color="blue">已变更</a-tag>
        </template>
        <template v-else-if="column.dataIndex === 'viewType'">
          <template v-if="warehouses?.has(item.dataScopeType) && (props.readonly || warehouses.get(item.dataScopeType)?.locked)">
            <a-tag v-if="getSelectedViewType(item.dataScopeType) === DATA_SCOPE_VIEW_TYPE_ENUM.ALL.value">全部</a-tag>
            <template v-else-if="getSelectedViewType(item.dataScopeType) === warehouseView">
              <a-tag v-for="choice in selectedWarehouses(item.dataScopeType)" :key="choice.value">{{ choice.label }}</a-tag>
              <span v-if="!selectedWarehouses(item.dataScopeType).length">—</span>
            </template>
            <span v-else>{{ props.effectiveMode ? '无访问范围' : '未设置' }}</span>
            <div v-if="!props.effectiveMode && warehouses.get(item.dataScopeType)?.locked" class="scope-desc-text">超出可授范围，仅可查看</div>
          </template>
          <template v-else-if="props.effectiveMode">
            <div v-if="getEffectiveEntries(item.dataScopeType).length" class="effective-scope-group">
              <div
                v-for="(entry, entryIndex) in getEffectiveEntries(item.dataScopeType)"
                :key="`${item.dataScopeType}-${entry.viewType}-${entryIndex}`"
                class="effective-scope-item"
              >
                <a-tag color="blue">{{ getViewTypeName(item, entry.viewType) }}</a-tag>
                <DepartmentTreeSelect
                  v-if="entry.viewType === DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value"
                  source="options"
                  :value="entry.departmentIds"
                  :multiple="true"
                  :disabled="true"
                  placeholder="授权部门"
                  class="scope-dept-select"
                />
              </div>
            </div>
            <a-tag v-else>无访问范围</a-tag>
          </template>
          <template v-else>
            <a-radio-group
              :value="getSelectedViewType(item.dataScopeType)"
              :disabled="props.readonly"
              @update:value="handleViewTypeChange(item.dataScopeType, $event)"
            >
              <a-radio class="radio-style" :value="undefined">未设置</a-radio>
              <a-radio
                v-for="scope in item.viewTypeList"
                :key="`${item.dataScopeType}-${scope.viewType}`"
                class="radio-style"
                :value="scope.viewType"
              >
                {{ scope.viewTypeName }}
              </a-radio>
            </a-radio-group>
            <template v-if="getSelectedViewType(item.dataScopeType) === warehouseView">
              <a-select
                mode="multiple"
                style="width: 100%"
                placeholder="选择仓库（不含下级）"
                option-filter-prop="label"
                :options="warehouses?.get(item.dataScopeType)?.options"
                :value="selectedWarehouses(item.dataScopeType).map((choice) => choice.value)"
                @update:value="changeWarehouses(item.dataScopeType, $event)"
              />
              <a-tag
                v-for="(id, index) in invalidWarehouses(item.dataScopeType)"
                :key="id"
                closable
                color="warning"
                @close.prevent="removeInvalid(item.dataScopeType, id)"
                >已失效仓库 {{ index + 1 }}</a-tag
              >
            </template>
            <DepartmentTreeSelect
              v-if="getSelectedViewType(item.dataScopeType) === DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value"
              source="options"
              :value="getSelectedDepartmentIds(item.dataScopeType)"
              :multiple="true"
              :disabled="props.readonly"
              placeholder="请选择允许查看的部门"
              class="scope-dept-select"
              @update:value="handleDepartmentChange(item.dataScopeType, $event)"
            />
          </template>
        </template>
        <template v-else-if="column.dataIndex === 'dataScopeTypeDesc'">
          <p class="scope-desc-text">{{ item.dataScopeTypeDesc }}</p>
        </template>
      </template>
    </RecordTable>
    <a-empty v-else description="暂无可配置的数据范围" />
  </div>
</template>
<script setup lang="ts">
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { computed, ref, watch } from 'vue';
  import type { DataScopeDefinitionVO, WarehouseGrant } from '/@/api/system/permission-model';
  import type { ScopeSelection } from '/@/api/system/role-api';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import { DATA_SCOPE_VIEW_TYPE_ENUM } from '/@/constants/system/role-const';
  import type { Id } from '/@/types/id';

  defineOptions({ name: 'ScopeSelection' });

  const props = withDefaults(
    defineProps<{
      headerQuery?: HeaderQuery;
      warehouses?: Map<number, WarehouseGrant>;
      definitions?: DataScopeDefinitionVO[];
      modelValue?: ScopeSelection[];
      readonly?: boolean;
      effectiveMode?: boolean;
      changedTypes?: Set<number>;
    }>(),
    {
      definitions: () => [],
      modelValue: () => [],
      readonly: false,
      effectiveMode: false,
    }
  );

  const emit = defineEmits<{
    'query-change': [];
    'update:modelValue': [value: ScopeSelection[]];
  }>();

  const columns = computed(() => [
    { title: '业务单据', dataIndex: 'dataScopeTypeName', width: 166 },
    { title: props.effectiveMode ? '有效数据范围' : '数据范围', dataIndex: 'viewType', width: 290 },
    { title: '说明', dataIndex: 'dataScopeTypeDesc', width: 235 },
  ]);

  function scopeValue(row: DataScopeDefinitionVO, key: string) {
    if (key === 'dataScopeTypeName') return row.dataScopeTypeName;
    if (key === 'dataScopeTypeDesc') return row.dataScopeTypeDesc;
    return (
      getEffectiveEntries(row.dataScopeType)
        .map((entry) => getViewTypeName(row, entry.viewType))
        .join('、') || (props.effectiveMode ? '无访问范围' : '未设置')
    );
  }

  const localValue = ref<ScopeSelection[]>(props.modelValue);

  watch(
    () => props.modelValue,
    (val) => {
      localValue.value = val;
    }
  );

  function getSelectedItem(dataScopeType: number): ScopeSelection | undefined {
    return localValue.value.find((entry) => entry.dataScopeType === dataScopeType);
  }

  function getSelectedViewType(dataScopeType: number): number | undefined {
    return getSelectedItem(dataScopeType)?.viewType;
  }

  function getSelectedDepartmentIds(dataScopeType: number): Id[] {
    return getSelectedItem(dataScopeType)?.departmentIds || [];
  }

  function getEffectiveEntries(dataScopeType: number): ScopeSelection[] {
    return localValue.value.filter((entry) => entry.dataScopeType === dataScopeType && entry.viewType !== undefined && entry.viewType !== null);
  }

  function getViewTypeName(definition: DataScopeDefinitionVO, viewType?: number): string {
    const matched = definition.viewTypeList?.find((option) => option.viewType === viewType);
    if (matched) return matched.viewTypeName;
    const enumEntry = Object.values(DATA_SCOPE_VIEW_TYPE_ENUM).find((item) => item.value === viewType);
    return enumEntry?.desc ?? String(viewType ?? '');
  }

  function updateValue(next: ScopeSelection[]) {
    localValue.value = next;
    emit('update:modelValue', next);
  }

  const warehouseView = DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_WAREHOUSES.value;
  function selectedWarehouses(type: number) {
    const selected = new Set(getSelectedItem(type)?.warehouseIds);
    return (props.warehouses?.get(type)?.options ?? []).filter(({ value }) => selected.has(value));
  }

  function invalidWarehouses(type: number) {
    const selected = getSelectedItem(type)?.warehouseIds;
    return props.warehouses?.get(type)?.invalidIds.filter((id) => selected?.includes(id)) ?? [];
  }

  function changeWarehouses(type: number, ids: Id[], removed?: Id) {
    const grant = props.warehouses?.get(type);
    const current = getSelectedItem(type);
    if (!grant || grant.locked || props.readonly || props.effectiveMode || current?.viewType !== warehouseView) return;
    const choices = new Set(grant.options.map(({ value }) => value));
    // 保留没有可见标签的原授权；已失效的授权只能显式撤销。
    const retained = current.warehouseIds?.filter((id) => !choices.has(id) && id !== removed) ?? [];
    const warehouseIds = [...new Set([...retained, ...ids.filter((id) => choices.has(id))])];
    const others = localValue.value.filter((entry) => entry.dataScopeType !== type);
    updateValue(removed && !warehouseIds.length ? others : [...others, { ...current, warehouseIds }]);
  }

  function removeInvalid(type: number, id: Id) {
    changeWarehouses(
      type,
      selectedWarehouses(type).map((choice) => choice.value),
      id
    );
  }

  function handleViewTypeChange(dataScopeType: number, viewType: number | undefined) {
    if (props.readonly || props.effectiveMode || props.warehouses?.get(dataScopeType)?.locked) return;
    const existing = getSelectedItem(dataScopeType);
    const others = localValue.value.filter((entry) => entry.dataScopeType !== dataScopeType);
    if (viewType === undefined || viewType === null) {
      updateValue(others);
      return;
    }
    const isCustom = viewType === DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value;
    const nextItem: ScopeSelection = {
      dataScopeType,
      viewType,
      departmentIds: isCustom ? [...(existing?.departmentIds || [])] : [],
      ...(viewType === warehouseView && { warehouseIds: [...(existing?.warehouseIds ?? [])] }),
    };
    updateValue([...others, nextItem]);
  }

  function handleDepartmentChange(dataScopeType: number, value: Id | Id[] | undefined) {
    if (props.readonly || props.effectiveMode) return;
    const departmentIds = Array.isArray(value) ? [...new Set(value)] : value ? [value] : [];
    const existing = getSelectedItem(dataScopeType);
    const others = localValue.value.filter((entry) => entry.dataScopeType !== dataScopeType);
    const nextItem: ScopeSelection = {
      dataScopeType,
      viewType: existing?.viewType ?? DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value,
      departmentIds,
    };
    updateValue([...others, nextItem]);
  }
</script>
<style scoped lang="less">
  .radio-style {
    display: block;
    line-height: 30px;
  }
  .scope-dept-select {
    margin-top: 8px;
  }
  .scope-desc-text {
    margin: 0;
    color: var(--di-secondary);
    line-height: 24px;
  }
  .effective-scope-group {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .effective-scope-item {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
  }
</style>
