<template>
  <section v-if="kind && allowed" class="movement">
    <a-form :model="query" class="query-form" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="来源" class="query-form-item">
          <a-select v-model:value="kind" :options="options" style="width: 175px" @change="reset" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-radio-group v-model:value="mode" button-style="solid" aria-label="统计口径" @change="switchMode">
            <a-radio-button value="detail">单据明细</a-radio-button>
            <a-radio-button v-if="visible('number')" value="document">按单据</a-radio-button>
            <a-radio-button v-if="visible('styleName') || visible('materialName')" value="item">按商品</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="visible('date')" label="业务日期" class="query-form-item">
          <a-range-picker v-model:value="dates" value-format="YYYY-MM-DD" />
        </a-form-item>
        <a-form-item label="状态" class="query-form-item">
          <a-select v-model:value="status" :options="statuses" style="width: 126px" placeholder="全部" allow-clear @change="search" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-input v-model:value.trim="keyword" :maxlength="100" aria-label="查询可见标识" :placeholder="hint" allow-clear />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button :disabled="loading || !columns.length || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button v-if="canExport" v-privilege="'stock:movement:export'" :loading="exporting" :disabled="!total || loading" @click="download">
            <DownloadOutlined />导出
          </a-button>
          <a-button v-if="rights.allowed()" @click="router.push(trackPath)">订单齐料</a-button>
          <span class="note">{{ explanation }}</span>
          <a-popover trigger="click" placement="bottom" :overlay-style="{ maxWidth: 'min(300px, 90vw)' }" :content="explanation">
            <a-button type="link" class="note-button">统计说明</a-button>
          </a-popover>
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="base.length"
            :key="columnKey"
            :table-id="TABLE_ID_CONST.BUSINESS.STOCK_MOVEMENT"
            :model-value="columns"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" message="查询失败，请核对字段权限或重试" show-icon />
      <a-empty v-else-if="!loading && !columns.length" description="请检查可见列或在列设置中恢复显示" />
      <RecordTable
        v-else
        :key="columnKey"
        v-bind="list.table"
        :columns="personalListColumns"
        :data-source="rows"
        :loading="loading"
        :pagination="false"
        :query="query"
        row-key="id"
        size="small"
        bordered
        :scroll="{ x: 'max-content' }"
        @query-change="search"
      >
        <template #bodyCell="{ text, column }">
          <a-tag v-if="column.dataIndex === 'status'" :color="text === '已过账' ? 'success' : 'default'">{{ text }}</a-tag>
          <template v-else>{{ displayMovement(text, column) }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :total="total"
          :disabled="loading"
          show-less-items
          show-size-changer
          show-quick-jumper
          @change="page"
        />
      </div>
      <RecordPreview :title="configs[kind].title + ' · ' + modeTitle[mode]" :list="list" :columns="detailColumns">
        <template #value="{ value, column }">
          <span class="movement-value">{{ displayMovement(value, column) }}</span>
        </template>
      </RecordPreview>
    </a-card>
  </section>
  <a-empty v-else description="请申请收发分析和来源单据的查询、仓库、状态、明细、单位及数量查看权限" />
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import { DownloadOutlined, SearchOutlined, ReloadOutlined } from '@ant-design/icons-vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { can, canView, configs, states } from '/@/api/business/stock/stock-api';
  import { access, trackPath } from '/@/api/business/track/track-model';
  import { movementApi } from '/@/api/business/stock/movement/movement-api';
  import { movementColumns, movementStatus, sources, type Source, type Mode, type MovementQuery, type MovementRow } from '/@/api/business/stock/movement/movement-model';

  import { shown, useLinkedColumns } from '../reference-columns';
  import { movementLinks } from './references';

  defineOptions({ name: 'StockMovementList' });
  const user = useUserStore();
  const router = useRouter();
  const rights = access(user);
  const kind = ref<Source>();
  const mode = ref<Mode>('detail');
  const dates = ref<[string, string] | null>();
  const status = ref<string>();
  const keyword = ref('');
  const loading = ref(false);
  const exporting = ref(false);
  const failed = ref(false);
  const query = reactive<HeaderQuery & { pageNum: number; pageSize: number }>({ pageNum: 1, pageSize: PAGE_SIZE });
  const applied = ref<MovementQuery>();
  const rows = ref<MovementRow[]>([]);
  const total = ref(0);
  const columns = ref<TableColumn[]>([]);
  const base = ref<TableColumn[]>([]);
  const view = (key: string) => user.canViewField('stockMovement', key);
  const options = computed(() => sources.filter((value) => {
    if (!user.permissionsReady || !user.hasPermission('stock:movement:query') || !can(value, 'query') || !canView(value, 'lines')) return false;
    const keys = ['status', 'warehouseName', 'unit', 'quantity'];
    if (value === 'transfer') keys.push('targetWarehouseName');
    return keys.every((key) => view(key) && canView(value, key.replace(/Name$/, 'Id')));
  }).map((value) => ({ value, label: configs[value].title })));
  const allowed = computed(() => options.value.some(({ value }) => value === kind.value));
  const list = useRecordList(() => rows.value, { disabled: () => loading.value || !allowed.value || !columns.value.length });
  const modeTitle = { detail: '单据明细', document: '按单据汇总', item: '按商品汇总' };
  function displayMovement(value: unknown, column: object) {
    if (value == null || value === '') return '—';
    return 'align' in column && column.align === 'right' ? displayDecimal(value) : value;
  }
  const canExport = computed(() => allowed.value && kind.value && can(kind.value, 'export') && user.hasPermission('stock:movement:export'));
  const visible = (key: string) => kind.value && view(key) && canView(kind.value, key.replace(/Name$/, 'Id'));
  const links = movementLinks(
    () => mode.value,
    () => shown(columns.value, 'styleName') && !!visible('styleName'),
    type => {
      const source = type === 'fabric' ? 'materialItem' : 'materialAccessory';
      return !!kind.value && (!['transfer', 'count'].includes(kind.value) || can(kind.value, type)) &&
        ['code', 'name'].every(key => user.canViewField(source, key));
    }
  );
  const canReadLink = (key: string) => allowed.value && !failed.value && applied.value?.kind === kind.value &&
    applied.value?.mode === mode.value && !!visible(key);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => undefined, () => listColumns.value, () => false,
  );
  const listColumns = useLinkedColumns(() => rows.value, () => columns.value, key => !loading.value && canReadLink(key) && referenceVisible(key), links);
  // 详情仅申请当前预览行，换行时重新以该行的授权主键取值。
  const detailColumns = useLinkedColumns(
    () => list.current ? [list.current] : [],
    () => columns.value,
    key => list.previewOpen && !!list.current && canReadLink(key),
    links,
    'detail'
  );
  const statuses = computed(() => Object.entries(states).filter(([value]) => movementStatus(kind.value, value))
    .map(([value, label]) => ({ value, label })));
  const hint = computed(() => mode.value === 'item' ? '仓库 / 款号 / 物料' : mode.value === 'document' ? '仓库 / 单据编号' : '仓库 / 单号 / 商品 / 批次');
  const explanation = computed(() => {
    if (kind.value === 'allocate') return '未转数只计已过账配货，扣除销售草稿、已审和已过账占用。实际发货请查销售出库单。';
    if (kind.value === 'transfer') return '只统计实物调拨，排除仅变更预留订单归属的同仓重标。草稿和已审核数量同时列入待入、待出。';
    if (mode.value === 'document' && base.value.some((column) => column.dataIndex === 'pendingPack')) {
      return '待装箱取有效计划的未扫码件数。无可见计划时留空，已全部装箱显示 0。';
    }
    if (kind.value === 'count' || kind.value === 'adjust') return '按仓库、状态和单位分组。库存变动请核对过账流水。';
    return '按原单当前状态统计，待收发计草稿和已审核。已过账数量按业务日期归属，冲销流水请查收发存报表。';
  });
  const columnKey = computed(() => [kind.value, mode.value, ...base.value.map((c) => c.dataIndex)].join('/'));
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (column) => base.value.some((item) => item.dataIndex === column.dataIndex));
    const shown = new Set(columns.value.map((column) => column.dataIndex));
    const retained = query.headerFilters?.filter(({ field }) => shown.has(field));
    const clearSort = query.headerSort && !shown.has(query.headerSort.field);
    if (retained?.length === query.headerFilters?.length && !clearSort) return;
    query.headerFilters = retained;
    if (clearSort) query.headerSort = undefined;
    search();
  }

  let generation = 0;
  async function load(params: MovementQuery) {
    // 汇总行键仅在本次查询中有效，翻页、重查和切换来源后不能沿用旧行。
    list.closePreview();
    list.locate(undefined);
    list.clear();
    const token = ++generation;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await movementApi.page(params);
      if (token !== generation || !isCurrentSession(session) || !allowed.value) return;
      const next = movementColumns(data.columns, params.kind, params.mode, view,
        (key) => user.canViewField(configs[params.kind].resource, key));
      if (JSON.stringify(next) !== JSON.stringify(base.value)) {
        base.value = next;
        columns.value = next.map((column) => ({ ...column }));
      }
      total.value = Number(data.total);
      const last = Math.max(1, Math.ceil(total.value / query.pageSize));
      if (query.pageNum > last) {
        query.pageNum = last;
        await load({ ...params, pageNum: last });
        return;
      }
      rows.value = data.list;
      applied.value = params;
    } catch {
      if (token !== generation || !isCurrentSession(session)) return;
      rows.value = [];
      total.value = 0;
      applied.value = undefined;
      failed.value = true;
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  function search() {
    if (!kind.value || !allowed.value) return;
    query.pageNum = 1;
    void load({ kind: kind.value, mode: mode.value, status: status.value, keyword: keyword.value || undefined,
      dateStart: dates.value?.[0], dateEnd: dates.value?.[1], pageNum: 1, pageSize: query.pageSize,
      headerFilters: query.headerFilters?.map((filter) => ({ ...filter })),
      headerSort: query.headerSort && { ...query.headerSort } });
  }
  function refresh() {
    if (applied.value && allowed.value) return load({ ...applied.value, pageNum: query.pageNum, pageSize: query.pageSize });
    search();
  }
  function page(num: number, size: number) {
    query.pageNum = size === query.pageSize ? num : 1;
    query.pageSize = size;
    void refresh();
  }
  function switchMode() {
    generation++;
    rows.value = [];
    total.value = 0;
    base.value = [];
    columns.value = [];
    applied.value = undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    keyword.value = '';
    loading.value = false;
    search();
  }
  function reset() {
    mode.value = 'detail';
    status.value = undefined;
    dates.value = null;
    switchMode();
  }
  async function download() {
    if (exporting.value || !canExport.value || !applied.value || loading.value) return;
    exporting.value = true;
    try {
      await movementApi.exportExcel(applied.value);
    } finally {
      exporting.value = false;
    }
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, options], () => {
    kind.value = options.value[0]?.value;
    reset();
  }, { immediate: true });
  onBeforeUnmount(() => generation++);
</script>

<style scoped>
  .movement {
    container: movement / inline-size;
  }
  .note {
    color: var(--ant-color-text-secondary, inherit);
  }
  .note-button {
    display: none;
  }
  @container movement (max-width: 480px) {
    .note {
      display: none;
    }
    .note-button {
      display: inline-flex;
      align-items: center;
      padding-inline: 0;
    }
    .query-form {
      max-height: clamp(160px, 28dvh, 260px);
      overflow: auto;
    }
  }
  .movement-value {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
