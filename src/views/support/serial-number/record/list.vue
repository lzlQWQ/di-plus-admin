<!--  * 单号 记录  *   * @author lzl  * @date 2026-08-19-->
<template>
  <div>
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'support:serialNumber:record'" :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)">详情</a-button>
        <a-button :disabled="tableLoading" @click="resetHeaders">重置</a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator v-model="columns" :refresh="ajaxQuery" :table-id="TABLE_ID_CONST.SUPPORT.SERIAL_NUMBER_RECORD" :show-fullscreen="false" />
      </div>
    </a-row>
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
    />
    <RecordPreview :list="list" :columns="allColumns" title="单号生成记录详情" />
    <div class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        show-size-changer
        show-quick-jumper
        show-less-items
        :page-size-options="PAGE_SIZE_OPTIONS"
        v-model:current="queryForm.pageNum"
        v-model:page-size="queryForm.pageSize"
        :total="total"
        @change="ajaxQuery"
        :show-total="showTableTotal"
      />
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
  import { reactive, ref, onMounted, onBeforeUnmount } from 'vue';
  import { serialNumberApi } from '/@/api/support/serial-number-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  const props = defineProps<{ serialNumberId: string }>();
  let requestSeq = 0;
  onMounted(ajaxQuery);
  onBeforeUnmount(() => {
    ++requestSeq;
  });
  const allColumns = [
    { title: '单号ID', dataIndex: 'serialNumberId', width: 70 },
    { title: '日期', dataIndex: 'recordDate' },
    { title: '生成数量', dataIndex: 'count' },
    { title: '最后更新值', dataIndex: 'lastNumber' },
    { title: '上次生成时间', dataIndex: 'lastTime' },
  ];
  const columns = ref(allColumns);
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
  function resetHeaders() {
    Object.assign(queryForm, { headerFilters: [], headerSort: undefined });
    onSearch();
  }
  function onSearch() {
    queryForm.pageNum = 1;
    ajaxQuery();
  }
  const list = useRecordList(() => tableData.value, { disabled: () => tableLoading.value });
</script>
