<template>
  <div v-if="active" class="supplier-materials">
    <a-tabs :active-key="active.key" @change="switchView">
      <a-tab-pane v-for="view in views" :key="view.key" :tab="view.label" />
    </a-tabs>
    <template v-if="active.kind === 'items'">
      <p v-if="archiveReadonly">当前仅可查看供货记录。物料档案请在物料管理中维护。</p>
      <p v-else-if="active.former">仅列出已记录的转供物料，内容为当前档案。</p>
      <p v-else-if="typeMismatch">当前供货类型不支持新增此类物料，可查询已有记录。</p>
      <p v-else>物料单独保存，不随供应商档案取消而回滚。</p>
      <MaterialList
        ref="materials"
        :key="active.key"
        :accessory="active.accessory"
        :former="active.former"
        :archive-id="archiveId"
        :archive-name="archiveName"
        :archive-readonly="archiveReadonly"
        :block-create="typeMismatch"
      />
    </template>
    <SupplyHistory v-else ref="history" :key="active.key" :kind="active.kind" :archive-id="archiveId" />
  </div>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { canReference } from '/@/components/business/partner/reference';
  import MaterialList from '/@/views/business/material/item/list.vue';
  import SupplyHistory from '/@/views/business/material/item/components/supply-history.vue';
  import type { Id } from '/@/types/id';
  import { bidAccess } from '/@/api/business/srm/bid/bid-model';
  import { kinds } from '/@/api/business/order/order-api';
  import { PARTNER_SUPPLIER_TYPE_ENUM as supplyType } from '/@/constants/business/partner/supplier/supplier-const';

  const props = defineProps<{ archiveId: Id; archiveName?: string; archiveReadonly?: boolean; supplierType?: number | null }>();
  const user = useUserStore();
  const materials = ref<InstanceType<typeof MaterialList>>();
  const history = ref<InstanceType<typeof SupplyHistory>>();
  const selected = ref<string>();
  type View = { key: string; label: string; kind: 'items' | 'fabricPurchase' | 'accessoryPurchase' | 'bid'; accessory?: boolean; former?: boolean };
  const views = computed(() => {
    const result: View[] = [];
    if (!props.archiveId || !canReference('supplier')) return result;
    for (const accessory of [false, true]) {
      const label = accessory ? '辅料' : '面料';
      const permission = accessory ? 'material:accessory:' : 'material:item:';
      const resource = accessory ? 'materialAccessory' : 'materialItem';
      if (!user.hasPermission(permission + 'query') || !user.canViewField(resource, 'supplierName')) continue;
      result.push({ key: resource, label: '当前' + label, kind: 'items', accessory });
      if (user.hasPermission(permission + 'supplierHistory')) {
        result.push({ key: resource + 'History', label: '曾供' + label, kind: 'items', accessory, former: true });
      }
    }
    for (const kind of ['fabricPurchase', 'accessoryPurchase'] as const) {
      if (user.hasPermission(kinds[kind].perm + ':query') && user.canViewField(kind, 'partyId')) {
        result.push({ key: kind, kind, label: '历史' + kinds[kind].title });
      }
    }
    if (bidAccess(user).comparable()) {
      result.push({ key: 'bid', kind: 'bid', label: '历史报价' });
    }
    return result;
  });
  const active = computed(() => views.value.find((item) => item.key === selected.value) ?? views.value[0]);
  const typeMismatch = computed(() =>
    active.value?.accessory ? props.supplierType === supplyType.FABRIC.value : props.supplierType === supplyType.ACCESSORY.value
  );
  async function switchView(key: string | number) {
    if (typeof key !== 'string' || key === active.value?.key) return;
    if (materials.value && !(await materials.value.leave())) return;
    if (history.value && !(await history.value.leave())) return;
    if (views.value.some((view) => view.key === key)) selected.value = key;
  }
</script>

<style scoped lang="less">
  @media (max-height: 820px) {
    .supplier-materials {
      > .ant-tabs :deep(.ant-tabs-nav) {
        margin-bottom: 4px;
      }
      > .ant-tabs :deep(.ant-tabs-tab) {
        padding-block: 6px;
      }
      > p {
        margin: 0 0 4px;
      }
    }
  }
</style>
