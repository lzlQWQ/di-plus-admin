<template>
  <RecordSection child title="原单核对" hint="按当前原单权限重新读取">
    <a-spin v-if="loading" />
    <a-alert v-else-if="failed" type="warning" message="原单读取失败，请重新打开详情核对。" show-icon />
    <a-descriptions v-else-if="fields.length" :column="{ xs: 1, sm: 2 }" bordered size="small">
      <a-descriptions-item v-for="field in fields" :key="field.label" :label="field.label">
        <span class="source-value">{{ field.value }}</span>
        <ReferenceValues v-if="field.link?.id" :source="field.link.source" :label="field.link.label" :id="field.link.id"
          :enabled="mayReference && field.link.allowed()" inline />
      </a-descriptions-item>
    </a-descriptions>
    <span v-else>暂无可查看的原单资料</span>
    <ReferenceValues
      v-if="!failed && !loading && fields.length && row.sourceId && evidenceSource(row.sourceKind)"
      :source="evidenceSource(row.sourceKind)" :id="row.sourceId" label="当前原单"
      :enabled="mayReference"
    />
  </RecordSection>
</template>

<script setup lang="ts">
  import { computed, ref, shallowRef, watch } from 'vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import type { EvidenceRow } from '/@/api/business/srm/evidence/evidence-model';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { evidenceSource } from '../references';
  import { orderApi, labels as orderLabels, workflow } from '/@/api/business/order/order-api';
  import { sourceAllowed } from '/@/api/business/progress/progress-model';
  import { materialPricingApi } from '/@/api/business/material/pricing/pricing-api';
  import { pricingAccess } from '/@/components/business/material/pricing/rules';
  import { pricingColumns, decimalKeys, pricingStates } from '/@/constants/business/material/pricing/pricing-const';
  import { inspectionAccess, inspectionLabels, inspectionDisplay } from '/@/api/business/supply/quality-model';
  import { supplyApi } from '/@/api/business/supply/supply-api';
  import { sampleApi, captions as sampleLabels, states as sampleStates } from '/@/api/business/sample/sample-api';
  import { cooperationApi, canView, captions as cooperationLabels, states as cooperationStates } from '/@/api/business/cooperation/cooperation-api';
  import { financeApi } from '/@/api/business/finance/finance-api';
  import { useFinanceAccess, financeKinds, states as financeStates, settlementLabel, titles } from '/@/api/business/finance/finance-model';

  const props = defineProps<{ row: EvidenceRow }>();
  const user = useUserStore();
  const loading = ref(false);
  const failed = ref(false);
  type FieldLink = { source: string; label: string; id?: string | null; allowed: () => boolean };
  type Field = { label: string; value: string; link?: FieldLink };
  const fields = shallowRef<Field[]>([]);
  const mayReference = computed(() => user.permissionsReady && user.hasPermission('srm:evidence:query') &&
    ['rows', 'source', 'sourceNo'].every((key) => user.canViewField('srmEvidence', key)));

  // 只允许已接入的原单类型。定位原单及明细均用主键，不从单号、名称或查询结果顺序猜测。
  async function read(row: EvidenceRow) {
    const { sourceKind: kind, sourceId: id } = row;
    const result: Field[] = [];
    if (
      !kind ||
      !id ||
      !user.permissionsReady ||
      !user.hasPermission('srm:evidence:query') ||
      !['rows', 'source', 'sourceNo'].every((key) => user.canViewField('srmEvidence', key))
    )
      return result;
    function add(label: string, value: unknown, decimal = false, link?: FieldLink) {
      if ((typeof value === 'string' && value) || typeof value === 'number') {
        result.push({ label, value: decimal ? displayDecimal(value) : String(value), link });
      }
    }
    if (kind === 'FABRIC_PURCHASE' || kind === 'ACCESSORY_PURCHASE') {
      const accessory = kind === 'ACCESSORY_PURCHASE';
      const resource = accessory ? 'accessoryPurchase' : 'fabricPurchase';
      if (!sourceAllowed(user, accessory)) return result;
      const { data } = await orderApi(resource).detail(id);
      const line = data.lines?.find((item) => item.id === row.id);
      if (data.id !== id || !line || !sourceAllowed(user, accessory)) return result;
      for (const key of ['orderNo', 'status', 'orderDate', 'deliveryDate'] as const) {
        if (user.canViewField(resource, key)) add(orderLabels[key], key === 'status' ? workflow(resource).statusNames[data.status || ''] : data[key]);
      }
      const materialField = user.canViewField(resource + 'Line', 'itemName') && line.itemName ? 'itemName' : 'itemCode';
      for (const key of [
        'itemCode',
        'itemName',
        'spec',
        'color',
        'dueDate',
        'unitName',
        'quantity',
        'receivedQty',
        'stockInQty',
        'returnedQty',
      ] as const) {
        if (user.canViewField(resource + 'Line', key)) {
          add(orderLabels[key], line[key], key === 'quantity' || key.endsWith('Qty'), key === materialField ? {
            source: accessory ? 'materialAccessory' : 'materialItem', label: '当前物料', id: line.itemId,
            allowed: () => sourceAllowed(user, accessory) && user.canViewField(resource + 'Line', key),
          } : undefined);
        }
      }
    } else if (kind === 'MATERIAL_PRICING') {
      const rights = pricingAccess(user);
      if (!rights.can('query')) return result;
      const { data } = await materialPricingApi.queryDetail(id);
      if (data.id !== id) return result;
      for (const key of [
        'status',
        'spec',
        'colorCode',
        'unitName',
        'currencyName',
        'minQty',
        'maxQty',
        'price',
        'validFrom',
        'validTo',
        'fixedLoss',
        'lossRate',
      ] as const) {
        if (rights.view(key)) {
          add(pricingColumns[key], key === 'status' && data.status ? pricingStates[data.status] : data[key], decimalKeys.includes(key),
            key === 'currencyName' ? {
              source: 'basicCurrency', label: '币种', id: data.currencyId, allowed: () => rights.view('currencyId'),
            } : undefined);
        }
      }
    } else if (kind === 'FabricQuality' || kind === 'AccessoryQuality' || kind === 'Quality') {
      const access = kind === 'Quality' ? undefined : inspectionAccess(kind);
      if (!user.hasPermission('supply:' + kind.toLowerCase() + ':query') || !user.canViewField('supply' + kind, 'number')) return result;
      const { data } = await supplyApi(kind).detail(id);
      if (data.id !== id) return result;
      const type = typeof data.sourceType === 'string' ? data.sourceType : '';
      for (const key of ['number', 'status', 'bizDate', 'inspectionType', 'quantity', 'unit', 'sampleQuantity', 'rejected', 'result', 'defect']) {
        if (data[key] != null && (access ? access.viewForSource(key, type) : user.canViewField('supplyQuality', key))) {
          add(inspectionLabels[key], inspectionDisplay(data, key));
        }
      }
    } else if (kind === 'order' || kind === 'schedule' || kind === 'review') {
      const resource = { order: 'sampleOrder', schedule: 'sampleSchedule', review: 'sampleReview' }[kind];
      const view = (key: string) => user.hasPermission('sample:' + kind + ':query') && user.canViewField(resource, key);
      if (!view('number')) return result;
      const { data } = await sampleApi(kind).detail(id);
      if (data.id !== id) return result;
      for (const key of ['number', 'status', 'date', 'dueDate', 'sampleType', 'result', 'revisionCount']) {
        if (view(key)) add(sampleLabels[key], key === 'status' ? sampleStates[data.status || ''] : data[key]);
      }
      if (view('lines') && data.lines?.length) {
        for (const key of kind === 'schedule' ? ['startDate', 'endDate'] : kind === 'review' ? ['part', 'issue', 'suggestion'] : []) {
          if (!view(key)) continue;
          const values = data.lines.flatMap((line) => (typeof line[key] === 'string' ? [line[key]] : []));
          add(sampleLabels[key], values.join('、'));
        }
      }
    } else if (kind === 'process' || kind === 'buy' || kind === 'material') {
      if (!canView(kind, 'number')) return result;
      const { data } = await cooperationApi(kind).detail(id);
      if (data.id !== id) return result;
      for (const key of ['number', 'date', 'status', 'dueDate', 'totalQuantity']) {
        if (canView(kind, key))
          add(cooperationLabels[key], key === 'status' ? cooperationStates[data.status || ''] : data[key], key === 'totalQuantity');
      }
    } else {
      const finance = financeKinds.find((name) => name === kind && (name.startsWith('payable') || name === 'payout' || name === 'prepayment'));
      if (!finance) return result;
      const { view } = useFinanceAccess(finance);
      if (!view('number')) return result;
      const { data } = await financeApi(finance).detail(id);
      if (data.id !== id) return result;
      for (const key of ['number', 'date', 'status', 'postTime', 'reverseTime', 'settled'] as const) {
        if (view(key) && data[key] != null)
          add(titles[key], key === 'status' ? financeStates[data[key]] : key === 'settled' ? settlementLabel(data[key]) : data[key]);
      }
      if (view('currencyId') && data.currencyName) {
        add(titles.currencyId, data.currencyName, false, {
          source: 'basicCurrency', label: '币种', id: data.currencyId, allowed: () => view('currencyId'),
        });
        if (view('totalAmount')) add(titles.totalAmount, data.totalAmount, true);
        if (view('balance')) add(titles.balance, data.balance, true);
      }
    }
    return result;
  }

  watch(
    [() => props.row, () => props.row.sourceKind, () => props.row.sourceId, () => props.row.id,
      () => user.permissionsReady, () => user.permissionVersion, () => user.fieldPermissionMap],
    async ([row], _, cleanup) => {
      let active = true;
      cleanup(() => {
        active = false;
      });
      const session = captureSession();
      fields.value = [];
      failed.value = false;
      if (!isCurrentSession(session)) return;
      loading.value = true;
      try {
        const data = await read(row);
        if (active && isCurrentSession(session)) fields.value = data;
      } catch (e) {
        if (active && isCurrentSession(session)) {
          failed.value = true;
          errorReporter.captureError(e);
        }
      } finally {
        if (active) loading.value = false;
      }
    },
    { immediate: true }
  );
</script>

<style scoped>
  .source-value {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
