<template>
  <div v-if="can('query')">
    <a-form class="query-form" :model="query" :disabled="loading" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('bidNo') || view('teamName')" class="query-form-item" label="关键词">
          <a-input v-model:value.trim="query.keyword" :maxlength="100" :placeholder="searchHint" allow-clear />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item" label="状态">
          <EnumSelect v-model:value="query.status" width="120px" enum-name="SRM_BID_STATUS_ENUM" placeholder="全部" />
        </a-form-item>
        <a-form-item v-if="reminder && view('urgent')" class="query-form-item">
          <a-checkbox :checked="query.urgent" @change="query.urgent = $event.target.checked || undefined">仅看 6 小时内截止</a-checkbox>
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit"
              ><template #icon><SearchOutlined /></template>查询</a-button
            >
            <a-button @click="reset"
              ><template #icon><ReloadOutlined /></template>重置</a-button
            >
            <QuickFilter module="srmBid" :value="query.extensionFilter" :base="baseFilters" @apply="filter" @apply-defaults="applyDefaults" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="enabled && can('add')" type="primary" :disabled="loading" @click="create"
            ><template #icon><PlusOutlined /></template>新建</a-button
          >
          <a-button :disabled="!list.single || loading" @click="list.open(list.single)"
            ><template #icon><EyeOutlined /></template>详情</a-button
          >
          <CompanyTools ref="tools" module="srmBid" :columns="columns" :targets="list.targets" :rows="rows" inline-values />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="signature"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.SRM.BID"
            :refresh="refresh"
            @columns-state="referenceSettingsChanged"
            @update:model-value="updateColumns"
          />
        </div>
      </div>
      <a-alert
        v-if="!loading && !enabled"
        class="bid-notice"
        :type="statusFailed ? 'warning' : 'info'"
        :message="
          statusFailed
            ? '暂时无法核实内部询价开关，仅可查看历史记录。请刷新重试。'
            : '公司尚未启用内部询价，仅可查看历史记录。需要办理时，请联系管理员在系统配置中开启内部询价。'
        "
        show-icon
      />
      <a-alert
        v-else-if="!loading && reminderFailed"
        class="bid-notice"
        type="warning"
        message="暂时无法核实截止提醒，已暂停临期筛选。请刷新重试。"
        show-icon
      />
      <a-alert v-if="failed" type="error" message="询价记录读取失败，请刷新重试" show-icon />
      <RecordTable
        v-else
        v-bind="list.table"
        :columns="personalListColumns"
        :data-source="rows"
        :loading="loading"
        :query="query"
        :scroll="{ x: 'max-content' }"
        :pagination="false"
        row-key="id"
        size="small"
        bordered
        @query-change="search"
      >
        <template #bodyCell="{ column, record }">
          <a-button v-if="column.dataIndex === 'bidNo'" type="link" @click="list.open(record)">{{ record.bidNo }}</a-button>
          <a-tag v-else-if="column.dataIndex === 'status' && record.status" :color="record.status === 'OPEN' ? 'processing' : 'default'">{{
            statusText(record)
          }}</a-tag>
          <template v-else-if="column.dataIndex === 'urgent'">
            <a-tag v-if="record.urgent === true" color="warning">6 小时内截止</a-tag>
            <span v-else>{{ record.urgent === false ? '否' : '—' }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'needSample'">{{ record.needSample == null ? '—' : record.needSample ? '是' : '否' }}</template>
        </template>
      </RecordTable>
      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :show-total="showTableTotal"
          :page-size-options="PAGE_SIZE_OPTIONS"
          show-size-changer
          show-less-items
          show-quick-jumper
          @change="page"
        />
      </div>
    </a-card>
    <BidForm ref="editor" :reference-only="!enabled" :navigation="list.navigation" @reload-list="saved" />
  </div>
  <a-result v-else status="403" title="没有内部询价查询权限" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined, EyeOutlined } from '@ant-design/icons-vue';
  import { bidApi } from '/@/api/business/srm/bid/bid-api';
  import { selectionApi } from '/@/api/business/srm/selection/selection-api';
  import { bidAccess, type BidVO, type BidQuery } from '/@/api/business/srm/bid/bid-model';
  import { useSrmReference } from '/@/components/business/srm/references';
  import { labels, SRM_BID_STATUS_ENUM } from '/@/constants/business/srm/bid/bid-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import BidForm from '/@/views/business/srm/bid/form.vue';

  const user = useUserStore();
  const { can, view } = bidAccess(user);
  const searchHint = computed(() =>
    ['bidNo', 'teamName']
      .filter(view)
      .map((key) => labels[key])
      .join('或')
  );
  const enabled = ref(false);
  const statusFailed = ref(false);
  const reminder = ref(false);
  const reminderFailed = ref(false);
  let checked = false;
  const tools = shallowRef<InstanceType<typeof CompanyTools>>();
  const editor = shallowRef<InstanceType<typeof BidForm>>();
  const query = ref<BidQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const rows = shallowRef<BidVO[]>([]);
  const loading = ref(false),
    failed = ref(false),
    total = ref(0);
  let token = 0;
  const list = useRecordList(() => rows.value, {
    disabled: () => loading.value || !can('query'),
    isOpen: () => !!editor.value?.isOpen,
    beforeLeave: () => leave(),
    open: (r) => (tools.value ? tools.value.detail(r.id, () => editor.value?.showModal(r.id)) : editor.value?.showModal(r.id)),
  });
  const leave = () => editor.value?.requestClose() ?? true;
  const fields = [
    'bidNo',
    'status',
    'urgent',
    'deadline',
    'sampleNo',
    'styleCode',
    'styleName',
    'designerName',
    'teamName',
    'processNo',
    'needSample',
    'sampleDate',
    'createTime',
    'description',
  ];
  const granted = computed(() => fields.filter(view));
  const allowed = computed(() => granted.value.filter((key) => key !== 'urgent' || reminder.value));
  const signature = computed(() => allowed.value.join(','));
  const columns = ref<{ title: string; dataIndex: string; width: number }[]>([]);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => tools.value, () => [...(tools.value?.arranged ?? columns.value), ...sampleColumns.value],
  );
  const sampleColumns = useSrmReference<BidVO>({
    source: 'sampleOrder', slot: 'sample', label: '样品订单', rows: () => rows.value, id: (row) => row.sampleId,
    refreshKey: () => rows.value,
    enabled: () => enabled.value && !failed.value && !loading.value && view('sampleId') &&
      referenceVisible('sampleNo'),
  });
  const statusText = (row: BidVO) => (row.status ? SRM_BID_STATUS_ENUM[row.status]?.desc : '—');
  function updateColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (c) => allowed.value.includes(c.dataIndex));
  }
  async function create() {
    if (!loading.value && enabled.value && can('add') && (await leave())) await editor.value?.showModal();
  }
  async function search() {
    if (!(await leave())) return;
    query.value.pageNum = 1;
    await load();
  }
  const baseFilters = computed(() => {
    const params: Record<string, string> = {};
    if ((view('bidNo') || view('teamName')) && query.value.keyword) params.keyword = query.value.keyword;
    if (reminder.value && view('urgent') && query.value.urgent) params.urgent = 'true';
    if (view('status') && query.value.status) params.status = query.value.status;
    return params;
  });
  async function applyDefaults(base: Record<string, string>, extensionFilter?: string) {
    if (!(await leave())) return;
    query.value = {
      pageNum: 1,
      pageSize: query.value.pageSize,
      extensionFilter,
      keyword: view('bidNo') || view('teamName') ? base.keyword : undefined,
      status: view('status') ? Object.values(SRM_BID_STATUS_ENUM).find((s) => s.value === base.status)?.value : undefined,
      urgent: (view('urgent') && base.urgent === 'true') || undefined,
    };
    await load();
  }
  async function filter(value?: string) {
    if (!(await leave())) return;
    query.value.extensionFilter = value;
    query.value.pageNum = 1;
    await load();
  }
  async function reset() {
    if (!(await leave())) return;
    query.value = { pageSize: query.value.pageSize, pageNum: 1 };
    await load();
  }
  async function page(pageNum: number, pageSize: number) {
    if (!(await leave())) return;
    Object.assign(query.value, { pageNum, pageSize });
    await load();
  }
  async function refresh() {
    if (!(await leave())) return;
    checked = false;
    await load();
  }
  async function checkSwitches(seq: number, session: ReturnType<typeof captureSession>) {
    const [bid, due] = await Promise.allSettled([
      selectionApi.status('BID'),
      view('urgent') ? selectionApi.status('BID_REMINDER') : Promise.resolve({ data: false }),
    ]);
    if (seq !== token || !isCurrentSession(session)) return;
    for (const result of [bid, due]) {
      if (result.status === 'rejected') errorReporter.captureError(result.reason);
    }
    enabled.value = bid.status === 'fulfilled' && bid.value.data === true;
    statusFailed.value = bid.status === 'rejected' || typeof bid.value.data !== 'boolean';
    reminder.value = enabled.value && due.status === 'fulfilled' && due.value.data === true;
    reminderFailed.value = due.status === 'rejected' || typeof due.value.data !== 'boolean';
    checked = !statusFailed.value && !reminderFailed.value;
  }
  function saved(id?: string) {
    return list.refreshAfterSave(() => load(true), id);
  }
  async function load(retain = false) {
    const seq = ++token,
      session = captureSession();
    if (!can('query')) return;
    loading.value = true;
    failed.value = false;
    if (!retain) list.clear();
    try {
      if (!checked || query.value.urgent) await checkSwitches(seq, session);
      if (seq !== token || !isCurrentSession(session)) return;
      if (!reminder.value) query.value.urgent = undefined;
      const { data } = await bidApi.page({ ...query.value });
      if (seq !== token || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
    } catch (error) {
      if (seq !== token || !isCurrentSession(session)) return;
      rows.value = [];
      total.value = 0;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (seq === token) loading.value = false;
    }
  }
  watch(
    [() => user.fieldPermissions, () => can('query'), () => granted.value.join(',')],
    () => {
      token++;
      editor.value?.invalidate();
      checked = false;
      enabled.value = false;
      statusFailed.value = false;
      reminder.value = false;
      reminderFailed.value = false;
      loading.value = false;
      rows.value = [];
      total.value = 0;
      query.value = { pageNum: 1, pageSize: query.value.pageSize };
      if (can('query')) void load();
    },
    { immediate: true }
  );
  watch(
    signature,
    () => {
      columns.value = allowed.value.map((dataIndex) => ({
        dataIndex,
        title: labels[dataIndex],
        headerQuery: ['bidNo', 'teamName', 'processNo', 'description', 'needSample', 'sampleDate', 'deadline', 'status', 'createTime'].includes(
          dataIndex
        )
          ? undefined
          : 'resize',
        width: ['deadline', 'createTime', 'bidNo', 'sampleNo', 'styleName', 'description'].includes(dataIndex) ? 185 : 125,
      }));
    },
    { immediate: true }
  );
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(query.value.pageSize))) void page(1, PAGE_SIZE);
    }
  );
  onBeforeUnmount(() => {
    token++;
  });
</script>
<style scoped>
  .bid-notice {
    margin-bottom: 12px;
  }
</style>
