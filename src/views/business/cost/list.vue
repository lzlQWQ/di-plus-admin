<template>
  <section v-if="access.allowed()" :key="sessionKey" class="cost-list">
    <a-form class="query-form" :model="filters" :disabled="blocked" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="mpsId" class="query-form-item">
          <a-button @click="allOrders"><ArrowLeftOutlined />全部制单</a-button>
        </a-form-item>
        <a-form-item v-if="view('confirmed')" class="query-form-item">
          <a-radio-group v-model:value="status" aria-label="核算状态" button-style="solid" @change="search">
            <a-radio-button value="all">全部</a-radio-button>
            <a-radio-button value="pending">未确认</a-radio-button>
            <a-radio-button value="done">已确认</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="view('number')" class="query-form-item">
          <a-input v-model:value.trim="filters.keyword" aria-label="制单号" placeholder="搜索制单号" :maxlength="100" allow-clear />
        </a-form-item>
        <a-form-item v-if="view('date')" class="query-form-item" label="开单日期">
          <a-range-picker v-model:value="dates" value-format="YYYY-MM-DD" @change="dateChange" />
        </a-form-item>
        <SourceFilter ref="source" module="mpsOrder" :value="filters.extensionFilter" @apply="sourceFilter" />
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
          <ReportNote :notes="notes" :row="list.single" :save="saveNote" :disabled="blocked" :refresh-after-save="refreshNote" @saved="refresh" />
          <a-button type="primary" :disabled="blocked || !list.single" @click="list.open(list.single)">试算详情</a-button>
          <a-button v-if="access.can('history')" :disabled="blocked || !list.single" @click="showHistory">核算记录</a-button>
          <a-button
            v-if="access.can('export')"
            v-privilege="'mps:cost:export'"
            :loading="exporting"
            :disabled="blocked || !total"
            @click="exportExcel"
            ><DownloadOutlined />导出</a-button
          >
          <span class="hint">列表金额取已确认结果，打开详情可查看实时试算。</span>
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="base.length"
            :key="columnKey"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.MPS_COST"
            :refresh="refresh"
            @update:model-value="setColumns"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="成本列表加载失败，请重新查询" />
      <a-empty v-else-if="!base.length" description="请申请制单成本字段查看权限" />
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
        @query-change="page(1, paging.pageSize)"
      >
        <template #bodyCell="{ column, text, record }">
          <a v-if="column.dataIndex === 'number' && text" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
          <a-tag v-else-if="column.dataIndex === 'confirmed' && text != null" :color="text ? 'success' : 'default'">{{
            text ? '已确认' : '未确认'
          }}</a-tag>
          <span v-else-if="column.align === 'right'" class="amount" :class="{ total: ['totalAmount', 'unitCost'].includes(column.dataIndex) }">{{
            displayDecimal(text)
          }}</span>
          <template v-else-if="column.dataIndex?.startsWith('note_')">{{ notes.display(record, column.dataIndex) }}</template>
          <template v-else-if="!Object.hasOwn(titles, column.dataIndex)">{{ source?.display(column.dataIndex, record) || '—' }}</template>
          <template v-else>{{ text || '—' }}</template>
        </template>
        <template #emptyText>暂无符合条件的已审核制单</template>
      </RecordTable>
      <div v-if="base.length && !failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="paging.pageNum"
          :page-size="paging.pageSize"
          :total="total"
          :page-size-options="PAGE_SIZE_OPTIONS"
          show-size-changer
          show-quick-jumper
          :show-total="showTableTotal"
          :disabled="blocked"
          @change="page"
        />
      </div>
    </a-card>
    <CostDetail
      ref="detail"
      :record="current"
      :navigation="list.navigation"
      :history-first="historyFirst"
      :fields="source?.fields"
      :display="source?.display"
      @close="current = undefined"
      @reload-list="reloadSaved"
    />
  </section>
  <a-alert v-else-if="user.permissionsReady" type="warning" show-icon message="请检查制单成本、生产制单、生产订单和款号的查询及来源字段权限" />
