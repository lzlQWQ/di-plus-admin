<template>
  <section class="group" :aria-label="groupLabels[group]">
    <RecordTable
      ref="detailTable"
      :columns="columns"
      :table-id="tableIds[group]"
      :data-source="current"
      :row-key="identity"
      :pagination="false"
      :local-page="localPage"
      :scroll="{ x: 'max-content' }"
      size="small"
      bordered
      fit-rows
      :empty-hint="group === 'steps' ? '新增并保存工序后，即可登记用料与工艺' : '选择已保存的工序后可新增' + groupLabels[group]"
      @column-visibility="anchors.changed"
      @query-change="queryChanged"
      @local-rows="syncRows"
    >
      <template #action>
        <strong>{{ groupLabels[group] }}（{{ current.length }}）</strong>
        <template v-if="editable && append(group)">
          <EnumSelect v-if="group !== 'steps'" :value="selected" :options="stepOptions" :disabled="disabled"
            width="230px" placeholder="请选择所属工序" @change="pickStep" />
          <a-button type="primary" size="small" :disabled="disabled || (group !== 'steps' && !selected)" @click="add">
            新增{{ groupLabels[group] }}
          </a-button>
        </template>
        <RowSettings :group="group" :disabled="disabled || dirty" />
        <a-button v-if="detailTable?.hasQuery" size="small" :disabled="disabled" @click="detailTable?.reset()">清除筛选与排序</a-button>
      </template>
      <template #bodyCell="{ column, record }">
        <RowCell v-if="column.dynamic" :item="column.dynamic" :rows="[record]" :group="group" :editable="editable && !disabled" />
        <template v-else-if="column.dataIndex === 'position'">{{ rowNumber(record) }}</template>
        <template v-else-if="column.dataIndex === 'stepAnchor'">{{ stepLabel(record) }}</template>
        <template v-else-if="column.dataIndex === 'actions'">
          <a-button v-if="editable && remove(group, record)" type="link" danger size="small" :disabled="disabled"
            @click="emit('remove', record)">移除</a-button>
        </template>
        <template v-else-if="isRowField(column.field)">
          <span v-if="!editable || !cell(group, column.field, record)" class="text">{{ render(record, column.field) }}</span>
          <CommonSelect v-else-if="isReference(column.field)" type="materialProcess"
            :key="column.field + '-' + sourceOf(column.field, record)" :value="record[column.field]"
            :params="{ processField: column.field, processSource: sourceOf(column.field, record) }"
            :historical-label="referenceLabel(record, column.field)" remote-search :disabled="disabled"
            width="100%" :placeholder="'请选择' + labelOf(column.field)"
            @option-change="(id?: Id, label?: string) => setReference(record, column.field, id, label)" />
          <EnumSelect v-else-if="isEnum(column.field)" :value="record[column.field]" :options="choices(column.field)"
            :disabled="disabled" @change="(value: RowValue) => changeKind(record, column.field, value)" />
          <DictSelect v-else-if="column.field === 'craft'" :value="record.craft" :dict-code="craftDictionary"
            :disabled="disabled" width="100%" mode="combobox" placeholder="选择或直接填写工艺" @change="(value: string) => record.craft = value" />
          <a-checkbox v-else-if="column.field === 'generateOrder'" v-model:checked="record.generateOrder" :disabled="disabled" aria-label="生成采购单标记" />
          <a-input-number v-else-if="isNumeric(column.field)" :value="decimalControlValue(record[column.field])"
            :formatter="decimalInput" :string-mode="true" :min="0" :max="column.field === 'ratio' ? 100 : undefined"
            :aria-label="labelOf(column.field)" :disabled="disabled" class="amount"
            @change="(value: number | string | null) => record[column.field] = value" />
          <a-input v-else v-model:value="record[column.field]" :maxlength="limitOf(column.field)" :disabled="disabled"
            :aria-label="labelOf(column.field)" allow-clear />
        </template>
      </template>
    </RecordTable>
    <div v-if="hasPages" class="query-table-page">
      <a-pagination :current="page" :page-size="size" :total="matched.length" :disabled="disabled" size="small"
        :page-size-options="PAGE_SIZE_OPTIONS" :show-total="showTableTotal" show-size-changer show-quick-jumper @change="switchPage" />
    </div>
  </section>
