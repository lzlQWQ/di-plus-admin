<!--  * 数据 字典  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-form v-privilege="'support:dict:query'" class="query-form">
    <a-row class="query-form-row">
      <a-form-item label="关键字" class="query-form-item">
        <a-input style="width: 300px" v-model:value="queryForm.keywords" placeholder="编码/名称/备注" />
      </a-form-item>
      <a-form-item label="禁用" class="query-form-item">
        <BooleanSelect v-model:value="queryForm.disabledFlag" style="width: 150px" />
      </a-form-item>
      <a-form-item class="query-form-item margin-left10">
        <a-button-group>
          <a-button type="primary" @click="onSearch">
            <template #icon> <SearchOutlined /> </template> 查询
          </a-button>
          <a-button @click="resetQuery">
            <template #icon> <ReloadOutlined /> </template> 重置
          </a-button>
        </a-button-group>
      </a-form-item>
    </a-row>
  </a-form>
  <a-card size="small" :bordered="false" :hoverable="true">
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'support:dict:query'" :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)"
          >详情</a-button
        >

        <a-button v-privilege="'support:dictData:query'" :disabled="!list.single || tableLoading" @click="list.single && showDictData(list.single)"
          >字典值</a-button
        >
        <a-button
          v-privilege="'support:dict:updateDisabled'"
          :disabled="typeof list.single?.disabledFlag !== 'boolean' || tableLoading"
          :loading="statusSaving"
          @click="confirmStatus"
          >{{ list.single?.disabledFlag ? '启用' : '停用' }}</a-button
        >
        <a-button @click="addOrUpdateDict()" v-privilege="'support:dict:add'" type="primary">
          <template #icon> <PlusOutlined /> </template> 新建
        </a-button>
        <a-button
          @click="confirmBatchDelete"
          v-privilege="'support:dict:delete'"
          type="primary"
          danger
          :disabled="tableLoading || !list.targets.length"
        >
          <template #icon> <DeleteOutlined /> </template> 批量删除
        </a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator
          v-if="$privilege('support:dict:query')"
          class="margin-bottom5"
          v-model="columns"
          :tableId="TABLE_ID_CONST.SUPPORT.DICT"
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
      :loading="tableLoading"
      :row-key="$idRowKey"
      :pagination="false"
      bordered
    >
      <template #bodyCell="{ record, column }">
        <template v-if="column.dataIndex === 'disabledFlag'">
          <a-tag :color="record.disabledFlag ? 'error' : 'processing'">{{ record.disabledFlag ? '停用' : '启用' }}</a-tag>
        </template>
      </template>
    </RecordTable>

    <div class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        v-if="$privilege('support:dict:query')"
        showSizeChanger
        showQuickJumper
        show-less-items
        :pageSizeOptions="PAGE_SIZE_OPTIONS"
        :defaultPageSize="queryForm.pageSize"
        v-model:current="queryForm.pageNum"
        v-model:pageSize="queryForm.pageSize"
        :total="total"
        @change="ajaxQuery"
        :show-total="(total) => `共${total}条`"
      />
    </div>
    <DictFormModal ref="dictFormModalRef" :navigation="list.navigation" @reloadList="ajaxQuery" />
    <!-- 值列表 -->
    <DictDataModal ref="dictDataModalRef" />
  </a-card>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import DictFormModal from './components/dict-form-modal.vue';
  import DictDataModal from './components/dict-data-modal.vue';
  import { watch, onMounted, reactive, ref } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { Loading } from '/@/components/framework/loading';
  import { dictApi } from '/@/api/support/dict-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';

  const columns = ref([
    { title: 'ID', width: 90, dataIndex: 'id' },
    { title: '编码', dataIndex: 'dictCode' },
    { title: '名称', dataIndex: 'dictName' },
    { title: '备注', dataIndex: 'remark' },
    { title: '状态', width: 90, dataIndex: 'disabledFlag' },
    { title: '更新时间', width: 160, dataIndex: 'updateTime' },
  ]); // ---------------- 查询数据 -----------------
  const queryFormState = { keywords: '', disabledFlag: null, pageNum: 1, pageSize: PAGE_SIZE };
  const queryForm = reactive({ ...queryFormState });
  const tableLoading = ref(false);

  const tableData = ref<Record<string, any>[]>([]);
  const total = ref(0);
  const dictFormModalRef = ref();
  const dictDataModalRef = ref(); // 显示操作记录弹窗
  async function showDictData(dict) {
    if (await dictFormModalRef.value.requestClose()) dictDataModalRef.value.showModal(dict.id, dict.dictCode);
  }

  function resetQuery() {
    Object.assign(queryForm, queryFormState, { pageSize: queryForm.pageSize, headerFilters: [], headerSort: undefined });
    ajaxQuery();
  }
  function onSearch() {
    queryForm.pageNum = 1;
    ajaxQuery();
  }
  let requestSeq = 0;
  async function ajaxQuery() {
    if (!useUserStore().hasPermission('support:dict:query')) return;
    const seq = ++requestSeq;
    try {
      tableLoading.value = true;
      let responseData = await dictApi.queryPage(queryForm);
      if (seq !== requestSeq) return;
      if (!useUserStore().hasPermission('support:dict:query')) return;
      const list = responseData.data.list;
      total.value = responseData.data.total;
      tableData.value = list;
    } catch (e) {
      if (seq === requestSeq) errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  } // ----------------------- 启用/禁用 ------------------------
  const statusSaving = ref(false);
  function confirmStatus() {
    const row = list.single;
    if (!row || typeof row.disabledFlag !== 'boolean' || statusSaving.value) return;
    const label = row.disabledFlag ? '启用' : '停用';
    Modal.confirm({
      title: '确认' + label + '“' + row.dictName + '”？',
      okText: label,
      cancelText: '取消',
      async onOk() {
        if (statusSaving.value || !tableData.value.includes(row) || !useUserStore().hasPermission('support:dict:updateDisabled')) return;
        statusSaving.value = true;
        try {
          await dictApi.updateStatus(row.id);
          message.success('操作成功');
          await ajaxQuery();
        } catch (error) {
          errorReporter.captureError(error);
        } finally {
          statusSaving.value = false;
        }
      },
    });
  }
  function confirmBatchDelete() {
    const ids = list.targets.map((row) => row.id);
    if (!ids.length || tableLoading.value) return;
    Modal.confirm({
      title: '提示',
      content: '确认删除所选的 ' + ids.length + ' 条记录？',
      okText: '删除',
      okType: 'danger',
      onOk() {
        return batchDelete(ids);
      },
      cancelText: '取消',
      onCancel() {},
    });
  }
  async function batchDelete(ids: string[]) {
    if (!useUserStore().hasPermission('support:dict:delete')) return;
    try {
      Loading.show();
      await dictApi.batchDelete(ids);
      message.success('删除成功');
      await ajaxQuery();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  } // ---------------- 添加/更新 -----------------
  function addOrUpdateDict(rowData?: Record<string, unknown>) {
    if (!dictDataModalRef.value?.visible) return dictFormModalRef.value.showModal(rowData);
  }
  onMounted(ajaxQuery);
  const list = useRecordList(() => tableData.value, {
    disabled: () => tableLoading.value || !!dictDataModalRef.value?.visible,
    isOpen: () => !!dictFormModalRef.value?.visible,
    beforeLeave: () => dictFormModalRef.value?.requestClose() ?? true,
    open: (row) => {
      if (useUserStore().hasPermission('support:dict:query')) return addOrUpdateDict(row);
    },
  });
  watch(
    () => list.current,
    (row, previous) => {
      if (!row && previous && dictFormModalRef.value?.editing) void (dictFormModalRef.value?.requestClose() ?? true);
    }
  );
</script>
