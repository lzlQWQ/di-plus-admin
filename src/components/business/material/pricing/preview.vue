<template>
  <a-modal :open="!!source" :title="price ? '采购单价试算' : '阶梯损耗试算'" :width="760" destroy-on-close @cancel="close">
    <template v-if="source">
      <a-typography-paragraph strong>{{ source.title }}</a-typography-paragraph>
      <template v-if="sourceAllowed">
        <ReferenceValues v-if="query.materialId" :source="source.accessory ? 'materialAccessory' : 'materialItem'"
          :label="source.accessory ? '当前辅料' : '当前面料'" :id="query.materialId"
          :enabled="access.view('materialId') && access.material(source.accessory)" inline />
        <ReferenceValues v-if="price && query.supplierId" source="partnerSupplier" label="当前供应商"
          :enabled="access.view('supplierId')" :id="query.supplierId" inline />
        <ReferenceValues v-if="price && query.currencyId" source="basicCurrency" label="当前币种"
          :enabled="access.view('currencyId')" :id="query.currencyId" inline />
      </template>
      <a-form layout="vertical" :disabled="!!busy" :model="query">
        <a-row :gutter="16">
          <a-col :xs="12" :md="6"
            ><a-form-item :label="price ? '采购数量' : '适用件数'">
              <DecimalNumber v-if="source.trial" v-model:value="query.quantity" :min="0" :precision="8" :controls="false" style="width: 100%" />
              <span v-else>{{ displayDecimal(query.quantity) }}</span>
            </a-form-item></a-col
          >
          <a-col :xs="12" :md="6"
            ><a-form-item label="开单日期">
              <a-date-picker v-if="source.trial" v-model:value="query.date" value-format="YYYY-MM-DD" />
              <span v-else>{{ query.date || '—' }}</span>
            </a-form-item></a-col
          >
          <a-col :xs="12" :md="6"
            ><a-form-item label="规格">
              <a-input v-if="source.trial" v-model:value.trim="query.spec" allow-clear :maxlength="128" />
              <span v-else>{{ query.spec || '—' }}</span>
            </a-form-item></a-col
          >
          <a-col :xs="12" :md="6"
            ><a-form-item label="色号">
              <a-input v-if="source.trial" v-model:value.trim="query.colorCode" allow-clear :maxlength="64" />
              <span v-else>{{ query.colorCode || '—' }}</span>
            </a-form-item></a-col
          >
          <a-col v-if="!price && (source.trial || query.singleQty)" :xs="12" :md="6">
            <a-form-item label="单耗（折算固定量）">
              <DecimalNumber v-if="source.trial" v-model:value="query.singleQty" :min="0" :precision="8" :controls="false" style="width: 100%" />
              <span v-else>{{ displayDecimal(query.singleQty) }}</span>
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
      <a-space wrap>
        <span>单位 {{ query.unitName || '—' }}</span>
        <span v-if="!source.trial">当前{{ price ? '单价' : '损耗率（%）' }} {{ displayDecimal(source.current) }}</span>
        <a-button v-if="matchAllowed" type="primary" :disabled="!!busy" :loading="busy === 'match'" @click="run('match')">试算</a-button>
        <a-button v-if="historyAllowed" :loading="busy === 'history'" :disabled="!!busy" @click="run('history')">历史采购价</a-button>
      </a-space>
      <div v-if="result !== undefined" class="pricing-result">
        <a-result v-if="!result || (matchedValue == null && result.fixedLoss == null)" status="info" title="没有匹配的已审核规则" />
        <template v-else>
          <p v-if="result.categoryName">适用分类 {{ result.categoryName }}</p>
          <ReferenceValues v-if="result.id" source="materialPricing" label="当前匹配规则"
            :enabled="sourceAllowed && matchAllowed && access.can('query')" :id="result.id" inline />
          <ReferenceValues v-if="result.categoryId" source="materialCategory" label="当前适用分类"
            :enabled="sourceAllowed && matchAllowed && access.view('categoryId') && access.category(source.accessory)" :id="result.categoryId" inline />
          <p v-if="colorLabels.length">{{ colorLabels.join(' · ') }}</p>
          <p v-if="result.fixedLoss != null">
            固定损耗量 {{ displayDecimal(result.fixedLoss) }} {{ query.unitName }}
            <span v-if="matchedValue == null"> · 填写单耗后可折算损耗率</span>
          </p>
          <a-statistic
            v-if="matchedValue != null"
            :title="price ? '适用采购单价' : '适用损耗率'"
            :value="displayDecimal(matchedValue)"
            :formatter="() => displayDecimal(matchedValue)"
            :suffix="price ? '' : '%'"
          />
          <p>
            最小适用量 {{ displayDecimal(result.minQty) }}
            <span v-if="result.maxQty != null"> · 最大适用量 {{ displayDecimal(result.maxQty) }}</span>
            · {{ result.validFrom || '—' }} 至 {{ result.validTo || '长期' }}
          </p>
        </template>
      </div>
      <template v-if="history !== undefined && historyAllowed">
        <div class="table-btn-block pricing-history">
          <div class="table-operate-block">最近 30 条已审核采购明细</div>
          <div class="table-setting-block">
            <TableOperator
              v-model="columns"
              :table-id="TABLE_ID_CONST.BUSINESS.MATERIAL_PRICING_HISTORY"
              :refresh="() => run('history')"
              @columns-state="referenceSettingsChanged"
            />
          </div>
        </div>
        <RecordTable
          size="small"
          bordered
          row-key="position"
          :columns="personalListColumns"
          :data-source="history"
          :pagination="false"
          :scroll="{ x: 'max-content', y: 'clamp(110px, 35dvh, 240px)' }"
        >
          <template #bodyCell="{ column, text }"
            ><span v-if="['price', 'quantity'].includes(column.dataIndex)">{{ displayDecimal(text) }}</span></template
          >
        </RecordTable>
      </template>
    </template>
    <template #footer>
      <a-space wrap>
        <a-button @click="close">关闭</a-button>
        <a-button v-if="source?.apply && matchedValue != null" type="primary" :disabled="!!busy || !source.allowed()" @click="apply">
          应用到当前明细
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import Decimal from 'decimal.js';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { materialPricingApi as api } from '/@/api/business/material/pricing/pricing-api';
  import type { MatchQuery, MaterialPricingVO, PriceHistory } from '/@/api/business/material/pricing/pricing-model';
  import { pricingAccess, supplierColorLabels } from './rules';
  import { usePricingReferences } from './references';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';

  type Source = {
    title: string;
    accessory: boolean;
    price: boolean;
    trial?: boolean;
    current?: string;
    query: MatchQuery;
    allowed: () => boolean;
    apply?: (value: string) => void;
  };
  const user = useUserStore();
  const access = pricingAccess(user);
  const source = shallowRef<Source>();
  const price = computed(() => source.value?.price);
  const query = ref<MatchQuery>({});
  const matchAllowed = computed(() => !!source.value && access.match(source.value.price, source.value.accessory));
  const historyAllowed = computed(() => !!source.value?.price && access.history(source.value.accessory));
  const result = ref<MaterialPricingVO | null>();
  const colorLabels = computed(() =>
    price.value && result.value && matchAllowed.value ? supplierColorLabels(result.value, query.value, access.view) : []
  );
  const matchedValue = computed(() => (price.value ? result.value?.price : result.value?.lossRate));
  const history = ref<(PriceHistory & { position: number })[]>();
  const columns = ref<TableColumn[]>(
    Object.entries({
      orderDate: '开单日期',
      orderNo: '采购单号',
      quantity: '采购数量',
      unitName: '单位',
      price: '单价',
      spec: '规格',
      colorCode: '色号',
    }).map(([dataIndex, title]) => ({ dataIndex, title, width: dataIndex === 'orderNo' ? 185 : 118 }))
  );
  const busy = ref<'history' | 'match'>();
  let session = captureSession();
  const sourceAllowed = computed(() => !!source.value?.allowed() && isCurrentSession(session) && (matchAllowed.value || historyAllowed.value));
  // 采购历史只返回单号，不能将单号或表格序号当作订单主键；当前资料与历史单价分栏。
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => [...columns.value, ...historyRefs.value],
  );
  const historyRefs = usePricingReferences<PriceHistory>({
    rows: () => history.value ?? [],
    accessory: () => source.value?.accessory,
    scope: () => source.value?.accessory,
    visible: () => sourceAllowed.value && historyAllowed.value && history.value !== undefined && !busy.value &&
      referenceVisible('orderNo'),
    view: 'list',
  });
  function close() {
    source.value = undefined;
    query.value = {};
    result.value = history.value = busy.value = undefined;
  }
  onBeforeUnmount(close);
  watch(() => [user.permissionVersion, user.fieldPermissionMap], close);
  watch(
    query,
    () => {
      result.value = history.value = undefined;
    },
    { deep: true, flush: 'sync' }
  );
  function open(next: Source) {
    if (busy.value || !next.allowed()) return;
    close();
    session = captureSession();
    source.value = next;
    query.value = { ...next.query };
    if (!matchAllowed.value && !historyAllowed.value) return close();
    if (!next.trial && matchAllowed.value && query.value.quantity) void run('match');
  }
  async function run(mode: 'match' | 'history') {
    const row = source.value;
    if (!row || busy.value || !row.allowed() || !isCurrentSession(session) || !(mode === 'match' ? matchAllowed.value : historyAllowed.value)) return;
    const { quantity, date, ...conditions } = query.value;
    if (!conditions.materialId || !conditions.unitName || (row.price && !conditions.supplierId)) {
      message.warning(row.price ? '请先选择物料、供应商并填写采购单位' : '请先选择物料并填写用量单位');
      return;
    }
    if (mode === 'match' && (!date || !quantity || !new Decimal(quantity).gt(0))) {
      message.warning(row.price ? '请填写开单日期和正数采购数量' : '请核对开单日期、款色码、PO 和适用件数');
      return;
    }
    const snapshot = JSON.stringify(query.value);
    const valid = () => source.value === row && isCurrentSession(session) && row.allowed() && snapshot === JSON.stringify(query.value);
    busy.value = mode;
    try {
      if (mode === 'match') {
        result.value = undefined;
        const { data } = await api.matches({ ...conditions, quantity, date });
        if (valid() && matchAllowed.value) result.value = data ?? null;
      } else {
        history.value = undefined;
        const { data } = await api.history(conditions);
        if (valid() && historyAllowed.value) history.value = data.map((r, position) => ({ ...r, position }));
      }
    } catch (error) {
      if (valid()) errorReporter.captureError(error);
    } finally {
      if (source.value === row) busy.value = undefined;
    }
  }
  function apply() {
    const row = source.value;
    if (!row?.apply || busy.value || !row.allowed() || !isCurrentSession(session) || !matchAllowed.value || matchedValue.value == null) return;
    row.apply(displayDecimal(matchedValue.value));
    close();
  }
  defineExpose({ open });
</script>
<style scoped>
  .pricing-result,
  .pricing-history {
    margin-top: 16px;
  }
</style>
