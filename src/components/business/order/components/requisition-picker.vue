<template>
  <a-modal
    :open="visible"
    :title="title"
    :mask-closable="false"
    :style="{ top: '5vh' }"
    :body-style="{ maxHeight: '72dvh', overflow: 'auto' }"
    width="min(1160px, 96vw)"
    @cancel="close"
  >
    <div class="pick">
      <a-space wrap>
        <span v-if="fixed">{{ current?.orderNo }}</span>
        <a-select
          v-else
          :value="current?.id"
          :options="options"
          show-search
          :filter-option="false"
          :loading="searching"
          placeholder="搜索已审核的申购单号"
          style="width: min(320px, 75vw)"
          @search="search"
          @popup-scroll="more"
          @dropdown-visible-change="(shown: boolean) => shown && search('')"
          @select="pick"
        />
        <span v-if="current?.partyName && viewHeader('partyId')">建议供应商 · {{ current.partyName }}</span>
        <span v-if="current?.deliveryDate && viewHeader('deliveryDate')">交货 · {{ current.deliveryDate }}</span>
      </a-space>
      <a-alert v-if="failure" type="error" show-icon :message="failure" />
      <div v-else class="hint">按申购行分批转入，同一行可分给不同供应商。保存采购单后才占用本次采购量。</div>
      <RecordTable
        row-key="id"
        :columns="columns"
        :data-source="rows"
        :loading="loading"
        :row-selection="{ selectedRowKeys: selected, onChange: (ids: Id[]) => (selected = ids) }"
        size="small"
        bordered
        :pagination="false"
        :scroll="{ y: 'min(48dvh, 460px)', x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <DecimalNumber
            v-if="column.dataIndex === 'take'"
            :value="record.take"
            :min="0"
            :controls="false"
            aria-label="本次采购量"
            :status="selected.includes(record.id) && !validTransfer(record.take, record.remaining) ? 'error' : undefined"
            style="width: 100%"
            @update:value="(v) => changeQty(record, v)"
          />
          <template v-else-if="['quantity', 'purchasedQuantity', 'remaining'].includes(column.dataIndex)">{{
            displayDecimal(record[column.dataIndex])
          }}</template>
        </template>
        <template #emptyText>{{ current ? '没有可转的申购明细，请核对余量、已选行和物料权限' : '请选择一张已审核的申购单' }}</template>
      </RecordTable>
      <div v-if="invalid" class="warning">本次采购量须大于零且不超过可转量。</div>
    </div>
    <template #footer>
      <a-space wrap class="actions">
        <a-button @click="close">取消</a-button>
        <a-button type="primary" :disabled="!chosen.length || invalid || loading || !allowed" @click="append">
          {{ fixed ? '生成采购草稿' : '带入申购明细' }}（{{ chosen.length }}）
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message, theme } from 'ant-design-vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { kinds, orderApi, type Kind, type Order, type Line } from '/@/api/business/order/order-api';
  import {
    canTransfer,
    transferKinds,
    transferLine,
    remainingQty,
    validTransfer,
    type Transfer,
  } from '/@/components/business/order/components/requisition-transfer';

  const props = defineProps<{ kind: Kind; draft: Order; creating: boolean }>();
  const emit = defineEmits<{ append: [Transfer] }>();
  const user = useUserStore();
  const { token: colors } = theme.useToken();
  const { source, target } = transferKinds(props.kind);
  const api = orderApi(source);
  const allowed = computed(() => canTransfer(props.kind, user, !props.creating && !!props.draft.id));
  const viewHeader = (key: string) => user.canViewField(source, key);
  const view = (key: string) => user.canViewField(source + 'Line', key) && user.canViewField(target + 'Line', key);
  const write = (key: string) => view(key) && user.canEditField(target + 'LineCreate', key);
  const fixed = ref(false),
    visible = ref(false),
    searching = ref(false),
    loading = ref(false),
    failure = ref('');
  const title = computed(() => (fixed.value ? '转' + kinds[target].title : '选择' + kinds[source].title));
  const current = ref<Order>();
  const options = ref<{ value: Id; label: string }[]>([]);
  const selected = ref<Id[]>([]);
  type Choice = Line & { id: Id; remaining: string; take: string | null };
  const rows = ref<Choice[]>([]);
  const chosen = computed(() => rows.value.filter((r) => selected.value.includes(r.id)));
  const invalid = computed(() => chosen.value.some((r) => !validTransfer(r.take, r.remaining)));
  const columns = computed(() =>
    (
      [
        ['itemCode', '物料编码', 152],
        ['itemName', '物料名称', 170],
        ['spec', '规格', 112],
        ['color', '颜色', 110],
        ['colorCode', '色号', 108],
        ['unitName', '单位', 84],
        ['quantity', '申购量', 104],
        ['purchasedQuantity', '已转采购', 116],
        ['remaining', '可转量', 106],
        ['productionNo', '生产单号', 176],
        ['po', 'PO', 128],
        ['dueDate', '明细交期', 136],
        ['take', '本次采购量', 145],
      ] as const
    )
      .filter(([k]) => ['purchasedQuantity', 'remaining', 'take'].includes(k) || view(k))
      .map(([dataIndex, title, width]) => ({
        dataIndex,
        title,
        width,
        headerQuery: dataIndex !== 'take',
        fixed: dataIndex === 'take' ? 'right' : undefined,
      }))
  );

  let session: ReturnType<typeof captureSession>,
    querySeq = 0,
    seq = 0,
    page = 0,
    keyword = '',
    done = false;
  let timer: ReturnType<typeof setTimeout>;
  function active() {
    return visible.value && allowed.value && isCurrentSession(session);
  }
  function close() {
    visible.value = false;
    clearTimeout(timer);
    querySeq++;
    seq++;
    loading.value = searching.value = false;
    options.value = [];
    current.value = undefined;
    selected.value = [];
    rows.value = [];
    failure.value = '';
  }
  watch(allowed, (value) => {
    if (!value) close();
  });
  onBeforeUnmount(close);
  function open(id?: Id) {
    if (!allowed.value || visible.value) return;
    session = captureSession();
    fixed.value = !!id;
    visible.value = true;
    if (id) void pick(id);
    else search('');
  }
  function search(text: string) {
    if (!active()) return;
    clearTimeout(timer);
    querySeq++;
    page = 0;
    done = false;
    keyword = text.trim();
    options.value = current.value?.id && current.value.orderNo ? [{ value: current.value.id, label: current.value.orderNo }] : [];
    searching.value = true;
    timer = setTimeout(fetchPage, 180);
  }
  async function fetchPage() {
    if (!active()) return;
    const token = ++querySeq;
    searching.value = true;
    try {
      const { data } = await api.page({ pageNum: page + 1, pageSize: PAGE_SIZE, status: 'APPROVED', keyword });
      if (!active() || querySeq !== token) return;
      page++;
      for (const r of data.list || [])
        if (r.id && r.orderNo && !options.value.some((item) => item.value === r.id)) options.value.push({ value: r.id, label: r.orderNo });
      done = !data.list?.length || page * PAGE_SIZE >= Number(data.total);
      if (!done && options.value.length < 9) void fetchPage();
    } finally {
      if (token === querySeq) searching.value = false;
    }
  }
  function more(e: Event) {
    const el = e.target as HTMLElement;
    if (!searching.value && !done && el.scrollHeight - el.scrollTop - el.clientHeight < 40) void fetchPage();
  }
  async function pick(id: Id) {
    if (!active()) return;
    const token = ++seq;
    loading.value = true;
    current.value = undefined;
    selected.value = [];
    rows.value = [];
    failure.value = '';
    try {
      const { data } = await api.detail(id);
      if (!active() || seq !== token) return;
      if (data.status !== 'APPROVED' || !data.orderNo) {
        failure.value = '请重新选择已审核的申购单';
        return;
      }
      current.value = data;
      const entries: Choice[] = [];
      for (const row of data.lines || []) {
        const remaining = remainingQty(row);
        if (
          !row.id ||
          !row.itemId ||
          !((view('itemCode') && row.itemCode) || (view('itemName') && row.itemName)) ||
          !remaining ||
          remaining === '0' ||
          (!props.creating && props.draft.lines?.some((v) => v.requisitionLineId === row.id))
        )
          continue;
        entries.push({ ...row, id: row.id, remaining, take: remaining });
      }
      rows.value = entries;
      if (fixed.value || entries.length === 1) selected.value = entries.map((r) => r.id);
    } catch {
      if (active() && token === seq) failure.value = '读取申购明细失败，请重试';
    } finally {
      if (token === seq) loading.value = false;
    }
  }
  function changeQty(row: Choice, quantity: string | null) {
    row.take = quantity;
    if (!selected.value.includes(row.id)) selected.value.push(row.id);
  }
  function append() {
    if (!active() || !current.value || loading.value || !chosen.value.length || invalid.value) return;
    const order = current.value;
    if (
      chosen.value.some((row) => row.sourceOrderId) &&
      (!user.hasPermission('order:productionorder:query') ||
        !['lines', 'orderNo', 'productionBom'].every((k) => user.canViewField('productionOrder', k)) ||
        !['itemId', 'quantity', 'po'].every((k) => user.canViewField('productionOrderLine', k)) ||
        !['itemId', 'materialId', 'po', 'quantity', 'styleColor', 'styleSize', 'unitName', 'lossRate'].every((k) =>
          user.canViewField('productionOrderBom', k)
        ))
    )
      return message.warning('缺少来源生产订单、款号或 BOM 查看权限');
    const canPrice =
      viewHeader('currencyId') &&
      user.canViewField(target, 'currencyId') &&
      (props.creating ? !order.currencyId || user.canEditField(target + 'Create', 'currencyId') : props.draft.currencyId === order.currencyId);
    try {
      const lines = chosen.value.map((r) => transferLine(order, r, r.take!, view, write, canPrice));
      emit('append', { source: order, lines });
      close();
    } catch (e) {
      message.warning((e as Error).message);
    }
  }
  defineExpose({ open });
</script>
<style scoped>
  .pick {
    display: grid;
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .hint {
    color: var(--di-secondary);
  }
  .warning {
    color: v-bind('colors.colorError');
  }
  .actions {
    display: flex;
    justify-content: flex-start;
  }
</style>
