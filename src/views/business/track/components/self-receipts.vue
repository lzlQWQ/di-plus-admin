<template>
  <div class="table-btn-block">
    <div class="table-operate-block">
      <a-checkbox v-if="lineId" v-model:checked="onlyLine" :disabled="busy">仅当前配码行</a-checkbox>
      <span v-if="subtotal !== undefined">筛选后自制整件入库合计 {{ subtotal }}</span>
    </div>
    <div class="table-setting-block">
      <TableOperator
        :key="columnKey"
        :table-id="TABLE_ID_CONST.BUSINESS.ORDER_TRACK_SELF_RECEIPTS"
        :model-value="columns"
        :show-fullscreen="false"
        :refresh="load"
        @update:model-value="setColumns"
      />
    </div>
  </div>
  <p>仅列已过账的自制整件。拆套子件和外协收退请查原完工汇总。配码顺序按本次订单详情排列。</p>
  <a-alert v-if="failed" type="error" message="无法完整核对该订单的入库来源，请检查业务范围和字段权限后刷新" show-icon />
  <a-empty v-else-if="!columns.length" description="暂无可见列，请检查列设置和业务权限" />
  <RecordTable
    v-else
    :key="revision"
    row-key="id"
    size="small"
    bordered
    :columns="columns"
    :data-source="rows"
    :pagination="false"
    :loading="busy"
    :local-page="page"
    :scroll="{ x: 'max-content' }"
    @query-change="page.current = 1"
    @local-total="total = $event"
    @local-rows="summarize"
  >
    <template #bodyCell="{ text }">{{ text ?? '—' }}</template>
  </RecordTable>
  <div v-if="!failed && columns.length" class="query-table-page">
    <a-pagination
      :current="page.current"
      :page-size="page.pageSize"
      :page-size-options="PAGE_SIZE_OPTIONS"
      :total="total"
      :show-total="showTableTotal"
      :disabled="busy"
      show-size-changer
      @change="paginate"
    />
  </div>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import Decimal from 'decimal.js';
  import { trackApi } from '/@/api/business/track/track-api';
  import { access, trackColumn, trackScope, type SelfReceipt, type TrackRow } from '/@/api/business/track/track-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { referenceId, shownColumn } from '/@/components/business/workforce/references';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { provideHeaderFilters } from '/@/components/framework/record-list/header-filters';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';

  const props = defineProps<{ orderId: string; lineId?: string; milestoneName?: string }>();
  const user = useUserStore();
  const rights = access(user, () => true);
  const scope = trackScope(user);
  const lineFields = ['itemCode', 'po', 'color', 'size'] as const;
  type Row = SelfReceipt & { position: number } & Partial<Record<(typeof lineFields)[number], string>>;
  const page = reactive({ current: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const onlyLine = ref(true);
  const busy = ref(false);
  const failed = ref(false);
  const entries = ref<Row[]>([]);
  const revision = ref(0);
  const rows = computed(() => props.lineId && onlyLine.value ? entries.value.filter((row) => row.productionLineId === props.lineId) : entries.value);
  // 明细筛选独立于订单、任务和配码列表。个人列配置不可恢复已经失权的来源字段。
  provideHeaderFilters();
  const column = (dataIndex: string, title: string, numeric = false) => ({
    dataIndex, title, width: numeric ? 116 : 166, headerQuery: true,
    ...(numeric ? { align: 'right', headerCompare: compareNumber } : {}),
  });
  const base = computed<TableColumn[]>(() => rights.selfReceipts() ? [
    column('date', '入库日期'), column('number', '入库单号'), column('sequence', '入库行号', true),
    column('quantity', '整件入库量', true), column('progressNumber', '报工单号'),
    ...(rights.receiptMps() ? [column('mpsNumber', '制单号'), column('mpsSeq', '制单行号', true)] : []),
    column('position', '配码顺序', true),
    ...lineFields.filter(rights.view).map((key) => trackColumn(key, false, true)),
  ] : []);
  const columnKey = computed(() => base.value.map((item) => item.dataIndex).join('/'));
  const columns = ref<TableColumn[]>([]);
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (item) => base.value.some((candidate) => candidate.dataIndex === item.dataIndex));
  }
  watch(columnKey, () => setColumns(base.value), { immediate: true, flush: 'sync' });

  // 用筛选后、分页前的完整记录求和。隐藏数量列时同步隐藏合计。
  const Amount = Decimal.clone({ precision: 48 });
  const sum = ref<string>();
  const complete = ref(false);
  const subtotal = computed(() => complete.value && shownColumn(columns.value, 'quantity') ? (rows.value.length ? sum.value : '0') : undefined);
  function summarize(filtered: Row[]) {
    if (!complete.value || !rights.selfReceipts()) return;
    const visible = new Set(rows.value);
    if (filtered.some((entry) => !visible.has(entry))) return;
    sum.value = filtered.reduce((value, entry) => value.plus(entry.quantity), new Amount(0)).toFixed();
  }
  function paginate(next: number, size: number) {
    page.current = page.pageSize === size ? next : 1;
    page.pageSize = size;
  }
  watch(rows, () => {
    sum.value = undefined;
    page.current = 1;
  }, { flush: 'sync' });

  // 用原始配码键定位同款同色同码的不同下单行，筛选和小计均不能靠展示文字猜配。
  const textValue = (text: unknown) => typeof text === 'string' && text.trim().length > 0;
  const position = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
  function checked(data: TrackRow): Row[] | undefined {
    if (data?.id !== props.orderId || data.orderId !== props.orderId || !Array.isArray(data.lines) || !data.lines.length ||
      !Array.isArray(data.selfReceipts)) return;
    const lines = new Map<string, { position: number; line: TrackRow }>();
    for (const line of data.lines) {
      if (!referenceId(line?.id) || line.orderId !== props.orderId || lines.has(line.id) || line.canOperate !== true ||
        line.stockInQty == null || line.reportedQty == null || line.outsourcedQty == null) return;
      lines.set(line.id, { position: lines.size + 1, line });
    }
    if (props.lineId !== undefined && !lines.has(props.lineId)) return;
    const ids = new Set<string>();
    const result: Row[] = [];
    for (const source of data.selfReceipts) {
      const match = lines.get(source?.productionLineId);
      if (!match || !referenceId(source?.id) || ids.has(source.id) || !position(source.sequence) ||
        !textValue(source.number) || !textValue(source.progressNumber) || (source.date != null && !textValue(source.date)) ||
        typeof source.quantity !== 'string' || !/^\d+(?:\.\d+)?$/.test(source.quantity) || !/[1-9]/.test(source.quantity)) return;
      ids.add(source.id);
      const row: Row = {
        id: source.id, productionLineId: source.productionLineId, position: match.position, number: source.number,
        sequence: source.sequence, progressNumber: source.progressNumber, date: source.date, quantity: displayDecimal(source.quantity),
      };
      if (source.mpsNumber != null || source.mpsSeq != null) {
        if (!rights.receiptMps() || !textValue(source.mpsNumber) || !position(source.mpsSeq)) return;
        row.mpsNumber = source.mpsNumber;
        row.mpsSeq = source.mpsSeq;
      }
      for (const key of lineFields) if (rights.view(key)) row[key] = match.line[key];
      result.push(row);
    }
    return result;
  }

  let sequence = 0;
  function clear() {
    ++sequence;
    complete.value = false;
    entries.value = [];
    total.value = 0;
    sum.value = undefined;
    busy.value = false;
    failed.value = false;
  }
  async function load() {
    clear();
    const token = sequence;
    const session = captureSession();
    const orderId = referenceId(props.orderId);
    const current = () => sequence === token && isCurrentSession(session) && orderId === props.orderId &&
      !user.permissionRefreshing && rights.selfReceipts();
    if (!orderId || !current()) return;
    busy.value = true;
    try {
      const { data } = await trackApi.detail(orderId, rights.view('nodeName') ? props.milestoneName : undefined, true);
      if (!current()) return;
      const records = checked(data);
      if (records) {
        entries.value = records;
        complete.value = true;
      } else failed.value = true;
    } catch {
      if (current()) failed.value = true;
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  // 换单、换行、登录人或来源授权变化时同步清空，旧请求晚到不能恢复原明细。
  watch([() => props.orderId, () => props.lineId, () => props.milestoneName, () => user.loginStamp,
    () => user.fieldPermissionMap, () => user.permissionVersion, () => user.permissionRefreshing, scope], () => {
    clear();
    onlyLine.value = true;
    ++revision.value;
  }, { flush: 'sync' });
  watch(revision, load, { immediate: true });
  onBeforeUnmount(clear);
</script>
