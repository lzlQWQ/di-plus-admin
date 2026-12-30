<!-- 统一数据变更日志管理页面，只读展示审计记录。 -->
<template>
  <a-form @submit="onSearch()" v-privilege="'support:dataChangeLog:query'" class="query-form">
    <a-row class="query-form-row">
      <a-form-item label="发生时间" class="query-form-item">
        <a-range-picker v-model:value="occurTimeRange" :presets="defaultTimeRanges" style="width: 320px" @change="onOccurTimeChange" />
      </a-form-item>
      <a-form-item label="操作者" class="query-form-item">
        <a-input v-model:value="queryForm.operatorUserName" placeholder="操作者名称" style="width: 160px" />
      </a-form-item>
      <a-form-item label="业务类型" class="query-form-item">
        <EnumSelect
          v-model:value="queryForm.businessType"
          enum-name="DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM"
          :hidden-option="[
            DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.PAGE_EXTENSION.value,
            DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.SAMPLE.value,
            DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.PRODUCT_CUSTOMER_PRICE.value,
            ...documentHistoryTypes,
          ]"
          placeholder="全部类型"
          width="160px"
        />
      </a-form-item>
      <a-form-item label="目标数据ID" class="query-form-item">
        <a-input v-model:value="queryForm.targetDataId" placeholder="目标数据ID" style="width: 160px" />
      </a-form-item>
      <a-form-item label="动作" class="query-form-item">
        <a-select v-model:value="queryForm.changeAction" style="width: 160px" allow-clear placeholder="全部动作">
          <a-select-option :value="1">新增</a-select-option>
          <a-select-option :value="2">修改</a-select-option>
          <a-select-option :value="3">删除</a-select-option>
        </a-select>
      </a-form-item>
      <a-form-item label="来源" class="query-form-item">
        <a-select v-model:value="queryForm.sourceType" style="width: 160px" allow-clear placeholder="全部来源">
          <a-select-option :value="1">人员操作</a-select-option>
          <a-select-option :value="2">系统任务</a-select-option>
          <a-select-option :value="3">第三方调用</a-select-option>
        </a-select>
      </a-form-item>
      <a-form-item label="请求标识" class="query-form-item">
        <a-input v-model:value="queryForm.requestId" placeholder="requestId" style="width: 160px" />
      </a-form-item>
      <a-form-item label="关键词" class="query-form-item">
        <a-input v-model:value="queryForm.keywords" placeholder="摘要/操作名称" style="width: 160px" />
      </a-form-item>
      <a-form-item class="query-form-item">
        <a-space wrap>
          <a-button type="primary" html-type="submit">
            <template #icon><SearchOutlined /></template>查询
          </a-button>
          <a-button @click="resetQuery">
            <template #icon><ReloadOutlined /></template>重置
          </a-button>
        </a-space>
      </a-form-item>
    </a-row>
  </a-form>

  <a-card size="small" :bordered="false" :hoverable="true">
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'support:dataChangeLog:detail'" :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)">详情</a-button>
        <a-button v-privilege="'support:dataChangeLog:export'" @click="exportData">
          <template #icon><DownloadOutlined /></template> 导出
        </a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator v-model="columns" :refresh="queryData" :table-id="TABLE_ID_CONST.SUPPORT.DATA_CHANGE_LOG" />
      </div>
    </a-row>
    <RecordTable
      v-bind="list.table"
      :query="queryForm"
      @query-change="onSearch"
      size="small"
      :loading="tableLoading"
      :data-source="tableData"
      :columns="columns"
      :pagination="false"
      bordered
      :row-key="$idRowKey"
    >
      <template #bodyCell="{ text, column, record }">
        <template v-if="column.dataIndex === 'businessType'">
          {{ $enumPlugin.getDescByValue('DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM', text) }}
        </template>
        <template v-else-if="column.dataIndex === 'changeSummary'">
          <span v-if="record.targetDataName">{{ record.targetDataName }} · </span>{{ text }}
        </template>
        <template v-else-if="column.dataIndex === 'changeAction'">
          {{ ACTION_LABELS[text] || text }}
        </template>
        <template v-else-if="column.dataIndex === 'sourceType'">
          {{ SOURCE_LABELS[text] || text }}
        </template>
      </template>
    </RecordTable>
    <div v-if="userStore.hasPermission('support:dataChangeLog:query')" class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        v-model:current="queryForm.pageNum"
        v-model:page-size="queryForm.pageSize"
        show-size-changer
        show-quick-jumper
        :page-size-options="PAGE_SIZE_OPTIONS"
        :total="total"
        :show-total="showTableTotal"
        @change="queryData"
      />
    </div>
  </a-card>

  <DataChangeLogDetailModal :navigation="list.navigation" ref="detailModalRef" />
</template>

