<template>
  <a-modal open title="选用销售价格" width="min(860px, 96vw)" :mask-closable="false" @cancel="emit('close')">
    <div class="quote-body">
      <a-space wrap>
        <strong>{{ customerName || '当前客户' }}</strong>
        <span>业务日期 {{ effectiveDate }}</span>
        <a-tag>{{ colorName }} · {{ sizeName }}</a-tag>
      </a-space>
      <div class="note">点击规格行查价。按业务日期依次查找已审核且有效的客户授权价、等级价和常规价。只更新当前明细。</div>
      <a-alert v-if="failed" type="error" show-icon message="读取规格失败，请重试" />
      <RecordTable
        size="small"
        bordered
        row-key="skuId"
        :loading="loading || !!fetching"
        :row-selection="selection"
        :custom-row="quoteRow"
        :columns="columns"
        :data-source="rows"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'min(32dvh, 320px)' }"
      >
        <template #bodyCell="{ column, record }">
          <span>{{ record[column.dataIndex] || '—' }}</span>
        </template>
        <template #emptyText>暂无匹配的规格，请核对款号、颜色、尺码与来源权限</template>
      </RecordTable>
      <a-pagination
        v-if="total > PAGE_SIZE"
        :current="page"
        :total="total"
        :page-size="PAGE_SIZE"
        :show-size-changer="false"
        :disabled="loading || !!fetching"
        @change="load"
      />
      <a-space v-if="selected" wrap>
        <span>当前单价 {{ existing ? '¥ ' + displayDecimal(current) : '未填写' }}</span>
        <strong>{{ sources[selected.source] }} ¥ {{ displayDecimal(selected.price) }}</strong>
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
  import { computed, onBeforeUnmount, ref } from 'vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { customerPriceApi, type PriceQuote, type PriceSku } from '/@/api/business/product/price/customer-price-api';
  import { customerPriceAccess, labels, skuFields } from '/@/components/business/product/sku/customer-price-access';
  import { PAGE_SIZE } from '/@/constants/common-const';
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
  }>();
  const emit = defineEmits<{ close: []; apply: [price: string] }>();
  const sources = { customer: '客户授权价', tier: '等级价', regular: '常规价' };
  const existing = computed(() => !!props.current?.trim());
  const user = useUserStore();
  const rights = customerPriceAccess('customer', user);
  const columns = computed(() =>
    skuFields.filter((field) => rights.view(field)).map((field) => ({ dataIndex: field, title: labels[field], width: 132, headerQuery: false }))
  );
  const rows = ref<PriceSku[]>([]);
  const selected = ref<PriceQuote>();
  const page = ref(1);
  const total = ref(0);
  const loading = ref(false);
  const fetching = ref<string>();
  const failed = ref(false);
  const unavailable = ref(false);
  const session = captureSession();
  let alive = true;
  onBeforeUnmount(() => (alive = false));
  const active = () => alive && isCurrentSession(session) && canQuoteSale();
  const selection = computed(() => ({
    type: 'radio' as const,
    selectedRowKeys: fetching.value ? [fetching.value] : selected.value ? [selected.value.skuId] : [],
    onSelect: (row: PriceSku) => loadQuote(row),
  }));
  function quoteRow(row: PriceSku) {
    return { style: { cursor: 'pointer' }, onClick: () => loadQuote(row) };
  }

  async function load(next: number) {
    if (loading.value || fetching.value || !active()) return;
    const { itemId, colorName, sizeName } = props;
    loading.value = true;
    failed.value = unavailable.value = false;
    page.value = next;
    selected.value = undefined;
    rows.value = [];
    try {
      // 已分规格只展示准确匹配项。旧批次仍按款色码分页，由操作人确认品牌及子款。
      const size = props.skuId ? 100 : PAGE_SIZE;
      for (let index = next; ; index++) {
        const { data } = await customerPriceApi.candidates({ pageNum: index, pageSize: size, itemId, colorName, sizeName });
        if (!active()) return;
        const matches = data.list.filter((sku) => sku.skuId && (!props.skuId || sku.skuId === props.skuId) &&
          sku.itemId === itemId && sku.colorName === colorName && sku.sizeName === sizeName);
        if (!props.skuId || matches.length || !data.list.length || index * size >= data.total) {
          rows.value = matches;
          total.value = props.skuId ? matches.length : data.total;
          break;
        }
      }
    } catch {
      failed.value = true;
    } finally {
      loading.value = false;
    }
  }
  async function loadQuote(row: PriceSku) {
    const { skuId, skuVersion } = row;
    if (!skuId || (props.skuId && props.skuId !== skuId) || loading.value || fetching.value || !active() || !rows.value.some((item) => item.skuId === skuId && item.skuVersion === skuVersion)) return;
    selected.value = undefined;
    if (skuVersion == null || !Number.isInteger(skuVersion) || skuVersion < 0) {
      unavailable.value = true;
      return;
    }
    fetching.value = skuId;
    unavailable.value = false;
    try {
      const { data } = await customerPriceApi.quote({ skuId, skuVersion, customerId: props.customerId, effectiveDate: props.effectiveDate });
      if (!active()) return;
      if (data?.skuId !== skuId || data.skuVersion !== skuVersion || !Object.hasOwn(sources, data.source) || typeof data.price !== 'string' || numberIssue('sale', 'price', data.price))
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
