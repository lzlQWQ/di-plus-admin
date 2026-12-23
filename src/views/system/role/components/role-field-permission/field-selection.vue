<!--
  * 字段权限选择控件（角色与个人授权共用）
  *
  * @author lzl
  * @date 2026-12-21
-->
<template>
  <div class="field-selection">
    <template v-if="props.groups.length">
      <div class="field-toolbar">
        <div class="field-toolbar-left">
          <a-input
            v-model:value="keyword"
            allow-clear
            placeholder="搜索模块名或字段名"
            class="field-search-input"
          />
          <div class="field-filter-group" role="group" aria-label="字段状态筛选">
            <button
              v-for="option in filterOptions"
              :key="option.value"
              type="button"
              class="field-filter-btn"
              :class="{ 'is-active': statusFilter === option.value }"
              :data-filter="option.value"
              @click="statusFilter = option.value"
            >
              {{ option.label }}
            </button>
          </div>
        </div>
        <div class="field-toolbar-right">
          <template v-if="!props.readonly">
            <button
              type="button"
              class="field-action-btn"
              data-batch-action="all-edit"
              :disabled="visibleFieldTargets.length === 0"
              @click="applyGlobalEdit"
            >
              全部可改
            </button>
            <button
              type="button"
              class="field-action-btn"
              data-batch-action="all-view"
              :disabled="visibleFieldTargets.length === 0"
              @click="applyGlobalViewOnly"
            >
              全部仅看
            </button>
            <button
              type="button"
              class="field-action-btn"
              data-batch-action="clear-all"
              :disabled="visibleFieldTargets.length === 0"
              @click="applyGlobalClear"
            >
              清空全部
            </button>
          </template>
          <button
            v-if="paginatedGroups.length > 1"
            type="button"
            class="field-action-btn"
            data-batch-action="toggle-collapse-all"
            :disabled="isFiltering"
            @click="toggleCollapseAll"
          >
            {{ allCurrentPageExpanded ? '全部收起' : '全部展开' }}
          </button>
        </div>
      </div>

      <template v-if="paginatedGroups.length">
        <div class="field-group-list">
          <div
            v-for="group in paginatedGroups"
            :key="group.resourceCode"
            class="field-group"
            :class="{ 'is-expanded': !group.collapsed, 'has-changes': group.changedCount > 0 }"
            :data-resource-group="group.resourceCode"
          >
            <div class="field-group-header">
              <button
                type="button"
                class="field-group-toggle"
                :data-group-toggle="group.resourceCode"
                :aria-expanded="!group.collapsed"
                @click="toggleGroupCollapse(group.resourceCode)"
              >
                <span class="field-group-arrow" :class="{ 'is-expanded': !group.collapsed }">▸</span>
                <span class="field-group-title">{{ group.resourceName }}</span>
                <span class="field-group-stats">
                  <span class="field-stat-pill" :class="statTone(group.viewCount, group.totalCount)">
                    查看 {{ group.viewCount }}/{{ group.totalCount }}
                  </span>
                  <span class="field-stat-pill" :class="statTone(group.editCount, group.editableFields.length)">
                    修改 {{ group.editCount }}/{{ group.editableFields.length }}
                  </span>
                </span>
                <a-tag v-if="group.changedCount > 0" color="blue" class="field-group-changed-tag">改动 {{ group.changedCount }}</a-tag>
              </button>
              <div v-if="!props.readonly" class="field-group-actions">
                <a-checkbox
                  :checked="group.allViewChecked"
                  :indeterminate="group.viewIndeterminate"
                  :data-resource="group.resourceCode"
                  data-group-action="view"
                  @change="onGroupViewChange(group, $event)"
                >
                  全选查看
                </a-checkbox>
                <a-checkbox
                  :checked="group.allEditChecked"
                  :indeterminate="group.editIndeterminate"
                  :disabled="group.editableFields.length === 0"
                  :data-resource="group.resourceCode"
                  data-group-action="edit"
                  @change="onGroupEditChange(group, $event)"
                >
                  全选修改
                </a-checkbox>
                <button
                  type="button"
                  class="field-action-btn is-compact"
                  :data-resource="group.resourceCode"
                  data-group-quick="view-only"
                  @click="applyGroupViewOnly(group)"
                >
                  全部仅看
                </button>
                <button
                  type="button"
                  class="field-action-btn is-compact"
                  :data-resource="group.resourceCode"
                  data-group-quick="clear"
                  @click="applyGroupClear(group)"
                >
                  清空
                </button>
              </div>
            </div>
            <div v-if="!group.collapsed" class="field-group-body">
              <RecordTable
                :data-source="group.fields"
                :columns="columns"
                :pagination="false"
                size="small"
                row-key="fieldCode"
                class="field-table"
                bordered
                :local-value="(field, key) => fieldValue(group.resourceCode, field, key)"
              >
                <template #bodyCell="{ column, record: field }">
                  <template v-if="column.dataIndex === 'fieldName'">
                    <div class="field-name-cell">
                      <span class="field-name-text">{{ field.fieldName }}</span>
                      <a-tag v-if="changed.has(group.resourceCode + '\0' + field.fieldCode)" color="blue" class="field-cell-tag">
                        已修改
                      </a-tag>
                      <a-tag v-if="!field.editable" class="field-cell-tag readonly-tag">仅查看</a-tag>
                    </div>
                  </template>
                  <template v-else-if="column.dataIndex === 'canView'">
                    <a-checkbox
                      :checked="getFieldState(group.resourceCode, field.fieldCode).canView"
                      :disabled="props.readonly"
                      :data-resource="group.resourceCode"
                      :data-field="field.fieldCode"
                      data-action="view"
                      @change="onViewChange(group.resourceCode, field.fieldCode, $event)"
                    >
                      查看
                    </a-checkbox>
                  </template>
                  <template v-else-if="column.dataIndex === 'canEdit'">
                    <a-checkbox
                      :checked="getFieldState(group.resourceCode, field.fieldCode).canEdit"
                      :disabled="props.readonly || !field.editable"
                      :data-resource="group.resourceCode"
                      :data-field="field.fieldCode"
                      data-action="edit"
                      @change="onEditChange(group.resourceCode, field.fieldCode, $event)"
                    >
                      修改
                    </a-checkbox>
                  </template>
                </template>
              </RecordTable>
            </div>
          </div>
        </div>
        <div class="field-pagination-bar">
          <span class="field-pagination-summary">共 {{ visibleGroups.length }} 个模块 · {{ visibleFieldTargets.length }} 个字段</span>
          <a-pagination
            v-if="visibleGroups.length > pageSize || pageNum > 1"
            v-model:current="pageNum"
            v-model:page-size="pageSize"
            :total="visibleGroups.length"
            :page-size-options="PAGE_SIZE_OPTIONS"
            show-size-changer
            size="small"
            @change="handlePageChange"
          />
        </div>
      </template>
      <a-empty v-else description="暂无匹配的字段" />
    </template>
    <a-empty v-else description="暂无可配置的字段权限" />
  </div>
