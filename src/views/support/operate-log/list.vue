<!-- 操作记录列表 -->
<template>
  <a-form @submit="onSearch()" v-privilege="'support:operateLog:query'" class="query-form">
    <a-row class="query-form-row">
      <a-form-item label="操作关键字" class="query-form-item">
        <a-input v-model:value="queryForm.keywords" style="width: 150px" placeholder="模块/操作内容" />
      </a-form-item>
      <a-form-item label="请求关键字" class="query-form-item">
        <a-input v-model:value="queryForm.requestKeywords" style="width: 270px" placeholder="请求地址/请求方法/请求参数/返回结果" />
      </a-form-item>
      <a-form-item label="用户名称" class="query-form-item">
        <a-input v-model:value="queryForm.userName" style="width: 100px" placeholder="用户名称" />
      </a-form-item>
      <a-form-item label="请求时间" class="query-form-item">
        <a-range-picker v-model:value="createDateRange" :presets="defaultChooseTimeRange" style="width: 240px" @change="changeCreateDate" />
      </a-form-item>
      <a-form-item label="状态：" class="query-form-item">
        <a-radio-group v-model:value="queryForm.successFlag" @change="onSearch">
          <a-radio-button :value="undefined">全部</a-radio-button>
          <a-radio-button :value="true">成功</a-radio-button>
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
  <a-card size="small" :bordered="false" :hoverable="true">
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'support:operateLog:detail'" :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)">详情</a-button>
        <a-button v-privilege="'support:operateLog:export'" @click="exportData">
          <template #icon><DownloadOutlined /></template> 导出
        </a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator
          v-if="userStore.hasPermission('support:operateLog:query')"
          v-model="columns"
          :table-id="TABLE_ID_CONST.SUPPORT.OPERATE_LOG"
          :refresh="ajaxQuery"
        />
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
      bordered
      :row-key="$idRowKey"
      :pagination="false"
    >
      <template #bodyCell="{ text, record, column }">
        <template v-if="column.dataIndex === 'response'">
          <a-typography-text v-if="text && text.ok">{{ text ? text.msg : '-' }}</a-typography-text>
          <a-typography-text v-else type="warning">{{ text ? text.msg : '-' }}</a-typography-text>
        </template>
        <template v-if="column.dataIndex === 'successFlag'">
          <a-tag :color="text ? 'success' : 'error'">{{ text ? '成功' : '报错' }}</a-tag>
        </template>
        <template v-if="column.dataIndex === 'userAgent'">
          <div>{{ record.os }} / {{ record.browser }} {{ record.device ? '/' + record.device : record.device }}</div>
        </template>
        <template v-if="column.dataIndex === 'operateUserType'">
          <div>{{ $enumPlugin.getDescByValue('USER_TYPE_ENUM', text) }}</div>
        </template>
      </template>
    </RecordTable>
    <div v-if="userStore.hasPermission('support:operateLog:query')" class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        v-model:current="queryForm.pageNum"
        v-model:page-size="queryForm.pageSize"
        show-size-changer
        show-quick-jumper
        show-less-items
        :page-size-options="PAGE_SIZE_OPTIONS"
        :default-page-size="queryForm.pageSize"
        :total="total"
        :show-total="(count: number) => `共${count}条`"
        @change="ajaxQuery"
      />
    </div>
    <OperateLogDetailModal :navigation="list.navigation" ref="detailModal" />
  </a-card>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { Dayjs } from 'dayjs';
  import { watch, onMounted, reactive, ref } from 'vue';
  import uaparser from 'ua-parser-js';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { defaultTimeRanges } from '/@/lib/default-time-ranges';
  import { errorReporter } from '/@/lib/error-reporter';
  import { operateLogApi } from '/@/api/support/operate-log-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import OperateLogDetailModal from './form.vue';

  const userStore = useUserStore();
  const columns = ref([
    { title: '用户', dataIndex: 'operateUserName', width: 70 },
    { title: '类型', dataIndex: 'operateUserType', width: 50, ellipsis: true },
    { title: '操作模块', dataIndex: 'module', ellipsis: true },
    { title: '操作内容', dataIndex: 'content', ellipsis: true },
    { title: '请求路径', dataIndex: 'url', ellipsis: true },
    { title: '返回结果', dataIndex: 'response', ellipsis: true },
    { title: 'IP地区', dataIndex: 'ipRegion', ellipsis: true, width: 150 },
    { title: '客户端', dataIndex: 'userAgent', ellipsis: true },
    { title: '操作时间', dataIndex: 'createTime', width: 150 },
    { title: '状态', dataIndex: 'successFlag', width: 60 },
  ]);
  const queryFormState = () => ({
    userName: '',
    requestKeywords: '',
    keywords: '',
    successFlag: undefined as boolean | undefined,
    startDate: undefined as string | undefined,
    endDate: undefined as string | undefined,
    pageNum: 1,
    pageSize: PAGE_SIZE,
  });
  const queryForm = reactive(queryFormState());
  const createDateRange = ref<[Dayjs, Dayjs] | undefined>(undefined);
  const defaultChooseTimeRange = defaultTimeRanges;

  function changeCreateDate(_dates: [Dayjs, Dayjs] | [string, string] | null, dateStrings: [string, string]) {
    queryForm.startDate = dateStrings?.[0] || undefined;
    queryForm.endDate = dateStrings?.[1] || undefined;
  }

  const tableLoading = ref(false);
  const tableData = ref<Record<string, unknown>[]>([]);
  const total = ref(0);

  function resetQuery() {
    Object.assign(queryForm, queryFormState(), { pageSize: queryForm.pageSize, headerFilters: [], headerSort: undefined });
    createDateRange.value = undefined;
    void ajaxQuery();
  }

  function onSearch() {
    queryForm.pageNum = 1;
    void ajaxQuery();
  }

  async function exportData() {
    if (!userStore.hasPermission('support:operateLog:export')) return;
    try {
      await operateLogApi.exportExcel(queryForm);
    } catch (error) {
      errorReporter.captureError(error);
    }
  }

  let requestSeq = 0;
  async function ajaxQuery() {
    if (!userStore.hasPermission('support:operateLog:query')) return;
    const seq = ++requestSeq;
    try {
      tableLoading.value = true;
      const responseModel = await operateLogApi.queryPage(queryForm);
      if (seq !== requestSeq) return;
      if (!userStore.hasPermission('support:operateLog:query')) return;
      const list = responseModel.data.list || [];
      for (const e of list) {
        if (typeof e.response === 'string' && e.response) {
          try {
            e.response = JSON.parse(e.response);
          } catch {
            e.response = { ok: false, msg: e.response };
          }
        }
        if (!e.userAgent) {
          continue;
        }
        const ua = uaparser(e.userAgent);
        e.browser = ua.browser.name;
        e.os = ua.os.name;
        e.device = ua.device.vendor ? ua.device.vendor + ua.device.model : '';
      }
      total.value = responseModel.data.total || 0;
      tableData.value = list;
    } catch (e) {
      if (seq === requestSeq) errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  }

  onMounted(ajaxQuery);

  const detailModal = ref<InstanceType<typeof OperateLogDetailModal>>();
  function showDetail(operateLogId: Id) {
    detailModal.value?.show(operateLogId);
  }
  const list = useRecordList(() => tableData.value, {
    disabled: () => tableLoading.value,
    open: (row) => {
      if (useUserStore().hasPermission('support:operateLog:detail')) return showDetail(row.id as Id);
    },
    isOpen: () => !!detailModal.value?.visible,
  });
  watch(
    () => [list.current, useUserStore().hasPermission('support:operateLog:detail')] as const,
    ([row, allowed]) => {
      if (!row || !allowed) detailModal.value?.close();
    }
  );
</script>
