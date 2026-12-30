<template>
  <a-button v-if="access.read" :disabled="blocked || !target?.id || open" @click="show">成品预留</a-button>
  <RecordPanel
    v-if="open && access.read"
    :open="true"
    :title="'成品预留 · ' + (order?.orderNo || '')"
    :initial-dock-width="920"
    :busy="saving"
    :dirty="!!draft.quantity"
    @close="close"
  >
    <a-spin v-if="loading" tip="正在核对订单和库存" />
    <a-alert v-else-if="!order" type="warning" message="请关闭后刷新订单，重新核对来源权限及版本。" show-icon />
    <template v-else>
      <a-alert type="info" show-icon message="预留后可用库存和本配码的入库额度同时减少，账面库存不变。释放按原记录整笔撤销。" />
      <a-form v-if="adding" layout="vertical" class="selection" :disabled="saving">
        <a-form-item label="订单配码行" required>
          <ArchiveSelect source="productItem" source-label="款号" :enabled="open && access.read && canShowStyle"
            :resolve-id="(id: string) => lineItems.get(id)" v-model:value="draft.lineId" :options="lineOptions" show-search option-filter-prop="label" placeholder="选择款色尺码" />
          <ReferenceValues v-if="draft.lineId && lineItems.get(draft.lineId)" source="productItem" label="款号" inline
            :id="lineItems.get(draft.lineId)" :enabled="open && access.read && canShowStyle" />
        </a-form-item>
        <a-form-item label="成品仓库" required>
          <ArchiveSelect
            source="basicWarehouse" source-label="仓库" :enabled="open && access.read && adding"
            v-model:value="draft.warehouseId"
            :options="warehouses"
            show-search
            :filter-option="false"
            placeholder="搜索仓库名称或编码"
            @search="findWarehouse"
          />
          <ReferenceValues v-if="draft.warehouseId" source="basicWarehouse" label="仓库" :id="draft.warehouseId"
            :enabled="open && access.read && adding" inline />
        </a-form-item>
        <a-form-item label="匹配批次" required>
          <a-select
            v-model:value="draft.lotId"
            :loading="searching"
            :disabled="saving || !draft.lineId || !draft.warehouseId"
            :options="options"
            show-search
            option-filter-prop="label"
            placeholder="选择同款色尺码的可用库存"
          />
        </a-form-item>
        <a-form-item label="预留件数" required>
          <a-input-number
            v-model:value="draft.quantity"
            :string-mode="true"
            :min="1"
            :controls="false"
            style="width: 100%"
            placeholder="输入正整数"
          />
        </a-form-item>
      </a-form>
      <a-alert
        v-if="adding && !searching && draft.warehouseId && draft.lineId && !options.length"
        type="warning"
        message="未找到可预留批次，请核对配码剩余额度、仓库库存和原入库单权限。"
      />
      <h3>已预留成品</h3>
      <RecordTable
        @column-visibility="rowAnchors.changed"
        :table-id="TABLE_ID_CONST.EMBEDDED.ORDER_HOLD_LOTS"
        row-key="id"
        :columns="[...columns, ...styleFields]"
        :data-source="rows"
        :scroll="{ x: 'max-content' }"
        size="small"
        bordered
        :pagination="false"
      >
        <template #bodyCell="{ column, record, text }">
          <a-popconfirm v-if="column.key === 'actions' && access.release" title="确认释放该批次的整笔预留？" @confirm="submit(record.id)">
            <a-button type="link" danger :disabled="saving || !!draft.quantity">释放</a-button>
          </a-popconfirm>
          <template v-else>{{ text }}</template>
        </template>
      </RecordTable>
    </template>
    <template #footer="{ close: dismiss }">
      <a-space wrap>
        <a-button :disabled="saving" @click="dismiss">关闭</a-button>
        <a-button v-if="adding" type="primary" :disabled="!ready" :loading="saving" @click="submit()">确认预留</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import ArchiveSelect from '/@/components/business/order/components/archive-select.vue';
  import { useLineItems, sourceVisible } from '/@/components/business/order/reference-columns';
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { orderApi, type Order } from '/@/api/business/order/order-api';
  import { stockReportApi } from '/@/api/business/stock/stock-report-api';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { finishedHolds, type FinishedHold, holdAccess, holdLineLabel, validPieces } from '/@/api/business/order/finished-holds';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import type { SelectOption } from '/@/types/select-option';

  const props = defineProps<{ target?: Order; blocked: boolean }>();
  const emit = defineEmits<{ reload: [] }>();
  const user = useUserStore();
  const access = computed(() => holdAccess(user));
  const open = ref(false);
  const loading = ref(false);
  const searching = ref(false);
  const saving = ref(false);
  const order = ref<Order>();
  const active = ref<FinishedHold[]>([]);
  const candidates = ref<FinishedHold[]>([]);
  const warehouses = ref<SelectOption[]>([]);
  const draft = reactive<{ lineId?: Id; warehouseId?: Id; lotId?: Id; quantity?: string }>({});
  const adding = computed(
    () => access.value.add && ['APPROVED', 'FINANCED'].includes(order.value?.status || '') && order.value?.adjustmentStatus !== 'PENDING'
  );
  const lineOptions = computed(() =>
    (order.value?.lines || []).flatMap((row, i) =>
      row.id && row.itemId && row.sizeName && row.color ? [{ label: holdLineLabel(row, i), value: row.id }] : []
    )
  );
  const options = computed(() => candidates.value.map((row) => ({ value: row.lotId, label: row.batch + ' · 可用 ' + row.available + ' 件' })));
  const ready = computed(
    () =>
      adding.value &&
      !searching.value &&
      !saving.value &&
      !props.blocked &&
      validPieces(draft.quantity, candidates.value.find((row) => row.lotId === draft.lotId)?.available)
  );
  const rows = computed(() => {
    const labels = new Map(lineOptions.value.map((opt) => [opt.value, opt.label]));
    return active.value.map((row) => ({ ...row, line: labels.get(row.lineId) || '配码行不可见' }));
  });
  const columns = computed(() => [
    { dataIndex: 'line', title: '订单配码行', width: 310 },
    { dataIndex: 'warehouseName', title: '仓库', width: 165 },
    { dataIndex: 'batch', title: '批号', width: 160 },
    { dataIndex: 'quantity', title: '预留件数', width: 112 },
    ...(access.value.release ? [{ key: 'actions', title: '操作', width: 90, fixed: 'right' }] : []),
  ]);

  let generation = 0,
    lotRequest = 0,
    warehouseRequest = 0;
  function close() {
    generation++;
    lotRequest++;
    warehouseRequest++;
    open.value = loading.value = searching.value = false;
    order.value = undefined;
    active.value = [];
    warehouses.value = [];
    candidates.value = [];
    draft.quantity = draft.lineId = draft.lotId = draft.warehouseId = undefined;
  }
  watch([() => props.target?.id, () => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], close);
  onBeforeUnmount(close);

  async function findWarehouse(keyword?: string) {
    if (!open.value || !adding.value) return;
    const current = ++warehouseRequest;
    const session = captureSession();
    const { data } = await stockReportApi('finished').warehouses(keyword);
    if (warehouseRequest === current && isCurrentSession(session) && adding.value) warehouses.value = data;
  }

  async function show() {
    const target = props.target;
    if (!target?.id || props.blocked || !access.value.read || open.value) return;
    const current = ++generation;
    const session = captureSession();
    open.value = loading.value = true;
    try {
      const [{ data: source }, { data: held }] = await Promise.all([orderApi('productionOrder').detail(target.id), finishedHolds.list(target.id)]);
      if (current !== generation || !isCurrentSession(session) || !access.value.read || source.id !== target.id || source.version !== target.version)
        return;
      order.value = source;
      active.value = held;
      if (adding.value) await findWarehouse();
    } finally {
      if (current === generation) loading.value = false;
    }
  }

  watch([() => draft.lineId, () => draft.warehouseId], async ([lineId, warehouseId]) => {
    const current = ++lotRequest;
    candidates.value = [];
    draft.lotId = undefined;
    searching.value = false;
    if (!adding.value || !order.value?.id || !lineId || !warehouseId) return;
    const session = captureSession();
    searching.value = true;
    try {
      const { data } = await finishedHolds.lots(order.value.id, lineId, warehouseId);
      if (current === lotRequest && isCurrentSession(session) && adding.value) candidates.value = data;
    } finally {
      if (current === lotRequest) searching.value = false;
    }
  });

  async function submit(holdId?: Id) {
    const source = order.value;
    if (props.blocked || saving.value || !source?.id || source.version == null || !access.value.read) return;
    const current = generation;
    const session = captureSession();
    saving.value = true;
    try {
      if (holdId) {
        if (!access.value.release || draft.quantity || !active.value.some((row) => row.id === holdId)) return;
        await finishedHolds.release(source.id, source.version, holdId);
      } else {
        if (
          !draft.lineId ||
          !draft.lotId ||
          !draft.quantity ||
          !adding.value ||
          !validPieces(draft.quantity, candidates.value.find((row) => row.lotId === draft.lotId)?.available)
        )
          return;
        await finishedHolds.create(source.id, source.version, draft.lineId, draft.lotId, draft.quantity);
      }
      if (generation === current && isCurrentSession(session)) {
        message.success(holdId ? '预留已释放' : '成品已预留');
        close();
        emit('reload');
      }
    } catch (error) {
      if (generation !== current || !isCurrentSession(session)) return;
      const { code } = readSaveFailure(error);
      if (code == null || code === 30004 || code === 30038 || code === 30002 || code === 30005) {
        // 与执行成功时一致，只让用户从重新读取的订单和库存状态继续操作。
        close();
        emit('reload');
      }
      errorReporter.captureError(error);
    } finally {
      saving.value = false;
    }
  }
  const canShowStyle = computed(() => sourceVisible(user, 'productItem') &&
    ['itemCode', 'itemName'].some(key => user.canViewField('productionOrderLine', key)));
  const lineItems = computed(() => new Map((order.value?.lines || []).flatMap(row =>
    row.id && row.itemId && row.sizeName && row.color ? [[row.id, row.itemId] as const] : [])));
  const rowAnchors = useReferenceAnchors();
  const styleFields = useLineItems<FinishedHold>('productionOrder', () => rows.value, row => lineItems.value.get(row.lineId),
    () => open.value && !loading.value && access.value.read && canShowStyle.value && rowAnchors.visible('line'));
</script>

<style scoped>
  .selection {
    margin-top: 16px;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr));
    gap: 0 16px;
  }
  h3 {
    margin: 16px 0 8px;
  }
</style>
