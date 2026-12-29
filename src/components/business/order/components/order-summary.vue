<template>
  <section class="summary">
    <header>
      <strong>汇总数据</strong
      ><a-radio-group v-model:value="by" button-style="solid"
        ><a-radio-button v-for="g in modes" :key="g[0]" :value="g[0]">{{ g[1] }}</a-radio-button></a-radio-group
      >
    </header>
    <RecordTable
      :table-id="TABLE_ID_CONST.EMBEDDED.ORDER_SUMMARY"
      :columns="columns"
      :data-source="aggregates"
      row-key="key"
      :pagination="false"
      :scroll="{ x: 'max-content', y: 'max(250px, 55vh)' }"
      size="small"
      bordered
    />
  </section>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import Decimal from 'decimal.js';
  import type { Line } from '/@/api/business/order/order-api';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  const props = defineProps<{ rows: Line[]; production: boolean; lineView: (k: string) => boolean; view: (k: string) => boolean }>();
  const Money = Decimal.clone({ precision: 56 });
  const modes = computed(() =>
    [
      ['itemCode', props.production ? '按款号' : '按物料'],
      ...(props.production
        ? [
            ['po', '按 PO'],
            ['sizeName', '按尺码'],
          ]
        : [['spec', '按规格']]),
      ['color', '按颜色'],
      ['dueDate', '按交期'],
    ].filter(([key]) => props.lineView(key))
  );
  const by = ref(modes.value[0]?.[0] || '');
  const columns = computed(() =>
    [
      ['label', '分组'],
      ['unitName', '单位'],
      ['count', '明细行'],
      ['quantity', '数量'],
      ['amount', '金额'],
    ]
      .filter(
        ([key]) =>
          key === 'label' ||
          key === 'count' ||
          (props.lineView(key) && (key === 'unitName' || props.view(key === 'amount' ? 'totalAmount' : 'totalQty')))
      )
      .map(([dataIndex, title]) => ({
        dataIndex, title, width: 165,
        ...detailHeader(['count', 'quantity', 'amount'].includes(dataIndex), (row: object) => Reflect.get(row, dataIndex)),
      }))
  );
  const aggregates = computed(() => {
    const groups = new Map<string, { key: string; label: string; unitName: string; count: number; quantity: string; amount: string }>();
    for (const l of props.rows) {
      const label = (props.lineView(by.value) && Reflect.get(l, by.value)) || '未指定',
        unitName = (props.lineView('unitName') && l.unitName) || '—';
      const key = JSON.stringify([label, unitName]);
      const g = groups.get(key) || { key, label, unitName, count: 0, quantity: '0', amount: '0' };
      g.count++;
      g.quantity = new Money(g.quantity).add(l.quantity || 0).toFixed();
      const amount =
        props.lineView('price') && props.lineView('quantity') ? new Money(l.quantity || 0).times(l.price || 0).toDecimalPlaces(8) : l.amount || 0;
      g.amount = new Money(g.amount).add(amount).toFixed();
      groups.set(key, g);
    }
    return Array.from(groups.values());
  });
</script>
<style scoped>
  .summary {
    display: grid;
    gap: 16px;
    grid-template-columns: minmax(0, 1fr);
  }
  header {
    display: flex;
    gap: 16px;
    align-items: center;
    flex-wrap: wrap;
  }
</style>
