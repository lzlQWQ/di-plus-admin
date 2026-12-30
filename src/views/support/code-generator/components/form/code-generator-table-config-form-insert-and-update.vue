<!--
  * 代码生成新增和更新配置
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <a-row class="margin-top10">
    <a-col flex="350px">
      <a-form ref="formRef" :model="formData" style="width: 350px" :rules="formRules" :label-col="{ span: 5 }" :wrapper-col="{ span: 16 }">
        <a-form-item label="是否支持" name="isSupportInsertAndUpdate">
          <a-radio-group v-model:value="formData.isSupportInsertAndUpdate" button-style="solid">
            <a-radio-button :value="true">支持</a-radio-button>
            <a-radio-button :value="false">不支持添加、修改</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="formData.isSupportInsertAndUpdate" label="页面方式" name="pageType">
          <a-radio-group v-model:value="formData.pageType" button-style="solid">
            <a-radio-button :value="CODE_INSERT_AND_UPDATE_PAGE_ENUM.MODAL.value">{{ CODE_INSERT_AND_UPDATE_PAGE_ENUM.MODAL.desc }}</a-radio-button>
            <a-radio-button :value="CODE_INSERT_AND_UPDATE_PAGE_ENUM.DRAWER.value">{{ CODE_INSERT_AND_UPDATE_PAGE_ENUM.DRAWER.desc }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item
          v-if="formData.isSupportInsertAndUpdate"
          v-show="formData.pageType !== CODE_INSERT_AND_UPDATE_PAGE_ENUM.PAGE.value"
          label="页面宽度"
          name="width"
        >
          <a-input-number
            v-model:value="formData.width"
            :min="1"
            :max="100"
            :precision="0"
            style="width: 100%"
            placeholder="请输入 1～100 的整数百分比"
            addon-after="%"
          />
          <div class="form-item-help">默认宽度为 80%；有明确布局需求时可填写 1～100 的整数百分比。</div>
        </a-form-item>
        <a-form-item v-if="formData.isSupportInsertAndUpdate" label="每行数量" name="countPerLine">
          <a-input-number v-model:value="formData.countPerLine" style="width: 100%" :max="24" placeholder="请输入每行数量" />
        </a-form-item>
      </a-form>
    </a-col>
    <a-col v-if="formData.isSupportInsertAndUpdate" flex="auto" style="height: auto; width: 500px">
      <div class="form-preview">
        <a-row v-for="rowIndex in 3" :key="rowIndex" :gutter="20" :class="{ 'margin-top10': rowIndex > 1 }" justify="space-around">
          <a-col v-for="columnIndex in formData.countPerLine" :key="columnIndex" class="form-item" :span="spanPerLine"
            ><div class="gutter-box">字段</div></a-col
          >
        </a-row>
      </div>
    </a-col>
  </a-row>
  <a-row v-if="formData.isSupportInsertAndUpdate" class="table-btn-block"
    ><div class="table-operate-block"><a-button :disabled="!list.single" @click="list.single && list.open(list.single)">详情</a-button></div></a-row
  >
  <div data-change-field="fieldList">
    <RecordTable
      v-bind="list.table"
      @rows-change="displayedRows = $event"
      v-if="formData.isSupportInsertAndUpdate"
      size="small"
      :scroll="{ x: 1000 }"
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
        <template v-else-if="column.dataIndex === 'requiredFlag'"><a-checkbox v-model:checked="record.requiredFlag" /></template>
        <template v-else-if="column.dataIndex === 'insertFlag'"><a-checkbox v-model:checked="record.insertFlag" /></template>
        <template v-else-if="column.dataIndex === 'updateFlag'"><a-checkbox v-model:checked="record.updateFlag" /></template>
        <template v-else-if="column.dataIndex === 'frontComponent'">
          <span v-if="isJsonField(record)">不生成</span>
          <EnumSelect v-else v-model:value="record.frontComponent" width="100%" enum-name="CODE_FRONT_COMPONENT_ENUM" />
        </template>
      </template>
    </RecordTable>
  </div>
  <div v-if="formData.isSupportInsertAndUpdate" class="query-table-page">
    <span class="record-count">共 {{ displayedRows.length }} 条，已选 {{ list.selected.length }} 条</span>
  </div>
  <RecordPreview v-if="formData.isSupportInsertAndUpdate" :list="list" :columns="columns" title="字段详情" />
</template>

<script setup lang="ts">
  import { refreshGeneratorRows, type GeneratorConfig, type GeneratorColumn, type GeneratorField } from '../../generator-model';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { computed, reactive, ref } from 'vue';
  import { checkExistEnum, getFrontComponent, isJsonDataType } from '../../code-generator-util';
  import { CODE_FRONT_COMPONENT_ENUM, CODE_INSERT_AND_UPDATE_PAGE_ENUM } from '/@/constants/support/code-generator-const';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { message } from 'ant-design-vue';

  const formRef = ref();
  const defaultFormData = {
    isSupportInsertAndUpdate: true,
    pageType: CODE_INSERT_AND_UPDATE_PAGE_ENUM.DRAWER.value,
    width: 80,
    countPerLine: 1,
  };
  const formData = reactive({ ...defaultFormData });
  const formRules = {
    isSupportInsertAndUpdate: [{ required: true, message: '请输入是否允许增加、修改' }],
    pageType: [{ required: true, message: '请输入页面方式' }],
    width: [
      { required: true, message: '请输入表单宽度百分比' },
      { type: 'number', min: 1, max: 100, message: '请输入 1～100 的整数百分比' },
    ],
    countPerLine: [{ required: true, message: '请输入每行数量' }],
  };
  const spanPerLine = computed(() => parseInt(String(20 / formData.countPerLine)));
  const columns = [
    { title: '列名', dataIndex: 'columnName', width: 120, ellipsis: true },
    { title: '列描述', dataIndex: 'columnComment', width: 120, ellipsis: true },
    { title: '列类型', dataIndex: 'dataType', width: 100, ellipsis: true },
    { title: '非空', dataIndex: 'nullableFlag', width: 60 },
    { title: '必填', dataIndex: 'requiredFlag', width: 35 },
    { title: '新增', dataIndex: 'insertFlag', width: 35 },
    { title: '更新', dataIndex: 'updateFlag', width: 35 },
    { title: '前端组件', dataIndex: 'frontComponent', width: 100 },
  ];
  const tableData = ref<Record<string, any>[]>([]);
  const DEFAULT_EXCLUDED_COLUMNS = new Set(['id', 'deleted', 'create_by', 'create_time', 'update_by', 'update_time']);

  function isJsonField(record: { dataType?: string }) {
    return isJsonDataType(record.dataType);
  }

  function setData(tableColumns: GeneratorColumn[], config: GeneratorConfig, afterSave = false) {
    Object.assign(formData, defaultFormData);
    if (config.insertAndUpdate) {
      formData.isSupportInsertAndUpdate = config.insertAndUpdate.isSupportInsertAndUpdate ?? defaultFormData.isSupportInsertAndUpdate;
      formData.pageType = config.insertAndUpdate.pageType ?? defaultFormData.pageType;
      formData.width = config.insertAndUpdate.width ?? defaultFormData.width;
      formData.countPerLine = config.insertAndUpdate.countPerLine ?? defaultFormData.countPerLine;
    }

    const insertAndUpdateFields = config.insertAndUpdate?.fieldList ?? null;
    const fields = [];
    for (const column of tableColumns) {
      const configField = getConfigField(insertAndUpdateFields, column.columnName);
      const jsonField = isJsonDataType(column.dataType);
      const defaultIncluded = !jsonField && !DEFAULT_EXCLUDED_COLUMNS.has(column.columnName) && !column.nullableFlag;
      fields.push({
        columnName: column.columnName,
        columnComment: column.columnComment,
        dataType: column.dataType,
        nullableFlag: column.nullableFlag,
        primaryKeyFlag: column.primaryKeyFlag,
        autoIncreaseFlag: column.autoIncreaseFlag,
        requiredFlag: configField ? configField.requiredFlag : defaultIncluded,
        insertFlag: configField ? configField.insertFlag : defaultIncluded,
        updateFlag: configField ? configField.updateFlag : defaultIncluded,
        frontComponent: jsonField
          ? undefined
          : configField?.frontComponent ??
            (checkExistEnum(column.columnComment) ? CODE_FRONT_COMPONENT_ENUM.ENUM_SELECT.value : getFrontComponent(column.dataType)),
      });
    }
    tableData.value = afterSave ? refreshGeneratorRows(tableData.value, fields, 'columnName') : fields;
  }

  function getConfigField(configFields: GeneratorField[] | null | undefined, columnName: string) {
    return configFields?.find((item) => item.columnName === columnName) ?? null;
  }

  function getFieldsForm() {
    const fieldList = tableData.value.map((field) => ({
      columnName: field.columnName,
      requiredFlag: field.requiredFlag,
      insertFlag: field.insertFlag,
      updateFlag: field.updateFlag,
      frontComponent: isJsonField(field) ? undefined : field.frontComponent,
    }));
    return {
      isSupportInsertAndUpdate: formData.isSupportInsertAndUpdate,
      pageType: formData.pageType,
      width: formData.width,
      countPerLine: formData.countPerLine,
      fieldList,
    };
  }

  function validateForm() {
    return formRef.value
      .validate()
      .then(() => true)
      .catch((error: unknown) => {
        message.error('请检查【3.增加、修改】表单，有参数验证错误');
        return Promise.reject(error);
      });
  }

  defineExpose({ setData, getFieldsForm, validateForm });
  const displayedRows = ref<Record<string, any>[]>([]);
  const list = useRecordList(() => displayedRows.value, { key: (row) => row.columnName });
</script>

<style scoped lang="less">
  .form-preview {
    padding: 15px 20px;
    background-color: var(--di-line);
  }

  .form-item {
    padding: 5px 0;
    color: white;
    text-align: center;
    background: #6541c8;
  }

  .form-item-help {
    margin-top: 4px;
    color: var(--di-subtle);
    line-height: 20px;
  }
</style>
