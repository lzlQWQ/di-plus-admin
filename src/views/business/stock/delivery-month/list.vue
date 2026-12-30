<template>
  <a-alert v-if="!allowed" message="请核对送货月结、面辅料送货单查询和月份查看权限" type="warning" show-icon />
  <section v-else>
    <a-form class="query-form" @submit="refresh">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item" label="送货月份">
          <a-date-picker v-model:value="month" picker="month" value-format="YYYY-MM" :allow-clear="false" :disabled="busy"
            :disabled-date="future" @change="refresh" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading" :disabled="saving"><SearchOutlined />查询</a-button>
            <a-button :disabled="busy" @click="reset"><ReloadOutlined />重置</a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('close')" type="primary" :disabled="!eligible('close')" @click="confirm('close')">月结</a-button>
          <a-button v-if="can('reopen')" danger :disabled="!eligible('reopen')" @click="confirm('reopen')">反月结</a-button>
          <span role="status">{{ hint }}</span>
        </div>
      </div>
      <a-alert v-if="failed" message="送货期间读取失败，请核对当前权限或刷新重试" type="error" show-icon />
      <a-descriptions v-if="status" bordered size="small" :column="{ xs: 1, sm: 2, lg: 4 }" class="delivery-period">
        <a-descriptions-item label="送货月份">{{ status.month }}</a-descriptions-item>
        <a-descriptions-item v-if="view('closed')" label="状态">{{ status.closed ? '已月结' : '未月结' }}</a-descriptions-item>
        <a-descriptions-item v-if="view('closed')" label="已结至">{{ status.latest || '尚未月结' }}</a-descriptions-item>
        <a-descriptions-item v-if="view('count')" label="有效送货单数">{{ status.count ?? '—' }}</a-descriptions-item>
      </a-descriptions>
      <p>按面料和辅料送货单的业务日期整月结账。有效单数包含草稿，月结前须先审核或作废。只能反结最后已结月。</p>
      <p>关期后禁止补录、改期、签收或冲销该期间的送货单。收货和实际入库仍按各自业务规则办理。</p>
      <template v-if="status && view('history') && view('closed')">
        <h4>最近送货月结记录</h4>
        <a-empty v-if="!status.history?.length" description="暂无月结记录" />
        <div v-for="(entry, index) in status.history" :key="index"><time>{{ entry.time }}</time> {{ entry.operation }}</div>
      </template>
    </a-card>
  </section>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import dayjs, { type Dayjs } from 'dayjs';
  import { deliveryMonthApi, type DeliveryStatus } from '/@/api/business/stock/delivery-month-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';

  defineOptions({ name: 'StockDeliveryMonth' });
  type Action = 'close' | 'reopen';
  const user = useUserStore();
  const view = (key: string) => user.canViewField('stockDeliveryMonth', key);
  const allowed = computed(() => user.permissionsReady && view('month') &&
    ['stock:deliveryMonth:query', 'supply:fabricdelivery:query', 'supply:accessorydelivery:query'].every((key) => user.hasPermission(key)));
  const can = (action: Action) => allowed.value && view('closed') && user.hasPermission('stock:deliveryMonth:' + action);
  const defaultMonth = () => dayjs().subtract(1, 'month').format('YYYY-MM');
  const future = (date: Dayjs) => date.isAfter(dayjs(), 'month');
  const month = ref(defaultMonth());
  const status = ref<DeliveryStatus>();
  const failed = ref(false);
  const loading = ref(false);
  const saving = ref(false);
  const busy = computed(() => loading.value || saving.value);
  const hint = computed(() => {
    if (loading.value) return '正在核对送货期间…';
    if (saving.value) return '正在更新送货期间…';
    const row = status.value;
    if (!row || row.month !== month.value || !view('closed')) return '';
    if (row.month > defaultMonth()) return '本月仅可查询，次月起可月结';
    if (row.closed) return can('reopen') && row.latest !== row.month ? '只能反结最后已结月' : '';
    if (!can('close')) return '';
    if (row.latest) return '下一结账月 ' + dayjs(row.latest + '-01').add(1, 'month').format('YYYY-MM');
    return emptyFirstMonth(row) ? '本月无有效送货单，不能首次月结' : '首次月结请从首张有效送货单所在月开始';
  });
  let generation = 0;
  let dialog: ReturnType<typeof Modal.confirm> | undefined;

  function invalidate() {
    generation++;
    dialog?.destroy();
    dialog = undefined;
    status.value = undefined;
    saving.value = false;
    loading.value = false;
    failed.value = false;
  }
  function reset() {
    month.value = defaultMonth();
    void refresh();
  }
  async function refresh() {
    if (saving.value || !allowed.value) return;
    invalidate();
    const token = generation;
    loading.value = true;
    try {
      const { data } = await deliveryMonthApi.status(month.value);
      if (token === generation && data.month === month.value) status.value = data;
    } catch (error) {
      if (token === generation) {
        failed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  function emptyFirstMonth(row: DeliveryStatus) {
    return !row.latest && view('count') && row.count === 0;
  }
  function eligible(action: Action) {
    const row = status.value;
    if (!row || row.month !== month.value || !can(action) || busy.value || row.month > defaultMonth()) return false;
    if (action === 'reopen') return row.closed === true && row.latest === row.month;
    return row.closed === false && !emptyFirstMonth(row) &&
      (!row.latest || dayjs(row.latest + '-01').add(1, 'month').format('YYYY-MM') === row.month);
  }
  function confirm(action: Action) {
    if (dialog || !eligible(action) || !status.value) return;
    const { month: target, version } = status.value;
    const token = generation;
    const session = captureSession();
    const current = () => generation === token && isCurrentSession(session);
    const label = action === 'close' ? '送货月结' : '送货反月结';
    const prompt: ReturnType<typeof Modal.confirm> = Modal.confirm({
      title: '确认' + target + ' ' + label + '？',
      content: action === 'close' ? '本公司面料和辅料送货将一并关期。' : '本月面料和辅料送货将重新开放。',
      cancelText: '取消', okText: '确认' + label, okType: action === 'close' ? 'primary' : 'danger',
      afterClose: () => { if (dialog === prompt) dialog = undefined; },
      async onOk() {
        if (dialog !== prompt || !current() || !eligible(action)) return;
        saving.value = true;
        try {
          await deliveryMonthApi[action]({ month: target, version });
          if (current()) message.success(label + '成功');
        } catch (error) {
          if (current()) errorReporter.captureError(error);
        } finally {
          if (current()) {
            dialog = undefined;
            saving.value = false;
            void refresh();
          }
        }
      },
    });
    dialog = prompt;
  }
  watch([allowed, () => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], () => {
    invalidate();
    if (allowed.value) reset();
  }, { immediate: true });
  onBeforeUnmount(invalidate);
</script>

<style scoped>
  .delivery-period {
    margin-bottom: 12px;
  }
</style>
