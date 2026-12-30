<!--  * 代码生成 配置信息  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    :draft="draft"
    :tracking-ready="!loading && !readbackFailed"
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
    <a-alert v-if="readbackFailed" type="warning" show-icon message="代码配置已保存，但未能读取最新配置。请关闭后重新打开核对。" />
    <a-tabs v-else v-model:active-key="activeKey" :inert="loading || submitting || unknownResult || undefined">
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
  import { hasGeneratorConfig, useGeneratorAccess, type GeneratorTable, type GeneratorColumn, type GeneratorConfig } from '../../generator-model';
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
  const readbackFailed = ref(false);
  let generation = 0;
  const canManage = useGeneratorAccess(useUserStore(), onClose);
  const current = (id: number) => id === generation && visibleFlag.value && canManage();
  const writable = computed(() => canManage() && !loading.value && !unknownResult.value && !readbackFailed.value && !fieldRef.value?.nestedOpen);
  function requestClose() {
    return !visibleFlag.value || panel.value?.requestClose() || false;
  }
  async function showModal(table: GeneratorTable) {
    if (!canManage() || submitting.value || loading.value) return;
    if (visibleFlag.value && !(await requestClose())) return;
    if (!canManage() || visibleFlag.value) return;
    const id = ++generation;
    loading.value = true;
    Object.assign(tableInfo, table, { createTime: table.createTime || new Date(), updateTime: table.updateTime });
    activeKey.value = '1';
    visibleFlag.value = true;
    await nextTick();
    try {
      if (current(id)) await readConfig(id, tableInfo.tableName, false);
    } catch (error) {
      if (!current(id)) return;
      onClose();
      if (!isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (id === generation) loading.value = false;
    }
  }
  function onClose() {
    generation++;
    visibleFlag.value = false;
    Object.assign(tableInfo, { tableName: '', tableComment: '', createTime: '', updateTime: '' });
    submitting.value = loading.value = unknownResult.value = readbackFailed.value = false;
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
  async function readConfig(id: number, tableName: string, afterSave: boolean) {
    const columnResult = await codeGeneratorApi.queryColumns(tableName);
    if (!current(id)) return false;
    const configResult = await codeGeneratorApi.queryConfig(tableName);
    if (!current(id)) return false;
    const columns: GeneratorColumn[] = columnResult.data;
    const config: GeneratorConfig = configResult.data ?? {};
    if (afterSave) {
      // 配置以表名为主键。保存后读到空配置或表结构已变，不能把默认值作为下一次提交的依据。
      const fields = new Set(config.fields?.map((field) => field.columnName));
      if (
        !hasGeneratorConfig(config) || !config.insertAndUpdate || !config.deleteInfo ||
        !columns?.length || config.fields?.length !== fields.size || columns.length !== fields.size ||
        columns.some((column) => !fields.has(column.columnName))
      ) {
        throw new Error('代码配置与当前表结构不匹配');
      }
    }
    tableColumns.value = columns;
    tableConfig.value = config;
    basicRef.value.setData(config);
    fieldRef.value.setData(columns, config, afterSave);
    insertAndUpdateRef.value.setData(columns, config, afterSave);
    deleteRef.value.setData(columns, config);
    queryRef.value.setData(columns, config, afterSave);
    tableFieldRef.value.setData(columns, config, afterSave);
    return true;
  }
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
    if (submitting.value || !visibleFlag.value || !writable.value) return false;
    const id = generation;
    submitting.value = true;
    let requested = false;
    let saved = false;
    try {
      for (const step of [basicRef, insertAndUpdateRef, deleteRef]) {
        if (!(await step.value.validateForm()) || !current(id) || !writable.value) return false;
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
      const restore = panel.value?.captureScroll?.();
      requested = true;
      await codeGeneratorApi.updateConfig(payload);
      if (!current(id)) return false;
      saved = true;
      if (!(await readConfig(id, payload.tableName, true))) return false;
      await nextTick();
      if (!current(id)) return false;
      panel.value?.resetChanges();
      await restore?.();
      if (!current(id)) return false;
      message.success('保存成功');
      emits('reloadList');
      return true;
    } catch (e) {
      if (!current(id) || isStaleSessionError(e)) return false;
      if (saved) {
        readbackFailed.value = true;
        tableColumns.value = [];
        tableConfig.value = {};
        message.warning('代码配置已保存，请重新打开核对最新配置。');
        emits('reloadList');
      } else if (requested) {
        const code = readSaveFailure(e).code;
        if (code === 30005) onClose();
        else if (code == null) unknownResult.value = true;
      }
      errorReporter.captureError(e);
      return false;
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
