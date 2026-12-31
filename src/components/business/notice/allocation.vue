<template>
  <div v-if="view('allocations')" ref="panel" class="allocation" data-change-field="allocations">
    <template v-if="editable">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-radio-group v-model:value="manual" button-style="solid" aria-label="配库方式" :disabled="busy || pendingScan">
            <a-radio-button :value="false">自动配库</a-radio-button>
            <a-radio-button v-if="canPick" :value="true">手工选批</a-radio-button>
          </a-radio-group>
        </div>
        <span v-if="manual" class="progress" role="status">已配齐 {{ plan.completed }} / {{ lines.length }} 行</span>
      </div>
      <template v-if="!manual">
        <p class="note">点击「配库」后按可用量从大到小分配批次。配库只预占库存，领料过账后才扣减实存。</p>
        <a-alert v-if="entries.length" type="warning" show-icon message="自动配库将忽略手工填写的数量，切回手工选批可继续编辑。" />
      </template>
    </template>
    <RecordTable
      @column-visibility="overviewAnchors.changed"
      v-if="showOverview"
      ref="overviewTable"
      :table-id="TABLE_ID_CONST.BUSINESS.NOTICE_ALLOCATION_OVERVIEW"
      class="overview"
      aria-label="通知明细"
      row-key="id"
      size="small"
      bordered
      :columns="overviewDisplayColumns"
      :data-source="overview"
      :custom-row="overviewRow"
      :pagination="false"
      :scroll="{ x: 'max-content', y: 'clamp(124px, 21dvh, 260px)' }"
    >
      <template #action>
        <strong>通知明细（{{ lines.length }}）</strong>
        <span class="note">{{ pendingScan ? '请先处理或清空待配批号，再切换明细' : manual ? '选择一行分配库存批次' : '选择一行查看配库记录' }}</span>
        <a-button v-if="overviewTable?.hasQuery" @click="overviewTable.reset()">重置表头</a-button>
      </template>
      <template #bodyCell="{ column, record, text }">
        <a-tag v-if="column.dataIndex === 'state'" :color="record.state === '已配齐' ? 'success' : record.state === '待配' ? 'warning' : 'error'">
          {{ record.state }}
        </a-tag>
        <span v-else-if="column.numeric" :class="{ excess: column.dataIndex === 'difference' && record.state === '超配' }">{{
          displayDecimal(text)
        }}</span>
        <span v-else>{{ text || '—' }}</span>
      </template>
      <template #emptyText>未匹配通知明细，请调整表头筛选条件</template>
    </RecordTable>
    <template v-if="canPick && manual">
      <a-form class="search" @submit="load">
        <strong class="current" aria-live="polite">{{ currentLabel }}</strong>
        <a-input v-model:value.trim="keyword" :maxlength="100" :disabled="busy" allow-clear placeholder="批次关键字" aria-label="批次关键字" />
        <a-button html-type="submit" :disabled="busy" :loading="loading"><SearchOutlined />查询</a-button>
        <a-button :disabled="busy || loading" @click="resetSearch">重置</a-button>
      </a-form>
      <template v-if="scanning && write('scanCode', true)">
        <div class="search">
          <a-textarea
            v-model:value="codes"
            :disabled="busy"
            :auto-size="{ minRows: 2, maxRows: 4 }"
            aria-label="待配批号"
            placeholder="每行一个批号，可连续扫码或粘贴一列"
            allow-clear
          />
          <a-button :disabled="busy || loading || failed || !pendingScan" @click="scan">按扫码顺序配库</a-button>
        </div>
        <p class="note">仅在当前查询结果中精确匹配。按可用量依次分配，最后一批最多取待配量。批号重复或无法匹配时整批保留待核对。</p>
      </template>
      <p v-else class="note">补齐仅使用查询结果中未填写的批次。切换明细或查询会保留已填数量。</p>
      <p v-if="plan.issue && entries.length" class="review" role="status">{{ issueText }}</p>
      <a-alert v-if="failed" type="error" show-icon message="批次读取失败，请重新查询。" />
      <a-alert v-else-if="lots.length >= 100" type="info" show-icon message="单次最多返回 100 批，可输入关键字缩小范围。" />
      <RecordTable
        @column-visibility="stockAnchors.changed"
        :table-id="TABLE_ID_CONST.NOTICE_PICK[kind]"
        :key="lineId"
        row-key="value"
        size="small"
        bordered
        :loading="loading"
        :columns="stockDisplayColumns"
        :data-source="available"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'max(176px, 100dvh - 690px)' }"
      >
        <template #action>
          <strong>可用批次</strong>
          <a-button :disabled="busy || loading || failed || !lots.length || pendingScan" @click="fill">补齐本行</a-button>
          <a-button :disabled="busy || loading || !selected.size" @click="clear">清空本行</a-button>
          <a-checkbox v-if="write('scanCode', true)" v-model:checked="scanning" :disabled="busy || pendingScan">批量扫码</a-checkbox>
        </template>
        <template #bodyCell="{ column, record, text }">
          <DecimalNumber
            v-if="column.dataIndex === 'quantity'"
            :value="text"
            :disabled="busy || loading || failed"
            :aria-label="'本次分配 ' + record.label"
            :controls="false"
            placeholder="未分配"
            @update:value="edit(record.value, $event)"
          />
          <a-input
            v-else-if="column.tag"
            :aria-label="column.title"
            :value="record[column.dataIndex]"
            :maxlength="64"
            :disabled="busy || loading || failed || !record.quantity"
            :placeholder="column.dataIndex === 'scanCode' ? '扫描批号' : '先输入数量'"
            @update:value="tag(record.value, column.dataIndex, $event)"
          />
          <span v-else>{{ column.dataIndex === 'label' ? text : displayDecimal(text) }}</span>
        </template>
        <template #emptyText>{{ loading ? '正在读取批次' : '未找到可用批次，请核对发料仓和库存' }}</template>
      </RecordTable>
    </template>
    <RecordTable
      @column-visibility="historyAnchors.changed"
      v-else-if="!editable && historyColumns.length"
      ref="historyTable"
      :table-id="TABLE_ID_CONST.NOTICE_HISTORY[kind]"
      row-key="key"
      size="small"
      bordered
      :columns="historyDisplayColumns"
      :data-source="visibleHistory"
      :pagination="false"
      :scroll="{ x: 'max-content', y: showOverview ? 'max(180px, 100dvh - 590px)' : 'max(240px, 100dvh - 450px)' }"
    >
      <template #action>
        <strong class="current" aria-live="polite">{{ currentLabel || '全部' }} · 配库记录（{{ visibleHistory.length }}）</strong>
        <a-button v-if="showOverview && lineId" :disabled="busy" @click="lineId = ''">查看全部记录</a-button>
        <a-button v-if="historyTable?.hasQuery" @click="historyTable.reset()">重置表头</a-button>
      </template>
      <template #bodyCell="{ column, text, record }">
        <span v-if="column.dataIndex === 'allocatedQuantity'">{{ displayDecimal(text) }}</span>
        <router-link v-else-if="column.dataIndex === 'targetIdLabel' && text && record.targetLink" :to="record.targetLink">{{ text }}</router-link>
        <span v-else>{{ text || '—' }}</span>
      </template>
      <template #emptyText>{{ visibleHistory.length ? '未匹配配库记录，请调整表头筛选条件' : '暂无配库记录' }}</template>
    </RecordTable>
  </div>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, nextTick, ref, watch, onBeforeUnmount } from 'vue';
  import Decimal from 'decimal.js';
  import { SearchOutlined } from '@ant-design/icons-vue';
  import { message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import { masterRow } from '/@/components/framework/record-list/master-row';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { noticeApi } from '/@/api/business/notice/notice-api';
  import type { Kind, Notice, NoticeOption, AllocationInput, LotTag } from '/@/api/business/notice/notice-model';
  import { allocationPlan, fillLine, scanLine } from './allocation-plan';
  import { useAccess, lotTags, titles, independent } from './access';

  const props = defineProps<{ kind: Kind; notice: Notice; busy: boolean; active?: boolean }>();
  const panel = ref<HTMLElement>();
  type LocalTable = { hasQuery: boolean; reset: () => void };
  const overviewTable = ref<LocalTable>();
  const historyTable = ref<LocalTable>();
  const { allowed, view, write, source, canViewTarget } = useAccess(props.kind);
  const editable = computed(() => view('allocations') && allowed(props.notice, 'allocate'));
  const canPick = computed(() => editable.value && ['lines', 'demand', 'quantity', 'remaining', 'lotId', 'allocatedQuantity'].every(view));
  const lines = computed(() => (view('lines') ? props.notice.lines ?? [] : []));
  const canSeeDemand = computed(() => view('demand') && source(props.notice.sourceType));
  const historyColumns = computed(() =>
    [
      { field: 'demand', dataIndex: 'demandLabel', title: '来源行', width: 220 },
      { field: 'materialId', dataIndex: 'materialIdLabel', title: '物料', width: 200 },
      { field: 'lotId', dataIndex: 'lotIdLabel', title: '库存批次', width: 240 },
      { field: 'allocatedQuantity', dataIndex: 'allocatedQuantity', title: '配库数量', width: 145, align: 'right' },
      { field: 'unit', dataIndex: 'unit', title: '单位', width: 100 },
      ...lotTags.map((field) => ({ field, dataIndex: field, title: titles[field], width: 150 })),
      { field: 'targetId', dataIndex: 'targetIdLabel', title: '领料单号', width: 210 },
    ]
      .filter(
        ({ field }) =>
          view(field) && (field !== 'targetId' || canViewTarget(props.notice.sourceType)) && (field !== 'demand' || source(props.notice.sourceType))
      )
      .map((column) => ({
        ...column,
        ...detailHeader(column.dataIndex === 'allocatedQuantity', (row: object) => Reflect.get(row, column.dataIndex)),
      }))
  );
  const history = computed(() => {
    const byId = new Map(lines.value.map((line) => [line.id, line]));
    const fields = new Set(historyColumns.value.map((column) => column.field));
    const tags = lotTags.filter((key) => fields.has(key));
    return (props.notice.allocations ?? []).map((row, index) => {
      const line = byId.get(row.lineId);
      return {
        key: fields.has('lotId') && row.lotId ? row.lineId + '/' + row.lotId : 'allocation-' + index,
        lineId: row.lineId,
        lotId: fields.has('lotId') ? row.lotId : undefined,
        materialId: fields.has('materialId') ? line?.materialId : undefined,
        targetId: fields.has('targetId') ? row.targetId : undefined,
        demandLabel: fields.has('demand') ? line?.demandLabel : undefined,
        materialIdLabel: fields.has('materialId') ? line?.materialIdLabel : undefined,
        unit: fields.has('unit') ? line?.unit : undefined,
        lotIdLabel: fields.has('lotId') ? row.lotIdLabel : undefined,
        ...Object.fromEntries(tags.map((key) => [key, row[key]])),
        allocatedQuantity: fields.has('allocatedQuantity') ? row.allocatedQuantity : undefined,
        targetIdLabel: fields.has('targetId') ? row.targetIdLabel : undefined,
        targetLink:
          row.targetId && fields.has('targetId')
            ? {
                path:
                  independent(props.notice.sourceType)
                    ? '/business/stock/otherout/list'
                    : props.notice.sourceType === 'plan'
                    ? '/business/supply/issue/list'
                    : '/business/cooperation/' + props.kind + (props.notice.sourceType === 'process' ? 'pick' : 'issue') + '/list',
                query: { usageId: row.targetId },
              }
            : undefined,
      };
    });
  });

  const pickColumns = computed(() =>
    [
      { dataIndex: 'label', title: '库存批次', width: 230 },
      { dataIndex: 'remaining', title: '可用量', width: 126, align: 'right' },
      { dataIndex: 'others', title: '其他行已配', width: 135, align: 'right' },
      { dataIndex: 'quantity', title: '本次分配', width: 164, configurable: false },
      ...lotTags.filter((key) => write(key, true)).map((key) => ({ dataIndex: key, title: titles[key], width: 160, tag: true })),
    ].map((column) => ({
      ...column,
      ...detailHeader(['quantity', 'remaining', 'others'].includes(column.dataIndex), (row: object) => Reflect.get(row, column.dataIndex)),
    }))
  );
  const manual = ref(false);
  const scanning = ref(false);
  const codes = ref('');
  const pendingScan = computed(() => scanning.value && write('scanCode', true) && !!codes.value.trim());
  const lineId = ref<Id>('');
  const keyword = ref('');
  const entries = ref<AllocationInput[]>([]);
  const labels = ref(new Map<Id, string>());
  const limits = ref(new Map<Id, string | undefined>());
  const lots = ref<NoticeOption[]>([]);
  const loading = ref(false);
  const failed = ref(false);
  const plan = computed(() => allocationPlan(lines.value, entries.value, limits.value));
  const issueText = computed(() => {
    const issue = plan.value.issue;
    if (!issue) return '';
    const index = lines.value.findIndex(({ id }) => id === issue.lineId);
    return (index < 0 ? '' : '第 ' + (index + 1) + ' 行，') + issue.reason;
  });
  const current = computed(() => lines.value.find((line) => line.id === lineId.value));
  const selected = computed(() => new Map(entries.value.filter((row) => row.lineId === lineId.value).map((row) => [row.lotId, row])));
  const overviewColumns = computed(() => [
    { dataIndex: 'idx', title: '行号', width: 58, fixed: 'left', headerQuery: false },
    ...[
      { field: 'materialId', dataIndex: 'materialIdLabel', title: '物料', width: 195 },
      { field: 'spec', dataIndex: 'spec', title: '规格', width: 120 },
      { field: 'color', dataIndex: 'color', title: '颜色', width: 105 },
      { field: 'quantity', dataIndex: 'quantity', title: '通知量', width: 118, numeric: true },
      { field: 'allocatedQuantity', dataIndex: 'allocatedQuantity', title: '已配量', width: 118, numeric: true },
      { field: 'allocatedQuantity', dataIndex: 'difference', title: '差额', width: 118, numeric: true },
      { field: 'unit', dataIndex: 'unit', title: '单位', width: 96 },
      { field: 'allocatedQuantity', dataIndex: 'state', title: '配库状态', width: 116 },
      { field: 'demand', dataIndex: 'demandLabel', title: '来源行', width: 205 },
      { field: 'lineRemark', dataIndex: 'lineRemark', title: '明细备注', width: 175 },
    ]
      .filter(({ field }) => (field === 'demand' ? canSeeDemand.value : view(field)))
      .map((column) => ({
        ...column,
        align: column.numeric ? 'right' : 'left',
        ...detailHeader(!!column.numeric, (row: object) => Reflect.get(row, column.dataIndex)),
      })),
  ]);
  const showOverview = computed(
    () =>
      lines.value.length > 0 && overviewColumns.value.length > 1 && (editable.value ? manual.value && canPick.value : historyColumns.value.length > 0)
  );
  const visibleHistory = computed(() =>
    showOverview.value && lineId.value ? history.value.filter((row) => row.lineId === lineId.value) : history.value
  );
  // 历史批次可能没有库存查看权。按通知行归集实际配库量，不依赖批号，且不将来源的可通知量当作差额。
  const Qty = Decimal.clone({ precision: 40 });
  const historyTotals = computed(() => {
    const totals = new Map<Id, Decimal | null>();
    if (!view('allocatedQuantity')) return totals;
    for (const { lineId, allocatedQuantity } of props.notice.allocations ?? []) {
      const total = totals.get(lineId);
      totals.set(lineId, total === null || !allocatedQuantity ? null : (total ?? new Qty(0)).plus(allocatedQuantity));
    }
    return totals;
  });
  const overview = computed(() => {
    const fields = new Set(overviewColumns.value.map((column) => column.dataIndex));
    const totals = manual.value ? plan.value.totals : historyTotals.value;
    return lines.value.map((line, index) => {
      const id = line.id ?? '';
      const quantity = fields.has('quantity') ? line.quantity : undefined;
      const total = totals.get(id);
      const allocatedQuantity = fields.has('allocatedQuantity') && total !== null ? total?.toFixed() ?? '0' : undefined;
      const difference =
        !quantity || !allocatedQuantity
          ? undefined
          : manual.value
          ? plan.value.remaining.get(id)
          : new Qty(quantity).minus(allocatedQuantity).toFixed();
      return {
        id,
        idx: index + 1,
        materialId: fields.has('materialIdLabel') ? line.materialId : undefined,
        materialIdLabel: fields.has('materialIdLabel') ? line.materialIdLabel : undefined,
        spec: fields.has('spec') ? line.spec : undefined,
        color: fields.has('color') ? line.color : undefined,
        unit: fields.has('unit') ? line.unit : undefined,
        demandLabel: fields.has('demandLabel') ? line.demandLabel : undefined,
        lineRemark: fields.has('lineRemark') ? line.lineRemark : undefined,
        quantity,
        allocatedQuantity,
        difference,
        state: !fields.has('state')
          ? undefined
          : !difference
          ? '待核对'
          : difference === '0'
          ? '已配齐'
          : difference.startsWith('-')
          ? '超配'
          : '待配',
      };
    });
  });
  const currentLabel = computed(() => {
    const row = overview.value.find((item) => item.id === lineId.value);
    return row ? ['第 ' + row.idx + ' 行', row.materialIdLabel, row.spec, row.color].filter(Boolean).join(' · ') : '';
  });
  function overviewRow(row: { id: Id }, index: number) {
    const active = lineId.value === row.id;
    const disabled = props.busy || pendingScan.value || !row.id;
    return {
      class: index % 2 ? 'record-row record-row-even' : 'record-row',
      'aria-current': active,
      'aria-disabled': disabled,
      'aria-busy': active && loading.value,
      ...(disabled
        ? {}
        : masterRow(active, index === 0, () => {
            lineId.value = row.id;
          })),
    };
  }
  const available = computed(() => {
    const ids = new Set([...lots.value.map(({ value }) => value), ...selected.value.keys()]);
    const others = allocationPlan(
      lines.value,
      entries.value.filter((row) => row.lineId !== lineId.value),
      limits.value
    ).used;
    return [...ids].map((value) => ({
      ...selected.value.get(value),
      value,
      label: labels.value.get(value) || '—',
      remaining: limits.value.get(value),
      others: others.get(value)?.toFixed() ?? '0',
    }));
  });

  let generation = 0;
  onBeforeUnmount(() => generation++);
  watch(
    [() => props.notice.id, () => props.notice.version, canPick],
    () => {
      generation++;
      scanning.value = false;
      codes.value = '';
      manual.value = false;
      entries.value = [];
      labels.value.clear();
      limits.value.clear();
      lineId.value = canPick.value ? lines.value[0]?.id ?? '' : '';
    },
    { immediate: true }
  );
  watch([manual, lineId], () => {
    generation++;
    if (historyTable.value?.hasQuery) historyTable.value.reset();
    loading.value = failed.value = false;
    keyword.value = '';
    lots.value = [];
    if (manual.value) void load();
  });

  async function load() {
    const line = current.value;
    const { id, sourceType, sourceId, mpsId, warehouseId } = props.notice;
    if (!canPick.value || !manual.value || !line?.demand || !warehouseId || !sourceId || !sourceType) return;
    const term = keyword.value;
    const session = captureSession(),
      seq = ++generation;
    const valid = () => seq === generation && line.id === lineId.value && isCurrentSession(session) && canPick.value && manual.value;
    loading.value = true;
    failed.value = false;
    lots.value = [];
    try {
      const { data } = await noticeApi(props.kind).options({
        field: 'lotId',
        sourceType,
        sourceId,
        warehouseId,
        mpsId: view('mpsId') ? mpsId : undefined,
        demand: line.demand,
        id,
        keyword: term || undefined,
      });
      if (!valid()) return;
      lots.value = data;
      // 只有无关键词且未触及上限时才是完整结果。失效批次保留录入值，禁止按旧库存提交。
      if (!term && data.length < 100) {
        const present = new Set(data.map(({ value }) => value));
        for (const id of selected.value.keys()) {
          if (!present.has(id)) {
            labels.value.set(id, '批次已不可用，请清空数量');
            limits.value.delete(id);
          }
        }
      }
      for (const lot of data) {
        labels.value.set(lot.value, lot.label);
        limits.value.set(lot.value, lot.remaining);
      }
    } catch {
      if (valid()) failed.value = true;
    } finally {
      if (seq === generation) loading.value = false;
    }
  }
  function resetSearch() {
    keyword.value = '';
    void load();
  }
  function edit(lotId: Id, quantity: string | null) {
    if (props.busy || !canPick.value || !manual.value || loading.value || failed.value) return;
    const index = entries.value.findIndex((row) => row.lineId === lineId.value && row.lotId === lotId);
    if (quantity) {
      if (index < 0) entries.value.push({ lineId: lineId.value, lotId, quantity });
      else entries.value[index].quantity = quantity;
    } else if (index >= 0) entries.value.splice(index, 1);
  }
  function tag(id: Id, key: LotTag, value: string) {
    if (!write(key, true) || props.busy || loading.value || failed.value) return;
    const entry = selected.value.get(id);
    if (entry) entry[key] = value.trim() || undefined;
  }
  function clear() {
    if (!props.busy && manual.value && canPick.value) entries.value = entries.value.filter((row) => row.lineId !== lineId.value);
  }
  function fill() {
    if (props.busy || !canPick.value || !manual.value || loading.value || failed.value) return;
    const added = fillLine(lineId.value, lots.value, plan.value, entries.value);
    if (added.length) entries.value.push(...added);
    else message.info('暂无可追加的批次，请核对待配量或调整已填数量');
  }
  function scan() {
    if (props.busy || !canPick.value || !manual.value || !pendingScan.value || loading.value || failed.value) return;
    const result = scanLine(codes.value, lineId.value, lots.value, plan.value, entries.value);
    if (result.issue) return message.warning(result.issue);
    entries.value.push(...result.added);
    codes.value = '';
  }
  function submit(): AllocationInput[] | undefined | false {
    if (!editable.value) return false;
    if (!manual.value) return undefined;
    if (pendingScan.value) {
      message.warning('请先按扫码顺序配库或清空待配批号');
      return false;
    }
    if (!canPick.value || loading.value || failed.value) {
      message.warning('请先确认批次可用量');
      return false;
    }
    const issue = plan.value.issue;
    if (issue) {
      if (issue.lineId && lines.value.some(({ id }) => id === issue.lineId)) {
        overviewTable.value?.reset();
        lineId.value = issue.lineId;
        void nextTick(() => panel.value?.querySelector?.('.overview [aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
      }
      message.warning(issueText.value);
      return false;
    }
    if (entries.value.some((row) => lotTags.some((tag) => row[tag] != null && !write(tag, true)))) {
      message.warning('配库标识的填写权限已变化，请重新选批');
      return false;
    }
    return entries.value.map((row) => ({ ...row }));
  }
  defineExpose({ dirty: computed(() => entries.value.length > 0 || pendingScan.value), submit });

  const overviewAnchors = useReferenceAnchors();
  const stockAnchors = useReferenceAnchors();
  const historyAnchors = useReferenceAnchors();
  const overviewReferences = useProductionReferences(() => overview.value, [
    {
      source: () => props.kind === 'fabric' ? 'materialItem' : 'materialAccessory', label: '物料', slot: 'materialId',
      enabled: () => props.active !== false && view('materialId') && view('lines') && showOverview.value
        && overviewAnchors.visible('materialIdLabel'), id: row => row.materialId,
    },
  ], 'detail');
  const overviewDisplayColumns = computed(() => [...(overviewColumns.value), ...overviewReferences.value]);

  const showingHistory = computed(() => props.active !== false && !editable.value && view('allocations') && !!historyColumns.value.length);
  const historyReferences = useProductionReferences(() => visibleHistory.value, [
    {
      source: () => props.kind === 'fabric' ? 'materialItem' : 'materialAccessory', label: '物料', slot: 'materialId',
      enabled: () => showingHistory.value && view('materialId') && view('lines') && historyAnchors.visible('materialIdLabel'),
      id: row => row.materialId,
    },
    {
      source: 'supplyInventory', label: '库存批次', slot: 'lotId',
      enabled: () => showingHistory.value && view('lotId') && historyAnchors.visible('lotIdLabel'), id: row => row.lotId,
    },
    {
      source: () => independent(props.notice.sourceType) ? 'stockOtherout'
        : props.notice.sourceType === 'plan' ? 'supplyIssue'
        : props.notice.sourceType === 'process' ? (props.kind === 'fabric' ? 'cooperationFabricpick' : 'cooperationAccessorypick')
        : props.notice.sourceType === 'material' ? (props.kind === 'fabric' ? 'cooperationFabricissue' : 'cooperationAccessoryissue')
        : undefined, label: '领料单', slot: 'targetId',
      enabled: () => showingHistory.value && !!props.notice.sourceType && source(props.notice.sourceType) && canViewTarget(props.notice.sourceType)
        && historyAnchors.visible('targetIdLabel'), id: row => row.targetId,
    },
  ], 'detail');
  const historyDisplayColumns = computed(() => [...(historyColumns.value), ...historyReferences.value]);

  const stockReferences = useProductionReferences(() => available.value, [
    {
      source: 'supplyInventory', label: '库存批次', slot: 'lotId',
      enabled: () => props.active !== false && canPick.value && manual.value && stockAnchors.visible('label'), id: row => row.value,
    },
  ]);
  const stockDisplayColumns = computed(() => [...(pickColumns.value), ...stockReferences.value]);
</script>
<style scoped>
  .allocation {
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }
  .allocation :deep(.overview) {
    margin-bottom: 12px;
  }
  .allocation :deep(.overview .record-row[aria-disabled='true']) {
    cursor: not-allowed;
  }
  .excess {
    color: var(--di-danger);
  }
  .search {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
  }
  .current {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .search .current {
    flex: 1 1 250px;
  }
  .note,
  .progress {
    color: var(--di-secondary);
  }
  .search .ant-input-affix-wrapper,
  .search .ant-input-textarea {
    flex: 1 1 160px;
    min-width: 0;
  }
  .review {
    color: var(--di-link);
    margin: 0 0 8px;
  }
  p.note {
    margin: 0 0 12px;
  }
  .ant-alert {
    margin-bottom: 12px;
  }
  .ant-input-number {
    width: 100%;
  }
</style>
