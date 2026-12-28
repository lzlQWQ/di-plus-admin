<template>
  <a-modal
    open
    :title="selfin ? '选择已审核生产报工' : '选择库存批次'"
    width="min(1240px,96vw)"
    :mask-closable="false"
    :style="{ top: '4dvh' }"
    :body-style="{ maxHeight: '72dvh', overflow: 'auto' }"
    @cancel="emit('close')"
  >
    <div class="pick">
      <a-space wrap>
        <a-input-search
          v-model:value="search"
          allow-clear
          autofocus
          :placeholder="selfin ? '输入报工单号后回车' : '输入批号或扫码后回车'"
          :aria-label="selfin ? '生产报工单号' : '批号或条码'"
          enter-button="查询"
          style="width: min(368px, 70vw)"
          @search="queue"
        />
        <strong>{{ warehouseName }}</strong>
        <a-button v-if="count && view('bookQuantity') && view('balance')" :disabled="!rows.some((r) => r.balance != null)" @click="fill"
          >按账面带入实盘数</a-button
        >
        <a-button v-else-if="!count && !signed && view('available')" :disabled="!rows.some((r) => r.available != null)" @click="fill">{{
          selfin ? '按可入库量带入' : '按可用量带入'
        }}</a-button>
      </a-space>
      <span v-if="selfin" class="hint">可跨次查询勾选多张报工单。按合格余量分批入库，保存时会再次核对生产订单余量。</span>
      <span v-else class="hint"
        >批号唯一匹配时自动勾选，连续扫码保留已选。可先选批次，带入后再填{{ caption }}。{{ count ? '相同批次只能盘点一次。' : '' }}</span
      >
      <a-alert v-if="failed" :message="'读取' + sourceName + '失败，已保留勾选。请重新查询。'" type="error" show-icon />
      <RecordTable
        :loading="loading"
        row-key="value"
        :columns="columns"
        :data-source="rows"
        :row-selection="{ selectedRowKeys: ids, onChange: select }"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'min(48dvh, 480px)' }"
        size="small"
        bordered
      >
        <template #bodyCell="{ column, record }">
          <DecimalNumber
            v-if="column.dataIndex === 'take'"
            :value="record.take"
            :min="signed ? undefined : 0"
            :controls="false"
            :aria-label="caption + ' · ' + record.label"
            style="width: 100%"
            :status="ids.includes(record.value) && issue(record) ? 'error' : undefined"
            @update:value="change(record, $event)"
          />
          <template v-else-if="column.dataIndex === 'product'">
            <strong>{{ productName(record) }}</strong>
            <div class="hint">{{ variants(record) }}</div>
          </template>
          <template v-else-if="['available', 'balance'].includes(column.dataIndex)">{{ displayDecimal(record[column.dataIndex]) }}</template>
          <template v-else>{{ record[column.dataIndex] || '—' }}</template>
        </template>
        <template #emptyText>{{
          selfin ? '没有可带入的报工单，请核对审核状态、合格余量与授权范围' : '没有可带入的批次，请核对仓库、批号与授权范围'
        }}</template>
      </RecordTable>
      <a-alert v-if="invalid" type="warning" show-icon :message="invalid" />
    </div>
    <template #footer>
      <div class="actions">
        <a-button @click="emit('close')">取消</a-button>
        <a-button type="primary" :disabled="loading || !selected.length || !!invalid" @click="confirm">带入所选（{{ selected.length }}）</a-button>
        <a-button v-if="selected.length" type="link" @click="select([])">清空勾选</a-button>
      </div>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { ref, computed, onBeforeUnmount, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { stockApi, captions, canView, configs, type Kind, type Line } from '/@/api/business/stock/stock-api';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { choices, quantityTitle, exceeds, numberIssue, type LotChoice } from './detail-lines';
  const props = defineProps<{ kind: Kind; warehouse: string; warehouseName?: string; documentId?: string; lines: Line[]; previous: Line[] }>();
  const emit = defineEmits<{ append: [rows: LotChoice[]]; close: [] }>();
  const caption = quantityTitle(props.kind);
  const selfin = props.kind === 'selfin';
  const sourceKey = selfin ? 'progressId' : 'lotId';
  const sourceName = selfin ? '报工单' : '批次';
  const count = props.kind === 'count',
    signed = props.kind === 'adjust';
  const view = (key: string, row?: Line) => canView(props.kind, key, row);
  const search = ref(''),
    loading = ref(false),
    failed = ref(false);
  const selected = ref<LotChoice[]>([]),
    result = ref<LotChoice[]>([]);
  const ids = computed(() => selected.value.map((r) => r.value));
  const rows = computed(() => [...selected.value.filter((r) => !result.value.some((o) => o.value === r.value)), ...result.value]);
  function issue(row: LotChoice) {
    if (count && row.eventMark == null) return '无法获取账面快照，请刷新批次';
    if (!row.take) return;
    return (
      numberIssue(props.kind, 'quantity', row.take) ||
      (!count && !signed && exceeds(row) ? (selfin ? '本次数量不能超过可入库量' : '本次数量不能超过可用量') : undefined)
    );
  }
  const invalid = computed(() => selected.value.map(issue).find(Boolean));
  const columns = computed(() => [
    { dataIndex: selfin ? 'label' : 'lotName', title: captions[sourceKey], width: selfin ? 220 : 175, headerQuery: false },
    { dataIndex: 'product', title: selfin ? '款号与配码' : '商品与规格', width: 268, headerQuery: false },
    ...['binId', 'unit', 'balance', 'available']
      .filter((k) => configs[props.kind].derived.includes(k) && view(k))
      .map((k) => ({
        dataIndex: k.replace(/Id$/, 'Name'),
        title: selfin && k === 'available' ? '可入库量' : captions[k],
        width: k.endsWith('Id') ? 180 : 108,
        headerQuery: false,
      })),
    { dataIndex: 'take', title: quantityTitle(props.kind), width: 148, fixed: 'right', headerQuery: false },
  ]);
  function productName(row: Line) {
    const key = row.styleId ? 'styleId' : 'materialId';
    return view(key, row) ? row[key.replace(/Id$/, 'Name')] || '—' : '—';
  }
  function variants(row: Line) {
    return ['po', 'color', 'size', 'spec']
      .filter((k) => view(k, row) && row[k] != null && row[k] !== '')
      .map((k) => captions[k] + ' ' + row[k])
      .join(' · ');
  }
  let epoch = 0;
  // 扫码枪连续回车时必须按输入次序处理，不能因上一批尚未响应就丢失勾选。
  const backlog: string[] = [];
  function queue(keyword: string) {
    backlog.push(keyword.trim());
    search.value = '';
    if (!loading.value) void load();
  }
  async function load() {
    const token = ++epoch,
      session = captureSession(),
      keyword = backlog.shift() ?? '';
    if (!view(sourceKey) || !props.warehouse) return;
    failed.value = false;
    loading.value = true;
    try {
      const { data } = await stockApi(props.kind).options(sourceKey, keyword, selfin ? props.documentId : undefined, props.warehouse);
      if (token !== epoch || !isCurrentSession(session)) return;
      const prior = new Map(selected.value.map((r) => [r.value, r]));
      // 重查命中的行只保留手填数量。字段、余量均采用本次授权投影，旧值不得填补已撤权字段。
      result.value = choices(props.kind, data, props.lines, props.previous, view).map((r) => ({ ...r, take: prior.get(r.value)?.take }));
      const refreshed = new Map(result.value.map((r) => [r.value, r]));
      const returned = new Set(data.map((r) => r.value));
      selected.value = selected.value.flatMap((row) => {
        const current = refreshed.get(row.value);
        return current ? [current] : returned.has(row.value) ? [] : [row];
      });
      // 同名批次即使只剩一条仍有可用量，也要由用户确认货位和规格。
      const hits = data.filter((r) => keyword && (r.lotName || r.label) === keyword);
      const exact = hits.length === 1 ? result.value.find((r) => r.value === hits[0].value) : undefined;
      if (exact) {
        if (prior.has(exact.value)) message.info('该' + sourceName + '已勾选');
        else selected.value.push(exact);
      } else if (keyword && !result.value.length) message.info('没有符合条件的新' + sourceName);
      else if (hits.length > 1) message.info('有多个同名批次，请核对货位与规格后勾选');
    } catch {
      if (token === epoch) {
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
  function select(keys: string[]) {
    const set = new Set(keys);
    selected.value = rows.value.filter((r) => set.has(r.value));
  }
  function change(row: LotChoice, value: string | null) {
    row.take = value ?? undefined;
    if (!ids.value.includes(row.value)) selected.value.push(row);
  }
  function fill() {
    const key = count ? 'balance' : 'available';
    const lines = selected.value.length ? selected.value : result.value;
    for (const row of lines) if (row[key] != null && !row.take) change(row, displayDecimal(row[key]));
  }
  function confirm() {
    if (view(sourceKey) && !loading.value && selected.value.length && !invalid.value) emit('append', selected.value);
  }
  watch(
    () => [props.kind, props.warehouse, props.documentId],
    () => {
      backlog.length = 0;
      selected.value = [];
      result.value = [];
      void load();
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
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
</style>
