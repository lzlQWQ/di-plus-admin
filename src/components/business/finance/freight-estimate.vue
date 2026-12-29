<template>
  <a-button v-if="allowed" :disabled="disabled || !supplierId || !currencyId" @click="open">匹配运费</a-button>
  <RecordPanel v-if="visible && allowed" :open="true" :dirty="false" :dialog-width="560" title="匹配供应商运费" @close="close">
    <a-form layout="vertical" :model="draft" @submit.prevent="estimate">
      <a-form-item label="运输方式" name="transportId">
        <CommonSelect v-model:value="draft.transportId" type="basicTransport" aria-label="运输方式" :disabled="pending" />
      </a-form-item>
      <a-form-item label="出发地" name="depart">
        <a-input v-model:value="draft.depart" :maxlength="100" aria-label="出发地" :disabled="pending" />
      </a-form-item>
      <a-form-item label="目的地" name="destination">
        <a-input v-model:value="draft.destination" :maxlength="100" aria-label="目的地" :disabled="pending" />
      </a-form-item>
      <a-form-item label="发运日期" name="date">
        <a-date-picker v-model:value="draft.date" value-format="YYYY-MM-DD" aria-label="发运日期" :disabled="pending" />
      </a-form-item>
      <a-space wrap>
        <a-form-item label="计费数量" name="qty">
          <a-input-number v-model:value="draft.qty" :precision="0" :min="1" :max="2147483647" aria-label="计费数量" :disabled="pending" />
        </a-form-item>
        <a-form-item label="计价单位" name="unit">
          <a-input v-model:value="draft.unit" :maxlength="20" aria-label="计价单位" :disabled="pending" placeholder="按运价档案填写" />
        </a-form-item>
      </a-space>
    </a-form>
    <p v-if="result">单价 {{ result.price }} × {{ draft.qty }} {{ draft.unit }}，运费 {{ result.amount }}</p>
    <p>请确认报价与单据币种{{ currencyName ? '（' + currencyName + '）' : '' }}一致。仅带入试算金额，保存前请补充科目。</p>
    <template #footer>
      <a-space wrap>
        <a-button @click="close">取消</a-button>
        <a-button :disabled="!ready" :loading="pending" @click="estimate">试算运费</a-button>
        <a-button type="primary" :disabled="!result || pending" @click="apply">带入运费</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import Decimal from 'decimal.js';
  import { message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { basicFreightApi } from '/@/api/business/basic/freight/freight-api';
  import type { BasicFreightMatch } from '/@/api/business/basic/freight/freight-model';
  import { numberIssue } from '/@/api/business/finance/finance-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';

  const props = defineProps<{ supplierId?: Id; currencyId?: Id; currencyName?: string; disabled: boolean }>();
  const emit = defineEmits<{ apply: [amount: string] }>();
  const user = useUserStore();
  const terms = [
    'supplierId',
    'transportId',
    'depart',
    'destination',
    'unit',
    'price',
    'minQty',
    'maxQty',
    'beginDate',
    'endDate',
    'approvedFlag',
    'disabledFlag',
  ];
  const allowed = computed(
    () =>
      ['basic:freight:query', 'basic:freight:match', 'basic:transport:query', 'partner:supplier:query'].every((key) => user.hasPermission(key)) &&
      terms.every((key) => user.canViewField('basicFreight', key)) &&
      user.canViewField('basicTransport', 'name') &&
      user.canViewField('partnerSupplier', 'name')
  );
  const visible = ref(false);
  const pending = ref(false);
  const result = ref<{ price: string; amount: string }>();
  const draft = ref<Partial<BasicFreightMatch>>({});
  const ready = computed(() => {
    const { transportId, depart, destination, qty, unit, date } = draft.value;
    return !!(transportId && depart?.trim() && destination?.trim() && qty && Number.isSafeInteger(qty) && qty > 0 && unit?.trim() && date);
  });
  let session: ReturnType<typeof captureSession>;
  let epoch = 0;
  const active = () => visible.value && allowed.value && !props.disabled && isCurrentSession(session);
  function close() {
    epoch++;
    visible.value = pending.value = false;
    draft.value = {};
    result.value = undefined;
  }
  watch([() => props.supplierId, () => props.currencyId, () => props.disabled, allowed, () => user.permissionVersion], close);
  onBeforeUnmount(close);
  watch(
    draft,
    () => {
      epoch++;
      pending.value = false;
      result.value = undefined;
    },
    { deep: true, flush: 'sync' }
  );
  function open() {
    if (props.disabled || !props.supplierId || !props.currencyId || !allowed.value) return;
    session = captureSession();
    visible.value = true;
  }
  async function estimate() {
    const { transportId, depart, destination, qty, date, unit } = draft.value;
    const supplierId = props.supplierId;
    if (!active() || !ready.value || pending.value || !supplierId || !transportId || !depart || !destination || !unit || !date || !qty) return;
    const ticket = ++epoch;
    pending.value = true;
    result.value = undefined;
    try {
      const { data } = await basicFreightApi.match({ supplierId, transportId, depart, destination, qty, date, unit });
      if (ticket !== epoch || !active()) return;
      if (!data?.price || data.supplierId !== supplierId || data.transportId !== transportId) return message.warning('请核对报价与供应商及运输方式');
      const amount = new Decimal(data.price).times(qty).toFixed(2, Decimal.ROUND_HALF_UP);
      if (numberIssue(amount, 'amount', false)) return message.warning('运费超出可录入的金额范围');
      result.value = { price: data.price, amount };
    } catch (error) {
      if (ticket === epoch && active()) errorReporter.captureError(error);
    } finally {
      if (ticket === epoch) pending.value = false;
    }
  }
  function apply() {
    if (!active() || !result.value || pending.value) return;
    emit('apply', result.value.amount);
    close();
  }
</script>
