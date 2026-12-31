<template>
  <a-modal
    open
    :title="title"
    width="min(1240px,96vw)"
    :mask-closable="false"
    :style="{ top: '4dvh' }"
    :body-style="{ maxHeight: '72dvh', overflow: 'auto' }"
    @cancel="emit('close')"
  >
    <div class="pick">
      <a-space wrap>
        <a-radio-group
          v-if="canScanSku || canLocate"
          :value="mode"
          button-style="solid"
          aria-label="查找方式"
          @update:value="switchMode"
        >
          <a-radio-button value="lot">批号</a-radio-button>
          <a-radio-button v-if="canScanSku" value="sku">成品条码</a-radio-button>
          <a-radio-button v-if="canLocate" value="OUT">原调出批</a-radio-button>
          <a-radio-button v-if="canLocate" value="IN">原调入批</a-radio-button>
        </a-radio-group>
        <a-input-search
          ref="input"
          v-model:value="search"
          allow-clear
          autofocus
          :disabled="!!side && loading"
          :placeholder="side ? '输入完整调拨单号后回车' : byBarcode ? '扫描或输入完整成品条码后回车' : sourceLine ? '输入' + sourceName + '号后回车' : selfin ? '输入报工单号后回车' : view('mpsLineId') ? '批号 / 制单号' : '输入批号或扫码后回车'"
          :aria-label="side ? '原调拨单号' : byBarcode ? '成品条码' : sourceLine ? sourceName + '号' : selfin ? '生产报工单号' : '批号或条码'"
          enter-button="查询"
          style="width: min(368px, 70vw)"
          @search="queue"
        />
        <strong>{{ warehouseName }}</strong>
        <strong v-if="partyName">{{ partyName }}</strong>
      </a-space>
      <ReferenceValues v-if="warehouseName" source="basicWarehouse" label="仓库" :id="warehouse" :enabled="canPick() && view('warehouseId')" />
      <ReferenceValues v-if="partyName && partyId" :source="kind === 'factoryreject' ? 'partnerFactory' : 'customer'"
        :label="kind === 'factoryreject' ? '加工厂' : '客户'" :id="partyId"
        :enabled="canPick() && view(kind === 'factoryreject' ? 'factoryId' : 'customerId')" />
      <span v-if="quota" class="hint">当前销售行可配 {{ displayDecimal(quota) }}，仅显示匹配规格{{ salesPo ? '且 PO 为 ' + salesPo : '' }}的批次。</span>
      <span v-if="selfin" class="hint">可跨次查询勾选多张报工单。按合格余量分批入库，保存时会再次核对生产订单余量。</span>
      <span v-else-if="sourceLine" class="hint">
        仅列出同仓、同客户的已过账{{ sourceName }}明细。可按“单号#行号”精确查找，支持跨单勾选。
        {{ kind === 'sale' ? '沿用配货预占，过账时扣减实存。' : '按原批次退回，保存时复核可退量。' }}
      </span>
      <span v-else-if="side" class="hint">
        {{ side === 'IN' ? '查原单调入本仓的新批次。' : '查原单从本仓调出的原批次。' }}
        仅查已过账原单的当前可用批次，带入后按本单重新调拨。如需冲销，请回原单操作。切换单号或查找方式前请先带入或清空已选。
      </span>
      <span v-else-if="byBarcode" class="hint">按已审核条码精确查找规格。历史未分规格且款色码有歧义时请改用批号。唯一批次自动勾选，同款多批请核对货位后勾选。连续扫码保留已选。</span>
      <span v-else-if="kind === 'factoryreject'" class="hint">仅列出所选加工厂的原批次及可追溯至该厂的调拨批次，请核对批号和规格后填写退厂数量。</span>
      <span v-else class="hint"
        >批号唯一匹配时自动勾选，连续扫码保留已选。可先选批次，带入后再填{{ caption }}。{{ count ? '相同批次只能盘点一次。' : '' }}</span
      >
      <a-alert v-if="failed" :message="side ? '无法核实原调拨批次，请重新查询并勾选。' : '读取' + sourceName + '失败，已保留勾选。请重新查询。'" type="error" show-icon />
      <span v-if="referenceFailed" class="hint" role="status">
        部分引用字段未加载 <a-button type="link" size="small" @click="retryReferences">重试</a-button>
      </span>
      <RecordTable
        @column-visibility="rowAnchors.changed"
        ref="detailTable"
        :table-id="TABLE_ID_CONST.EMBEDDED.STOCK_LOT"
        :loading="loading"
        row-key="value"
        :columns="columns"
        :data-source="rows"
        :row-selection="{ selectedRowKeys: visibleIds, preserveSelectedRowKeys: true, onChange: select }"
        :local-page="localPage"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'min(38dvh, 400px)' }"
        @local-rows="syncRows"
        @query-change="queryChanged"
        size="small"
        bordered
      >
        <template #action>
          <a-button v-if="canFill" :disabled="loading || failed || !targets.length" @click="fill">
            {{ count ? '按账面带入实盘数' : quota ? '按剩余可配量带入' : '按' + availableTitle + '带入' }}
          </a-button>
          <a-button v-if="reviewing || (selected.length && !hidden)" :disabled="loading" @click="review(!reviewing)">
            {{ reviewing ? '返回查询结果' : '只看已选' }}
          </a-button>
          <span v-if="canFill" class="hint">仅填当前筛选中已勾选的空白数量（{{ targets.length }} 行）</span>
        </template>
        <template #bodyCell="{ column, record }">
          <DecimalNumber
            v-if="column.dataIndex === 'take'"
            :value="record.take"
            :min="signed ? undefined : 0"
            :controls="false"
            :disabled="loading || failed"
            :aria-label="caption + ' · ' + (sourceLine ? record.sourceLineName : selfin ? record.label : record.lotName)"
            style="width: 100%"
            :status="ids.has(record.value) && issue(record) ? 'error' : undefined"
            @update:value="change(record, $event)"
          />
          <template v-else-if="column.dataIndex === 'product'">
            <strong>{{ productName(record) }}</strong>
            <div class="hint">{{ variants(record) }}</div>
          </template>
          <span v-else class="choice-text">{{ column.headerValue ? column.headerValue(record) || '—' : record[column.dataIndex] || '—' }}</span>
        </template>
        <template #emptyText>{{
          !matched.length && rows.length ? '当前筛选无匹配行，请调整表头筛选' : sourceLine
            ? '没有可带入的' + sourceName + '，请核对客户、仓库、过账状态、余量与授权范围'
            : side ? (lastQuery ? '没有可带入的批次，请核对原单号、调拨方向、仓库、过账状态、可用量与授权范围' : '请输入完整调拨单号查询')
          : selfin ? '没有可带入的报工单，请核对审核状态、合格余量与授权范围' : '没有可带入的批次，请核对仓库、批号与授权范围'
        }}</template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count" role="status">
          {{ reviewing ? '已选清单' : lastQuery ? '查询“' + lastQuery + '”' : '查询结果' }} · 当前已选 {{ visibleIds.length }} 行
          <strong v-if="hidden">，另有 {{ hidden }} 行在本次结果之外，带入前请核对全部已选。</strong>
        </span>
        <a-pagination
          v-if="hasPages"
          :total="matched.length"
          :current="page"
          :page-size="size"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          show-size-changer
          show-less-items
          show-quick-jumper
          @change="switchPage"
        />
      </div>
      <a-alert v-if="invalid" type="warning" show-icon :message="invalid" />
    </div>
    <template #footer>
      <a-space wrap class="actions">
        <a-button @click="emit('close')">取消</a-button>
        <a-button v-if="hidden" type="primary" :disabled="loading || failed" @click="review(true)">核对全部已选（{{ selected.length }}）</a-button>
        <a-button v-else type="primary" :disabled="loading || failed || !selected.length || !!invalid" @click="confirm">带入所选（{{ selected.length }}）</a-button>
        <a-button v-if="selected.length" type="link" :disabled="loading" @click="clearSelection">清空全部勾选</a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { ref, computed, nextTick, onBeforeUnmount, watch } from 'vue';
  import { canLocateTransfer, confirmedTransfer, transferOptions, type TransferSide } from './transfer-lots';
  import { canScanStock } from '../document-permissions';
  import { message } from 'ant-design-vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useBatchReferences } from './batch-references';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { stockApi, captions, can, canView, canViewRemainder, configs, type Kind, type Line } from '/@/api/business/stock/stock-api';
  import { displayDecimal } from '/@/lib/decimal';
  import { taskApi } from '/@/api/business/tasks/tasks-api';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { quotaTakes, choices, quantityTitle, exceeds, numberIssue, stockVariants, type LotChoice } from '/@/components/business/stock/components/detail-lines';
  const props = defineProps<{
    kind: Kind;
    warehouse: string;
    warehouseName?: string;
    task?: { id: string; version: number; warehouseId: string };
    documentId?: string;
    sourceLine?: boolean;
    skuId?: string;
    quota?: string;
    salesPo?: string;
    partyId?: string;
    partyName?: string;
    lines: Line[];
    previous: Line[];
  }>();
  const emit = defineEmits<{ append: [rows: LotChoice[]]; close: [] }>();
  const user = useUserStore();
  const session = captureSession();
  const caption = quantityTitle(props.kind);
  const selfin = props.kind === 'selfin';
  const sourceLine = props.kind === 'salereturn' || (props.kind === 'sale' && !!props.sourceLine);
  const sourceKey = sourceLine ? 'sourceLineId' : selfin ? 'progressId' : 'lotId';
  const sourceName = sourceLine ? (props.kind === 'sale' ? '配货单' : '销售出库单') : selfin ? '报工单' : '批次';
  const title = sourceLine ? '选择已过账' + sourceName : selfin ? '选择已审核生产报工' : props.kind === 'factoryreject' ? '选择原厂入库批次' : '选择库存批次';
  const availableTitle = sourceLine ? (props.kind === 'sale' ? '可出库量' : '可退量') : selfin ? '可入库量' : '可用量';
  const count = configs[props.kind].stocktake,
    signed = props.kind === 'adjust';
  const view = (key: string, row?: Line) =>
    sourceLine && key === 'available' ? canViewRemainder(props.kind) : canView(props.kind, key, row, sourceLine);
  const canScanSku = computed(() => sourceKey === 'lotId' && canScanStock(props.kind));
  type Mode = 'sku' | 'lot' | TransferSide;
  const mode = ref<Mode>('lot');
  const side = computed(() => mode.value === 'IN' || mode.value === 'OUT' ? mode.value : undefined);
  const canLocate = computed(() => props.kind === 'transfer' && canLocateTransfer());
  const byBarcode = computed(() => mode.value === 'sku' && canScanSku.value);
  const input = ref<{ focus: () => void }>();
  function switchMode(next: Mode) {
    if (next === mode.value) return;
    const entering = next === 'IN' || next === 'OUT';
    if ((entering && !canLocate.value) || (next === 'sku' && !canScanSku.value)) return;
    const reset = !!side.value || entering;
    if (reset && selected.value.length) return message.warning('请先带入或清空已选批次');
    mode.value = next;
    search.value = '';
    if (reset) resetPicker();
    void nextTick(() => input.value?.focus?.());
  }
  function canPick() {
    if (!view(sourceKey) || !props.warehouse || (side.value && !canLocate.value)) return false;
    if (sourceLine || props.kind === 'factoryreject') return !!props.partyId && can(props.kind, 'transfer');
    return !selfin || can(props.kind, 'transfer');
  }
  const search = ref(''),
    loading = ref(false),
    failed = ref(false);
  const selected = ref<LotChoice[]>([]),
    result = ref<LotChoice[]>([]);
  const reviewing = ref(false);
  const lastQuery = ref('');
  const rows = computed(() => reviewing.value ? selected.value : result.value);
  const { detailTable, matched, page, size, hasPages, localPage, switchPage, syncRows, queryChanged, reveal } = useDetailPage(rows);
  const ids = computed(() => new Set(selected.value.map((row) => row.value)));
  const inScope = computed(() => new Set(matched.value.map((row) => row.value)));
  const visibleIds = computed(() => selected.value.filter((row) => inScope.value.has(row.value)).map((row) => row.value));
  const hidden = computed(() => selected.value.length - visibleIds.value.length);
  const fillKey = count ? 'balance' : 'available';
  const canFill = computed(() => !signed && view(fillKey) && (!count || view('bookQuantity')));
  const targets = computed(() => canFill.value
    ? matched.value.filter((row) => ids.value.has(row.value) && !row.take && row[fillKey] != null &&
        view(fillKey, row) && (!count || view('bookQuantity', row)))
    : []
  );
  function review(onlySelected: boolean) {
    reviewing.value = onlySelected;
    reveal(0);
  }
  function clearSelection() {
    selected.value = [];
    if (reviewing.value) review(false);
  }
  function issue(row: LotChoice) {
    if (count && row.eventMark == null) return '无法获取账面快照，请刷新批次';
    if (!row.take) return;
    return (
      numberIssue(props.kind, 'quantity', row.take) ||
      (!count && !signed && exceeds(row) ? '本次数量不能超过' + availableTitle : undefined)
    );
  }
  const invalid = computed(() => {
    if (selected.value.length + props.lines.length > 500) return '每单最多 500 行明细，请减少勾选或分单录入';
    if (count && props.lines.some((row) => ids.value.has(String(row.lotId)))) return '批次已在盘点明细中，请重新查询';
    return selected.value.map(issue).find(Boolean);
  });
  // 仅对当前分页和筛选范围批读，跨页已选项在核对清单中按实际可见行加载。
  const rowAnchors = useReferenceAnchors();
  const { columns: referenceColumns, failed: referenceFailed, retry: retryReferences } = useBatchReferences({
    shown: rowAnchors.visible,
    kind: props.kind, sourceLine,
    active: () => canPick() && !failed.value && !loading.value,
    rows: () => matched.value.slice((page.value - 1) * size.value, page.value * size.value),
  });
  const columns = computed(() => [
    {
      dataIndex: sourceLine ? 'sourceLineName' : selfin ? 'label' : 'lotName',
      title: sourceLine ? sourceName + '行' : captions[sourceKey],
      width: selfin || sourceLine ? 220 : 175, configurable: false,
    },
    { dataIndex: 'product', title: configs[props.kind].finishedOnly ? '款号与配码' : '商品与规格', width: 282,
      headerValue: (row: Line) => [productName(row), variants(row)].filter(Boolean).join(' ') },
    ...(view('mpsLineId') && rows.value.some((r) => r.mpsLineName)
      ? [{ dataIndex: 'mpsLineName', title: '制单号', width: 185,
           ...detailHeader(false, (row: Line) => view('mpsLineId', row) ? row.mpsLineName : '') }]
      : []),
    ...(sourceLine && view('lotId') ? [{ dataIndex: 'lotName', title: '原批次', width: 160,
      ...detailHeader(false, (row: Line) => view('lotId', row) ? row.lotName : '') }] : []),
    ...['binId', 'unit', sourceLine ? 'price' : 'balance', 'available']
      .filter((k) => configs[props.kind].derived.includes(k) && view(k))
      .map((k) => ({
        dataIndex: k.replace(/Id$/, 'Name'),
        title: k === 'available' ? availableTitle : captions[k],
        width: k.endsWith('Id') ? 140 : 108,
        ...detailHeader(['price', 'balance', 'available'].includes(k), (row: Line) => view(k, row) ? row[k.replace(/Id$/, 'Name')] : undefined),
      })),
    ...referenceColumns.value,
    { dataIndex: 'take', title: quantityTitle(props.kind), width: 148, fixed: 'right', ...detailHeader(true, (row: Line) => row.take) },
  ]);
  function productName(row: Line) {
    const key = row.styleId ? 'styleId' : 'materialId';
    return view(key, row) ? row[key.replace(/Id$/, 'Name')] || '—' : '—';
  }
  function variants(row: Line) {
    return stockVariants(row, key => view(key, row), captions);
  }
  let epoch = 0;
  // 扫码枪连续回车时必须按输入次序处理，不能因上一批尚未响应就丢失勾选。
  const backlog: { keyword: string; barcode: boolean }[] = [];
  function queue(keyword: string) {
    if (side.value) {
      if (loading.value || !canPick() || !isCurrentSession(session)) return;
      const number = keyword.trim();
      if (!number || number.length > 100) return message.warning('请输入 1 至 100 字的完整调拨单号');
      if (selected.value.length && number !== lastQuery.value) return message.warning('请先带入或清空已选批次');
      search.value = '';
      void loadTransfer(number, false);
      return;
    }
    if (byBarcode.value && keyword.trim().length > 160) {
      message.warning('成品条码最多 160 字，请核对输入');
      return;
    }
    backlog.push({ keyword: keyword.trim(), barcode: byBarcode.value && !!keyword.trim() });
    search.value = '';
    if (!loading.value) void load();
  }
  async function load() {
    const token = ++epoch,
      { keyword, barcode } = backlog.shift() ?? { keyword: '', barcode: false };
    if (!canPick() || !isCurrentSession(session)) {
      loading.value = false;
      return;
    }
    failed.value = false;
    loading.value = true;
    try {
      const parent = selfin ? props.documentId : props.skuId || props.partyId;
      if (barcode && !canScanSku.value) return;
      // 任务转入只查询该生产单的报工，重查仍复核在办任务版本与原仓。
      const options = selfin && props.task
        ? (await taskApi.receipt(props.task.id, props.task.version, keyword)).data.reports
        : (await stockApi(props.kind).options(
            sourceKey, barcode ? undefined : keyword, parent, props.warehouse, sourceLine ? props.documentId : undefined, barcode ? { barcode: keyword } : undefined
          )).data;
      if (token !== epoch || !isCurrentSession(session) || !canPick() || (barcode && !canScanSku.value)) return;
      const data = props.skuId ? options.filter((item) => item.skuId === props.skuId && (!props.salesPo || props.salesPo === item.po)) : options;
      review(false);
      lastQuery.value = keyword;
      const prior = new Map(selected.value.map((r) => [r.value, r]));
      // 重查命中的行只保留手填数量。字段、余量均采用本次授权投影，旧值不得填补已撤权字段。
      result.value = choices(props.kind, data, props.lines, props.previous, view, sourceLine).map((r) => ({ ...r, take: prior.get(r.value)?.take }));
      const refreshed = new Map(result.value.map((r) => [r.value, r]));
      const returned = new Set(data.map((r) => r.value));
      selected.value = selected.value.flatMap((row) => {
        const current = refreshed.get(row.value);
        return current ? [current] : returned.has(row.value) ? [] : [row];
      });
      // 同名批次即使只剩一条仍有可用量，也要由用户确认货位和规格。
      const hits = barcode ? data : data.filter((r) => keyword && (sourceLine ? r.sourceLineName : r.lotName || r.label) === keyword);
      const exact = hits.length === 1 ? result.value.find((r) => r.value === hits[0].value) : undefined;
      if (exact) {
        if (prior.has(exact.value)) message.info('该' + sourceName + '已勾选');
        else selected.value.push(exact);
      } else if (keyword && !result.value.length) message.info('没有符合条件的新' + sourceName);
      else if (hits.length > 1) message.info(barcode ? '该条码匹配多个批次，请核对批号与货位后勾选' : '有多个同名' + sourceName + '，请核对货位与规格后勾选');
    } catch {
      if (token === epoch && isCurrentSession(session)) {
        review(false);
        lastQuery.value = keyword;
        result.value = [];
        failed.value = true;
      }
    } finally {
      if (token === epoch) {
        loading.value = false;
        if (backlog.length) void load();
      }
    }
  }
  function ready() {
    return !loading.value && !failed.value && isCurrentSession(session) && canPick();
  }
  function select(keys: string[]) {
    if (!ready()) return;
    const set = new Set(keys);
    // 表头筛选和跨单查询只更改当前范围的勾选。扫码顺序、其他单据和手填值均保留到核对清单。
    const retained = selected.value.filter((row) => !inScope.value.has(row.value) || set.has(row.value));
    const added = matched.value.filter((row) => set.has(row.value) && !ids.value.has(row.value));
    selected.value = [...retained, ...added];
    if (!selected.value.length && reviewing.value) review(false);
  }
  function change(row: LotChoice, value: string | null) {
    if (!ready() || !inScope.value.has(row.value)) return;
    row.take = value ?? undefined;
    if (row.take && !ids.value.has(row.value)) selected.value.push(row);
  }
  function fill() {
    if (!ready() || !canFill.value || !targets.value.length) return;
    if (props.quota) {
      // 隐藏行已填的数量仍占用订单余量。空白隐藏行既不分配也不修改。
      const entered = selected.value.filter((row) => row.take);
      const takes = quotaTakes([...entered, ...targets.value], props.quota);
      if (!takes.size) return message.warning('没有剩余可配量，请核对已选数量');
      for (const [row, value] of takes) row.take = value;
      return;
    }
    for (const row of targets.value) row.take = displayDecimal(row[fillKey]);
  }
  // 原单单独查批，不合并普通扫码队列。确认前重查，换仓、撤权和迟到响应不能把旧批次带回。
  async function loadTransfer(number: string, confirming: boolean) {
    const direction = side.value;
    if (!direction || !canPick() || !isCurrentSession(session)) return;
    const token = ++epoch;
    loading.value = true;
    failed.value = false;
    lastQuery.value = number;
    try {
      const options = await transferOptions(props.warehouse, number, direction);
      if (token !== epoch || !isCurrentSession(session) || !canPick()) return;
      const rows = choices('transfer', options, props.lines, props.previous, view);
      const accepted = confirmedTransfer(selected.value, rows);
      if (confirming && accepted?.length && !hidden.value && !invalid.value) {
        emit('append', accepted);
        return;
      }
      if (!accepted) message.warning('原调拨单、批次或可用量已变化，请重新核对并勾选');
      const retained = new Map(accepted?.map((row) => [row.value, row]));
      result.value = rows.map((row) => retained.get(row.value) ?? row);
      selected.value = accepted ?? [];
      review(false);
    } catch {
      if (token !== epoch || !isCurrentSession(session)) return;
      selected.value = [];
      result.value = [];
      review(false);
      failed.value = true;
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function confirm() {
    if (!ready() || hidden.value || !selected.value.length || invalid.value) return;
    if (!side.value) return emit('append', selected.value);
    if (search.value.trim() && search.value.trim() !== lastQuery.value) return message.warning('请先核对待查询的调拨单号');
    void loadTransfer(lastQuery.value, true);
  }
  function resetPicker() {
    ++epoch;
    backlog.length = 0;
    loading.value = false;
    failed.value = false;
    lastQuery.value = '';
    review(false);
    selected.value = [];
    result.value = [];
    if (!side.value) void load();
  }
  watch(
    () => [props.kind, props.warehouse, props.documentId, props.partyId, props.skuId, props.salesPo, props.task?.id,
      props.task?.version, props.task?.warehouseId, user.permissionVersion],
    () => {
      search.value = '';
      if (side.value && !canLocate.value) mode.value = 'lot';
      resetPicker();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => ++epoch);
</script>
<style scoped>
  .pick {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .hint {
    color: var(--di-secondary);
  }
  .pick :deep(.ant-space-item) {
    min-width: 0;
    max-width: 100%;
  }
  .record-count {
    min-width: 0;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .pick strong,
  .choice-text,
  .hint {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .choice-text {
    display: block;
    max-width: 220px;
  }
  .actions {
    display: flex;
    justify-content: flex-start;
    align-items: center;
  }
</style>
