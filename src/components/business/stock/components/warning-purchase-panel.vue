<template>
  <a-button v-if="visible" :disabled="!!selection || !eligible(props.rows)" title="选择同仓的面料或辅料预警，最多 50 条，合并为一张采购草稿" @click="show">
    预警转采购
  </a-button>
  <RecordPanel v-if="selection" :open="true" title="预警转采购" :dirty="false" :busy="locked" :initial-dock-width="820" @close="close">
    <div v-if="loading" class="measuring" role="status">
      <a-spin />正在核对库存和采购占用（{{ measured }} / {{ selection.length }}）
    </div>
    <a-alert v-else-if="!first" type="error" show-icon message="无法读取预警测算。请核对仓库、物料及采购单权限，或重新查询。" />
    <template v-else>
      <div v-if="previews.length > 1" ref="overview" class="overview">
        <RecordTable
          @column-visibility="overviewAnchors.changed"
          ref="overviewTable"
          :table-id="TABLE_ID_CONST.BUSINESS.WARNING_PURCHASE_OVERVIEW"
          row-key="id"
          :columns="overviewColumns"
          :data-source="previews"
          :custom-row="list.customRow"
          bordered
          size="small"
          :pagination="false"
          :scroll="{ x: 'max-content', y: 'clamp(160px, 37vh, 480px)' }"
          @rows-change="alignHistory"
        >
          <template #action>
            <strong>合并 {{ previews.length }} 条预警</strong>
            <span>{{ first.category }} · {{ first.warehouseName }}</span>
            <span class="hint">选中一行查看转单历史</span>
            <a-button v-if="itemsFailed" type="link" size="small" @click="reloadItems">重试物料字段</a-button>
            <template v-if="shown < previews.length">
              <span role="status">当前显示 {{ shown }} 条，仍按全部 {{ previews.length }} 条合并</span>
              <a-button @click="overviewTable?.reset()">清除筛选</a-button>
            </template>
          </template>
          <template #bodyCell="{ column, record, text }">
            <template v-if="column.dataIndex === 'itemCode'">
              <span class="row-number">{{ lineNumbers.get(record.id) }}.</span>
              <strong>{{ record.itemCode }}</strong>
              <div>{{ record.itemName }}</div>
            </template>
            <template v-else-if="column.dataIndex === 'suggestedQuantity'">
              <strong v-if="needsPurchase(record)" class="suggestion">{{ displayDecimal(text) }}</strong>
              <a-tag v-else color="warning">无需补货</a-tag>
            </template>
            <template v-else-if="column.align === 'right'">{{ displayDecimal(text) }}</template>
            <template v-else-if="column.dataIndex === 'color' || column.dataIndex === 'spec'">{{ text || '全部' }}</template>
            <template v-else>{{ text || '—' }}</template>
          </template>
          <template #emptyText><span class="hint" role="status">没有符合筛选条件的预警</span></template>
        </RecordTable>
        <a-alert
          v-if="blockedLines.length"
          type="warning"
          show-icon
          :message="'第 ' + blockedLines.join('、') + ' 行无需补货，请关闭并仅勾选仍需补货的行。'"
        />
        <div class="hint">{{ ruleHint }}</div>
      </div>
      <template v-else>
        <div class="identity">{{ first.itemCode }} · {{ first.itemName }}</div>
        <ReferenceValues :source="itemSource" label="物料" :id="first.itemId" :enabled="canReadSources" />
        <div>{{ first.category }} · {{ first.warehouseName }} · 单位 {{ first.unit }}</div>
        <ReferenceValues source="basicWarehouse" label="仓库" :id="first.warehouseId" :enabled="canReadSources" />
        <ReferenceValues source="stockSafety" label="安全库存" :id="first.safetyId" :enabled="canReadSources && user.canViewField('stockSafety', 'number')" />
        <div v-if="first.materialBarcode && showBarcode">物料规格条码 {{ first.materialBarcode }}</div>
        <div v-if="first.color || first.spec">颜色 {{ first.color || '全部' }} · 规格 {{ first.spec || '全部' }}</div>
        <dl class="quantities">
          <div v-for="(title, key) in quantities" :key="key">
            <dt>{{ title }}</dt>
            <dd>{{ displayDecimal(first[key]) }}</dd>
          </div>
        </dl>
        <a-alert
          show-icon
          type="info"
          :message="needsPurchase(first) ? '建议采购 ' + displayDecimal(first.suggestedQuantity) + ' ' + first.unit : '当前无需补货'"
          :description="ruleHint"
        />
      </template>
      <RecordSection v-if="preview" child title="转单历史">
        <template #meta>
          <span v-if="previews.length > 1" class="history-source" aria-live="polite">
            第 {{ lineNumbers.get(preview.id) }} 行 · {{ [preview.itemCode, preview.itemName, preview.color, preview.spec].filter(Boolean).join(' · ') }}
          </span>
          <a-button v-if="ordersFailed" type="link" size="small" @click="reloadOrders">重试采购单字段</a-button>
          <div class="table-setting-block">
            <TableOperator
              v-model="columns"
              :table-id="TABLE_ID_CONST.BUSINESS.STOCK_WARNING_PURCHASE"
              :show-fullscreen="false"
              :refresh="reload"
              @columns-state="referenceSettingsChanged"
            />
          </div>
        </template>
        <a-empty v-if="!columns.length" description="所有列已隐藏，请在列设置中恢复" />
        <RecordTable
          v-else
          :key="preview.id"
          row-key="id"
          :columns="personalListColumns"
          :data-source="preview.purchaseHistory"
          bordered
          size="small"
          :pagination="false"
          :scroll="{ x: 'max-content', y: 'clamp(144px, 28vh, 380px)' }"
        >
          <template #bodyCell="{ column, text }">
            <template v-if="column.dataIndex === 'quantity'">{{ displayDecimal(text) }}</template>
            <template v-else-if="column.dataIndex === 'status'">{{ text === 'DELETED' ? '已删除' : statusNames[text] || '—' }}</template>
          </template>
          <template #emptyText><span class="hint" role="status">暂无可查看的转单记录</span></template>
        </RecordTable>
      </RecordSection>
    </template>
    <template #footer="{ close: dismiss }">
      <a-space wrap>
        <a-button :disabled="locked" @click="dismiss">关闭</a-button>
        <a-button :loading="loading" :disabled="locked || loading" @click="reload">重新测算</a-button>
        <a-button v-if="canCreate" type="primary" :loading="starting" :disabled="locked || !form" @click="create">
          新建{{ first?.category }}采购单
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
  <OrderForm v-if="orderCategory && (canCreate || form?.open)" ref="form" :key="orderCategory" :kind="warningKind(orderCategory)" @saved="refreshSource" />
