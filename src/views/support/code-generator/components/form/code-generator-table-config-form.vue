<!--  * 代码生成 配置信息  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel :busy="submitting" title="代码配置" :open="visibleFlag" @close="onClose">
    <a-tabs v-model:activeKey="activeKey">
      <a-tab-pane key="1" :forceRender="true">
        <template #tab>
          <span> <info-circle-outlined /> 1.基础命名 </span>
        </template>
        <CodeGeneratorTableConfigFormBasic ref="basicRef" />
      </a-tab-pane>
      <a-tab-pane key="2" :forceRender="true">
        <template #tab>
          <span> <unordered-list-outlined /> 2.字段列表 </span>
        </template>
        <CodeGeneratorTableConfigFormField ref="fieldRef" />
      </a-tab-pane>
      <a-tab-pane key="3" :forceRender="true">
        <template #tab>
          <span> <save-outlined /> 3.增加、修改 </span>
        </template>
        <CodeGeneratorTableConfigFormInsertAndUpdate ref="insertAndUpdateRef" />
      </a-tab-pane>
      <a-tab-pane key="4" :forceRender="true">
        <template #tab>
          <span> <delete-outlined /> 4.删除 </span>
        </template>
        <CodeGeneratorTableConfigFormDelete ref="deleteRef" />
      </a-tab-pane>
      <a-tab-pane key="5" :forceRender="true">
        <template #tab>
          <span> <file-search-outlined /> 5、查询条件 </span>
        </template>
        <CodeGeneratorTableConfigFormQueryField ref="queryRef" />
      </a-tab-pane>
      <a-tab-pane key="6" :forceRender="true">
        <template #tab>
          <span> <table-outlined /> 6、列表 </span>
        </template>
        <CodeGeneratorTableConfigFormTableField ref="tableFieldRef" />
      </a-tab-pane>
    </a-tabs>
    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button @click="requestClose">取消</a-button>
        <a-button v-privilege="'support:codeGenerator:manage'" type="primary" :loading="submitting" @click="submitOnce">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { reactive, ref, provide, nextTick } from 'vue';
  import { Loading } from '/@/components/framework/loading';
  import { errorReporter } from '/@/lib/error-reporter';
  import CodeGeneratorTableConfigFormBasic from './code-generator-table-config-form-basic.vue';
  import { codeGeneratorApi } from '/@/api/support/code-generator-api';
  import CodeGeneratorTableConfigFormField from './code-generator-table-config-form-field.vue';
  import CodeGeneratorTableConfigFormInsertAndUpdate from './code-generator-table-config-form-insert-and-update.vue';
  import CodeGeneratorTableConfigFormDelete from './code-generator-table-config-form-delete.vue';
  import CodeGeneratorTableConfigFormQueryField from './code-generator-table-config-form-query-field.vue';
  import CodeGeneratorTableConfigFormTableField from './code-generator-table-config-form-table-field.vue';
  import { message } from 'ant-design-vue'; // ------------------ 显示，关闭 ------------------
  // 显示
  const visibleFlag = ref(false);
  function showModal(table) {
    if (visibleFlag.value) {
      message.warning('请先完成或关闭当前表单');
      return;
    }
    Object.assign(tableInfo, table);
    tableInfo.tableName = tableInfo.tableName.toLowerCase();
    tableInfo.createTime = table.createTime ? table.createTime : new Date();
    activeKey.value = '1';
    visibleFlag.value = true;
    nextTick(() => {
      getTableColumns();
    });
  } // 关闭
  function onClose() {
    visibleFlag.value = false;
  } // ------------------ 组件------------------
  const basicRef = ref();
  const fieldRef = ref();
  const insertAndUpdateRef = ref();
  const deleteRef = ref();
  const queryRef = ref();
  const tableFieldRef = ref(); // ------------------ 表的列信息 、配置信息------------------
  const tableColumns = ref([]);
  const tableConfig = ref({}); // 查询表的列
  async function getTableColumns() {
    if (!useUserStore().hasPermission('support:codeGenerator:manage')) return;
    submitting.value = true;
    try {
      Loading.show();
      let columnResult = await codeGeneratorApi.queryColumns(tableInfo.tableName);
      tableColumns.value = columnResult.data;
      let configResult = await codeGeneratorApi.queryConfig(tableInfo.tableName);
      tableConfig.value = configResult.data; //基础命名
      basicRef.value.setData(tableConfig.value); //字段列表
      fieldRef.value.setData(tableColumns.value, tableConfig.value); //新增和修改
      insertAndUpdateRef.value.setData(tableColumns.value, tableConfig.value); //删除
      deleteRef.value.setData(tableColumns.value, tableConfig.value); //查询
      queryRef.value.setData(tableColumns.value, tableConfig.value); //表格列表
      tableFieldRef.value.setData(tableColumns.value, tableConfig.value);
    } catch (e) {
      onClose();
      errorReporter.captureError(e);
    } finally {
      submitting.value = false;
      Loading.hide();
    }
  } // ------------------ 表信息 ------------------
  const tableInfo = reactive({
    tableName: '', //表名
    tableComment: '', //备注
    createTime: '', //表创建时间
    updateTime: '', //表修改时间
  });
  // ------------------ 标签页 ------------------
  const activeKey = ref('1'); // ------------------ 提交表单 ------------------
  const emits = defineEmits(['reloadList']);
  async function save() {
    if (!useUserStore().hasPermission('support:codeGenerator:manage')) return;
    Loading.show();
    try {
      let basicValidated = await basicRef.value.validateForm();
      let insertAndUpdateValidated = await insertAndUpdateRef.value.validateForm();
      let deleteValidated = await deleteRef.value.validateForm();
      if (!basicValidated || !insertAndUpdateValidated || !deleteValidated) {
        return;
      }
      let fields = fieldRef.value.getFieldsForm();
      let basic = basicRef.value.getBasicForm();
      let insertAndUpdate = insertAndUpdateRef.value.getFieldsForm();
      let deleteInfo = deleteRef.value.getForm();
      let queryFields = queryRef.value.getFieldsForm();
      let tableFields = tableFieldRef.value.getTaleFieldsForm();
      if (!useUserStore().hasPermission('support:codeGenerator:manage')) return;
      await codeGeneratorApi.updateConfig({
        tableName: tableInfo.tableName,
        basic,
        fields,
        insertAndUpdate,
        deleteInfo: deleteInfo,
        queryFields,
        tableFields,
      });
      message.success('保存成功');
      emits('reloadList');
      onClose();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  }
  defineExpose({ showModal }); // ------------------ provide ------------------
  provide('tableInfo', tableInfo);
  provide('tableColumns', tableColumns);
  provide('tableConfig', tableConfig);
  const submitting = ref(false);
  async function submitOnce() {
    if (submitting.value || !visibleFlag.value) return;
    submitting.value = true;
    try {
      await save();
    } finally {
      submitting.value = false;
    }
  }
</script>
<style lang="less" scoped>
  .visible-list {
    display: flex;
    flex-wrap: wrap;
    .visible-item {
      padding-top: 8px;
    }
  }
</style>