</template>
<script setup lang="ts">
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { computed, ref, watch } from 'vue';
  import type { FieldActionState, FieldPermissionCatalogGroup, FieldPermissionCatalogItem } from '/@/api/system/permission-model';
  import type { FieldPermission } from '/@/types/user';

  defineOptions({ name: 'FieldSelection' });

  type StatusFilter = 'all' | 'changed' | 'unauthorized' | 'viewOnly';

  interface VisibleFieldGroup {
    resourceCode: string;
    resourceName: string;
    fields: FieldPermissionCatalogItem[];
    editableFields: FieldPermissionCatalogItem[];
    totalCount: number;
    viewCount: number;
    editCount: number;
    changedCount: number;
    allViewChecked: boolean;
    viewIndeterminate: boolean;
    allEditChecked: boolean;
    editIndeterminate: boolean;
    collapsed: boolean;
  }

  const filterOptions: { value: StatusFilter; label: string }[] = [
    { value: 'all', label: '全部' },
    { value: 'changed', label: '已修改' },
    { value: 'unauthorized', label: '未授权' },
    { value: 'viewOnly', label: '仅查看' },
  ];

  const props = withDefaults(
    defineProps<{
      groups?: FieldPermissionCatalogGroup[];
      modelValue?: FieldPermission[];
      changedFields?: { resourceCode: string; fieldCode: string }[];
      readonly?: boolean;
      defaultPageSize?: number;
    }>(),
    {
      groups: () => [],
      modelValue: () => [],
      readonly: false,
      defaultPageSize: () => PAGE_SIZE,
    }
  );

  const changed = computed(() => new Set(props.changedFields?.map((item) => item.resourceCode + '\0' + item.fieldCode)));
  const emit = defineEmits<{
    'update:modelValue': [value: FieldPermission[]];
  }>();

  const columns = [
    { title: '字段名称', dataIndex: 'fieldName' },
    { title: '查看权限', dataIndex: 'canView', width: 140 },
    { title: '修改权限', dataIndex: 'canEdit', width: 140 },
  ];

  const keyword = ref('');
  const statusFilter = ref<StatusFilter>('all');
  // 默认全部折叠：仅记录用户主动展开的模块编码
  const expandedGroups = ref<Set<string>>(new Set());
  const pageNum = ref(1);
  const pageSize = ref(props.defaultPageSize > 0 ? props.defaultPageSize : PAGE_SIZE);

  function fieldValue(resourceCode: string, field: FieldPermissionCatalogItem, key: string) {
    const state = getFieldState(resourceCode, field.fieldCode);
    if (key === 'canView') return state.canView;
    if (key === 'canEdit') return state.canEdit;
    return field.fieldName;
  }

  const localValue = ref<FieldPermission[]>(props.modelValue);

  watch(
    () => props.modelValue,
    (val) => {
      localValue.value = val;
    }
  );

  watch(
    () => props.groups,
    (groups) => {
      const validCodes = new Set(groups.map((group) => group.resourceCode));
      if (expandedGroups.value.size > 0) {
        const retained = new Set<string>();
        for (const code of expandedGroups.value) {
          if (validCodes.has(code)) retained.add(code);
        }
        expandedGroups.value = retained;
      }
    }
  );

  const fieldDefinitionMap = computed(() => {
    const map = new Map<string, FieldPermissionCatalogItem>();
    for (const group of props.groups) {
      for (const field of group.fields) {
        map.set(`${group.resourceCode}\0${field.fieldCode}`, field);
      }
    }
    return map;
  });

  const fieldStateMap = computed(() => {
    const map = new Map<string, FieldActionState>();
    for (const item of localValue.value) {
      const canEdit = Boolean(item.canEdit);
      const canView = Boolean(item.canView) || canEdit;
      map.set(`${item.resourceCode}\0${item.fieldCode}`, { canView, canEdit });
    }
    return map;
  });

  function getFieldState(resourceCode: string, fieldCode: string): FieldActionState {
    return fieldStateMap.value.get(`${resourceCode}\0${fieldCode}`) ?? { canView: false, canEdit: false };
  }

  function statTone(granted: number, total: number): string {
    if (total === 0 || granted === 0) return 'is-none';
    if (granted === total) return 'is-full';
    return 'is-partial';
  }

  const trimmedKeyword = computed(() => keyword.value.trim().toLowerCase());
  const isFiltering = computed(() => trimmedKeyword.value.length > 0 || statusFilter.value !== 'all');

  watch([trimmedKeyword, statusFilter], () => {
    pageNum.value = 1;
  });

  function matchesStatus(resourceCode: string, fieldCode: string): boolean {
    if (statusFilter.value === 'all') return true;
    const key = `${resourceCode}\0${fieldCode}`;
    if (statusFilter.value === 'changed') return changed.value.has(key);
    const state = getFieldState(resourceCode, fieldCode);
    if (statusFilter.value === 'unauthorized') return !state.canView && !state.canEdit;
    return state.canView && !state.canEdit;
  }

  const visibleGroups = computed<VisibleFieldGroup[]>(() => {
    const kw = trimmedKeyword.value;
    const result: VisibleFieldGroup[] = [];
    for (const group of props.groups) {
      const groupMatched = kw.length > 0 && group.resourceName.toLowerCase().includes(kw);
      const fields = group.fields.filter((field) => {
        if (kw.length > 0 && !groupMatched) {
          const hitName = field.fieldName.toLowerCase().includes(kw);
          const hitCode = field.fieldCode.toLowerCase().includes(kw);
          if (!hitName && !hitCode) return false;
        }
        return matchesStatus(group.resourceCode, field.fieldCode);
      });
      if (fields.length === 0) continue;

      const editableFields = fields.filter((field) => field.editable);
      let viewCount = 0;
      let editCount = 0;
      let changedCount = 0;
      for (const field of fields) {
        const state = getFieldState(group.resourceCode, field.fieldCode);
        if (state.canView) viewCount += 1;
        if (field.editable && state.canEdit) editCount += 1;
        if (changed.value.has(`${group.resourceCode}\0${field.fieldCode}`)) changedCount += 1;
      }

      const totalCount = fields.length;
      const editableCount = editableFields.length;
      result.push({
        resourceCode: group.resourceCode,
        resourceName: group.resourceName,
        fields,
        editableFields,
        totalCount,
        viewCount,
        editCount,
        changedCount,
        allViewChecked: totalCount > 0 && viewCount === totalCount,
        viewIndeterminate: viewCount > 0 && viewCount < totalCount,
        allEditChecked: editableCount > 0 && editCount === editableCount,
        editIndeterminate: editCount > 0 && editCount < editableCount,
        collapsed: !isFiltering.value && !expandedGroups.value.has(group.resourceCode),
      });
    }
    return result;
  });

  watch(
    () => [visibleGroups.value.length, pageSize.value] as const,
    ([total, size]) => {
      const maxPage = Math.max(1, Math.ceil(total / Math.max(1, size)));
      if (pageNum.value > maxPage) {
        pageNum.value = maxPage;
      }
    }
  );

  const paginatedGroups = computed<VisibleFieldGroup[]>(() => {
    const start = (pageNum.value - 1) * pageSize.value;
    return visibleGroups.value.slice(start, start + pageSize.value);
  });

  const visibleFieldTargets = computed(() =>
    visibleGroups.value.flatMap((group) =>
      group.fields.map((field) => ({ resourceCode: group.resourceCode, field }))
    )
  );

  const allCurrentPageExpanded = computed(
    () =>
      paginatedGroups.value.length > 0 &&
      paginatedGroups.value.every((group) => expandedGroups.value.has(group.resourceCode))
  );

  function handlePageChange(nextPage: number, nextPageSize?: number) {
    pageNum.value = nextPage;
    if (nextPageSize && nextPageSize !== pageSize.value) {
      pageSize.value = nextPageSize;
      pageNum.value = 1;
    }
  }

  function toggleGroupCollapse(resourceCode: string) {
    if (isFiltering.value) return;
    const next = new Set(expandedGroups.value);
    if (next.has(resourceCode)) {
      next.delete(resourceCode);
    } else {
      next.add(resourceCode);
    }
    expandedGroups.value = next;
  }

  function toggleCollapseAll() {
    if (isFiltering.value) return;
    const next = new Set(expandedGroups.value);
    if (allCurrentPageExpanded.value) {
      for (const group of paginatedGroups.value) {
        next.delete(group.resourceCode);
      }
    } else {
      for (const group of paginatedGroups.value) {
        next.add(group.resourceCode);
      }
    }
    expandedGroups.value = next;
  }

  function resolveChecked(event: unknown, fallback: boolean): boolean {
    if (typeof event === 'boolean') return event;
    const target = (event as { target?: { checked?: boolean } } | null | undefined)?.target;
    if (typeof target?.checked === 'boolean') return target.checked;
    return !fallback;
  }

  function onViewChange(resourceCode: string, fieldCode: string, event: unknown) {
    const current = getFieldState(resourceCode, fieldCode);
    const checked = resolveChecked(event, current.canView);
    changeField(resourceCode, fieldCode, checked, checked ? current.canEdit : false);
  }

  function onEditChange(resourceCode: string, fieldCode: string, event: unknown) {
    const current = getFieldState(resourceCode, fieldCode);
    const checked = resolveChecked(event, current.canEdit);
    changeField(resourceCode, fieldCode, checked ? true : current.canView, checked);
  }

  /**
   * 批量更新目标字段并合并为单次 update:modelValue 派发。
   */
  function applyBatchUpdate(
    targets: { resourceCode: string; field: FieldPermissionCatalogItem }[],
    updater: (prev: FieldActionState, field: FieldPermissionCatalogItem) => FieldActionState
  ) {
    if (props.readonly || targets.length === 0) return;

    const nextMap = new Map<string, FieldPermission>();
    for (const item of localValue.value) {
      const canEdit = Boolean(item.canEdit);
      const canView = Boolean(item.canView) || canEdit;
      if (canView) {
        nextMap.set(`${item.resourceCode}\0${item.fieldCode}`, {
          resourceCode: item.resourceCode,
          fieldCode: item.fieldCode,
          canView,
          canEdit,
        });
      }
    }

    for (const { resourceCode, field } of targets) {
      const key = `${resourceCode}\0${field.fieldCode}`;
      const prev = nextMap.get(key) ?? { canView: false, canEdit: false };
      const rawNext = updater({ canView: prev.canView, canEdit: prev.canEdit }, field);
      let nextEdit = field.editable ? Boolean(rawNext.canEdit) : false;
      let nextView = Boolean(rawNext.canView);
      if (nextEdit) {
        nextView = true;
      }
      if (!nextView) {
        nextEdit = false;
      }
      if (nextView) {
        nextMap.set(key, {
          resourceCode,
          fieldCode: field.fieldCode,
          canView: true,
          canEdit: nextEdit,
        });
      } else {
        nextMap.delete(key);
      }
    }

    const nextList = [...nextMap.values()];
    localValue.value = nextList;
    emit('update:modelValue', nextList);
  }

  function onGroupViewChange(group: VisibleFieldGroup, event: unknown) {
    const checked = resolveChecked(event, group.allViewChecked);
    const targets = group.fields.map((field) => ({ resourceCode: group.resourceCode, field }));
    applyBatchUpdate(targets, (prev) => ({
      canView: checked,
      canEdit: checked ? prev.canEdit : false,
    }));
  }

  function onGroupEditChange(group: VisibleFieldGroup, event: unknown) {
    if (group.editableFields.length === 0) return;
    const checked = resolveChecked(event, group.allEditChecked);
    const targets = group.editableFields.map((field) => ({ resourceCode: group.resourceCode, field }));
    applyBatchUpdate(targets, (prev) => ({
      canView: checked ? true : prev.canView,
      canEdit: checked,
    }));
  }

  function applyGroupViewOnly(group: VisibleFieldGroup) {
    const targets = group.fields.map((field) => ({ resourceCode: group.resourceCode, field }));
    applyBatchUpdate(targets, () => ({ canView: true, canEdit: false }));
  }

  function applyGroupClear(group: VisibleFieldGroup) {
    const targets = group.fields.map((field) => ({ resourceCode: group.resourceCode, field }));
    applyBatchUpdate(targets, () => ({ canView: false, canEdit: false }));
  }

  function applyGlobalEdit() {
    applyBatchUpdate(visibleFieldTargets.value, (_prev, field) => ({
      canView: true,
      canEdit: field.editable,
    }));
  }

  function applyGlobalViewOnly() {
    applyBatchUpdate(visibleFieldTargets.value, () => ({ canView: true, canEdit: false }));
  }

  function applyGlobalClear() {
    applyBatchUpdate(visibleFieldTargets.value, () => ({ canView: false, canEdit: false }));
  }

  /**
   * 仅修改目标字段权限：勾修改同时勾查看，撤查看同时撤修改，业务只读字段禁止授予修改。
   */
  function changeField(resourceCode: string, fieldCode: string, canView: boolean, canEdit: boolean): void {
    if (props.readonly) return;
    const definition = fieldDefinitionMap.value.get(`${resourceCode}\0${fieldCode}`);
    if (!definition) return;

    const prev = getFieldState(resourceCode, fieldCode);
    let nextView = Boolean(canView);
    let nextEdit = Boolean(canEdit);

    if (!definition.editable) {
      // 业务只读字段禁止授予修改；若仅尝试勾修改而不改查看，保持原查看状态
      if (nextEdit && !prev.canView && !canView) {
        return;
      }
      nextEdit = false;
    }

    if (prev.canView && !nextView) {
      // 取消查看同时取消修改
      nextView = false;
      nextEdit = false;
    } else if (nextEdit) {
      // 勾选修改同时勾选查看
      nextView = true;
    }

    const others = localValue.value.filter((item) => !(item.resourceCode === resourceCode && item.fieldCode === fieldCode));
    const nextList = nextView || nextEdit ? [...others, { resourceCode, fieldCode, canView: nextView, canEdit: nextEdit }] : others;
    localValue.value = nextList;
    emit('update:modelValue', nextList);
  }

  defineExpose({ changeField });
