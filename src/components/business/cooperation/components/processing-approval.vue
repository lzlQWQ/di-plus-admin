<template>
  <a-modal
    v-if="permitted"
    open
    :title="'确认审核 · ' + title"
    :width="issue ? 'min(1220px, 96vw)' : 'min(520px, 96vw)'"
    :mask-closable="false"
    :closable="!busy"
    :keyboard="!busy"
    :body-style="{ maxHeight: '70dvh', overflow: 'auto' }"
    @cancel="cancel"
  >
    <a-space direction="vertical" class="approval" :size="12">
      <small v-if="sourceSummary" class="source-summary">{{ sourceSummary }}</small>
      <div v-if="plan.inKind">
        <a-space v-if="job.kind === 'material' && canView(job.kind, 'noNeedIn')" wrap class="skip">
          本次免入库
          <BooleanSelect v-model:value="skip" aria-label="本次免入库" :disabled="busy || !allowSkip" placeholder="否" />
          <a-typography-text v-if="!allowSkip" type="danger">【无修改权限】</a-typography-text>
        </a-space>
        <p v-if="skip">本次不生成入库单{{ plan.rawFromIn ? '，也不触发入库领料' : '' }}。</p>
        <template v-else>
          <p>{{ configs[plan.inKind].title }} · {{ result(plan.approveIn, plan.postIn) }}</p>
          <EntryField :kind="plan.inKind" :row="inbound" field="warehouseId" label="加工入库仓库" :readonly="busy" @change="setInbound" />
          <ReferenceSummary :kind="plan.inKind" field="warehouseId" :row="inbound" :enabled="permitted && !skip" />
        </template>
      </div>
      <template v-if="issue">
        <div>
          <p>加工领料 · {{ result(plan.approveOut, plan.postOut) }}</p>
          <span class="note">按原料类别和仓库分别生成领料单。暂不领用的行留空。分仓或分批时点「拆分批次」。选好仓库和批次后，点「自动分配」按原行号补齐当前用料的空白数量，保留手填值。其他用料的专供批次和会形成循环加工的批次不可选。</span>
        </div>
        <div class="table-btn-block">
          <div class="table-operate-block">
            <a-button :disabled="busy || !list.single" @click="split">拆分批次</a-button>
            <a-button :disabled="busy || !list.single" @click="allocate">自动分配</a-button>
            <a-button :disabled="busy || !list.targets.length" @click="clearPicks">清空所选</a-button>
            <a-button v-if="table?.hasQuery" :disabled="busy" @click="table.reset()">清空筛选</a-button>
          </div>
          <div class="table-setting-block">
            <TableOperator
              :key="columnKey"
              :table-id="TABLE_ID_CONST.BUSINESS.COOPERATION_PROCESSING_PICK"
              :model-value="columns"
              :show-fullscreen="false"
              :refresh="refresh"
              @update:model-value="setColumns"
              @columns-state="referenceSettingsChanged"
            />
          </div>
        </div>
        <a-empty v-if="!columns.length" description="请在列设置中恢复已隐藏的列" />
        <RecordTable
          v-else
          ref="table"
          v-bind="list.table"
          row-key="key"
          :columns="personalListColumns"
          :data-source="picks"
          :local-value="cell"
          :local-page="localPage"
          @query-change="queryChanged"
          @local-rows="syncRows"
          :pagination="false"
          :loading="busy"
          size="small"
          bordered
          :scroll="{ x: 'max-content', y: 'min(40dvh, 450px)' }"
          @rows-change="showRows"
        >
          <template #bodyCell="{ column, record }">
            <EntryField
              v-if="column.dataIndex === 'warehouseId'"
              :kind="record.raw.kind"
              :row="record"
              :readonly="busy"
              field="warehouseId"
              label="领料仓库"
              @change="(id?: string, option?: Option) => changeWarehouse(record, id, option)"
            />
            <EntryField
              v-else-if="column.dataIndex === 'stockId'"
              :kind="record.raw.kind"
              :row="record"
              :warehouse="record.warehouseId"
              :readonly="busy"
              field="stockId"
              label="库存批次"
              @change="(id?: string, option?: Option) => changeStock(record, id, option)"
            />
            <DecimalNumber
              v-else-if="column.dataIndex === 'quantity'"
              v-model:value="record.quantity"
              aria-label="本次领用量"
              :controls="false"
              :disabled="busy"
              :min="0"
            />
            <template v-else>{{ cell(record, column.dataIndex) }}</template>
          </template>
        </RecordTable>
        <div v-if="hasPages" class="query-table-page">
          <a-pagination
            :total="matched.length"
            :current="page"
            :page-size="size"
            :page-size-options="PAGE_SIZE_OPTIONS"
            :show-total="showTableTotal"
            show-size-changer
            show-quick-jumper
            @change="switchPage"
          />
        </div>
      </template>
    </a-space>
    <template #footer>
      <a-space wrap class="approval">
        <a-button :disabled="busy" @click="cancel">取消</a-button>
        <a-button type="primary" :loading="busy" @click="submit">{{ skip && !issue ? '确认审核' : '确认审核并生成' }}</a-button>
        <span v-if="issue" class="note">匹配 {{ matched.length }} / {{ picks.length }} 行，全部已选 {{ selectedLots }} 批</span>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import { allowed, canView, configs, type Option } from '/@/api/business/cooperation/cooperation-api';
  import ReferenceSummary from './reference-summary.vue';
  import { referenceText, useCooperationFields, useProjection } from '../references';
  import { displayDecimal } from '/@/lib/decimal';
  import { compareNumber } from '/@/components/business/design/row-columns';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { useDetailPage } from '/@/components/business/design/detail-page';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import EntryField from '/@/components/business/cooperation/components/entry-field.vue';
  import {
    allocateMaterial,
    buildApproval,
    canGenerate,
    canSkipReceipt,
    maxPicks,
    type ApprovalJob,
    type PickRow,
  } from '/@/components/business/cooperation/components/processing-approval';

  const props = defineProps<{ job: ApprovalJob }>();
  const { job } = props;
  const plan = computed(() => job.plan);
  const title = computed(() => (canView(job.kind, 'number') && job.row.number) || configs[job.kind].title);
  const skip = ref<boolean | undefined>(false);
  const allowSkip = computed(() => canSkipReceipt(job.kind, plan.value));
  const issue = computed(() => plan.value.raws.length > 0 && !(skip.value && plan.value.rawFromIn));
  const permitted = computed(() => allowed(job.kind, job.row, 'approve') && canGenerate(job.kind, job.plan) && (!skip.value || allowSkip.value));
  watch(permitted, (value) => {
    if (!value) job.cancel();
  });
  const result = (approve: boolean, post: boolean) => (post ? '自动审核并过账' : approve ? '自动审核，待过账' : '生成草稿');
  const busy = ref(false);
  const inbound = ref<{ warehouseId?: string; warehouseName?: string }>({});
  const picks = ref<PickRow[]>([]);
  const selectedLots = computed(() => picks.value.filter((p) => p.stockId).length);
  const dirty = computed(() => skip.value || !!inbound.value.warehouseId || picks.value.some((p) => p.warehouseId || p.stockId || p.quantity));
  const { detailTable: table, localPage, matched, page, size, hasPages, switchPage, queryChanged, syncRows, reveal } = useDetailPage(picks);
  const initial = computed(() => [
    { dataIndex: 'index', title: '行号', width: 96 },
    { dataIndex: 'kind', title: '类别', width: 100 },
    { dataIndex: 'material', title: '用料', width: 198 },
    ...(plan.value.raws.some((r) => canView(r.kind, 'spec')) ? [{ dataIndex: 'spec', title: '规格', width: 120 }] : []),
    { dataIndex: 'remaining', title: '用料剩余', width: 130, headerCompare: compareNumber },
    { dataIndex: 'warehouseId', title: '领料仓库', width: 196 },
    { dataIndex: 'stockId', title: '库存批次', width: 210 },
    { dataIndex: 'available', title: '批次可用', width: 132, headerCompare: compareNumber },
    { dataIndex: 'quantity', title: '本次领用量', width: 156, headerCompare: compareNumber },
  ]);
  const columns = ref(initial.value);
  const sourceFields = useProjection<typeof job.row>({
    source: configs[job.kind].resource, label: configs[job.kind].title, slot: 'approvalSource',
    rows: () => [job.row], id: row => row.id,
    enabled: () => permitted.value && canView(job.kind, 'number') && !!job.row.number,
  });
  const sourceSummary = computed(() => referenceText(sourceFields.value, job.row));
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => displayColumns.value,
  );
  const shown = (key: string) => permitted.value && issue.value && referenceVisible(key);
  const materialFields = useCooperationFields<PickRow>({
    kind: 'material', fields: ['materialId'], rows: () => picks.value, visible: () => shown('material'),
    subject: row => canView(row.raw.kind, 'materialId')
      ? { materialId: row.raw.materialId, accessoryFlag: row.raw.kind === 'accessoryissue' } : undefined,
  });
  const pickFields = (['warehouseId', 'stockId'] as const).map(key => useProjection<PickRow>({
    source: key === 'warehouseId' ? 'basicWarehouse' : 'supplyInventory',
    label: key === 'warehouseId' ? '领料仓库' : '库存批次', slot: 'pick_' + key,
    rows: () => picks.value, enabled: () => shown(key),
    id: row => canView(row.raw.kind, key) ? row[key] : undefined,
  }));
  const displayColumns = computed(() => [...columns.value, ...materialFields.value, ...pickFields.flatMap(group => group.value)]);
  const columnKey = computed(() => initial.value.map((col) => col.dataIndex).join(','));
  function setColumns(next: typeof initial.value) {
    columns.value = permittedColumns(next, (item) => initial.value.some((col) => col.dataIndex === item.dataIndex));
    if (!columns.value.length) visible.value = [];
  }
  watch(columnKey, () => setColumns(initial.value));
  const visible = ref<PickRow[]>([]);
  const list = useRecordList(() => visible.value, { key: (row) => row.key, disabled: () => busy.value, open: () => {} });
  const showRows = (rows: PickRow[]) => (visible.value = rows);
  let serial = 0;
  function createRow(raw: PickRow['raw']) {
    return { key: raw.sourceLineId + '/' + ++serial, raw, materialId: raw.materialId, sourceLineId: raw.sourceLineId };
  }
  watch(
    plan,
    (value) => {
      inbound.value = {};
      skip.value = false;
      picks.value = value.raws.map(createRow);
      reveal(0);
      list.clear();
      list.locate(undefined);
    },
    { immediate: true }
  );
  function cell(row: PickRow, field: string) {
    switch (field) {
      case 'index':
        return picks.value.indexOf(row) + 1;
      case 'kind':
        return row.raw.kind === 'fabricissue' ? '面料' : '辅料';
      case 'material':
        return row.raw.materialLabel;
      case 'spec':
        return (canView(row.raw.kind, 'spec') && row.raw.spec) || '—';
      case 'remaining':
        return displayDecimal(row.raw.quantity);
      case 'warehouseId':
        return row.warehouseName || '—';
      case 'stockId':
        return row.stockName || '—';
      case 'available':
        return displayDecimal(row.available);
      case 'quantity':
        return displayDecimal(row.quantity);
    }
  }
  let confirmation: ReturnType<typeof Modal.confirm> | undefined;
  function confirm(title: string, run: () => void) {
    if (busy.value || confirmation) return;
    confirmation = Modal.confirm({
      title,
      okText: '确认',
      cancelText: '取消',
      onOk: () => {
        if (!busy.value && permitted.value) run();
      },
      afterClose: () => {
        confirmation = undefined;
      },
    });
  }
  onBeforeUnmount(() => confirmation?.destroy());
  function cancel() {
    if (busy.value) return;
    if (dirty.value) confirm('放弃本次仓库和批次选择并中止审核？', job.cancel);
    else job.cancel();
  }
  function split() {
    const row = list.single;
    if (!row || busy.value) return;
    if (picks.value.length - plan.value.raws.length >= maxPicks - 1) return message.warning('一次最多领用 500 个批次');
    const next = createRow(row.raw);
    const index = picks.value.indexOf(row);
    if (index < 0) return;
    picks.value.splice(index + 1, 0, next);
    reveal(index + 1);
    list.clear();
    list.locate(next.key);
  }
  function allocate() {
    const row = list.single;
    if (!row || busy.value || confirmation || !issue.value || !permitted.value || !canGenerate(job.kind, job.plan)) return;
    if (['warehouseId', 'stockId', 'quantity', 'remaining', 'available'].some((key) => !columns.value.some((col) => col.dataIndex === key)))
      return message.warning('请在列设置中恢复仓库、批次、用料剩余、批次可用和本次领用量');
    if (matched.value.length !== picks.value.length) {
      reveal(0);
      return message.warning('已清除筛选，请核对全部领料行后再自动分配');
    }
    const result = allocateMaterial(plan.value, picks.value, row.raw.sourceLineId);
    if (typeof result === 'string') return message.warning(result);
    for (const change of result.changes) change.row.quantity = change.quantity;
    const summary = '已为当前用料填入 ' + result.changes.length + ' 行';
    const shortfall = result.remaining !== '0' ? '，尚缺 ' + result.remaining : '';
    const unused = result.unused ? '，另有 ' + result.unused + ' 行未分配，请清空多余行或调整数量' : '';
    if (shortfall || unused) message.warning(summary + shortfall + unused);
    else message.success(summary + '，请核对后审核');
  }
  function clearPicks() {
    const targets = new Set(list.targets);
    if (!targets.size || busy.value) return;
    confirm('清空所选行的仓库、批次和领用量？', () => {
      const keep = new Set(picks.value.filter((r) => !targets.has(r)).map((r) => r.raw.sourceLineId));
      picks.value = picks.value.flatMap((row) => {
        if (!targets.has(row)) return [row];
        if (keep.has(row.raw.sourceLineId)) return [];
        keep.add(row.raw.sourceLineId);
        return [createRow(row.raw)];
      });
      list.clear();
    });
  }
  function setInbound(id?: string, option?: Option) {
    inbound.value = { warehouseId: id, warehouseName: option?.label };
  }
  function changeWarehouse(row: PickRow, id?: string, option?: Option) {
    if (row.warehouseId === id || busy.value) return;
    const change = () => {
      row.warehouseId = id;
      row.warehouseName = option?.label;
      changeStock(row);
    };
    if (row.stockId) confirm('换仓将清空本行库存批次和领用量，继续吗？', change);
    else change();
  }
  function changeStock(row: PickRow, id?: string, option?: Option) {
    if (row.stockId !== id) row.quantity = undefined;
    row.stockId = id;
    row.stockName = option?.label;
    row.available = typeof option?.available === 'string' ? option.available : undefined;
  }
  async function reload() {
    busy.value = true;
    try {
      await job.reload();
    } catch {
      message.warning('加工计划刷新失败，请重新审核');
      job.cancel();
    } finally {
      busy.value = false;
    }
  }
  function refresh() {
    if (busy.value) return;
    if (dirty.value) confirm('刷新用料将清空本次仓库和批次选择，继续吗？', reload);
    else void reload();
  }
  async function submit() {
    if (!permitted.value || busy.value || confirmation) return;
    if (issue.value && ['warehouseId', 'stockId', 'quantity'].some((key) => !columns.value.some((col) => col.dataIndex === key)))
      return message.warning('请在列设置中恢复领料仓库、库存批次和本次领用量，核对后再审核');
    if (issue.value && matched.value.length !== picks.value.length) {
      reveal(0);
      return message.warning('已清除筛选，请核对全部领料行后再审核');
    }
    busy.value = true;
    try {
      const input = buildApproval(plan.value, inbound.value.warehouseId, picks.value, skip.value);
      if (typeof input === 'string') {
        const failed = /^第 (\d+) 行/.exec(input);
        reveal(failed ? Number(failed[1]) - 1 : 0);
        message.warning(input);
        return;
      }
      await job.submit(input);
    } finally {
      busy.value = false;
    }
  }
</script>
<style scoped>
  .source-summary {
    color: var(--di-secondary);
    overflow-wrap: anywhere;
  }
  .skip {
    margin-bottom: 12px;
  }
  .approval,
  .ant-input-number {
    width: 100%;
    min-width: 0;
  }
  .note {
    color: var(--di-secondary);
  }
  p {
    margin-bottom: 8px;
    font-weight: 600;
  }
  .table-btn-block {
    margin-bottom: 0;
  }
</style>
