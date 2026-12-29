<template>
  <a-modal open title="派工计价" :width="620" :mask-closable="false" :closable="!busy" :keyboard="!busy" @cancel="close">
    <p>规格 {{ label }}</p>
    <a-alert v-if="blocked" type="warning" message="请关闭并重新打开核对当前计价结果" show-icon />
    <a-form layout="vertical" :disabled="busy || blocked">
      <a-form-item v-if="readable" label="物流派工单">
        <a-select v-model:value="dispatchId" placeholder="可只试算，输入单号查找可关联派工单" show-search allow-clear :filter-option="false"
          :options="documents" :loading="finding" @search="findDispatch" @change="loadCharge" />
      </a-form-item>
      <a-alert v-if="stored && stored.skuId !== row.id" type="warning" message="此单已使用其他规格计价，请从对应规格查询" />
      <template v-else-if="stored">
        <p>已确认计价，数量 {{ displayDecimal(stored.quantity) }}</p>
      </template>
      <template v-else>
        <a-form-item label="适用车间仓库">
          <a-select v-model:value="warehouseId" placeholder="选择启用的仓库" show-search option-filter-prop="label" :options="warehouses" />
        </a-form-item>
        <a-row :gutter="12">
          <a-col :xs="24" :sm="12">
            <a-form-item label="派工类型">
              <a-input v-model:value.trim="dispatchType" :maxlength="50" placeholder="与价格系数中填写的类型一致" />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="计价数量">
              <DecimalNumber v-model:value="quantity" :controls="false" placeholder="大于 0，最多 6 位小数" style="width: 100%" />
            </a-form-item>
          </a-col>
        </a-row>
        <p>调整单价 = 已审核出货价 ×（1 + 系数）。按当前款号分类和数量匹配，数量不含下限、包含上限。</p>
      </template>
    </a-form>
    <a-descriptions v-if="result" bordered size="small" :column="2">
      <a-descriptions-item label="出货价">{{ displayDecimal(result.basePrice) }}</a-descriptions-item>
      <a-descriptions-item label="系数">{{ displayDecimal(result.multiple) }}</a-descriptions-item>
      <a-descriptions-item label="调整单价">{{ displayDecimal(result.adjustPrice) }}</a-descriptions-item>
      <a-descriptions-item label="计价金额">{{ displayDecimal(result.amount) }}</a-descriptions-item>
    </a-descriptions>
    <template #footer>
      <a-space wrap style="display: flex">
        <a-button :disabled="busy" @click="close">关闭</a-button>
        <a-button v-if="!stored" :disabled="busy || blocked || !lookup" @click="execute('quote')">试算</a-button>
        <a-button v-if="!stored && mayCharge" type="primary" :disabled="busy || blocked || !preview || !editable" @click="execute('charge')">确认计价</a-button>
        <a-popconfirm v-if="stored?.skuId === row.id && mayReverse" title="确认撤销该派工单的计价？" @confirm="execute('reverse')">
          <a-button danger :disabled="busy || blocked || !editable">撤销计价</a-button>
        </a-popconfirm>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { priceRatioApi, type Quote, type Charge, type RatioLookup } from '/@/api/business/product/price-ratio/price-ratio-api';
  import { warehouseApi } from '/@/api/business/basic/warehouse/warehouse-api';
  import { transportApi } from '/@/api/business/stock/transport/transport-api';
  import type { SkuRecord } from '/@/api/business/product/sku-model';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ row: SkuRecord; label: string }>();
  const emit = defineEmits<{ close: [] }>();
  const user = useUserStore();
  const session = captureSession();
  const readable = computed(() => user.hasPermission('stock:transport:query') && user.canViewField('productPriceRatio', 'dispatchId')
    && ['kind', 'number', 'status'].every((field) => user.canViewField('stockTransport', field)));
  const mayCharge = computed(() => readable.value && user.hasPermission('product:priceRatio:charge') && user.hasPermission('stock:transport:update')
    && ['dispatchId', 'quantity', 'skuId'].every((field) => user.canEditField('productPriceRatioCreate', field)));
  const mayReverse = computed(() => readable.value && user.hasPermission('product:priceRatio:uncharge') && user.hasPermission('stock:transport:update'));
  const warehouses = ref<{ value: Id; label?: string }[]>([]);
  const documents = ref<{ value: Id; label?: string; status?: string }[]>([]);
  const warehouseId = ref<Id>();
  const dispatchId = ref<Id>();
  const dispatchType = ref('');
  const quantity = ref<string | null>(null);
  const status = ref<string>();
  const preview = ref<Quote>();
  const stored = ref<Charge>();
  const busy = ref(false);
  const finding = ref(false);
  const blocked = ref(false);
  let search = 0;
  let active = true;
  const current = () => active && isCurrentSession(session);
  const editable = computed(() => !!dispatchId.value && ['DRAFT', 'SUBMITTED'].includes(status.value || ''));
  const result = computed(() => (stored.value ? (stored.value.skuId === props.row.id ? stored.value : undefined) : preview.value));
  const lookup = computed<RatioLookup | undefined>(() => warehouseId.value && quantity.value && dispatchType.value
    ? { warehouseId: warehouseId.value, dispatchType: dispatchType.value, quantity: quantity.value, skuId: props.row.id, skuVersion: props.row.version }
    : undefined);
  watch([warehouseId, dispatchType, quantity], () => { preview.value = undefined; });
  function close() {
    if (!busy.value) emit('close');
  }
  function report(error: unknown) {
    if (current() && !isStaleSessionError(error)) errorReporter.captureError(error);
  }
  async function findDispatch(keyword = '') {
    if (!readable.value) return;
    const token = ++search;
    finding.value = true;
    try {
      const { data } = await transportApi.page({ kind: 'DISPATCH', pageNum: 1, pageSize: PAGE_SIZE, number: keyword || undefined });
      if (current() && token === search) documents.value = data.list.filter((item) => item.number).map((item) => ({
        value: item.id, label: item.number, status: item.status,
      }));
    } catch (error) {
      report(error);
    } finally {
      if (token === search) finding.value = false;
    }
  }
  async function loadCharge() {
    stored.value = undefined;
    preview.value = undefined;
    status.value = documents.value.find((item) => item.value === dispatchId.value)?.status;
    if (!readable.value || !dispatchId.value) return;
    busy.value = true;
    try {
      const { data } = await priceRatioApi.readCharge(dispatchId.value);
      if (current()) stored.value = data ?? undefined;
    } catch (error) {
      blocked.value = true;
      report(error);
    } finally {
      busy.value = false;
    }
  }
  async function execute(action: 'quote' | 'charge' | 'reverse') {
    if (busy.value || blocked.value || !current()) return;
    busy.value = true;
    try {
      const order = dispatchId.value;
      if (action === 'quote') {
        preview.value = undefined;
        if (lookup.value) preview.value = (await priceRatioApi.quote(lookup.value)).data;
        return;
      }
      if (!order || !editable.value) return;
      if (action === 'charge') {
        if (!lookup.value || !mayCharge.value || !preview.value || stored.value) return;
        await priceRatioApi.charge(order, lookup.value);
      } else {
        if (!mayReverse.value || stored.value?.skuId !== props.row.id) return;
        await priceRatioApi.uncharge(order, stored.value.id);
      }
      if (!current()) return;
      message.success(action === 'charge' ? '已确认派工计价' : '已撤销派工计价');
      emit('close');
    } catch (error) {
      if (action !== 'quote') blocked.value = true;
      report(error);
    } finally {
      busy.value = false;
    }
  }
  onMounted(async () => {
    void findDispatch();
    try {
      const { data } = await warehouseApi.queryTree({ purpose: 'material' });
      if (current()) warehouses.value = data.filter((item) => item.name).map((item) => ({ value: item.id, label: item.name }));
    } catch (error) {
      report(error);
    }
  });
  onBeforeUnmount(() => { active = false; });
</script>
