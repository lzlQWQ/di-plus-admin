<template>
  <a-button v-if="available" :disabled="disabled || !orderId" :loading="loading" @click="show()">节点跟踪</a-button>
  <a-modal v-if="available && open" open :title="'节点跟踪 · ' + orderNumber" :width="1050" :footer="null" @cancel="close">
    <ReferenceValues source="sampleOrder" label="样品订单" :id="orderId" :enabled="open && available && !!orderId" />
    <div class="track-summary">
      <a-typography-text v-if="daily" type="secondary">
        仅列已审进度单的报工行，按业务日从新到旧排列。筛选日期后不含未注明业务日的记录。
      </a-typography-text>
      <a-typography-text v-else type="secondary">
        {{ splitTasks ? '已关联任务按样单配码行、排期任务、节点和员工列示。' : '按节点和员工汇总可见的已审排期和进度。' }}
        件数达成率按上报件数除以计划件数计算，关单仍以人工填报的进度为准。
      </a-typography-text>
      <a-space wrap>
        <a-checkbox v-if="!daily" v-model:checked="overdueOnly" @change="page.current = 1">仅看逾期（{{ overdueCount }}）</a-checkbox>
        <template v-else>
          <a-range-picker v-model:value="dates" aria-label="报工业务日" value-format="YYYY-MM-DD" @change="page.current = 1" />
          <a-typography-text strong>筛选合计 {{ reportTotal }} 件</a-typography-text>
        </template>
        <a-button v-if="canDetail" :disabled="loading" @click="show(!daily)">{{ daily ? '返回汇总' : '逐次报工' }}</a-button>
        <a-button :loading="loading" @click="show(daily)">刷新</a-button>
      </a-space>
    </div>
    <RecordTable
      v-if="!loading"
      :key="daily ? 'daily' : 'groups'"
      :table-id="daily ? TABLE_ID_CONST.EMBEDDED.SAMPLE_PROGRESS_REPORTS : TABLE_ID_CONST.EMBEDDED.SAMPLE_PROGRESS_TRACK"
      :columns="columns"
      :data-source="daily ? dailyRows : visibleRows"
      :local-page="page"
      row-key="id"
      :pagination="false"
      bordered
      size="small"
      :scroll="{ x: 'max-content', y: 'max(160px, calc(100dvh - 360px))' }"
      @query-change="page.current = 1"
      @local-total="total = $event"
      @local-rows="sumReports"
    >
      <template #bodyCell="{ column, record }">
        <a-tag v-if="column.dataIndex === 'state'" :color="record.overdue ? 'red' : undefined">{{ record.state }}</a-tag>
        <template v-else-if="column.dataIndex === 'attainment'">{{ record.attainment == null ? '—' : displayDecimal(record.attainment) + '%' }}</template>
        <template v-else-if="column.dataIndex.endsWith('Quantity')">{{ displayDecimal(record[column.dataIndex]) }}</template>
        <template v-else>{{ record[column.dataIndex] ?? '—' }}</template>
      </template>
    </RecordTable>
    <div class="query-table-page">
      <a-pagination
        :current="page.current"
        :page-size="page.pageSize"
        :total="total"
        :page-size-options="PAGE_SIZE_OPTIONS"
        :show-total="showTableTotal"
        show-size-changer
        show-quick-jumper
        show-less-items
        @change="changePage"
      />
    </div>
  </a-modal>
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { canTrackProgress, trackProgress, type ProgressRow } from '/@/api/business/sample/repair';
  import { message } from 'ant-design-vue';
  import { canReadScheduleLine, taskId } from '/@/api/business/sample/task-source';
  import type { DocumentRow } from '/@/api/business/sample/sample-api';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ kind: 'order' | 'progress' | 'schedule'; selected?: DocumentRow; disabled: boolean }>();
  const user = useUserStore();
  const available = computed(() => user.permissionsReady && !user.permissionRefreshing && canTrackProgress(user));
  const canDetail = computed(() => available.value && canTrackProgress(user, true));
  const daily = ref(false);
  const dates = ref<[string, string] | null>();
  const reportTotal = ref('0');
  const orderNumber = computed(() => (props.kind === 'order' ? props.selected?.number : props.selected?.sourceName));
  const orderId = computed(() => {
    const selected = props.selected;
    if (!selected || !orderNumber.value || (props.kind === 'order' && selected.status !== 'APPROVED')) return;
    const id = props.kind === 'order' ? selected.id : selected.sourceId;
    return taskId(id) ? id : undefined;
  });
  const splitTasks = computed(() => canReadScheduleLine(user, true) &&
    rows.value.some((row) => !!row.orderLineName && !!row.scheduleLineName));
  const columns = computed(() => [
    ...(splitTasks.value ? [
      { title: '样单配码行', dataIndex: 'orderLineName', width: 216 },
      { title: '排期任务行', dataIndex: 'scheduleLineName', width: 168 },
    ] : []),
    { title: '节点', dataIndex: 'nodeName', width: 105 },
    { title: '员工', dataIndex: 'employeeName', width: 105 },
    ...(daily.value ? [
      { title: '业务日', dataIndex: 'date', width: 125 },
      { title: '进度单号', dataIndex: 'number', width: 164 },
      { title: '原行序', dataIndex: 'seq', width: 92, headerCompare: compareNumber },
      { title: '本次件数', dataIndex: 'reportedQuantity', width: 108, headerCompare: compareNumber },
    ] : [
      { title: '计划开始', dataIndex: 'startDate', width: 125 },
      { title: '计划结束', dataIndex: 'endDate', width: 125 },
      { title: '计划件数', dataIndex: 'plannedQuantity', width: 108, headerCompare: compareNumber },
      { title: '上报件数', dataIndex: 'reportedQuantity', width: 108, headerCompare: compareNumber },
      { title: '件数达成率', dataIndex: 'attainment', width: 120, headerCompare: compareNumber },
      { title: '最近报工', dataIndex: 'lastReportDate', width: 125 },
      { title: '执行情况', dataIndex: 'state', width: 112 },
    ]),
  ]);
  const open = ref(false);
  const loading = ref(false);
  const overdueOnly = ref(false);
  const rows = ref<ProgressRow[]>([]);
  const total = ref(0);
  const page = reactive({ current: 1, pageSize: PAGE_SIZE });
  const overdueCount = computed(() => rows.value.filter((row) => row.overdue).length);
  const visibleRows = computed(() =>
    rows.value.filter((row) => !overdueOnly.value || row.overdue).map((row) => {
      const delta = compareNumber(row.reportedQuantity, row.plannedQuantity);
      const state = row.attainment == null ? '无可见排期' : row.overdue ? '逾期' : delta === 0 ? '已达量' : delta === 1 ? '超计划' : row.lastReportDate ? '进行中' : '待报工';
      const visible = { ...row, state };
      delete visible.reports;
      if (!splitTasks.value || !row.orderLineName || !row.scheduleLineName) {
        delete visible.orderLineName;
        delete visible.scheduleLineName;
      }
      return visible;
    })
  );
  // 每条进度行只使用本身的件数，整组计划或上报总量不能重复展开参与计算。
  const dailyRows = computed(() => {
    if (!daily.value || !canDetail.value) return [];
    const [start, end] = dates.value ?? [];
    return rows.value.flatMap((row) => {
      const task = splitTasks.value && row.orderLineName && row.scheduleLineName
        ? { orderLineName: row.orderLineName, scheduleLineName: row.scheduleLineName }
        : {};
      return (row.reports ?? [])
        .filter(({ date }) => (!start && !end) || (!!date && (!start || date >= start) && (!end || date <= end)))
        .map(({ id, date, number, seq, quantity }) => ({
          id, date, number, seq, reportedQuantity: quantity, nodeName: row.nodeName, employeeName: row.employeeName, ...task,
        }));
    }).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || (a.number ?? '').localeCompare(b.number ?? '') ||
      (a.seq ?? Infinity) - (b.seq ?? Infinity) || a.id.localeCompare(b.id));
  });
  // RecordTable 在表头筛选后、分页前回传全部命中行。只在报工明细模式下展示筛选合计。
  function sumReports(items: { reportedQuantity: string }[]) {
    reportTotal.value = daily.value && canDetail.value
      ? items.reduce((sum, item) => sum + BigInt(item.reportedQuantity), 0n).toString()
      : '0';
  }
  // 不把旧版本的汇总响应误认为零报工，原行键、逐笔件数和组内汇总必须同时有效。
  function completeReports(data: ProgressRow[]) {
    const ids = new Set<string>();
    return data.every((row) => {
      if (!Array.isArray(row.reports)) return false;
      let count = 0n;
      for (const item of row.reports) {
        if (!item || !taskId(item.id) || ids.has(item.id) || typeof item.quantity !== 'string' || !/^\d+$/.test(item.quantity)) return false;
        ids.add(item.id);
        count += BigInt(item.quantity);
      }
      return count.toString() === row.reportedQuantity;
    });
  }
  function changePage(current: number, pageSize: number) {
    Object.assign(page, { current, pageSize });
  }
  watch(() => PAGE_SIZE_OPTIONS.join(','), () => {
    if (!PAGE_SIZE_OPTIONS.includes(String(page.pageSize))) changePage(1, PAGE_SIZE);
  });
  let request = 0;
  function close() {
    ++request;
    open.value = false;
    loading.value = false;
    reset();
    daily.value = false;
  }
  function reset() {
    rows.value = [];
    dates.value = undefined;
    total.value = 0;
    reportTotal.value = '0';
    page.current = 1;
    overdueOnly.value = false;
  }
  watch([available, canDetail, orderId, () => props.selected, () => props.disabled, () => user.permissionVersion, () => user.fieldPermissionMap],
    close, { flush: 'sync' });
  onBeforeUnmount(close);
  async function show(details = false) {
    const id = orderId.value;
    if (!id || props.disabled || !available.value || loading.value || (details && !canDetail.value)) return;
    const session = captureSession();
    const ticket = ++request;
    loading.value = true;
    reset();
    let accepted = false;
    try {
      const { data } = await trackProgress(id, details);
      if (ticket !== request || !isCurrentSession(session) || !available.value || id !== orderId.value || props.disabled) return;
      if (details && !canDetail.value) return;
      if (!Array.isArray(data) || (details && !completeReports(data))) {
        message.warning('未取得完整的报工记录，请刷新后重试');
        return;
      }
      daily.value = details;
      rows.value = data;
      open.value = true;
      accepted = true;
    } finally {
      // 换单、撤权、失败及旧响应均不能把上一次的明细留在窗口中。
      if (ticket === request) {
        if (accepted) loading.value = false;
        else close();
      }
    }
  }
</script>
<style scoped>
  .track-summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 12px 0;
  }
</style>
