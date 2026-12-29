<template>
  <a-button v-if="visible" :disabled="!!selection || !eligible(rows)" title="选择同仓的面料或辅料预警，最多 50 条，合并为一张采购草稿" @click="show">
    预警转采购
  </a-button>
  <RecordPanel v-if="selection" :open="true" title="预警转采购" :dirty="false" :busy="locked" :initial-dock-width="820" @close="close">
    <a-spin v-if="loading" tip="正在核对库存和采购占用" />
    <a-alert v-else-if="!preview" type="error" show-icon message="无法读取预警测算。请核对仓库、物料及采购单权限，或重新查询。" />
    <template v-else>
      <template v-if="previews.length > 1">
        <div class="selection-title">合并 {{ previews.length }} 条预警，选中一行可查看测算和转单历史</div>
        <a-select v-model:value="active" class="selection-picker" aria-label="切换预警明细" :disabled="locked" :options="previewOptions" />
        <a-alert v-if="!allPositive" type="warning" show-icon message="部分预警无需补货，请关闭并仅勾选仍需补货的行。" />
      </template>
      <div class="identity">{{ preview.itemCode }} · {{ preview.itemName }}</div>
      <div>{{ preview.category }} · {{ preview.warehouseName }} · 单位 {{ preview.unit }}</div>
      <div v-if="preview.materialBarcode">物料规格条码 {{ preview.materialBarcode }}</div>
      <div v-if="preview.color || preview.spec">颜色 {{ preview.color || '全部' }} · 规格 {{ preview.spec || '全部' }}</div>
      <dl class="quantities">
        <div v-for="(title, key) in quantities" :key="key">
          <dt>{{ title }}</dt>
          <dd>{{ displayDecimal(preview[key]) }}</dd>
        </div>
      </dl>
      <a-alert
        show-icon
        type="info"
        :message="positive ? '建议采购 ' + displayDecimal(preview.suggestedQuantity) + ' ' + preview.unit : '当前无需补货'"
        description="可用量已扣库存占用。可用量加采购在途和草稿占用后仍低于下限，才补至上限。未设上限时补至下限。保存时重新核对。"
      />
      <div class="table-btn-block">
        <div class="table-operate-block"><strong>转单历史</strong></div>
        <div class="table-setting-block">
          <TableOperator v-model="columns" :table-id="TABLE_ID_CONST.BUSINESS.STOCK_WARNING_PURCHASE" :show-fullscreen="false" :refresh="reload" />
        </div>
      </div>
      <a-empty v-if="!columns.length" description="所有列已隐藏，请在列设置中恢复" />
      <RecordTable
        v-else
        row-key="id"
        :columns="columns"
        :data-source="preview.purchaseHistory"
        bordered
        size="small"
        :pagination="false"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, text }">
          <template v-if="column.dataIndex === 'quantity'">{{ displayDecimal(text) }}</template>
          <template v-else-if="column.dataIndex === 'status'">{{ text === 'DELETED' ? '已删除' : statusNames[text] || '—' }}</template>
        </template>
        <template #emptyText><a-empty description="暂无可查看的转单记录" /></template>
      </RecordTable>
    </template>
    <template #footer="{ close: dismiss }">
      <a-button :disabled="locked" @click="dismiss">关闭</a-button>
      <a-button :loading="loading" :disabled="locked" @click="reload">重新测算</a-button>
      <a-button v-if="canCreate" type="primary" :loading="starting" :disabled="locked || !form" @click="create">
        新建{{ preview?.category }}采购单
      </a-button>
    </template>
  </RecordPanel>
  <OrderForm v-if="canCreate && preview" ref="form" :key="preview.category" :kind="warningKind(preview.category)" />
</template>

