<!--  * 缓存  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-card size="small" :bordered="false" :hoverable="true">
    <a-alert>
      <template v-slot:message> <h4>缓存 介绍：</h4> </template>
      <template v-slot:description>
        <pre>
简介：DiPlus管理平台使用的是SpringCache进行管理缓存，SpringCache有多种实现方式，本项目默认采用的是caffeine。Caffeine ：- Caffeine是一个进程内部缓存框架，使用了Java 8最新的[StampedLock]乐观锁技术，极大提高缓存并发吞吐量，一个高性能的 Java 缓存库，被称为最快缓存。其他：· 对于分布式、集群等应用实现方式可以改为 Redis、CouchBase等</pre
        >
      </template>
    </a-alert>
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'support:cache:keys'" :disabled="!list.current || tableLoading" @click="list.open()">详情</a-button>
        <a-button
          @click="list.single && confirmRemove(list.single.key)"
          v-privilege="'support:cache:delete'"
          :disabled="!list.single || tableLoading"
          danger
          >清除</a-button
        >
        <a-button @click="list.single && getAllKeys(list.single.key)" v-privilege="'support:cache:keys'" :disabled="!list.single || tableLoading"
          >获取所有键</a-button
        >
      </div>
      <div class="table-setting-block">
        <TableOperator v-model="columns" :refresh="ajaxQuery" :table-id="TABLE_ID_CONST.SUPPORT.CACHE" />
      </div>
    </a-row>
    <RecordTable
      v-bind="list.table"
      @rows-change="displayedRows = $event"
      size="small"
      bordered
      class="margin-top10"
      :data-source="tableData"
      :columns="columns"
      row-key="key"
      :loading="tableLoading"
      :pagination="false" />
    <RecordPreview :list="list" :columns="allColumns" title="缓存详情" />
    <div class="query-table-page">
      <span class="record-count">共 {{ displayedRows.length }} 条，已选 {{ list.selected.length }} 条</span>
    </div>
    <RecordPanel v-model:open="keyOpen" :title="keyName + ' 的缓存键'" :dirty="false" @close="ajaxQuery">
      <div v-for="(value, index) in keyValues" :key="index" style="overflow-wrap: anywhere">{{ value }}</div>
      <a-empty v-if="!keyValues.length" description="没有缓存键" /> </RecordPanel
  ></a-card>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { message } from 'ant-design-vue';
  import { onMounted, ref } from 'vue';
  import { cacheApi } from '/@/api/support/cache-api';
  import { Loading } from '/@/components/framework/loading';
  import { Modal } from 'ant-design-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { errorReporter } from '/@/lib/error-reporter'; //------------------------ 删除 ---------------------
  async function remove(key: string) {
    if (!useUserStore().hasPermission('support:cache:delete')) return;
    try {
      await cacheApi.remove(key);
      message.success('删除成功');
      ajaxQuery();
    } catch (e) {
      errorReporter.captureError(e);
    }
  } //------------------------ 获取所有key ---------------------
  const keyName = ref('');
  const keyValues = ref<string[]>([]);
  const keyOpen = ref(false);
  function confirmRemove(key: string) {
    Modal.confirm({ title: '确认清除缓存“' + key + '”？', okType: 'danger', okText: '清除', cancelText: '取消', onOk: () => remove(key) });
  }
  async function getAllKeys(cacheName: string) {
    if (!useUserStore().hasPermission('support:cache:keys')) return;
    Loading.show();
    try {
      const res = await cacheApi.queryKeys(cacheName);
      if (!useUserStore().hasPermission('support:cache:keys')) return;
      keyName.value = cacheName;
      keyValues.value = res.data || [];
      keyOpen.value = true;
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  }
  const allColumns = [{ title: 'Key', dataIndex: 'key' }];
  const columns = ref(allColumns);
  const tableLoading = ref(false);
  const tableData = ref<Record<string, any>[]>([]);
  async function ajaxQuery() {
    if (!useUserStore().hasPermission('support:cache:keys')) return;
    try {
      tableLoading.value = true;
      let res = await cacheApi.queryNames();
      tableData.value = res.data.map((e: string) => Object.assign({}, { key: e }));
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      tableLoading.value = false;
    }
  }
  onMounted(ajaxQuery);
  const displayedRows = ref<typeof tableData.value>([]);
  const list = useRecordList(() => displayedRows.value, { key: (row) => row.key, disabled: () => tableLoading.value });
</script>
