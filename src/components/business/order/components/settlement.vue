<template>
  <section :data-change-field="group" class="settlement">
    <header>
      <RowSettings v-if="!referenceOnly" :group="group" />
      <strong>{{ expense ? '其它费用' : '分期付款' }} · {{ rows.length }} 行</strong>
      <a-space wrap>
        <span v-if="visible('amount')"
          >合计 <b>{{ sum }}</b></span
        >
        <span v-if="!expense && visible('percentage')">已分配 {{ ratio }}%</span>
        <a-button v-if="editable && canAdd" type="primary" :disabled="rows.length >= 100" data-design-trigger="saved" :data-design-button="groupTitle + '·新增'" @click="append()"
          >新增{{ expense ? '费用' : '分期' }}</a-button
        >
      </a-space>
    </header>
    <RecordTable
      :table-id="TABLE_ID_CONST.ORDER_SETTLEMENT[group]"
      :columns="columns"
      :data-source="rows"
      size="small"
      bordered
      :pagination="false"
      :row-key="rowKey"
      :scroll="{ x: 'max-content', y: 'max(290px, 54vh)' }"
    >
      <template #bodyCell="{ column, record, index }">
        <RowCell v-if="column.dynamic" :group="group" :item="column.dynamic" :rows="[record]" :editable="editable" />
        <span v-else-if="column.dataIndex === 'idx'">{{ index + 1 }}</span>
        <a-space v-else-if="column.dataIndex === 'settlementTools'">
          <a-button v-if="canAdd" type="link" size="small" :disabled="rows.length >= 100" data-design-trigger="saved" :data-design-button="groupTitle + '·复制'" @click="append(record)">复制</a-button>
          <a-button
            v-if="!record.id || (expense ? writable('quantity', record) : writable('percentage', record) && writable('amount', record))"
            danger
            type="text"
            size="small"
            data-design-trigger="saved" :data-design-button="groupTitle + '·移除'" @click="remove(record)"
            >移除</a-button
          >
        </a-space>
        <span v-else-if="column.dataIndex === 'amount' && expense">{{ amount(record) }}</span>
        <span v-else-if="!writable(column.dataIndex, record)">{{
          column.dataIndex === 'amount'
            ? amount(record)
            : numeric.includes(column.dataIndex)
            ? displayDecimal(record[column.dataIndex])
            : record[column.dataIndex] || '—'
        }}</span>
        <a-date-picker v-else-if="column.dataIndex === 'payDate'" v-model:value="record.payDate" value-format="YYYY-MM-DD" />
        <DecimalNumber
          v-else-if="numeric.includes(column.dataIndex)"
          v-model:value="record[column.dataIndex]"
          :controls="false"
          :min="0"
          :max="column.dataIndex === 'percentage' ? 100 : undefined"
          :aria-label="column.title"
          :placeholder="column.dataIndex === 'amount' ? amount(record) : undefined"
          @change="changed(column.dataIndex, record)"
        />
        <a-input
          v-else
          v-model:value="record[column.dataIndex]"
          :aria-label="column.title"
          :maxlength="column.dataIndex === 'remark' ? 500 : column.dataIndex === 'name' ? 160 : 100"
        />
      </template>
    </RecordTable>
    <a-alert v-if="warning" type="warning" :message="warning" show-icon />
    <p v-if="!expense">每期填写比例或金额。金额留空时按货款比例计算，尾差自动平衡。比例合计不超过 100%，金额合计不超过货款。</p>
    <p v-else>费用单列汇总，不改变商品金额。</p>
  </section>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import Decimal from 'decimal.js';
  import type { SettlementRow } from '/@/api/business/order/order-api';
  import { displayDecimal } from '/@/lib/decimal';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  const rowColumns = useRowColumns();
  const props = defineProps<{ rows: SettlementRow[]; group: 'expenses' | 'installments'; resource: string; editable: boolean; total?: string; referenceOnly?: boolean }>();
  const emit = defineEmits<{ 'update:rows': [rows: SettlementRow[]]; savedAction: [key: string] }>();
  const user = useUserStore(),
    Money = Decimal.clone({ precision: 56 });
  const expense = computed(() => props.group === 'expenses');
  const groupTitle = computed(() => expense.value ? '其它费用' : '分期付款');
  const visible = (k: string) => user.canViewField(props.resource, k);
  const writable = (k: string, r: SettlementRow) => props.editable && visible(k) && user.canEditField(props.resource + (r.id ? '' : 'Create'), k);
  const numeric = ['quantity', 'price', 'amount', 'percentage'];
  const canAdd = computed(() =>
    expense.value ? ['name', 'quantity', 'price'].every((k) => writable(k, {})) : writable('amount', {}) || writable('percentage', {})
  );
  const labels: Record<string, string> = {
    period: '账期',
    payDate: '付款日期',
    percentage: '比例（%）',
    amount: '金额',
    remark: '备注',
    name: '费用名称',
    quantity: '数量',
    price: '单价',
  };
  const fields = computed(() =>
    (expense.value ? ['name', 'quantity', 'price', 'amount', 'remark'] : ['period', 'payDate', 'percentage', 'amount', 'remark']).filter(visible)
  );
  const columns = computed(() => [
    { title: '序号', dataIndex: 'idx', width: 60, headerQuery: false },
    ...fields.value.map((k) => ({
      title: labels[k], dataIndex: k, width: k === 'remark' ? 245 : 176,
      ...detailHeader(numeric.includes(k), (row: SettlementRow) => k === 'amount' ? amount(row) : Reflect.get(row, k)),
    })),
    ...rowColumns.columns(props.group),
    ...(props.editable ? [{ title: '操作', dataIndex: 'settlementTools', width: 135, headerQuery: false }] : []),
  ]);
  const keys = new WeakMap<SettlementRow, number>();
  let next = 0;
  function rowKey(row: SettlementRow) {
    if (!keys.has(row)) keys.set(row, ++next);
    return keys.get(row);
  }
  function append(source?: SettlementRow) {
    if (!props.editable || !canAdd.value || props.rows.length >= 100) return;
    const target: SettlementRow = {};
    if(source) rowColumns.copy(props.group,source,target);
    for (const k of fields.value) if (writable(k, target) && source) Reflect.set(target, k, Reflect.get(source, k));
    if (expense.value && !source) target.quantity = '1';
    emit('update:rows', [...props.rows, target]);
    emit('savedAction', '详情·' + groupTitle.value + (source ? '·复制' : '·新增'));
  }
  function remove(record: SettlementRow) {
    if (!props.editable || !props.rows.includes(record)) return;
    emit('update:rows', props.rows.filter((row) => row !== record));
    emit('savedAction', '详情·' + groupTitle.value + '·移除');
  }
  function changed(key: string, row: SettlementRow) {
    if (key === 'percentage' && writable('amount', row)) row.amount = undefined;
  }
  // 金额已填优先。只对自动计算的行累计比例取差，与服务端八位小数舍入保持一致。
  const amounts = computed(() => {
    const values = new Map<SettlementRow, string>();
    if (!visible('amount')) return values;
    let rates = new Money(0),
      allocated = new Money(0);
    const total = props.total && props.total !== '—' ? new Money(props.total) : undefined;
    for (const row of props.rows) {
      let value = row.amount == null ? '' : displayDecimal(row.amount);
      if (expense.value && visible('quantity') && visible('price')) {
        value = row.quantity && row.price ? new Money(row.quantity).times(row.price).toDecimalPlaces(8).toFixed() : '';
      } else if (!expense.value && total && visible('percentage') && row.percentage && row.amount == null) {
        rates = rates.plus(row.percentage);
        const subtotal = total.times(rates).div(100).toDecimalPlaces(8);
        value = subtotal.minus(allocated).toFixed();
        allocated = subtotal;
      }
      values.set(row, value);
    }
    return values;
  });
  function amount(row: SettlementRow) {
    return amounts.value.get(row) || '';
  }
  const sum = computed(() => [...amounts.value.values()].reduce((a, value) => a.plus(value || 0), new Money(0)).toFixed());
  const ratio = computed(() => props.rows.reduce((a, r) => a.plus(r.percentage || 0), new Money(0)).toFixed());
  const warning = computed(() => {
    if (!props.editable) return '';
    if (props.rows.length >= 100) return '每单最多 100 行。';
    if (expense.value) return '';
    if (visible('percentage') && new Money(ratio.value).gt(100)) return '累计付款比例超过 100%，请调整。';
    if (visible('amount') && props.total && props.total !== '—' && new Money(sum.value).gt(props.total)) return '分期金额合计超过货款，请调整。';
    return '';
  });
</script>
<style scoped>
  .settlement {
    display: grid;
    gap: 16px;
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  p {
    opacity: 0.72;
  }
  .settlement :deep(.ant-input-number),
  .settlement :deep(.ant-picker) {
    width: 100%;
  }
</style>
