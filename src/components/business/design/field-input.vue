<template>
  <a-select
    v-if="item.field.dictionary || personField(item.field)"
    :value="multi ? value : value?.[0]"
    :mode="multi ? 'multiple' : undefined"
    :options="options"
    show-search
    option-filter-prop="label"
    :placeholder="filter ? '全部' : '请选择或搜索'"
    allow-clear
    :disabled="disabled"
    :max-tag-count="filter ? 1 : 2"
    :max-tag-text-length="10"
    @change="change"
  />
  <a-date-picker
    v-else-if="item.field.kind === 'DATE'"
    :value="value?.[0]"
    value-format="YYYY-MM-DD"
    :disabled="disabled"
    allow-clear
    @change="change"
  />
  <a-input-number
    v-else-if="item.field.kind === 'NUMBER'"
    string-mode
    :value="value?.[0]"
    :disabled="disabled"
    placeholder="请输入数值"
    @change="change"
  />
  <a-input
    v-else
    :value="value?.[0]"
    :maxlength="500"
    :disabled="disabled"
    allow-clear
    :placeholder="filter ? '包含文字' : '请输入'"
    @update:value="change"
  />
</template>
<script setup lang="ts">
  import { Input as AInput, InputNumber as AInputNumber, DatePicker as ADatePicker, Select as ASelect } from 'ant-design-vue';
  import { computed } from 'vue';
  import { personField, type Visible } from './page-design';
  const props = defineProps<{ item: Visible; value?: string[]; disabled?: boolean; filter?: boolean }>();
  const emit = defineEmits<{ 'update:value': [value: string[]] }>();
  const multi = computed(() => props.filter || ['MULTI','USERS'].includes(props.item.field.kind));
  const options = computed(() => {
    const options = props.item.options.map((o) => ({ value: o.id, label: o.label === o.code ? o.label : o.label + ' · ' + o.code }));
    if (props.filter && personField(props.item.field)) options.unshift({value:'@me', label:'本人'});
    const stale = (props.value ?? []).filter((v) => !options.some((o) => o.value === v));
    return [...options, ...stale.map((value) => ({ value, label: '已失效', disabled: true }))];
  });
  function change(value?: unknown) {
    emit('update:value', Array.isArray(value) ? value.map(String) : value === undefined || value === null || value === '' ? [] : [String(value)]);
  }
</script>
