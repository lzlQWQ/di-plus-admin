<!--  * 单号  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-card size="small" :bordered="false" :hoverable="true">
    <a-alert class="margin-bottom10" type="info" show-icon message="选择单号定义后可查看详情和生成记录。点击“生成”并确认后将实际取号。" />
    <a-row class="table-btn-block"
      ><div class="table-operate-block">
        <a-button v-privilege="'support:serialNumber:query'" :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)">详情</a-button>
        <a-button @click="list.single && generate(list.single)" v-privilege="'support:serialNumber:generate'" :disabled="!list.single || tableLoading"
          >生成</a-button
        >
      </div>
      <div class="table-setting-block">
        <TableOperator
          v-if="user.hasPermission('support:serialNumber:query')"
          v-model="columns"
          :tableId="TABLE_ID_CONST.SUPPORT.SERIAL_NUMBER"
          :refresh="ajaxQuery"
        /></div
    ></a-row>
    <RecordTable
      v-bind="list.table"
      @rows-change="displayedRows = $event"
      size="small"
      :loading="tableLoading"
      bordered
      :data-source="tableData"
      :columns="columns"
      :row-key="$idRowKey"
      :pagination="false"
    />
    <RecordPreview :list="list" :columns="columns" title="单号定义详情">
      <template v-if="user.hasPermission('support:serialNumber:record')" #children>
        <RecordSection v-if="list.current?.id" child title="每日生成记录">
          <SerialNumberRecordList :key="list.current.id" :serial-number-id="list.current.id" />
        </RecordSection>
      </template>
    </RecordPreview>
    <div class="query-table-page">
      <span class="record-count">共 {{ displayedRows.length }} 条，已选 {{ list.selected.length }} 条</span>
    </div>
  </a-card>
  <!---生成表单--->
  <SerialNumberGenerateFormModal ref="generateForm" @refresh="ajaxQuery" />
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { onMounted, ref } from 'vue';
  import SerialNumberGenerateFormModal from './form.vue';
  import SerialNumberRecordList from './record/list.vue';
  import { serialNumberApi } from '/@/api/support/serial-number-api';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter'; //------------------------ 表格渲染 ---------------------
  const columns = ref([
    { title: 'ID', dataIndex: 'id' },
    { title: '业务', dataIndex: 'businessName' },
    { title: '格式', dataIndex: 'format' },
    { title: '循环周期', dataIndex: 'ruleType' },
    { title: '初始值', dataIndex: 'initNumber' },
    { title: '随机增量', dataIndex: 'stepRandomRange' },
    { title: '备注', dataIndex: 'remark' },
    { title: '上次产生单号', dataIndex: 'lastNumber' },
    { title: '上次产生时间', dataIndex: 'lastTime' },
  ]);
  const tableLoading = ref(false);
  const tableData = ref<Record<string, any>[]>([]);
  async function ajaxQuery() {
    if (!useUserStore().hasPermission('support:serialNumber:query')) return;
    try {
      tableLoading.value = true;
      let res = await serialNumberApi.queryAll();
      tableData.value = res.data;
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      tableLoading.value = false;
    }
  }
  onMounted(ajaxQuery); // ------------------------------ 表格操作列： 生成 ------------------------------
  const generateForm = ref();
  function generate(record: Record<string, unknown>) {
    generateForm.value.showModal(record);
  }
  const user = useUserStore();
  const displayedRows = ref<typeof tableData.value>([]);
  const list = useRecordList(() => displayedRows.value, { disabled: () => tableLoading.value });
</script>
