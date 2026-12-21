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
    <a-table size="small" bordered class="margin-top10" :dataSource="tableData" :columns="columns" rowKey="tag" :pagination="false">
      <template #bodyCell="{ record, column }">
        <template v-if="column.dataIndex === 'action'">
          <div class="table-operate">
            <a-button @click="remove(record.key)" v-privilege="'support:cache:delete'" type="link">清除</a-button>
            <a-button @click="getAllKeys(record.key)" v-privilege="'support:cache:keys'" type="link">获取所有key</a-button>
          </div>
        </template>
      </template>
    </a-table>
  </a-card>
</template>
<script setup lang="ts">
  import { useUserStore } from '/@/store/modules/system/user';
  import { message } from 'ant-design-vue';
  import { onMounted, reactive, ref, h } from 'vue';
  import { cacheApi } from '/@/api/support/cache-api';
  import { Loading } from '/@/components/framework/loading';
  import { Modal } from 'ant-design-vue';
  import _ from 'lodash';
  import { errorReporter } from '/@/lib/error-reporter'; //------------------------ 删除 ---------------------
async function remove(key) {
    if (!useUserStore().hasPermission('support:cache:delete')) return;
    try {
      await cacheApi.remove(key);
      message.success('删除成功');
      ajaxQuery();
    } catch (e) {
      errorReporter.captureError(e);
    }
  } //------------------------ 获取所有key ---------------------
async function getAllKeys(cacheName) {
    if (!useUserStore().hasPermission('support:cache:keys')) return;
    Loading.show();
    try {
      let res = await cacheApi.queryKeys(cacheName);
      Loading.hide();
      Modal.info({
        title: '所有Key:' + cacheName,
        content: h('div', {}, [h('p', _.join(res.data, ' , '))]),
        onOk() {
          ajaxQuery();
        },
      });
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  } //------------------------ 表格渲染 ---------------------
const columns = reactive([
    { title: 'Key', dataIndex: 'key' },
    { title: '操作', dataIndex: 'action', fixed: 'right', width: 160 },
  ]);
const tableLoading = ref(false);
const tableData = ref([]);
async function ajaxQuery() {
    if (!useUserStore().hasPermission('support:cache:keys')) return;
    try {
      tableLoading.value = true;
      let res = await cacheApi.queryNames();
      tableData.value = res.data.map((e) => Object.assign({}, { key: e }));
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      tableLoading.value = false;
    }
  }
onMounted(ajaxQuery);
</script>
