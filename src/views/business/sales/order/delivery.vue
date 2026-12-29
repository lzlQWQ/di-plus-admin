<template>
  <a-modal open title="销售交付跟踪" width="min(1160px, 96vw)" :footer="null" @cancel="emit('close')">
    <a-space wrap>
      <span>已发货 {{ totals.out }}</span>
      <span>已退货 {{ totals.returned }}</span>
      <strong>净交付 {{ totals.net }}</strong>
    </a-space>
    <p>仅汇总当前筛选内有权查看并已过账的出库与退货。配货和直接销售共用订单额度，配货不重复计入交付。</p>
    <RecordTable
      ref="detailTable"
      :table-id="TABLE_ID_CONST.EMBEDDED.SALES_ORDER_DELIVERY"
      :columns="columns"
      :data-source="records"
      row-key="id"
      :local-page="localPage"
      :pagination="false"
      :scroll="{ x: 'max-content', y: '46dvh' }"
      size="small"
      bordered
      @local-rows="syncRows"
      @query-change="queryChanged"
    >
      <template #bodyCell="{ record, column }">{{ record[column.dataIndex] || '—' }}</template>
      <template #emptyText>暂无可见交付记录</template>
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
  import type { SalesDelivery, SalesLine } from '/@/api/business/sales/order/order-model';
  import { displayDecimal } from '/@/lib/decimal';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { deliveryTotals, useSalesAccess } from './access';
  const props = defineProps<{ rows: SalesDelivery[]; lines: SalesLine[] }>();
  const emit = defineEmits<{ close: [] }>();
  const { view } = useSalesAccess();
  const kinds = { allocate: '配货', sale: '销售出库', salereturn: '客户退货' };
  const status: Record<string, string> = { DRAFT: '草稿', APPROVED: '已审核', POSTED: '已过账', CLOSED: '已关闭', REVERSED: '已冲销' };
  const records = computed(() => {
    const byId = new Map(props.lines.map((row) => [row.id, row]));
    return props.rows.filter((item) => byId.has(item.salesLineId)).map((row) => ({
      ...row, movement: kinds[row.kind], state: status[row.status] ?? row.status, quantity: displayDecimal(row.quantity),
      sku: byId.get(row.salesLineId)?.skuLabel, po: byId.get(row.salesLineId)?.po,
    }));
  });
  const labels = { movement: '环节', number: '单号', state: '状态', date: '业务日期', warehouseName: '仓库', sku: '销售规格', po: 'PO', quantity: '数量' };
  const columns = computed(() => Object.entries(labels)
    .filter(([key]) => (key !== 'po' || view('po')) && (key !== 'date' || records.value.some((row) => row.date)))
    .map(([key, title]) => ({
      dataIndex: key, title, width: key === 'sku' ? 310 : key === 'number' ? 205 : 128,
      ...detailHeader(key === 'quantity', (row: SalesDelivery) => Reflect.get(row, key)),
    })));
  const { detailTable, page, size, matched, hasPages, localPage, switchPage, syncRows, queryChanged } = useDetailPage(records);
  const totals = computed(() => deliveryTotals(matched.value));
</script>
