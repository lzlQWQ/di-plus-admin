<template>
  <section class="shares">
    <a-space wrap>
      <strong>生产订单</strong>
      <ArchiveSelect
        v-if="orders.length > 1" source="productionOrder" source-label="生产订单"
        :enabled="lineView('demandShares') && lineView('productionNo')"
        v-model:value="orderId"
        :options="orders"
        show-search
        option-filter-prop="label"
        style="width: min(248px, 80vw)"
      />
      <span v-else>{{ orders[0]?.label }}</span>
      <span class="hint">按本单上次保存的数量分摊，修改后请先保存再核对。</span>
    </a-space>
    <a-alert v-if="failed" type="warning" message="无法读取生产订单明细，请核对权限或稍后重试。" show-icon />
    <RecordTable
      @column-visibility="rowAnchors.changed"
      :table-id="TABLE_ID_CONST.EMBEDDED.ORDER_DEMAND"
      v-else
      row-key="key"
      :data-source="shares"
      :columns="[...columns, ...materialFields, ...styleFields]"
      :loading="loading"
      size="small"
      bordered
      :pagination="false"
      :scroll="{ x: 'max-content', y: 'max(240px, 50dvh)' }"
    >
      <template #bodyCell="{ column, text }">
        <template v-if="column.dataIndex === 'allocated'">{{ displayDecimal(text) }}</template>
      </template>
      <template #emptyText>暂无可查的生产行分摊</template>
    </RecordTable>
  </section>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import ArchiveSelect from '/@/components/business/order/components/archive-select.vue';
  import { useLineItems } from '/@/components/business/order/reference-columns';
  import { computed, ref, watch } from 'vue';
  import { orderApi, type Line } from '/@/api/business/order/order-api';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { Id } from '/@/types/id';

  import type { Kind } from '/@/api/business/order/order-api';
  const props = defineProps<{ kind: Kind; rows: Line[]; lineView: (key: string) => boolean }>();
  const user = useUserStore(),
    api = orderApi('productionOrder');
  const sourceView = (key: string) => user.canViewField('productionOrderLine', key);
  const orders = computed(() => {
    const entries = new Map<Id, string>();
    for (const row of props.rows) {
      if (row.sourceOrderId && row.productionNo && row.demandShares && Object.keys(row.demandShares).length)
        entries.set(row.sourceOrderId, row.productionNo);
    }
    return Array.from(entries, ([value, label]) => ({ value, label }));
  });
  const orderId = ref<Id>(),
    loading = ref(false),
    failed = ref(false);
  const source = ref(new Map<Id, Line>());
  watch(
    orders,
    (items) => {
      orderId.value = items[0]?.value;
    },
    { immediate: true }
  );
  watch(
    orderId,
    async (id, _, cleanup) => {
      source.value = new Map();
      if (!id || !user.hasPermission('order:productionorder:query') || !user.canViewField('productionOrder', 'lines')) return;
      const session = captureSession();
      let alive = true;
      cleanup(() => {
        alive = false;
      });
      failed.value = false;
      loading.value = true;
      try {
        const { data } = await api.detail(id);
        if (!alive || !isCurrentSession(session)) return;
        const rows = new Map<Id, Line>();
        for (const line of data.lines || []) if (line.id) rows.set(line.id, line);
        source.value = rows;
      } catch {
        if (alive && isCurrentSession(session)) failed.value = true;
      } finally {
        if (alive) loading.value = false;
      }
    },
    { immediate: true }
  );
  const columns = computed(() =>
    (
      [
        ['position', '本单行', 88],
        ['itemCode', '物料编码', 150],
        ['itemName', '物料名称', 150],
        ['spec', '规格', 118],
        ['productionStyle', '款号', 138, 'styleCode', 'itemCode'],
        ['po', 'PO', 130, 'po', 'po'],
        ['orderColorCode', '款色色号', 126, 'orderColorCode', 'colorCode'],
        ['orderColor', '款色', 118, 'orderColor', 'color'],
        ['orderSize', '尺码', 98, 'orderSize', 'sizeName'],
        ['allocated', '分摊量', 132, 'demandShares'],
        ['unitName', '单位', 86],
      ] as const
    )
      .filter(([k, , , right, origin]) => k === 'position' || (props.lineView(right || k) && (!origin || sourceView(origin))))
      .map(([dataIndex, title, width]) => ({ dataIndex, title, width }))
  );
  const shares = computed(() =>
    props.rows.flatMap((row, index) => {
      if (row.sourceOrderId !== orderId.value || !row.demandShares) return [];
      return Object.entries(row.demandShares).flatMap(([id, allocated]) => {
        const line = source.value.get(id);
        if (!line) return [];
        return [
          {
            key: index + '-' + id,
            position: index + 1,
            materialId: props.lineView('itemId') ? row.itemId : undefined,
            styleId: props.lineView('styleCode') && sourceView('itemId') ? line.itemId : undefined,
            itemCode: row.itemCode,
            itemName: row.itemName,
            spec: row.spec,
            productionStyle: line.itemCode,
            po: line.po,
            orderColorCode: line.colorCode,
            orderColor: line.color,
            orderSize: line.sizeName,
            allocated,
            unitName: row.unitName,
          },
        ];
      });
    })
  );
  type Share = (typeof shares.value)[number];
  const rowAnchors = useReferenceAnchors();
  const materialFields = useLineItems<Share>(props.kind, () => shares.value, row => row.materialId,
    () => props.lineView('demandShares') && props.lineView('itemId') && !loading.value && !failed.value &&
      rowAnchors.visible('itemCode', 'itemName'));
  const styleFields = useLineItems<Share>('productionOrder', () => shares.value, row => row.styleId,
    () => props.lineView('demandShares') && props.lineView('styleCode') && sourceView('itemCode') && !loading.value && !failed.value &&
      rowAnchors.visible('productionStyle'));
</script>
<style scoped>
  .shares {
    display: grid;
    gap: 12px;
    grid-template-columns: minmax(0, 1fr);
  }
  .hint {
    color: var(--di-secondary);
  }
</style>
