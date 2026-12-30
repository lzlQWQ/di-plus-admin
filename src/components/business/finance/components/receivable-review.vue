<template>
  <a-button v-if="mayPool" :disabled="blocked || busy" @click="showPool">待预收</a-button>
  <a-dropdown v-if="actions.length" :disabled="blocked || busy || !targets.length" :trigger="['click']">
    <a-button :loading="busy && !poolOpen">应收复核 <DownOutlined /></a-button>
    <template #overlay>
      <a-menu>
        <a-menu-item v-for="op in actions" :key="op" :disabled="!allowed(op)" @click="choose(op)">
          {{ receivableActions[op] }}
        </a-menu-item>
      </a-menu>
    </template>
  </a-dropdown>
  <a-modal
    :open="!!action"
    :title="action && receivableActions[action]"
    :closable="!busy"
    :mask-closable="false"
    :keyboard="!busy"
    @cancel="cancel"
  >
    <p>本次处理 {{ pending.length }} 张单据。任一单据状态或版本有变化，整批取消。</p>
    <a-form v-if="action === 'invoice'" layout="vertical">
      <InvoiceParts v-model:rows="invoiceParts" :total="targets.length === 1 ? targets[0].totalAmount : undefined" :allow-split="maySplit" :disabled="busy" />
      <p v-if="pending.length > 1">同一客户和币种可合并登记一张发票。分票请单独选择一张单据。</p>
      <p>仅登记已有发票，不会向税务系统发送请求。</p>
    </a-form>
    <template v-else-if="action?.startsWith('invoice')">
      <div v-for="row in targets" :key="row.id">
        <strong>{{ row.number }}</strong>
        <p v-for="part in row.invoiceParts" :key="part.invoiceNo">{{ part.invoiceNo }} · {{ displayDecimal(part.invoiceAmount) }}</p>
        <p v-if="!row.invoiceParts">{{ row.invoiceNo }}</p>
      </div>
    </template>
    <template #footer>
      <a-space class="left">
        <a-button :disabled="busy" @click="cancel">取消</a-button>
        <a-button type="primary" :loading="busy" :disabled="action === 'invoice' && !invoiceParts[0]?.invoiceNo.trim()" @click="review">确定</a-button>
      </a-space>
    </template>
  </a-modal>
  <a-modal
    v-if="poolOpen && mayPool"
    :open="poolOpen"
    title="销售待预收"
    :width="1120"
    :closable="!busy"
    :keyboard="!busy"
    :mask-closable="false"
    @cancel="poolOpen = false"
  >
    <a-form class="query-form" @submit="load">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item">
          <a-input v-model:value.trim="keyword" placeholder="搜索销售单号" aria-label="销售单号" :maxlength="100" allow-clear />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-button type="primary" html-type="submit" :loading="loading">查询</a-button>
          <a-button :disabled="busy || loading" @click="reset">重置</a-button>
        </a-form-item>
      </a-row>
    </a-form>
    <div class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-if="mayGenerate" type="primary" :disabled="busy || loading || !selected || selected.closed" @click="generate(selected)">
          {{ selected?.installmentCount ? '生成下一期预收' : '生成预收' }}
        </a-button>
        <a-popconfirm
          v-if="selected && !selected.installmentCount && can(selected.closed ? 'reopenPool' : 'closePool')"
          :key="selected.id"
          :title="selected.closed ? '确认恢复此销售单的待预收？' : '确认关闭此销售单的待预收？'"
          @confirm="change(selected)"
        >
          <a-button :disabled="busy || loading">{{ selected.closed ? '恢复' : '关闭' }}</a-button>
        </a-popconfirm>
        <span>每期各建一张预收单。草稿也占用额度，作废或冲销后释放。</span>
      </div>
      <div class="table-setting-block">
        <TableOperator
          :model-value="settings"
          :table-id="TABLE_ID_CONST.BUSINESS.FINANCE_ADVANCE_POOL"
          :refresh="load"
          :show-fullscreen="false"
          @update:model-value="columns = $event"
          @columns-state="referenceSettingsChanged"
        />
      </div>
    </div>
    <RecordTable row-key="id" :row-selection="selection" :data-source="rows" :columns="displayColumns" :loading="loading" :pagination="false" :scroll="{ x: 'max-content', y: 360 }" bordered size="small">
      <template #bodyCell="{ column, text }">
        <template v-if="['totalAmount', 'reservedAmount', 'remainingAmount'].includes(column.dataIndex)">{{ displayDecimal(text) }}</template>
        <a-tag v-else-if="column.dataIndex === 'closed'" :color="text ? 'default' : 'blue'">{{ text ? '已关闭' : '待预收' }}</a-tag>
      </template>
    </RecordTable>
    <template #footer>
      <a-space class="left">
        <a-button :disabled="busy" @click="poolOpen = false">关闭窗口</a-button>
        <span>最多显示最近 100 条，请按销售单号缩小范围。</span>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { DownOutlined } from '@ant-design/icons-vue';
  import { financeApi, type FinanceDocument, type Kind, type AdvanceSource, type ReceivableAction } from '/@/api/business/finance/finance-api';
  import { useFinanceAccess, receivableActions, canReviewReceivable, invoiceBreakdown } from '/@/api/business/finance/finance-model';
  import type { InvoicePart } from '/@/api/business/finance/finance-api';
  import InvoiceParts from '/@/components/business/finance/components/invoice-parts.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { canReadParty, usePartyTable } from '/@/components/business/partner/party-fields';

  const props = defineProps<{ kind: Kind; targets: FinanceDocument[]; blocked: boolean }>();
  const emit = defineEmits<{ reloadList: []; generate: [row: AdvanceSource] }>();
  const api = financeApi(props.kind);
  const { meta, view, can, missing } = useFinanceAccess(props.kind);
  const user = useUserStore();
  const action = ref<ReceivableAction>();
  const invoiceParts = ref<InvoicePart[]>([]);
  const maySplit = computed(() => props.targets.length === 1 && view('invoiceAmount') && user.canEditField(meta.resource, 'invoiceAmount'));
  const busy = ref(false);
  const pending = ref<FinanceDocument[]>([]);
  let session = captureSession();
  const actions = computed(() =>
    (Object.keys(receivableActions) as ReceivableAction[]).filter((op) => {
      if (!can(op) || !['status', 'date', 'financeApproveTime', 'baseAmount', 'subjectId'].every((key) => view(key))) return false;
      if (!op.startsWith('invoice')) return true;
      if (!['advance', 'receivablestatement'].includes(props.kind) || !view('invoiceNo') || !view('invoiceApproveTime')) return false;
      return !['invoice', 'invoiceClear'].includes(op) || user.canEditField(meta.resource, 'invoiceNo');
    })
  );
  function allowed(op: ReceivableAction) {
    if (op.startsWith('invoice') && props.targets.some((row) => row.invoiceSplit)) {
      if (props.targets.length !== 1 || !props.targets[0].invoiceParts?.length || !view('invoiceAmount')) return false;
      if (op === 'invoiceClear' && !maySplit.value) return false;
    }
    return !props.blocked && !busy.value && actions.value.includes(op) && props.targets.length > 0 &&
      props.targets.length <= 100 && props.targets.every((row) => canReviewReceivable(row, op));
  }
  function choose(op: ReceivableAction) {
    if (!allowed(op)) return;
    session = captureSession();
    action.value = op;
    pending.value = props.targets.map(({ id, version }) => ({ id, version }));
    invoiceParts.value = [{ invoiceNo: '', invoiceAmount: null }];
  }
  function cancel() {
    if (busy.value) return;
    pending.value = [];
    action.value = undefined;
    invoiceParts.value = [];
  }
  async function review() {
    const op = action.value;
    if (!op || !allowed(op) || !isCurrentSession(session)) return cancel();
    const split = op === 'invoice' && invoiceParts.value.length > 1;
    if (op === 'invoice' && !invoiceParts.value[0]?.invoiceNo.trim()) return;
    if (split) {
      if (!maySplit.value) return cancel();
      const { error } = invoiceBreakdown(invoiceParts.value, props.targets[0].totalAmount);
      if (error) return message.warning(error);
    }
    if (pending.value.length !== props.targets.length || pending.value.some((row, i) =>
      row.id !== props.targets[i].id || row.version !== props.targets[i].version)) return cancel();
    busy.value = true;
    try {
      const { data } = await api.reviewReceivable(op, pending.value,
        op === 'invoice' && !split ? invoiceParts.value[0].invoiceNo.trim() : undefined, split ? invoiceParts.value : undefined);
      if (isCurrentSession(session)) message.success(receivableActions[op] + '成功，共 ' + data.count + ' 张');
    } catch {
      if (isCurrentSession(session)) message.warning('请刷新核实处理结果，避免重复提交');
    } finally {
      busy.value = false;
      cancel();
      if (isCurrentSession(session)) emit('reloadList');
    }
  }

  const poolOpen = ref(false);
  const keyword = ref('');
  const rows = ref<AdvanceSource[]>([]);
  const loading = ref(false);
  const mayPool = computed(() => props.kind === 'advance' && can('pool') && view('poolClosed'));
  const maySeePeriods = computed(() => mayPool.value && view('contractNo') && view('status'));
  const mayGenerate = computed(() => mayPool.value && can('generate') && can('add') && !missing().length &&
    view('contractNo') && ['advanceSalesId', 'contractNo'].every((key) => user.canEditField(meta.resource + 'Create', key)));
  const selected = ref<AdvanceSource>();
  const selection = computed(() => ({
    type: 'radio' as const,
    selectedRowKeys: selected.value ? [selected.value.id] : [],
    onChange: (keys: (string | number)[]) => {
      if (!busy.value && !loading.value) selected.value = rows.value.find((row) => row.id === keys[0]);
    },
  }));
  const columns = ref([
    { title: '销售单号', dataIndex: 'number', width: 185 },
    { title: '客户', dataIndex: 'customerName', width: 180 },
    { title: '销售金额', dataIndex: 'totalAmount', width: 142, align: 'right' as const },
    { title: '有效期数', dataIndex: 'installmentCount', width: 100, align: 'right' as const },
    { title: '已占用', dataIndex: 'reservedAmount', width: 130, align: 'right' as const },
    { title: '可预收', dataIndex: 'remainingAmount', width: 130, align: 'right' as const },
    { title: '状态', dataIndex: 'closed', width: 100 },
  ].map((column) => ({ ...column, headerQuery: 'resize' })));
  const {
    settings, columns: displayColumns, visible: referenceVisible, changed: referenceSettingsChanged,
  } = usePartyTable<AdvanceSource, (typeof columns.value)[number]>(
    () => columns.value, () => columns.value,
    () => ({ number: sales.columns.value, customerName: customers.columns.value })
  );
  const poolVisible = (field: string): boolean => poolOpen.value && !loading.value && mayPool.value && isCurrentSession(session) &&
    view('advanceSalesId') && referenceVisible(field);
  const customers = useReferenceFields<AdvanceSource>({
    source: 'customer', label: '客户', slot: 'advanceCustomer', rows: () => rows.value, id: (row) => row.customerId,
    enabled: () => poolVisible('customerName') && view('partnerId', 'CUSTOMER') && canReadParty('CUSTOMER'),
  });
  const sales = useReferenceFields<AdvanceSource>({
    source: 'salesOrder', label: '销售单', slot: 'advanceSale', rows: () => rows.value, id: (row) => row.id,
    enabled: () => poolVisible('number'),
  });
  watch([mayPool, maySeePeriods], ([enabled, periods]) => {
    if (!enabled || !periods) {
      poolOpen.value = false;
      selected.value = undefined;
      rows.value = [];
    }
  });
  async function load() {
    if (busy.value || loading.value || !mayPool.value || !isCurrentSession(session)) return;
    loading.value = true;
    selected.value = undefined;
    rows.value = [];
    try {
      const { data } = await api.advancePool(keyword.value);
      if (poolOpen.value && mayPool.value && isCurrentSession(session)) {
        rows.value = maySeePeriods.value ? data : data.filter((row) => !row.installmentCount);
      }
    } finally {
      loading.value = false;
    }
  }
  function reset() {
    keyword.value = '';
    return load();
  }
  function showPool() {
    if (busy.value || props.blocked || !mayPool.value) return;
    session = captureSession();
    poolOpen.value = true;
    void reset();
  }
  function generate(row?: AdvanceSource) {
    if (!row || busy.value || loading.value || !mayGenerate.value || row.closed || !isCurrentSession(session)) return;
    poolOpen.value = false;
    emit('generate', row);
  }
  async function change(row?: AdvanceSource) {
    if (!row || row.installmentCount || busy.value || loading.value || !mayPool.value || !can(row.closed ? 'reopenPool' : 'closePool') || !isCurrentSession(session)) return;
    busy.value = true;
    try {
      await api.changeAdvancePool(row);
      if (isCurrentSession(session)) message.success(row.closed ? '已恢复' : '已关闭');
    } catch {
      if (isCurrentSession(session)) message.warning('请核对最新待预收状态');
    } finally {
      busy.value = false;
      await load();
    }
  }
</script>

<style scoped>
  .left {
    display: flex;
    justify-content: flex-start;
  }
</style>
