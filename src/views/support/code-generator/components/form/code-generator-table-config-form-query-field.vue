<!--
  * 代码生成查询条件
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <a-row class="table-btn-block"
    ><div class="table-operate-block">
      <a-button :disabled="!list.single" @click="list.single && list.open(list.single)">详情</a-button><a-button type="primary" @click="addQuery">添加查询条件</a-button>
      <a-button danger :disabled="!list.targets.length" @click="onDelete">删除</a-button>
    </div></a-row
  >
  <div data-change-field="queryFields">
    <RecordTable
      ref="queryTable"
      :local-value="queryValue"
      v-bind="list.table"
      @rows-change="displayedRows = $event"
      id="codeQueryFieldsTable"
      size="small"
      bordered
      class="margin-top10"
      :data-source="tableData"
      row-class-name="column-row"
      :columns="columns"
      row-key="rowKey"
      :pagination="false"
    >
      <template #bodyCell="{ record, column }">
        <template v-if="column.dataIndex === 'drag'">
          <span class="handle" title="拖动调整顺序" style="cursor: grab"><DragOutlined /></span>
        </template>
        <template v-else-if="column.dataIndex === 'label'"><a-input v-model:value="record.label" placeholder="关键字查询" /></template>
        <template v-else-if="column.dataIndex === 'fieldName'"><a-input v-model:value="record.fieldName" placeholder="keywords" /></template>
        <template v-else-if="column.dataIndex === 'width'"><a-input v-model:value="record.width" placeholder="150px" /></template>
        <template v-else-if="column.dataIndex === 'queryTypeEnum'">
          <EnumSelect
            v-model:value="record.queryTypeEnum"
            width="100%"
            enum-name="CODE_QUERY_FIELD_QUERY_TYPE_ENUM"
            @change="onChangeQueryType($event, record)"
          />
        </template>
        <template v-else-if="column.dataIndex === 'columnNameList'">
          <a-select
            v-model:value="record.columnNameList"
            show-search
            style="width: 100%"
            :mode="record.queryTypeEnum === CODE_QUERY_FIELD_QUERY_TYPE_ENUM.LIKE.value ? 'multiple' : ''"
            @change="onSelectColumn(record)"
          >
            <a-select-option v-for="item in tableColumns" :key="item.columnName" :value="item.columnName">
              {{ item.columnName }} <span v-show="item.columnComment">（{{ item.columnComment }}）</span>
            </a-select-option>
          </a-select>
        </template>
      </template>
    </RecordTable>
  </div>
  <div class="query-table-page">
    <span class="record-count">共 {{ displayedRows.length }} 条，已选 {{ list.selected.length }} 条</span>
  </div>
  <RecordPreview :list="list" :columns="columns" title="字段详情" />
</template>

