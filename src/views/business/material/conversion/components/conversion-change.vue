<template>
  <a-modal v-if="pending" open title="确认替换换算资料" :width="560" :mask-closable="false" @cancel="cancel">
    <div class="change-grid" role="table" aria-label="换算资料变更对照">
      <div class="header" role="row">
        <span role="columnheader">字段</span>
        <span role="columnheader">当前值</span>
        <span role="columnheader">带入后</span>
      </div>
      <div v-for="row in pending.changes" :key="row.key" role="row">
        <span role="rowheader">{{ labels[row.key] }}</span>
        <span role="cell">{{ display(row.key, row.before) }}</span>
        <strong role="cell">{{ empty(row.after) ? '清空' : display(row.key, row.after) }}</strong>
      </div>
    </div>
    <template #footer>
      <div style="text-align: left">
        <a-space>
          <a-button @click="cancel">取消</a-button>
          <a-button type="primary" @click="confirm">确认替换</a-button>
        </a-space>
      </div>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import type { MaterialConversionInput } from '/@/api/business/material/conversion/conversion-model';
  import { MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { useDictStore } from '/@/store/modules/system/dict';

  const labels = {
    name: '换算名称',
    purchaseUnitId: '采购单位',
    processUnitId: '工艺单位',
    byWeight: '换算方式',
    purchaseQty: '采购数量',
    processQty: '工艺数量',
  };
  type Key = keyof typeof labels;
  type Relation = Pick<MaterialConversionInput, Key>;
  type Value = Relation[Key];
  const props = defineProps<{ current: Relation }>();
  const emit = defineEmits<{ apply: [value: Relation] }>();
  const dict = useDictStore();
  type Change = { key: Key; before: Value; after: Value };
  const pending = shallowRef<{ reviewed: Change[]; changes: Change[] }>();
  const empty = (value: Value) => value == null || value === '';
  const quantity = (key: Key) => key === 'purchaseQty' || key === 'processQty';

  function display(key: Key, value: Value) {
    if (empty(value)) return '未填写';
    if (key === 'byWeight') return value ? '按克重幅宽' : '固定换算';
    if (quantity(key)) return displayDecimal(value);
    if (key === 'name') return value;
    return dict.getDictData(MATERIAL_UNIT).find((unit) => unit.id === value)?.dataLabel || '失效单位';
  }

  // 只比较本次允许带入的字段。空值补齐无需再确认，已有数量不能因格式不同被误判为修改。
  function propose(patch: Relation) {
    const reviewed = (Object.keys(labels) as Key[])
      .filter((key) => Object.hasOwn(patch, key))
      .map((key) => ({ key, before: props.current[key], after: patch[key] }));
    const changes = reviewed.filter(
      ({ key, before, after }) => before !== after && !(empty(before) && empty(after)) && !(quantity(key) && compareNumber(before, after) === 0)
    );
    if (!changes.some((row) => !empty(row.before))) return apply(changes);
    pending.value = { reviewed, changes };
  }
  function apply(changes: Change[]) {
    emit('apply', Object.fromEntries(changes.map(({ key, after }) => [key, after])));
  }
  function cancel() {
    pending.value = undefined;
  }
  function confirm() {
    const next = pending.value;
    if (!next) return;
    cancel();
    if (next.reviewed.some(({ key, before }) => props.current[key] !== before)) {
      message.warning('换算资料已变化，请重新选择');
      return;
    }
    apply(next.changes);
  }
  watch(() => props.current, cancel);
  defineExpose({ propose });
</script>
<style scoped>
  .change-grid {
    border: 1px solid var(--ant-color-border-secondary, #e5e7eb);
    border-radius: 6px;
    overflow: hidden;
  }
  .change-grid > div {
    display: grid;
    grid-template-columns: minmax(5em, 22%) 1fr 1fr;
    gap: 12px;
    padding: 8px 12px;
    overflow-wrap: anywhere;
  }
  .change-grid > div + div {
    border-top: 1px solid var(--ant-color-border-secondary, #e5e7eb);
  }
  .header {
    background: var(--ant-color-fill-alter, rgba(0, 0, 0, 0.03));
  }
</style>
