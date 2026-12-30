<!--  * 操作记录 列表  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-form @submit="onSearch()" v-privilege="'support:operateLog:query'" class="query-form">
    <a-row class="query-form-row">
      <a-form-item label="请求时间" class="query-form-item">
        <a-range-picker @change="changeCreateDate" v-model:value="createDateRange" :presets="defaultChooseTimeRange" style="width: 240px" />
      </a-form-item>
      <a-form-item label="快速筛选" class="query-form-item">
        <a-radio-group v-model:value="queryForm.successFlag" @change="onSearch">
          <a-radio-button :value="undefined">全部</a-radio-button> <a-radio-button :value="true">成功</a-radio-button>
          <a-radio-button :value="false">失败</a-radio-button>
        </a-radio-group>
      </a-form-item>
      <a-form-item class="query-form-item">
        <a-space wrap>
          <a-button type="primary" html-type="submit">
            <template #icon> <SearchOutlined /> </template> 查询
          </a-button>
          <a-button @click="resetQuery">
            <template #icon> <ReloadOutlined /> </template> 重置
          </a-button>
        </a-space>
      </a-form-item>
    </a-row>
  </a-form>
  <div class="table-btn-block">
    <div class="table-operate-block">
      <a-button v-privilege="'support:operateLog:detail'" :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)">详情</a-button>
    </div>
  </div>
  <RecordTable
    v-bind="list.table"
    :query="queryForm"
    @query-change="onSearch"
    size="small"
    :loading="tableLoading"
    :dataSource="tableData"
    :columns="columns"
    bordered
    :rowKey="$idRowKey"
    :pagination="false"
  >
    <template #bodyCell="{ text, record, column }">
      <template v-if="column.dataIndex === 'successFlag'">
        <a-tag :color="text ? 'success' : 'error'">{{ text ? '成功' : '失败' }}</a-tag>
      </template>
      <template v-if="column.dataIndex === 'userAgent'">
        <div>{{ record.browser }} / {{ record.os }} / {{ record.device }}</div>
      </template>
    </template>
  </RecordTable>
  <div class="query-table-page">
    <span class="record-count">已选 {{ list.selected.length }} 条</span>
    <a-pagination
      v-if="useUserStore().hasPermission('support:operateLog:query')"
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
  <OperateLogDetailModal ref="detailModal" :navigation="list.navigation" />
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { onMounted, reactive, ref, watch } from 'vue';
  import OperateLogDetailModal from '/@/views/support/operate-log/form.vue';
  import { operateLogApi } from '/@/api/support/operate-log-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { defaultTimeRanges } from '/@/lib/default-time-ranges';
  import uaparser from 'ua-parser-js';
  import { errorReporter } from '/@/lib/error-reporter';
  const columns = ref([
    { title: '操作模块', dataIndex: 'module', ellipsis: true, width: 120 },
    { title: '操作内容', dataIndex: 'content', ellipsis: true },
    { title: 'IP地区', dataIndex: 'ipRegion', ellipsis: true, width: 120 },
    { title: '客户端', dataIndex: 'userAgent', ellipsis: true, width: 140 },
    { title: '时间', dataIndex: 'createTime', width: 150 },
    { title: '结果', dataIndex: 'successFlag', width: 60 },
  ]);
  const queryFormState = {
    userName: '',
    successFlag: undefined,
    startDate: undefined as string | undefined,
    endDate: undefined as string | undefined,
    pageNum: 1,
    pageSize: PAGE_SIZE,
  };
  const queryForm = reactive({ ...queryFormState });
  const createDateRange = ref([]);
  const defaultChooseTimeRange = defaultTimeRanges; // 时间变动
  function changeCreateDate(_dates: unknown, dateStrings: string[]) {
    queryForm.startDate = dateStrings[0];
    queryForm.endDate = dateStrings[1];
  }
  const tableLoading = ref(false);
  const tableData = ref<Array<{ id: string }>>([]);
  const list = useRecordList(() => tableData.value, {
    disabled: () => tableLoading.value,
    open: (row) => showDetail(row.id),
    isOpen: () => !!detailModal.value?.visible,
  });
  const total = ref(0);
  function resetQuery() {
    Object.assign(queryForm, { headerFilters: undefined, headerSort: undefined }, queryFormState);
    createDateRange.value = [];
    ajaxQuery();
  }
  function onSearch() {
    queryForm.pageNum = 1;
    ajaxQuery();
  }
  let requestSeq = 0;
  async function ajaxQuery() {
    const seq = ++requestSeq;
    if (!useUserStore().hasPermission('support:operateLog:query')) return;
    try {
      tableLoading.value = true;
      let responseModel = await operateLogApi.queryLoginPage(queryForm);
      if (seq !== requestSeq) return;
      for (const e of responseModel.data.list) {
        if (!e.userAgent) {
          continue;
        }
        let ua = uaparser(e.userAgent);
        e.browser = ua.browser.name;
        e.os = ua.os.name;
        e.device = ua.device.vendor ? ua.device.vendor + ua.device.model : '';
      }
      const list = responseModel.data.list;
      total.value = responseModel.data.total;
      tableData.value = list;
    } catch (e) {
      if (seq !== requestSeq) return;
      tableData.value = [];
      total.value = 0;
      errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  }
  onMounted(ajaxQuery); // ---------------------- 详情 ----------------------
  const detailModal = ref();
  watch(
    () => list.current,
    (row) => {
      if (!row) detailModal.value?.close();
    }
  );
  function showDetail(operateLogId: string) {
    if (useUserStore().hasPermission('support:operateLog:detail')) detailModal.value.show(operateLogId);
  }
</script>
