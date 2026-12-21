<!--  * 职位  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-select
    v-model:value="selectValue"
    :style="`width: ${width}`"
    :placeholder="props.placeholder"
    show-search
    allow-clear
    :size="size"
    @change="onChange"
  >
    <a-select-option v-for="item in positionList" :key="item.id" :value="item.id">
      {{ item.positionName }}
    </a-select-option>
  </a-select>
</template>
<script setup lang="ts">
  import type { SelectValue } from 'ant-design-vue/es/select';
  import { onMounted, ref, watch, type PropType } from 'vue';
  import { positionApi } from '/@/api/system/position-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';

  interface PositionOption {
    id: Id;
    positionName: string;
  }

  const props = defineProps({
    value: {
      type: [String, Number, Array] as PropType<SelectValue>,
      default: undefined,
    },
    placeholder: { type: String, default: '请选择' },
    width: { type: String, default: '100%' },
    size: { type: String as PropType<'small' | 'middle' | 'large'>, default: 'middle' },
  });

  const emit = defineEmits<{
    (e: 'update:value', value: SelectValue): void;
    (e: 'change', value: SelectValue): void;
  }>();

  const positionList = ref<PositionOption[]>([]);
  async function query() {
    try {
      const resp = await positionApi.queryList();
      positionList.value = resp.data || [];
    } catch (e) {
      errorReporter.captureError(e);
    }
  }
  onMounted(query);

  const selectValue = ref<SelectValue>(props.value);
  watch(
    () => props.value,
    (newValue) => {
      selectValue.value = newValue;
    }
  );

  function onChange(value: SelectValue) {
    emit('update:value', value);
    emit('change', value);
  }
</script>
