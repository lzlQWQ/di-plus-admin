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
        <a-button v-if="canProduce" :disabled="disabled || locked || productionBusy || production?.open" @click="selected && makeProduction(selected)">
          按样单建生产单
        </a-button>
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
    <OrderForm v-if="canProduce" ref="production" kind="productionOrder" :navigation="{}" />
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
  import OrderForm from '../order/form.vue';
  import { sampleApi, type DocumentRow } from '/@/api/business/sample/sample-api';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { message } from 'ant-design-vue';
  const props = defineProps<{ kind: 'order' | 'schedule' }>();
  const user = useUserStore();
  const production = ref<InstanceType<typeof OrderForm>>();
  const productionBusy = ref(false);
  const canProduce = computed(() =>
    props.kind === 'order' &&
    ['sample:order:transferProduction', 'sample:order:query', 'order:productionorder:query', 'order:productionorder:add'].every((p) => user.hasPermission(p)) &&
    ['status', 'styleId', 'lines', 'color', 'size', 'quantity'].every((k) => user.canViewField('sampleOrder', k)) &&
    user.canViewField('productionOrder', 'lines') && user.canEditField('productionOrderCreate', 'lines') &&
    ['itemId', 'color', 'sizeName', 'quantity'].every((k) => user.canViewField('productionOrderLine', k) && user.canEditField('productionOrderLineCreate', k))
  );
  async function makeProduction(row: DocumentRow) {
    if (!row.id || !canProduce.value || productionBusy.value || production.value?.open) return;
    const session = captureSession();
    productionBusy.value = true;
    try {
      const { data } = await sampleApi('order').detail(row.id, true);
      if (!isCurrentSession(session) || !canProduce.value || !production.value) return;
      if (data.id !== row.id || data.status !== 'APPROVED' || data.version !== row.version || !data.styleId || !data.lines?.length)
        return message.warning('请核对已审核的样品订单、款号、配码及生产单新增权限');
      const itemId = String(data.styleId);
      await production.value.start(undefined, false, {
        source: { partyId: data.customerId as string | undefined, partyName: data.customerName as string | undefined, deliveryDate: data.dueDate as string | undefined },
        lines: data.lines.map((line) => ({
          itemId, itemCode: line.itemCode as string | undefined, itemName: line.itemName as string | undefined,
          color: String(line.color), sizeName: String(line.size), quantity: String(line.quantity),
        })),
      });
      if (production.value?.open) message.info('已参照样品订单填写配码和件数，请核对生产批量与交期后保存。');
    } finally {
      productionBusy.value = false;
    }
  }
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
  const locked = computed(() => Object.values(panels).some((panel) => panel?.locked));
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
