<template>
  <div class="permission-actions">
    <a-button :loading="loading" :disabled="saving" @click="$emit('refresh')">刷新</a-button>
    <template v-if="editable">
      <slot name="save" />
      <a-button :disabled="saving || !dirty" @click="$emit('discard')">放弃更改</a-button>
      <a-tag v-if="dirty" color="blue">待保存 {{ count }} 项</a-tag>
      <slot />
    </template>
    <span v-else>只读</span>
    <div class="more"><slot name="extra" /></div>
  </div>
</template>
<script setup lang="ts">
  defineProps<{ loading: boolean; saving: boolean; editable: boolean; dirty: boolean; count: number }>();
  defineEmits<{ refresh: []; discard: [] }>();
</script>
<style scoped>
  .permission-actions,
  .more {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
  }
  .permission-actions {
    margin-bottom: 12px;
  }
  .more {
    margin-inline-start: auto;
  }
  .permission-actions :deep(.ant-btn) {
    margin: 0;
  }
</style>
