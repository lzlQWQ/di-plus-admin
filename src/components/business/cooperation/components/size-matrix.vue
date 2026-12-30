<template>
  <div class="size-matrix" data-change-field="lines" aria-label="横向配码">
    <p class="help">
      {{ editable ? '可直接修改已有尺码数量，空格不新增明细。' : '仅显示已有尺码数量。' }}
      同款、PO、颜色、单价{{ byBin ? '、库位' : '' }}按尺码排列，重复尺码分行显示。增删请回到「款色与尺码」。
      <span v-if="omitted">另有 {{ omitted }} 行未填款号或尺码，未计入本页合计。</span>
    </p>
    <RecordTable
      :columns="columns"
      :data-source="matrix.groups"
      row-key="key"
      bordered
      size="small"
      :pagination="false"
      :scroll="{ y: collapsed ? 'max(260px,calc(100dvh - 320px))' : 'max(260px,calc(100dvh - 490px))' }"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.dimension">
          <template v-if="record.bySize.has(column.dimension)">
            <DecimalNumber
              v-if="editable"
              :value="record.bySize.get(column.dimension).quantity"
              :controls="false"
              :min="0"
              :aria-label="'第 ' + record.number + ' 组 · ' + column.dimension + ' 数量'"
              :status="validQuantity(record.bySize.get(column.dimension).quantity) ? undefined : 'error'"
              style="width: 100%"
              @update:value="change(record.bySize.get(column.dimension), $event)"
            />
            <span v-else>{{ displayDecimal(record.bySize.get(column.dimension).quantity) }}</span>
            <div v-if="showSku" class="sku-note">
              {{ record.bySize.get(column.dimension).skuName || '未分规格' }}
              <small v-if="skuColumns.length">{{ referenceText(skuColumns, record.bySize.get(column.dimension)) }}</small>
            </div>
          </template>
        </template>
        <strong v-else-if="column.dataIndex === 'subtotal'">{{ total(record.lines, 'quantity') }}</strong>
        <span v-else-if="column.dataIndex === 'price'">{{ displayDecimal(record.first.price) }}</span>
        <span v-else-if="column.dataIndex === 'styleName'">
          {{ record.first.styleName || '—' }}
          <small>首条明细 · 第 {{ record.number }} 行</small>
        </span>
        <span v-else>{{ record.first[column.dataIndex] || '—' }}</span>
      </template>
    </RecordTable>
    <div class="summary">
      <strong>配码合计 {{ total(matrix.included, 'quantity') }}</strong>
      <span v-for="[size, group] in matrix.sizes" :key="size"
        >{{ size }} <strong>{{ total(group, 'quantity') }}</strong></span
      >
    </div>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { displayDecimal } from '/@/lib/decimal';
  import type { Kind, Line } from '/@/api/business/cooperation/cooperation-api';
  import { referenceText, useCooperationFields } from '../references';
  import { sizeMatrix, total, validQuantity } from '/@/components/business/cooperation/components/detail-lines';

  const props = defineProps<{ kind: Kind; showSku?: boolean; rows: Line[]; rowKey: (row: Line) => string; editable: boolean; collapsed: boolean; byBin?: boolean }>();
  const emit = defineEmits<{ change: [row: Line, value: string | undefined] }>();
  const matrix = computed(() => sizeMatrix(props.rows, props.rowKey, props.byBin));
  const omitted = computed(() => props.rows.length - matrix.value.included.length);
  // 款号和库位是分组键。SKU 逐尺码关联，不能把首条行的资料复制给整组。
  type Group = ReturnType<typeof sizeMatrix>['groups'][number];
  const groupColumns = useCooperationFields<Group>({
    kind: props.kind, fields: ['styleId', 'binId'], rows: () => matrix.value.groups, subject: group => group.first,
    visible: key => key === 'styleId' || !!props.byBin,
  });
  const skuColumns = useCooperationFields<Line>({
    kind: props.kind, fields: ['skuId'], rows: () => matrix.value.included, visible: () => !!props.showSku,
  });
  const columns = computed(() => [
    { dataIndex: 'styleName', title: '款号', width: 176, headerQuery: false },
    { dataIndex: 'po', title: 'PO', width: 108, headerQuery: false },
    { dataIndex: 'color', title: '颜色', width: 100, headerQuery: false },
    ...(props.byBin ? [{ dataIndex: 'binName', title: '入库库位', width: 150, headerQuery: false }] : []),
    { dataIndex: 'price', title: '单价（元）', width: 116, headerQuery: false },
    ...[...matrix.value.sizes.keys()].map((size, index) => ({
      dataIndex: 'size' + index,
      dimension: size,
      title: size,
      width: props.editable ? 116 : 88,
      headerQuery: false,
    })),
    { dataIndex: 'subtotal', title: '合计', width: 110, headerQuery: false },
    ...groupColumns.value,
  ]);
  function change(row: Line, value: string | null) {
    if (props.editable && matrix.value.included.includes(row)) emit('change', row, value ?? undefined);
  }
</script>
<style scoped>
  .size-matrix {
    min-width: 0;
  }
  .help,
  small {
    color: var(--di-secondary);
    font-size: 13px;
  }
  .help {
    margin: 0 0 12px;
  }
  small {
    display: block;
    margin-top: 4px;
    font-size: 12px;
  }
  .summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 18px;
    padding-top: 12px;
    overflow-wrap: anywhere;
  }
  .summary > strong {
    color: var(--di-link);
  }
  .sku-note {
    margin-top: 4px;
    color: var(--di-secondary);
    font-size: 12px;
    overflow-wrap: anywhere;
  }
</style>