<script setup lang="ts">
  import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue';
  import Decimal from 'decimal.js';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { statusNames } from '/@/api/business/order/order-api';
  import type { StockRow } from '/@/api/business/stock/stock-report-api';
  import { warningPurchaseApi, type WarningPurchase } from '/@/api/business/stock/warning-purchase-api';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { useReportAccess } from '../report-permissions';
  import { warningKind, canMeasureWarning, canCreateWarning } from '../warning-purchase';

  const OrderForm = defineAsyncComponent(() => import('/@/components/business/order/form.vue').then((module) => module.default));
  const props = defineProps<{ rows: StockRow[] }>();
  const user = useUserStore();
  const { sourceView } = useReportAccess('warning');
  const visible = computed(() => canMeasureWarning(user, '面料', sourceView) || canMeasureWarning(user, '辅料', sourceView));
  const eligible = (rows: StockRow[]) =>
    rows.length > 0 &&
    rows.length <= 50 &&
    rows.every(
      (row) =>
        !!row.id &&
        row.category === rows[0].category &&
        row.warehouseName === rows[0].warehouseName &&
        (row.category === '面料' || row.category === '辅料') &&
        canMeasureWarning(user, row.category, sourceView) &&
        (!row.color ||
          (sourceView('color', row.category) &&
            user.canViewField(warningKind(row.category) + 'Line', 'color') &&
            user.canViewField(warningKind(row.category) + 'Line', 'colorCode'))) &&
        (!row.spec || (sourceView('spec', row.category) && user.canViewField(warningKind(row.category) + 'Line', 'spec')))
    );
  const selection = ref<StockRow[]>();
  const previews = ref<WarningPurchase[]>([]);
  const active = ref(0);
  const previewOptions = computed(() =>
    previews.value.map((entry, index) => ({
      value: index,
      label: [index + 1 + '. ' + entry.itemCode, entry.itemName, entry.color, entry.spec, '建议 ' + displayDecimal(entry.suggestedQuantity) + ' ' + entry.unit]
        .filter(Boolean)
        .join(' · '),
    }))
  );
  const preview = computed(() => previews.value[active.value]);
  const loading = ref(false);
  const starting = ref(false);
  const form = ref<InstanceType<typeof OrderForm>>();
  const locked = computed(() => starting.value || !!form.value?.open);
  const positive = computed(() => !!preview.value?.suggestedQuantity && new Decimal(preview.value.suggestedQuantity).gt(0));
  const allPositive = computed(() => previews.value.every((entry) => new Decimal(entry.suggestedQuantity).gt(0)));
  const canCreate = computed(
    () =>
      !!selection.value &&
      eligible(selection.value) &&
      previews.value.length === selection.value.length &&
      previews.value.every((entry) => canCreateWarning(user, warningKind(entry.category), entry))
  );
  const quantities = {
    balance: '实存',
    reserved: '库存占用',
    available: '可用',
    lowerQuantity: '库存下限',
    upperQuantity: '库存上限',
    transitQuantity: '采购在途',
    draftQuantity: '草稿占用',
  };
  const historyColumns = () => [
    { title: '采购单号', dataIndex: 'orderNo', width: 200 },
    { title: '采购量', dataIndex: 'quantity', width: 140, align: 'right' },
    { title: '状态', dataIndex: 'status', width: 120 },
  ];
  const columns = ref<TableColumn[]>(historyColumns());
  let generation = 0;
  function show() {
    if (selection.value || !eligible(props.rows)) return;
    selection.value = [...props.rows];
    void reload();
  }
  async function reload() {
    const rows = selection.value;
    if (!rows || !eligible(rows) || locked.value || loading.value) return;
    const session = captureSession();
    const token = ++generation;
    loading.value = true;
    columns.value = historyColumns();
    previews.value = [];
    active.value = 0;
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
      }
      previews.value = results;
    } catch {
      // 保持空白，禁止在测算失败后使用旧额度。
    } finally {
      if (generation === token) loading.value = false;
    }
  }
  async function create() {
    if (!preview.value || !canCreate.value || locked.value || !form.value) return;
    starting.value = true;
    try {
      const [first, ...additional] = previews.value;
      if (additional.length) await form.value.startWarning(first, additional);
      else await form.value.startWarning(first);
    } finally {
      starting.value = false;
    }
  }
  // 保存、取消或网络异常后关闭采购单，都重新获取额度和转单历史。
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
  onBeforeUnmount(close);
</script>

<style scoped>
  .selection-title {
    margin-bottom: 6px;
  }
  .selection-picker {
    width: 100%;
    margin-bottom: 12px;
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
  .table-btn-block {
    margin-top: 16px;
  }
</style>
