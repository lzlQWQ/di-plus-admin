<template>
  <section class="adjust">
    <header>
      <strong>PO 与数量调整</strong
      ><a-tag :color="pending ? 'gold' : 'default'">{{
        pending
          ? '待审批'
          : order.adjustmentStatus === 'ACCEPTED'
          ? '最近申请已通过'
          : order.adjustmentStatus === 'REJECTED'
          ? '最近申请已驳回'
          : '尚未申请'
      }}</a-tag
      ><span>{{ preview }}</span
      ><a-button v-if="user.hasPermission('support:dataChangeLog:query')" size="small" :loading="logLoading" @click="history()">调整历史</a-button>
    </header>
    <a-modal v-model:open="showLog" :width="1180" title="PO 调整历史" :footer="null">
      <RecordTable
        row-key="id"
        :columns="logColumns"
        :data-source="logs"
        size="small"
        bordered
        :scroll="{ x: 'max-content', y: '55vh' }"
        :pagination="false"
      >
        <template #bodyCell="{ column, text }"
          ><template v-if="column.dataIndex.endsWith('Quantity')">{{ displayDecimal(text) }}</template></template
        >
      </RecordTable>
      <a-pagination v-if="total > PAGE_SIZE" :total="total" :current="pageNum" :page-size="PAGE_SIZE" :show-size-changer="false" @change="history" />
    </a-modal>
    <a-alert
      v-if="order.adjustmentReason"
      :message="'申请原因 · ' + order.adjustmentReason"
      :description="order.adjustmentReply ? '驳回说明 · ' + order.adjustmentReply : undefined"
      type="info"
    />
    <p v-if="!pending && mayApply">填入要修改的 PO 或件数。未填写的项保留原值，通过审批后生效。</p>
    <RecordTable
      :columns="columns"
      :data-source="rows"
      row-key="id"
      :pagination="false"
      size="small"
      bordered
      :scroll="{ x: 'max-content', y: 'max(250px,45vh)' }"
    >
      <template #bodyCell="{ record, column, text }">
        <template v-if="column.dataIndex === 'idx'">{{ lineNumbers.get(record.id) }}</template>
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
          text == null ? '—' : ['requestedQuantity', 'quantity'].includes(column.dataIndex) ? displayDecimal(text) : text
        }}</template>
      </template>
    </RecordTable>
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
        <a-button v-if="mayApply" type="primary" :disabled="locked" @click="submit('apply')">提交调整申请</a-button>
        <a-button v-if="mayAccept" type="primary" :disabled="locked" @click="submit('accept')">通过调整</a-button>
        <a-button v-if="mayReject" danger :disabled="locked" @click="submit('reject')">驳回调整</a-button>
      </a-space>
    </template>
  </section>
