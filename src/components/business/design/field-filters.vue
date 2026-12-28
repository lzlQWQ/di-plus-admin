<template>
  <div class="extra-filters" v-if="unPinned.length">
    <a-form-item v-for="item in unPinned" :key="item.field.code" :label="item.field.name" class="query-form-item" :colon="false">
      <FieldInput :aria-label="item.field.name" :item="item" v-model:value="filters[item.field.code]" filter style="width: 100%" />
    </a-form-item>
  </div>
</template>

<script setup lang="ts">
  import { computed, watch } from 'vue';
  import { filterValues, useDesign } from './page-design';
  import FieldInput from './field-input.vue';
  import { useExtensionFilter } from './extension-filter';
  const props = defineProps<{ inlinePins?: boolean }>();
  const { filters, searchable, pinned, resource } = useDesign();
  useExtensionFilter(resource, searchable, () => filters.value, (next, search) => {
    filters.value = next;
    search();
  });
  const unPinned = computed(() => searchable.value.filter(f => !props.inlinePins || !pinned.value.includes(f)));
  const emit = defineEmits<{ change: [value?: string] }>();
  watch(
    [filters, searchable],
    () => {
      const active = filterValues(searchable.value, filters.value);
      emit('change', Object.keys(active).length ? JSON.stringify(active) : undefined);
    },
    { deep: true, immediate: true, flush: 'sync' }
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
