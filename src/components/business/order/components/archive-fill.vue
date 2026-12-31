<template>
  <a-button v-if="canOpen" type="link" size="small" :disabled="busy" @click="open">档案带入</a-button>
  <a-button v-if="canAddress" type="link" size="small" :disabled="busy || loading" @click="offerAddress()">带入地址条款</a-button>
  <a-modal v-if="visible" :open="visible" :width="720" :title="fromAddress ? '从供应商地址带入合同条款' : '从档案带入单头'" @cancel="close">
    <div class="fill">
      <a-select v-if="styles.length > 1" v-model:value="styleId" :options="styles" allow-clear :placeholder="production ? '选择本单款号' : '选择本单物料以查看其供应商'" @change="load" />
      <a-typography-text type="secondary">默认只补空白。勾选已有值后可替换，保存单据时生效。</a-typography-text>
      <a-spin :spinning="loading">
        <div v-if="rows.length" class="choices">
          <div v-for="row in rows" :key="row.field" class="entry">
            <a-checkbox v-model:checked="row.selected">{{ row.field === 'partyId' ? '供应商' : labels[row.field] }}</a-checkbox>
            <span>{{ row.previous }}</span>
            <span>→</span>
            <strong>{{ row.text }}</strong>
            <a-typography-text type="secondary">{{ row.source }}</a-typography-text>
          </div>
        </div>
        <a-empty v-else :description="loading ? '正在核对来源' : '没有可带入的差异，请核对来源资料和权限'" />
      </a-spin>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="close">取消</a-button>
        <a-button type="primary" :disabled="loading || busy || !selected.length" @click="apply">
          {{ replacing ? '确认替换并带入' : '带入所选' }}（{{ selected.length }}）
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { canReadItem } from '/@/api/business/product/item/item-stage';
  import Decimal from 'decimal.js';
  import { computed, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { basicCovenantApi } from '/@/api/business/basic/covenant/covenant-api';
  import { customerApi } from '/@/api/business/customer/customer-api';
  import { supplierApi } from '/@/api/business/partner/supplier/supplier-api';
  import { partnerSupplierAddressApi } from '/@/api/business/partner/supplier-address/supplier-address-api';
  import type { PartnerSupplierAddressVO } from '/@/api/business/partner/supplier-address/supplier-address-model';
  import { basicCurrencyApi } from '/@/api/business/basic/currency/currency-api';
  import { materialAccessoryApi, materialItemApi } from '/@/api/business/material/item/item-api';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { labels, type Order, type Line } from '/@/api/business/order/order-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { addressContract, contractSuggestions, previewFill, styleSuggestions, type FillRow, type Suggestion } from './archive-fill';

  const props = defineProps<{
    order: Order;
    production: boolean;
    fabric: boolean;
    purchaseTitle?: string;
    busy: boolean;
    partyAccess: boolean;
    addressAccess?: boolean;
    itemAccess: boolean;
    itemLabel: (line: Line) => string;
    writable: (k: string) => boolean;
  }>();
  const emit = defineEmits<{ apply: [rows: FillRow[]] }>();
  const user = useUserStore();
  const view = (r: string, k: string) => user.canViewField(r, k);
  const visible = ref(false), loading = ref(false);
  const rows = ref<FillRow[]>([]);
  const selected = computed(() => rows.value.filter((row) => row.selected));
  const replacing = computed(() => selected.value.some((row) => row.replace));
  const party = computed(() => props.partyAccess ? props.order.partyId : undefined);
  const styleId = ref<string>();
  const materialSource = computed(() => props.fabric ? 'materialItem' : 'materialAccessory');
  const maySuggestSupplier = computed(() =>
    !props.production && !props.order.partyId && props.partyAccess && props.writable('partyId') &&
    view(materialSource.value, 'supplierName') && view(materialSource.value, 'disabledFlag')
  );
  const styles = computed(() => {
    const ids = new Map<string, string>();
    if ((props.production || maySuggestSupplier.value) && props.itemAccess) {
      for (const row of props.order.lines ?? []) {
        if (row.itemId && props.itemLabel(row)) ids.set(row.itemId, props.itemLabel(row));
      }
    }
    return Array.from(ids, ([value, label]) => ({ value, label }));
  });
  const canOpen = computed(() => !!party.value || styles.value.length > 0);
  const canAddress = computed(() => !!props.purchaseTitle && !!props.order.supplierAddressId && !!props.order.partyId &&
    props.addressAccess && props.writable('covenantId') && user.hasPermission('basic:covenant:query') &&
    ['covenantName', 'disabledFlag'].every((k) => view('partnerSupplierAddress', k)) && view('basicCovenant', 'disabledFlag'));
  const fromAddress = ref(false);
  let generation = 0;
  let baseline = new Map<keyof Order, unknown>();
  let session: ReturnType<typeof captureSession>;
  function close() {
    generation++;
    fromAddress.value = false;
    loading.value = false;
    visible.value = false;
    rows.value = [];
  }
  watch([() => props.order, party, () => props.order.supplierAddressId, () => user.permissionVersion, () => styles.value.map((s) => s.value).join(',')], close);
  async function offerAddress(selected?: PartnerSupplierAddressVO) {
    if (!canAddress.value || !props.purchaseTitle || !props.order.supplierAddressId || props.busy || visible.value) return;
    session = captureSession();
    const token = ++generation;
    const active = () => token === generation && canAddress.value && !props.busy && isCurrentSession(session);
    loading.value = true;
    try {
      const address = selected ?? (await partnerSupplierAddressApi.queryDetail(props.order.supplierAddressId)).data;
      if (!active()) return;
      const id = addressContract(props.order, address, view);
      const clause = id ? (await basicCovenantApi.queryDetail(id)).data : undefined;
      if (!active()) return;
      const preview = id && clause ? previewFill(props.order,
        contractSuggestions(id, props.purchaseTitle, clause, view, '供应商地址'), props.writable) : [];
      if (!preview.length) {
        if (!selected) message.info('该地址没有适用且可带入的条款差异，请核对条款类型、启用状态和权限');
        return;
      }
      if (preview.some((entry) => entry.field === 'covenantId' && entry.replace)) {
        for (const entry of preview) entry.selected = false;
      }
      baseline = new Map([...preview.map((entry) => entry.field), 'covenantId' as const].map((key) => [key, props.order[key]]));
      rows.value = preview;
      fromAddress.value = true;
      visible.value = true;
    } catch (error) {
      if (active() && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  defineExpose({ offerAddress });
  function open() {
    session = captureSession();
    styleId.value = styles.value.length === 1 ? styles.value[0].value : undefined;
    visible.value = true;
    void load();
  }
  async function load() {
    const token = ++generation;
    loading.value = true;
    rows.value = [];
    const candidates: Suggestion[] = [];
    const add = (field: keyof Order, value?: string | null, text = value, source = props.production ? '客户' : '供应商') => {
      if (value && text && props.writable(field)) candidates.push({ field, value, text, source });
    };
    const active = () => token === generation && visible.value && isCurrentSession(session);
    try {
      let id = party.value;
      if (!id && maySuggestSupplier.value && styleId.value && styles.value.some((s) => s.value === styleId.value)) {
        const api = props.fabric ? materialItemApi : materialAccessoryApi;
        const { data } = await api.queryDetail(styleId.value);
        if (!active()) return;
        if (data.id === styleId.value && data.disabledFlag === false && data.supplierId && data.supplierName) {
          id = data.supplierId;
        }
      }
      let currency: string | undefined, rate: string | undefined;
      if (id && props.production) {
        const { data } = await customerApi.queryDetail(id);
        if (!active()) return;
        if (data.id === id && data.status === 1) {
          if (view('customer', 'contactName')) add('contactName', data.contactName);
          if (view('customer', 'contactPhone')) add('phone', data.contactPhone);
          if (view('customer', 'deliveryAddress')) add('deliveryAddress', data.deliveryAddress);
          if (view('customer', 'salesmanUserId') && data.salesmanName) add('salesmanId', data.salesmanUserId, data.salesmanName);
          if (view('customer', 'defaultCurrencyId')) currency = data.defaultCurrencyId ?? undefined;
        }
      }
      if (id && !props.production) {
        const { data } = await supplierApi.queryDetail(id);
        if (!active()) return;
        if (data.id === id && data.status === 1) {
          if (!party.value && data.name) add('partyId', id, data.name, '物料档案');
          if (props.purchaseTitle && data.covenantId && view('partnerSupplier', 'covenantId') && props.writable('covenantId') &&
              view('basicCovenant', 'disabledFlag')) {
            const { data: clause } = await basicCovenantApi.queryDetail(data.covenantId);
            if (!active()) return;
            candidates.push(...contractSuggestions(data.covenantId, props.purchaseTitle, clause, view, '供应商'));
          }
          if (view('partnerSupplier', 'contactName')) add('contactName', data.contactName);
          if (view('partnerSupplier', 'contactPhone')) add('phone', data.contactPhone);
          if (view('partnerSupplier', 'deliveryType')) add('deliveryType', data.deliveryType);
          if (view('partnerSupplier', 'taxRate') && data.taxRate != null) add('taxRate', displayDecimal(data.taxRate));
          if (view('partnerSupplier', 'orderCompanyIds') && data.orderCompanyIds?.length === 1 && data.orderCompanyNames) {
            add('companyId', data.orderCompanyIds[0], data.orderCompanyNames);
          }
          if (view('partnerSupplier', 'currencyId')) currency = data.currencyId ?? undefined;
          if (view('partnerSupplier', 'exchangeRate') && data.exchangeRate) rate = displayDecimal(data.exchangeRate);
        }
      }
      if (currency && props.writable('currencyId') && view('basicCurrency', 'code') && view('basicCurrency', 'exchangeRate') &&
          view('basicCurrency', 'beginDate') && view('basicCurrency', 'endDate')) {
        const { data } = await basicCurrencyApi.queryDetail(currency);
        if (!active()) return;
        const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date());
        if (data.id === currency && data.name && (!data.beginDate || data.beginDate <= today) && (!data.endDate || data.endDate >= today)) {
          const same = currency === props.order.currencyId;
          const nextRate = rate || (data.exchangeRate != null ? displayDecimal(data.exchangeRate) : undefined);
          if (props.writable('exchangeRate') && nextRate && new Decimal(nextRate).gt(0)) {
            if (!same) add('currencyId', currency, data.name);
            add('exchangeRate', nextRate, nextRate, rate ? '供应商' : '币种');
          }
        }
      }
      if (props.production && styleId.value && props.itemAccess && canReadItem(user) && styles.value.some((s) => s.value === styleId.value)) {
        const { data } = await itemApi.detail(styleId.value);
        if (!active()) return;
        if (data.id === styleId.value && canReadItem(user, data)) candidates.push(...styleSuggestions(data, id, view));
      }
      const preview = previewFill(props.order, candidates, props.writable);
      if (preview.some((r) => r.field === 'covenantId' && r.replace)) {
        for (const row of preview) if (row.source === '合同条款') row.selected = false;
      }
      const money = preview.find((r) => r.field === 'currencyId');
      const exchange = preview.find((r) => r.field === 'exchangeRate');
      if (money && exchange && (money.replace || exchange.replace)) money.selected = exchange.selected = false;
      baseline = new Map([...preview.map((r) => r.field), 'currencyId' as const, 'exchangeRate' as const].map((k) => [k, props.order[k]]));
      rows.value = preview;
    } catch (error) {
      if (active() && !isStaleSessionError(error)) errorReporter.captureError(error);
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  function apply() {
    if (!visible.value || !(fromAddress.value ? canAddress.value : canOpen.value) || props.busy || loading.value || !isCurrentSession(session)) return close();
    if (Array.from(baseline).some(([key, value]) => props.order[key] !== value)) {
      close();
      return message.warning('单头内容已变更，请重新核对档案资料');
    }
    const suggested = rows.value.find((r) => r.field === 'partyId');
    if (suggested && !suggested.selected) return message.warning('使用物料关联的供应商资料时，请一并选择供应商');
    const clause = rows.value.find((r) => r.field === 'covenantId');
    if (clause && !clause.selected && selected.value.some((r) => r.source === '合同条款')) {
      return message.warning('带入条款内容时请勾选对应合同条款');
    }
    const money = rows.value.find((r) => r.field === 'currencyId');
    const exchange = rows.value.find((r) => r.field === 'exchangeRate');
    if (money && exchange && money.selected !== exchange.selected) return message.warning('切换币种时请一并核对并勾选汇率');
    if (!selected.value.every((r) => props.writable(r.field))) return close();
    emit('apply', selected.value);
    close();
  }
</script>

<style scoped>
  .fill, .choices { display: grid; gap: 12px; min-width: 0; }
  .choices { max-height: 52vh; overflow: auto; gap: 0; }
  .entry {
    display: grid;
    grid-template-columns: minmax(112px, 1fr) 1fr auto 1fr 106px;
    align-items: center;
    gap: 8px;
    padding: 10px 4px;
    border-bottom: 1px solid var(--ant-color-border-secondary);
    overflow-wrap: anywhere;
  }
  @media (max-width: 620px) {
    .entry { grid-template-columns: 1fr auto 1fr; }
    .entry > :first-child, .entry > :last-child { grid-column: 1 / -1; }
  }
</style>
