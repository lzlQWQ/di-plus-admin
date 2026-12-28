<template>
  <section v-if="rights.allowed()" :key="sessionKey" class="progress" :class="{ docked: selected.length }">
    <a-form class="query-form" :model="draft" :disabled="busy || !!selected.length" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="orderId" class="query-form-item">
          <a-button @click="allOrders"><ArrowLeftOutlined />全部采购单</a-button>
        </a-form-item>
        <a-form-item v-if="view('accessoryFlag')" class="query-form-item">
          <a-radio-group v-model:value="kind" aria-label="物料类别" button-style="solid" @change="changeSource">
            <a-radio-button value="all">全部</a-radio-button>
            <a-radio-button v-if="rights.source(false)" :value="false">面料</a-radio-button>
            <a-radio-button v-if="rights.source(true)" :value="true">辅料</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="hint" class="query-form-item">
          <a-input v-model:value.trim="draft.keyword" :title="hint" :placeholder="hint" :aria-label="hint" :maxlength="120" allow-clear />
        </a-form-item>
        <a-form-item v-if="view('reviewed')" class="query-form-item" label="复核">
          <a-select v-model:value="reviewState" placeholder="全部" allow-clear style="width: 106px" @change="search">
            <a-select-option value="pending">未复核</a-select-option>
            <a-select-option value="done">已复核</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item v-if="view('dueDate')" class="query-form-item" label="交期">
          <a-range-picker v-model:value="dates" value-format="YYYY-MM-DD" :presets="presets" @open-change="updatePresets" @change="dateChange" />
        </a-form-item>
        <a-form-item v-if="view('pendingQty')" class="query-form-item">
          <a-space wrap>
            <a-checkbox v-model:checked="draft.pending" @change="search">仅欠交</a-checkbox>
            <a-checkbox v-if="view('delayDays')" v-model:checked="draft.overdue" @change="search">仅逾期</a-checkbox>
          </a-space>
        </a-form-item>
        <SourceFilter v-if="source" :key="source" ref="extensions" :module="source" :value="draft.extensionFilter" @apply="applyDynamic" />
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
          <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button
            v-for="op in actions"
            :key="op"
            :type="op === 'review' ? 'primary' : 'default'"
            :title="reason(op)"
            :disabled="blocked || !!reason(op)"
            @click="act(op)"
          >
            {{ op === 'remark' ? '跟进备注' : operations[op] }}
          </a-button>
          <a-button
            v-if="rights.can('export')"
            v-privilege="'order:purchaseprogress:export'"
            :loading="exporting"
            :disabled="blocked || !total || !applied"
            @click="exportExcel"
            ><DownloadOutlined />导出</a-button
          >
          <span v-if="orderId" class="hint">当前采购单</span>
          <span class="hint">按采购明细统计，复核不改变单据状态和库存</span>
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="base.length"
            :key="columnKey"
            :table-id="TABLE_ID_CONST.BUSINESS.PURCHASE_PROGRESS"
            :model-value="columns"
            :refresh="refresh"
            @update:model-value="setColumns"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="进度加载失败，请重新查询" />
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
        @query-change="refresh"
      >
        <template #bodyCell="{ column, text, record }">
          <a v-if="column.dataIndex === 'orderNo' && text" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
          <template v-else-if="column.dataIndex === 'accessoryFlag'">{{ text == null ? '—' : text ? '辅料' : '面料' }}</template>
          <a-tag v-else-if="column.dataIndex === 'reviewed' && text != null" :color="text ? 'success' : 'default'">{{
            text ? '已复核' : '未复核'
          }}</a-tag>
          <template v-else-if="column.dataIndex === 'status'">{{ text === 'APPROVED' ? '已审核' : statusNames[text] || '—' }}</template>
          <span
            v-else-if="column.align === 'right'"
            class="metric"
            :class="{ late: column.dataIndex === 'delayDays' && text > 0, emphasis: ['pendingQty', 'netQty'].includes(column.dataIndex) }"
          >
            {{ displayDecimal(text) }}
          </span>
          <template v-else-if="!Object.hasOwn(titles, column.dataIndex)">{{ extensions?.display(column.dataIndex, record) || '—' }}</template>
          <template v-else>{{ text || '—' }}</template>
        </template>
        <template #emptyText>暂无符合条件的已审核采购明细</template>
      </RecordTable>
      <div v-if="base.length && !failed" class="query-table-page">
        <span>已选 {{ list.selected.length }} 条</span>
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
    <ProgressDetail
      ref="detail"
      :rows="selected"
      :navigation="selected.length === 1 ? list.navigation : undefined"
      :notes-first="notesFirst"
      :extension-fields="extensions?.fields"
      :display="extensions?.display"
      :busy="busy"
      @close="selected = []"
      :save="submit"
    />
  </section>
  <a-alert v-else-if="user.permissionsReady" show-icon type="warning" message="请检查采购进度、采购单和物料档案的查询及字段权限" />
