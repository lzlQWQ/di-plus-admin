<template>
  <a-modal
    :open="visible"
    :title="title"
    width="min(1280px, 96vw)"
    :style="{ top: '4vh' }"
    :body-style="{ maxHeight: '74dvh', overflow: 'auto' }"
    :confirm-loading="working"
    :ok-text="review ? '核对选中行' : '添加选中行（' + chosen.length + '）'"
    :ok-button-props="{ disabled: !canAppend }"
    :mask-closable="false"
    @ok="append"
    @cancel="close"
  >
    <div class="bom">
      <div class="filters">
        <div v-if="canOrder && !review && !orderOnly && !styleOnly">
          <label>来源</label>
          <a-radio-group v-model:value="mode" button-style="solid" @change="clear">
            <a-radio-button value="style">款号档案</a-radio-button><a-radio-button value="order">生产订单</a-radio-button>
          </a-radio-group>
        </div>
        <a-checkbox v-if="canExcess" v-model:checked="byExcess" :disabled="working" @change="switchExcess">
          引入超裁
        </a-checkbox>
        <div v-if="byExcess && canExcess" class="lookup">
          <label>已审核裁剪计划 · 超裁件数</label>
          <a-select
            show-search
            :filter-option="false"
            :options="excessOptions"
            :value="excess?.id"
            :loading="loadingExcess"
            :disabled="working"
            placeholder="输入裁剪计划号"
            @search="searchExcess"
            @select="pickExcess"
            @dropdown-visible-change="(v: boolean) => v && searchExcess('')"
          />
        </div>
        <div class="lookup" v-else-if="mode === 'order'">
          <label>生产单号</label>
          <ArchiveSelect
            source="productionOrder" source-label="生产订单"
            :enabled="visible && allowed && canOrder && view('productionNo')"
            show-search
            :filter-option="false"
            :disabled="!!review"
            :value="order?.id"
            :options="orders"
            :loading="searching"
            placeholder="输入生产单号查询"
            @search="search"
            @dropdown-visible-change="(v: boolean) => v && search('')"
            @popup-scroll="more"
            @select="(id: string) => pickOrder(id)"
          />
        </div>
        <div class="lookup">
          <label>款号 · 款名</label>
          <ItemPicker
            v-if="mode === 'style'"
            kind="productionOrder"
            :disabled="working"
            :value="style?.id"
            :label="styleLabel"
            show-code
            show-name
            @pick="(id: string) => pickStyle(id)"
          />
          <ArchiveSelect
            v-else
            source="productItem" source-label="款号"
            :enabled="visible && allowed && canOrder && orderLineView('itemId') && (orderLineView('itemCode') || orderLineView('itemName'))"
            :disabled="!styleOptions.length || byExcess"
            :options="styleOptions"
            :value="style?.id"
            @select="(id: string) => pickStyle(id)"
            placeholder="选择单内款号"
          />
          <ReferenceValues v-if="style?.id && style.id === styleReference" source="productItem" label="款号" :id="style.id" inline
            :enabled="visible && allowed && (mode === 'style' || (canOrder && orderLineView('itemId') && (orderLineView('itemCode') || orderLineView('itemName'))))" />
        </div>
        <div class="lookup" v-if="mode === 'order' && style && poOptions.length">
          <label>来源 PO · 可多选</label>
          <a-select
            mode="multiple"
            v-model:value="selectedPo"
            :options="poOptions"
            :disabled="working || byExcess"
            allow-clear
            :max-tag-count="3"
            placeholder="选择参与试算的 PO"
            @change="resetTrial"
          />
        </div>
        <div>
          <label>{{ byExcess ? '超裁件数' : useSchedule ? '已排产件数' : '生产件数' }}</label>
          <a-input-number
            v-if="mode === 'style'"
            v-model:value="pieces"
            :min="1"
            :max="999999999999"
            :precision="0"
            :disabled="working"
            style="width: 148px"
            @change="resetTrial"
          />
          <strong v-else>{{ (byExcess ? excess?.quantity : orderPieces) || '—' }}</strong>
        </div>
        <a-checkbox v-model:checked="includeLoss" :disabled="working" @change="resetTrial">计入损耗</a-checkbox>
        <a-checkbox v-if="canSchedule" v-model:checked="scheduled" :disabled="working" @change="resetTrial">
          按已排产色码
        </a-checkbox>
        <a-button @click="trial" :loading="working" :disabled="!style || !allowed">重新试算</a-button>
      </div>
      <div class="note">
        <span>按适用件数 × 单件用量{{ includeLoss ? ' × (1 + 损耗率)' : '' }} 试算。</span>
        <span v-if="byExcess">按本批实裁超过制单件数的增量试算，保存时复核该裁剪计划和每项用料的剩余量。</span>
        <span v-else-if="useSchedule">仅计入已审核排产的款色码。订单数保留原生产件数，申购量按已排产件数试算。</span>
        <span v-else-if="mode === 'order'">{{
          supplement || review
            ? '按所选生产行试算毛需求，请核对后调整数量。'
            : '按所选 PO、款色和尺码试算，带入量不超过当前未覆盖需求。保存时再次核对。'
        }}</span>
        <span v-else>按采购单位换算，专用款色或款码按填写的件数分别试算。</span>
      </div>
      <a-alert v-if="notice" type="warning" show-icon :message="notice" />
      <RecordTable
        @column-visibility="rowAnchors.changed"
        ref="detailTable"
        :table-id="TABLE_ID_CONST.EMBEDDED.ORDER_BOM"
        row-key="key"
        :loading="working"
        :columns="[...columns, ...itemFields]"
        :data-source="rows"
        :row-selection="rowSelection"
        size="small"
        bordered
        :pagination="false"
        :scroll="{ y: 'clamp(220px, calc(100dvh - 480px), 46dvh)' }"
        @local-rows="syncRows"
      >
        <template #action>
          <a-button v-if="detailTable?.hasQuery" :disabled="working" @click="detailTable.reset()">清除筛选与排序</a-button>
          <span v-if="matched.length < rows.length" role="status">显示 {{ matched.length }} / {{ rows.length }} 行</span>
        </template>
        <template #bodyCell="{ column, record: r }">
          <div v-if="column.key === 'material'" class="material">
            <strong>{{ r.code }}</strong
            ><span>{{ r.name }}</span>
          </div>
          <template v-else-if="column.key === 'quantity'">
            <span v-if="r.error" class="warn">{{ r.error }}</span>
            <strong v-else class="quantity">{{ displayDecimal(r.line.quantity) }} {{ r.unit }}</strong>
          </template>
          <span v-else>{{ r[column.key] || '—' }}</span>
        </template>
        <template #emptyText>{{
          rows.length ? '没有匹配的用料，请调整筛选条件' : style ? '暂无可导入的' + materialName : mode === 'style' ? '请选择款号，查看用料清单' : '请选择生产订单和款号'
        }}</template>
      </RecordTable>
      <div class="summary">
        <span v-if="review">原采购量 {{ displayDecimal(review.quantity) }} {{ review.unitName }} · 核对后仅更新本行</span>
        <span v-else>已选 {{ chosen.length }} 行 · 可添加 {{ remaining }} 行</span>
        <span v-if="!review && chosen.length > remaining" class="warn">超出单据明细上限，请减少选择</span>
        <strong v-else>{{ totals }}</strong>
      </div>
    </div>
  </a-modal>
