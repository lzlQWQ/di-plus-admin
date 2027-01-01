<template>
  <section v-if="can('query')">
    <a-form :model="query" class="query-form" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="keywords.length" class="query-form-item" label="计时单号">
          <a-input v-model:value.trim="query.keyword" allow-clear :maxlength="50" :placeholder="keywordHint" />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item" label="状态">
          <EnumSelect v-model:value="query.status" :options="statusOptions" width="150px" placeholder="全部状态" :disabled="busy" @change="search" />
        </a-form-item>
        <a-form-item v-if="view('workDate')" class="query-form-item" label="计时月份">
          <a-date-picker v-model:value="query.month" picker="month" value-format="YYYY-MM" placeholder="全部月份" allow-clear @change="search" />
        </a-form-item>
        <a-form-item v-if="view('employeeId') && employee()" class="query-form-item" label="计时员工">
          <CommonSelect type="personnelEmployee" remote-search :value="query.employeeId" placeholder="全部员工" @option-change="selectEmployee" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="defaults({})"><ReloadOutlined />重置</a-button>
            <QuickFilter :key="epoch" :module="resource" :base="base" :value="query.extensionFilter" @apply="filter" @apply-defaults="defaults" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked || !canCreate" data-design-button="新建" @click="form?.open()">
            <PlusOutlined />新建计时工单
          </a-button>
          <a-button :disabled="blocked || !list.single" data-design-button="详情" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button v-if="can('update')" :disabled="blocked || !permitted('update', list.single)" data-design-button="编辑"
            @click="list.single && list.open(list.single)">编辑</a-button>
          <a-button
            v-for="action in available"
            :key="action.key"
            :danger="action.key === 'void'"
            :data-design-button="action.label"
            :disabled="blocked || !permitted(action.key, list.single)"
            @click="confirmAction(action.key, action.label)"
          >{{ action.label }}</a-button>
          <a-button v-if="can('export')" v-privilege="'workpay:hours:export'" data-design-button="导出" :loading="exporting"
            :disabled="blocked || !applied" @click="download">导出</a-button>
          <CompanyTools
            ref="company"
            :key="epoch"
            :module="resource"
            :columns="columns"
            :rows="rows"
            inline-values
            :targets="list.targets"
            :unsaved="!!form?.dirty"
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="epoch + '-' + tableId"
            :model-value="columns"
            :table-id="tableId"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon :message="title + '加载失败，请重新查询'" />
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
        <template #bodyCell="{ column, record }">
          <a v-if="column.dataIndex === primary && record[primary]" @click.stop="list.open(record)" @dblclick.stop>{{ record[primary] }}</a>
          <template v-else-if="keys.includes(column.dataIndex)">{{ display(record, column.dataIndex) }}</template>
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
    <HoursForm
      :key="'form' + epoch"
      ref="form"
      :navigation="form?.recordId === list.current?.id ? list.navigation : undefined"
      @saved="saved"
    />
  </section>
  <a-alert v-else-if="user.permissionsReady" type="warning" show-icon message="无权查询计时工单" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useSourceColumns } from '/@/components/business/workforce/references';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import type { Hours, HoursQuery } from '/@/api/business/workpay/hours/hours-model';
  import type { Id } from '/@/types/id';
  import { workHoursApi as api } from '/@/api/business/workpay/hours/hours-api';
  import { isStatus, statusOptions, transitions, type HoursAction } from '/@/constants/business/workpay/hours/hours-const';
  import { access, display, labels, fields, resource, title, searchable } from './rules';
  import HoursForm from './form.vue';

  const user = useUserStore();
  const { view, can, add, employee, permitted } = access(user);
  const available = computed(() => transitions.filter((item) => can(item.key)));
  const primary = 'number';
  const tableId = TABLE_ID_CONST.BUSINESS.WORK_HOURS;
  const query = reactive<HoursQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const applied = shallowRef<HoursQuery>();
  const rows = ref<Hours[]>([]),
    columns = ref<TableColumn[]>([]),
    total = ref(0),
    epoch = ref(0);
  const company = shallowRef<InstanceType<typeof CompanyTools>>(),
    form = shallowRef<InstanceType<typeof HoursForm>>();
  const loading = ref(false),
    exporting = ref(false),
    switching = ref(false),
    failed = ref(false);
  const busy = computed(() => loading.value || exporting.value || switching.value || !!form.value?.busy);
  const blocked = computed(() => busy.value || !!form.value?.isOpen);
  const canCreate = computed(() => add());
  const keys = computed(() => fields.filter(view));
  const keywords = computed(() => searchable.filter(view));
  const keywordHint = computed(() => keywords.value.map((key) => labels[key]).join(' / '));
  const list = useRecordList<Hours>(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      const show = () => form.value?.open(row.id);
      return company.value ? company.value.detail(row.id, show) : show();
    },
  });
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (col) => keys.value.some((key) => key === col.dataIndex));
  }
  const base = computed(() => {
    const values: Record<string, string> = {};
    if (keywords.value.length && query.keyword) values.keyword = query.keyword.trim();
    if (view('status') && isStatus(query.status)) values.status = query.status;
    return values;
  });
  let sequence = 0;
  async function reload(retain = false): Promise<boolean> {
    if (!can('query')) return false;
    const token = ++sequence,
      session = captureSession();
    const current = () => token === sequence && isCurrentSession(session) && can('query');
    const params: HoursQuery = retain && applied.value ? { ...applied.value, pageNum: query.pageNum } : {
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      keyword: base.value.keyword,
      status: view('status') && isStatus(query.status) ? query.status : undefined,
      month: view('workDate') ? query.month || undefined : undefined,
      employeeId: view('employeeId') && employee() ? query.employeeId : undefined,
      extensionFilter: query.extensionFilter,
      headerFilters: query.headerFilters?.map((filter) => ({ ...filter })),
      headerSort: query.headerSort ? { ...query.headerSort } : undefined,
    };
    if (!retain) {
      list.clear();
      list.locate(undefined);
    }
    if (!retain) applied.value = undefined;
    failed.value = false;
    loading.value = true;
    try {
      const { data } = await api.queryPage(params);
      if (!current()) return false;
      if (data.list.some((row) => (params.status && row.status !== params.status) ||
        (params.employeeId && row.employeeId !== params.employeeId) || (params.month && !row.workDate?.startsWith(params.month + '-')))) {
        throw new Error('计时工单的归属或状态已变化');
      }
      total.value = Number(data.total);
      if (!data.list.length && query.pageNum > 1 && total.value <= (query.pageNum - 1) * query.pageSize) {
        query.pageNum = Math.max(1, Math.ceil(total.value / query.pageSize));
        return await reload(retain);
      }
      rows.value = data.list;
      applied.value = params;
      return true;
    } catch (error) {
      if (!current()) return false;
      applied.value = undefined;
      rows.value = [];
      total.value = 0;
      failed.value = true;
      errorReporter.captureError(error);
      return false;
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  async function page(pageNum: number, pageSize: number) {
    if (switching.value || exporting.value || !((await form.value?.requestClose()) ?? true)) return;
    Object.assign(query, { pageNum, pageSize });
    await reload();
  }
  const selectEmployee = (id?: Id) => {
    query.employeeId = id;
    void search();
  };
  const search = () => page(1, query.pageSize);
  const refresh = () => page(query.pageNum, query.pageSize);
  const saved = (id?: Id) => {
    void list.refreshAfterSave(() => reload(true), id);
  };
  function filter(value?: string) {
    query.extensionFilter = value;
    void search();
  }
  function defaults(values: Record<string, string>, extensionFilter?: string) {
    query.headerFilters = undefined;
    query.headerSort = undefined;
    query.keyword = keywords.value.length ? values.keyword?.slice(0, 50) : undefined;
    query.status = view('status') && isStatus(values.status) ? values.status : undefined;
    query.employeeId = undefined;
    query.month = undefined;
    filter(extensionFilter);
  }
  async function download() {
    if (blocked.value || !can('export') || !applied.value) return;
    exporting.value = true;
    const session = captureSession();
    try {
      await api.exportExcel({ ...applied.value, pageNum: 1 });
    } catch (error) {
      if (isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      exporting.value = false;
    }
  }
  function confirmAction(action: HoursAction, label: string) {
    const row = list.single;
    if (blocked.value || !row || !permitted(action, row)) return;
    const session = captureSession(),
      revision = epoch.value;
    const current = () => revision === epoch.value && isCurrentSession(session);
    const input = { id: row.id, version: row.version };
    switching.value = true;
    Modal.confirm({
      title: '确认' + label + (view(primary) && row[primary] ? '「' + row[primary] + '」' : '当前' + title) + '？',
      okText: label,
      cancelText: '取消',
      okType: action === 'void' ? 'danger' : 'primary',
      async onOk() {
        if (!current() || !permitted(action, row) || row.id !== input.id || row.version !== input.version) return;
        try {
          await api.transition(action, input);
          if (current()) message.success('已' + label);
        } catch (error) {
          if (current()) {
            if (!readSaveFailure(error).code) message.warning('处理结果未知，请刷新核对，不要重复提交');
            errorReporter.captureError(error);
          }
        } finally {
          if (current()) await reload();
        }
      },
      afterClose() {
        switching.value = false;
      },
    });
  }
  watch(
    [
      () => user.sessionGeneration,
      () => user.permissionVersion,
      () => can('query'),
      () => keys.value.join(','),
      () => fields.filter((key) => user.canEditField(resource, key)).join(','),
      () => fields.filter((key) => user.canEditField(resource + 'Create', key)).join(','),
    ],
    () => {
      sequence++;
      epoch.value++;
      loading.value = false;
      rows.value = [];
      total.value = 0;
      list.clear();
      applied.value = undefined;
      columns.value = keys.value.map((dataIndex) => ({
        dataIndex,
        key: dataIndex,
        title: labels[dataIndex],
        ellipsis: true,
        width: ['createTime', 'updateTime'].includes(dataIndex) ? 185 : ['taskName', 'operationId', 'remark', 'number'].includes(dataIndex) ? 205 : 145,
        headerQuery: ['status', 'number', 'workDate', 'quantity', 'hours', 'price', 'amount', 'remark', 'createTime', 'updateTime'].includes(dataIndex) ? true : 'resize',
      }));
      Object.assign(query, {
        pageNum: 1,
        keyword: undefined,
        status: undefined,
        employeeId: undefined,
        month: undefined,
        headerFilters: undefined,
        headerSort: undefined,
        extensionFilter: undefined,
      });
      void reload();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    sequence++;
    epoch.value++;
  });

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => [...(company.value?.arranged ?? columns.value), ...sourceFields.value],
  );
  const sourceFields = useSourceColumns<Hours>(() => rows.value, () => can('query') && !loading.value && !failed.value, [
    { source: 'personnelEmployee', label: '员工', slot: 'employee', id: (row) => row.employeeId,
      enabled: () => employee() && view('employeeId') && referenceVisible('employeeId') },
    { source: 'cuttingPlan', label: '裁剪计划', slot: 'plan', id: (row) => row.planId,
      enabled: () => view('planId') && referenceVisible('planId') },
    { source: 'processOperation', label: '生产工序', slot: 'operation', id: (row) => row.operationId,
      enabled: () => view('operationId') && referenceVisible('operationId') },
    { source: 'dispatchJob', label: '派工', slot: 'dispatch', id: (row) => row.dispatchId,
      enabled: () => view('dispatchId') && referenceVisible('dispatchId') },
  ]);
</script>
