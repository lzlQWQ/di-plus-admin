<template>
  <RecordSection title="收货明细" :hint="'已选 ' + rows.length + ' / 50 张，收货可分批检验。'">
    <template #meta>
      <a-button :disabled="disabled || rows.length >= 50" @click="open">选择收货单</a-button>
    </template>
    <RecordTable
      @column-visibility="batchAnchors.changed"
      ref="batchTable" :table-id="TABLE_ID_CONST.INSPECTION_BATCH[kind]" :columns="[...columns, ...batchReferences]" :data-source="rows" :row-key="rowKey" :scroll="{ x: 'max-content' }" size="small" bordered :pagination="false">
      <template #bodyCell="{ column, record }">
        <span v-if="column.key === 'idx'" :ref="trackNumber(record)">{{ rowNumber(record) }}</span>
        <template v-else-if="column.key === 'sourceId'">
          {{ record.source.label }}
          <div v-if="record.source.remaining != null">剩余可检 {{ displayDecimal(record.source.remaining) }}</div>
        </template>
        <EnumSelect
          v-else-if="column.key === 'inspectionType'"
          :value="record.values.inspectionType"
          :disabled="disabled"
          enum-name="SUPPLY_INSPECTION_TYPE_ENUM"
          :disabled-option="disabledMethods(record)"
          @change="edit(record, 'inspectionType', $event)"
        />
        <a-input
          v-else-if="column.key === 'defect'"
          :value="record.values.defect"
          :disabled="disabled"
          :maxlength="limit.defect"
          placeholder="有不合格时必填"
          @update:value="edit(record, 'defect', $event)"
        />
        <a-button v-else-if="column.key === 'remove'" type="link" danger size="small" :disabled="disabled" @click="remove(record)">移除</a-button>
        <template v-else-if="column.key === 'sampleQuantity' && record.values.inspectionType !== 'SAMPLE'">—</template>
        <DecimalNumber
          v-else
          :value="record.values[column.key]"
          :controls="false"
          :aria-label="column.title"
          :disabled="disabled || (column.key === 'rejected' && record.values.inspectionType === 'EXEMPT')"
          @update:value="edit(record, column.key, $event)"
        />
      </template>
    </RecordTable>
    <RecordPanel v-if="selecting" :open="selecting" title="选择待检收货单" :dirty="false" @close="cancel">
      <div class="receipt-picker">
        <a-space wrap :size="8">
          <a-input v-model:value="keyword" allow-clear placeholder="输入收货单号" :maxlength="100" @press-enter="search" />
          <a-button type="primary" :loading="loading" @click="search">查询</a-button>
          <a-button
            :disabled="loading"
            @click="
              keyword = '';
              search();
            "
            >重置</a-button
          >
          <span>本次已选 {{ selected.length }} 张</span>
        </a-space>
        <RecordTable
          @column-visibility="receiptAnchors.changed"
          :table-id="TABLE_ID_CONST.INSPECTION_RECEIPTS[kind]"
          :columns="[...receiptColumns, ...receiptReferences]"
          :data-source="choices"
          :row-selection="selection"
          row-key="value"
          :loading="loading"
          size="small"
          bordered
          :pagination="false"
          :scroll="{ x: 'max-content' }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'remaining'">{{ displayDecimal(record.remaining) }}</template>
            <template v-if="column.key === 'exempt'">{{ record.exempt ? '可免检' : '需检验' }}</template>
          </template>
        </RecordTable>
      </div>
      <template #footer="{ close }">
        <a-space wrap :size="8">
          <a-button @click="close">取消</a-button>
          <a-button type="primary" :disabled="!selected.length || disabled || loading" @click="apply">带入所选</a-button>
        </a-space>
      </template>
    </RecordPanel>
  </RecordSection>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { supplyReference, useSupplyColumns } from '../references';
  import { computed, nextTick, onBeforeUnmount, ref, type ComponentPublicInstance } from 'vue';
  import { useSourceRowNumber } from '/@/components/business/design/detail-page';
  import { message } from 'ant-design-vue';
  import { supplyApi, type InspectionSource } from '/@/api/business/supply/supply-api';
  import { inspectionAccess, inspectionLabels, limit, type InspectionKind, type BatchInspection } from '/@/api/business/supply/quality-model';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { SUPPLY_INSPECTION_TYPE_ENUM } from '/@/constants/business/supply/quality/quality-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  const props = defineProps<{ kind: InspectionKind; active?: boolean; disabled: boolean; rows: BatchInspection[]; write: (key: string) => boolean }>();
  const emit = defineEmits<{ 'update:rows': [BatchInspection[]] }>();
  const { can, canExempt, view } = inspectionAccess(props.kind);
  const api = supplyApi(props.kind);
  const rowKey = (row: BatchInspection) => row.source.value;
  const rowNumber = useSourceRowNumber(computed(() => props.rows));
  const batchTable = ref<{ reset(): void; hasQuery: boolean }>();
  const anchors = new Map<string, Element>();
  function trackNumber(row: BatchInspection) {
    return (el: Element | ComponentPublicInstance | null) => {
      if (el && 'scrollIntoView' in el) anchors.set(rowKey(row), el);
      else anchors.delete(rowKey(row));
    };
  }
  function reveal(row: BatchInspection) {
    if (batchTable.value?.hasQuery) batchTable.value.reset();
    void nextTick(() => anchors.get(rowKey(row))?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  }
  defineExpose({ reveal });
  function remove(record: BatchInspection) {
    if (!props.disabled)
      emit(
        'update:rows',
        props.rows.filter((row) => rowKey(row) !== rowKey(record))
      );
  }
  const columns = computed(() =>
    [
      { key: 'idx', dataIndex: 'idx', title: '行', width: 50, headerQuery: false },
      ...['sourceId', 'inspectionType', 'quantity', 'sampleQuantity', 'rejected', 'defect']
        .filter(props.write)
          .map((key) => ({
            key, dataIndex: key, title: inspectionLabels[key], width: key === 'sourceId' ? 250 : key === 'defect' ? 180 : 128,
            headerValue: (record: BatchInspection) => {
              if (key === 'sourceId') return record.source.label;
              const value = record.values[key];
              if (key === 'inspectionType') return Object.values(SUPPLY_INSPECTION_TYPE_ENUM).find(option => option.value === value)?.desc ?? '—';
              if (key === 'defect') return value;
              if (key === 'sampleQuantity' && record.values.inspectionType !== 'SAMPLE') return '—';
              return displayDecimal(value);
            },
            headerCompare: ['quantity', 'sampleQuantity', 'rejected'].includes(key) ? compareNumber : undefined,
          })),
        { key: 'remove', title: '操作', width: 72, headerQuery: false },
      ]
  );
  function disabledMethods(row: BatchInspection) {
    return [...(!props.write('sampleQuantity') ? ['SAMPLE'] : []), ...(!canExempt() || !row.source.exempt ? ['EXEMPT'] : [])];
  }
  function edit(row: BatchInspection, key: string, value: unknown) {
    if (props.disabled || !props.write(key)) return;
    const fields = { ...row.values, [key]: value == null ? undefined : String(value) };
    if (key === 'inspectionType') {
      if (fields.inspectionType !== 'SAMPLE') delete fields.sampleQuantity;
      if (fields.inspectionType === 'EXEMPT') fields.rejected = '0';
    }
    emit(
      'update:rows',
      props.rows.map((item) => (rowKey(item) === rowKey(row) ? { source: row.source, values: fields } : item))
    );
  }
  const receiptColumns = computed(() => [
    { key: 'label', dataIndex: 'label', title: '已审核收货单', width: 320 },
    { key: 'remaining', dataIndex: 'remaining', title: '剩余可检', width: 136,
      headerValue: (row: BatchInspection['source']) => displayDecimal(row.remaining), headerCompare: compareNumber },
    ...(canExempt() ? [{ key: 'exempt', dataIndex: 'exempt', title: '检验要求', width: 108,
      headerValue: (row: BatchInspection['source']) => row.exempt ? '可免检' : '需检验' }] : []),
  ]);
  const selecting = ref(false);
  const selected = ref<InspectionSource[]>([]);
  const loading = ref(false);
  const keyword = ref('');
  const choices = ref<InspectionSource[]>([]);
  function receiptId(row: InspectionSource) {
    const link = supplyReference(props.kind, 'sourceId', row.value, row);
    return link?.source === 'supplyReceipt' ? link.id : undefined;
  }
  const showReceipt = () => props.active !== false && can('query') && can('batch') && props.write('sourceId');
  const materialSource = props.kind === 'FabricQuality' ? 'materialItem' : 'materialAccessory';
  const materialId = (row: InspectionSource) => supplyReference(props.kind, 'materialId', row.materialId, row)?.id;
  const batchAnchors = useReferenceAnchors();
  const receiptAnchors = useReferenceAnchors();
  const receiptReferences = useSupplyColumns<InspectionSource>(() => choices.value, [{
    source: 'supplyReceipt', label: '采购收货', slot: 'sourceId', id: receiptId,
    enabled: () => selecting.value && !loading.value && showReceipt() && receiptAnchors.visible('label'),
  }, {
    source: materialSource, label: '物料', slot: 'materialId', id: materialId,
    enabled: () => selecting.value && !loading.value && showReceipt() && receiptAnchors.visible('label') && view('materialId'),
  }], 'list');
  const batchReferences = useSupplyColumns<BatchInspection>(() => props.rows, [{
    source: 'supplyReceipt', label: '采购收货', slot: 'sourceId', id: row => receiptId(row.source), enabled: () => showReceipt() && batchAnchors.visible('sourceId'),
  }, {
    source: materialSource, label: '物料', slot: 'materialId', id: row => materialId(row.source),
    enabled: () => showReceipt() && batchAnchors.visible('sourceId') && view('materialId'),
  }]);
  const selection = computed(() => ({
    selectedRowKeys: selected.value.map((item) => item.value),
    onChange(keys: string[]) {
      const next = [
        ...selected.value.filter((item) => !choices.value.some((option) => item.value === option.value)),
        ...choices.value.filter((item) => keys.includes(item.value)),
      ];
      if (props.rows.length + next.length > 50) {
        message.warning('单次最多添加 50 张收货单');
        return;
      }
      selected.value = next;
    },
  }));
  let epoch = 0;
  async function search() {
    const token = ++epoch;
    const session = captureSession();
    choices.value = [];
    loading.value = true;
    try {
      const { data } = await api.inspectionSources({ sourceType: 'RECEIPT', keyword: keyword.value.trim() || undefined });
      if (token !== epoch || !isCurrentSession(session)) return;
      choices.value = data.filter((item) => !props.rows.some((row) => row.source.value === item.value));
    } catch (error) {
      if (token === epoch && isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function open() {
    if (props.disabled || !can('batch') || selecting.value) return;
    selecting.value = true;
    void search();
  }
  function cancel() {
    epoch++;
    selecting.value = loading.value = false;
    choices.value = [];
    selected.value = [];
    keyword.value = '';
  }
  function apply() {
    if (props.disabled || loading.value || !can('batch') || props.rows.length + selected.value.length > 50) return;
    emit('update:rows', [
      ...props.rows,
      ...selected.value.map((source) => ({
        source,
        values: { quantity: source.remaining, inspectionType: 'FULL', rejected: '0' },
      })),
    ]);
    cancel();
  }
  onBeforeUnmount(() => ++epoch);
</script>
<style scoped>
  .receipt-picker {
    display: grid;
    gap: 12px;
    grid-template-columns: minmax(0, 1fr);
  }
  .ant-input-number {
    width: 100%;
  }
</style>
