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
        <a-button @click="addOrUpdateDict" v-privilege="'support:dict:add'" type="primary">
          <template #icon> <PlusOutlined /> </template> 新建
        </a-button>
        <a-button @click="confirmBatchDelete" v-privilege="'support:dict:delete'" type="primary" danger :disabled="selectedRowKeyList.length === 0">
          <template #icon> <DeleteOutlined /> </template> 批量删除
        </a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator v-if="$privilege('support:dict:query')" class="margin-bottom5" v-model="columns" :tableId="TABLE_ID_CONST.SUPPORT.DICT" :refresh="ajaxQuery" />
      </div>
    </a-row>
    <a-table
      size="small"
      :dataSource="tableData"
      :columns="columns"
      :loading="tableLoading"
      :rowKey="$idRowKey"
      :pagination="false"
      bordered
      :row-selection="{ selectedRowKeys: selectedRowKeyList, onChange: onSelectChange }"
    >
      <template #bodyCell="{ record, column }">
        <template v-if="column.dataIndex === 'dictCode'">
          <a v-if="$privilege('support:dictData:query')" @click="showDictData(record)">{{ record.dictCode }}</a><span v-else>{{ record.dictCode }}</span>
        </template>
        <template v-if="column.dataIndex === 'disabledFlag'">
          <EnableSwitch v-if="$privilege('support:dict:updateDisabled')"
            :value="record.disabledFlag ? ENABLE_STATUS_ENUM.DISABLED.value : ENABLE_STATUS_ENUM.ENABLED.value"
            :loading="statusSavingIds.has(record.id)"
            :disabled="!$privilege('support:dict:updateDisabled')"
            :aria-label="`${record.dictName}启用状态`"
            @change="(status) => handleChangeDisabled(status, record)"
          />
          <a-tag v-else :color="record.disabledFlag ? 'error' : 'processing'">{{ record.disabledFlag ? '禁用' : '启用' }}</a-tag>
        </template>
        <template v-else-if="column.dataIndex === 'action'">
          <div class="table-operate">
            <a-button @click="addOrUpdateDict(record)" v-privilege="'support:dict:update'" type="link">编辑</a-button>
          </div>
        </template>
      </template>
    </a-table>
    <div class="query-table-page">
      <a-pagination v-if="$privilege('support:dict:query')"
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
    <DictFormModal ref="dictFormModalRef" @reloadList="ajaxQuery" />
    <!-- 值列表 -->
    <DictDataModal ref="dictDataModalRef" />
  </a-card>
</template>
<script setup lang="ts">
  import { useUserStore } from '/@/store/modules/system/user';
  import DictFormModal from './components/dict-form-modal.vue';
  import DictDataModal from './components/dict-data-modal.vue';
  import { onMounted, reactive, ref } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { Loading } from '/@/components/framework/loading';
  import { dictApi } from '/@/api/support/dict-api';
  import { ENABLE_STATUS_ENUM, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
  import { toIdList } from '/@/types/id';
  const columns = ref([
    { title: 'ID', width: 90, dataIndex: 'id' },
    { title: '编码', dataIndex: 'dictCode' },
    { title: '名称', dataIndex: 'dictName' },
    { title: '备注', dataIndex: 'remark' },
    { title: '状态', width: 90, dataIndex: 'disabledFlag' },
    { title: '更新时间', width: 160, dataIndex: 'updateTime' },
    { title: '操作', dataIndex: 'action', fixed: 'right', width: 50 },
  ]); // ---------------- 查询数据 -----------------
const queryFormState = { keywords: '', disabledFlag: null, pageNum: 1, pageSize: 10 };
  const queryForm = reactive({ ...queryFormState });
const tableLoading = ref(false);
const selectedRowKeyList = ref([]);
const tableData = ref([]);
const total = ref(0);
const dictFormModalRef = ref();
const dictDataModalRef = ref(); // 显示操作记录弹窗
  function showDictData(dict) {
    dictDataModalRef.value.showModal(dict.id, dict.dictCode);
  }
function onSelectChange(selectedRowKeys) {
    selectedRowKeyList.value = toIdList(selectedRowKeys);
  }
function resetQuery() {
    Object.assign(queryForm, queryFormState);
    ajaxQuery();
  }
function onSearch() {
    queryForm.pageNum = 1;
    ajaxQuery();
  }
async function ajaxQuery() {
    if (!useUserStore().hasPermission('support:dict:query')) return;
    try {
      tableLoading.value = true;
      let responseData = await dictApi.queryPage(queryForm);
const list = responseData.data.list;
      total.value = responseData.data.total;
      tableData.value = list;
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      tableLoading.value = false;
    }
  } // ----------------------- 启用/禁用 ------------------------
  const statusSavingIds = reactive(new Set<string>());
  async function handleChangeDisabled(status: number, dict) {
    if (!useUserStore().hasPermission('support:dict:updateDisabled')) return;
    if (statusSavingIds.has(dict.id)) return;
    statusSavingIds.add(dict.id);
    Loading.show();
    try {
      await dictApi.updateStatus(dict.id);
      dict.disabledFlag = status === ENABLE_STATUS_ENUM.DISABLED.value;
      message.success('操作成功');
      onSearch();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      statusSavingIds.delete(dict.id);
      Loading.hide();
    }
  } // ---------------- 批量 删除 -----------------
function confirmBatchDelete() {
    Modal.confirm({
      title: '提示',
      content: '确定要删除选中的字典吗?',
      okText: '删除',
      okType: 'danger',
      onOk() {
        batchDelete();
      },
      cancelText: '取消',
      onCancel() {},
    });
  }
async function batchDelete() {
    if (!useUserStore().hasPermission('support:dict:delete')) return;
    try {
      Loading.show();
      await dictApi.batchDelete(selectedRowKeyList.value);
      message.success('删除成功');
      await ajaxQuery();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  } // ---------------- 添加/更新 -----------------
function addOrUpdateDict(rowData) {
    dictFormModalRef.value.showModal(rowData);
  }
onMounted(ajaxQuery);
</script>
