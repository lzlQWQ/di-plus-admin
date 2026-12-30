<template>
  <section class="workpay">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('number')" class="query-form-item" label="工资单号"><a-input v-model:value="query.number" allow-clear /></a-form-item>
        <a-form-item v-if="view('month')" class="query-form-item" label="工资月份"
          ><a-date-picker v-model:value="query.month" picker="month" value-format="YYYY-MM"
        /></a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item" label="状态"
          ><a-select v-model:value="query.status" :options="statusOptions" placeholder="全部状态" allow-clear style="width: 140px"
        /></a-form-item>
        <a-form-item class="query-form-item"
          ><a-space wrap>
            <QuickFilter
              :module="resource"
              :value="query.extensionFilter"
              @apply="
                (value?: string) => {
                  query.extensionFilter = value;
                  search();
                }
              "
            />
            <a-button html-type="submit" type="primary">查询</a-button><a-button @click="reset">重置</a-button>
          </a-space></a-form-item
        >
      </a-row>
    </a-form>
    <main>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="busy || !canAdd" @click="form?.showModal()"><PlusOutlined />新建</a-button>
          <a-button :disabled="busy || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button v-if="canHistory" :disabled="busy || !list.single" @click="showHistory">变更记录</a-button>
          <a-button
            v-for="action in operations"
            :key="action"
            :danger="action === 'void' || action === 'reverse'"
            :disabled="busy || !ready(action)"
            @click="execute(action)"
            >{{ actions[action][1] }}</a-button
          >
          <a-button v-privilege="'workpay:sheet:export'" :disabled="busy" @click="download">导出</a-button>
          <CompanyTools
            ref="company"
            inline-values
            :module="resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="!!form?.dirty"
            @changed="reset"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :table-id="TABLE_ID_CONST.BUSINESS.WORKPAY_SHEET"
            :model-value="columns"
            :refresh="load"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <RecordTable
        empty-hint="工资单按员工和月份汇总裁床、派工、质检等工票。"
        v-bind="list.table"
        row-key="id"
        bordered
        :query="query"
        :columns="personalListColumns"
        :data-source="rows"
        :loading="busy"
        :pagination="false"
        size="small"
        :scroll="{ x: 'max-content' }"
        @query-change="search"
      >
        <template #bodyCell="{ column, record }">
          <a-tag
            v-if="column.dataIndex === 'status'"
            :color="record.status === 'POSTED' ? 'green' : record.status === 'DRAFT' ? 'gold' : undefined"
            >{{ stateName(record) }}</a-tag
          >
          <template v-else-if="keys.includes(column.dataIndex)">{{ display(record, column.dataIndex) }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :disabled="busy"
          show-size-changer
          show-quick-jumper
          show-less-items
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="paginate"
        />
      </div>
    </main>
    <SheetForm ref="form" :navigation="list.navigation" @reload-list="afterSave" />
    <a-modal v-if="canHistory && history" open title="工资变更记录" :footer="null" @cancel="history = undefined">
      <a-list :data-source="history" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }">
        <template #renderItem="{ item }"
          ><a-list-item
            ><a-space wrap
              ><strong>{{ item.operation }}</strong>
              <span>{{ item.occurTime?.replace('T', ' ') }}</span>
              <span v-if="item.price">{{ displayDecimal(item.previousPrice) }} → {{ displayDecimal(item.price) }}</span>
              <span v-if="item.amount">¥ {{ displayDecimal(item.amount) }}</span>
              <span v-if="item.reason">{{ item.reason }}</span>
            </a-space></a-list-item
          ></template
        >
      </a-list>
    </a-modal>
  </section>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useSourceColumns } from '/@/components/business/workforce/references';
  import { computed, reactive, ref, watch } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import { PlusOutlined } from '@ant-design/icons-vue';
  import { workpayApi as api } from '/@/api/business/workpay/sheet/sheet-api';
  import type { Saved, Action, History, Query } from '/@/api/business/workpay/sheet/sheet-model';
  import { actions, eligible, labels, states, resource } from '/@/constants/business/workpay/sheet/sheet-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import SheetForm from '/@/views/business/workpay/sheet/form.vue';

  defineOptions({ name: 'WorkpaySheetList' });
  const user = useUserStore();
  const can = (action: string) => user.permissionsReady && user.hasPermission('workpay:sheet:' + action);
  const view = (key: string) =>
    user.canViewField(resource, key) &&
    (key !== 'employeeId' || (user.hasPermission('personnel:employee:query') && user.canViewField('personnelEmployee', 'name')));
  const canAdd = computed(
    () =>
      view('status') &&
      ['employeeId', 'month', 'items', 'kind', 'quantity', 'price', 'processName'].every(
        (key) => view(key) && user.canEditField(resource + 'Create', key)
      )
  );
  const canHistory = computed(() => user.hasPermission('support:dataChangeLog:query') && view('status') && can('query'));
  const widths: Record<string, number> = {
    number: 190, status: 115, month: 115, employeeId: 142, amount: 128, baseAmount: 128, includeReward: 100, reward: 124,
    remark: 210, createTime: 180, updateTime: 180,
  };
  const keys = Object.keys(widths);
  const statusOptions = Object.entries(states).map(([value, label]) => ({ value, label }));
  const rows = ref<Saved[]>([]),
    busy = ref(false),
    total = ref(0),
    history = ref<History[]>();
  const columns = ref<TableColumn[]>([]);
  const query = reactive<Query>({ pageNum: 1, pageSize: PAGE_SIZE });
  const form = ref<InstanceType<typeof SheetForm>>();
  const company = ref<InstanceType<typeof CompanyTools>>();
  let refreshing: Promise<void> | undefined;
  const list = useRecordList<Saved>(() => rows.value, {
    disabled: () => busy.value,
    beforeLeave: async () => {
      if (form.value?.open && !(await form.value.requestClose())) return false;
      await refreshing;
      return true;
    },
    isOpen: () => !!form.value?.open,
    open: (row) => (company.value ? company.value.detail(row.id, () => form.value!.showModal(row.id)) : form.value?.showModal(row.id)),
  });
  const operations = computed(() => (Object.keys(actions) as Action[]).filter(can));
  const ready = (op: Action) =>
    !form.value?.open &&
    list.single &&
    eligible(list.single.status).includes(op) &&
    ['status', 'employeeId', 'month', 'amount', 'baseAmount', 'items'].every(view);
  const stateName = (row: Saved) => row.status && states[row.status];
  const display = (row: Saved, key: keyof Saved) =>
    key === 'employeeId'
      ? row.employeeName
      : key === 'includeReward'
      ? row.includeReward
        ? '是'
        : '否'
      : ['amount', 'reward', 'baseAmount'].includes(key)
      ? displayDecimal(row[key])
      : String(row[key] ?? '—').replace(/^(\d{4}-\d{2}-\d{2})T/, '$1 ');
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => keys.includes(c.dataIndex) && view(c.dataIndex));
  }
  let sequence = 0;
  function afterSave(id?: string) {
    refreshing = list.refreshAfterSave(() => load(true), id);
  }
  async function load(retain = false) {
    const token = ++sequence,
      session = captureSession();
    if (!retain || !can('query')) {
      list.clear();
      list.locate(undefined);
      rows.value = [];
      total.value = 0;
    }
    if (!can('query')) return;
    busy.value = true;
    try {
      const { data } = await api.page({ ...query });
      if (token !== sequence || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = data.total;
    } catch {
      if (token === sequence && isCurrentSession(session)) {
        rows.value = [];
        total.value = 0;
        message.warning('列表加载失败，请手动刷新核对');
      }
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  function search() {
    query.pageNum = 1;
    return load();
  }
  function reset() {
    Object.assign(query, {
      month: undefined,
      number: undefined,
      status: undefined,
      headerFilters: undefined,
      headerSort: undefined,
      extensionFilter: undefined,
    });
    return search();
  }
  function paginate(page: number, size: number) {
    query.pageNum = query.pageSize === size ? page : 1;
    query.pageSize = size;
    void load();
  }
  async function download() {
    if (busy.value || !can('export')) return;
    busy.value = true;
    try {
      await api.exportExcel({ ...query });
    } finally {
      busy.value = false;
    }
  }
  async function showHistory() {
    if (!list.single || !canHistory.value || busy.value) return;
    const session = captureSession();
    busy.value = true;
    try {
      const { data } = await api.history(list.single.id);
      if (isCurrentSession(session)) history.value = data;
    } finally {
      busy.value = false;
    }
  }
  function execute(op: Action) {
    const row = list.single;
    if (!row || busy.value || !ready(op) || !can(op)) return;
    const session = captureSession();
    Modal.confirm({
      title: '确认' + actions[op][1] + '所选工资单？',
      content:
        op === 'post' ? '将锁定工票和选计的绩效，仅在系统内过账，不发起付款。' : op === 'void' ? '工票将解除占用，原单和工价历史保留。' : undefined,
      async onOk() {
        if (busy.value || row !== list.single || !ready(op) || !can(op) || !isCurrentSession(session)) return;
        busy.value = true;
        try {
          await api.transition(op, row);
          message.success('工资单已' + actions[op][1]);
        } finally {
          busy.value = false;
          await load();
        }
      },
    });
  }
  watch(
    () => [can('query'), ...keys.map(view)],
    () => {
      history.value = undefined;
      columns.value = keys
        .filter(view)
        .map((dataIndex) => ({
          dataIndex,
          title: labels[dataIndex],
          width: widths[dataIndex],
          headerQuery: ['month', 'status', 'number', 'createTime', 'updateTime'].includes(dataIndex) ? undefined : ('resize' as const),
        }));
      void reset();
    },
    { immediate: true }
  );

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => [...(company.value?.arranged ?? columns.value), ...employeeFields.value],
  );
  const employeeFields = useSourceColumns<Saved>(() => rows.value, () => can('query') && view('employeeId') &&
    referenceVisible('employeeId'), [
    { source: 'personnelEmployee', slot: 'employee', label: '员工', id: (row) => row.employeeId },
  ]);
</script>
<style scoped>
  .workpay,
  main {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    min-width: 0;
    height: 100%;
  }
  main {
    background: var(--ant-color-bg-container);
    padding: 12px;
    border-radius: 8px;
  }
</style>
