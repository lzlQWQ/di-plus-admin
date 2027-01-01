<template>
  <section v-if="can('query')" :key="sessionKey" class="task-list">
    <a-tabs v-if="approvals().length || copies().length" v-model:active-key="tab" size="small">
      <a-tab-pane key="tasks" tab="订单任务" :disabled="approvalList?.editing" />
      <a-tab-pane v-if="approvals().length" key="approval" tab="审批待办" :disabled="blocked || editing" />
      <a-tab-pane v-if="copies().length" key="copies" tab="抄送我的" :disabled="blocked || editing" />
    </a-tabs>
    <TaskApproval
      v-if="tab !== 'tasks' && source"
      ref="approvalList"
      :key="tab + ':' + source"
      :kind="source"
      :copied="tab === 'copies'"
      @change="chosenSource = $event"
    />
    <template v-else>
      <a-form class="query-form" :model="query" :disabled="editing" @finish="search">
        <a-row class="query-form-row">
          <a-form-item v-if="view('status')" class="query-form-item">
            <a-radio-group v-model:value="query.status" aria-label="任务状态" button-style="solid" @change="search">
              <a-radio-button value="">全部</a-radio-button>
              <a-radio-button v-for="(name, key) in states" :key="key" :value="key">{{ name }}</a-radio-button>
            </a-radio-group>
          </a-form-item>
          <a-form-item v-if="view('number')" class="query-form-item">
            <a-input v-model:value.trim="query.number" placeholder="任务单号" aria-label="任务单号" :maxlength="32" allow-clear />
          </a-form-item>
          <a-form-item v-if="rights.canSelect()" class="query-form-item">
            <CommonSelect
              v-model:value="query.productionId"
              type="taskProduction"
              remote-search
              width="200px"
              placeholder="生产订单"
              aria-label="生产订单"
              :disabled="editing"
              @change="search"
            />
          </a-form-item>
          <a-form-item v-else-if="view('productionId') && query.productionId" class="query-form-item">
            <a-button @click="reset">清除订单限定</a-button>
          </a-form-item>
          <a-form-item v-if="view('dueDate')" label="截止日期" class="query-form-item">
            <a-range-picker v-model:value="dates" value-format="YYYY-MM-DD" @change="changeDate" />
          </a-form-item>
          <a-form-item class="query-form-item">
            <a-checkbox v-model:checked="query.mine" @change="search">只看我的</a-checkbox>
            <a-checkbox v-if="view('overdue')" v-model:checked="query.overdue" @change="search">仅逾期</a-checkbox>
            <a-button v-if="view('overdue') && mineOverdue" type="link" danger :disabled="blocked" @click="showOverdue">
              本人逾期 {{ mineOverdue }} 条
            </a-button>
          </a-form-item>
          <FilterPins />
          <a-form-item class="query-form-item">
            <a-space wrap>
              <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
              <a-button @click="reset"><ReloadOutlined />重置</a-button>
              <a-button v-if="searchable.length" type="link" :aria-expanded="expanded" @click="expanded = !expanded">
                动态筛选{{ activeCount ? '（' + activeCount + '）' : '' }}<UpOutlined v-if="expanded" /><DownOutlined v-else />
              </a-button>
              <FilterSettings :base="baseFilters" @apply="applyDefaults" />
            </a-space>
          </a-form-item>
        </a-row>
        <FieldFilters v-show="expanded" inline-pins @change="query.extensionFilter = $event" />
      </a-form>
      <a-card size="small" :bordered="false">
        <div class="table-btn-block">
          <div class="table-operate-block">
            <a-button
              v-if="can('add') && can('assign')"
              type="primary"
              :disabled="blocked || editing || !rights.create()"
              :title="!rights.create() ? '请检查生产订单、责任人、任务名称及截止日期的字段授权' : undefined"
              @click="create"
              ><PlusOutlined />新建</a-button
            >
            <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">详情</a-button>
            <TaskStock
              v-if="view('warehouseId') && view('status') && (can('warehouse') || can('issue') || can('receipt'))"
              ref="stock"
              :rows="list.targets"
              :refresh-rows="refreshStockRows"
              :disabled="blocked || editing"
              @reload-list="refreshStockRows"
            />
            <a-button v-for="op in operations" :key="op" :danger="op === 'cancel'" :disabled="!executable(op)" @click="execute(op)">
              {{ list.targets.length > 1 && batchAction(op) ? '批量' : '' }}{{ actions[op] }}
            </a-button>
            <span v-if="list.selected.length > 50">每批最多选择 50 条任务</span>
            <span v-else-if="list.selected.length > 1 && operations.includes('complete')">批量完成须为同一周期节点</span>
            <a-button v-if="can('history') && view('status')" :disabled="blocked || editing || !list.single" @click="history">变更记录</a-button>
            <a-button
              v-if="can('export') && view('productionId')"
              v-privilege="'order:task:export'"
              :loading="exporting"
              :disabled="blocked || !applied || !total"
              @click="exportExcel"
              ><DownloadOutlined />导出</a-button
            >
            <CompanyTools
              ref="company"
              module="orderTask"
              :targets="list.targets"
              :columns="columns"
              :rows="rows"
              inline-values
              :unsaved="editing || blocked"
              @changed="refresh"
            />
          </div>
          <div class="table-setting-block">
            <TableOperator
              v-if="base.length"
              :key="columnKey"
              :table-id="TABLE_ID_CONST.BUSINESS.ORDER_TASK"
              :model-value="columns"
              :refresh="refresh"
              @update:model-value="setColumns"
              @columns-state="referenceSettingsChanged"
            />
          </div>
        </div>
        <a-alert v-if="failed" type="error" show-icon message="任务加载失败，请重新查询" />
        <a-empty v-else-if="!base.length" description="请申请任务字段查看权限" />
        <a-empty v-else-if="!(company?.arranged ?? columns).length" description="请在列设置中恢复已隐藏的列" />
        <RecordTable
          ref="table"
          v-else
          v-bind="list.table"
          row-key="id"
          :columns="personalListColumns"
          :data-source="rows"
          :query="query"
          :loading="loading"
          :pagination="false"
          :scroll="{ x: 'max-content' }"
          size="small"
          bordered
          @query-change="search"
        >
          <template #bodyCell="{ column, record, text }">
            <a v-if="column.dataIndex === 'number' && text" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
            <a-tag v-else-if="column.dataIndex === 'status' && text" :color="statusColor(record)">{{ statusName(record) }}</a-tag>
            <a-tag v-else-if="column.dataIndex === 'overdue' && text != null" :color="text ? 'error' : 'default'">{{ text ? '已逾期' : '否' }}</a-tag>
            <template v-else-if="baseKeys.has(column.dataIndex)">{{ text ?? '—' }}</template>
          </template>
          <template #emptyText>暂无符合条件的订单任务</template>
        </RecordTable>
        <div class="query-table-page">
          <span class="record-count">已选 {{ list.selected.length }} 条</span>
          <a-pagination
            :current="query.pageNum"
            :page-size="query.pageSize"
            :total="total"
            :disabled="blocked || editing"
            show-less-items
            show-size-changer
            show-quick-jumper
            :page-size-options="PAGE_SIZE_OPTIONS"
            :show-total="showTableTotal"
            @change="page"
          />
        </div>
      </a-card>
      <TaskForm ref="editor" :navigation="list.navigation" @reload-list="reloadTask" />
      <a-modal
        v-if="batch"
        open
        :title="'批量' + actions[batch] + '订单任务'"
        :ok-text="'确认' + actions[batch]"
        :ok-button-props="{ disabled: !!batchReceipt }"
        :cancel-text="batchReceipt ? '关闭' : '取消'"
        :confirm-loading="working"
        :cancel-button-props="{ disabled: working }"
        :mask-closable="false"
        :closable="!working"
        @ok="submitBatch"
        @cancel="!working && closeBatch()"
      >
        <p v-if="batchReceipt" role="status">{{ batchReceipt }}</p>
        <p v-else>确认{{ actions[batch] }}已选的 {{ batchRows.length }} 条任务？其中任一条无法办理时，本批全部取消。</p>
        <p v-if="batch === 'remind'">每条任务都会向当前责任人发送一条站内提醒。</p>
        <a-form-item v-if="!batchReceipt && batch === 'complete' && rights.write('result')" label="共同完成说明">
          <a-textarea v-model:value="result" :maxlength="500" :rows="3" show-count :disabled="working" />
        </a-form-item>
      </a-modal>
      <a-modal v-model:open="historyOpen" title="变更记录" :footer="null">
        <a-list class="history-events" :data-source="events" size="small" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }">
          <template #renderItem="{ item }">
            <a-list-item>
              <strong>{{ item.operation }}</strong>
              <span class="event-time">{{ item.occurTime }}</span>
            </a-list-item>
          </template>
        </a-list>
      </a-modal>
    </template>
  </section>
  <a-alert v-else-if="user.permissionsReady" type="warning" show-icon message="请申请订单任务查询权限" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, ref, reactive, watch, nextTick, onActivated, onBeforeUnmount, defineAsyncComponent } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { message } from 'ant-design-vue';
  import { DownOutlined, UpOutlined, SearchOutlined, ReloadOutlined, PlusOutlined, DownloadOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList, type RecordTableHandle } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import { useUsageLink } from '/@/components/business/product/usage-link';
  import { taskApi } from '/@/api/business/tasks/tasks-api';
  import type { Kind } from '/@/api/business/order/order-api';
  import {
    taskAccess,
    taskPath,
    taskId,
    states,
    colors,
    displayKey,
    labels,
    fields,
    actions,
    batchAction,
    batchPatch,
    type BatchAction,
    commands,
    type Action,
    type TaskQuery,
    type Task,
  } from '/@/api/business/tasks/tasks-model';
  import type { Id } from '/@/types/id';
  import TaskForm from './form.vue';
  import TaskApproval from './components/task-approval.vue';

  defineOptions({ name: 'OrderTaskList' });
  const TaskStock = defineAsyncComponent(() => import('/@/views/business/tasks/components/task-stock.vue'));
  const stock = ref<{ active: boolean }>();
  const statusColor = (row: Task) => (row.status ? colors[row.status] : undefined);
  const statusName = (row: Task) => (row.status ? states[row.status] : '—');
  const router = useRouter(),
    route = useRoute();
  const user = useUserStore(),
    rights = taskAccess(user),
    { can, view, approvals, copies } = rights;
  const approvalList = ref<InstanceType<typeof TaskApproval>>();
  const tab = ref('tasks');
  const chosenSource = ref<Kind>();
  const source = computed(() => {
    const options = tab.value === 'copies' ? copies() : approvals();
    return chosenSource.value && options.includes(chosenSource.value) ? chosenSource.value : options[0];
  });
  const sessionKey = ref(0);
  const { searchable, activeCount, filters, schema } = provideDesign('orderTask', true);
  const expanded = ref(false);
  const query = reactive<TaskQuery>({ pageNum: 1, pageSize: PAGE_SIZE, status: '' });
  const dates = ref<[string, string]>();
  const baseFilters = computed(() => {
    const values: Record<string, string> = {};
    if (view('number') && query.number) values.number = query.number;
    if (view('status') && query.status) values.status = query.status;
    if (view('dueDate') && dates.value) [values.dueStart, values.dueEnd] = dates.value;
    return values;
  });
  function applyDefaults(base: Record<string, string>, mineOnly = false) {
    query.status = view('status') && Object.hasOwn(states, base.status) ? base.status : '';
    query.number = view('number') ? base.number || '' : undefined;
    dates.value = view('dueDate') && base.dueStart && base.dueEnd ? [base.dueStart, base.dueEnd] : undefined;
    query.overdue = query.mine = mineOnly;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    search();
  }
  function changeDate(_: unknown, values?: (string | null)[] | null) {
    dates.value = values?.[0] && values[1] ? [values[0], values[1]] : undefined;
    search();
  }
  function reset() {
    clearAndSearch(false);
  }
  function showOverdue() {
    if (!blocked.value && !editing.value && view('overdue')) clearAndSearch(true);
  }
  function clearAndSearch(mineOnly: boolean) {
    query.productionId = undefined;
    filters.value = {};
    query.extensionFilter = undefined;
    expanded.value = false;
    applyDefaults({}, mineOnly);
  }
  const rows = ref<Task[]>([]),
    total = ref(0),
    loading = ref(false),
    failed = ref(false),
    working = ref(false),
    exporting = ref(false);
  const editor = ref<InstanceType<typeof TaskForm>>(),
    company = ref<InstanceType<typeof CompanyTools>>();
  const batch = ref<BatchAction>(),
    batchRows = ref<Task[]>([]),
    batchReceipt = ref(''),
    result = ref('');
  const editing = computed(() => !!editor.value?.visible || !!batch.value || !!stock.value?.active || !!approvalList.value?.editing);
  const blocked = computed(() => loading.value || working.value || !!batch.value || !!editor.value?.busy || !!stock.value?.active || !can('query'));
  const table = ref<RecordTableHandle>();
  let savedRefresh: Promise<void> | undefined;
  const list = useRecordList<Task>(() => rows.value, {
    disabled: () => blocked.value,
    open: (row) => (company.value ? company.value.detail(row.id, () => editor.value?.showModal(row.id)) : editor.value?.showModal(row.id)),
    isOpen: () => editing.value,
    beforeLeave: async () => {
      if (editing.value && !(await editor.value?.requestClose())) return false;
      await savedRefresh;
      return true;
    },
  });
  function create() {
    if (!blocked.value && !editing.value && rights.create()) void editor.value?.showModal(undefined, query.productionId);
  }
  const operations = computed(() => commands.filter(rights.authorized));
  function executable(op: Action) {
    if (blocked.value || editing.value) return false;
    return list.single ? rights.allowed(list.single, op) : batchAction(op) && !!batchPatch(list.selected, op, '', rights);
  }
  function execute(op: Action) {
    if (!executable(op)) return;
    if (!list.single) {
      if (batchAction(op)) {
        batchRows.value = list.selected.map((row) => ({ ...row }));
        batch.value = op;
      }
      return;
    }
    list.locate(list.single.id);
    void editor.value?.showModal(list.single.id, undefined, op);
  }
  function closeBatch() {
    batch.value = undefined;
    batchRows.value = [];
    batchReceipt.value = '';
    result.value = '';
  }
  async function submitBatch() {
    const op = batch.value;
    if (working.value || loading.value || !op || batchReceipt.value) return;
    const body = batchPatch(batchRows.value, op, result.value, rights);
    if (!body) {
      closeBatch();
      return message.warning('请重新核对任务状态和权限');
    }
    const token = generation,
      session = captureSession();
    working.value = true;
    try {
      const response = await taskApi.batch(op, body);
      if (token !== generation || !isCurrentSession(session)) return;
      const text = `已${actions[op]} ${body.tasks.length} 条任务`;
      if (op === 'complete') {
        const ids = new Set(response?.data);
        batchReceipt.value = ids.size === body.tasks.length && body.tasks.every((row) => ids.has(row.id))
          ? text : '批量完成已提交，请关闭后重新查询办理结果。';
        result.value = '';
        if (batchReceipt.value !== text) return message.warning(batchReceipt.value);
      }
      message.success(text);
    } catch (error) {
      if (token !== generation || !isCurrentSession(session)) return;
      const { code } = readSaveFailure(error);
      if (op === 'complete') {
        const denied = code === 30005 || (error as { response?: { status?: number } })?.response?.status === 403;
        if (!denied && code != null && code !== 30004 && code !== 30038) return;
        batchReceipt.value = denied ? '任务权限已变化，请关闭后重新查询。' : '批量完成结果待核对，请关闭后重新查询任务。';
        if (denied) batchRows.value = [];
        result.value = '';
      }
      message.warning('请核对整批办理结果后再操作');
    } finally {
      working.value = false;
      if (token === generation && isCurrentSession(session)) {
        if (batchReceipt.value) await refreshSaved();
        else if (op !== 'complete') await refresh();
      }
    }
  }
  const widths: Record<string, number> = {
    number: 208,
    status: 106,
    title: 230,
    productionId: 208,
    dueDate: 120,
    overdue: 96,
    assigneeId: 128,
    remindCount: 100,
  };
  const base = computed(() =>
    fields.filter(view).map((key) => ({
      title: labels[key],
      dataIndex: displayKey[key] ?? key,
      width: widths[key] ?? 178,
      align: key === 'remindCount' ? 'right' : 'left',
      ellipsis: true,
      headerQuery: !displayKey[key] && key !== 'overdue' ? true : 'resize',
    }))
  );
  const baseKeys = computed(() => new Set(base.value.map((col) => col.dataIndex)));
  const columnKey = computed(() => [...baseKeys.value].join(','));
  const columns = ref([...base.value]);
  const arranged = computed(() => company.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => taskColumns.value
  );
  const showSource = (key: 'productionId' | 'warehouseId') =>
    tab.value === 'tasks' && !loading.value && !failed.value && view(key) &&
      referenceVisible(displayKey[key] ?? key);
  const { columns: productionFields } = useReferenceFields<Task>({
    source: 'productionOrder', label: '生产订单', slot: 'productionId',
    enabled: () => showSource('productionId'),
    rows: () => rows.value, id: (row) => row.productionId,
  });
  const { columns: warehouseFields } = useReferenceFields<Task>({
    source: 'basicWarehouse', label: '办理仓库', slot: 'warehouseId',
    enabled: () => showSource('warehouseId'),
    rows: () => rows.value, id: (row) => row.warehouseId,
  });
  const taskColumns = computed(() => [...arranged.value, ...productionFields.value, ...warehouseFields.value]);
  function setColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (col) => baseKeys.value.has(col.dataIndex));
    const allowed = new Set<string>(columns.value.filter((col) => col.headerQuery === true).map((col) => col.dataIndex));
    const before = query.headerFilters?.length;
    const removeSort = query.headerSort && !allowed.has(query.headerSort.field);
    query.headerFilters = query.headerFilters?.filter((filter) => allowed.has(filter.field));
    if (removeSort) query.headerSort = undefined;
    if (removeSort || before !== query.headerFilters?.length) search();
  }

  let generation = 0;
  const events = ref<{ occurTime: string; operation: string }[]>([]),
    historyOpen = ref(false);
  async function history() {
    const id = list.single?.id;
    if (!id || blocked.value || editing.value || !can('history') || !view('status')) return;
    const token = generation,
      session = captureSession();
    working.value = true;
    try {
      const { data } = await taskApi.history(id);
      if (token !== generation || !isCurrentSession(session) || !can('history') || list.single?.id !== id) return;
      events.value = data;
      historyOpen.value = true;
    } catch {
      events.value = [];
    } finally {
      working.value = false;
    }
  }
  const applied = ref<TaskQuery>();
  async function exportExcel() {
    if (!applied.value || blocked.value || exporting.value || !can('export') || !view('productionId')) return;
    exporting.value = true;
    try {
      await taskApi.exportExcel({ ...applied.value, pageNum: 1 });
    } catch {
      errorReporter.captureError(new Error('订单任务导出失败'));
    } finally {
      exporting.value = false;
    }
  }
  function conditions(): TaskQuery {
    return {
      ...baseFilters.value,
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      productionId: view('productionId') ? query.productionId : undefined,
      mine: query.mine || undefined,
      overdue: (view('overdue') && query.overdue) || undefined,
      extensionFilter: query.extensionFilter,
      headerFilters: query.headerFilters?.map(({ field, value }) => ({ field, value })),
      headerSort: query.headerSort ? { ...query.headerSort } : undefined,
    };
  }
  function search() {
    query.pageNum = 1;
    void load(conditions());
  }
  // 复用同一套逾期日界和本人责任范围，只展示计数，不在浏览器持久化任务数据。
  const mineOverdue = ref(0);
  let reminderGeneration = 0;
  async function loadReminder() {
    const token = ++reminderGeneration,
      session = captureSession();
    if (!view('overdue')) {
      mineOverdue.value = 0;
      return;
    }
    try {
      const { data } = await taskApi.page({ pageNum: 1, pageSize: PAGE_SIZE, mine: true, overdue: true });
      if (token === reminderGeneration && isCurrentSession(session) && view('overdue')) mineOverdue.value = Number(data.total);
    } catch {
      if (token === reminderGeneration) mineOverdue.value = 0;
    }
  }
  function refresh() {
    return reloadPage(false);
  }
  function reloadPage(keepSelection: boolean) {
    void loadReminder();
    return load({ ...(applied.value ?? conditions()), pageNum: query.pageNum, pageSize: query.pageSize }, keepSelection);
  }
  function reloadTask(id?: Task['id']) {
    return id ? refreshSaved(id) : refresh();
  }
  function refreshSaved(id?: Id) {
    const restore = table.value?.captureScroll?.();
    const session = captureSession();
    const pending = list.refreshAfterSave(() => reloadPage(true), id);
    const token = generation;
    savedRefresh = pending.then(async () => {
      if (token === generation && isCurrentSession(session) && !failed.value) await restore?.();
    });
    return savedRefresh;
  }
  async function refreshStockRows() {
    await refreshSaved();
    return failed.value || !can('query') ? [] : rows.value;
  }
  function page(num: number, size: number) {
    query.pageNum = size === query.pageSize ? num : 1;
    query.pageSize = size;
    void refresh();
  }
  async function load(params: TaskQuery, keepSelection = false) {
    const token = ++generation,
      session = captureSession();
    if (!keepSelection) {
      list.clear();
      list.locate(undefined);
    }
    if (!keepSelection) closeBatch();
    historyOpen.value = false;
    events.value = [];
    if (!can('query')) {
      loading.value = false;
      return;
    }
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await taskApi.page(params);
      if (token !== generation || !isCurrentSession(session) || !can('query')) return;
      total.value = Number(data.total);
      const last = Math.max(1, Math.ceil(total.value / query.pageSize));
      if (query.pageNum > last) {
        query.pageNum = last;
        await load({ ...params, pageNum: last }, keepSelection);
        return;
      }
      applied.value = params;
      rows.value = data.list;
    } catch {
      if (token !== generation || !isCurrentSession(session)) return;
      applied.value = undefined;
      failed.value = true;
      rows.value = [];
      total.value = 0;
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  async function openId(id: Id) {
    if (editing.value || !can('query') || editor.value?.busy) return false;
    tab.value = 'tasks';
    await nextTick();
    list.clear();
    list.locate(id);
    await editor.value?.showModal(id);
  }
  useUsageLink('orderTask', () => loading.value, openId);
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query'), columnKey],
    () => {
      sessionKey.value++;
      chosenSource.value = undefined;
      tab.value = 'tasks';
      columns.value = [...base.value];
      rows.value = [];
      total.value = 0;
      applied.value = undefined;
      mineOverdue.value = 0;
      void loadReminder();
      reset();
    },
    { immediate: true }
  );
  watch(
    () => schema.value?.revision,
    (now, prior) => {
      if (prior != null && now !== prior) search();
    }
  );
  watch(PAGE_SIZE_OPTIONS, () => {
    query.pageSize = PAGE_SIZE;
    search();
  });
  watch(
    () => (route.path === taskPath && can('query') ? [route.query.taskId, route.query.productionId, route.query.copies] : undefined),
    async (args) => {
      if (!args || (!args[0] && !args[1] && args[2] === undefined)) return;
      const [id, productionId] = args.map(taskId),
        session = captureSession();
      const queryParams = { ...route.query, taskId: undefined, productionId: undefined, copies: undefined };
      if (await router.replace({ path: taskPath, query: queryParams, hash: route.hash })) return;
      if (!isCurrentSession(session) || route.path !== taskPath || !can('query')) return;
      if (editing.value || editor.value?.busy) return message.info('请先关闭已打开的任务或审批记录');
      if (args[2] !== undefined) {
        // 抄送入口不得混入原单参数，也不能在失权后退回可办理的审批页签。
        if (args[2] !== '1' || args[0] !== undefined || args[1] !== undefined || !copies().length) {
          return message.warning('抄送入口无效或无查看权限');
        }
        chosenSource.value = undefined;
        tab.value = 'copies';
        return;
      }
      tab.value = 'tasks';
      if (id) await openId(id);
      else if (productionId && view('productionId')) {
        query.productionId = productionId;
        query.mine = query.overdue = false;
        query.status = query.number = '';
        dates.value = undefined;
        filters.value = {};
        query.extensionFilter = undefined;
        query.headerFilters = undefined;
        query.headerSort = undefined;
        search();
      } else message.warning('关联记录无效或无查看权限');
    },
    { immediate: true, flush: 'post' }
  );
  let activated = false;
  onActivated(() => {
    if (activated && !editing.value && !blocked.value && tab.value === 'tasks') void refresh();
    activated = true;
  });
  onBeforeUnmount(() => {
    generation++;
    reminderGeneration++;
  });
</script>
<style scoped>
  .task-list {
    min-width: 0;
    container-type: inline-size;
  }
  .query-form-item :deep(.ant-picker-range) {
    max-width: min(256px, 100%);
    min-width: 0;
  }
  .query-form-item :deep(.ant-radio-group) {
    display: flex;
    flex-wrap: wrap;
    row-gap: 6px;
  }
  @container (max-width:540px) {
    .query-form-item :deep(.ant-radio-button-wrapper) {
      padding-inline: 7px;
    }
  }
</style>
