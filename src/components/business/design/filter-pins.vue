<template>
  <div v-for="item in pinned" :key="item.field.code" class="query-form-item filter-pin">
    <span :title="item.field.name">{{ item.field.name }}</span>
    <FieldInput :item="item" :aria-label="item.field.name" filter :value="filters[item.field.code]"
      @update:value="setValue(item, $event)" />
  </div>
</template>
<script setup lang="ts">
  import { useDesign, type Visible } from './page-design';
  import FieldInput from './field-input.vue';
  const props = defineProps<{ instant?: boolean }>();
  const emit = defineEmits<{ apply: [] }>();
  const { pinned, filters } = useDesign();
  function setValue(item: Visible, value: string[]) {
    filters.value[item.field.code] = value;
    if (props.instant) emit('apply');
  }
</script>
<style scoped>
  .filter-pin {display:flex; align-items:center; gap:8px; max-width:100%; min-width:0;}
  .filter-pin > span {max-width:11em; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
  .filter-pin > :last-child {width:176px; min-width:110px;}
</style>
