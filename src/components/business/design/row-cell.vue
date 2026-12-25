<template>
  <FieldInput :item="item" :disabled="!editable || locked" :value="rows[0]?.rowExtensions?.[item.field.code]"
    :aria-label="item.field.name" style="width:100%;min-width:0"
    @update:value="writeCell(rows,item,$event ?? [],group,sheet?.original?.())" />
</template>
<script setup lang="ts">
  import { computed, inject } from 'vue';
  import type { Visible } from './page-design';
  import FieldInput from './field-input.vue';
  import { writeCell, sheetKey, mayEditCell, type DetailRow } from './row-columns';
  const props=defineProps<{ rows:DetailRow[]; item:Visible; group:string; editable:boolean }>();
  const sheet = inject(sheetKey,undefined);
  const locked = computed(() => props.rows.some(r => !mayEditCell(r,props.item,props.group,sheet?.original?.())));
</script>
