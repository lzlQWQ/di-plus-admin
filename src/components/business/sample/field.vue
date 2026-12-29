<template>
  <span v-if="readonly" class="value">{{ shown }}</span>
  <CommonSelect
    v-else-if="repairParams"
    :key="parent"
    type="sampleRepair"
    :value="value"
    :aria-label="label"
    :historical-labels="value && shown !== '—' ? { [value]: shown } : undefined"
    :params="repairParams"
    :placeholder="parent ? '选择或搜索' : field === 'repairReviewId' ? '先选样品订单' : '先选返修评审'"
    :disabled="!parent"
    remote-search
    @option-change="(id?: string, text?: string) => emit('change', id, text)"
  />
  <a-select
    v-else-if="isOption(field)"
    :value="value"
    allow-clear
    show-search
    :filter-option="false"
    :placeholder="needsParent && !parent ? '请先选择来源' : placeholder || '选择或搜索'"
    :disabled="needsParent && !parent"
    :loading="loading"
    :options="choices"
    :aria-label="label"
    :dropdown-match-select-width="false"
    @search="search"
    @dropdown-visible-change="(visible: boolean) => visible && load()"
    @change="pick"
  />
  <a-select
    v-else-if="field === 'result'"
    :value="value"
    :options="['通过', '返修', '不通过'].map((value) => ({ value }))"
    :aria-label="label"
    @change="set"
  />
  <a-date-picker v-else-if="field === 'date' || field.endsWith('Date')" :value="value" value-format="YYYY-MM-DD" :aria-label="label" @change="set" />
  <a-input v-else :value="value" :aria-label="label" :inputmode="numeric.has(field) ? 'decimal' : 'text'" allow-clear @update:value="set" />
</template>
<script setup lang="ts">
  import { computed, ref, watch, onBeforeUnmount } from 'vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import type { CommonSelectParams } from '/@/components/system/common-select/loaders';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { sampleApi, isOption, labelKey, numeric, type Line, type Kind } from '/@/api/business/sample/sample-api';
  const props = defineProps<{ kind: Kind; field: string; row: Line; label: string; placeholder?: string; parent?: string; readonly?: boolean }>();
  const emit = defineEmits<{ change: [value?: string, label?: string] }>();
  const value = computed(() => (props.row[props.field] == null ? undefined : String(props.row[props.field])));
  const shown = computed(() => (numeric.has(props.field) ? displayDecimal(value.value) : String(props.row[labelKey(props.field)] ?? '—')));
  const needsParent = computed(() => ['color', 'size'].includes(props.field));
  const repairParams = computed<CommonSelectParams | undefined>(() =>
    props.field === 'repairReviewId' || props.field === 'repairLineId' ? { repairField: props.field, repairParent: props.parent } : undefined
  );
  const items = ref<{ label: string; value: string }[]>([]),
    loading = ref(false);
  const choices = computed(() =>
    value.value && !items.value.some((c) => c.value === value.value) ? [{ value: value.value, label: shown.value }, ...items.value] : items.value
  );
  let epoch = 0,
    timer: ReturnType<typeof setTimeout>;
  function reset() {
    ++epoch;
    clearTimeout(timer);
    items.value = [];
    loading.value = false;
  }
  watch(() => [props.parent, props.readonly], reset);
  onBeforeUnmount(reset);
  function set(v: unknown) {
    emit('change', v == null ? undefined : String(v));
  }
  function pick(v: unknown) {
    emit('change', v == null ? undefined : String(v), items.value.find((c) => c.value === v)?.label);
  }
  function search(keyword: string) {
    clearTimeout(timer);
    ++epoch;
    timer = setTimeout(() => load(keyword), 240);
  }
  async function load(keyword = '') {
    const session = captureSession(),
      token = ++epoch;
    loading.value = true;
    try {
      const res = await sampleApi(props.kind).options(props.field, keyword, needsParent.value ? props.parent : undefined);
      if (token === epoch && isCurrentSession(session)) items.value = res.data.map((o) => ({ label: o.label, value: String(o.id) }));
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
</script>
<style scoped>
  .value {
    display: block;
    overflow-wrap: anywhere;
    padding: 5px 0;
  }
  .ant-select,
  .ant-picker,
  .ant-input-affix-wrapper {
    width: 100%;
    min-width: 0;
  }
</style>
