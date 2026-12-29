<template>
  <section class="sheet" :data-change-field="group">
    <header>
      <RowSettings :group="group" />
      <strong>{{ def.title }} · {{ rows.length }} 行</strong>
      <a-space wrap v-if="editable">
        <a-select
          v-if="group !== 'milestones' && canItem"
          v-model:value="styleId"
          style="width: min(240px, 68vw)"
          :options="styles"
          placeholder="选择单内款号"
        />
        <a-button v-if="canBringSizes" :loading="loading" :disabled="!styleId || busy" data-design-trigger="saved"
          :data-design-button="def.title + '·按款号生成尺码组'" @click="bringSizes">按款号生成尺码组</a-button>
        <template v-if="canVersion">
          <a-select v-model:value="versionId" placeholder="审核版本 / 替代方案" allow-clear show-search
            option-filter-prop="label" style="width:min(260px,68vw)" :options="versions" :disabled="!styleId || busy"
            @dropdown-visible-change="loadVersions" />
          <a-button :loading="loading" :disabled="!styleId || !versionId || busy" data-design-trigger="saved" :data-design-button="def.title + '·按版本带入'" @click="pullVersion">按版本带入</a-button>
        </template>
        <a-button v-if="canPull" :disabled="!styleId || busy || !!sizeWarning" :loading="loading" data-design-trigger="saved" :data-design-button="def.title + '·从款号带入'" @click="pull">从款号带入</a-button>
        <a-space-compact v-if="canPullChild && styleId">
          <a-select v-model:value="sourceChild" allow-clear show-search option-filter-prop="label"
            placeholder="选择领料子款" style="width:min(180px,45vw)" :disabled="busy || loading"
            :loading="loadingChildren.has(styleId)" :options="children.get(styleId) || []"
            :not-found-content="loadingChildren.has(styleId) ? '正在读取套装组成' : '当前款号没有可选子款'"
            @dropdown-visible-change="openChildSources" />
          <a-button :disabled="!sourceChild || busy" :loading="loading" data-design-trigger="saved"
            :data-design-button="def.title + '·从款号带入'" @click="pullChild">带入子款用料</a-button>
        </a-space-compact>
        <a-space-compact v-if="canSameStyle">
          <a-input v-model:value.trim="sourceNo" placeholder="同款已审生产单号" :maxlength="100" style="width: 175px" :disabled="busy || loading" />
          <a-button :disabled="!styleId || !sourceNo || busy || !!sizeWarning" :loading="loading" data-design-trigger="saved"
            :data-design-button="def.title + '·从同款单带入'" @click="pullSameStyle">从同款单带入</a-button>
        </a-space-compact>
        <a-button v-if="group === 'milestones' && canAdd" :disabled="busy || !order.deliveryDate" data-design-trigger="saved" :data-design-button="def.title + '·按交期排节点'" @click="schedule">按交期排节点</a-button>
        <a-button type="primary" v-if="canAdd" :disabled="busy || (group !== 'milestones' && !styleId)" data-design-trigger="saved" :data-design-button="def.title + '·新增行'" @click="add()">新增行</a-button>
      </a-space>
    </header>
    <a-alert v-if="group !== 'milestones' && !styles.length" show-icon message="请先在订单数据中选择款号，并确认有权查看款号。" />
    <a-alert v-if="sizeWarning && canPull" show-icon type="warning" :message="sizeWarning" />
    <span v-if="group === 'measurements' && unitVisible && order.sizeUnit" class="hint"
      >尺寸单位 · {{ order.sizeUnit }} {{ rows.length ? '（已有尺寸，单位已锁定）' : '' }}</span
    >
    <RecordTable
      :table-id="TABLE_ID_CONST.ORDER_SHEET[group]"
      :columns="columns"
      :data-source="rows"
      :row-key="keyOf"
      :pagination="false"
      size="small"
      bordered
      :scroll="{ x: 'max-content', y: 'max(260px, 55dvh)' }"
    >
      <template #bodyCell="{ column, record, index }">
        <RowCell v-if="column.dynamic" :group="group" :item="column.dynamic" :rows="[record]" :editable="editable && !frozenMaterial(record)" />
        <span v-else-if="column.dataIndex === 'idx'">{{ index + 1 }}</span>
        <a-space v-else-if="column.dataIndex === 'actions'" :size="4">
          <a-button type="link" size="small" v-if="canAdd" :disabled="busy" data-design-trigger="saved" :data-design-button="def.title + '·复制'" @click="add(record)">复制</a-button>
          <a-button type="text" danger size="small" v-if="!record.id || writable(def.guard, record)" :disabled="busy" data-design-trigger="saved" :data-design-button="def.title + '·移除'" @click="remove(record)"
            >移除</a-button
          >
        </a-space>
        <template v-else-if="column.dataIndex === 'itemId'">{{ styleText(record) }}</template>
        <template v-else-if="column.dataIndex === 'childItemId'">
          <a-select
            v-if="writable('childItemId', record) && record.itemId"
            :value="record.childItemId"
            :options="childChoices(record)"
            :loading="loadingChildren.has(record.itemId)"
            :disabled="busy"
            style="width: 100%"
            aria-label="领料子款"
            placeholder="主件"
            :not-found-content="loadingChildren.has(record.itemId) ? '读取套装组成中' : '当前款号无可选子款'"
            show-search
            option-filter-prop="label"
            allow-clear
            @dropdown-visible-change="$event && loadChildren(record)"
            @change="selectChild(record, $event)"
          />
          <span v-else>{{ childLabel(record) }}</span>
        </template>
        <template v-else-if="column.dataIndex === 'materialId'">
          <div v-if="!record.id && writable('materialId', record) && visible('accessoryFlag')" class="pick">
            <a-select
              :value="!!record.accessoryFlag ? 'accessoryPurchase' : 'fabricPurchase'"
              :disabled="busy"
              @change="typeChanged(record, $event)"
              :options="[
                { label: '面料', value: 'fabricPurchase', disabled: !canAddMaterial(false) },
                { label: '辅料', value: 'accessoryPurchase', disabled: !canAddMaterial(true) },
              ]"
            />
            <ItemPicker
              :key="record.accessoryFlag ? 'accessory' : 'fabric'"
              :kind="record.accessoryFlag ? 'accessoryPurchase' : 'fabricPurchase'"
              :show-code="visible('materialCode')"
              :show-name="visible('materialName')"
              :value="record.materialId"
              :label="materialText(record)"
              :disabled="busy || !canMaterial(record)"
              @pick="(id: string, code: string, name: string) => pick(record, id, code, name)"
            />
          </div>
          <span v-else>{{ materialText(record) || '—' }}</span>
        </template>
        <div v-else-if="column.dataIndex === 'lossRate' && canMatchLoss(record)" class="loss-trial">
          <DecimalNumber v-if="writable('lossRate', record)" v-model:value="record.lossRate" :min="0" :controls="false" :aria-label="column.title" :disabled="busy" />
          <span v-else>{{ displayDecimal(record.lossRate) }}</span>
          <a-button type="link" size="small" :disabled="busy || !record.materialId" @click="previewLoss(record)">试算</a-button>
        </div>
        <template v-else-if="column.dataIndex === 'spareFlag'">
          <a-checkbox v-if="writable('spareFlag', record)" v-model:checked="record.spareFlag" :disabled="busy" aria-label="是否备料" />
          <span v-else>{{ record.spareFlag == null ? '—' : record.spareFlag ? '是' : '否' }}</span>
        </template>
        <a-select
          v-else-if="column.dataIndex === 'mateSource' && writable('mateSource', record)"
          v-model:value="record.mateSource"
          :disabled="busy"
          :options="mateSources"
          style="width: 100%"
          allow-clear
          aria-label="物料来源"
          placeholder="选择来源"
        />
        <span v-else-if="!writable(column.dataIndex, record)">{{
          decimals.includes(column.dataIndex) ? displayDecimal(record[column.dataIndex]) : record[column.dataIndex] ?? '—'
        }}</span>
        <a-date-picker
          v-else-if="column.dataIndex.endsWith('Date')"
          v-model:value="record[column.dataIndex]"
          value-format="YYYY-MM-DD"
          :disabled="busy"
        />
        <DecimalNumber
          v-else-if="decimals.includes(column.dataIndex)"
          v-model:value="record[column.dataIndex]"
          :min="0"
          :controls="false"
          :aria-label="column.title"
          :disabled="busy"
        />
        <a-input-number
          v-else-if="['plannedQty', 'packCount', 'boxCount', 'looseQty', 'workMinutes'].includes(column.dataIndex)"
          v-model:value="record[column.dataIndex]"
          :precision="0"
          :min="0"
          :max="2147483647"
          :disabled="busy"
          :aria-label="column.title"
        />
        <PoInput v-else-if="column.dataIndex === 'po'" v-model:value="record.po" :disabled="busy" placeholder="输入或选 PO" />
        <a-auto-complete
          v-else-if="choices.includes(column.dataIndex)"
          :options="options(record, column.dataIndex)"
          v-model:value="record[column.dataIndex]"
          :disabled="busy"
          @focus="loadMaterial(record, column.dataIndex)"
        >
          <a-input allow-clear :placeholder="'选或填' + column.title" />
        </a-auto-complete>
        <a-input
          v-else
          v-model:value="record[column.dataIndex]"
          :disabled="busy"
          :aria-label="column.title"
          :maxlength="column.dataIndex === 'remark' ? 500 : 160"
        />
      </template>
    </RecordTable>
    <PricingPreview v-if="group === 'productionBom'" ref="pricingPreview" />
    <span v-if="group === 'productionBom' && visible('childItemId')" class="hint">
      拆单时，领料子款留空由主件按套数领料。指定子款后，只有该子款制单带入此行用料。
    </span>
    <span v-if="group === 'productionBom'" class="hint">款色、款码或 PO 留空时适用于全部。新增行保存时按适用件数匹配阶梯损耗，已保存行不自动重算。</span>
    <span v-if="group === 'milestones'" class="hint"
      >按字典顺序排期，出厂、交货取单头日期，其余节点按生产周期或开单日至最晚下线日均分。未填下线日时以交期为准，最迟不超过出厂日。重排保留完成日期、备注和自定义节点。</span
    >
  </section>
