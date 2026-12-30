<template>
  <section class="adjust">
    <a-alert v-if="notice" type="warning" show-icon :message="notice" />
    <header>
      <strong>{{ priceKind ? '采购单价调整' : 'PO 与数量调整' }}</strong
      ><a-tag v-if="!priceKind" :color="pending ? 'gold' : 'default'">{{
        pending
          ? '待审批'
          : order.adjustmentStatus === 'ACCEPTED'
          ? '最近申请已通过'
          : order.adjustmentStatus === 'REJECTED'
          ? '最近申请已驳回'
          : '尚未申请'
      }}</a-tag
      ><span>{{ preview }}</span
      ><a-button v-if="canReadLog" size="small" :loading="logLoading" @click="history()">调整历史</a-button>
    </header>
    <a-modal v-if="canReadLog" v-model:open="showLog" :width="1180" :title="priceKind ? '采购调价历史' : 'PO 调整历史'" :footer="null">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="logQuery.headerFilters?.length || logQuery.headerSort" @click="clearHistory">清除查排</a-button>
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="logKey"
            :table-id="priceKind ? TABLE_ID_CONST.BUSINESS.PURCHASE_PRICE_LOG : TABLE_ID_CONST.BUSINESS.ORDER_ADJUSTMENT_LOG"
            :model-value="logColumns"
            :show-fullscreen="false"
            :refresh="refreshHistory"
            @update:model-value="setLogColumns"
          />
        </div>
      </div>
      <a-empty v-if="!logColumns.length" description="请在列设置中恢复已隐藏的列" />
      <RecordTable
        v-else
        :query="logQuery"
        :loading="logLoading"
        @query-change="history()"
        row-key="id"
        :columns="logColumns"
        :data-source="logs"
        size="small"
        bordered
        :scroll="{ x: 'max-content', y: '55vh' }"
        :pagination="false"
      >
        <template #bodyCell="{ column, text }"
          ><template v-if="column.dataIndex.endsWith('Quantity') || column.dataIndex.endsWith('Price')">{{ displayDecimal(text) }}</template></template
        >
      </RecordTable>
      <div v-if="total > PAGE_SIZE || logSize !== PAGE_SIZE" class="query-table-page">
        <a-pagination
          :total="total"
          :current="pageNum"
          :page-size="logSize"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          show-size-changer
          show-quick-jumper
          @change="history"
        />
      </div>
    </a-modal>
    <a-alert
      v-if="order.adjustmentReason"
      :message="(priceKind ? '最近调价原因 · ' : '申请原因 · ') + order.adjustmentReason"
      :description="order.adjustmentReply ? '驳回说明 · ' + order.adjustmentReply : undefined"
      type="info"
    />
    <p v-if="priceKind && mayApply">只填写需要调整的原币单价。确认后立即生效并保留原价。已有收货、预付、分期或签批时请先处理关联单据。</p>
    <p v-else-if="!pending && mayApply">填入要修改的 PO 或件数。未填写的项保留原值，通过审批后生效。</p>
    <div class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-if="detailTable?.hasQuery" @click="resetView">清除查排</a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator
          :key="lineKey"
          :table-id="priceKind ? TABLE_ID_CONST.BUSINESS.PURCHASE_PRICE_LINES : TABLE_ID_CONST.BUSINESS.ORDER_ADJUSTMENT_LINES"
          :model-value="columns"
          :show-fullscreen="false"
          :refresh="resetView"
          @update:model-value="setColumns"
          @columns-state="referenceSettingsChanged"
        />
      </div>
    </div>
    <a-empty v-if="!columns.length" description="请在列设置中恢复已隐藏的列" />
    <RecordTable
      v-else
      ref="detailTable"
      :local-value="cell"
      :local-page="localPage"
      @query-change="queryChanged"
      @local-rows="syncRows"
      :columns="personalListColumns"
      :data-source="rows"
      row-key="id"
      :pagination="false"
      size="small"
      bordered
      :scroll="{ x: 'max-content', y: 'max(250px,45vh)' }"
    >
      <template #bodyCell="{ record, column, text }">
        <template v-if="column.dataIndex === 'idx'">{{ lineNumbers.get(record.id) }}</template>
        <a-input-number
          v-else-if="column.dataIndex === 'newPrice' && priceKind && mayApply"
          v-model:value="change(record).price"
          string-mode
          :min="0"
          :controls="false"
          placeholder="新单价"
          :disabled="saving"
        />
        <PoInput
          v-else-if="column.dataIndex === 'requestedPo' && canPo"
          v-model:value="change(record).po"
          :maxlength="120"
          placeholder="新 PO"
          :disabled="saving"
        />
        <a-input-number
          v-else-if="column.dataIndex === 'requestedQuantity' && canQty"
          v-model:value="change(record).quantity"
          string-mode
          :precision="0"
          :min="1"
          :controls="false"
          placeholder="新件数"
          :disabled="saving"
        />
        <template v-else>{{
          text == null ? '—' : ['requestedQuantity', 'quantity', 'price'].includes(column.dataIndex) ? displayDecimal(text) : text
        }}</template>
      </template>
    </RecordTable>
    <div v-if="hasPages" class="query-table-page">
      <a-pagination
        :total="matched.length"
        :current="page"
        :page-size="size"
        :page-size-options="PAGE_SIZE_OPTIONS"
        :show-total="showTableTotal"
        show-size-changer
        show-quick-jumper
        @change="switchPage"
      />
    </div>
    <template v-if="mayApply || mayReject || mayAccept">
      <a-textarea
        v-if="mayApply || mayReject"
        v-model:value="reason"
        :disabled="saving"
        :placeholder="pending ? '驳回时请填写说明' : '请填写调整原因'"
        :maxlength="500"
        :rows="2"
      />
      <a-space wrap>
        <a-button v-if="mayApply" type="primary" :disabled="locked" data-design-button="调整明细" @click="submit('apply')">{{ priceKind ? '确认调价' : '提交调整申请' }}</a-button>
        <a-button v-if="mayAccept" type="primary" :disabled="locked" @click="submit('accept')">通过调整</a-button>
        <a-button v-if="mayReject" danger :disabled="locked" @click="submit('reject')">驳回调整</a-button>
      </a-space>
    </template>
  </section>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useLineItems } from '/@/components/business/order/reference-columns';
  import { ref, computed, reactive, watch, onBeforeUnmount } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import PoInput from '/@/components/business/order/components/po-input.vue';
  import { displayDecimal } from '/@/lib/decimal';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { useDetailPage } from '/@/components/business/design/detail-page';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { errorReporter } from '/@/lib/error-reporter';
  import Decimal from 'decimal.js';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { updatePurchasePrices, purchasePriceHistory, type PriceKind, getAdjustmentHistory, type AdjustmentLog, adjustmentApi, type Order, type Line } from '/@/api/business/order/order-api';
  const props = defineProps<{
    order: Order;
    priceKind?: PriceKind;
    busy: boolean;
    activeTab: boolean;
    can: (op: string) => boolean;
    view: (key: string) => boolean;
    lineView: (key: string) => boolean;
  }>();
  const emit = defineEmits<{ saved: []; draft: [s: string]; saving: [v: boolean] }>();
  const user = useUserStore(),
    reason = ref(''),
    saving = ref(false);
  const notice = ref('');
  const locked = computed(() => props.busy || saving.value || !!notice.value);
  const pending = computed(() => props.order.adjustmentStatus === 'PENDING');
  const active = computed(() => props.order.status === 'APPROVED' && props.view('adjustmentReason'));
  const lineEdit = (field: string, newKey: string) =>
    props.lineView(field) && props.lineView(newKey) && user.canEditField('productionOrderLine', field);
  const canPo = computed(() => !props.priceKind && mayApply.value && lineEdit('po', 'requestedPo'));
  const canQty = computed(() => !props.priceKind && mayApply.value && lineEdit('quantity', 'requestedQuantity'));
  const mayApply = computed(
    () =>
      active.value &&
      !pending.value &&
      (props.priceKind
        ? props.can('reprice') && props.can('query') && user.hasPermission('material:pricing:adjust') &&
          !props.order.recheckedAt && !props.order.factoryFinancedAt &&
          props.lineView('price') && props.lineView('quantity') &&
          user.canEditField(props.priceKind + 'Line', 'price') &&
          user.canEditField(props.priceKind, 'lines') && user.canEditField(props.priceKind, 'adjustmentReason')
        : props.can('adjust') && user.canEditField('productionOrder', 'lines') &&
          user.canEditField('productionOrder', 'adjustmentReason') &&
          (lineEdit('po', 'requestedPo') || lineEdit('quantity', 'requestedQuantity')))
  );
  const mayAccept = computed(() => active.value && pending.value && props.can('acceptadjustment'));
  const mayReject = computed(
    () => active.value && pending.value && props.can('rejectadjustment') && user.canEditField('productionOrder', 'adjustmentReply')
  );
  const lineNumbers = computed(() => new Map((props.order.lines || []).map((line, i) => [line.id, i + 1])));
  const rows = computed(() => (props.order.lines || []).filter((l) => !pending.value || l.requestedPo != null || l.requestedQuantity != null));
  const { detailTable, localPage, matched, page, size, hasPages, switchPage, queryChanged, syncRows, reveal } = useDetailPage(rows);
  const resetView = () => reveal(0);
  const lineSource = computed(() =>
    (props.priceKind ? [
      ['idx', '序号'],
      ['itemCode', '物料编码'],
      ['itemName', '物料名称'],
      ['color', '颜色'],
      ['spec', '规格'],
      ['unitName', '单位'],
      ['quantity', '采购数量'],
      ['price', '当前单价'],
      ['newPrice', '新单价'],
    ] : [
      ['idx', '序号'],
      ['itemCode', '款号'],
      ['color', '颜色'],
      ['sizeName', '尺码'],
      ['dueDate', '交期'],
      ['po', '当前 PO'],
      ['requestedPo', '申请 PO'],
      ['quantity', '当前件数'],
      ['requestedQuantity', '申请件数'],
    ])
      .filter(([key]) => key === 'idx' || (key === 'newPrice' ? mayApply.value : props.lineView(key)))
      .map(([dataIndex, title]) => ({ dataIndex, title, width: dataIndex === 'idx' ? 96 : 155 }))
  );
  const lineKey = computed(() => lineSource.value.map((col) => col.dataIndex).join(','));
  const columns = ref(lineSource.value);
  function setColumns(next: typeof lineSource.value) {
    columns.value = permittedColumns(next, (item) => lineSource.value.some((col) => item.dataIndex === col.dataIndex));
  }
  watch(lineKey, () => setColumns(lineSource.value));
  function cell(row: Line, field: string) {
    if (field === 'idx') return lineNumbers.value.get(row.id);
    if (field === 'newPrice' && props.priceKind && mayApply.value) return changes.get(row.id!)?.price;
    if (field === 'price') return displayDecimal(row.price);
    if (field === 'requestedPo' && canPo.value) return changes.get(row.id!)?.po;
    if (field === 'requestedQuantity' && canQty.value) return changes.get(row.id!)?.quantity;
    if (field === 'quantity' || field === 'requestedQuantity') return displayDecimal(Reflect.get(row, field));
    return Reflect.get(row, field);
  }
  const session = captureSession();
  let disposed = false;
  onBeforeUnmount(() => {
    disposed = true;
  });
  const logs = ref<AdjustmentLog[]>([]),
    pageNum = ref(1),
    total = ref(0),
    showLog = ref(false),
    logLoading = ref(false);
  const logPo = computed(() => props.lineView('po') && props.lineView('requestedPo'));
  const logQuantity = computed(() => props.lineView('quantity') && props.lineView('requestedQuantity'));
  const canReadLog = computed(
    () =>
      user.hasPermission('support:dataChangeLog:query') && props.view('lines') && props.view('adjustmentStatus') && (props.priceKind ? props.lineView('price') : logPo.value || logQuantity.value)
  );
  const logSource = computed(() =>
    [
      ['time', '时间'],
      ['operation', '操作'],
      ['operatorName', '操作人'],
      ['positionNo', '原行'],
      ['oldPrice', '原单价'],
      ['newPrice', '新单价'],
      ['oldPo', '原 PO'],
      ['newPo', '新 PO'],
      ['oldQuantity', '原件数'],
      ['newQuantity', '新件数'],
      ['adjustmentReason', props.priceKind ? '调价原因' : '申请原因'],
      ['reply', '驳回说明'],
    ]
      .filter(([key]) => {
        if (key === 'time') return props.view('updateTime');
        if (key === 'operatorName') return props.view('updateBy');
        if (key.endsWith('Price')) return props.priceKind && props.lineView('price');
        if (props.priceKind && (key === 'reply' || key.endsWith('Po') || key.endsWith('Quantity'))) return false;
        if (key === 'reply') return props.view('adjustmentReply');
        if (key === 'adjustmentReason') return props.view(key);
        if (key.endsWith('Po')) return logPo.value;
        if (key.endsWith('Quantity')) return logQuantity.value;
        return true;
      })
      .map(([dataIndex, title]) => ({ dataIndex, title, width: dataIndex === 'time' ? 185 : 136 }))
  );
  const logKey = computed(() => logSource.value.map((col) => col.dataIndex).join(','));
  const logColumns = ref(logSource.value);
  const logSize = ref(PAGE_SIZE);
  const logQuery = reactive<HeaderQuery>({});
  let request = 0;
  function setLogColumns(next: typeof logSource.value) {
    logColumns.value = permittedColumns(next, (item) => logSource.value.some((col) => col.dataIndex === item.dataIndex));
    const hidden = (key: string) => !logColumns.value.some((col) => col.dataIndex === key);
    if ((logQuery.headerSort && hidden(logQuery.headerSort.field)) || logQuery.headerFilters?.some((item) => hidden(item.field))) clearHistory();
  }
  function clearHistory() {
    logQuery.headerSort = undefined;
    logQuery.headerFilters = [];
    if (showLog.value) void history();
  }
  function refreshHistory() {
    return history(pageNum.value);
  }
  watch(showLog, (open) => {
    if (open) return;
    request++;
    logLoading.value = false;
  });
  watch([logKey, canReadLog], () => {
    request++;
    showLog.value = logLoading.value = false;
    logs.value = [];
    clearHistory();
    logColumns.value = logSource.value;
  });
  watch(
    () => props.activeTab,
    (active) => {
      if (!active) {
        request++;
        showLog.value = logLoading.value = false;
      }
    }
  );
  async function history(at = 1, limit = logSize.value) {
    const id = props.order.id;
    if (!id || !canReadLog.value || !props.activeTab) return;
    const ticket = ++request;
    const target = limit === logSize.value ? at : 1;
    const valid = () => ticket === request && !disposed && props.order.id === id && canReadLog.value && isCurrentSession(session);
    logLoading.value = true;
    try {
      const { data } = props.priceKind
        ? await purchasePriceHistory(props.priceKind, id, target, limit, { ...logQuery })
        : await getAdjustmentHistory(id, target, limit, { ...logQuery });
      if (!valid()) return;
      logs.value = data.list || [];
      pageNum.value = target;
      logSize.value = limit;
      total.value = Number(data.total);
      showLog.value = true;
    } catch (error) {
      if (valid()) {
        logs.value = [];
        total.value = 0;
        errorReporter.captureError(error);
      }
    } finally {
      if (ticket === request) logLoading.value = false;
    }
  }
  const changes = reactive(new Map<string, { po?: string; quantity?: string; price?: string | null }>());
  function change(row: Line) {
    if (!changes.has(row.id!)) changes.set(row.id!, {});
    return changes.get(row.id!)!;
  }
  watch(
    () => JSON.stringify([reason.value, Array.from(changes.entries()).filter(([, v]) => v.po || v.quantity || v.price != null)]),
    (s) => emit('draft', s === '["",[]]' ? '' : s)
  );
  const Money = Decimal.clone({ precision: 56 });
  const preview = computed(() => {
    if (!props.view('totalAmount') || !['price', 'quantity', 'amount'].every(props.lineView) || (!props.priceKind && !props.lineView('requestedQuantity')) || !active.value) return '';
    const sum = (props.order.lines || []).reduce((s, r) => {
      const q = (pending.value ? r.requestedQuantity : changes.get(r.id!)?.quantity) || r.quantity || 0;
      const price = props.priceKind ? changes.get(r.id!)?.price ?? r.price : r.price;
      return s.plus(new Money(q).times(price || 0).toDecimalPlaces(8));
    }, new Money(0));
    return '金额 ' + displayDecimal(props.order.totalAmount) + ' → ' + sum.toFixed();
  });
  function submit(op: keyof typeof adjustmentApi) {
    const permitted = () =>
      props.activeTab &&
      !disposed &&
      !locked.value &&
      isCurrentSession(session) &&
      (op === 'apply' ? mayApply.value : op === 'accept' ? mayAccept.value : mayReject.value);
    if (!permitted()) return;
    if (!columns.value.length) return message.warning('请先在列设置中恢复调整明细列');
    if (matched.value.length !== rows.value.length) {
      resetView();
      return message.warning('已清除筛选，请核对全部调整行后再提交');
    }
    if (op !== 'accept' && !reason.value.trim()) return message.warning('请填写原因');
    const edits = rows.value.flatMap((r) => {
      const v = change(r);
      const po = canPo.value && v.po?.trim() && v.po.trim() !== r.po ? v.po.trim() : undefined;
      const quantity = canQty.value && v.quantity && v.quantity !== displayDecimal(r.quantity) ? v.quantity : undefined;
      const price = props.priceKind && v.price != null && (r.price == null || !new Money(v.price).equals(r.price)) ? v.price : undefined;
      return po || quantity || price != null ? [{ id: r.id, po, quantity, price }] : [];
    });
    if (op === 'apply' && !edits.length) return message.warning(props.priceKind ? '请先修改单价' : '请先修改 PO 或数量');
    if (props.priceKind && !columns.value.some((column) => column.dataIndex === 'newPrice'))
      return message.warning('请在列设置中恢复新单价后再提交');
    const hidden = (field: string) => props.lineView(field) && !columns.value.some((col) => col.dataIndex === field);
    const hasPo = op === 'apply' ? edits.some((edit) => edit.po) : rows.value.some((row) => row.requestedPo != null);
    const hasQty = op === 'apply' ? edits.some((edit) => edit.quantity) : rows.value.some((row) => row.requestedQuantity != null);
    if ((hasPo && hidden('requestedPo')) || (hasQty && hidden('requestedQuantity'))) return message.warning('请在列设置中恢复已修改的申请列后再提交');
    const data = {
      id: props.order.id,
      version: props.order.version,
      reason: op === 'accept' ? undefined : reason.value.trim(),
      changes: op === 'apply' ? edits : undefined,
    };
    Modal.confirm({
      title: props.priceKind ? '确认调整 ' + edits.length + ' 行采购单价并重算金额？' : op === 'apply' ? '提交 ' + edits.length + ' 行调整申请？' : op === 'accept' ? '确认调整并重新计算订单金额？' : '确认驳回此申请？',
      content: props.order.orderNo,
      async onOk() {
        if (!permitted() || props.order.id !== data.id || props.order.version !== data.version) return;
        if (op === 'apply' && ((hasPo && !canPo.value) || (hasQty && !canQty.value))) return;
        saving.value = true;
        emit('saving', true);
        try {
          if (props.priceKind) await updatePurchasePrices(props.priceKind, { ...data, changes: edits.map(({ id, price }) => ({ id, price })) });
          else await adjustmentApi[op](data);
          if (!disposed && isCurrentSession(session) && props.order.id === data.id && props.order.version === data.version) {
            changes.clear();
            reason.value = '';
            message.success('操作成功');
            emit('saved');
          }
        } catch (error) {
          if (disposed || !isCurrentSession(session) || props.order.id !== data.id || props.order.version !== data.version) return;
          const { code } = readSaveFailure(error);
          const denied = code === 30005 || (error as { response?: { status?: number } })?.response?.status === 403;
          if (denied || code == null || code === 30004 || code === 30038) {
            if (denied) {
              changes.clear();
              reason.value = '';
            }
            notice.value = denied || code === 30038 ? '订单或权限已变化，请刷新后重新核对。' : '提交结果未知，请核对原单和调整历史，勿重复提交。';
          }
        } finally {
          saving.value = false;
          emit('saving', false);
        }
      },
    });
  }
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => [...columns.value, ...itemFields.value],
  );
  const itemFields = useLineItems<Line>(props.priceKind || 'productionOrder', () => rows.value, row => row.itemId,
    () => props.activeTab && props.can('query') && props.view('lines') && props.lineView('itemId') &&
      referenceVisible('itemCode', 'itemName', 'item'));
</script>
<style scoped>
  .adjust {
    display: grid;
    gap: 16px;
    grid-template-columns: minmax(0, 1fr);
  }
  header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
  }
  p {
    margin: 0;
  }
  .adjust :deep(.ant-input-number) {
    width: 100%;
  }
</style>
