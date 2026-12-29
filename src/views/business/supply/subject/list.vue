<template>
  <SupplyList kind="Subject">
    <template #subject-tree="{ disabled, reload }">
      <SubjectTree :disabled="disabled" @reload-list="reload" />
    </template>
  </SupplyList>
</template>
<script setup lang="ts">
  import SupplyList from '/@/components/business/supply/list.vue';
  import SubjectTree from '/@/views/business/supply/subject/form.vue';
  defineOptions({ name: 'SupplySubjectList' });
</script>
