<!--  * 数据变更记录，以table形式显示  *   * @author lzl  * @date 2026-08-19-->
<template>
  <div class="table-btn-block">
    <a-button :disabled="!list.single" @click="list.single && list.open(list.single)">详情</a-button>
    <a-button :disabled="!list.single?.beforeData && !list.single?.afterData" @click="emit('showDetail', list.single)">比对</a-button>
  </div>
  <RecordTable
    v-bind="list.table"
    @rows-change="visible = $event"
    size="small"
    :dataSource="tableData"
    :columns="columns"
    :rowKey="$idRowKey"
    :pagination="false"
    bordered
  >
    <template #bodyCell="{ record, column }">
      <template v-if="column.dataIndex === 'operatorUserName'">
        <div>{{ record.operatorUserName }} ({{ $enumPlugin.getDescByValue('USER_TYPE_ENUM', record.operatorUserType) }})</div>
      </template>
      <template v-if="column.dataIndex === 'userAgent'">
        <div>{{ record.browser }} / {{ record.os }} / {{ record.device }}</div>
      </template>
      <template v-if="column.dataIndex === 'changeSummary'"> <div class="operate-content" v-html="record.changeSummary"></div> </template>
    </template>
  </RecordTable>
  <div class="query-table-page">共 {{ visible.length }} 条，已选 {{ list.selected.length }} 条</div>
  <RecordPreview :list="list" :columns="columns" title="数据变动记录" />
</template>
<script setup lang="ts">
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import { shallowRef, reactive } from 'vue';
  import { useRecordList } from '/@/components/framework/record-list';
  type ChangeRow = { id: string; beforeData?: unknown; afterData?: unknown };
  defineProps<{ tableData: ChangeRow[] }>();
  const emit = defineEmits(['showDetail']);
  const visible = shallowRef<ChangeRow[]>([]);
  const list = useRecordList(() => visible.value);
  const columns = reactive([
    { title: '操作时间', dataIndex: 'createTime', width: 150 },
    { title: '操作人', dataIndex: 'operatorUserName', width: 100, ellipsis: true },
    { title: 'IP', dataIndex: 'clientIp', ellipsis: true, width: 100 },
    { title: 'IP地区', dataIndex: 'clientIpRegion', ellipsis: true, width: 100 },
    { title: '客户端', dataIndex: 'userAgent', ellipsis: true, width: 150 },
    { title: '操作内容', dataIndex: 'changeSummary' },
  ]);
</script>
<style scoped lang="less">
  .operate-content {
    font-size: 14px;
    display: inline;
  }
</style>
