<!--  * 单号 记录  *   * @author lzl  * @date 2026-08-19-->
<template>
  <div>
    <a-row class="table-btn-block"
      ><div class="table-operate-block">
        <a-button v-privilege="'support:serialNumber:record'" :disabled="!list.current || tableLoading" @click="list.open()">详情</a-button>
      </div></a-row
    >
    <RecordTable
      v-bind="list.table"
      :row-key="$idRowKey"
      :loading="tableLoading"
      :query="queryForm"
      @query-change="onSearch"
      size="small"
      :data-source="tableData"
      :columns="columns"
      bordered
      :pagination="false"
    >
      <template #bodyCell="{ text, column }">
        <template v-if="column.dataIndex === 'successFlag'">
          <a-tag :color="text ? 'success' : 'error'">{{ text ? '成功' : '失败' }}</a-tag>
        </template>
      </template>
    </RecordTable>
    <RecordPreview :list="list" :columns="columns" title="单号生成记录详情" />
    <div class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        showSizeChanger
        showQuickJumper
        show-less-items
        :pageSizeOptions="PAGE_SIZE_OPTIONS"
        :defaultPageSize="queryForm.pageSize"
        v-model:current="queryForm.pageNum"
        v-model:pageSize="queryForm.pageSize"
        :total="total"
        @change="ajaxQuery"
        :show-total="(total: number) => `共${total}条`"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { reactive, ref, onMounted, onBeforeUnmount } from 'vue';
  import { serialNumberApi } from '/@/api/support/serial-number-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  const props = defineProps<{ serialNumberId: string }>();
  let requestSeq = 0;
  onMounted(ajaxQuery);
  onBeforeUnmount(() => {
    ++requestSeq;
  });
  const columns = reactive([
    { title: '单号ID', dataIndex: 'serialNumberId', width: 70 },
    { title: '日期', dataIndex: 'recordDate' },
    { title: '生成数量', dataIndex: 'count' },
    { title: '最后更新值', dataIndex: 'lastNumber' },
    { title: '上次生成时间', dataIndex: 'lastTime' },
  ]);
  const queryForm = reactive({ serialNumberId: props.serialNumberId, pageNum: 1, pageSize: PAGE_SIZE });
  const tableLoading = ref(false);
  const tableData = ref<Record<string, any>[]>([]);
  const total = ref(0);
  async function ajaxQuery() {
    if (!useUserStore().hasPermission('support:serialNumber:record')) return;
    const seq = ++requestSeq;
    try {
      tableLoading.value = true;
      let responseModel = await serialNumberApi.queryRecord(queryForm);
      if (seq !== requestSeq) return;
      const list = responseModel.data.list;
      total.value = responseModel.data.total;
      tableData.value = list;
    } catch (e) {
      if (seq === requestSeq) errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  }
  function onSearch() {
    queryForm.pageNum = 1;
    ajaxQuery();
  }
  const list = useRecordList(() => tableData.value, { disabled: () => tableLoading.value });
</script>
