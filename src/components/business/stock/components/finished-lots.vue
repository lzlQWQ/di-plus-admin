<template>
  <a-button v-if="canSkc" :disabled="!!mode" @click="start('skc')">SKC 看板</a-button>
  <a-button v-if="canTrace" :disabled="!!mode || rows.length !== 1" @click="start('trace')">占用与追溯</a-button>
  <a-button v-if="canRebatch" :disabled="!!mode || !eligible" @click="start('rebatch')">批量改批</a-button>
  <a-button v-if="canMerge" :disabled="!!mode || !eligible || rows.length < 2" @click="start('merge')">合并批次</a-button>
  <RecordPanel
    v-if="mode"
    :open="true"
    :title="labels[mode]"
    :initial-dock-width="writing ? 720 : 1050"
    :busy="saving"
    :draft="writing ? draft : undefined"
    :tracking-ready="!loading && !failed"
    :change-labels="{ newBatch: '新批号', targetId: '保留批次' }"
    :save-changes="writing ? submit : undefined"
    :dirty="writing ? undefined : false"
    @close="close"
  >
    <a-alert v-if="failed" type="error" show-icon message="读取失败，请核对批次、来源权限或刷新台账后重试。" />
    <template v-if="writing && !failed">
      <a-spin v-if="loading" tip="正在核对批次" />
      <template v-else>
        <a-alert
          type="info"
          show-icon
          :message="mode === 'merge' ? '生成一张库存调整草稿，审核并过账后合并生效。' : '修改现用批号，不改变数量和原入库记录。'"
          :description="
            mode === 'merge'
              ? '其他批次的全部实存将转入保留批次。需要同仓、同库位、同款色码、同来源类型、同制单、同 PO、同单位且无占用。'
              : '仅限同仓、正实存、未占用的批次。批号相同的批次仍分别记账。'
          "
        />
        <a-form :model="draft" layout="vertical" class="batch-form" @finish="submit">
          <a-form-item v-if="mode === 'rebatch'" label="新批号" required>
            <a-input v-model:value.trim="draft.newBatch" :maxlength="200" :disabled="saving || uncertain" />
          </a-form-item>
          <a-form-item v-else label="保留批次" required>
            <a-radio-group v-model:value="draft.targetId" :disabled="saving || uncertain">
              <a-space direction="vertical">
                <a-radio v-for="row in chosen" :key="row.id" :value="row.id">{{ describe(row) }}</a-radio>
              </a-space>
            </a-radio-group>
          </a-form-item>
          <a-form-item v-if="mode === 'rebatch'" :label="'已选 ' + chosen.length + ' 批'">
            <div v-for="row in chosen" :key="row.id">{{ describe(row) }}</div>
          </a-form-item>
        </a-form>
        <a-alert v-if="uncertain" type="warning" show-icon message="本次提交未确认成功。请关闭窗口并查看占用与追溯，核实后再操作。" />
      </template>
    </template>
    <template v-else-if="!writing">
      <a-alert
        v-if="mode === 'trace'"
        show-icon
        type="info"
        :message="describe(chosen[0])"
        description="仅显示有权查看的来源。合并记录含未过账及已作废单据，请结合状态核对，勿与当前占用相加。"
      />
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="mode === 'lots'" @click="back">返回款色</a-button>
          <a-button v-if="mode === 'skc'" :disabled="!columns.length || !list.single || loading" @click="drill(list.single)">批次明细</a-button>
          <a-button v-if="hasHeaders" :disabled="loading" @click="resetHeaders">清空表头条件</a-button>
          <span v-if="mode === 'skc'">按当前台账条件统计，未明确颜色或单位的批次不计入。</span>
          <span v-if="mode === 'lots'" class="group-label">{{ groupLabel }}</span>
        </div>
        <div class="table-setting-block">
          <TableOperator v-if="baseColumns.length" :key="tableId" v-model="columns" :table-id="tableId" :refresh="load" :show-fullscreen="false" />
        </div>
      </div>
      <a-empty v-if="!columns.length" description="无可见列，请核对字段授权或列设置" />
      <RecordTable
        v-else-if="!failed"
        :key="tableId"
        v-bind="mode === 'skc' ? list.table : {}"
        row-key="id"
        :columns="columns"
        :query="mode === 'trace' ? undefined : paging"
        :local-value="traceValue"
        :data-source="records"
        :loading="loading"
        :empty-hint="mode === 'skc' ? '请核对台账条件、款色和计量单位' : '请核对来源范围或返回台账重新查询'"
        size="small"
        bordered
        :pagination="false"
        :scroll="{ x: 'max-content' }"
        @query-change="search"
      >
        <template #bodyCell="{ column, record, text }">
          <a v-if="mode === 'skc' && column.dataIndex === 'itemCode'" @click.stop="drill(record)">{{ text }}</a>
          <template v-else-if="column.dataIndex === 'sourceStatus'">{{ states[text] || text || '—' }}</template>
          <template v-else-if="numbers.has(column.dataIndex) && text != null">{{ displayDecimal(text) }}</template>
          <template v-else>{{ text || '—' }}</template>
        </template>
      </RecordTable>
      <div v-if="mode !== 'trace' && !failed" class="query-table-page">
        <span v-if="mode === 'skc'" class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="paging.pageNum"
          :page-size="paging.pageSize"
          :total="total"
          :disabled="loading"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          show-size-changer
          show-quick-jumper
          @change="page"
        />
      </div>
    </template>
    <template #footer="{ close: dismiss }">
      <a-space>
        <a-button :disabled="saving" @click="dismiss">{{ writing ? '取消' : '关闭' }}</a-button>
        <a-button v-if="writing" type="primary" :disabled="!ready" :loading="saving" @click="submit">
          {{ mode === 'merge' ? '生成合并草稿' : '确认改批' }}
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { states } from '/@/api/business/stock/stock-api';
  import { finishedLotApi, type FinishedSnapshot, type FinishedTrace } from '/@/api/business/stock/finished-lot-api';
  import type { PageParams, StockQuery, StockRow } from '/@/api/business/stock/stock-report-api';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { canCreateStock } from '/@/components/business/stock/document-permissions';
  import { useReportAccess } from '/@/components/business/stock/report-permissions';
  import { titles, type ReportField } from '/@/components/business/stock/report-fields';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';

  const props = defineProps<{ rows: StockRow[]; query: () => StockQuery }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const labels = { skc: 'SKC 看板', lots: '款色批次明细', trace: '占用与追溯', rebatch: '批量改批', merge: '合并批次' };
  type Mode = keyof typeof labels;
  const mode = ref<Mode>();
  const user = useUserStore();
  const { sourceView, allowed } = useReportAccess('finished');
  const see = (key: string) => user.canViewField('stockFinished', key);
  const permit = (action: string) => allowed.value && user.hasPermission('stock:finished:' + action);
  const readable = (key: ReportField) => sourceView(key, '成品');
  const metrics = ['warehouseName', 'itemCode', 'balance', 'reserved', 'available'] as const;
  const canSelect = computed(() => metrics.every(readable) && readable('batch'));
  const canSkc = computed(() => permit('skc') && metrics.every(readable) && readable('unit') && readable('color'));
  const canTrace = computed(() => canSelect.value && permit('trace') && see('sourceKind'));
  const canRebatch = computed(() => canSelect.value && permit('rebatch') && see('newBatch') && user.canEditField('stockFinished', 'newBatch'));
  const canMerge = computed(
    () =>
      canSelect.value &&
      permit('merge') &&
      see('skuId') &&
      (['po', 'size', 'color', 'unit'] as const).every(readable) &&
      user.hasPermission('stock:adjust:query') &&
      canCreateStock('adjust')
  );
  const eligible = computed(
    () =>
      props.rows.length > 0 &&
      props.rows.length <= 100 &&
      props.rows.every((row) => row.warehouseName === props.rows[0].warehouseName && row.batch && row.balance !== '0' && row.reserved === '0')
  );
  const writing = computed(() => mode.value === 'rebatch' || mode.value === 'merge');
  const chosen = ref<StockRow[]>([]);
  const snapshots = ref<FinishedSnapshot[]>([]);
  const draft = reactive({ newBatch: '', targetId: '' });
  const saving = ref(false),
    loading = ref(false),
    failed = ref(false),
    uncertain = ref(false);
  const ready = computed(
    () =>
      !failed.value &&
      !loading.value &&
      !saving.value &&
      !uncertain.value &&
      !!snapshots.value.length &&
      (mode.value === 'rebatch'
        ? canRebatch.value && !!draft.newBatch.trim() && snapshots.value.every((s) => s.batch !== draft.newBatch.trim())
        : mode.value === 'merge' && canMerge.value && snapshots.value.some((s) => s.id === draft.targetId))
  );
  // 两层查排、页码和条数独立维护，钻取不使用款色合计条件过滤批次。
  const overview = reactive<PageParams & HeaderQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const details = reactive<PageParams & HeaderQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const paging = computed(() => mode.value === 'lots' ? details : overview);
  const hasHeaders = computed(() => mode.value !== 'trace' && !!(paging.value.headerSort || paging.value.headerFilters?.length));
  const total = ref(0);
  const group = ref<string>(),
    groupLabel = ref('');
  const records = ref<(StockRow & FinishedTrace)[]>([]);
  const list = useRecordList(() => records.value, { disabled: () => loading.value, open: drill });
  const numbers = new Set(['balance', 'reserved', 'available', 'sourceQuantity']);
  const traceTitles = {
    sourceKind: '关联单类型',
    sourceNumber: '关联单号',
    sourceStatus: '单据状态',
    sourceQuantity: '涉及数量',
    oldBatch: '变更前批号',
    newBatch: '变更后批号',
    eventTime: '改批时间',
  };
  const skcKeys: ReportField[] = ['warehouseName', 'itemCode', 'itemName', 'color', 'unit', 'balance', 'reserved', 'available'];
  const lotKeys: ReportField[] = ['batch', 'size', 'binName', 'po', 'mpsNo', ...skcKeys];
  const tables = TABLE_ID_CONST.EMBEDDED;
  const tableId = computed(() =>
    mode.value === 'lots' ? tables.STOCK_FINISHED_SKC_LOTS : mode.value === 'trace' ? tables.STOCK_FINISHED_TRACE : tables.STOCK_FINISHED_SKC
  );
  const baseColumns = computed(() => {
    const visible =
      mode.value === 'trace'
        ? Object.entries(traceTitles).filter(([key]) => see(key))
        : (mode.value === 'lots' ? lotKeys : skcKeys).filter(readable).map((key) => [key, titles[key]]);
    return visible.map(([dataIndex, title]) => ({ dataIndex, title, width: numbers.has(dataIndex) ? 115 : 170 }));
  });
  const columns = ref<TableColumn[]>([]);
  watch(
    baseColumns,
    (next) => {
      columns.value = next;
    },
    { immediate: true }
  );
  // 全列隐藏会卸载表格，不等子组件发出变更。恢复显示后不能继续套用已隐藏的筛选或选中行。
  watch(columns, (next) => {
    if (next.length || (mode.value !== 'skc' && mode.value !== 'lots')) return;
    list.clear();
    list.locate(undefined);
    if (hasHeaders.value) resetHeaders();
  });
  let token = 0;
  let filters: StockQuery | undefined;
  function traceValue(row: FinishedTrace, field: string) {
    const value = row[field as keyof FinishedTrace];
    return field === 'sourceStatus' && value ? states[value] || value : value;
  }
  function describe(row: StockRow) {
    return [row.warehouseName, row.itemCode, row.color, row.size, row.batch, '实存 ' + displayDecimal(row.balance)].filter(Boolean).join(' · ');
  }
  function close() {
    token++;
    mode.value = undefined;
    list.clear();
    list.locate(undefined);
    group.value = undefined;
    groupLabel.value = '';
    filters = undefined;
    for (const layer of [overview, details]) clearLayer(layer);
    total.value = 0;
    records.value = [];
    chosen.value = [];
    snapshots.value = [];
    loading.value = false;
  }
  watch([() => user.loginStamp, () => user.permissionVersion], close);
  onBeforeUnmount(close);
  function start(action: Mode) {
    if (mode.value || saving.value) return;
    chosen.value = props.rows.slice();
    filters = action === 'skc' ? props.query() : undefined;
    draft.newBatch = draft.targetId = '';
    uncertain.value = false;
    mode.value = action;
    void load();
  }
  function drill(row?: StockRow) {
    if (!row || !canSkc.value || mode.value !== 'skc' || loading.value || !columns.value.length || !records.value.includes(row)) return;
    group.value = row.id;
    groupLabel.value = [row.warehouseName, row.itemCode, row.color].filter(Boolean).join(' · ');
    mode.value = 'lots';
    resetHeaders();
  }
  function back() {
    if (mode.value !== 'lots') return;
    mode.value = 'skc';
    group.value = undefined;
    void load();
  }
  function clearLayer(layer: PageParams & HeaderQuery) {
    layer.headerFilters = [];
    layer.headerSort = undefined;
    layer.pageNum = 1;
  }
  function resetHeaders() {
    clearLayer(paging.value);
    void load();
  }
  function search() {
    if (mode.value !== 'skc' && mode.value !== 'lots') return;
    paging.value.pageNum = 1;
    void load();
  }
  function page(num: number, size: number) {
    if (mode.value !== 'skc' && mode.value !== 'lots') return;
    paging.value.pageNum = size === paging.value.pageSize ? num : 1;
    paging.value.pageSize = size;
    void load();
  }
  async function load() {
    if (!mode.value || ((mode.value === 'skc' || mode.value === 'lots') && !canSkc.value)) return;
    const generation = ++token;
    const session = captureSession();
    const current = () => generation === token && isCurrentSession(session);
    failed.value = false;
    loading.value = true;
    list.clear();
    list.locate(undefined);
    records.value = [];
    try {
      if (writing.value) {
        const { data } = await finishedLotApi.snapshots(chosen.value.map((row) => row.id));
        if (!current()) return;
        if (
          data.length !== chosen.value.length ||
          data.some((s) => !chosen.value.some((row) => row.id === s.id && s.batch === row.batch && s.balance === row.balance))
        ) {
          failed.value = true;
          return;
        }
        snapshots.value = data.map(({ id, batch, eventMark, revision }) => ({ id, batch, eventMark, revision }));
      } else if (mode.value === 'trace') {
        const { data } = await finishedLotApi.trace(chosen.value[0].id);
        if (current()) records.value = data;
      } else {
        const layer = paging.value;
        if (!PAGE_SIZE_OPTIONS.includes(String(layer.pageSize))) Object.assign(layer, { pageNum: 1, pageSize: PAGE_SIZE });
        const params = { ...filters, pageNum: layer.pageNum, pageSize: layer.pageSize, groupKey: group.value };
        const { data } = await (group.value ? finishedLotApi.lots(params, layer) : finishedLotApi.skc(params, layer));
        if (!current()) return;
        total.value = data.total;
        const last = Math.max(1, Math.ceil(data.total / layer.pageSize));
        if (layer.pageNum > last) {
          layer.pageNum = last;
          await load();
          return;
        }
        records.value = data.list;
      }
    } catch {
      if (!current()) return;
      failed.value = true;
      total.value = 0;
      errorReporter.captureError(new Error(labels[mode.value] + '读取失败'));
    } finally {
      if (generation === token) loading.value = false;
    }
  }
  async function submit() {
    if (!ready.value) return;
    saving.value = true;
    const session = captureSession();
    const generation = token;
    try {
      const merge = mode.value === 'merge';
      if (merge) await finishedLotApi.merge(snapshots.value, draft.targetId);
      else await finishedLotApi.rebatch(snapshots.value, draft.newBatch.trim());
      if (generation !== token || !isCurrentSession(session)) return;
      message.success(merge ? '已生成库存调整草稿，请在库存调整单审核并过账' : '已更新所选批号');
      close();
      emit('reloadList');
    } catch (error) {
      if (generation === token && isCurrentSession(session)) uncertain.value = true;
      errorReporter.captureError(error);
    } finally {
      saving.value = false;
    }
  }
</script>

<style scoped>
  .group-label {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .batch-form {
    margin-top: 16px;
    overflow-wrap: anywhere;
  }
</style>
