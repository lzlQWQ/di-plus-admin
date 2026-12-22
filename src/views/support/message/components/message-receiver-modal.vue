<!--
  * 消息接收人选择弹窗
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <a-modal v-model:open="visible" title="推送人" width="1100px" ok-text="确定" cancel-text="取消" @ok="onSubmit" @cancel="onClose" :z-index="9999">
    <a-form class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="关键词搜索" class="query-form-item">
          <a-input v-model:value="queryParam.searchWord" :style="{ width: '250px' }" placeholder="请输入姓名" @change="selectSearchWord" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-button type="primary" @click="searchQuery">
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
    <a-table
      :row-key="idRowKey"
      :loading="tableLoading"
      :columns="columns"
      :data-source="tableData"
      size="small"
      bordered
      :pagination="false"
      :row-selection="{
        selectedRowKeys: selectedRowKeyList,
        onChange: onSelectChange,
        preserveSelectedRowKeys: true,
      }"
    />
    <div class="query-table-page">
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
  </a-modal>
</template>

<script setup lang="ts">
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
    return row.id;
  }

  const columns = computed(() => {
    const visibleColumns = BASE_COLUMNS.filter((column) => !column.fieldCode || canViewField(column.fieldCode)).map(
      ({ fieldCode: _fieldCode, ...column }) => ({ ...column })
    );
    return visibleColumns.length > 0 ? visibleColumns : [{ title: '员工ID', dataIndex: 'id', align: 'center' as const }];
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
    () => `${userStore.getToken}|${columns.value.map((col) => col.dataIndex).join(',')}`,
    () => {
      selectedLabelMap.clear();
      selectedRowKeyList.value = [];
    }
  );

  function searchQuery() {
    queryParam.pageNum = 1;
    void queryList();
  }

  function searchReset() {
    const pageSize = queryParam.pageSize;
    Object.assign(queryParam, queryParamState, { pageSize });
    void queryList();
  }

  function showModal(receiverIdList: IdListInput = [], receiverNameList: string[] = []) {
    const ids = toIdList(receiverIdList);
    selectedRowKeyList.value = ids;
    selectedLabelMap.clear();
    const allowNames = hasAnyReceiverLabelPermission();
    ids.forEach((id, index) => {
      const provided = allowNames ? receiverNameList[index] : undefined;
      selectedLabelMap.set(id, provided || id);
    });
    visible.value = true;
    void queryList();
  }

  function selectSearchWord() {
    queryParam.keyword = queryParam.searchWord;
  }

  async function queryList() {
    if (!userStore.hasPermission('system:user:query')) return;
    const seq = ++querySeq;
    const snapshot = captureSession(userStore.getToken);
    try {
      tableLoading.value = true;
      const res = await userApi.queryPage(queryParam);
      if (seq !== querySeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      const list: ReceiverRow[] = res.data?.list || [];
      total.value = res.data?.total || 0;
      tableData.value = list;
      const selectedSet = new Set(selectedRowKeyList.value);
      list.forEach((row) => {
        if (selectedSet.has(row.id)) {
          selectedLabelMap.set(row.id, formatReceiverLabel(row));
        }
      });
    } catch (e) {
      if (seq !== querySeq || !isCurrentSession(snapshot, userStore.getToken)) return;
      errorReporter.captureError(e);
    } finally {
      if (seq === querySeq) {
        tableLoading.value = false;
      }
    }
  }

  function onSelectChange(keyArray: (string | number)[], selectedRows: ReceiverRow[]) {
    const nextIds = toIdList(keyArray);
    selectedRows.filter(Boolean).forEach((row) => {
      selectedLabelMap.set(row.id, formatReceiverLabel(row));
    });
    nextIds.forEach((id) => {
      if (!selectedLabelMap.has(id)) {
        const matched = tableData.value.find((row) => row.id === id);
        selectedLabelMap.set(id, matched ? formatReceiverLabel(matched) : id);
      }
    });
    selectedRowKeyList.value = nextIds;
  }

  function onClose() {
    querySeq += 1;
    visible.value = false;
  }

  function onSubmit() {
    const ids = [...selectedRowKeyList.value];
    const allowNames = hasAnyReceiverLabelPermission();
    const labels = ids.map((id) => (allowNames ? selectedLabelMap.get(id) || id : id));
    visible.value = false;
    emit('reloadList', ids, labels);
  }

  defineExpose({
    showModal,
    onClose,
  });
</script>

<style scoped lang="less"></style>
