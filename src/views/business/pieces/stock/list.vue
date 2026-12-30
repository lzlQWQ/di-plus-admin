<template>
  <section v-if="can('query')" class="piece-list">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('number')" class="query-form-item" label="单号">
          <a-input v-model:value.trim="query.keyword" allow-clear :maxlength="50" placeholder="输入专账单号" />
        </a-form-item>
        <a-form-item v-if="view('ticketId')" class="query-form-item" label="工票">
          <a-input v-model:value.trim="query.ticketNo" allow-clear :maxlength="50" placeholder="扫码或输入工票号" />
        </a-form-item>
        <a-form-item v-if="view('boxCode')" class="query-form-item" label="收货箱码">
          <a-input v-model:value.trim="query.boxCode" allow-clear :maxlength="64" placeholder="扫码或输入完整箱码" />
        </a-form-item>
        <a-form-item v-if="view('kind')" class="query-form-item" label="业务类型">
          <EnumSelect v-model:value="query.kind" :options="kindOptions" width="165px" placeholder="全部业务" @change="search" />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item" label="状态">
          <EnumSelect v-model:value="query.status" :options="statusOptions" width="140px" placeholder="全部状态" @change="search" />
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
          <a-dropdown v-for="group in groups" :key="group.name" :disabled="blocked">
            <a-button type="primary"><PlusOutlined />{{ group.name }}<DownOutlined /></a-button>
            <template #overlay>
              <a-menu>
                <a-menu-item v-for="kind in group.items" :key="kind" @click="create(kind)">{{ kinds[kind] }}</a-menu-item>
                <a-menu-item v-if="group.receipt" :key="group.receipt + 'Batch'" @click="create(group.receipt, true)">按箱批量入库</a-menu-item>
              </a-menu>
            </template>
          </a-dropdown>
          <a-button :disabled="blocked || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button v-if="can('cutReturn')" :disabled="blocked || !returnable" @click="create('cutReturn')">裁片红单退仓</a-button>
          <a-button
            v-for="action in actions"
            :key="action"
            :disabled="blocked || !!actionIssue(action, list.targets)"
            :title="actionIssue(action, list.targets) || undefined"
            :danger="['reverse', 'void'].includes(action)"
            @click="act(action)"
            >{{ list.targets.length > 1 ? '批量' : '' }}{{ transitions[action] }}</a-button
          >
          <a-button v-if="can('stock') && view('ticketId')" :disabled="blocked || !list.single?.ticketId" @click="report('stock')"
            >工票库存与流水</a-button
          >
          <a-button
            v-if="can('kits') && view('ticketId')"
            title="请选择套装拆单的工票"
            :loading="reporting && !reportKind"
            :disabled="blocked || !list.single?.ticketId"
            @click="report('kits')"
            >半成品齐套</a-button
          >
          <a-button v-if="can('export')" v-privilege="'pieces:stock:export'" :loading="exporting" :disabled="blocked || !applied" @click="download"
            >导出</a-button
          >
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
            :table-id="TABLE_ID_CONST.BUSINESS.PIECE_STOCK"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" message="专账加载失败，请重新查询" type="error" show-icon />
      <RecordTable
        v-else
        v-bind="list.table"
        empty-hint="专账按工票和仓库记录裁片与半成品的收发"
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
          <a v-if="column.dataIndex === 'number' && record.number" @click.stop="list.open(record)" @dblclick.stop>{{ record.number }}</a>
          <a-tag
            v-else-if="column.dataIndex === 'status'"
            :color="record.status === 'POSTED' ? 'green' : record.status === 'DRAFT' ? 'gold' : 'default'"
            >{{ display(record, 'status') }}</a-tag
          >
          <template v-else-if="listKeys.includes(column.dataIndex)">{{ display(record, column.dataIndex) }}</template>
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
    <PieceForm ref="form" :key="'form' + epoch" :navigation="list.navigation" @reload-list="reloadSaved" />
    <RecordPanel
      :open="!!reportKind"
      :title="reportKind === 'stock' ? '工票库存与流水' : '半成品齐套'"
      :dirty="false"
      :busy="reporting"
      @close="closeReport"
    >
      <a-spin :spinning="reporting">
        <a-card :title="list.single?.ticketNo" size="small">
          <div class="table-btn-block report-tools">
            <div class="table-operate-block">
              <span v-if="reportKind === 'kits'">同生产配码下可齐套 {{ reportRows[0]?.kitQty ?? '—' }} 套</span>
              <span v-else>各仓实存扣除待出库预占后为可用件数</span>
            </div>
            <div class="table-setting-block">
              <TableOperator
                v-if="reportKind"
                :key="reportKind"
                v-model="reportColumns"
                :show-fullscreen="false"
                :table-id="reportKind === 'stock' ? TABLE_ID_CONST.BUSINESS.PIECE_STOCK_FLOW : TABLE_ID_CONST.BUSINESS.PIECE_STOCK_KITS"
                :refresh="refreshReport"
              />
            </div>
          </div>
          <RecordTable
            row-key="rowKey"
            :columns="visibleReportColumns"
            :data-source="reportRows"
            :pagination="false"
            :scroll="{ x: 'max-content' }"
            size="small"
            bordered
          >
            <template #bodyCell="{ record, column }">{{ display(record, column.dataIndex) }}</template>
          </RecordTable>
        </a-card>
      </a-spin>
      <template #footer><a-button @click="closeReport">关闭</a-button></template>
    </RecordPanel>
  </section>
  <a-empty v-else description="请核对专账、工票、仓库及仓库名称、编码和类型查看权限" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, ref, reactive, shallowRef, watch, onBeforeUnmount, nextTick } from 'vue';
  import { useRoute } from 'vue-router';
  import { Modal, message } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined, DownOutlined } from '@ant-design/icons-vue';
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
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import { pieceApi as api } from '/@/api/business/pieces/stock/stock-api';
  import type { PieceVO, Query, Kind, Status } from '/@/api/business/pieces/stock/stock-model';
  import {
    resource,
    pieceAccess,
    kindOptions,
    statusOptions,
    kinds,
    transitions,
    actionIssue,
    labels,
    display,
    listKeys,
    flowKeys,
    kitKeys,
    type Action,
    type Column,
  } from '/@/constants/business/pieces/stock/stock-const';
  import PieceForm from './form.vue';
  import { useLinkedColumns } from '../../stock/reference-columns';
  import { pieceLinks, reportLinks, ticketLinks } from './references';

  defineOptions({ name: 'PieceStockList' });
  const user = useUserStore(),
    route = useRoute();
  const { can, view, write } = pieceAccess(user);
  const query = reactive<Query>({ pageNum: 1, pageSize: PAGE_SIZE });
  const applied = shallowRef<Query>();
  const rows = ref<PieceVO[]>([]),
    columns = ref<TableColumn[]>([]),
    total = ref(0);
  const form = shallowRef<InstanceType<typeof PieceForm>>(),
    company = shallowRef<InstanceType<typeof CompanyTools>>();
  const loading = ref(false),
    failed = ref(false),
    exporting = ref(false),
    saving = ref(false),
    epoch = ref(0);
  const reporting = ref(false),
    reportKind = ref<'stock' | 'kits'>(),
    reportRows = ref<(PieceVO & { rowKey: string })[]>([]),
    reportColumns = ref<TableColumn[]>([]);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => listColumns.value
  );
  const listColumns = useLinkedColumns(
    () => rows.value,
    () => company.value?.arranged ?? columns.value,
    key => !!company.value && !failed.value && view(key) && referenceVisible(key),
    [...pieceLinks, ...ticketLinks<PieceVO>('ticketId', row => row.ticketId ? row : undefined,
      () => user.canViewField('cuttingPlan', 'mpsLineId'))]
  );
  const visibleReportColumns = useLinkedColumns(
    () => reportRows.value,
    () => reportColumns.value,
    key => !!reportKind.value && can(reportKind.value) && view(key) &&
      (reportKind.value === 'kits' ? key === 'itemCode' : key !== 'itemCode'),
    reportLinks
  );
  const busy = computed(() => loading.value || exporting.value || saving.value || !!form.value?.busy || reporting.value || !!reportKind.value);
  const blocked = computed(() => busy.value || !!form.value?.isOpen);
  const list = useRecordList<PieceVO>(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      const show = () => form.value?.showModal(row.id);
      return company.value ? company.value.detail(row.id, show) : show();
    },
  });
  const groups = computed(() =>
    ['semi', 'cut']
      .map((prefix) => ({
        name: prefix === 'semi' ? '半成品' : '裁片',
        receipt: (Object.keys(kinds) as Kind[]).find((k) => k === prefix + 'In' && can(k) && write('boxCode', true)),
        items: (Object.keys(kinds) as Kind[]).filter((k) => k.startsWith(prefix) && k !== 'cutReturn' && can(k)),
      }))
      .filter((g) => g.items.length)
  );
  const actions = computed(() => (Object.keys(transitions) as Action[]).filter((k) => can(k) && view('status')));
  const returnable = computed(() => list.single?.status === 'POSTED' && list.single?.kind === 'cutIn' && !!list.single.ticketId);
  const keys = computed(() => listKeys.filter(view));
  const reportWidths: Partial<Record<Column, number>> = {
    warehouseId: 232,
    balance: 88,
    reserved: 106,
    available: 88,
    number: 176,
    kind: 120,
    status: 100,
    deltaQty: 106,
  };
  function columnWidth(key: Column, table: boolean) {
    if (!table && reportWidths[key]) return reportWidths[key];
    return ['number', 'ticketId', 'boxCode', 'sourceId', 'warehouseId', 'targetWarehouseId', 'remark', 'createTime', 'updateTime'].includes(key)
      ? 200
      : 130;
  }
  function makeColumns(keys: Column[], table = false): TableColumn[] {
    return keys.map((dataIndex) => ({
      dataIndex,
      key: dataIndex,
      title: labels[dataIndex],
      ellipsis: table || dataIndex !== 'warehouseId',
      width: columnWidth(dataIndex, table),
      headerQuery: table && ['number', 'boxCode', 'kind', 'status', 'quantity', 'createTime'].includes(dataIndex) ? true : 'resize',
    }));
  }
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => keys.value.some((k) => k === c.dataIndex));
  }
  function create(kind?: Kind, batch = false) {
    if (!kind || blocked.value || !can(kind)) return;
    void form.value?.showModal(undefined, kind, kind === 'cutReturn' ? list.single : undefined, undefined, batch);
  }
  const base = computed(() => {
    const result: Record<string, string> = {};
    if (view('number') && query.keyword) result.keyword = query.keyword;
    if (view('ticketId') && query.ticketNo) result.ticketNo = query.ticketNo;
    if (view('boxCode') && query.boxCode) result.boxCode = query.boxCode;
    if (view('kind') && query.kind) result.kind = query.kind;
    if (view('status') && query.status) result.status = query.status;
    return result;
  });
  let request = 0;
  function reloadSaved(id?: PieceVO['id']) {
    if (id && list.single?.id !== id) list.clear();
    return list.refreshAfterSave(() => reload(true), id);
  }
  async function reload(keepSelection = false) {
    if (!can('query')) return;
    const token = ++request,
      session = captureSession();
    const params: Query = { ...query };
    applied.value = undefined;
    if (!keepSelection) {
      list.clear();
      list.locate(undefined);
    }
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.page(params);
      if (token !== request || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
      applied.value = params;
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
    if (saving.value || exporting.value || !((await form.value?.requestClose()) ?? true)) return;
    Object.assign(query, { pageNum, pageSize });
    await reload();
  }
  const refresh = () => page(query.pageNum, query.pageSize);
  const search = () => page(1, query.pageSize);
  function filter(value?: string) {
    query.extensionFilter = value;
    void search();
  }
  function defaults(values: Record<string, string>, extensionFilter?: string) {
    query.keyword = view('number') ? values.keyword?.slice(0, 50) : undefined;
    query.ticketNo = view('ticketId') ? values.ticketNo?.slice(0, 50) : undefined;
    query.boxCode = view('boxCode') ? values.boxCode?.slice(0, 64) : undefined;
    query.kind = view('kind') && kindOptions.some((o) => o.value === values.kind) ? (values.kind as Kind) : undefined;
    query.status = view('status') && statusOptions.some((o) => o.value === values.status) ? (values.status as Status) : undefined;
    Object.assign(query, { headerSort: undefined, headerFilters: undefined });
    filter(extensionFilter);
  }
  function reset() {
    defaults({});
  }
  async function download() {
    if (blocked.value || !applied.value || !can('export')) return;
    exporting.value = true;
    try {
      await api.exportExcel({ ...applied.value, pageNum: 1 });
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      exporting.value = false;
    }
  }
  function act(action: Action) {
    const targets = [...list.targets];
    if (blocked.value || !can(action) || !view('status') || actionIssue(action, targets)) return;
    const batch = targets.length > 1;
    const subject = batch ? '所选 ' + targets.length + ' 张单据' : targets[0].number || '本单';
    const session = captureSession(),
      rev = epoch.value;
    const valid = () => rev === epoch.value && isCurrentSession(session);
    saving.value = true;
    Modal.confirm({
      title: '确认' + transitions[action] + subject + '？',
      content:
        (action === 'reverse' ? '将追加反向流水并终止所选单据。' : action === 'post' ? '过账后将更新实际库存。' : '将复核当前状态、工票和仓库。') +
        (batch ? '任一单据不符合条件，整批都不会生效。' : ''),
      okText: transitions[action],
      cancelText: '取消',
      async onOk() {
        if (!valid() || !can(action) || !view('status') || actionIssue(action, targets)) return;
        try {
          if (batch) await api[`${action}Batch`](targets.map(({ id, version }) => ({ id, version })));
          else await api[action](targets[0]);
          if (valid()) message.success('已' + transitions[action] + ' ' + targets.length + ' 张单据');
        } catch (error) {
          if (valid()) {
            errorReporter.captureError(error);
            if (!(error as { data?: { code?: number } }).data?.code) message.warning('请刷新核对单据和库存流水，再决定是否重新办理');
          }
        } finally {
          if (valid()) await reload();
        }
      },
      afterClose() {
        saving.value = false;
      },
    });
  }
  function closeReport() {
    reportKind.value = undefined;
    reportRows.value = [];
  }
  function refreshReport() {
    if (reportKind.value) void report(reportKind.value);
  }
  async function report(kind: 'stock' | 'kits') {
    const ticket = list.single?.ticketId;
    if (!ticket || reporting.value || !can(kind)) return;
    const session = captureSession(),
      rev = epoch.value;
    // 列表没有套装拆单标识，首次查询齐套通过服务端校验后再打开面板。
    if (kind === 'stock') reportKind.value = kind;
    const opened = reportKind.value;
    reportRows.value = [];
    reporting.value = true;
    reportColumns.value = makeColumns((kind === 'stock' ? flowKeys : kitKeys).filter(view));
    try {
      const { data } = await api[kind](ticket);
      if (rev !== epoch.value || !isCurrentSession(session) || reportKind.value !== opened || list.single?.ticketId !== ticket) return;
      reportRows.value = data.map((row, i) => ({ ...row, rowKey: row.id || row.warehouseId || 'kit' + i }));
      reportKind.value = kind;
    } catch (error) {
      closeReport();
      errorReporter.captureError(error);
    } finally {
      reporting.value = false;
    }
  }
  watch(
    () => [user.permissionVersion, user.fieldPermissionMap, can('query'), keys.value.join(',')],
    () => {
      ++request;
      ++epoch.value;
      closeReport();
      rows.value = [];
      total.value = 0;
      list.clear();
      columns.value = makeColumns(keys.value, true);
      loading.value = false;
      applied.value = undefined;
      reset();
    },
    { immediate: true }
  );
  watch(
    () => [route.path, route.query.productionLineId, can('semiOut')],
    async () => {
      const key = route.query.productionLineId;
      if (route.path !== '/business/pieces/stock/list' || typeof key !== 'string' || !/^\d+$/.test(key) || !can('semiOut')) return;
      await nextTick();
      if (await form.value?.requestClose()) await form.value?.showModal(undefined, 'semiOut', undefined, key);
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    ++request;
    ++epoch.value;
  });
</script>
<style scoped>
  .piece-list {
    min-width: 0;
    container-type: inline-size;
  }
  .report-tools {
    align-items: center;
  }
</style>
