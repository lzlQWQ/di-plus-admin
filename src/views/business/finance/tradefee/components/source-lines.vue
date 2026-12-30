<template>
  <RecordSection
    child
    :title="itemized ? labels.invoiceItems : invoice ? '合票货品' : '分摊批次'"
    :data-change-field="itemized ? 'invoiceItems' : invoice ? 'invoiceLines' : 'allocations'"
  >
    <template #meta>
      <span role="status">{{
        visible.length === rows.length ? '共 ' + rows.length + ' 行' : '显示 ' + visible.length + ' / ' + rows.length + ' 行'
      }}</span>
      <span v-if="invoice && rows.length">合计数量 {{ displayDecimal(combinedQuantity(rows)) }} {{ showUnit ? rows[0].unit : '' }}</span>
      <span v-else-if="rows.length">{{ volumeSummary }}</span>
      <template v-if="itemized && rows.length">
        <span class="customer">{{ rows[0].customerName }} · {{ rows[0].currencyCode }}</span>
        <span class="total">合计金额 {{ itemized.total ?? '—' }}</span>
        <span v-if="itemized.differences">价差 {{ itemized.differences }} 行</span>
      </template>
    </template>
    <RecordTable
      @column-visibility="rowAnchors.changed"
      ref="table"
      :table-id="
        itemized
          ? TABLE_ID_CONST.BUSINESS.TRADE_INVOICE_ITEMS
          : invoice
          ? TABLE_ID_CONST.BUSINESS.TRADE_FEE_INVOICE_LINES
          : TABLE_ID_CONST.BUSINESS.TRADE_FEE_ALLOCATIONS
      "
      :row-key="keyOf"
      :data-source="rows"
      :columns="columns"
      :row-selection="readonly ? undefined : selection"
      :pagination="false"
      :scroll="{ x: 'max-content', y: 'clamp(196px, 38dvh, 420px)' }"
      :empty-hint="
        itemized ? '可跨出库单勾选同客户、同币种、同单位的货品' : invoice ? '可一次勾选同一张出库单的多条货品' : '可一次勾选多个入库批次，再填写体积'
      "
      :pin-leading="['seq', 'sourceNumber']"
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
        <template v-if="itemized && visible.length">
          <a-button class="price-jump" type="link" :disabled="busy" @click="jump('declarePrice')">定位申报价</a-button>
          <a-button v-if="showRemark" class="price-jump" type="link" :disabled="busy" @click="jump('remark')">定位差异说明</a-button>
        </template>
        <a-button v-if="table?.hasQuery" @click="reset">查看全部并恢复原序</a-button>
      </template>
      <template #bodyCell="{ column, record, text }">
        <template v-if="column.dataIndex === 'seq'">{{ positions.get(keyOf(record)) }}</template>
        <template v-else-if="column.dataIndex === 'price' || column.dataIndex === 'quantity'">{{ displayDecimal(text) }}</template>
        <template v-else-if="column.dataIndex === 'allocation'">{{ displayDecimal(shares.get(record.sourceId)) }}</template>
        <template v-else-if="itemized && column.dataIndex === 'amount'">{{ itemized.amounts.get(record.sourceLineId) ?? '—' }}</template>
        <div v-else-if="itemized && column.dataIndex === 'declarePrice'" data-field="declarePrice">
          <DecimalNumber
            :value="record.declarePrice"
            :disabled="!editPrice || busy"
            :min="0"
            :controls="false"
            :aria-label="record.sourceNumber + ' 申报价'"
            style="width: 100%"
            @update:value="edit(record, 'declarePrice', $event)"
          />
        </div>
        <div v-else-if="itemized && showRemark && column.dataIndex === 'remark'" data-field="remark">
          <a-textarea
            :value="record.remark"
            :disabled="!editRemark || busy"
            :maxlength="500"
            :auto-size="{ minRows: 1, maxRows: 4 }"
            :placeholder="different(record) ? '核价前请说明价差' : ''"
            :aria-label="record.sourceNumber + ' 差异说明'"
            @update:value="edit(record, 'remark', $event)"
          />
        </div>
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
    <div v-if="invoice && !readonly && rows.length && invoiceQuantityIssue(rows)" class="note" role="status">{{ invoiceQuantityIssue(rows) }}</div>
    <div v-if="itemized" class="note">
      <span v-if="visible.length < rows.length">合计和保存范围包含筛选隐藏的明细。</span>
      <span v-if="!readonly">选 2 至 50 行。</span>各行按数量乘申报价四舍五入到分后合计。
      <span v-if="itemized.invalid">{{ itemized.invalid.message }}</span>
      <span v-else-if="itemized.missing">{{ itemized.missing.message }}</span>
    </div>
    <div v-else-if="!readonly" class="note">
      {{ invoice ? '同一出库单选 2 至 50 行，单位和出库价须一致。' : '选 2 至 50 批，按各批体积生成独立费用单。试算覆盖全部批次。' }}
    </div>
  </RecordSection>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, ref, shallowRef, watch } from 'vue';
  import Decimal from 'decimal.js';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import type { Id } from '/@/types/id';
  import { combinedQuantity, labels, type InvoiceItem } from '/@/api/business/finance/tradefee/tradefee-model';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import type { previewInvoice } from '/@/views/business/finance/tradefee/components/invoice-items';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { invoiceQuantityIssue, sourceKey, sourceLimit } from '/@/views/business/finance/tradefee/components/source-selection';
  import { useTradeSources } from '/@/views/business/finance/tradefee/components/source-fields';

  type Line = InvoiceItem & { volume?: string };
  const props = defineProps<{
    rows: Line[];
    invoice: boolean;
    readonly: boolean;
    busy: boolean;
    showUnit: boolean;
    shares: Map<Id, string>;
    itemized?: ReturnType<typeof previewInvoice>;
    editPrice?: boolean;
    editRemark?: boolean;
    showRemark?: boolean;
  }>();
  const emit = defineEmits<{
    add: [];
    remove: [rows: Line[]];
    volume: [row: Line, value?: string];
    edit: [row: Line, key: 'declarePrice' | 'remark', value?: string];
  }>();
  const keyOf = (row: Line) => sourceKey(row, props.invoice);
  const table = ref<{ reset(): void; hasQuery: boolean; focusRow(key: Id, field: string, focus?: boolean): Promise<boolean> }>();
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
  const different = (row: Line) => !!row.declarePrice && compareNumber(row.declarePrice, row.price) !== 0;
  function edit(row: Line, key: 'declarePrice' | 'remark', value: string | null) {
    if (!props.itemized || props.busy || !props.rows.includes(row)) return;
    if (key === 'declarePrice' ? !props.editPrice : !props.editRemark || !props.showRemark) return;
    emit('edit', row, key, value ?? undefined);
  }
  const rowAnchors = useReferenceAnchors();
  const referenceColumns = useTradeSources(
    () => props.rows, () => props.invoice ? '出口发票' : '进口费用', () => !!props.itemized, false,
    () => !!props.rows.length && rowAnchors.visible('sourceNumber')
  );
  const columns = computed(() => [
    { title: '行号', dataIndex: 'seq', width: 54, align: 'center', headerQuery: false },
    { title: labels.sourceNumber, dataIndex: 'sourceNumber', width: 184, configurable: false },
    { title: props.invoice ? '货品' : '入库批次', dataIndex: 'goods', width: props.invoice ? 184 : 150 },
    { title: labels.quantity, dataIndex: 'quantity', width: 118, align: 'right', ...detailHeader<Line>(true, (row) => row.quantity) },
    ...(props.invoice
      ? [
          ...(props.showUnit && !props.itemized ? [{ title: '单位', dataIndex: 'unit', width: 88 }] : []),
          { title: labels.price, dataIndex: 'price', width: 116, align: 'right', ...detailHeader<Line>(true, (row) => row.price) },
          ...(props.itemized
            ? [
                {
                  title: '申报价 *',
                  dataIndex: 'declarePrice',
                  width: 158,
                  configurable: false,
                  align: 'right',
                  ...detailHeader<Line>(true, (row) => row.declarePrice),
                },
                {
                  title: '行金额',
                  dataIndex: 'amount',
                  width: 136,
                  align: 'right',
                  ...detailHeader<Line>(true, (row) => props.itemized?.amounts.get(row.sourceLineId!)),
                },
                ...(props.showRemark ? [{ title: '差异说明', dataIndex: 'remark', width: 220, configurable: false }] : []),
              ]
            : []),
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
    ...referenceColumns.value,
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
  const hidden = computed(() => visible.value.length < props.rows.length);
  // 窄屏横向定位，不清掉用户正在使用的查排。优先定位可见范围内需核对的行。
  function jump(field: 'declarePrice' | 'remark') {
    if (props.busy || !props.itemized || (field === 'remark' && !props.showRemark)) return;
    const target = [props.itemized.invalid, props.itemized.missing].find(
      (issue) => issue?.field === field && visible.value.includes(issue.row)
    )?.row ?? visible.value[0];
    if (target) void table.value?.focusRow(keyOf(target), field, field === 'declarePrice' ? !!props.editPrice : !!props.editRemark);
  }
  function locate(row: Line, field: string) {
    reset();
    void table.value?.focusRow(keyOf(row), field, field === 'declarePrice' ? props.editPrice : props.editRemark);
  }
  watch(
    () => props.rows.length,
    (count, previous) => {
      if (count > previous || !count) reset();
    }
  );
  // 新建保存后来源不可增删，保留原有表头排序与筛选，清掉只在选源时有效的勾选。
  watch(() => props.readonly, () => {
    checked.value = [];
    snapshot.value = undefined;
  });
  defineExpose({ reset, hidden, locate });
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
  .customer {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .price-jump {
    padding-inline: 4px;
  }
  @container (min-width: 1240px) {
    .price-jump {
      display: none;
    }
  }
  .total {
    font-weight: 600;
    color: var(--di-text);
    font-variant-numeric: tabular-nums;
  }
</style>