</template>
<script setup lang="ts">
  import { computed, nextTick, ref, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { decimalControlValue, decimalInput } from '/@/lib/decimal';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useDetailPage, useSourceRowNumber } from '/@/components/business/design/detail-page';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import type { Group, ProcessRow, ProcessSource, RowKey, RowValue } from '/@/api/business/material/process/process-model';
  import { craftDictionary, digits, groupLabels, limits, rowChoices, rowKeys, rowLabels, sourceInfo } from '/@/constants/business/material/process/process-const';
  import { access, changeKind, displayRow, isId, isReference, referenceLabel, setReference, sourceOf } from './rules';

  const props = defineProps<{
    group: Group;
    rows: ProcessRow[];
    steps: ProcessRow[];
    editable: boolean;
    dirty: boolean;
    disabled: boolean;
  }>();
  const emit = defineEmits<{ add: [step?: Id]; remove: [row: ProcessRow] }>();
  const { view, source, cell, append, remove, groupVisible } = access(useUserStore());
  const tableIds = {
    steps: TABLE_ID_CONST.BUSINESS.MATERIAL_PROCESS_STEPS,
    materials: TABLE_ID_CONST.BUSINESS.MATERIAL_PROCESS_MATERIALS,
    crafts: TABLE_ID_CONST.BUSINESS.MATERIAL_PROCESS_CRAFTS,
  };
  const selected = ref<Id>();
  const current = computed(() => props.rows);
  const isRowField = (value: unknown): value is RowKey => rowKeys[props.group].some((field) => field === value);
  const labelOf = (field: RowKey) => rowLabels[field];
  const limitOf = (field: RowKey) => limits[field];
  const isNumeric = (field: RowKey) => !!digits[field];
  const isEnum = (field: RowKey) => !!rowChoices[field];
  const identity = (row: ProcessRow) => row.id ?? row.localKey;
  const rowNumber = useSourceRowNumber(current);
  const rowColumns = useRowColumns();
  const anchors = useReferenceAnchors();
  const { detailTable, localPage, page, size, hasPages, matched, queryChanged, syncRows, reveal, switchPage } = useDetailPage(current);
  const choices = (key: RowKey) => rowChoices[key]?.filter(({ value }) =>
    key === 'inputType' || (typeof value === 'string' && source(value as ProcessSource))) ?? [];
  function render(row: ProcessRow, key: RowKey) {
    if (!view(key) || (isReference(key) && !source(sourceOf(key, row)))) return '—';
    return displayRow(row, key);
  }
  const stepOptions = computed(() => props.steps.flatMap((row, index) => {
    if (!isId(row.id)) return [];
    const label = render(row, 'operationId');
    return [{ value: row.id, desc: '工序 ' + (index + 1) + (label === '—' ? '' : ' · ' + label) }];
  }));
  const stepLabel = (row: ProcessRow) => stepOptions.value.find((option) => option.value === row.stepId)?.desc ?? '请重新选择所属工序';
  function pickStep(value: unknown) {
    selected.value = isId(value) && stepOptions.value.some((item) => item.value === value) ? value : undefined;
  }
  watch(stepOptions, (items) => {
    if (!items.some((item) => item.value === selected.value)) selected.value = items.length === 1 ? items[0].value : undefined;
  }, { immediate: true, flush: 'sync' });
  async function add() {
    if (props.disabled || !props.editable || !append(props.group) || (props.group !== 'steps' && !selected.value)) return;
    emit('add', props.group === 'steps' ? undefined : selected.value);
    await nextTick();
    reveal(current.value.length - 1);
  }
  // 对同一列按来源拆开，用料的面料和辅料不能共用一份扩展值或请求。
  function reference(key: RowKey, kind: ProcessSource, label: string) {
    return useReferenceFields<ProcessRow>({
      source: sourceInfo[kind].module, label, slot: key + kind, view: 'detail',
      rows: () => current.value,
      id: (row) => {
        const id = row[key];
        return isId(row.id) && isId(id) && sourceOf(key, row) === kind && referenceLabel(row, key) ? id : undefined;
      },
      enabled: () => groupVisible(props.group) && view(key) && source(kind) && anchors.visible(key),
    }).columns;
  }
  const references = props.group === 'steps' ? [
    reference('operationId', 'OUTSOURCE', '外发工序'),
    reference('processingMaterialId', 'FABRIC', '加工面料'),
    reference('recipientId', 'SUPPLIER', '加工供应商'),
    reference('recipientId', 'FACTORY', '加工厂'),
  ] : props.group === 'materials' ? [
    reference('materialId', 'FABRIC', '原料面料'),
    reference('materialId', 'ACCESSORY', '原料辅料'),
    reference('styleId', 'STYLE', '款号'),
    reference('supplierId', 'SUPPLIER', '原料供应商'),
  ] : [];
  const columns = computed(() => [
    { title: '行', dataIndex: 'position', width: 64, configurable: false, headerQuery: 'resize' },
    ...(props.group === 'steps' ? [] : [{ title: '所属工序', dataIndex: 'stepAnchor', width: 205, configurable: false, headerValue: stepLabel }]),
    ...rowKeys[props.group].filter(view).map((field) => ({
      title: rowLabels[field] + (['inputType', 'operationId', 'materialId', 'materialKind', 'craft'].includes(field) ? ' *' : ''),
      field, dataIndex: field, key: field,
      width: isReference(field) || field === 'craft' || (limits[field] ?? 0) >= 200 ? 230 : digits[field] ? 160 : 145,
      headerValue: (row: ProcessRow) => render(row, field),
    })),
    ...rowColumns.columns(props.group),
    ...references.flatMap((list) => list.value),
    ...(props.editable ? [{ title: '操作', dataIndex: 'actions', width: 76, fixed: 'right', configurable: false }] : []),
  ]);
</script>
<style scoped>
  .group { min-width: 0; margin-top: 12px; }
  .text { white-space: pre-wrap; overflow-wrap: anywhere; }
  .amount { width: 100%; }
</style>
