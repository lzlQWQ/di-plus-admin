<template>
  <div class="table-btn-block">
    <div class="table-operate-block">
      <a-button v-if="mayAdd" type="primary" :disabled="props.busy || rows.length >= 500" @click="append">添加物料或费用</a-button>
      <a-button v-if="props.write('costs')" danger :disabled="props.busy || !checked.length" @click="remove">移除所选</a-button>
      <RowSettings group="costs" :disabled="props.busy || props.dirty" />
    </div>
    <a-space wrap>
      <span v-if="props.view('costTotal')">成本合计 {{ displayDecimal(props.summary.costTotal) }}</span>
      <span v-if="props.view('estimatedProfit')">预计利润 {{ displayDecimal(props.summary.estimatedProfit) }}</span>
    </a-space>
  </div>
  <p v-if="props.write('costs')">按整单录入实际用量和本单单价。普通费用留空物料。预计利润按销售总额减已录成本计算。</p>
  <RecordTable
    @column-visibility="rowAnchors.changed"
    ref="detailTable"
    :table-id="TABLE_ID_CONST.EMBEDDED.SALES_ORDER_COST"
    :columns="columns"
    :data-source="rows"
    :row-key="key"
    :row-selection="props.write('costs') ? { selectedRowKeys: checked, preserveSelectedRowKeys: true, onChange: select } : undefined"
    :local-page="localPage"
    :pagination="false"
    :scroll="{ x: 'max-content', y: 'max(260px,calc(100dvh - 500px))' }"
    size="small"
    bordered
    @local-rows="syncRows"
    @query-change="queryChanged"
  >
    <template #bodyCell="{ record, column }">
      <RowCell v-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="costs" :editable="props.write('costs') && !props.busy" />
      <template v-else-if="props.view(column.dataIndex)">
        <span v-if="!props.write(column.dataIndex)">{{ display(column.dataIndex, record) || '—' }}</span>
        <CommonSelect
          v-else-if="column.dataIndex === 'costMaterialId'"
          v-model:value="record.costMaterialId"
          type="salesOrder"
          :params="{ salesField: 'costMaterialId' }"
          :historical-labels="labels(record)"
          :disabled="props.busy"
          remote-search
          allow-clear
          placeholder="选择面料或辅料"
          aria-label="销售物料"
          @option-change="(_id?: string, label?: string) => record.costMaterialName = label"
        />
        <DecimalNumber v-else-if="numeric.has(column.dataIndex)" v-model:value="record[column.dataIndex]" :aria-label="titles[column.dataIndex]" :disabled="props.busy" :controls="false" />
        <a-input v-else v-model:value="record[column.dataIndex]" :aria-label="titles[column.dataIndex]" :disabled="props.busy" :maxlength="column.dataIndex === 'costRemark' ? 500 : 120" />
      </template>
    </template>
    <template #emptyText>暂无可见物料或费用</template>
  </RecordTable>
  <div v-if="hasPages" class="query-table-page">
    <a-pagination :current="page" :page-size="size" :total="matched.length" :disabled="props.busy" show-size-changer show-quick-jumper
      :page-size-options="PAGE_SIZE_OPTIONS" :show-total="showTableTotal" @change="switchPage" />
  </div>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import type { SalesCost } from '/@/api/business/sales/order/order-model';
  import { displayDecimal } from '/@/lib/decimal';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { useUserStore } from '/@/store/modules/system/user';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { costKeys, numeric, subtotal, titles } from './access';

  const props = defineProps<{
    items?: SalesCost[];
    busy: boolean;
    dirty: boolean;
    summary: { costTotal?: string; estimatedProfit?: string };
    view: (field: string) => boolean;
    write: (field: string) => boolean;
    design: Parameters<typeof useRowColumns>[0];
  }>();
  const emit = defineEmits<{ change: [rows: SalesCost[]] }>();
  const custom = useRowColumns(props.design);
  const rows = computed(() => props.items ?? []);
  const checked = ref<string[]>([]);
  const keys = new WeakMap<SalesCost, string>();
  let seq = 0;
  function key(row: SalesCost) {
    if (row.id) return row.id;
    if (!keys.has(row)) keys.set(row, 'cost-' + ++seq);
    return keys.get(row)!;
  }
  function select(ids: string[]) {
    if (!props.busy && props.write('costs')) checked.value = ids;
  }
  const { detailTable, page, size, offset, matched, hasPages, localPage, switchPage, syncRows, queryChanged, reveal } = useDetailPage(rows, checked, key);
  const user = useUserStore();
  // 成本行只存物料主键。两类档案共表，按各自可见范围投影，手工费用不使用费用名称推断物料。
  const rowAnchors = useReferenceAnchors();
  function materialFields(source: 'materialItem' | 'materialAccessory', label: string) {
    return useReferenceFields<SalesCost>({
      source, label, slot: 'costMaterialId', view: 'detail',
      enabled: () => props.view('costs') && props.view('costMaterialId') && rowAnchors.visible('costMaterialId') &&
        ['code', 'name'].every((key) => user.canViewField(source, key)),
      rows: () => matched.value.slice(offset.value, offset.value + size.value),
      id: (row) => row.costMaterialId,
    }).columns;
  }
  const fabricFields = materialFields('materialItem', '面料');
  const accessoryFields = materialFields('materialAccessory', '辅料');
  const mayAdd = computed(() => ['costs', 'costItem', 'costQuantity', 'costPrice'].every(props.write));
  const labels = (row: SalesCost) => row.costMaterialId && row.costMaterialName ? { [row.costMaterialId]: row.costMaterialName } : {};
  function display(field: string, row: SalesCost) {
    if (field === 'costMaterialId') return row.costMaterialName;
    if (field === 'costAmount' && props.write('costs')) return row.costPrice ? displayDecimal(subtotal({ quantity: row.costQuantity, price: row.costPrice })) : '—';
    return numeric.has(field) ? displayDecimal(Reflect.get(row, field)) : Reflect.get(row, field);
  }
  const columns = computed(() => [
    ...[...costKeys, 'costAmount'].filter(props.view).map((field) => ({
      dataIndex: field, title: titles[field], width: field === 'costMaterialId' ? 270 : numeric.has(field) ? 148 : 210,
      ...detailHeader(numeric.has(field), (row: SalesCost) => display(field, row)),
    })),
    ...fabricFields.value,
    ...accessoryFields.value,
    ...custom.columns('costs'),
  ]);
  function append() {
    if (props.busy || !mayAdd.value || rows.value.length >= 500) return;
    reveal(rows.value.length);
    emit('change', [...rows.value, { costQuantity: '1' }]);
  }
  function remove() {
    if (props.busy || !props.write('costs') || !checked.value.length) return;
    if (!costKeys.every(props.write) && rows.value.some((row) => row.id && checked.value.includes(key(row)))) {
      return message.warning('移除已保存费用需要所有成本列的修改权限');
    }
    emit('change', rows.value.filter((row) => !checked.value.includes(key(row))));
    checked.value = [];
  }
  defineExpose({ reveal });
</script>
