<template>
  <RecordSection child :title="invoice ? '合票货品' : '分摊批次'" :data-change-field="invoice ? 'invoiceLines' : 'allocations'">
    <template #meta>
      <span role="status">{{
        visible.length === rows.length ? '共 ' + rows.length + ' 行' : '显示 ' + visible.length + ' / ' + rows.length + ' 行'
      }}</span>
      <span v-if="invoice && rows.length">合计数量 {{ displayDecimal(combinedQuantity(rows)) }} {{ showUnit ? rows[0].unit : '' }}</span>
      <span v-else-if="rows.length">{{ volumeSummary }}</span>
    </template>
    <RecordTable
      ref="table"
      :table-id="invoice ? TABLE_ID_CONST.BUSINESS.TRADE_FEE_INVOICE_LINES : TABLE_ID_CONST.BUSINESS.TRADE_FEE_ALLOCATIONS"
      :row-key="keyOf"
      :data-source="rows"
      :columns="columns"
      :row-selection="readonly ? undefined : selection"
      :pagination="false"
      :scroll="{ x: 'max-content', y: 'clamp(196px, 38dvh, 420px)' }"
      :empty-hint="invoice ? '可一次勾选同一张出库单的多条货品' : '可一次勾选多个入库批次，再填写体积'"
      size="small"
      bordered
      class="source-lines"
      @local-rows="sync"
    >
      <template #action>
        <template v-if="!readonly">
          <a-button type="primary" :disabled="busy || rows.length >= sourceLimit" @click="emit('add')">{{
            invoice ? '添加出库货品' : '添加入库批次'
          }}</a-button>
          <a-button danger :disabled="busy || !checked.length" @click="remove"
            >移除所选{{ checked.length ? '（' + checked.length + '）' : '' }}</a-button
          >
        </template>
        <a-button v-if="table?.hasQuery" @click="reset">查看全部并恢复原序</a-button>
      </template>
      <template #bodyCell="{ column, record, text }">
        <template v-if="column.dataIndex === 'seq'">{{ positions.get(keyOf(record)) }}</template>
        <template v-else-if="column.dataIndex === 'price' || column.dataIndex === 'quantity'">{{ displayDecimal(text) }}</template>
        <template v-else-if="column.dataIndex === 'allocation'">{{ displayDecimal(shares.get(record.sourceId)) }}</template>
        <DecimalNumber
          v-else-if="column.dataIndex === 'volume'"
          :value="record.volume"
          :disabled="readonly || busy"
          :min="0"
          :precision="6"
          :controls="false"
          :aria-label="record.sourceNumber + ' 体积'"
          style="width: 100%"
          @focus="startEditing"
          @blur="snapshot = undefined"
          @update:value="volume(record, $event)"
        />
      </template>
    </RecordTable>
    <div v-if="!readonly" class="note">
      {{ invoice ? '同一出库单选 2 至 50 行，单位和出库价须一致。' : '选 2 至 50 批，按各批体积生成独立费用单。试算覆盖全部批次。' }}
    </div>
  </RecordSection>
