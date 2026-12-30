<template>
  <a-modal :open="true" :title="title" :width="980" :mask-closable="false" @cancel="emit('cancel')">
    <div class="source-view">
      <div v-if="$slots.default" class="source-controls"><slot /></div>
      <div v-if="hint" class="source-hint">{{ hint }}</div>
      <RecordTable
        ref="detailTable"
        :on-column-visibility="props.onColumnVisibility"
        :table-id="tableId"
        :columns="columns"
        :row-key="rowKey"
        :data-source="filtered"
        :pagination="false"
        :loading="loading"
        :local-page="localPage"
        :row-selection="selection"
        :custom-row="navigation.customRow"
        :scroll="{ y: 'clamp(156px, 35vh, 460px)' }"
        size="small"
        bordered
        @query-change="page = 1"
        @local-rows="syncRows"
      >
        <template #action>
          <a-input v-model:value="term" allow-clear class="source-search" placeholder="搜索候选内容" aria-label="搜索候选内容" :disabled="loading" />
          <a-button v-if="term || detailTable?.hasQuery" @click="reset">重置</a-button>
          <a-button :disabled="!selectable.length || loading" @click="selectAll">全选匹配项（{{ selectable.length }}）</a-button>
          <a-button :disabled="!checked.length" @click="checked = []">取消选择</a-button>
        </template>
        <template #emptyText>
          <div v-if="!loading" class="source-empty">{{ rows.length ? '没有匹配的明细，请调整筛选条件' : empty }}</div>
        </template>
        <template #bodyCell="{ column, record: row }">
          <span v-if="column.dataIndex === 'sourceState'" :class="{ muted: row.blocked }">{{ state(row) }}</span>
          <ProductPhoto v-else-if="column.photo && row.photo" :file="row.photo" :editable="false" />
          <span v-else class="source-value">{{ row.values[column.dataIndex] || '—' }}</span>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span role="status">
          已选 {{ selected.length }} 项
          <template v-if="updates">，含 {{ updates }} 项原行更新</template>
          <template v-if="!hasPages"> / 共 {{ matched.length }} 项</template>
        </span>
        <a-pagination
          v-if="hasPages"
          :total="matched.length"
          :current="page"
          :page-size="size"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          show-size-changer
          show-less-items
          show-quick-jumper
          @change="switchPage"
        />
      </div>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="emit('cancel')">取消</a-button>
        <a-button type="primary" :disabled="!canApply" @click="apply">{{ action }}（{{ selected.length }}）</a-button>
        <span v-if="issue" class="source-warning" role="alert">{{ issue }}</span>
        <span v-else class="source-hint">可再新增 {{ remaining }} 行</span>
      </a-space>
    </template>
  </a-modal>
</template>

<script lang="ts">
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import type { SheetReference } from '/@/views/business/product/item/components/tech-sheet-view';

  export type SourceChoice = SheetReference & {
    key: string;
    values: Record<string, string | undefined>;
    blocked?: string;
    notice?: string;
    unique?: string;
    update?: boolean;
    photo?: UploadPreviewFile;
  };
  export type SourceColumn = { key: string; title: string; width?: number; numeric?: boolean; photo?: boolean; searchable?: boolean };
