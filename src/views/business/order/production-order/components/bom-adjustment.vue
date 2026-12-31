<template>
  <a-button
    v-if="canAdjust"
    v-privilege="'order:productionorder:adjustBom'"
    :title="plan ? '勾选要调整的用料。请先撤审计划、取消备料确认并释放下游占用。' : undefined"
    :disabled="!available"
    :loading="loading"
    @click="open(true)"
  >
    {{ plan ? '调整单耗与损耗' : '调整用料并刷新制单' }}
  </a-button>
  <a-button v-if="!plan && canRefresh" v-privilege="'order:productionorder:refreshBom'" :disabled="!available" @click="open(false)">刷新制单用料</a-button>
  <a-modal
    v-if="current && permitted"
    :open="true"
    :title="(editing ? '调整用料并刷新制单' : '刷新制单用料') + ' · ' + current.orderNo"
    :width="editing ? 860 : 500"
    :mask-closable="false"
    :closable="!saving"
    :keyboard="!saving"
    @cancel="cancel"
  >
    <a-alert type="info" show-icon message="仅刷新用料有变化的制单草稿。若需更新的制单已审核或已有执行记录，本次操作全部取消。" />
    <a-alert v-if="plan" type="info" show-icon message="调整会影响所选 BOM 的全部配码，包含筛选外的明细。试算后请核对毛需求，保存后生效。" />
    <a-alert v-if="notice" type="warning" show-icon :message="notice" />
    <div v-if="editing" ref="consumption" class="consumption">
      <div v-for="row in entries" :key="row.id" class="material">
        <div>
          <strong>{{ row.label }}</strong>
          <div>{{ row.scope }}</div>
          <template v-if="row.demand">
            <div>适用 {{ row.demand.pieces.length }} 行 · 合计 {{ row.demand.quantity }} 件</div>
            <div>毛需求 {{ row.demand.gross }} → {{ grossDemand(row.demand.pieces, row.quantity, row.lossRate) ?? '请核对用量' }} {{ row.demand.unitName }}</div>
            <a-button v-if="canMatch(row)" size="small" :disabled="saving || !!notice || !row.quantity" @click="matchLoss(row)">匹配阶梯损耗</a-button>
          </template>
          <div v-for="column in referenceFields" :key="column.key">{{ column.title }} · {{ column.companyDisplay(row) }}</div>
        </div>
        <label>
          单耗
          <a-input-number v-model:value="row.quantity" :disabled="saving || !!notice || !edit('quantity')" :string-mode="true" :min="'0.00000001'" />
        </label>
        <label>
          损耗率（%）
          <a-input-number v-model:value="row.lossRate" :disabled="saving || !!notice || !edit('lossRate')" :string-mode="true" :min="'0'" />
        </label>
      </div>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="saving" @click="cancel">{{ editing && !changes.length ? '关闭' : '取消' }}</a-button>
        <a-button type="primary" :disabled="!ready || (editing && !changes.length)" :loading="saving" @click="save">
          {{ editing ? '保存并刷新' : '确认刷新' }}
        </a-button>
        <span v-if="editing">已调整 {{ changes.length }} 行</span>
      </a-space>
    </template>
  </a-modal>
  <PricingPreview v-if="plan && current && permitted && !notice" ref="preview" />
