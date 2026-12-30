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
      <ReferenceValues
        v-if="current?.id" source="salesOrder" label="销售订单" :id="current.id"
        :enabled="allowed && !uncertain && !readIssue && view('number')"
      />
      <a-alert
        type="info"
        show-icon
        message="在配货或出库前，按订单行预发商品唯一码。"
        description="整单最多 5000 件。销售出库创建装箱计划后，系统按对应订单行依次领码。已领用的件码请在成品装箱与稽查中查看。"
      />
      <a-alert v-if="uncertain" type="warning" message="提交结果未确认，请刷新销售订单后重新核对件码。" />
      <p v-if="readIssue" role="alert">{{ readIssue }}</p>
      <p v-else-if="issued && !can('previewCodes')" role="status">订单件码已生成，当前账号无权预览。</p>
      <template v-if="!readIssue && can('previewCodes')">
        <a-spin :spinning="busy">
          <div v-if="labels.length" class="label-grid">
            <section v-for="label in pageLabels" :key="label.pieceCode" class="label">
              <QRCode :value="label.pieceCode" type="svg" :bordered="false" color="#000" bg-color="#fff" :size="100" />
              <div>
                <strong>{{ label.pieceCode }}</strong>
                <div>第 {{ label.seq }} 行 · {{ label.sku }}</div>
                <div v-for="field in skuFields" :key="field.key" class="label-field">
                  {{ field.title }} {{ field.companyDisplay(label) }}
                </div>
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
        <a-button v-if="can('issueCodes') && view('used')" type="primary" :loading="busy" :disabled="uncertain || issued || !!readIssue || !!labels.length" @click="submit(true)">
          按订单数量预发
        </a-button>
        <a-popconfirm v-if="can('discardCodes')" title="确认作废此订单全部尚未领用的件码？已领用的件码不受影响。" @confirm="submit(false)">
          <a-button danger :disabled="busy || uncertain || !!readIssue || (can('previewCodes') && !labels.length)">作废待装件码</a-button>
        </a-popconfirm>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { QRCode, message } from 'ant-design-vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { salesApi } from '/@/api/business/sales/order/order-api';
  import type { SalesOrder, SalesPieceCode } from '/@/api/business/sales/order/order-model';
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
  const issued = ref(false);
  const readIssue = ref('');
  const labels = ref<SalesPieceCode[]>([]);
  const page = ref(1);
  const pageLabels = computed(() => labels.value.slice((page.value - 1) * PAGE_SIZE, page.value * PAGE_SIZE));
  const { columns: skuFields } = useReferenceFields<SalesPieceCode>({
    source: 'productBarcode', label: '销售规格', slot: 'pieceSku', view: 'detail',
    enabled: () => !!current.value && allowed.value && can('previewCodes') && !uncertain.value && !readIssue.value &&
      pageLabels.value.some((label) => !!label.skuId),
    rows: () => pageLabels.value,
    id: (label) => label.skuId,
  });
  let generation = 0;
  function close() {
    generation++;
    current.value = undefined;
    busy.value = false;
    uncertain.value = false;
    issued.value = false;
    readIssue.value = '';
    labels.value = [];
    page.value = 1;
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, allowed], close);
  onBeforeUnmount(close);
  async function open() {
    if (!allowed.value || current.value || busy.value || props.disabled || props.order?.status !== 'APPROVED') return;
    const token = ++generation;
    const session = captureSession();
    current.value = props.order;
    if (!can('previewCodes')) return;
    busy.value = true;
    try {
      const { data } = await salesApi.pieceCodes(props.order.id);
      if (token === generation && isCurrentSession(session) && allowed.value && can('previewCodes')) labels.value = data;
    } catch (error) {
      if (token === generation) close();
      throw error;
    } finally {
      if (token === generation) busy.value = false;
    }
  }
  async function submit(issue: boolean) {
    const order = current.value;
    if (!allowed.value || order?.status !== 'APPROVED' || busy.value || uncertain.value || readIssue.value ||
      !can(issue ? 'issueCodes' : 'discardCodes') || (issue && (!view('used') || issued.value || labels.value.length))) return;
    busy.value = true;
    const token = generation;
    const session = captureSession();
    const active = () => token === generation && isCurrentSession(session) && allowed.value;
    const blockPreview = () => {
      readIssue.value = '订单件码已生成，最新订单或件码读取失败。请关闭后重新查询。';
      labels.value = [];
      current.value = { id: order.id, version: order.version };
      emit('reloadList', order.id);
    };
    try {
      const response = await (issue ? salesApi.issueCodes(order) : salesApi.discardCodes(order));
      if (!active()) return;
      if (issue) {
        issued.value = true;
        if (response?.data !== order.id) return blockPreview();
        const { data } = await salesApi.detail(order.id);
        if (!active()) return;
        if (data?.id !== order.id || !Number.isSafeInteger(data.version) || data.version <= order.version ||
          data.status !== 'APPROVED') return blockPreview();
        current.value = data;
        if (can('previewCodes')) {
          const result = await salesApi.pieceCodes(order.id);
          if (!active()) return;
          if (!can('previewCodes') || !Array.isArray(result?.data)) return blockPreview();
          labels.value = result.data;
        }
        message.success('订单件码已生成');
        emit('reloadList', order.id);
        return;
      }
      message.success('未领用件码已作废');
      close();
      emit('reloadList');
    } catch (error) {
      if (!active()) return;
      if (issued.value && issue) return blockPreview();
      const { code } = readSaveFailure(error);
      if (code === 30005 || (error as { response?: { status?: number } })?.response?.status === 403) {
        labels.value = [];
        current.value = { id: order.id, version: order.version };
        readIssue.value = '件码权限已变化，请关闭后重新查询。';
        emit('reloadList', order.id);
        return;
      }
      if (code == null || code === 30004 || code === 30038) {
        uncertain.value = true;
        emit('reloadList', order.id);
      }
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
  .label-field {
    font-size: 12px;
    line-height: 1.6;
    white-space: pre-wrap;
    color: var(--di-secondary);
  }
</style>
