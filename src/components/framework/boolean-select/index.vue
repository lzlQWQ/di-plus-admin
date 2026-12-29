<!--  *  布尔 树形选择组件  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <a-select
    v-model:value="selectValue"
    :style="`width: ${width}px`"
    :placeholder="placeholder"
    :showSearch="true"
    :allow-clear="allowClear"
    :size="size"
    :disabled="disabled"
    @change="handleChange"
  >
    <a-select-option v-for="item in $enumPlugin.getValueDescList('FLAG_NUMBER_ENUM')" :key="item.value" :value="item.value">
      {{ item.value === 1 ? trueLabel || item.desc : falseLabel || item.desc }}
    </a-select-option>
  </a-select>
</template>
<script setup lang="ts">
  import _ from 'lodash';
  import { ref, watch } from 'vue';
  const props = defineProps({
    value: { type: Boolean, default: undefined },
    trueLabel: String,
    falseLabel: String,
    allowClear: { type: Boolean, default: true },
    width: { type: Number, default: 100 },
    placeholder: { type: String, default: '请选择' },
    size: { type: String, default: 'default' },
    disabled: { type: Boolean, default: false },
  });
const emit = defineEmits(['update:value', 'change']);
function convertBoolean2number(value: boolean | undefined) {
    let result = null;
    if (_.isNaN(value) || _.isNull(value) || _.isUndefined(value)) {
      result = null;
    } else {
      result = value ? 1 : 0;
    }
    return result;
  } // 箭头value变化
  const selectValue = ref(convertBoolean2number(props.value));
watch(
    () => props.value,
    (newValue) => {
      selectValue.value = convertBoolean2number(newValue);
    }
  );
const handleChange = (value: number | undefined) => {
let booleanResult = undefined;
    if (!_.isUndefined(value)) {
      booleanResult = value === 1;
    }
    emit('update:value', booleanResult);
    emit('change', booleanResult);
  };
</script>
