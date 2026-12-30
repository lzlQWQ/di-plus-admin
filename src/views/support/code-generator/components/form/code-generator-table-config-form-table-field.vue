<!--  * 代码生成 列表  *   * @author lzl  * @date 2026-08-19-->
<template>
  <a-alert :closable="true" message="请务必将每一个字段的 “ 字段名词 ” 填写完整！！！" type="success" show-icon>
    <template #icon><smile-outlined /></template>
  </a-alert>
  <a-row class="table-btn-block"
    ><div class="table-operate-block"><a-button :disabled="!list.single" @click="list.single && list.open(list.single)">详情</a-button></div></a-row
  >
  <div data-change-field="tableFields">
    <RecordTable
      v-bind="list.table"
      @rows-change="displayedRows = $event"
      size="small"
      bordered
      :scroll="{ x: 1000 }"
      class="margin-top10"
      :data-source="tableData"
      :columns="columns"
      row-key="columnName"
      :pagination="false"
    >
      <template #bodyCell="{ record, column }">
        <template v-if="column.dataIndex === 'showFlag'"> <a-checkbox v-model:checked="record.showFlag" /> </template>
        <template v-if="column.dataIndex === 'fieldName'"> <a-input v-model:value="record.fieldName" /> </template>
        <template v-if="column.dataIndex === 'label'"> <a-input v-model:value="record.label" /> </template>
        <template v-if="column.dataIndex === 'width'"> <a-input-number v-model:value="record.width" /> </template>
        <template v-if="column.dataIndex === 'ellipsisFlag'">
          <a-checkbox v-model:checked="record.ellipsisFlag">自动省略</a-checkbox>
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
  import { refreshGeneratorRows, type GeneratorConfig, type GeneratorColumn, type GeneratorField } from '../../generator-model';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { ref } from 'vue';
  import { convertLowerCamel } from '/@/utils/str-util'; //------------------------ 全局数据 ---------------------
  //------------------------ 表格渲染 ---------------------
  const columns = ref([
    { title: '列名', dataIndex: 'columnName', width: 120, ellipsis: true },
    { title: '列描述', dataIndex: 'columnComment', width: 120, ellipsis: true },
    { title: '显示', dataIndex: 'showFlag', width: 50 },
    { title: '字段名词', dataIndex: 'label', width: 120 },
    { title: '字段命名', dataIndex: 'fieldName', width: 120 },
    { title: '宽度', dataIndex: 'width', width: 80 },
    { title: 'ellipsis', dataIndex: 'ellipsisFlag', width: 100 },
  ]);
  const tableData = ref<Record<string, any>[]>([]); // -------------------  表格数据 -------------------
  //初始化设置数据
  function setData(tableColumns: GeneratorColumn[], config: GeneratorConfig, afterSave = false) {
    let fields = [];
    for (let column of tableColumns) {
      let configField = getConfigField(config.tableFields, column.columnName);
      let field = {
        columnName: column.columnName,
        columnComment: column.columnComment,
        dataType: column.dataType, //表单
        showFlag: configField ? configField.showFlag : !['id', 'deleted'].includes(column.columnName),
        label: configField ? configField.label : column.columnComment,
        fieldName: configField ? configField.fieldName : convertLowerCamel(column.columnName),
        width: configField ? configField.width : null,
        ellipsisFlag: configField ? configField.ellipsisFlag : true,
      };
      fields.push(field);
    }
    tableData.value = afterSave ? refreshGeneratorRows(tableData.value, fields, 'columnName') : fields;
  } // 获取配置过的字段信息
  function getConfigField(configFields: GeneratorField[] | null | undefined, columnName: string) {
    if (!configFields) {
      return null;
    }
    let result = configFields.filter((e) => e.columnName === columnName);
    return result && result.length > 0 ? result[0] : null;
  } // 获取表单数据
  function getTaleFieldsForm() {
    return tableData.value.map((e) => {
      return { columnName: e.columnName, label: e.label, fieldName: e.fieldName, showFlag: e.showFlag, width: e.width, ellipsisFlag: e.ellipsisFlag };
    });
  }
  defineExpose({ setData, getTaleFieldsForm });
  const displayedRows = ref<Record<string, any>[]>([]);
  const list = useRecordList(() => displayedRows.value, { key: (row) => row.columnName });
</script>
