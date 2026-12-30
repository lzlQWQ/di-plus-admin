<!--
  * 代码生成字段列表
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <a-alert :closable="true" message="请务必将每一个字段的“字段名词”填写完整。" type="success" show-icon>
    <template #icon><smile-outlined /></template>
  </a-alert>

  <a-row class="table-btn-block"
    ><div class="table-operate-block">
      <a-button :disabled="!list.single" @click="list.single && list.open(list.single)">详情</a-button><a-button type="primary" @click="refreshDict">刷新字典</a-button>
      <a-button :disabled="!list.single || !isJsonField(list.single)" @click="list.single && showJsonConfig(list.single)">配置 JSON</a-button>
    </div></a-row
  >
  <div data-change-field="fields">
    <RecordTable
      :local-value="fieldValue"
      v-bind="list.table"
      @rows-change="displayedRows = $event"
      :scroll="{ x: 1450 }"
      size="small"
      bordered
      class="margin-top10"
      :data-source="tableData"
      :columns="columns"
      row-key="columnName"
      :pagination="false"
    >
      <template #bodyCell="{ text, record, column }">
        <template v-if="column.dataIndex === 'columnName'">
          <span>
            <template v-if="record.primaryKeyFlag"><a-tag color="#f50" style="line-height: 12px">主键</a-tag></template>
            <template v-if="record.autoIncreaseFlag"><a-tag color="#f50" style="line-height: 12px">自增</a-tag></template
            ><br />
            {{ text }}
          </span>
        </template>
        <template v-else-if="column.dataIndex === 'nullableFlag'"><a-tag v-if="!text" color="error">非空</a-tag></template>
        <template v-else-if="column.dataIndex === 'fieldName'"><a-input v-model:value="record.fieldName" /></template>
        <template v-else-if="column.dataIndex === 'label'"><a-input v-model:value="record.label" /></template>
        <template v-else-if="column.dataIndex === 'javaType'">
          <span v-if="isJsonField(record)" :class="{ 'pending-json-type': !record.javaType }">{{ record.javaType || '待配置' }}</span>
          <a-select v-else v-model:value="record.javaType" style="width: 100%">
            <a-select-option v-for="item in JavaTypeList" :key="item" :value="item">{{ item }}</a-select-option>
          </a-select>
        </template>
        <template v-else-if="column.dataIndex === 'jsType'">
          <span v-if="isJsonField(record)" :class="{ 'pending-json-type': !record.jsType }">{{ record.jsType || '待配置' }}</span>
          <a-select v-else v-model:value="record.jsType" style="width: 100%">
            <a-select-option v-for="item in JsTypeList" :key="item" :value="item">{{ item }}</a-select-option>
          </a-select>
        </template>
        <template v-else-if="column.dataIndex === 'jsonConfig'">
          <span v-if="isJsonField(record)">{{ record.jsonConfig ? '已配置' : '待配置' }}</span>
          <span v-else>-</span>
        </template>
        <template v-else-if="column.dataIndex === 'dict'">
          <span v-if="isJsonField(record)">-</span>
          <DictCodeSelect v-else ref="dictRef" v-model:value="record.dict" />
        </template>
        <template v-else-if="column.dataIndex === 'enumName'">
          <span v-if="isJsonField(record)">-</span>
          <a-input v-else v-model:value="record.enumName" />
        </template>
      </template>
    </RecordTable>
  </div>
  <div class="query-table-page">
    <span class="record-count">共 {{ displayedRows.length }} 条，已选 {{ list.selected.length }} 条</span>
  </div>
  <RecordPreview :list="list" :columns="columns" title="字段详情" />
  <CodeGeneratorJsonFieldConfigModal ref="jsonConfigModalRef" @save="saveJsonConfig" />
</template>