</script>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useDetailPage } from '/@/components/business/design/detail-page';
  import type { ReferenceColumn } from '/@/components/business/design/reference-fields';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { compareNumber } from '/@/lib/decimal';

  const props = defineProps<{
    onColumnVisibility?: (keys?: readonly string[]) => void;
    title: string;
    action: string;
    hint?: string;
    empty: string;
    rows: SourceChoice[];
    fields: SourceColumn[];
    referenceColumns?: readonly ReferenceColumn<SourceChoice>[];
    tableId: number;
    remaining: number;
    fillFirst?: boolean;
    loading?: boolean;
    require?: string;
    sourceId?: string;
  }>();
  const emit = defineEmits<{ cancel: []; apply: [keys: string[]] }>();
  const term = ref('');
  const checked = ref<string[]>([]);
  const rowKey = (row: SourceChoice) => row.key;
  const state = (row: SourceChoice) => row.blocked || row.notice || (row.update ? '更新已有' : props.fillFirst ? '可带入' : '可新增');
  const searchColumns = computed(() => {
    const details = props.fields.map((column, index) => ({
      dataIndex: column.key,
      title: column.title,
      width: column.width || 150,
      photo: column.photo,
      configurable: index !== 0,
      align: column.numeric ? 'right' : undefined,
      headerQuery: column.searchable === false ? 'resize' : undefined,
      headerValue: column.searchable === false ? undefined : (row: SourceChoice) => row.values[column.key] || '',
      headerCompare: column.searchable !== false && column.numeric ? compareNumber : undefined,
    }));
    // 资料多时仍在前两列显示禁选原因，不必横滚到最右端。
    const status = { dataIndex: 'sourceState', title: '带入状态', width: 180, configurable: false, headerValue: state };
    return details.length > 4 ? [...details.slice(0, 1), status, ...details.slice(1)] : [...details, status];
  });
  const columns = computed(() => [...searchColumns.value, ...(props.referenceColumns ?? [])]);
  const filtered = computed(() => {
    const text = term.value.trim().toLocaleLowerCase();
    return !text ? props.rows : props.rows.filter((row) => searchColumns.value.some((col) => col.headerValue?.(row).toLocaleLowerCase().includes(text)));
  });
  // 同一筛选内可跨页选择，改变条件时只保留仍在结果集内的行。表头排序不改变带入顺序。
  const { detailTable, matched, localPage, page, size, hasPages, switchPage, syncRows, reveal } = useDetailPage(filtered, checked, rowKey);
  const selectable = computed(() => matched.value.filter((row) => !row.blocked));
  const allowed = computed(() => new Set(selectable.value.map(rowKey)));
  const selected = computed(() => {
    const keys = new Set(checked.value);
    return props.rows.filter((row) => !row.blocked && allowed.value.has(row.key) && keys.has(row.key));
  });
  const updates = computed(() => (props.fillFirst && selected.value.length ? 1 : selected.value.filter((row) => row.update).length));
  const issue = computed(() => {
    if (!selected.value.length) return '';
    const excess = selected.value.length - updates.value - props.remaining;
    if (excess > 0) return '最多 200 行，请减少 ' + excess + ' 项新增明细';
    const unique = selected.value.flatMap((row) => (row.unique ? [row.unique] : []));
    if (new Set(unique).size !== unique.length) return '所选明细带入后会重复，请保留其中一项';
    return props.require || '';
  });
  const canApply = computed(() => !props.loading && selected.value.length > 0 && !issue.value && selected.value.length === checked.value.length);
  function reset() {
    term.value = '';
    reveal(0);
  }
  watch(
    () => props.sourceId,
    () => {
      checked.value = [];
      reset();
    }
  );
  watch(
    () => props.loading,
    (loading) => {
      if (loading) checked.value = [];
    }
  );
  watch(term, () => {
    page.value = 1;
  });
  function selectAll() {
    if (!props.loading) checked.value = selectable.value.map(rowKey);
  }
  function toggle(row: SourceChoice) {
    if (props.loading || !allowed.value.has(row.key)) return;
    checked.value = checked.value.includes(row.key) ? checked.value.filter((key) => key !== row.key) : [...checked.value, row.key];
  }
  const navigation = useRecordList(() => matched.value, { key: rowKey, disabled: () => !!props.loading, open: toggle });
  const selection = computed(() => ({
    fixed: true,
    preserveSelectedRowKeys: true,
    selectedRowKeys: checked.value,
    getCheckboxProps(row: SourceChoice) {
      return { disabled: !!props.loading || !!row.blocked, title: row.blocked || undefined };
    },
    onChange(keys: string[]) {
      if (!props.loading) checked.value = keys.filter((key) => allowed.value.has(key));
    },
  }));
  function apply() {
    if (canApply.value) emit('apply', selected.value.map(rowKey));
  }
</script>

<style scoped>
  .source-view {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
  }
  .source-view :deep(.table-btn-block) {
    margin: 0;
  }
  .source-controls {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .source-search {
    width: min(100%, 220px);
  }
  .source-value {
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
    white-space: normal;
  }
  .source-hint,
  .source-empty,
  .muted {
    color: var(--di-secondary);
  }
  .source-empty {
    padding: 18px 8px;
  }
  .source-warning {
    color: var(--ant-color-error, var(--di-text));
  }
</style>