<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import dayjs, { type Dayjs } from 'dayjs';
  import { useRoute } from 'vue-router';
  import { watch, reactive, ref } from 'vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { defaultTimeRanges } from '/@/lib/default-time-ranges';
  import { errorReporter } from '/@/lib/error-reporter';
  import { dataChangeLogApi } from '/@/api/support/data-change-log-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import DataChangeLogDetailModal from './form.vue';
  import { changeLogTarget } from './target';

  const userStore = useUserStore();
  const documentHistoryTypes = Object.values(DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM)
    .filter((type) => Object.hasOwn(type, 'documentHistory')).map((type) => type.value);

  const ACTION_LABELS: Record<number, string> = { 1: '新增', 2: '修改', 3: '删除' };
  const SOURCE_LABELS: Record<number, string> = { 1: '人员操作', 2: '系统任务', 3: '第三方调用' };
  const columns = ref([
    { title: '发生时间', dataIndex: 'occurTime', width: 170 },
    { title: '操作者', dataIndex: 'operatorUserName', width: 110 },
    { title: '业务类型', dataIndex: 'businessType', width: 120 },
    { title: '操作', dataIndex: 'changeAction', width: 80 },
    { title: '来源', dataIndex: 'sourceType', width: 90 },
    { title: '变更摘要', dataIndex: 'changeSummary', ellipsis: true },
    { title: '请求标识', dataIndex: 'requestId', ellipsis: true },
  ]);
  const createDefaultQueryForm = () => ({
    businessType: undefined as string | number | undefined,
    targetDataId: undefined as string | undefined,
    operatorUserName: undefined as string | undefined,
    keywords: undefined as string | undefined,
    requestId: undefined as string | undefined,
    changeAction: undefined as number | undefined,
    sourceType: undefined as number | undefined,
    startDate: undefined as string | undefined,
    endDate: undefined as string | undefined,
    pageNum: 1,
    pageSize: PAGE_SIZE,
  });
  const queryForm = reactive(createDefaultQueryForm());
  const occurTimeRange = ref<[Dayjs, Dayjs] | undefined>(undefined);
  const tableLoading = ref(false);
  const tableData = ref<Record<string, unknown>[]>([]);
  const total = ref(0);
  const detailModalRef = ref<InstanceType<typeof DataChangeLogDetailModal>>();

  function onOccurTimeChange(_dates: [Dayjs, Dayjs] | [string, string] | null, dateStrings: [string, string]) {
    queryForm.startDate = dateStrings?.[0] || undefined;
    queryForm.endDate = dateStrings?.[1] || undefined;
  }
  function resetQuery() {
    Object.assign(queryForm, createDefaultQueryForm(), { pageSize: queryForm.pageSize, headerFilters: [], headerSort: undefined });
    occurTimeRange.value = undefined;
    void queryData();
  }
  function onSearch() {
    queryForm.pageNum = 1;
    void queryData();
  }
  let requestSeq = 0;
  async function queryData() {
    if (!userStore.hasPermission('support:dataChangeLog:query')) return;
    const seq = ++requestSeq;
    tableLoading.value = true;
    try {
      const response = await dataChangeLogApi.queryPage(queryForm);
      if (seq !== requestSeq) return;
      if (!userStore.hasPermission('support:dataChangeLog:query')) return;
      tableData.value = response.data.list || [];
      total.value = response.data.total || 0;
    } catch (error) {
      if (seq === requestSeq) errorReporter.captureError(error);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  }
  function showDetail(record: Record<string, unknown>) {
    detailModalRef.value?.showModal(record);
  }
  async function exportData() {
    if (!userStore.hasPermission('support:dataChangeLog:export')) return;
    try {
      await dataChangeLogApi.exportExcel(queryForm);
    } catch (error) {
      errorReporter.captureError(error);
    }
  }
  const route = useRoute();
  watch(
    () => route.fullPath,
    () => {
      if (route.path !== '/support/data-change-log/list') return;
      const { businessType, targetDataId } = route.query;
      Object.assign(queryForm, createDefaultQueryForm(), { pageSize: queryForm.pageSize, headerFilters: [], headerSort: undefined });
      occurTimeRange.value = undefined;
      const target = changeLogTarget(businessType, targetDataId);
      if (target) {
        Object.assign(queryForm, target);
        // 从档案直达时展示近期历史，允许继续往前选择时间范围。
        const today = dayjs();
        const start = today.subtract(3, 'month').add(1, 'day');
        occurTimeRange.value = [start, today];
        queryForm.startDate = start.format('YYYY-MM-DD');
        queryForm.endDate = today.format('YYYY-MM-DD');
      }
      void queryData();
    },
    { immediate: true }
  );
  const list = useRecordList(() => tableData.value, {
    disabled: () => tableLoading.value,
    open: (row) => {
      if (useUserStore().hasPermission('support:dataChangeLog:detail')) return showDetail(row);
    },
    isOpen: () => !!detailModalRef.value?.detailVisible,
  });
  watch(
    () => [list.current, useUserStore().hasPermission('support:dataChangeLog:detail')] as const,
    ([row, allowed]) => {
      if (!row || !allowed) detailModalRef.value?.close();
    }
  );
</script>
