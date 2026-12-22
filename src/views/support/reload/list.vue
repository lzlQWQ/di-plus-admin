<!--  * reload  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-card size="small" :bordered="false" :hoverable="true">
    <a-alert>
      <template v-slot:message> <h4>热加载服务介绍：</h4> </template>
      <template v-slot:description>
        <pre>
简介：Reload是一个可以在不重启进程的情况下动态重新加载配置或者执行某些预先设置的代码。原理：- Java后端会在项目启动的时候开启一个Daemon线程，这个Daemon线程会每隔几秒轮询reload_item表的状态。- 如果【状态标识】与【上次状态标识】比较发生变化，会将参数传入Reload实现类，进行自定义操作。用途：· 用于刷新内存中的缓存· 用于执行某些后门代码· 用于进行Java热加载（前提是类结构不发生变化）· 其他不能重启服务的应用</pre
        >
      </template>
    </a-alert>
    <a-row class="table-btn-block"
      ><div class="table-operate-block">
        <a-button v-privilege="'support:reload:query'" :disabled="!list.current || tableLoading" @click="list.open()">详情</a-button>
        <a-button @click="doReload(list.single?.tag)" v-privilege="'support:reload:update'" :disabled="!list.single || tableLoading">执行</a-button>
        <a-button
          @click="list.single && showResultList(list.single.tag)"
          v-privilege="'support:reload:result'"
          :disabled="!list.single || tableLoading"
          >查看结果</a-button
        >
      </div>
      <div class="table-setting-block">
        <TableOperator
          v-if="$privilege('support:reload:query')"
          class="margin-bottom5 margin-top5"
          v-model="columns"
          :tableId="TABLE_ID_CONST.SUPPORT.RELOAD"
          :refresh="ajaxQuery"
        /></div
    ></a-row>
    <RecordTable
      v-bind="list.table"
      @rows-change="displayedRows = $event"
      size="small"
      bordered
      class="margin-top10"
      :data-source="tableData"
      :loading="tableLoading"
      :columns="columns"
      row-key="tag"
      :pagination="false"
    />
    <RecordPreview :list="list" :columns="columns" title="热加载详情" />
    <div class="query-table-page">
      <span class="record-count">共 {{ displayedRows.length }} 条，已选 {{ list.selected.length }} 条</span>
    </div>
    <DoReloadForm @refresh="ajaxQuery" ref="doReloadForm" /> <ReloadResultList ref="reloadResultList" />
  </a-card>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { onMounted, ref } from 'vue';
  import DoReloadForm from './form.vue';
  import ReloadResultList from './result/list.vue';
  import { reloadApi } from '/@/api/support/reload-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const'; //------------------------ 表格渲染 ---------------------
  const columns = ref([
    { title: '标签', dataIndex: 'tag', width: 200 },
    { title: '运行标识', dataIndex: 'identification' },
    { title: '参数', dataIndex: 'args' },
    { title: '更新时间', dataIndex: 'updateTime', width: 150 },
    { title: '创建时间', dataIndex: 'createTime', width: 150 },
  ]);
  const tableLoading = ref(false);
  const tableData = ref<Record<string, any>[]>([]);
  async function ajaxQuery() {
    if (!useUserStore().hasPermission('support:reload:query')) return;
    try {
      tableLoading.value = true;
      let res = await reloadApi.queryList();
      tableData.value = res.data;
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      tableLoading.value = false;
    }
  }
  onMounted(ajaxQuery); // ------------------------------ 表格操作列： 执行 reload ------------------------------
  const doReloadForm = ref();
  function doReload(tag?: string) {
    if (!tag || !useUserStore().hasPermission('support:reload:update')) return;
    doReloadForm.value.showModal(tag);
  } // ------------------------------ 表格操作列： 查看执行结果 ------------------------------
  const reloadResultList = ref();
  function showResultList(tag) {
    reloadResultList.value.showModal(tag);
  }
  const displayedRows = ref<typeof tableData.value>([]);
  const list = useRecordList(() => displayedRows.value, { key: (row) => row.tag, disabled: () => tableLoading.value });
</script>
