<!--  * 登录失败锁定  *  * @author lzl  * @date 2026-08-19-->
<template>
  <!---------- 查询表单form begin ----------->
  <a-form @submit="onSearch()" v-privilege="'support:protect:query'" class="query-form">
    <a-row class="query-form-row">
      <a-form-item label="登录名" class="query-form-item">
        <a-input style="width: 300px" v-model:value="queryForm.username" placeholder="登录名" />
      </a-form-item>
      <a-form-item label="快速筛选" class="query-form-item">
        <a-radio-group v-model:value="queryForm.lockFlag" @change="onSearch" button-style="solid">
          <a-radio-button :value="undefined">全部</a-radio-button> <a-radio-button :value="true">已锁定</a-radio-button>
          <a-radio-button :value="false">未锁定</a-radio-button>
        </a-radio-group>
      </a-form-item>
      <a-form-item label="锁定时间" class="query-form-item">
        <a-range-picker
          v-model:value="queryForm.loginLockBeginTime"
          :presets="defaultTimeRanges"
          style="width: 220px"
          @change="onChangeLoginLockBeginTime"
        />
      </a-form-item>
      <a-form-item class="query-form-item">
        <a-space wrap>
          <a-button type="primary" html-type="submit">
            <template #icon> <SearchOutlined /> </template> 查询
          </a-button>
          <a-button @click="resetQuery" class="margin-left10">
            <template #icon> <ReloadOutlined /> </template> 重置
          </a-button>
        </a-space>
      </a-form-item>
    </a-row>
  </a-form>
  <!---------- 查询表单form end ----------->
  <a-card size="small" :bordered="false" :hoverable="true">
    <!---------- 表格操作行 begin ----------->
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'support:protect:query'" :disabled="!list.current || tableLoading" @click="list.open()">详情</a-button>
        <a-button v-privilege="'support:protect:delete'" @click="confirmBatchDelete" danger :disabled="tableLoading || !list.targets.length">
          <template #icon> <DeleteOutlined /> </template> 解除锁定
        </a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator v-if="$privilege('support:protect:query')" v-model="columns" :table-id="TABLE_ID_CONST.SUPPORT.LOGIN_FAIL" :refresh="queryData" />
      </div>
    </a-row>
    <!---------- 表格操作行 end ----------->
    <!---------- 表格 begin ----------->
    <RecordTable
      v-bind="list.table"
      :query="queryForm"
      @query-change="onSearch"
      size="small"
      :data-source="tableData"
      :columns="columns"
      :row-key="$idRowKey"
      bordered
      :loading="tableLoading"
      :pagination="false"
    >
      <template #bodyCell="{ text, column }">
        <template v-if="column.dataIndex === 'userType'">
          <span>{{ $enumPlugin.getDescByValue('USER_TYPE_ENUM', text) }}</span>
        </template>
        <template v-if="column.dataIndex === 'lockFlag'">
          <template v-if="text"> <a-tag color="error">已锁定</a-tag> </template>
          <template v-if="!text"> <a-tag color="success">未锁定</a-tag> </template>
        </template>
      </template>
    </RecordTable>
    <RecordPreview :list="list" :columns="columns" title="登录失败详情">
      <template #value="{ column, value }"
        ><template v-if="column.dataIndex === 'lockFlag'">{{ value ? '已锁定' : '未锁定' }}</template
        ><template v-else-if="column.dataIndex === 'userType'">{{
          $enumPlugin.getDescByValue('USER_TYPE_ENUM', typeof value === 'number' || typeof value === 'string' ? value : undefined)
        }}</template>
        <span v-else style="white-space: pre-wrap; overflow-wrap: anywhere">{{ value ?? '—' }}</span>
      </template>
    </RecordPreview>
    <!---------- 表格 end ----------->
    <div class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        v-if="$privilege('support:protect:query')"
        showSizeChanger
        showQuickJumper
        show-less-items
        :pageSizeOptions="PAGE_SIZE_OPTIONS"
        :defaultPageSize="queryForm.pageSize"
        v-model:current="queryForm.pageNum"
        v-model:pageSize="queryForm.pageSize"
        :total="total"
        @change="onSearch"
        :show-total="(total: number) => `共${total}条`"
      />
    </div>
  </a-card>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { reactive, ref, onMounted } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { Loading } from '/@/components/framework/loading';
  import { loginFailApi } from '/@/api/support/login-fail-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { defaultTimeRanges } from '/@/lib/default-time-ranges'; // ---------------------------- 表格列 ----------------------------

  const columns = ref([
    { title: '登录名', dataIndex: 'username' },
    { title: '用户类型', dataIndex: 'userType' },
    { title: '登录失败次数', dataIndex: 'loginFailCount' },
    { title: '锁定状态', dataIndex: 'lockFlag' },
    { title: '锁定开始时间', dataIndex: 'loginLockBeginTime' },
    { title: '创建时间', dataIndex: 'createTime' },
    { title: '更新时间', dataIndex: 'updateTime' },
  ]); // ---------------------------- 查询数据表单和方法 ----------------------------
  const queryFormState = {
    username: undefined, //登录名
    lockFlag: true as boolean | undefined, // 锁定状态
    loginLockBeginTime: [], //登录失败锁定时间
    loginLockBeginTimeBegin: undefined as string | undefined, //登录失败锁定时间 开始
    loginLockBeginTimeEnd: undefined as string | undefined, //登录失败锁定时间 结束
    pageNum: 1,
    pageSize: PAGE_SIZE,
  }; // 查询表单form
  const queryForm = reactive({ ...queryFormState }); // 表格加载loading
  const tableLoading = ref(false); // 表格数据
  const tableData = ref<Record<string, any>[]>([]); // 总数
  const total = ref(0); // 重置查询条件
  function resetQuery() {
    let pageSize = queryForm.pageSize;
    Object.assign(queryForm, queryFormState, { pageSize: queryForm.pageSize, headerFilters: [], headerSort: undefined });
    queryForm.pageSize = pageSize;
    queryForm.lockFlag = undefined;
    queryData();
  } // 查询数据
  function onSearch() {
    queryForm.pageNum = 1;
    queryData();
  }
  let requestSeq = 0;
  async function queryData() {
    if (!useUserStore().hasPermission('support:protect:query')) return;
    const seq = ++requestSeq;
    tableLoading.value = true;
    try {
      let queryResult = await loginFailApi.queryPage(queryForm);
      if (seq !== requestSeq) return;
      if (!useUserStore().hasPermission('support:protect:query')) return;
      tableData.value = queryResult.data.list;
      total.value = queryResult.data.total;
    } catch (e) {
      if (seq === requestSeq) errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  }
  function onChangeLoginLockBeginTime(_dates: import("dayjs").Dayjs[] | string[] | null, dateStrings: string[]) {
    queryForm.loginLockBeginTimeBegin = dateStrings[0];
    queryForm.loginLockBeginTimeEnd = dateStrings[1];
  }
  onMounted(queryData); // ---------------------------- 批量解除锁定 ----------------------------
  // 批量解除锁定
  function confirmBatchDelete() {
    const ids = list.targets.map((row) => row.id);
    if (!ids.length || tableLoading.value) return;
    Modal.confirm({
      title: '提示',
      content: '确认解除所选 ' + ids.length + ' 条登录锁定？',
      okText: '解锁',
      okType: 'danger',
      onOk() {
        return requestBatchDelete(ids);
      },
      cancelText: '取消',
      onCancel() {},
    });
  } //请求批量删除
  async function requestBatchDelete(ids: string[]) {
    if (!useUserStore().hasPermission('support:protect:delete')) return;
    try {
      Loading.show();
      await loginFailApi.batchDelete(ids);
      message.success('解锁成功');
      queryData();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  }
  const list = useRecordList(() => tableData.value, { disabled: () => tableLoading.value });
</script>
