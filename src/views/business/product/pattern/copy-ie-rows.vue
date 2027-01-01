<template>
  <RecordTable
    ref="detailTable"
    :table-id="TABLE_ID_CONST.BUSINESS[pick ? 'PRODUCT_PATTERN_COPY_SOURCE' : 'PRODUCT_PATTERN_COPY_TARGET']"
    row-key="id"
    :columns="cells"
    :row-selection="selection"
    :data-source="rows"
    :local-page="localPage"
    :pagination="false"
    :scroll="{ x: 'max-content', y: 'clamp(126px, 28dvh, 360px)' }"
    size="small"
    bordered
    @query-change="queryChanged"
    @local-rows="syncRows"
  >
    <template #action>
      <strong>{{ pick ? '来源动作' : '目标原动作' }} {{ rows.length }} 行</strong>
      <a-button v-if="detailTable?.hasQuery" :disabled="disabled" @click="detailTable.reset()">重置筛选</a-button>
      <template v-if="pick">
        <a-select
          aria-label="勾选节点组"
          placeholder="勾选节点组"
          :value="undefined"
          :options="groups"
          :disabled="disabled || filtered"
          :dropdown-match-select-width="false"
          show-search
          option-filter-prop="label"
          class="chooser"
          @select="chooseNode"
        />
        <a-button :disabled="disabled || filtered" @click="chooseAll">选中全部</a-button>
        <a-button :disabled="disabled || !checked.length" @click="checked = []">清空勾选</a-button>
        <span v-if="filtered">筛选时只可逐行勾选</span>
      </template>
    </template>
    <template #bodyCell="{ record, column }">
      {{ render(record, column.dataIndex) }}
    </template>
  </RecordTable>
  <div v-if="hasPages" class="query-table-page">
    <span v-if="pick">已选 {{ checked.length }} 行</span>
    <a-pagination
      :current="page"
      :page-size="size"
      :total="matched.length"
      :show-total="showTableTotal"
      :page-size-options="PAGE_SIZE_OPTIONS"
      show-size-changer
      show-quick-jumper
      show-less-items
      @change="switchPage"
    />
  </div>
</template>

<script setup lang="ts">
  import { computed, watch } from 'vue';
  import { displayDecimal } from '/@/lib/decimal';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { columns, labels, nodeGroups, units } from '/@/constants/business/product/pattern/pattern-const';
  import type { IeRow } from '/@/constants/business/product/pattern/copy-ie';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ rows: IeRow[]; pick?: boolean; disabled: boolean; checked?: Id[] }>();
  const emit = defineEmits<{ 'update:checked': [ids: Id[]]; filtered: [value: boolean] }>();
  const records = computed(() => props.rows);
  const checked = computed({
    get: () => props.checked ?? [],
    set: (next: Id[]) => { if (props.pick && !props.disabled) emit('update:checked', next); },
  });
  const { detailTable, page, size, matched, hasPages, localPage, switchPage, queryChanged, syncRows } =
    useDetailPage<IeRow>(records, checked, (line) => line.id);
  const filtered = computed(() => matched.value.length !== records.value.length || !!detailTable.value?.allColumnsHidden);
  // 对照表筛掉的原行不能随整组替换一起删除。只有全部原行可见时才可确认覆盖。
  watch(filtered, (value) => { if (!props.pick) emit('filtered', value); }, { immediate: true, flush: 'sync' });
  const groups = computed(() => nodeGroups(props.rows));
  const selection = computed(() => props.pick ? {
    selectedRowKeys: checked.value,
    preserveSelectedRowKeys: true,
    getCheckboxProps: () => ({ disabled: props.disabled }),
    onChange: (values: Id[]) => { checked.value = values; },
  } : undefined);
  const decimals = new Set(['frequency', 'seconds', 'rate', 'standardSeconds', 'price']);
  type Key = typeof columns.actions[number] | 'nodeApproved';

  function chooseNode(key: unknown) {
    if (props.disabled || filtered.value) return;
    const node = groups.value.find((group) => group.value === key)?.node;
    if (!node) return;
    const prior = new Set(checked.value);
    checked.value = props.rows.filter((row) => row.node === node || prior.has(row.id)).map((row) => row.id);
  }
  function chooseAll() {
    if (!props.disabled && !filtered.value) checked.value = props.rows.map((row) => row.id);
  }
  function render(row: IeRow, key: Key) {
    if (key === 'nodeApproved') return row.nodeApproved ? '已审' : '未审';
    if (key === 'rateUnit') return units.find((unit) => unit.value === row.rateUnit)?.desc ?? '—';
    return decimals.has(key) ? displayDecimal(row[key]) : row[key] ?? '—';
  }
  const cells = ([...columns.actions, 'nodeApproved'] as Key[]).map((key) => ({
    title: labels[key],
    dataIndex: key,
    width: ['node', 'operation', 'motion'].includes(key) ? 148 : 114,
    configurable: !['sequence', 'node', 'operation', 'motion'].includes(key),
    align: decimals.has(key) ? 'right' : 'left',
    ...detailHeader(decimals.has(key), (row: IeRow) => render(row, key)),
  }));
</script>

<style scoped>
  .chooser {
    width: 164px;
  }
</style>
