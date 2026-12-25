<template>
  <div class="extra-filters" v-if="searchable.length">
    <a-form-item v-for="item in searchable" :key="item.field.code" :label="item.field.name" class="query-form-item" :colon="false">
      <FieldInput :aria-label="item.field.name" :item="item" v-model:value="filters[item.field.code]" filter style="width: 100%" />
    </a-form-item>
  </div>
</template>

<script setup lang="ts">
  import { watch } from 'vue';
  import { useDesign } from './page-design';
  import FieldInput from './field-input.vue';
  const { filters, searchable } = useDesign();
  const emit = defineEmits<{ change: [value?: string] }>();
  watch(
    filters,
    () => {
      const active = Object.fromEntries(
        Object.entries(filters.value).filter(([key, val]) => val.length && searchable.value.some((f) => f.field.code === key && f.field.searchable))
      );
      emit('change', Object.keys(active).length ? JSON.stringify(active) : undefined);
    },
    { deep: true, flush: 'sync' }
  );
</script>

<style scoped lang="less">
  .extra-filters {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr));
    gap: 10px 16px;
    margin-top: 5px;
    padding: 12px 0 6px;
    border-top: 1px solid var(--di-line);
    max-height: min(35vh, 340px);
    overflow: auto;
    .query-form-item {
      margin: 0;
      min-width: 0;
    }
    :deep(.ant-form-item-row) {
      flex-flow: row nowrap;
      align-items: center;
    }
    :deep(.ant-form-item-label) {
      flex: 0 0 min(46%, 12em);
      padding: 0 8px 0 0;
      white-space: normal;
    }
    :deep(.ant-form-item-label > label) {
      height: auto;
      overflow-wrap: anywhere;
      text-align: end;
    }
    :deep(.ant-form-item-control) {
      min-width: 0;
      flex: 1 1 0;
    }
  }
</style>