</template>
<script lang="ts">
  import { canQueryItem, canReadItem } from '/@/api/business/product/item/item-stage';
  import Decimal from 'decimal.js';
  import type { Item, StyleMaterial } from '/@/api/business/product/item/item-model';
  import type { Line } from '/@/api/business/order/order-api';
  const Quantity = Decimal.clone({ precision: 60 });
  import { sameVariant } from './variant-match';
  export function previousDemand(previous: Line, lines: Line[]) {
    const ids = new Set(previous.sourceLineIds || []);
    if (!ids.size) {
      const po = previous.po || '';
      return { itemId: lines.find((l) => l.itemCode === previous.styleCode)?.itemId, values: po.includes(',') ? [] : [po] };
    }
    const selected = lines.filter((l) => l.id && ids.has(l.id));
    const items = new Set(selected.map((l) => l.itemId));
    if (selected.length !== ids.size || items.size !== 1) return { itemId: undefined, values: [] as string[] };
    return { itemId: selected[0].itemId, values: [...new Set(selected.map((l) => l.po || ''))] };
  }
  export function selectDemand(lines: Line[], itemId: string, po: string[]) {
    const seen = new Set<string>();
    return lines.filter((line) => {
      if (line.itemId !== itemId || !po.includes(line.po || '') || (line.id && seen.has(line.id))) return false;
      if (line.id) seen.add(line.id);
      return true;
    });
  }
  export function matchingPieces(style: Pick<Item, 'id' | 'colors' | 'sizes'>, row: Partial<StyleMaterial>, lines: Line[]) {
    let count = new Quantity(0);
    for (const l of lines) {
      if (l.itemId !== style.id) continue;
      // 历史生产单可能只修订了颜色名称，残留旧色号不能覆盖现有颜色。
      if (!sameVariant(row.styleColor, l.color || l.colorCode, style.colors) || !sameVariant(row.styleSize, l.sizeName, style.sizes)) continue;
      if (!l.quantity || !new Quantity(l.quantity).isInteger() || new Quantity(l.quantity).lte(0)) throw new Error('未取得有效生产件数');
      count = count.plus(l.quantity);
    }
    return count.toFixed();
  }
  export function trialUsage(row: Partial<StyleMaterial>, pieces: string, includeLoss: boolean) {
    const count = new Quantity(pieces);
    if (!count.isInteger() || count.lte(0)) throw new Error('无适用件数');
    if (!row.quantity || new Quantity(row.quantity).lte(0)) throw new Error('请维护单件用量');
    const loss = new Quantity((includeLoss && row.lossRate) || 0);
    if (loss.lt(0)) throw new Error('损耗率无效');
    const qty = count.times(row.quantity).times(loss.div(100).plus(1)).toDecimalPlaces(8);
    if (qty.lte(0) || qty.gte('1e14')) throw new Error('试算数量超出范围');
    return qty.toFixed();
  }
  /** 排产按生产行稳定键汇总。未授权的合计不得作为零处理，也不能回退成整单数量。 */
  export function scheduledLines(lines: Line[]) {
    return lines.filter((line) => {
      if (line.scheduledQty == null) throw new Error('无法核对已排产件数，请核对排产范围和数量权限');
      const count = new Quantity(line.scheduledQty);
      if (!count.isInteger() || count.lt(0) || !line.quantity || count.gt(line.quantity)) throw new Error('排产数量与生产色码不一致，请核对');
      return count.gt(0);
    });
  }
  /** 仅扣减同一生产行、同一用料已有的需求占用，避免重复按整单毛需求下达。 */
  export function availableScheduleUsage(planned: string | undefined, remaining: string, scheduled: string) {
    if (!planned) throw new Error('无法核对原计划用量，请刷新物料计划');
    const covered = Quantity.max(0, new Quantity(planned).minus(remaining));
    return Quantity.max(0, Quantity.min(remaining, new Quantity(scheduled).minus(covered))).toFixed();
  }
  type Access = (field: string) => boolean;
  export function bomLine(
    row: StyleMaterial,
    quantity: string,
    styleCode: string | undefined,
    productionNo: string | undefined,
    includeLoss: boolean,
    materialView: Access,
    view: Access,
    write: Access
  ): Line {
    const snapshot = row.snapshot;
    const qty = new Quantity(quantity);
    if (!qty.isFinite() || qty.lte(0) || qty.gte('1e12') || qty.decimalPlaces() > 8) throw new Error('采购量超出范围');
    if (!snapshot || !row.materialId || !['itemId', 'quantity'].every((k) => view(k) && write(k))) throw new Error('缺少新增物料或数量权限');
    const line: Line = { itemId: row.materialId, quantity: qty.toFixed() };
    if (materialView('code') && view('itemCode')) line.itemCode = snapshot.code;
    if (materialView('name') && view('itemName')) line.itemName = snapshot.name;
    function put(key: keyof Line, value: string | undefined, source?: string) {
      if (value != null && value !== '' && view(key) && write(key) && (!source || materialView(source))) Reflect.set(line, key, value);
    }
    put('styleCode', styleCode);
    put('productionNo', productionNo);
    put('spec', row.specName, 'specifications');
    put('part', row.usageName);
    put('note', row.remark);
    put('unitName', snapshot.purchaseUnit, 'purchaseUnitId');
    put('price', snapshot.purchasePrice, 'purchasePrice');
    put('weight', snapshot.gramWeight, 'gramWeight');
    put('width', snapshot.fabricWidth, 'fabricWidth');
    if (includeLoss) put('lossRate', row.lossRate);
    const color = row.colorNumber?.match(/^(.*?)\s*[(（]([^()（）]+)[)）]$/);
    put('color', color?.[1] || row.colorNumber, 'colors');
    put('colorCode', color?.[2] || row.colorNumber, 'colors');
    return line;
  }
