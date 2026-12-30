<template>
  <RecordPanel
    ref="panel"
    :open="!!rows.length"
    :initial-dock-width="batch ? 1380 : 970"
    :title="batch ? '跟进备注 · ' + rows.length + ' 条采购明细' : title"
    :navigation="navigation"
    :busy="busy || saving"
    :tracking-ready="ready"
    :draft="{ notes }"
    :dirty="dirty"
    :change-labels="{ notes: '跟进备注' }"
    :save-changes="editable ? saveNotes : undefined"
    save-label="保存备注"
    @close="emit('close')"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="saveNotice" type="warning" show-icon :message="saveNotice" />
      <a-alert v-else-if="failed" type="error" show-icon message="采购明细加载失败">
        <template #action><a-button size="small" @click="load">重新加载</a-button></template>
      </a-alert>
      <BatchGrid
        v-else-if="ready && batch"
        :table-id="TABLE_ID_CONST.BUSINESS.PROGRESS_BATCH_NOTE"
        title="采购明细"
        :rows="batchRows"
        :fields="batchFields"
        :changed="changed"
        data-change-field="notes"
      >
        <template #context="{ index }">
          <div v-for="field in batchRows[index].references" :key="field.key" class="batch-reference">
            {{ field.label }} {{ field.value }}
          </div>
          <details v-if="batchRows[index].metrics.length" class="batch-metrics">
            <summary>{{ batchRows[index].summary }}</summary>
            <dl>
              <div v-for="entry in batchRows[index].metrics" :key="entry.label">
                <dt>{{ entry.label }}</dt>
                <dd>{{ entry.value }}</dd>
              </div>
            </dl>
          </details>
        </template>
        <template #default="{ id, index, field, title, label }">
          <a-textarea
            v-if="editable && rights.write(field)"
            :value="noteValue(id, field)"
            :aria-label="label"
            :disabled="busy || saving"
            :maxlength="500"
            :rows="2"
            :placeholder="'填写' + title"
            @update:value="editNote(id, field, $event)"
          />
          <span v-else class="memo batch-readonly">{{ batchRows[index].original[field] || '—' }}</span>
        </template>
      </BatchGrid>
      <div v-else-if="ready && current" class="sheet">
        <div class="summary">
          <a-space wrap>
            <strong v-if="view('itemName') && current.itemName">{{ current.itemName }}</strong>
            <span v-for="key in quick" :key="key">{{ current[key] }}</span>
            <a-tag v-if="view('reviewed') && current.reviewed != null" :color="current.reviewed ? 'success' : 'default'">{{
              current.reviewed ? '已复核' : '未复核'
            }}</a-tag>
            <a-tag v-if="current.canOperate === false">只读</a-tag>
            <a-button v-if="purchasePath()" type="link" size="small" :disabled="busy" @click="openSource()">查看采购单</a-button>
            <a-button v-if="metrics.length" type="link" size="small" :aria-expanded="expanded" @click="expanded = !expanded">{{
              expanded ? '收起数量' : '展开数量'
            }}</a-button>
          </a-space>
          <dl v-if="metrics.length && expanded" class="metrics">
            <div v-for="key in metrics" :key="key" :class="{ highlight: key === 'pendingQty' || key === 'netQty' }">
              <dt>{{ quantities[key] }}</dt>
              <dd>{{ displayDecimal(current[key]) }}</dd>
            </div>
          </dl>
        </div>
        <a-tabs v-if="tabs.length > 1" v-model:active-key="tab">
          <a-tab-pane v-for="item in tabs" :key="item.key" :tab="item.name" />
        </a-tabs>
        <template v-if="tab === 'notes'">
          <p v-if="view('reviewed') && current.reviewed">已复核，取消复核后可继续跟进。</p>
          <a-form :key="current.id" layout="vertical" :model="notes[current.id]" :disabled="busy || saving" class="notes">
            <a-form-item v-for="field in visibleNotes" :key="field" :name="field" data-change-field="notes">
              <template #label
                >{{ remarks[field]
                }}<a-typography-text v-if="editable && !rights.write(field)" type="danger">【无修改权限】</a-typography-text></template
              >
              <a-textarea
                v-if="editable && rights.write(field)"
                v-model:value="notes[current.id][field]"
                :maxlength="500"
                show-count
                :auto-size="{ minRows: 2, maxRows: 5 }"
                :placeholder="'填写' + remarks[field]"
              />
              <span v-else class="memo">{{ current[field] || '—' }}</span>
            </a-form-item>
          </a-form>
        </template>
        <template v-else-if="tab === 'order'">
          <dl class="facts">
            <div v-for="item in facts" :key="item.key" :class="{ wide: item.key === 'shares' }">
              <dt>{{ item.label }}</dt>
              <dd>{{ item.value }}</dd>
            </div>
          </dl>
          <p v-if="view('delayDays')">交期差按自然日计算。欠交时以今天为准，已交齐时以末次收货日为准，正数表示延迟。</p>
          <p v-if="view('pendingQty') && view('quantity') && view('netQty')">欠交按已订与净入库的差额计算。已送、已收和在途抵扣不重复计入净入库。</p>
        </template>
        <template v-else-if="tab === 'traces' || tab === 'history'">
          <p v-if="tab === 'traces'">数量汇总只计生效单据。前置检验、复检不增加收货检验数量。</p>
          <div class="table-btn-block">
            <div class="table-operate-block">
              <strong>{{ tab === 'traces' ? '送收检及出入库' : '跟进与复核记录' }}</strong>
            </div>
            <div class="table-setting-block">
              <TableOperator
                :key="columnKey"
                :table-id="tab === 'traces' ? TABLE_ID_CONST.BUSINESS.PURCHASE_PROGRESS_SOURCE : TABLE_ID_CONST.BUSINESS.PURCHASE_PROGRESS_HISTORY"
                :model-value="columns"
                :show-fullscreen="false"
                :refresh="reloadTab"
                @update:model-value="setColumns"
                @columns-state="referenceSettingsChanged"
              />
            </div>
          </div>
          <a-alert v-if="tabFailed" type="warning" message="读取失败，请刷新明细" show-icon />
          <a-empty v-else-if="!columns.length" description="请在列设置中恢复已隐藏的列" />
          <RecordTable
            v-else
            :key="tab"
            :row-key="tab === 'traces' ? 'id' : 'revision'"
            :columns="personalListColumns"
            :data-source="entries"
            :loading="tabBusy"
            size="small"
            :scroll="{ x: 'max-content' }"
            :pagination="false"
            bordered
          >
            <template #bodyCell="{ text, column, record }">
              <a v-if="tab === 'traces' && column.dataIndex === 'number' && text && tracePath(record.id)" @click="openSource(record.id)">{{
                text
              }}</a>
              <template v-else>{{ text || '—' }}</template>
            </template>
            <template #emptyText>{{ tab === 'traces' ? '暂无可查看的来源单据' : '暂无跟进或复核记录' }}</template>
          </RecordTable>
        </template>
      </div>
    </a-spin>
    <template #footer="{ close }">
      <a-space wrap>
        <a-button :disabled="busy || saving" @click="close">关闭</a-button>
        <a-button v-if="editable" type="primary" :disabled="busy || saving || !dirty" :loading="saving" @click="saveNotes"
          >保存备注</a-button
        >
        <a-button
          v-if="reviewAction"
          :type="editable ? 'default' : 'primary'"
          :disabled="busy || saving || dirty"
          :title="dirty ? '请先保存跟进备注' : undefined"
          @click="save(reviewAction, targets)"
          >{{ operations[reviewAction] }}</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, nextTick, ref, watch, onBeforeUnmount } from 'vue';
  import { useRouter } from 'vue-router';
  import { modules } from '/@/components/business/design/modules';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { useProgressReferences } from '/@/views/business/progress/references';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import BatchGrid from '/@/components/business/report-note/batch-grid.vue';
  import { useChangedNoteIds } from '/@/components/business/report-note/notes';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Visible } from '/@/components/business/design/page-design';
  import { configs, states } from '/@/api/business/supply/supply-meta';
  import { progressApi } from '/@/api/business/progress/progress-api';
  import {
    access,
    blockedReason,
    operations,
    historyFields,
    traceFields,
    quantities,
    identities,
    reviewFields,
    replyFields,
    remarkKeys,
    remarks,
    updates,
    type Notes,
    type ProgressRow,
    type Operation,
    type Trace,
  } from '/@/api/business/progress/progress-model';

  const props = defineProps<{
    rows: ProgressRow[];
    navigation?: RecordNavigation;
    notesFirst: boolean;
    sourceModule?: 'fabricPurchase' | 'accessoryPurchase';
    busy: boolean;
    extensionFields?: Visible[];
    display?: (key: string, row: ProgressRow) => string;
    save: (op: Operation, targets: ProgressRow[], notes?: Record<string, Notes>) => Promise<ProgressRow[] | string | void>;
  }>();
  const emit = defineEmits<{ close: [] }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  defineExpose({ requestClose: () => panel.value?.requestClose() ?? true });
  const batch = computed(() => props.rows.length > 1);
  const targets = ref<ProgressRow[]>([]),
    notes = ref<Record<string, Notes>>({});
  const current = computed(() => targets.value[0]);
  const user = useUserStore(),
    router = useRouter();
  const rights = access(user, () => batch.value ? undefined : current.value?.accessoryFlag),
    { view } = rights;
  const loading = ref(false),
    saving = ref(false),
    saveNotice = ref(''),
    failed = ref(false),
    ready = ref(false),
    expanded = ref(true);
  const visibleNotes = computed(() => remarkKeys.filter(view));
  const tab = ref('');
  const { fields: referenceFields } = useProgressReferences({
    view: 'detail',
    rows: () => targets.value,
    enabled: () => ready.value && (batch.value || tab.value === 'order'),
    includePurchase: () => batch.value || !props.sourceModule,
  });
  const patch = computed(() => updates('remark', targets.value, rights, notes.value));
  const changed = useChangedNoteIds(() => patch.value);
  const dirty = computed(() => !!patch.value.length);
  const batchFields = computed(() => visibleNotes.value.map((key) => ({ dataIndex: key, title: remarks[key] })));
  const batchRows = computed(() => targets.value.map((row, index) => {
    // 混选面、辅料时，各行按各自来源权限展示，不能沿用首行的物料、数量权限。
    const { view } = access(user, () => row.accessoryFlag);
    const text = (...keys: (keyof typeof identities)[]) => keys.filter(view).map((key) => row[key]).filter(Boolean).join(' · ');
    const metrics = (Object.keys(quantities) as (keyof typeof quantities)[]).filter(view)
      .map((key) => ({ label: quantities[key], value: displayDecimal(row[key]) }));
    const pending = view('pendingQty') && row.pendingQty != null ? '欠交 ' + displayDecimal(row.pendingQty) : '';
    return {
      id: row.id, index,
      label: text('orderNo', 'itemName') || '采购明细',
      detail: text('itemCode', 'spec', 'color', 'supplierName'),
      references: referenceFields(row),
      metrics, summary: pending ? pending + (text('unitName') || '') : '查看数量',
      original: Object.fromEntries(remarkKeys.filter(view).map((key) => [key, row[key] || ''])),
    };
  }));
  const editable = computed(() => ready.value && !blockedReason('remark', targets.value, rights));
  const noteValue = (id: string, field: keyof Notes) => notes.value[id][field];
  function editNote(id: string, field: keyof Notes, value: string) {
    if (!props.busy && !saving.value && editable.value && rights.write(field)) notes.value[id][field] = value;
  }
  const reviewAction = computed(() =>
    !batch.value && ready.value ? (['review', 'unreview'] as const).find((op) => !blockedReason(op, targets.value, rights)) : undefined
  );
  const title = computed(() => ['采购明细进度', view('orderNo') && current.value?.orderNo].filter(Boolean).join(' · '));
  const quick = computed(() =>
    (['itemCode', 'spec', 'color', 'unitName', 'supplierName'] as const).filter((key) => view(key) && current.value?.[key])
  );
  const metrics = computed(() => (Object.keys(quantities) as (keyof typeof quantities)[]).filter(view));
  const facts = computed(() => {
    const row = current.value;
    if (!row) return [];
    const labels = { ...identities, ...reviewFields, ...replyFields };
    const items = (Object.keys(labels) as (keyof typeof labels)[]).filter(view).map((key) => {
      const raw = row[key];
      const value =
        raw == null || raw === ''
          ? '—'
          : key === 'accessoryFlag'
          ? raw
            ? '辅料'
            : '面料'
          : key === 'reviewed'
          ? raw
            ? '已复核'
            : '未复核'
          : key === 'status'
          ? { APPROVED: '已审核', FINANCED: '已财审', CLOSED: '已结案' }[String(raw)] || '—'
          : String(raw);
      return { key: String(key), label: labels[key], value };
    });
    for (const { field } of props.extensionFields || [])
      items.push({ key: field.code, label: field.name, value: props.display?.(field.code, row) || '—' });
    items.push(...referenceFields(row));
    return items;
  });
  const hasTrace = computed(() => Object.keys(traceFields).some(rights.trace));
  const hasHistory = computed(() => rights.can('history') && Object.keys(historyFields).some(view));
  const tabs = computed(() =>
    [
      { key: 'order', name: '采购与来源', show: !batch.value && !!facts.value.length },
      { key: 'traces', name: '单据追溯', show: !batch.value && hasTrace.value },
      { key: 'notes', name: '跟进备注', show: !!visibleNotes.value.length },
      { key: 'history', name: '进度记录', show: !batch.value && hasHistory.value },
    ].filter((t) => t.show)
  );
  const columns = ref<TableColumn[]>([]);
  const history = ref<ProgressRow[]>([]),
    traces = ref<Trace[]>([]);
  function purchasePath() {
    const row = current.value;
    if (
      batch.value ||
      !row?.orderId ||
      !row.orderNo ||
      row.accessoryFlag == null ||
      !view('orderNo') ||
      !view('accessoryFlag') ||
      !rights.source(row.accessoryFlag)
    )
      return;
    return modules[row.accessoryFlag ? 'accessoryPurchase' : 'fabricPurchase'].path;
  }
  const traceIndex = computed(() => new Map(traces.value.map((row) => [row.id, row])));
  const linkedKinds = [
    'FabricDelivery',
    'AccessoryDelivery',
    'FabricQuality',
    'AccessoryQuality',
    'Receipt',
    'Quality',
    'Inbound',
    'Reject',
    'Return',
    'Transit',
  ] as const;
  function tracePath(id: string) {
    const row = traceIndex.value.get(id);
    if (!row?.kind || !row.number || !rights.trace('kind') || !rights.trace('number')) return;
    // 只跳转已接入 useUsageLink 的独立来源单。目标页将再次校验该记录的范围。
    const kind = linkedKinds.find((key) => key === row.kind);
    if (!kind) return;
    const resource = `supply${kind}` as const;
    const meta = modules[resource];
    if (user.hasPermission(meta.permission + ':query') && user.canViewField(resource, 'number')) return meta.path;
  }
  const tabBusy = ref(false),
    tabFailed = ref(false);
  // 追溯表渲染时 kind 已转换为中文。按原始来源记录验证业务类型，不按显示名推断。
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => [...columns.value, ...referenceColumns.value],
  );
  const traceReferences = linkedKinds.map((kind) => {
    const source = `supply${kind}` as const;
    const id = (row: Trace) => traceIndex.value.get(row.id)?.kind === kind && tracePath(row.id) ? row.id : undefined;
    return useReferenceFields<Trace>({
      source,
      slot: 'progressTrace',
      label: modules[source].title,
      view: 'detail',
      rows: () => traces.value,
      id,
      enabled: () => ready.value && !batch.value && tab.value === 'traces' && !tabFailed.value &&
        !tabBusy.value && rights.trace('kind') && rights.trace('number') && referenceVisible('number') &&
        traces.value.some((row) => !!id(row)),
    });
  });
  const referenceColumns = computed(() => traceReferences.flatMap((field) => field.columns.value));
  const base = computed<TableColumn[]>(() => {
    const history = tab.value === 'history';
    const fields = Object.entries(history ? historyFields : traceFields)
      .filter(([key]) => (history ? view(key) : rights.trace(key)))
      .map(([key, title]) => ({
        dataIndex: key,
        title,
        width: ['operationTime', 'reviewTime', 'number'].includes(key) || key.startsWith('remark') ? 190 : 130,
      }));
    return fields;
  });
  const columnKey = computed(() => [tab.value, ...base.value.map((c) => c.dataIndex + ':' + c.title)].join('/'));
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => base.value.some((b) => b.dataIndex === c.dataIndex));
  }
  watch(columnKey, () => setColumns(base.value), { immediate: true });
  async function openSource(id?: string) {
    const path = id ? tracePath(id) : purchasePath(),
      usageId = id || current.value?.orderId;
    if (!path || !usageId || props.busy) return;
    const session = captureSession();
    if ((await panel.value?.requestClose()) && isCurrentSession(session)) await router.push({ path, query: { usageId } });
  }
  const actionNames: Record<string, string> = { NOTE: '保存备注', REVIEW: '复核', UNREVIEW: '取消复核', REPLY: '登记回复超时', CANCEL_REPLY: '撤销超时登记', REMIND: '站内催复', CLOSE_LINE: '采购行结案', REOPEN_LINE: '采购行反结案' };
  const kinds = new Map(Object.entries(configs).map(([key, value]) => [key.toLowerCase(), value.title]));
  const entries = computed(() =>
    tab.value === 'history'
      ? history.value.map((row) => ({
          ...row,
          action: row.action && actionNames[row.action],
          reviewed: row.reviewed == null ? '—' : row.reviewed ? '已复核' : '未复核',
        }))
      : traces.value.map((row) => ({
          ...row,
          kind: row.kind && (kinds.get(row.kind.replaceAll('_', '').toLowerCase()) || row.kind),
          status: row.status && states[row.status],
          quantity: displayDecimal(row.quantity),
          rejected: displayDecimal(row.rejected),
        }))
  );
  let sequence = 0,
    tabSequence = 0;
  async function reloadTab() {
    const token = ++tabSequence,
      session = captureSession(),
      id = current.value?.id,
      key = tab.value;
    const active = () => token === tabSequence && isCurrentSession(session) && rights.allowed();
    tabFailed.value = false;
    if (!id || props.busy || !tabs.value.some((t) => t.key === key)) return;
    tabBusy.value = true;
    try {
      if (key === 'history') {
        const { data } = await progressApi.history(id);
        if (active()) history.value = data;
      } else if (key === 'traces') {
        const { data } = await progressApi.detail(id);
        if (active()) traces.value = data.traces || [];
      }
    } catch {
      if (active()) tabFailed.value = true;
    } finally {
      if (token === tabSequence) tabBusy.value = false;
    }
  }
  watch(tab, (key) => {
    ++tabSequence;
    tabBusy.value = false;
    tabFailed.value = false;
    if (key === 'history') void reloadTab();
  });
  function fillNotes(rows: ProgressRow[]) {
    targets.value = rows;
    traces.value = rows[0]?.traces || [];
    const drafts: Record<string, Notes> = {};
    for (const row of rows) {
      const draft: Notes = {};
      for (const key of visibleNotes.value) if (rights.write(key)) draft[key] = row[key] ?? '';
      drafts[row.id] = draft;
    }
    notes.value = drafts;
  }
  async function load() {
    const token = ++sequence,
      session = captureSession();
    ++tabSequence;
    const active = () => token === sequence && isCurrentSession(session) && rights.allowed();
    ready.value = false;
    saving.value = false;
    saveNotice.value = '';
    loading.value = false;
    failed.value = false;
    tab.value = '';
    targets.value = [];
    traces.value = [];
    history.value = [];
    notes.value = {};
    if (!rights.allowed() || !props.rows.length) return;
    loading.value = true;
    try {
      const rows = batch.value ? props.rows : [(await progressApi.detail(props.rows[0].id)).data];
      if (!active()) return;
      if (rows[0]?.id !== props.rows[0].id) throw new Error('采购明细不匹配');
      fillNotes(rows);
      expanded.value = !batch.value;
      tab.value = props.notesFirst && visibleNotes.value.length ? 'notes' : tabs.value[0]?.key || '';
      ready.value = true;
    } catch {
      if (active()) failed.value = true;
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  watch(
    () => props.rows,
    () => void load(),
    { immediate: true }
  );
  onBeforeUnmount(() => {
    ++sequence;
    ++tabSequence;
  });
  async function saveNotes() {
    if (saving.value || props.busy || !editable.value || !patch.value.length) return false;
    const token = sequence, session = captureSession(), opened = props.rows;
    const active = () => token === sequence && isCurrentSession(session) && opened === props.rows && rights.allowed();
    const restore = panel.value?.captureScroll?.();
    saving.value = true;
    try {
      const result = await props.save('remark', targets.value, notes.value);
      if (!active() || !result) return false;
      ++tabSequence;
      tabBusy.value = false;
      history.value = [];
      if (typeof result === 'string') {
        ready.value = false;
        saveNotice.value = result;
        fillNotes([]);
        return false;
      }
      fillNotes(result);
      await nextTick();
      if (!active()) return false;
      panel.value?.resetChanges?.();
      if (tab.value === 'history') await reloadTab();
      if (!active()) return false;
      await restore?.();
      return active() && !dirty.value;
    } finally {
      if (token === sequence) saving.value = false;
    }
  }
</script>
<style scoped>
  .batch-reference {
    font-size: 12px;
    color: var(--di-secondary);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .sheet {
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap);
  }
  .summary {
    background: color-mix(in srgb, var(--record-primary) 5%, var(--record-panel-bg));
    padding: 12px 16px;
    border-radius: 6px;
  }
  .summary strong {
    font-size: 16px;
  }
  dl,
  p {
    margin: 0;
  }
  dt,
  p {
    color: var(--di-secondary);
    font-size: 13px;
  }
  dd {
    margin: 2px 0 0;
    overflow-wrap: anywhere;
  }
  .metrics,
  .facts,
  .notes {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
    gap: 12px 18px;
  }
  .metrics {
    margin-top: 12px;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 100px), 1fr));
  }
  .metrics dd {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .highlight dd {
    color: var(--record-primary);
  }
  .wide {
    grid-column: 1/-1;
    white-space: pre-wrap;
  }
  .notes {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
  }
  .memo {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .batch-readonly {
    display: block;
    max-height: min(9em, 25dvh);
    overflow: auto;
  }
  @media (max-height: 480px) {
    .batch-readonly {
      max-height: 3.5em;
    }
  }
  .sheet :deep(.ant-tabs-nav) {
    margin-bottom: 0;
  }
  .batch-metrics summary {
    color: var(--record-primary);
    cursor: pointer;
    font-size: 13px;
  }
  .batch-metrics dl > div {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: space-between;
  }
  .batch-metrics dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
</style>
