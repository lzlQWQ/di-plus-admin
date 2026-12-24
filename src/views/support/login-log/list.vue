<!-- 登录、登出日志 -->
<template>
  <a-form @submit="onSearch()" ref="queryFormRef" v-privilege="'support:loginLog:query'" class="query-form">
    <a-row class="query-form-row">
      <a-form-item label="用户名称" class="query-form-item">
        <a-input v-model:value="queryForm.userName" style="width: 300px" placeholder="用户名称" />
      </a-form-item>
      <a-form-item label="用户IP" class="query-form-item">
        <a-input v-model:value="queryForm.ip" style="width: 120px" placeholder="IP" />
      </a-form-item>
      <a-form-item label="时间" class="query-form-item">
        <a-range-picker v-model:value="createDateRange" :presets="defaultChooseTimeRange" style="width: 240px" @change="changeCreateDate" />
      </a-form-item>
      <a-form-item class="query-form-item margin-left10">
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
    <a-row ref="tableOperatorRef" class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'support:loginLog:detail'" :disabled="!list.current || tableLoading" @click="list.open()">详情</a-button>
        <a-button v-privilege="'support:loginLog:export'" @click="exportData">
          <template #icon><DownloadOutlined /></template> 导出
        </a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator
          v-if="userStore.hasPermission('support:loginLog:query')"
          v-model="columns"
          :table-id="TABLE_ID_CONST.SUPPORT.LOGIN_LOG"
          :refresh="ajaxQuery"
        />
      </div>
    </a-row>
    <RecordTable
      v-bind="list.table"
      :query="queryForm"
      @query-change="onSearch"
      size="small"
      :data-source="tableData"
      :columns="columns"
      bordered
      :row-key="$idRowKey"
      :pagination="false"
      :loading="tableLoading"
      :scroll="{ y: scrollY }"
    >
      <template #bodyCell="{ text, record, column }">
        <template v-if="column.dataIndex === 'loginResult'">
          <template v-if="text === LOGIN_RESULT_ENUM.LOGIN_SUCCESS.value"> <a-tag color="success">登录成功</a-tag> </template>
          <template v-if="text === LOGIN_RESULT_ENUM.LOGIN_FAIL.value"> <a-tag color="error">登录失败</a-tag> </template>
          <template v-if="text === LOGIN_RESULT_ENUM.LOGIN_OUT.value"> <a-tag color="processing">退出登录</a-tag> </template>
        </template>
        <template v-if="column.dataIndex === 'userAgent'">
          <div>{{ record.browser }} / {{ record.os }} / {{ record.device }}</div>
        </template>
        <template v-if="column.dataIndex === 'userType'">
          <span>{{ $enumPlugin.getDescByValue('USER_TYPE_ENUM', text) }}</span>
        </template>
      </template>
    </RecordTable>
    <div v-if="userStore.hasPermission('support:loginLog:query')" class="query-table-page">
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
  </a-card>
  <RecordPanel :navigation="list.navigation" @close="closeDetail" v-model:open="detailOpen" title="登录日志详情" :dirty="false">
    <a-spin v-if="detailLoading" />
    <a-descriptions v-else-if="detail" bordered size="small" :column="2">
      <a-descriptions-item label="请求标识">{{ detail.requestId || '-' }}</a-descriptions-item>
      <a-descriptions-item label="发生时间">{{ detail.occurTime || detail.createTime || '-' }}</a-descriptions-item>
      <a-descriptions-item label="登录账号">{{ detail.loginName || '-' }}</a-descriptions-item>
      <a-descriptions-item v-if="userStore.administratorFlag && detail.detailUserId" label="用户 ID">{{ detail.detailUserId }}</a-descriptions-item>
      <a-descriptions-item label="用户名称">{{ detail.userName || '-' }}</a-descriptions-item>
      <a-descriptions-item label="认证方式">{{ detail.authType || '-' }}</a-descriptions-item>
      <a-descriptions-item label="客户端 IP">{{ detail.loginIp || '-' }}</a-descriptions-item>
      <a-descriptions-item label="IP 地区">{{ detail.loginIpRegion || '-' }}</a-descriptions-item>
      <a-descriptions-item label="失败码">{{ detail.failureCode || '-' }}</a-descriptions-item>
      <a-descriptions-item label="结果">{{ detail.loginResult }}</a-descriptions-item>
      <a-descriptions-item label="User-Agent" :span="2">{{ detail.userAgent || '-' }}</a-descriptions-item>
      <a-descriptions-item label="备注" :span="2">{{ detail.remark || '-' }}</a-descriptions-item>
    </a-descriptions>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { Dayjs } from 'dayjs';
  import { watch, onMounted, onUnmounted, reactive, ref } from 'vue';
  import uaparser from 'ua-parser-js';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { LOGIN_RESULT_ENUM } from '/@/constants/support/login-log-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { defaultTimeRanges } from '/@/lib/default-time-ranges';
  import { errorReporter } from '/@/lib/error-reporter';
  import { calcTableHeight } from '/@/lib/table-auto-height';
  import { loginLogApi } from '/@/api/support/login-log-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  interface LoginLogDetail {
    requestId?: string;
    occurTime?: string;
    createTime?: string;
    loginName?: string;
    userName?: string;
    detailUserId?: Id;
    authType?: string;
    loginIp?: string;
    loginIpRegion?: string;
    failureCode?: string;
    loginResult?: number | string;
    userAgent?: string;
    remark?: string;
  }

  const userStore = useUserStore();
  const columns = ref([
    { title: '用户名', dataIndex: 'userName', ellipsis: true },
    { title: '类型', dataIndex: 'userType', width: 50, ellipsis: true },
    { title: 'IP', dataIndex: 'loginIp', ellipsis: true },
    { title: 'IP地区', dataIndex: 'loginIpRegion', ellipsis: true },
    { title: '设备信息', dataIndex: 'userAgent', ellipsis: true },
    { title: '结果', dataIndex: 'loginResult', ellipsis: true },
    { title: '备注', dataIndex: 'remark', ellipsis: true },
    { title: '时间', dataIndex: 'createTime', width: 150 },
  ]);
  const queryFormState = () => ({
    userName: '',
    ip: '',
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
  const detailOpen = ref(false);
  const detail = ref<LoginLogDetail>();

  const detailLoading = ref(false);
  let sequence = 0;
  function closeDetail() {
    sequence++;
    detailOpen.value = false;
    detail.value = undefined;
    detailLoading.value = false;
  }
  async function showDetail(id: Id) {
    if (!userStore.hasPermission('support:loginLog:detail')) return;
    const seq = ++sequence;
    const session = captureSession(userStore.getToken);
    detail.value = undefined;
    detailOpen.value = true;
    detailLoading.value = true;
    try {
      const response = await loginLogApi.queryDetail(id);
      if (seq !== sequence || !isCurrentSession(session, userStore.getToken) || !userStore.hasPermission('support:loginLog:detail')) return;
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
    if (!userStore.hasPermission('support:loginLog:export')) return;
    try {
      await loginLogApi.exportExcel(queryForm);
    } catch (error) {
      errorReporter.captureError(error);
    }
  }

  function resetQuery() {
    Object.assign(queryForm, queryFormState(), { pageSize: queryForm.pageSize, headerFilters: [], headerSort: undefined });
    createDateRange.value = undefined;
    void ajaxQuery();
  }

  function onSearch() {
    queryForm.pageNum = 1;
    void ajaxQuery();
  }

  let requestSeq = 0;
  async function ajaxQuery() {
    if (!userStore.hasPermission('support:loginLog:query')) return;
    const seq = ++requestSeq;
    try {
      tableLoading.value = true;
      const responseModel = await loginLogApi.queryPage(queryForm);
      if (seq !== requestSeq) return;
      if (!userStore.hasPermission('support:loginLog:query')) return;
      const list = responseModel.data.list || [];
      for (const e of list) {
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

  const scrollY = ref(100);
  const tableOperatorRef = ref();
  const queryFormRef = ref();
  function autoCalcTableHeight() {
    calcTableHeight(scrollY, [tableOperatorRef, queryFormRef], 10);
  }
  window.addEventListener('resize', autoCalcTableHeight);
  onMounted(() => {
    void ajaxQuery();
    autoCalcTableHeight();
  });
  onUnmounted(() => {
    window.removeEventListener('resize', autoCalcTableHeight);
  });
  const list = useRecordList(() => tableData.value, {
    disabled: () => tableLoading.value,
    open: (row) => {
      if (useUserStore().hasPermission('support:loginLog:detail')) return showDetail(row.id as Id);
    },
    isOpen: () => !!detailOpen.value,
  });
  watch(
    () => [list.current, useUserStore().hasPermission('support:loginLog:detail')] as const,
    ([row, allowed]) => {
      if (!row || !allowed) closeDetail();
    }
  );
</script>