</template>
<script setup lang="ts">
  import { computed, ref, reactive, watch, onBeforeUnmount, onActivated, onDeactivated } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { ArrowLeftOutlined, DownloadOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import SourceFilter from '/@/components/business/design/source-filter.vue';
  import ReportNote from '/@/components/business/report-note/index.vue';
  import { useReportNote, type NoteValue } from '/@/components/business/report-note/notes';
  import { costApi } from '/@/api/business/cost/cost-api';
  import { costAccess, costQuery, amounts, titles, type CostRow, type CostQuery } from '/@/api/business/cost/cost-model';
  import CostDetail from './form.vue';

  const user = useUserStore(),
    route = useRoute(),
    router = useRouter();
  const access = costAccess(user),
    { view } = access;
  const source = ref<InstanceType<typeof SourceFilter>>();
  const notes = useReportNote('mpsCostNote');
  async function saveNote(value: NoteValue) {
    if (!access.allowed() || !list.single || blocked.value) throw new Error('请重新选择制单');
    return costApi.saveNote({ id: list.single.id, ...value });
  }
  function refreshNote() {
    return reloadSaved(list.single?.id);
  }
  function reloadSaved(id?: Id) {
    if (!id) return refresh();
    return list.refreshAfterSave(() => loadRows(true), id);
  }
  const detail = ref<InstanceType<typeof CostDetail>>();
  const current = ref<CostRow>();
  const historyFirst = ref(false);
  const rows = ref<CostRow[]>([]),
    total = ref(0);
  const mpsId = ref<string>();
  const filters = ref<Partial<CostQuery>>({});
  const status = ref<'all' | 'pending' | 'done'>('all');
  const dates = ref<[string, string] | null>(null);
  const paging = reactive<CostQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const applied = ref<CostQuery>();
  const sessionKey = ref(0);
  const exporting = ref(false),
    loading = ref(false),
    failed = ref(false);
  const blocked = computed(() => !!current.value || loading.value || exporting.value);
  const list = useRecordList(() => rows.value, {
    disabled: () => loading.value || exporting.value || !!detail.value?.busy,
    isOpen: () => !!current.value,
    beforeLeave: () => detail.value?.requestClose() ?? true,
    open: (row) => {
      current.value = row;
    },
  });
  async function showHistory() {
    if (blocked.value || !list.single || !access.can('history')) return;
    historyFirst.value = true;
    await list.open(list.single);
  }
  watch(
    current,
    (row) => {
      if (!row) historyFirst.value = false;
    },
    { flush: 'sync' }
  );

  const base = computed<TableColumn[]>(() => [
    ...Object.entries(titles)
      .filter(([key]) => view(key))
      .map(([dataIndex, title]) => ({
        dataIndex,
        title,
        width: dataIndex === 'number' || dataIndex === 'operationTime' ? 200 : 138,
        align: dataIndex === 'totalQuantity' || Object.hasOwn(amounts, dataIndex) ? 'right' : undefined,
        headerQuery: dataIndex === 'confirmed' ? 'resize' : true,
      })),
    ...(source.value?.columns ?? []).map((c) => ({ ...c, headerQuery: c.headerFilterGroup ? true : c.headerQuery })),
    ...notes.columns.value,
  ]);
  const columnKey = computed(() => [
    ...base.value.map((c) => c.dataIndex + ':' + c.title),
    ...(source.value?.columns ?? []).map((c) => c.headerFilterGroup),
  ].join('/'));
  const columns = ref<TableColumn[]>([]);
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => base.value.some((item) => item.dataIndex === c.dataIndex));
  }
  watch(columnKey, () => setColumns(base.value), { immediate: true });

  let generation = 0;
  async function refresh() {
    if (!access.allowed() || !applied.value || (current.value && !(await detail.value?.requestClose()))) return;
    return loadRows(false);
  }
  async function loadRows(retain: boolean) {
    if (!access.allowed() || !applied.value) return;
    const token = ++generation,
      session = captureSession();
    const valid = () => token === generation && isCurrentSession(session) && access.allowed();
    // 排序每次从当前表头读取，清除旧的备注条件，避免翻页或重置后悄悄沿用。
    const query = costQuery(
      notes.params({ ...applied.value, noteFilter: undefined, noteSort: undefined, noteAsc: undefined, ...paging }),
      access,
      source.value?.columns
    );
    if (!retain) {
      list.clear();
      list.locate(undefined);
      rows.value = [];
      total.value = 0;
    }
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await costApi.page(query);
      if (!valid()) return;
      total.value = Number(data.total);
      const last = Math.max(1, Math.ceil(total.value / paging.pageSize));
      if (paging.pageNum > last) {
        paging.pageNum = last;
        await loadRows(retain);
        return;
      }
      rows.value = data.list;
      applied.value = query;
    } catch {
      if (valid()) {
        rows.value = [];
        total.value = 0;
        failed.value = true;
        errorReporter.captureError(new Error('制单成本查询失败'));
      }
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  function search() {
    if (current.value || !access.allowed()) return;
    paging.pageNum = 1;
    applied.value = costQuery(
      {
        ...filters.value,
        ...paging,
        mpsId: mpsId.value,
        startDate: dates.value?.[0],
        endDate: dates.value?.[1],
        confirmed: status.value === 'all' ? undefined : status.value === 'done',
      },
      access
    );
    void refresh();
  }
  function dateChange(_: unknown, values?: (string | null)[] | null) {
    dates.value = values?.[0] && values[1] ? [values[0], values[1]] : null;
    search();
  }
  function sourceFilter(value?: string) {
    filters.value.extensionFilter = value;
    search();
  }
  function reset() {
    notes.reset();
    status.value = 'all';
    dates.value = null;
    filters.value = {};
    paging.headerFilters = [];
    paging.headerSort = undefined;
    search();
  }
  function page(num: number, size: number) {
    if (blocked.value) return;
    paging.pageNum = paging.pageSize === size ? num : 1;
    paging.pageSize = size;
    void refresh();
  }
  async function exportExcel() {
    if (blocked.value || !total.value || !access.can('export') || !applied.value) return;
    exporting.value = true;
    const key = sessionKey.value;
    try {
      const { sourceSort, sourceAsc, headerSort } = applied.value;
      const order = sourceSort && sourceAsc != null ? { field: sourceSort, asc: sourceAsc } : headerSort;
      await costApi.exportExcel(costQuery({ ...applied.value, pageNum: 1, headerSort: order }, access, source.value?.columns));
    } catch {
      errorReporter.captureError(new Error('制单成本导出失败'));
    } finally {
      if (key === sessionKey.value) exporting.value = false;
    }
  }

  let active = true;
  async function syncRoute() {
    if (!active || route.path !== '/business/cost/list' || !access.allowed()) return;
    const raw = route.query.mpsId;
    const id = typeof raw === 'string' && /^[1-9]\d{0,18}$/.test(raw) ? raw : undefined;
    if (applied.value && mpsId.value === id) return;
    if (current.value && !(await detail.value?.requestClose())) return;
    if (!active || route.query.mpsId !== raw) return;
    mpsId.value = id;
    reset();
  }
  function allOrders() {
    void router.replace({ path: '/business/cost/list' });
  }
  onActivated(() => {
    active = true;
    void syncRoute();
  });
  onDeactivated(() => {
    active = false;
  });
  watch([() => route.query.mpsId, () => detail.value?.busy], syncRoute);
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, access.allowed],
    () => {
      generation++;
      sessionKey.value++;
      rows.value = [];
      current.value = undefined;
      applied.value = undefined;
      total.value = 0;
      loading.value = false;
      exporting.value = false;
      mpsId.value = undefined;
      void syncRoute();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    generation++;
  });
</script>
<style scoped>
  .cost-list {
    min-width: 0;
    container-type: inline-size;
  }
  .amount {
    font-variant-numeric: tabular-nums;
  }
  .total {
    font-weight: 600;
  }
  .hint {
    font-size: 13px;
    color: var(--di-secondary);
  }
  .query-form-item :deep(.ant-picker-range) {
    width: min(268px, 100%);
  }
  @container (max-width: 540px) {
    .hint {
      display: none;
    }
  }
</style>
