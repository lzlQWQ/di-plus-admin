<template>
  <span v-if="readonly" class="reading" :title="field === 'salesLineId' ? display : undefined">{{
    field === 'salesLineId' ? salesReference(display) : field === 'releaseTrack' && value === 'true' ? '释放' : display
  }}</span>
  <a-checkbox v-else-if="field === 'releaseTrack'" :checked="value === 'true'" :aria-label="label" @change="set(value === 'true' ? undefined : 'true')">
    释放
  </a-checkbox>
  <ArchiveBrowseField
    v-else-if="field.endsWith('Id') || field === 'materialBarcode'"
    v-slot="{ browsing }"
    :request="request"
    :label="label"
    :value="value"
    :context="row"
    :disabled="!!missingContext"
    @choose="choose"
  >
    <a-select
      :value="value"
      :options="choices"
      :class="[$attrs.class, { 'sales-reference': field === 'salesLineId' }]"
      :option-label-prop="field === 'salesLineId' ? 'reference' : undefined"
      :title="field === 'salesLineId' && value ? display : undefined"
      :aria-label="label"
      :placeholder="missingContext || (field === 'skuId' && row.id && !row.skuId ? '历史未分规格' : skuHint || '请选择' + label)"
      :disabled="browsing || !!missingContext"
      :loading="loading"
      :filter-option="field === 'skuId' ? matchingSku : false"
      :dropdown-style="{ maxWidth: 'min(620px, calc(100vw - 24px))' }"
      :dropdown-match-select-width="false"
      :allow-clear="field !== 'materialBarcode'"
      show-search
      @dropdown-visible-change="opened(!browsing && $event)"
      @search="!browsing && search($event)"
      @change="!browsing && pick($event)"
    >
      <template #option="item">
        <div class="sku-option">
          {{ item.label }}
          <ReferenceValues v-for="choice in optionReferences(item)" :key="choice.source" v-bind="choice" enabled view="list" />
        </div>
      </template>
    </a-select>
  </ArchiveBrowseField>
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
    :placeholder="kind === 'frame' ? '扫码或粘贴唯一码' : '扫码或粘贴卷号'"
    allow-clear
    @update:value="set"
    @paste="paste"
  />
  <a-input v-else-if="field === 'frameCode'" :value="value" :aria-label="label" :maxlength="100" placeholder="扫码装框，留空只登记唯一码" allow-clear @update:value="set" />
  <a-input v-else :value="value" :aria-label="label" allow-clear @update:value="set" />
  <ReferenceValues v-if="selectedReference" v-bind="selectedReference" enabled />
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';
  import ArchiveBrowseField from '/@/components/business/archive-browse-field.vue';
  import type { ArchiveOption } from '/@/components/business/archive-options';
  import { allocationRequest, currentAllocation, usableAllocation, type AllocationRequest } from '/@/components/business/stock/allocation-options';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { stockChoice } from '../stock-references';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { skuAccess } from '/@/components/business/product/sku/access';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { stockApi, numeric, labelKey, type Kind, type Option, type Line } from '/@/api/business/stock/stock-api';
  import { salesReference, text } from '/@/components/business/stock/components/detail-lines';

  // 此处候选依赖单据类型、来源、仓库、物料或款号，不可复用全局平铺候选。
  const props = defineProps<{
    kind: Kind;
    row: Line;
    field: string;
    label: string;
    warehouse?: string;
    warehouseFilter?: boolean;
    allocationMode?: AllocationRequest['mode'];
    showReference?: boolean;
    customer?: string;
    readonly?: boolean;
  }>();
  const emit = defineEmits<{ change: [value?: string, option?: Option]; rolls: [content: string] }>();
  const value = computed(() => text(props.row[props.field]));
  const display = computed(() => (numeric.has(props.field) ? displayDecimal(value.value) : text(props.row[labelKey(props.field)]) || '—'));
  const allocation = computed(() => props.kind === 'allocate' && !!props.allocationMode &&
    !props.warehouseFilter && (props.field === 'customerId' || props.field === 'warehouseId'));
  const request = computed(() => allocation.value && !props.readonly && props.showReference
    ? allocationRequest(props.kind, props.field, props.allocationMode) : undefined);
  function unavailable() {
    return allocation.value && (!request.value || !currentAllocation(request.value));
  }
  const isBin = computed(() => ['binId', 'targetBinId'].includes(props.field));
  const missingContext = computed(() => {
    if (props.field === 'materialBarcode' && !props.row.materialId) return '请先选择面辅料';
    if (isBin.value && !props.warehouse) return '请先选择仓库';
    if (props.field === 'skuId' && !props.row.styleId) return '请先选择款号';
    if (props.field === 'salesLineId') {
      if (!props.customer) return '请先选择客户';
      if (!props.row.skuId) return '未分规格，无法关联订单';
    }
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
  const choices = computed(() => {
    const options = value.value && props.field.endsWith('Id') && !items.value.some((o) => o.value === value.value)
      ? [{ value: value.value, label: display.value }, ...items.value]
      : items.value;
    return props.field === 'salesLineId' ? options.map(item => ({ ...item, reference: salesReference(item.label) })) : options;
  });
  const expanded = ref(false);
  const selectedReference = computed(() => props.showReference
    ? stockChoice(props.kind, props.field, props.row) : undefined);
  function optionReferences(item: Option) {
    if (!expanded.value || props.readonly) return [];
    const reference = stockChoice(props.kind, props.field, props.row, item);
    return reference?.id ? [reference] : [];
  }
  const loading = ref(false);
  let epoch = 0;
  let timer: ReturnType<typeof setTimeout>;

  function set(v: unknown) {
    emit('change', text(v));
  }
  function paste(event: ClipboardEvent) {
    const content = event.clipboardData?.getData('text/plain');
    if ((props.kind === 'roll' || props.kind === 'frame') && content && /[\t\n\r]/.test(content)) {
      event.preventDefault();
      emit('rolls', content);
    }
  }
  function pick(v: unknown) {
    if (props.readonly || unavailable()) return;
    const option = items.value.find((item) => item.value === v);
    if (allocation.value && v != null && (!option || !usableAllocation(option))) return;
    emit('change', text(v), option);
  }
  function choose(item: ArchiveOption) {
    const option = { value: item.id, label: item.label };
    if (!request.value || unavailable() || !usableAllocation(option)) return;
    reset();
    // 仍交由表单统一处理换仓、来源锁及移除关联行确认。
    emit('change', option.value, option);
  }
  function reset() {
    expanded.value = false;
    ++epoch;
    clearTimeout(timer);
    loading.value = false;
    items.value = [];
  }
  function opened(open: boolean) {
    expanded.value = open;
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
    if (props.readonly || missingContext.value || unavailable()) return;
    const variant = ['color', 'size', 'skuId'].includes(props.field);
    const parent = props.field === 'salesLineId' ? props.customer : variant ? text(props.row.styleId) : undefined;
    if (variant && !parent) return;
    const session = captureSession(),
      token = ++epoch;

    loading.value = true;
    try {
      if (props.kind === 'safety' && props.field === 'materialBarcode') {
        const materialId = text(props.row.materialId);
        if (!materialId) return;
        const { materialItemApi, materialAccessoryApi } = await import('/@/api/business/material/item/item-api');
        if (token !== epoch || !isCurrentSession(session)) return;
        const api = props.row.materialType === 'accessory' ? materialAccessoryApi : materialItemApi;
        const { data } = await api.barcodes(materialId);
        if (token !== epoch || !isCurrentSession(session)) return;
        const term = keyword.trim().toLowerCase();
        items.value = (data || [])
          .filter((entry) => entry.materialId === materialId)
          .map((entry) => ({ ...entry, value: entry.barcode, label: [entry.barcode, entry.colorCode, entry.spec].filter(Boolean).join(' · ') }))
          .filter((entry) => entry.label.toLowerCase().includes(term));
        return;
      }
      // 列表包含只读仓库，单据录入只能选择有操作授权的仓库。
      const field = props.warehouseFilter && props.field === 'warehouseId' ? 'warehouseFilter' : props.field;
      const skuId = field === 'salesLineId' ? text(props.row.skuId) : undefined;
      const term = keyword || (field === 'skuId' && props.kind === 'selfin' ? text(props.row.color) || text(props.row.size) || '' : '');
      const { data } = await stockApi(props.kind).options(field, term, parent, isBin.value ? props.warehouse : undefined, undefined, skuId ? { skuId } : undefined);
      if (token !== epoch || !isCurrentSession(session) || unavailable()) return;
      items.value = data.filter((item) => {
        if (allocation.value) return usableAllocation(item);
        if (props.field === 'salesLineId') return item.skuId === props.row.skuId;
        if (props.field !== 'skuId' || props.kind === 'otherin') return true;
        return (!props.row.color || item.color === props.row.color) && (!props.row.size || item.size === props.row.size);
      });
    } catch {
      if (token === epoch) items.value = [];
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  watch(
    () => [props.row, props.kind, props.field, props.warehouse, props.warehouseFilter, props.customer, props.row.skuId, props.row.materialId, props.row.styleId, props.readonly],
    reset
  );
  watch(request, reset, { flush: 'sync' });
  onDeactivated(reset);
  onBeforeUnmount(reset);
  watch(skuHint, reset);
</script>
<style scoped>
  .sku-option {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .sales-reference.ant-select-single :deep(.ant-select-selector) {
    min-height: 32px;
    height: auto;
    align-items: center;
  }
  .sales-reference.ant-select-single :deep(.ant-select-selection-item) {
    padding-block: 4px;
    white-space: pre-line;
    overflow-wrap: anywhere;
    line-height: 1.5;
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
