<template>
  <section class="quota-grid" aria-label="销售订单配货额度">
    <ReferenceValues v-if="orderId" source="salesOrder" label="销售订单" :id="orderId" :enabled="canView('allocate', 'salesLineId')" />
    <RecordTable
      @column-visibility="rowAnchors.changed"
      ref="table"
      :table-id="TABLE_ID_CONST.BUSINESS.SALES_ALLOCATION_QUOTAS"
      row-key="value"
      :columns="columns"
      :data-source="rows"
      :custom-row="list.customRow"
      :pagination="false"
      :scroll="{ x: 'max-content', y: 'clamp(144px, 25dvh, 290px)' }"
      size="small"
      bordered
      @local-rows="syncRows"
    >
      <template #action>
        <strong>销售订单 {{ rows[0]?.number }}</strong>
        <span>共 {{ rows.length }} 行 · 已配齐 {{ complete }} 行</span>
        <span v-if="excess" class="excess" role="status">超配 {{ excess }} 行</span>
        <span v-if="allowPick" class="guide">双击或回车选批</span>
        <span v-if="visible && visible.size < rows.length" class="guide">当前显示 {{ visible.size }} 行</span>
        <a-button v-if="table?.hasQuery" :disabled="disabled" @click="table.reset()">重置</a-button>
      </template>
      <template #bodyCell="{ record, column }">
        <span v-if="column.dataIndex === 'lineNo'">第 {{ record.lineNo }} 行</span>
        <span v-else-if="column.dataIndex === 'specification' || column.dataIndex === 'po'" class="spec">{{ record[column.dataIndex] || '—' }}</span>
        <template v-else-if="column.dataIndex === 'remaining'">
          <strong v-if="record.remaining.startsWith('-')" class="excess">超 {{ displayDecimal(record.remaining.slice(1)) }}</strong>
          <strong v-else-if="record.remaining === '0' && !record.incomplete" class="complete">已配齐</strong>
          <strong v-else>{{ displayDecimal(record.remaining) }}</strong>
        </template>
        <span v-else>{{ displayDecimal(record[column.dataIndex]) }}</span>
      </template>
      <template #emptyText>没有匹配的订单行，请重置筛选</template>
    </RecordTable>
    <div v-if="incomplete" class="excess" role="status">订单第 {{ incomplete.lineNo }} 行有待核对的配货数量，合计与余量仅计入已填的有效数量。</div>
  </section>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, ref, shallowRef, watch } from 'vue';
  import { canView } from '/@/api/business/stock/stock-api';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import type { AllocationQuota } from '/@/components/business/stock/components/sales-quotas';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';

  const props = defineProps<{ rows: AllocationQuota[]; value?: string; disabled: boolean; allowPick: boolean }>();
  const emit = defineEmits<{ 'update:value': [id: string | undefined]; pick: [id: string] }>();
  const table = ref<{ hasQuery: boolean; reset(): void }>();
  const visible = shallowRef<Set<string>>();
  const complete = computed(() => props.rows.filter((row) => row.remaining === '0' && !row.incomplete).length);
  const excess = computed(() => props.rows.filter((row) => row.remaining.startsWith('-')).length);
  const incomplete = computed(() => props.rows.find((row) => row.incomplete));
  const list = useRecordList(() => props.rows, {
    key: (row) => row.value,
    disabled: () => props.disabled,
    open: (row) => {
      if (!props.allowPick || (visible.value && !visible.value.has(row.value))) return;
      if (props.value !== row.value) emit('update:value', row.value);
      emit('pick', row.value);
    },
  });
  // 保存校验可以定位到原订单行。筛掉当前行后须重新选择，不能继续给隐藏行配货。
  watch(() => props.value, (id) => {
    if (id && visible.value && !visible.value.has(id)) table.value?.reset();
    list.locate(id);
  }, { immediate: true });
  watch(() => list.current?.value, (id) => {
    if (id !== props.value) emit('update:value', id);
  });
  function syncRows(rows: AllocationQuota[]) {
    visible.value = new Set(rows.map((row) => row.value));
    if (list.current && !visible.value.has(list.current.value)) list.locate(undefined);
  }
  function quantity(key: 'available' | 'assigned' | 'remaining', title: string) {
    return { dataIndex: key, title, width: key === 'available' ? 98 : 112, align: 'right', ...detailHeader(true, (row: AllocationQuota) => row[key]) };
  }
  // 额度的 value 是销售行主键。整单只展示一次订单头字段，不能按行号或单号推断。
  const orderId = computed(() => {
    const id = props.rows[0]?.salesOrderId;
    return id && props.rows.every((row) => row.salesOrderId === id) ? id : undefined;
  });
  const rowAnchors = useReferenceAnchors();
  const { columns: skuColumns } = useReferenceFields<AllocationQuota>({
    source: 'productBarcode',
    slot: 'allocationSku',
    label: '款号',
    view: 'detail',
    enabled: () => rowAnchors.visible('specification') && canView('allocate', 'salesLineId') && canView('allocate', 'skuId'),
    rows: () => props.rows,
    id: (row) => row.skuId,
  });
  const columns = computed(() => [
    { dataIndex: 'lineNo', title: '行号', width: 96, fixed: 'left', ...detailHeader(true, (row: AllocationQuota) => row.lineNo) },
    { dataIndex: 'specification', title: '款号与规格', width: 162, configurable: false },
    ...(props.rows.some((row) => row.po) ? [{ dataIndex: 'po', title: 'PO', width: 96 }] : []),
    quantity('available', '可配量'),
    quantity('assigned', '本单已配'),
    quantity('remaining', '剩余可配'),
    ...skuColumns.value,
  ]);
</script>

<style scoped lang="less">
  .quota-grid {
    min-width: 0;
    margin-bottom: var(--record-section-gap);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  .guide {
    color: var(--di-secondary);
    font-size: 13px;
  }
  .excess {
    color: var(--di-danger);
  }
  .complete {
    color: var(--di-success);
  }
  @container (max-width: 760px) {
    .spec {
      font-size: 13px;
    }
  }
</style>
