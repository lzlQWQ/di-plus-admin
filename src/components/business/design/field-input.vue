<template>
  <a-select
    v-if="item.field.dictionary || personField(item.field)"
    :class="{ 'field-readonly': readonlyField }"
    :key="unavailable ? 'missing' : 'current'"
    :value="unavailable ? (multi ? [] : undefined) : (multi ? value : value?.[0])"
    :mode="multi ? 'multiple' : undefined"
    :options="options"
    show-search
    option-filter-prop="label"
    :placeholder="unavailable && !disabled ? '人员范围已变化，请重新选择' : emptyHint ?? (filter ? '全部' : '请选择或搜索')"
    allow-clear
    :disabled="disabled"
    :max-tag-count="filter ? 1 : 2"
    :max-tag-text-length="10"
    @change="change"
  />
  <a-date-picker
    v-else-if="item.field.kind === 'DATE'"
    :class="{ 'field-readonly': readonlyField }"
    :value="value?.[0]"
    value-format="YYYY-MM-DD"
    :placeholder="emptyHint"
    :disabled="disabled"
    allow-clear
    @change="change"
  />
  <a-input-number
    v-else-if="item.field.kind === 'NUMBER'"
    :class="{ 'field-readonly': readonlyField }"
    string-mode
    :value="value?.[0]"
    :disabled="disabled"
    :placeholder="emptyHint ?? '请输入数值'"
    @change="change"
  />
  <a-input
    v-else
    :class="{ 'field-readonly': readonlyField }"
    :value="value?.[0]"
    :maxlength="500"
    :disabled="disabled"
    allow-clear
    :placeholder="emptyHint ?? (filter ? '包含文字' : '请输入')"
    @update:value="change"
  />
</template>
<script setup lang="ts">
  import { Input as AInput, InputNumber as AInputNumber, DatePicker as ADatePicker, Select as ASelect } from 'ant-design-vue';
  import { computed } from 'vue';
  import { canFilterSelf, personField, personValuesVisible, type Visible } from './page-design';
  const props = defineProps<{ item: Visible; value?: string[]; disabled?: boolean; filter?: boolean }>();
  const emit = defineEmits<{ 'update:value': [value: string[]] }>();
  // 来源投影、审核锁和权限只读都沿用控件的禁用条件。筛选框保留当前筛选语义。
  const readonlyField = computed(() => props.disabled && !props.filter);
  const emptyHint = computed(() => readonlyField.value ? '—' : undefined);
  const multi = computed(() => props.filter || ['MULTI','USERS'].includes(props.item.field.kind));
  const unavailable = computed(() => !personValuesVisible(props.item, props.value, props.filter));
  const options = computed(() => {
    if (personField(props.item.field)) {
      const people = props.item.options.filter(o => !!o.label?.trim()).map(o => ({ value: o.id, label: o.label }));
      if (props.filter && canFilterSelf(props.item)) people.unshift({ value: '@me', label: '本人' });
      return people;
    }
    const options = props.item.options.map((o) => ({ value: o.id, label: o.label === o.code ? o.label : o.label + ' · ' + o.code }));
    const stale = (props.value ?? []).filter((v) => !options.some((o) => o.value === v));
    return [...options, ...stale.map((value) => ({ value, label: '已失效', disabled: true }))];
  });
  function change(value?: unknown) {
    emit('update:value', Array.isArray(value) ? value.map(String) : value === undefined || value === null || value === '' ? [] : [String(value)]);
  }
</script>
<style scoped>
  /* 已保存内容需要可读。保留输入控件的禁用底色、边框和光标。 */
  .field-readonly.ant-input-disabled,
  .field-readonly :deep(input:disabled),
  .field-readonly :deep(.ant-select-selection-item) {
    color: var(--di-secondary);
    -webkit-text-fill-color: currentColor;
  }
</style>
