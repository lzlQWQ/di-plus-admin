<template>
  <a-popover v-model:open="open" trigger="click" placement="bottomRight" :destroy-tooltip-on-hide="true">
    <template #content>
      <div class="record-filter-form" @keydown.esc.stop="open = false" @keydown.enter="enter">
        <label>{{ item.field.name }}</label>
        <FieldInput v-model:value="draft" :item="item" :disabled="disabled" :aria-label="'筛选' + item.field.name" filter />
        <a-space>
          <a-button size="small" :disabled="disabled" @click="apply([])">重置</a-button>
          <a-button size="small" type="primary" :disabled="disabled" @click="apply(draft)">筛选</a-button>
        </a-space>
      </div>
    </template>
    <button
      type="button"
      class="record-filter"
      :class="{ applied: !!value?.length }"
      :title="'筛选' + item.field.name"
      :aria-label="'筛选' + item.field.name"
      :disabled="disabled"
    >
      <FilterFilled />
    </button>
  </a-popover>
</template>

<script setup lang="ts">
  import { ref, watch } from 'vue';
  import { FilterFilled } from '@ant-design/icons-vue';
  import type { Visible } from './page-design';
  import FieldInput from './field-input.vue';

  const props = defineProps<{ item: Visible; value?: string[]; disabled: boolean }>();
  const emit = defineEmits<{ apply: [value: string[]] }>();
  const open = ref(false);
  const draft = ref<string[]>([]);
  watch(open, (visible) => {
    if (visible) draft.value = [...(props.value ?? [])];
  });
  function apply(values: string[]) {
    if (props.disabled) return;
    open.value = false;
    emit('apply', values);
  }
  function enter(event: KeyboardEvent) {
    if (event.isComposing || event.keyCode === 229 || event.defaultPrevented || !(event.target instanceof HTMLInputElement)) return;
    if (!['TEXT', 'NUMBER'].includes(props.item.field.kind)) return;
    event.preventDefault();
    event.stopPropagation();
    apply(draft.value);
  }
</script>

<style scoped>
  .record-filter-form > :deep(.ant-input-number) {
    width: 100%;
  }
</style>
