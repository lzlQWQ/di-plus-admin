<template>
  <StockList kind="sale" />
</template>
<script setup lang="ts">
  import StockList from '/@/components/business/stock/list.vue';
  defineOptions({ name: 'StockSaleList' });
</script>