</template>

<script setup lang="ts">
  import { useReferenceAnchors, useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue';
  import Decimal from 'decimal.js';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { statusNames } from '/@/api/business/order/order-api';
  import type { StockRow } from '/@/api/business/stock/stock-report-api';
  import { warningPurchaseApi, type WarningPurchase } from '/@/api/business/stock/warning-purchase-api';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { useReportAccess } from '../report-permissions';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { warningKind, canMeasureWarning, canCreateWarning } from '../warning-purchase';

  const OrderForm = defineAsyncComponent(() => import('/@/components/business/order/form.vue').then((module) => module.default));
  const props = defineProps<{ rows: StockRow[] }>();
  const user = useUserStore();
  const { sourceView } = useReportAccess('warning');
  const visible = computed(() => canMeasureWarning(user, '面料', sourceView) || canMeasureWarning(user, '辅料', sourceView));
  function eligible(rows: StockRow[]) {
    if (!rows.length || rows.length > 50) return false;
    const { category, warehouseName } = rows[0];
    if (category !== '面料' && category !== '辅料') return false;
    if (rows.some((row) => !row.id || row.category !== category || row.warehouseName !== warehouseName)) return false;
    if (new Set(rows.map((row) => row.id)).size !== rows.length) return false;
    // 合并前已核实同类。每批只需复核一次共用的来源及采购明细字段权限。
    const line = warningKind(category) + 'Line';
    return (
      canMeasureWarning(user, category, sourceView) &&
      (!rows.some((row) => row.color) ||
        (sourceView('color', category) && user.canViewField(line, 'color') && user.canViewField(line, 'colorCode'))) &&
      (!rows.some((row) => row.spec) || (sourceView('spec', category) && user.canViewField(line, 'spec')))
    );
  }
  const selection = ref<StockRow[]>();
  const orderCategory = computed(() => {
    const category = selection.value?.[0]?.category;
    return category === '面料' || category === '辅料' ? category : undefined;
  });
  const previews = ref<WarningPurchase[]>([]);
  const first = computed(() => previews.value[0]);
  const loading = ref(false);
  const measured = ref(0);
  const starting = ref(false);
  const form = ref<InstanceType<typeof OrderForm>>();
  const locked = computed(() => starting.value || !!form.value?.open);
  const list = useRecordList(() => previews.value, { disabled: () => locked.value });
  const preview = computed(() => list.current);
  const lineNumbers = computed(() => new Map(previews.value.map((row, index) => [row.id, index + 1])));
  const shown = ref(0);
  const overview = ref<HTMLElement>();
  const overviewTable = ref<{ reset: () => void }>();
  const overviewWidth = ref(0);
  const compact = computed(() => overviewWidth.value > 0 && overviewWidth.value < 480);
  watch(overview, (node, _, cleanup) => {
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => (overviewWidth.value = entry.contentRect.width));
    observer.observe(node);
    cleanup(() => observer.disconnect());
  });
  // 筛选和排序只控制浏览范围。转单始终按原始列表顺序传递全部测算行。
  function alignHistory(rows: readonly WarningPurchase[]) {
    shown.value = rows.length;
    if (!rows.some((row) => row.id === preview.value?.id)) list.locate(rows[0]?.id);
  }
  const needsPurchase = (row: WarningPurchase) => !!row.suggestedQuantity && new Decimal(row.suggestedQuantity).gt(0);
  const blockedLines = computed(() => previews.value.flatMap((entry, index) => (needsPurchase(entry) ? [] : [index + 1])));
  const canCreate = computed(
    () =>
      !!selection.value &&
      eligible(selection.value) &&
      previews.value.length === selection.value.length &&
      previews.value.every((entry) => canCreateWarning(user, warningKind(entry.category), entry))
  );
  const ruleHint = '可用量已扣库存占用。可用量加采购在途和草稿占用后仍低于下限，才补至上限。未设上限时补至下限。保存时重新核对。';
  const quantities = {
    balance: '实存',
    reserved: '库存占用',
    available: '可用',
    lowerQuantity: '库存下限',
    upperQuantity: '库存上限',
    transitQuantity: '采购在途',
    draftQuantity: '草稿占用',
  };
  const showBarcode = computed(() => first.value && sourceView('materialBarcode', first.value.category) && previews.value.some((row) => row.materialBarcode));
  const quantityColumn = (dataIndex: keyof typeof quantities | 'suggestedQuantity') => ({
    title: dataIndex === 'suggestedQuantity' ? '建议采购' : quantities[dataIndex],
    dataIndex,
    width: dataIndex === 'balance' || dataIndex === 'available' ? 96 : 112,
    align: 'right',
    headerValue: (row: WarningPurchase) => displayDecimal(row[dataIndex]),
    headerCompare: compareNumber,
  });
  // 预警 id 是安全库存明细键。物料和历史采购均只按各自的真实主档键读取。
  const canReadSources = computed(() =>
    !loading.value && !!selection.value && previews.value.length === selection.value.length && eligible(previews.value)
  );
  const itemSource = computed(() => orderCategory.value === '面料' ? 'materialItem' :
    orderCategory.value === '辅料' ? 'materialAccessory' : undefined);
  const overviewAnchors = useReferenceAnchors();
  const { columns: itemColumns, failed: itemsFailed, reload: reloadItems } = useReferenceFields<WarningPurchase>({
    source: () => itemSource.value, label: '物料', slot: 'warningItem', view: 'detail',
    enabled: () => canReadSources.value && previews.value.length > 1 && overviewAnchors.visible('itemCode'),
    rows: () => previews.value,
    id: row => row.category === orderCategory.value ? row.itemId : undefined,
  });
  const warehouse = useReferenceFields<WarningPurchase>({
    source: 'basicWarehouse', label: '仓库', slot: 'warningWarehouse', view: 'detail',
    enabled: () => canReadSources.value && previews.value.length > 1 && overviewAnchors.ready.value,
    rows: () => previews.value,
    id: row => row.warehouseName ? row.warehouseId : undefined,
  });
  const safety = useReferenceFields<WarningPurchase>({
    source: 'stockSafety', label: '安全库存', slot: 'warningSafety', view: 'detail',
    enabled: () => canReadSources.value && previews.value.length > 1 &&
      overviewAnchors.visible('lowerQuantity', 'upperQuantity') && user.canViewField('stockSafety', 'number'),
    rows: () => previews.value,
    id: row => row.safetyId,
  });
  const overviewColumns = computed(() => [
    {
      title: compact.value ? '物料' : '物料编码 / 名称',
      dataIndex: 'itemCode',
      width: compact.value ? 138 : 186,
      configurable: false,
      fixed: overviewWidth.value >= 300 ? 'left' : undefined,
      headerValue: (row: WarningPurchase) => [row.itemCode, row.itemName].join(' '),
    },
    quantityColumn('suggestedQuantity'),
    { title: '单位', dataIndex: 'unit', width: 96 },
    ...(['color', 'spec'] as const)
      .filter((key) => previews.value.some((row) => row[key]) && sourceView(key, first.value.category))
      .map((key) => ({
        title: key === 'color' ? '颜色' : '规格',
        dataIndex: key,
        width: 100,
        headerValue: (row: WarningPurchase) => row[key] || '全部',
      })),
    quantityColumn('available'),
    quantityColumn('lowerQuantity'),
    quantityColumn('upperQuantity'),
    quantityColumn('transitQuantity'),
    quantityColumn('draftQuantity'),
    quantityColumn('balance'),
    quantityColumn('reserved'),
    ...(showBarcode.value ? [{ title: '物料规格条码', dataIndex: 'materialBarcode', width: 180 }] : []),
    ...itemColumns.value,
    ...warehouse.columns.value,
    ...safety.columns.value,
  ]);
  const historyColumns = () => [
    { title: '采购单号', dataIndex: 'orderNo', width: 138 },
    { title: '采购量', dataIndex: 'quantity', width: 110, align: 'right', headerCompare: compareNumber },
    { title: '状态', dataIndex: 'status', width: 96 },
  ];
  const columns = ref<TableColumn[]>(historyColumns());
  type HistoryRow = WarningPurchase['purchaseHistory'][number];
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => historyDisplay.value,
  );
  const { columns: orderColumns, failed: ordersFailed, reload: reloadOrders } = useReferenceFields<HistoryRow>({
    source: () => orderCategory.value && warningKind(orderCategory.value), label: '采购单', slot: 'warningOrder', view: 'detail',
    enabled: () => canReadSources.value && !!preview.value &&
      referenceVisible('orderNo'),
    rows: () => preview.value?.purchaseHistory ?? [],
    // 已删除采购只保留原单号、状态及数量，不按单号匹配重建的采购单。
    id: row => row.status !== 'DELETED' && row.orderNo ? row.id : undefined,
  });
  const historyDisplay = computed(() => [...columns.value, ...orderColumns.value]);
  let generation = 0;
  function show() {
    if (selection.value || !eligible(props.rows)) return;
    selection.value = [...props.rows];
    void reload();
  }
  function reload() {
    return measure(false);
  }
  function refreshSource() {
    return measure(true);
  }
  async function measure(saved: boolean) {
    const rows = selection.value;
    if (!rows || !eligible(rows) || (!saved && (locked.value || loading.value))) return;
    const session = captureSession();
    const token = ++generation;
    const focusedId = preview.value?.id;
    loading.value = true;
    measured.value = 0;
    if (!saved) {
      columns.value = historyColumns();
      previews.value = [];
    }
    let synchronized = false;
    try {
      // 小批次测算，任何一行失败均不得将其余行作为完整选择转出。
      const results: WarningPurchase[] = [];
      for (let i = 0; i < rows.length; i += 5) {
        const batch = await Promise.all(rows.slice(i, i + 5).map((row) => warningPurchaseApi.preview(row.id)));
        if (generation !== token || !isCurrentSession(session) || !eligible(rows)) return;
        for (const { data } of batch) {
          const row = rows[results.length];
          if (data?.id !== row.id || data.category !== row.category || (results.length && data.warehouseName !== results[0].warehouseName)) return;
          results.push(data);
        }
        measured.value = results.length;
      }
      if (!eligible(results)) return;
      previews.value = results;
      synchronized = true;
      shown.value = results.length;
      list.locate(focusedId ?? results[0].id);
    } catch {
      // 保持空白，禁止在测算失败后使用旧额度。
    } finally {
      if (generation === token) {
        if (!synchronized) previews.value = [];
        loading.value = false;
      }
    }
  }
  async function create() {
    if (!first.value || !canCreate.value || locked.value || !form.value) return;
    starting.value = true;
    try {
      const [source, ...additional] = previews.value;
      if (additional.length) await form.value.startWarning(source, additional);
      else await form.value.startWarning(source);
    } finally {
      starting.value = false;
    }
  }
  // 保存时已原位测算，主动关闭后再核对可能变化的额度和转单历史。
  watch(
    () => form.value?.open,
    (open, previous) => {
      if (previous && !open) void reload();
    }
  );
  function close() {
    generation++;
    loading.value = false;
    selection.value = undefined;
    previews.value = [];
  }
  watch(
    () => selection.value && (!eligible(selection.value) || (!!first.value && !eligible(previews.value))),
    (revoked) => {
      if (revoked) close();
    }
  );
  onBeforeUnmount(close);
</script>

<style scoped>
  .measuring {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .overview,
  .history-source {
    min-width: 0;
    overflow-wrap: anywhere;
    font-variant-numeric: tabular-nums;
  }
  .overview :deep(.table-operate-block) {
    min-height: var(--ant-control-height, 32px);
  }
  .history-source {
    flex: 1 1 0;
  }
  .row-number,
  .hint {
    color: var(--di-secondary);
    font-size: 13px;
  }
  .row-number {
    margin-inline-end: 8px;
  }
  .suggestion {
    color: var(--di-link);
  }
  .overview > .hint,
  .overview > .ant-alert {
    margin-top: 8px;
  }
  .table-setting-block {
    margin-inline-start: auto;
  }
  .identity {
    font-size: 16px;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .quantities {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(132px, 1fr));
    gap: 12px;
    margin: 16px 0;
  }
  .quantities dt {
    opacity: 0.75;
  }
  .quantities dd {
    margin: 0;
    font-size: 16px;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
</style>
