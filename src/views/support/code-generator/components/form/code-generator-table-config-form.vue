<!--  * 代码生成 配置信息  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    :draft="draft"
    :tracking-ready="!loading"
    :navigation="navigation"
    :change-labels="labels"
    @locate-change="locateChange"
    :save-changes="writable ? submitOnce : undefined"
    :busy="submitting || loading || !!fieldRef?.nestedOpen"
    title="代码配置"
    :open="visibleFlag"
    @close="onClose"
  >
    <a-descriptions :column="2" size="small">
      <a-descriptions-item label="创建时间">{{ tableInfo.createTime }}</a-descriptions-item>
      <a-descriptions-item label="修改时间">{{ tableInfo.updateTime }}</a-descriptions-item>
    </a-descriptions>
    <a-alert v-if="unknownResult" type="warning" show-icon message="保存结果未明，请关闭后重新打开详情核对配置。" />
    <a-tabs v-model:active-key="activeKey" :inert="loading || submitting || undefined">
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
        <a-button
          v-privilege="'support:codeGenerator:manage'"
          type="primary"
          :disabled="!writable"
          :loading="submitting"
          @click="submitOnce"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useGeneratorAccess, type GeneratorTable, type GeneratorColumn, type GeneratorConfig } from '../../generator-model';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import { computed, reactive, ref, provide, nextTick } from 'vue';
  import { isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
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
  defineProps<{ navigation?: RecordNavigation }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const loading = ref(false);
  const submitting = ref(false);
  const unknownResult = ref(false);
  let generation = 0;
  const canManage = useGeneratorAccess(useUserStore(), onClose);
  const current = (id: number) => id === generation && visibleFlag.value && canManage();
  const writable = computed(() => canManage() && !loading.value && !unknownResult.value && !fieldRef.value?.nestedOpen);
  function requestClose() {
    return !visibleFlag.value || panel.value?.requestClose() || false;
  }
  async function showModal(table: GeneratorTable) {
    if (!canManage() || submitting.value || loading.value) return;
    if (visibleFlag.value && !(await requestClose())) return;
    if (!canManage() || visibleFlag.value) return;
    const id = ++generation;
    loading.value = true;
    Object.assign(tableInfo, table, { createTime: table.createTime || new Date() });
    activeKey.value = '1';
    visibleFlag.value = true;
    await nextTick();
    if (current(id)) await getTableColumns(id, tableInfo.tableName);
  }
  function onClose() {
    generation++;
    visibleFlag.value = false;
    submitting.value = loading.value = unknownResult.value = false;
    tableColumns.value = [];
    tableConfig.value = {};
  } // ------------------ 组件------------------
  const basicRef = ref();
  const fieldRef = ref();
  const insertAndUpdateRef = ref();
  const deleteRef = ref();
  const queryRef = ref();
  const tableFieldRef = ref(); // ------------------ 表的列信息 、配置信息------------------
  const tableColumns = ref<GeneratorColumn[]>([]);
  const tableConfig = ref<GeneratorConfig>({}); // 查询表的列
  async function getTableColumns(id: number, tableName: string) {
    try {
      const columnResult = await codeGeneratorApi.queryColumns(tableName);
      if (!current(id)) return;
      const configResult = await codeGeneratorApi.queryConfig(tableName);
      if (!current(id)) return;
      tableColumns.value = columnResult.data;
      tableConfig.value = configResult.data ?? {};
      basicRef.value.setData(tableConfig.value); //字段列表
      fieldRef.value.setData(tableColumns.value, tableConfig.value); //新增和修改
      insertAndUpdateRef.value.setData(tableColumns.value, tableConfig.value); //删除
      deleteRef.value.setData(tableColumns.value, tableConfig.value); //查询
      queryRef.value.setData(tableColumns.value, tableConfig.value); //表格列表
      tableFieldRef.value.setData(tableColumns.value, tableConfig.value);
    } catch (e) {
      if (!current(id)) return;
      onClose();
      if (!isStaleSessionError(e)) errorReporter.captureError(e);
    } finally {
      if (id === generation) loading.value = false;
    }
  } // ------------------ 表信息 ------------------
  const tableInfo = reactive<GeneratorTable>({
    tableName: '', //表名
    tableComment: '', //备注
    createTime: '', //表创建时间
    updateTime: '', //表修改时间
  });
  // ------------------ 标签页 ------------------
  const activeKey = ref('1'); // ------------------ 提交表单 ------------------
  const emits = defineEmits(['reloadList']);
  async function submitOnce() {
    if (submitting.value || !visibleFlag.value || !canManage() || !writable.value) return;
    const id = generation;
    submitting.value = true;
    let requested = false;
    try {
      for (const step of [basicRef, insertAndUpdateRef, deleteRef]) {
        if (!(await step.value.validateForm()) || !current(id) || !writable.value) return;
      }
      const payload = {
        tableName: tableInfo.tableName,
        basic: basicRef.value.getBasicForm(),
        fields: fieldRef.value.getFieldsForm(),
        insertAndUpdate: insertAndUpdateRef.value.getFieldsForm(),
        deleteInfo: deleteRef.value.getForm(),
        queryFields: queryRef.value.getFieldsForm(),
        tableFields: tableFieldRef.value.getTaleFieldsForm(),
      };
      requested = true;
      await codeGeneratorApi.updateConfig(payload);
      if (!current(id)) return;
      message.success('保存成功');
      emits('reloadList');
      onClose();
    } catch (e) {
      if (!current(id) || isStaleSessionError(e)) return;
      if (requested && readSaveFailure(e).code == null) unknownResult.value = true;
      errorReporter.captureError(e);
    } finally {
      if (id === generation) submitting.value = false;
    }
  }
  const labels = { fields: '字段列表', fieldList: '录入字段', queryFields: '查询条件', tableFields: '列表配置' };
  const draft = computed(() => ({
    ...basicRef.value?.getBasicForm(),
    ...insertAndUpdateRef.value?.getFieldsForm(),
    ...deleteRef.value?.getForm(),
    fields: fieldRef.value?.getFieldsForm(),
    queryFields: queryRef.value?.getFieldsForm(),
    tableFields: tableFieldRef.value?.getTaleFieldsForm(),
  }));
  function locateChange(key: string) {
    if (key === 'fields') activeKey.value = '2';
    else if (key === 'queryFields') activeKey.value = '5';
    else if (key === 'tableFields') activeKey.value = '6';
    else if (key in insertAndUpdateRef.value.getFieldsForm()) activeKey.value = '3';
    else if (key in deleteRef.value.getForm()) activeKey.value = '4';
    else activeKey.value = '1';
  }
  defineExpose({ showModal, visible: visibleFlag, editing: visibleFlag, requestClose }); // ------------------ provide ------------------
  provide('tableInfo', tableInfo);
  provide('tableColumns', tableColumns);
  provide('tableConfig', tableConfig);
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
