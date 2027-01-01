<template>
  <a-button v-if="access" :disabled="!ready || saving" @click="start">按生产单刷新用料</a-button>
  <a-modal
    v-model:open="open"
    title="按生产单刷新用料"
    :width="1280"
    :mask-closable="false"
    :closable="!saving && !blocked"
    :keyboard="!saving && !blocked"
    destroy-on-close
  >
    <div class="production-quote">
      <div class="overview">
        <strong>报价单 {{ target?.number || '当前草稿' }}</strong>
        <span>{{ target?.styleName }}</span>
        <span>{{ target?.customerName }}</span>
        <span>{{ [target?.color, target?.size].filter(Boolean).join(' · ') }}</span>
      </div>
      <ReferenceValues source="sampleQuote" label="目标报价" :id="target?.id" :enabled="open && ready && view('number')" />
      <p v-if="loading"><a-spin size="small" /> 正在核对报价与生产来源…</p>
      <template v-if="target && allowSelection">
        <div class="search">
          <a-input-search
            v-model:value="keyword"
            :disabled="loading || saving || blocked"
            placeholder="输入生产单号"
            :maxlength="120"
            allow-clear
            enter-button="查询"
            @search="search"
          />
          <a-radio-group v-model:value="status" :disabled="loading || saving || blocked" @change="search">
            <a-radio-button value="APPROVED">待财审</a-radio-button>
            <a-radio-button value="FINANCED">已财审</a-radio-button>
          </a-radio-group>
          <a-button :disabled="loading || saving || blocked" @click="resetQuery">重置</a-button>
        </div>
        <RecordTable
          :table-id="TABLE_ID_CONST.BUSINESS.SAMPLE_QUOTE_PRODUCTION_SOURCE"
          :columns="[...orderColumns, ...orderFields]"
          @column-visibility="orderAnchors.changed"
          :data-source="orders"
          :query="query"
          :loading="loading"
          :custom-row="orderList.customRow"
          :row-selection="selection"
          row-key="id"
          :pagination="false"
          :scroll="{ x: 'max-content', y: 'clamp(120px, 22dvh, 240px)' }"
          size="small"
          bordered
          @query-change="search"
        >
          <template #bodyCell="{ column, record, text }">
            <template v-if="column.dataIndex === 'status'">{{ statusNames[record.status] || '—' }}</template>
            <template v-else>{{ text || '—' }}</template>
          </template>
          <template #emptyText><a-empty description="没有符合条件的生产单" /></template>
        </RecordTable>
        <div class="query-table-page">
          <span class="record-count">已选 {{ preview?.productionOrderId ? 1 : 0 }} 条</span>
          <a-pagination
            :current="query.pageNum"
            :page-size="query.pageSize"
            :total="total"
            :disabled="loading || saving || blocked"
            :page-size-options="PAGE_SIZE_OPTIONS"
            :show-total="showTableTotal"
            size="small"
            show-size-changer
            show-quick-jumper
            show-less-items
            @change="paginate"
          />
        </div>
      </template>
      <a-alert v-if="hint" type="warning" :message="hint" show-icon />
      <template v-if="preview && differences && !blocked">
        <div class="overview">
          <strong>{{ preview.bound ? '原生产单' : '本次取价生产单' }} {{ preview.orderNo }}</strong>
          <span>只核对同客户、同款、适用色码和单位一致的可见用料。不会改挂生产单。</span>
        </div>
        <ReferenceValues source="productionOrder" label="生产单" :id="preview.productionOrderId" :enabled="open && ready" />
        <SampleImportLines
          v-if="differences.rows.length"
          :key="selectionEpoch"
          :table-id="TABLE_ID_CONST.BUSINESS.SAMPLE_QUOTE_PRODUCTION_LINES"
          title="生产单用料"
          :rows="differences.rows"
          :columns="[...materialColumns, ...materialFields]"
          @anchors="materialAnchors.changed"
          :disabled="saving || loading"
          @pick="pickLines"
        />
        <a-empty v-else description="没有符合授权、物料版本、单价及单位要求的适用用料" />
        <details v-if="differences.unmatched.length" class="preserved">
          <summary>有 {{ differences.unmatched.length }} 条原报价用料未唯一匹配，将原样保留</summary>
          <ul>
            <li v-for="line in differences.unmatched" :key="line.id">
              {{ line.materialName }} · {{ line.spec || '未指定规格' }}
            </li>
          </ul>
          <span>未列出来源不代表生产单没有该用料。请先检查权限和适用条件，需要移除的原行请在报价草稿中单独处理。</span>
        </details>
        <p v-if="selectionProblem" class="problem" role="alert">{{ selectionProblem }}</p>
        <a-checkbox v-if="updates" v-model:checked="confirmed" :disabled="saving || loading">
          确认覆盖 {{ updates }} 条原行的单耗、损耗率和单价，重新计算报价、利润和币种方案
        </a-checkbox>
      </template>
      <p v-else-if="allowSelection && !loading && !hint">选择同客户、同款且没有待批调整的生产单，再勾选需要刷新或追加的用料。</p>
    </div>
    <template #footer>
      <div class="actions">
        <span v-if="!blocked && selected.length">更新 {{ updates }} 条，新增 {{ selected.length - updates }} 条</span>
        <a-button :disabled="saving" @click="close">{{ blocked ? '关闭并刷新' : '取消' }}</a-button>
        <a-button type="primary" :loading="saving" :disabled="!canSubmit" @click="submit">确认刷新</a-button>
      </div>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { sampleApi, type DocumentRow } from '/@/api/business/sample/sample-api';
  import { quoteBatchApi } from '/@/api/business/sample/quote-batch-api';
  import { materialDifferences, materialRequest, refreshedMaterials, type MaterialPreview, type ProductionSource, type MaterialDifference } from '/@/api/business/sample/quote-production';
  import { orderApi, statusNames, type Order } from '/@/api/business/order/order-api';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useSourceColumns } from '/@/components/business/workforce/references';
  import { materialLinks } from './references';
  import SampleImportLines from './sample-import-lines.vue';

  const props = defineProps<{ quote?: DocumentRow; disabled: boolean; view: (key: string) => boolean }>();
  const emit = defineEmits<{ saved: [] }>();
  const session = captureSession();
  const user = useUserStore();
  const view = (key: string) => props.view(key);
  const sees = (resource: string, keys: string[]) => keys.every((key) => user.canViewField(resource, key));
  const access = computed(() =>
    user.permissionsReady &&
    ['sample:quote:query', 'sample:quote:update', 'sample:quote:refreshProduction', 'order:productionorder:query',
      'order:productionorder:transfer', 'product:item:query', 'customer:archive:query'].every((key) => user.hasPermission(key)) &&
    ['status', 'styleId', 'customerId', 'color', 'size', 'lines', 'materialId', 'spec', 'quantity', 'lossRate',
      'price', 'lineAmount', 'amount'].every(view) &&
    ['lines', 'quantity', 'lossRate', 'price'].every((key) => user.canEditField('sampleQuote', key)) &&
    sees('productionOrder', ['orderNo', 'status', 'lines', 'adjustmentStatus', 'partyId', 'productionBom']) &&
    sees('productionOrderLine', ['itemId', 'po', 'color', 'sizeName', 'quantity']) &&
    sees('productionOrderBom', ['itemId', 'childItemId', 'materialId', 'materialCode', 'materialName', 'accessoryFlag',
      'sourceVersion', 'usageName', 'specName', 'colorNumber', 'styleColor', 'styleSize', 'po', 'unitName', 'quantity', 'lossRate', 'price']) &&
    sees('productItem', ['colors', 'sizes']) && sees('customer', ['name']) &&
    (user.hasPermission('material:item:query') || user.hasPermission('material:accessory:query'))
  );
  const ready = computed(() => access.value && !props.disabled && !!props.quote?.id && props.quote.version != null &&
    !!props.quote.styleId && props.quote.status === 'DRAFT');
  const target = ref<DocumentRow>();
  const preview = ref<MaterialPreview>();
  const open = ref(false);
  const allowSelection = ref(false);
  const loading = ref(false);
  const saving = ref(false);
  const blocked = ref(false);
  const hint = ref('');
  const selected = ref<number[]>([]);
  const confirmed = ref(false);
  const selectionEpoch = ref(0);
  let epoch = 0;
  const active = (token: number) => token === epoch && open.value && ready.value && isCurrentSession(session);

  const orderColumns = computed(() => [
    { title: '生产单号', dataIndex: 'orderNo', width: 186, configurable: false },
    { title: '状态', dataIndex: 'status', width: 112, configurable: false },
    ...(user.canViewField('productionOrder', 'orderDate') ? [{ title: '开单日期', dataIndex: 'orderDate', width: 125 }] : []),
  ]);
  const materialColumns = [
    { title: '处理方式', dataIndex: 'issue', width: 140, configurable: false },
    { title: '面辅料', dataIndex: 'materialName', width: 180, configurable: false },
    { title: '规格', dataIndex: 'spec', width: 110, configurable: false },
    { title: '使用部位', dataIndex: 'usageName', width: 110, configurable: false },
    { title: '料色号', dataIndex: 'colorNumber', width: 96, configurable: false },
    { title: 'PO', dataIndex: 'po', width: 96, configurable: false },
    { title: '单位', dataIndex: 'unitName', width: 85, configurable: false },
    { title: '原单耗', dataIndex: 'oldQuantity', width: 105, configurable: false },
    { title: '新单耗', dataIndex: 'quantity', width: 105, configurable: false },
    { title: '原损耗率（%）', dataIndex: 'oldLoss', width: 122, configurable: false },
    { title: '新损耗率（%）', dataIndex: 'lossRate', width: 122, configurable: false },
    { title: '原单价', dataIndex: 'oldPrice', width: 105, configurable: false },
    { title: '新单价', dataIndex: 'price', width: 105, configurable: false },
  ];
  const differences = computed(() => target.value && preview.value ? materialDifferences(target.value, preview.value) : undefined);
  const updates = computed(() => selected.value.filter((seq) => differences.value?.rows[seq - 1]?.action === 'UPDATE').length);
  const selectionProblem = computed(() => {
    if (!selected.value.length || !target.value || !preview.value) return '';
    if ((target.value.lines?.length ?? 0) + selected.value.length - updates.value > 500) return '追加后用料超过 500 条，请减少勾选项。';
    if (!materialRequest(target.value, preview.value, selected.value, true)) return '同一物料和规格只能选择一项，请核对部位、色号和 PO。';
    return '';
  });
  const canSubmit = computed(() => ready.value && !saving.value && !loading.value && !blocked.value && !!differences.value &&
    !!selected.value.length && !selectionProblem.value && (!updates.value || confirmed.value));
  function pickLines(lines: number[]) {
    if (saving.value || loading.value || !differences.value) return;
    confirmed.value = false;
    selected.value = [...lines];
  }
  function clearSelection() {
    preview.value = undefined;
    confirmed.value = false;
    selected.value = [];
    selectionEpoch.value++;
    hint.value = '';
  }

  const query = reactive<HeaderQuery & { pageNum: number; pageSize: number }>({ pageNum: 1, pageSize: PAGE_SIZE });
  const orders = ref<Order[]>([]);
  const keyword = ref('');
  const searched = ref('');
  const orderAnchors = useReferenceAnchors();
  const materialAnchors = useReferenceAnchors();
  // 仅在原列实际可见时按真实来源键读取授权扩展，面料、辅料分别校验。
  const orderFields = useSourceColumns<Order>(() => orders.value,
    () => open.value && allowSelection.value && ready.value && !blocked.value &&
      keyword.value.trim() === searched.value && orderAnchors.visible('orderNo'), [
      { source: 'productionOrder', slot: 'order', label: '生产单', id: (row) => row.id },
    ]);
  const materialFields = useSourceColumns<MaterialDifference>(() => differences.value?.rows ?? [],
    () => open.value && ready.value && !blocked.value && materialAnchors.visible('materialName'),
    materialLinks<MaterialDifference>((row) => row.materialId, () => view('materialId'), (row) => row.accessoryFlag), 'detail');
  const total = ref(0);
  const status = ref('APPROVED');
  const selectionDisabled = () => !allowSelection.value || blocked.value || !ready.value || loading.value || saving.value ||
    !isCurrentSession(session) || keyword.value.trim() !== searched.value;
  const orderList = useRecordList(() => orders.value, { disabled: selectionDisabled });
  const selectable = (row: Order) => row.id && row.version != null && row.orderNo && row.status === status.value &&
    row.adjustmentStatus !== 'PENDING';
  const selection = computed(() => ({
    type: 'radio' as const,
    selectedRowKeys: orderList.current?.id ? [orderList.current.id] : [],
    getCheckboxProps: (row: Order) => ({ disabled: selectionDisabled() || !selectable(row), 'aria-label': '选择生产单 ' + row.orderNo }),
    onSelect: (row: Order) => {
      if (!selectionDisabled() && selectable(row)) orderList.locate(row.id);
    },
  }));
  async function loadOrders() {
    if (!allowSelection.value || blocked.value || saving.value || !target.value || !active(epoch)) return;
    const token = ++epoch;
    clearSelection();
    orderList.locate(undefined);
    searched.value = keyword.value.trim();
    orders.value = [];
    total.value = 0;
    loading.value = true;
    try {
      const { data } = await orderApi('productionOrder').page({
        ...query, keyword: searched.value || undefined, status: status.value, partyId: target.value.customerId || undefined,
      });
      if (!active(token)) return;
      orders.value = data.list;
      total.value = Number(data.total);
    } catch {
      if (active(token)) hint.value = '未能取得可用生产单，请核对查询条件、权限后重新查询。';
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function search() {
    query.pageNum = 1;
    void loadOrders();
  }
  function resetQuery() {
    keyword.value = '';
    status.value = 'APPROVED';
    query.headerFilters = undefined;
    query.headerSort = undefined;
    search();
  }
  function paginate(page: number, size: number) {
    query.pageNum = size !== query.pageSize || keyword.value.trim() !== searched.value ? 1 : page;
    query.pageSize = size;
    void loadOrders();
  }
  watch(keyword, () => {
    if (keyword.value.trim() !== searched.value && allowSelection.value) {
      clearSelection();
      orderList.locate(undefined);
      hint.value = '请先查询，再选择生产单。';
    }
  });
  watch(() => orderList.current, (row) => {
    if (selectionDisabled()) return;
    clearSelection();
    if (!row) return;
    if (!selectable(row)) {
      hint.value = '请选择已审核、没有待批调整且版本完整的生产单。';
      return;
    }
    void compare({ productionOrderId: row.id!, productionOrderVersion: row.version! });
  });

  async function compare(order?: ProductionSource) {
    if (!target.value?.id || target.value.version == null || !active(epoch) || saving.value || blocked.value) return;
    const token = ++epoch;
    clearSelection();
    loading.value = true;
    try {
      const { data } = await quoteBatchApi.productionMaterials(target.value.id, target.value.version, order);
      if (!active(token) || !target.value) return;
      if (!order && data.version === target.value.version && data.bound === false && !data.productionOrderId) {
        allowSelection.value = true;
        resetQuery();
        return;
      }
      // 手工选单不能更改原绑定，绑定单首次加载须由后台明确返回原单。
      if (data.bound !== !order || !materialDifferences(target.value, data, order)) {
        hint.value = '生产单、报价行或版本未能核对，请刷新原单后重试。';
        return;
      }
      preview.value = data;
    } catch {
      if (active(token)) hint.value = '未能核对生产用料，请检查生产单状态、客户、款号、版本和权限。';
    } finally {
      if (token === epoch) loading.value = false;
    }
  }

  async function start() {
    const row = props.quote;
    if (!ready.value || !row?.id || !isCurrentSession(session) || open.value || saving.value) return;
    const token = ++epoch;
    clearSelection();
    target.value = undefined;
    allowSelection.value = false;
    blocked.value = false;
    orders.value = [];
    orderList.locate(undefined);
    open.value = true;
    loading.value = true;
    try {
      const { data } = await sampleApi('quote').detail(row.id);
      if (!active(token)) return;
      if (data.status !== 'DRAFT' || data.id !== row.id || data.version !== row.version || data.styleId !== row.styleId || !Array.isArray(data.lines)) {
        hint.value = '报价或权限已变更，请关闭并刷新后重选。';
        blocked.value = true;
        return;
      }
      target.value = data;
      await compare();
    } catch {
      if (active(token)) hint.value = '无法读取报价草稿，请核对单据与权限后重试。';
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function close() {
    if (saving.value) return;
    open.value = false;
    if (blocked.value) emit('saved');
  }
  watch(() => [props.quote?.id, props.quote?.version, props.quote?.styleId, ready.value], () => {
    open.value = false;
  });
  watch(open, (value) => {
    if (value) return;
    ++epoch;
    loading.value = false;
    allowSelection.value = false;
    target.value = undefined;
    orders.value = [];
    clearSelection();
  }, { flush: 'sync' });
  onBeforeUnmount(() => {
    ++epoch;
    open.value = false;
  });
  async function submit() {
    const before = target.value;
    const material = preview.value;
    if (!active(epoch) || !canSubmit.value || !before || !material) return;
    const request = materialRequest(before, material, selected.value, confirmed.value);
    if (!request) return;
    const token = ++epoch;
    saving.value = true;
    try {
      const result = await quoteBatchApi.refreshProduction(request);
      if (!active(token)) return;
      if (result.data !== request.id) {
        blocked.value = true;
        hint.value = '保存回执未能确认。请关闭并刷新原报价后核对，不要重复提交。';
        return;
      }
      const { data } = await sampleApi('quote').detail(request.id);
      if (!active(token)) return;
      if (!refreshedMaterials(before, material, request, data)) {
        blocked.value = true;
        hint.value = '已收到保存回执，重新读取的版本或明细与预期不符。请关闭并刷新核对，不要重复提交。';
        return;
      }
      open.value = false;
      message.success('用料已刷新并核对，请检查报价与利润');
      emit('saved');
    } catch {
      if (active(token)) {
        blocked.value = true;
        hint.value = '暂时无法确认本次修改。请关闭并重新读取报价，核对版本和明细后再操作。';
      }
    } finally {
      saving.value = false;
    }
  }
</script>

<style scoped>
  .production-quote {
    display: grid;
    gap: 12px;
    grid-template-columns: minmax(0, 1fr);
    max-height: min(72dvh, 900px);
    overflow: auto;
    padding-right: 4px;
  }
  .search,
  .actions,
  .overview {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .search :deep(.ant-input-search) {
    max-width: min(100%, 320px);
  }
  .actions {
    justify-content: flex-end;
  }
  .preserved summary {
    cursor: pointer;
  }
  .preserved ul {
    max-height: 128px;
    overflow: auto;
    margin-block: 8px;
    overflow-wrap: anywhere;
  }
  .problem {
    color: var(--ant-color-error, #cf1322);
    margin: 0;
  }
</style>
