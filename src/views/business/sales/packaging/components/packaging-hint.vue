<template>
  <a-button v-if="permitted" :disabled="props.disabled || loading" @click="show">包装试算</a-button>
  <a-modal v-if="open && permitted" open title="订单包装与短溢试算" :footer="null" width="min(850px,96vw)" @cancel="close">
    <a-space wrap>
      <label for="packed-qty">实装件数</label>
      <DecimalNumber id="packed-qty" v-model:value="packed" placeholder="留空按订单量" :min="0" :precision="4" :disabled="loading" />
      <a-button type="primary" :loading="loading" @click="load">试算</a-button>
    </a-space>
    <a-alert v-if="failed" message="试算失败，请检查订单、规格与方案权限" type="warning" show-icon />
    <a-spin v-else :spinning="loading">
      <ReferenceValues source="salesOrder" label="销售订单" :id="props.orderId" :enabled="permitted && !!props.orderId && !loading" />
      <a-empty v-if="!loading && !rows.length" description="当前客户和订单数量没有可用包装方案" />
      <a-card v-for="row in rows" :key="row.id" size="small" :title="row.name">
        <template #extra>
          <a-tag v-if="tolerance(row, applied)" :color="tolerance(row, applied) === '在允许范围内' ? 'success' : 'warning'">{{
            tolerance(row, applied)
          }}</a-tag>
        </template>
        <a-descriptions size="small" :column="{ xs: 1, sm: 2, md: 3 }">
          <a-descriptions-item v-for="key in visible(row)" :key="key" :label="titles[key]">{{ display(key, row[key]) }}</a-descriptions-item>
        </a-descriptions>
        <ReferenceValues source="salesPackaging" label="包装方案" :id="row.id" :enabled="permitted && view('name')" />
        <ReferenceValues v-if="row.customerId" source="customer" label="客户" :id="row.customerId" :enabled="permitted && view('customerId')" />
        <ReferenceValues v-if="row.supplierId" source="partnerSupplier" label="箱材供应商" :id="row.supplierId" :enabled="permitted && view('supplierId')" />
      </a-card>
    </a-spin>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import type { Id } from '/@/types/id';
  import type { Packaging } from '/@/api/business/sales/packaging/packaging-model';
  import { packagingApi } from '/@/api/business/sales/packaging/packaging-api';
  import { display, titles, tolerance, usePackagingAccess } from '/@/constants/business/sales/packaging/packaging-const';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';

  const props = defineProps<{ orderId?: Id; disabled?: boolean }>();
  const user = useUserStore();
  const { can, view } = usePackagingAccess();
  const permitted = computed(
    () =>
      can('quote') &&
      user.hasPermission('sales:order:query') &&
      ['customerId', 'lines', 'quantity', 'totalQuantity', 'skuId'].every((k) => user.canViewField('salesOrder', k)) &&
      ['name', 'customerId', 'packMethod', 'qtyStart', 'qtyEnd', 'disabledFlag', 'orderQty'].every(view)
  );
  const keys = [
    'packMethod',
    'orderQty',
    'difference',
    'minimumQty',
    'maximumQty',
    'capacity',
    'boxCount',
    'materialTotal',
    'boxPrice',
    'totalPrice',
    'unit',
    'length',
    'width',
    'height',
    'remark',
  ] as const;
  const visible = (row: Packaging) => keys.filter((key) => view(key) && row[key] != null);
  const open = ref(false),
    loading = ref(false),
    failed = ref(false);
  const rows = ref<Packaging[]>([]);
  const packed = ref<string | null>(),
    applied = ref<string | null>();
  let epoch = 0;
  function close() {
    epoch++;
    open.value = false;
    loading.value = false;
    rows.value = [];
    packed.value = applied.value = undefined;
  }
  function show() {
    if (!permitted.value || props.disabled || !props.orderId) return;
    open.value = true;
    void load();
  }
  async function load() {
    if (!props.orderId || !permitted.value || loading.value) return;
    const token = ++epoch,
      session = captureSession();
    loading.value = true;
    failed.value = false;
    rows.value = [];
    try {
      const result = await packagingApi.quote(props.orderId, packed.value);
      if (token !== epoch || !isCurrentSession(session)) return;
      rows.value = result.data;
      applied.value = packed.value;
    } catch {
      if (token === epoch) failed.value = true;
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  watch([() => props.orderId, permitted, () => user.permissionVersion, () => user.loginStamp], close);
  watch(packed, () => {
    rows.value = [];
  });
</script>
<style scoped>
  .ant-card,
  .ant-alert,
  .ant-empty {
    margin-top: 16px;
  }
</style>
