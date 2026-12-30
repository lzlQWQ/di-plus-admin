<template>
  <span :title="extra ? label + ' · ' + extra : label">
    {{ label }}<span v-if="extra" class="option-extra">{{ extra }}</span>
  </span>
</template>
<script setup lang="ts">
  defineProps<{ label: string; extra?: string }>();
</script>
<style scoped>
  .option-extra { margin-inline-start: 8px; color: var(--di-secondary); font-size: 12px; overflow-wrap: anywhere; }
</style>
