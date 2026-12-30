<template>
  <div v-if="can('query')" class="product-catalog">
    <a-form class="query-form" :model="query" :disabled="busy || opened" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('code')" class="query-form-item" label="托盘编码">
          <a-input v-model:value.trim="query.code" allow-clear :maxlength="50" placeholder="输入托盘编码" />
        </a-form-item>
        <a-form-item v-if="view('name')" class="query-form-item" label="托盘名称">
          <a-input v-model:value.trim="query.name" allow-clear :maxlength="100" placeholder="输入托盘名称" />
        </a-form-item>
        <a-form-item v-if="warehouse" class="query-form-item" label="仓库">
          <CommonSelect
            type="palletWarehouse"
            v-model:value="query.warehouseId"
            :params="{ filter: true }"
            width="176px"
            remote-search
            placeholder="全部仓库"
            @change="query.locationId = undefined"
          />
        </a-form-item>
        <a-form-item v-if="location" class="query-form-item" label="库位">
          <CommonSelect
            type="palletLocation"
            :key="query.warehouseId"
            :disabled="!query.warehouseId"
            v-model:value="query.locationId"
            :params="{ warehouseId: query.warehouseId, filter: true }"
            remote-search
            width="176px"
            placeholder="先选仓库"
          />
        </a-form-item>
        <a-form-item v-if="view('loaded')" label="装载状态" class="query-form-item">
          <BooleanSelect v-model:value="query.loaded" true-label="非空盘" false-label="空盘" placeholder="全部" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <QuickFilter module="basicPallet" :value="query.extensionFilter" @apply="applyFilter" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="busy || opened" @click="create"><PlusOutlined />新建</a-button>
          <a-button :disabled="busy || opened || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button v-if="can('report') && location && view('palletCount')" :disabled="busy || opened" @click="output(false)">仓位报表</a-button>
          <a-button v-if="can('export')" :disabled="busy || opened" @click="output(true)">导出</a-button>
          <CompanyTools ref="tools" module="basicPallet" :columns="columns" :rows="rows" :targets="list.targets" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="signature"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.BASIC_PALLET"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" message="加载失败，请重新查询" show-icon />
      <a-empty v-else-if="!columns.length" description="没有可见列，请检查字段授权" />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="id"
        bordered
        size="small"
        :columns="personalListColumns"
        :data-source="rows"
        :loading="busy"
        :scroll="{ x: 'max-content' }"
        :pagination="false"
        :query="query"
        @query-change="search"
      >
        <template #bodyCell="{ column, text, record }">
          <a v-if="column.dataIndex === 'code'" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
          <a-tag v-else-if="column.dataIndex === 'loaded'" :color="text ? 'blue' : 'default'">{{ text ? '非空盘' : '空盘' }}</a-tag>
          <template v-else-if="!Object.hasOwn(headings, column.dataIndex)">{{ design.display(column.dataIndex, record) }}</template>
          <template v-else>{{ text ?? '—' }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :total="total"
          show-size-changer
          show-quick-jumper
          :show-total="showTableTotal"
          @change="page"
        />
      </div>
    </a-card>
    <a-modal v-model:open="reportOpen" title="仓位报表" centered :width="900" :footer="null">
      <RecordTable
        @column-visibility="reportAnchors.changed"
        row-key="key"
        :columns="positionColumns"
        :data-source="summary"
        :scroll="{ x: 'max-content', y: 'max(120px, 65dvh - 84px)' }"
        size="small"
        :table-id="TABLE_ID_CONST.BUSINESS.BASIC_PALLET_REPORT"
        :pagination="false"
        bordered
      />
    </a-modal>
    <PalletForm ref="form" :navigation="list.navigation" @reload-list="saved" />
  </div>
  <a-result v-else status="403" title="请检查托盘查询权限" />
</template>
<script setup lang="ts">
  import { useReferenceAnchors, useReferenceTable } from '/@/components/business/design/reference-table';
  import { archiveColumnVisible, useArchiveTable } from '/@/components/business/basic/archive-reference';
  import { computed, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { palletApi } from '/@/api/business/basic/pallet/pallet-api';
  import type { Id } from '/@/types/id';
  import type { Pallet, PalletQuery, PositionSummary } from '/@/api/business/basic/pallet/pallet-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { provideDesign } from '/@/components/business/design/page-design';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import PalletForm from './form.vue';

  const user = useUserStore(),
    design = provideDesign('basicPallet', true);
  const can = (key: string) => user.permissionsReady && user.hasPermission('basic:pallet:' + key);
  const view = (key: string) => user.canViewField('basicPallet', key);
  const source = (key: string) => user.canViewField(key, 'name') || user.canViewField(key, 'code');
  const warehouse = computed(() => view('warehouseId') && user.hasPermission('basic:warehouse:query') && source('basicWarehouse'));
  const location = computed(() => warehouse.value && view('locationId') && user.hasPermission('basic:location:query') && source('basicLocation'));
  const query = ref<PalletQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const rows = ref<Pallet[]>([]),
    total = ref(0),
    busy = ref(false),
    failed = ref(false);
  const reportOpen = ref(false),
    summary = ref<(PositionSummary & { key: number })[]>([]);
  const tools = shallowRef<InstanceType<typeof CompanyTools>>(),
    form = ref<InstanceType<typeof PalletForm>>();
  const opened = computed(() => !!form.value?.opened);
  const list = useRecordList(() => rows.value, {
    disabled: () => busy.value || !!form.value?.busy,
    isOpen: () => opened.value,
    beforeLeave: leaveEditor,
    open: (row) => {
      return form.value?.showModal(row.id);
    },
  });
  const headings = {
    code: '托盘编码',
    name: '托盘名称',
    warehouseName: '仓库',
    locationName: '库位',
    loaded: '装载状态',
    boxCount: '箱数',
    quantity: '件数',
    remark: '备注',
    createByName: '创建人',
    createTime: '创建时间',
    updateByName: '更新人',
    updateTime: '更新时间',
  };
  const permitted = (key: string) =>
    key === 'warehouseName'
      ? warehouse.value
      : key === 'locationName'
      ? location.value
      : view(key === 'loadedCount' ? 'loaded' : key.replace(/ByName$/, 'By'));
  const base = computed<TableColumn[]>(() => [
    ...Object.entries(headings)
      .filter(([key]) => permitted(key))
      .map(([dataIndex, title]) => ({
        title,
        dataIndex,
        width: ['code', 'updateTime', 'createTime'].includes(dataIndex) ? 184 : 136,
        headerQuery: dataIndex.endsWith('Name') || dataIndex === 'loaded' ? ('resize' as const) : true,
      })),
    ...design.columns.value,
  ]);
  const reportColumns = computed(() =>
    Object.entries({
      warehouseName: '仓库',
      locationName: '库位',
      palletCount: '托盘数',
      loadedCount: '非空盘数',
      boxCount: '箱数',
      quantity: '件数',
    })
      .filter(([key]) => permitted(key))
      .map(([dataIndex, title]) => ({ title, dataIndex, width: 140 }))
  );
  const signature = computed(() => base.value.map((c) => c.dataIndex + ':' + c.title).join('|'));
  const columns = ref<TableColumn[]>([]);
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => base.value.some((item) => item.dataIndex === c.dataIndex));
  }
  watch(base, () => setColumns(base.value), { immediate: true });
  let sequence = 0;
  let pendingRefresh: Promise<boolean> | undefined;
  function saved(id?: Id) {
    pendingRefresh = list.refreshAfterSave(() => loadPage(true), id);
    return pendingRefresh;
  }
  async function leaveEditor(): Promise<boolean> {
    if (!form.value?.opened) return true;
    const previous = pendingRefresh;
    if (!(await form.value.requestClose())) return false;
    return previous === pendingRefresh || (await pendingRefresh) === true;
  }
  async function refresh() {
    if (!can('query') || (opened.value && !(await form.value?.requestClose()))) return;
    await loadPage(false);
  }
  async function loadPage(retained: boolean) {
    if (!can('query')) return false;
    const token = ++sequence,
      session = captureSession();
    busy.value = true;
    failed.value = false;
    if (!retained) {
      list.clear();
      list.locate(undefined);
      rows.value = [];
      total.value = 0;
    }
    try {
      const { data } = await palletApi.queryPage({ ...query.value });
      if (token !== sequence || !isCurrentSession(session) || !can('query')) return false;
      rows.value = data.list;
      total.value = data.total;
      return true;
    } catch {
      if (token === sequence && isCurrentSession(session)) {
        failed.value = true;
        rows.value = [];
        total.value = 0;
      }
      return false;
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  function page(num: number, size: number) {
    query.value.pageNum = num;
    query.value.pageSize = size;
    void refresh();
  }
  function search() {
    page(1, query.value.pageSize);
  }
  function applyFilter(value?: string) {
    query.value.extensionFilter = value;
    search();
  }
  function reset() {
    query.value = { pageNum: 1, pageSize: query.value.pageSize };
    design.filters.value = {};
    search();
  }
  function create() {
    if (!can('add') || !view('name') || !user.canEditField('basicPalletCreate', 'name')) return message.warning('新建需要托盘名称的查看及新增权限');
    void form.value?.showModal();
  }
  async function output(excel: boolean) {
    if (busy.value || !can(excel ? 'export' : 'report')) return;
    const token = ++sequence,
      session = captureSession();
    busy.value = true;
    try {
      if (excel) {
        await palletApi.exportExcel({ ...query.value });
        return;
      }
      const { data } = await palletApi.report({ ...query.value });
      if (token !== sequence || !isCurrentSession(session)) return;
      summary.value = data.map((row, key) => ({ ...row, key }));
      reportOpen.value = true;
    } catch {
      if (token === sequence) message.error('请求失败，请检查筛选条件和权限');
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')],
    () => {
      sequence++;
      rows.value = [];
      total.value = 0;
      busy.value = false;
      summary.value = [];
      reportOpen.value = false;
      reset();
    },
    { immediate: true }
  );

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => tools.value, () => archiveColumns.value,
  );
  const archiveColumns = useArchiveTable(
    () => tools.value?.arranged ?? columns.value,
    () => rows.value,
    [
      {
        source: 'basicWarehouse', label: '仓库', slot: 'warehouse', ids: (row) => row.warehouseId,
        enabled: () => !busy.value && can('query') && !failed.value &&
          warehouse.value &&
          referenceVisible('warehouseName'),
      },
      {
        source: 'basicLocation', label: '库位', slot: 'location', ids: (row) => row.locationId,
        enabled: () => !busy.value && can('query') && !failed.value &&
          location.value &&
          referenceVisible('locationName'),
      },
    ]
  );

  const reportAnchors = useReferenceAnchors();
  const positionColumns = useArchiveTable(
    () => reportColumns.value,
    () => summary.value,
    [
      {
        source: 'basicWarehouse', label: '仓库', slot: 'reportwarehouse', ids: (row) => row.warehouseId,
        enabled: () => reportOpen.value && can('report') && can('query') && view('palletCount') && location.value &&
          warehouse.value &&
          reportAnchors.visible('warehouseName') && archiveColumnVisible(reportColumns.value, 'warehouseName'),
      },
      {
        source: 'basicLocation', label: '库位', slot: 'reportlocation', ids: (row) => row.locationId,
        enabled: () => reportOpen.value && can('report') && can('query') && view('palletCount') && location.value &&
          location.value &&
          reportAnchors.visible('locationName') && archiveColumnVisible(reportColumns.value, 'locationName'),
      },
    ]
  );
</script>
