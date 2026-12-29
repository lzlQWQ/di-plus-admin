<template>
  <a-button v-if="canAdjust" v-privilege="'order:productionorder:adjustBom'" :disabled="!available" :loading="loading" @click="open(true)">
    调整用料并刷新制单
  </a-button>
  <a-button v-if="canRefresh" v-privilege="'order:productionorder:refreshBom'" :disabled="!available" @click="open(false)">刷新制单用料</a-button>
  <a-modal
    v-if="current && permitted"
    open
    :title="(editing ? '调整用料并刷新制单' : '刷新制单用料') + ' · ' + current.orderNo"
    :width="editing ? 860 : 500"
    :mask-closable="false"
    :closable="!saving"
    :keyboard="!saving"
    @cancel="cancel"
  >
    <a-alert type="info" show-icon message="仅刷新用料有变化的制单草稿。若需更新的制单已审核或已有执行记录，本次操作全部取消。" />
    <div v-if="editing" class="consumption">
      <div v-for="row in entries" :key="row.id" class="material">
        <div>
          <strong>{{ row.label }}</strong>
          <div>{{ row.scope }}</div>
        </div>
        <label>
          单耗
          <a-input-number v-model:value="row.quantity" :disabled="saving || !edit('quantity')" :string-mode="true" :min="'0.00000001'" />
        </label>
        <label>
          损耗率（%）
          <a-input-number v-model:value="row.lossRate" :disabled="saving || !edit('lossRate')" :string-mode="true" :min="'0'" />
        </label>
      </div>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="saving" @click="cancel">取消</a-button>
        <a-button type="primary" :disabled="!ready || (editing && !changes.length)" :loading="saving" @click="save">
          {{ editing ? '保存并刷新' : '确认刷新' }}
        </a-button>
        <span v-if="editing">已调整 {{ changes.length }} 行</span>
      </a-space>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import Decimal from 'decimal.js';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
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
  const loading = ref(false);
  const saving = ref(false);
  const current = ref<{ id: Id; version: number; orderNo: string }>();
  const entries = ref<(BomConsumption & { label: string; scope: string; previous: BomConsumption })[]>([]);
  const ready = computed(
    () =>
      !props.blocked &&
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
  function reset() {
    current.value = undefined;
    entries.value = [];
  }
  function cancel() {
    if (saving.value) return;
    if (changes.value.length) Modal.confirm({ title: '放弃本次用料修改？', onOk: reset });
    else reset();
  }
  watch(() => [props.target?.id, props.target?.version, permitted.value, user.permissionsReady], reset, { flush: 'sync' });
  async function open(adjust: boolean) {
    const source = props.target;
    if (!available.value || !source?.id || source.version == null || !source.orderNo || !(adjust ? canAdjust.value : canRefresh.value)) return;
    session = captureSession();
    editing.value = adjust;
    const { id, version, orderNo } = source;
    loading.value = true;
    try {
      if (adjust) {
        const { data } = await orderApi('productionOrder').detail(id);
        if (!isCurrentSession(session) || !canAdjust.value || props.target?.id !== id || props.target.version !== version) return;
        if (data.id !== id || data.version !== version || data.status !== 'APPROVED') {
          message.warning('订单已变化，请刷新后重试');
          emit('reload');
          return;
        }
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
              label: [`第 ${index + 1} 行`, line.itemCode, line.materialCode, line.materialName, line.unitName].filter(Boolean).join(' · '),
              scope: [line.po, line.styleColor, line.styleSize, line.usageName, line.specName, line.colorNumber].filter(Boolean).join(' · '),
            },
          ];
        });
        if (!entries.value.length) {
          message.warning('没有可调整的用料，请检查订单用料及档案权限');
          return;
        }
      }
      current.value = { id, version, orderNo };
    } catch {
      // 详情请求统一提示错误，不保留前次的用料。
      reset();
    } finally {
      loading.value = false;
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
    saving.value = true;
    try {
      const result = editing.value ? await bomAdjustmentApi.adjust({ id, version, rows }) : await bomAdjustmentApi.refresh({ id, version });
      if (!isCurrentSession(session)) return;
      message.success((editing.value ? '已保存用料，' : '') + '已刷新 ' + result.data + ' 张制单');
      reset();
      emit('reload');
    } catch (error) {
      // 保留可修正的业务错误，网络异常或并发结果未知时先回查列表。
      const response = error as { data?: { code?: number }; response?: { status?: number } };
      const code = response?.data?.code;
      if (isCurrentSession(session) && (code === 30004 || code === 30038 || (code == null && response?.response?.status !== 403))) {
        if (code === 30004) message.warning('请求结果未知，请刷新核对后再操作');
        reset();
        emit('reload');
      }
    } finally {
      saving.value = false;
    }
  }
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
