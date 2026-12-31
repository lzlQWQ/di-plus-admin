<template>
  <div class="table-btn-block">
    <div class="table-operate-block">
      <a-radio-group v-model:value="grouped" :disabled="blocked" button-style="solid">
        <a-radio-button :value="false">需求明细</a-radio-button>
        <a-radio-button :value="true">按 BOM 汇总</a-radio-button>
      </a-radio-group>
      <a-checkbox v-if="view('remainingQty')" v-model:checked="openOnly" :disabled="blocked">仅看未覆盖</a-checkbox>
      <a-radio-group v-if="canFilterConfirmation" v-model:value="confirmation" :disabled="blocked" button-style="solid">
        <a-radio-button value="all">全部备料</a-radio-button>
        <a-radio-button :value="false">未确认</a-radio-button>
        <a-radio-button :value="true">已确认</a-radio-button>
      </a-radio-group>
      <template v-if="!grouped">
        <a-button
          v-for="action in review.rowActions"
          :key="action"
          :disabled="blocked || !selectedForReview(order, action, list.selected)"
          :danger="action.startsWith('un')"
          @click="emit('review', action, list.selected)"
        >{{ actionTitle[action] }}</a-button>
      </template>
      <BomAdjustment
        :plan="order"
        :selected="list.selected"
        :blocked="loading || editing"
        @busy="setAdjusting"
        @reload="adjusted = true"
      />
      <a-button v-if="hasAction('Requisition')" type="primary" :disabled="blocked || !ready('Requisition')" @click="create('Requisition')"
        >生成申购单</a-button
      >
      <a-button v-if="hasAction('Purchase')" :disabled="blocked || !ready('Purchase')" @click="create('Purchase')">直接采购</a-button>
      <a-button
        v-for="kind in supplyTargets"
        :key="kind"
        :disabled="blocked || !supplyReady(kind)"
        @click="createSupply(kind)"
      >{{ configs[kind].title }}</a-button>
    </div>
    <div class="table-setting-block">
      <TableOperator
        :key="columnsKey"
        :table-id="grouped ? TABLE_ID_CONST.BUSINESS.MATERIAL_PLAN_SUMMARY : TABLE_ID_CONST.BUSINESS.MATERIAL_PLAN"
        :model-value="columns"
        :refresh="refresh"
        @update:model-value="setColumns"
        @columns-state="referenceSettingsChanged"
      />
    </div>
    <div v-if="canSetAmount" class="guide">
      <label>
        本次申购或直采数量
        <DecimalNumber v-model:value="amount" :placeholder="displayDecimal(selected[0].remainingQty)" :disabled="blocked" />
        {{ selected[0].unitName }}
      </label>
      <span>留空按未覆盖量开单。只影响本次草稿，抵扣、领料和毛需求保持原值。</span>
    </div>
    <div class="guide">
      <span v-if="warning" class="warning">{{ warning }}</span>
      <span v-else-if="preview">{{ preview }}，保存草稿后占用需求。</span>
      <span v-else-if="hasAction('Purchase') || hasAction('Requisition')">选中同类物料，可按未覆盖量分批制单。</span>
      <span v-if="supplyTargets.length">在需求明细中单选一行办理抵扣或领料。已覆盖的需求也可领料。</span>
      <span v-else>库存与在途按确认抵扣量计入。</span>
      <span v-if="!grouped && review.rowActions.length">按列筛选备料和审核状态，同一状态每次最多办理 500 行。</span>
    </div>
  </div>
  <RecordTable
    v-if="columns.length"
    :key="columnsKey"
    ref="table"
    :custom-row="list.customRow"
    :row-selection="selection"
    :row-key="rowKey"
    :columns="personalListColumns"
    :loading="loading"
    :data-source="displayed"
    :local-value="localValue"
    :pagination="false"
    size="small"
    bordered
    @rows-change="showRows"
  >
    <template #bodyCell="{ column, text, record }">
      <a-tag v-if="column.dataIndex === 'accessoryFlag' && text != null" :color="text ? 'blue' : 'purple'">{{ text ? '辅料' : '面料' }}</a-tag>
      <a-tag v-else-if="column.dataIndex === 'purchaseClosed' && text != null" :color="text ? 'green' : 'default'">{{ text ? '已结案' : '未结案' }}</a-tag>
      <a-tag v-else-if="['approved', 'confirmed'].includes(column.dataIndex) && text != null" :color="text ? 'green' : 'orange'">{{ localValue(record, column.dataIndex) }}</a-tag>
      <span v-else-if="column.dataIndex === 'spareFlag'">{{ localValue(record, column.dataIndex) || '—' }}</span>
      <strong v-else-if="column.dataIndex === 'remainingQty'" :class="hasDemand(record) ? 'pending' : 'covered'">{{ displayDecimal(text) }}</strong>
      <span v-else-if="numbers.has(column.dataIndex)" class="quantity">{{ displayDecimal(text) }}</span>
      <template v-else>{{ text ?? '—' }}</template>
    </template>
    <template #emptyText>{{
      !lines.length ? '未找到可用需求，请检查订单 BOM、物料权限和筛选条件' : !displayed.length ? '没有符合当前条件的需求' : '当前列筛选无结果'
    }}</template>
  </RecordTable>
  <a-empty v-else description="请检查计划明细权限与列设置" />
  <div class="query-table-page">
    <span class="record-count">共 {{ visible.length }} 行 · 已选 {{ list.selected.length }} 行</span>
    <a-button v-if="table?.hasQuery" type="link" @click="table?.reset()">清空明细筛选</a-button>
    <span v-if="grouped">同一 BOM 行内汇总</span>
  </div>
  <OrderForm v-if="targetKind" :key="targetKind" ref="editor" :kind="targetKind" :navigation="{}" @saved="orderSaved = true" />
  <SupplyList v-if="supplyKind" :key="supplyKind" ref="supply" :kind="supplyKind" embedded @close="finishSupply" @saved="supplySaved = true" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useMaterialColumns } from '/@/components/business/order/reference-columns';
  import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue';
  import Decimal from 'decimal.js';
  import { message } from 'ant-design-vue';
  import { type PlanAction, type PlanOrder, type PlanLine, groupDemand, hasDemand, transferLine, transferQuantity, selectedForReview, type planReview } from '/@/api/business/order/material-plan/material-plan-model';
  import { kinds, isRequisition, type Kind } from '/@/api/business/order/order-api';
  import BomAdjustment from '../../production-order/components/bom-adjustment.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import OrderForm from '/@/components/business/order/form.vue';
  import SupplyList from '/@/components/business/supply/list.vue';
  import { configs } from '/@/api/business/supply/supply-meta';
  import { hasSupplyTarget, planOrigin, planTargets, type PlanTarget } from '/@/components/business/order/components/cross-transfer';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  const props = defineProps<{ lines: PlanLine[]; loading: boolean; refresh: () => void; transferWarning: string; order: PlanOrder; review: ReturnType<typeof planReview> }>();
  const emit = defineEmits<{ busy: [value: boolean]; saved: []; review: [action: PlanAction, lines: PlanLine[]] }>();
  const actionTitle = { approve: '审核选中行', unapprove: '撤审选中行', confirm: '确认备料', unconfirm: '取消确认备料', reserve: '匹配余料' };
  const user = useUserStore();
  const grouped = ref(false),
    openOnly = ref(false),
    creating = ref(false);
  const editor = ref<InstanceType<typeof OrderForm>>(),
    targetKind = ref<Kind>();
  const table = ref<{ hasQuery: boolean; reset: () => void }>();
  const supply = ref<InstanceType<typeof SupplyList>>();
  const supplyKind = ref<PlanTarget>();
  const supplySaved = ref(false);
  // 已开单的计划可能从筛选结果中消失。订单仍开着时不可让父列表刷新卸载编辑器。
  const orderSaved = ref(false);
  watch(() => editor.value?.open, (opened, wasOpen) => {
    if (wasOpen && !opened && orderSaved.value) {
      orderSaved.value = false;
      emit('saved');
    }
  });
  const editing = computed(() => creating.value || !!editor.value?.open || !!supplyKind.value);
  const adjusting = ref(false);
  const adjusted = ref(false);
  function setAdjusting(value: boolean) {
    adjusting.value = value;
    // 保存后继续调整时保持原窗口，关闭时才让父表刷新并重新选单。
    if (!value && adjusted.value) {
      adjusted.value = false;
      emit('saved');
    }
  }
  const blocked = computed(() => props.loading || editing.value || adjusting.value);
  watch(() => editing.value || adjusting.value, (value) => emit('busy', value), { flush: 'sync' });
  onBeforeUnmount(() => emit('busy', false));
  const sources: Record<string, [string, string]> = {
    approved: ['materialPlan', 'approved'],
    mateSource: ['productionOrderBom', 'mateSource'],
    spareFlag: ['productionOrderBom', 'spareFlag'],
    sourceOrderNo: ['productionOrder', 'orderNo'],
    itemId: ['productionOrderBom', 'materialId'],
    itemCode: ['productionOrderBom', 'materialCode'],
    itemName: ['productionOrderBom', 'materialName'],
    accessoryFlag: ['productionOrderBom', 'accessoryFlag'],
    spec: ['productionOrderBom', 'specName'],
    colorCode: ['productionOrderBom', 'colorNumber'],
    color: ['productionOrderBom', 'colorNumber'],
    unitName: ['productionOrderBom', 'unitName'],
    usageName: ['productionOrderBom', 'usageName'],
    singleQty: ['productionOrderBom', 'quantity'],
    lossRate: ['productionOrderBom', 'lossRate'],
    styleCode: ['productionOrderLine', 'itemCode'],
    po: ['productionOrderLine', 'po'],
    orderQty: ['productionOrderLine', 'quantity'],
    orderSize: ['productionOrderLine', 'sizeName'],
    orderColor: ['productionOrderLine', 'color'],
    orderColorCode: ['productionOrderLine', 'colorCode'],
  };
  const view = (key: string) => user.canViewField('materialPlanLine', key) && (!sources[key] || user.canViewField(...sources[key]));
  const confirmation = ref<'all' | boolean>('all');
  const canFilterConfirmation = computed(() => view('confirmed') && (props.review.confirm || props.lines.some((row) => row.confirmed)));
  const numbers = new Set(['remainingQty', 'plannedQty', 'pendingQty', 'purchasedQty', 'deliveryGiftQty', 'offsetQty', 'issuedQty', 'orderQty', 'singleQty', 'lossRate']);
  const definitions = [
    ['itemCode', '物料编码', 128],
    ['itemName', '物料名称', 126],
    ['po', 'PO', 104],
    ['orderColor', '款色', 100],
    ['orderSize', '尺码', 88],
    ['remainingQty', '未覆盖', 117],
    ['approved', '行审核', 104],
    ['confirmed', '备料确认', 108],
    ['spareFlag', '是否备料', 108],
    ['mateSource', '物料来源', 108],
    ['purchaseClosed', '采购余料', 116],
    ['unitName', '单位', 84],
    ['accessoryFlag', '类别', 100],
    ['spec', '规格', 116],
    ['colorCode', '物料色号', 132],
    ['color', '物料颜色', 116],
    ['plannedQty', '毛需求', 118],
    ['pendingQty', '待转申购', 128],
    ['purchasedQty', '采购占用', 128],
    ['deliveryGiftQty', '已审送货赠量', 142],
    ['offsetQty', '库存及在途抵扣', 145],
    ['issuedQty', '净领料', 120],
    ['orderQty', '件数', 110],
    ['styleCode', '款号', 146],
    ['usageName', '使用部位', 126],
    ['orderColorCode', '款色色号', 128],
    ['singleQty', '单耗', 113],
    ['lossRate', '损耗率（%）', 142],
  ] as const;
  const allowed = computed(() =>
    definitions
      .filter(([key]) => view(key) && (key !== 'deliveryGiftQty' || props.lines.some((line) => line.deliveryGiftQty != null)))
      .map(([dataIndex, title, width]) => ({
        dataIndex,
        title,
        width,
        ellipsis: true,
        align: numbers.has(dataIndex) ? 'right' : 'left',
      }))
  );
  const columns = ref([...allowed.value]);
  const columnsKey = computed(() => Number(grouped.value) + '-' + allowed.value.map((c) => c.dataIndex).join(','));
  watch(columnsKey, () => {
    columns.value = [...allowed.value];
    visible.value = [];
    list.clear();
    list.locate(undefined);
  });
  function setColumns(next: typeof columns.value) {
    const revised = permittedColumns(next, (c) => allowed.value.some((a) => a.dataIndex === c.dataIndex));
    if (columns.value.some((c) => !revised.some((a) => a.dataIndex === c.dataIndex))) table.value?.reset();
    columns.value = revised;
  }
  const rowKey = (row: PlanLine) => row.sourceBomId + '/' + row.sourceLineIds?.join('/');
  function localValue(row: PlanLine, key: string) {
    const value = row[key as keyof PlanLine];
    if (key === 'accessoryFlag') return value == null ? '' : value ? '辅料' : '面料';
    if (key === 'purchaseClosed') return value == null ? '' : value ? '已结案' : '未结案';
    if (key === 'approved') return value == null ? '' : value ? '已审核' : '未审核';
    if (key === 'confirmed') return value == null ? '' : value ? '已确认' : '未确认';
    if (key === 'spareFlag') return value == null ? '' : value ? '是' : '否';
    return numbers.has(key) ? displayDecimal(value) : value;
  }
  const included = computed(() => {
    const permitted = props.lines.map((raw) => {
      const row = { ...raw };
      for (const key of Object.keys(raw)) {
        if (!['sourceOrderId', 'sourceOrderVersion', 'sourceBomId', 'sourceLineIds'].includes(key) && !view(key)) Reflect.deleteProperty(row, key);
      }
      return row;
    });
    const filtered = canFilterConfirmation.value && confirmation.value !== 'all'
      ? permitted.filter((row) => row.confirmed === confirmation.value) : permitted;
    return openOnly.value && view('remainingQty') ? filtered.filter(hasDemand) : filtered;
  });
  const displayed = computed(() => (grouped.value ? groupDemand(included.value) : included.value));
  const visible = ref<PlanLine[]>([]);
  function showRows(rows: PlanLine[]) {
    visible.value = rows;
  }
  const list = useRecordList(() => visible.value, { key: rowKey, disabled: () => blocked.value, open: () => {} });
  const selection = computed(() => ({
    ...list.table.rowSelection,
    getCheckboxProps: (row: PlanLine) => ({
      disabled: blocked.value || (view('remainingQty') && !hasDemand(row) && (grouped.value || (!props.review.rowActions.length && !supplyTargets.value.includes('Issue')))),
    }),
  }));
  const selected = computed(() => list.targets);
  const unapproved = computed(() => props.review.required === true && props.review.approved !== true && selected.value.some((line) => line.approved !== true));
  const supplyTargets = computed(() => {
    if (!user.permissionsReady || !['order:materialplan:query', 'order:materialplan:transfer', 'order:productionorder:query'].every((key) => user.hasPermission(key)) ||
      !['sourceOrderNo', 'itemId', 'itemName', 'plannedQty', 'remainingQty'].every(view)) return [];
    return planTargets.filter((kind) => hasSupplyTarget(user, kind));
  });
  function supplyReady(kind: PlanTarget) {
    return !unapproved.value && supplyTargets.value.includes(kind) && !!planOrigin(selected.value, grouped.value) && (kind === 'Issue' || hasDemand(selected.value[0]));
  }
  function finishSupply() {
    supplyKind.value = undefined;
    if (supplySaved.value) {
      supplySaved.value = false;
      emit('saved');
    }
  }
  async function createSupply(kind: PlanTarget) {
    const origin = planOrigin(selected.value, grouped.value);
    if (blocked.value || !origin || !supplyReady(kind)) return;
    const session = captureSession();
    supplyKind.value = kind;
    try {
      await nextTick();
      if (!isCurrentSession(session) || !supply.value || !supplyReady(kind) || planOrigin(selected.value, grouped.value)?.value !== origin.value)
        return finishSupply();
      await supply.value.open(origin);
    } catch {
      finishSupply();
    }
  }
  watch(
    () => props.lines,
    () => {
      list.clear();
      list.locate(undefined);
    }
  );
  const amount = ref<string | null>(null);
  const preview = computed(() => {
    if (!selected.value.length || !view('remainingQty') || !view('unitName') || !selected.value.every((r) => r.unitName && hasDemand(r))) return '';
    const Quantity = Decimal.clone({ precision: 60 });
    const totals = new Map<string, Decimal>();
    for (const r of selected.value) {
      const quantity = transferQuantity(r, canSetAmount.value ? amount.value : null);
      if (!quantity) return '';
      totals.set(r.unitName!, (totals.get(r.unitName!) || new Quantity(0)).plus(quantity));
    }
    return '本次 ' + [...totals].map(([u, n]) => n.toFixed() + ' ' + u).join('、');
  });
  type Action = 'Requisition' | 'Purchase';
  const kind = (accessory: boolean, action: Action): Kind =>
    accessory
      ? action === 'Requisition'
        ? 'accessoryRequisition'
        : 'accessoryPurchase'
      : action === 'Requisition'
      ? 'fabricRequisition'
      : 'fabricPurchase';
  function permits(k: Kind) {
    return (
      user.hasPermission('order:materialplan:query') &&
      user.hasPermission('order:materialplan:transfer') &&
      user.hasPermission('order:productionorder:query') &&
      user.hasPermission(kinds[k].perm + ':add') &&
      user.hasPermission(kinds[k].perm + ':query')
    );
  }
  const hasAction = (action: Action) => permits(kind(false, action)) || permits(kind(true, action));
  function canWriteAmount(action: Action, row: PlanLine) {
    const key = kind(!!row.accessoryFlag, action);
    return permits(key) && user.canViewField(key + 'Line', 'quantity') && user.canEditField(key + 'LineCreate', 'quantity');
  }
  const canSetAmount = computed(() => {
    const [row] = selected.value;
    return selected.value.length === 1 && user.permissionsReady && !props.transferWarning && !unapproved.value &&
      row.sourceOrderId === props.order.id && row.sourceOrderVersion === props.order.version &&
      row.accessoryFlag != null && !!row.unitName && hasDemand(row) && !!row.itemId && !!row.sourceOrderNo &&
      ['sourceOrderNo', 'itemId', 'accessoryFlag', 'plannedQty', 'remainingQty', 'unitName', 'po'].every(view) &&
      user.canViewField('materialPlan', 'orderNo') && (canWriteAmount('Purchase', row) || canWriteAmount('Requisition', row));
  });
  watch([() => props.lines, () => props.order.version, () => user.permissionVersion, () => user.fieldPermissionMap,
    () => user.loginStamp, grouped, canSetAmount, () => selected.value.map(rowKey).join(',')],
    () => { amount.value = null; }, { flush: 'sync' });
  const warning = computed(() => {
    const rows = selected.value;
    if (!hasAction('Purchase') && !hasAction('Requisition')) return '';
    if (props.transferWarning) return props.transferWarning;
    if (unapproved.value) return '所选需求包含未审核或无权查看的行，请切换到需求明细核对。';
    if (!rows.length) return '';
    if (
      !['sourceOrderNo', 'itemId', 'accessoryFlag', 'plannedQty', 'remainingQty', 'unitName', 'po'].every(view) ||
      !user.canViewField('materialPlan', 'orderNo')
    )
      return '请检查物料、类别、毛需求、未覆盖量、单位、PO 和单号查看权限。';
    if (rows.some((r) => r.accessoryFlag == null || !r.sourceOrderNo || !r.itemId || !r.unitName)) return '请检查订单来源、单位及物料权限。';
    if (rows.some((r) => r.accessoryFlag !== rows[0].accessoryFlag)) return '面料与辅料需分开制单，请选择同一类别。';
    if (rows.some((r) => !hasDemand(r))) return '申购、采购及抵扣仅适用于仍有未覆盖量的需求。';
    if (canSetAmount.value && !transferQuantity(rows[0], amount.value)) return '本次数量须大于零且不超过未覆盖量，最多 12 位整数和 8 位小数。';
    return '';
  });
  function ready(action: Action) {
    return user.permissionsReady && !!columns.value.length && !!selected.value.length && !warning.value &&
      selected.value.every((row) => row.sourceOrderId === props.order.id && row.sourceOrderVersion === props.order.version) &&
      canWriteAmount(action, selected.value[0]);
  }
  async function create(action: Action) {
    if (blocked.value || !ready(action)) return;
    creating.value = true;
    const session = captureSession();
    try {
      const k = kind(!!selected.value[0].accessoryFlag, action);
      const lineView = (key: string) => user.canViewField(k + 'Line', key);
      const lineWrite = (key: string) => user.canEditField(k + 'LineCreate', key);
      const required = ['lines', 'deliveryDate', 'orderDate', isRequisition(k) ? 'requestType' : 'partyId'];
      if (required.some((key) => !user.canViewField(k, key) || !user.canEditField(k + 'Create', key)))
        return message.warning('请检查' + kinds[k].title + '必填字段新增权限');
      // 汇总保留全部需求供核对，转单只带未覆盖的生产行，不让已覆盖的 PO 再次参与分摊。
      const groups = new Set(selected.value.map((row) => row.sourceBomId));
      const demand = grouped.value ? groupDemand(included.value.filter((row) => groups.has(row.sourceBomId) && hasDemand(row))) : selected.value;
      const quantity = canSetAmount.value ? amount.value : null;
      const lines = demand.map((row) => transferLine(row, lineView, lineWrite, quantity));
      const signature = () => JSON.stringify([props.order.id, props.order.version, selected.value, grouped.value, amount.value, user.permissionVersion]);
      const before = signature();
      targetKind.value = k;
      await nextTick();
      if (!isCurrentSession(session) || !ready(action) || !lines.length || signature() !== before) return;
      await editor.value?.startFromPlan(lines);
    } catch (e) {
      if (isCurrentSession(session)) message.warning(e instanceof Error ? e.message : '无法生成单据，请重新查询');
    } finally {
      creating.value = false;
    }
  }
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => [...columns.value, ...materialFields.value],
  );
  const materialFields = useMaterialColumns<PlanLine>(() => displayed.value, row => row.itemId, row => row.accessoryFlag,
    () => !props.loading && user.hasPermission('order:materialplan:query') && user.canViewField('materialPlan', 'lines') &&
      user.canViewField('productionOrder', 'productionBom') && view('accessoryFlag') && view('itemId') &&
      ['itemCode', 'itemName'].some(key => view(key) && referenceVisible(key)));
</script>
<style scoped>
  .guide {
    flex: 1 0 100%;
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    align-items: center;
    color: var(--di-secondary);
    font-size: 13px;
    line-height: 1.6;
  }
  .guide :deep(.ant-input-number) {
    width: min(15rem, 48vw);
  }
  .warning,
  .pending {
    color: var(--di-link);
  }
  .covered {
    color: var(--di-secondary);
    font-weight: 400;
  }
  .quantity,
  strong {
    font-variant-numeric: tabular-nums;
  }
</style>
