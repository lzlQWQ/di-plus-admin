<template>
  <a-modal :open="true" :title="'批量调整' + kindNames[kind]" :width="680" :mask-closable="false" :keyboard="!saving" :closable="!saving" @cancel="cancel">
    <p v-if="rows.length">共选 {{ rows.length }} 条。逐行填写新单价，留空保留原价，零元有效。任一已选记录发生变化，整批取消。</p>
    <a-form layout="vertical" :model="draft" class="prices">
      <a-form-item v-for="row in rows" :key="row.id" :name="row.id">
        <template #label>
          <span>{{ label(row) }} 元 · {{ row.effectiveFrom || '不限' }} 至 {{ row.effectiveTo || '不限' }}</span>
        </template>
        <ReferenceLabel :detail="customerFields(row.customerId)" />
        <ReferenceLabel :detail="skuFields(row.skuId)" />
        <ReferenceLabel :detail="standardText(row)" />
        <DecimalNumber v-model:value="draft[row.id]" :disabled="saving || blocked" :controls="false" :placeholder="'原价 ' + displayDecimal(row.price)" style="width: 100%" />
      </a-form-item>
    </a-form>
    <a-alert v-if="blocked" type="warning" show-icon :message="saved && !rows.length ? '调价已保存，部分定价已不在当前页或无法核对。请关闭后刷新查看。' : '结果或记录状态已变化，请关闭并刷新核对后再操作'" />
    <template #footer>
      <a-space style="display: flex">
        <a-button :disabled="saving" @click="cancel">{{ saved && !dirty ? '关闭' : '取消' }}</a-button>
        <a-button type="primary" :disabled="blocked || (saved && !dirty)" :loading="saving" @click="save">确认调价</a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useStandardSources } from '/@/components/business/product/sku/standard-sources';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { computed, ref, shallowRef } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { customerPriceApi as api, type CustomerPrice, type PriceKind } from '/@/api/business/product/price/customer-price-api';
  import { periods } from '/@/api/business/product/sku-model';
  import { customerPriceAccess, priceIssue, kindNames } from '/@/components/business/product/sku/customer-price-access';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ rows: CustomerPrice[]; kind: PriceKind; reloadRows: () => Promise<CustomerPrice[]> }>();
  const rows = shallowRef(props.rows);
  const saved = ref(false);
  const emit = defineEmits<{ close: []; reloadList: [] }>();
  const draft = ref<Record<string, string | null>>({});
  const saving = ref(false);
  const blocked = ref(false);
  const session = captureSession();
  const { can, label, locked, write, view, target } = customerPriceAccess(props.kind, useUserStore());
  const dirty = computed(() => rows.value.some((row) => draft.value[row.id]?.trim() &&
    displayDecimal(draft.value[row.id]) !== displayDecimal(row.price)));
  function cancel() {
    if (saving.value) return;
    if (blocked.value) {
      emit('close');
      emit('reloadList');
    } else if (dirty.value) {
      Modal.confirm({ title: '放弃已填写的调价金额？', okText: '放弃', cancelText: '继续编辑', onOk: () => emit('close') });
    } else emit('close');
  }
  async function save() {
    if (saving.value || blocked.value || (saved.value && !dirty.value) || !isCurrentSession(session)) return;
    saving.value = true;
    try {
      if (!can('batchUpdate') || !write('price', false) || !periods.every(view) || rows.value.some((row) => locked(row))) {
        blocked.value = true;
        return;
      }
      const targets = [];
      let changed = false;
      for (const row of rows.value) {
        const price = draft.value[row.id]?.trim() || row.price;
        const issue = priceIssue({ price }, row, false);
        if (!price || issue) return message.warning(issue || '无法取得原单价，请刷新');
        if (displayDecimal(price) !== displayDecimal(row.price)) changed = true;
        targets.push({ id: row.id, version: row.version, price });
      }
      if (!changed) return message.warning('请至少修改一条价格');
      await api.batch(targets);
      if (!isCurrentSession(session)) return;
      saved.value = true;
      const fresh = await props.reloadRows().catch(() => []);
      if (!isCurrentSession(session)) return;
      const byId = new Map(fresh.map((row) => [row.id, row]));
      const next: CustomerPrice[] = [];
      for (const old of rows.value) {
        const row = byId.get(old.id);
        if (!row || row.skuId !== old.skuId || row[target] !== old[target] || !Number.isInteger(row.version) ||
          row.version < old.version || locked(row) || !write('price', false) || !periods.every(view) ||
          displayDecimal(row.price) !== displayDecimal(draft.value[old.id]?.trim() || old.price)) {
          blocked.value = true;
          draft.value = {};
          rows.value = [];
          return;
        }
        next.push(row);
      }
      rows.value = next;
      message.success('已保存选中记录的价格');
    } catch (error) {
      if (!isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      blocked.value = !code || [30004, 30038, 30002, 30005].includes(code);
    } finally {
      saving.value = false;
    }
  }

  const customerFields = useReferenceOptions({
    source: 'customer', label: '客户', rows: () => rows.value.map((row) => ({ value: row.customerId })),
    enabled: () => isCurrentSession(session) && !blocked.value && props.kind === 'customer' && view('customerId'),
  });
  const skuFields = useReferenceOptions({
    source: 'productPrice', label: '价格规格', rows: () => rows.value.map((row) => ({ value: row.skuId })),
    enabled: () => isCurrentSession(session) && !blocked.value && view('skuId') && view('itemCode'),
  });

  const { description: standardText } = useStandardSources<CustomerPrice>({
    rows: () => rows.value, read: view, ids: (row) => row,
    enabled: () => isCurrentSession(session) && !blocked.value && view('skuId') && view('itemCode'),
  });
</script>

<style scoped>
  .prices { max-height: min(50dvh, 440px); overflow: auto; padding: 0 10px 0 2px; }
  .prices :deep(.ant-form-item-label > label) { white-space: normal; height: auto; }
</style>
