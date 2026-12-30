<template>
  <a-button v-if="canAdjust" v-privilege="'order:productionorder:adjustBom'" :disabled="!available" :loading="loading" @click="open(true)">
    调整用料并刷新制单
  </a-button>
  <a-button v-if="canRefresh" v-privilege="'order:productionorder:refreshBom'" :disabled="!available" @click="open(false)">刷新制单用料</a-button>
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
    <a-alert v-if="notice" type="warning" show-icon :message="notice" />
    <div v-if="editing" ref="consumption" class="consumption">
      <div v-for="row in entries" :key="row.id" class="material">
        <div>
          <strong>{{ row.label }}</strong>
          <div>{{ row.scope }}</div>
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
</template>
<script setup lang="ts">
  import { useSheetColumns } from '/@/components/business/order/reference-columns';
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import Decimal from 'decimal.js';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useMpsAccess } from '/@/views/business/mps/order/access';
  import { bomAdjustmentApi, orderApi, type Order, type BomConsumption } from '/@/api/business/order/order-api';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ target?: Order; blocked: boolean }>();
  const emit = defineEmits<{ reload: [] }>();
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
      user.hasPermission('order:productionorder:adjustBom') &&
      user.hasPermission('order:productionorder:update') &&
      user.canEditField('productionOrder', 'productionBom') &&
      user.canViewField('productionOrderBom', 'accessoryFlag') &&
      (edit('quantity') || edit('lossRate'))
  );
  const editing = ref(false);
  const permitted = computed(() => (editing.value ? canAdjust.value : canRefresh.value));
  const notice = ref('');
  const consumption = ref<HTMLElement>();
  const loading = ref(false);
  const saving = ref(false);
  const current = ref<{ id: Id; version: number; orderNo: string }>();
  type Entry = BomConsumption & {
    label: string;
    scope: string;
    previous: BomConsumption;
    itemId: Id;
    materialId: Id;
    accessoryFlag?: boolean;
  };
  const entries = ref<Entry[]>([]);
  const ready = computed(
    () =>
      !notice.value && !props.blocked &&
      !!props.target?.id &&
      props.target.version != null &&
      props.target.status === 'APPROVED' &&
      !props.target.productionReview?.released &&
      props.target.adjustmentStatus !== 'PENDING'
  );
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
  watch([() => props.target?.id, () => props.target?.version], ([id, version]) => {
    if (loading.value || !current.value || saving.value || !id) return;
    if (id !== current.value.id || version !== current.value.version) notice.value = '列表中的订单已变化，请关闭后重新核对。';
  });
  onBeforeUnmount(reset);
  function fillEntries(data: Order) {
    entries.value = (data.productionBom || []).flatMap((line, index) => {
      if (
        !line.id ||
        !line.itemId ||
        !line.materialId ||
        !line.materialCode ||
        typeof line.quantity !== 'string' ||
        !user.canViewField('productionReview', line.accessoryFlag ? 'accessory' : 'fabric') ||
        data.productionReview?.[line.accessoryFlag ? 'accessory' : 'fabric']
      )
        return [];
      const previous = { id: line.id, quantity: line.quantity, lossRate: typeof line.lossRate === 'string' ? line.lossRate : undefined };
      return [
        {
          ...previous,
          previous,
          itemId: line.itemId,
          materialId: line.materialId,
          accessoryFlag: line.accessoryFlag,
          label: [`第 ${index + 1} 行`, line.itemCode, line.materialCode, line.materialName, line.unitName].filter(Boolean).join(' · '),
          scope: [line.po, line.styleColor, line.styleSize, line.usageName, line.specName, line.colorNumber].filter(Boolean).join(' · '),
        },
      ];
    });
  }
  async function open(adjust: boolean) {
    const source = props.target;
    if (!available.value || !source?.id || source.version == null || !source.orderNo || !(adjust ? canAdjust.value : canRefresh.value)) return;
    session = captureSession();
    editing.value = adjust;
    const token = ++epoch;
    const { id, version, orderNo } = source;
    loading.value = true;
    try {
      if (adjust) {
        const { data } = await orderApi('productionOrder').detail(id);
        if (token !== epoch || !isCurrentSession(session) || !canAdjust.value || props.target?.id !== id || props.target.version !== version) return;
        if (data.id !== id || data.version !== version || data.status !== 'APPROVED') {
          message.warning('订单已变化，请刷新后重试');
          emit('reload');
          return;
        }
        fillEntries(data);
        if (!entries.value.length) {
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
        fillEntries(data);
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
