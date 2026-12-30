<template>
  <section v-if="can('query')" class="schedule-list">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="orderId !== undefined" class="query-form-item">
          <a-button :disabled="blocked" @click="clearOrder"> {{ orderId ? '仅看所选生产订单' : '订单不可用' }}<CloseOutlined /> </a-button>
        </a-form-item>
        <a-form-item v-if="view('number')" class="query-form-item" label="排产单号">
          <a-input v-model:value.trim="query.keyword" placeholder="输入单号" allow-clear :maxlength="100" />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item" label="状态">
          <EnumSelect v-model:value="query.status" :options="statuses" width="130px" placeholder="全部状态" @change="search" />
        </a-form-item>
        <a-form-item v-if="view('scheduleLocked')" class="query-form-item" label="锁排">
          <BooleanSelect v-model:value="query.scheduleLocked" true-label="已锁排" false-label="未锁排" placeholder="全部" @change="search" />
        </a-form-item>
        <a-form-item v-if="view('bizDate')" class="query-form-item" label="排产日期">
          <a-range-picker v-model:value="dates" value-format="YYYY-MM-DD" @change="dateChange" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <QuickFilter :module="resource" :key="epoch" :base="base" :value="query.extensionFilter" @apply="filter" @apply-defaults="defaults" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="create()" type="primary" :disabled="blocked" @click="!blocked && create() && form?.open()"><PlusOutlined />新建</a-button>
          <a-button v-if="split()" :disabled="blocked" @click="!blocked && split() && planner?.showModal()">拆分排期</a-button>
          <a-button v-if="capacities()" :disabled="blocked" @click="!blocked && capacities() && calendar?.showModal()">产能维护</a-button>
          <a-button v-if="macro()" :disabled="blocked" @click="!blocked && macro() && report?.showModal(list.single)">宏观计划</a-button>
          <a-button v-if="chart()" :disabled="blocked || !chartRows.length" @click="board?.showModal()">排产甘特</a-button>
          <a-button
            v-for="op in groupActions"
            :key="op"
            :disabled="blocked || !groupAllowed(op)"
            :danger="op === 'reverseGroup'"
            @click="confirmGroup(op)"
            >{{ groupLabels[op] }}</a-button
          >
          <a-button :disabled="busy || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button v-for="op in locks" :key="op" :disabled="!allowed(op)" :title="lockHint(op)" @click="changeLock(op)">
            <template #icon><LockOutlined v-if="op === 'lock'" /><UnlockOutlined v-else /></template>{{ lockNames[op] }}
          </a-button>
          <a-button
            v-if="shift()"
            :disabled="blocked || !shift(list.single) || !eligible(list.single, 'shift')"
            title="仅未锁排的草稿可顺延"
            @click="move"
            >顺延</a-button
          >
          <a-button v-for="op in actions" :key="op" :danger="op !== 'approve'" :disabled="blocked || !canRun(list.single, op)" @click="run(op)">{{
            labels[op]
          }}</a-button>
          <a-button
            v-if="can('exportPlan')"
            v-privilege="'supply:schedule:exportPlan'"
            :loading="exporting"
            :disabled="blocked || !applied"
            @click="download"
            >导出</a-button
          >
          <CompanyTools
            ref="company"
            :module="resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="!!form?.dirty || !!planner?.visible || !!calendar?.visible || !!board?.visible || !!report?.visible"
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="signature"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.SUPPLY_SCHEDULE"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="orderId === null" message="生产订单参数无效或无权限，请清除订单条件后重试" type="warning" show-icon />
      <a-alert v-else-if="failed" message="排产列表加载失败，请刷新重试" type="error" show-icon />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="id"
        :columns="personalListColumns"
        :data-source="rows"
        :query="query"
        @query-change="search"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 'max-content' }"
        size="small"
        bordered
      >
        <template #bodyCell="{ record, column }">
          <a v-if="column.dataIndex === 'number' && record.number" @click.stop="list.open(record)" @dblclick.stop>{{ record.number }}</a>
          <a-tag
            v-else-if="column.dataIndex === 'status' && record.status"
            :color="record.status === 'DRAFT' ? 'gold' : record.status === 'APPROVED' ? 'blue' : undefined"
            >{{ states[record.status] }}</a-tag
          >
          <a-tag v-else-if="column.dataIndex === 'scheduleLocked' && record.scheduleLocked === true" color="purple"><LockOutlined /> 已锁排</a-tag>
          <template v-else-if="meta.read.includes(column.dataIndex)">{{ display(record, column.dataIndex) }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :disabled="busy"
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="page"
        />
      </div>
    </a-card>
    <SupplyList ref="form" :key="epoch" kind="Schedule" embedded :navigation="list.navigation" @saved="saved" />
    <ScheduleForm v-if="split() || shift()" ref="planner" :key="'planner' + epoch" @saved="saved" />
    <CapacityCalendar v-if="capacities()" ref="calendar" :key="'capacity' + epoch" @saved="saved" />
    <MacroPlan v-if="macro()" ref="report" :key="'macro' + epoch" />
    <ScheduleBoard v-if="chart()" ref="board" :key="'board' + epoch" :rows="chartRows" :refresh="saved" />
    <a-modal
      v-if="pending"
      :open="true"
      :title="groupLabels[pending]"
      :closable="!running"
      :mask-closable="false"
      :keyboard="!running"
      @cancel="!running && (pending = undefined)"
    >
      <p>本次共 {{ list.targets.length }} 张，任一单失败将整组回滚。</p>
      <p v-if="pending === 'releaseGroup'">确认后审核所选草稿。已开启自动裁剪的公司将按已绑定的制单配码行生成裁剪草稿。</p>
      <p v-else>冲销会释放占用。存在有效裁剪或报工时请先处理下游。</p>
      <div class="groups">
        <p v-for="row in list.targets" :key="row.id">
          {{ view('number') ? row.number : '' }} {{ display(row, 'factoryId') }} / {{ display(row, 'lineId') }} · {{ display(row, 'bizDate') }} ·
          {{ display(row, 'quantity') }} 件
        </p>
      </div>
      <template #footer
        ><a-space style="display: flex">
          <a-button :disabled="running" @click="pending = undefined">取消</a-button>
          <a-button type="primary" :loading="running" :disabled="!groupAllowed(pending)" @click="executeGroup"
            >确认{{ groupLabels[pending] }}</a-button
          >
        </a-space></template
      >
    </a-modal>
  </section>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useSupplyListReferences } from '/@/components/business/supply/references';
  import { ref, shallowRef, reactive, computed, watch, nextTick, onBeforeUnmount } from 'vue';
  import { SearchOutlined, ReloadOutlined, LockOutlined, UnlockOutlined, PlusOutlined, CloseOutlined } from '@ant-design/icons-vue';
  import { useRoute, useRouter } from 'vue-router';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList, runRecordBatch } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import SupplyList from '/@/components/business/supply/list.vue';
  import { supplyApi, type SupplyRow } from '/@/api/business/supply/supply-api';
  import { configs, nextActions, states, actions as labels } from '/@/api/business/supply/supply-meta';
  import { scheduleApi } from '/@/api/business/supply/schedule/schedule-api';
  import type { ScheduleQuery, LockAction } from '/@/api/business/supply/schedule/schedule-model';
  import { resource, scheduleAccess, eligible, display, scheduleLabels, orderFilter, exportQuery } from './access';
  import ScheduleForm from './form.vue';
  import CapacityCalendar from './components/capacity-calendar.vue';
  import MacroPlan from '/@/views/business/supply/schedule/components/macro-plan.vue';
  import ScheduleBoard from '/@/views/business/supply/schedule/components/schedule-board.vue';
  import { message } from 'ant-design-vue';
  import { uncertain } from '/@/views/business/supply/schedule/access';
  import type { GroupAction } from '/@/api/business/supply/schedule/schedule-model';

  defineOptions({ name: 'SupplyScheduleList' });
  const user = useUserStore();
  const { can, view, create, split, shift, lock, capacities, group, chart, macro } = scheduleAccess(user);
  const api = supplyApi('Schedule');
  const route = useRoute();
  const router = useRouter();
  const path = route.path;
  const selectedOrder = shallowRef(route.query.orderId);
  const orderId = computed(() => orderFilter(selectedOrder.value, view('productionId')));
  function clearOrder() {
    if (!blocked.value) void router.replace({ path, query: { ...route.query, orderId: undefined } });
  }
  const meta = configs.Schedule;
  const rows = ref<SupplyRow[]>([]),
    total = ref(0),
    columns = ref<TableColumn[]>([]);
  const query = reactive<ScheduleQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const applied = shallowRef<ScheduleQuery>();
  const form = shallowRef<InstanceType<typeof SupplyList>>();
  const company = shallowRef<InstanceType<typeof CompanyTools>>();
  const planner = shallowRef<InstanceType<typeof ScheduleForm>>();
  const calendar = shallowRef<InstanceType<typeof CapacityCalendar>>();
  const report = shallowRef<InstanceType<typeof MacroPlan>>();
  const board = shallowRef<InstanceType<typeof ScheduleBoard>>();
  const chartRows = computed(() =>
    rows.value.filter(
      (row) => row.lineId && row.factoryId && row.productionId && row.bizDate && row.quantity != null && ['APPROVED', 'DRAFT'].includes(row.status)
    )
  );
  const groupLabels = { releaseGroup: '分组下达', reverseGroup: '分组冲销' };
  const pending = ref<GroupAction>();
  const groupActions = computed(() => (Object.keys(groupLabels) as GroupAction[]).filter((action) => group(action)));
  const loading = ref(false),
    failed = ref(false),
    exporting = ref(false),
    running = ref(false),
    epoch = ref(0);
  const busy = computed(
    () =>
      loading.value ||
      exporting.value ||
      running.value ||
      !!form.value?.busy ||
      !!planner.value?.visible ||
      !!calendar.value?.visible ||
      !!report.value?.visible ||
      !!board.value?.visible ||
      !!pending.value
  );
  const blocked = computed(() => busy.value || !!form.value?.isOpen);
  const statuses = ['DRAFT', 'APPROVED', 'REVERSED', 'VOID'].map((value) => ({ value, desc: states[value] }));
  const actions = computed(() => (view('status') ? ['approve', 'void', 'reverse'].filter(can) : []));
  const lockNames = { lock: '锁排', unlock: '解锁' };
  const locks = computed(() => (['lock', 'unlock'] as LockAction[]).filter((op) => lock(op)));
  const orderedKeys = [
    'number',
    'status',
    'scheduleLocked',
    'bizDate',
    'factoryId',
    'lineId',
    'quantity',
    'capacity',
    'productionId',
    'mpsLineId',
    'remark',
    'createTime',
    'updateTime',
  ];
  const keys = computed(() => orderedKeys.filter((key) => meta.read.includes(key) && view(key)));
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => [...(company.value?.arranged ?? columns.value), ...listReferences.value],
  );
  const listReferences = useSupplyListReferences('Schedule', () => rows.value, key =>
    can('query') && !failed.value && orderId.value !== null && view(key) &&
    referenceVisible(key));
  const signature = computed(() => epoch.value + keys.value.join(','));
  const list = useRecordList<SupplyRow>(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      const show = () => form.value?.detail(row.id);
      return company.value ? company.value.detail(row.id, show) : show();
    },
  });
  const base = computed(() => {
    const result: Record<string, string> = {};
    if (view('number') && query.keyword) result.keyword = query.keyword.trim();
    if (view('status') && query.status) result.status = query.status;
    if (view('scheduleLocked') && query.scheduleLocked != null) result.scheduleLocked = String(query.scheduleLocked);
    if (view('bizDate') && dates.value) [result.startDate, result.endDate] = dates.value;
    return result;
  });
  const dates = ref<[string, string] | null>();
  function dateChange(_: unknown, values?: (string | null)[] | null) {
    dates.value = values?.[0] && values[1] ? [values[0], values[1]] : null;
    search();
  }
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => keys.value.includes(c.dataIndex));
  }
  function allowed(op: LockAction) {
    return !blocked.value && list.targets.length > 0 && list.targets.every((row) => lock(op, row) && eligible(row, op));
  }
  function lockHint(op: LockAction) {
    return op === 'lock' ? '选中未锁排的草稿。锁排后可审核，暂不可修改、顺延或作废' : '选中已锁排的草稿，解锁后恢复编辑';
  }
  async function changeLock(op: LockAction) {
    if (!allowed(op)) return;
    const revision = epoch.value;
    await runRecordBatch({
      action: lockNames[op],
      rows: list.targets,
      busy: running,
      label: (r) => (view('number') && r.number) || '排产草稿',
      execute: async (row) => {
        if (revision !== epoch.value || !lock(op, row) || !eligible(row, op)) throw new Error('排产权限或单据状态已变化');
        await scheduleApi[op]({ id: row.id, version: row.version });
      },
      refresh: reload,
    });
  }
  function move() {
    const row = list.single;
    if (!blocked.value && shift(row) && row && eligible(row, 'shift')) void planner.value?.showModal(row);
  }
  function canRun(row: SupplyRow | undefined, op: string) {
    return (
      !!row?.id &&
      view('status') &&
      can(op) &&
      nextActions(meta, row.status).includes(op) &&
      (op !== 'void' || (view('scheduleLocked') && row.scheduleLocked === false))
    );
  }
  function run(op: string) {
    if (!blocked.value && list.single && canRun(list.single, op)) form.value?.transition(list.single, op);
  }
  function groupAllowed(action: GroupAction) {
    const status = action === 'releaseGroup' ? 'DRAFT' : 'APPROVED';
    return (
      list.targets.length > 0 &&
      list.targets.length <= 100 &&
      list.targets.every(
        (row) =>
          group(action, row) &&
          row.status === status &&
          row.id &&
          row.version != null &&
          row.productionId &&
          row.factoryId &&
          row.lineId &&
          row.bizDate &&
          row.quantity != null
      )
    );
  }
  function confirmGroup(action: GroupAction) {
    if (!blocked.value && groupAllowed(action)) pending.value = action;
  }
  async function executeGroup() {
    const action = pending.value;
    if (!action || running.value || !groupAllowed(action)) return;
    running.value = true;
    const session = captureSession();
    const revision = epoch.value;
    try {
      const { data } = await scheduleApi[action](list.targets.map(({ id, version }) => ({ id, version })));
      if (revision === epoch.value && isCurrentSession(session)) message.success(groupLabels[action] + '完成，共 ' + data + ' 张');
    } catch (error) {
      if (revision === epoch.value && isCurrentSession(session) && uncertain(error)) message.warning('请刷新核对排产状态后再操作');
    } finally {
      pending.value = undefined;
      running.value = false;
      if (revision === epoch.value && isCurrentSession(session)) await reload();
    }
  }
  watch(epoch, () => {
    pending.value = undefined;
  });
  let request = 0;
  async function reload() {
    await fetchRows(false);
  }
  async function fetchRows(keep: boolean) {
    if (!can('query') || orderId.value === null) return;
    const token = ++request,
      session = captureSession();
    const params: ScheduleQuery = {
      orderId: orderId.value,
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      extensionFilter: query.extensionFilter,
      keyword: base.value.keyword,
      status: base.value.status,
      startDate: base.value.startDate,
      endDate: base.value.endDate,
      scheduleLocked: view('scheduleLocked') ? query.scheduleLocked : undefined,
      headerFilters: query.headerFilters,
      headerSort: query.headerSort,
    };
    loading.value = true;
    failed.value = false;
    applied.value = undefined;
    if (!keep) {
      list.clear();
      list.locate(undefined);
    }
    try {
      const { data } = await api.page(params);
      if (token !== request || !isCurrentSession(session)) return false;
      rows.value = data.list;
      total.value = Number(data.total);
      applied.value = params;
      return true;
    } catch (error) {
      if (token !== request || !isCurrentSession(session)) return false;
      failed.value = true;
      rows.value = [];
      total.value = 0;
      errorReporter.captureError(error);
      return false;
    } finally {
      if (token === request) loading.value = false;
    }
  }
  const saved = (id?: string) => nextTick(() => list.refreshAfterSave(() => fetchRows(true), id));
  async function leave() {
    return (
      !exporting.value &&
      !running.value &&
      !pending.value &&
      !board.value?.visible &&
      !planner.value?.visible &&
      !calendar.value?.visible &&
      !report.value?.visible &&
      ((await form.value?.requestClose()) ?? true)
    );
  }
  async function refresh() {
    if (await leave()) await reload();
  }
  async function page(pageNum: number, pageSize: number) {
    if (!(await leave())) return;
    Object.assign(query, { pageNum, pageSize });
    await reload();
  }
  function search() {
    void page(1, query.pageSize);
  }
  function filter(value?: string) {
    query.extensionFilter = value;
    search();
  }
  function defaults(values: Record<string, string>, extensionFilter?: string) {
    Object.assign(query, { headerFilters: undefined, headerSort: undefined });
    dates.value = view('bizDate') && values.startDate && values.endDate ? [values.startDate, values.endDate] : null;
    query.scheduleLocked = view('scheduleLocked') && ['true', 'false'].includes(values.scheduleLocked) ? values.scheduleLocked === 'true' : undefined;
    query.keyword = view('number') ? values.keyword?.slice(0, 100) : undefined;
    query.status = view('status') && statuses.some((o) => o.value === values.status) ? values.status : undefined;
    filter(extensionFilter);
  }
  function reset() {
    defaults({});
  }
  async function download() {
    if (blocked.value || !applied.value || !can('exportPlan')) return;
    exporting.value = true;
    try {
      await scheduleApi.exportExcel(exportQuery(applied.value));
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      exporting.value = false;
    }
  }
  watch(
    () => [route.path, route.query.orderId],
    () => {
      if (route.path !== path || route.query.orderId === selectedOrder.value) return;
      selectedOrder.value = route.query.orderId;
      ++request;
      loading.value = false;
      applied.value = undefined;
      rows.value = [];
      total.value = 0;
      list.clear();
      query.pageNum = 1;
      void reload();
    }
  );
  watch(
    () => [user.permissionVersion, user.fieldPermissionMap, can('query'), keys.value.join(',')],
    () => {
      ++request;
      ++epoch.value;
      loading.value = false;
      applied.value = undefined;
      rows.value = [];
      total.value = 0;
      list.clear();
      columns.value = keys.value.map((dataIndex) => ({
        title: scheduleLabels[dataIndex],
        key: dataIndex,
        dataIndex,
        width: dataIndex === 'productionId' ? 318 : dataIndex.endsWith('Id') || dataIndex === 'number' ? 212 : dataIndex.endsWith('Time') ? 184 : 132,
        ellipsis: true,
        headerQuery: true,
      }));
      query.keyword = query.status = query.extensionFilter = undefined;
      dates.value = null;
      Object.assign(query, { headerFilters: undefined, headerSort: undefined, scheduleLocked: undefined });
      query.pageNum = 1;
      void reload();
    },
    { immediate: true }
  );
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(query.pageSize))) void page(1, PAGE_SIZE);
    }
  );
  onBeforeUnmount(() => {
    ++request;
    ++epoch.value;
  });
</script>
<style scoped>
  .schedule-list {
    min-width: 0;
    container-type: inline-size;
  }
  .groups {
    max-height: 40vh;
    overflow: auto;
  }
</style>
