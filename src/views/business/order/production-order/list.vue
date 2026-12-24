<template>
  <OrderList kind="productionOrder">
    <template #related="{ target, blocked }">
      <a-button v-if="canPlan" :disabled="blocked || !available(target)" @click="openPlan(target)">物料计划</a-button>
    </template>
  </OrderList>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useRouter } from 'vue-router';
  import OrderList from '/@/components/business/order/list.vue';
  import type { Order } from '/@/api/business/order/order-api';
  import { useUserStore } from '/@/store/modules/system/user';
  const router = useRouter();
  const user = useUserStore();
  const canPlan = computed(
    () =>
      user.hasPermission('order:materialplan:query') &&
      user.canViewField('productionOrder', 'status') &&
      user.canViewField('productionOrder', 'orderNo') &&
      user.canViewField('materialPlan', 'orderNo')
  );
  const available = (row?: Order) => !!row?.id && ['APPROVED', 'FINANCED'].includes(row.status || '');
  function openPlan(row?: Order) {
    if (canPlan.value && available(row)) void router.push({ path: '/business/order/material-plan/list', query: { orderId: row?.id } });
  }
</script>
