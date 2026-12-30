<template>
  <a-modal
    :open="!editor?.open"
    :title="number ? '加工进度 · ' + number : '加工进度'"
    :mask-closable="false"
    width="min(1200px,96vw)"
    :style="{ top: '4dvh' }"
    :body-style="{ maxHeight: '72dvh', overflow: 'auto' }"
    @cancel="emit('close')"
  >
    <small v-if="sourceSummary" class="source-summary">{{ sourceSummary }}</small>
    <div class="table-btn-block">
      <div class="table-operate-block">
        <a-radio-group v-model:value="mode" button-style="solid" :disabled="busy" aria-label="明细类型">
          <a-radio-button value="BOM">用料 BOM</a-radio-button>
          <a-radio-button value="OUTPUT">加工产出</a-radio-button>
        </a-radio-group>
      </div>
      <div class="table-setting-block">
        <TableOperator
          :table-id="TABLE_ID_CONST.BUSINESS.COOPERATION_MATERIAL_PROGRESS"
          :model-value="columns"
          :refresh="load"
          @update:model-value="setColumns"
          @columns-state="referenceSettingsChanged"
        />
      </div>
    </div>
    <p v-if="selectable">选中同类用料转采购，可在采购单中减少本次采购量。保存草稿后占用额度。</p>
    <p v-else-if="mode === 'OUTPUT'">按产出行核对加工数量、工价及收货进度。</p>
    <a-alert v-if="failure" type="error" show-icon :message="failure" />
    <RecordTable
      v-if="shown.length"
      :key="mode"
      ref="table"
      row-key="id"
      :columns="personalListColumns"
      :data-source="rows"
      :custom-row="list.customRow"
      :row-selection="selection"
      :loading="loading"
      :scroll="{ x: 'max-content', y: 'min(45dvh,460px)' }"
      :local-value="localValue"
      size="small"
      bordered
      :pagination="false"
      @rows-change="showRows"
    >
      <template #bodyCell="{ column, record }">{{ localValue(record, column.dataIndex) ?? '—' }}</template>
      <template #emptyText>暂无可见明细，请检查当前单据或筛选条件</template>
    </RecordTable>
    <a-empty v-else description="请核对当前明细的字段权限或列设置" />
    <div class="query-table-page">
      <span>共 {{ shown.length ? visible.length : 0 }} 行</span>
      <a-button v-if="table?.hasQuery" type="link" @click="table.reset()">清空明细筛选</a-button>
      <span v-if="selectable && list.targets.length && !destination">请选择同类、有可采购量且具备转单权限的用料</span>
    </div>
    <template #footer>
      <a-space wrap>
        <a-button @click="emit('close')">关闭</a-button>
        <a-button v-if="selectable" type="primary" :disabled="!destination || busy" :loading="starting" @click="generate">
          {{ destination === 'accessoryPurchase' ? '转辅料采购' : destination === 'fabricPurchase' ? '转面料采购' : '转采购' }}（{{
            list.targets.length
          }}）
        </a-button>
      </a-space>
    </template>
  </a-modal>
  <OrderForm v-if="target" :key="target" ref="editor" :kind="target" :navigation="{}" @saved="purchaseSaved" />
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import OrderForm from '/@/components/business/order/form.vue';
  import { can, canView } from '/@/api/business/cooperation/cooperation-api';
  import { processingProgress, type ProcessingLine, type Progress } from '/@/api/business/cooperation/processing-api';
  import { referenceText, useCooperationFields, useProjection } from '../references';
  import { canPurchase, processingTarget, purchaseLine, type Purchase } from '/@/components/business/cooperation/components/processing';
  import { resolveMaterials } from '/@/components/business/cooperation/components/processing-archive';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ id: Id }>();
  const emit = defineEmits<{ close: [] }>();
  const user = useUserStore();
  const mode = ref<ProcessingLine['lineType']>('BOM');
  const progress = ref<Progress>(),
    loading = ref(false),
    starting = ref(false),
    failure = ref('');
  const table = ref<{ hasQuery: boolean; reset: () => void }>();
  const editor = ref<InstanceType<typeof OrderForm>>(),
    target = ref<Purchase>();
  const busy = computed(() => loading.value || starting.value || !!editor.value?.open);
  const view = (field: string) => canView('material', field);
  const allowed = () => can('material', 'progress') && view('lines') && view('status');
  const number = computed(() => (view('number') ? progress.value?.number : undefined));
  const rows = computed(() => (allowed() ? progress.value?.lines?.filter((row) => row.lineType === mode.value) ?? [] : []));
  const fields = [
    ['materialName', '面辅料', 225],
    ['accessoryFlag', '类别', 84],
    ['spec', '规格', 116],
    ['quantity', '计划数量', 122],
    ['reservedQty', '待领', 110],
    ['issuedQty', '已领', 110],
    ['returnedQty', '已退', 110],
    ['purchasedQty', '已转采购', 126],
    ['availablePurchaseQty', '可采购', 128],
    ['price', '加工工价（元）', 142],
    ['receivedQty', '已收', 110],
  ] as const;
  const initial = fields
    .filter(([key]) => view(['materialName', 'accessoryFlag'].includes(key) ? 'materialId' : key))
    .map(([dataIndex, title, width]) => ({ dataIndex, title, width }));
  const columns = ref(initial);
  const shown = computed(() =>
    columns.value.filter(
      ({ dataIndex }) =>
        !(['price', 'receivedQty'].includes(dataIndex) && mode.value === 'BOM') &&
        !(['reservedQty', 'issuedQty', 'returnedQty', 'purchasedQty', 'availablePurchaseQty'].includes(dataIndex) && mode.value === 'OUTPUT')
    )
  );
  const readable = () => !editor.value?.open && !loading.value && !failure.value && allowed();
  const sourceFields = useProjection<Progress>({
    source: 'cooperationMaterial', label: '物料加工单', slot: 'progressSource',
    rows: () => progress.value ? [progress.value] : [], enabled: () => readable() && !!number.value,
    id: row => row.id === props.id ? row.id : undefined,
  });
  const sourceSummary = computed(() => progress.value && referenceText(sourceFields.value, progress.value));
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => displayColumns.value,
  );
  const materialFields = useCooperationFields<ProcessingLine>({
    kind: 'material', fields: ['materialId'], rows: () => rows.value,
    visible: () => readable() && referenceVisible('materialName') && shown.value.some(column => column.dataIndex === 'materialName'),
  });
  const displayColumns = computed(() => [...shown.value, ...materialFields.value]);
  function setColumns(next: typeof initial) {
    columns.value = permittedColumns(next, (col) => initial.some((item) => item.dataIndex === col.dataIndex));
    table.value?.reset();
    list.clear();
    list.locate(undefined);
  }
  function localValue(row: ProcessingLine, key: string) {
    if (key === 'accessoryFlag') return row[key] == null ? '—' : row[key] ? '辅料' : '面料';
    const value = row[key as keyof ProcessingLine];
    return key === 'price' || key.endsWith('Qty') || key === 'quantity' ? displayDecimal(value) : value;
  }
  const visible = ref<ProcessingLine[]>([]);
  function showRows(value: ProcessingLine[]) {
    visible.value = value;
  }
  const list = useRecordList(() => visible.value, { disabled: () => busy.value, open: () => {} });
  const selectable = computed(
    () =>
      mode.value === 'BOM' &&
      !!number.value &&
      !!shown.value.length &&
      (canPurchase(user, 'fabricPurchase') || canPurchase(user, 'accessoryPurchase'))
  );
  const selection = computed(() =>
    selectable.value
      ? {
          ...list.table.rowSelection,
          getCheckboxProps: (row: ProcessingLine) => {
            const kind = processingTarget(row);
            return { disabled: busy.value || !kind || !canPurchase(user, kind) };
          },
        }
      : undefined
  );
  const destination = computed(() => {
    const first = list.targets[0];
    const kind = first && processingTarget(first);
    return selectable.value && kind && canPurchase(user, kind) && list.targets.every((row) => processingTarget(row) === kind) ? kind : undefined;
  });
  const session = captureSession();
  let epoch = 0;
  const current = (token: number) => token === epoch && isCurrentSession(session) && allowed();
  let refreshPending = false;
  function purchaseSaved() {
    // 采购单原地保存时进度窗仍在后台。退出采购单再读取最终占用量，避免漏刷或打断连续编辑。
    if (busy.value) refreshPending = true;
    else void load();
  }
  watch(busy, (active) => {
    if (!active && refreshPending) {
      refreshPending = false;
      void load();
    }
  });
  async function load() {
    if (busy.value || !current(epoch)) return;
    const token = ++epoch;
    progress.value = undefined;
    failure.value = '';
    loading.value = true;
    list.clear();
    list.locate(undefined);
    try {
      const { data } = await processingProgress(props.id);
      if (!current(token)) return;
      if (data.id !== props.id || data.status !== 'APPROVED') {
        failure.value = '加工单状态已改变，请关闭并刷新列表';
        return;
      }
      progress.value = data;
    } catch {
      if (current(token)) failure.value = '加工进度读取失败，请刷新后重试';
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  async function generate() {
    const kind = destination.value;
    if (!kind || busy.value || !current(epoch) || !number.value) return;
    const origin = number.value;
    const selected = list.targets;
    const token = ++epoch;
    const active = () => current(token) && destination.value === kind && number.value === origin;
    starting.value = true;
    failure.value = '';
    try {
      const materials = await resolveMaterials(selected, (row) => ({ id: row.materialId!, accessory: !!row.accessoryFlag }), active);
      if (!materials || !active()) return;
      const lines = selected.map((row, i) => purchaseLine(user, kind, row, origin, materials[i]));
      target.value = kind;
      await nextTick();
      if (active()) await editor.value?.startFromProcessing(lines);
    } catch (error) {
      if (active()) failure.value = error instanceof Error ? error.message : '请刷新加工进度后重试';
    } finally {
      if (token === epoch) starting.value = false;
    }
  }
  watch(mode, () => {
    list.clear();
    list.locate(undefined);
  });
  onMounted(load);
  onBeforeUnmount(() => ++epoch);
</script>
<style scoped>
  .source-summary {
    display: block;
    margin-bottom: 8px;
    color: var(--di-secondary);
    overflow-wrap: anywhere;
  }
  .table-btn-block,
  .query-table-page {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  p {
    margin: 10px 0;
    color: var(--di-secondary);
  }
</style>
