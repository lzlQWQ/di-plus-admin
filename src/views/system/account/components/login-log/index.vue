<!--  * 登录、登出 日志  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-form @submit="onSearch()" v-privilege="'support:loginLog:query'" class="query-form" ref="queryFormRef">
    <a-row class="query-form-row">
      <a-form-item label="时间" class="query-form-item">
        <a-range-picker @change="changeCreateDate" v-model:value="createDateRange" :presets="defaultChooseTimeRange" style="width: 240px" />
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
      <a-button v-privilege="'support:loginLog:query'" :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)">详情</a-button>
    </div>
  </div>
  <RecordTable
    v-bind="list.table"
    :query="queryForm"
    @query-change="onSearch"
    size="small"
    :dataSource="tableData"
    :columns="columns"
    bordered
    :rowKey="$idRowKey"
    :pagination="false"
    :loading="tableLoading"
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
    </template>
  </RecordTable>
  <RecordPreview :list="list" :columns="columns" title="登录记录详情"
    ><template #value="{ column, value }">
      <EnumTag v-if="column.dataIndex === 'loginResult'" enum-name="LOGIN_RESULT_ENUM" :value="typeof value === 'number' ? value : undefined" />
      <span v-else-if="column.dataIndex === 'userAgent'">{{ list.current?.browser }} / {{ list.current?.os }} / {{ list.current?.device }}</span>
      <span v-else>{{ value ?? '—' }}</span>
    </template></RecordPreview
  >
  <div class="query-table-page">
    <span class="record-count">已选 {{ list.selected.length }} 条</span>
    <a-pagination
      v-if="useUserStore().hasPermission('support:loginLog:query')"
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
</template>
<script setup lang="ts">
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { onMounted, onUnmounted, reactive, ref } from 'vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { defaultTimeRanges } from '/@/lib/default-time-ranges';
  import uaparser from 'ua-parser-js';
  import { LOGIN_RESULT_ENUM } from '/@/constants/support/login-log-const';
  import { loginLogApi } from '/@/api/support/login-log-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import { calcTableHeight } from '/@/lib/table-auto-height';
  const columns = ref([
    { title: '时间', dataIndex: 'createTime', width: 150 },
    { title: '登录方式', dataIndex: 'remark', ellipsis: true, width: 90 },
    { title: '登录设备', dataIndex: 'userAgent', ellipsis: true },
    { title: 'IP地区', dataIndex: 'loginIpRegion', ellipsis: true },
    { title: 'IP', dataIndex: 'loginIp', ellipsis: true, width: 120 },
    { title: '结果', dataIndex: 'loginResult', ellipsis: true, width: 90 },
  ]);
  const queryFormState = {
    userName: '',
    ip: '',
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
  const tableData = ref<Array<{ id: string; browser?: string; os?: string; device?: string }>>([]);
  const list = useRecordList(() => tableData.value, { disabled: () => tableLoading.value });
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
    if (!useUserStore().hasPermission('support:loginLog:query')) return;
    try {
      tableLoading.value = true;
      let responseModel = await loginLogApi.queryLoginPage(queryForm);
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
  } // ----------------- 表格自适应高度 --------------------
  const scrollY = ref(100);
  const queryFormRef = ref();
  function autoCalcTableHeight() {
    calcTableHeight(scrollY, [queryFormRef], 10);
  }
  window.addEventListener('resize', autoCalcTableHeight);
  onMounted(() => {
    ajaxQuery();
    autoCalcTableHeight();
  });
  onUnmounted(() => {
    window.removeEventListener('resize', autoCalcTableHeight);
  });
</script>
