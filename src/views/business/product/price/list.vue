<template>
  <a-tabs class="price-modes" :class="{ single: !withCustomers }" :active-key="active" @change="change">
    <a-tab-pane key="sku" tab="规格价格">
      <SkuList ref="sku" module="productPrice" :activate="activateSku" />
    </a-tab-pane>
    <a-tab-pane v-if="canCustomer" key="customer" tab="客户授权价">
      <CustomerPrice ref="customer" kind="customer" />
    </a-tab-pane>
    <a-tab-pane v-if="canTier" key="tier" tab="客户等级价">
      <CustomerPrice ref="tier" kind="tier" />
    </a-tab-pane>
  </a-tabs>
</template>
<script setup lang="ts">
  import { computed, nextTick, ref, shallowRef, watch } from 'vue';
  import { canQueryCustomerPrice } from '/@/components/business/product/sku/customer-price-access';
  import CustomerPrice from '/@/components/business/product/sku/customer-price.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import SkuList from '/@/components/business/product/sku/list.vue';

  type Mode = 'sku' | 'customer' | 'tier';
  const user = useUserStore();
  const canCustomer = computed(() => canQueryCustomerPrice(user, 'customer'));
  const canTier = computed(() => canQueryCustomerPrice(user, 'tier'));
  const withCustomers = computed(() => canCustomer.value || canTier.value);
  const visible = (key: Mode) => key === 'sku' || (key === 'customer' ? canCustomer.value : canTier.value);
  const active = ref<Mode>('sku');
  const switching = ref(false);
  const sku = shallowRef<InstanceType<typeof SkuList>>();
  const customer = shallowRef<InstanceType<typeof CustomerPrice>>();
  const tier = shallowRef<InstanceType<typeof CustomerPrice>>();
  const panels = { sku, customer, tier };
  async function change(key: string | number) {
    if (key === active.value || switching.value || !withCustomers.value || (key !== 'sku' && key !== 'customer' && key !== 'tier')) return;
    if (!visible(key)) return;
    switching.value = true;
    try {
      if (!(await panels[active.value].value?.requestClose()) || !visible(key)) return;
      active.value = key;
      await nextTick();
    } finally {
      switching.value = false;
    }
  }
  async function activateSku() {
    await change('sku');
    return active.value === 'sku';
  }
  watch([canCustomer, canTier, () => user.loginStamp, () => user.permissionVersion], () => {
    active.value = 'sku';
  });
</script>
<style scoped>
  .price-modes { min-width: 0; }
  .price-modes :deep(> .ant-tabs-nav) { margin: 0 0 8px; padding: 0 12px; background: var(--di-surface); }
  .price-modes.single :deep(> .ant-tabs-nav) { display: none; }
  .price-modes :deep(> .ant-tabs-content-holder) { min-width: 0; }
</style>
