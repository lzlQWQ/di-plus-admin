<template>
  <section v-if="can('query')" class="cutting">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('number')" class="query-form-item" label="计划号">
          <a-input v-model:value.trim="query.keyword" :maxlength="80" allow-clear placeholder="裁剪计划号" />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item" label="状态">
          <EnumSelect v-model:value="query.status" :options="stateOptions" width="145px" placeholder="全部状态" @change="search" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <QuickFilter :key="epoch" :module="resource" :base="base" :value="query.extensionFilter" @apply="filter" @apply-defaults="defaults" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="busy || form?.isOpen" @click="form?.showModal()"
            ><PlusOutlined />从制单或排产转入</a-button
          >
          <a-button v-if="can('add') && can('batch')" :disabled="busy || form?.isOpen" @click="form?.showModal(undefined, true)">
            批量转裁剪计划
          </a-button>
          <a-button :disabled="busy || !list.single" @click="list.single && list.open(list.single)">详情与扫码</a-button>
          <CompanyTools
            ref="company"
            :key="epoch"
            :module="resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="!!form?.dirty"
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="epoch"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.CUTTING"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="裁剪计划加载失败，请重新查询" />
      <RecordTable
        v-else
        empty-hint="裁剪计划由生产制单或排产记录转入。"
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
        <template #bodyCell="{ record, column }">
          <a v-if="column.dataIndex === 'number'" @click.stop="list.open(record)" @dblclick.stop>{{ record.number }}</a>
          <span v-else-if="dutyFor(column.dataIndex)">{{ crewText(record, column.dataIndex) }}</span>
          <a-tag
            v-else-if="column.dataIndex === 'status'"
            :color="record.status === 'APPROVED' ? 'green' : record.status === 'DRAFT' ? 'gold' : undefined"
            >{{ states[record.status] }}</a-tag
          >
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
    <PlanForm ref="form" :key="'form' + epoch" :navigation="list.navigation" @reload-list="list.refreshAfterSave(() => fetchRows(true), $event)" />
  </section>
</template>
<script setup lang="ts">
  import { crewText, duties, dutyFor } from '/@/constants/business/cutting/plan/crew';
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, ref, reactive, shallowRef, watch, onBeforeUnmount } from 'vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import { cuttingApi as api } from '/@/api/business/cutting/plan/plan-api';
  import type { CuttingPlan, CuttingQuery } from '/@/api/business/cutting/plan/plan-model';
  import { resource, access, stateOptions, labels, planFields, states } from '/@/constants/business/cutting/plan/plan-const';
  import PlanForm from './form.vue';

  defineOptions({ name: 'CuttingPlanList' });
  const user = useUserStore();
  const { can, view } = access(user);
  const query = reactive<CuttingQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const rows = ref<CuttingPlan[]>([]),
    columns = ref<TableColumn[]>([]),
    total = ref(0);
  const form = shallowRef<InstanceType<typeof PlanForm>>(),
    company = shallowRef<InstanceType<typeof CompanyTools>>();
  const loading = ref(false),
    failed = ref(false),
    epoch = ref(0);
  const busy = computed(() => loading.value || !!form.value?.busy);
  const list = useRecordList<CuttingPlan>(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      const show = () => form.value?.showModal(row.id);
      return company.value ? company.value.detail(row.id, show) : show();
    },
  });
  const keys = computed(() => planFields.filter(view));
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => keys.value.some((k) => k === c.dataIndex));
  }
  const base = computed(() => {
    const result: Record<string, string> = {};
    if (view('number') && query.keyword) result.keyword = query.keyword;
    if (view('status') && query.status) result.status = query.status;
    return result;
  });
  let request = 0;
  function reload() {
    return fetchRows(false);
  }
  async function fetchRows(afterSave: boolean) {
    if (!can('query')) return;
    const token = ++request,
      session = captureSession();
    if (!afterSave) {
      list.clear();
      list.locate(undefined);
    }
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.page({ ...query });
      if (token !== request || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
    } catch (error) {
      if (token !== request || !isCurrentSession(session)) return;
      failed.value = true;
      rows.value = [];
      total.value = 0;
      errorReporter.captureError(error);
    } finally {
      if (token === request) loading.value = false;
    }
  }
  async function page(pageNum: number, pageSize: number) {
    if (!((await form.value?.requestClose()) ?? true)) return;
    Object.assign(query, { pageNum, pageSize });
    await reload();
  }
  const search = () => page(1, query.pageSize);
  const refresh = () => page(query.pageNum, query.pageSize);
  function filter(value?: string) {
    query.extensionFilter = value;
    void search();
  }
  function defaults(values: Record<string, string>, extensionFilter?: string) {
    query.keyword = view('number') ? values.keyword?.slice(0, 80) : undefined;
    query.status = view('status') && stateOptions.some((o) => o.value === values.status) ? values.status : undefined;
    Object.assign(query, { headerSort: undefined, headerFilters: undefined });
    filter(extensionFilter);
  }
  function reset() {
    defaults({});
  }
  watch(
    () => [user.permissionVersion, user.fieldPermissionMap, can('query'), keys.value.join(',')],
    () => {
      ++request;
      ++epoch.value;
      loading.value = false;
      rows.value = [];
      total.value = 0;
      list.clear();
      columns.value = keys.value.map((dataIndex) => ({
        key: dataIndex,
        dataIndex,
        title: labels[dataIndex],
        ellipsis: true,
        width: dutyFor(dataIndex) || ['number', 'mpsNumber', 'scheduleNumber', 'createTime', 'updateTime'].includes(dataIndex) ? 205 : 140,
        headerQuery: ['number', 'status', 'quantity', 'marker', 'cutDate', 'layers', 'ratio', 'bundleSize'].includes(dataIndex) ? true : 'resize',
      }));
      Object.assign(query, {
        pageNum: 1,
        keyword: undefined,
        status: undefined,
        extensionFilter: undefined,
        headerSort: undefined,
        headerFilters: undefined,
      });
      void reload();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    ++request;
  });

  const displayedColumns = computed(() => company.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: includesColumn, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => recordColumns.value
  );
  const referenceColumns = useProductionReferences(() => rows.value, [
    ...duties.map((role) => ({
      source: 'personnelEmployee' as const, label: role.label, slot: role.key,
      enabled: () => view(role.key) && includesColumn(role.names), id: (row: CuttingPlan) => row[role.key],
    })),
    {
      source: 'mpsOrder', label: '制单', slot: 'mpsId',
      enabled: () => view('mpsLineId') && includesColumn('mpsNumber'), id: row => row.mpsId,
    },
    {
      source: 'supplySchedule', label: '排产单', slot: 'scheduleId',
      enabled: () => view('scheduleId') && includesColumn('scheduleNumber'), id: row => row.scheduleId,
    },
  ]);
  const recordColumns = computed(() => [...displayedColumns.value, ...referenceColumns.value]);
</script>
<style scoped>
  .cutting {
    min-width: 0;
    container-type: inline-size;
  }
</style>
