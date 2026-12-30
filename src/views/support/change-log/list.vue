<!--  * 系统更新日志  *  * @author lzl  * @date 2026-08-19-->
<template>
  <!---------- 查询表单form begin ----------->
  <a-form @submit="onSearch()" class="query-form" v-privilege="'support:changeLog:query'">
    <a-row class="query-form-row">
      <a-form-item label="更新类型" class="query-form-item">
        <EnumSelect width="200px" v-model:value="queryForm.type" enumName="CHANGE_LOG_TYPE_ENUM" placeholder="更新类型" />
      </a-form-item>
      <a-form-item label="关键字" class="query-form-item">
        <a-input style="width: 200px" v-model:value="queryForm.keyword" placeholder="关键字" />
      </a-form-item>
      <a-form-item label="发布日期" class="query-form-item">
        <a-range-picker v-model:value="queryForm.publicDate" :presets="defaultTimeRanges" style="width: 240px" @change="onChangePublicDate" />
      </a-form-item>
      <a-form-item label="创建时间" class="query-form-item">
        <a-date-picker valueFormat="YYYY-MM-DD" v-model:value="queryForm.createTime" style="width: 150px" />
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
  <!---------- 查询表单form end ----------->
  <a-card size="small" :bordered="false" :hoverable="true">
    <!---------- 表格操作行 begin ----------->
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'support:changeLog:query'" :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)"
          >详情</a-button
        >

        <a-button
          @click="list.single && onDelete(list.single)"
          danger
          :disabled="!list.single || tableLoading"
          v-privilege="'support:changeLog:delete'"
          >删除</a-button
        >
        <a-button @click="showForm()" type="primary" v-privilege="'support:changeLog:add'">
          <template #icon> <PlusOutlined /> </template> 新建
        </a-button>
        <a-button @click="confirmBatchDelete" danger :disabled="tableLoading || !list.selected.length" v-privilege="'support:changeLog:batchDelete'">
          <template #icon> <DeleteOutlined /> </template> 批量删除
        </a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator v-if="$privilege('support:changeLog:query')" v-model="columns" :table-id="TABLE_ID_CONST.SUPPORT.CHANGE_LOG" :refresh="queryData" />
      </div>
    </a-row>
    <!---------- 表格操作行 end ----------->
    <!---------- 表格 begin ----------->
    <RecordTable
      v-bind="list.table"
      :loading="tableLoading"
      :query="queryForm"
      @query-change="onSearch"
      size="small"
      :data-source="tableData"
      :columns="columns"
      :row-key="$idRowKey"
      bordered
      :pagination="false"
    >
      <template #bodyCell="{ text, column }">
        <template v-if="column.dataIndex === 'type'">
          <a-tag color="success">
            <template #icon> <check-circle-outlined /> </template> {{ $enumPlugin.getDescByValue('CHANGE_LOG_TYPE_ENUM', text) }}
          </a-tag>
        </template>
      </template>
    </RecordTable>
    <!---------- 表格 end ----------->
    <div class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        v-if="$privilege('support:changeLog:query')"
        showSizeChanger
        showQuickJumper
        show-less-items
        :pageSizeOptions="PAGE_SIZE_OPTIONS"
        :defaultPageSize="queryForm.pageSize"
        v-model:current="queryForm.pageNum"
        v-model:pageSize="queryForm.pageSize"
        :total="total"
        @change="queryData"
        :show-total="(total: number) => `共${total}条`"
      />
    </div>
    <ChangeLogForm ref="formRef" :navigation="list.navigation" @reload-list="reloadSaved" />
  </a-card>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { watch, reactive, ref, onMounted, nextTick } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { Loading } from '/@/components/framework/loading';
  import { changeLogApi } from '/@/api/support/change-log-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';

  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { defaultTimeRanges } from '/@/lib/default-time-ranges';
  import ChangeLogForm from './form.vue'; // ---------------------------- 表格列 ----------------------------

  const columns = ref([
    { title: '版本', dataIndex: 'updateVersion', ellipsis: true },
    { title: '更新类型', dataIndex: 'type', ellipsis: true },
    { title: '发布人', dataIndex: 'publishAuthor', ellipsis: true },
    { title: '发布日期', dataIndex: 'publicDate', ellipsis: true },
    { title: '更新内容', dataIndex: 'content', ellipsis: true },
    { title: '跳转链接', dataIndex: 'link', ellipsis: true },
    { title: '创建时间', dataIndex: 'createTime', ellipsis: true },
    { title: '更新时间', dataIndex: 'updateTime', ellipsis: true },
  ]); // ---------------------------- 查询数据表单和方法 ----------------------------
  const queryFormState = {
    type: undefined, //更新类型:[1:特大版本功能更新;2:功能更新;3:bug修复]
    keyword: undefined, //关键字
    publicDate: [], //发布日期
    publicDateBegin: undefined as string | undefined, //发布日期 开始
    publicDateEnd: undefined as string | undefined, //发布日期 结束
    createTime: undefined, //创建时间
    link: undefined, //跳转链接
    pageNum: 1,
    pageSize: PAGE_SIZE,
  }; // 查询表单form
  const queryForm = reactive({ ...queryFormState }); // 表格加载loading
  const tableLoading = ref(false); // 表格数据
  const tableData = ref<{ id: string; updateVersion: string }[]>([]); // 总数
  const total = ref(0); // 重置查询条件
  function resetQuery() {
    let pageSize = queryForm.pageSize;
    Object.assign(queryForm, queryFormState, { pageSize: queryForm.pageSize, headerFilters: [], headerSort: undefined });
    queryForm.pageSize = pageSize;
    queryData();
  } // 搜索
  function onSearch() {
    queryForm.pageNum = 1;
    queryData();
  } // 查询数据
  let requestSeq = 0;
  async function queryData() {
    if (!useUserStore().hasPermission('support:changeLog:query')) return;
    const seq = ++requestSeq;
    tableLoading.value = true;
    try {
      let queryResult = await changeLogApi.queryPage(queryForm);
      if (seq !== requestSeq) return;
      if (!useUserStore().hasPermission('support:changeLog:query')) return;
      tableData.value = queryResult.data.list;
      total.value = queryResult.data.total;
    } catch (e) {
      if (seq === requestSeq) errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  }
  function onChangePublicDate(_dates: import("dayjs").Dayjs[] | string[] | null, dateStrings: string[]) {
    queryForm.publicDateBegin = dateStrings[0];
    queryForm.publicDateEnd = dateStrings[1];
  }
  onMounted(queryData); // ---------------------------- 查看 ----------------------------
  const formRef = ref();
  function showForm(data?: Record<string, unknown>) {
    return formRef.value.show(data);
  } // ---------------------------- 单个删除 ----------------------------
  //确认删除
  function onDelete(data: { id: string, updateVersion: string }) {
    Modal.confirm({
      title: '提示',
      content: '确定删除更新日志“' + data.updateVersion + '”？',
      okText: '删除',
      okType: 'danger',
      onOk() {
        return requestDelete(data);
      },
      cancelText: '取消',
      onCancel() {},
    });
  } //请求删除
  async function requestDelete(data: { id: string }) {
    if (!useUserStore().hasPermission('support:changeLog:delete')) return;
    Loading.show();
    try {
      await changeLogApi.delete(data.id);
      message.success('删除成功');
      queryData();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  } // ---------------------------- 批量删除 ----------------------------
  // 批量删除
  function confirmBatchDelete() {
    const ids = list.selected.map((row) => row.id);
    if (!ids.length || tableLoading.value) return;
    Modal.confirm({
      title: '提示',
      content: '确定批量删除 ' + ids.length + ' 条更新日志？',
      okText: '删除',
      okType: 'danger',
      onOk() {
        return requestBatchDelete(ids);
      },
      cancelText: '取消',
      onCancel() {},
    });
  } //请求批量删除
  async function requestBatchDelete(ids: string[]) {
    if (!useUserStore().hasPermission('support:changeLog:batchDelete')) return;
    try {
      Loading.show();
      await changeLogApi.batchDelete(ids);
      message.success('删除成功');
      queryData();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  }
  const list = useRecordList(() => tableData.value, {
    disabled: () => tableLoading.value,
    isOpen: () => !!formRef.value?.visible,
    beforeLeave: () => formRef.value?.requestClose() ?? true,
    open: (row) => {
      if (useUserStore().hasPermission('support:changeLog:query')) return showForm(row);
    },
  });
  // 保存可能使当前行离开筛选范围。仅调整定位，避免列表的空选中回调关掉已保存的详情。
  let savedRefresh = 0;
  async function reloadSaved(id?: string) {
    savedRefresh++;
    const ticket = requestSeq + 1;
    try {
      await list.refreshAfterSave(async () => {
        await queryData();
        const form = formRef.value;
        return ticket === requestSeq && !!form?.visible && form.recordId === id;
      }, id);
    } finally {
      await nextTick();
      savedRefresh--;
    }
  }
  watch(
    () => list.current,
    (row, previous) => {
      if (!savedRefresh && !row && previous && formRef.value?.editing) void (formRef.value?.requestClose() ?? true);
    }
  );
</script>
