<!--  * 枚举 下拉框  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <a-select
    v-model:value="selectValue"
    :style="`width: ${width}`"
    :placeholder="props.placeholder"
    :showSearch="true"
    :filter-option="filterOption"
    :allowClear="true"
    :size="size"
    @change="handleChange"
    :disabled="disabled"
  >
    <a-select-option
      v-for="item in valueDescList"
      :key="item.value"
      :value="item.value"
      :label="item.desc"
      :disabled="disabledOption.includes(item.value)"
    >
      {{ item.desc }}
    </a-select-option>
  </a-select>
</template>
<script setup lang="ts">
  import { ref, watch, computed, getCurrentInstance, type PropType } from 'vue';
  const props = defineProps({
    enumName: String,
    options: { type: Array as PropType<{ value: string | number; desc: string }[]>, default: undefined },
    value: [Number, String],
    width: { type: String, default: '100%' },
    placeholder: { type: String, default: '请选择' },
    size: { type: String, default: 'default' }, // 禁用整个下拉选择框
    disabled: { type: Boolean, default: false }, // 需要禁用的选项枚举值
    disabledOption: { type: Array, default: () => [] }, // 需要隐藏的选项枚举值
    hiddenOption: { type: Array, default: () => [] },
  });
  const enumPlugin = getCurrentInstance()!.appContext.config.globalProperties.$enumPlugin;
  const valueDescList = computed(() =>
    (props.options ?? enumPlugin.getValueDescList<string | number>(props.enumName!)).filter((item) => !props.hiddenOption.includes(item.value))
  );
  const selectValue = ref(props.value);
  watch(
    () => props.value,
    (newValue) => {
      // 如果传入的值是被禁用或被隐藏的选项，则移除该选项
      selectValue.value = props.disabledOption.includes(newValue) || props.hiddenOption.includes(newValue) ? undefined : newValue;
    },
    { immediate: true }
  );
  const emit = defineEmits(['update:value', 'change']);
  function handleChange(value: string | number | undefined) {
    emit('update:value', value);
    emit('change', value);
  }
  function filterOption(input: string, option?: { label?: unknown; value?: unknown }) {
    const keyword = input.trim().toLowerCase();
    if (!keyword) return true;
    const label = String(option?.label ?? '').toLowerCase();
    const val = String(option?.value ?? '').toLowerCase();
    return label.includes(keyword) || val.includes(keyword);
  }
</script>
