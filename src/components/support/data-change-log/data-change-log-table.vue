<!--  * 数据变更记录，以table形式显示  *   * @author lzl  * @date 2026-08-19-->
<template>
  <a-table size="small" :dataSource="tableData" :columns="columns" :rowKey="$idRowKey" :pagination="false" bordered>
    <template #bodyCell="{ record, index, column }">
      <template v-if="column.dataIndex === 'id'">
        <div>{{ index + 1 }}</div>
      </template>
      <template v-if="column.dataIndex === 'operatorUserName'">
        <div>{{ record.operatorUserName }} ({{ $enumPlugin.getDescByValue('USER_TYPE_ENUM', record.operatorUserType) }})</div>
      </template>
      <template v-if="column.dataIndex === 'userAgent'">
        <div>{{ record.browser }} / {{ record.os }} / {{ record.device }}</div>
      </template>
      <template v-if="column.dataIndex === 'changeSummary'"> <div class="operate-content" v-html="record.changeSummary"></div> </template>
      <template v-else-if="column.dataIndex === 'action'">
        <a-button v-if="record.beforeData || record.afterData" @click="showDetail(record)" type="link">详情 </a-button>
      </template>
    </template>
  </a-table>
</template>
<script setup lang="ts">
  import { reactive } from 'vue';
  const props = defineProps({ tableData: { type: Array } });
const emit = defineEmits(['showDetail']);
function showDetail(record) {
    emit('showDetail', record);
  }
const columns = reactive([
    { title: '序号', dataIndex: 'id', width: 50 },
    { title: '操作时间', dataIndex: 'createTime', width: 150 },
    { title: '操作人', dataIndex: 'operatorUserName', width: 100, ellipsis: true },
    { title: 'IP', dataIndex: 'clientIp', ellipsis: true, width: 100 },
    { title: 'IP地区', dataIndex: 'clientIpRegion', ellipsis: true, width: 100 },
    { title: '客户端', dataIndex: 'userAgent', ellipsis: true, width: 150 },
    { title: '操作内容', dataIndex: 'changeSummary' },
    { title: '操作', dataIndex: 'action', fixed: 'right', width: 80 },
  ]);
</script>
<style scoped lang="less">
  .operate-content {
    font-size: 14px;
    display: inline;
  }
</style>
