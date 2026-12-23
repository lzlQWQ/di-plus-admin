<!---  * 字段 下拉选择框  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <div>
    <a-select
      :value="selectValue"
      :show-search="!!options"
      :filter-option="options ? filterOption : undefined"
      :loading="loading"
      :on-search="options ? onSearch : undefined"
      @dropdown-visible-change="visibilityChanged"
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
        :label="item.dataLabel"
        :disabled="!!item.disabledFlag || disabledOption.includes(useId ? item.id : item.dataValue)"
      >
        {{ item.dataLabel }}
      </a-select-option>
      <template v-if="allowAdd && !disabled" #dropdownRender="{ menuNode }">
        <component :is="menuNode" />
        <a-button class="dict-add" type="link" block @mousedown.prevent @click.stop="requestAdd"> <PlusOutlined />新增{{ optionName }} </a-button>
      </template>
    </a-select>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref, watch, type PropType } from 'vue';
  import { PlusOutlined } from '@ant-design/icons-vue';
  import { useDictStore } from '/@/store/modules/system/dict';
  const props = defineProps({
    dictCode: String,
    // 业务专用接口可传入已按字段权限裁剪的候选，空数组不能回退到全局字典。
    options: Array as PropType<{ id: string; dataLabel: string; dataValue: string; disabledFlag: boolean }[]>,
    allowAdd: Boolean,
    optionName: String,
    loading: Boolean,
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
  const dictDataList = computed(
    () =>
      props.options?.filter((item) => {
        const value = props.useId ? item.id : item.dataValue;
        return !props.hiddenOption.includes(value) && (!item.disabledFlag || props.value === value);
      }) ??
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
  const emit = defineEmits(['update:value', 'change', 'add', 'open']);
  const search = ref('');
  const onSearch = (value: string) => {
    search.value = value;
  };
  function visibilityChanged(open: boolean) {
    if (open) {
      search.value = '';
      emit('open');
    }
  }
  function filterOption(keyword: string, option?: { label?: string; value?: string }) {
    return (option?.label || '').toLowerCase().includes(keyword.trim().toLowerCase());
  }
  function requestAdd() {
    if (!props.disabled && props.allowAdd) emit('add', search.value.trim());
  }
  function onChange(value: unknown) {
    if (props.disabled) return;
    emit('update:value', value);
    emit('change', value);
  }
</script>
<style scoped>
  .dict-add {
    text-align: left;
    border-top: 1px solid #8882;
    border-radius: 0;
  }
</style>
