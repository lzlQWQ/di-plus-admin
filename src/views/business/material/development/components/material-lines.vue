<template>
  <div ref="sheet" class="material-sheet">
    <RecordTable
      @column-visibility="rowAnchors.changed"
      ref="detailTable"
      :table-id="tableId"
      :columns="columns"
      :data-source="rows"
      :row-selection="selection"
      :custom-row="list.customRow"
      :query="query"
      :local-page="query ? undefined : localPage"
      :loading="loading"
      :pagination="false"
      :fit-rows="mode === 'draft' || mode === 'decision'"
      :scroll="{ x: 'max-content' }"
      :empty-hint="mode === 'candidate' ? '可先新增临时面料，或调整查询条件' : '从待开发面料中勾选需要的项目'"
      row-key="temporaryId"
      size="small"
      bordered
      @query-change="queryChange"
      @local-rows="syncRows"
    >
      <template #action>
        <slot name="tools" />
        <a-button v-if="manage" :disabled="disabled || !list.current" @click="list.open()">查看或编辑</a-button>
        <a-button v-if="!query && detailTable?.hasQuery" :disabled="disabled" @click="clearFilter">清除筛选与排序</a-button>
      </template>
      <template #bodyCell="{ column, record }">
        <template v-if="column.dynamic">
          <RowCell :item="column.dynamic" :rows="[record]" group="lines" :editable="!!editable && !disabled" />
        </template>
        <FieldInput
          v-else-if="column.archiveField"
          :item="column.archiveField"
          :disabled="disabled"
          :value="archiveValues?.[record.temporaryId]?.[column.archiveField.field.code]"
          :aria-label="column.archiveField.field.name"
          @update:value="emit('field', record.temporaryId, column.archiveField.field.code, $event ?? [])"
        />
        <template v-else-if="column.dataIndex === 'name'">
          <span :class="{ 'compact-key': compact }">{{ cell(record, 'name') }}</span>
          <span v-if="mode === 'draft' && saved && editable && record.id && changedLineIds?.has(record.id)" class="line-changed">动态字段已改</span>
        </template>
        <template v-else-if="column.dataIndex === 'temporaryCode'">
          <a v-if="mode === 'candidate' && record.temporaryCode" @click.stop="openTemporary(record)" @dblclick.stop>{{ record.temporaryCode }}</a>
          <span v-else :class="{ 'compact-key': compact }">{{ record.temporaryCode || '—' }}</span>
          <span v-if="briefDimensions.length" class="review-brief">{{ reviewBrief(record) }}</span>
          <a-tag v-if="manage && record.temporaryEditable !== true">只读</a-tag>
          <a-tag v-if="mode === 'candidate' && excluded?.has(record.temporaryId)">已带入</a-tag>
        </template>
        <template v-else-if="column.dataIndex === 'colors'">
          <template v-if="lineView('colors') && record.colors?.length">
            <span class="color-label" :title="materialColorLabel(record.colors[0])">{{ materialColorLabel(record.colors[0]) }}</span>
            <a v-if="record.colors.length > 1" @click.stop="colorId = record.temporaryId" @dblclick.stop>查看全部 {{ record.colors.length }} 色</a>
          </template>
          <span v-else>—</span>
        </template>
        <template v-else-if="column.dataIndex === 'archived'">
          <a-tag v-if="record.archived != null" :color="record.archived ? 'green' : undefined">{{ archiveLabel(record) }}</a-tag>
          <span v-else>—</span>
          <a-tag v-if="archiving && record.archived === false && record.archiveAvailable !== true" color="warning">暂不可入档</a-tag>
        </template>
        <template v-else-if="column.dataIndex === 'materialId'">
          <a v-if="record.materialId && materialLabel(record)" @click.stop="emit('material', record.materialId)" @dblclick.stop>{{
            materialLabel(record)
          }}</a>
          <span v-else>—</span>
        </template>
        <template v-else-if="column.dimension">
          <a-tag v-if="state(record, column.dimension)" :color="badge(record, column.dimension)">{{ state(record, column.dimension) }}</a-tag>
          <span v-else>—</span>
          <a-tag
            v-if="mode === 'decision' && column.dimension === 'QUALITY' && record.qualityState !== 'APPROVED' && record.qualityAvailable !== true"
            color="warning"
            >暂不可办</a-tag
          >
          <div v-if="reason(record, column.dimension)" class="review-reason">{{ reason(record, column.dimension) }}</div>
          <div v-if="reviewer(record, column.dimension)" class="review-stamp">{{ reviewer(record, column.dimension) }}</div>
        </template>
        <template v-else>{{ cell(record, column.dataIndex) }}</template>
      </template>
    </RecordTable>
    <div class="query-table-page">
      <span v-if="selectable" class="record-count">已选 {{ checked.length }} 行</span>
      <span v-else-if="hidden" class="record-count">请先清除筛选，核对全部明细</span>
      <a-pagination
        :current="query ? query.pageNum : page"
        :page-size="query ? query.pageSize : size"
        :total="query ? total : matched.length"
        :disabled="disabled"
        :page-size-options="PAGE_SIZE_OPTIONS"
        :show-total="showTableTotal"
        show-size-changer
        show-less-items
        show-quick-jumper
        @change="changePage"
      />
    </div>
    <RecordPanel
      v-if="colorRow && lineView('colors')"
      :open="true"
      :title="'颜色及色号 · ' + (colorRow.name || colorRow.temporaryCode || '临时面料')"
      :dialog-width="720"
      :dirty="false"
      @close="colorId = undefined"
    >
      <TemporaryColors :value="colorRow.colors" />
      <template #footer><a-button @click="colorId = undefined">关闭</a-button></template>
    </RecordPanel>
  </div>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, ref, shallowRef, watch } from 'vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { selectionColumnWidth } from '/@/components/framework/record-list/table-space';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import TemporaryColors from '/@/views/business/material/development/components/temporary-colors.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import { useDetailPage } from '/@/components/business/design/detail-page';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import FieldInput from '/@/components/business/design/field-input.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import type { Values, Visible } from '/@/components/business/design/page-design';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import { materialColorLabel } from '/@/api/business/material/item/item-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import type { Id } from '/@/types/id';
  import type { DevelopmentLine, Dimension, TemporaryInput, TemporaryQuery } from '/@/api/business/material/development/development-model';
  import {
    developmentAccess,
    dimensions,
    dimensionKeys,
    temporaryKeys,
    temporaryLabels,
    materialLabel,
    reviewLabels,
    numericKeys,
  } from '/@/constants/business/material/development/development-const';

  const props = withDefaults(
    defineProps<{
      mode: 'candidate' | 'basket' | 'draft' | 'decision';
      rows: DevelopmentLine[];
      categories: ReadonlyMap<Id, string>;
      editable?: boolean;
      saved?: boolean;
      archiving?: boolean;
      disabled?: boolean;
      loading?: boolean;
      selectable?: boolean;
      manage?: boolean;
      checked?: Id[];
      changedLineIds?: ReadonlySet<Id>;
      excluded?: ReadonlySet<Id>;
      atLimit?: boolean;
      query?: TemporaryQuery;
      total?: number;
      archiveFields?: Visible[];
      archiveValues?: Record<Id, Values>;
    }>(),
    { checked: () => [] }
  );
  const emit = defineEmits<{
    check: [ids: Id[]];
    query: [];
    page: [page: number, size: number];
    hidden: [hidden: boolean];
    field: [id: Id, key: string, values: string[]];
    material: [id: Id];
    temporary: [id: Id];
  }>();
  const { view, lineView, categoryView, canReadDictionary, temporaryView, canLines, canChooseTemporary, canManageTemporary } = developmentAccess(useUserStore());
  const dict = useDictStore();
  const units = computed(() => new Map((canReadDictionary() ? dict.getDictData(MATERIAL_UNIT) : []).map((row) => [row.id, row.dataLabel])));
  const colorId = ref<Id>();
  const colorRow = computed(() => (colorId.value ? props.rows.find((row) => row.temporaryId === colorId.value) : undefined));
  const rowColumns = useRowColumns();
  const sheet = shallowRef<HTMLElement>();
  const sheetWidth = ref(0);
  const wide = computed(() => sheetWidth.value >= 640);
  const compact = computed(() => (props.mode === 'draft' || props.mode === 'decision') && sheetWidth.value > 0 && sheetWidth.value < 520);
  // 窄窗同时露出品名和临时码，留出勾选列、边框和纵向滚动条。原筛选键与列顺序保持不变。
  const keyWidths = computed(() => {
    if (!compact.value) return { name: 190, temporaryCode: 175 };
    const space = sheetWidth.value - 20 - (props.selectable ? selectionColumnWidth : 0);
    const temporaryCode = Math.min(175, Math.max(104, Math.round(space * 0.56)));
    return { name: Math.min(190, Math.max(96, space - temporaryCode)), temporaryCode };
  });
  watch(sheet, (host, _, cleanup) => {
    if (!host || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      sheetWidth.value = Math.floor(entry.contentRect.width);
    });
    observer.observe(host);
    cleanup(() => observer.disconnect());
  });
  const tableId = computed(() =>
    props.mode === 'candidate'
      ? TABLE_ID_CONST.BUSINESS.MATERIAL_DEVELOPMENT_TEMPORARY
      : props.mode === 'decision'
      ? TABLE_ID_CONST.BUSINESS.MATERIAL_DEVELOPMENT_DECISION
      : TABLE_ID_CONST.BUSINESS.MATERIAL_DEVELOPMENT_LINES
  );
  const local = computed(() => props.rows);
  const { detailTable, localPage, page, size, offset, matched, queryChanged, syncRows, reveal, switchPage } = useDetailPage(local);
  const visible = computed(() => (props.query ? props.rows : matched.value.slice(offset.value, offset.value + size.value)));
  const hidden = computed(() => !props.query && matched.value.length !== props.rows.length);
  watch(hidden, (value) => emit('hidden', value), { immediate: true });
  function queryChange() {
    if (props.query) return emit('query');
    queryChanged();
    if (props.mode === 'draft' && props.checked.length) emit('check', []);
  }
  function clearFilter() {
    reveal(0);
    if (props.mode === 'draft' && props.checked.length) emit('check', []);
  }
  function changePage(next: number, limit: number) {
    if (props.disabled) return;
    if (props.query) emit('page', next, limit);
    else switchPage(next, limit);
  }
  const selected = computed(() => new Set(props.checked));
  const blocked = (row: DevelopmentLine) =>
    props.disabled ||
    props.loading ||
    !row.temporaryId ||
    row.temporaryVersion == null ||
    !!props.excluded?.has(row.temporaryId) ||
    (props.atLimit && !selected.value.has(row.temporaryId));
  function checkPage(keys: Id[]) {
    if (props.disabled || props.loading || !props.selectable) return;
    const requested = new Set(keys);
    const next = new Set(props.checked);
    for (const item of visible.value) {
      if (!requested.has(item.temporaryId)) next.delete(item.temporaryId);
      else if (!blocked(item)) next.add(item.temporaryId);
    }
    emit('check', [...next]);
  }
  const selection = computed(() =>
    props.selectable
      ? {
          selectedRowKeys: visible.value.filter((row) => selected.value.has(row.temporaryId)).map((row) => row.temporaryId),
          getCheckboxProps: (row: DevelopmentLine) => ({
            disabled: !!blocked(row),
            'aria-label': '选择' + ((view('temporaryCode') && row.temporaryCode) || (lineView('name') && row.name) || '明细'),
          }),
          hideSelectAll: props.mode === 'basket',
          onChange: checkPage,
        }
      : undefined
  );
  function openTemporary(row: DevelopmentLine) {
    if (
      props.mode === 'candidate' &&
      !props.disabled &&
      !props.loading &&
      view('temporaryCode') &&
      visible.value.some((item) => item.temporaryId === row.temporaryId)
    )
      emit('temporary', row.temporaryId);
  }
  const list = useRecordList(() => visible.value, {
    key: (row) => row.temporaryId,
    disabled: () => !!props.disabled || !!props.loading || (!props.selectable && !props.manage),
    open: (row) => {
      if (props.manage) return openTemporary(row);
      if (blocked(row)) return;
      const next = new Set(props.checked);
      if (next.has(row.temporaryId)) next.delete(row.temporaryId);
      else next.add(row.temporaryId);
      emit('check', [...next]);
    },
  });
  // 每页回写前排除因编辑而移出筛选结果的行，避免办理已隐藏项目。
  watch(matched, (rows) => {
    if (props.mode !== 'draft' || !props.checked.length || !detailTable.value?.hasQuery) return;
    const remaining = new Set(rows.map((row) => row.temporaryId));
    const current = props.checked.filter((id) => remaining.has(id));
    if (current.length !== props.checked.length) emit('check', current);
  });
  function cell(row: DevelopmentLine, key: keyof TemporaryInput) {
    if (key === 'colors') return lineView(key) && row.colors?.length ? row.colors.map(materialColorLabel).join('、') : '—';
    const value = row[key];
    if (!value || !lineView(key)) return '—';
    if (key === 'categoryId') return (categoryView() && props.categories.get(value)) || '—';
    if (key === 'purchaseUnitId' || key === 'processUnitId') return units.value.get(value) || '—';
    return numericKeys.includes(key) ? displayDecimal(value) : value;
  }
  const state = (row: DevelopmentLine, key: Dimension) => {
    const value = row[dimensions[key].state];
    return value && reviewLabels[value];
  };
  const reason = (row: DevelopmentLine, key: Dimension) => row[dimensions[key].reason];
  const reviewer = (row: DevelopmentLine, key: Dimension) => [row[dimensions[key].reviewer], row[dimensions[key].time]].filter(Boolean).join(' · ');
  const badge = (row: DevelopmentLine, key: Dimension) => {
    const value = row[dimensions[key].state];
    return value === 'APPROVED' ? 'green' : value === 'REJECTED' ? 'red' : 'gold';
  };
  const archiveLabel = (row: DevelopmentLine) => (row.archived == null ? '' : row.archived ? '已入档' : '未入档');
  const queryable = new Set(['name', 'composition', ...numericKeys]);
  function materialColumn(key: keyof TemporaryInput) {
    return {
      title: temporaryLabels[key],
      dataIndex: key,
      width: key === 'name' ? keyWidths.value.name : key === 'composition' || key === 'categoryId' || key === 'colors' ? 190 : 144,
      configurable: key !== 'name',
      fixed: key === 'name' && wide.value ? 'left' : undefined,
      headerQuery: props.query && !queryable.has(key) ? 'resize' : true,
      headerValue: (row: DevelopmentLine) => cell(row, key),
      headerCompare: numericKeys.includes(key) ? compareNumber : undefined,
    };
  }
  const lineVisible = () => props.manage ? canManageTemporary() : props.mode === 'candidate' || props.mode === 'basket' ? canChooseTemporary() : canLines();
  const rowAnchors = useReferenceAnchors();
  // 仅复用当前可见的评审状态。评审人员、意见和档案引用仍只出现在各自的原列。
  const briefDimensions = computed(() =>
    compact.value && props.saved && !props.archiving && canLines()
      ? dimensionKeys.filter((key) => view(dimensions[key].state) && rowAnchors.visible(dimensions[key].state))
      : []
  );
  const reviewBrief = (row: DevelopmentLine) =>
    briefDimensions.value.map((key) => dimensions[key].label + (state(row, key) || '—')).join(' · ');
  const categoryFields = useReferenceFields<DevelopmentLine>({
    source: 'materialCategory',
    label: '物料分类现值',
    slot: 'developmentLineCategory',
    view: props.mode === 'candidate' ? 'list' : 'detail',
    rows: () => props.rows,
    id: (row) => row.categoryId,
    enabled: () => lineVisible() && categoryView() && rowAnchors.visible('categoryId'),
  });
  // 临时面料与正式物料为独立主键。只有已保存明细中的正式外键可以读取档案。
  const materialFields = useReferenceFields<DevelopmentLine>({
    source: 'materialItem',
    label: '正式面料现值',
    slot: 'archivedMaterial',
    view: 'detail',
    rows: () => props.rows,
    id: (row) => row.materialId,
    enabled: () => props.mode === 'draft' && !!props.saved && canLines() && view('materialId') && rowAnchors.visible('materialId'),
  });
  const columns = computed(() => [
    ...(lineView('name') ? [materialColumn('name')] : []),
    ...(view('temporaryCode')
      ? [{ title: '临时码', dataIndex: 'temporaryCode', width: keyWidths.value.temporaryCode, configurable: false, headerQuery: props.query ? 'resize' : true }]
      : []),
    ...(props.saved && !props.archiving
      ? dimensionKeys
          .filter((key) => view(dimensions[key].state))
          .map((key) => ({
            dataIndex: dimensions[key].state,
            title: dimensions[key].label + '评审',
            width: 170,
            dimension: key,
            configurable: false,
            headerValue: (row: DevelopmentLine) => [state(row, key), reason(row, key), reviewer(row, key)].filter(Boolean).join(' · '),
          }))
      : []),
    ...(props.saved && (props.mode === 'draft' || props.archiving) && view('archived')
      ? [{ title: '入档状态', dataIndex: 'archived', width: 132, headerValue: archiveLabel, configurable: false }]
      : []),
    ...(props.mode === 'draft' && props.saved && view('materialId')
      ? [{ title: '正式面料', dataIndex: 'materialId', width: 200, headerValue: materialLabel }]
      : []),
    ...(props.mode === 'draft' ? rowColumns.columns('lines') : []),
    ...(props.archiveFields ?? []).map((item) => ({
      dataIndex: 'archive-' + item.field.code,
      title: item.field.name + (item.field.required ? ' *' : ''),
      width: 196,
      configurable: false,
      archiveField: item,
      headerQuery: 'resize',
    })),
    // 只读分类取自有权的分类列表，只有重选时才需要按字典中的物料类型筛树。
    ...temporaryKeys.filter((key) => key !== 'name' && (key === 'categoryId' ? categoryView() : temporaryView(key))).map(materialColumn),
    ...categoryFields.columns.value.map((column) => props.query ? { ...column, headerQuery: 'resize' as const } : column),
    ...materialFields.columns.value,
  ]);
  defineExpose({ reveal, locate: list.locate, matchedIds: () => new Set(matched.value.map((row) => row.temporaryId)) });
</script>
<style scoped>
  .material-sheet {
    min-width: 0;
  }
  .compact-key,
  .review-brief,
  .line-changed {
    display: block;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .review-brief,
  .line-changed {
    margin-top: 4px;
    font-size: 12px;
  }
  .review-brief {
    color: var(--di-secondary);
  }
  .line-changed {
    font-weight: 600;
  }
  .color-label {
    display: block;
    max-width: 176px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .review-reason {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    margin-top: 4px;
  }
  .review-stamp {
    font-size: 12px;
    color: var(--di-secondary);
    overflow-wrap: anywhere;
    margin-top: 4px;
  }
</style>
