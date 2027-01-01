<template>
  <a-button v-if="entry" @click="load">收退核对</a-button>
  <a-modal
    v-if="open && entry"
    open
    title="外购收退核对"
    width="min(980px, 96vw)"
    :style="{ top: '5dvh' }"
    :body-style="{ maxHeight: '70dvh', overflow: 'auto' }"
    :mask-closable="false"
    @cancel="close"
  >
    <a-alert v-if="error" type="error" show-icon :message="error" />
    <a-spin v-else-if="loading" tip="正在核对收退记录"><div class="trace-loading"></div></a-spin>
    <section v-else-if="trace" class="buy-trace">
      <header>
        <strong>成品外购单 {{ trace.number }}</strong>
        <span>未接入应付对账</span>
      </header>
      <p>
        净入库只扣已过账退货。扣除草稿和已审核退货的预占后，剩余数量按入库单财审状态列示。
        待过账入库只占外购额度。各行沿用原单计量。
      </p>
      <details v-for="(line, index) in trace.lines" :key="line.seq"
        :open="entry.kind === 'buy' ? index === 0 : matchesEntry(line, entry)">
        <summary>
          <strong>第 {{ line.seq }} 行 · {{ line.style }}</strong>
          <span>外购 {{ show(line.quantity) }}</span>
          <span>净入库 {{ show(line.totals.netInbound) }}</span>
        </summary>
        <dl>
          <div><dt>已过账入库</dt><dd>{{ show(line.postedInbound) }}</dd></div>
          <div><dt>待过账入库</dt><dd>{{ show(line.pendingInbound) }}</dd></div>
          <div v-for="key in summaryKeys" :key="key"><dt>{{ labels[key] }}</dt><dd>{{ show(line.totals[key]) }}</dd></div>
        </dl>
        <p v-if="!line.receipts.length">该行暂无有效入库单。</p>
        <article v-for="receipt in line.receipts" :key="receipt.number + '/' + receipt.seq">
          <strong>入库 {{ receipt.number }} · 第 {{ receipt.seq }} 行</strong>
          <span v-if="entry.kind === 'buyin' && receipt.number === entry.number" class="trace-origin">当前单据</span>
          <span>{{ states[receipt.status] }} · 数量 {{ show(receipt.quantity) }}</span>
          <span v-if="receipt.status === 'POSTED'">{{ receipt.financeApproved ? '已财审' : '待财审' }}</span>
          <dl>
            <div v-for="key in receiptKeys" :key="key"><dt>{{ labels[key] }}</dt><dd>{{ show(receipt.totals[key]) }}</dd></div>
          </dl>
          <p v-if="!receipt.returns.length">这笔入库暂无有效退货。</p>
          <ul v-else>
            <li v-for="back in receipt.returns" :key="back.number + '/' + back.seq">
              <span>退货 {{ back.number }} · 第 {{ back.seq }} 行</span>
              <span v-if="entry.kind === 'buyreturn' && back.number === entry.number" class="trace-origin">当前单据</span>
              <span>{{ states[back.status] }}</span>
              <span>{{ back.status === 'POSTED' ? '已退' : '预占' }} {{ show(back.quantity) }}</span>
            </li>
          </ul>
        </article>
      </details>
    </section>
    <template #footer>
      <a-button :disabled="loading" @click="load">重新核对</a-button>
      <a-button @click="close">关闭</a-button>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal as show } from '/@/lib/decimal';
  import { states, type DocumentRow, type Kind } from '/@/api/business/cooperation/cooperation-api';
  import {
    buyReceiptTrace, includesEntry, matchesEntry, traceEntry, type BuyReceiptTrace, type ReceiptTotals,
  } from '/@/api/business/cooperation/buy-receipt-trace-api';

  const props = defineProps<{ kind: Kind; row: DocumentRow }>();
  const user = useUserStore();
  const entry = computed(() => traceEntry(props.kind, props.row));
  const trace = shallowRef<BuyReceiptTrace>();
  const open = ref(false);
  const loading = ref(false);
  const error = ref('');
  const labels: Record<keyof ReceiptTotals, string> = {
    postedReturn: '已过账退货', pendingReturn: '退货预占', netInbound: '净入库', reviewed: '已财审可核', awaiting: '待财审数量',
  };
  const summaryKeys = ['postedReturn', 'pendingReturn', 'reviewed', 'awaiting'] as const;
  const receiptKeys = ['netInbound', ...summaryKeys] as const;
  let epoch = 0;

  function close() {
    ++epoch;
    open.value = false;
    trace.value = undefined;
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
      const { data } = await buyReceiptTrace(selected);
      if (!current()) return;
      if (includesEntry(data, selected)) trace.value = data;
      else error.value = '当前单据已有变动，请重新打开后核对。';
    } catch {
      if (current()) error.value = '未能完整核对收退记录，请检查单据状态及三方的查看范围。';
    } finally {
      if (current()) loading.value = false;
      else if (stamp === epoch) close();
    }
  }

  // 先清旧数据，再允许换单、权限变化和新版次下的查询。
  watch(() => [entry.value, user.loginStamp, user.permissionVersion, user.permissionsReady], close, { flush: 'sync' });
  onBeforeUnmount(close);
</script>

<style scoped>
  .trace-loading { min-height: 110px; }
  .buy-trace { overflow-wrap: anywhere; }
  .buy-trace header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; }
  .buy-trace header span, .buy-trace p { color: var(--ant-color-text-secondary, inherit); }
  .buy-trace p { margin: 6px 0 12px; }
  .buy-trace details { border-top: 1px solid var(--ant-color-border-secondary, #d9d9d9); }
  .buy-trace summary { cursor: pointer; padding: 10px 0; line-height: 24px; }
  .buy-trace article { padding: 12px; margin-bottom: 8px; background: var(--di-canvas); border-radius: 4px; }
  .buy-trace article > span, .buy-trace summary span, .buy-trace li span { display: inline-block; max-width: 100%; margin-inline-start: 10px; }
  .buy-trace .trace-origin { color: var(--ant-color-primary, #1677ff); }
  .buy-trace dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(118px, 100%), 1fr)); gap: 8px; margin: 8px 0 12px; }
  .buy-trace dt { color: var(--ant-color-text-secondary, inherit); font-size: 12px; }
  .buy-trace dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
  .buy-trace ul { margin: 0; padding-inline-start: 16px; }
  .buy-trace li { padding-block: 4px; }
  @media (max-width: 600px) {
    .buy-trace article > span, .buy-trace summary span, .buy-trace li span { display: block; margin-inline-start: 0; }
    .buy-trace summary { min-height: 44px; }
  }
</style>
