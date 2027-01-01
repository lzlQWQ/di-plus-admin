<template>
  <a-modal open title="销售明细结案调拨" width="min(1160px, 96vw)" :footer="null" @cancel="emit('close')">
    <p>行号按销售订单原始顺序显示。恢复明细时须选齐同张配货的全部销售行，包括已发完的行。</p>
    <p>这里只列可见且来源完整的记录。请核对全部原单、调拨状态和批次可用量，空表不代表没有占用。</p>
    <RecordTable
      @column-visibility="rowAnchors.changed"
      ref="detailTable"
      :table-id="TABLE_ID_CONST.EMBEDDED.SALES_ORDER_CLOSING_TRANSFERS"
      :columns="columns"
      :data-source="records"
      row-key="transferId"
      :local-page="localPage"
      :pagination="false"
      :scroll="{ x: 'max-content', y: '46dvh' }"
      size="small"
      bordered
      @local-rows="syncRows"
      @query-change="queryChanged"
    >
      <template #bodyCell="{ record, column }">{{ record[column.dataIndex] || '—' }}</template>
      <template #emptyText>暂无可见的结案调拨</template>
    </RecordTable>
    <div v-if="hasPages" class="query-table-page">
      <a-pagination :current="page" :page-size="size" :total="matched.length" show-size-changer show-quick-jumper
        :page-size-options="PAGE_SIZE_OPTIONS" :show-total="showTableTotal" @change="switchPage" />
    </div>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import type { ClosingRow } from './closing-transfers';

  const props = defineProps<{ rows: ClosingRow[]; allowed: boolean }>();
  const emit = defineEmits<{ close: [] }>();
  const records = computed(() => props.allowed ? props.rows : []);
  const { detailTable, page, size, offset, matched, hasPages, localPage, switchPage, syncRows, queryChanged } = useDetailPage(records);
  const currentRows = () => matched.value.slice(offset.value, offset.value + size.value);
  const rowAnchors = useReferenceAnchors();
  // 对应单号隐藏或当前页为空时不读取该来源的动态字段。
  const { columns: allocationFields } = useReferenceFields<ClosingRow>({
    source: 'stockAllocate', label: '原配货', slot: 'closingAllocation', view: 'detail',
    enabled: () => props.allowed && rowAnchors.visible('allocationNumber') && !!currentRows().length,
    rows: currentRows, id: (row) => row.allocationId,
  });
  const { columns: transferFields } = useReferenceFields<ClosingRow>({
    source: 'stockTransfer', label: '结案调拨', slot: 'closingTransfer', view: 'detail',
    enabled: () => props.allowed && rowAnchors.visible('transferNumber') && !!currentRows().length,
    rows: currentRows, id: (row) => row.transferId,
  });
  const labels = {
    allocationNumber: '原配货单号', transferNumber: '结案调拨单号', state: '调拨状态',
    ownLines: '本单销售行号', together: '可见关联行号（一起核对）', handling: '恢复前处理',
  };
  const widths: Record<string, number> = { state: 108, ownLines: 144, together: 218, handling: 292 };
  const columns = computed(() => [
    ...Object.entries(labels).map(([key, title]) => ({
      dataIndex: key, title, width: widths[key] ?? 198,
      ...detailHeader(false, (row: ClosingRow) => Reflect.get(row, key)),
    })),
    ...allocationFields.value,
    ...transferFields.value,
  ]);
</script>
