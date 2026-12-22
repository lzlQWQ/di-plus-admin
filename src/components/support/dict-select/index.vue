<!---  * 字段 下拉选择框  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <div>
    <a-select
      v-model:value="selectValue"
      :style="`width: ${width}`"
      :placeholder="props.placeholder"
      :allowClear="true"
      :size="size"
      :mode="mode"
      @change="onChange"
      :disabled="disabled"
    >
      <a-select-option
        v-for="item in dictDataList"
        :key="useId ? item.id : item.dataValue"
        :value="useId ? item.id : item.dataValue"
        :disabled="disabledOption.includes(useId ? item.id : item.valueCode)"
      >
        {{ item.dataLabel }}
      </a-select-option>
    </a-select>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useDictStore } from '/@/store/modules/system/dict';
  const props = defineProps({
    dictCode: String,
    // 按字典项主键关联的业务表须保留字符串 ID，既有页面仍使用字典值。
    useId: { type: Boolean, default: false },
    value: [Array, String, Number],
    mode: { type: String, default: 'combobox' },
    width: { type: String, default: '200px' },
    placeholder: { type: String, default: '请选择' },
    size: { type: String, default: 'default' }, // 禁用整个下拉选择框
    disabled: { type: Boolean, default: false }, // 需要禁用的选项字典值编码
    disabledOption: { type: Array, default: () => [] }, // 需要隐藏的选项字典值编码
    hiddenOption: { type: Array, default: () => [] },
  }); // -------------------------- 查询 字典数据 --------------------------
  const dictDataList = computed(() =>
    useDictStore()
      .getDictData(props.dictCode)
      .filter(
        (item: { id: string; dataValue: string; disabledFlag: boolean; dictDisabledFlag?: boolean }) =>
          !props.hiddenOption.includes(props.useId ? item.id : item.dataValue) && !item.disabledFlag && (!props.useId || !item.dictDisabledFlag)
      )
  ); // -------------------------- 选中 相关、事件 --------------------------
  const selectValue = ref(props.value);
  watch(
    () => props.value,
    (newValue) => {
      // 如果传入的值是被禁用或被隐藏的选项，则移除这些选项
      if (Array.isArray(newValue)) {
        selectValue.value = newValue.filter((item) => !props.disabledOption.includes(item) && !props.hiddenOption.includes(item));
      } else {
        selectValue.value = props.hiddenOption.includes(newValue) || props.disabledOption.includes(newValue) ? undefined : newValue;
      }
    },
    { immediate: true }
  );
  const emit = defineEmits(['update:value', 'change']);
  function onChange(value: unknown) {
    emit('update:value', value);
    emit('change', value);
  }
</script>