</template>
<script setup lang="ts">
  import PricingPreview from '/@/components/business/material/pricing/preview.vue';
  import { pricingAccess } from '/@/components/business/material/pricing/rules';
  import { queryPlan } from '/@/api/business/order/material-plan/material-plan-api';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import type { PlanLine, PlanOrder } from '/@/api/business/order/material-plan/material-plan-model';
  import { canPlanConsumption, canSelectConsumption, consumptionScopes, grossDemand, type ConsumptionScope } from '/@/api/business/order/material-plan/plan-consumption';
  import { useSheetColumns } from '/@/components/business/order/reference-columns';
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import Decimal from 'decimal.js';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useMpsAccess } from '/@/views/business/mps/order/access';
  import { bomAdjustmentApi, orderApi, type Order, type BomConsumption } from '/@/api/business/order/order-api';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ target?: Order; plan?: PlanOrder; selected?: PlanLine[]; blocked: boolean }>();
  const emit = defineEmits<{ reload: []; busy: [value: boolean] }>();
  const source = computed(() => props.plan ?? props.target);
  const user = useUserStore();
  const { can, view, snapshotView } = useMpsAccess();
  const edit = (field: string) => user.canEditField('productionOrderBom', field);
  const canRefresh = computed(
    () =>
      can('refreshBom') &&
      can('update') &&
      view('status') &&
      view('productionLineId') &&
      user.hasPermission('order:productionorder:refreshBom') &&
      user.canViewField('productionReview', 'released') &&
      ['requiredQty', 'materialCode', 'materialName', 'unitName', 'specName', 'usageName', 'colorNumber'].every((field) =>
        snapshotView('materials', field)
      )
  );
  const canAdjust = computed(
    () =>
      canRefresh.value &&
      (!props.plan || canPlanConsumption(user)) &&
      user.hasPermission('order:productionorder:adjustBom') &&
      user.hasPermission('order:productionorder:update') &&
      user.canEditField('productionOrder', 'productionBom') &&
      user.canViewField('productionOrderBom', 'accessoryFlag') &&
      (edit('quantity') || edit('lossRate'))
  );
  const editing = ref(false);
  const permitted = computed(() => (editing.value || props.plan ? canAdjust.value : canRefresh.value));
  const notice = ref('');
  const consumption = ref<HTMLElement>();
  const loading = ref(false);
  const saving = ref(false);
  const current = ref<{ id: Id; version: number; orderNo: string }>();
  type Entry = BomConsumption & {
    label: string;
    scope: string;
    previous: BomConsumption;
    demand?: ConsumptionScope;
    itemId: Id;
    materialId: Id;
    accessoryFlag?: boolean;
  };
  const entries = ref<Entry[]>([]);
  const ready = computed(() => {
    if (notice.value || props.blocked) return false;
    if (props.plan) return canSelectConsumption(props.plan, props.selected || []);
    return !!props.target?.id && props.target.version != null && props.target.status === 'APPROVED' &&
      !props.target.productionReview?.released && props.target.adjustmentStatus !== 'PENDING';
  });
  const available = computed(() => ready.value && !loading.value && !saving.value && !current.value);
  const changes = computed(() => {
    const rows: BomConsumption[] = [];
    for (const row of entries.value) {
      const patch: BomConsumption = { id: row.id };
      for (const field of ['quantity', 'lossRate'] as const) {
        const value = row[field];
        const old = row.previous[field];
        if (edit(field) && value !== old && (old == null || value == null || !new Decimal(value).eq(old))) patch[field] = value;
      }
      if (Object.keys(patch).length > 1) rows.push(patch);
    }
    return rows;
  });
  let session = captureSession();
  let epoch = 0;
  watch(() => loading.value || !!current.value, (value) => emit('busy', value), { flush: 'sync' });
  const preview = ref<InstanceType<typeof PricingPreview>>();
  const pricing = pricingAccess(user);
  function canMatch(row: Entry) {
    const resource = row.accessoryFlag ? 'materialAccessory' : 'materialItem';
    return !!row.demand?.date && canAdjust.value && edit('lossRate') && pricing.match(false, !!row.accessoryFlag) &&
      user.canViewField('productionOrder', 'orderDate') &&
      ['specName', 'colorNumber'].every(key => user.canViewField('productionOrderBom', key)) &&
      ['spec', 'colorCode'].every(key => user.canViewField('materialPlanLine', key)) &&
      ['specifications', 'colors', 'processUnitId'].every(key => user.canViewField(resource, key));
  }
  function matchLoss(row: Entry) {
    const scope = row.demand;
    if (!scope || !row.quantity || !new Decimal(row.quantity).gt(0)) return;
    const token = epoch, quantity = row.quantity, lossRate = row.lossRate;
    const allowed = () => token === epoch && !!current.value && ready.value && !saving.value && isCurrentSession(session) &&
      entries.value.includes(row) && row.quantity === quantity && row.lossRate === lossRate && canMatch(row);
    if (!allowed()) return;
    const { unitName, spec, colorCode, date } = scope;
    preview.value?.open({
      price: false, accessory: !!row.accessoryFlag, title: row.label, current: lossRate, allowed,
      query: { materialId: row.materialId, singleQty: quantity, quantity: scope.quantity, unitName, spec, colorCode, date },
      apply: (value) => { if (allowed()) row.lossRate = value; },
    });
  }
  function reset() {
    epoch++;
    notice.value = '';
    loading.value = saving.value = false;
    current.value = undefined;
    entries.value = [];
  }
  function cancel() {
    if (saving.value) return;
    const token = epoch;
    if (changes.value.length && !notice.value) Modal.confirm({ title: '放弃本次用料修改？', onOk: () => {
      if (token === epoch && !saving.value && isCurrentSession(session)) reset();
    } });
    else reset();
  }
  watch([() => user.permissionVersion, () => user.fieldPermissionMap, () => user.loginStamp, () => user.permissionsReady, permitted], reset, { flush: 'sync' });
  watch(() => props.plan && JSON.stringify([props.plan.id, props.plan.version, props.selected]), () => {
    if (props.plan && (loading.value || current.value)) reset();
  });
  watch([() => props.target?.id, () => props.target?.version], ([id, version]) => {
    if (loading.value || !current.value || saving.value || !id) return;
    if (id !== current.value.id || version !== current.value.version) notice.value = '列表中的订单已变化，请关闭后重新核对。';
  });
  onBeforeUnmount(reset);
  async function loadScopes(data: Order) {
    if (!props.plan || !data.id || !canAdjust.value) return;
    // 不继承列表的 PO、物料类别和明细筛选。按生产单取全量适用配码，再按所选用料缩小范围。
    const { data: page } = await queryPlan({ orderId: data.id, pageNum: 1, pageSize: PAGE_SIZE });
    if (page.list?.length !== 1) return;
    return consumptionScopes(data, page.list[0], props.selected || []);
  }
  function fillEntries(data: Order, scopes?: Map<Id, ConsumptionScope>) {
    entries.value = (data.productionBom || []).flatMap((line, index) => {
      if (
        !line.id ||
        (props.plan && !scopes?.has(line.id)) ||
        !line.itemId ||
        !line.materialId ||
        !line.materialCode ||
        typeof line.quantity !== 'string' ||
        !user.canViewField('productionReview', line.accessoryFlag ? 'accessory' : 'fabric') ||
        data.productionReview?.[line.accessoryFlag ? 'accessory' : 'fabric']
      )
        return [];
      const previous = { id: line.id, quantity: line.quantity, lossRate: typeof line.lossRate === 'string' ? line.lossRate : undefined };
      // 计划入口不得从生产单明细补回计划页已屏蔽的物料、配色和规格。
      const visible = (key: string, ...planKeys: string[]) => user.canViewField('productionOrderBom', key) &&
        (!props.plan || planKeys.every(field => user.canViewField('materialPlanLine', field))) ? line[key] : undefined;
      return [
        {
          ...previous,
          previous,
          demand: scopes?.get(line.id),
          itemId: line.itemId,
          materialId: line.materialId,
          accessoryFlag: line.accessoryFlag,
          label: [`第 ${index + 1} 行`, visible('itemCode', 'styleCode'), visible('materialCode', 'itemCode'),
            visible('materialName', 'itemName'), visible('unitName', 'unitName')].filter(Boolean).join(' · '),
          scope: [visible('po', 'po'), visible('styleColor', 'orderColor', 'orderColorCode'), visible('styleSize', 'orderSize'),
            visible('usageName', 'usageName'), visible('specName', 'spec'), visible('colorNumber', 'color', 'colorCode')].filter(Boolean).join(' · '),
        },
      ];
    });
    if (props.plan && scopes?.size !== entries.value.length) entries.value = [];
  }
  async function open(adjust: boolean) {
    const original = source.value;
    if (!available.value || !original?.id || original.version == null || !original.orderNo ||
      !(adjust ? canAdjust.value : !props.plan && canRefresh.value)) return;
    session = captureSession();
    editing.value = adjust;
    const token = ++epoch;
    const { id, version, orderNo } = original;
    loading.value = true;
    try {
      if (adjust) {
        const { data } = await orderApi('productionOrder').detail(id);
        const valid = () => token === epoch && isCurrentSession(session) && canAdjust.value && ready.value &&
          source.value?.id === id && source.value.version === version;
        if (!valid()) return;
        if (data.id !== id || data.version !== version || data.status !== 'APPROVED') {
          message.warning('订单已变化，请刷新后重试');
          emit('reload');
          return;
        }
        const scopes = props.plan ? await loadScopes(data) : undefined;
        if (!valid()) return;
        fillEntries(data, scopes);
        if (!entries.value.length) {
          if (props.plan) {
            message.warning('请检查整单审核、备料确认、分区审核和下游占用，并刷新后重新选择。');
            emit('reload');
            return;
          }
          message.warning('没有可调整的用料，请检查订单用料及档案权限');
          return;
        }
      }
      current.value = { id, version, orderNo };
    } catch {
      // 详情请求统一提示错误，不保留前次的用料。
      if (token === epoch) reset();
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  async function save() {
    if (saving.value || !ready.value || !current.value || !permitted.value || !isCurrentSession(session)) return;
    const { id, version } = current.value;
    const rows = changes.value;
    if (
      editing.value &&
      (!rows.length ||
        rows.length > 500 ||
        rows.some((row) =>
          (['quantity', 'lossRate'] as const).some(
            (key) =>
              key in row &&
              (!row[key] ||
                !/^\d{1,12}(\.\d{1,8})?$/.test(row[key]) ||
                (key === 'quantity' && !new Decimal(row[key]).gt(0)))
          )
        ))
    ) {
      message.warning('请调整 1 至 500 行，单耗须大于零，损耗率不能为负，最多 12 位整数和 8 位小数');
      return;
    }
    const token = ++epoch;
    const active = () => token === epoch && current.value?.id === id && permitted.value && isCurrentSession(session);
    const scrollTop = consumption.value?.scrollTop;
    saving.value = true;
    try {
      let result;
      try {
        result = editing.value ? await bomAdjustmentApi.adjust({ id, version, rows }) : await bomAdjustmentApi.refresh({ id, version });
      } catch (error) {
        if (!active()) return;
        const { code } = readSaveFailure(error);
        const status = (error as { response?: { status?: number } })?.response?.status;
        if (code == null || [30004, 30005, 30038].includes(code) || status === 403) {
          notice.value = code === 30038 || code === 30005 || status === 403 ? '订单或权限已变化，请关闭后重新核对。' : '请求结果未知，请核对订单与制单后再操作。';
          if (code === 30005 || status === 403) entries.value = [];
          emit('reload');
        }
        return;
      }
      if (!active()) return;
      message.success((editing.value ? '已保存用料，' : '') + '已刷新 ' + result.data + ' 张制单');
      if (!editing.value) {
        reset();
        emit('reload');
        return;
      }
      try {
        const { data } = await orderApi('productionOrder').detail(id);
        if (!active()) return;
        if (data.id !== id || data.version == null || data.version <= version || !data.orderNo ||
            data.status !== 'APPROVED' || data.productionReview?.released || data.adjustmentStatus === 'PENDING') {
          throw new Error('订单状态已变化');
        }
        const scopes = props.plan ? await loadScopes(data) : undefined;
        if (!active()) return;
        fillEntries(data, scopes);
        if (!entries.value.length) throw new Error('没有可调整的用料');
        current.value = { id, version: data.version, orderNo: data.orderNo };
        await nextTick();
        if (active() && consumption.value && scrollTop != null) consumption.value.scrollTop = scrollTop;
      } catch {
        if (!active()) return;
        entries.value = [];
        notice.value = '已保存用料，但未能读取可调整的最新订单。请关闭后刷新核对，勿重复提交。';
      }
      if (active()) emit('reload');
    } finally {
      if (token === epoch) saving.value = false;
    }
  }
  const referenceFields = useSheetColumns<Entry>(() => entries.value,
    row => ({ itemId: row.itemId, materialId: row.materialId, accessoryFlag: row.accessoryFlag }),
    () => 'productionBom', key => user.canViewField('productionOrderBom', key),
    () => !!current.value && editing.value && canAdjust.value && !notice.value);
</script>
<style scoped>
  .consumption {
    max-height: 56vh;
    overflow: auto;
  }
  .material {
    display: grid;
    grid-template-columns: 1fr 130px 130px;
    align-items: center;
    gap: 12px;
    padding: 12px 0;
    border-bottom: 1px solid var(--ant-color-border-secondary);
    overflow-wrap: anywhere;
  }
  .material label {
    display: grid;
    gap: 4px;
  }
  .material :deep(.ant-input-number) {
    width: 100%;
  }
  @media (max-width: 600px) {
    .material {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .material > div {
      grid-column: 1 / -1;
    }
  }
</style>
