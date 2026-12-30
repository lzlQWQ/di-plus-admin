<template>
  <small v-if="summary" class="reference-summary">{{ summary }}</small>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import type { Kind } from '/@/api/business/cooperation/cooperation-api';
  import { useCooperationFields, referenceText } from '../references';

  const props = defineProps<{ kind: Kind; field: string; row: object; enabled: boolean; view?: 'list' | 'detail' }>();
  const columns = useCooperationFields({
    kind: props.kind,
    fields: [props.field],
    rows: () => [props.row],
    visible: key => props.enabled && props.field === key,
    view: props.view,
  });
  const summary = computed(() => referenceText(columns.value, props.row));
</script>
<style scoped>
  .reference-summary {
    display: block;
    max-width: min(520px, 100%);
    padding-block: 3px;
    color: var(--di-secondary);
    font-size: 12px;
    line-height: 1.5;
    overflow-wrap: anywhere;
    white-space: normal;
  }
</style>
