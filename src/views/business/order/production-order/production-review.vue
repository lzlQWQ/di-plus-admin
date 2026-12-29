<template>
  <a-button v-if="showReviews" :disabled="blocked || !target?.id" @click="open = true">提交与分区审核</a-button>
  <a-button v-if="showBatch && targets.length > 1" :disabled="!batchReady" :loading="running === 'release'" @click="confirmRelease">
    批量下发 · {{ targets.length }}
  </a-button>
  <a-button v-if="canPrepare" :loading="preparing" :disabled="blocked || !target?.id || !approved" @click="prepare">半成品预留</a-button>
  <a-modal
    v-if="open && target && showReviews"
    open
    title="生产订单 · 提交与分区审核"
    :footer="null"
    :width="680"
    :mask-closable="!busy"
    :closable="!busy"
    @cancel="open = false"
  >
    <a-alert show-icon type="info" message="提交后整单锁定，撤回后可编辑。下发仅记录本系统内已审订单的加工厂流转，不向外部发送消息。" />
    <div class="heading">
      <strong v-if="view('orderNo')">{{ target.orderNo }}</strong>
      <a-tag>{{ statusNames[target.status || ''] }}</a-tag>
      <span v-if="view('factoryId') && target.factoryName">{{ target.factoryName }}</span>
    </div>
    <div v-for="step in steps" :key="step.key" class="review">
      <span>{{ step.title }}</span>
      <a-tag :color="step.active ? 'success' : 'default'">{{ step.active ? '已完成' : '未完成' }}</a-tag>
      <a-popconfirm v-if="step.allowed" :title="'确认' + step.label + '？'" :disabled="!step.enabled || busy" @confirm="run(step.action)">
        <a-button :disabled="!step.enabled || busy" :loading="running === step.action" :danger="step.active" size="small">{{ step.label }}</a-button>
      </a-popconfirm>
      <span v-else>只读</span>
    </div>
  </a-modal>
  <a-modal
    v-if="ready && canPrepare"
    open
    title="半成品预留 · 选择生产配码"
    :ok-button-props="{ disabled: !lineId || blocked }"
    @ok="navigate"
    @cancel="reset"
  >
    <p>选择本单的生产行，进入半成品出库页后选择工票和仓库。草稿占用可用库存，作废草稿释放占用。</p>
    <a-select v-model:value="lineId" show-search option-filter-prop="label" style="width: 100%" :options="options" placeholder="选择生产配码" />
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import { message, Modal } from 'ant-design-vue';
  import { orderApi, statusNames, type Order } from '/@/api/business/order/order-api';
  import { reviewProduction, reviewSteps, type ReviewAction } from '/@/api/business/order/production-files';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  const user = useUserStore();
  const router = useRouter();
  const props = defineProps<{ target?: Order; targets: Order[]; blocked: boolean }>();
  const emit = defineEmits<{ reload: [] }>();
  const view = (key: string) => user.canViewField('productionOrder', key);
  const can = (key: string) => user.hasPermission('order:productionorder:' + key);
  const approved = computed(() => view('status') && ['APPROVED', 'FINANCED'].includes(props.target?.status || ''));
  const showReviews = computed(() => can('query') && view('status') && reviewSteps.some((s) => user.canViewField('productionReview', s.key)));
  const open = ref(false),
    running = ref<ReviewAction>(),
    preparing = ref(false),
    ready = ref(false),
    lineId = ref<string>();
  const options = ref<{ value: string; label: string }[]>([]);
  const busy = computed(() => props.blocked || !!running.value);
  const showBatch = computed(
    () => showReviews.value && can('release') && user.canViewField('productionReview', 'released') && ['partyId', 'factoryId', 'orderNo'].every(view)
  );
  const batchReady = computed(
    () =>
      showBatch.value &&
      !busy.value &&
      props.targets.length > 1 &&
      props.targets.length <= 50 &&
      props.targets.every(
        (r) => r.id && r.version != null && ['APPROVED', 'FINANCED'].includes(r.status || '') && r.productionReview?.released === false
      )
  );
  function confirmRelease() {
    if (!batchReady.value) return;
    const session = captureSession(),
      token = sequence;
    const summary = () => JSON.stringify(props.targets.map((r) => [r.id, r.version, r.orderNo]));
    const expected = summary();
    Modal.confirm({
      title: '确认批量下发 ' + props.targets.length + ' 张生产订单？',
      content: props.targets.map((r) => r.orderNo).join('、') + '。仅做系统内流转，任一失败整批回滚。',
      okText: '批量下发',
      async onOk() {
        if (sequence !== token || !isCurrentSession(session) || !batchReady.value || expected !== summary()) {
          message.warning('选择或权限已变化，请重新核对');
          return;
        }
        running.value = 'release';
        try {
          await reviewProduction('release', props.targets[0], props.targets.slice(1));
          if (sequence === token && isCurrentSession(session)) {
            message.success('生产订单已批量下发');
            emit('reload');
          }
        } finally {
          running.value = undefined;
        }
      },
    });
  }
  const steps = computed(() => {
    const values = props.target?.productionReview;
    const draft = props.target?.status === 'DRAFT';
    return reviewSteps
      .filter((s) => user.canViewField('productionReview', s.key) && typeof values?.[s.key] === 'boolean')
      .map((s) => {
        const active = !!values?.[s.key],
          action = active ? s.undo : s.approve;
        const enabled = s.key === 'released' ? approved.value : !values?.released && (draft || (s.key !== 'submitted' && approved.value));
        return { ...s, active, action, allowed: can(action), enabled, label: active ? s.disable : s.enable };
      });
  });
  const canPrepare = computed(
    () =>
      can('query') &&
      can('transfer') &&
      view('status') &&
      view('lines') &&
      ['pieces:stock:query', 'pieces:stock:semiOut', 'cutting:plan:query', 'basic:warehouse:query'].every((k) => user.hasPermission(k)) &&
      ['ticketId', 'warehouseId', 'quantity'].every((k) => user.canViewField('pieceStock', k) && user.canEditField('pieceStockCreate', k)) &&
      ['itemId', 'itemCode', 'sizeName', 'po', 'color'].every((k) => user.canViewField('productionOrderLine', k))
  );
  let sequence = 0;
  function reset() {
    sequence++;
    open.value = ready.value = false;
    options.value = [];
    lineId.value = undefined;
  }
  watch([() => props.target, () => user.permissionVersion, () => user.fieldPermissionMap, () => user.loginStamp], reset);
  onBeforeUnmount(reset);
  async function run(action: ReviewAction) {
    if (!open.value || busy.value || !props.target?.id || !steps.value.some((s) => s.action === action && s.enabled && s.allowed)) return;
    const token = ++sequence,
      session = captureSession();
    running.value = action;
    try {
      await reviewProduction(action, props.target);
      if (token === sequence && isCurrentSession(session)) {
        message.success('生产订单状态已更新');
        reset();
        emit('reload');
      }
    } finally {
      running.value = undefined;
    }
  }
  async function prepare() {
    const row = props.target;
    if (!row?.id || preparing.value || !canPrepare.value || !approved.value || busy.value) return;
    const token = ++sequence,
      session = captureSession();
    preparing.value = true;
    try {
      const { data } = await orderApi('productionOrder').detail(row.id);
      if (token !== sequence || !isCurrentSession(session) || !canPrepare.value) return;
      if (data.version !== row.version || data.id !== row.id) return message.warning('生产单已更新，请刷新列表');
      options.value = (data.lines || []).flatMap((l, index) =>
        l.id && l.itemId && l.itemCode ? [{ value: l.id, label: [index + 1, l.itemCode, l.po, l.color, l.sizeName].filter(Boolean).join(' · ') }] : []
      );
      if (!options.value.length) return message.warning('没有可见的生产配码');
      ready.value = true;
    } finally {
      preparing.value = false;
    }
  }
  function navigate() {
    if (!ready.value || !canPrepare.value || !approved.value || busy.value || !options.value.some((o) => o.value === lineId.value)) return;
    void router.push({ path: '/business/pieces/stock/list', query: { productionLineId: lineId.value } });
    reset();
  }
</script>
<style scoped>
  .heading,
  .review {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 10px 0;
    flex-wrap: wrap;
  }
  .review {
    border-top: 1px solid var(--di-border, #ddd);
  }
  .review > span:first-child {
    flex: 1;
    min-width: 8em;
  }
</style>
