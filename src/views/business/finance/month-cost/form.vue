<template>
  <a-modal v-model:open="open" :title="draft?.inbound ? '核定入库成本' : '调整月成本单价'" :mask-closable="false" :closable="!saving" :keyboard="!saving" :width="560" @cancel="cancel">
    <a-alert v-if="issue" :message="issue" type="warning" show-icon />
    <a-form v-else-if="draft" layout="vertical" :model="draft">
      <p>{{ draft.caption }}</p>
      <ReferenceValues source="basicWarehouse" label="仓库" :id="draft.change.warehouseId" :enabled="showWarehouse" />
      <p v-for="column in references" :key="column.dataIndex" class="cost-field">
        {{ column.title }} {{ column.companyDisplay(draft.row) }}
      </p>
      <p v-if="draft.inbound">本批次本月入库数量 {{ displayDecimal(draft.row.inbound) }}</p>
      <p v-else-if="draft.row.weightedPrice != null">
        月加权单价 {{ displayDecimal(draft.row.weightedPrice) }}
        <a-button type="link" :disabled="saving || !allowed || compareNumber(price, draft.row.weightedPrice) === 0"
          @click="price = draft.row.weightedPrice">填入单价</a-button>
      </p>
      <a-form-item :label="draft.inbound ? '入库成本金额' : '月成本单价'" required>
        <a-input-number v-model:value="price" :string-mode="true" :min="0" :precision="draft.inbound ? 2 : 4" :disabled="saving || !allowed"
          :formatter="decimalInput" :placeholder="draft.inbound ? '填写本批次当月全部入库的成本合计' : '请填写本月每单位成本'" style="width: 100%" />
      </a-form-item>
      <a-alert v-if="draft.inbound" type="info" message="请按本账簿统一币种核对本批次入库总额。同仓同货品、同单位的入库金额补齐后，系统按期初和本月入库计算加权单价，供核对出库成本。原单及期末单价保持不变。" />
      <a-alert v-else type="info" message="只更新当前月份。已结月份、库存数量和原单单价保持不变。" />
    </a-form>
    <template #footer>
      <a-space>
        <a-button :disabled="saving" @click="cancel">{{ dirty && allowed ? '取消' : '关闭' }}</a-button>
        <a-button v-if="!issue" type="primary" :loading="saving" :disabled="!dirty || !allowed" @click="submit">{{ draft?.inbound ? '保存入库成本' : '保存调价' }}</a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, onScopeDispose, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import { monthCostApi } from '/@/api/business/finance/month-cost/month-cost-api';
  import type { Change, CostRow } from '/@/api/business/finance/month-cost/month-cost-model';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { compareNumber, decimalInput, displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useCostReferences } from './references';

  const props = defineProps<{
    writable: boolean;
    canRecordCost: boolean;
    activeId?: CostRow['id'];
    refreshAfterSave: (change: Change, id: CostRow['id']) => Promise<{ row: CostRow; change: Change; warehouse: string }>;
  }>();
  const open = ref(false);
  const saving = ref(false);
  const issue = ref('');
  const price = ref<string | null>();
  const draft = ref<{ change: Change; row: CostRow; caption: string; inbound: boolean }>();
  const allowed = computed(() => !issue.value && !!draft.value && props.activeId === draft.value.row.id &&
    (draft.value.inbound ? props.canRecordCost : props.writable));
  const user = useUserStore();
  const showWarehouse = computed(() => open.value && allowed.value && user.hasPermission('basic:warehouse:query')
    && user.canViewField('financeMonthCost', 'warehouseName') && ['code', 'name'].every((key) => user.canViewField('basicWarehouse', key)));
  const references = useCostReferences(() => draft.value ? [draft.value.row] : [],
    () => draft.value?.change.book, () => open.value && allowed.value, 'detail');
  const original = computed(() => draft.value?.inbound ? draft.value.row.inboundAmount : draft.value?.row.price);
  const dirty = computed(() => !!draft.value && price.value != null && compareNumber(price.value, original.value) !== 0);
  let session = captureSession();
  let epoch = 0;
  function fill(change: Change, row: CostRow, warehouse: string, inbound: boolean) {
    draft.value = { change, row, inbound, caption: [warehouse, change.month, row.itemCode, row.batch].filter(Boolean).join(' · ') };
    price.value = original.value;
  }
  function showModal(change: Change, row: CostRow, warehouse: string, inbound: boolean) {
    if (!(inbound ? props.canRecordCost : props.writable) || saving.value || props.activeId !== row.id) return;
    session = captureSession();
    ++epoch;
    issue.value = '';
    fill(change, row, warehouse, inbound);
    open.value = true;
  }
  function cancel() {
    ++epoch;
    saving.value = false;
    issue.value = '';
    open.value = false;
    draft.value = undefined;
    price.value = undefined;
  }
  onScopeDispose(cancel);
  async function submit() {
    if (!allowed.value || !isCurrentSession(session) || !draft.value || saving.value || !dirty.value) return;
    const token = epoch;
    const current = () => token === epoch && open.value && isCurrentSession(session);
    saving.value = true;
    try {
      const { change, row, inbound } = draft.value;
      const pattern = inbound ? /^\d{1,20}(\.\d{1,2})?$/ : /^\d{1,12}(\.\d{1,4})?$/;
      if (!price.value || !pattern.test(price.value)) return message.warning(inbound ? '金额最多二十位整数、两位小数' : '单价最多十二位整数、四位小数');
      const entry = inbound ? { lotId: row.id, inboundAmount: price.value } : { lotId: row.id, price: price.value };
      await monthCostApi.adjust({ ...change, prices: [entry] });
      if (!current()) return;
      try {
        const latest = await props.refreshAfterSave(change, row.id);
        if (!current()) return;
        const after = latest.change;
        if (latest.row.id !== row.id || after.month !== change.month || after.book !== change.book || after.warehouseId !== change.warehouseId ||
          after.version == null || after.version <= change.version || after.stockVersion == null) throw new Error('无法核对盘点批次或版本');
        fill(after, latest.row, latest.warehouse, inbound);
        message.success(inbound ? '入库成本已保存' : '调价已保存');
      } catch (error) {
        if (!current()) return;
        issue.value = '已保存，但无法核对最新批次或盘点版本。请关闭后重新查询。';
        price.value = undefined;
        errorReporter.captureError(error);
      }
    } catch (error) {
      if (!current()) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) issue.value = '请求结果未知，请关闭后重新查询批次成本。';
      else if ([30038, 30002, 30005].includes(code)) issue.value = '盘点数据或权限已变化，请关闭后重新查询。';
    } finally {
      if (token === epoch) saving.value = false;
    }
  }
  defineExpose({ showModal, cancel });
</script>
<style scoped>
  .cost-field {
    overflow-wrap: anywhere;
  }
</style>

<style scoped>
  :deep(.ant-modal-footer) { text-align: left; }
</style>
