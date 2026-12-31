<template>
  <section v-if="rights.allowed() && invalidSource" key="invalid-order" class="track">
    <a-alert type="warning" show-icon message="来源生产订单无效，请从原单重新进入。" />
    <a-button @click="allOrders"><ArrowLeftOutlined />全部订单</a-button>
  </section>
  <section v-else-if="rights.allowed()" :key="sessionKey" class="track">
    <a-form class="query-form" :model="draft" :disabled="!!target" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="orderId" class="query-form-item">
          <a-button @click="allOrders"><ArrowLeftOutlined />全部订单</a-button>
        </a-form-item>
        <a-form-item v-if="factory" class="query-form-item">
          <a-button @click="allFactories"><ArrowLeftOutlined />{{ factory.factoryName }} · 全部工厂</a-button>
        </a-form-item>
        <a-form-item v-if="view('lines') || view('factoryName')" class="query-form-item">
          <a-radio-group v-model:value="mode" aria-label="统计方式" button-style="solid" @change="changeMode">
            <a-radio-button :value="false">订单汇总</a-radio-button>
            <a-radio-button v-if="view('lines')" :value="true">分色分码</a-radio-button>
            <a-radio-button v-if="view('skuBarcode')" value="sku">订单明细-SKU</a-radio-button>
            <a-radio-button v-if="view('factoryName')" value="factory">加工厂汇总</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="hint" class="query-form-item">
          <a-input v-model:value.trim="draft.keyword" :placeholder="hint" :title="hint" :aria-label="hint" :maxlength="skuDetail ? 150 : 120" allow-clear />
        </a-form-item>
        <a-form-item v-if="view('dueDate')" label="交期" class="query-form-item">
          <a-range-picker v-model:value="dates" value-format="YYYY-MM-DD" @change="changeDate" />
        </a-form-item>
        <a-form-item v-if="view('ready')" class="query-form-item" label="齐料">
          <BooleanSelect v-model:value="draft.ready" placeholder="全部" true-label="已齐料" false-label="未齐料" @change="search" />
        </a-form-item>
        <a-form-item v-if="view('completed')" class="query-form-item" label="完工">
          <BooleanSelect v-model:value="draft.completed" placeholder="全部" true-label="已完工" false-label="未完工" @change="changeFinished" />
        </a-form-item>
        <a-form-item v-if="view('overdue')" class="query-form-item">
          <a-checkbox v-model:checked="draft.overdue" @change="changeOverdue">仅订单逾期未完</a-checkbox>
        </a-form-item>
        <a-form-item v-if="view('nodeName')" class="query-form-item" label="跟踪节点">
          <a-input v-model:value.trim="draft.milestoneName" placeholder="输入全名，留空查当前节点" aria-label="跟踪节点" :maxlength="100" allow-clear />
        </a-form-item>
        <a-form-item v-if="view('nodeState')" class="query-form-item">
          <a-checkbox v-model:checked="draft.milestoneLate" @change="search">仅节点逾期未完</a-checkbox>
        </a-form-item>
        <SourceFilter ref="extensions" module="productionOrder" :value="draft.extensionFilter" @apply="setSource" />
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">{{ byFactory ? '查看订单' : '详情' }}</a-button>
          <ReportNote
            v-if="split"
            :notes="reportNotes"
            :row="list.single"
            :readonly="list.single?.canOperate !== true"
            :disabled="blocked"
            :save="saveNote"
            :refresh-after-save="refreshNote"
            @saved="refresh"
          />
          <a-button
            v-if="rights.canExport()"
            v-privilege="'order:track:export'"
            :loading="exporting"
            :disabled="blocked || !total"
            @click="exportExcel"
          >
            <DownloadOutlined />导出
          </a-button>
          <span v-if="orderId" class="scope">当前订单</span>
          <span v-if="byFactory" class="note">按订单指定加工厂汇总，仅含工厂可核验的订单。超产不抵扣其他订单欠数。</span>
          <span v-else class="note">{{ split ? '按生产订单行分别核对齐料和完工' : '按订单统计，完工以成品净入库为准' }}。— 表示无数据或无查看权限。</span>
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="base.length"
            :key="columnKey"
            :table-id="skuDetail ? TABLE_ID_CONST.BUSINESS.ORDER_TRACK_SKU : byFactory ? TABLE_ID_CONST.BUSINESS.ORDER_TRACK_FACTORY : split ? TABLE_ID_CONST.BUSINESS.ORDER_TRACK_LINE : TABLE_ID_CONST.BUSINESS.ORDER_TRACK"
            :model-value="columns"
            :refresh="refresh"
            @update:model-value="setColumns"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="订单进度加载失败，请重新查询" />
      <a-empty v-else-if="!base.length" description="请申请报表字段查看权限" />
      <a-empty v-else-if="!columns.length" description="请在列设置中恢复已隐藏的列" />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="id"
        size="small"
        bordered
        :query="paging"
        :columns="columns"
        :data-source="rows"
        :scroll="{ x: 'max-content' }"
        :pagination="false"
        :loading="loading"
        @query-change="headerChanged"
      >
        <template #bodyCell="{ record, column, text }">
          <a v-if="column.dataIndex === (byFactory ? 'factoryName' : 'orderNo') && text" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
          <template v-else-if="column.dataIndex === 'skuBarcode'">
            {{ record.skuRecorded === false ? '未记录 SKU' : record.skuRecorded === true ? text : '—' }}
          </template>
          <template v-else-if="column.dataIndex === 'status'">{{ text === 'APPROVED' ? '已审核' : statusNames[text] || '—' }}</template>
          <a-tag v-else-if="Object.hasOwn(states, column.dataIndex) && text != null" :color="tagColor(column.dataIndex, text)">
            {{ formatted(column.dataIndex, text) }}
          </a-tag>
          <span v-else-if="column.dataIndex === 'completionRate' && text != null" class="rate">
            <span class="meter" aria-hidden="true"><i :style="{ width: displayDecimal(text) + '%' }" /></span>
            {{ formatted(column.dataIndex, text) }}
          </span>
          <template v-else-if="column.dataIndex?.startsWith('note_')">{{ reportNotes.display(record, column.dataIndex) }}</template>
          <template v-else-if="!Object.hasOwn(titles, column.dataIndex)">{{ extensions?.display(column.dataIndex, record) || '—' }}</template>
          <template v-else>{{ formatted(column.dataIndex, text) }}</template>
        </template>
        <template #emptyText>暂无符合条件的已审核订单</template>
      </RecordTable>
      <div v-if="base.length && !failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="paging.pageNum"
          :page-size="paging.pageSize"
          :total="total"
          :disabled="blocked"
          show-less-items
          show-size-changer
          show-quick-jumper
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="page"
        />
      </div>
    </a-card>
    <TrackDetail
      :target="target"
      :milestone-name="applied?.milestoneName"
      :navigation="list.navigation"
      :split="split"
      :fields="extensions?.fields"
      :display="extensions?.display"
      @close="target = undefined"
    />
  </section>
  <a-alert
    v-else-if="user.permissionsReady"
    type="warning"
    show-icon
    message="请检查订单进度、生产订单和款号档案查询权限，以及单号、状态、明细、款号和款名字段权限"
  />
