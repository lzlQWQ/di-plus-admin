<template>
  <OrderList ref="orders" kind="productionOrder">
    <template #related="{ target, blocked }">
      <a-button v-if="canPlan" :disabled="blocked || !available(target)" @click="openPlan(target)">物料计划</a-button>
      <a-button v-if="track.view('orderNo')" :disabled="blocked || !canTrack(target)" @click="openProgress(target)">订单进度</a-button>
      <a-button v-if="tasks.view('productionId')" :disabled="blocked || !target?.id" @click="openTasks(target)">订单任务</a-button>
      <a-button v-if="transfer()" :disabled="blocked || !canIssue(target) || issuing || !!editor?.visible" @click="issue(target)">下达制单</a-button>
    </template>
    <template #more="{ target, targets, blocked, reload }">
      <ProductionFiles :target="target" :targets="targets" :blocked="blocked" @reload="reload" />
      <FinishedHolds :target="target" :blocked="blocked" @reload="reload" />
      <ProductionReview :target="target" :targets="targets" :blocked="blocked" @reload="reload" />
      <BomAdjustment :target="target" :blocked="blocked || issuing || !!editor?.visible" @reload="orders?.reloadOrder(target?.id)" />
      <BatchIssue v-if="batchIssue()" :sources="targets" :blocked="blocked || issuing || !!editor?.visible" @reload="reload" />
      <SuitIssue
        v-if="splitSuit()"
        :source="target"
        :blocked="blocked || !canIssue(target) || issuing || !!editor?.visible"
        @reload="reload"
      />
    </template>
  </OrderList>
  <MpsForm v-if="mounted && transfer()" ref="editor" @reload-list="reloadIssueSource" />
</template>
<script setup lang="ts">
  import { computed, nextTick, ref } from 'vue';
  import MpsForm from '/@/views/business/mps/order/form.vue';
  import SuitIssue from '/@/views/business/mps/order/components/suit-issue.vue';
  import BatchIssue from '/@/views/business/mps/order/components/batch-issue.vue';
  import { useMpsAccess } from '/@/views/business/mps/order/access';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useRouter } from 'vue-router';
  import OrderList from '/@/components/business/order/list.vue';
  import ProductionFiles from './production-files.vue';
  import FinishedHolds from './components/finished-holds.vue';
  import ProductionReview from './production-review.vue';
  import BomAdjustment from './components/bom-adjustment.vue';
  import type { Order } from '/@/api/business/order/order-api';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import { access, canTrack, trackPath } from '/@/api/business/track/track-model';
  import { taskAccess, taskPath } from '/@/api/business/tasks/tasks-model';
  const router = useRouter();
  const user = useUserStore();
  const track = access(user);
  const tasks = taskAccess(user);
  function openTasks(row?: Order) {
    if (tasks.view('productionId') && row?.id) void router.push({ path: taskPath, query: { productionId: row.id } });
  }
  function openProgress(row?: Order) {
    if (track.view('orderNo') && canTrack(row)) void router.push({ path: trackPath, query: { orderId: row?.id } });
  }
  const { transfer, splitSuit, batchIssue } = useMpsAccess();
  const orders = ref<InstanceType<typeof OrderList>>();
  const editor = ref<InstanceType<typeof MpsForm>>();
  const mounted = ref(false);
  const issuing = ref(false);
  let issueSource: { id: Id; session: ReturnType<typeof captureSession> } | undefined;
  function reloadIssueSource() {
    // 制单保存事件携带的是制单主键，生产订单列表仍按发起下达的源单定位。
    if (issueSource && isCurrentSession(issueSource.session)) return orders.value?.reloadOrder(issueSource.id);
  }
  async function issue(row?: Order) {
    if (!canIssue(row) || !row?.id || !transfer() || issuing.value || editor.value?.visible) return;
    const session = captureSession();
    issuing.value = true;
    try {
      mounted.value = true;
      await nextTick();
      if (isCurrentSession(session) && transfer() && canIssue(row)) {
        issueSource = { id: row.id, session };
        await editor.value?.showModal(undefined, row.id);
      }
    } finally {
      issuing.value = false;
    }
  }
  const canPlan = computed(
    () =>
      user.hasPermission('order:materialplan:query') &&
      user.canViewField('productionOrder', 'status') &&
      user.canViewField('productionOrder', 'orderNo') &&
      user.canViewField('materialPlan', 'orderNo')
  );
  const available = (row?: Order) => !!row?.id && ['APPROVED', 'FINANCED'].includes(row.status || '');
  const canIssue = (row?: Order) => available(row) && row?.adjustmentStatus !== 'PENDING';
  function openPlan(row?: Order) {
    if (canPlan.value && available(row)) void router.push({ path: '/business/order/material-plan/list', query: { orderId: row?.id } });
  }
</script>