</script>
<style scoped lang="less">
  .field-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    padding: 10px 12px;
    margin-bottom: 12px;
    background: var(--di-muted);
    border: 1px solid var(--di-line);
    border-radius: 8px;
  }
  .field-toolbar-left,
  .field-toolbar-right {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .field-search-input {
    width: 220px;
  }
  .field-filter-group {
    display: inline-flex;
    border: 1px solid var(--di-border);
    border-radius: 6px;
    overflow: hidden;
    background: var(--di-surface);
  }
  .field-filter-btn {
    border: 0;
    border-right: 1px solid var(--di-border);
    background: var(--di-surface);
    color: var(--di-text);
    padding: 4px 10px;
    font-size: 13px;
    line-height: 20px;
    cursor: pointer;
    transition: all 0.2s;
    &:last-child {
      border-right: 0;
    }
    &:hover {
      color: var(--di-link);
    }
    &.is-active {
      background: var(--di-selected);
      color: var(--di-link);
      font-weight: 500;
    }
  }
  .field-action-btn {
    border: 1px solid var(--di-border);
    border-radius: 6px;
    background: var(--di-surface);
    color: var(--di-text);
    padding: 3px 10px;
    font-size: 12px;
    line-height: 20px;
    cursor: pointer;
    transition: all 0.2s;
    &.is-compact {
      padding: 1px 8px;
    }
    &:hover:not(:disabled) {
      border-color: var(--di-link);
      color: var(--di-link);
    }
    &:disabled {
      cursor: not-allowed;
      color: var(--di-subtle);
      background: rgba(0, 0, 0, 0.04);
    }
  }
  .field-group-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .field-group {
    border: 1px solid var(--di-line);
    border-radius: 8px;
    background: var(--di-surface);
    overflow: hidden;
    transition: border-color 0.2s, box-shadow 0.2s;
    &:hover {
      border-color: var(--di-border);
    }
    &.is-expanded {
      border-color: var(--di-border);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
    }
    &.has-changes {
      border-color: var(--di-link);
    }
  }
  .field-group-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    padding: 9px 12px;
    background: var(--di-muted);
    .field-group.is-expanded & {
      border-bottom: 1px solid var(--di-line);
    }
  }
  .field-group-toggle {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    flex: 1;
    min-width: 200px;
    border: 0;
    background: transparent;
    padding: 0;
    cursor: pointer;
    color: var(--di-text);
    text-align: left;
  }
  .field-group-arrow {
    display: inline-block;
    font-size: 12px;
    color: var(--di-subtle);
    width: 14px;
    text-align: center;
    transition: transform 0.2s;
    &.is-expanded {
      transform: rotate(90deg);
      color: var(--di-link);
    }
  }
  .field-group-title {
    font-weight: 600;
    font-size: 14px;
  }
  .field-group-stats {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--di-secondary);
  }
  .field-stat-pill {
    display: inline-block;
    padding: 1px 7px;
    border-radius: 10px;
    font-size: 12px;
    line-height: 18px;
    &.is-full {
      background: rgba(82, 196, 26, 0.12);
      color: #52c41a;
      border: 1px solid rgba(82, 196, 26, 0.35);
    }
    &.is-partial {
      background: var(--di-selected);
      color: var(--di-link);
      border: 1px solid var(--di-border);
    }
    &.is-none {
      background: var(--di-surface);
      color: var(--di-subtle);
      border: 1px solid var(--di-line);
    }
  }
  .field-group-changed-tag {
    margin-inline-end: 0;
  }
  .field-group-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .field-group-body {
    max-height: 440px;
    overflow-y: auto;
  }
  .field-table {
    :deep(.ant-table) {
      border-radius: 0;
    }
    :deep(.ant-table-thead > tr > th) {
      position: sticky;
      top: 0;
      z-index: 1;
      font-weight: 500;
    }
    :deep(.ant-table-tbody > tr:last-child > td) {
      border-bottom: 0;
    }
  }
  .field-name-cell {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }
  .field-name-text {
    color: var(--di-text);
  }
  .field-cell-tag {
    margin-inline-end: 0;
  }
  .readonly-tag {
    color: var(--di-secondary);
  }
  .field-pagination-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    margin-top: 12px;
    padding-top: 4px;
  }
  .field-pagination-summary {
    font-size: 12px;
    color: var(--di-secondary);
  }
</style>
