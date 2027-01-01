<template>
  <RecordTable
    ref="table"
    :table-id="TABLE_ID_CONST.BUSINESS.WORKSTATION_PLAN_LINES"
    :row-key="identity"
    :columns="columns"
    :data-source="rows"
    :local-value="display"
    bordered
    size="small"
    :pagination="false"
    :scroll="{ x: 'max-content', y: 'max(250px,calc(100dvh - 495px))' }"
    @column-visibility="anchors.changed"
  >
    <template #action>
      <a-button v-if="canAppend" type="primary" :disabled="busy || !owner || !steps.length || rows.length >= 500"
        @click="append">添加分配</a-button>
      <a-button v-if="table?.hasQuery" @click="table.reset()">重置筛选与排序</a-button>
      <RowSettings group="lines" :disabled="busy || dirty" />
    </template>
    <template #bodyCell="{ record, column }">
      <span v-if="column.dataIndex === 'position'">{{ rowNumber(record) }}</span>
      <RowCell v-else-if="column.dynamic" :rows="[record]" :item="column.dynamic" group="lines" :editable="writable('lines') && !busy" />
      <a-button v-else-if="column.dataIndex === 'remove'" type="link" danger
        :disabled="busy || !mayRemove(record, writable, person)" @click="remove(record)">移除</a-button>
      <template v-else-if="visible.includes(column.dataIndex)">
        <span v-if="!mutable(record, column.dataIndex)">{{ display(record, column.dataIndex) }}</span>
        <a-select v-else-if="column.dataIndex === 'stepId'" v-model:value="record.stepId" show-search allow-clear option-filter-prop="label"
          :disabled="busy" :options="options" class="full" placeholder="选择制单工序" @change="step(record)" />
        <a-checkbox v-else-if="column.dataIndex === 'borrowed'" v-model:checked="record.borrowed" :disabled="busy"
          @change="changeTeam(record)">借调</a-checkbox>
        <CommonSelect v-else-if="column.dataIndex === 'employeeId' || column.dataIndex === 'equipmentId'"
          v-model:value="record[column.dataIndex]" type="workstationSource" remote-search allow-clear
          :params="{ workstationSource: person ? 'EMPLOYEE' : 'MACHINE', workstationOwnerId: owner, workstationBorrowed: !!record.borrowed }"
          :disabled="busy || !owner" :placeholder="person ? '选择员工' : '选择机台'" class="full"
          @option-change="(value?: string, label?: string) => assign(record, value, label)" />
        <a-input v-else v-model:value="record[column.dataIndex]" :maxlength="column.dataIndex === 'stationNo' ? 160 : 255"
          :disabled="busy" allow-clear />
      </template>
    </template>
  </RecordTable>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import type { Draft, Line, Step } from '/@/api/business/workstation/plan/plan-model';
  import type { Id } from '/@/types/id';
  import type { RecordTableHandle } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useSourceRowNumber } from '/@/components/business/design/detail-page';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { labels, mayRemove, type Field } from './rules';

  const props = defineProps<{
    draft: Draft;
    steps: Step[];
    copying: boolean;
    busy: boolean;
    dirty: boolean;
    shown: (key: Field) => boolean;
    writable: (key: Field) => boolean;
  }>();
  const table = ref<RecordTableHandle>();
  const dynamic = useRowColumns();
  const anchors = useReferenceAnchors();
  const rows = computed(() => props.draft.lines ?? []);
  const person = computed(() => props.draft.mode === 'PERSON');
  const owner = computed(() => person.value ? props.draft.teamId : props.draft.groupId);
  const options = computed(() => props.steps.map(({ id, label }) => ({ value: id, label })));
  const rowNumber = useSourceRowNumber(rows);
  const canAppend = computed(() => !props.copying && props.writable('lines') && props.writable('stepId') &&
    props.writable(person.value ? 'employeeId' : 'equipmentId'));
  const visible = computed(() => {
    const keys: Field[] = person.value ? ['stepId', 'borrowed', 'employeeId', 'stationNo', 'lineRemark']
      : ['stepId', 'equipmentId', 'stationNo', 'lineRemark'];
    return keys.filter(props.shown);
  });
  function source(key: 'stepId' | 'employeeId' | 'equipmentId') {
    return useReferenceFields<Line>({
      source: key === 'stepId' ? 'processOperation' : key === 'employeeId' ? 'personnelEmployee' : 'workstationEquipment',
      label: labels[key],
      slot: key,
      rows: () => rows.value,
      completeRows: true,
      id: (row) => key === 'stepId' ? row.operationId : row[key],
      enabled: () => visible.value.includes(key) && anchors.visible(key) && props.shown('lines'),
    }).columns;
  }
  const operations = source('stepId'), people = source('employeeId'), machines = source('equipmentId');
  const attached = (key: Field) => key === 'stepId' ? operations.value : key === 'employeeId' ? people.value
    : key === 'equipmentId' ? machines.value : [];
  const columns = computed(() => [
    { title: '行号', dataIndex: 'position', width: 62, fixed: 'left', headerQuery: false },
    ...visible.value.flatMap((key) => [
      { title: labels[key] + (key.endsWith('Id') ? ' *' : ''), dataIndex: key, width: key.endsWith('Id') ? 225 : key === 'borrowed' ? 96 : 174,
        customCell: () => ({ 'data-field': key }) },
      ...attached(key),
    ]),
    ...dynamic.columns('lines').map((column) => ({ ...column, customCell: () => ({ 'data-field': column.dataIndex }) })),
    ...(canAppend.value ? [{ title: '操作', dataIndex: 'remove', width: 78, fixed: 'right', headerQuery: false }] : []),
  ]);
  const ids = new WeakMap<Line, string>();
  let index = 0;
  function identity(line: Line) {
    if (line.id) return line.id;
    if (!ids.has(line)) ids.set(line, 'draft-' + ++index);
    return ids.get(line)!;
  }
  function mutable(row: Line, key: Field) {
    if (!props.writable('lines') || !props.writable(key)) return false;
    return ['stationNo', 'lineRemark'].includes(key) || (!row.id && !props.copying);
  }
  function display(row: Line, key: string) {
    if (key === 'stepId') return row.stepIdLabel ?? '—';
    if (key === 'employeeId') return row.employeeIdLabel ?? '—';
    if (key === 'equipmentId') return row.equipmentIdLabel ?? '—';
    if (key === 'borrowed') return row.borrowed ? '是' : '否';
    if (key === 'stationNo' || key === 'lineRemark') return row[key] || '—';
    return '';
  }
  function step(row: Line) {
    const current = props.steps.find((option) => option.id === row.stepId);
    row.operationId = current?.operationId;
    row.stepIdLabel = current?.label;
  }
  function changeTeam(row: Line) {
    row.employeeId = undefined;
    row.employeeIdLabel = undefined;
  }
  function assign(row: Line, value?: Id, label?: string) {
    if (person.value) {
      row.employeeId = value;
      row.employeeIdLabel = label;
    } else {
      row.equipmentId = value;
      row.equipmentIdLabel = label;
    }
  }
  function append() {
    if (props.busy || !owner.value || !props.steps.length || !canAppend.value || rows.value.length >= 500) return;
    table.value?.reset();
    rows.value.push({});
  }
  function remove(row: Line) {
    if (props.busy || !canAppend.value || !mayRemove(row, props.writable, person.value)) return;
    const position = rows.value.indexOf(row);
    if (position >= 0) rows.value.splice(position, 1);
  }
</script>

<style scoped>
  .full { width: 100%; }
</style>