</template>
<script setup lang="ts">
  import { computed, ref, reactive, watch, onActivated, onBeforeUnmount } from 'vue';
  import { referenceId } from '/@/components/business/workforce/references';
  import { useRoute, useRouter } from 'vue-router';
  import { ArrowLeftOutlined, DownloadOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { statusNames } from '/@/api/business/order/order-api';
  import { trackApi } from '/@/api/business/track/track-api';
  import {
    access,
    dataKeys,
    factoryFields,
    titles,
    states,
    trackPath,
    trackScope,
    formatted,
    queryFor,
    trackColumn,
    type TrackRow,
    type TrackQuery,
  } from '/@/api/business/track/track-model';
  import SourceFilter from '/@/components/business/design/source-filter.vue';
  import ReportNote from '/@/components/business/report-note/index.vue';
  import { useReportNote, type NoteValue } from '/@/components/business/report-note/notes';
  import TrackDetail from './form.vue';

  const router = useRouter();
  const route = useRoute();
  const user = useUserStore();
  const mode = ref<boolean | 'factory' | 'sku'>(false);
  const skuDetail = computed(() => mode.value === 'sku');
  const split = computed(() => mode.value === true || skuDetail.value);
  const byFactory = computed(() => mode.value === 'factory');
  const factory = ref<TrackRow>();
  const rights = access(user, () => split.value);
  const { view } = rights;
  const draft = ref<Partial<TrackQuery>>({});
  const paging = reactive<TrackQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const dates = ref<[string, string] | null>(null);
  const orderId = ref<string>();
  const invalidSource = ref(false);
  const extensions = ref<InstanceType<typeof SourceFilter>>();
  const hint = computed(() =>
    (['orderNo', 'externalNo', 'itemCode', 'itemName', 'po', 'factoryName', 'nodeName', 'nodeRemark',
      ...(skuDetail.value ? ['skuBarcode', 'salesSkuBarcode', 'colorCode'] as const : [])] as const)
      .filter(view)
      .map((key) => titles[key])
      .join(' / ')
  );
  const loading = ref(false);
  const exporting = ref(false);
  const failed = ref(false);
  const target = ref<TrackRow>();
  const rows = ref<TrackRow[]>([]);
  const total = ref(0);
  const sessionKey = ref(0);
  const blocked = computed(() => invalidSource.value || loading.value || !!target.value);
  const list = useRecordList(() => rows.value, {
    disabled: () => loading.value,
    isOpen: () => !!target.value,
    open: (row) => {
      if (invalidSource.value || !rights.allowed() || !rows.value.includes(row) || !referenceId(row.id)) return;
      if (byFactory.value) {
        // 只使用本次服务端汇总的真实工厂主键，组内订单复用已应用的筛选条件。
        if (!view('factoryName') || !row.factoryName || !applied.value) return;
        factory.value = row;
        mode.value = false;
        paging.headerFilters = [];
        paging.headerSort = undefined;
        paging.pageNum = 1;
        applied.value = { ...applied.value, ...paging, byFactory: false, factoryId: row.id };
        void refresh();
      } else target.value = row;
    },
  });
  // 汇总没有可维护的唯一配码，切换到汇总立即清空明细条件。
  const reportNotes = useReportNote('orderTrackNote', () => split.value && view('lines'));
  async function saveNote(body: NoteValue) {
    const row = list.single;
    if (!split.value || !view('lines') || !row?.canOperate || !row.orderId || blocked.value) throw new Error('请重新选择可维护的配码行');
    return trackApi.saveNote({ ...body, id: row.id, orderId: row.orderId });
  }
  // 字典、人员等列继续使用来源筛选器，可查询的列同时开放全量排序。
  const dynamic = computed(() => (extensions.value?.columns || []).map((column) =>
    column.headerFilterGroup ? { ...column, headerQuery: true as const } : column));
  const sourceKeys = computed(() => dynamic.value.filter((column) => column.headerFilterGroup).map((column) => column.dataIndex));
  const base = computed<TableColumn[]>(() => byFactory.value ? factoryFields.filter(view).map((key) => trackColumn(key))
    : [...dataKeys(split.value, view, skuDetail.value).map((key) => trackColumn(key)), ...dynamic.value, ...reportNotes.columns.value]);
  const columnKey = computed(() => [mode.value, ...base.value.map((c) => c.dataIndex)].join('/'));
  const columns = ref<TableColumn[]>([]);
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (column) => base.value.some((c) => c.dataIndex === column.dataIndex));
  }
  watch(columnKey, () => setColumns(base.value), { immediate: true });
  function tagColor(key: string, value: boolean) {
    if (key === 'overdue') return value ? 'error' : 'default';
    if (key === 'ready') return value ? 'success' : 'warning';
    return value ? 'success' : 'processing';
  }

  let sequence = 0;
  // 翻页和导出沿用最后一次应用的查询，避免输入未提交的关键字时改变当前报表。
  const applied = ref<TrackQuery>();
  // 仅有来源动态列时，列目录可能在首次查询后才加载完成。
  watch(
    () => base.value.length,
    (count, old) => {
      if (count && !old && applied.value && !loading.value) void refresh();
    }
  );
  const refreshNote = () => list.refreshAfterSave(() => loadPage(true));
  function refresh() {
    return loadPage(false);
  }
  async function loadPage(keepSelection: boolean) {
    const token = ++sequence;
    const session = captureSession();
    const current = () => token === sequence && isCurrentSession(session) && rights.allowed();
    if (!keepSelection) {
      rows.value = [];
      target.value = undefined;
      total.value = 0;
      list.clear();
      list.locate(undefined);
    }
    loading.value = false;
    failed.value = false;
    if (invalidSource.value || !rights.allowed() || !base.value.length || !applied.value) {
      rows.value = [];
      target.value = undefined;
      total.value = 0;
      return;
    }
    const params = queryFor({
      ...applied.value, sourceSort: undefined, noteFilter: undefined, noteSort: undefined, headerSort: undefined,
      ...reportNotes.params(paging),
    }, view, sourceKeys.value);
    loading.value = true;
    try {
      const { data } = await trackApi.page(params);
      if (!current()) return;
      if (!Array.isArray(data?.list) || data.list.some((row) => !referenceId(row?.id) ||
        (!params.byFactory && (!referenceId(row.orderId) || (params.orderId && row.orderId !== params.orderId))))) {
        throw new Error('订单进度返回了其他生产单');
      }
      total.value = data.total;
      const last = Math.max(1, Math.ceil(total.value / paging.pageSize));
      if (paging.pageNum > last) {
        paging.pageNum = last;
        await loadPage(keepSelection);
        return;
      }
      rows.value = data.list;
      if (keepSelection && target.value) target.value = data.list.find(row => row.id === target.value?.id);
      applied.value = params;
    } catch {
      if (!current()) return;
      rows.value = [];
      total.value = 0;
      target.value = undefined;
      failed.value = true;
      errorReporter.captureError(new Error('订单进度查询失败'));
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  function search() {
    if (invalidSource.value) return;
    paging.pageNum = 1;
    applied.value = queryFor(
      {
        ...draft.value,
        ...paging,
        split: split.value,
        skuDetail: skuDetail.value,
        byFactory: byFactory.value,
        factoryId: factory.value?.id,
        orderId: orderId.value,
        overdue: draft.value.overdue || undefined,
        milestoneLate: draft.value.milestoneLate || undefined,
        dateStart: dates.value?.[0],
        dateEnd: dates.value?.[1],
      },
      view
    );
    void refresh();
  }
  function reset() {
    reportNotes.reset();
    factory.value = undefined;
    draft.value = {};
    dates.value = null;
    paging.headerFilters = [];
    paging.headerSort = undefined;
    search();
  }
  function allFactories() {
    factory.value = undefined;
    search();
  }
  function changeDate(_: unknown, values?: (string | null)[] | null) {
    dates.value = values?.[0] && values[1] ? [values[0], values[1]] : null;
    search();
  }
  function changeFinished() {
    if (draft.value.completed) draft.value.overdue = undefined;
    search();
  }
  function changeOverdue() {
    if (draft.value.overdue && draft.value.completed) draft.value.completed = undefined;
    search();
  }
  function changeMode() {
    if (!skuDetail.value && (draft.value.keyword?.length ?? 0) > 120) draft.value.keyword = undefined;
    if (!split.value) reportNotes.reset();
    if (byFactory.value) factory.value = undefined;
    const next = queryFor({ ...paging, split: split.value, byFactory: byFactory.value, skuDetail: skuDetail.value }, view);
    if (byFactory.value || !paging.headerSort || !sourceKeys.value.includes(paging.headerSort.field)) paging.headerSort = next.headerSort;
    paging.headerFilters = next.headerFilters;
    search();
  }
  function setSource(value?: string) {
    draft.value.extensionFilter = value;
    search();
  }
  function headerChanged() {
    paging.pageNum = 1;
    void refresh();
  }
  function page(num: number, size: number) {
    if (blocked.value) return;
    paging.pageNum = paging.pageSize === size ? num : 1;
    paging.pageSize = size;
    void refresh();
  }
  async function exportExcel() {
    if (!rights.canExport() || blocked.value || exporting.value || !total.value || !applied.value) return;
    exporting.value = true;
    try {
      await trackApi.exportExcel(queryFor({ ...applied.value, pageNum: 1 }, view, sourceKeys.value));
    } catch {
      errorReporter.captureError(new Error('订单进度导出失败'));
    } finally {
      exporting.value = false;
    }
  }

  function syncSource(force = false) {
    if (route.path !== trackPath) return;
    const raw = route.query.orderId;
    const id = referenceId(raw);
    // 只有明确没有来源参数才允许查全部订单。空值、多个来源或超过长整型的值均无效。
    if (raw !== undefined && !id) {
      invalidSource.value = true;
      ++sequence;
      orderId.value = undefined;
      applied.value = undefined;
      target.value = undefined;
      factory.value = undefined;
      rows.value = [];
      total.value = 0;
      loading.value = false;
      list.clear();
      return;
    }
    invalidSource.value = false;
    if (!force && applied.value && id === orderId.value) return;
    orderId.value = id;
    reset();
  }
  function allOrders() {
    void router.replace({ path: trackPath });
  }
  watch(
    () => route.query.orderId,
    () => syncSource(),
    { flush: 'sync' }
  );
  onActivated(() => syncSource());
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, trackScope(user)],
    () => {
      ++sequence;
      ++sessionKey.value;
      target.value = undefined;
      applied.value = undefined;
      rows.value = [];
      total.value = 0;
      mode.value = false;
      factory.value = undefined;
      loading.value = false;
      draft.value = {};
      dates.value = null;
      list.clear();
    },
    { flush: 'sync' }
  );
  watch(sessionKey, () => syncSource(true), { immediate: true });
  onBeforeUnmount(() => {
    ++sequence;
  });
</script>
<style scoped>
  .track {
    min-width: 0;
    container-type: inline-size;
    font-variant-numeric: tabular-nums;
  }
  .note {
    font-size: 13px;
    color: var(--di-secondary);
  }
  .scope {
    color: var(--di-link);
  }
  .query-form-item :deep(.ant-picker-range) {
    width: min(260px, 100%);
  }
  .query-form-item :deep(.ant-input-affix-wrapper) {
    width: min(252px, 100%);
  }
  .rate {
    display: flex;
    align-items: center;
    gap: 8px;
    justify-content: flex-end;
  }
  .meter {
    flex: auto;
    min-width: 20px;
    height: 5px;
    background: var(--di-line);
    border-radius: 4px;
    overflow: hidden;
  }
  .meter i {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--di-link);
  }
  @container (max-width:560px) {
    .note {
      display: none;
    }
  }
</style>
