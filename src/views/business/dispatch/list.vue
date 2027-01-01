<template>
  <a-alert v-if="can('query') && !sources()" type="warning" show-icon message="请检查裁剪工票、制单、工序和员工档案的来源权限" />
  <section v-else-if="can('query')" class="dispatch-list">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('planDate')" label="日计划" class="query-form-item">
          <a-date-picker v-model:value="query.planDate" value-format="YYYY-MM-DD" allow-clear @change="search" />
        </a-form-item>
        <a-form-item v-if="view('number') && view('ticketId')" class="query-form-item">
          <a-input
            v-model:value.trim="query.keyword"
            placeholder="扫描或输入工票号、派工单号"
            aria-label="工票号或派工单号"
            :maxlength="100"
            allow-clear
          />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item">
          <a-select v-model:value="query.status" aria-label="派工状态" placeholder="全部状态" style="width: 138px" allow-clear @change="search">
            <a-select-option v-for="(name, key) in statuses" :key="key" :value="key">{{ name }}</a-select-option>
          </a-select>
        </a-form-item>
        <FilterPins />
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <a-button v-if="searchable.length" type="link" @click="expanded = !expanded"
              >动态筛选{{ activeCount ? '（' + activeCount + '）' : '' }}</a-button
            >
            <FilterSettings :base="baseFilters" @apply="applyDefaults" />
          </a-space>
        </a-form-item>
      </a-row>
      <FieldFilters v-show="expanded" inline-pins @change="query.extensionFilter = $event" />
    </a-form>
    <a-card size="small" :bordered="false">
      <a-alert v-if="productionId !== undefined" type="info" message="仅显示当前生产订单关联的派工单。">
        <template #action>
          <a-button type="link" :disabled="blocked" @click="clearOrder">查看全部派工</a-button>
        </template>
      </a-alert>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked" @click="editor?.showModal()"><PlusOutlined />新建</a-button>
          <a-button :disabled="blocked || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button
            v-for="action in operations"
            :key="action"
            :danger="['reverse', 'cancel', 'unconfirm', 'revoke'].includes(action)"
            :disabled="blocked || !!editor?.visible"
            :title="editor?.visible ? '请先关闭详情' : undefined"
            @click="perform(action)"
          >
            {{ actions[action] }}
          </a-button>
          <CompanyTools
            ref="company"
            :module="resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="!!editor?.visible"
            inline-values
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="columnKey"
            :table-id="TABLE_ID_CONST.BUSINESS.DISPATCH_JOB"
            :model-value="columns"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" message="派工列表加载失败，请刷新重试" />
      <RecordTable
        v-else
        empty-hint="派工单关联已扫码的裁剪工票、已审核工序和在职员工。"
        v-bind="list.table"
        :columns="personalListColumns"
        :query="query"
        row-key="id"
        :data-source="rows"
        :loading="loading"
        size="small"
        bordered
        :pagination="false"
        :scroll="{ x: 'max-content' }"
        @query-change="search"
      >
        <template #bodyCell="{ column, text, record }">
          <a v-if="column.dataIndex === 'number' && text" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
          <a-tag
            v-else-if="column.dataIndex === 'status' && text"
            :color="text === 'RECEIVED' ? 'green' : text === 'REWORK' ? 'red' : text === 'PENDING' ? 'orange' : 'default'"
            >{{ statusName(text) }}</a-tag
          >
          <template v-else-if="numeric.has(column.dataIndex)">{{ text == null ? '—' : displayDecimal(text) }}</template>
          <template v-else-if="keys.has(column.dataIndex)">{{ text || '—' }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :disabled="loading"
          show-less-items
          show-size-changer
          show-quick-jumper
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="page"
        />
      </div>
    </a-card>
    <DispatchForm ref="editor" :navigation="list.navigation" @reload-list="list.refreshAfterSave(() => fetchRows(true), $event)" />
  </section>
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { handoverFields } from '/@/constants/business/dispatch/handover';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import {
    actions,
    columns as order,
    labels,
    resource,
    statuses,
    transitions,
    useDispatchAccess,
  } from '/@/constants/business/dispatch/dispatch-const';
  import type { Action, Dispatch, DispatchQuery, Status } from '/@/api/business/dispatch/dispatch-model';
  import { dispatchApi } from '/@/api/business/dispatch/dispatch-api';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import DispatchForm from '/@/views/business/dispatch/form.vue';

  const { can, view, sources, sourceKey, planNumber, allowed, user } = useDispatchAccess();
  const { searchable, activeCount, filters, schema } = provideDesign(resource, true);
  const route = useRoute();
  const router = useRouter();
  const productionId = computed(() => route.query.productionId);
  const expanded = ref(false);
  const editor = ref<InstanceType<typeof DispatchForm>>();
  const company = ref<InstanceType<typeof CompanyTools>>();
  const rows = ref<Dispatch[]>([]);
  const query = reactive<DispatchQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const failed = ref(false);
  const loading = ref(false);
  const blocked = computed(() => loading.value || !!editor.value?.busy || !can('query') || !sources());
  const numeric = new Set(['planQuantity', 'quantity', 'receivedQuantity', 'reworkQuantity', 'repairedQuantity']);
  const statusName = (value: Status) => statuses[value];
  const baseColumns = computed(() =>
    order.filter(view).map((dataIndex) => ({
      dataIndex,
      title: labels[dataIndex],
      width: numeric.has(dataIndex) ? 128 : dataIndex === 'status' ? 116 : 188,
      align: numeric.has(dataIndex) ? 'right' : 'left',
      ellipsis: true,
      headerQuery: handoverFields.some((item) => item.name === dataIndex) ? ('resize' as const) : true,
    }))
  );
  const keys = computed(() => new Set(baseColumns.value.map((c) => c.dataIndex)));
  const columnKey = computed(() => [...keys.value].join(','));
  const columns = ref([...baseColumns.value]);
  function setColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (column) => keys.value.has(column.dataIndex));
  }
  const list = useRecordList<Dispatch>(() => rows.value, {
    disabled: () => blocked.value,
    isOpen: () => !!editor.value?.visible,
    beforeLeave: async () => !editor.value?.visible || !!(await editor.value.requestClose()),
    open: (row) => editor.value?.showModal(row.id),
  });
  const operations = computed(() => {
    const row = list.single;
    return row?.status ? transitions[row.status].filter((op) => allowed(row, op)) : [];
  });
  async function perform(action: Action) {
    const row = list.single;
    if (row && !blocked.value && !editor.value?.visible && allowed(row, action)) await editor.value?.showModal(row.id, action, row.version);
  }
  const baseFilters = computed(() => {
    const result: Record<string, string> = {};
    if (view('status') && query.status) result.status = query.status;
    if (view('planDate') && query.planDate) result.planDate = query.planDate;
    if (view('number') && view('ticketId') && query.keyword) result.keyword = query.keyword;
    return result;
  });
  function applyDefaults(base: Record<string, string>) {
    query.status = view('status') && Object.hasOwn(statuses, base.status) ? (base.status as Status) : undefined;
    query.planDate = view('planDate') ? base.planDate : undefined;
    query.keyword = view('number') && view('ticketId') ? base.keyword : undefined;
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
  async function clearOrder() {
    const session = captureSession();
    if (blocked.value || (editor.value?.visible && !(await editor.value.requestClose())) || !isCurrentSession(session)) return;
    await router.replace({ query: { ...route.query, productionId: undefined } });
  }
  let epoch = 0;
  let applied: Partial<DispatchQuery> = {};
  function search() {
    query.pageNum = 1;
    applied = {
      ...baseFilters.value,
      extensionFilter: query.extensionFilter,
      headerFilters: query.headerFilters?.map((f) => ({ ...f })),
      headerSort: query.headerSort && { ...query.headerSort },
    };
    void refresh();
  }
  function page(num: number, size: number) {
    query.pageNum = size === query.pageSize ? num : 1;
    query.pageSize = size;
    void refresh();
  }
  function refresh() {
    return fetchRows(false);
  }
  async function fetchRows(afterSave: boolean) {
    const token = ++epoch;
    const session = captureSession();
    if (!afterSave) {
      list.clear();
      list.locate(undefined);
    }
    loading.value = false;
    if (!can('query') || !sources()) return;
    failed.value = false;
    loading.value = true;
    try {
      const source = productionId.value;
      if (source !== undefined && (typeof source !== 'string' || !/^[1-9]\d*$/.test(source))) throw new Error('生产订单参数无效');
      const { data } = await dispatchApi.page({ ...applied, productionId: source, pageNum: query.pageNum, pageSize: query.pageSize });
      if (token !== epoch || !isCurrentSession(session) || !can('query') || !sources()) return;
      rows.value = data.list;
      total.value = Number(data.total);
      const last = Math.max(1, Math.ceil(total.value / query.pageSize));
      if (query.pageNum > last) {
        query.pageNum = last;
        await fetchRows(afterSave);
      }
    } catch {
      if (token === epoch && isCurrentSession(session)) {
        rows.value = [];
        total.value = 0;
        failed.value = true;
      }
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  // 先同步失效，等当前授权刷新完毕后再合并查询，避免撤权及恢复之间的旧请求回填。
  const accessRevision = ref(0);
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, sourceKey, columnKey, productionId],
    () => {
      epoch++;
      columns.value = [...baseColumns.value];
      rows.value = [];
      total.value = 0;
      accessRevision.value++;
    },
    { flush: 'sync' }
  );
  watch(accessRevision, reset, { immediate: true });
  watch(
    () => schema.value?.revision,
    (current, old) => {
      if (old != null && current !== old) search();
    }
  );
  onBeforeUnmount(() => {
    epoch++;
  });

  const displayedColumns = computed(() => company.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: includesColumn, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => recordColumns.value
  );
  const referenceColumns = useProductionReferences(() => rows.value, [
    {
      source: 'cuttingPlan', label: '裁剪计划', slot: 'planId',
      enabled: () => view('ticketId') && sources() && planNumber() && includesColumn('ticketNumber'), id: row => row.planId,
    },
    {
      source: 'mpsOrder', label: '制单', slot: 'mpsId',
      enabled: () => view('ticketId') && sources() && planNumber() && includesColumn('ticketNumber'), id: row => row.mpsId,
    },
    {
      source: 'processOperation', label: '生产工序', slot: 'processId',
      enabled: () => sources() && view('processId') && includesColumn('processName'), id: row => row.processId,
    },
    {
      source: 'personnelEmployee', label: '派工员工', slot: 'employeeId',
      enabled: () => sources() && view('employeeId') && includesColumn('employeeName'), id: row => row.employeeId,
    },
    {
      source: 'personnelEmployee', label: '接收员工', slot: 'receiverId',
      enabled: () => sources() && view('receiverId') && includesColumn('receiverName'), id: row => row.receiverId,
    },
    {
      source: 'personnelTeam', label: '送出班组', slot: 'sendTeamId',
      enabled: () => sources() && view('sendTeamId') && includesColumn('sendTeamName'), id: row => row.sendTeamId,
    },
    {
      source: 'personnelTeam', label: '接收班组', slot: 'receiveTeamId',
      enabled: () => sources() && view('receiveTeamId') && includesColumn('receiveTeamName'), id: row => row.receiveTeamId,
    },
    {
      source: 'basicWarehouse', label: '交接仓库', slot: 'warehouseId',
      enabled: () => sources() && view('warehouseId') && includesColumn('warehouseName'), id: row => row.warehouseId,
    },
    {
      source: 'basicLocation', label: '交接库位', slot: 'locationId',
      enabled: () => sources() && view('locationId') && includesColumn('locationName'), id: row => row.locationId,
    },
  ]);
  const recordColumns = computed(() => [...displayedColumns.value, ...referenceColumns.value]);
</script>

<style scoped>
  .dispatch-list {
    min-width: 0;
    container-type: inline-size;
  }
  .query-form-item :deep(.ant-input-affix-wrapper) {
    width: 260px;
    max-width: 100%;
  }
</style>
