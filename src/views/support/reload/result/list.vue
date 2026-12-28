<!--  * reload 结果  *   * @author lzl  * @date 2026-08-19-->
<template>
  <div>
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'support:reload:result'" :disabled="!list.current || tableLoading" @click="list.open()">详情</a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator v-model="columns" :refresh="ajaxQuery" :table-id="TABLE_ID_CONST.SUPPORT.RELOAD_RESULT" :show-fullscreen="false" />
      </div>
    </a-row>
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
      :local-value="resultValue"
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
    <RecordPreview :list="list" :columns="allColumns" title="执行结果详情">
      <template #value="{ column, value }"
        ><template v-if="column.dataIndex === 'result'">{{ value ? '成功' : '失败' }}</template>
        <span v-else style="white-space: pre-wrap; overflow-wrap: anywhere">{{ value ?? '—' }}</span>
      </template>
    </RecordPreview>
    <div class="query-table-page">
      <span class="record-count">共 {{ displayedRows.length }} 条，已选 {{ list.selected.length }} 条</span>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { ref, onMounted, onBeforeUnmount } from 'vue';
  import { reloadApi } from '/@/api/support/reload-api';
  import { errorReporter } from '/@/lib/error-reporter';
  const props = defineProps<{ tag: string }>();
  let requestSeq = 0;
  onMounted(ajaxQuery);
  onBeforeUnmount(() => {
    ++requestSeq;
  });
  const tableLoading = ref(false);
  const tableData = ref<Record<string, any>[]>([]);
  async function ajaxQuery() {
    if (!useUserStore().hasPermission('support:reload:result')) return;
    const seq = ++requestSeq;
    try {
      tableLoading.value = true;
      let res = await reloadApi.queryResult(props.tag);
      if (seq !== requestSeq) return;
      tableData.value = res.data;
    } catch (e) {
      if (seq === requestSeq) errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  } //------------------------ 表格列 ---------------------
  const allColumns = [
    { title: '标签', dataIndex: 'tag' },
    { title: '参数', dataIndex: 'args' },
    { title: '运行结果', dataIndex: 'result' },
    { title: '异常', dataIndex: 'exception', ellipsis: true },
    { title: '创建时间', dataIndex: 'createTime' },
  ];
  const columns = ref(allColumns);
  function resultValue(row: Record<string, unknown>, field: string) {
    return field === 'result' ? (row.result ? '成功' : '失败') : row[field];
  }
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
