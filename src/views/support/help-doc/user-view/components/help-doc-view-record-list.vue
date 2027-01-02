<!--  * 查看记录  *   * @author lzl  * @date 2026-08-19-->
<template>
  <div v-if="canQuery" class="view-records">
    <a-form @submit="onSearch()" v-privilege="'support:helpDoc:query'" class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item" style="width: 280px">
          <a-input v-model:value="queryForm.keywords" :placeholder="canReadName ? '姓名/IP/设备' : 'IP/设备'" />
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
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'support:helpDoc:query'" :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)">详情</a-button>
      </div>
      <div class="table-setting-block">
        <!-- 阅读明细不持久化个人列，管理详情复用外层全屏。 -->
        <TableOperator :table-id="null" :refresh="queryViewRecord" :show-fullscreen="!embedded" />
      </div>
    </a-row>
    <RecordTable
      v-bind="list.table"
      :query="queryForm"
      @query-change="onSearch"
      :row-key="$idRowKey"
      :columns="tableColumns"
      :data-source="tableData"
      :pagination="false"
      :loading="tableLoading"
      size="small"
      bordered
    >
      <template #bodyCell="{ column, record, text }">
        <template v-if="column.dataIndex === 'firstIp'"> {{ text }} ({{ record.firstDevice }}) </template>
        <template v-if="column.dataIndex === 'lastIp'"> {{ text }} ({{ record.lastDevice }}) </template>
      </template>
    </RecordTable>
    <RecordPreview :list="list" :columns="tableColumns" title="阅读记录详情" />
    <div class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        v-if="$privilege('support:helpDoc:query')"
        showSizeChanger
        showQuickJumper
        show-less-items
        :pageSizeOptions="PAGE_SIZE_OPTIONS"
        :defaultPageSize="queryForm.pageSize"
        v-model:current="queryForm.pageNum"
        v-model:pageSize="queryForm.pageSize"
        :total="total"
        @change="queryViewRecord"
        :show-total="showTableTotal"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { helpDocApi } from '/@/api/support/help-doc-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import uaparser from 'ua-parser-js';
  import { errorReporter } from '/@/lib/error-reporter';
  const props = defineProps({ helpDocId: { type: [Number, String] }, embedded: Boolean });
  defineExpose({ onSearch });
  const allColumns = [
    { title: '用户名', dataIndex: 'userName' },
    { title: '查看次数', dataIndex: 'pageViewCount', width: 100 },
    { title: '首次查看设备', dataIndex: 'firstIp' },
    { title: '首次查看时间', dataIndex: 'createTime', width: 120 },
    { title: '最后一次查看设备', dataIndex: 'lastIp' },
    { title: '最后一次查看时间', dataIndex: 'updateTime', width: 120 },
  ];
  const store = useUserStore();
  const session = captureSession();
  const canQuery = computed(() => {
    const id = props.helpDocId;
    const valid = typeof id === 'number' ? Number.isSafeInteger(id) && id > 0
      : !!id && /^[1-9]\d{0,18}$/.test(id) && (id.length < 19 || id <= '9223372036854775807');
    return valid && isCurrentSession(session) && store.hasPermission('support:helpDoc:query');
  });
  const canReadName = computed(() => store.canViewField('systemUser', 'realName'));
  const tableColumns = computed(() => allColumns.filter((col) => col.dataIndex !== 'userName' || canReadName.value));
  const tableData = ref<Record<string, any>[]>([]);
  const total = ref(0);
  const tableLoading = ref(false);
  const defaultQueryForm = { helpDocId: props.helpDocId, keywords: '', pageNum: 1, pageSize: PAGE_SIZE };
  const queryForm = reactive({ ...defaultQueryForm });
  function buildDeviceInfo(userAgent: string) {
    if (!userAgent) {
      return '';
    }
    let ua = uaparser(userAgent);
    let browser = ua.browser.name;
    let os = ua.os.name;
    return browser + '/' + os + '/' + (ua.device.vendor ? ua.device.vendor + ua.device.model : '');
  }
  let requestSeq = 0;
  async function queryViewRecord() {
    if (!canQuery.value || queryForm.helpDocId !== props.helpDocId || !isCurrentSession(session)) return;
    const seq = ++requestSeq;
    try {
      tableLoading.value = true;
      const result = await helpDocApi.queryViewRecord(queryForm);
      if (seq !== requestSeq) return;
      if (!canQuery.value || !isCurrentSession(session)) return;
      for (const e of result.data.list) {
        e.firstDevice = buildDeviceInfo(e.firstUserAgent);
        e.lastDevice = buildDeviceInfo(e.lastUserAgent);
      }
      tableData.value = result.data.list;
      total.value = result.data.total;
    } catch (err) {
      if (seq === requestSeq) errorReporter.captureError(err);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  } // 点击查询
  function onSearch() {
    queryForm.helpDocId = props.helpDocId;
    queryForm.pageNum = 1;
    queryViewRecord();
  } // 点击重置
  function resetQuery() {
    Object.assign(queryForm, defaultQueryForm, {
      helpDocId: props.helpDocId,
      pageSize: queryForm.pageSize,
      headerFilters: [],
      headerSort: undefined,
    });
    queryViewRecord();
  }
  const list = useRecordList(() => tableData.value, { disabled: () => tableLoading.value });
  // 管理详情按页签挂载。原文页保留正文就绪后由父级调用 onSearch 的时序。
  onMounted(() => { if (props.embedded) onSearch(); });
  onBeforeUnmount(() => { requestSeq++; });
  watch([() => props.helpDocId, canQuery, canReadName, () => store.permissionVersion], () => {
    requestSeq++;
    tableLoading.value = false;
    list.closePreview();
    list.clear();
    list.locate(undefined);
    tableData.value = [];
    total.value = 0;
    resetQuery();
  }, { flush: 'sync' });
</script>
<style lang="less" scoped>
  .ant-table.ant-table-small .ant-table-title,
  .ant-table.ant-table-small .ant-table-footer,
  .ant-table.ant-table-small .ant-table-tbody > tr > td,
  .ant-table.ant-table-small tfoot > tr > th,
  .ant-table.ant-table-small tfoot > tr > td {
    padding: 0px 3px !important;
    line-height: 28px;
  }
</style>
