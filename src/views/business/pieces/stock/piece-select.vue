<template>
  <a-select
    v-bind="$attrs"
    :options="options"
    :virtual="false"
    option-label-prop="label"
    @dropdown-visible-change="open = $event"
  >
    <template #option="option">
      <span class="piece-choice">
        <span>{{ option.label }}</span>
        <small v-for="column in columns" :key="column.key">{{ column.title }} {{ column.companyDisplay(option) }}</small>
      </span>
    </template>
  </a-select>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import type { TicketOrigin } from './references';

  defineOptions({ inheritAttrs: false });
  type Choice = TicketOrigin & { value?: string; label?: string };
  const props = defineProps<{ options: Choice[]; enabled: boolean; warehouse?: boolean; orderVisible?: boolean }>();
  const open = ref(false);
  // 候选只按当前查询结果批读。下拉标签保持原值，搜索、回填及扫码选中不带引用文本。
  function fields(source: string, label: string, key: keyof Pick<Choice, 'value' | 'planId' | 'mpsId'>) {
    return useReferenceFields<Choice>({
      source, label, slot: key,
      enabled: () => open.value && props.enabled && !!props.warehouse === (key === 'value') &&
        (key !== 'mpsId' || !!props.orderVisible),
      rows: () => props.options,
      id: row => row[key],
    }).columns;
  }
  const warehouseFields = fields('basicWarehouse', '仓库', 'value');
  const planFields = fields('cuttingPlan', '裁剪计划', 'planId');
  const orderFields = fields('mpsOrder', '生产制单', 'mpsId');
  const columns = computed(() => [...warehouseFields.value, ...planFields.value, ...orderFields.value]);
</script>
<style scoped>
  .piece-choice {
    display: grid;
    gap: 2px;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .piece-choice small {
    color: var(--ant-color-text-secondary, #68677b);
    font-size: 12px;
  }
</style>
