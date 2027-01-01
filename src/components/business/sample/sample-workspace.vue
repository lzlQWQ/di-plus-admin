<template>
  <div class="sample-workspace">
    <SampleList ref="source" :kind="kind">
      <template #followup="{ selected, disabled }">
        <a-button
          v-if="kind === 'order' && inspections.sampleVisible()"
          :disabled="locked || !selected?.id || source?.locked"
          @click="selected?.id && router.push({ path: finishedPath, query: { sampleId: selected.id } })"
        >
          成品检验记录
        </a-button>
        <SampleStock
          v-if="kind === 'order'"
          :source-id="selected?.id"
          :disabled="disabled || locked || !!source?.locked"
          @reload-list="source?.refresh()"
        />
        <a-button
          v-if="canProcess"
          v-privilege="'sample:order:transferProcess'"
          data-design-button="按样单建外协单"
          data-design-trigger="saved"
          :disabled="disabled || locked || !!source?.locked || !!production?.open || selected?.version == null"
          @click="selected && transferProcessing(selected)"
        >
          按样单建外协单
        </a-button>
        <ProductionTransfer v-if="canProduce" :row="selected" :start="production?.start"
          :disabled="disabled || locked || !!source?.locked || !!production?.open" />
        <template v-for="target in targets" :key="target">
          <a-button
            v-if="panels[target]?.canReference"
            :disabled="disabled || locked"
            @click="selected && panels[target]?.openFromSample(kind, selected)"
          >
            {{ labels[target] }}
          </a-button>
        </template>
      </template>
    </SampleList>
    <CooperationForm v-if="canProcess" ref="processing" kind="process" @saved="source?.refresh()" />
    <OrderForm v-if="canProduce" ref="production" kind="productionOrder" :navigation="{}" @saved="source?.refresh()" />
    <SampleList
      v-for="target in targets"
      :key="target"
      :ref="(panel: unknown) => bind(target, panel)"
      :kind="target"
      embedded
    />
  </div>
</template>
<script setup lang="ts">
  import { computed, shallowReactive, ref, watch } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { useUserStore } from '/@/store/modules/system/user';
  import { finishedAccess, path as finishedPath } from '/@/api/business/quality/finished/finished-model';
  import SampleList from './list.vue';
  import SampleStock from '/@/components/business/sample/sample-stock.vue';
  import CooperationForm from '../cooperation/form.vue';
  import { canView } from '/@/api/business/cooperation/cooperation-api';
  import { canTransferProcessing } from '/@/api/business/sample/sample-processing';
  import type { DocumentRow } from '/@/api/business/sample/sample-api';
  import OrderForm from '../order/form.vue';
  import ProductionTransfer from '/@/components/business/sample/production/transfer.vue';
  import { canTransferSample } from '/@/api/business/order/order-api';
  const props = defineProps<{ kind: 'order' | 'schedule' }>();
  const user = useUserStore();
  const production = ref<InstanceType<typeof OrderForm>>();
  const processing = ref<InstanceType<typeof CooperationForm>>();
  const canProcess = computed(() => props.kind === 'order' && canTransferProcessing(user, key => canView('process', key)));
  const canProduce = computed(() => props.kind === 'order' && canTransferSample(user));
  const labels = { review: '新建评审', schedule: '安排打样', loan: '登记借样', quote: '按款报价', progress: '填报进度', capacity: '登记产能' };
  type Target = keyof typeof labels;
  type Panel = InstanceType<typeof SampleList>;
  const source = ref<Panel>();
  const router = useRouter(),
    route = useRoute(),
    inspections = finishedAccess(user);
  watch(
    () => {
      if (props.kind !== 'order' || route.path !== '/business/sample/order/list' || !source.value || !user.permissionsReady) return;
      const id = route.query.sampleId;
      return typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id) && BigInt(id) <= 9223372036854775807n ? id : undefined;
    },
    (id) => {
      if (id) void source.value?.openOrder(id);
    },
    { flush: 'post' }
  );
  const panels = shallowReactive<Partial<Record<Target, Panel>>>({});
  const locked = computed(() => !!processing.value?.busy || !!processing.value?.visible ||
    Object.values(panels).some((panel) => panel?.locked));
  function transferProcessing(row: DocumentRow) {
    if (!canProcess.value || !row.id || row.status !== 'APPROVED' || row.version == null ||
        locked.value || source.value?.locked || production.value?.open) return;
    void processing.value?.open({ sample: { id: row.id, version: row.version } });
  }
  function bind(target: Target, panel: unknown) {
    if (panel) panels[target] = panel as Panel;
    else delete panels[target];
  }
  const targets = computed(() => {
    const available: Target[] = props.kind === 'order' ? ['review', 'schedule', 'loan', 'quote'] : ['progress', 'capacity'];
    return available.filter((target) => {
      if (!user.hasPermission('sample:' + target + ':add') || !user.hasPermission('sample:' + target + ':query')) return false;
      if (props.kind === 'order') return user.canViewField('sampleOrder', target === 'quote' ? 'styleId' : 'number');
      return ['sourceId', 'lines', 'quantity', 'employeeId', ...(target === 'progress' ? ['nodeId'] : [])].every((key) =>
        user.canViewField('sampleSchedule', key)
      );
    });
  });
</script>
<style scoped>
  .sample-workspace {
    height: 100%;
    min-height: 0;
    min-width: 0;
  }
</style>