<script setup lang="ts">
  import { refreshGeneratorRows, type GeneratorConfig, type GeneratorColumn, type GeneratorQuery } from '../../generator-model';
  import { useRecordList, type RecordTableHandle } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import Sortable from 'sortablejs';
  import { nextTick, onBeforeUnmount, ref } from 'vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { CODE_QUERY_FIELD_QUERY_TYPE_ENUM } from '/@/constants/support/code-generator-const';
  import { isJsonDataType } from '../../code-generator-util';
  import { convertLowerCamel } from '/@/utils/str-util';

  const columns = [
    { title: '拖拽', dataIndex: 'drag', width: 60 },
    { title: '查询类型', dataIndex: 'queryTypeEnum', width: 130 },
    { title: '查询列', dataIndex: 'columnNameList' },
    { title: '条件名称', dataIndex: 'label', width: 150 },
    { title: '字段命名', dataIndex: 'fieldName', width: 150 },
    { title: '宽度', dataIndex: 'width', width: 150 },
  ];
  const tableData = ref<Record<string, any>[]>([]);
  const tableColumns = ref<GeneratorColumn[]>([]);
  let rowKeyCounter = 1;

  function setData(tableColumnInfos: GeneratorColumn[], config: GeneratorConfig, afterSave = false) {
    if (!afterSave) {
      list.closePreview();
      list.clear();
      list.locate(undefined);
      queryTable.value?.reset();
      rowKeyCounter = 1;
    }
    const jsonColumnNames = new Set(tableColumnInfos.filter((column) => isJsonDataType(column.dataType)).map((column) => column.columnName));
    const configFields = (config.queryFields ?? []).filter((field) => !containsJsonColumn(field.columnNameList, jsonColumnNames));
    // 查询条件没有服务端行号。只复用字段命名唯一的本地行键，避免拖动、删除后定位到另一条。
    const keys = new Map<string, string>();
    if (afterSave) {
      for (const row of tableData.value) keys.set(row.fieldName, keys.has(row.fieldName) ? '' : row.rowKey);
      const names = new Set<string>();
      for (const field of configFields) {
        if (names.has(field.fieldName)) keys.delete(field.fieldName);
        names.add(field.fieldName);
      }
    }
    const fields = configFields.map((field) => {
      const columns = field.columnNameList;
      const single = field.queryTypeEnum !== CODE_QUERY_FIELD_QUERY_TYPE_ENUM.LIKE.value && Array.isArray(columns) && columns.length === 1;
      const prior = field.fieldName && keys.get(field.fieldName);
      keys.delete(field.fieldName);
      return { ...field, columnNameList: single ? columns[0] : columns, rowKey: prior || `rowKey${rowKeyCounter++}` };
    });
    tableData.value = afterSave ? refreshGeneratorRows(tableData.value, fields, 'rowKey') : fields;
    tableColumns.value = tableColumnInfos.filter((column) => !isJsonDataType(column.dataType));
    nextTick(() => initDrag());
  }

  function containsJsonColumn(columnNameList: GeneratorQuery['columnNameList'], jsonColumnNames: Set<string>) {
    const columnNames = Array.isArray(columnNameList) ? columnNameList : columnNameList ? [columnNameList] : [];
    return columnNames.some((columnName) => jsonColumnNames.has(columnName));
  }

  const queryTable = ref<RecordTableHandle & { $el: HTMLElement }>();
  async function addQuery() {
    const rowKey = `rowKey${rowKeyCounter++}`;
    tableData.value.push({ rowKey, label: '', fieldName: '', queryTypeEnum: '', columnNameList: null, width: '200px' });
    const row = tableData.value[tableData.value.length - 1];
    list.closePreview();
    list.clear();
    queryTable.value?.reset();
    await nextTick();
    if (!displayedRows.value.includes(row)) return;
    list.locate(rowKey);
    await queryTable.value?.focusRow(rowKey);
  }

  function queryValue(row: Record<string, any>, field: string) {
    return field === 'drag' ? tableData.value.indexOf(row) + 1 : row[field];
  }
  function onDelete() {
    const removed = new Set(list.targets);
    tableData.value = tableData.value.filter((item) => !removed.has(item));
  }
  let sortable: Sortable | undefined;
  onBeforeUnmount(() => sortable?.destroy());
  function canReorder() {
    return !queryTable.value?.hasQuery && displayedRows.value.length === tableData.value.length &&
      displayedRows.value.every((entry, index) => entry === tableData.value[index]);
  }
  function initDrag() {
    const tbody = queryTable.value?.$el.querySelector?.<HTMLElement>('tbody');
    if (!tbody) return;
    sortable?.destroy();
    sortable = Sortable.create(tbody, {
      animation: 300,
      handle: '.handle',
      draggable: 'tr.record-row',
      onMove: canReorder,
      onEnd: ({ oldDraggableIndex: from, newDraggableIndex: to }: { oldDraggableIndex?: number; newDraggableIndex?: number }) => {
        if (from == null || to == null || from === to || !canReorder()) return;
        const [moved] = tableData.value.splice(from, 1);
        tableData.value.splice(to, 0, moved);
      },
    });
  }

  function onChangeQueryType(queryType: string, record: GeneratorQuery) {
    record.columnNameList = queryType === CODE_QUERY_FIELD_QUERY_TYPE_ENUM.LIKE.value ? [] : null;
  }

  function onSelectColumn(record: GeneratorQuery) {
    if (Array.isArray(record.columnNameList)) {
      return;
    }
    const column = tableColumns.value.find((item) => item.columnName === record.columnNameList);
    record.fieldName = column?.columnName ? convertLowerCamel(column.columnName) : '';
    record.label = column?.columnComment ? convertLowerCamel(column.columnComment) : '';
  }

  function getFieldsForm() {
    return tableData.value.map((item) => ({
      label: item.label,
      width: item.width,
      fieldName: item.fieldName,
      queryTypeEnum: item.queryTypeEnum,
      columnNameList: typeof item.columnNameList === 'string' ? [item.columnNameList] : item.columnNameList,
    }));
  }

  defineExpose({ setData, getFieldsForm });
  const displayedRows = ref<Record<string, any>[]>([]);
  const list = useRecordList(() => displayedRows.value, { key: (row) => row.rowKey });
</script>

<style lang="less" scoped></style>
