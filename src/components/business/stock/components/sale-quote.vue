<template>
  <a-modal open title="选用销售价格" width="min(860px, 96vw)" :mask-closable="false" @cancel="emit('close')">
    <div class="quote-body">
      <a-space wrap>
        <strong>{{ customerName || '当前客户' }}</strong>
        <span>业务日期 {{ effectiveDate }}</span>
        <a-tag v-if="po?.trim() && rights.view('po')">PO {{ po.trim() }}</a-tag>
        <a-tag>{{ colorName }} · {{ sizeName }}</a-tag>
        <a-button :disabled="loading || !!fetching" @click="reset">重置筛选</a-button>
      </a-space>
      <ReferenceValues source="customer" label="客户" :id="customerId"
        :enabled="active() && rights.view('customerId') && canView('sale', 'customerId')" />
      <div class="note">点击规格行查价。按业务日期依次查找已审核且有效的{{ po?.trim() ? '当前 PO 专价、' : '' }}客户授权价、等级价和常规价。只更新当前明细。</div>
      <a-alert v-if="failed" type="error" show-icon message="读取规格失败，请重试" />
      <RecordTable
        @column-visibility="rowAnchors.changed"
        :table-id="TABLE_ID_CONST.EMBEDDED.STOCK_SALE_QUOTE"
        size="small"
        bordered
        row-key="skuId"
        :loading="loading || !!fetching"
        :row-selection="selection"
        :custom-row="quoteRow"
        :columns="columns"
        :query="headers"
        @query-change="load(1)"
        :data-source="rows"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'min(32dvh, 320px)' }"
      >
        <template #bodyCell="{ column, record }">
          <span>{{ record[column.dataIndex] || '—' }}</span>
        </template>
        <template #emptyText>暂无匹配的规格，请核对款号、颜色、尺码与来源权限</template>
      </RecordTable>
      <div v-if="!skuId && total > 0" class="query-table-page">
        <a-pagination
          :current="page"
          :total="total"
          :page-size="size"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          show-size-changer
          show-quick-jumper
          show-less-items
          :disabled="loading || !!fetching"
          @change="load"
        />
      </div>
      <a-space v-if="selected" wrap>
        <span>当前单价 {{ existing ? '¥ ' + displayDecimal(current) : '未填写' }}</span>
        <strong>{{ selected.po ? '客户 PO 专价' : sources[selected.source] }} ¥ {{ displayDecimal(selected.price) }}</strong>
        <span v-if="existing" class="note">确认替换后才会修改原单价。</span>
      </a-space>
      <a-alert v-if="unavailable" type="warning" show-icon message="规格已变化或未取得可用价格，原单价保持不变。请刷新后重新选择。" />
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="emit('close')">取消</a-button>
        <a-button v-if="failed || unavailable" type="primary" @click="load(page)">刷新规格</a-button>
        <a-button v-else type="primary" :disabled="loading || !!fetching || !selected" @click="apply">
          {{ existing ? '确认替换单价' : '带入单价' }}
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { canView } from '/@/api/business/stock/stock-api';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { customerPriceApi, type PriceQuote, type PriceSku } from '/@/api/business/product/price/customer-price-api';
  import { customerPriceAccess, labels, skuFields } from '/@/components/business/product/sku/customer-price-access';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { numberIssue } from './detail-lines';
  import { canQuoteSale } from '../document-permissions';

  const props = defineProps<{
    itemId: string;
    skuId?: string;
    colorName: string;
    sizeName: string;
    customerId: string;
    customerName?: string;
    effectiveDate: string;
    current?: string;
    po?: string;
  }>();
  const emit = defineEmits<{ close: []; apply: [price: string] }>();
  const sources = { customer: '客户授权价', tier: '等级价', regular: '常规价' };
  const existing = computed(() => !!props.current?.trim());
  const user = useUserStore();
  const rights = customerPriceAccess('customer', user);
  const rows = ref<PriceSku[]>([]);
  const selected = ref<PriceQuote>();
  const page = ref(1);
  const size = ref(PAGE_SIZE);
  const headers = ref<HeaderQuery>({});
  const total = ref(0);
  const loading = ref(false);
  const fetching = ref<string>();
  const failed = ref(false);
  const unavailable = ref(false);
  const session = captureSession();
  let alive = true;
  onBeforeUnmount(() => (alive = false));
  const active = () => alive && isCurrentSession(session) && canQuoteSale() && (!props.po?.trim() || rights.view('po'));
  // 规格候选已有授权款号键。规格与款号共用字段，不重复展示，也不把报价 SKU 当成客户价主键。
  const rowAnchors = useReferenceAnchors();
  const { columns: itemColumns } = useReferenceFields<PriceSku>({
    source: 'productItem',
    slot: 'saleQuoteItem',
    label: '款号',
    enabled: () => active() && !loading.value && !failed.value && rights.view('itemId') &&
      canView('sale', 'styleId') && rowAnchors.visible('itemCode', 'itemName'),
    rows: () => rows.value,
    id: (row) => row.itemId,
  });
  const columns = computed(() => [
    ...skuFields.filter((field) => rights.view(field)).map((field) => ({ dataIndex: field, title: labels[field], width: 132, headerQuery: true })),
    ...itemColumns.value,
  ]);
  const selection = computed(() => ({
    type: 'radio' as const,
    selectedRowKeys: fetching.value ? [fetching.value] : selected.value ? [selected.value.skuId] : [],
    onSelect: (row: PriceSku) => loadQuote(row),
  }));
  function quoteRow(row: PriceSku) {
    return { style: { cursor: 'pointer' }, onClick: () => loadQuote(row) };
  }

  function reset() {
    headers.value = {};
    void load(1);
  }

  async function load(next: number, pageSize = size.value) {
    if (loading.value || fetching.value || !active()) return;
    const { itemId, colorName, sizeName } = props;
    loading.value = true;
    failed.value = unavailable.value = false;
    page.value = pageSize === size.value ? next : 1;
    size.value = pageSize;
    total.value = 0;
    selected.value = undefined;
    rows.value = [];
    try {
      // 已指定规格时直接由授权 SQL 同时过滤主键和款色码，不逐页下载其他品牌的记录。
      const { data } = await customerPriceApi.candidates({
        ...headers.value,
        pageNum: page.value,
        pageSize,
        itemId,
        skuId: props.skuId,
        colorName,
        sizeName,
      });
      if (!active()) return;
      rows.value = data.list.filter(
        (sku) =>
          sku.skuId &&
          (!props.skuId || sku.skuId === props.skuId) &&
          sku.itemId === itemId &&
          sku.colorName === colorName &&
          sku.sizeName === sizeName
      );
      total.value = props.skuId ? rows.value.length : data.total;
    } catch {
      failed.value = true;
    } finally {
      loading.value = false;
    }
  }
  async function loadQuote(row: PriceSku) {
    const { skuId, skuVersion } = row;
    if (
      !skuId ||
      (props.skuId && props.skuId !== skuId) ||
      loading.value ||
      fetching.value ||
      !active() ||
      !rows.value.some((item) => item.skuId === skuId && item.skuVersion === skuVersion)
    )
      return;
    selected.value = undefined;
    if (skuVersion == null || !Number.isInteger(skuVersion) || skuVersion < 0) {
      unavailable.value = true;
      return;
    }
    fetching.value = skuId;
    unavailable.value = false;
    try {
      const po = props.po?.trim();
      const { data } = await customerPriceApi.quote({ skuId, skuVersion, customerId: props.customerId, effectiveDate: props.effectiveDate, ...(po ? { po } : {}) });
      if (!active()) return;
      if (
        data?.skuId !== skuId ||
        (data.po != null && (data.po !== po || data.source !== 'customer')) ||
        data.skuVersion !== skuVersion ||
        !Object.hasOwn(sources, data.source) ||
        typeof data.price !== 'string' ||
        numberIssue('sale', 'price', data.price)
      )
        unavailable.value = true;
      else selected.value = data;
    } catch {
      unavailable.value = true;
    } finally {
      fetching.value = undefined;
    }
  }
  function apply() {
    if (active() && selected.value && !loading.value && !fetching.value) emit('apply', displayDecimal(selected.value.price));
  }
  watch(
    () => [user.permissionVersion, props.itemId, props.skuId, props.colorName, props.sizeName, props.customerId, props.po, props.effectiveDate, props.current],
    () => {
      alive = false;
      rows.value = [];
      selected.value = undefined;
      emit('close');
    }
  );
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (PAGE_SIZE_OPTIONS.includes(String(size.value))) return;
      size.value = PAGE_SIZE;
      if (loading.value || fetching.value) emit('close');
      else void load(1);
    }
  );
  void load(1);
</script>

<style scoped>
  .quote-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    max-height: 65dvh;
    overflow-y: auto;
  }
  .note {
    color: var(--di-secondary);
  }
</style>
