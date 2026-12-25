<template>
  <div class="row-fields" v-if="fields.length">
    <label v-for="item in fields" :key="item.field.code">
      <span>{{ item.field.name }}<b v-if="item.field.required"> *</b></span>
      <RowCell :item="item" :rows="[row as DetailRow]" :group="group" :editable="editable" />
    </label>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import RowCell from './row-cell.vue';
  import { useRowColumns, type DetailRow } from './row-columns';
  const props=defineProps<{group:string;row:object;editable:boolean}>();
  const columns=useRowColumns();
  const fields=computed(()=>columns.fields(props.group));
</script>
<style scoped>
  .row-fields { display:grid; gap:10px 14px; grid-template-columns: repeat(auto-fill,minmax(min(186px,100%),1fr)); grid-column:1 / -1; flex:1 0 100%; min-width:0; width:100%; margin-block:8px; }
  .row-fields label { display:grid;gap:5px;min-width:0; }
  .row-fields b { color:var(--ant-color-error,#d4380d); }
</style>
