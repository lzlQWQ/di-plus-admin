<template>
  <RecordPanel
    ref="panel"
    :open="true"
    title="多框入库"
    :draft="draft"
    :change-labels="{ bizDate: '入库日期', code: '待扫框码', frames: '入库明细', remark: '共同备注' }"
    :tracking-ready="extra.ready.value"
    :dirty="dirty"
    :busy="saving"
    :save-changes="outcome ? undefined : save"
    save-label="保存草稿"
    @close="emit('close')"
  >
    <section class="frames">
      <RecordSection title="扫描辅料框码" hint="仅接收已整框检验合格的辅料。每框生成一张入库草稿，审核并过账后才增加库存。">
        <a-form layout="vertical" :model="draft" :disabled="saving || !ready" class="scan" @submit.prevent>
          <a-form-item label="入库日期" name="bizDate" required>
            <a-date-picker v-model:value="date" value-format="YYYY-MM-DD" />
          </a-form-item>
          <a-form-item label="供应商框码" name="code">
            <div class="reader">
              <a-input
                ref="input"
                v-model:value="code"
                allow-clear
                placeholder="扫描完整框码或输入后回车"
                @press-enter="scan"
              />
              <a-button :disabled="saving || !ready || rows.length >= limit" @click="scan()">加入</a-button>
            </div>
          </a-form-item>
          <a-form-item v-if="allowRemark" label="共同备注" name="remark" :required="remarkRequired" class="remark">
            <a-input v-model:value="remark" allow-clear :maxlength="1000" placeholder="填写后应用于本批所有入库草稿" />
          </a-form-item>
        </a-form>
        <a-alert v-if="problem" type="warning" show-icon :message="problem" />
        <InlineFields :unsaved="dirty" :disabled="saving || !ready" />
      </RecordSection>
      <RecordSection child title="入库明细" hint="日期和动态字段应用到每一框。可逐框选择库位，也可勾选同仓空白行，沿用首框的可用库位。">
        <RecordTable
          @column-visibility="rowAnchors.changed"
          ref="table"
          v-bind="list.table"
          :table-id="TABLE_ID_CONST.BUSINESS.INBOUND_FRAME_RECEIPTS"
          :columns="[...columns, ...frameReferences]"
          :data-source="rows"
          :pagination="false"
          size="small"
          row-key="barcode"
          bordered
          :scroll="{ x: 'max-content', y: 'max(230px, 42dvh)' }"
        >
          <template #action>
            <a-button :disabled="saving || !ready || !fillable.length" @click="applyFirstBin">沿用首框库位（{{ fillable.length }}）</a-button>
            <a-button danger :disabled="saving || !ready || !list.selected.length" @click="remove">移除所选</a-button>
            <a-button v-if="table?.hasQuery" :disabled="saving" @click="table.reset()">清除查排</a-button>
            <span>已扫 {{ rows.length }} / {{ limit }} 框，勾选 {{ list.selected.length }} 框</span>
            <span v-if="rows[0]?.bin">首框 {{ rows[0].barcode }} · {{ rows[0].bin }}</span>
          </template>
          <template #bodyCell="{ column, record }">
            <template v-if="column.dataIndex === 'barcode'">{{ record.barcode }}</template>
            <template v-else-if="column.dataIndex === 'quantity'">{{ displayDecimal(record.quantity) || '—' }}</template>
            <template v-else-if="column.dataIndex === 'source'">
              <a-typography-text v-if="record.error" type="danger">{{ record.error }}</a-typography-text>
              <template v-else>{{ record.source || '正在核对框码…' }}</template>
            </template>
            <template v-else-if="column.dataIndex === 'bin'">
              <a-select
                v-if="record.sourceId && !record.error"
                :value="record.binId"
                :options="selectOptions(record.bins)"
                :loading="record.loading"
                :disabled="saving || !ready"
                :filter-option="false"
                show-search
                placeholder="选择原仓库位"
                @search="(term: string) => searchBins(record, term)"
                @dropdown-visible-change="(open: boolean) => toggleBins(record, open)"
                @change="(id: Id) => chooseBin(record, id)"
              >
                <template #option="{ value, label }">
                  <ReferenceOption :label="label" :detail="activeFrame === record.barcode ? binText(record, value) : ''" />
                </template>
              </a-select>
            </template>
          </template>
        </RecordTable>
      </RecordSection>
    </section>
    <template #footer="{ close }">
      <a-space wrap>
        <a-button :disabled="saving" @click="close">{{ outcome ? '关闭' : '取消' }}</a-button>
        <SavedBatchResult v-if="outcome" kind="Inbound" :result="outcome" @saved="emit('reloadList', $event)" />
        <a-button v-else type="primary" :disabled="!ready || !rows.length || pending" :loading="saving" @click="save">保存草稿</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import ReferenceOption from '../reference-option.vue';
  import { referenceText, selectOptions, supplyReference, useSupplyColumns } from '../references';
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
  import dayjs from 'dayjs';
  import Decimal from 'decimal.js';
  import { message } from 'ant-design-vue';
  import { supplyApi, type SupplyOption } from '/@/api/business/supply/supply-api';
  import { labels } from '/@/api/business/supply/supply-meta';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { useRecordList } from '/@/components/framework/record-list';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import type { Id } from '/@/types/id';
  import SavedBatchResult from '../saved-batch.vue';
  import { savedBatch, uncertain, unknownIssue, type SavedBatch } from '../saved-record';

  interface Frame {
    barcode: string;
    source?: string;
    sourceId?: Id;
    sourceReference?: Id;
    quantity?: string;
    binId?: Id;
    bin?: string;
    bins: SupplyOption[];
    error?: string;
    loading: boolean;
    request: number;
  }
  const props = defineProps<{ allowed: boolean; remarkWritable?: boolean }>();
  const emit = defineEmits<{ close: []; reloadList: [id?: Id] }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const outcome = ref<SavedBatch>();
  const api = supplyApi('Inbound');
  const extra = useInlineFields('supplyInbound');
  const limit = 30;
  const session = captureSession();
  const today = dayjs().format('YYYY-MM-DD');
  const date = ref<string | null>(today);
  const code = ref('');
  const remark = ref('');
  const remarkRequired = computed(() => !!extra.design.schema.value?.appearance.requiredFields?.includes('remark'));
  const allowRemark = computed(() => props.remarkWritable && (remarkRequired.value || extra.design.shown('remark')));
  const rows = ref<Frame[]>([]);
  const input = shallowRef<{ focus: () => void }>();
  const table = shallowRef<{ hasQuery: boolean; reset: () => void }>();
  const saving = ref(false);
  const pending = computed(() => rows.value.some(row => row.loading));
  const dirty = computed(() => !outcome.value && (!!rows.value.length || !!code.value || !!remark.value || date.value !== today || extra.dirty.value));
  const draft = computed(() => ({
    bizDate: date.value, code: code.value, remark: remark.value, frames: rows.value.map(({ barcode, binId }) => ({ barcode, binId })),
  }));
  const columns = [
    { dataIndex: 'barcode', title: '供应商框码', width: 172, configurable: false },
    { dataIndex: 'source', title: '辅料检验来源', width: 282, headerValue: (row: Frame) => row.error || row.source || '正在核对框码…' },
    { dataIndex: 'quantity', title: '整框数量', width: 124, headerValue: (row: Frame) => displayDecimal(row.quantity), headerCompare: compareNumber },
    { dataIndex: 'bin', title: '入库库位', width: 210, configurable: false },
  ];
  const problem = computed(() => {
    if (remarkRequired.value && !allowRemark.value) return '公司要求填写入库备注，请核对备注新增权限。';
    if (['materialBarcode', 'inboundMode'].some(key => !extra.design.shown(key))) return '公司已隐藏框码或入库方式，请核对页面设置。';
    return '';
  });
  const ready = computed(() => !outcome.value && props.allowed && extra.ready.value && !extra.problem.value && !problem.value);
  const rowAnchors = useReferenceAnchors();
  const frameReferences = useSupplyColumns<Frame>(() => rows.value, [
    { source: 'supplyAccessoryQuality', label: '辅料检验', slot: 'sourceId', enabled: () => ready.value && rowAnchors.visible('source'),
      id: row => !row.error && row.sourceId === row.sourceReference ? row.sourceReference : undefined },
    { source: 'basicLocation', label: '入库库位', slot: 'binId', enabled: () => ready.value && rowAnchors.visible('bin'),
      id: row => !row.error && row.sourceId ? row.binId : undefined },
  ]);
  const activeFrame = ref<string>();
  const binOptions = useSupplyColumns<SupplyOption>(
    () => rows.value.find(row => row.barcode === activeFrame.value && !row.error && row.sourceId)?.bins ?? [],
    [{ source: 'basicLocation', label: '入库库位', slot: 'binId', enabled: () => ready.value && !!activeFrame.value, id: row => row.value }], 'list');
  const binText = (row: Frame, value: string) => referenceText(binOptions.value, row.bins.find(item => item.value === value));
  function toggleBins(row: Frame, open: boolean) {
    if (open) {
      activeFrame.value = row.barcode;
      void searchBins(row, '');
    } else if (activeFrame.value === row.barcode) activeFrame.value = undefined;
  }
  const list = useRecordList<Frame>(() => rows.value, { key: row => row.barcode, disabled: () => saving.value || !ready.value });
  let mounted = true;
  const active = () => mounted && props.allowed && isCurrentSession(session);
  onBeforeUnmount(() => { mounted = false; });
  onMounted(async () => {
    await extra.load();
    await nextTick();
    if (active()) input.value?.focus();
  });

  function remove() {
    if (saving.value || !ready.value || !active() || !list.selected.length) return;
    const selected = new Set(list.selected.map(row => row.barcode));
    rows.value = rows.value.filter(row => !selected.has(row.barcode));
    list.clear();
    list.locate(undefined);
  }

  function chooseBin(row: Frame, id: Id) {
    const bin = row.bins.find(item => item.value === id);
    if (!bin || saving.value || !ready.value || !active() || !rows.value.includes(row)) return;
    row.binId = bin.value;
    row.bin = bin.label;
  }

  // 库位主键全局唯一，名称相同不能推断同仓。待返回查询不补填，已填写和被过滤的行也不改。
  const fillable = computed(() => {
    const id = rows.value[0]?.binId;
    return id ? list.selected.filter(row =>
      !row.binId && !row.loading && !row.error && row.sourceId && row.bins.some(bin => bin.value === id)
    ) : [];
  });
  function applyFirstBin() {
    const id = rows.value[0]?.binId;
    if (!id || saving.value || !ready.value || !active() || !fillable.value.length) return;
    for (const row of fillable.value) chooseBin(row, id);
    list.clear();
  }

  async function searchBins(row: Frame, keyword: string) {
    if (!row.sourceId || saving.value || !active()) return;
    const token = ++row.request;
    row.loading = true;
    try {
      const { data } = await api.options('binId', { parent: row.sourceId, keyword: keyword.trim() || undefined });
      if (!active() || token !== row.request || !rows.value.includes(row)) return;
      // 搜索只替换这一框的候选，已选项不能退回主键文本。
      const selected = row.bins.find(bin => bin.value === row.binId);
      row.bins = selected && !data.some(bin => bin.value === selected.value) ? [selected, ...data] : data;
      if (!keyword && !row.bins.length) row.error = '原仓没有可用库位，请移除并核对仓库';
    } catch (error) {
      if (active() && token === row.request && rows.value.includes(row)) {
        errorReporter.captureError(error);
        if (!row.bins.length) row.error = '库位查询失败，请移除后重扫';
      }
    } finally {
      if (token === row.request) row.loading = false;
    }
  }

  // 收到回车立即按原顺序占行，连续扫码的查询结果即使先后颠倒也不覆盖其他框。
  async function scan(event?: KeyboardEvent) {
    if (event?.isComposing || saving.value || !ready.value || !active()) return;
    const barcode = code.value.trim();
    if (!barcode || barcode.length > 100) return void message.warning('请扫描完整框码，最长 100 个字符');
    if (rows.value.length >= limit) return void message.warning('每次最多入库 30 框');
    code.value = '';
    input.value?.focus();
    if (rows.value.some(row => row.barcode === barcode)) return void message.warning('该框已加入，请勿重复扫码');
    table.value?.reset();
    rows.value.push({ barcode, bins: [], loading: true, request: 0 });
    const row = rows.value[rows.value.length - 1];
    try {
      const { data } = await api.options('sourceId', { keyword: barcode, inboundMode: 'FRAME' });
      if (!active() || !rows.value.includes(row)) return;
      const source = data[0];
      if (data.length !== 1 || !source.value || !source.remaining || !new Decimal(source.remaining).gt(0)) {
        row.error = data.length > 1 ? '匹配多张检验单，请核对来源' : '无可入库的整框，请核对框码、检验和占用';
        return;
      }
      if (rows.value.some(other => other.sourceId === source.value)) {
        row.error = '检验来源重复，请移除此行';
        return;
      }
      row.sourceId = source.value;
      const link = supplyReference('Inbound', 'sourceId', source.value, source);
      row.sourceReference = link?.source === 'supplyAccessoryQuality' ? link.id : undefined;
      row.source = source.label;
      row.quantity = source.remaining;
      await searchBins(row, '');
    } catch (error) {
      if (active() && rows.value.includes(row)) {
        errorReporter.captureError(error);
        row.error = '框码查询失败，请移除后重扫';
      }
    } finally {
      if (!row.request) row.loading = false;
    }
  }

  async function save() {
    if (saving.value || !ready.value || pending.value || !active()) return;
    if (!date.value || !rows.value.length || code.value.trim()) return void message.warning('请填写日期并先将框码加入明细');
    if (remarkRequired.value && !remark.value.trim()) return void message.warning('请填写共同备注');
    if (table.value?.hasQuery) {
      table.value.reset();
      return void message.warning('已恢复扫码顺序，请核对所有框后再保存');
    }
    const restore = panel.value?.captureScroll?.();
    saving.value = true;
    let submitted = false;
    try {
      if (!extra.validate()) return;
      const commands = [];
      for (const [index, row] of rows.value.entries()) {
        const { sourceId, binId, quantity, barcode } = row;
        const prefix = '第 ' + (index + 1) + ' 框，';
        if (row.error || !sourceId || !quantity || !binId || !row.bins.some(bin => bin.value === binId))
          return void message.warning(prefix + (row.error || '请选择入库库位'));
        const values = {
          bizDate: date.value, inboundMode: 'FRAME', sourceId, binId, materialBarcode: barcode, quantity,
          ...(allowRemark.value && remark.value.trim() ? { remark: remark.value.trim() } : {}),
        };
        const violation = mainViolation(extra.design.schema.value?.appearance, values, undefined, key => Object.hasOwn(values, key));
        if (violation) return void message.warning(prefix + labels[violation.key] + '，' + violation.message);
        commands.push(extra.attach({ values }));
      }
      submitted = true;
      const result = await api.frameReceipts(commands);
      if (!active()) return;
      outcome.value = savedBatch(result?.data, commands.length);
      if (!outcome.value.issue) message.success('已生成 ' + commands.length + ' 张采购入库草稿');
    } catch (error) {
      if (!active()) return;
      errorReporter.captureError(error);
      if (!submitted || !uncertain(error)) return false;
      outcome.value = { ids: [], issue: unknownIssue };
    } finally {
      saving.value = false;
    }
    await nextTick();
    if (!active()) return false;
    panel.value?.resetChanges?.();
    await restore?.();
    if (!active()) return false;
    emit('reloadList');
    return !outcome.value?.issue;
  }
</script>

<style scoped>
  .frames { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--record-section-gap, 16px); }
  .scan { display: grid; grid-template-columns: minmax(0, 180px) minmax(0, 1fr); gap: 12px; }
  .reader { display: flex; gap: 8px; }
  .remark { grid-column: 1 / -1; }
  .ant-picker, .ant-select { width: 100%; }
  .ant-form-item { margin-bottom: 12px; }
  @container (max-width: 510px) { .scan { grid-template-columns: minmax(0, 1fr); gap: 0; } }
</style>
