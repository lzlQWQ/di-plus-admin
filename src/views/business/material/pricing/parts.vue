<template>
  <a-modal open title="采购报价分项" :width="1150" :mask-closable="false" :closable="!saving" :keyboard="!saving" @cancel="close">
    <a-spin :spinning="busy">
      <div class="pricing-summary">
        <strong>{{ rule.materialName }} · {{ rule.supplierName }}</strong>
        <span>报价 {{ displayDecimal(rule.price) }} / {{ rule.unitName }}</span>
        <span v-if="total != null">分项参考合计 {{ total }}</span>
      </div>
      <a-alert
        class="pricing-hint"
        type="info"
        show-icon
        message="面纱、底纱按用量乘纱价计算。加工费含工序单价与计入损耗的材料费。其他项目直接填金额。保存分项不会修改采购单价。"
      />
      <div class="table-btn-block">
        <div class="table-operate-block">
          <template v-if="editable">
            <a-button v-for="(label, kind) in kinds" :key="kind" :disabled="!canAdd(kind)" @click="add(kind)">新增{{ label }}</a-button>
          </template>
          <RowSettings group="parts" :disabled="busy" />
        </div>
        <div class="table-setting-block">
          <TableOperator v-model="columns" :table-id="TABLE_ID_CONST.BUSINESS.MATERIAL_PRICING_PARTS" />
        </div>
      </div>
      <RecordTable
        row-key="localKey"
        size="small"
        bordered
        :columns="columns"
        :data-source="document.parts"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 400 }"
      >
        <template #bodyCell="{ column, record, text }">
          <RowCell v-if="column.dynamic" group="parts" :item="column.dynamic" :rows="[record]" :editable="editable && !busy" />
          <template v-else-if="column.dataIndex === 'remove'">
            <a-button type="link" danger :disabled="busy || !removable(record)" @click="remove(record)">移除</a-button>
          </template>
          <template v-else-if="column.dataIndex === 'kind'">{{ kindLabel(record) }}</template>
          <template v-else-if="column.dataIndex === 'amount'">{{ amount(record) ?? '—' }}</template>
          <template v-else-if="!relevant(record, column.dataIndex)">—</template>
          <template v-else-if="!editable || !writable(record, column.dataIndex)">{{ display(record, column.dataIndex, text) }}</template>
          <a-select
            v-else-if="column.dataIndex === 'processId'"
            v-model:value="record.processId"
            :disabled="busy"
            :options="processes"
            show-search
            option-filter-prop="label"
            style="width: 100%"
            placeholder="选择工序"
          />
          <PartnerSelect
            v-else-if="column.dataIndex === 'factoryId'"
            kind="factory"
            :value="record.factoryId"
            :label="record.factoryName"
            :disabled="busy"
            placeholder="选择加工厂"
            @pick="(row) => chooseFactory(record, row)"
          />
          <DecimalNumber
            v-else-if="numbers.includes(column.dataIndex)"
            v-model:value="record[column.dataIndex]"
            :min="0"
            :precision="8"
            :controls="false"
            :disabled="busy"
            style="width: 100%"
          />
          <a-input
            v-else
            v-model:value="record[column.dataIndex]"
            :maxlength="column.dataIndex === 'remark' ? 300 : column.dataIndex === 'name' ? 180 : 100"
            :disabled="busy"
          />
        </template>
      </RecordTable>
    </a-spin>
    <template #footer>
      <a-space class="footer">
        <a-button :disabled="saving" @click="close">关闭</a-button>
        <a-button v-if="editable" type="primary" :disabled="busy || !dirty" @click="save">保存分项</a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { computed, reactive, ref, watch, onMounted, onBeforeUnmount } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import Decimal from 'decimal.js';
  import { materialPricingApi as api } from '/@/api/business/material/pricing/pricing-api';
  import type { MaterialPricingVO, PartKind, PricingPart } from '/@/api/business/material/pricing/pricing-model';
  import { processOutsourceApi } from '/@/api/business/process/outsource/outsource-api';
  import { provideDesign } from '/@/components/business/design/page-design';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import { canReference } from '/@/components/business/partner/reference';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ rule: MaterialPricingVO }>();
  const emit = defineEmits<{ close: []; saved: [] }>();
  const session = captureSession(),
    user = useUserStore();
  const design = provideDesign('materialPricing', true);
  const extras = useRowColumns(design);
  type Part = PricingPart & { localKey: string };
  const document = reactive({ id: props.rule.id, version: props.rule.version, parts: [] as Part[] });
  let original: { parts: Part[] } = { parts: [] };
  const columns = ref<TableColumn[]>([]);
  const loading = ref(true),
    saving = ref(false),
    busy = computed(() => loading.value || saving.value);
  const processes = ref<{ value: string; label: string }[]>([]);
  const kinds = { FACE: '面纱', BACK: '底纱', WORK: '加工', OTHER: '其他' };
  const labels = {
    kind: '类别',
    code: '纱线编码',
    name: '纱线名称或项目',
    processId: '外发工序',
    factoryId: '加工厂',
    quantity: '用纱量',
    price: '单价或金额',
    materialCost: '材料费',
    lossRate: '损耗率（%）',
    amount: '分项金额',
    remark: '备注',
  };
  const keys = Object.keys(labels) as (keyof typeof labels)[];
  const numbers = ['quantity', 'price', 'materialCost', 'lossRate'];
  const kindLabel = (r: PricingPart) => (r.kind ? kinds[r.kind] : '—');
  const processVisible = () =>
    user.hasPermission('process:outsource:query') && ['name', 'code'].every((k) => user.canViewField('processOutsource', k));
  const view = (key: string) =>
    user.canViewField('materialPricingPart', key) && (key !== 'processId' || processVisible()) && (key !== 'factoryId' || canReference('factory'));
  const writable = (r: PricingPart, k: string) => k !== 'amount' && view(k) && user.canEditField('materialPricingPart' + (r.id ? '' : 'Create'), k);
  const editable = computed(
    () =>
      props.rule.status === 'DRAFT' &&
      user.hasPermission('material:pricing:update') &&
      user.hasPermission('material:pricing:adjust') &&
      user.canEditField('materialPricing', 'parts') &&
      view('kind') &&
      view('price')
  );
  provideRowSheet(
    () => document,
    (g) => g === 'parts' && editable.value,
    () => original
  );
  const dirty = computed(() => !loading.value && JSON.stringify(document.parts) !== JSON.stringify(original.parts));
  watch(
    () => [design.schema.value?.revision, editable.value],
    () => {
      columns.value = [
        ...keys
          .filter(view)
          .map((k) => ({ title: labels[k], dataIndex: k, width: ['name', 'factoryId', 'processId', 'remark'].includes(k) ? 215 : 136 })),
        ...extras.columns('parts'),
        ...(editable.value ? [{ title: '操作', dataIndex: 'remove', width: 90, fixed: 'right' }] : []),
      ];
    },
    { immediate: true }
  );
  function relevant(r: PricingPart, k: string) {
    if (['code', 'quantity'].includes(k)) return r.kind === 'FACE' || r.kind === 'BACK';
    if (['processId', 'factoryId', 'materialCost', 'lossRate'].includes(k)) return r.kind === 'WORK';
    return k !== 'name' || r.kind !== 'WORK';
  }
  function canAdd(kind: PartKind) {
    return (
      editable.value &&
      !busy.value &&
      document.parts.length < 100 &&
      ['kind', 'price', ...(kind === 'WORK' ? ['processId'] : kind === 'OTHER' ? ['name'] : ['name', 'quantity'])].every((k) => writable({}, k))
    );
  }
  let next = 0;
  function add(kind: PartKind) {
    if (canAdd(kind)) document.parts.push({ kind, localKey: 'new-' + ++next });
  }
  const removable = (r: PricingPart) => editable.value && (!r.id || keys.filter((k) => k !== 'amount').every((k) => writable(r, k)));
  function remove(r: Part) {
    if (removable(r)) document.parts = document.parts.filter((v) => v.localKey !== r.localKey);
  }
  function chooseFactory(r: Part, row?: { id: Id; name: string }) {
    if (!writable(r, 'factoryId') || busy.value) return;
    r.factoryId = row?.id;
    r.factoryName = row?.name;
  }
  function display(r: PricingPart, key: string, text?: string) {
    if (key === 'factoryId') return r.factoryName || '—';
    if (key === 'processId') return r.processName || '—';
    return numbers.includes(key) ? displayDecimal(text) : text || '—';
  }
  const Money = Decimal.clone({ precision: 60 });
  function amount(r: PricingPart) {
    if (!['kind', 'price', 'quantity', 'lossRate', 'materialCost', 'amount'].every(view) || r.price == null) return undefined;
    const price = new Money(r.price);
    const value =
      r.kind === 'WORK'
        ? price.plus(new Money(r.materialCost || 0).times(new Money(r.lossRate || 0).div(100).plus(1)))
        : price.times(r.quantity ?? 1);
    return value.toDecimalPlaces(8).toFixed();
  }
  const total = computed(() => {
    const values = document.parts.map(amount);
    if (!values.length || values.includes(undefined)) return undefined;
    return values.reduce<Decimal>((sum, v) => sum.plus(v!), new Money(0)).toFixed();
  });
  let mounted = true;
  onBeforeUnmount(() => {
    mounted = false;
  });
  onMounted(async () => {
    try {
      const [result] = await Promise.all([api.parts(document.id), design.refresh()]);
      if (!mounted || !isCurrentSession(session)) return;
      document.parts = result.data.map((r) => ({ ...r, localKey: String(r.id) }));
      original = { parts: JSON.parse(JSON.stringify(document.parts)) };
      if (editable.value && view('processId')) {
        const options = await processOutsourceApi.queryOptions({ onlyEnabled: true });
        if (mounted && isCurrentSession(session)) processes.value = options.data.map((v) => ({ value: String(v.value), label: v.label }));
      }
      loading.value = false;
    } catch (error) {
      if (mounted && isCurrentSession(session)) {
        errorReporter.captureError(error);
        emit('close');
      }
    }
  });
  function close() {
    if (saving.value) return;
    if (!dirty.value) return emit('close');
    Modal.confirm({ title: '放弃未保存的报价分项修改？', onOk: () => emit('close') });
  }
  async function save() {
    if (!editable.value || busy.value || !dirty.value || !isCurrentSession(session)) return;
    const issue = extras.missing(document, original, (g) => g === 'parts');
    if (issue) {
      message.warning(issue.message);
      return;
    }
    const rows = document.parts.map((r) => {
      const before = original.parts.find((o) => o.id && o.id === r.id);
      const patch: Record<string, unknown> = r.id ? { id: r.id } : {};
      for (const k of keys) if (writable(r, k) && relevant(r, k) && (r[k] ?? null) !== (before?.[k] ?? null)) patch[k] = r[k] ?? null;
      extras.patch('parts', r, before, patch);
      return patch;
    });
    saving.value = true;
    try {
      await api.updateParts({ id: document.id, version: document.version, rows });
      if (mounted && isCurrentSession(session)) {
        message.success('报价分项已保存');
        emit('saved');
      }
    } catch (error) {
      if (mounted && isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      saving.value = false;
    }
  }
</script>
<style scoped>
  .pricing-summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    overflow-wrap: anywhere;
  }
  .pricing-hint {
    margin-block: 12px;
  }
  .footer {
    display: flex;
    justify-content: flex-start;
    flex-wrap: wrap;
  }
</style>
