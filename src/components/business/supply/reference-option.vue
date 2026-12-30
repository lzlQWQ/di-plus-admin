<template>
  <span class="supply-option" :title="text" :aria-label="text">
    <span>{{ label }}</span>
    <small v-if="detail">{{ detail }}</small>
  </span>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  const props = defineProps<{ label: string; detail?: string }>();
  const text = computed(() => props.detail ? props.label + ' · ' + props.detail : props.label);
</script>

<style scoped>
  .supply-option {
    display: flex;
    align-items: baseline;
    min-width: 0;
    gap: 10px;
  }
  .supply-option > * {
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }
  .supply-option > span { min-width: 34%; }
  .supply-option > small {
    flex: 1 1 48%;
    min-width: 0;
    font-size: 0.93em;
    color: var(--di-text-secondary);
  }
</style>
