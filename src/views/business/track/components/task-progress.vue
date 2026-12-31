<template>
  <div class="table-btn-block">
    <a-form class="table-operate-block query-form" :model="query">
      <a-row class="query-form-row">
        <a-form-item v-if="view('overdue')" class="query-form-item">
          <a-checkbox v-model:checked="query.overdue" @change="search">仅逾期未完</a-checkbox>
        </a-form-item>
        <SourceFilter ref="extensions" module="orderTask" :value="query.extensionFilter" @apply="source" />
      </a-row>
      <span>按当前订单查看有权办理或查阅的任务</span>
    </a-form>
    <div class="table-setting-block">
      <TableOperator
        :key="columnKey"
        :table-id="TABLE_ID_CONST.BUSINESS.ORDER_TRACK_TASK"
        :model-value="columns"
        :show-fullscreen="false"
        :refresh="load"
        @update:model-value="setColumns"
      />
    </div>
  </div>
  <a-alert v-if="failed" type="error" message="无法读取该订单的任务，请核对订单和任务的授权范围" show-icon />
  <a-empty v-else-if="!columns.length" description="暂无可见列，请检查列设置及任务权限" />
  <RecordTable
    v-else
    row-key="id"
    size="small"
    bordered
    :columns="columns"
    :query="query"
    :pagination="false"
    :scroll="{ x: 'max-content' }"
    :data-source="rows"
    :loading="busy"
    @query-change="search"
  >
    <template #bodyCell="{ column, record, text }">
      <a v-if="column.dataIndex === 'number' && text" @click.stop="openTask(record)">{{ text }}</a>
      <a-tag v-else-if="column.dataIndex === 'status' && text" :color="stateColor(text)">{{ stateName(text) }}</a-tag>
      <template v-else-if="column.dataIndex === 'overdue'">{{ text == null ? '—' : text ? '已逾期' : '否' }}</template>
      <template v-else-if="dynamicKeys.has(column.dataIndex)">{{ extensions?.display(column.dataIndex, record) || '—' }}</template>
      <template v-else>{{ text ?? '—' }}</template>
    </template>
  </RecordTable>
  <div v-if="!failed && columns.length" class="query-table-page">
    <a-pagination
      :current="query.pageNum"
      :page-size="query.pageSize"
      :page-size-options="PAGE_SIZE_OPTIONS"
      :total="total"
      :show-total="showTableTotal"
      :disabled="busy"
      show-size-changer
      @change="page"
    />
  </div>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { referenceId } from '/@/components/business/workforce/references';
  import { taskApi } from '/@/api/business/tasks/tasks-api';
  import { labels, displayKey, states, colors, taskAccess, type Field, type Task, type TaskQuery } from '/@/api/business/tasks/tasks-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import SourceFilter from '/@/components/business/design/source-filter.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { provideHeaderFilters } from '/@/components/framework/record-list/header-filters';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';

  const props = defineProps<{ orderId: string }>();
  const emit = defineEmits<{ open: [id: string] }>();
  const user = useUserStore();
  const { view } = taskAccess(user);
  const stateColor = (status: keyof typeof states) => colors[status];
  const stateName = (status: keyof typeof states) => states[status] || '—';
  // 明细筛选与外层生产订单条件隔离。
  provideHeaderFilters();
  const extensions = ref<InstanceType<typeof SourceFilter>>();
  const dynamic = computed(() => extensions.value?.columns || []);
  const dynamicKeys = computed(() => new Set(dynamic.value.map((item) => item.dataIndex)));
  const keys: Field[] = ['number', 'milestoneId', 'title', 'assigneeId', 'status', 'dueDate', 'overdue', 'receivedAt', 'completedAt', 'remark', 'result'];
  const base = computed<TableColumn[]>(() => [
    ...keys.filter(view).map((key) => ({
      title: labels[key],
      dataIndex: displayKey[key] || key,
      width: ['status', 'overdue', 'dueDate'].includes(key) ? 120 : 180,
      headerQuery: displayKey[key] || key === 'overdue' ? 'resize' : true,
    })),
    ...dynamic.value,
  ]);
  const columnKey = computed(() => base.value.map((column) => column.dataIndex).join('/'));
  const columns = ref<TableColumn[]>([]);
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (column) => base.value.some((item) => item.dataIndex === column.dataIndex));
  }
  watch(columnKey, () => setColumns(base.value), { immediate: true });
  const query = reactive<TaskQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const rows = ref<Task[]>([]);
  const busy = ref(false);
  const failed = ref(false);
  let sequence = 0;
  let session = captureSession();
  function openTask(row: Task) {
    if (busy.value || !isCurrentSession(session) || !view('number') || !view('productionId') || !rows.value.includes(row) ||
      !referenceId(row.id) || row.productionId !== props.orderId) return;
    emit('open', row.id);
  }
  // 按原任务接口逐页核验来源、责任人、节点和范围。切单后旧请求不得写回。
  async function load() {
    const token = ++sequence;
    session = captureSession();
    const productionId = referenceId(props.orderId);
    const current = () => sequence === token && isCurrentSession(session) && productionId === props.orderId && view('productionId');
    rows.value = [];
    total.value = 0;
    failed.value = false;
    busy.value = false;
    if (!productionId || !current()) return;
    busy.value = true;
    try {
      const { data } = await taskApi.page({ ...query, productionId });
      if (!current()) return;
      if (!Array.isArray(data?.list) || data.list.some((row) => !referenceId(row?.id) || row.productionId !== productionId)) {
        failed.value = true;
        return;
      }
      rows.value = data.list;
      total.value = data.total;
    } catch {
      if (current()) failed.value = true;
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  function page(num: number, size: number) {
    query.pageNum = query.pageSize === size ? num : 1;
    query.pageSize = size;
    void load();
  }
  function search() {
    page(1, query.pageSize);
  }
  function source(filter?: string) {
    query.extensionFilter = filter;
    search();
  }
  const revision = ref(0);
  watch([() => props.orderId, () => user.loginStamp, () => user.permissionVersion,
    () => ['productionId' as const, ...keys].filter(view).join(',')], () => {
    ++sequence;
    rows.value = [];
    total.value = 0;
    query.overdue = undefined;
    query.extensionFilter = undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    ++revision.value;
  }, { flush: 'sync' });
  watch(revision, search, { immediate: true });
  onBeforeUnmount(() => {
    rows.value = [];
    ++sequence;
  });
</script>
<style scoped>
  .table-operate-block.query-form {
    margin: 0;
    padding: 0;
  }
  .query-form-row {
    min-width: 0;
    row-gap: 8px;
  }
  .query-form-row :deep(.query-form-item) {
    margin-block: 0;
  }
</style>
