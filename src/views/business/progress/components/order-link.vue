<template>
  <a-button v-if="allowed" :disabled="blocked || !available" @click="open">采购进度</a-button>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useRouter } from 'vue-router';
  import type { Order } from '/@/api/business/order/order-api';
  import { access } from '/@/api/business/progress/progress-model';
  import { useUserStore } from '/@/store/modules/system/user';

  const props = defineProps<{ accessory: boolean; target?: Order; blocked: boolean }>();
  const router = useRouter();
  const rights = access(useUserStore());
  const allowed = computed(() => rights.view('orderNo') && rights.source(props.accessory));
  const available = computed(() => !!props.target?.id && ['APPROVED', 'FINANCED', 'CLOSED'].includes(props.target.status || ''));
  function open() {
    if (!allowed.value || props.blocked || !available.value) return;
    void router.push({ path: '/business/progress/list', query: { orderId: props.target?.id } });
  }
</script>
