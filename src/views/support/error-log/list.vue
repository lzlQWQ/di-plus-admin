<template>
  <a-form @submit="search()" v-privilege="'support:errorLog:query'" class="query-form">
    <a-row class="query-form-row">
      <a-form-item label="发生时间" class="query-form-item">
        <a-range-picker v-model:value="dateRange" :presets="defaultTimeRanges" @change="changeDate" />
      </a-form-item>
      <a-form-item label="错误类型" class="query-form-item">
        <a-select v-model:value="queryForm.errorType" allow-clear placeholder="全部类型" style="width: 140px">
          <a-select-option v-for="item in errorTypes" :key="item.value" :value="item.value">{{ item.label }}</a-select-option>
        </a-select>
      </a-form-item>
      <a-form-item label="错误码" class="query-form-item"><a-input v-model:value="queryForm.responseCode" /></a-form-item>
      <a-form-item label="请求标识" class="query-form-item"><a-input v-model:value="queryForm.requestId" /></a-form-item>
      <a-form-item label="关键词" class="query-form-item"
        ><a-input v-model:value="queryForm.keywords" placeholder="模块/操作/地址/消息"
      /></a-form-item>
      <a-form-item class="query-form-item">
        <a-space wrap>
          <a-button type="primary" html-type="submit">
            <template #icon><SearchOutlined /></template>查询
          </a-button>
          <a-button @click="reset">
            <template #icon><ReloadOutlined /></template>重置
          </a-button>
        </a-space>
      </a-form-item>
    </a-row>
  </a-form>
  <a-card size="small" :bordered="false">
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'support:errorLog:detail'" :disabled="!list.single || loading" @click="list.single && list.open(list.single)">详情</a-button>
        <a-button v-privilege="'support:errorLog:export'" @click="exportData">
          <template #icon><DownloadOutlined /></template> 导出
        </a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator v-model="columns" :refresh="query" :table-id="TABLE_ID_CONST.SUPPORT.ERROR_LOG" />
      </div>
    </a-row>
    <RecordTable
      v-bind="list.table"
      :query="queryForm"
      @query-change="search"
      size="small"
      bordered
      :loading="loading"
      :data-source="rows"
      :columns="columns"
      :pagination="false"
      :row-key="$idRowKey"
    >
      <template #bodyCell="{ text, column }">
        <template v-if="column.dataIndex === 'errorType'">{{ errorTypeLabel(text) }}</template>
        <template v-else-if="column.dataIndex === 'errorLevel'">
          <a-tag :color="text === 2 ? 'error' : 'warning'">{{ text === 2 ? 'ERROR' : 'WARN' }}</a-tag>
        </template>
      </template>
    </RecordTable>
    <div v-if="userStore.hasPermission('support:errorLog:query')" class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        v-model:current="queryForm.pageNum"
        v-model:page-size="queryForm.pageSize"
        show-size-changer
        show-quick-jumper
        show-less-items
        :page-size-options="PAGE_SIZE_OPTIONS"
        :total="total"
        :show-total="showTableTotal"
        @change="query"
      />
    </div>
  </a-card>
  <RecordPanel :navigation="list.navigation" @close="closeDetail" v-model:open="detailOpen" title="错误日志详情" :dirty="false">
    <a-spin v-if="detailLoading" />
    <a-descriptions v-else-if="detail" bordered size="small" :column="1">
      <a-descriptions-item label="请求标识">{{ detail.requestId || '-' }}</a-descriptions-item>
      <a-descriptions-item label="发生时间">{{ detail.occurTime || detail.createTime || '-' }}</a-descriptions-item>
      <a-descriptions-item v-if="userStore.administratorFlag && detail.detailUserId" label="用户 ID">{{ detail.detailUserId }}</a-descriptions-item>
      <a-descriptions-item label="用户名称">{{ detail.userName || '-' }}</a-descriptions-item>
      <a-descriptions-item label="接口">{{ detail.url || '-' }}</a-descriptions-item>
      <a-descriptions-item label="错误码">{{ detail.responseCode || '-' }}</a-descriptions-item>
      <a-descriptions-item label="错误消息">{{ detail.responseMessage || '-' }}</a-descriptions-item>
      <a-descriptions-item v-if="detail.exceptionClass" label="异常类">{{ detail.exceptionClass }}</a-descriptions-item>
      <a-descriptions-item v-if="detail.stackTrace && userStore.hasPermission('support:errorLog:stack')" label="异常堆栈">
        <pre class="stack">{{ detail.stackTrace }}</pre>
      </a-descriptions-item>
    </a-descriptions>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { Dayjs } from 'dayjs';
  import { watch, onMounted, reactive, ref } from 'vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { defaultTimeRanges } from '/@/lib/default-time-ranges';
  import { errorReporter } from '/@/lib/error-reporter';
  import { errorLogApi } from '/@/api/support/error-log-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  interface ErrorLogDetail {
    requestId?: string;
    occurTime?: string;
    createTime?: string;
    userName?: string;
    detailUserId?: Id;
    url?: string;
    responseCode?: string | number;
    responseMessage?: string;
    exceptionClass?: string;
    stackTrace?: string;
  }

  const userStore = useUserStore();
  const errorTypes = [
    { value: 1, label: '参数校验' },
    { value: 2, label: '认证失败' },
    { value: 3, label: '权限不足' },
    { value: 4, label: '业务拒绝' },
    { value: 5, label: '系统异常' },
  ];
  const columns = ref([
    { title: '发生时间', dataIndex: 'occurTime', width: 170 },
    { title: '用户', dataIndex: 'userName', width: 110 },
    { title: '模块', dataIndex: 'module', width: 130 },
    { title: '接口', dataIndex: 'url', ellipsis: true },
    { title: '错误类型', dataIndex: 'errorType', width: 100 },
    { title: '级别', dataIndex: 'errorLevel', width: 80 },
    { title: '错误码', dataIndex: 'responseCode', width: 100 },
    { title: '错误消息', dataIndex: 'responseMessage', ellipsis: true },
    { title: '请求标识', dataIndex: 'requestId', ellipsis: true },
  ]);
  const createInitialQuery = () => ({
    errorType: undefined as number | undefined,
    responseCode: undefined as string | undefined,
    requestId: undefined as string | undefined,
    keywords: undefined as string | undefined,
    startDate: undefined as string | undefined,
    endDate: undefined as string | undefined,
    pageNum: 1,
    pageSize: PAGE_SIZE,
  });
  const queryForm = reactive(createInitialQuery());
  const dateRange = ref<[Dayjs, Dayjs] | undefined>(undefined);
  const loading = ref(false);
  const rows = ref<Record<string, unknown>[]>([]);
  const total = ref(0);
  const detailOpen = ref(false);
  const detail = ref<ErrorLogDetail>();

  function errorTypeLabel(value: number) {
    return errorTypes.find((item) => item.value === value)?.label || value;
  }
  function changeDate(_dates: [Dayjs, Dayjs] | [string, string] | null, strings: [string, string]) {
    queryForm.startDate = strings?.[0] || undefined;
    queryForm.endDate = strings?.[1] || undefined;
  }
  function search() {
    queryForm.pageNum = 1;
    void query();
  }
  function reset() {
    Object.assign(queryForm, createInitialQuery(), { pageSize: queryForm.pageSize, headerFilters: [], headerSort: undefined });
    dateRange.value = undefined;
    void query();
  }
  let requestSeq = 0;
  async function query() {
    if (!userStore.hasPermission('support:errorLog:query')) return;
    const seq = ++requestSeq;
    loading.value = true;
    try {
      const response = await errorLogApi.queryPage(queryForm);
      if (seq !== requestSeq) return;
      if (!userStore.hasPermission('support:errorLog:query')) return;
      rows.value = response.data.list || [];
      total.value = response.data.total || 0;
    } catch (error) {
      if (seq === requestSeq) errorReporter.captureError(error);
    } finally {
      if (seq === requestSeq) loading.value = false;
    }
  }
  const detailLoading = ref(false);
  let sequence = 0;
  function closeDetail() {
    sequence++;
    detailOpen.value = false;
    detail.value = undefined;
    detailLoading.value = false;
  }
  async function showDetail(id: Id) {
    if (!userStore.hasPermission('support:errorLog:detail')) return;
    const seq = ++sequence;
    const session = captureSession(userStore.getToken);
    detail.value = undefined;
    detailOpen.value = true;
    detailLoading.value = true;
    try {
      const response = await errorLogApi.queryDetail(id);
      if (seq !== sequence || !isCurrentSession(session, userStore.getToken) || !userStore.hasPermission('support:errorLog:detail')) return;
      if (response.data?.id != null && response.data.id !== id) {
        closeDetail();
        return;
      }
      detail.value = response.data;
    } catch (error) {
      if (seq !== sequence) return;
      closeDetail();
      errorReporter.captureError(error);
    } finally {
      if (seq === sequence) detailLoading.value = false;
    }
  }
  async function exportData() {
    if (!userStore.hasPermission('support:errorLog:export')) return;
    try {
      await errorLogApi.exportExcel(queryForm);
    } catch (error) {
      errorReporter.captureError(error);
    }
  }
  onMounted(query);
  const list = useRecordList(() => rows.value, {
    disabled: () => loading.value,
    open: (row) => {
      if (useUserStore().hasPermission('support:errorLog:detail')) return showDetail(row.id as Id);
    },
    isOpen: () => !!detailOpen.value,
  });
  watch(
    () => [list.current, useUserStore().hasPermission('support:errorLog:detail')] as const,
    ([row, allowed]) => {
      if (!row || !allowed) closeDetail();
    }
  );
</script>

<style scoped>
  .stack {
    max-height: 360px;
    overflow: auto;
    white-space: pre-wrap;
  }
</style>
