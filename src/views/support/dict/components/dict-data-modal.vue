<!--  * 字典数据 弹窗  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-drawer :width="1000" :open="visible" :body-style="{ paddingBottom: '80px' }" title="字典值" @close="onClose">
    <a-form v-privilege="'support:dictData:query'" class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input style="width: 300px" v-model:value="keywords" @change="search" placeholder="关键字" />
        </a-form-item>
        <a-form-item label="禁用" class="query-form-item">
          <BooleanSelect v-model:value="disabledFlag" @change="search" style="width: 150px" />
        </a-form-item>
        <a-form-item class="query-form-item margin-left10">
          <a-button type="primary" @click="queryData">
            <template #icon> <SearchOutlined /> </template> 查询
          </a-button>
          <a-button @click="resetQuery" class="margin-left10">
            <template #icon> <ReloadOutlined /> </template> 重置
          </a-button>
        </a-form-item>
      </a-row>
    </a-form>
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button @click="addOrUpdateData" type="primary" v-privilege="'support:dictData:add'">
          <template #icon> <PlusOutlined /> </template> 新建
        </a-button>
        <a-button
          @click="confirmBatchDelete"
          type="primary"
          danger
          :disabled="selectedRowKeyList.length === 0"
          v-privilege="'support:dictData:delete'"
        >
          <template #icon> <DeleteOutlined /> </template> 批量删除
        </a-button>
      </div>
      <div class="table-setting-block"></div>
    </a-row>
    <a-table
      size="small"
      :dataSource="tableData"
      :columns="columns"
      :rowKey="$idRowKey"
      :pagination="false"
      :row-selection="{ selectedRowKeys: selectedRowKeyList, onChange: onSelectChange }"
      bordered
    >
      <template #bodyCell="{ record, column }">
        <template v-if="column.dataIndex === 'dataLabel'">
          <span v-if="record.color" :style="{ color: token[record.color] }">{{ record.dataLabel }}</span> <span v-else> {{ record.dataLabel }} </span>
        </template>
        <template v-if="column.dataIndex === 'disabledFlag'">
          <EnableSwitch v-if="$privilege('support:dictData:updateDisabled')"
            :value="record.disabledFlag ? ENABLE_STATUS_ENUM.DISABLED.value : ENABLE_STATUS_ENUM.ENABLED.value"
            :loading="statusSavingIds.has(record.id)"
            :disabled="!$privilege('support:dictData:updateDisabled')"
            :aria-label="`${record.dataLabel}启用状态`"
            @change="(status) => handleChangeDisabled(status, record)"
          />
          <a-tag v-else :color="record.disabledFlag ? 'error' : 'processing'">{{ record.disabledFlag ? '禁用' : '启用' }}</a-tag>
        </template>
        <template v-if="column.dataIndex === 'action'">
          <a-button @click="addOrUpdateData(record)" type="link" v-privilege="'support:dictData:update'">编辑</a-button>
        </template>
      </template>
    </a-table>
    <div class="query-table-page">共计 {{ tableData.length }} 条</div>
    <DictDataFormModal ref="dictDataFormModalRef" @reloadList="queryData" />
  </a-drawer>
</template>
<script setup lang="ts">
  import { useUserStore } from '/@/store/modules/system/user';
  import { reactive, ref } from 'vue';
  import DictDataFormModal from './dict-data-form-modal.vue';
  import { dictApi } from '/@/api/support/dict-api';
  import { Loading } from '/@/components/framework/loading';
  import { message, Modal, theme } from 'ant-design-vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
  import { ENABLE_STATUS_ENUM } from '/@/constants/common-const';
  import _ from 'lodash';
  import { DICT_DATA_STYLE_ENUM } from '/@/constants/support/dict-const';
  import { toId, toIdList } from '/@/types/id';
  const { useToken } = theme;
  const { token } = useToken(); // 是否展示抽屉
  const visible = ref(false);
const dictId = ref(undefined);
const dictCode = ref(undefined);
function showModal(id, code) {
    dictId.value = toId(id);
    dictCode.value = code;
    visible.value = true;
    queryData();
  }
function onClose() {
    visible.value = false;
    dictId.value = undefined;
    dictCode.value = undefined;
  }
const columns = reactive([
    { title: '值', dataIndex: 'dataValue' },
    { title: '名称', dataIndex: 'dataLabel' },
    { title: '状态', width: 90, dataIndex: 'disabledFlag' },
    { title: '排序', width: 50, dataIndex: 'sortOrder' },
    { title: '备注', width: 200, ellipsis: true, dataIndex: 'remark' },
    { title: '更新时间', width: 150, dataIndex: 'updateTime' },
    { title: '操作', width: 70, dataIndex: 'action' },
  ]); // ----------------------- 表格 查询 ------------------------
const keywords = ref(undefined);
const disabledFlag = ref(null);
const selectedRowKeyList = ref([]);
const tableLoading = ref(false);
const dictDataList = ref([]);
const tableData = ref([]);
function onSelectChange(selectedRowKeys) {
    selectedRowKeyList.value = toIdList(selectedRowKeys);
  }
function search() {
    tableData.value = dictDataList.value.filter((item) => {
      let keywordsFilterFlag = true;
      if (keywords.value) {
        keywordsFilterFlag =
          (item.dataValue && _.includes(item.dataValue.toLowerCase(), keywords.value.toLowerCase())) ||
          (item.dataLabel && _.includes(item.dataLabel.toLowerCase(), keywords.value.toLowerCase())) ||
          (item.remark && _.includes(item.remark.toLowerCase(), keywords.value.toLowerCase()));
      }
let disabledFilterFlag = _.isNull(disabledFlag.value) ? true : item.disabledFlag === disabledFlag.value;
      return disabledFilterFlag && keywordsFilterFlag;
    });
  }
function resetQuery() {
    keywords.value = null;
    disabledFlag.value = null;
    queryData();
  }
async function queryData() {
    if (!useUserStore().hasPermission('support:dictData:query')) return;
    try {
      tableLoading.value = true;
      let responseData = await dictApi.queryItemList(dictId.value);
      responseData.data.map((e) => {
        if (e.dataStyle) {
          e.color = DICT_DATA_STYLE_ENUM[e.dataStyle.toUpperCase()].color;
        }
      });
      dictDataList.value = responseData.data;
      search();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      tableLoading.value = false;
    }
  } // ----------------------- 启用/禁用 ------------------------
  const statusSavingIds = reactive(new Set<string>());
  async function handleChangeDisabled(status: number, dictData) {
    if (!useUserStore().hasPermission('support:dictData:updateDisabled')) return;
    if (statusSavingIds.has(dictData.id)) return;
    statusSavingIds.add(dictData.id);
    Loading.show();
    try {
      await dictApi.updateDataStatus(dictData.id);
      dictData.disabledFlag = status === ENABLE_STATUS_ENUM.DISABLED.value;
      message.success('操作成功');
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      statusSavingIds.delete(dictData.id);
      Loading.hide();
    }
  } // ----------------------- 批量 删除 ------------------------
function confirmBatchDelete() {
    Modal.confirm({
      title: '提示',
      content: '确定要删除选中值吗?',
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
    if (!useUserStore().hasPermission('support:dictData:delete')) return;
    try {
      Loading.show();
      await dictApi.batchDeleteData(selectedRowKeyList.value);
      message.success('删除成功');
      await queryData();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  } // ----------------------- 弹窗表单操作 ------------------------
const dictDataFormModalRef = ref();
function addOrUpdateData(rowData) {
    dictDataFormModalRef.value.showModal(rowData, dictId.value, dictCode.value);
  }
defineExpose({ showModal });
</script>
