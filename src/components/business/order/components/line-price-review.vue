<template>
  <a-modal
    :open="true"
    :title="byRate ? '按' + documentName + '量换算供应商数量和单价' : '按物料档案更新' + documentName + '单价'"
    :width="byRate ? 1320 : 1030"
    :mask-closable="false"
    :body-style="{ maxHeight: 'calc(100dvh - 170px)', overflow: 'auto' }"
    centered
    @cancel="cancel"
  >
    <div class="price-review">
      <div class="context">
        <span>整单 {{ source.total }} 行，{{ source.fromSelection ? '原表勾选' : '当前筛选' }} {{ source.rows.length }} 行</span>
        <a-radio-group :value="overwrite" :disabled="busy || stale" button-style="solid" @change="changeMode($event.target.value)">
          <a-radio-button :value="false">仅补空值</a-radio-button>
          <a-radio-button :value="true">允许覆盖原值</a-radio-button>
        </a-radio-group>
      </div>
      <p v-if="byRate">供应商数量 = {{ documentName }}量 ÷ 换算率。供应商单价 = 明细单价 × 换算率。箭头前为原值，后为换算值，最多保留 8 位小数。</p>
      <p v-else>取{{ fabric ? '面料' : '辅料' }}档案的采购价。请核对单位和币种，本次不换汇，也不套用供应商阶梯价。</p>
      <a-alert v-if="stale" type="warning" show-icon :message="stale" />
      <div v-else-if="loading" class="loading" role="status"><a-spin />正在读取物料档案采购价…</div>
      <template v-else>
        <a-alert v-if="failed || verifyError" type="warning" show-icon :message="verifyError || failed + ' 个物料档案读取失败，相关行不会修改。'">
          <template #action><a-button :disabled="checking" @click="refresh(false)">重新预览</a-button></template>
        </a-alert>
        <RecordTable
          @column-visibility="rowAnchors.changed"
          ref="detailTable"
          :table-id="(byRate ? TABLE_ID_CONST.ORDER_RATE_REVIEW : TABLE_ID_CONST.ORDER_PRICE_REVIEW)[source.kind]"
          :columns="[...columns, ...itemFields]"
          :data-source="rows"
          :local-page="localPage"
          row-key="key"
          :row-selection="selection"
          :custom-row="list.customRow"
          :pagination="false"
          :scroll="{ x: 'max-content', y: 'clamp(146px, calc(100dvh - 440px), 440px)' }"
          size="small"
          bordered
          empty-hint="请调整表头筛选条件"
          @query-change="queryChanged"
          @local-rows="syncRows"
        >
          <template #action>
            <a-button :disabled="checking || !available.size || selected.length === available.size" @click="checked = [...available]">
              全选可改行（{{ available.size }}）
            </a-button>
            <a-button :disabled="checking || !checked.length" @click="checked = []">清空已选</a-button>
            <span class="summary" role="status">将覆盖 {{ replacements }} 行、补空 {{ selected.length - replacements }} 行</span>
          </template>
          <template #bodyCell="{ column, record }">
            <a-tag v-if="column.dataIndex === 'status' && record.patch" :color="record.replaces ? 'orange' : 'green'">{{ record.status }}</a-tag>
            <template v-else-if="column.dataIndex === 'item'">
              <div v-if="record.item">{{ record.item }}</div>
              <span v-if="record.variant" class="summary">{{ record.variant }}</span>
              <span v-if="!record.item && !record.variant">—</span>
            </template>
            <template v-else-if="byRate && (column.dataIndex === 'newQty' || column.dataIndex === 'newPrice')">
              <span class="summary">{{ displayDecimal(column.dataIndex === 'newQty' ? record.supplierQty : record.supplierPrice) }} → </span>
              <span :class="{ changed: changed(record, column.dataIndex) }">{{ displayDecimal(record[column.dataIndex]) }}</span>
            </template>
            <span v-else :class="{ changed: changed(record, column.dataIndex) }">{{ column.headerValue(record) || '—' }}</span>
          </template>
        </RecordTable>
        <div class="query-table-page">
          <span>已选 {{ selected.length }} 行，保存单据后生效。</span>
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
          <span v-else>共 {{ matched.length }} 行</span>
        </div>
      </template>
    </div>
    <template #footer>
      <a-space wrap class="review-footer">
        <a-button @click="cancel">取消</a-button>
        <a-button type="primary" :loading="checking" :disabled="busy || !!stale || !!verifyError || !selected.length" @click="apply">
          {{ checking ? '正在核对版本' : (byRate ? '换算所选' : '更新所选单价') + '（' + selected.length + '）' }}
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useLineItems } from '/@/components/business/order/reference-columns';
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { errorReporter } from '/@/lib/error-reporter';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { previewLine, readPrices, type ArchivePrice, type LinePatch, type LineReview, type ReviewRow } from '/@/components/business/order/components/line-price-review';

  const props = defineProps<{ source: LineReview }>();
  const emit = defineEmits<{ cancel: []; confirm: [changes: LinePatch[]] }>();
  const source = props.source;
  const byRate = source.mode === 'rate';
  const fabric = source.kind === 'fabricRequisition' || source.kind === 'fabricPurchase';
  const documentName = source.kind.endsWith('Requisition') ? '申购' : '采购';
  const loading = ref(!byRate);
  const checking = ref(false);
  const busy = computed(() => loading.value || checking.value);
  const stale = ref('');
  const verifyError = ref('');
  const failed = ref(0);
  const prices = shallowRef(new Map<string, ArchivePrice>());
  const overwrite = ref(false);
  const checked = ref<string[]>([]);
  const rows = computed(() => source.rows.map((row) => previewLine(row, source.mode, overwrite.value, row.itemId ? prices.value.get(row.itemId) : undefined)));
  const { detailTable, matched, page, size, localPage, hasPages, switchPage, queryChanged, syncRows } = useDetailPage(rows, checked, (row) => row.key);
  const available = computed(() => new Set(matched.value.filter((row) => row.patch).map((row) => row.key)));
  const selected = computed(() => {
    const keys = new Set(checked.value);
    return matched.value.filter((row) => row.patch && keys.has(row.key));
  });
  const replacements = computed(() => selected.value.filter((row) => row.replaces).length);
  const list = useRecordList(() => matched.value.slice((page.value - 1) * size.value, page.value * size.value), {
    key: (row) => row.key,
    disabled: () => busy.value,
    open(row) {
      if (!available.value.has(row.key)) return;
      checked.value = checked.value.includes(row.key) ? checked.value.filter((key) => key !== row.key) : [...checked.value, row.key];
    },
  });
  const selection = computed(() => ({
    selectedRowKeys: checked.value,
    preserveSelectedRowKeys: true,
    getCheckboxProps: (row: ReviewRow) => ({ disabled: busy.value || !row.patch }),
    onChange(keys: string[]) {
      if (!busy.value) checked.value = [...new Set(keys.filter((key) => available.value.has(key)))];
    },
  }));
  function changeMode(value: boolean) {
    if (busy.value || overwrite.value === value) return;
    overwrite.value = value;
    queryChanged();
  }

  function column(title: string, key: keyof ReviewRow, width: number, numeric = false, required = false) {
    return {
      title, dataIndex: key, width, align: numeric ? 'right' : 'left', configurable: !required,
      ...detailHeader<ReviewRow>(numeric, (row) => row[key]),
    };
  }
  // 筛选可匹配原值或换算值，排序按换算结果的小数精度比较。
  function comparison(title: string, key: 'newQty' | 'newPrice') {
    const old = key === 'newQty' ? 'supplierQty' : 'supplierPrice';
    return {
      ...column(title, key, 162, true, true),
      headerValue: (row: ReviewRow) => displayDecimal(row[old]) + ' → ' + displayDecimal(row[key]),
      headerCompare: (left: unknown, right: unknown) => compareNumber(String(left).split(' → ')[1], String(right).split(' → ')[1]),
    };
  }
  const columns = computed(() => [
    column('原行', 'position', 70, true, true),
    ...(['itemCode', 'itemName', 'spec', 'colorCode', 'color'].some(source.view) ? [{
      ...column('物料 / 规格', 'item', 188, false, true),
      headerValue: (row: ReviewRow) => [row.item, row.variant].filter(Boolean).join(' '),
    }] : []),
    column('处理', 'status', 146, false, true),
    ...(byRate && source.view('supplierUnit') && source.view('unitName') ? [{
      ...column('单位 / 供方', 'unitName', 130),
      headerValue: (row: ReviewRow) => (row.unitName || '—') + ' / ' + (row.supplierUnit || '—'),
    }] : source.view('unitName') ? [column('单位', 'unitName', 96)]
      : byRate && source.view('supplierUnit') ? [column('供应商单位', 'supplierUnit', 126)] : []),
    ...(source.view('quantity') ? [column(documentName + '量', 'quantity', 104, true)] : []),
    ...(source.view('price') ? [column(byRate ? '明细单价' : '原单价', 'price', 110, true, true)] : []),
    ...(byRate ? [
      column('换算率', 'unitRate', 100, true, true),
      comparison('供应商数量', 'newQty'),
      ...(source.view('price') && source.view('supplierPrice') ? [comparison('供应商单价', 'newPrice')] : []),
    ] : [column('档案采购价', 'newPrice', 134, true, true)]),
  ]);
  function changed(row: ReviewRow, field: string) {
    if (field === 'newQty') return !!row.patch?.values.supplierQty;
    return field === 'newPrice' && !!(row.patch?.values.price || row.patch?.values.supplierPrice);
  }

  let cancelled = false;
  const active = () => !cancelled && source.active();
  function cancel() {
    cancelled = true;
    emit('cancel');
  }
  onBeforeUnmount(() => { cancelled = true; });
  async function fetch(rows: ReviewRow[] | LineReview['rows']) {
    return readPrices(rows, source.load, active, (error) => errorReporter.captureError(error));
  }
  async function refresh(preselect: boolean) {
    if (!active() || checking.value) return;
    verifyError.value = '';
    queryChanged();
    detailTable.value?.reset?.();
    if (!byRate) {
      loading.value = true;
      const result = await fetch(source.rows);
      if (!active()) return;
      prices.value = result.prices;
      failed.value = result.failed;
      loading.value = false;
    }
    if (preselect) checked.value = rows.value.filter((row) => row.patch).map((row) => row.key);
  }
  onMounted(() => refresh(source.fromSelection));
  const changedDraft = '明细、单据版本或权限已变化。请关闭预览，核对原单后重试。';
  async function apply() {
    if (!active() || busy.value || stale.value || verifyError.value || !selected.value.length) return;
    if (!source.unchanged()) return void (stale.value = changedDraft);
    const targets = selected.value;
    checking.value = true;
    try {
      if (!byRate) {
        const result = await fetch(targets);
        if (!active()) return;
        if (result.failed) return void (verifyError.value = '未能复核全部档案，未修改任何明细。');
        for (const [id, latest] of result.prices) {
          const previous = prices.value.get(id);
          if (previous?.version !== latest.version || displayDecimal(previous.purchasePrice) !== displayDecimal(latest.purchasePrice)) {
            verifyError.value = '档案版本或单价已变化。请重新预览、核对价格。';
            return;
          }
        }
      }
      if (!active()) return;
      const valid = await source.checkOrder();
      if (!active()) return;
      if (!valid || !source.unchanged()) return void (stale.value = changedDraft);
      if (targets.length !== selected.value.length || targets.some((row, i) => row !== selected.value[i])) return;
      emit('confirm', targets.map((row) => row.patch!));
    } catch (error) {
      if (!active()) return;
      errorReporter.captureError(error);
      verifyError.value = '未能复核单据版本，未修改任何明细。';
    } finally {
      checking.value = false;
    }
  }
  const rowAnchors = useReferenceAnchors();
  const itemFields = useLineItems<ReviewRow>(source.kind, () => rows.value, row => row.itemId,
    () => source.active() && rowAnchors.visible('item') && source.view('itemId') && (source.view('itemCode') || source.view('itemName')));
</script>

<style scoped>
  .price-review { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
  .context, .loading { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
  .loading { min-height: 132px; justify-content: center; }
  .review-footer { display: flex; justify-content: flex-start; }
  .price-review p, .summary { margin: 0; color: var(--di-secondary); }
  .price-review :deep(.table-btn-block) { margin: 0; }
  .price-review :deep(.ant-table-cell) { overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
  .changed { color: var(--di-link); font-weight: 600; }
</style>
