<!--  * 字典数据 弹窗  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel :open="visible" :title="'字典值 · ' + dictCode" @close="onClose" :dirty="false">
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
        <a-button v-privilege="'support:dictData:query'" :disabled="!list.current || tableLoading" @click="list.open()">详情</a-button>
        <a-button
          @click="list.single && addOrUpdateData(list.single)"
          :disabled="!list.single || tableLoading"
          v-privilege="'support:dictData:update'"
          >编辑</a-button
        >
        <a-button
          v-privilege="'support:dictData:updateDisabled'"
          :disabled="typeof list.single?.disabledFlag !== 'boolean' || tableLoading"
          :loading="statusSaving"
          @click="confirmStatus"
          >{{ list.single?.disabledFlag ? '启用' : '停用' }}</a-button
        >
        <a-button @click="addOrUpdateData()" type="primary" v-privilege="'support:dictData:add'">
          <template #icon> <PlusOutlined /> </template> 新建
        </a-button>
        <a-button
          @click="confirmBatchDelete"
          type="primary"
          danger
          :disabled="tableLoading || !list.targets.length"
          v-privilege="'support:dictData:delete'"
        >
          <template #icon> <DeleteOutlined /> </template> 批量删除
        </a-button>
      </div>
      <div class="table-setting-block"></div>
    </a-row>
    <RecordTable
      v-bind="list.table"
      @rows-change="displayedRows = $event"
      :loading="tableLoading"
      size="small"
      :data-source="tableData"
      :columns="columns"
      :row-key="$idRowKey"
      :pagination="false"
      bordered
    >
      <template #bodyCell="{ record, column }">
        <template v-if="column.dataIndex === 'dataLabel'">
          <span v-if="record.color" :style="{ color: token[record.color] }">{{ record.dataLabel }}</span> <span v-else> {{ record.dataLabel }} </span>
        </template>
        <template v-if="column.dataIndex === 'disabledFlag'">
          <a-tag :color="record.disabledFlag ? 'error' : 'processing'">{{ record.disabledFlag ? '停用' : '启用' }}</a-tag>
        </template>
      </template>
    </RecordTable>
    <RecordPreview :list="list" :columns="columns" title="字典值详情">
      <template #value="{ column, value }"
        ><template v-if="column.dataIndex === 'disabledFlag'">{{ value ? '停用' : '启用' }}</template>
        <span v-else style="white-space: pre-wrap; overflow-wrap: anywhere">{{ value ?? '—' }}</span>
      </template>
    </RecordPreview>
    <div class="query-table-page">
      <span class="record-count">共 {{ displayedRows.length }} 条，已选 {{ list.selected.length }} 条</span>
    </div>

    <DictDataFormModal ref="dictDataFormModalRef" @reloadList="queryData" />
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { reactive, ref } from 'vue';
  import DictDataFormModal from './dict-data-form-modal.vue';
  import { dictApi } from '/@/api/support/dict-api';
  import { Loading } from '/@/components/framework/loading';
  import { message, Modal, theme } from 'ant-design-vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';

  import _ from 'lodash';
  import { DICT_DATA_STYLE_ENUM } from '/@/constants/support/dict-const';

  const { useToken } = theme;
  const { token } = useToken(); // 是否展示抽屉
  let requestSeq = 0;
  const visible = ref(false);
  const dictId = ref(undefined);
  const dictCode = ref(undefined);
  function showModal(id, code) {
    if (visible.value) return;
    dictId.value = id;
    dictCode.value = code;
    visible.value = true;
    dictDataList.value = [];
    tableData.value = [];
    resetQuery();
  }
  function onClose() {
    requestSeq++;
    list.clear();
    list.locate(undefined);
    list.closePreview();
    tableData.value = [];
    tableLoading.value = false;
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
  ]); // ----------------------- 表格 查询 ------------------------
  const keywords = ref(undefined);
  const disabledFlag = ref(null);

  const tableLoading = ref(false);
  const dictDataList = ref<Record<string, any>[]>([]);
  const tableData = ref<Record<string, any>[]>([]);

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
    const seq = ++requestSeq;
    try {
      tableLoading.value = true;
      const id = dictId.value;
      const responseData = await dictApi.queryItemList(id);
      if (seq !== requestSeq || !visible.value) return;
      if (id !== dictId.value || !visible.value) return;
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
      if (seq === requestSeq) tableLoading.value = false;
    }
  } // ----------------------- 启用/禁用 ------------------------
  const statusSaving = ref(false);
  function confirmStatus() {
    const row = list.single;
    if (!row || typeof row.disabledFlag !== 'boolean' || statusSaving.value) return;
    const label = row.disabledFlag ? '启用' : '停用';
    Modal.confirm({
      title: '确认' + label + '“' + row.dataLabel + '”？',
      okText: label,
      cancelText: '取消',
      async onOk() {
        if (statusSaving.value || !tableData.value.includes(row) || !useUserStore().hasPermission('support:dictData:updateDisabled')) return;
        statusSaving.value = true;
        try {
          await dictApi.updateDataStatus(row.id);
          message.success('操作成功');
          await queryData();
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
    if (!useUserStore().hasPermission('support:dictData:delete')) return;
    try {
      Loading.show();
      await dictApi.batchDeleteData(ids);
      message.success('删除成功');
      await queryData();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  } // ----------------------- 弹窗表单操作 ------------------------
  const dictDataFormModalRef = ref();
  function addOrUpdateData(rowData?: Record<string, unknown>) {
    dictDataFormModalRef.value.showModal(rowData, dictId.value, dictCode.value);
  }
  defineExpose({ showModal });
  const displayedRows = ref<typeof tableData.value>([]);
  const list = useRecordList(() => displayedRows.value, { disabled: () => tableLoading.value });
</script>
