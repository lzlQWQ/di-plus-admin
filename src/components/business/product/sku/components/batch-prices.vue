<template>
  <a-modal :open="true" title="批量调价" :width="560" :mask-closable="false" :keyboard="!saving" :closable="!saving" @cancel="cancel">
    <p v-if="rows.length">已选 {{ rows.length }} 个规格。填写的单价统一替换，留空保留原价，零元有效。原生效期和已开订单保持不变。</p>
    <div class="targets">
      <a-tag v-for="row in rows" :key="row.id">{{ label(row) }}<ReferenceLabel :detail="itemFields(row.itemId)" /><ReferenceLabel :detail="standardText(row)" /></a-tag>
    </div>
    <a-form v-if="rows.length" layout="vertical" :model="draft">
      <a-form-item v-for="field in available" :key="field" :label="labels[field]" :name="field">
        <DecimalNumber v-model:value="draft[field]" :disabled="saving || blocked" :controls="false" placeholder="保留原价" style="width: 100%" />
      </a-form-item>
    </a-form>
    <a-alert v-if="blocked" type="warning" show-icon :message="saved && !rows.length ? '调价已保存，部分规格已不在当前页或无法核对。请关闭后刷新查看。' : '结果或记录状态已变化，请关闭并刷新核对后再操作'" />
    <template #footer>
      <a-space style="display: flex">
        <a-button :disabled="saving" @click="cancel">{{ saved && !dirty ? '关闭' : '取消' }}</a-button>
        <a-button type="primary" :disabled="blocked || !available.length || (saved && !dirty)" :loading="saving" @click="save">确认调价</a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useStandardSources } from '/@/components/business/product/sku/standard-sources';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { computed, ref, shallowRef } from 'vue';
  import { displayDecimal } from '/@/lib/decimal';
  import { message, Modal } from 'ant-design-vue';
  import { productPriceApi } from '/@/api/business/product/price/price-api';
  import { amounts, labels, type SkuInput, type SkuRecord } from '/@/api/business/product/sku-model';
  import { invalidPrice, skuAccess } from '/@/components/business/product/sku/access';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ rows: SkuRecord[]; reloadRows: () => Promise<SkuRecord[]> }>();
  const rows = shallowRef(props.rows);
  const saved = ref(false);
  const emit = defineEmits<{ close: []; reloadList: [] }>();
  const draft = ref<SkuInput>({});
  const saving = ref(false);
  const blocked = ref(false);
  const session = captureSession();
  const { can, label, locked, write, view } = skuAccess('productPrice', useUserStore());
  const available = computed(() => amounts.filter((key) => write(key, false)));
  const dirty = computed(() => available.value.some((key) => draft.value[key]?.trim() &&
    rows.value.some((row) => displayDecimal(row[key]) !== displayDecimal(draft.value[key]))));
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
      const itemId = rows.value[0]?.itemId;
      if (!itemId || !can('query') || !can('batchUpdate') || rows.value.some((row) => row.itemId !== itemId || locked(row))) {
        blocked.value = true;
        return;
      }
      const patch: SkuInput = {};
      for (const key of amounts) {
        const value = draft.value[key]?.trim();
        if (!value) continue;
        if (!write(key, false)) {
          blocked.value = true;
          return;
        }
        patch[key] = value;
      }
      const issue = invalidPrice(patch, (key) => write(key, false), true);
      if (issue) return message.warning(issue);
      const targets = rows.value.map(({ id, version }) => ({ itemId, id, version }));
      await productPriceApi.batch({ itemId, targets, ...patch });
      if (!isCurrentSession(session)) return;
      saved.value = true;
      // 父级按原筛选一次读取整页，避免逐条请求。按主键恢复旧顺序，不借用翻页后的同位置行。
      const fresh = await props.reloadRows().catch(() => []);
      if (!isCurrentSession(session)) return;
      const byId = new Map(fresh.map((row) => [row.id, row]));
      const next: SkuRecord[] = [];
      for (const old of rows.value) {
        const row = byId.get(old.id);
        if (!row || row.itemId !== itemId || !Number.isInteger(row.version) || row.version < old.version || locked(row) ||
          amounts.some((key) => patch[key] != null && (!write(key, false) || displayDecimal(row[key]) !== displayDecimal(patch[key])))) {
          blocked.value = true;
          draft.value = {};
          rows.value = [];
          return;
        }
        next.push(row);
      }
      rows.value = next;
      message.success('已保存选中规格的价格');
    } catch (error) {
      if (!isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      blocked.value = !code || [30004, 30038, 30002, 30005].includes(code);
    } finally {
      saving.value = false;
    }
  }

  const itemFields = useReferenceOptions({
    source: 'productItem', label: '款号', rows: () => rows.value.map((row) => ({ value: row.itemId })),
    enabled: () => isCurrentSession(session) && !blocked.value && view('itemId'),
  });

  const { description: standardText } = useStandardSources<SkuRecord>({
    rows: () => rows.value, read: view, ids: (row) => row,
    enabled: () => isCurrentSession(session) && !blocked.value && view('itemId'),
  });
</script>

<style scoped>
  .targets {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    max-height: min(24dvh, 180px);
    overflow: auto;
    margin-bottom: 16px;
  }
  .targets .ant-tag {
    min-width: 0;
    margin-inline-end: 0;
    white-space: normal;
    overflow-wrap: anywhere;
  }
</style>
