<template>
  <a-button v-if="visible" :disabled="!ready" :loading="busy && !open" :title="ready ? undefined : '请选择一张已过账的单据'" @click="showModal">
    {{ title }}
  </a-button>
  <a-modal
    v-if="open && data"
    :open="open"
    :title="title + ' · ' + data.number"
    :width="1080"
    :mask-closable="false"
    :keyboard="!busy"
    :closable="!busy"
    @cancel="close"
  >
    <a-alert
      show-icon
      type="info"
      :message="shipping ? '勾选待结明细可合并转为一张结算单。财审、撤审和取消请选齐同一结算号全部明细。' : '净额为原金额加调整额减实耗扣费。调整后需重新财审。内部支付只登记整行金额，不对外发款。'"
    />
    <div class="settlement-toolbar">
      <a-space wrap>
        <strong>已选 {{ selected.length }} / {{ data.rows.length }} 行</strong>
        <span v-if="selected.length">所选净额合计 {{ displayDecimal(total) }}</span>
        <a-tag v-if="hiddenCount" color="orange">含筛选隐藏的 {{ hiddenCount }} 行</a-tag>
      </a-space>
      <a-space wrap>
        <a-button v-if="shipping" :disabled="busy || !batchNumber" @click="selectBatch">选齐同一结算号</a-button>
        <a-button :disabled="busy || !selected.length" @click="select([])">清空选择</a-button>
      </a-space>
    </div>
    <a-alert v-if="issue" class="settlement-warning" type="warning" show-icon :message="issue" />
    <RecordTable
      :table-id="shipping ? TABLE_ID_CONST.BUSINESS.SETTLEMENT_SALE : TABLE_ID_CONST.BUSINESS.SETTLEMENT_COOP"
      row-key="lineId"
      :columns="columns"
      :data-source="data.rows"
      :pagination="false"
      :row-selection="{ selectedRowKeys: keys, preserveSelectedRowKeys: true, onChange: select, getCheckboxProps: () => ({ disabled: busy }) }"
      :scroll="{ x: 'max-content', y: '42vh' }"
      size="small"
      bordered
      @local-rows="onFiltered"
    >
      <template #bodyCell="{ column, text }">
        <a-tag v-if="column.dataIndex === 'status'" :color="text === 'REVIEWED' ? 'green' : 'default'">{{ states[text] }}</a-tag>
        <template v-else-if="amounts.has(column.dataIndex)">{{ text == null ? '—' : displayDecimal(text) }}</template>
      </template>
    </RecordTable>
    <a-space v-if="!shipping" wrap class="settlement-entry">
      <template v-if="writable('adjustSettlement')">
        <span>调整额（替换原差额）</span>
        <a-input-number v-model:value="delta" :disabled="busy || !accept('adjustSettlement')" :string-mode="true" :precision="2" placeholder="可填负数" />
      </template>
      <template v-if="writable('generateFee')">
        <span>实耗来源</span>
        <a-select
          v-model:value="consumptionId"
          :options="consumptions"
          :disabled="busy || !accept('generateFee')"
          placeholder="选择未扣费核销单"
          show-search
          allow-clear
          option-filter-prop="label"
          class="settlement-select"
        />
      </template>
    </a-space>
    <template #footer>
      <div class="settlement-footer">
        <a-space wrap>
          <a-button :disabled="busy" @click="close">关闭</a-button>
          <a-popconfirm
            v-for="action in actions"
            :key="action"
            :title="confirmText(action)"
            :disabled="!enabled(action)"
            @confirm="submit(action)"
          >
            <a-button :disabled="!enabled(action)" :danger="danger.has(action)" :type="action === 'reviewSettlement' ? 'primary' : 'default'">
              {{ labels[action] }}
            </a-button>
          </a-popconfirm>
        </a-space>
      </div>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { can as stockCan, canView as stockView } from '/@/api/business/stock/stock-api';
  import { can as coopCan, canView as coopView } from '/@/api/business/cooperation/cooperation-api';
  import { settlementApi } from '/@/api/business/finance/settlement/settlement-api';
  import { accepts, batchIssue, labels, selectedTotal, type Action, type Group, type Input, type Settlement, type SettlementRow } from '/@/api/business/finance/settlement/settlement-model';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ group: Group; documentRow?: { id?: Id; status?: string }; disabled: boolean }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore();
  const shipping = computed(() => props.group === 'sale');
  const title = computed(() => shipping.value ? '出货结算' : '结算复核');
  const can = (op: string) => shipping.value ? stockCan('sale', op) : coopCan('settle', op);
  const view = (key: string) => shipping.value ? stockView('sale', key) : coopView('settle', key);
  const visible = computed(() => can('settlement') && ['number', 'status', 'lines', 'amount', 'settlementStatus', 'settlementAmount'].every(view)
    && (shipping.value ? view('settlementNumber') : ['sourceId', 'sourceLineId', 'settlementDelta', 'settlementFee'].every(view)
      && ['number', 'status', 'sourceId', 'warehouseId'].every(key => coopView('processin', key))
      && ['number', 'status', 'factoryId'].every(key => coopView('process', key))));
  const ready = computed(() => visible.value && !props.disabled && !!props.documentRow?.id && props.documentRow.status === 'POSTED');
  const open = ref(false), busy = ref(false);
  const data = ref<Settlement>();
  const delta = ref<string | null>(), consumptionId = ref<Id>();
  const keys = ref<Id[]>([]);
  const filteredKeys = ref(new Set<Id>());
  const selected = computed(() => {
    const checked = new Set(keys.value);
    return data.value?.rows.filter(row => checked.has(row.lineId)) ?? [];
  });
  const total = computed(() => selectedTotal(selected.value));
  const hiddenCount = computed(() => selected.value.filter(row => !filteredKeys.value.has(row.lineId)).length);
  const batchNumber = computed(() => {
    const number = selected.value[0]?.number;
    return number && selected.value.every(row => row.number === number) ? number : undefined;
  });
  const issue = computed(() => {
    const problem = batchIssue(props.group, selected.value, data.value?.rows ?? []);
    if (problem) return problem;
    if (!shipping.value && can('paySettlement') && view('settlementPayment')
      && selected.value.some(row => row.status === 'REVIEWED' && compareNumber(row.amount, 0) === 0)) {
      return '净额为零的明细不能登记内部支付，请单独勾选正额明细。';
    }
    return undefined;
  });
  const consumptions = computed(() => data.value?.consumptions.map(item => ({ label: item.number + ' · 扣费 ' + displayDecimal(item.fee), value: item.id })) ?? []);
  const states: Record<string, string> = { OPEN: '待结', CLOSED: '已关闭', PENDING: '待财审', REVIEWED: '已财审', PAID: '内部已登记' };
  const amounts = new Set(['original', 'fee', 'delta', 'amount', 'payment']);
  const danger = new Set(['cancelSettlement', 'unreviewSettlement', 'reversePayment', 'closeSettlement']);
  const columns = computed(() => {
    const fields = [['sequence', '原行序'], ['status', '结算状态'], ['original', '原金额']];
    if (shipping.value) fields.push(['number', '结算号']);
    else {
      if (view('settlementConsumption')) fields.push(['consumption', '扣费核销单']);
      fields.push(['fee', '实耗扣费'], ['delta', '调整额']);
      if (view('settlementPayment')) fields.push(['payment', '内部支付额']);
    }
    fields.push(['amount', '结算净额']);
    return fields.map(([dataIndex, title]) => ({
      dataIndex, title, width: ['number', 'consumption'].includes(dataIndex) ? 202 : 124,
      headerValue: dataIndex === 'status' ? (row: SettlementRow) => states[row.status] : undefined,
      headerCompare: amounts.has(dataIndex) || dataIndex === 'sequence' ? compareNumber : undefined,
    }));
  });
  const actions = computed(() => (Object.keys(labels) as Action[]).filter(action => {
    if (!can(action)) return false;
    if (['paySettlement', 'reversePayment'].includes(action)) return !shipping.value && view('settlementPayment');
    if (['adjustSettlement', 'generateFee'].includes(action)) return !shipping.value && writable(action);
    if (['closeSettlement', 'reopenSettlement', 'transferSettlement'].includes(action)) return shipping.value;
    return true;
  }));
  function writable(action: Action) {
    const key = action === 'adjustSettlement' ? 'settlementDelta' : 'settlementConsumption';
    const resource = selected.value[0]?.status === 'OPEN' ? 'cooperationSettleCreate' : 'cooperationSettle';
    return can(action) && view(key) && user.canEditField(resource, key);
  }
  function select(ids: Id[]) {
    if (busy.value) return;
    keys.value = ids;
    delta.value = undefined;
    consumptionId.value = undefined;
  }
  function onFiltered(rows: SettlementRow[]) {
    filteredKeys.value = new Set(rows.map(row => row.lineId));
  }
  function selectBatch() {
    const number = batchNumber.value;
    if (number && data.value) select(data.value.rows.filter(row => row.number === number).map(row => row.lineId));
  }
  function accept(action: Action) {
    return !!data.value && accepts(props.group, action, selected.value, data.value.rows);
  }
  function enabled(action: Action) {
    return !busy.value && ready.value && actions.value.includes(action) && accept(action)
      && (action !== 'adjustSettlement' || (delta.value != null && delta.value !== ''))
      && (action !== 'generateFee' || !!consumptionId.value);
  }
  function confirmText(action: Action) {
    const extra = action === 'adjustSettlement' ? '，调整额 ' + delta.value
      : action === 'generateFee' ? '，' + consumptions.value.find(c => c.value === consumptionId.value)?.label
      : action === 'paySettlement' ? '，仅登记内部支付，不对外发款' : '';
    const hidden = hiddenCount.value ? '（含筛选隐藏的 ' + hiddenCount.value + ' 行）' : '';
    return '确认对所选 ' + selected.value.length + ' 行' + hidden + labels[action] + '？当前净额合计 ' + displayDecimal(total.value) + extra;
  }

  let generation = 0;
  function close() {
    generation++;
    open.value = false;
    data.value = undefined;
    filteredKeys.value.clear();
    keys.value = [];
    delta.value = undefined;
    consumptionId.value = undefined;
  }
  watch([() => props.documentRow?.id, visible, () => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], close);
  onBeforeUnmount(close);
  async function showModal() {
    const id = props.documentRow?.id;
    if (!ready.value || !id || busy.value) return;
    const session = captureSession(), token = ++generation;
    busy.value = true;
    try {
      const response = await settlementApi.detail(props.group, id);
      if (token !== generation || !isCurrentSession(session) || !ready.value || id !== response.data.id) return;
      data.value = response.data;
      open.value = true;
    } finally {
      busy.value = false;
    }
  }
  async function submit(action: Action) {
    const current = data.value;
    if (!current || !enabled(action) || current.id !== props.documentRow?.id) return;
    const session = captureSession(), token = generation;
    busy.value = true;
    let reload = false;
    const input: Input = { id: current.id, version: current.version, lineIds: selected.value.map(row => row.lineId) };
    if (action === 'generateFee') {
      input.consumptionId = consumptionId.value;
      input.consumptionVersion = current.consumptions.find(row => row.id === consumptionId.value)?.version;
    }
    if (action === 'adjustSettlement') input.delta = delta.value ?? undefined;
    try {
      await settlementApi.submit(props.group, action, input);
      reload = true;
      if (token === generation && isCurrentSession(session)) message.success(labels[action] + '成功');
    } catch (error) {
      // 业务校验失败保留输入。失权、结果未知或请求仍在执行时退出并核对原单，不自动重发。
      const { code } = readSaveFailure(error);
      reload = code !== 30001;
    } finally {
      busy.value = false;
      if (reload && token === generation && isCurrentSession(session)) {
        close();
        emit('reloadList');
      }
    }
  }
</script>

<style scoped>
  .settlement-toolbar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
  .settlement-warning { margin-bottom: 12px; }
  .settlement-entry { margin-top: 16px; }
  .settlement-select { width: min(320px, 72vw); }
  .settlement-footer { text-align: left; }
</style>