</template>
<script setup lang="ts">
  import { computed, ref, shallowRef, watch } from 'vue';
  import Decimal from 'decimal.js';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import type { Id } from '/@/types/id';
  import { combinedQuantity, labels, type FeeSource } from '/@/api/business/finance/tradefee/tradefee-model';
  import { displayDecimal } from '/@/lib/decimal';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { sourceKey, sourceLimit } from '/@/views/business/finance/tradefee/components/source-selection';

  type Line = FeeSource & { volume?: string };
  const props = defineProps<{ rows: Line[]; invoice: boolean; readonly: boolean; busy: boolean; showUnit: boolean; shares: Map<Id, string> }>();
  const emit = defineEmits<{ add: []; remove: [rows: Line[]]; volume: [row: Line, value?: string] }>();
  const keyOf = (row: Line) => sourceKey(row, props.invoice);
  const table = ref<{ reset(): void; hasQuery: boolean }>();
  const visible = shallowRef<readonly Line[]>([]);
  const checked = ref<Id[]>([]);
  const positions = computed(() => new Map(props.rows.map((row, index) => [keyOf(row), index + 1])));
  const volumeSummary = computed(() => {
    const missing = props.rows.filter((row) => !row.volume || !/^\d{1,12}(?:\.\d{1,6})?$/.test(row.volume) || !/[1-9]/.test(row.volume));
    if (missing.length) return '待填有效体积 ' + missing.length + ' 行';
    const Volume = Decimal.clone({ precision: 30 });
    const total = props.rows.reduce((sum, row) => sum.plus(row.volume!), new Volume(0));
    return '总体积 ' + displayDecimal(total.toFixed()) + ' 立方米';
  });
  // 录入时固定参与查排的体积和试算额，失焦后应用新顺序。金额仍按完整原始草稿实时更新。
  const snapshot = shallowRef<Map<Id, { volume?: string; allocation?: string }>>();
  function startEditing() {
    if (props.busy || props.readonly) return;
    snapshot.value = new Map(props.rows.map((row) => [row.sourceId, { volume: row.volume, allocation: props.shares.get(row.sourceId) }]));
  }
  function volume(row: Line, value: string | null) {
    if (props.invoice || props.busy || props.readonly || !props.rows.includes(row)) return;
    emit('volume', row, value ?? undefined);
  }
  const columns = computed(() => [
    { title: '行号', dataIndex: 'seq', width: 54, align: 'center', headerQuery: false },
    { title: labels.sourceNumber, dataIndex: 'sourceNumber', width: 188, configurable: false },
    { title: props.invoice ? '货品' : '入库批次', dataIndex: 'goods', width: props.invoice ? 198 : 150 },
    { title: labels.quantity, dataIndex: 'quantity', width: 126, align: 'right', ...detailHeader<Line>(true, (row) => row.quantity) },
    ...(props.invoice
      ? [
          ...(props.showUnit ? [{ title: '单位', dataIndex: 'unit', width: 96 }] : []),
          { title: labels.price, dataIndex: 'price', width: 116, align: 'right', ...detailHeader<Line>(true, (row) => row.price) },
        ]
      : [
          {
            title: '体积（立方米）*',
            dataIndex: 'volume',
            width: 185,
            align: 'right',
            configurable: false,
            ...detailHeader<Line>(true, (row) => (snapshot.value ? snapshot.value.get(row.sourceId)?.volume : row.volume)),
          },
          {
            title: '分摊额',
            dataIndex: 'allocation',
            width: 132,
            align: 'right',
            ...detailHeader<Line>(true, (row) => (snapshot.value ? snapshot.value.get(row.sourceId)?.allocation : props.shares.get(row.sourceId))),
          },
        ]),
  ]);
  function sync(rows: readonly Line[]) {
    visible.value = rows;
    const allowed = new Set(rows.map(keyOf));
    checked.value = checked.value.filter((id) => allowed.has(id));
  }
  const selection = computed(() => ({
    columnWidth: 48,
    selectedRowKeys: checked.value,
    getCheckboxProps: (row: Line) => ({ disabled: props.busy, 'aria-label': '选择第 ' + positions.value.get(keyOf(row)) + ' 行' }),
    onChange(keys: Id[]) {
      if (props.busy || props.readonly) return;
      const wanted = new Set(keys);
      checked.value = visible.value.map(keyOf).filter((key) => wanted.has(key));
    },
  }));
  function remove() {
    if (props.busy || props.readonly || !checked.value.length) return;
    const wanted = new Set(checked.value);
    const rows = visible.value.filter((row) => wanted.has(keyOf(row)) && props.rows.includes(row));
    if (rows.length !== wanted.size) return;
    emit('remove', rows);
    checked.value = [];
  }
  function reset() {
    table.value?.reset();
    checked.value = [];
    snapshot.value = undefined;
  }
  watch(
    () => props.rows.length,
    (count, previous) => {
      if (count > previous || !count) reset();
    }
  );
  watch(() => props.readonly, reset);
  defineExpose({ reset });
</script>
<style scoped>
  .note {
    margin-top: 8px;
    font-size: 13px;
    color: var(--di-secondary);
  }
  .source-lines :deep(.ant-table-cell) {
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  .source-lines :deep(.ant-input-number-input) {
    text-align: right;
  }
</style>
