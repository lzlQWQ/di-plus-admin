<template>
  <a-input-number :value="decimalControlValue(value)" string-mode :formatter="decimalInput" @update:value="update" />
</template>

<script setup lang="ts">
  import { decimalControlValue, decimalInput } from '/@/lib/decimal';

  const emit = defineEmits<{ 'update:value': [value: string | null] }>();
  function update(value: string | number | null) {
    emit('update:value', value == null ? null : String(value));
  }
  defineProps<{ value?: string | number | null }>();
</script>
