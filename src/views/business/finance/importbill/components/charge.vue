<template>
  <a-modal
    :open="true"
    title="转进口费用"
    ok-text="生成费用草稿"
    :ok-button-props="{ disabled: !ready || busy }"
    :confirm-loading="busy"
    :cancel-button-props="{ disabled: busy }"
    :mask-closable="false"
    :closable="!busy"
    :keyboard="!busy"
    :body-style="{ maxHeight: 'calc(100dvh - 168px)', overflow: 'auto' }"
    @ok="submit"
    @cancel="cancel"
  >
    <a-alert v-if="problem" type="warning" show-icon :message="problem" />
    <a-form v-else :model="draft" :disabled="!ready || busy" layout="vertical">
      <p>{{ bill.number }} · {{ count > 1 ? '按各批次装箱体积生成 ' + count + ' 张费用草稿' : '生成一张进口费用草稿' }}</p>
      <a-form-item label="进口费用项目" required>
        <CommonSelect
          v-model:value="draft.feeId"
          type="basicTrade"
          :params="{ tradeKind: '进口费用' }"
          placeholder="请选择进口费用项目"
          allow-clear
        />
      </a-form-item>
      <a-form-item :label="count > 1 ? '分摊前总额' : '费用金额'" required>
        <a-input-number
          v-model:value="draft.feeAmount"
          :min="0"
          :precision="2"
          :string-mode="true"
          :formatter="decimalInput"
          style="width: 100%"
        />
      </a-form-item>
      <InlineFields :disabled="busy || !ready" :unsaved="true" />
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { decimalInput } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { access, chargeIssue, type Bill, type Charge } from '/@/api/business/finance/importbill/importbill-model';

  const props = defineProps<{ bill: Bill; busy: boolean }>();
  const emit = defineEmits<{ submit: [body: Charge]; cancel: [] }>();
  const session = captureSession();
  const user = useUserStore();
  const target = useInlineFields('financeTradeFee');
  const draft = reactive<{ feeId?: string; feeAmount?: string }>({});
  const problem = ref('');
  const count = computed(() => props.bill.lines?.length || 0);
  const allowed = () => isCurrentSession(session) && access(user, props.bill).operations.includes('charge');
  const ready = computed(() => allowed() && target.ready.value && !target.problem.value && !problem.value);
  let active = true;
  onMounted(async () => {
    try {
      await target.load(undefined, undefined, false, undefined, true);
      if (!active || !allowed()) return;
      if (!target.ready.value || target.problem.value) problem.value = target.problem.value || '请重新读取进口费用页面设置';
    } catch {
      if (active && allowed()) problem.value = '进口费用页面设置加载失败，请重新打开';
    }
  });
  function submit() {
    if (!active || !ready.value || props.busy || !allowed() || !target.validate()) return;
    const issue = chargeIssue(props.bill, draft.feeId, draft.feeAmount);
    if (issue || !draft.feeId || !draft.feeAmount) {
      message.warning(issue || '请填写费用项目及金额');
      return;
    }
    const body: Charge = { id: props.bill.id, version: props.bill.version, feeId: draft.feeId, feeAmount: draft.feeAmount };
    emit('submit', target.attach(body));
  }
  function cancel() {
    if (props.busy) return;
    if (!draft.feeId && !draft.feeAmount && !target.dirty.value) return emit('cancel');
    Modal.confirm({
      title: '放弃本次费用录入？',
      okText: '放弃',
      cancelText: '继续填写',
      onOk: () => { if (active && !props.busy) emit('cancel'); },
    });
  }
  onBeforeUnmount(() => { active = false; target.discardLoad(); });
</script>
