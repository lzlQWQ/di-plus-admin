<template>
  <a-modal v-model:open="open" :width="780" :title="historical ? '历次审核运价' : '按发运日期和数量匹配运价'" @cancel="close">
    <a-space v-if="!historical" class="freight-filters">
      <span>{{ source?.supplierName }} · {{ source?.transportName }} · {{ source?.depart }} → {{ source?.destination }}</span>
      <a-date-picker v-model:value="date" value-format="YYYY-MM-DD" :disabled="pending" placeholder="发运日期" @change="rows = []" />
      <a-input-number v-model:value="qty" :min="1" :precision="0" :disabled="pending" placeholder="数量" @change="rows = []" />
      <span>{{ source?.unit }}</span>
    </a-space>
    <template v-if="!historical && source && open && allowed">
      <ReferenceValues
        v-if="view('supplierId')"
        source="partnerSupplier" label="当前供应商" :id="source.supplierId" :enabled="allowed && !pending" inline
      />
      <ReferenceValues
        v-if="view('transportId')"
        source="basicTransport" label="当前运输方式" :id="source.transportId" :enabled="allowed && !pending" inline
      />
    </template>
    <a-spin :spinning="pending">
      <a-empty v-if="!rows.length" :description="historical ? '暂无审核快照' : '选择发运日期并输入数量后点击匹配'" />
      <a-descriptions v-for="row in rows" :key="row.version" size="small" bordered :column="{ xs: 1, sm: 2 }" :title="'版本 ' + row.version">
        <a-descriptions-item v-for="field in columns" :key="field.key" :label="field.title">
          {{ field.key === 'price' ? displayDecimal(row.price) : row[field.key] ?? '—' }}
        </a-descriptions-item>
        <a-descriptions-item v-for="column in archiveColumns" :key="column.key" :label="column.title">
          {{ column.companyDisplay(row) }}
        </a-descriptions-item>
        <a-descriptions-item v-if="!historical && qty && row.price && view('price')" label="试算运费">
          {{ displayDecimal(freightAmount(row.price, qty)) }}
          <span v-if="view('currencyId')">{{ row.currencyName || '未标币种，请核对原报价' }}</span>
        </a-descriptions-item>
      </a-descriptions>
    </a-spin>
    <template #footer>
      <a-space style="display: flex; justify-content: flex-start">
        <a-button @click="close">关闭</a-button>
        <a-button v-if="!historical" :disabled="!qty || !date || !allowed" :loading="pending" type="primary" @click="load">匹配</a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useArchiveColumns } from '/@/components/business/basic/archive-reference';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, ref, watch } from 'vue';
  import { freightAmount } from '/@/api/business/basic/freight/freight-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { basicFreightApi } from '/@/api/business/basic/freight/freight-api';
  import type { BasicFreightVO } from '/@/api/business/basic/freight/freight-model';
  import { deliveryArchives } from '/@/components/business/delivery/fields';
  import { useCatalogAccess } from '/@/components/business/product/catalog';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';

  const { can, view } = useCatalogAccess('basicFreight');
  const user = useUserStore();
  const source = ref<BasicFreightVO>();
  const rows = ref<BasicFreightVO[]>([]);
  const date = ref<string | null>();
  const qty = ref<number | null>();
  const historical = ref(false);
  const open = ref(false);
  const pending = ref(false);
  const allowed = computed(() => can('query') && (historical.value ? can('history') : can('match') && view('price') && view('currencyId')));
  const columns = computed(() => {
    const visible: { key: keyof BasicFreightVO; title: string }[] = [];
    for (const field of deliveryArchives.basicFreight.fields) {
      if (!view(field.key)) continue;
      const key = field.key === 'supplierId' ? 'supplierName' : field.key === 'transportId' ? 'transportName' : field.key === 'currencyId' ? 'currencyName' : field.key;
      visible.push({ key, title: field.title });
    }
    if (view('updateTime')) visible.push({ key: 'updateTime', title: '记录时间' });
    return visible;
  });
  let sequence = 0;
  function close() {
    ++sequence;
    open.value = pending.value = false;
    rows.value = [];
    source.value = undefined;
  }
  watch(allowed, (value) => { if (!value) close(); });
  watch(() => user.permissionVersion, close);
  function showModal(row: BasicFreightVO, history: boolean) {
    close();
    historical.value = history;
    if (!allowed.value) return;
    source.value = row;
    date.value = row.beginDate;
    qty.value = row.minQty;
    open.value = true;
    if (history) void load();
  }
  async function load() {
    const row = source.value;
    if (!row || pending.value || !allowed.value) return;
    const session = captureSession();
    const request = ++sequence;
    rows.value = [];
    pending.value = true;
    try {
      let data: BasicFreightVO[];
      if (historical.value) data = (await basicFreightApi.history(row.id)).data;
      else {
        const { supplierId, transportId, depart, destination, unit } = row;
        if (!supplierId || !transportId || !depart || !destination || !unit || !date.value || !qty.value) return;
        data = [(await basicFreightApi.match({ supplierId, transportId, depart, destination, unit, date: date.value, qty: qty.value })).data];
      }
      if (request === sequence && allowed.value && isCurrentSession(session)) rows.value = data;
    } catch (error) {
      if (request === sequence && isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      if (request === sequence) pending.value = false;
    }
  }
  defineExpose({ showModal });

  // 历次审核价格及名称均取原快照，单独标明当前关联资料，绝不按同名或当前选中行补历史主键。
  const archiveColumns = useArchiveColumns(() => rows.value, [
    {
      source: 'partnerSupplier', label: '当前供应商', slot: 'supplier', view: 'detail', ids: (row) => row.supplierId,
      enabled: () => open.value && !pending.value && allowed.value && view('supplierId'),
    },
    {
      source: 'basicTransport', label: '当前运输方式', slot: 'transport', view: 'detail', ids: (row) => row.transportId,
      enabled: () => open.value && !pending.value && allowed.value && view('transportId'),
    },
    {
      source: 'basicCurrency', label: '当前币种', slot: 'currency', view: 'detail', ids: (row) => row.currencyId,
      enabled: () => open.value && !pending.value && allowed.value && view('currencyId'),
    },
  ]);
</script>
<style scoped>
  .freight-filters {
    display: flex;
    flex-wrap: wrap;
    margin-bottom: 12px;
  }
</style>
