<template>
  <div class="import-lines">
    <RecordTable
      ref="detailTable"
      @column-visibility="emit('anchors', $event)"
      :table-id="tableId"
      :columns="columns"
      :data-source="rows"
      :loading="disabled"
      :row-key="key"
      :row-selection="preview ? undefined : selection"
      :record-view="list.table.recordView"
      :custom-row="list.customRow"
      :local-page="localPage"
      :pagination="false"
      :scroll="{ x: 'max-content', y: 'clamp(145px, 34dvh, 390px)' }"
      size="small"
      bordered
      @query-change="queryChanged"
      @local-rows="sync"
    >
      <template #action>
        <strong>{{ title }}（{{ rows.length }}）</strong>
        <a-button v-if="detailTable?.hasQuery" :disabled="disabled" @click="detailTable.reset()">清除筛选和排序</a-button>
        <a-button v-if="!preview && list.selected.length" :disabled="disabled" @click="list.clear()">清空勾选</a-button>
      </template>
      <template #bodyCell="{ column, record, text }">
        <span v-if="column.dataIndex === 'issue' && record.issue" class="reason">{{ record.issue }}</span>
        <template v-else-if="column.dataIndex === 'issue'">{{ record.plan || '可勾选' }}</template>
        <template v-else-if="numeric.has(column.dataIndex)">{{ displayDecimal(text) }}</template>
        <template v-else>{{ text ?? '—' }}</template>
      </template>
      <template #emptyText><a-empty description="没有符合条件的明细" /></template>
    </RecordTable>
    <div class="query-table-page">
      <span v-if="!preview" class="record-count">已选 {{ list.selected.length }} 条</span>
      <span v-else-if="matched.length !== rows.length" class="reason">请清除筛选，核对全部工序后再复制</span>
      <a-pagination
        v-if="hasPages"
        :current="page"
        :page-size="size"
        :total="matched.length"
        :disabled="disabled"
        :page-size-options="PAGE_SIZE_OPTIONS"
        :show-total="showTableTotal"
        size="small"
        show-size-changer
        show-quick-jumper
        show-less-items
        @change="switchPage"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, watch } from 'vue';
  import { numeric, type Line } from '/@/api/business/sample/sample-api';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useDetailPage } from '../design/detail-page';

  type Row = Line & { seq: number; issue?: string };
  const props = defineProps<{
    tableId: number;
    title: string;
    rows: Row[];
    columns: object[];
    disabled: boolean;
    preview?: boolean;
  }>();
  const emit = defineEmits<{ pick: [selected: number[]]; complete: [visible: boolean]; anchors: [keys?: readonly string[]] }>();
  const source = computed(() => props.rows);
  const { detailTable, page, size, matched, hasPages, localPage, switchPage, queryChanged, syncRows } = useDetailPage(source);
  // 排期转单预览按权限省略主键；行号始终取原始顺序，与表头排序和页码无关。
  const key = (row: Row) => row.id ?? row.seq;
  const list = useRecordList(() => props.rows, {
    key,
    disabled: () => props.disabled,
    open: toggle,
  });
  function toggle(row: Row) {
    if (props.preview || row.issue || props.disabled) return;
    const id = key(row);
    const keys = list.table.rowSelection.selectedRowKeys;
    selection.value.onChange(keys.includes(id) ? keys.filter((current) => current !== id) : [...keys, id]);
  }
  const selection = computed(() => ({
    ...list.table.rowSelection,
    preserveSelectedRowKeys: true,
    getCheckboxProps: (row: Row) => ({ disabled: props.disabled || !!row.issue, 'aria-label': '选择第 ' + row.seq + ' 行', title: row.issue }),
    onChange(keys: (string | number)[]) {
      const enabled = new Set(matched.value.filter((row) => !row.issue).map(key));
      list.table.rowSelection.onChange(keys.filter((id) => enabled.has(id)));
    },
  }));
  function sync(rows: Row[]) {
    syncRows(rows);
    if (props.preview) emit('complete', rows.length === props.rows.length);
  }
  watch(
    () => list.selected,
    (rows) => {
      if (!props.preview)
        emit(
          'pick',
          rows.filter((row) => !row.issue).map((row) => row.seq)
        );
    }
  );
</script>

<style scoped>
  .import-lines {
    min-width: 0;
  }
  .reason {
    color: var(--ant-color-warning-text);
    overflow-wrap: anywhere;
  }
</style>
