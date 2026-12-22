<!--  * reload 结果  *   * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel :open="visible" title="reload结果列表" @cancel="onClose" :dirty="false">
    <a-row class="table-btn-block"
      ><div class="table-operate-block">
        <a-button v-privilege="'support:reload:result'" :disabled="!list.current || tableLoading" @click="list.open()">详情</a-button
        ><a-button v-privilege="'support:reload:result'" type="primary" @click="ajaxQuery">
          <template #icon> <ReloadOutlined /> </template> 刷新
        </a-button>
      </div></a-row
    >
    <RecordTable
      v-bind="list.table"
      @rows-change="displayedRows = $event"
      :loading="tableLoading"
      :pagination="false"
      :scroll="{ y: 350 }"
      size="small"
      bordered
      :row-key="rowKey"
      class="margin-top10"
      :data-source="tableData"
      :columns="columns"
    >
      <template #bodyCell="{ text, column }">
        <template v-if="column.dataIndex === 'result'">
          <a-tag :color="text ? 'success' : 'error'">{{ text ? '成功' : '失败' }}</a-tag>
        </template>
      </template>
      <template #expandedRowRender="{ record }">
        <pre style="margin: 0; font-size: 12px">          {{ record.exception }}        </pre>
      </template>
    </RecordTable>
    <RecordPreview :list="list" :columns="columns" title="执行结果详情">
      <template #value="{ column, value }"
        ><template v-if="column.dataIndex === 'result'">{{ value ? '成功' : '失败' }}</template>
        <span v-else style="white-space: pre-wrap; overflow-wrap: anywhere">{{ value ?? '—' }}</span>
      </template>
    </RecordPreview>
    <div class="query-table-page">
      <span class="record-count">共 {{ displayedRows.length }} 条，已选 {{ list.selected.length }} 条</span>
    </div>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { reactive, ref } from 'vue';
  import { reloadApi } from '/@/api/support/reload-api';
  import { errorReporter } from '/@/lib/error-reporter';
  defineExpose({ showModal }); // ----------------------- 表单 隐藏 与 显示 ------------------------
  // 是否展示
  let requestSeq = 0;
  const visible = ref(false);
  function showModal(tag) {
    if (visible.value) return;
    queryTag = tag;
    ajaxQuery();
    visible.value = true;
  }
  function onClose() {
    requestSeq++;
    list.clear();
    list.locate(undefined);
    list.closePreview();
    tableData.value = [];
    tableLoading.value = false;
    visible.value = false;
  } //------------------------ 表格查询 ---------------------
  let queryTag = '';
  const tableLoading = ref(false);
  const tableData = ref<Record<string, any>[]>([]);
  async function ajaxQuery() {
    if (!useUserStore().hasPermission('support:reload:result')) return;
    const seq = ++requestSeq;
    try {
      tableLoading.value = true;
      let res = await reloadApi.queryResult(queryTag);
      if (seq !== requestSeq || !visible.value) return;
      tableData.value = res.data;
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  } //------------------------ 表格列 ---------------------
  const columns = reactive([
    { title: '标签', dataIndex: 'tag' },
    { title: '参数', dataIndex: 'args' },
    { title: '运行结果', dataIndex: 'result' },
    { title: '异常', dataIndex: 'exception', ellipsis: true },
    { title: '创建时间', dataIndex: 'createTime' },
  ]);
  const displayedRows = ref<typeof tableData.value>([]);
  // 返回结果没有可依赖的唯一标识，按本次对象分配键；筛选或排序时不改变键。
  const rowKeys = new WeakMap<object, number>();
  let rowSequence = 0;
  function rowKey(row: object) {
    if (!rowKeys.has(row)) rowKeys.set(row, ++rowSequence);
    return rowKeys.get(row)!;
  }
  const list = useRecordList(() => displayedRows.value, { key: rowKey, disabled: () => tableLoading.value });
</script>
