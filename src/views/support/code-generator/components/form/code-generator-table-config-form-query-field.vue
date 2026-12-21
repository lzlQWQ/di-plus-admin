<!--
  * 代码生成查询条件
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <a-row><a-button type="primary" @click="addQuery">添加查询条件</a-button></a-row>
  <a-table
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
    <template #bodyCell="{ record, index, column }">
      <template v-if="column.dataIndex === 'drag'">
        <a-button type="text" class="handle" size="small" style="width: 100%; text-align: left"
          ><template #icon><drag-outlined /></template
        ></a-button>
      </template>
      <template v-else-if="column.dataIndex === 'label'"><a-input v-model:value="record.label" placeholder="关键字查询" /></template>
      <template v-else-if="column.dataIndex === 'fieldName'"><a-input v-model:value="record.fieldName" placeholder="keywords" /></template>
      <template v-else-if="column.dataIndex === 'width'"><a-input v-model:value="record.width" placeholder="150px" /></template>
      <template v-else-if="column.dataIndex === 'queryTypeEnum'">
        <EnumSelect
          v-model:value="record.queryTypeEnum"
          width="100%"
          enum-name="CODE_QUERY_FIELD_QUERY_TYPE_ENUM"
          @change="(value) => onChangeQueryType(value, record)"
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
      <template v-else-if="column.dataIndex === 'operate'"
        ><div class="table-operate"><a-button type="link" danger @click="onDelete(index)">删除</a-button></div></template
      >
    </template>
  </a-table>
</template>

<script setup lang="ts">
  import Sortable from 'sortablejs';
  import { nextTick, ref } from 'vue';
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
    { title: '操作', dataIndex: 'operate', width: 60 },
  ];
  const tableData = ref([]);
  const tableColumns = ref([]);
  let rowKeyCounter = 1;

  function setData(tableColumnInfos, config) {
    rowKeyCounter = 1;
    const jsonColumnNames = new Set(tableColumnInfos.filter((column) => isJsonDataType(column.dataType)).map((column) => column.columnName));
    const configFields = config?.queryFields ?? [];
    tableData.value = configFields
      .filter((field) => !containsJsonColumn(field.columnNameList, jsonColumnNames))
      .map((field) => ({ ...field, rowKey: `rowKey${rowKeyCounter++}` }));
    tableColumns.value = tableColumnInfos.filter((column) => !isJsonDataType(column.dataType));
    nextTick(() => initDrag());
  }

  function containsJsonColumn(columnNameList, jsonColumnNames: Set<string>) {
    const columnNames = Array.isArray(columnNameList) ? columnNameList : columnNameList ? [columnNameList] : [];
    return columnNames.some((columnName) => jsonColumnNames.has(columnName));
  }

  function addQuery() {
    tableData.value.push({ rowKey: `rowKey${rowKeyCounter++}`, label: '', fieldName: '', queryTypeEnum: '', columnNameList: null, width: '200px' });
  }

  function onDelete(index) {
    const tempList = [...tableData.value];
    tempList.splice(index, 1);
    tableData.value = [];
    nextTick(() => {
      tableData.value = tempList;
    });
  }

  function initDrag() {
    const tbody = document.querySelector('#codeQueryFieldsTable tbody');
    if (!tbody) {
      return;
    }
    Sortable.create(tbody, {
      animation: 300,
      dragClass: 'ghost-class',
      ghostClass: 'ghost-class',
      chosenClass: 'ghost-class',
      handle: '.handle',
      onEnd: ({ oldIndex, newIndex }) => {
        if (oldIndex === undefined || newIndex === undefined) {
          return;
        }
        const oldRow = tableData.value.splice(oldIndex - 1, 1)[0];
        tableData.value.splice(newIndex - 1, 0, oldRow);
      },
    });
  }

  function onChangeQueryType(queryType, record) {
    record.columnNameList = queryType === CODE_QUERY_FIELD_QUERY_TYPE_ENUM.LIKE.value ? [] : null;
  }

  function onSelectColumn(record) {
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
</script>

<style lang="less" scoped></style>