</script>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import ArchiveSelect from '/@/components/business/order/components/archive-select.vue';
  import { ref, computed, onBeforeUnmount, watch } from 'vue';
  import { useDetailPage } from '/@/components/business/design/detail-page';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { materialItemApi, materialAccessoryApi } from '/@/api/business/material/item/item-api';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { orderApi, type Kind, type Order } from '/@/api/business/order/order-api';
  import { queryPlan } from '/@/api/business/order/material-plan/material-plan-api';
  import { readableDemand } from '/@/api/business/order/material-plan/plan-source';
  import { cuttingApi } from '/@/api/business/cutting/plan/plan-api';
  import type { Excess } from '/@/api/business/cutting/plan/plan-model';
  import ItemPicker from '../item-picker.vue';
  import { useLineItems } from '../reference-columns';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  const props = defineProps<{ kind: Kind; remaining: number; orderOnly?: boolean; styleOnly?: boolean; supplement?: boolean }>();
  const emit = defineEmits<{ append: [Line[]] }>();
  const user = useUserStore(),
    dict = useDictStore(),
    production = orderApi('productionOrder');
  const accessory = computed(() => props.kind === 'accessoryPurchase' || props.kind === 'accessoryRequisition');
  const materialName = computed(() => (accessory.value ? '辅料' : '面料'));
  const review = ref<Line>();
  const title = computed(() => (review.value ? '核对生产需求 · ' : '导入款 BOM · ') + materialName.value);
  const visible = ref(false),
    working = ref(false),
    searching = ref(false),
    mode = ref<'style' | 'order'>('style');
  const notice = ref(''),
    pieces = ref<number | null>(1),
    includeLoss = ref(true);
  const styleReference = ref<string>();
  const style = ref<Item>(),
    order = ref<Order>(),
    orders = ref<{ value: string; label: string }[]>([]);
  const styleLabel = computed(() => [style.value?.code, style.value?.name].filter(Boolean).join(' · '));
  const materialView = (key: string) => user.canViewField(accessory.value ? 'materialAccessory' : 'materialItem', key);
  const view = (key: string) => user.canViewField(props.kind + 'Line', key);
  const write = (key: string) => view(key) && user.canEditField(props.kind + 'LineCreate', key);
  const productView = (key: string) => user.canViewField('productItem', key);
  const orderLineView = (key: string) => user.canViewField('productionOrderLine', key);
  const allowed = computed(
    () =>
      props.kind !== 'productionOrder' &&
      canQueryItem(user) &&
      ['code', 'name', 'materials', 'colors', 'sizes'].every(productView) &&
      user.hasPermission(accessory.value ? 'material:accessory:query' : 'material:item:query') &&
      ['code', 'name', 'purchaseUnitId', 'processUnitId'].every(materialView) &&
      ['itemId', 'quantity'].every(write) &&
      (view('itemCode') || view('itemName'))
  );
  const canOrder = computed(
    () =>
      !props.styleOnly &&
      (props.supplement ||
        (user.hasPermission('order:materialplan:query') &&
          user.hasPermission('order:materialplan:transfer') &&
          user.canViewField('materialPlan', 'orderNo') &&
          user.canViewField('materialPlan', 'lines') &&
          ['remainingQty', 'plannedQty', 'itemId'].every((k) => user.canViewField('materialPlanLine', k)))) &&
      user.hasPermission('order:productionorder:query') &&
      ['orderNo', 'lines', 'status'].every((k) => user.canViewField('productionOrder', k)) &&
      ['itemId', 'quantity', 'color', 'sizeName', 'po'].every(orderLineView) &&
      ['productionNo', 'po', 'unitName'].every(write) &&
      user.canViewField('productionOrder', 'productionBom') &&
      orderLineView('itemCode')
  );
  const styleOptions = computed(() => {
    const options = new Map<string, string>();
    if (canOrder.value)
      for (const l of order.value?.lines || []) {
        const label = [orderLineView('itemCode') && l.itemCode, orderLineView('itemName') && l.itemName].filter(Boolean).join(' · ');
        if (l.itemId && label) options.set(l.itemId, label);
      }
    return Array.from(options, ([value, label]) => ({ value, label }));
  });
  const selectedPo = ref<string[]>([]);
  const byExcess = ref(false);
  const excess = ref<Excess>();
  const options = ref<Excess[]>([]);
  const loadingExcess = ref(false);
  const canExcess = computed(() =>
    mode.value === 'order' && props.supplement && !review.value && canOrder.value && write('cuttingPlanId') && write('unitName') &&
    user.hasPermission('cutting:plan:query') && user.hasPermission('mps:order:query') &&
    ['number', 'mpsLineId', 'actualQty', 'excessQty', 'status'].every((key) => user.canViewField('cuttingPlan', key)) &&
    ['productionId', 'productionLineId'].every((key) => user.canViewField('mpsOrder', key))
  );
  const excessOptions = computed(() => options.value.map((plan) => ({ value: plan.id, label: plan.number + ' · ' + displayDecimal(plan.quantity) })));
  function switchExcess() {
    const enabled = byExcess.value;
    clear();
    byExcess.value = enabled;
    if (enabled) void searchExcess('');
  }
  async function searchExcess(keyword: string) {
    if (!canExcess.value || !byExcess.value || !visible.value || !isCurrentSession(session)) return;
    const seq = ++querySeq;
    loadingExcess.value = true;
    try {
      const { data } = await cuttingApi.excesses(keyword.trim());
      if (seq !== querySeq || !canExcess.value || !isCurrentSession(session)) return;
      const selected = excess.value;
      options.value = selected && !data.some((plan) => plan.id === selected.id) ? [selected, ...data] : data;
    } finally {
      if (seq === querySeq) loadingExcess.value = false;
    }
  }
  async function pickExcess(id: string) {
    const selected = options.value.find((plan) => plan.id === id);
    if (!canExcess.value || !byExcess.value || !selected || !isCurrentSession(session)) return;
    excess.value = selected;
    await pickOrder(selected.productionId);
  }
  const scheduled = ref(false);
  const canSchedule = computed(() =>
    mode.value === 'order' && !byExcess.value && props.kind.endsWith('Requisition') && !review.value && canOrder.value &&
    orderLineView('scheduledQty') && user.hasPermission('supply:schedule:query') &&
    ['quantity', 'status', 'productionId'].every((key) => user.canViewField('supplySchedule', key))
  );
  const useSchedule = computed(() => canSchedule.value && scheduled.value);
  const poOptions = computed(() =>
    Array.from(new Set((order.value?.lines || []).filter((l) => l.itemId === style.value?.id).map((l) => l.po || '')), (value) => ({
      value,
      label: value || '未填 PO',
    }))
  );
  const usingSnapshot = computed(() => !!order.value?.productionBom?.some((r) => r.itemId === style.value?.id));
  function productionLines() {
    return canOrder.value && style.value?.id
      ? selectDemand(order.value?.lines || [], style.value.id, selectedPo.value)
        .filter((line) => !byExcess.value || line.id === excess.value?.productionLineId).map((l) => ({
          ...l,
          colorCode: orderLineView('colorCode') ? l.colorCode : undefined,
        }))
      : [];
  }
  const orderPieces = computed(() => {
    try {
      const lines = productionLines();
      return style.value && matchingPieces(style.value, {}, useSchedule.value
        ? scheduledLines(lines).map((line) => ({ ...line, quantity: line.scheduledQty }))
        : lines);
    } catch {
      return undefined;
    }
  });
  type TrialRow = {
    key: string;
    originalIndex: number;
    code?: string;
    name?: string;
    scope?: string;
    part?: string;
    spec?: string;
    color?: string;
    pieces?: string;
    usage?: string;
    loss?: string;
    line: Line;
    unit?: string;
    error?: string;
    price?: string;
  };
  const rows = ref<TrialRow[]>([]),
    selection = ref<string[]>([]);
  const { detailTable, matched, syncRows } = useDetailPage(rows, selection, (row) => row.key);
  const rowAnchors = useReferenceAnchors();
  const itemFields = useLineItems<TrialRow>(props.kind, () => rows.value, row => row.line.itemId,
    () => visible.value && allowed.value && !!styleReference.value && styleReference.value === style.value?.id &&
      (mode.value === 'style' || canOrder.value) && !working.value && rowAnchors.visible('material'));
  const selectable = computed(() => new Set(matched.value.filter((row) => !row.error).map((row) => row.key)));
  const chosen = computed(() => {
    const keys = new Set(selection.value);
    return rows.value.filter((row) => keys.has(row.key) && selectable.value.has(row.key));
  });
  const canAppend = computed(
    () =>
      allowed.value &&
      (mode.value === 'style' || canOrder.value) &&
      !working.value &&
      chosen.value.length > 0 &&
      (review.value ? chosen.value.length === 1 : chosen.value.length <= props.remaining)
  );
  const totals = computed(() => {
    const sums = new Map<string, Decimal>();
    for (const row of chosen.value) {
      const unit = row.unit || '';
      sums.set(unit, (sums.get(unit) || new Quantity(0)).plus(row.line.quantity!));
    }
    return [...sums.entries()].map(([unit, sum]) => sum.toFixed() + ' ' + unit).join(' · ');
  });
  const rowSelection = computed(() => ({
    selectedRowKeys: selection.value,
    getCheckboxProps: (r: TrialRow) => ({ disabled: !!r.error || working.value }),
    onChange(keys: string[]) {
      if (valid(generation) && !working.value) selection.value = keys.filter((key) => selectable.value.has(key));
    },
  }));
  // 查找保留界面上的单位，排序只比较前面的精确数值。
  function compareUsage(left: unknown, right: unknown) {
    return compareNumber(String(left).split(' ', 1)[0], String(right).split(' ', 1)[0]);
  }
  const columns = computed(() =>
    [
      ['物料编码 · 名称', 'material', 185],
      ['适用款色 / 款码', 'scope', 148],
      ['使用部位', 'part', 108],
      ...(materialView('specifications') ? [['规格', 'spec', 105]] : []),
      ...(materialView('colors') ? [['色号', 'color', 130]] : []),
      ['适用件数', 'pieces', 98],
      ['单件用量', 'usage', 120],
      ...(includeLoss.value ? [['损耗率（%）', 'loss', 106]] : []),
      ...(write('price') && materialView('purchasePrice') ? [['采购单价', 'price', 115]] : []),
      [props.kind.endsWith('Requisition') ? '申购量' : '采购量', 'quantity', 174],
    ].map(([title, key, width]) => ({
      title, key, width, configurable: key !== 'material',
      headerValue: (row: TrialRow) => {
        if (key === 'material') return [row.code, row.name].filter(Boolean).join(' ');
        if (key === 'quantity') return row.error || [displayDecimal(row.line.quantity), row.unit].filter(Boolean).join(' ');
        return Reflect.get(row, key) || '—';
      },
      headerCompare: key === 'usage' || key === 'quantity' ? compareUsage : ['pieces', 'price', 'loss'].includes(String(key)) ? compareNumber : undefined,
    }))
  );
  let generation = 0,
    querySeq = 0,
    page = 0,
    keyword = '',
    done = false,
    timer: ReturnType<typeof setTimeout> | undefined;
  let session = captureSession();
  const valid = (id: number) =>
    id === generation && visible.value && allowed.value && isCurrentSession(session) && (mode.value === 'style' || canOrder.value);
  const trialBalances = new Map<string, string>();
  function resetTrial() {
    generation++;
    trialBalances.clear();
    rows.value = [];
    selection.value = [];
    notice.value = style.value ? '件数或损耗设置已变化，请重新试算' : '';
    working.value = false;
  }
  function clear() {
    detailTable.value?.reset();
    byExcess.value = loadingExcess.value = false;
    excess.value = undefined;
    options.value = [];
    scheduled.value = false;
    querySeq++;
    clearTimeout(timer);
    orders.value = [];
    order.value = undefined;
    style.value = undefined;
    searching.value = false;
    resetTrial();
  }
  function close() {
    visible.value = false;
    clear();
  }
  onBeforeUnmount(close);
  watch(() => [user.loginStamp, user.permissionVersion, user.fieldPermissionMap, user.permissionsReady], close, { flush: 'sync' });
  function open(previous?: Line) {
    if (!allowed.value) return message.warning('请核对款号、用料、款色款码、面辅料单位及采购明细新增权限');
    if (!previous && props.remaining < 1) return message.warning('单据明细已满');
    if ((previous || props.orderOnly) && !canOrder.value) return message.warning('缺少生产来源权限');
    session = captureSession();
    review.value = previous;
    mode.value = props.orderOnly ? 'order' : 'style';
    pieces.value = 1;
    includeLoss.value = true;
    clear();
    visible.value = true;
    if (previous?.sourceOrderId && canOrder.value) {
      mode.value = 'order';
      orders.value = [{ value: previous.sourceOrderId, label: previous.productionNo || '来源生产单' }];
      void pickOrder(previous.sourceOrderId, previous);
    }
  }
  defineExpose({ open });
  function search(term: string) {
    clearTimeout(timer);
    querySeq++;
    page = 0;
    done = false;
    keyword = term.trim();
    orders.value = order.value?.id && order.value.orderNo ? [{ value: order.value.id, label: order.value.orderNo }] : [];
    searching.value = true;
    timer = setTimeout(fetchOrders, 180);
  }
  async function fetchOrders() {
    if (!visible.value || !canOrder.value || mode.value !== 'order' || !isCurrentSession(session)) return;
    const seq = ++querySeq;
    searching.value = true;
    try {
      const { data } = await production.page({ pageNum: page + 1, pageSize: PAGE_SIZE, keyword });
      if (seq !== querySeq || !canOrder.value || !isCurrentSession(session)) return;
      page++;
      for (const row of data.list || [])
        if (row.id && row.orderNo && !orders.value.some((o) => o.value === row.id)) orders.value.push({ value: row.id, label: row.orderNo });
      done = page * PAGE_SIZE >= Number(data.total) || !data.list?.length;
      if (!done && orders.value.length < 9) void fetchOrders();
    } finally {
      if (seq === querySeq) searching.value = false;
    }
  }
  function more(e: Event) {
    const el = e.target as HTMLElement;
    if (!searching.value && !done && el.scrollHeight - el.scrollTop - el.clientHeight < 40) void fetchOrders();
  }
  async function pickOrder(id: string, previous?: Line) {
    if (!canOrder.value || mode.value !== 'order') return;
    style.value = undefined;
    order.value = undefined;
    selectedPo.value = [];
    resetTrial();
    const seq = generation;
    working.value = true;
    try {
      const { data } = await production.detail(id);
      if (!valid(seq) || !data.orderNo || data.id !== id) return;
      if (!['APPROVED', 'FINANCED'].includes(data.status || '')) {
        notice.value = '请选已审核、未结案的生产订单';
        return;
      }
      order.value = data;
      const option = orders.value.find((row) => row.value === id);
      if (option) option.label = data.orderNo;
      else orders.value.unshift({ value: id, label: data.orderNo });
      if (byExcess.value) {
        const source = data.lines?.find((line) => line.id === excess.value?.productionLineId);
        if (!canExcess.value || !source?.itemId || excess.value?.productionId !== id) {
          notice.value = '原生产配码或权限已变化，请重新选择裁剪计划';
          return;
        }
        await pickStyle(source.itemId);
        return;
      }
      const prior = previous && previousDemand(previous, data.lines || []);
      if (!styleOptions.value.length) notice.value = '生产订单没有可读取的款号明细';
      else if (styleOptions.value.length === 1 || prior?.itemId) {
        const current = prior?.itemId;
        // 旧单可能按款号文字预选。只保留原试算，不将文字匹配当作来源档案关联。
        await pickStyle(current || styleOptions.value[0].value, !previous || !!previous.sourceLineIds?.length);
        if (previous && order.value?.id === id && visible.value) {
          const po = prior?.values || [];
          selectedPo.value = poOptions.value.filter((o) => po.includes(o.value)).map((o) => o.value);
          await trial();
          if (!selectedPo.value.length) notice.value = '原 PO 已变化，请重新选择并核对用量';
          else if (rows.value.length && previous.sourceOrderVersion !== data.version) notice.value = '来源单据版本已有变化，请核对最新试算数量';
        }
      } else notice.value = '此单包含多个款号，请选择要导入的款号';
    } finally {
      if (seq === generation) working.value = false;
    }
  }
  async function pickStyle(id: string, linked = true) {
    styleReference.value = undefined;
    style.value = undefined;
    resetTrial();
    const seq = generation;
    if (!valid(seq) || (mode.value === 'order' && !styleOptions.value.some((s) => s.value === id))) return;
    working.value = true;
    try {
      const { data } = await itemApi.detail(id);
      if (!valid(seq) || data.id !== id || !canReadItem(user, data)) return;
      if (data.disabledFlag || !data.code || !data.name) {
        notice.value = '款号不可用，请重新选择';
        return;
      }
      style.value = data;
      if (linked) styleReference.value = id;
      selectedPo.value = byExcess.value
        ? [order.value?.lines?.find((line) => line.id === excess.value?.productionLineId)?.po || '']
        : poOptions.value.map((o) => o.value);
      await trial();
    } finally {
      if (seq === generation) working.value = false;
    }
  }

  function unitName(id?: string | null) {
    const options = dict.getDictData(MATERIAL_UNIT) as { id: string; dataLabel: string; disabledFlag?: boolean; dictDisabledFlag?: boolean }[];
    return options.find((o) => o.id === id && !o.disabledFlag && !o.dictDisabledFlag)?.dataLabel;
  }
  async function trial() {
    const item = style.value;
    if (!item || !allowed.value) return;
    resetTrial();
    notice.value = '';
    const seq = generation;
    if (!valid(seq)) return;
    type Demand = StyleMaterial & { po?: string; frozen?: boolean; sourceBomId?: string };
    const saved = order.value?.productionBom || [];
    if (mode.value === 'order') {
      if (!selectedPo.value.length) {
        notice.value = '请先选择来源 PO';
        return;
      }
      if (
        !Array.isArray(order.value?.productionBom) ||
        saved.some((r) => !r.itemId) ||
        (usingSnapshot.value &&
          (!['materialId', 'itemId', 'accessoryFlag', 'quantity', 'po', 'styleSize', 'styleColor', 'unitName', 'lossRate'].every((k) =>
            user.canViewField('productionOrderBom', k)
          ) ||
            saved.some((r) => r.itemId === item.id && !r.materialId)))
      ) {
        notice.value = '订单 BOM 或来源资料不可完整读取，已停止试算';
        return;
      }
    }
    if (mode.value === 'order' && !usingSnapshot.value) {
      notice.value = '该款未保存订单 BOM，请先维护生产订单';
      return;
    }
    const fromOrder: Demand[] = saved
      .filter((r) => r.itemId === item.id && r.accessoryFlag === accessory.value && (!r.po || selectedPo.value.includes(String(r.po))))
      .map((r) => ({
        materialId: r.materialId!,
        sourceBomId: r.id,
        sourceVersion: r.sourceVersion || 0,
        quantity: r.quantity as string,
        styleSize: r.styleSize as string,
        styleColor: r.styleColor as string,
        usageName: r.usageName as string,
        po: r.po as string,
        lossRate: r.lossRate as string,
        specName: r.specName as string,
        colorNumber: r.colorNumber as string,
        remark: r.remark as string,
        frozen: true,
        snapshot: { accessory: r.accessoryFlag, processUnit: r.unitName as string, purchasePrice: r.price as string },
      }));
    const candidates: Demand[] =
      mode.value === 'order' && usingSnapshot.value
        ? fromOrder
        : (item.materials || []).filter((m) => m.materialId && m.snapshot?.accessory === accessory.value);
    const previous = review.value;
    const list = previous
      ? candidates.filter((r) => r.materialId === previous.itemId && (!previous.sourceBomId || previous.sourceBomId === r.sourceBomId))
      : candidates;
    if (previous && !list.length) notice.value = '原用料不在当前选择中，请核对款号和 PO。用料已删除时请另加明细。';
    const api = accessory.value ? materialAccessoryApi : materialItemApi;
    const pending = new Map<string, ReturnType<typeof api.queryDetail>>();
    const output: TrialRow[] = [];
    const lines = productionLines();
    let current = 0,
      unavailable = false;
    working.value = true;
    const free = trialBalances;
    const planned = new Map<string, string>();
    const checkLimit = mode.value === 'order' && !props.supplement && !previous;
    async function worker() {
      while (valid(seq) && current < list.length) {
        const originalIndex = current++;
        const m = list[originalIndex],
          snapshot = m.snapshot!;
        if (!pending.has(m.materialId)) pending.set(m.materialId, api.queryDetail(m.materialId));
        const source = await pending.get(m.materialId)!.then(
          (r) => r.data,
          () => undefined
        );
        if (!valid(seq)) return;
        if (!source || source.id !== m.materialId || source.disabledFlag || !source.code || !source.name) {
          unavailable = true;
          continue;
        }
        if (m.frozen) {
          snapshot.purchaseUnit = snapshot.processUnit;
          snapshot.code = source.code;
          snapshot.name = source.name;
        }
        const row: TrialRow = {
          // 同料不同部位和色码可重复，按来源明细区分。无标识的试算行只在本轮有效。
          key: m.sourceBomId ?? m.id ?? 'trial-' + seq + '-' + originalIndex,
          originalIndex,
          code: view('itemCode') ? source.code : undefined,
          name: view('itemName') ? source.name : undefined,
          line: {},
          scope: [m.po, m.styleColor || '全部', m.styleSize || '全部'].filter(Boolean).join(' / '),
          spec: materialView('specifications') ? m.specName : undefined,
          color: materialView('colors') ? m.colorNumber : undefined,
          part: m.usageName,
          usage: displayDecimal(m.quantity) + ' ' + (snapshot.processUnit || ''),
          unit: snapshot.purchaseUnit,
          loss: displayDecimal(m.lossRate || '0'),
        };
        output.push(row);
        try {
          const eligible = mode.value === 'order' ? lines.filter((l) => (!m.po || l.po === m.po) && matchingPieces(item!, m, [l]) !== '0') : [];
          const matches = useSchedule.value ? scheduledLines(eligible) : eligible;
          const originalPieces = mode.value === 'order' ? matchingPieces(item!, m, matches) : String(pieces.value || 0);
          row.pieces = useSchedule.value
            ? matchingPieces(item!, m, matches.map((line) => ({ ...line, quantity: line.scheduledQty })))
            : originalPieces;
          if (byExcess.value) {
            if (!canExcess.value || !excess.value || matches.length !== 1 || matches[0].id !== excess.value.productionLineId)
              throw new Error('本项用料不适用于该超裁配码');
            row.pieces = excess.value.quantity;
          }
          let quantity = trialUsage(m, row.pieces, includeLoss.value);
          if (checkLimit) {
            const remaining = matches.reduce((total, line) => {
              const value = free.get(m.sourceBomId + '/' + line.id);
              if (value == null) throw new Error('无法核对需求，请刷新物料计划');
              if (useSchedule.value) {
                const usage = trialUsage(m, line.scheduledQty!, includeLoss.value);
                return total.plus(availableScheduleUsage(planned.get(m.sourceBomId + '/' + line.id), value, usage));
              }
              return total.plus(value);
            }, new Quantity(0));
            if (remaining.lte(0)) throw new Error('所选需求已全部覆盖');
            if (includeLoss.value || remaining.lt(quantity)) quantity = remaining.toFixed();
          }
          const from = source.processUnitId,
            to = source.purchaseUnitId;
          if (m.frozen && !snapshot.processUnit) {
            row.error = '订单 BOM 缺少用量单位';
            continue;
          }
          if (
            !m.frozen &&
            (!from ||
              !to ||
              !snapshot.processUnit ||
              !snapshot.purchaseUnit ||
              snapshot.processUnit !== unitName(from) ||
              snapshot.purchaseUnit !== unitName(to))
          ) {
            row.error = '用料与当前单位不一致，请核对档案';
            continue;
          }
          if (!m.frozen && from && to && from !== to) {
            try {
              const converted = await api.calculate({ id: source.id, version: source.version, fromUnitId: from, toUnitId: to, quantity });
              if (!valid(seq)) return;
              quantity = converted.data;
            } catch {
              row.error = '请核对单位换算及权限';
              continue;
            }
          }
          row.line = bomLine(
            m,
            quantity,
            item!.code,
            mode.value === 'order' ? order.value?.orderNo : undefined,
            includeLoss.value,
            materialView,
            view,
            write
          );
          const put = (k: keyof Line, v?: string) => {
            if (write(k) && v != null && v !== '') Reflect.set(row.line, k, v);
          };
          put('orderQty', originalPieces);
          put('usageUnit', snapshot.processUnit);
          put('singleQty', m.quantity);
          if (mode.value === 'order' && order.value) {
            row.line.sourceOrderId = order.value.id;
            if (byExcess.value && excess.value) {
              row.line.cuttingPlanId = excess.value.id;
              row.line.cuttingPlanVersion = excess.value.version;
              row.line.cuttingPlanNo = excess.value.number;
            }
            row.line.sourceBomId = m.sourceBomId;
            row.line.sourceOrderVersion = order.value.version;
            row.line.sourceLineIds = matches.map((l) => l.id!).filter(Boolean);
            if (row.line.sourceLineIds.length !== matches.length) throw new Error('缺少来源明细，请重新选单');
            const joined = (k: keyof Line) => [...new Set(matches.map((l) => l[k]).filter(Boolean))].join(',');
            const values = { po: joined('po'), orderColor: joined('color'), orderColorCode: joined('colorCode'), orderSize: joined('sizeName') };
            if (values.po.length > 500 || values.orderColor.length > 180 || values.orderColorCode.length > 100 || values.orderSize.length > 100)
              throw new Error('来源过多，请分批选择');
            for (const [k, v] of Object.entries(values)) put(k as keyof Line, v);
            if (user.canViewField('productionOrder', 'season')) put('lineSeason', order.value.season);
            if (user.canViewField('productionOrder', 'wave')) put('lineWave', order.value.wave);
          }
          row.price = displayDecimal(row.line.price);
        } catch (err) {
          row.error = (err as Error).message;
        }
      }
    }
    try {
      if (checkLimit) {
        const result = await queryPlan({ pageNum: 1, pageSize: PAGE_SIZE, orderId: order.value?.id }).catch(() => undefined);
        if (!valid(seq)) return;
        const plan = result?.data.list?.[0];
        if (!plan || result?.data.list?.length !== 1 || plan.id !== order.value?.id || plan.version !== order.value?.version) {
          notice.value = '订单已变化或无法读取计划，请重新选单';
          return;
        }
        try {
          for (const line of readableDemand(plan, user)) {
            if (line.plannedQty != null) planned.set(line.sourceBomId + '/' + line.sourceLineIds[0], line.plannedQty);
            if (line.remainingQty != null) free.set(line.sourceBomId + '/' + line.sourceLineIds[0], line.remainingQty);
          }
        } catch (error) {
          notice.value = error instanceof Error ? error.message : '请先核对需求审批和计划状态';
          return;
        }
      }
      await Promise.all(Array.from({ length: Math.min(4, list.length) }, worker));
      if (!valid(seq)) return;
      rows.value = output.sort((a, b) => a.originalIndex - b.originalIndex);
      if (previous && rows.value.length === 1 && !rows.value[0].error) selection.value = [rows.value[0].key];
      if (unavailable) notice.value = '已跳过停用、不可见或无法读取的物料';
      else if (rows.value.some((r) => r.error)) notice.value = '部分行无法试算，请查看采购量栏说明';
    } finally {
      if (seq === generation) working.value = false;
    }
  }
  async function append() {
    if (!canAppend.value || !valid(generation) || !style.value) return;
    const seq = generation;
    const item = style.value;
    const before = chosen.value.map(row => row.key);
    working.value = true;
    let matched = false;
    try {
      // 直接款 BOM 不占订单额度，仍须复核原款的阶段、版本和启用状态。
      const { data } = await itemApi.detail(item.id);
      if (!valid(seq)) return;
      matched = data?.id === item.id && canReadItem(user, data) && !data.disabledFlag &&
        Number.isSafeInteger(item.version) && data.version === item.version;
      // 同一版本的生产单也可能已被其他采购、申购或抵扣占用。按所选配码逐条复核。
      if (matched && mode.value === 'order' && !props.supplement && !review.value) {
        const source = order.value;
        if (!source?.id) matched = false;
        else {
          const response = await queryPlan({ pageNum: 1, pageSize: PAGE_SIZE, orderId: source.id });
          if (!valid(seq)) return;
          const latest = response.data?.list?.[0];
          if (!latest || response.data.list.length !== 1 || latest.id !== source.id || latest.version !== source.version) matched = false;
          else {
            const current = new Map(readableDemand(latest, user).map(row => [row.sourceBomId + '/' + row.sourceLineIds[0], row]));
            matched = chosen.value.every(({ line }) => !!line.sourceLineIds?.length && line.sourceLineIds.every(id => {
              const key = line.sourceBomId + '/' + id;
              const now = current.get(key);
              return !!now && now.itemId === line.itemId && now.remainingQty != null && now.remainingQty === trialBalances.get(key);
            }));
          }
        }
      }
    } catch {
      matched = false;
    } finally {
      if (seq === generation) working.value = false;
    }
    if (!valid(seq) || !canAppend.value) return;
    if (!matched || before.length !== chosen.value.length || chosen.value.some((row, i) => row.key !== before[i])) {
      resetTrial();
      notice.value = '款号、可用需求或权限已变化，或未能完成复核。请重新选择来源';
      return;
    }
    if (byExcess.value && (!canExcess.value || !excess.value)) return message.warning('超裁来源权限已变化，请重新选单');
    const result = chosen.value.map(({ line }) => {
      const copy: Line = {};
      for (const [k, v] of Object.entries(line)) {
        const materialField = (
          {
            price: 'purchasePrice',
            weight: 'gramWeight',
            width: 'fabricWidth',
            unitName: 'purchaseUnitId',
            spec: 'specifications',
            color: 'colors',
            colorCode: 'colors',
          } as Record<string, string>
        )[k];
        if (materialField && !materialView(materialField)) continue;
        if (['cuttingPlanId', 'cuttingPlanVersion', 'cuttingPlanNo'].includes(k)) {
          if (canExcess.value) Reflect.set(copy, k, v);
          continue;
        }
        if (['sourceOrderId', 'sourceOrderVersion', 'sourceLineIds', 'sourceBomId'].includes(k)) {
          if (write('productionNo')) Reflect.set(copy, k, v);
          continue;
        }
        if (k === 'itemCode' || k === 'itemName' ? view(k) : write(k)) Reflect.set(copy, k, v);
      }
      return copy;
    });
    if (result.some((l) => !l.itemId || !l.quantity)) return message.warning('明细权限已变化，请重新试算');
    emit('append', result);
    close();
  }
</script>
<style scoped lang="less">
  .bom {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
  }
  .filters,
  .summary,
  .note {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 16px;
    align-items: center;
  }
  .filters {
    align-items: flex-end;
    padding-top: 8px;
  }
  .filters > div {
    display: grid;
    gap: 6px;
    min-width: 0;
  }
  .filters > div strong {
    line-height: 32px;
  }
  .filters .lookup {
    flex: 1 1 220px;
  }
  .filters :deep(.ant-select) {
    min-width: 0;
    width: 100%;
  }
  .filters :deep(.ant-checkbox-wrapper) {
    min-height: 32px;
    align-items: center;
  }
  .material {
    display: grid;
    gap: 2px;
    overflow-wrap: anywhere;
  }
  .material span,
  .note,
  .summary span {
    font-size: 13px;
    color: var(--di-secondary);
  }
  .note {
    row-gap: 4px;
  }
  .quantity {
    font-variant-numeric: tabular-nums;
    color: var(--di-link);
  }
  .summary {
    justify-content: space-between;
  }
  .warn,
  .summary .warn {
    color: var(--ant-color-error, #cc4455);
  }
</style>
