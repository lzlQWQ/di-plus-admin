<template>
  <section v-if="can('query')" :key="epoch" class="performance-list">
    <a-tabs v-if="domain === 'account'" :active-key="tab" @change="switchTab">
      <a-tab-pane key="page" tab="绩效与额外奖励" :disabled="editing || busy" />
      <a-tab-pane v-if="can('pending')" key="pending" tab="待核算任务" :disabled="editing || busy" />
      <a-tab-pane v-if="can('deleted')" key="deleted" tab="删除日志" :disabled="editing || busy" />
    </a-tabs>
    <a-form class="query-form" :model="query" :disabled="editing || busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="pending || view(domain === 'rule' ? 'position' : 'number')" class="query-form-item">
          <a-input
            v-model:value.trim="query.keyword"
            :placeholder="pending ? '任务单号' : domain === 'account' ? '核算单号' : '岗位'"
            allow-clear
            :maxlength="pending ? 64 : 80"
          />
        </a-form-item>
        <a-form-item v-if="!pending && domain === 'account' && view('period')" class="query-form-item">
          <a-date-picker v-model:value="query.period" picker="month" value-format="YYYY-MM" placeholder="核算月份" />
        </a-form-item>
        <a-form-item v-if="!pending && domain === 'account' && view('bonusTerm')" class="query-form-item" label="奖励期次">
          <a-input-number v-model:value="query.bonusTerm" :min="1" :max="2147483647" :precision="0" placeholder="全部" />
        </a-form-item>
        <a-form-item v-if="!pending && view('kind')" class="query-form-item">
          <a-radio-group v-model:value="query.kind" button-style="solid" @change="search">
            <a-radio-button v-for="key in categories" :key="key" :value="key">{{ kinds[key] }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="tab === 'page' && view('status')" class="query-form-item">
          <a-radio-group v-model:value="query.status" button-style="solid" @change="search">
            <a-radio-button v-for="key in statuses" :key="key" :value="key">{{ states[key] }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <FilterPins v-if="!pending" />
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <a-button v-if="!pending && searchable.length" type="link" @click="expanded = !expanded"
              >动态筛选{{ activeCount ? '（' + activeCount + '）' : '' }}</a-button
            >
            <FilterSettings v-if="tab === 'page'" :base="defaults" @apply="applyDefaults" />
          </a-space>
        </a-form-item>
      </a-row>
      <FieldFilters v-if="!pending" v-show="expanded" inline-pins @change="query.extensionFilter = $event" />
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <template v-if="pending">
            <a-button v-if="can('generate')" type="primary" :disabled="blocked || !list.single" @click="openSource('generate', list.single)">生成绩效</a-button>
            <a-button
              v-if="can('generate') && can('batchGenerate')"
              :disabled="blocked || !list.targets.length || list.targets.length > batchLimit"
              @click="editor?.showModal('batchGenerate', list.targets[0], list.targets)"
              >批量生成绩效</a-button
            >
            <a-button v-if="can('close')" :disabled="blocked || !list.single" @click="openSource('close', list.single)">关单</a-button>
          </template>
          <template v-else-if="tab === 'page'">
            <a-button v-if="can('add')" type="primary" :disabled="blocked" @click="editor?.showModal('add')"
              ><PlusOutlined />{{ domain === 'rule' ? '新建' : '新增额外奖励' }}</a-button
            >
            <a-button v-if="domain === 'account' && can('add') && can('batchAdd')" :disabled="blocked" @click="editor?.showModal('batchAdd')"
              >批量登记奖励</a-button
            >
            <a-button :disabled="busy || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
            <a-button
              v-for="key in commands"
              :key="key"
              :danger="key === 'remove'"
              :disabled="blocked || !list.single || !allowed(domain, key, list.single.status)"
              @click="confirm = key"
              >{{ actions[key] }}</a-button
            >
            <a-button v-if="canBatchApprove" :disabled="blocked || !batchApprovable" @click="confirm = 'batchApprove'">批量审核</a-button>
            <a-button v-if="can('history') && view('status')" :disabled="blocked || !list.single" @click="history">变更记录</a-button>
            <a-button
              v-if="can('export')"
              v-privilege="prefix + 'export'"
              :loading="working"
              :disabled="blocked || !applied || !total"
              @click="download"
              >导出</a-button
            >
            <CompanyTools ref="company" :module="resource" :columns="shown" :rows="rows" inline-values :unsaved="blocked" @changed="refresh" />
          </template>
          <span v-else>已删除的核算单仅供追溯，原任务或奖励期次可重新核算。</span>
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="base.length"
            :key="tab + epoch"
            :table-id="tableId"
            :model-value="shown"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" message="加载失败，请核对权限或重新查询" show-icon />
      <a-empty v-else-if="!base.length" description="请申请字段查看权限" />
      <RecordTable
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
        <template #bodyCell="{ column, text }">
          <a-tag v-if="column.dataIndex === 'status' && text" :color="text === 'APPROVED' ? 'success' : text === 'DRAFT' ? 'gold' : 'default'">{{
            visibleValues(column.dataIndex, text)
          }}</a-tag>
          <template v-else-if="baseKeys.has(column.dataIndex)">{{ visibleValues(column.dataIndex, text) }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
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
    <PerformanceForm ref="editor" :domain="domain" :navigation="pending ? undefined : list.navigation" @reload-list="afterSave" />
    <a-modal
      :open="!!confirm"
      :title="confirm === 'batchApprove' ? '批量审核' : confirm && actions[confirm]"
      :confirm-loading="working"
      :closable="!working"
      :mask-closable="false"
      :cancel-button-props="{ disabled: working }"
      @cancel="confirm = undefined"
      @ok="execute"
    >
      <p v-if="confirm === 'batchApprove'">
        确认审核选中的 {{ list.targets.length }} 张草稿？任一张无法审核，整批保持原状。审核后可计入工资月结，不会发起付款。
      </p>
      <p v-else>确认{{ confirm && actions[confirm] }}当前选中的记录？</p>
      <p v-if="confirm === 'remove'">删除后会释放占用，历史单据可在删除日志查看。</p>
      <p v-else-if="confirm === 'reopen'">恢复后节点重新进入待核算列表。</p>
      <p v-else-if="confirm === 'approve' && domain === 'account'">审核后金额可计入员工工资月结。</p>
    </a-modal>
    <a-modal v-model:open="historyOpen" title="变更记录" :footer="null">
      <a-list :data-source="events" size="small" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }">
        <template #renderItem="{ item }"
          ><a-list-item
            ><strong>{{ item.operation }}</strong
            ><span>{{ item.occurTime }}</span></a-list-item
          ></template
        >
      </a-list>
    </a-modal>
  </section>
  <a-alert v-else-if="user.permissionsReady" type="warning" show-icon message="请申请页面查询权限" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useSourceColumns } from '/@/components/business/workforce/references';
  import { computed, ref, reactive, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import { performanceApi, type Event } from '/@/api/business/performance/performance-api';
  import {
    actions,
    aliases,
    batchLimit,
    allowed,
    columns,
    headerKeys,
    kinds,
    labels,
    states,
    visibleValues,
    type Command,
    type Domain,
    type Kind,
    type Query,
    type Row,
    type Tab,
  } from '/@/api/business/performance/performance-model';
  import PerformanceForm from '/@/views/business/performance/form.vue';

  const props = defineProps<{ domain: Domain }>();
  const { domain } = props;
  const resource = domain === 'rule' ? 'performanceRule' : 'performanceAccount';
  const api = performanceApi(domain),
    user = useUserStore(),
    prefix = 'performance:' + domain + ':';
  const can = (key: string) => user.permissionsReady && user.hasPermission(prefix + key);
  const view = (key: string) => user.canViewField(resource, key);
  const { searchable, activeCount, filters, schema } = provideDesign(resource, true);
  const categories: Kind[] = domain === 'rule' ? ['POSITION', 'TENURE'] : ['TASK', 'BONUS'];
  const statuses: (keyof typeof states)[] = domain === 'rule' ? ['DRAFT', 'APPROVED'] : ['DRAFT', 'APPROVED', 'CLOSED', 'RELEASED'];
  const commands = computed(() =>
    (Object.keys(actions) as Command[]).filter((k) => can(k) && view('status') && (domain === 'account' || k === 'approve' || k === 'unapprove'))
  );
  const editor = ref<InstanceType<typeof PerformanceForm>>(),
    company = ref<InstanceType<typeof CompanyTools>>();
  const epoch = ref(0),
    failed = ref(false),
    expanded = ref(false),
    loading = ref(false),
    working = ref(false),
    tab = ref<Tab>('page');
  const rows = ref<Row[]>([]),
    total = ref(0),
    applied = ref<Query>();
  const events = ref<Event[]>([]),
    historyOpen = ref(false),
    confirm = ref<Command | 'batchApprove'>();
  const query = reactive<Query>({ pageNum: 1, pageSize: PAGE_SIZE });
  const pending = computed(() => tab.value === 'pending');
  const busy = computed(() => working.value || loading.value || !!editor.value?.busy || !can('query'));
  const editing = computed(() => !!editor.value?.visible);
  const blocked = computed(() => busy.value || editing.value);
  const tableId = computed(
    () => TABLE_ID_CONST.BUSINESS[pending.value ? 'PERFORMANCE_TASK' : domain === 'rule' ? 'PERFORMANCE_RULE' : 'PERFORMANCE_RECORD']
  );
  let refreshing: Promise<void> | undefined;
  const list = useRecordList<Row>(() => rows.value, {
    disabled: () => busy.value || !!confirm.value,
    open: (row) => {
      if (tab.value === 'page') return editor.value?.showModal('update', row);
      if (pending.value) return openSource('generate', row);
    },
    isOpen: () => editing.value,
    beforeLeave: async () => {
      if (editing.value && !(await editor.value?.requestClose())) return false;
      await refreshing;
      return true;
    },
  });
  const canBatchApprove = computed(() => domain === 'account' && can('approve') && can('batchApprove') && view('status') && view('actualAmount'));
  const batchApprovable = computed(
    () =>
      canBatchApprove.value &&
      list.targets.length > 0 &&
      list.targets.length <= batchLimit &&
      list.targets.every((row) => allowed(domain, 'approve', row.status))
  );
  const base = computed(() => {
    if (pending.value)
      return ['number', 'title', 'productionNo', 'completedAt']
        .filter((key) => user.canViewField('orderTask', key === 'productionNo' ? 'productionId' : key))
        .map((key) => ({ title: key === 'number' ? '任务单号' : labels[key as 'title'], dataIndex: key, width: 190, headerQuery: true }));
    return columns[domain].filter(view).map((key) => ({
      title: labels[key],
      dataIndex: aliases[key] ?? key,
      width: key === 'remark' ? 240 : 166,
      headerQuery: headerKeys[domain].includes(key) ? true : 'resize',
    }));
  });
  const baseKeys = computed(() => new Set<string>(base.value.map((c) => c.dataIndex)));
  const shown = ref([...base.value]);
  function setColumns(next: typeof shown.value) {
    shown.value = permittedColumns(next, (c) => baseKeys.value.has(c.dataIndex));
    const allowedKeys = new Set<string>(shown.value.filter((c) => c.headerQuery === true).map((c) => c.dataIndex));
    const prior = query.headerFilters?.length;
    query.headerFilters = query.headerFilters?.filter((f) => allowedKeys.has(f.field));
    const drop = query.headerSort && !allowedKeys.has(query.headerSort.field);
    if (drop) query.headerSort = undefined;
    if (drop || prior !== query.headerFilters?.length) search();
  }
  const defaults = computed(() => ({
    keyword: query.keyword ?? '',
    kind: query.kind ?? '',
    status: query.status ?? '',
    period: query.period ?? '',
    bonusTerm: query.bonusTerm == null ? '' : String(query.bonusTerm),
  }));
  function applyDefaults(values: Record<string, string>) {
    query.keyword = view(domain === 'account' ? 'number' : 'position') ? values.keyword : undefined;
    query.kind = view('kind') ? categories.find((k) => k === values.kind) : undefined;
    query.status = view('status') ? statuses.find((k) => k === values.status) : undefined;
    query.period = domain === 'account' && view('period') ? values.period : undefined;
    const term = Number(values.bonusTerm);
    query.bonusTerm = domain === 'account' && view('bonusTerm') && Number.isInteger(term) && term > 0 && term <= 2147483647 ? term : undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    search();
  }
  function reset() {
    filters.value = {};
    query.extensionFilter = undefined;
    expanded.value = false;
    applyDefaults({});
  }
  function switchTab(value: Tab) {
    if (blocked.value || (value !== 'page' && !can(value))) return;
    tab.value = value;
    shown.value = [...base.value];
    reset();
  }
  let generation = 0;
  function search() {
    if (editing.value) return;
    query.pageNum = 1;
    void load({ ...query });
  }
  function afterSave(id?: Row['id']) {
    const params = { ...(applied.value ?? query), pageNum: query.pageNum, pageSize: query.pageSize };
    refreshing = list.refreshAfterSave(() => load(params, true), pending.value ? undefined : id);
  }
  function refresh() {
    if (editing.value) return;
    return load({ ...(applied.value ?? query), pageNum: query.pageNum, pageSize: query.pageSize });
  }
  function page(num: number, size: number) {
    query.pageNum = query.pageSize === size ? num : 1;
    query.pageSize = size;
    void refresh();
  }
  async function load(params: Query, retain = false) {
    const token = ++generation,
      session = captureSession();
    if (!retain) {
      list.clear();
      list.locate(undefined);
    }
    events.value = [];
    historyOpen.value = false;
    if (!can('query') || (tab.value !== 'page' && !can(tab.value))) return;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.page(tab.value, params);
      if (token !== generation || !isCurrentSession(session)) return;
      total.value = Number(data.total);
      const last = Math.max(1, Math.ceil(total.value / params.pageSize));
      if (params.pageNum > last) {
        query.pageNum = last;
        await load({ ...params, pageNum: last }, retain);
        return;
      }
      applied.value = params;
      rows.value = data.list;
    } catch {
      if (token === generation && isCurrentSession(session)) {
        failed.value = true;
        rows.value = [];
        total.value = 0;
        applied.value = undefined;
      }
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  function openSource(mode: 'close' | 'generate', source: Row | undefined) {
    if (pending.value && !blocked.value && source && can(mode) && can('pending')) return editor.value?.showModal(mode, source);
  }
  async function execute() {
    const op = confirm.value,
      row = list.single,
      session = captureSession();
    if (blocked.value || !op || !can(op)) return;
    working.value = true;
    try {
      if (op === 'batchApprove') {
        if (!batchApprovable.value) return;
        const { data } = await api.approveBatch(list.targets);
        if (isCurrentSession(session)) message.success('已审核 ' + data.length + ' 张核算单');
      } else {
        if (!row || !allowed(domain, op, row.status)) return;
        await api.change(op, row);
        if (isCurrentSession(session)) message.success('已' + actions[op]);
      }
    } catch {
      if (isCurrentSession(session)) message.warning('请核对处理结果后再操作');
    } finally {
      if (isCurrentSession(session)) {
        working.value = false;
        confirm.value = undefined;
        await refresh();
      }
    }
  }
  async function history() {
    const row = list.single,
      session = captureSession(),
      token = generation;
    if (blocked.value || !row || !can('history')) return;
    working.value = true;
    try {
      const { data } = await api.history(row.id);
      if (token === generation && isCurrentSession(session) && can('history')) {
        events.value = data;
        historyOpen.value = true;
      }
    } catch {
      events.value = [];
    } finally {
      working.value = false;
    }
  }
  async function download() {
    if (!applied.value || blocked.value || !can('export')) return;
    working.value = true;
    try {
      await api.exportExcel({ ...applied.value, pageNum: 1 });
    } finally {
      working.value = false;
    }
  }
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')],
    () => {
      epoch.value++;
      tab.value = 'page';
      rows.value = [];
      total.value = 0;
      applied.value = undefined;
      loading.value = working.value = false;
      confirm.value = undefined;
      shown.value = [...base.value];
      reset();
    },
    { immediate: true }
  );
  watch(
    () => schema.value?.revision,
    (now, prior) => {
      if (prior != null && prior !== now && !editing.value) search();
    }
  );
  onBeforeUnmount(() => {
    generation++;
  });

  const { columns: personalListColumns, visible: hasColumn, changed: referenceSettingsChanged } = useReferenceTable(
    () => shown.value, () => company.value, () => [...(tab.value === 'page' ? company.value?.arranged ?? shown.value : shown.value), ...accountFields.value], () => tab.value === 'page',
  );
  const accountFields = useSourceColumns<Row>(() => rows.value, () => domain === 'account' && can('query'), [
    { source: 'personnelEmployee', slot: 'employee', label: '员工', id: (row) => row.employeeId,
      enabled: () => !pending.value && hasColumn('employeeName') && view('employeeId') && user.hasPermission('personnel:employee:query') &&
        user.canViewField('personnelEmployee', 'name') },
    { source: 'orderTask', slot: 'task', label: '任务', id: (row) => pending.value ? row.id : row.taskId,
      enabled: () => user.hasPermission('order:task:query') && user.canViewField('orderTask', 'number') &&
        (pending.value ? can('pending') && hasColumn('number') : view('taskId') && hasColumn('taskNumber')) },
  ]);
</script>
<style scoped>
  .performance-list {
    display: flex;
    flex-direction: column;
    min-height: 0;
    height: 100%;
  }
  .performance-list :deep(.ant-card) {
    flex: 1;
    min-height: 0;
  }
</style>
