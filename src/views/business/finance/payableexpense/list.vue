<template>
  <FinanceList kind="payableexpense" />
</template>
<script setup lang="ts">
  import FinanceList from '/@/components/business/finance/list.vue';
  defineOptions({ name: 'FinancePayableexpenseList' });
</script>
