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
    :open="true"
    :dialog-width="580"
    :title="payableLabels[action]"
    :busy="saving"
    :draft="draft"
    :save-changes="save"
    :save-label="payableLabels[action]"
    @close="action = undefined"
  >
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
        <a-form-item label="发票号码" name="invoiceNo"><a-input v-model:value="draft.invoiceNo" :maxlength="64" :disabled="saving" /></a-form-item>
        <a-form-item label="发票金额" name="invoiceAmount"
          ><DecimalNumber v-model:value="draft.invoiceAmount" :controls="false" :disabled="saving"
        /></a-form-item>
        <p>金额须与原币合计绝对值一致。清空两项可撤回尚未审核的发票。</p>
      </template>
      <template v-if="action === 'price'">
        <a-form-item
          v-for="(line, index) in lines"
          :key="line.id"
          :label="(line.sourceLabel || '明细') + ' · 原金额 ' + displayDecimal(line.amount)"
          :name="['prices', index]"
        >
          <DecimalNumber v-model:value="draft.prices[index]" :disabled="saving" :controls="false" />
        </a-form-item>
      </template>
    </a-form>
    <template #footer="{ close }">
      <a-space
        ><a-button :disabled="saving" @click="close">取消</a-button
        ><a-button type="primary" :loading="saving" :disabled="!enabled(action)" @click="save">{{ payableLabels[action] }}</a-button></a-space
      >
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { DownOutlined } from '@ant-design/icons-vue';
  import { message } from 'ant-design-vue';
  import { financeApi, type FinanceDocument, type Kind, type Line, type PayableAction } from '/@/api/business/finance/finance-api';
  import { payableLabels, payableOperations, useFinanceAccess } from '/@/api/business/finance/finance-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';

  const props = defineProps<{ kind: Kind; targets: FinanceDocument[]; blocked: boolean; lines?: Line[] }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore();
  const { can, view, meta, sourcesVisible } = useFinanceAccess(props.kind);
  const action = ref<PayableAction>();
  const saving = ref(false);
  const draft = ref<{ dueDate?: string | null; invoiceNo?: string; invoiceAmount?: string | null; prices: (string | undefined | null)[] }>({ prices: [] });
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
  const selection = computed(() =>
    JSON.stringify([user.loginStamp, user.permissionVersion, props.targets.map((row) => [row.id, row.version]), props.lines?.map((line) => line.id)])
  );
  watch(selection, () => {
    action.value = undefined;
  });
  function open(op: PayableAction) {
    if (!enabled(op) || saving.value) return;
    session = captureSession();
    const row = props.targets[0];
    draft.value = {
      prices: props.lines?.map((line) => line.amount) ?? [],
      invoiceNo: op === 'invoice' ? row.invoiceNo : undefined,
      invoiceAmount: op === 'invoice' ? row.invoiceAmount ?? row.totalAmount?.replace(/^-/, '') : undefined,
    };
    action.value = op;
  }
  async function save() {
    const op = action.value;
    if (saving.value || !op || !enabled(op) || !isCurrentSession(session)) return;
    saving.value = true;
    try {
      const items = props.targets.map(({ id, version }) => ({ id, version }));
      let body: Record<string, unknown> = { items };
      if (dateVisible.value && draft.value.dueDate) body.dueDate = draft.value.dueDate;
      if (op === 'invoice') {
        const invoiceNo = draft.value.invoiceNo?.trim() ?? '';
        const invoiceAmount = draft.value.invoiceAmount || null;
        if (!!invoiceNo !== !!invoiceAmount) return message.warning('发票号码和金额请同时填写或清空');
        body = { ...items[0], invoiceNo, invoiceAmount };
      }
      if (props.lines) {
        const lines = props.lines.map((line, index) => ({ id: line.id, ...(op === 'price' ? { amount: draft.value.prices[index] } : {}) }));
        body = { ...items[0], lines };
      }
      await financeApi(props.kind).review(op, body);
      if (!isCurrentSession(session)) return;
      message.success(payableLabels[op] + '成功');
      action.value = undefined;
      emit('reloadList');
    } catch (error) {
      const code = (error as { data?: { code?: number } })?.data?.code;
      if (isCurrentSession(session) && (!code || code === 30004 || code === 30038)) {
        action.value = undefined;
        message.warning('请刷新核对单据状态后再操作');
        emit('reloadList');
      }
    } finally {
      saving.value = false;
    }
  }
</script>
