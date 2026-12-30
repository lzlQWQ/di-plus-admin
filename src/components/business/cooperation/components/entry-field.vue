<template>
  <span v-if="readonly" class="reading">{{ display }}</span>
  <a-select
    v-else-if="field.endsWith('Id')"
    :value="value"
    :options="choices"
    :aria-label="label"
    :placeholder="missingContext || (field === 'skuId' && row.id && !row.skuId ? '历史未分规格' : skuHint || '请选择' + label)"
    :disabled="!!missingContext"
    :loading="loading"
    :filter-option="field === 'skuId' ? matchingSku : false"
    :dropdown-style="field === 'skuId' ? { maxWidth: 'min(560px, calc(100vw - 24px))' } : undefined"
    :dropdown-match-select-width="false"
    allow-clear
    show-search
    @dropdown-visible-change="opened"
    @search="search"
    @change="pick"
  >
    <template v-if="field === 'skuId'" #option="item">
      <span class="sku-option">{{ item.label }}</span>
    </template>
    <template v-else-if="field === 'stockId'" #option="batch">
      <span>{{ batch.label }}</span>
      <span v-if="canView(kind, 'available') && batch.available != null" class="batch-note">可用 {{ displayDecimal(batch.available) }}</span>
    </template>
    <template v-else-if="field === 'sourceId' && configs[kind].outside" #option="pick">
      <span>{{ pick.label }}</span>
      <span class="batch-note">{{ sourceKindName(pick.sourceKind) }}</span>
      <span v-if="pick.warehouseName && canView(kind, 'warehouseId')" class="batch-note">{{ pick.warehouseName }}</span>
    </template>
  </a-select>
  <a-auto-complete
    v-else-if="['color', 'size'].includes(field)"
    :value="value"
    :aria-label="label"
    :options="choices"
    :filter-option="false"
    @focus="opened(true)"
    @blur="opened(false)"
    @search="search"
    @update:value="set"
  >
    <a-input allow-clear :placeholder="row.styleId ? '选择或填写' : '手工填写'" />
  </a-auto-complete>
  <a-date-picker v-else-if="field === 'date' || field.endsWith('Date')" :value="value" value-format="YYYY-MM-DD" :aria-label="label" @change="set" />
  <DecimalNumber v-else-if="numeric.has(field)" :value="value" :min="0" :controls="false" :aria-label="label" @update:value="set" />
  <a-input v-else :value="value" :aria-label="label" allow-clear @update:value="set" />
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { skuAccess } from '/@/components/business/product/sku/access';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import {
    cooperationApi,
    canView,
    configs,
    numeric,
    labelKey,
    pickSources,
    type Kind,
    type Option,
    type Line,
  } from '/@/api/business/cooperation/cooperation-api';
  import { text } from '/@/components/business/cooperation/components/detail-lines';

  // 此处候选依赖单据类型、来源、仓库、物料或款号，不可复用全局平铺候选。
  const props = defineProps<{ kind: Kind; row: Line; field: string; label: string; warehouse?: string; readonly?: boolean }>();
  const emit = defineEmits<{ change: [value?: string, option?: Option] }>();
  const value = computed(() => text(props.row[props.field]));
  const display = computed(() => (numeric.has(props.field) ? displayDecimal(value.value) : text(props.row[labelKey(props.field)]) || '—'));
  const missingContext = computed(() => {
    if (props.field === 'mpsId' && !props.row.productionId) return '请先选择生产订单';
    if (props.field === 'skuId' && !props.row.styleId) return '请先选择来源明细';
    if (props.field === 'stockId' && (!props.warehouse || !props.row.materialId)) return '请先选择仓库及物料';
    if (props.field === 'binId' && !props.warehouse) return '请先选择仓库';
    return '';
  });
  const items = ref<Option[]>([]);
  const skuHint = computed(() => {
    if (props.field !== 'skuId') return '';
    const access = skuAccess('productBarcode', useUserStore());
    return [access.view('barcode') && '条码', access.view('externalBarcode') && '外部码', '颜色尺码'].filter(Boolean).join(' / ');
  });
  // 已选值只用于回显。新关键词下不能把未匹配的历史选项带回候选。
  function matchingSku(keyword: string, option?: { value?: unknown }) {
    return !keyword || option?.value !== value.value || items.value.some((item) => item.value === value.value);
  }
  const choices = computed(() =>
    value.value && props.field.endsWith('Id') && !items.value.some((o) => o.value === value.value)
      ? [{ value: value.value, label: display.value }, ...items.value]
      : items.value
  );
  const loading = ref(false);
  let epoch = 0;
  let timer: ReturnType<typeof setTimeout>;

  function sourceKindName(kind: unknown) {
    const pick = pickSources.find((item) => item === kind);
    return pick ? configs[pick].title : '';
  }

  function set(v: unknown) {
    emit('change', text(v));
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
    if (props.field === 'skuId') {
      items.value = [];
      loading.value = true;
    }
    timer = setTimeout(() => load(keyword), 240);
  }
  async function load(keyword = '') {
    if (props.readonly || missingContext.value) return;
    const variant = ['color', 'size', 'skuId'].includes(props.field);
    const raw = props.field === 'stockId' && ['fabricissue', 'accessoryissue'].includes(props.kind);
    const parent = raw ? text(props.row.sourceLineId) : variant ? text(props.row.styleId) : props.field === 'mpsId' ? text(props.row.productionId) : undefined;
    if (variant && !parent) return;
    const session = captureSession(),
      token = ++epoch;
    const batch = props.field === 'stockId';
    loading.value = true;
    try {
      const { data } = await cooperationApi(props.kind).options(
        props.field,
        keyword || (props.field === 'skuId' ? text(props.row.color) || text(props.row.size) || '' : ''),
        parent,
        batch || props.field === 'binId' ? props.warehouse : undefined,
        batch ? text(props.row.materialId) : undefined
      );
      if (token !== epoch || !isCurrentSession(session)) return;
      items.value = data.filter((item) => {
        if (props.field !== 'skuId') return true;
        return (!props.row.color || item.color === props.row.color) && (!props.row.size || item.size === props.row.size);
      });
    } catch {
      if (token === epoch) items.value = [];
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  watch(() => [props.row, props.kind, props.field, props.warehouse, props.row.materialId, props.row.styleId, props.row.productionId, props.readonly], reset);
  onBeforeUnmount(reset);
  watch(skuHint, reset);
</script>
<style scoped>
  .sku-option {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .batch-note {
    color: var(--di-secondary);
    margin-left: 12px;
    font-size: 13px;
  }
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
