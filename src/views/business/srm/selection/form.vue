<template>
  <RecordSection v-if="query" child :title="query.report === 'HISTORY' ? '来源单据选商历史' : query.report === 'DETAIL' ? '封存时未选优质供方的采购明细' : '该分类及等级的供方名单'">
    <ReportTable :key="key" :params="query" embedded />
  </RecordSection>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { drillQuery, type SelectionQuery, type SelectionRow } from '/@/api/business/srm/selection/selection-model';
  import ReportTable from '/@/views/business/srm/selection/components/report-table.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';

  const props = defineProps<{ record: SelectionRow; parent: SelectionQuery }>();
  const query = computed(() => drillQuery(props.parent, props.record));
  const key = computed(() => JSON.stringify(query.value));
</script>
