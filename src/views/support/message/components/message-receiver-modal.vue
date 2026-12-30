<!--
  * 消息接收人选择弹窗
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <RecordPanel
    ref="panel"
    :draft="{ receiverUserIdList: selectedRowKeyList }"
    :save-changes="userStore.hasPermission('system:user:query') ? onSubmit : undefined"
    :change-labels="{ receiverUserIdList: '接收人' }"
    v-model:open="visible"
    title="推送人"
    @cancel="onClose"
    ok-text="确定"
    cancel-text="取消"
    @ok="onSubmit"
    :show-ok="true"
  >
    <a-form class="query-form" @submit="searchQuery">
      <a-row class="query-form-row">
        <a-form-item label="关键词搜索" class="query-form-item">
          <a-input v-model:value="queryParam.searchWord" :style="{ width: '250px' }" placeholder="请输入姓名" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-button type="primary" html-type="submit">
            <template #icon>
              <SearchOutlined />
            </template>
            查询
          </a-button>
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-button @click="searchReset">
            <template #icon>
              <ReloadOutlined />
            </template>
            重置
          </a-button>
        </a-form-item>
      </a-row>
    </a-form>
    <a-row class="table-btn-block"
      ><div class="table-operate-block">
        <a-button v-privilege="'system:user:query'" :disabled="!detailTarget || tableLoading" @click="detailTarget && list.open(detailTarget)">详情</a-button>
        <span v-if="!tableLoading && outsideCount" role="status">
          已选接收人中有 {{ outsideCount }} 人不在当前页。可双击本页人员查看详情。
        </span>
      </div></a-row
    >
    <div data-change-field="receiverUserIdList">
      <RecordTable
        :custom-row="list.customRow"
        :query="queryParam"
        @query-change="searchQuery"
        :row-key="idRowKey"
        :loading="tableLoading"
        :columns="columns"
        :data-source="tableData"
        size="small"
        bordered
        :pagination="false"
        :row-selection="{
          selectedRowKeys: selectedRowKeyList,
          getCheckboxProps: () => ({ disabled: tableLoading || !userStore.hasPermission('system:user:query') }),
          onChange: onSelectChange,
          preserveSelectedRowKeys: true,
        }"
      />
    </div>
    <RecordPreview :list="list" :columns="columns" title="收件人详情" />
    <div class="query-table-page">
      <span class="record-count">已选 {{ selectedRowKeyList.length }} 条</span>
      <a-pagination
        show-size-changer
        show-quick-jumper
        show-less-items
        :page-size-options="PAGE_SIZE_OPTIONS"
        :default-page-size="queryParam.pageSize"
        v-model:current="queryParam.pageNum"
        v-model:page-size="queryParam.pageSize"
        :total="total"
        @change="queryList"
        :show-total="(totalCount: number) => `共${totalCount}条`"
      />
    </div>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { computed, reactive, ref, watch } from 'vue';
  import { userApi } from '/@/api/system/user-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { idRowKey, toIdList, type Id, type IdListInput } from '/@/types/id';

  interface ReceiverRow {
    id: Id;
    realName?: string;
    phone?: string;
  }

  interface ReceiverColumn {
    title: string;
    dataIndex: string;
    align: 'center';
    fieldCode?: string;
  }

  const SYSTEM_USER_RESOURCE = 'systemUser';
  const BASE_COLUMNS: ReceiverColumn[] = [
    { title: '姓名', dataIndex: 'realName', align: 'center', fieldCode: 'realName' },
    { title: '手机号', dataIndex: 'phone', align: 'center', fieldCode: 'phone' },
  ];

  const userStore = useUserStore();
  const emit = defineEmits<{
    reloadList: [idList: Id[], nameList: string[]];
  }>();

  function canViewField(fieldCode: string): boolean {
    return Boolean(userStore.permissionsReady) && userStore.canViewField(SYSTEM_USER_RESOURCE, fieldCode);
  }

  function hasAnyReceiverLabelPermission(): boolean {
    return canViewField('realName') || canViewField('phone');
  }

  function formatReceiverLabel(row: ReceiverRow): string {
    if (canViewField('realName') && row.realName) return row.realName;
    if (canViewField('phone') && row.phone) return row.phone;
    return '—';
  }

  const columns = computed(() => {
    const visibleColumns = BASE_COLUMNS.filter((column) => !column.fieldCode || canViewField(column.fieldCode)).map(
      ({ fieldCode: _fieldCode, ...column }) => ({ ...column })
    );
    return visibleColumns.length > 0 ? visibleColumns : [{ title: '员工', dataIndex: 'hiddenPerson', customRender: () => '—' }];
  });

  const queryParamState = {
    searchWord: undefined as string | undefined,
    keyword: undefined as string | undefined,
    pageNum: 1,
    pageSize: PAGE_SIZE,
  };

  const queryParam = reactive({ ...queryParamState });
  const tableData = ref<ReceiverRow[]>([]);
  const tableLoading = ref(false);
  const total = ref(0);
  const visible = ref(false);
  const selectedRowKeyList = ref<Id[]>([]);
  const selectedLabelMap = new Map<Id, string>();
  let querySeq = 0;

  watch(
    () => `${userStore.getToken}|${userStore.hasPermission('system:user:query')}|${columns.value.map((col) => col.dataIndex).join(',')}`,
    () => {
      selectedLabelMap.clear();
      selectedRowKeyList.value = [];
      onClose();
      Object.assign(queryParam, { headerFilters: [], headerSort: undefined });
    }
  );

  function searchQuery() {
    queryParam.keyword = queryParam.searchWord;
    queryParam.pageNum = 1;
    void queryList();
  }

  function searchReset() {
    const pageSize = queryParam.pageSize;
    Object.assign(queryParam, queryParamState, { pageSize, headerFilters: [], headerSort: undefined });
    void queryList();
  }

  function showModal(receiverIdList: IdListInput = [], receiverNameList: string[] = []) {
    if (!userStore.hasPermission('system:user:query')) return;
    const ids = toIdList(receiverIdList);
    selectedRowKeyList.value = ids;
    selectedLabelMap.clear();
    const allowNames = hasAnyReceiverLabelPermission();
    ids.forEach((id, index) => {
      const provided = allowNames ? receiverNameList[index] : undefined;
      selectedLabelMap.set(id, provided && provided !== id ? provided : '—');
    });
    visible.value = true;
    searchReset();
  }

  async function queryList() {
    if (!visible.value || !userStore.hasPermission('system:user:query')) return;
    list.closePreview();
    list.locate(undefined);
    const seq = ++querySeq;
    const snapshot = captureSession(userStore.getToken);
    try {
      tableLoading.value = true;
      const res = await userApi.queryPage(queryParam);
      if (seq !== querySeq || !isCurrentSession(snapshot, userStore.getToken) || !userStore.hasPermission('system:user:query')) return;
      const rows: ReceiverRow[] = res.data?.list || [];
      total.value = res.data?.total || 0;
      tableData.value = rows;
      const selectedSet = new Set(selectedRowKeyList.value);
      rows.forEach((row) => {
        if (selectedSet.has(row.id)) {
          selectedLabelMap.set(row.id, formatReceiverLabel(row));
        }
      });
    } catch (e) {
      if (seq !== querySeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      tableData.value = [];
      total.value = 0;
      errorReporter.captureError(e);
    } finally {
      if (seq === querySeq) {
        tableLoading.value = false;
      }
    }
  }

  function onSelectChange(keyArray: (string | number)[], selectedRows: ReceiverRow[]) {
    if (!visible.value || tableLoading.value || !userStore.hasPermission('system:user:query')) return;
    const nextIds = toIdList(keyArray);
    selectedRows.filter(Boolean).forEach((row) => {
      selectedLabelMap.set(row.id, formatReceiverLabel(row));
    });
    nextIds.forEach((id) => {
      if (!selectedLabelMap.has(id)) {
        const matched = tableData.value.find((row) => row.id === id);
        selectedLabelMap.set(id, matched ? formatReceiverLabel(matched) : '—');
      }
    });
    selectedRowKeyList.value = nextIds;
  }

  function onClose() {
    querySeq += 1;
    list.closePreview();
    list.locate(undefined);
    tableData.value = [];
    tableLoading.value = false;
    visible.value = false;
  }

  function onSubmit() {
    if (!visible.value || !userStore.hasPermission('system:user:query')) return;
    const ids = [...selectedRowKeyList.value];
    const allowNames = hasAnyReceiverLabelPermission();
    const labels = ids.map((id) => (allowNames ? selectedLabelMap.get(id) || '—' : '—'));
    onClose();
    emit('reloadList', ids, labels);
  }

  const panel = ref<InstanceType<typeof RecordPanel>>();
  defineExpose({
    visible,
    requestClose: () => panel.value?.requestClose(),
    showModal,
    onClose,
  });
  const list = useRecordList(() => tableData.value, {
    disabled: () => !visible.value || tableLoading.value || !userStore.hasPermission('system:user:query'),
  });
  // 接收人跨页保留。只勾选了页外人员时，不能退回本页的定位行。
  const detailTarget = computed(() => {
    const ids = selectedRowKeyList.value;
    if (!ids.length) return list.current;
    return ids.length === 1 ? tableData.value.find((row) => row.id === ids[0]) : undefined;
  });
  const outsideCount = computed(() => {
    const visibleIds = new Set(tableData.value.map((row) => row.id));
    return selectedRowKeyList.value.filter((id) => !visibleIds.has(id)).length;
  });
</script>

<style scoped lang="less"></style>
