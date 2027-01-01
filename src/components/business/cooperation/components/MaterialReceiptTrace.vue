<template>
  <a-button v-if="entry" @click="load">入库核对</a-button>
  <a-modal
    v-if="open && entry"
    open
    title="物料加工入库核对"
    width="min(1060px, 96vw)"
    :mask-closable="false"
    :style="{ top: '4dvh' }"
    :body-style="{ maxHeight: '72dvh', overflow: 'auto' }"
    @cancel="close"
  >
    <a-spin v-if="loading" class="trace-loading" tip="正在核对产出行和入库单" />
    <a-alert v-else-if="error" type="error" show-icon :message="error" />
    <section v-else-if="trace && line" class="material-trace">
      <header>
        <strong>加工单 {{ trace.number }}</strong>
        <span>按加工原行核对，未接入应付对账</span>
      </header>
      <div class="trace-line">
        <span>产出行</span>
        <a-select v-model:value="seq" aria-label="加工产出行" show-search option-filter-prop="label" :options="options" />
      </div>
      <p>第 {{ line.seq }} 行 · {{ line.accessoryFlag ? '辅料' : '面料' }} · {{ line.material }} · 规格 {{ line.spec || '—' }}</p>
      <dl>
        <div><dt>计划数量</dt><dd>{{ show(line.quantity) }}</dd></div>
        <div><dt>已收</dt><dd>{{ show(line.receivedQty) }}</dd></div>
        <div><dt>待过账</dt><dd>{{ show(line.pendingQty) }}</dd></div>
        <div><dt>剩余入库额度</dt><dd>{{ show(line.remainingQty) }}</dd></div>
      </dl>
      <p>已收仅含已过账入库。草稿和已审未过账均占用额度，作废后释放。各行沿用原单计量，退料不扣减已收。</p>
      <template v-if="line.receipts.length">
        <header>
          <strong>入库明细</strong>
          <span>共 {{ line.receipts.length }} 笔，筛选不改变行合计</span>
          <a-button v-if="table?.hasQuery" type="link" @click="table.reset()">清空明细筛选</a-button>
        </header>
        <RecordTable
          :key="line.seq"
          ref="table"
          :table-id="TABLE_ID_CONST.BUSINESS.COOPERATION_MATERIAL_RECEIPTS"
          :row-key="receiptKey"
          :columns="columns"
          :data-source="line.receipts"
          :local-value="cellValue"
          :scroll="{ x: 'max-content', y: 'min(38dvh, 380px)' }"
          size="small"
          bordered
          :pagination="{ pageSize: PAGE_SIZE, hideOnSinglePage: true, showSizeChanger: false }"
        >
          <template #bodyCell="{ column, record }">
            <strong v-if="column.dataIndex === 'number' && record.current">{{ record.number }} · 当前单据</strong>
            <template v-else>{{ cellValue(record, column.dataIndex) }}</template>
          </template>
          <template #emptyText>没有符合当前条件的入库明细</template>
        </RecordTable>
      </template>
      <p v-else>该行暂无有效入库记录。是否免入库请核对加工单的审核记录。</p>
    </section>
    <template #footer>
      <a-button :disabled="loading" @click="load">重新核对</a-button>
      <a-button @click="close">关闭</a-button>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { compareNumber, displayDecimal as show } from '/@/lib/decimal';
  import { states, type DocumentRow, type Kind } from '/@/api/business/cooperation/cooperation-api';
  import {
    initialOutput, materialReceiptTrace, materialTraceEntry, type MaterialReceipt, type MaterialReceipts,
  } from '/@/api/business/cooperation/material-receipt-trace-api';

  const props = defineProps<{ kind: Kind; row: DocumentRow }>();
  const user = useUserStore();
  const entry = computed(() => materialTraceEntry(props.kind, props.row));
  const open = ref(false);
  const loading = ref(false);
  const error = ref('');
  const table = ref<{ hasQuery: boolean; reset: () => void }>();
  const trace = shallowRef<MaterialReceipts>();
  const seq = ref<number>();
  const line = computed(() => trace.value?.lines.find((item) => item.seq === seq.value));
  const options = computed(() => trace.value?.lines.map((item) => ({
    value: item.seq,
    label: '第 ' + item.seq + ' 行 · ' + item.material + ' · ' + (item.spec || '未填规格') +
      (item.receipts.some((receipt) => receipt.current) ? ' · 当前单据' : ''),
  })) ?? []);
  const columns = [
    { title: '入库单号', dataIndex: 'number', width: 220, configurable: false },
    { title: '入库行序', dataIndex: 'seq', width: 105, headerCompare: compareNumber },
    { title: '业务日期', dataIndex: 'date', width: 130 },
    { title: '入库仓库', dataIndex: 'warehouse', width: 180 },
    { title: '状态', dataIndex: 'status', width: 116 },
    { title: '入库数量', dataIndex: 'quantity', width: 140, align: 'right', headerCompare: compareNumber },
  ];
  const receiptKey = (row: MaterialReceipt) => JSON.stringify([row.number, row.seq]);
  function cellValue(row: MaterialReceipt, field: string) {
    if (field === 'status') return states[row.status];
    if (field === 'quantity') return show(row.quantity);
    if (field === 'number' || field === 'seq' || field === 'warehouse' || field === 'date') return row[field];
    return '';
  }

  let epoch = 0;
  function close() {
    ++epoch;
    open.value = false;
    trace.value = undefined;
    seq.value = undefined;
    loading.value = false;
    error.value = '';
  }

  async function load() {
    const selected = entry.value;
    if (!selected || loading.value) return;
    const stamp = ++epoch;
    const session = captureSession();
    const current = () => stamp === epoch && open.value && entry.value === selected && isCurrentSession(session);
    open.value = true;
    loading.value = true;
    trace.value = undefined;
    error.value = '';
    try {
      const { data } = await materialReceiptTrace(selected);
      if (!current()) return;
      const first = initialOutput(data, selected);
      if (first === undefined) {
        error.value = '未找到一致的入口单据，请重新打开原单后核对。';
        return;
      }
      // 同次重查优先保留已选产出，换单、版本变化和退出均重置。
      if (!data.lines.some((item) => item.seq === seq.value)) seq.value = first;
      trace.value = data;
    } catch {
      if (current()) error.value = '无法完整核对入库记录，请检查单据版本、状态和查看范围。';
    } finally {
      if (current()) loading.value = false;
      else if (stamp === epoch) close();
    }
  }

  // 切换记录、权限和会话时同步销毁明细，迟到响应无权打开已关闭的核对窗。
  watch(() => [entry.value, user.loginStamp, user.permissionVersion, user.permissionsReady], close, { flush: 'sync' });
  onBeforeUnmount(close);
</script>

<style scoped>
  .trace-loading { display: block; min-height: 100px; padding-top: 30px; }
  .material-trace { overflow-wrap: anywhere; }
  .material-trace header { display: flex; align-items: center; gap: 4px 12px; flex-wrap: wrap; margin-bottom: 10px; }
  .material-trace header span, .material-trace p, .material-trace dt { color: var(--ant-color-text-secondary, inherit); }
  .trace-line { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 12px; align-items: center; }
  .material-trace p { margin: 10px 0 14px; }
  .material-trace dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr)); gap: 12px; margin: 0; }
  .material-trace dd { margin: 0; font-weight: 600; font-size: 16px; font-variant-numeric: tabular-nums; }
  @media (max-width: 480px) {
    .trace-line { grid-template-columns: 1fr; gap: 4px; }
    .material-trace dl { grid-template-columns: 1fr 1fr; }
  }
</style>