<script setup lang="ts">
  import { refreshGeneratorRows, type GeneratorConfig, type GeneratorColumn, type GeneratorField, useGeneratorTable } from '../../generator-model';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { computed, ref } from 'vue';
  import {
    checkExistEnum,
    convertJavaEnumName,
    deriveJsonFieldTypes,
    getJavaType,
    getJsType,
    isJsonDataType,
    JavaTypeList,
    JsTypeList,
    type JsonFieldConfig,
  } from '../../code-generator-util';
  import DictCodeSelect from '/@/components/support/dict-code-select/index.vue';
  import CodeGeneratorJsonFieldConfigModal from './code-generator-json-field-config-modal.vue';
  import { convertLowerCamel, convertUpperCamel } from '/@/utils/str-util';
  import _ from 'lodash';
  import { useDictStore } from '/@/store/modules/system/dict';

  const dictRef = ref();
  const jsonConfigModalRef = ref();
  const jsonConfigTargetColumnName = ref('');
  const tableInfo = useGeneratorTable();
  const columns = [
    { title: '列名', dataIndex: 'columnName', width: 120, ellipsis: true },
    { title: '列描述', dataIndex: 'columnComment', width: 120, ellipsis: true },
    { title: '列类型', dataIndex: 'dataType', width: 100, ellipsis: true },
    { title: '非空', dataIndex: 'nullableFlag', width: 60 },
    { title: '字段命名', dataIndex: 'fieldName', width: 150 },
    { title: '字段名词', dataIndex: 'label', width: 150 },
    { title: 'Java类型', dataIndex: 'javaType', width: 150 },
    { title: '前端类型', dataIndex: 'jsType', width: 130 },
    { title: 'JSON配置', dataIndex: 'jsonConfig', width: 110 },
    { title: '字典', dataIndex: 'dict', width: 150 },
    { title: '枚举', dataIndex: 'enumName', width: 150 },
  ];
  const tableData = ref<(GeneratorField & GeneratorColumn)[]>([]);

  function refreshDict() {
    useDictStore().refreshData();
  }

  function isJsonField(record: { dataType?: string }) {
    return isJsonDataType(record.dataType);
  }

  function setData(tableColumns: GeneratorColumn[], config: GeneratorConfig, afterSave = false) {
    const fields = [];
    const basic = config.basic;
    let removePrefixTableName = tableInfo.tableName;
    if (_.startsWith(tableInfo.tableName, 't_')) {
      removePrefixTableName = _.trim(removePrefixTableName, '_t');
    }
    let moduleName = basic && basic.javaClassName ? basic.javaClassName : basic && basic.moduleName ? basic.moduleName : removePrefixTableName;
    moduleName = convertUpperCamel(moduleName);

    for (const column of tableColumns) {
      const configField = getConfigField(config.fields, column.columnName);
      const jsonField = isJsonDataType(column.dataType);
      const jsonConfig = jsonField ? configField?.jsonConfig ?? null : null;
      const derivedJsonTypes = deriveJsonFieldTypes(jsonConfig);
      fields.push({
        columnName: column.columnName,
        columnComment: column.columnComment,
        dataType: column.dataType,
        nullableFlag: column.nullableFlag,
        primaryKeyFlag: column.primaryKeyFlag,
        autoIncreaseFlag: column.autoIncreaseFlag,
        fieldName: configField ? configField.fieldName : convertLowerCamel(column.columnName),
        label: configField ? configField.label : column.columnComment,
        javaType: jsonField ? derivedJsonTypes.javaType : configField ? configField.javaType : getJavaType(column.dataType),
        jsType: jsonField ? derivedJsonTypes.jsType : configField ? configField.jsType : getJsType(column.dataType),
        jsonConfig,
        dict: jsonField ? null : configField ? configField.dict : null,
        enumName:
          !jsonField && configField
            ? configField.enumName
            : !jsonField && checkExistEnum(column.columnComment)
            ? convertJavaEnumName(moduleName, column.columnName)
            : null,
      });
    }
    tableData.value = afterSave ? refreshGeneratorRows(tableData.value, fields, 'columnName') : fields;
  }

  function getConfigField(configFields: GeneratorField[] | null | undefined, columnName: string) {
    if (!configFields) {
      return null;
    }
    return configFields.find((item) => item.columnName === columnName) ?? null;
  }

  function showJsonConfig(record: GeneratorField) {
    if (jsonConfigModalRef.value?.visible) return;
    jsonConfigTargetColumnName.value = record.columnName;
    jsonConfigModalRef.value.showModal(record.jsonConfig);
  }

  function saveJsonConfig(jsonConfig: JsonFieldConfig) {
    const field = tableData.value.find((item) => item.columnName === jsonConfigTargetColumnName.value);
    if (!field) {
      return;
    }
    const derivedJsonTypes = deriveJsonFieldTypes(jsonConfig);
    field.jsonConfig = jsonConfig;
    field.javaType = derivedJsonTypes.javaType;
    field.jsType = derivedJsonTypes.jsType;
    field.dict = null;
    field.enumName = null;
  }

  function getFieldsForm() {
    return tableData.value.map((field) => {
      const jsonField = isJsonField(field);
      const derivedJsonTypes = jsonField ? deriveJsonFieldTypes(field.jsonConfig) : null;
      return {
        columnName: field.columnName,
        columnComment: field.columnComment,
        dataType: field.dataType,
        label: field.label,
        fieldName: field.fieldName,
        javaType: derivedJsonTypes ? derivedJsonTypes.javaType : field.javaType,
        jsType: derivedJsonTypes ? derivedJsonTypes.jsType : field.jsType,
        jsonConfig: jsonField ? field.jsonConfig : null,
        dict: jsonField ? null : field.dict,
        enumName: jsonField ? null : field.enumName,
        primaryKeyFlag: field.primaryKeyFlag,
        autoIncreaseFlag: field.autoIncreaseFlag,
      };
    });
  }

  defineExpose({ setData, getFieldsForm, nestedOpen: computed(() => !!jsonConfigModalRef.value?.visible) });
  const displayedRows = ref<(GeneratorField & GeneratorColumn)[]>([]);
  const list = useRecordList(() => displayedRows.value, { key: (row) => row.columnName });
  function fieldValue(row: Record<string, any>, field: string) {
    if (field === 'jsonConfig') return isJsonField(row) ? (row.jsonConfig ? '已配置' : '待配置') : '-';
    if (field === 'nullableFlag') return row.nullableFlag ? '' : '非空';
    return row[field];
  }
</script>

<style lang="less" scoped>
  .pending-json-type {
    color: #faad14;
  }
</style>
