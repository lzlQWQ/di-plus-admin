<template>
  <FinanceList kind="payablestatement" />
</template>
<script setup lang="ts">
  import FinanceList from '/@/components/business/finance/list.vue';
  defineOptions({ name: 'FinancePayablestatementList' });
</script>
