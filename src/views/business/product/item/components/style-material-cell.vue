<template>
  <span v-if="!applicable" class="muted">—</span>
  <button
    v-else-if="compact && !editing"
    type="button"
    class="cell-preview"
    :class="{ numeric: numberField, muted: !text }"
    :title="text || hint"
    :aria-label="label + (text ? '，' + text : '')"
    :disabled="disabled"
    @click="start"
    @keydown.enter.prevent="start"
    @keydown.f2.prevent="start"
    @keydown="typeNumber"
  >{{ text || hint }}</button>
  <div v-else ref="editor" class="cell-input" @focusout="finish" @keydown.esc.stop="close">
    <DecimalNumber
      v-if="field === 'quantity' || field === 'lossRate'"
      :value="row[field]"
      :aria-label="label"
      :disabled="disabled"
      :precision="8"
      :min="0"
      :controls="false"
      @update:value="numberChanged"
    />
    <ArchiveText
      v-else-if="field === 'usageName'"
      kind="part"
      :context="row"
      :disabled="disabled"
      :value="row.usageName"
      @update:value="write"
      :aria-label="label"
      :maxlength="120"
      placeholder="使用部位"
    />
    <a-input v-else-if="field === 'remark'" :value="row.remark" :aria-label="label" :disabled="disabled" :maxlength="300" @update:value="write" />
    <a-select
      v-else
      :value="row[field]"
      :aria-label="label"
      :options="options"
      :disabled="disabled"
      :placeholder="hint"
      :default-open="editing"
      :dropdown-style="hasReferences ? referenceWidth : undefined"
      show-search
      allow-clear
      option-filter-prop="label"
      @change="selectChanged"
    >
      <template v-if="hasReferences" #option="entry">
        <span class="reference-option" :title="entry.reference ? entry.label + '\u3000' + entry.reference : entry.label">
          <span class="option-label">{{ entry.label }}</span>
          <span v-if="entry.reference" class="option-fields">{{ entry.reference }}</span>
        </span>
      </template>
    </a-select>
  </div>
</template>
<script setup lang="ts">
  import { computed, nextTick, ref } from 'vue';
  import ArchiveText from '/@/components/business/archive-text.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { displayDecimal } from '/@/lib/decimal';
  import type { StyleMaterial } from '/@/api/business/product/item/item-model';

  type Field = 'quantity' | 'lossRate' | 'usageName' | 'remark' | 'styleColor' | 'styleSize' | 'specName' | 'colorNumber' | 'alternateColor';
  type Option = { label: string; value: string; reference?: string };
  const props = defineProps<{
    row: StyleMaterial;
    field: Field;
    label: string;
    colors: Option[];
    sizes: Option[];
    readable: boolean;
    disabled: boolean;
    compact: boolean;
  }>();
  const emit = defineEmits<{ write: [field: Field, value?: string] }>();
  const editing = ref(false);
  const editor = ref<HTMLElement>();
  const numberField = computed(() => props.field === 'quantity' || props.field === 'lossRate');
  const hint = computed(() => {
    switch (props.field) {
      case 'styleColor': return '所有款色';
      case 'styleSize': return '所有款码';
      case 'alternateColor': return props.row.colorNumber ? '未指定' : '先选色号';
      case 'colorNumber':
      case 'specName': return '未指定';
      case 'usageName': return '使用部位';
      default: return '';
    }
  });
  const applicable = computed(() => {
    if (props.field === 'specName') return props.readable && !!(props.row.specName || props.row.snapshot?.specs?.length);
    if (props.field === 'colorNumber' || props.field === 'alternateColor') return props.readable && !!(props.row[props.field] || props.row.snapshot?.colors?.length);
    return true;
  });
  const options = computed((): Option[] => {
    const { field, row } = props;
    if (field === 'styleColor') return props.colors;
    if (field === 'styleSize') return props.sizes;
    if (!props.readable) return [];
    if (field === 'specName') return row.snapshot?.specs?.flatMap((s) =>
      s.name?.trim() ? [{ value: s.name, label: [s.code, s.name].filter(Boolean).join(' · ') }] : []) ?? [];
    return (row.snapshot?.colors ?? []).filter((value) => field !== 'alternateColor' || value !== row.colorNumber).map((value) => ({ value, label: value }));
  });
  const referenceWidth = { minWidth: 'min(440px, calc(100vw - 24px))', maxWidth: 'calc(100vw - 24px)' };
  const hasReferences = computed(() => options.value.some((option) => !!option.reference));
  const text = computed(() => {
    const value = props.row[props.field];
    if (!value) return '';
    if (numberField.value) return displayDecimal(value);
    if (props.field === 'usageName' || props.field === 'remark') return value;
    return options.value.find((option) => option.value === value)?.label || value;
  });
  function write(value?: string | null) {
    if (!props.disabled && applicable.value) emit('write', props.field, value ?? undefined);
  }
  function numberChanged(value: string | null) {
    if (numberField.value) write(value);
  }
  function selectChanged(value?: string) {
    if (props.disabled || !applicable.value) return;
    write(value);
  }
  // 大清单只在单元格进入编辑时挂载复杂控件，避免 200 行一次生成上千个下拉与弹窗。
  async function start() {
    if (!props.compact || props.disabled) return;
    editing.value = true;
    await nextTick();
    const input = editor.value?.querySelector('input');
    input?.focus({ preventScroll: true });
    if (numberField.value) input?.select();
  }
  function typeNumber(event: KeyboardEvent) {
    if (props.disabled || !numberField.value || event.altKey || event.ctrlKey || event.metaKey || !/^[0-9]$/.test(event.key)) return;
    event.preventDefault();
    numberChanged(event.key);
    void start().then(() => {
      const input = editor.value?.querySelector('input');
      if (input) input.setSelectionRange(input.value.length, input.value.length);
    });
  }
  function finish(event: FocusEvent) {
    if (!editing.value || editor.value?.contains(event.relatedTarget as Node)) return;
    // 档案选择器内的弹窗挂载在页面根节点，不能随输入框失焦而销毁。
    if (props.field !== 'usageName') editing.value = false;
  }
  function close() {
    if (props.field !== 'usageName') editing.value = false;
  }
</script>
<style scoped>
  .cell-input,
  .cell-input > :deep(.ant-select),
  .cell-input > :deep(.ant-input-number),
  .cell-preview { width: 100%; min-width: 0; }
  .cell-input :deep(.ant-input-number-input), .numeric { text-align: right; font-variant-numeric: tabular-nums; }
  .reference-option { display: flex; align-items: baseline; gap: 12px; min-width: 0; }
  .option-label, .option-fields { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .option-label { flex: 0 1 auto; min-width: 34%; }
  .option-fields { flex: 1 1 52%; font-size: 0.93em; opacity: 0.82; }
  .cell-preview {
    display: block;
    min-height: 32px;
    overflow: hidden;
    padding: 4px 8px;
    border: 1px solid var(--ant-color-border, var(--di-border));
    border-radius: var(--ant-border-radius, 4px);
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    background: var(--ant-color-bg-container, transparent);
    color: inherit;
    cursor: text;
  }
  .cell-preview.numeric { text-align: right; }
  .cell-preview:enabled:is(:hover, :focus-visible) { border-color: var(--di-link); }
  .cell-preview:focus-visible { outline: 2px solid var(--di-link); }
  .muted, .cell-preview:disabled { color: var(--di-secondary); }
  .cell-preview:disabled { cursor: not-allowed; background: var(--ant-color-fill-quaternary, transparent); }
</style>
