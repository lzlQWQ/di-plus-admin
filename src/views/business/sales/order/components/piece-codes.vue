<template>
  <a-button v-if="allowed" :disabled="disabled || order?.status !== 'APPROVED'" @click="open">订单件码</a-button>
  <a-modal
    :open="!!current"
    :closable="!busy"
    :keyboard="!busy"
    :mask-closable="false"
    :title="'订单件码 · ' + (current?.number || '')"
    :width="760"
    @cancel="close"
  >
    <a-space direction="vertical" class="code-area" :size="14">
      <a-alert
        type="info"
        show-icon
        message="在配货或出库前，按订单行预发商品唯一码。"
        description="整单最多 5000 件。销售出库创建装箱计划后，系统按对应订单行依次领码。已领用的件码请在成品装箱与稽查中查看。"
      />
      <a-alert v-if="uncertain" type="warning" message="提交结果未确认，请刷新销售订单后重新核对件码。" />
      <template v-if="can('previewCodes')">
        <a-spin :spinning="busy">
          <div v-if="labels.length" class="label-grid">
            <section v-for="label in pageLabels" :key="label.pieceCode" class="label">
              <QRCode :value="label.pieceCode" type="svg" :bordered="false" color="#000" bg-color="#fff" :size="100" />
              <div>
                <strong>{{ label.pieceCode }}</strong>
                <div>第 {{ label.seq }} 行 · {{ label.sku }}</div>
              </div>
            </section>
          </div>
          <a-empty v-else-if="!busy" description="当前没有待装件码" />
        </a-spin>
        <div v-if="labels.length" class="query-table-page">
          <span class="record-count">待装 {{ labels.length }} 件</span>
          <a-pagination v-model:current="page" :page-size="PAGE_SIZE" :total="labels.length" size="small" :show-size-changer="false" />
        </div>
      </template>
    </a-space>
    <template #footer>
      <a-space wrap class="actions">
        <a-button :disabled="busy" @click="close">关闭</a-button>
        <a-button v-if="can('issueCodes') && view('used')" type="primary" :loading="busy" :disabled="uncertain || !!labels.length" @click="submit(true)">
          按订单数量预发
        </a-button>
        <a-popconfirm v-if="can('discardCodes')" title="确认作废此订单全部尚未领用的件码？已领用的件码不受影响。" @confirm="submit(false)">
          <a-button danger :disabled="busy || uncertain || (can('previewCodes') && !labels.length)">作废待装件码</a-button>
        </a-popconfirm>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { QRCode, message } from 'ant-design-vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { salesApi } from '/@/api/business/sales/order/order-api';
  import type { SalesOrder } from '/@/api/business/sales/order/order-model';
  import { useSalesAccess } from '/@/views/business/sales/order/access';

  const props = defineProps<{ order?: SalesOrder; disabled: boolean }>();
  const emit = defineEmits(['reloadList']);
  const { can, view } = useSalesAccess();
  const user = useUserStore();
  const allowed = computed(
    () =>
      (can('previewCodes') || can('discardCodes') || (can('issueCodes') && view('used'))) &&
      user.hasPermission('stock:packing:query') &&
      ['pieces', 'pieceCode', 'sku', 'quantity'].every((field) => user.canViewField('stockPacking', field)) &&
      ['status', 'number', 'customerId', 'skuId', 'quantity', 'lineClosed'].every(view)
  );
  const current = ref<SalesOrder>();
  const busy = ref(false);
  const uncertain = ref(false);
  const labels = ref<{ seq: number; sku: string; pieceCode: string }[]>([]);
  const page = ref(1);
  const pageLabels = computed(() => labels.value.slice((page.value - 1) * PAGE_SIZE, page.value * PAGE_SIZE));
  let generation = 0;
  function close() {
    generation++;
    current.value = undefined;
    busy.value = false;
    uncertain.value = false;
    labels.value = [];
    page.value = 1;
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], close);
  async function open() {
    if (!allowed.value || busy.value || props.disabled || props.order?.status !== 'APPROVED') return;
    const token = ++generation;
    const session = captureSession();
    current.value = props.order;
    if (!can('previewCodes')) return;
    busy.value = true;
    try {
      const { data } = await salesApi.pieceCodes(props.order.id);
      if (token === generation && isCurrentSession(session)) labels.value = data;
    } catch (error) {
      if (token === generation) close();
      throw error;
    } finally {
      if (token === generation) busy.value = false;
    }
  }
  async function submit(issue: boolean) {
    if (!allowed.value || !current.value || busy.value || uncertain.value || !can(issue ? 'issueCodes' : 'discardCodes')) return;
    busy.value = true;
    const token = generation;
    const session = captureSession();
    try {
      await (issue ? salesApi.issueCodes(current.value) : salesApi.discardCodes(current.value));
      if (token !== generation || !isCurrentSession(session)) return;
      message.success(issue ? '订单件码已生成' : '未领用件码已作废');
      close();
      emit('reloadList');
    } catch (error) {
      const replied = error && typeof error === 'object' && (('status' in error && 'data' in error) || ('response' in error && error.response));
      if (token === generation && !replied) {
        uncertain.value = true;
        emit('reloadList');
      }
      throw error;
    } finally {
      if (token === generation) busy.value = false;
    }
  }
</script>
<style scoped>
  .code-area,
  .actions {
    width: 100%;
  }
  .actions {
    justify-content: flex-start;
  }
  .label-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
    gap: 12px;
    max-height: 52vh;
    overflow: auto;
  }
  .label {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 10px;
    overflow-wrap: anywhere;
    border: 1px solid var(--di-line);
    border-radius: 6px;
  }
</style>
