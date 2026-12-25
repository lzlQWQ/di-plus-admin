<template><InlineFields disabled /></template>
<script setup lang="ts">
  import { watch } from 'vue';
  import InlineFields from './inline-fields.vue';
  import { useInlineFields } from './inline';
  const props = defineProps<{ module: 'materialPlan' | 'supplyInventory'; id: unknown }>();
  const extra = useInlineFields(props.module);
  watch(
    () => props.id,
    (id) => extra.load(id),
    { immediate: true }
  );
</script>
