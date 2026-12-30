<template>
  <div v-if="view('day')" class="product-catalog material-catalog calendar-page">
    <a-form class="query-form" :model="query" :disabled="locked" @finish="search">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item" label="年月">
          <div class="month-switch">
            <a-button aria-label="上个月" :disabled="query.yearMonth === '1000-01'" @click="step(-1)"
              ><template #icon><LeftOutlined /></template
            ></a-button>
            <a-date-picker
              picker="month"
              value-format="YYYY-MM"
              format="YYYY 年 MM 月"
              :value="query.yearMonth"
              :allow-clear="false"
              @change="switchMonth"
            />
            <a-button aria-label="下个月" :disabled="query.yearMonth === '9999-12'" @click="step(1)"
              ><template #icon><RightOutlined /></template
            ></a-button>
            <a-button @click="switchMonth(nowMonth())">本月</a-button>
          </div>
        </a-form-item>
        <a-form-item v-if="view('kind')" class="query-form-item" label="日类型">
          <EnumSelect :options="types" width="132px" v-model:value="selectedKind" placeholder="全部类型" @change="search" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button html-type="submit" type="primary"
              ><template #icon><SearchOutlined /></template>查询</a-button
            >
            <a-button @click="reset"
              ><template #icon><ReloadOutlined /></template>重置</a-button
            >
            <QuickFilter module="workday" :value="query.extensionFilter" @apply="applyFilter" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('generate')" type="primary" :disabled="!generate() || locked" @click="openForm([])">
            <template #icon><CalendarOutlined /></template>设置工作周
          </a-button>
          <a-button :disabled="locked || !list.single" @click="detail">详情</a-button>
          <a-button v-if="edit('kind') || edit('remark')" :disabled="locked || list.selected.length < 2" @click="openForm(list.selected)"
            >批量设置</a-button
          >
          <a-button v-if="estimate()" :disabled="locked" @click="trial = true">试算工作日</a-button>
          <a-button
            v-if="can('export')"
            v-privilege="'basic:workday:export'"
            :loading="exporting"
            :disabled="locked || !filtered.length"
            @click="exportExcel"
            >导出</a-button
          >
          <a-button v-if="logs" :disabled="locked || !list.single?.id" @click="showLog">变更记录</a-button>
          <CompanyTools
            module="workday"
            ref="company"
            :columns="columns"
            :rows="rows"
            :targets="targets"
            :unsaved="!!form?.open"
            inline-values
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <a-radio-group :value="mode" @change="switchView" button-style="solid">
            <a-radio-button value="grid">月历</a-radio-button>
            <a-radio-button value="table">列表</a-radio-button>
          </a-radio-group>
          <a-button v-if="mode === 'grid'" type="text" aria-label="刷新" :disabled="locked" @click="refresh"
            ><template #icon><ReloadOutlined /></template
          ></a-button>
          <TableOperator
            v-else
            :key="signature"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.WORKDAY"
            :refresh="refresh"
            @update:model-value="changeColumns"
          />
        </div>
      </div>
      <a-alert v-if="can('generate') && !generate()" type="warning" show-icon :message="'设置工作周缺少字段权限：' + missing.join('、')" />
      <a-alert v-if="failed" type="error" show-icon message="日历加载失败，请刷新重试" />
      <template v-else>
        <div class="totals">
          <a-checkbox
            v-if="mode === 'grid'"
            :disabled="locked || !available.length"
            :checked="!!available.length && list.selected.length === available.length"
            :indeterminate="list.selected.length > 0 && list.selected.length < available.length"
            @change="toggleAll"
            >全选已生成日期</a-checkbox
          >
          <span v-if="mode === 'grid'">已选 {{ list.selected.length }} 天</span>
          <span>共 {{ filtered.length }} 天</span>
          <template v-if="view('kind')">
            <span v-for="item in totals" :key="item.desc"
              >{{ item.desc }} <strong>{{ item.count }}</strong></span
            >
          </template>
          <span v-if="unconfigured">未生成 {{ unconfigured }} 天，按自然日计入</span>
          <a-button v-if="list.selected.length" type="link" size="small" :disabled="locked" @click="list.clear()">清空选择</a-button>
        </div>
        <a-spin v-if="mode === 'grid'" :spinning="loading">
          <MonthGrid
            v-if="filtered.length"
            :rows="filtered"
            :month="query.yearMonth"
            :kind-visible="view('kind')"
            :current="list.current?.day"
            :selected="selected"
            :disabled="locked"
            @open="openDay"
            @toggle="toggle"
          />
          <a-empty v-else description="当前月份没有符合条件的日期" />
        </a-spin>
        <template v-else>
          <RecordTable
            row-key="day"
            :pin-leading="['day']"
            size="small"
            bordered
            :columns="company?.arranged ?? columns"
            :data-source="visibleRows"
            :query="header"
            :loading="loading"
            :custom-row="list.customRow"
            :row-selection="rowSelection"
            :pagination="false"
            :scroll="{ x: 'max-content' }"
            @query-change="page = 1"
          >
            <template #bodyCell="{ column, record, text }">
              <a-button v-if="column.dataIndex === 'day'" type="link" class="day-link" @click="openDay(record)">{{ text }}</a-button>
              <a-tag v-else-if="column.dataIndex === 'kind'" :color="tag(record)">{{ typeName(record) }}</a-tag>
            </template>
          </RecordTable>
          <div class="query-table-page">
            <span class="record-count">已选 {{ list.selected.length }} 天</span>
            <a-pagination
              :current="page"
              :page-size="size"
              :page-size-options="PAGE_SIZE_OPTIONS"
              :show-total="showTableTotal"
              :total="filtered.length"
              show-size-changer
              show-quick-jumper
              show-less-items
              @change="pageChange"
            />
          </div>
        </template>
      </template>
    </a-card>
    <WorkdayForm ref="form" :key="permissionVersion" :navigation="list.navigation" @reload-list="afterSave" />
    <Estimate
      v-if="trial && estimate()"
      :start-date="list.single?.day || (query.yearMonth === nowMonth() ? dayjs().format('YYYY-MM-DD') : query.yearMonth + '-01')"
      @close="trial = false"
    />
  </div>
  <a-result v-else status="403" title="需要工作日历查询及日期查看权限" />
