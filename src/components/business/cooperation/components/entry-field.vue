<template>
  <span v-if="readonly || !visible" class="reading">{{ visible ? display : '—' }}</span>
  <ArchiveBrowseField v-else-if="field.endsWith('Id')" v-slot="{ browsing }" :key="generation"
    :request="request" :value="value" :context="row" :label="label" :disabled="!!missingContext || !visible"
    @choose="choose">
  <a-select
    :value="value"
    :options="choices"
    :aria-label="label"
    :placeholder="missingContext || (field === 'skuId' && row.id && !row.skuId ? '历史未分规格' : skuHint || '请选择' + label)"
    :disabled="browsing || !!missingContext"
    :loading="loading"
    :filter-option="field === 'skuId' ? matchingSku : false"
    :dropdown-style="{ maxWidth: 'min(560px, calc(100vw - 24px))' }"
    :virtual="false"
    :dropdown-match-select-width="false"
    allow-clear
    show-search
    @dropdown-visible-change="opened(!browsing && $event)"
    @search="!browsing && search($event)"
    @change="!browsing && pick($event)"
  >
    <template #option="item">
      <span class="sku-option">{{ item.label }}</span>
      <span v-if="field === 'stockId' && canView(kind, 'available') && item.available != null" class="batch-note">
        可用 {{ displayDecimal(item.available) }}
      </span>
      <template v-if="field === 'sourceId' && configs[kind].outside">
        <span class="batch-note">{{ sourceKindName(item.sourceKind) }}</span>
        <span v-if="item.warehouseName && canView(kind, 'warehouseId')" class="batch-note">{{ item.warehouseName }}</span>
      </template>
      <small v-if="optionNotes.get(item.value)" class="reference-note">{{ optionNotes.get(item.value) }}</small>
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
  <DecimalNumber v-else-if="numeric.has(field)" :value="value" :min="0" :controls="false" :aria-label="label" @update:value="set" />
  <a-input v-else :value="value" :aria-label="label" allow-clear @update:value="set" />
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';
  import ArchiveBrowseField from '/@/components/business/archive-browse-field.vue';
  import type { ArchiveOption } from '/@/components/business/archive-options';
  import { accepts, entryRequest } from '/@/components/business/cooperation/entry-options';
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
  import { referenceText, useCooperationFields } from '../references';

  // 此处候选依赖单据类型、来源、仓库、物料或款号，不可复用全局平铺候选。
  const props = defineProps<{ kind: Kind; row: Line; field: string; label: string; warehouse?: string; readonly?: boolean }>();
  const emit = defineEmits<{ change: [value?: string, option?: Option] }>();
  const user = useUserStore();
  const visible = computed(() => !props.field.endsWith('Id') || canView(props.kind, props.field));
  const generation = ref(0);
  const request = computed(() => props.readonly || !visible.value ? undefined :
    entryRequest(props.kind, props.field, props.row, props.warehouse));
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
  const showing = ref(false);
  const candidatesVisible = () => showing.value && !loading.value && visible.value && !props.readonly && !missingContext.value;
  const candidateFields = useCooperationFields<Option>({
    kind: props.kind, fields: [props.field], rows: () => items.value, view: 'list', option: true,
    visible: key => key === props.field && candidatesVisible(),
  });
  const candidateWarehouses = useCooperationFields<Option>({
    kind: props.kind, fields: props.field === 'sourceId' && configs[props.kind].outside ? ['warehouseId'] : [],
    rows: () => items.value.filter(row => !!row.warehouseName), view: 'list',
    visible: () => props.field === 'sourceId' && candidatesVisible() && canView(props.kind, 'sourceId'),
  });
  // 历史已选项只是回显，不当成当前候选。选中事件仍返回原始 option。
  const optionNotes = computed(() => {
    const columns = [...candidateFields.value, ...candidateWarehouses.value];
    return new Map(columns.length ? items.value.map(item => [item.value, referenceText(columns, item)] as const) : []);
  });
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
    if (props.readonly || !visible.value || missingContext.value) return;
    const option = items.value.find((o) => o.value === v);
    if (v != null && (!option || (request.value && !accepts(request.value, option)))) return;
    emit('change', text(v), option);
  }
  function choose(item: ArchiveOption) {
    const choice = item.cooperation;
    if (!request.value || !choice || missingContext.value || choice.value !== item.id || choice.label !== item.label ||
        !accepts(request.value, choice)) return;
    reset();
    emit('change', choice.value, choice);
  }
  function reset() {
    showing.value = false;
    ++epoch;
    clearTimeout(timer);
    loading.value = false;
    items.value = [];
  }
  function opened(open: boolean) {
    showing.value = open;
    if (open) void load();
    else {
      ++epoch;
      clearTimeout(timer);
      loading.value = false;
    }
  }
  function search(keyword: string) {
    if (props.readonly || !visible.value || missingContext.value) return;
    clearTimeout(timer);
    ++epoch;
    loading.value = true;
    if (props.field === 'skuId') {
      items.value = [];
    }
    timer = setTimeout(() => load(keyword), 240);
  }
  async function load(keyword = '') {
    if (props.readonly || !visible.value || missingContext.value) return;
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
      if (token !== epoch || !isCurrentSession(session) || !visible.value || props.readonly) return;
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
  watch(() => [props.row, props.kind, props.field, props.warehouse, props.row.materialId, props.row.styleId, props.row.productionId,
    props.row.sourceLineId, props.field === 'skuId' && props.row.color, props.field === 'skuId' && props.row.size,
    props.readonly, visible.value], reset, { flush: 'sync' });
  watch(() => [user.loginStamp, user.permissionVersion, user.permissionsReady], () => {
    ++generation.value;
    reset();
  }, { flush: 'sync' });
  onBeforeUnmount(reset);
  onDeactivated(reset);
  watch(skuHint, reset);
</script>
<style scoped>
  .sku-option {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .reference-note {
    display: block;
    color: var(--di-secondary);
    font-size: 12px;
    line-height: 1.5;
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
