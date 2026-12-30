<template>
  <div class="dict-data-list">
    <a-form class="query-form" @submit="search">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value="keywords" allow-clear placeholder="名称 / 值 / 备注" />
        </a-form-item>
        <a-form-item label="状态" class="query-form-item">
          <BooleanSelect v-model:value="disabledFlag" true-label="停用" false-label="启用" placeholder="全部" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-button type="primary" html-type="submit" :disabled="busy"
            ><template #icon><SearchOutlined /></template>查询</a-button
          >
          <a-button @click="resetQuery" :disabled="busy"
            ><template #icon><ReloadOutlined /></template>重置</a-button
          >
        </a-form-item>
      </a-row>
    </a-form>
    <a-alert v-if="loadFailed" type="error" show-icon message="字典值加载失败，请刷新重试" />
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button
          v-privilege="'support:dictData:query'"
          :disabled="!list.single || busy || tableLoading"
          @click="list.single && list.open(list.single)"
          >详情</a-button
        >

        <a-button
          v-privilege="'support:dictData:updateDisabled'"
          :disabled="typeof list.single?.disabledFlag !== 'boolean' || busy || tableLoading"
          :loading="statusSaving"
          @click="confirmStatus"
          >{{ list.single?.disabledFlag ? '启用' : '停用' }}</a-button
        >
        <a-button @click="addOrUpdateData()" :disabled="busy || tableLoading" type="primary" v-privilege="'support:dictData:add'">
          <template #icon> <PlusOutlined /> </template> 新建字典值
        </a-button>
        <a-button
          @click="confirmBatchDelete"
          type="primary"
          danger
          :disabled="busy || tableLoading || !list.targets.length"
          v-privilege="'support:dictData:delete'"
        >
          <template #icon> <DeleteOutlined /> </template> 批量删除
        </a-button>
      </div>
      <div class="table-setting-block"><TableOperator v-model="columns" :table-id="TABLE_ID_CONST.SUPPORT.DICT_DATA" :refresh="queryData" /></div>
    </a-row>
    <RecordTable
      :key="resetKey"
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
          <span v-if="record.color" :style="{ color: String(token[record.color as keyof typeof token]) }">{{ record.dataLabel }}</span>
          <span v-else> {{ record.dataLabel }} </span>
        </template>
        <template v-if="column.dataIndex === 'disabledFlag'">
          <a-tag :color="record.disabledFlag ? 'error' : 'processing'">{{ record.disabledFlag ? '停用' : '启用' }}</a-tag>
        </template>
      </template>
    </RecordTable>

    <div class="query-table-page">
      <span class="record-count">共 {{ displayedRows.length }} 条，已选 {{ list.selected.length }} 条</span>
    </div>

    <DictDataFormModal ref="dictDataFormModalRef" :navigation="list.navigation" @reload-list="afterSave" />
  </div>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { useUserStore } from '/@/store/modules/system/user';
  import { watch, computed, onMounted, onBeforeUnmount, ref } from 'vue';
  import type { DictValue } from './use-dict-editor';
  import DictDataFormModal from './dict-data-form-modal.vue';
  import { dictApi } from '/@/api/support/dict-api';
  import { Loading } from '/@/components/framework/loading';
  import { message, Modal, theme } from 'ant-design-vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';

  import { DICT_DATA_STYLE_ENUM } from '/@/constants/support/dict-const';

  const props = defineProps<{ dictId: string; dictCode?: string; locked: boolean }>();
  type Row = DictValue & { color?: string };
  const { token } = theme.useToken();
  let requestSeq = 0;
  let active = true;
  onBeforeUnmount(() => {
    active = false;
    ++requestSeq;
  });
  onMounted(queryData);
  const columns = ref([
    { title: '名称', dataIndex: 'dataLabel', width: 148 },
    { title: '值', dataIndex: 'dataValue', width: 120 },
    { title: '状态', width: 88, dataIndex: 'disabledFlag' },
    { title: '排序', width: 88, dataIndex: 'sortOrder' },
    { title: '备注', width: 120, ellipsis: true, dataIndex: 'remark' },
    { title: '更新时间', width: 180, dataIndex: 'updateTime' },
  ]);
  const keywords = ref('');
  const disabledFlag = ref<boolean>();
  const resetKey = ref(0);
  const loadFailed = ref(false);
  const tableLoading = ref(false);
  const dictDataList = ref<Row[]>([]);
  const tableData = ref<Row[]>([]);
  const deleting = ref(false);
  const childBusy = computed(() => deleting.value || statusSaving.value || !!dictDataFormModalRef.value?.visible);
  const busy = computed(() => props.locked || childBusy.value);
  function search() {
    const term = keywords.value.trim().toLowerCase();
    tableData.value = dictDataList.value.filter(
      (item) =>
        (disabledFlag.value == null || item.disabledFlag === disabledFlag.value) &&
        (!term || [item.dataValue, item.dataLabel, item.remark].some((value) => value?.toLowerCase().includes(term)))
    );
  }
  watch([keywords, disabledFlag], search);
  function resetQuery() {
    keywords.value = '';
    disabledFlag.value = undefined;
    list.clear();
    resetKey.value++;
    search();
  }
  async function afterChange() {
    await Promise.all([queryData(), useDictStore().refreshData()]);
  }
  function applyRows(rows: DictValue[]) {
    dictDataList.value = rows.map((row) => ({
      ...row,
      color: Object.values(DICT_DATA_STYLE_ENUM).find((style) => style.value === row.dataStyle?.toLowerCase())?.color,
    }));
    search();
  }
  function afterSave(rows?: DictValue[]) {
    const user = useUserStore();
    if (!active || !user.hasPermission('support:dict:query') || !user.hasPermission('support:dictData:query')) return;
    // 使用表单按所属字典重新读取的同一批数据，废弃保存前仍在途的列表请求。
    ++requestSeq;
    tableLoading.value = false;
    loadFailed.value = !rows;
    applyRows(rows ?? []);
    void useDictStore().refreshData();
  }
  async function queryData() {
    if (!active || !useUserStore().hasPermission('support:dictData:query')) return;
    const seq = ++requestSeq;
    try {
      tableLoading.value = true;
      loadFailed.value = false;
      const response = await dictApi.queryItemList(props.dictId);
      if (seq !== requestSeq || !useUserStore().hasPermission('support:dictData:query')) return;
      applyRows(response.data ?? []);
    } catch (error) {
      if (seq !== requestSeq) return;
      loadFailed.value = true;
      dictDataList.value = [];
      search();
      errorReporter.captureError(error);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  }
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
        if (!active || busy.value || !tableData.value.includes(row) || !useUserStore().hasPermission('support:dictData:updateDisabled')) return;
        statusSaving.value = true;
        try {
          await dictApi.updateDataStatus(row.id);
          message.success('操作成功');
          await afterChange();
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
    if (!ids.length || busy.value || tableLoading.value) return;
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
    if (!active || busy.value || !useUserStore().hasPermission('support:dictData:delete')) return;
    deleting.value = true;
    try {
      Loading.show();
      await dictApi.batchDeleteData(ids);
      message.success('删除成功');
      await afterChange();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      deleting.value = false;
      Loading.hide();
    }
  } // ----------------------- 弹窗表单操作 ------------------------
  const dictDataFormModalRef = ref();
  function addOrUpdateData(rowData?: Record<string, unknown>) {
    return dictDataFormModalRef.value.showModal(rowData, props.dictId, props.dictCode);
  }
  defineExpose({ busy: childBusy });
  const displayedRows = ref<typeof tableData.value>([]);
  const list = useRecordList(() => displayedRows.value, {
    disabled: () => tableLoading.value || props.locked || statusSaving.value || deleting.value || !!dictDataFormModalRef.value?.submitting,
    isOpen: () => !!dictDataFormModalRef.value?.visible,
    beforeLeave: () => dictDataFormModalRef.value?.requestClose() ?? true,
    open: (row) => {
      if (useUserStore().hasPermission('support:dictData:query')) return addOrUpdateData(row);
    },
  });
  // 关键词或表头筛选可在保存后移除当前行。切换记录仍由 beforeLeave 保护。
</script>
