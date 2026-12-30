<!--
  * 字段权限选择控件（角色与个人授权共用）
  *
  * @author lzl
  * @date 2026-12-21
-->
<template>
  <div class="field-selection">
    <template v-if="props.groups.length">
      <div class="permission-tools">
        <slot name="notice" />
        <div v-if="hasRelated && !singleResource" class="field-category" style="margin-bottom: 10px">
          <a-radio-group v-model:value="related" button-style="solid">
            <a-radio-button :value="false">业务字段</a-radio-button>
            <a-radio-button :value="true">本人关联只读</a-radio-button>
          </a-radio-group>
          <span v-if="related">任一勾选的人员字段包含本人时，可额外查看该记录。仍需查询权和字段权，不能据此修改、审核或删除。</span>
        </div>
        <div class="field-toolbar">
          <div class="field-toolbar-left">
            <a-input v-model:value="keyword" allow-clear :placeholder="singleResource ? '搜索字段名称或编码' : '搜索模块、字段或编码'" class="field-search-input">
              <template #prefix><SearchOutlined /></template>
            </a-input>
            <a-select
              v-if="!singleResource"
              v-model:value="modules"
              mode="multiple"
              show-search
              allow-clear
              :max-tag-count="1"
              :filter-option="matchModule"
              :search-value="moduleQuery"
              @search="moduleQuery = $event"
              @change="moduleQuery = ''"
              @blur="moduleQuery = ''"
              :options="moduleOptions"
              placeholder="全部模块"
              class="field-search-input"
            />
            <a-radio-group v-model:value="statusFilter" button-style="solid" aria-label="字段状态筛选">
              <a-radio-button v-for="option in visibleFilters" :key="option.value" :value="option.value" :data-filter="option.value">{{option.label}}</a-radio-button>
            </a-radio-group>
            <a-button @click="reset">重置</a-button>
          </div>
          <div class="field-toolbar-right">
            <span class="field-match">匹配 <template v-if="!singleResource">{{ visibleGroups.length }} 个模块 · </template>{{ visibleFieldTargets.length }} 个字段</span>
            <template v-if="!props.readonly">
              <button
                type="button"
                class="field-action-btn"
                v-if="!related" data-batch-action="all-edit"
                :disabled="visibleFieldTargets.length === 0"
                @click="confirmBatch('edit')"
              >
                批量可改
              </button>
              <button
                type="button"
                class="field-action-btn"
                data-batch-action="all-view"
                :disabled="visibleFieldTargets.length === 0"
                @click="confirmBatch('view')"
              >
                批量仅看
              </button>
              <button
                type="button"
                class="field-action-btn"
                data-batch-action="clear-all"
                :disabled="visibleFieldTargets.length === 0"
                @click="confirmBatch('clear')"
              >
                清空匹配项
              </button>
              <button type="button" class="field-action-btn" data-batch-action="undo" :disabled="!previous" @click="undo">撤销上一步</button>
            </template>
            <button
              v-if="paginatedGroups.length > 1"
              type="button"
              class="field-action-btn"
              data-batch-action="toggle-collapse-all"
              @click="toggleCollapseAll"
            >
              {{ allCurrentPageExpanded ? '全部收起' : '全部展开' }}
            </button>
          </div>
        </div>
      </div>
      <template v-if="paginatedGroups.length">
        <div ref="groupList" class="field-group-list">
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
                  <span v-if="!related" class="field-stat-pill" :class="statTone(group.editCount, group.editableFields.length)">
                    修改 {{ group.editCount }}/{{ group.editableFields.length }}
                  </span>
                </span>
                <a-tag v-if="group.changedCount > 0" color="blue" class="field-group-changed-tag">改动 {{ group.changedCount }}</a-tag>
              </button>
              <div v-if="!props.readonly" class="field-group-actions">
                <a-checkbox
                  :disabled="group.totalCount === 0"
                  :checked="group.allViewChecked"
                  :indeterminate="group.viewIndeterminate"
                  :data-resource="group.resourceCode"
                  data-group-action="view"
                  @change="onGroupViewChange(group, $event)"
                >
                  全选查看
                </a-checkbox>
                <a-checkbox v-if="!related"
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
                  v-if="!related" data-group-quick="view-only"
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
                :query="headers[group.resourceCode]"
                :data-source="group.fields"
                :columns="related ? linkColumns : groupColumns(group)"
                :pagination="false"
                size="small"
                row-key="fieldCode"
                class="field-table"
                bordered
                :local-value="fieldValue.bind(null, group.resourceCode)"
              >
                <template #bodyCell="{ column, record: field }">
                  <template v-if="column.dataIndex === 'fieldName'">
                    <div class="field-name-cell">
                      <span class="field-name-text">{{ field.fieldName }}</span>
                      <code v-if="singleResource">{{ field.fieldCode }}</code>
                      <a-tag
                        v-if="
                          changed.has(group.resourceCode + '\0' + field.fieldCode) ||
                          changed.has(group.resourceCode + '\0' + field.fieldCode + '_new')
                        "
                        color="blue"
                        class="field-cell-tag"
                      >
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
                  <template v-else-if="column.dataIndex === 'canCreate'">
                    <a-checkbox
                      v-if="!related && hasCreateField(group.resourceCode, field.fieldCode)"
                      :checked="getFieldState(group.resourceCode, field.fieldCode + '_new').canEdit"
                      :disabled="props.readonly"
                      :data-resource="group.resourceCode"
                      :data-field="field.fieldCode"
                      data-action="create"
                      @change="onCreateChange(group.resourceCode, field, $event)"
                      >新增填写</a-checkbox
                    >
                    <span v-else>—</span>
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
        <div v-if="!singleResource" class="field-pagination-bar role-footer">
          <span class="field-pagination-summary">共 {{ visibleGroups.length }} 个模块 · {{ visibleFieldTargets.length }} 个字段</span>
          <a-pagination
            v-if="visibleGroups.length > pageSize || pageNum > 1"
            v-model:current="pageNum"
            v-model:page-size="pageSize"
            :total="visibleGroups.length"
            :page-size-options="PAGE_SIZE_OPTIONS"
            show-size-changer
            show-less-items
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
  import {SearchOutlined} from '@ant-design/icons-vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { Modal } from 'ant-design-vue';
  import { queryLocal, type HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { FieldActionState, FieldPermissionCatalogGroup, FieldPermissionCatalogItem } from '/@/api/system/permission-model';
  import { rankedModules, matchModule } from './module-search';
  import { captureFilters, captureRow, readFilters, restoreRow, type FieldPosition, type StatusFilter } from './position';
  import { captureControls, restoreControls } from '../../permission-position';
  import type { FieldPermission } from '/@/types/user';

  defineOptions({ name: 'FieldSelection' });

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
    { value: 'granted', label: '已授权' },
    { value: 'unauthorized', label: '未授权' },
    { value: 'changed', label: '已变更' },
    { value: 'viewOnly', label: '仅查看' },
    { value: 'create', label: '可新增' }, { value: 'editable', label: '可修改' },
  ];

  const props = withDefaults(
    defineProps<{
      groups?: FieldPermissionCatalogGroup[];
      modelValue?: FieldPermission[];
      changedFields?: { resourceCode: string; fieldCode: string }[];
      readonly?: boolean;
      singleResource?: boolean;
      defaultPageSize?: number;
      position?: FieldPosition;
    }>(),
    {
      groups: () => [],
      modelValue: () => [],
      readonly: false,
      defaultPageSize: () => PAGE_SIZE,
    }
  );

  const visibleFilters = computed(() =>
    filterOptions.filter(option => (!props.readonly || props.changedFields || option.value !== 'changed')
      && (!related.value || !['viewOnly','create','editable'].includes(option.value)))
  );
  const changed = computed(() => new Set(props.changedFields?.map((item) => item.resourceCode + '\0' + item.fieldCode)));
  const emit = defineEmits<{
    'update:modelValue': [value: FieldPermission[]];
    positionApplied: [];
  }>();

  const columns = [
    { title: '字段名称', dataIndex: 'fieldName' },
    { title: '查看权限', dataIndex: 'canView', width: 140 },
    { title: '修改权限', dataIndex: 'canEdit', width: 140 },
  ];

  const linkColumns = [columns[0], { ...columns[1], title: '本人关联可看' }];
  const dynamicColumns = [columns[0], columns[1], { title: '动态字段新增', dataIndex: 'canCreate', width: 144 }, columns[2]];
  const isDynamic = (key: string) => /^ext_(?:\d+|name|category|address|headers|mapping)$/.test(key);
  // 自动生成的记录没有新增填写授权。仅按目录显示选项，不清除未加载字段的已有授权。
  function hasCreateField(resourceCode: string, code: string) {
    return isDynamic(code) && fieldDefinitionMap.value.has(resourceCode + '\0' + code + '_new');
  }
  function groupColumns(group: VisibleFieldGroup) {
    return group.fields.some((field) => hasCreateField(group.resourceCode, field.fieldCode)) ? dynamicColumns : columns;
  }
  function onCreateChange(resourceCode: string, field: FieldPermissionCatalogItem, event: unknown) {
    const extra = fieldDefinitionMap.value.get(resourceCode + '\0' + field.fieldCode + '_new');
    if (!extra) return;
    const checked = resolveChecked(event, getFieldState(resourceCode, extra.fieldCode).canEdit);
    applyBatchUpdate(
      [field, extra].map((field) => ({ resourceCode, field })),
      (prev, target) => (target === extra ? { canView: checked, canEdit: checked } : { ...prev, canView: checked || prev.canView })
    );
  }
  const user = useUserStore();
  const modules = ref<string[]>([]);
  const moduleQuery = ref('');
  const hasRelated = computed(() => props.groups.some(g => g.resourceCode.endsWith('Related')));
  const related = ref(!props.singleResource && !!props.position?.related && hasRelated.value);
  const categoryGroups = computed(() => props.groups.filter(g => g.resourceCode.endsWith('Related') === related.value));
  watch(hasRelated,has=>{ if(!has || props.singleResource) related.value=has; }, { immediate: true });
  watch(related,()=>{ moduleQuery.value=''; modules.value=[]; keyword.value=''; statusFilter.value='all'; pageNum.value=1; });
  const moduleOptions = computed(() => {
    const words = moduleQuery.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return rankedModules(categoryGroups.value, words).map((group) => ({ value: group.resourceCode, label: group.resourceName }));
  });
  const headers = ref<Record<string, HeaderQuery>>({});
  const previous = ref<FieldPermission[]>();
  let revision = 0;
  onBeforeUnmount(() => revision++);
  function resetHeaders() {
    headers.value = Object.fromEntries(props.groups.map((group) => [group.resourceCode, {}]));
  }
  watch(
    () => props.groups,
    () => {
      revision++;
      previous.value = undefined;
      resetHeaders();
    },
    { immediate: true }
  );
  function reset() {
    keyword.value = '';
    moduleQuery.value = '';
    modules.value = [];
    statusFilter.value = 'all';
    pageNum.value = 1;
    resetHeaders();
  }
  const keyword = ref('');
  const statusFilter = ref<StatusFilter>('all');
  // 默认全部折叠：仅记录用户主动展开的模块编码
  const expandedGroups = ref<Set<string>>(new Set(props.singleResource ? props.groups.map(group => group.resourceCode) : []));
  const collapsedMatches = ref<Set<string>>(new Set());
  const groupList = ref<HTMLElement>();
  const pageNum = ref(1);
  const pageSize = ref(props.defaultPageSize > 0 ? props.defaultPageSize : PAGE_SIZE);

  // 先以本次服务端目录重建筛选，再注册会清空页码和折叠状态的观察器，不回放任何勾选。
  if (props.position && !props.singleResource) {
    const position = props.position;
    const codes = new Set(categoryGroups.value.map((group) => group.resourceCode));
    const allowed = (key: string) => codes.has(key);
    const filters = readFilters(categoryGroups.value, position);
    keyword.value = filters.keyword;
    modules.value = position.modules.filter(allowed);
    if (visibleFilters.value.some((filter) => filter.value === position.status)) statusFilter.value = position.status;
    expandedGroups.value = new Set(position.expanded.filter(allowed));
    collapsedMatches.value = new Set(position.collapsed.filter(allowed));
    if (PAGE_SIZE_OPTIONS.includes(String(position.size))) pageSize.value = position.size;
    for (const [code, query] of Object.entries(filters.headers)) headers.value[code] = query;
  }

  function fieldValue(resourceCode: string, field: FieldPermissionCatalogItem, key: string) {
    const state = getFieldState(resourceCode, field.fieldCode);
    if (key === 'canCreate') return isDynamic(field.fieldCode) && getFieldState(resourceCode, field.fieldCode + '_new').canEdit;
    if (key === 'canView') return state.canView;
    if (key === 'canEdit') return state.canEdit;
    return field.fieldName;
  }

  const localValue = ref<FieldPermission[]>(props.modelValue);

  watch(
    () => props.modelValue,
    (val) => {
      revision++;
      if (localValue.value !== val) previous.value = undefined;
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

  function scrollTop() {
    if (groupList.value) groupList.value.scrollTop = 0;
  }
  watch([trimmedKeyword, statusFilter, modules], () => {
    collapsedMatches.value = new Set();
    scrollTop();
    pageNum.value = 1;
  });

  function matchesStatus(resourceCode: string, fieldCode: string): boolean {
    if (statusFilter.value === 'all') return true;
    const key = `${resourceCode}\0${fieldCode}`;
    if (statusFilter.value === 'changed') return changed.value.has(key) || changed.value.has(key + '_new');
    const state = getFieldState(resourceCode, fieldCode);
    const canWrite = state.canEdit || (isDynamic(fieldCode) && getFieldState(resourceCode, fieldCode + '_new').canEdit);
    if(statusFilter.value==='granted')return state.canView||canWrite;
    if(statusFilter.value==='unauthorized')return !state.canView&&!canWrite;
    if (statusFilter.value === 'create') return isDynamic(fieldCode) && getFieldState(resourceCode,fieldCode+'_new').canEdit;
    if (statusFilter.value === 'editable') return state.canEdit;
    return state.canView && !canWrite;
  }

  const visibleGroups = computed<VisibleFieldGroup[]>(() => {
    const words = trimmedKeyword.value.split(/\s+/).filter(Boolean);
    const terms = new Set(words);
    const result: VisibleFieldGroup[] = [];
    for (const group of categoryGroups.value) {
      if (modules.value.length && !modules.value.includes(group.resourceCode)) continue;
      const matches = group.fields.filter((field) => {
        if (field.fieldCode.endsWith('_new') && isDynamic(field.fieldCode.slice(0,-4))) return false;
        const parts = props.singleResource
          ? [field.fieldName, field.fieldCode]
          : [group.resourceName, group.resourceCode, field.fieldName, field.fieldCode];
        const text = parts.join(' ').toLowerCase();
        return words.every((word) => text.includes(word)) && matchesStatus(group.resourceCode, field.fieldCode);
      });
      if (!matches.length) continue;
      // 表头条件也限定模块按钮与跨页批量。保留空表头以便取消过滤。
      const fields = [...queryLocal(matches, headers.value[group.resourceCode] || {}, (field, key) => fieldValue(group.resourceCode, field, key))];

      if (terms.size && !headers.value[group.resourceCode]?.headerSort) {
        const exact = (field: FieldPermissionCatalogItem) => terms.has(field.fieldCode.toLowerCase()) || terms.has(field.fieldName.toLowerCase());
        fields.sort((a, b) => Number(exact(b)) - Number(exact(a)));
      }
      const editableFields = fields.filter((field) => field.editable);
      let viewCount = 0;
      let editCount = 0;
      let changedCount = 0;
      for (const field of fields) {
        const state = getFieldState(group.resourceCode, field.fieldCode);
        if (state.canView) viewCount += 1;
        if (field.editable && state.canEdit) editCount += 1;
        if (changed.value.has(`${group.resourceCode}\0${field.fieldCode}`) || changed.value.has(group.resourceCode + '\0' + field.fieldCode + '_new'))
          changedCount += 1;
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
        collapsed: isFiltering.value ? collapsedMatches.value.has(group.resourceCode) : !expandedGroups.value.has(group.resourceCode),
      });
    }
    return props.singleResource ? result : rankedModules(result, words);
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

  if (props.position && !props.singleResource) {
    const position = props.position;
    const index = visibleGroups.value.findIndex((group) => group.resourceCode === position.row?.resource);
    const last = Math.max(1, Math.ceil(visibleGroups.value.length / pageSize.value));
    pageNum.value = index >= 0 ? Math.floor(index / pageSize.value) + 1 : Math.min(last, Math.max(1, position.page));
    onMounted(() => {
      restoreRow(groupList.value, position.row);
      restoreControls(groupList.value, position.controls);
      emit('positionApplied');
    });
  }
  watch(pageNum, scrollTop);

  function capturePosition(): FieldPosition {
    return {
      related: related.value,
      modules: [...modules.value],
      status: statusFilter.value,
      ...captureFilters(categoryGroups.value, keyword.value, headers.value),
      expanded: [...expandedGroups.value],
      collapsed: [...collapsedMatches.value],
      size: pageSize.value,
      page: pageNum.value,
      controls: captureControls(groupList.value),
      row: captureRow(groupList.value),
    };
  }

  const visibleFieldTargets = computed(() =>
    visibleGroups.value.flatMap((group) => group.fields.map((field) => ({ resourceCode: group.resourceCode, field })))
  );

  const allCurrentPageExpanded = computed(() => paginatedGroups.value.length > 0 && paginatedGroups.value.every((group) => !group.collapsed));

  function handlePageChange(nextPage: number, nextPageSize?: number) {
    pageNum.value = nextPage;
    if (nextPageSize && nextPageSize !== pageSize.value) {
      pageSize.value = nextPageSize;
      pageNum.value = 1;
    }
  }

  function toggleGroupCollapse(resourceCode: string) {
    const links = isFiltering.value ? collapsedMatches : expandedGroups;
    const next = new Set(links.value);
    if (next.has(resourceCode)) {
      next.delete(resourceCode);
    } else {
      next.add(resourceCode);
    }
    links.value = next;
  }

  function toggleCollapseAll() {
    const links = isFiltering.value ? collapsedMatches : expandedGroups;
    const next = new Set(links.value);
    if (allCurrentPageExpanded.value !== isFiltering.value) {
      for (const group of paginatedGroups.value) {
        next.delete(group.resourceCode);
      }
    } else {
      for (const group of paginatedGroups.value) {
        next.add(group.resourceCode);
      }
    }
    links.value = next;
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
    updater: (prev: FieldActionState, field: FieldPermissionCatalogItem) => FieldActionState,
    clearCreate = false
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
      if (isDynamic(field.fieldCode) && (!nextView || clearCreate)) nextMap.delete(key + '_new');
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
    previous.value = localValue.value;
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
    applyBatchUpdate(targets, () => ({ canView: true, canEdit: false }), true);
  }

  function applyGroupClear(group: VisibleFieldGroup) {
    const targets = group.fields.map((field) => ({ resourceCode: group.resourceCode, field }));
    applyBatchUpdate(targets, () => ({ canView: false, canEdit: false }));
  }

  function undo() {
    if (props.readonly || !previous.value) return;
    localValue.value = previous.value;
    previous.value = undefined;
    emit('update:modelValue', localValue.value);
  }

  function confirmBatch(action: 'edit' | 'view' | 'clear') {
    if (props.readonly || !visibleFieldTargets.value.length) return;
    const snapshot = captureSession(user.getToken);
    const request = revision;
    const targets = visibleFieldTargets.value;
    const editable = targets.filter((item) => item.field.editable).length;
    const title = { edit: '批量授予修改', view: '统一设为仅查看', clear: '清空本次匹配的权限' }[action];
    const detail = {
      edit: editable + ' 项可修改，' + (targets.length - editable) + ' 项只授予查看。',
      view: '已授予的修改和动态字段新增填写权限将撤销，未授权字段将可查看。',
      clear: '将同时撤销查看、动态字段新增填写与修改权限。',
    }[action];
    Modal.confirm({
      title: title + ' · ' + targets.length + ' 个字段',
      content: '涉及全部匹配结果（含其他页）。' + detail + '保存后生效。',
      okText: '应用更改',
      cancelText: '取消',
      onOk() {
        if (revision !== request || props.readonly || targets !== visibleFieldTargets.value || !isCurrentSession(snapshot, user.getToken)) return;
        if (action === 'edit') applyGlobalEdit();
        else if (action === 'view') applyGlobalViewOnly();
        else applyGlobalClear();
      },
    });
  }

  function applyGlobalEdit() {
    applyBatchUpdate(visibleFieldTargets.value, (_prev, field) => ({
      canView: true,
      canEdit: field.editable,
    }));
  }

  function applyGlobalViewOnly() {
    applyBatchUpdate(visibleFieldTargets.value, () => ({ canView: true, canEdit: false }), true);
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

    const others = localValue.value.filter(
      (item) =>
        !(
          item.resourceCode === resourceCode &&
          (item.fieldCode === fieldCode || (!nextView && isDynamic(fieldCode) && item.fieldCode === fieldCode + '_new'))
        )
    );
    const nextList = nextView || nextEdit ? [...others, { resourceCode, fieldCode, canView: nextView, canEdit: nextEdit }] : others;
    previous.value = localValue.value;
    localValue.value = nextList;
    emit('update:modelValue', nextList);
  }

  defineExpose({ changeField, capturePosition });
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
    width: min(220px, 100%);
  }
  .field-match {
    color: var(--di-secondary);
    font-size: 13px;
  }
  .field-action-btn {
    border: 1px solid var(--di-border);
    border-radius: 6px;
    background: var(--di-surface);
    color: var(--di-text);
    min-height: 32px;
    padding: 4px 10px;
    font-size: 12px;
    line-height: 20px;
    cursor: pointer;
    transition: all 0.2s;
    &.is-compact {
      min-height: 26px;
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
    max-height: max(280px, calc(100dvh - 420px));
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .field-group {
    flex: none;
    border: 1px solid var(--di-line);
    border-radius: 8px;
    background: var(--di-surface);
    overflow: hidden;
    transition:
      border-color 0.2s,
      box-shadow 0.2s;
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
    min-width: min(200px, 100%);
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
      color: var(--di-success);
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
    min-width: 0;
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
  .field-selection {
    :deep(.ant-checkbox-indeterminate .ant-checkbox-inner::after) {
      width: 10px;
      height: 2px;
      border: 0;
      border-radius: 1px;
      background: var(--di-link);
    }
  }
</style>

<style scoped>
  .field-category { display:flex; align-items:center; gap:8px 16px; flex-wrap:wrap; font-size:13px; }
</style>
