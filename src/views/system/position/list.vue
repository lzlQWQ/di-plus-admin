<!--  * 职务表  *  * @author lzl  * @date 2026-08-19-->
<template>
  <!---------- 查询表单form begin ----------->
  <a-form v-if="useUserStore().hasPermission('system:position:query')" class="query-form">
    <a-row class="query-form-row">
      <a-form-item label="关键字查询" class="query-form-item">
        <a-input style="width: 200px" v-model:value="queryForm.keywords" placeholder="关键字查询" />
      </a-form-item>
      <a-form-item class="query-form-item">
        <a-button type="primary" @click="onSearch">
          <template #icon> <SearchOutlined /> </template> 查询
        </a-button>
        <a-button @click="resetQuery">
          <template #icon> <ReloadOutlined /> </template> 重置
        </a-button>
      </a-form-item>
    </a-row>
  </a-form>
  <!---------- 查询表单form end ----------->
  <a-card size="small" :bordered="false" :hoverable="true">
    <!---------- 表格操作行 begin ----------->
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'system:position:add'" @click="showForm()" type="primary">
          <template #icon> <PlusOutlined /> </template> 新建
        </a-button>
        <a-button :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)">详情</a-button>
        <a-button v-privilege="'system:position:delete'" danger :disabled="!list.single || tableLoading" @click="list.single && onDelete(list.single)"
          >删除</a-button
        >
        <a-button
          v-privilege="'system:position:delete'"
          @click="confirmBatchDelete"
          type="primary"
          danger
          :disabled="!list.selected.length || tableLoading"
        >
          <template #icon> <DeleteOutlined /> </template> 批量删除
        </a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator
          v-model="columns"
          :table-id="TABLE_ID_CONST.SYSTEM.POSITION"
          :refresh="queryData"
          v-if="useUserStore().hasPermission('system:position:query')"
        />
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
      row-key="id"
      bordered
      :loading="tableLoading"
      :pagination="false"
    >
    </RecordTable>
    <!---------- 表格 end ----------->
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
        @change="queryData()"
        :show-total="showTableTotal"
      />
    </div>
    <PositionForm ref="formRef" :navigation="list.navigation" @reload-list="list.refreshAfterSave(() => queryData(true))" />
  </a-card>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { reactive, ref, onMounted } from 'vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { message, Modal } from 'ant-design-vue';
  import { Loading } from '/@/components/framework/loading';
  import { positionApi } from '/@/api/system/position-api';
  import type { PositionQuery, PositionVO } from '/@/api/system/position-model';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import PositionForm from '/@/views/system/position/form.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const'; // ---------------------------- 表格列 ----------------------------
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  const columns = ref([
    { title: '职务名称', dataIndex: 'positionName', ellipsis: true },
    { title: '职级', dataIndex: 'positionLevel', ellipsis: true },
    { title: '排序', dataIndex: 'sort', ellipsis: true },
    { title: '备注', dataIndex: 'remark', ellipsis: true },
    { title: '创建时间', dataIndex: 'createTime', ellipsis: true },
  ]); // ---------------------------- 查询数据表单和方法 ----------------------------
  const queryFormState: PositionQuery = {
    keywords: undefined, //关键字查询
    pageNum: 1,
    pageSize: PAGE_SIZE,
  }; // 查询表单form
  const queryForm = reactive({ ...queryFormState }); // 表格加载loading
  const tableLoading = ref(false); // 表格数据
  const tableData = ref<PositionVO[]>([]);
  const list = useRecordList(() => tableData.value, {
    disabled: () => tableLoading.value,
    isOpen: () => !!formRef.value?.visible,
    open: showForm,
    beforeLeave: () => (formRef.value?.visible ? formRef.value.requestClose() : true),
  }); // 总数
  const total = ref(0); // 重置查询条件
  function resetQuery() {
    let pageSize = queryForm.pageSize;
    Object.assign(queryForm, { headerFilters: undefined, headerSort: undefined }, queryFormState);
    queryForm.pageSize = pageSize;
    queryData();
  } // 查询数据
  function onSearch() {
    queryForm.pageNum = 1;
    queryData();
  }
  let requestSeq = 0;
  async function queryData(afterSave = false) {
    const seq = ++requestSeq;
    if (!useUserStore().hasPermission('system:position:query')) return;
    const session = captureSession(useUserStore().getToken);
    tableLoading.value = true;
    if (!afterSave) list.clear();
    try {
      let queryResult = await positionApi.queryPage(queryForm);
      if (seq !== requestSeq || !isCurrentSession(session, useUserStore().getToken)) return;
      tableData.value = queryResult.data.list;
      total.value = queryResult.data.total;
    } catch (e) {
      if (seq !== requestSeq || !isCurrentSession(session, useUserStore().getToken)) return;
      tableData.value = [];
      total.value = 0;
      errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  }
  onMounted(queryData); // ---------------------------- 添加/修改 ----------------------------
  const formRef = ref();
  function showForm(data?: PositionVO) {
    if (!useUserStore().hasPermission(data?.id ? 'system:position:query' : 'system:position:add')) return;
    formRef.value.show(data);
  } // ---------------------------- 单个删除 ----------------------------
  //确认删除
  function onDelete(data: PositionVO) {
    if (!useUserStore().hasPermission('system:position:delete')) return;
    const session = captureSession(useUserStore().getToken);
    Modal.confirm({
      title: '提示',
      content: '确定删除职务「' + data.positionName + '」吗？',
      okText: '删除',
      okType: 'danger',
      onOk() {
        if (tableLoading.value || list.single !== data || !isCurrentSession(session, useUserStore().getToken)) return;
        return requestDelete(data, session);
      },
      cancelText: '取消',
      onCancel() {},
    });
  } //请求删除
  async function requestDelete(data: PositionVO, session: ReturnType<typeof captureSession>) {
    if (!useUserStore().hasPermission('system:position:delete')) return;
    Loading.show();
    try {
      await positionApi.delete(data.id);
      if (!isCurrentSession(session, useUserStore().getToken)) return;
      message.success('删除成功');
      queryData();
    } catch (e) {
      if (isCurrentSession(session, useUserStore().getToken)) errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  } // ---------------------------- 批量删除 ----------------------------
  function confirmBatchDelete() {
    if (!useUserStore().hasPermission('system:position:delete')) return;
    const session = captureSession(useUserStore().getToken);
    const selected = list.selected;
    const ids = selected.map((row) => row.id);
    if (ids.length === 0) {
      message.warning('请选择要删除的数据');
      return;
    }
    Modal.confirm({
      title: '提示',
      content: '确定批量删除勾选的 ' + ids.length + ' 条职务吗？',
      okText: '删除',
      okType: 'danger',
      onOk() {
        if (tableLoading.value || list.selected !== selected || !isCurrentSession(session, useUserStore().getToken)) return;
        return requestBatchDelete(ids, session);
      },
      cancelText: '取消',
      onCancel() {},
    });
  } //请求批量删除
  async function requestBatchDelete(ids: Id[], session: ReturnType<typeof captureSession>) {
    if (!useUserStore().hasPermission('system:position:delete')) return;
    try {
      Loading.show();
      await positionApi.batchDelete(ids);
      if (!isCurrentSession(session, useUserStore().getToken)) return;
      message.success('删除成功');
      queryData();
    } catch (e) {
      if (isCurrentSession(session, useUserStore().getToken)) errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  }
</script>
