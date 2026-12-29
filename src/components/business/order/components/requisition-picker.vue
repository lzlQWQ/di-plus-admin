<template>
  <RecordPanel
    :open="visible"
    :title="title"
    :dialog-width="1160"
    :busy="saving"
    :dirty="dirty"
    @close="close"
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
      <a-space v-if="fixed" wrap>
        <a-radio-group v-model:value="split" button-style="solid" :disabled="loading || !current || saving || uncertain">
          <a-radio-button :value="false">编辑一张采购单</a-radio-button>
          <a-radio-button :value="true">按供应商拆单</a-radio-button>
        </a-radio-group>
        <a-button v-if="split && srm" :disabled="!mayPick || !chosen.length" @click="openSuppliers()">按勾选行交集选商</a-button>
        <div v-else-if="split" class="supplier">
          <PartnerSelect
            kind="supplier"
            placeholder="选择统一供应商"
            :value="batchParty?.id"
            :label="batchParty?.name"
            :disabled="saving || uncertain"
            @pick="batchParty = $event"
          />
        </div>
        <a-button v-if="split && !srm" :disabled="!batchParty || !chosen.length || saving || uncertain" @click="assignBatch">应用到勾选行</a-button>
      </a-space>
      <a-alert v-if="failure" type="error" show-icon :message="failure" />
      <div v-else-if="split" class="hint">
        <template v-if="srm">行建议优先于单头建议，点供应商逐行复核，或勾选多行统一选商。无共同供方时请分组选商。</template>
        同一供应商合并成一张采购草稿。保存后占用本次采购量，剩余量可另选供应商。采购价按公司带价设置处理。
      </div>
      <div v-else class="hint">按申购行分批转入，同一行可分给不同供应商。保存采购单后才占用本次采购量。</div>
      <RecordTable
        :table-id="TABLE_ID_CONST.EMBEDDED.ORDER_REQUISITION"
        row-key="id"
        :columns="columns"
        :data-source="rows"
        :loading="loading || saving"
        :row-selection="{ selectedRowKeys: selected, onChange: selectRows }"
        size="small"
        bordered
        :pagination="false"
        :scroll="{ y: 'min(48dvh, 460px)', x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <a-button
            v-if="column.dataIndex === 'partyId' && split && srm"
            type="link"
            class="srm-choice"
            :disabled="!mayPick"
            @click="openSuppliers(record)"
          >{{ record.partyName || '选择采购供应商' }} · {{ record.grade || '待复核' }}</a-button>
          <PartnerSelect
            v-else-if="column.dataIndex === 'partyId' && split"
            kind="supplier"
            :value="record.partyId"
            :label="record.partyName"
            :disabled="saving || uncertain"
            placeholder="选择采购供应商"
            @pick="assign(record, $event)"
          />
          <DecimalNumber
            v-else-if="column.dataIndex === 'take'"
            :value="record.take"
            :disabled="loading || saving || uncertain"
            :min="0"
            :controls="false"
            aria-label="本次采购量"
            :status="selected.includes(record.id) && !validTransfer(record.take, record.remaining) ? 'error' : undefined"
            style="width: 100%"
            @update:value="(v: string | null) => changeQty(record, v)"
          />
          <template v-else-if="['quantity', 'purchasedQuantity', 'remaining'].includes(column.dataIndex)">{{
            displayDecimal(record[column.dataIndex])
          }}</template>
        </template>
        <template #emptyText>{{ current ? '没有可转的申购明细，请核对余量、已选行和物料权限' : '请选择一张已审核的申购单' }}</template>
      </RecordTable>
      <div v-if="invalid" class="warning">本次采购量须大于零且不超过可转量。</div>
      <div v-if="missingParty" class="warning">还有 {{ missingParty }} 条勾选明细未选择采购供应商。</div>
      <div v-if="unconfirmed" class="warning">还有 {{ unconfirmed }} 条建议供应商待复核。</div>
      <div v-if="split && srm && !canReview" class="warning">缺少选商或来源字段查看权限。</div>
    </div>
    <template #footer="{ close: requestClose }">
      <a-space wrap class="actions">
        <a-button :disabled="saving" @click="requestClose">取消</a-button>
        <a-button
          v-if="split"
          type="primary"
          :loading="saving"
          :disabled="!chosen.length || !!missingParty || !!unconfirmed || invalid || loading || !allowed || uncertain || (srm && !mayPick)"
          @click="append"
        >
          保存 {{ supplierCount }} 张采购草稿（{{ chosen.length }} 行）
        </a-button>
        <a-button v-else type="primary" :disabled="!chosen.length || invalid || loading || !allowed" @click="append">
          {{ fixed ? '生成采购草稿' : '带入申购明细' }}（{{ chosen.length }}）
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
  <SupplierPicker v-if="visible && srm && split && canReview" ref="suppliers" @select="applySupplier" />
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message, theme } from 'ant-design-vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import SupplierPicker from '/@/components/business/srm/supplier-picker.vue';
  import { selectionApi } from '/@/api/business/srm/selection/selection-api';
  import { canSelect, type SupplierChoice } from '/@/api/business/srm/selection/selection-model';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { kinds, orderApi, purchaseBySupplier, type Kind, type Order } from '/@/api/business/order/order-api';
  import {
    assignSelection,
    canTransfer,
    transferKinds,
    transferLine,
    remainingQty,
    splitPurchaseInput,
    validTransfer,
    type PurchaseChoice,
    type Transfer,
  } from '/@/components/business/order/components/requisition-transfer';

  const props = defineProps<{ kind: Kind; draft: Order; creating: boolean }>();
  const emit = defineEmits<{ append: [Transfer]; saved: [] }>();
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
  type Supplier = { id: Id; name: string };
  const batchParty = ref<Supplier>();
  const split = ref(false);
  const saving = ref(false);
  const uncertain = ref(false);
  const rows = ref<PurchaseChoice[]>([]);
  const dirty = computed(() => rows.value.some(r => r.take !== r.remaining || !!r.selection));
  const chosen = computed(() => rows.value.filter((r) => selected.value.includes(r.id)));
  const invalid = computed(() => chosen.value.some((r) => !validTransfer(r.take, r.remaining)));
  const missingParty = computed(() => (split.value ? chosen.value.filter((r) => !r.partyId).length : 0));
  const suppliers = ref<InstanceType<typeof SupplierPicker>>();
  const srm = ref(false);
  const unconfirmed = computed(() => split.value && srm.value ? chosen.value.filter((r) => r.partyId && !r.selection?.selectionStamp).length : 0);
  const canReview = computed(() => canSelect('PURCHASE') &&
    user.canViewField(target === 'fabricPurchase' ? 'materialItem' : 'materialAccessory', 'categoryId'));
  const mayPick = computed(() => allowed.value && !saving.value && !uncertain.value && !loading.value && canReview.value);
  const mayWrite = (key: string) => user.canViewField(target, key) && user.canEditField(target + 'Create', key);
  let picking: PurchaseChoice[] = [];
  function openSuppliers(row?: PurchaseChoice) {
    if (!active() || !mayPick.value || !srm.value || !split.value) return;
    picking = row ? [row] : chosen.value.slice();
    if (!picking.length) return;
    suppliers.value?.showModal({
      scene: 'PURCHASE', itemIds: picking.map(r => r.itemId).join(','),
      canConfirm: mayWrite('selectionConfirmed'), canReason: mayWrite('selectionReason'),
    });
  }
  function applySupplier(choice: SupplierChoice) {
    if (!active() || !mayPick.value || !srm.value || !split.value || !picking.length || picking.some(r => !rows.value.includes(r))) return;
    try {
      assignSelection(picking, choice, mayWrite);
      for (const row of picking) if (!selected.value.includes(row.id)) selected.value.push(row.id);
      picking = [];
    } catch (error) {
      message.warning((error as Error).message);
    }
  }
  const supplierCount = computed(() => new Set(chosen.value.map((r) => r.partyId).filter(Boolean)).size);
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
        ['partyId', '采购供应商', 216],
        ['take', '本次采购量', 145],
      ] as const
    )
      .filter(([k]) => (k === 'partyId' ? split.value && allowed.value : ['purchasedQuantity', 'remaining', 'take'].includes(k) || view(k)))
      .map(([dataIndex, title, width]) => ({
        dataIndex,
        title,
        width,
        headerQuery: !['take', 'partyId'].includes(dataIndex),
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
    batchParty.value = undefined;
    picking = [];
    srm.value = false;
    split.value = saving.value = uncertain.value = false;
  }
  watch(allowed, (value) => {
    if (!value) close();
  });
  watch(() => user.permissionVersion, () => {
    if (visible.value && !saving.value) close();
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
      const { data } = await api.page({ pageNum: page + 1, pageSize: PAGE_SIZE, transferableOnly: true, keyword });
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
      const [{ data }, status] = await Promise.all([api.detail(id), fixed.value ? selectionApi.status('PURCHASE') : undefined]);
      if (!active() || seq !== token) return;
      srm.value = status?.data === true;
      if (!['APPROVED', 'FINANCED'].includes(data.status || '') || !data.orderNo) {
        failure.value = '请重新选择已审核的申购单';
        return;
      }
      current.value = data;
      const entries: PurchaseChoice[] = [];
      const suggested = viewHeader('partyId') && data.partyId && data.partyName ? { partyId: data.partyId, partyName: data.partyName } : {};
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
        const party =
          user.canViewField(source + 'Line', 'suggestedSupplierId') && row.suggestedSupplierId && row.suggestedSupplierName
            ? { partyId: row.suggestedSupplierId, partyName: row.suggestedSupplierName }
            : suggested;
        entries.push({ ...row, ...party, id: row.id, remaining, take: remaining, selection: undefined, grade: undefined });
      }
      rows.value = entries;
      if (fixed.value && entries.some((row) => row.suggestedSupplierId && row.partyId !== data.partyId)) split.value = true;
      if (fixed.value || entries.length === 1) selected.value = entries.map((r) => r.id);
    } catch {
      if (active() && token === seq) failure.value = '读取申购明细失败，请重试';
    } finally {
      if (token === seq) loading.value = false;
    }
  }
  function assign(row: PurchaseChoice, supplier?: Supplier) {
    if (saving.value || uncertain.value || !split.value || !active()) return;
    row.partyId = supplier?.id;
    row.partyName = supplier?.name;
    if (supplier && !selected.value.includes(row.id)) selected.value.push(row.id);
  }
  function assignBatch() {
    if (batchParty.value) for (const row of chosen.value) assign(row, batchParty.value);
  }
  function changeQty(row: PurchaseChoice, quantity: string | null) {
    if (loading.value || saving.value || uncertain.value) return;
    row.take = quantity;
    if (!selected.value.includes(row.id)) selected.value.push(row.id);
  }
  function selectRows(ids: Id[]) {
    if (!loading.value && !saving.value && !uncertain.value) selected.value = ids;
  }
  async function checkIntersection() {
    if (!fixed.value || !srm.value) return true;
    if (!canReview.value) {
      message.warning('缺少选商或来源字段查看权限。');
      return false;
    }
    const token = seq;
    loading.value = true;
    try {
      const itemIds = chosen.value.map(row => row.itemId).join(',');
      const { data } = await selectionApi.candidates({ scene: 'PURCHASE', itemIds });
      if (!active() || token !== seq || !canReview.value) return false;
      if (!data.enabled) {
        failure.value = '选商配置已变化，请重新打开转单窗口。';
        return false;
      }
      if (data.candidates.length) return true;
      split.value = true;
      message.warning('所选申购行没有共同可供的供应商，请分组选商。' + data.conflicts.join('；'));
      return false;
    } catch {
      if (active() && token === seq) message.warning('未能核对申购行可供范围，请检查物料和供货分类。');
      return false;
    } finally {
      if (token === seq) loading.value = false;
    }
  }
  async function saveSplit(order: Order) {
    if (!fixed.value || !props.creating || missingParty.value || unconfirmed.value || saving.value || uncertain.value) return;
    if (srm.value && (!mayPick.value || chosen.value.some(r =>
      (r.selection?.selectionConfirmed && !mayWrite('selectionConfirmed')) || (r.selection?.selectionReason && !mayWrite('selectionReason')))))
      return message.warning('选商权限已变化，请重新核对');
    const input = splitPurchaseInput(order, chosen.value);
    const token = seq;
    saving.value = true;
    try {
      const { data } = await purchaseBySupplier(source, input);
      if (!active() || token !== seq) return;
      message.success('已保存 ' + data.length + ' 张采购草稿');
      close();
      emit('saved');
    } catch (error) {
      if (!active() || token !== seq) return;
      const { code } = readSaveFailure(error);
      if (code === 30004 || code === 30038 || code == null) {
        uncertain.value = true;
        failure.value = '未能确认保存结果，请先核对采购单和申购已转量，再重新选单。';
      }
    } finally {
      if (token === seq) saving.value = false;
    }
  }
  async function append() {
    if (!active() || !current.value || loading.value || saving.value || uncertain.value || !chosen.value.length || invalid.value) return;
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
      if (split.value) return await saveSplit(order);
      if (fixed.value && srm.value && !await checkIntersection()) return;
      if (!active() || current.value !== order) return;
      const preferred = chosen.value[0];
      const sameParty = chosen.value.every(r => r.partyId === preferred.partyId);
      const targetParty = props.creating ? (sameParty ? preferred.partyId : undefined) : props.draft.partyId;
      const lines = chosen.value.map((r) => transferLine(order, r, r.take!, view, write, canPrice, targetParty ?? null));
      const sourceOrder = props.creating ? { ...order, partyId: targetParty, partyName: sameParty ? preferred.partyName : undefined } : order;
      emit('append', { source: sourceOrder, lines });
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
  .supplier {
    width: min(240px, 72vw);
  }
  .srm-choice {
    white-space: normal;
    height: auto;
    text-align: left;
    overflow-wrap: anywhere;
  }
  .warning {
    color: v-bind('colors.colorError');
  }
  .actions {
    display: flex;
    justify-content: flex-start;
  }
</style>
