<!--  * 单号  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-card size="small" :bordered="false" :hoverable="true">
    <a-alert>
      <template v-slot:message> <h4>SerialNumber 单号生成器介绍：</h4> </template>
      <template v-slot:description>
        <pre>
简介：SerialNumber是一个可以根据不同的日期、规则生成一系列特别单号的功能，比如订单号、合同号、采购单号等等。原理：内部有三种实现方式： 1) 基于内存锁实现 （不支持分布式和集群）；  2) 基于redis锁实现 ；  3) 基于Mysql 锁
for update 实现- 支持随机生成和查询生成记录- 支持动态配置</pre
        >
        <div style="color: red">
          系统默认使用“内存锁”类型，若修改，请将后端代码 @Service
          注解加到对应的实现类上：SerialNumberInternService、SerialNumberMysqlService、SerialNumberRedisService
        </div>
      </template>
    </a-alert>
    <a-row class="table-btn-block"
      ><div class="table-operate-block">
        <a-button v-privilege="'support:serialNumber:query'" :disabled="!list.current || tableLoading" @click="list.open()">详情</a-button>
        <a-button @click="list.single && generate(list.single)" v-privilege="'support:serialNumber:generate'" :disabled="!list.single || tableLoading"
          >生成</a-button
        >
        <a-button
          @click="list.single && showRecord(list.single.id)"
          v-privilege="'support:serialNumber:record'"
          :disabled="!list.single || tableLoading"
          >查看记录</a-button
        >
      </div>
      <div class="table-setting-block">
        <TableOperator
          v-if="$privilege('support:serialNumber:query')"
          class="margin-bottom5 margin-top5"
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
      class="margin-top10"
      :data-source="tableData"
      :columns="columns"
      :row-key="$idRowKey"
      :pagination="false"
    />
    <RecordPreview :list="list" :columns="columns" title="单号定义详情" />
    <div class="query-table-page">
      <span class="record-count">共 {{ displayedRows.length }} 条，已选 {{ list.selected.length }} 条</span>
    </div>
  </a-card>
  <!---生成表单--->
  <SerialNumberGenerateFormModal ref="generateForm" @refresh="ajaxQuery" />
  <!---生成记录--->
  <SerialNumberRecordList ref="recordList" />
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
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
  function generate(record) {
    generateForm.value.showModal(record);
  } // ------------------------------ 表格操作列： 查看结果 ------------------------------
  const recordList = ref();
  function showRecord(serialNumberId) {
    recordList.value.showModal(serialNumberId);
  }
  const displayedRows = ref<typeof tableData.value>([]);
  const list = useRecordList(() => displayedRows.value, { disabled: () => tableLoading.value });
</script>