</template>
<script setup lang="ts">
  import { computed, defineAsyncComponent, ref, reactive, shallowRef, onBeforeUnmount, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import dayjs from 'dayjs';
  import { CalendarOutlined, LeftOutlined, RightOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { message } from 'ant-design-vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { workdayApi } from '/@/api/business/workday/workday-api';
  import type { Workday, WorkdayQuery } from '/@/api/business/workday/workday-model';
  import { workdayFields, WORKDAY_KIND_ENUM } from '/@/constants/business/workday/workday-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import { queryLocal, type HeaderQuery } from '/@/components/framework/record-list/header-query';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import '/@/components/business/product/catalog.less';
  import { access, typeName, validMonth } from './calendar';
  import WorkdayForm from './form.vue';
  import MonthGrid from './components/month-grid.vue';
  import Estimate from './components/estimate.vue';

  defineOptions({ name: 'WorkdayList' });
  const CompanyTools = defineAsyncComponent(() => import('/@/components/business/design/company-tools.vue'));
  const company = shallowRef<InstanceType<typeof CompanyTools>>();
  const form = ref<InstanceType<typeof WorkdayForm>>();
  const user = useUserStore();
  const permissionVersion = ref(0);
  const router = useRouter();
  const { can, view, edit, generate, estimate } = access(user);
  const logs = computed(() => can('changeLog') && user.hasPermission('support:dataChangeLog:query'));
  const missing = computed(() =>
    [
      !view('kind') ? '日类型查看' : '',
      !user.canEditField('workdayCreate', 'day') ? '日期新增' : '',
      !user.canEditField('workdayCreate', 'kind') ? '日类型新增' : '',
    ].filter(Boolean)
  );
  const nowMonth = () => dayjs().format('YYYY-MM');
  const query = reactive<WorkdayQuery>({ yearMonth: nowMonth() });
  const header = reactive<HeaderQuery>({});
  const trial = ref(false),
    loading = ref(false),
    failed = ref(false),
    exporting = ref(false);
  const mode = ref<'table' | 'grid'>('grid');
  const allowed = computed(() => workdayFields.filter((f) => view(f.grant ?? f.dataIndex)));
  const signature = computed(() => mode.value + allowed.value.map((c) => c.dataIndex).join(','));
  const columns = ref<TableColumn[]>([]);
  watch(
    signature,
    () => {
      columns.value = allowed.value.map(({ title, dataIndex, width }) => ({ title, dataIndex, width }));
    },
    { immediate: true }
  );
  function changeColumns(order: TableColumn[]) {
    columns.value = permittedColumns(order, (c) => allowed.value.some((a) => a.dataIndex === c.dataIndex));
  }
  const locked = computed(() => loading.value || !!form.value?.saving);
  const types = [...Object.values(WORKDAY_KIND_ENUM), { value: 'MISSING', desc: '未生成' }];
  const tag = (row: Workday) => (row.kind ? WORKDAY_KIND_ENUM[row.kind]?.color : undefined);
  const selectedKind = ref<string>();
  const rows = shallowRef<Workday[]>([]);
  const filtered = computed(() => {
    const items = rows.value.filter((row) => !selectedKind.value || (selectedKind.value === 'MISSING' ? !row.id : row.kind === selectedKind.value));
    return queryLocal(items, header, (row, key) => (key === 'kind' ? typeName(row) : Reflect.get(row, key)));
  });
  const totals = computed(() =>
    Object.values(WORKDAY_KIND_ENUM).map((item) => ({ ...item, count: filtered.value.filter((row) => row.kind === item.value).length }))
  );
  const unconfigured = computed(() => filtered.value.filter((row) => !row.id).length);
  const page = ref(1),
    size = ref<number>(PAGE_SIZE);
  const visibleRows = computed(() =>
    mode.value === 'grid' ? filtered.value : filtered.value.slice((page.value - 1) * size.value, page.value * size.value)
  );
  const list = useRecordList(() => visibleRows.value, {
    key: (row) => row.day,
    disabled: () => locked.value,
    isOpen: () => !!form.value?.open,
    open: (row) => form.value?.show(query.yearMonth, [row]),
    beforeLeave: leave,
  });
  const selected = computed(() => list.selected.map((row) => row.day));
  const targets = computed(() => list.targets.filter((row) => !!row.id));
  const available = computed(() => visibleRows.value.filter((row) => row.id).map((row) => row.day));
  const rowSelection = computed(() => ({
    ...list.table.rowSelection,
    getCheckboxProps: (row: Workday) => ({ disabled: !row.id || locked.value }),
    onChange: (keys: string[]) => list.table.rowSelection.onChange(keys.filter((key) => available.value.includes(key))),
  }));
  function toggle(day: string) {
    rowSelection.value.onChange(selected.value.includes(day) ? selected.value.filter((key) => key !== day) : [...selected.value, day]);
  }
  function toggleAll() {
    rowSelection.value.onChange(selected.value.length === available.value.length ? [] : available.value);
  }
  async function leave() {
    const allowedToLeave = (await form.value?.requestClose()) ?? true;
    if (allowedToLeave) await refreshing;
    return allowedToLeave;
  }
  async function openForm(dates: Workday[]) {
    if (locked.value || !(await leave())) return;
    if (dates.length && !dates.every((row) => row.id && visibleRows.value.includes(row))) return;
    await form.value?.show(query.yearMonth, dates);
  }
  function openDay(row: Workday) {
    const show = () => list.open(row);
    if (company.value) void company.value.detail(row.id, show);
    else void show();
  }
  function detail() {
    if (list.single) openDay(list.single);
  }
  function showLog() {
    if (!logs.value || !list.single?.id) return;
    void router.push({
      path: '/support/data-change-log/list',
      query: { businessType: String(DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.WORKDAY.value), targetDataId: list.single.id },
    });
  }
  let epoch = 0;
  let refreshing: Promise<void> | undefined;
  function afterSave(days?: Workday[]) {
    refreshing = list.refreshAfterSave(() => reload(query.extensionFilter ? undefined : days));
  }
  onBeforeUnmount(() => {
    ++epoch;
  });
  async function reload(saved?: Workday[]) {
    if (!view('day')) return;
    const key = ++epoch;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const data = saved ?? (await workdayApi.month({ ...query })).data;
      if (key !== epoch || !isCurrentSession(session) || !view('day')) return;
      // 月历日期格、悬浮提示与列表共用授权后的数据，不能通过提示泄露隐藏的备注。
      rows.value = data.map((row) => ({
        ...row,
        monthWeek: view('monthWeek') ? row.monthWeek : undefined,
        kind: view('kind') ? row.kind : undefined,
        remark: view('remark') ? row.remark : undefined,
      }));
      if (page.value > 1 && (page.value - 1) * size.value >= filtered.value.length) page.value = 1;
    } catch {
      if (key === epoch) {
        rows.value = [];
        failed.value = true;
      }
    } finally {
      if (key === epoch) loading.value = false;
    }
  }
  function clearHeaders() {
    header.headerFilters = [];
    header.headerSort = undefined;
    page.value = 1;
  }
  watch(
    () => [user.fieldPermissionMap, user.permissionVersion, user.loginStamp, user.permissionsReady, view('day')],
    () => {
      epoch++;
      permissionVersion.value++;
      loading.value = false;
      rows.value = [];
      trial.value = false;
      clearHeaders();
      if (!view('kind')) selectedKind.value = undefined;
      if (view('day')) void reload();
    },
    { immediate: true }
  );
  async function refresh() {
    if (await leave()) await reload();
  }
  async function search() {
    page.value = 1;
    await refresh();
  }
  async function reset() {
    if (!(await leave())) return;
    clearHeaders();
    selectedKind.value = undefined;
    query.yearMonth = nowMonth();
    query.extensionFilter = undefined;
    await reload();
  }
  async function applyFilter(value?: string) {
    if (!(await leave())) return;
    query.extensionFilter = value;
    page.value = 1;
    await reload();
  }
  async function switchMonth(month: string) {
    if (!validMonth(month)) return message.warning('请在 1000 至 9999 年之间选择年月');
    if (locked.value || !(await leave())) return;
    query.yearMonth = month;
    rows.value = [];
    page.value = 1;
    await reload();
  }
  function step(delta: number) {
    void switchMonth(
      dayjs(query.yearMonth + '-01')
        .add(delta, 'month')
        .format('YYYY-MM')
    );
  }
  async function switchView(event: { target: { value: 'table' | 'grid' } }) {
    if (locked.value || !(await leave())) return;
    clearHeaders();
    list.clear();
    mode.value = event.target.value;
  }
  async function pageChange(current: number, pageSize: number) {
    if (!(await leave())) return;
    page.value = current;
    size.value = pageSize;
  }
  async function exportExcel() {
    if (!view('day') || !can('export') || !filtered.value.length || locked.value || exporting.value) return;
    exporting.value = true;
    try {
      await workdayApi.exportExcel({ ...query, days: filtered.value.map((row) => row.day).join(',') });
    } finally {
      exporting.value = false;
    }
  }
</script>
<style scoped>
  .calendar-page .table-setting-block,
  .totals {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .totals {
    gap: 8px 18px;
    color: var(--di-text-secondary);
    margin-bottom: 12px;
  }
  .totals strong {
    color: var(--di-text);
    font-variant-numeric: tabular-nums;
  }
  .day-link {
    padding: 0;
    height: auto;
  }
  .calendar-page :deep(.ant-alert) {
    margin-bottom: 12px;
  }
  /* 停靠后给工作周、批量设置等操作留出空间，月历切换和列工具放不下时整体换行。 */
  .calendar-page .table-btn-block > .table-operate-block {
    flex-basis: min(240px, 100%);
  }
  .calendar-page .table-setting-block {
    max-width: 100%;
    justify-content: flex-end;
  }
  .month-switch {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  @container query (max-width: 320px) {
    .month-switch :deep(.ant-picker) {
      order: -1;
      width: 100%;
    }
  }
  @container query (max-width: 235px) {
    .calendar-page :deep(.query-form-item .ant-btn:not(.ant-btn-icon-only)) {
      padding-inline: 6px;
    }
    .calendar-page :deep(.query-form-item .ant-form-item-row) {
      flex-direction: column;
      align-items: stretch;
    }
    .calendar-page :deep(.query-form-item .ant-form-item-label) {
      flex: auto;
      text-align: start;
      padding-bottom: 4px;
    }
    .calendar-page :deep(.query-form-item .ant-form-item-control) {
      flex: auto;
    }
  }
</style>
