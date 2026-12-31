<template>
  <a-button v-if="available" :disabled="disabled || !orderId" :loading="loading" @click="show">节点跟踪</a-button>
  <a-modal v-if="available && open" open :title="'节点跟踪 · ' + orderNumber" :width="1050" :footer="null" @cancel="close">
    <ReferenceValues source="sampleOrder" label="样品订单" :id="orderId" :enabled="open && available && !!orderId" />
    <div class="track-summary">
      <a-typography-text type="secondary">
        {{ splitTasks ? '已关联任务按样单配码行、排期任务、节点和员工列示。' : '按节点和员工汇总可见的已审排期和进度。' }}
        件数达成率按上报件数除以计划件数计算，关单仍以人工填报的进度为准。
      </a-typography-text>
      <a-checkbox v-model:checked="overdueOnly" @change="page.current = 1">仅看逾期（{{ overdueCount }}）</a-checkbox>
    </div>
    <RecordTable
      :table-id="TABLE_ID_CONST.EMBEDDED.SAMPLE_PROGRESS_TRACK"
      :columns="columns"
      :data-source="visibleRows"
      :local-page="page"
      row-key="id"
      :pagination="false"
      bordered
      size="small"
      :scroll="{ x: 'max-content', y: 'max(160px, calc(100dvh - 360px))' }"
      @query-change="page.current = 1"
      @local-total="total = $event"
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
  import { canReadScheduleLine } from '/@/api/business/sample/task-source';
  import type { DocumentRow } from '/@/api/business/sample/sample-api';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ kind: 'order' | 'progress' | 'schedule'; selected?: DocumentRow; disabled: boolean }>();
  const user = useUserStore();
  const available = computed(() => user.permissionsReady && canTrackProgress(user));
  const orderNumber = computed(() => (props.kind === 'order' ? props.selected?.number : props.selected?.sourceName));
  const orderId = computed(() => {
    const selected = props.selected;
    if (!selected || !orderNumber.value || (props.kind === 'order' && selected.status !== 'APPROVED')) return;
    const id = props.kind === 'order' ? selected.id : selected.sourceId;
    return typeof id === 'string' ? id : undefined;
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
    { title: '计划开始', dataIndex: 'startDate', width: 125 },
    { title: '计划结束', dataIndex: 'endDate', width: 125 },
    { title: '计划件数', dataIndex: 'plannedQuantity', width: 108, headerCompare: compareNumber },
    { title: '上报件数', dataIndex: 'reportedQuantity', width: 108, headerCompare: compareNumber },
    { title: '件数达成率', dataIndex: 'attainment', width: 120, headerCompare: compareNumber },
    { title: '最近报工', dataIndex: 'lastReportDate', width: 125 },
    { title: '执行情况', dataIndex: 'state', width: 112 },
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
      if (!splitTasks.value || !row.orderLineName || !row.scheduleLineName) {
        delete visible.orderLineName;
        delete visible.scheduleLineName;
      }
      return visible;
    })
  );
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
    rows.value = [];
  }
  watch([available, orderId, () => props.selected, () => user.permissionVersion, () => user.fieldPermissionMap], close, { flush: 'sync' });
  onBeforeUnmount(close);
  async function show() {
    const id = orderId.value;
    if (!id || props.disabled || !available.value || loading.value) return;
    const session = captureSession();
    const ticket = ++request;
    loading.value = true;
    try {
      const { data } = await trackProgress(id);
      if (ticket !== request || !isCurrentSession(session) || !available.value || id !== orderId.value || props.disabled) return;
      rows.value = data;
      page.current = 1;
      overdueOnly.value = false;
      open.value = true;
    } finally {
      if (ticket === request) loading.value = false;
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
