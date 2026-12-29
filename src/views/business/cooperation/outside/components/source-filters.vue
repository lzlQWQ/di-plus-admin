<template>
  <div :hidden="!expanded"><FieldFilters @change="filter = $event" /></div>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { configs } from '/@/api/business/cooperation/cooperation-api';
  import type { OutsideRow, PickKind } from '/@/api/business/cooperation/outside-api';
  import { provideDesign } from '/@/components/business/design/page-design';
  import FieldFilters from '/@/components/business/design/field-filters.vue';

  const props = defineProps<{ kind: PickKind; expanded: boolean }>();
  const emit = defineEmits<{ changed: [] }>();
  const kind = props.kind;
  const design = provideDesign(configs[kind].resource, true);
  const filter = ref<string>();
  // 台账的领料类型只定位源模块。不把用户在领料单保存的默认条件静默应用到台账。
  watch(
    () => design.schema.value?.revision,
    (revision, previous) => {
      if (revision == null) return;
      if (previous == null) design.filters.value = {};
      else emit('changed');
    }
  );
  const columns = computed(() =>
    design.columns.value
      .filter((c) => !design.schema.value?.appearance.hidden.includes(c.dataIndex))
      .map((c) => ({
        ...c,
        headerQuery: c.headerFilterGroup ? true : c.headerQuery,
        dataIndex: kind + '.' + c.dataIndex,
        headerFilterField: c.dataIndex,
        companyDisplay: (row: OutsideRow) => (row.kind === kind ? design.display(c.dataIndex, row) : '—'),
      }))
  );
  defineExpose({ kind, columns, filter, count: design.activeCount, searchable: computed(() => design.searchable.value.length > 0) });
</script>