</template>
<script setup lang="ts">
  import { computed, ref, onBeforeUnmount, watch, reactive } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import ItemPicker from '/@/components/business/order/item-picker.vue';
  import PricingPreview from '/@/components/business/material/pricing/preview.vue';
  import { pricingAccess, lossMatch } from '/@/components/business/material/pricing/rules';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { appendPlanSizes } from './plan-quantities';
  import PoInput from '/@/components/business/order/components/po-input.vue';
  import {
    sheets,
    cloneForDisplay,
    orderStyles,
    mergeSheet,
    stagePlan,
    orderedStages,
    centimeterUnit,
    materialChoices,
    canViewBomChild,
    bomChildren,
    frozenChildren,
    childLabel,
    type Sheet,
    type SheetRow,
  } from './production-sheets';
  import { supplyApi, type SupplyOption } from '/@/api/business/supply/supply-api';
  import { fetchOrderSheets, type Order } from '/@/api/business/order/order-api';
  import { sameStyleOrder } from '/@/api/business/order/production-files';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { MATERIAL_UNIT, MATERIAL_COLOR } from '/@/constants/support/dict-const';
  import { materialItemApi, materialAccessoryApi } from '/@/api/business/material/item/item-api';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  import { detailHeader } from '/@/components/business/design/detail-page';
  const rowColumns = useRowColumns();
  const props = defineProps<{ group: Sheet; order: Order; rows: SheetRow[]; editable: boolean; busy: boolean }>();
  const emit = defineEmits<{ change: [rows: SheetRow[]]; savedAction: [key: string] }>();
  const onChange = (action: string) => emit('savedAction', '详情·' + def.value.title + '·' + action);
  const user = useUserStore(),
    dict = useDictStore(),
    styleId = ref<string>(),
    loading = ref(false);
  const def = computed(() => sheets[props.group]);
  const lineView = (key: string) => user.canViewField('productionOrder', 'lines') && user.canViewField('productionOrderLine', key);
  const styles = computed(() => orderStyles(props.order, lineView));
  const visible = (key: string) => key === 'childItemId' ? props.group === 'productionBom' && canViewBomChild(user) : user.canViewField(def.value.resource, key);
  const allow = (r: string, k: string) => user.canEditField(r, k) && visible(k);
  const frozenMaterial = (row: SheetRow) => {
    if (props.group !== 'productionBom') return false;
    const review = props.order.productionReview;
    if (row.accessoryFlag == null) return !!row.id && !!(review?.fabric || review?.accessory);
    return !!(row.accessoryFlag ? review?.accessory : review?.fabric);
  };
  const materialResource = (r: SheetRow) => (r.accessoryFlag ? 'materialAccessory' : 'materialItem');
  const canAddMaterial = (accessoryFlag: boolean) => !frozenMaterial({ accessoryFlag }) && canMaterial({ accessoryFlag });
  const writable = (key: string, row: SheetRow) => props.editable && !frozenMaterial(row) && allow(def.value.resource + (row.id ? '' : 'Create'), key);
  const canItem = computed(() => visible('itemId') && visible('itemCode'));
  const unitVisible = computed(() => user.canViewField('productionOrder', 'sizeUnit'));
  const sizeWarning = computed(() =>
    props.group !== 'measurements'
      ? ''
      : !unitVisible.value
      ? '无尺寸单位查看权限，无法从款号带入。'
      : !centimeterUnit(props.order.sizeUnit)
      ? '款号尺寸按 cm 记录，请先将单头尺寸单位设为 cm。其他单位可手填，不自动换算。'
      : ''
  );
  const required = { milestones: ['plannedDate'], measurements: ['position'], ratioPlans: ['planName', 'sizeName'], productionBom: ['materialId'] };
  const canAdd = computed(
    () =>
      props.editable &&
      writable(def.value.guard, {}) &&
      required[props.group].every((k) => writable(k, {})) &&
      (props.group === 'milestones' || (canItem.value && writable('itemId', {}))) &&
      (props.group !== 'productionBom' || canAddMaterial(false) || canAddMaterial(true))
  );
  const canBringSizes = computed(() => props.group === 'ratioPlans' && canAdd.value &&
    user.hasPermission('product:item:query') && ['disabledFlag', 'sizes'].every((k) => user.canViewField('productItem', k)) &&
    ['name', 'disabledFlag'].every((k) => user.canViewField('productItemSize', k)) &&
    ['color', 'sizeName', 'po'].every(lineView) && ['color', 'po'].every((k) => writable(k, {})));
  async function bringSizes() {
    const item = styleId.value;
    if (!item || !canBringSizes.value || props.busy || loading.value) return;
    const before = () => JSON.stringify([props.rows, props.order.lines]);
    const snapshot = before();
    const ready = () => active && isCurrentSession(session) && !props.busy && canBringSizes.value &&
      item === styleId.value && snapshot === before();
    loading.value = true;
    try {
      const { data } = await itemApi.detail(item);
      if (!ready()) return;
      if (data?.id !== item || data.disabledFlag !== false) return message.warning('款号已停用或不可用');
      const sizes = (data.sizes || []).filter((s) => s.disabledFlag === false).map((s) => s.name?.trim() || '');
      const added = appendPlanSizes(item, sizes, props.order.lines || [], props.rows);
      if (!added.length) return message.info('当前尺码组已完整');
      Modal.confirm({
        title: '补齐款号尺码组？',
        content: '按本款现有 PO 和颜色新增 ' + added.length + ' 行，每码配比初始为 1。请核对配比、包数及动态列。已有方案不变。',
        onOk() {
          if (!ready()) return message.warning('单据或权限已变化，请重试');
          emit('change', [...props.rows, ...added]);
          onChange('按款号生成尺码组');
        },
      });
    } catch (e) {
      if (ready()) message.warning((e as Error).message || '尺码组不可用');
    } finally {
      loading.value = false;
    }
  }
  const canPull = computed(
    () =>
      canAdd.value &&
      ['measurements', 'productionBom'].includes(props.group) &&
      user.hasPermission('product:item:query') &&
      user.canViewField('productItem', props.group === 'productionBom' ? 'materials' : 'measurements')
  );
  const choices = ['unitName', 'nodeName', 'styleColor', 'styleSize', 'sizeCode', 'color', 'sizeName', 'specName', 'colorNumber'];
  const decimals = ['quantity', 'price', 'ratio', 'lossRate', 'tolerance', 'value'];
  const mateSources = ['采购', '加工', '客供', '厂供', '库存', '代购', '包料'].map((value) => ({ value, label: value }));
  const widths: Record<string, number> = { itemId: 170, materialId: 320, plannedDate: 162, actualDate: 162, remark: 215, po: 150, method: 170, lossRate: 172 };
  const columns = computed(() => [
    { title: '行', dataIndex: 'idx', width: 44, headerQuery: false },
    ...Object.entries(def.value.fields)
      .filter(([k]) => visible(k))
      .map(([dataIndex, title]) => ({
        title,
        dataIndex,
        width: dataIndex === 'childItemId' ? 205 : widths[dataIndex] || 128,
        ...detailHeader(decimals.includes(dataIndex) || ['plannedQty', 'packCount', 'boxCount', 'looseQty', 'workMinutes'].includes(dataIndex), (row: SheetRow) => {
          if (dataIndex === 'itemId') return styleText(row);
          if (dataIndex === 'childItemId') return childLabel(row);
          if (dataIndex === 'materialId') return materialText(row);
          if (dataIndex === 'spareFlag') return row.spareFlag == null ? '' : row.spareFlag ? '是' : '否';
          return row[dataIndex];
        }),
      })),
    ...rowColumns.columns(props.group),
    ...(props.editable ? [{ title: '操作', dataIndex: 'actions', width: 130, headerQuery: false }] : []),
  ]);
  watch(
    styles,
    (ls) => {
      if (!ls.some((x) => x.value === styleId.value)) styleId.value = ls[0]?.value;
    },
    { immediate: true }
  );
  const keys = new WeakMap<SheetRow, number>();
  let serial = 0;
  function keyOf(r: SheetRow) {
    if (!keys.has(r)) keys.set(r, ++serial);
    return keys.get(r)!;
  }
  const styleText = (r: SheetRow) => (visible('itemCode') ? r.itemCode || styles.value.find((x) => x.value === r.itemId)?.label || '—' : '—');
  const materialText = (r: SheetRow) =>
    [visible('materialCode') && r.materialCode, visible('materialName') && r.materialName].filter(Boolean).join(' · ');
  // 优先使用本单冻结的组成。新增款号或旧单未留快照时，同款共用一次档案查询。
  const children = reactive(new Map<string, ReturnType<typeof bomChildren>>());
  const sourceChild = ref<string>();
  const canPullChild = computed(() => canPull.value && props.group === 'productionBom' && writable('childItemId', {})
    && ['colors', 'sizes', 'disabledFlag'].every(key => user.canViewField('productItem', key))
    && ['quantity', 'styleColor', 'styleSize', 'specName', 'colorNumber', 'usageName'].every(visible));
  watch([styleId, canPullChild], () => { sourceChild.value = undefined; });
  function openChildSources(open: boolean) {
    if (open && styleId.value && canPullChild.value) void loadChildren({ itemId: styleId.value });
  }
  const loadingChildren = reactive(new Set<string>());
  let childGeneration = 0;
  watch([() => user.permissionVersion, () => user.fieldPermissionMap, () => user.loginStamp, () => props.order], () => {
    sourceChild.value = undefined;
    childGeneration++;
    children.clear();
    loadingChildren.clear();
  });
  function childChoices(row: SheetRow) {
    const list = children.get(row.itemId || '') || [];
    return row.childItemId && !list.some((item) => item.value === row.childItemId)
      ? [...list, { value: row.childItemId, label: childLabel(row), disabled: true }]
      : list;
  }
  async function loadChildren(row: SheetRow) {
    const item = row.itemId;
    if (!item || props.busy || !isCurrentSession(session) || !writable('childItemId', row) || loadingChildren.has(item) || children.has(item)) return;
    const frozen = frozenChildren(props.order, item);
    if (frozen.length) {
      children.set(item, frozen);
      return;
    }
    const seq = childGeneration;
    loadingChildren.add(item);
    try {
      const { data } = await itemApi.detail(item);
      if (!active || !isCurrentSession(session) || seq !== childGeneration || row.itemId !== item || !writable('childItemId', row)) return;
      if (data?.id === item) children.set(item, bomChildren(data.parts ?? []));
    } catch {
      if (active && isCurrentSession(session) && seq === childGeneration) message.warning('套装组成加载失败，请重新展开选择');
    } finally {
      if (seq === childGeneration) loadingChildren.delete(item);
    }
  }
  function selectChild(row: SheetRow, id?: string) {
    if (props.busy || !isCurrentSession(session) || !row.itemId || !writable('childItemId', row)) return;
    const part = children.get(row.itemId)?.find((item) => item.value === id);
    if (id && !part) return message.warning('子款已不在当前套装中，请重新选择');
    row.childItemId = part?.value;
    row.childItemCode = part?.label;
  }
  const pricingPreview = ref<InstanceType<typeof PricingPreview>>();
  const pricing = pricingAccess(user);
  const canMatchLoss = (row: SheetRow) => props.group === 'productionBom' && user.canViewField('productionOrder', 'orderDate') &&
    ['itemId', 'po', 'quantity'].every(lineView) &&
    (!row.styleColor || (user.hasPermission('product:item:query') && user.canViewField('productItem', 'colors') && lineView('color') && lineView('colorCode'))) &&
    (!row.styleSize || (user.hasPermission('product:item:query') && user.canViewField('productItem', 'sizes') && lineView('sizeName'))) &&
    ['itemId', 'materialId', 'unitName', 'specName', 'colorNumber', 'lossRate', 'po', 'styleColor', 'styleSize'].every(visible) &&
    canMaterial(row) && pricing.match(false, !!row.accessoryFlag);
  let previewToken = 0;
  async function previewLoss(row: SheetRow) {
    if (props.busy || !row.itemId || !row.materialId || !canMatchLoss(row)) return;
    const token = ++previewToken;
    const state = () => JSON.stringify([row, props.order.orderDate, props.order.lines]);
    const snapshot = state();
    const allowed = () => token === previewToken && active && isCurrentSession(session) && !props.busy &&
      props.rows.includes(row) && canMatchLoss(row) && state() === snapshot;
    try {
      const style = row.styleColor || row.styleSize ? (await itemApi.detail(row.itemId)).data : undefined;
      if (!allowed()) return;
      const query = lossMatch(props.order, row, style);
      pricingPreview.value?.open({
        price: false, accessory: !!row.accessoryFlag, title: materialText(row), query, allowed,
        current: row.lossRate == null ? undefined : String(row.lossRate),
        apply: writable('lossRate', row) ? value => { if (allowed() && writable('lossRate', row)) row.lossRate = value; } : undefined,
      });
    } catch (error) {
      if (allowed()) message.warning(error instanceof Error ? error.message : '请核对款色和款码');
    }
  }
  function canMaterial(r: SheetRow) {
    const res = materialResource(r);
    return (
      visible('materialId') &&
      (visible('materialCode') || visible('materialName')) &&
      user.hasPermission(r.accessoryFlag ? 'material:accessory:query' : 'material:item:query') &&
      user.canViewField(res, 'code') &&
      user.canViewField(res, 'name') &&
      visible('accessoryFlag')
    );
  }
  const catalogs = reactive(new Map<string, ReturnType<typeof materialChoices>>());
  const pending = new Set<string>();
  const catalogKey = (r: SheetRow) => materialResource(r) + ':' + r.materialId;
  const canSuggest = (r: SheetRow, k: string) =>
    props.group === 'productionBom' &&
    !!r.materialId &&
    canMaterial(r) &&
    writable(k, r) &&
    (k === 'specName' || k === 'colorNumber') &&
    user.canViewField(materialResource(r), k === 'specName' ? 'specifications' : 'colors');
  async function loadMaterial(r: SheetRow, k: string) {
    if (!r.materialId || props.busy || !canSuggest(r, k)) return;
    const id = r.materialId,
      key = catalogKey(r);
    if (catalogs.has(key) || pending.has(key)) return;
    pending.add(key);
    try {
      const { data } = await (r.accessoryFlag ? materialAccessoryApi : materialItemApi).queryDetail(id);
      if (!active || !isCurrentSession(session) || catalogKey(r) !== key || !canSuggest(r, k) || data?.id !== id || data.disabledFlag) return;
      catalogs.set(
        key,
        materialChoices(
          data,
          dict.getDictData(MATERIAL_COLOR),
          (field) => visible(field) && user.canViewField(materialResource(r), field === 'specName' ? 'specifications' : 'colors')
        )
      );
    } catch {
      if (active && isCurrentSession(session) && catalogKey(r) === key) message.warning('物料候选暂时不可用，可手填历史值。');
    } finally {
      pending.delete(key);
    }
  }
  function typeChanged(r: SheetRow, v: string) {
    if (r.id || props.busy || !writable('materialId', r) || !canAddMaterial(v === 'accessoryPurchase')) return;
    r.accessoryFlag = v === 'accessoryPurchase';
    r.materialId = r.materialCode = r.materialName = r.sourceVersion = undefined;
    for (const k of ['specName', 'colorNumber', 'price', 'unitName']) if (writable(k, r)) r[k] = undefined;
  }
  function pick(r: SheetRow, id: string, code: string, name: string) {
    if (props.busy || r.id || !canMaterial(r) || !writable('materialId', r)) return;
    if (r.materialId !== id) typeChanged(r, r.accessoryFlag ? 'accessoryPurchase' : 'fabricPurchase');
    r.materialId = id;
    if (visible('materialCode')) r.materialCode = code;
    if (visible('materialName')) r.materialName = name;
  }
  function options(r: SheetRow, k: string): { value: string }[] {
    if (k === 'specName' || k === 'colorNumber') return canSuggest(r, k) ? catalogs.get(catalogKey(r))?.[k] || [] : [];
    if (k === 'nodeName' || k === 'unitName')
      return orderedStages(dict.getDictData(k === 'nodeName' ? 'order_stage' : MATERIAL_UNIT)).map((v) => ({ value: v.dataLabel }));
    if (!r.itemId || !visible('itemId') || !lineView('itemId')) return [];
    const color = k === 'styleColor' || k === 'color';
    const showCode = k === 'styleColor' && lineView('colorCode');
    const showValue = lineView(color ? 'color' : 'sizeName');
    return Array.from(
      new Set(
        (props.order.lines || [])
          .filter((l) => l.itemId === r.itemId)
          .map((l) => (showCode && l.colorCode) || (showValue && (color ? l.color : l.sizeName)))
          .filter((v): v is string => !!v)
      )
    ).map((value) => ({ value }));
  }
  const copyRows = (rows: SheetRow[]) => cloneForDisplay(props.group, rows, allow, (r, k) => user.canViewField(r, k));
  function add(r?: SheetRow) {
    if (r && frozenMaterial(r)) return message.warning('请先撤审该类用料');
    if (r?.childItemId && !writable('childItemId', {})) return message.warning('复制此行需要领料子款的新增填写权限');
    if (!canAdd.value || props.busy) return;
    if (r && props.group === 'productionBom' && (!r.materialId || !canMaterial(r))) return message.warning('无法复制无权查看的物料');
    if (r && props.group !== 'milestones' && !r.itemId) return message.warning('无法复制无权查看的款号');
    const row: SheetRow = r ? copyRows([r])[0] : props.group === 'milestones' ? {} : { itemId: styleId.value };
    if (r) rowColumns.copy(props.group,r,row);
    if (!r && props.group === 'productionBom') row.accessoryFlag = !canAddMaterial(false);
    emit('change', [...props.rows, row]);
    onChange(r ? '复制' : '新增行');
  }
  function remove(row: SheetRow) {
    const i = props.rows.indexOf(row);
    if (props.busy || !props.editable || !props.rows[i] || (props.rows[i].id && !writable(def.value.guard, props.rows[i]))) return;
    emit(
      'change',
      props.rows.filter((_, j) => i !== j)
    );
    onChange('移除');
  }
  const session = captureSession();
  let active = true;
  onBeforeUnmount(() => {
    active = false;
  });
  function propose(rows: SheetRow[], item?: string, action = '从款号带入', source?: string) {
    if (rows.some(frozenMaterial)) return message.warning('带入内容包含已审核类别，请先撤审对应面料或辅料用料');
    if (!rows.length) return message.warning('当前没有可带入的资料');
    const group = props.group;
    // 子款带入只比对同一套装、同一领料子款，原有整套与其他子件用料不参与覆盖。
    const child = group === 'productionBom' ? rows[0].childItemId : undefined;
    const matches = (r: SheetRow) =>
      group === 'milestones' || (r.itemId === item && (group !== 'productionBom' || (r.childItemId || undefined) === child));
    if (group === 'productionBom' && !visible('childItemId') && props.rows.some(r => r.itemId === item))
      return message.warning('请先确认已有用料的子款查看权限，避免跨子款更新');
    const eligible = () =>
      active &&
      isCurrentSession(session) &&
      canAdd.value &&
      !props.busy &&
      props.group === group &&
      (!child || (canPullChild.value && sourceChild.value === child)) &&
      (!source || (canSameStyle.value && sourceNo.value === source)) &&
      (!item || (styleId.value === item && canPull.value && !sizeWarning.value)) &&
      rows.every((r) => matches(r) && (group !== 'productionBom' || (!!r.materialId && canMaterial(r))));
    if (!eligible()) return message.warning('请核对所选款号与物料的查看权限');
    const preview = () => mergeSheet(group, props.rows.filter(matches), rows, allow, (r, k) => user.canViewField(r, k));
    let change: ReturnType<typeof preview>;
    try {
      change = preview();
    } catch (e) {
      return message.warning((e as Error).message);
    }
    if (!change.added && !change.updated && !change.reordered) return message.info('内容一致，已保留当前草稿');
    const snapshot = JSON.stringify(props.rows);
    Modal.confirm({
      title: '确认' + (item ? '带入' : '重排') + def.value.title + '？',
      content:
        (child ? '领料子款 ' + childLabel(rows[0]) + '，单耗已按当前档案的每套件数换算。请核对组成及订单色码。' : '') +
        (source ? '来源为 ' + source + '。不带入原价、跟单备注及子款领料行。' : '') +
        '本次新增 ' +
        change.added +
        ' 行，更新 ' +
        change.updated +
        ' 行，相同 ' +
        change.unchanged +
        ' 行。另保留未匹配的 ' +
        change.retained +
        ' 行和已有备注。' +
        (group === 'milestones' ? '仅调整计划日期和顺序，保留完成日期。' : '') +
        '请核对草稿后再保存。',
      okText: item ? '确认带入' : '确认重排',
      onOk() {
        if (!active || !isCurrentSession(session)) return;
        if (!eligible() || snapshot !== JSON.stringify(props.rows)) return message.warning('资料或权限已变化，请重新操作');
        try {
          const result = preview();
          if (JSON.stringify(result) !== JSON.stringify(change)) return message.warning('权限已变化，请重新操作');
          if (group === 'milestones') {
            emit('change', result.rows);
            onChange('按交期排节点');
            return;
          }
          let index = 0;
          const combined = props.rows.map((r) => (matches(r) ? result.rows[index++] : r));
          emit('change', [...combined, ...result.rows.slice(index)]);
          onChange(action);
        } catch (e) {
          message.warning((e as Error).message);
        }
      },
    });
  }
  const approved = supplyApi('Bom');
  const versions = ref<SupplyOption[]>([]), versionId = ref<string>();
  const canVersion = computed(() => props.group==='productionBom' && canPull.value && user.hasPermission('supply:bom:query')
    && user.hasPermission('supply:bom:transfer') && ['revision','name','styleId','number','status'].every(k=>user.canViewField('supplyBom',k)));
  watch(styleId,()=>{versions.value=[];versionId.value=undefined});
  async function loadVersions(show:boolean){
    const item=styleId.value;
    if(!show || !item || !canVersion.value)return;
    const {data}=await approved.versions(item);
    if(active && isCurrentSession(session) && item===styleId.value && canVersion.value)versions.value=data;
  }
  async function pullVersion(){
    const item=styleId.value,choice=versionId.value;
    if(!item||!choice||loading.value||props.busy||!canVersion.value)return;
    const [id,substitute]=choice.split('/');
    if(substitute && props.rows.some(r=>r.itemId===item))
      return message.warning('该款已有用料，请先核对并移除原用料行，再按替代方案带入，避免重复计算。');
    loading.value=true;
    try{
      const {data}=await approved.snapshot(id,item,substitute);
      if(!active||!isCurrentSession(session)||item!==styleId.value||versionId.value!==choice||!canVersion.value)return;
      propose(data.map(row=>({...row,accessoryFlag:row.accessoryFlag==='true',sourceVersion:row.sourceVersion?Number(row.sourceVersion):undefined})), item, '按版本带入');
    }finally{loading.value=false}
  }
  const sourceNo = ref('');
  const canSameStyle = computed(() => canPull.value && user.hasPermission('order:productionorder:transfer') &&
    ['orderNo', 'status'].every(k => user.canViewField('productionOrder', k)) &&
    (props.group === 'measurements' ? ['position', 'sizeCode'].every(visible) :
      lineView('po') && ['usageName', 'specName', 'colorNumber', 'styleColor', 'styleSize', 'po'].every(visible)));
  async function pullSameStyle() {
    const item = styleId.value, number = sourceNo.value, group = props.group;
    if (!item || !number || loading.value || !canSameStyle.value || props.busy || sizeWarning.value) return;
    if (group !== 'productionBom' && group !== 'measurements') return;
    if (number === props.order.orderNo) return message.warning('不能从本单带入');
    loading.value = true;
    try {
      const { data } = await sameStyleOrder(number, item);
      if (!active || !isCurrentSession(session) || !canSameStyle.value || item !== styleId.value || number !== sourceNo.value || data.orderNo !== number) return;
      if (group === 'measurements' && !centimeterUnit(data.sizeUnit)) return message.warning('来源尺寸单位不是厘米，请核对后手工换算');
      const rows = data[group] || [];
      if (group === 'productionBom' && rows.some(r => r.po && !props.order.lines?.some(l => l.itemId === item && l.po === r.po)))
        return message.warning('来源用料限定了本款不存在的 PO，请核对后再带入');
      if (group === 'productionBom' && props.rows.some(r => r.itemId === item && (!visible('childItemId') || r.childItemId)))
        return message.warning('已有用料的子款归属不明确，请逐行核对，避免跨子款更新');
      propose(rows, item, '从同款单带入', number);
    } finally {
      loading.value = false;
    }
  }
  async function pullChild() {
    const item = styleId.value, child = sourceChild.value;
    if (!item || !child || props.busy || loading.value || !canPullChild.value || !isCurrentSession(session)) return;
    if (!children.get(item)?.some(part => part.value === child)) return message.warning('请重新选择该套装的子款');
    const seq = childGeneration;
    loading.value = true;
    try {
      const { data } = await fetchOrderSheets(item, child);
      if (!active || !isCurrentSession(session) || seq !== childGeneration || item !== styleId.value || child !== sourceChild.value || !canPullChild.value) return;
      const rows = data.productionBom || [];
      if (rows.some(line => line.itemId !== item || line.childItemId !== child)) return message.warning('用料归属已变化，请重新核对套装');
      propose(rows, item);
    } finally {
      loading.value = false;
    }
  }
  async function pull() {
    const item = styleId.value;
    if (!item || loading.value || !canPull.value || props.busy) return;
    if (props.group !== 'productionBom' && props.group !== 'measurements') return;
    if (sizeWarning.value) return message.warning(sizeWarning.value);
    loading.value = true;
    try {
      const { data } = await fetchOrderSheets(item);
      if (!active || !isCurrentSession(session) || !canPull.value || item !== styleId.value || sizeWarning.value) return;
      propose(data[props.group] || [], item);
    } finally {
      loading.value = false;
    }
  }
  function schedule() {
    if (!canAdd.value || props.busy || props.group !== 'milestones') return;
    try {
      propose(stagePlan(dict.getDictData('order_stage'), props.order));
    } catch (e) {
      message.warning((e as Error).message);
    }
  }
</script>
<style scoped lang="less">
  .sheet {
    display: grid;
    min-width: 0;
    gap: 12px;
    grid-template-columns: minmax(0, 1fr);
  }
  header {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
  }
  .pick {
    display: grid;
    grid-template-columns: 84px minmax(0, 1fr);
    gap: 8px;
  }
  .loss-trial {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 4px;
  }
  .sheet :deep(.ant-picker),
  .sheet :deep(.ant-select),
  .sheet :deep(.ant-input-number) {
    width: 100%;
    min-width: 0;
  }
  .hint {
    font-size: 13px;
    color: var(--di-secondary);
  }
</style>
