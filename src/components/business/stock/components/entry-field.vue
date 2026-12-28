<template>
  <span v-if="readonly" class="reading">{{ display }}</span>
  <a-select
    v-else-if="field.endsWith('Id')"
    :value="value"
    :options="choices"
    :aria-label="label"
    :placeholder="missingBatchContext ? '请先选择仓库' : '请选择' + label"
    :disabled="missingBatchContext"
    :loading="loading"
    :filter-option="false"
    :dropdown-match-select-width="false"
    allow-clear
    show-search
    @dropdown-visible-change="opened"
    @search="search"
    @change="pick"
  />
  <a-auto-complete
    v-else-if="['color', 'size'].includes(field)"
    :value="value"
    :aria-label="label"
    :placeholder="row.styleId ? '选择或填写' : '手工填写'"
    :options="choices"
    :filter-option="false"
    allow-clear
    @focus="opened(true)"
    @blur="opened(false)"
    @search="search"
    @update:value="set"
  />
  <a-date-picker v-else-if="field === 'date' || field.endsWith('Date')" :value="value" value-format="YYYY-MM-DD" :aria-label="label" @change="set" />
  <DecimalNumber
    v-else-if="numeric.has(field)"
    :value="value"
    :min="kind === 'adjust' && field === 'quantity' ? undefined : 0"
    :controls="false"
    :aria-label="label"
    @update:value="set"
  />
  <a-input
    v-else-if="field === 'barcode'"
    :value="value"
    :aria-label="label"
    placeholder="扫码或粘贴卷号"
    allow-clear
    @update:value="set"
    @paste="paste"
  />
  <a-input v-else :value="value" :aria-label="label" allow-clear @update:value="set" />
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { stockApi, numeric, labelKey, type Kind, type Option, type Line } from '/@/api/business/stock/stock-api';
  import { text } from '/@/components/business/stock/components/detail-lines';

  // 此处候选依赖单据类型、来源、仓库、物料或款号，不可复用全局平铺候选。
  const props = defineProps<{
    kind: Kind;
    row: Line;
    field: string;
    label: string;
    warehouse?: string;
    warehouseFilter?: boolean;
    readonly?: boolean;
  }>();
  const emit = defineEmits<{ change: [value?: string, option?: Option]; rolls: [content: string] }>();
  const value = computed(() => text(props.row[props.field]));
  const display = computed(() => (numeric.has(props.field) ? displayDecimal(value.value) : text(props.row[labelKey(props.field)]) || '—'));
  const isBin = computed(() => ['binId', 'targetBinId'].includes(props.field));
  const missingBatchContext = computed(() => isBin.value && !props.warehouse);
  const items = ref<Option[]>([]);
  const choices = computed(() =>
    value.value && props.field.endsWith('Id') && !items.value.some((o) => o.value === value.value)
      ? [{ value: value.value, label: display.value }, ...items.value]
      : items.value
  );
  const loading = ref(false);
  let epoch = 0;
  let timer: ReturnType<typeof setTimeout>;

  function set(v: unknown) {
    emit('change', text(v));
  }
  function paste(event: ClipboardEvent) {
    const content = event.clipboardData?.getData('text/plain');
    if (content && /[\t\n\r]/.test(content)) {
      event.preventDefault();
      emit('rolls', content);
    }
  }
  function pick(v: unknown) {
    emit(
      'change',
      text(v),
      items.value.find((o) => o.value === v)
    );
  }
  function reset() {
    ++epoch;
    clearTimeout(timer);
    loading.value = false;
    items.value = [];
  }
  function opened(open: boolean) {
    if (open) void load();
    else {
      ++epoch;
      clearTimeout(timer);
      loading.value = false;
    }
  }
  function search(keyword: string) {
    clearTimeout(timer);
    ++epoch;
    timer = setTimeout(() => load(keyword), 240);
  }
  async function load(keyword = '') {
    if (props.readonly || missingBatchContext.value) return;
    const variant = ['color', 'size'].includes(props.field);
    const parent = variant ? text(props.row.styleId) : undefined;
    if (variant && !parent) return;
    const session = captureSession(),
      token = ++epoch;

    loading.value = true;
    try {
      // 列表包含只读仓库，单据录入只能选择有操作授权的仓库。
      const field = props.warehouseFilter && props.field === 'warehouseId' ? 'warehouseFilter' : props.field;
      const { data } = await stockApi(props.kind).options(field, keyword, parent, isBin.value ? props.warehouse : undefined);
      if (token === epoch && isCurrentSession(session)) items.value = data;
    } catch {
      if (token === epoch) items.value = [];
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  watch(
    () => [props.row, props.kind, props.field, props.warehouse, props.warehouseFilter, props.row.materialId, props.row.styleId, props.readonly],
    reset
  );
  onBeforeUnmount(reset);
</script>
<style scoped>
  .reading {
    display: block;
    min-height: 32px;
    padding-block: 5px;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .ant-select,
  .ant-picker,
  .ant-input-number,
  .ant-input-affix-wrapper {
    width: 100%;
    min-width: 0;
  }
</style>
