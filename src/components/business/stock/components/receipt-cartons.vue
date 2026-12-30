<template>
  <a-modal open title="按箱试算入库件数" width="min(1160px, 96vw)" :mask-closable="false" @cancel="emit('close')">
    <div class="carton-preview">
      <p>按每行的箱数 × 每箱件数计算。应用只改入库件数，保留原批号、货位和实收匹数。箱数和配比仅用于本次试算。</p>
      <RecordTable
        @column-visibility="rowAnchors.changed"
        ref="detailTable"
        :table-id="TABLE_ID_CONST.BUSINESS.STOCK_RECEIPT_CARTON_PREVIEW"
        row-key="key"
        :columns="columns"
        :data-source="rows"
        :local-page="localPage"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'clamp(144px, 35dvh, 420px)' }"
        size="small"
        bordered
        @local-rows="syncRows"
        @query-change="queryChanged"
      >
        <template #action>
          <strong>已选 {{ rows.length }} 行</strong>
          <DecimalNumber
            v-model:value="common"
            aria-label="统一箱数"
            placeholder="统一箱数"
            :controls="false"
            class="boxes"
          />
          <a-button :disabled="!cartonInteger(common) || !blank.length" @click="fill">填入空白箱数（{{ blank.length }}）</a-button>
          <a-button v-if="detailTable?.hasQuery" @click="detailTable.reset()">重置筛选</a-button>
        </template>
        <template #bodyCell="{ record, column }">
          <template v-if="column.dataIndex === 'boxes' || column.dataIndex === 'perBox'">
            <DecimalNumber
              :value="input(record.key, column.dataIndex)"
              :aria-label="'第 ' + record.position + ' 行' + column.title"
              :controls="false"
              class="amount"
              :status="invalid(record.key, column.dataIndex) ? 'error' : undefined"
              @update:value="change(record.key, column.dataIndex, $event)"
            />
          </template>
          <template v-else-if="column.dataIndex === 'quantity'">
            <strong :class="{ changed: record.changed }">{{ displayDecimal(record.quantity) }}</strong>
            <div v-if="record.excess" class="warning">同报工合计超参考量 {{ record.excess }} 件</div>
          </template>
          <template v-else-if="column.dataIndex === 'limit'">
            {{ displayDecimal(record.limit) }}
            <div v-if="record.reserved && record.reserved !== '0'" class="note">未选行已填 {{ record.reserved }} 件</div>
          </template>
          <template v-else-if="column.dataIndex === 'original'">{{ displayDecimal(record.original) }}</template>
          <span v-else class="label">{{ record[column.dataIndex] || '—' }}</span>
        </template>
        <template #emptyText>没有匹配的入库行，请重置筛选。</template>
      </RecordTable>
      <div v-if="hasPages" class="query-table-page">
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
      <p class="note">
        <template v-if="hasLimits">参考量取自最近选报工时的可入库量，已合计同报工各拆行。空白表示没有参考量。</template>
        可入库量及交接限额以保存时复核为准。
      </p>
      <p v-if="hidden" role="status" class="warning">筛选隐藏了 {{ hidden }} 行。请重置筛选，核对全部明细后再应用。</p>
      <p v-else-if="plan.issue" role="status">{{ plan.issue }}</p>
      <p v-else-if="over" role="status" class="warning">部分报工的合计件数超过参考量，请核对各行数量。</p>
      <p v-else-if="!plan.changes.length" role="status">件数未变化。</p>
    </div>
    <template #footer>
      <a-space wrap class="actions">
        <a-button @click="emit('close')">取消</a-button>
        <a-button type="primary" :disabled="!applicable" @click="apply">
          {{ plan.changes.length ? (replace ? '确认替换 ' : '填入 ') + plan.changes.length + ' 行件数' : '应用试算结果' }}
        </a-button>
        <strong v-if="showTotal && !plan.issue">已选合计 {{ plan.total }} 件</strong>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, ref } from 'vue';
  import { canView } from '/@/api/business/stock/stock-api';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { displayDecimal } from '/@/lib/decimal';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { cartonInteger, cartonPreview, type CartonInput, type CartonSource } from '/@/components/business/stock/components/receipt-cartons';

  const props = defineProps<{ sources: CartonSource[]; showTotal: boolean }>();
  const emit = defineEmits<{ close: []; apply: [entries: CartonInput[]] }>();
  const common = ref<string | null>(null);
  const inputs = ref(new Map<string, CartonInput>(props.sources.map(({ key }) => [key, { key, boxes: null, perBox: null }])));
  const plan = computed(() => cartonPreview(props.sources, [...inputs.value.values()]));
  const rows = computed(() => plan.value.rows);
  type Row = (typeof rows.value)[number];
  const { detailTable, page, size, matched, hasPages, localPage, switchPage, queryChanged, syncRows } = useDetailPage(rows);
  const hidden = computed(() => rows.value.length - matched.value.length);
  const hasLimits = computed(() => props.sources.some((row) => !!row.limit));
  const over = computed(() => rows.value.some((row) => row.excess));
  const replace = computed(() => plan.value.changes.some((row) => !!row.original));
  const applicable = computed(() => !hidden.value && !plan.value.issue && !!plan.value.changes.length);
  const blank = computed(() => matched.value.filter((row) => !inputs.value.get(row.key)?.boxes));
  function input(key: string, field: 'boxes' | 'perBox') {
    return inputs.value.get(key)?.[field];
  }
  function invalid(key: string, field: 'boxes' | 'perBox') {
    const value = input(key, field);
    return !!value && !cartonInteger(value);
  }
  function change(key: string, field: 'boxes' | 'perBox', value: string | null) {
    const entry = inputs.value.get(key);
    if (entry) entry[field] = value;
  }
  function fill() {
    if (!cartonInteger(common.value)) return;
    for (const row of blank.value) change(row.key, 'boxes', common.value);
  }
  function apply() {
    if (applicable.value) emit('apply', [...inputs.value.values()]);
  }
  function amount(key: 'boxes' | 'perBox' | 'quantity' | 'original' | 'limit', title: string, width: number) {
    const editable = key === 'boxes' || key === 'perBox';
    return {
      dataIndex: key, title, width, align: 'right', configurable: !editable && key !== 'quantity',
      ...detailHeader(true, (row: Row) => editable ? inputs.value.get(row.key)?.[key] : row[key]),
    };
  }
  // 只读投影与试算行分离。报工和签收派工按各自的真实单头主键取数，货位使用原行货位键。
  const rowAnchors = useReferenceAnchors();
  function reference(source: string, label: string, field: 'progressId' | 'styleId' | 'skuId' | 'binId' | 'dispatchId') {
    // 款号和规格共用一套扩展，仅对缺少款号键的原行使用规格键。
    const anchor = field === 'styleId' || field === 'skuId' ? 'product' : field === 'progressId' ? 'report' : 'destination';
    const id = (row: CartonSource) => field === 'skuId' && row.styleId ? undefined : row[field];
    return useReferenceFields<Row>({
      source, label, slot: field, view: 'detail',
      enabled: () => rowAnchors.visible(anchor) && canView('selfin', field) && props.sources.some((row) => !!id(row)),
      rows: () => rows.value,
      id,
    }).columns;
  }
  const reportColumns = reference('supplyProgress', '生产报工', 'progressId');
  const itemColumns = reference('productItem', '款号', 'styleId');
  const skuColumns = reference('productBarcode', '规格', 'skuId');
  const binColumns = reference('basicLocation', '货位', 'binId');
  const dispatchColumns = reference('dispatchJob', '签收交接单', 'dispatchId');
  // 历史行可能只保存授权键。保留可隐藏的原列，空名称沿用“—”，不从批号或相邻行补名。
  const showProduct = computed(() => props.sources.some(row => row.product ||
    (row.styleId && canView('selfin', 'styleId')) || (row.skuId && canView('selfin', 'skuId'))));
  const showDestination = computed(() => props.sources.some(row => row.destination ||
    (row.binId && canView('selfin', 'binId')) || (row.dispatchId && canView('selfin', 'dispatchId'))));
  const columns = computed(() => [
    { dataIndex: 'position', title: '原行号', width: 92, fixed: 'left', configurable: false, ...detailHeader(true, (row: Row) => row.position) },
    { dataIndex: 'report', title: '生产报工', width: 164, configurable: false },
    ...(showProduct.value ? [{ dataIndex: 'product', title: '款号与规格', width: 200 }] : []),
    amount('original', '原件数', 106),
    amount('boxes', '箱数', 106),
    amount('perBox', '每箱件数', 126),
    amount('quantity', '试算件数', 122),
    ...(hasLimits.value ? [amount('limit', '报工参考量', 132)] : []),
    ...(showDestination.value ? [{ dataIndex: 'destination', title: '货位与批次', width: 185 }] : []),
    ...reportColumns.value,
    ...itemColumns.value,
    ...skuColumns.value,
    ...binColumns.value,
    ...dispatchColumns.value,
  ]);
</script>

<style scoped lang="less">
  .carton-preview {
    min-width: 0;
    max-height: 65dvh;
    overflow-y: auto;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
    p { margin: 8px 0; }
  }
  .amount { width: 100%; }
  .boxes { width: 110px; }
  .note { color: var(--di-secondary); }
  .warning { color: var(--di-danger); }
  .changed { color: var(--di-link); }
  .label { white-space: normal; overflow-wrap: anywhere; }
  .actions { display: flex; justify-content: flex-start; }
</style>
