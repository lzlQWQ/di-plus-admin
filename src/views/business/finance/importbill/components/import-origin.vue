<template>
  <a-col v-if="permitted && (origin || failed)" :xs="24" :md="12" :xl="8">
    <a-form-item label="来源进口单">
      <span v-if="origin">{{ origin.number }}</span>
      <a-button v-else-if="failed" type="link" @click="load">重新读取来源</a-button>
      <ReferenceValues v-if="origin" source="financeImportBill" label="进口单" :id="origin.id" :enabled="permitted" />
    </a-form-item>
  </a-col>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { importBillApi } from '/@/api/business/finance/importbill/importbill-api';
  import { access, resource } from '/@/api/business/finance/importbill/importbill-model';

  const props = defineProps<{ feeId: Id }>();
  const user = useUserStore();
  const origin = ref<{ id: Id; number: string }>();
  const failed = ref(false);
  const permitted = computed(() => {
    const rights = access(user);
    return rights.showFees && rights.see(resource, 'number');
  });
  let generation = 0;
  async function load() {
    const token = ++generation;
    const id = props.feeId;
    const session = captureSession();
    const current = () => token === generation && permitted.value && isCurrentSession(session) && id === props.feeId;
    origin.value = undefined;
    failed.value = false;
    if (!id || !permitted.value) return;
    try {
      const row = await importBillApi.origin(id);
      if (current() && row?.id && row.number) origin.value = row;
    } catch {
      if (current()) failed.value = true;
    }
  }
  watch([() => props.feeId, permitted, () => user.permissionVersion], load, { immediate: true });
  onBeforeUnmount(() => { ++generation; });
</script>
