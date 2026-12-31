<template>
  <a-modal open title="采购报价分项" :width="1150" :mask-closable="false" :closable="!saving" :keyboard="!saving" @cancel="close">
    <div ref="container">
      <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
      <a-spin v-else :spinning="busy">
        <div v-if="readable" class="pricing-summary">
          <strong v-if="summary">{{ summary }}</strong>
          <span
            >报价 {{ displayDecimal(activeRule.price) }}<template v-if="pricing.view('unitName') && activeRule.unitName"> / {{ activeRule.unitName }}</template></span
          >
          <span v-if="total != null">分项参考合计 {{ total }}</span>
        </div>
        <ReferenceValues v-if="activeRule.materialId && activeRule.accessoryFlag != null"
          :source="activeRule.accessoryFlag ? 'materialAccessory' : 'materialItem'" :label="activeRule.accessoryFlag ? '当前辅料' : '当前面料'"
          :enabled="readable && pricing.view('materialId') && pricing.material(activeRule.accessoryFlag)" :id="activeRule.materialId" inline />
        <ReferenceValues v-if="activeRule.supplierId" source="partnerSupplier" label="当前供应商"
          :enabled="readable && pricing.view('supplierId')" :id="activeRule.supplierId" inline />
        <a-alert
          class="pricing-hint"
          type="info"
          show-icon
          message="面纱、底纱按用量乘纱价计算。加工费含工序单价与计入损耗的材料费。其他项目直接填金额。保存分项不会修改采购单价。"
        />
        <RecordTable
          @column-visibility="rowAnchors.changed"
          v-if="readable"
          ref="partsTable"
          :table-id="TABLE_ID_CONST.BUSINESS.MATERIAL_PRICING_PARTS"
          row-key="localKey"
          size="small"
          bordered
          :columns="columns"
          :data-source="document.parts"
          :pagination="false"
          :scroll="{ x: 'max-content', y: 400 }"
        >
          <template #action>
            <template v-if="editable">
              <a-button v-for="(label, kind) in kinds" :key="kind" :disabled="!canAdd(kind)" @click="add(kind)">新增{{ label }}</a-button>
            </template>
            <a-button v-if="partsTable?.hasQuery" @click="partsTable.reset()">重置筛选与排序</a-button>
            <RowSettings group="parts" :disabled="busy || dirty" />
          </template>
          <template #bodyCell="{ column, record }">
            <span v-if="column.dataIndex === 'position'">{{ rowNumber(record) }}</span>
            <RowCell v-else-if="column.dynamic" group="parts" :item="column.dynamic" :rows="[record]" :editable="editable && !busy" />
            <template v-else-if="column.dataIndex === 'remove'">
              <a-button type="link" danger :disabled="busy || !removable(record)" @click="remove(record)">移除</a-button>
            </template>
            <template
              v-else-if="column.dataIndex === 'kind' || !relevant(record, column.dataIndex) || !editable || !writable(record, column.dataIndex)"
            >
              {{ display(record, column.dataIndex) }}
            </template>
            <a-select
              v-else-if="column.dataIndex === 'processId'"
              v-model:value="record.processId"
              :disabled="busy"
              :options="processOptions(record)"
              show-search
              option-filter-prop="label"
              style="width: 100%"
              placeholder="选择工序"
              @dropdown-visible-change="pickingProcess = $event"
            >
              <template #option="{ label, value }">
                {{ label }}
                <small v-for="column in processOptionsRefs.columns.value" :key="column.key" class="reference-option">
                  {{ column.title }} {{ column.companyDisplay({ value }) }}
                </small>
              </template>
            </a-select>
            <PartnerSelect
              v-else-if="column.dataIndex === 'factoryId'"
              kind="factory"
              :value="record.factoryId"
              :label="factoryLabel(record)"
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
    </div>
    <template #footer>
      <a-space class="footer">
        <a-button :disabled="saving" @click="close">关闭</a-button>
        <a-button v-if="editable" type="primary" :disabled="busy || !dirty" @click="save">保存分项</a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, reactive, ref, shallowRef, nextTick, onMounted, onBeforeUnmount } from 'vue';
  import { captureScroll } from '/@/components/framework/record-panel/scroll';
  import { message } from 'ant-design-vue';
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import Decimal from 'decimal.js';
  import { materialPricingApi as api } from '/@/api/business/material/pricing/pricing-api';
  import type { MaterialPricingVO, PartKind, PricingPart } from '/@/api/business/material/pricing/pricing-model';
  import { processOutsourceApi } from '/@/api/business/process/outsource/outsource-api';
  import { provideDesign } from '/@/components/business/design/page-design';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { useSourceRowNumber } from '/@/components/business/design/detail-page';
  import { pricingAccess } from '/@/components/business/material/pricing/rules';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import { canReference } from '/@/components/business/partner/reference';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import type { RecordTableHandle } from '/@/components/framework/record-list';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { toId, type Id } from '/@/types/id';

  const props = defineProps<{ rule: MaterialPricingVO }>();
  const emit = defineEmits<{ close: []; saved: [id: Id] }>();
  const activeRule = shallowRef(props.rule);
  const container = ref<HTMLElement>();
  const blocked = ref('');
  const session = captureSession(),
    user = useUserStore();
  const design = provideDesign('materialPricing', true);
  const extras = useRowColumns(design);
  type Part = PricingPart & { localKey: string };
  const document = reactive({ id: props.rule.id, version: props.rule.version, parts: [] as Part[] });
  let original: { parts: Part[] } = { parts: [] };
  const partsTable = ref<RecordTableHandle>();
  const rowNumber = useSourceRowNumber(computed(() => document.parts));
  const pricing = pricingAccess(user);
  const readable = computed(() => pricing.can('query') && ['parts', 'status', 'price'].every(pricing.view));
  const summary = computed(() =>
    [pricing.view('materialId') && activeRule.value.materialName, pricing.view('supplierId') && activeRule.value.supplierName].filter(Boolean).join(' · ')
  );
  const loading = ref(true),
    saving = ref(false),
    busy = computed(() => loading.value || saving.value);
  const processes = ref<{ value: Id; label: string }[]>([]);
  const processLabels = computed(() => new Map(processes.value.map((item) => [item.value, item.label])));
  function processOptions(row: PricingPart) {
    if (!row.processId || processLabels.value.has(row.processId)) return processes.value;
    return [{ value: row.processId, label: row.processName || '原工序（当前不可选）', disabled: true }, ...processes.value];
  }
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
      readable.value &&
      !blocked.value &&
      activeRule.value.status === 'DRAFT' &&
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
  const dirty = computed(() => !loading.value && !blocked.value && draftValue(document.parts) !== draftValue(original.parts));
  const pickingProcess = ref(false);
  const processOptionsRefs = useReferenceFields<{ value: Id }>({
    source: 'processOutsource', slot: 'processOptions', label: '工序', view: 'list',
    rows: () => processes.value, id: (row) => row.value,
    enabled: () => pickingProcess.value && editable.value && view('processId'),
  });
  const rowAnchors = useReferenceAnchors();
  const processRefs = useReferenceFields<Part>({
    source: 'processOutsource', slot: 'process', label: '当前外发工序', view: 'detail',
    rows: () => document.parts, id: (row) => row.kind === 'WORK' ? row.processId : undefined,
    enabled: () => readable.value && !blocked.value && view('kind') && view('processId') && rowAnchors.visible('processId'),
  });
  const factoryRefs = useReferenceFields<Part>({
    source: 'partnerFactory', slot: 'factory', label: '当前加工厂', view: 'detail',
    rows: () => document.parts, id: (row) => row.kind === 'WORK' ? row.factoryId : undefined,
    enabled: () => readable.value && !blocked.value && view('kind') && view('factoryId') && rowAnchors.visible('factoryId'),
  });
  const columns = computed(() => [
    { title: '行号', dataIndex: 'position', width: 66, fixed: 'left', headerQuery: false },
    ...keys.filter(view).map((k) => ({
      title: labels[k],
      dataIndex: k,
      width: ['name', 'factoryId', 'processId', 'remark'].includes(k) ? 215 : 136,
      configurable: !editable.value || !['kind', 'price', 'name', 'quantity', 'processId'].includes(k),
      customCell: () => ({ 'data-field': k }),
      headerValue: (row: Part) => display(row, k),
      headerCompare: numbers.includes(k) || k === 'amount' ? compareNumber : undefined,
    })),
    ...extras.columns('parts').map((column) => ({ ...column, customCell: () => ({ 'data-field': column.dataIndex }) })),
    ...processRefs.columns.value,
    ...factoryRefs.columns.value,
    ...(editable.value ? [{ title: '操作', dataIndex: 'remove', width: 90, fixed: 'right', headerQuery: false }] : []),
  ]);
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
  function reveal(at: number, field: string) {
    const part = document.parts[at];
    if (!part) return;
    partsTable.value?.reset();
    void partsTable.value?.focusRow(part.localKey, field);
  }
  function add(kind: PartKind) {
    if (!mounted || !isCurrentSession(session) || !canAdd(kind)) return;
    document.parts.push({ kind, localKey: 'new-' + ++next });
    reveal(document.parts.length - 1, kind === 'WORK' ? 'processId' : 'name');
  }
  const removable = (r: PricingPart) => editable.value && (!r.id || keys.filter((k) => k !== 'amount').every((k) => writable(r, k)));
  function remove(r: Part) {
    if (!busy.value && removable(r)) document.parts = document.parts.filter((v) => v.localKey !== r.localKey);
  }
  const factoryLabels = reactive(new Map<Id, string>());
  function factoryLabel(row: PricingPart) {
    return row.factoryId ? factoryLabels.get(row.factoryId) || row.factoryName : undefined;
  }
  function chooseFactory(r: Part, row?: { id: Id; name: string; code?: string }) {
    if (!editable.value || !writable(r, 'factoryId') || busy.value || !document.parts.includes(r)) return;
    if (row) factoryLabels.set(row.id, [row.code, row.name].filter(Boolean).join(' · '));
    r.factoryId = row?.id;
    r.factoryName = row?.name;
  }
  function display(r: PricingPart, key: keyof typeof labels) {
    if (!relevant(r, key)) return '—';
    if (key === 'kind') return kindLabel(r);
    if (key === 'amount') return amount(r) ?? '—';
    if (key === 'factoryId') return factoryLabel(r) || '—';
    if (key === 'processId') return r.processId ? processLabels.value.get(r.processId) || r.processName || '原工序（当前不可选）' : '—';
    return numbers.includes(key) ? displayDecimal(r[key]) : r[key] || '—';
  }
  const Money = Decimal.clone({ precision: 60 });
  function amount(r: PricingPart) {
    if (!['kind', 'price', 'quantity', 'lossRate', 'materialCost', 'amount'].every(view) || r.price == null) return undefined;
    if ((r.kind === 'FACE' || r.kind === 'BACK') && r.quantity == null) return undefined;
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
  const current = () => mounted && props.rule.id === document.id && isCurrentSession(session);
  function fill(rows: PricingPart[]) {
    factoryLabels.clear();
    document.parts = rows.map((r) => ({ ...r, localKey: r.id ?? 'loaded-' + ++next }));
    original = { parts: JSON.parse(JSON.stringify(document.parts)) };
  }
  function lock(reason: string) {
    blocked.value = reason;
    fill([]);
    processes.value = [];
  }
  onBeforeUnmount(() => {
    mounted = false;
  });
  onMounted(async () => {
    if (!readable.value) return emit('close');
    try {
      const [result] = await Promise.all([api.parts(document.id), design.refresh()]);
      if (!mounted || !isCurrentSession(session)) return;
      fill(result.data);
      if (editable.value && view('processId')) {
        const options = await processOutsourceApi.queryOptions({ onlyEnabled: true });
        if (!mounted || !isCurrentSession(session)) return;
        processes.value = options.data.map((v) => ({ value: toId(v.value), label: v.label }));
      }
      loading.value = false;
    } catch (error) {
      if (mounted && isCurrentSession(session)) {
        errorReporter.captureError(error);
        emit('close');
      }
    }
  });
  async function close() {
    if (saving.value) return;
    if (!dirty.value) return emit('close');
    const decision = await confirmChanges(['采购报价分项'], editable.value && !busy.value);
    if (!mounted || !isCurrentSession(session) || saving.value) return;
    if (decision === 'discard') emit('close');
    else if (decision === 'save' && (await save())) emit('close');
  }
  async function save() {
    if (!mounted || !editable.value || busy.value || !dirty.value || !isCurrentSession(session)) return;
    for (const [at, row] of document.parts.entries()) {
      const missing = (['name', 'quantity', 'processId', 'price'] as const).find(
        (key) => relevant(row, key) && writable(row, key) && (!row[key]?.trim() || (key === 'quantity' && compareNumber(row.quantity, 0) !== 1))
      );
      if (missing) {
        reveal(at, missing);
        message.warning('报价分项第 ' + (at + 1) + ' 行' + (missing === 'quantity' ? '用纱量须大于零' : '请填写' + labels[missing]));
        return;
      }
    }
    const issue = extras.missing(document, original, (g) => g === 'parts');
    if (issue) {
      reveal(issue.index, issue.code);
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
    const restore = captureScroll(container.value);
    try {
      await api.updateParts({ id: document.id, version: document.version, rows });
      if (!current()) return;
      try {
        // 保存分项会更新父级版本。先取版本再取行，避免用更新的版本覆盖并发修改过的明细。
        if (!readable.value) throw new Error();
        const { data: rule } = await api.queryDetail(document.id);
        if (!current()) return;
        if (!readable.value || rule?.id !== document.id || !Number.isSafeInteger(rule.version) || rule.version < document.version || rule.price == null)
          throw new Error();
        const { data } = await api.parts(document.id);
        if (!current()) return;
        if (!readable.value || !Array.isArray(data) || data.some((part) => !part.id)) throw new Error();
        activeRule.value = rule;
        document.version = rule.version;
        fill(data);
        message.success('报价分项已保存');
      } catch {
        if (!current()) return;
        lock('报价分项已保存，未能读取最新资料，请关闭后重新打开核对');
      }
      emit('saved', document.id);
      await nextTick();
      if (current() && !blocked.value) await restore().catch((error) => errorReporter.captureError(error));
      return current() && !blocked.value;
    } catch (error) {
      if (!current()) return;
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) lock('保存结果未知，请关闭后刷新核对');
      else if ([30002, 30005, 30038].includes(code)) lock('数据或权限已变化，请关闭后重新查询');
      errorReporter.captureError(error);
    } finally {
      saving.value = false;
    }
  }
</script>
<style scoped>
  .reference-option {
    display: block;
    color: var(--di-secondary);
    overflow-wrap: anywhere;
    white-space: normal;
  }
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