</template>
<script setup lang="ts">
  import { ref, computed, reactive, watch, onBeforeUnmount } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import PoInput from '/@/components/business/order/components/po-input.vue';
  import { displayDecimal } from '/@/lib/decimal';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import Decimal from 'decimal.js';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { getAdjustmentHistory, type AdjustmentLog, adjustmentApi, type Order, type Line } from '/@/api/business/order/order-api';
  const props = defineProps<{
    order: Order;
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
  const locked = computed(() => props.busy || saving.value);
  const pending = computed(() => props.order.adjustmentStatus === 'PENDING');
  const active = computed(() => props.order.status === 'APPROVED' && props.view('adjustmentReason'));
  const lineEdit = (field: string, newKey: string) =>
    props.lineView(field) && props.lineView(newKey) && user.canEditField('productionOrderLine', field);
  const canPo = computed(() => mayApply.value && lineEdit('po', 'requestedPo'));
  const canQty = computed(() => mayApply.value && lineEdit('quantity', 'requestedQuantity'));
  const mayApply = computed(
    () =>
      active.value &&
      !pending.value &&
      props.can('adjust') &&
      user.canEditField('productionOrder', 'lines') &&
      user.canEditField('productionOrder', 'adjustmentReason') &&
      (lineEdit('po', 'requestedPo') || lineEdit('quantity', 'requestedQuantity'))
  );
  const mayAccept = computed(() => active.value && pending.value && props.can('acceptadjustment'));
  const mayReject = computed(
    () => active.value && pending.value && props.can('rejectadjustment') && user.canEditField('productionOrder', 'adjustmentReply')
  );
  const lineNumbers = computed(() => new Map((props.order.lines || []).map((line, i) => [line.id, i + 1])));
  const rows = computed(() => (props.order.lines || []).filter((l) => !pending.value || l.requestedPo != null || l.requestedQuantity != null));
  const columns = computed(() =>
    [
      ['idx', '序号'],
      ['itemCode', '款号'],
      ['color', '颜色'],
      ['sizeName', '尺码'],
      ['dueDate', '交期'],
      ['po', '当前 PO'],
      ['requestedPo', '申请 PO'],
      ['quantity', '当前件数'],
      ['requestedQuantity', '申请件数'],
    ]
      .filter(([key]) => key === 'idx' || props.lineView(key))
      .map(([dataIndex, title]) => ({ dataIndex, title, width: dataIndex === 'idx' ? 60 : 155, headerQuery: false }))
  );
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
  const logColumns = computed(() =>
    [
      ['time', '时间'],
      ['operation', '操作'],
      ['operatorName', '操作人'],
      ['positionNo', '原行'],
      ['oldPo', '原 PO'],
      ['newPo', '新 PO'],
      ['oldQuantity', '原件数'],
      ['newQuantity', '新件数'],
      ['adjustmentReason', '申请原因'],
      ['reply', '驳回说明'],
    ]
      .filter(([k]) => logs.value.some((v) => Reflect.get(v, k) != null))
      .map(([dataIndex, title]) => ({ dataIndex, title, width: dataIndex === 'time' ? 185 : 136, headerQuery: false }))
  );
  async function history(page = 1) {
    if (!props.order.id || logLoading.value) return;
    logLoading.value = true;
    try {
      const { data } = await getAdjustmentHistory(props.order.id, page, PAGE_SIZE);
      if (disposed || !isCurrentSession(session)) return;
      logs.value = data.list || [];
      pageNum.value = page;
      total.value = Number(data.total);
      showLog.value = true;
    } finally {
      logLoading.value = false;
    }
  }
  const changes = reactive(new Map<string, { po?: string; quantity?: string }>());
  function change(row: Line) {
    if (!changes.has(row.id!)) changes.set(row.id!, {});
    return changes.get(row.id!)!;
  }
  watch(
    () => JSON.stringify([reason.value, Array.from(changes.entries()).filter(([, v]) => v.po || v.quantity)]),
    (s) => emit('draft', s === '["",[]]' ? '' : s)
  );
  const Money = Decimal.clone({ precision: 56 });
  const preview = computed(() => {
    if (!props.view('totalAmount') || !['price', 'quantity', 'amount', 'requestedQuantity'].every(props.lineView) || !active.value) return '';
    const sum = (props.order.lines || []).reduce((s, r) => {
      const q = (pending.value ? r.requestedQuantity : changes.get(r.id!)?.quantity) || r.quantity || 0;
      return s.plus(new Money(q).times(r.price || 0).toDecimalPlaces(8));
    }, new Money(0));
    return '金额 ' + displayDecimal(props.order.totalAmount) + ' → ' + sum.toFixed();
  });
  function submit(op: keyof typeof adjustmentApi) {
    if (locked.value) return;
    if (op !== 'accept' && !reason.value.trim()) return message.warning('请填写原因');
    const edits = rows.value.flatMap((r) => {
      const v = change(r);
      const po = canPo.value && v.po?.trim() && v.po.trim() !== r.po ? v.po.trim() : undefined;
      const quantity = canQty.value && v.quantity && v.quantity !== displayDecimal(r.quantity) ? v.quantity : undefined;
      return po || quantity ? [{ id: r.id, po, quantity }] : [];
    });
    if (op === 'apply' && !edits.length) return message.warning('请先修改 PO 或数量');
    const data = {
      id: props.order.id,
      version: props.order.version,
      reason: op === 'accept' ? undefined : reason.value.trim(),
      changes: op === 'apply' ? edits : undefined,
    };
    Modal.confirm({
      title: op === 'apply' ? '提交 ' + edits.length + ' 行调整申请？' : op === 'accept' ? '确认调整并重新计算订单金额？' : '确认驳回此申请？',
      content: props.order.orderNo,
      async onOk() {
        if (locked.value) return;
        if (disposed || props.order.id !== data.id) return;
        saving.value = true;
        emit('saving', true);
        try {
          await adjustmentApi[op](data);
          if (!disposed && isCurrentSession(session) && props.order.id === data.id) {
            message.success('操作成功');
            emit('saved');
          }
        } finally {
          saving.value = false;
          emit('saving', false);
        }
      },
    });
  }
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
