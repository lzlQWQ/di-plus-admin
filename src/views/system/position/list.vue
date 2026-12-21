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
        <a-button @click="resetQuery" class="margin-left10">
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
        <a-button
          v-privilege="'system:position:delete'"
          @click="confirmBatchDelete"
          type="primary"
          danger
          :disabled="selectedRowKeyList.length === 0"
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
    <a-table
      size="small"
      :data-source="tableData"
      :columns="columns"
      row-key="id"
      bordered
      :loading="tableLoading"
      :pagination="false"
      :row-selection="
        useUserStore().hasPermission('system:position:delete') ? { selectedRowKeys: selectedRowKeyList, onChange: onSelectChange } : undefined
      "
    >
      <template #bodyCell="{ record, column }">
        <template v-if="column.dataIndex === 'action'">
          <div class="table-operate">
            <a-button v-privilege="'system:position:update'" @click="showForm(record)" type="link">编辑</a-button>
            <a-button v-privilege="'system:position:delete'" @click="onDelete(record)" danger type="link">删除</a-button>
          </div>
        </template>
      </template>
    </a-table>
    <!---------- 表格 end ----------->
    <div class="query-table-page">
      <a-pagination
        showSizeChanger
        showQuickJumper
        show-less-items
        :pageSizeOptions="PAGE_SIZE_OPTIONS"
        :defaultPageSize="queryForm.pageSize"
        v-model:current="queryForm.pageNum"
        v-model:pageSize="queryForm.pageSize"
        :total="total"
        @change="queryData"
        :show-total="showTableTotal"
      />
    </div>
    <PositionForm ref="formRef" @reload-list="queryData" />
  </a-card>
</template>
<script setup lang="ts">
  import { reactive, ref, onMounted } from 'vue';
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
    { title: '操作', dataIndex: 'action', fixed: 'right', width: 150 },
  ]); // ---------------------------- 查询数据表单和方法 ----------------------------
  const queryFormState: PositionQuery = {
    keywords: undefined, //关键字查询
    pageNum: 1,
    pageSize: PAGE_SIZE,
  }; // 查询表单form
  const queryForm = reactive({ ...queryFormState }); // 表格加载loading
  const tableLoading = ref(false); // 表格数据
  const tableData = ref<PositionVO[]>([]); // 总数
  const total = ref(0); // 重置查询条件
  function resetQuery() {
    let pageSize = queryForm.pageSize;
    Object.assign(queryForm, queryFormState);
    queryForm.pageSize = pageSize;
    queryData();
  } // 查询数据
  function onSearch() {
    queryForm.pageNum = 1;
    queryData();
  }
  async function queryData() {
    if (!useUserStore().hasPermission('system:position:query')) return;
    tableLoading.value = true;
    try {
      let queryResult = await positionApi.queryPage(queryForm);
      tableData.value = queryResult.data.list;
      total.value = queryResult.data.total;
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      tableLoading.value = false;
    }
  }
  onMounted(queryData); // ---------------------------- 添加/修改 ----------------------------
  const formRef = ref();
  function showForm(data?: PositionVO) {
    if (!useUserStore().hasPermission(data?.id ? 'system:position:update' : 'system:position:add')) return;
    formRef.value.show(data);
  } // ---------------------------- 单个删除 ----------------------------
  //确认删除
  function onDelete(data: PositionVO) {
    if (!useUserStore().hasPermission('system:position:delete')) return;
    Modal.confirm({
      title: '提示',
      content: '确定删除这条职务吗？',
      okText: '删除',
      okType: 'danger',
      onOk() {
        requestDelete(data);
      },
      cancelText: '取消',
      onCancel() {},
    });
  } //请求删除
  async function requestDelete(data: PositionVO) {
    if (!useUserStore().hasPermission('system:position:delete')) return;
    Loading.show();
    try {
      await positionApi.delete(data.id);
      message.success('删除成功');
      queryData();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  } // ---------------------------- 批量删除 ----------------------------
  // 选择表格行
  const selectedRowKeyList = ref<Id[]>([]);
  function onSelectChange(selectedRowKeys: Id[]) {
    selectedRowKeyList.value = selectedRowKeys;
  } // 批量删除
  function confirmBatchDelete() {
    if (!useUserStore().hasPermission('system:position:delete')) return;
    if (selectedRowKeyList.value.length === 0) {
      message.success('请选择要删除的数据');
      return;
    }
    Modal.confirm({
      title: '提示',
      content: '确定要批量删除这些数据吗?',
      okText: '删除',
      okType: 'danger',
      onOk() {
        requestBatchDelete();
      },
      cancelText: '取消',
      onCancel() {},
    });
  } //请求批量删除
  async function requestBatchDelete() {
    if (!useUserStore().hasPermission('system:position:delete')) return;
    try {
      Loading.show();
      await positionApi.batchDelete(selectedRowKeyList.value);
      message.success('删除成功');
      queryData();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  }
</script>