</template>
<script setup lang="ts">
  import { computed, nextTick, ref, shallowRef, reactive, watch, onBeforeUnmount, onActivated, onDeactivated } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import dayjs from 'dayjs';
  import { message, Modal } from 'ant-design-vue';
  import { ArrowLeftOutlined, DownloadOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { progressApi } from '/@/api/business/progress/progress-api';
  import {
    access,
    blockedReason,
    keywords,
    operations,
    titles,
    quantities,
    updates,
    queryFor,
    type Notes,
    type ProgressQuery,
    type ProgressRow,
    type Operation,
  } from '/@/api/business/progress/progress-model';
  import { statusNames } from '/@/api/business/order/order-api';
  import SourceFilter from '/@/components/business/design/source-filter.vue';
  import ProgressDetail from './form.vue';

  const route = useRoute(),
    router = useRouter(),
    user = useUserStore();
  const kind = ref<boolean | 'all'>('all');
  const rights = access(user, () => (kind.value === 'all' ? undefined : kind.value)),
    { view } = rights;
  const sessionKey = ref(0);
  const loading = ref(false),
    failed = ref(false),
    exporting = ref(false),
    busy = ref(false);
  const blocked = computed(() => loading.value || busy.value || !!selected.value.length);
  const draft = ref<Partial<ProgressQuery>>({});
  const paging = reactive<ProgressQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const applied = ref<ProgressQuery>();
  const orderId = ref<string>();
  const reviewState = ref<'done' | 'pending'>();
  const source = computed(() =>
    view('accessoryFlag') && kind.value !== 'all' && rights.source(kind.value) ? (kind.value ? 'accessoryPurchase' : 'fabricPurchase') : undefined
  );
  const extensions = ref<InstanceType<typeof SourceFilter>>();
  const hint = computed(() =>
    keywords
      .filter(view)
      .map((key) => titles[key])
      .join(' / ')
  );
  const dates = ref<[string, string] | null>(null);
  const presets = shallowRef<{ label: string; value: [dayjs.Dayjs, dayjs.Dayjs] }[]>([]);
  function updatePresets(open: boolean) {
    if (!open) return;
    const today = dayjs(),
      prior = today.subtract(1, 'month');
    presets.value = [
      { label: '今天', value: [today, today] },
      { label: '本周到期', value: [today.startOf('week'), today.endOf('week')] },
      { label: '本月', value: [today.startOf('month'), today.endOf('month')] },
      { label: '上月', value: [prior.startOf('month'), prior.endOf('month')] },
    ];
  }
  function dateChange(_: unknown, values?: (string | null)[] | null) {
    dates.value = values?.[0] && values[1] ? [values[0], values[1]] : null;
    search();
  }
  function applyDynamic(value?: string) {
    draft.value.extensionFilter = value;
    search();
  }
  function changeSource() {
    draft.value.extensionFilter = undefined;
    paging.headerFilters = paging.headerFilters?.filter(({ field }) => view(field));
    if (paging.headerSort && !view(paging.headerSort.field)) paging.headerSort = undefined;
    search();
  }
  const rows = ref<ProgressRow[]>([]),
    total = ref(0),
    selected = ref<ProgressRow[]>([]);
  const detail = ref<InstanceType<typeof ProgressDetail>>();
  const notesFirst = ref(false);
  const list = useRecordList(() => rows.value, {
    disabled: () => loading.value || busy.value || selected.value.length > 1,
    isOpen: () => !!selected.value.length,
    beforeLeave: () => detail.value?.requestClose() ?? true,
    open: (row) => {
      notesFirst.value = false;
      selected.value = [row];
    },
  });
  const first = [
    'orderNo',
    'itemName',
    'reviewed',
    'supplierName',
    'dueDate',
    'pendingQty',
    'delayDays',
    'quantity',
    'unitName',
    'deliveredQty',
    'receivedQty',
    'inspectedQty',
    'qualifiedQty',
    'netQty',
    'shares',
  ];
  const base = computed<TableColumn[]>(() => {
    const keys = Array.from(new Set([...first, ...Object.keys(titles)])).filter(view);
    const built = keys.map((key) => ({
      dataIndex: key,
      title: titles[key as keyof typeof titles],
      width:
        key === 'shares'
          ? 300
          : ['reviewTime', 'orderNo', 'itemName', 'supplierName', 'productionNo', 'requisitionNo'].includes(key) || key.startsWith('remark')
          ? 190
          : key === 'delayDays'
          ? 150
          : 122,
      align: Object.hasOwn(quantities, key) || key === 'delayDays' ? 'right' : undefined,
      headerQuery: ['accessoryFlag', 'reviewed'].includes(key) ? 'resize' : true,
    }));
    return [...built, ...(source.value ? extensions.value?.columns || [] : [])];
  });
  const columnKey = computed(() => [kind.value, ...base.value.map((c) => c.dataIndex)].join('/'));
  const columns = ref<TableColumn[]>([]);
  function setColumns(next: TableColumn[]) {
    columns.value = next.filter((c) => base.value.some((col) => col.dataIndex === c.dataIndex));
  }
  watch(columnKey, () => setColumns(base.value), { immediate: true });
  let generation = 0;
  async function refresh() {
    if (busy.value || (selected.value.length && !(await detail.value?.requestClose()))) return;
    const token = ++generation,
      session = captureSession();
    const current = () => token === generation && isCurrentSession(session) && rights.allowed();
    list.clear();
    list.locate(undefined);
    failed.value = false;
    loading.value = false;
    rows.value = [];
    total.value = 0;
    if (!rights.allowed() || !base.value.length || !applied.value) return;
    const query = queryFor({ ...applied.value, ...paging }, rights);
    loading.value = true;
    try {
      const { data } = await progressApi.page(query);
      if (!current()) return;
      total.value = Number(data.total);
      const last = Math.max(1, Math.ceil(total.value / paging.pageSize));
      if (paging.pageNum > last) {
        paging.pageNum = last;
        await refresh();
        return;
      }
      rows.value = data.list;
      applied.value = query;
    } catch {
      if (!current()) return;
      failed.value = true;
      errorReporter.captureError(new Error('采购明细进度查询失败'));
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  function search() {
    if (busy.value || selected.value.length) return;
    paging.pageNum = 1;
    applied.value = queryFor(
      {
        ...draft.value,
        ...paging,
        orderId: orderId.value,
        reviewed: reviewState.value ? reviewState.value === 'done' : undefined,
        accessoryFlag: kind.value === 'all' ? undefined : kind.value,
        pending: draft.value.pending || undefined,
        overdue: draft.value.overdue || undefined,
        dateStart: dates.value?.[0],
        dateEnd: dates.value?.[1],
      },
      rights
    );
    void refresh();
  }
  function reset() {
    reviewState.value = undefined;
    draft.value = {};
    dates.value = null;
    kind.value = 'all';
    paging.headerSort = undefined;
    paging.headerFilters = [];
    search();
  }
  function page(num: number, size: number) {
    if (blocked.value) return;
    paging.pageNum = paging.pageSize === size ? num : 1;
    paging.pageSize = size;
    void refresh();
  }
  async function exportExcel() {
    if (blocked.value || exporting.value || !total.value || !rights.can('export') || !applied.value) return;
    exporting.value = true;
    try {
      await progressApi.exportExcel(queryFor({ ...applied.value, pageNum: 1 }, rights));
    } catch {
      errorReporter.captureError(new Error('采购明细进度导出失败'));
    } finally {
      exporting.value = false;
    }
  }

  const actions = computed(() => (['remark', 'review', 'unreview'] as const).filter(rights.authorized));
  const reason = (op: Operation) => blockedReason(op, list.targets, rights);
  async function act(op: Operation) {
    if (blocked.value || reason(op)) return;
    if (op === 'remark') {
      if (list.single) list.locate(list.single.id);
      notesFirst.value = true;
      selected.value = [...list.targets];
      return;
    }
    await submit(op, [...list.targets]);
  }
  async function submit(op: Operation, targets: ProgressRow[], notes?: Record<string, Notes>) {
    if (busy.value || loading.value || blockedReason(op, targets, rights)) return;
    busy.value = true;
    const session = captureSession(),
      token = generation;
    const current = () => token === generation && isCurrentSession(session) && rights.allowed();
    let reload = false;
    try {
      if (op !== 'remark') {
        const confirmed = await new Promise<boolean>((resolve) =>
          Modal.confirm({
            title: '确认' + operations[op] + ' ' + targets.length + ' 条采购明细？',
            content: op === 'review' ? '复核后将锁定跟进备注，不会更改库存。' : '取消复核后，有修改权限的人员可以继续填写跟进备注。',
            okText: operations[op],
            cancelText: '取消',
            onOk: () => {
              resolve(true);
            },
            afterClose: () => resolve(false),
          })
        );
        if (!confirmed) return;
      }
      if (!current()) return;
      const params = updates(op, targets, rights, notes);
      if (!params.length) return;
      await progressApi[op](params);
      if (!current()) return;
      message.success('已' + operations[op] + ' ' + params.length + ' 条');
      reload = true;
    } catch (error) {
      if (!current()) return;
      // 业务校验失败保留输入。网络结果不明时退出并重新查询，禁止盲目重放。
      reload = !(error && typeof error === 'object' && 'data' in error);
    } finally {
      busy.value = false;
      if (reload && current()) {
        selected.value = [];
        await refresh();
      }
    }
  }

  let active = true;
  let changingSource = false;
  async function syncOrder(force = false) {
    if (!active || route.path !== '/business/progress/list') return;
    const raw = route.query.orderId,
      id = typeof raw === 'string' && /^\d{1,19}$/.test(raw) ? raw : undefined;
    if (!force && id === orderId.value) return;
    if (busy.value || changingSource) return;
    if (selected.value.length) {
      changingSource = true;
      try {
        // 缓存页重新激活时先等 RecordPanel 恢复，确认草稿后再切换来源。
        await nextTick();
        const closed = await detail.value?.requestClose();
        if (!active || route.path !== '/business/progress/list') return;
        if (!closed) {
          await router.replace({ path: '/business/progress/list', query: { orderId: orderId.value } });
          return;
        }
      } finally {
        changingSource = false;
      }
      if (route.query.orderId !== raw) {
        void syncOrder();
        return;
      }
    }
    orderId.value = id;
    reset();
  }
  function allOrders() {
    void router.replace({ path: '/business/progress/list' });
  }
  watch([() => route.query.orderId, busy], () => syncOrder());
  onActivated(() => {
    active = true;
    syncOrder(!applied.value);
  });
  onDeactivated(() => {
    active = false;
  });
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, rights.allowed],
    () => {
      ++generation;
      sessionKey.value++;
      selected.value = [];
      rows.value = [];
      applied.value = undefined;
      total.value = 0;
      loading.value = false;
      busy.value = false;
      orderId.value = undefined;
      syncOrder(true);
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    ++generation;
  });
</script>
<style scoped>
  .progress {
    min-width: 0;
    container-type: inline-size;
  }
  .hint {
    font-size: 13px;
    color: var(--di-secondary);
    overflow-wrap: anywhere;
  }
  .metric {
    font-variant-numeric: tabular-nums;
  }
  .emphasis,
  .late {
    font-weight: 600;
  }
  .late {
    color: var(--di-danger);
  }
  .query-form-item :deep(.ant-picker-range) {
    width: min(266px, 100%);
  }
  .query-form-item :deep(.ant-input-affix-wrapper) {
    width: min(240px, 100%);
  }
  @container (max-width:540px) {
    .docked > .query-form,
    .docked .table-btn-block {
      display: none;
    }
    .hint {
      display: none;
    }
  }
</style>
