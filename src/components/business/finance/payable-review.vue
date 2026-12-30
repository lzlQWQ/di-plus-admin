<template>
  <a-dropdown v-if="choices.length" :disabled="blocked || saving || !targets.length || (!!lines && !lines.length)" :trigger="['click']">
    <a-button :loading="saving">{{ lines ? '明细确认与调价' : '应付审批与发票' }}<DownOutlined /></a-button>
    <template #overlay>
      <a-menu>
        <a-menu-item v-for="key in choices" :key="key" :disabled="!enabled(key)" @click="open(key)">{{ payableLabels[key] }}</a-menu-item>
      </a-menu>
    </template>
  </a-dropdown>
  <RecordPanel
    v-if="action"
    ref="panel"
    :open="true"
    :dialog-width="580"
    :title="payableLabels[action]"
    :busy="saving"
    :draft="draft"
    :dirty="readbackIssue ? false : undefined"
    :save-changes="readbackIssue ? undefined : save"
    :save-label="payableLabels[action]"
    @close="dismiss"
  >
    <a-alert v-if="readbackIssue" type="warning" show-icon :message="readbackIssue" />
    <template v-else>
    <p>{{ meta.title }} · {{ lines ? '已选 ' + lines.length + ' 行明细' : '已选 ' + targets.length + ' 张单据' }}</p>
    <p v-if="action === 'close'">关单后原草稿作废，释放来源预占，不可恢复。</p>
    <p v-else-if="action === 'price'">只修改本次对账金额，原单据和原始占额保持不变。填回调价前金额可还原。</p>
    <p v-else-if="action === 'purchaseRequest'">仅限面辅料采购来源，提交后进入预付款审批。此操作不发起银行付款。</p>
    <p v-else-if="action === 'submit'">提交后锁定草稿。业务审核后，请按当前单据需要完成复核。</p>
    <p v-else>请核对所选记录。任一单据未通过校验时，整批操作取消。</p>
    <a-form layout="vertical" :model="draft">
      <a-form-item v-if="dateVisible" label="付款到期日" name="dueDate">
        <a-date-picker v-model:value="draft.dueDate" value-format="YYYY-MM-DD" :disabled="saving" placeholder="不填保留原到期日" />
      </a-form-item>
      <template v-if="action === 'invoice'">
        <InvoiceParts v-model:rows="draft.invoiceParts" :total="targets[0]?.totalAmount" :disabled="saving" allow-split payable />
        <p v-if="draft.invoiceParts.length === 1">金额须等于原币合计绝对值。清空两项可撤回尚未审核的发票。</p>
        <a-button v-else-if="targets[0]?.invoiceNo" :disabled="saving" @click="draft.invoiceParts = [{ invoiceNo: '', invoiceAmount: null }]">
          清空全部发票
        </a-button>
      </template>
      <template v-if="action === 'invoiceCheck' || action === 'invoiceUndo'">
        <div v-for="row in targets" :key="row.id">
          <strong>{{ row.number }} · {{ displayDecimal(row.invoiceAmount) }}</strong>
          <p v-for="part in row.invoiceParts" :key="part.invoiceNo">{{ part.invoiceNo }} · {{ displayDecimal(part.invoiceAmount) }}</p>
          <p v-if="!row.invoiceParts">{{ row.invoiceNo }}</p>
        </div>
      </template>
      <template v-if="action === 'price'">
        <a-form-item
          v-for="(line, index) in lines"
          :key="line.id"
          :label="(line.sourceLabel || '明细') + ' · 原金额 ' + displayDecimal(line.amount)"
          :name="['prices', index]"
        >
          <DecimalNumber v-model:value="draft.prices[index]" :disabled="saving" :controls="false" />
          <div v-for="column in sourceFields" :key="column.dataIndex">
            {{ column.title }} {{ column.companyDisplay(line) }}
          </div>
        </a-form-item>
      </template>
    </a-form>
    </template>
    <template #footer="{ close }">
      <a-space
        ><a-button :disabled="saving" @click="close">{{ readbackIssue || (!changed && retaining) ? '关闭' : '取消' }}</a-button
        ><a-button v-if="!readbackIssue" type="primary" :loading="saving" :disabled="!enabled(action) || (retaining && !changed)" @click="save">{{ payableLabels[action] }}</a-button></a-space
      >
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { computed, nextTick, onScopeDispose, ref, watch } from 'vue';
  import { DownOutlined } from '@ant-design/icons-vue';
  import { message } from 'ant-design-vue';
  import { financeApi, type FinanceDocument, type Kind, type Line, type PayableAction, type InvoicePart } from '/@/api/business/finance/finance-api';
  import { invoiceBreakdown, payableLabels, payableOperations, useFinanceAccess } from '/@/api/business/finance/finance-model';
  import InvoiceParts from '/@/components/business/finance/components/invoice-parts.vue';
  import { useFinanceOrigins } from './reference-fields';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import type { Id } from '/@/types/id';

  const props = defineProps<{
    kind: Kind;
    targets: FinanceDocument[];
    blocked: boolean;
    lines?: Line[];
    refreshAfterSave?: (id: Id) => Promise<unknown>;
  }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore();
  const { can, view, meta, sourcesVisible, originReadable } = useFinanceAccess(props.kind);
  const action = ref<PayableAction>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const readbackIssue = ref('');
  const sourceFields = useFinanceOrigins<Line>(
    () => props.lines ?? [],
    () => action.value === 'price' && !readbackIssue.value && props.targets.length === 1 && can('source')
      && ['lines', 'sourceType', 'sourceId'].every((key) => view(key, props.targets[0].partnerType)),
    (row) => !!row.sourceType && originReadable(row.sourceType, props.targets[0].partnerType),
    'detail'
  );
  const retaining = computed(() => action.value === 'price' || action.value === 'invoice');
  const baseline = ref('');
  const saving = ref(false);
  const draft = ref<{ dueDate?: string | null; invoiceParts: InvoicePart[]; prices: (string | undefined | null)[] }>({ prices: [], invoiceParts: [] });
  const changed = computed(() => draftValue(draft.value) !== baseline.value);
  const fields: Partial<Record<PayableAction, string>> = {
    submit: 'submitTime',
    withdraw: 'submitTime',
    purchaseRequest: 'submitTime',
    invoice: 'invoiceNo',
    invoiceCheck: 'invoiceApproveTime',
    invoiceUndo: 'invoiceApproveTime',
    financeCheck: 'financeApproveTime',
    financeUndo: 'financeApproveTime',
    managerCheck: 'managerApproveTime',
    managerUndo: 'managerApproveTime',
    cashierCheck: 'cashierApproveTime',
    cashierUndo: 'cashierApproveTime',
    confirmLines: 'confirmTime',
    resetLines: 'confirmTime',
    price: 'originalAmount',
    close: 'status',
  };
  const edit = (key: string) => view(key) && user.canEditField(meta.resource, key);
  const choices = computed(() => {
    const possible: readonly PayableAction[] = props.lines
      ? ['confirmLines', 'resetLines', 'price']
      : props.kind in payableOperations
      ? payableOperations[props.kind as keyof typeof payableOperations]
      : [];
    return possible.filter((op) => {
      if (!can(op) || !view(fields[op]!) || !view('status') || !view('baseAmount') || !view('date') || (meta.linked && !can('source'))) return false;
      if (op === 'close') return can('void');
      if (op === 'submit' && props.kind === 'payablestatement') return view('confirmTime');
      if (op === 'price') return edit('lines') && edit('amount') && view('confirmTime');
      if (op === 'invoice') return edit('invoiceNo') && edit('invoiceAmount');
      if (op.startsWith('invoice')) return view('invoiceNo') && view('invoiceAmount');
      return true;
    });
  });
  const dateVisible = computed(
    () => (action.value === 'submit' || action.value === 'purchaseRequest') && meta.reviewKeys.includes('dueDate') && edit('dueDate')
  );
  function enabled(op: PayableAction) {
    if (props.blocked || !choices.value.includes(op) || !props.targets.length || props.targets.length > 100) return false;
    if (op === 'invoice' && props.targets.length !== 1) return false;
    if (props.lines && (!props.lines.length || props.lines.some((row) => !row.id || !row.sourceId || !!row.confirmTime !== (op === 'resetLines'))))
      return false;
    return props.targets.every((row) => {
      if (!row.id || row.version == null || !sourcesVisible(row.partnerType) || !row.partnerId || !row.currencyId || !row.baseAmount) return false;
      if (props.lines || ['submit', 'withdraw', 'purchaseRequest', 'close'].includes(op)) {
        return row.status === 'DRAFT' && !!row.submitTime === (op === 'withdraw') && (op !== 'purchaseRequest' || row.partnerType === 'SUPPLIER');
      }
      if (row.status !== 'APPROVED') return false;
      if (op.startsWith('invoice') && row.invoiceSplit && !row.invoiceParts?.length) return false;
      if (op === 'invoice') return !row.invoiceApproveTime && !row.financeApproveTime;
      if (op === 'invoiceCheck' || op === 'invoiceUndo')
        return !!row.invoiceNo && !row.financeApproveTime && !!row.invoiceApproveTime === (op === 'invoiceUndo');
      if (op === 'financeCheck') return !row.financeApproveTime && (!row.invoiceNo || !!row.invoiceApproveTime);
      if (op === 'financeUndo') return !!row.financeApproveTime && !row.managerApproveTime && !row.cashierApproveTime;
      if (op === 'managerCheck' || op === 'managerUndo')
        return !!row.financeApproveTime && !row.cashierApproveTime && !!row.managerApproveTime === (op === 'managerUndo');
      return (
        !!row.financeApproveTime && (props.kind !== 'prepayment' || !!row.managerApproveTime) && !!row.cashierApproveTime === (op === 'cashierUndo')
      );
    });
  }
  let session = captureSession();
  let epoch = 0;
  function dismiss() {
    ++epoch;
    action.value = undefined;
    saving.value = false;
    readbackIssue.value = '';
    draft.value = { prices: [], invoiceParts: [] };
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], dismiss);
  onScopeDispose(dismiss);
  const selection = computed(() => JSON.stringify([props.targets.map((row) => [row.id, row.version]), props.lines?.map((line) => line.id)]));
  watch(selection, () => {
    if (!saving.value && !readbackIssue.value) dismiss();
  });
  function open(op: PayableAction) {
    if (!enabled(op) || saving.value || action.value) return;
    session = captureSession();
    ++epoch;
    fill(op);
    action.value = op;
  }
  function fill(op: PayableAction) {
    const row = props.targets[0];
    draft.value = {
      prices: props.lines?.map((line) => line.amount) ?? [],
      invoiceParts: op !== 'invoice' ? [] : row.invoiceParts?.map((part) => ({ ...part })) ??
        [{ invoiceNo: row.invoiceNo ?? '', invoiceAmount: row.invoiceAmount ?? row.totalAmount?.replace(/^-/, '') ?? null }],
    };
    baseline.value = draftValue(draft.value);
  }
  async function save() {
    const op = action.value;
    if (saving.value || !op || readbackIssue.value || !enabled(op) || !isCurrentSession(session) || (retaining.value && !changed.value)) return false;
    const token = epoch;
    const current = () => token === epoch && action.value === op && isCurrentSession(session);
    const before = selection.value;
    saving.value = true;
    try {
      const items = props.targets.map(({ id, version }) => ({ id, version }));
      let body: Record<string, unknown> = { items };
      if (dateVisible.value && draft.value.dueDate) body.dueDate = draft.value.dueDate;
      if (op === 'invoice') {
        const invoiceParts = draft.value.invoiceParts;
        if (invoiceParts.length > 1) {
          const { error } = invoiceBreakdown(invoiceParts, props.targets[0].totalAmount);
          if (error) return message.warning(error);
          body = { ...items[0], invoiceParts };
        } else {
          const invoiceNo = invoiceParts[0].invoiceNo.trim();
          const invoiceAmount = invoiceParts[0].invoiceAmount || null;
          if (!!invoiceNo !== !!invoiceAmount) return message.warning('发票号码和金额请同时填写或清空');
          body = { ...items[0], invoiceNo, invoiceAmount };
        }
      }
      if (props.lines) {
        const lines = props.lines.map((line, index) => ({ id: line.id, ...(op === 'price' ? { amount: draft.value.prices[index] } : {}) }));
        body = { ...items[0], lines };
      }
      const lineIds = props.lines?.map((line) => line.id);
      const restore = retaining.value ? panel.value?.captureScroll?.() : undefined;
      const response = await financeApi(props.kind).review(op, body);
      if (!current()) return false;
      if (retaining.value) {
        const { id, version } = items[0];
        try {
          if (!id || version == null || before !== selection.value || !props.refreshAfterSave) throw new Error('无法定位原单');
          const result = await props.refreshAfterSave(id);
          await nextTick();
          if (!current()) return false;
          const latest = props.targets[0];
          const selectedKeys = new Set(props.lines?.map((line) => line.id));
          if (result === false || response?.data?.length !== 1 || response.data[0] !== id || props.targets.length !== 1 ||
            latest?.id !== id || latest.version == null || latest.version < version || !enabled(op) ||
            (lineIds && (latest.version === version || selectedKeys.size !== lineIds.length || lineIds.some((key) => !selectedKeys.has(key))))) {
            throw new Error('无法核对已保存的单据或明细');
          }
          fill(op);
          await nextTick();
          if (!current()) return false;
          panel.value?.resetChanges?.();
          await restore?.();
          if (!current()) return false;
          message.success(payableLabels[op] + '成功');
          return true;
        } catch {
          if (current()) {
            readbackIssue.value = '已保存，但原单或所选明细已变化。请关闭后重新查询。';
            draft.value = { prices: [], invoiceParts: [] };
          }
          return false;
        }
      }
      message.success(payableLabels[op] + '成功');
      dismiss();
      emit('reloadList');
    } catch (error) {
      const code = (error as { data?: { code?: number } })?.data?.code;
      if (current() && (!code || code === 30004 || code === 30038)) {
        if (retaining.value) {
          readbackIssue.value = '请关闭后刷新核对处理结果，避免重复提交。';
          return false;
        }
        dismiss();
        message.warning('请刷新核对单据状态后再操作');
        emit('reloadList');
      }
      return false;
    } finally {
      if (token === epoch) saving.value = false;
    }
  }
</script>
