<template>
  <OrderList kind="accessoryPurchase">
    <template #related="{ target, blocked }">
      <OrderLink :accessory="true" :target="target" :blocked="blocked" />
    </template>
  </OrderList>
</template>
<script setup lang="ts">
  import OrderList from '/@/components/business/order/list.vue';
  import OrderLink from '/@/views/business/progress/components/order-link.vue';
</script>
