<template>
  <SupplyList kind="Inbound" inventory />
</template>
<script setup lang="ts">
  import SupplyList from '/@/components/business/supply/list.vue';
  defineOptions({ name: 'SupplyInventoryList' });
</script>
