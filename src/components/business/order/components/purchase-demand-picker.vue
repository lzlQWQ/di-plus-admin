<template>
  <a-modal
    :open="visible" :title="title" width="min(1180px, 96vw)" :style="{ top: '4vh' }"
    :body-style="{ maxHeight: '74dvh', overflow: 'auto' }" :mask-closable="false"
    :confirm-loading="checking" :ok-button-props="{ disabled: !canAppend }"
    :ok-text="'带入采购明细（' + selected.length + '）'" @ok="confirm" @cancel="close"
  >
    <div v-if="visible" class="purchase-demand">
      <a-space wrap>
        <label for="pending-purchase-order">生产订单</label>
        <a-select id="pending-purchase-order" class="order" :value="order?.id" show-search allow-clear :filter-option="false"
          placeholder="按生产单号查找" :loading="searching" :disabled="checking" :options="orders"
          @search="search" @popup-scroll="loadMore" @change="pick" />
        <a-button :disabled="busy" @click="refresh">刷新</a-button>
        <a-button v-if="table?.hasQuery" :disabled="busy" @click="table.reset()">清除筛选与排序</a-button>
      </a-space>
      <span v-if="note" role="status">{{ note }}</span>
      <span v-else>仅列本类物料中尚未覆盖、未结案且当前草稿未引用的需求。单选可分批采购，多选按各行未覆盖量带入。</span>
      <RecordTable v-if="order" ref="table" :table-id="TABLE_ID_CONST.EMBEDDED.PURCHASE_DEMAND" row-key="key"
        :columns="[...columns, ...extensions]" :data-source="rows" :row-selection="selection" :loading="busy"
        :custom-row="bindRow" :pagination="false" :local-page="localPage" size="small" bordered :scroll="{ y: 'clamp(200px, calc(100dvh - 440px), 45dvh)' }"
        @local-rows="syncRows" @query-change="queryChanged" @column-visibility="anchors.changed" />
      <div v-if="rows.length" class="query-table-page">
        <span>可见 {{ matched.length }} 行，已选 {{ selected.length }} 行，还可追加 {{ remaining }} 行</span>
        <a-pagination v-if="hasPages" :current="detailPage" :page-size="size" :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal" :total="matched.length" size="small" show-size-changer show-quick-jumper @change="switchPage" />
      </div>
      <a-space v-if="selected.length === 1 || selected.length > remaining" wrap>
        <template v-if="selected.length === 1">
          <span>本次采购量</span>
          <DecimalNumber v-model:value="amount" :placeholder="displayDecimal(selected[0].remainingQty)" :disabled="busy" />
          <span>{{ selected[0].unitName }}</span>
        </template>
        <span v-if="selected.length > remaining">请减少所选行数</span>
      </a-space>
    </div>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { queryPlan } from '/@/api/business/order/material-plan/material-plan-api';
  import { canViewPlanLine } from '/@/api/business/order/material-plan/plan-source';
  import type { PlanOrder } from '/@/api/business/order/material-plan/material-plan-model';
  import type { Kind, Line } from '/@/api/business/order/order-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { useMaterialColumns } from '../reference-columns';
  import { availableDemand, canPickDemand, checkedDemand, type Demand } from './purchase-demand';

  const props = defineProps<{ kind: Kind; editing: boolean; existing: Line[]; remaining: number; partyId?: string | null }>();
  const emit = defineEmits<{ append: [lines: Line[]] }>();
  const user = useUserStore();
  const accessory = computed(() => props.kind === 'accessoryPurchase');
  const allowed = computed(() => canPickDemand(user, props.kind, props.editing));
  const title = computed(() => accessory.value ? '选待采购辅料' : '选待采购面料');
  const visible = ref(false), searching = ref(false), loading = ref(false), checking = ref(false);
  const busy = computed(() => searching.value || loading.value || checking.value);
  const orders = ref<{ value: string; label: string }[]>([]);
  const order = ref<PlanOrder>();
  const rows = ref<Demand[]>([]), keys = ref<string[]>([]);
  const { detailTable: table, matched, page: detailPage, size, localPage, hasPages, switchPage, queryChanged, syncRows } =
    useDetailPage(rows, keys, row => row.key);
  const note = ref(''), amount = ref<string | null>(null);
  const anchors = useReferenceAnchors();
  const columns = computed(() => [
    ['itemCode', '物料编号', 150], ['itemName', '物料名称', 180], ['po', 'PO', 125],
    ['plannedQty', '毛需求', 105], ['remainingQty', '未覆盖量', 115], ['unitName', '单位', 85],
    ['styleCode', '款号', 140], ['orderColor', '款色', 124], ['orderSize', '尺码', 100],
    ['spec', '规格', 128], ['colorCode', '色号', 107], ['color', '颜色', 108], ['usageName', '部位', 132],
  ].filter(([name]) => canViewPlanLine(user, String(name)) &&
    (!['itemCode', 'itemName'].includes(String(name)) || user.canViewField(props.kind + 'Line', String(name))))
    .map(([key, label, width]) => ({ dataIndex: String(key), title: String(label), width: Number(width), ellipsis: true,
      ...detailHeader<Demand>(key === 'remainingQty' || key === 'plannedQty', row => row[key as keyof Demand]),
    })));
  const extensions = useMaterialColumns<Demand>(() => rows.value, row => row.itemId, row => row.accessoryFlag,
    () => visible.value && allowed.value && !busy.value && columns.value.some(c =>
      ['itemCode', 'itemName'].includes(c.dataIndex) && anchors.visible(c.dataIndex)));
  const selected = computed(() => {
    const wanted = new Set(keys.value);
    return matched.value.filter(row => wanted.has(row.key));
  });
  const canAppend = computed(() => allowed.value && !busy.value && !!order.value && selected.value.length > 0 &&
    selected.value.length === keys.value.length && selected.value.length <= props.remaining);
  const selection = computed(() => ({
    selectedRowKeys: keys.value,
    onChange: (values: (string | number)[]) => {
      if (busy.value) return;
      keys.value = matched.value.filter(row => values.includes(row.key)).map(row => row.key);
      amount.value = null;
    },
  }));
  watch(() => keys.value.join(','), () => { amount.value = null; });
  function bindRow(row: Demand) {
    return { onDblclick: () => {
      if (busy.value || !matched.value.some(item => item.key === row.key) || keys.value.length > 1) return;
      if (keys.value[0] !== row.key) selection.value.onChange([row.key]);
      void confirm();
    } };
  }
  let generation = 0, page = 0, keyword = '', last = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let session = captureSession();
  const valid = (token: number) => token === generation && visible.value && allowed.value && isCurrentSession(session);
  function reset() {
    generation++;
    clearTimeout(timer);
    note.value = '';
    order.value = undefined;
    rows.value = [];
    queryChanged();
    keys.value = [];
    amount.value = null;
    checking.value = searching.value = loading.value = false;
  }
  function close() {
    visible.value = false;
    reset();
    orders.value = [];
  }
  function open() {
    if (!allowed.value || visible.value) return;
    if (!props.remaining) return message.warning('采购明细已满');
    session = captureSession();
    visible.value = true;
    search('', true);
  }
  function search(value: string, immediate = false) {
    if (!visible.value || checking.value) return;
    reset();
    keyword = value.trim().slice(0, 100);
    orders.value = [];
    page = 0;
    last = false;
    if (immediate) void loadOrders();
    else timer = setTimeout(loadOrders, 250);
  }
  async function loadOrders() {
    if (busy.value || last || !valid(generation)) return;
    const token = ++generation;
    searching.value = true;
    try {
      const { data } = await queryPlan({ pageNum: page + 1, pageSize: PAGE_SIZE, keyword: keyword || undefined,
        headersOnly: true, accessoryFlag: accessory.value });
      if (!valid(token)) return;
      page++;
      last = !data.list?.length || page * PAGE_SIZE >= Number(data.total);
      for (const item of data.list || []) {
        if (item.id && item.orderNo && !orders.value.some(row => row.value === item.id)) {
          orders.value.push({ value: item.id, label: item.orderNo });
        }
      }
      note.value = orders.value.length ? '' : '没有找到可见的生产订单';
    } catch (error) {
      if (!valid(token)) return;
      errorReporter.captureError(error);
      note.value = '生产订单读取失败，请刷新';
    } finally {
      if (token === generation) searching.value = false;
    }
  }
  function loadMore(event: Event) {
    const el = event.target as HTMLElement;
    if (el.scrollTop + el.clientHeight + 32 >= el.scrollHeight) void loadOrders();
  }
  async function read(id: string) {
    const { data } = await queryPlan({ pageNum: 1, pageSize: PAGE_SIZE, orderId: id, accessoryFlag: accessory.value });
    const current = data?.list?.[0];
    if (data?.list?.length !== 1 || !current || current.id !== id ||
      !orders.value.some(row => row.value === current.id && row.label === current.orderNo)) return;
    return current;
  }
  async function pick(id?: string) {
    if (checking.value || !valid(generation)) return;
    reset();
    if (!id || !orders.value.some(row => row.value === id)) return;
    const token = generation;
    loading.value = true;
    try {
      const result = await read(id);
      if (!valid(token)) return;
      if (!result) {
        note.value = '订单已变化或不可见，请重新选单';
        return;
      }
      order.value = result;
      try {
        rows.value = availableDemand(result, props.kind, user, props.existing);
        if (!rows.value.length) note.value = '没有可追加的需求，请核对物料分类、计划审核、当前草稿及未覆盖量';
      } catch (error) {
        note.value = error instanceof Error ? error.message : '请重新选单核对物料计划';
      }
    } catch (error) {
      if (!valid(token)) return;
      errorReporter.captureError(error);
      note.value = '物料计划读取失败，请刷新';
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  function refresh() {
    if (order.value) void pick(order.value.id);
    else search(keyword, true);
  }
  async function confirm() {
    if (!valid(generation) || !canAppend.value || !order.value) return;
    const original = order.value;
    const before = selected.value;
    const wanted = amount.value;
    const token = ++generation;
    checking.value = true;
    try {
      const result = await read(original.id);
      if (!valid(token)) return;
      if (!result || result.version !== original.version || props.remaining < before.length || wanted !== amount.value ||
        before.length !== selected.value.length || before.some((row, i) => row.key !== selected.value[i].key)) {
        note.value = '订单、额度或选择已变化，请刷新后重新核对';
        return;
      }
      try {
        const current = availableDemand(result, props.kind, user, props.existing);
        const lines = checkedDemand(before, current, props.kind, user, props.editing, wanted);
        if (!valid(token)) return;
        emit('append', lines);
        close();
      } catch (error) {
        note.value = error instanceof Error ? error.message : '请核对最新的需求和采购量';
      }
    } catch (error) {
      if (!valid(token)) return;
      errorReporter.captureError(error);
      note.value = '未能核对最新需求，未带入任何明细。请刷新后重试';
    } finally {
      if (token === generation) checking.value = false;
    }
  }
  watch(() => [props.kind, props.editing, props.partyId, allowed.value, user.loginStamp, user.fieldPermissionMap, user.permissionVersion], close, { flush: 'sync' });
  onBeforeUnmount(close);
  defineExpose({ open });
</script>
<style scoped>
  .purchase-demand {
    display: grid;
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .order {
    width: min(22rem, 64vw);
  }
</style>
