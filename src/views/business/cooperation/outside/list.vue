<template>
  <section v-if="permitted" class="outside">
    <a-alert v-if="!sources.length" type="warning" show-icon message="暂无可查看的领料来源，请核对领料单、加工单及相关档案的权限" />
    <template v-else>
      <a-form :model="draft" class="query-form" @finish="search">
        <a-row class="query-form-row">
          <a-form-item v-if="view('kind')" class="query-form-item">
            <a-select
              v-model:value="draft.kind"
              allow-clear
              aria-label="领料类型"
              placeholder="全部领料类型"
              :options="sourceOptions"
              style="width: 158px"
              @change="switchKind"
            />
          </a-form-item>
          <a-form-item v-if="keywordTitle" class="query-form-item">
            <a-input
              v-model:value.trim="draft.keyword"
              allow-clear
              :maxlength="100"
              :placeholder="keywordTitle"
              :aria-label="keywordTitle"
              style="width: 236px"
            />
          </a-form-item>
          <a-form-item v-if="view('factoryName')" class="query-form-item" label="加工厂">
            <a-input v-model:value.trim="draft.factory" allow-clear :maxlength="160" placeholder="编码 / 名称" style="width: 145px" />
          </a-form-item>
          <a-form-item v-if="view('warehouseName')" class="query-form-item" label="发料仓">
            <a-input v-model:value.trim="draft.warehouse" allow-clear :maxlength="160" placeholder="编码 / 名称" style="width: 145px" />
          </a-form-item>
          <a-form-item v-if="view('date')" class="query-form-item" label="领料日期">
            <a-range-picker v-model:value="dates" value-format="YYYY-MM-DD" @change="dateChange" />
          </a-form-item>
          <a-form-item v-if="view('balance')" class="query-form-item">
            <a-checkbox v-model:checked="draft.hideZero" @change="search">隐藏在外为零</a-checkbox>
          </a-form-item>
          <a-form-item class="query-form-item">
            <a-space wrap>
              <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
              <a-button @click="reset"><ReloadOutlined />重置</a-button>
              <a-button v-if="extra?.searchable" type="link" :aria-expanded="expanded" @click="expanded = !expanded">
                领料单筛选{{ extra.count ? '（' + extra.count + '）' : '' }}<UpOutlined v-if="expanded" /><DownOutlined v-else />
              </a-button>
            </a-space>
          </a-form-item>
        </a-row>
        <SourceFilters v-if="sourceKind" :key="sourceKind" ref="extra" :kind="sourceKind" :expanded="expanded" @changed="search" />
      </a-form>
      <a-card size="small" :bordered="false">
        <div class="table-btn-block">
          <div class="table-operate-block">
            <ReportNote
              :notes="notes"
              :row="list.single"
              :save="saveNote"
              :refresh-after-save="refreshNote"
              :disabled="blocked"
              @saved="refresh"
            />
            <a-button v-if="canTrace" :disabled="blocked || !list.single" @click="list.open(list.single)">在外流水</a-button>
            <a-button v-if="canReadSource" :disabled="blocked || !origin(list.single)" @click="openDocument(list.single)">查看领料单</a-button>
            <a-button
              v-for="target in actions"
              :key="target"
              :disabled="blocked || !!issue(target, list.single)"
              :title="issue(target, list.single)"
              @click="openDocument(list.single, target)"
              >{{ labels[target] }}</a-button
            >
            <a-button
              v-if="canExport"
              v-privilege="'cooperation:outside:export'"
              :disabled="loading || failed || !total"
              :loading="exporting"
              title="按已查询条件导出所有页"
              @click="exportExcel"
              ><DownloadOutlined />导出</a-button
            >
            <span v-if="view('balance') && view('available') && view('reserved')" class="hint">可退 / 可核销 = 在外余额 − 待过账占用</span>
          </div>
          <div class="table-setting-block">
            <TableOperator
              v-if="baseColumns.length"
              :key="columnKey"
              :table-id="TABLE_ID_CONST.BUSINESS.COOP_OUTSIDE"
              :model-value="columns"
              :refresh="refresh"
              @update:model-value="setColumns"
              @columns-state="referenceSettingsChanged"
            />
          </div>
        </div>
        <a-alert v-if="failed" message="读取在外库存失败，请刷新重试" type="error" show-icon />
        <a-empty v-else-if="!baseColumns.length" description="暂无可查看的字段" />
        <a-empty v-else-if="!columns.length" description="所有列已隐藏，请在列设置中恢复" />
        <RecordTable
          v-else
          v-bind="list.table"
          row-key="id"
          :columns="personalListColumns"
          :data-source="rows"
          :query="paging"
          size="small"
          bordered
          :pagination="false"
          :loading="loading"
          :scroll="{ x: 'max-content' }"
          @query-change="search"
        >
          <template #bodyCell="{ column, text, record }">
            <a v-if="column.dataIndex === 'number' && text && origin(record)" @click.stop="openDocument(record)" @dblclick.stop>{{ text }}</a>
            <template v-else-if="column.dataIndex === 'kind'">{{ pickTitle(record) }}</template>
            <a v-else-if="column.dataIndex === 'materialName' && text && canTrace" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
            <span v-else-if="column.align === 'right'" class="decimal" :class="{ figure: column.dataIndex === 'available' }">{{
              displayDecimal(text)
            }}</span>
            <template v-else>{{ text || '—' }}</template>
          </template>
          <template #emptyText><a-empty v-if="!loading" description="当前条件下暂无已过账的领料明细" /></template>
        </RecordTable>
        <div v-if="baseColumns.length && !failed" class="query-table-page">
          <span class="record-count">已选 {{ list.selected.length }} 条</span>
          <a-pagination
            :current="paging.pageNum"
            :page-size="paging.pageSize"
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
      <OutsideDetail v-if="current && canTrace" :row="current" :navigation="list.navigation" @close="current = undefined">
        <a-button v-if="origin(current)" :disabled="blocked" @click="openDocument(current)">查看领料单</a-button>
        <a-button
          v-for="target in actions"
          :key="target"
          :disabled="blocked || !!issue(target, current)"
          :title="issue(target, current)"
          @click="openDocument(current, target)"
          >{{ labels[target] }}</a-button
        >
      </OutsideDetail>
      <CooperationForm v-if="destination" :key="destination" ref="editor" :kind="destination" @saved="refreshNote" />
    </template>
  </section>
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { SearchOutlined, ReloadOutlined, DownloadOutlined, UpOutlined, DownOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { canView, canTransfer, configs, pickSources, type Kind } from '/@/api/business/cooperation/cooperation-api';
  import { canReadPick, useOutsideFields } from '/@/components/business/cooperation/outside-references';
  import { outsideApi, type OutsideFilters, type OutsideRow, type TransferKind } from '/@/api/business/cooperation/outside-api';
  import CooperationForm from '/@/components/business/cooperation/form.vue';
  import SourceFilters from './components/source-filters.vue';
  import OutsideDetail from './detail.vue';
  import ReportNote from '/@/components/business/report-note/index.vue';
  import { useReportNote, type NoteValue } from '/@/components/business/report-note/notes';

  const user = useUserStore();
  const notes = useReportNote('cooperationOutsideNote');
  async function saveNote(value: NoteValue) {
    if (!list.single || blocked.value) throw new Error('请重新选择领料行');
    await outsideApi.saveNote({ id: list.single.id, ...value });
  }
  const permitted = computed(() => user.permissionsReady && user.hasPermission('cooperation:outside:query'));
  const granted = (key: string) => permitted.value && user.canViewField('cooperationOutside', key);
  const sources = computed(() => permitted.value ? pickSources.filter(canReadPick) : []);
  const sourceOptions = computed(() => sources.value.map((value) => ({ value, label: configs[value].title })));
  const keywordTitle = computed(() =>
    (['number', 'sourceNumber', 'materialName', 'batch'] as const)
      .filter(view)
      .map((key) => ({ number: '领料单', sourceNumber: '加工单', materialName: '物料', batch: '批号' })[key])
      .join(' / ')
  );

  const draft = ref<OutsideFilters>({});
  const dates = ref<[string, string] | null>(null);
  const extra = ref<InstanceType<typeof SourceFilters>>();
  const expanded = ref(false);
  const sourceKind = computed(() => (granted('kind') && draft.value.kind && sources.value.includes(draft.value.kind) ? draft.value.kind : undefined));
  const canExport = computed(
    () =>
      permitted.value &&
      user.hasPermission('cooperation:outside:export') &&
      (!sourceKind.value || user.hasPermission(configs[sourceKind.value].permission + 'export'))
  );
  const applicable = computed(() => (sourceKind.value ? [sourceKind.value] : sources.value));
  // 当前条件下没有任何有权来源时，不展示对应列和筛选器。来源范围、工厂及仓库由服务端逐行复核。
  function view(key: string) {
    if (!granted(key)) return false;
    if (key === 'number' || key === 'date') return applicable.value.some((k) => canView(k, key));
    if (key === 'spec') return granted('materialName') && applicable.value.some((k) => canView(k, key) && canView(configs[k].sources[0], key));
    if (key === 'batch') return applicable.value.some((k) => canView(k, 'stockId'));
    if (key === 'unit')
      return (
        user.canViewField('supplyInbound', 'unit') &&
        applicable.value.some(
          (k) =>
            canView(k, 'stockId') && user.canViewField(configs[k].materialType === 'fabric' ? 'materialItem' : 'materialAccessory', 'purchaseUnitId')
        )
      );
    return true;
  }
  const pickTitle = (row: OutsideRow) => (row.kind && sources.value.includes(row.kind) ? configs[row.kind].title : '—');
  const fields = {
    factoryName: ['加工厂', 194],
    materialName: ['物料', 206],
    batch: ['批号', 174],
    unit: ['单位', 96],
    balance: ['在外余额', 132],
    reserved: ['待过账占用', 136],
    available: ['可退 / 可核销', 150],
    quantity: ['领出', 120],
    returned: ['已退料', 120],
    consumed: ['实耗', 120],
    lossQuantity: ['损耗', 120],
    warehouseName: ['发料仓', 178],
    spec: ['规格', 148],
    number: ['领料单号', 214],
    date: ['领料日期', 130],
    kind: ['领料类型', 156],
    sourceNumber: ['加工单号', 214],
  } as const;
  const numeric = new Set(['quantity', 'returned', 'consumed', 'lossQuantity', 'balance', 'reserved', 'available']);
  const baseColumns = computed<TableColumn[]>(() => {
    const staticColumns = (Object.keys(fields) as (keyof typeof fields)[]).filter(view).map((dataIndex) => ({
      dataIndex,
      title: fields[dataIndex][0],
      width: fields[dataIndex][1],
      ellipsis: true,
      align: numeric.has(dataIndex) ? 'right' : 'left',
      // 多来源数据由后端汇总后分页，禁止对当前页做局部筛选。
      headerQuery: true,
    }));
    return [...staticColumns, ...(extra.value?.kind === sourceKind.value ? extra.value?.columns ?? [] : []), ...notes.columns.value];
  });
  const columnKey = computed(() => [
    ...baseColumns.value.map((c) => c.dataIndex + ':' + c.title),
    ...(extra.value?.columns ?? []).map((c) => c.headerFilterGroup),
  ].join(','));
  const columns = ref<TableColumn[]>([]);
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => baseColumns.value.some((b) => b.dataIndex === c.dataIndex));
  }
  watch(columnKey, () => setColumns(baseColumns.value), { immediate: true });

  const rows = ref<OutsideRow[]>([]);
  const paging = reactive({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    headerFilters: undefined as HeaderQuery['headerFilters'],
    headerSort: undefined as HeaderQuery['headerSort'],
  });
  const loading = ref(false),
    failed = ref(false),
    exporting = ref(false),
    total = ref(0);
  const current = ref<OutsideRow>();
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => undefined, () => [...columns.value, ...referenceColumns.value], () => false,
  );
  const referenceColumns = useOutsideFields(
    () => rows.value,
    key => permitted.value && !loading.value && !failed.value && view(key) && referenceVisible(key),
    'list', () => !sourceKind.value
  );
  const editor = ref<InstanceType<typeof CooperationForm>>();
  const destination = ref<Kind>();
  const opening = ref(false);
  const blocked = computed(() => loading.value || opening.value || editor.value?.busy || editor.value?.visible || !permitted.value);
  const canTrace = computed(() => ['eventTime', 'actionName', 'delta', 'runningBalance'].some(view));
  const canReadSource = computed(() => view('kind') && view('number') && sources.value.some((k) => canView(k, 'number')));
  const list = useRecordList<OutsideRow>(() => rows.value, {
    disabled: () => !!blocked.value,
    open: (row) => {
      if (canTrace.value) current.value = row;
      else return openDocument(row);
    },
    isOpen: () => !!current.value,
  });
  const labels = { refund: '转退料单', consume: '转用料核销单' };
  const actions = computed(() =>
    !canReadSource.value || !view('available')
      ? []
      : (Object.keys(labels) as TransferKind[]).filter((t) => applicable.value.some((k) => canTransfer(k, t)))
  );
  function origin(row?: OutsideRow) {
    return canReadSource.value && row?.kind && row.documentId && row.number && sources.value.includes(row.kind) && canView(row.kind, 'number')
      ? row.kind
      : undefined;
  }
  function issue(target: TransferKind, row?: OutsideRow) {
    if (!row) return '请选择一条领料明细';
    const kind = origin(row);
    if (!kind || !row.id || !view('available') || !canTransfer(kind, target)) return '请核对来源和转单权限';
    if (!/^\d+(?:\.\d+)?$/.test(displayDecimal(row.available)) || displayDecimal(row.available) === '0') return '该明细暂无可退料或核销的数量';
  }
  async function openDocument(row?: OutsideRow, target?: TransferKind) {
    const kind = origin(row);
    if (!kind || !row || blocked.value || (target && issue(target, row))) return;
    const session = captureSession(),
      token = generation;
    opening.value = true;
    try {
      current.value = undefined;
      destination.value = target ?? kind;
      await nextTick();
      if (!isCurrentSession(session) || token !== generation || !origin(row) || (target && issue(target, row))) return;
      await editor.value?.open(
        target ? { sourceId: row.documentId, sourceName: row.number, sourceLineId: row.id } : { id: row.documentId, readOnly: true }
      );
    } finally {
      opening.value = false;
    }
  }
  const applied = ref<OutsideFilters>({});
  function dateChange(_: unknown, values?: (string | null)[] | null) {
    dates.value = values?.[0] && values[1] ? [values[0], values[1]] : null;
    search();
  }
  function switchKind() {
    expanded.value = false;
    Object.assign(paging, { headerFilters: undefined, headerSort: undefined });
    if (!view('date')) dates.value = null;
    if (!keywordTitle.value) draft.value.keyword = undefined;
    search();
  }
  function reset() {
    notes.reset();
    dates.value = null;
    draft.value = {};
    switchKind();
  }
  function search() {
    const input = draft.value,
      kind = sourceKind.value;
    const { noteFilter, noteSort, noteAsc, headerSort: order } = notes.params(paging);
    const filters: OutsideFilters = {};
    if (noteFilter) filters.noteFilter = noteFilter;
    if (noteSort) Object.assign(filters, { noteSort, noteAsc });
    if (paging.headerFilters?.length) filters.headerFilters = paging.headerFilters.map((filter) => ({ ...filter }));
    if (order) {
      // 表格按来源隔离列偏好，接口只提交当前领料类型下已授权的原字段编码。
      const column = extra.value?.columns.find((c) => c.dataIndex === order.field && c.headerFilterGroup);
      if (kind && extra.value?.kind === kind && column) {
        filters.sourceSort = column.headerFilterField;
        filters.sourceAsc = order.asc;
      } else if (Object.hasOwn(fields, order.field)) filters.headerSort = { ...order };
    }
    if (keywordTitle.value && input.keyword?.trim()) filters.keyword = input.keyword.trim();
    if (view('factoryName') && input.factory?.trim()) filters.factory = input.factory.trim();
    if (view('warehouseName') && input.warehouse?.trim()) filters.warehouse = input.warehouse.trim();
    if (view('balance') && input.hideZero) filters.hideZero = true;
    if (view('date') && dates.value) [filters.dateStart, filters.dateEnd] = dates.value;
    if (kind) {
      filters.kind = kind;
      if (extra.value?.kind === kind && extra.value.filter) filters.extensionFilter = extra.value.filter;
    }
    paging.pageNum = 1;
    applied.value = filters;
    void refresh();
  }
  function page(num: number, size: number) {
    paging.pageNum = size === paging.pageSize ? num : 1;
    paging.pageSize = size;
    void refresh();
  }
  let generation = 0;
  async function refreshNote() {
    await list.refreshAfterSave(() => refreshRows(true), list.single?.id);
  }
  function refresh() {
    return refreshRows();
  }
  async function refreshRows(retain = false) {
    const token = ++generation,
      session = captureSession();
    const active = () => token === generation && isCurrentSession(session) && permitted.value;
    if (!retain) {
      list.clear();
      list.locate(undefined);
      current.value = undefined;
    }
    failed.value = false;
    if (!permitted.value || !sources.value.length || !baseColumns.value.length) {
      rows.value = [];
      total.value = 0;
      loading.value = false;
      return;
    }
    loading.value = true;
    try {
      const { data } = await outsideApi.page({ ...applied.value, pageNum: paging.pageNum, pageSize: paging.pageSize });
      if (!active()) return;
      total.value = Number(data.total);
      const last = Math.max(1, Math.ceil(total.value / paging.pageSize));
      if (paging.pageNum > last) {
        paging.pageNum = last;
        await refreshRows(retain);
        return;
      }
      rows.value = data.list;
      if (retain && current.value) current.value = rows.value.find((row) => row.id === current.value?.id);
    } catch {
      if (!active()) return;
      failed.value = true;
      current.value = undefined;
      rows.value = [];
      total.value = 0;
      errorReporter.captureError(new Error('读取在外库存失败'));
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  async function exportExcel() {
    if (!canExport.value || loading.value || failed.value || !total.value || exporting.value) return;
    exporting.value = true;
    try {
      await outsideApi.exportExcel({ ...applied.value, pageNum: 1, pageSize: paging.pageSize });
    } catch {
      errorReporter.captureError(new Error('在外库存导出失败'));
    } finally {
      exporting.value = false;
    }
  }
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, permitted],
    () => {
      destination.value = undefined;
      rows.value = [];
      total.value = 0;
      reset();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => generation++);
</script>

<style scoped>
  .outside {
    min-width: 0;
    container-type: inline-size;
  }
  .query-form-item :deep(.ant-picker-range) {
    width: 256px;
    max-width: 100%;
    min-width: 0;
  }
  .decimal {
    font-variant-numeric: tabular-nums;
  }
  .figure {
    color: var(--di-link);
    font-weight: 600;
  }
  .hint {
    color: var(--di-secondary);
    font-size: 13px;
  }
</style>
