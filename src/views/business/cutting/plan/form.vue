<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :dialog-width="1020"
    :busy="busy"
    :navigation="original ? batchNavigation ?? (navigation?.recordKey == null || navigation.recordKey === original.id ? navigation : undefined) : undefined"
    :title="title"
    :draft="batchMode ? { ...draft, batchPlans } : draft"
    :change-labels="labels"
    :dirty="!savedIssue && dirty"
    :tracking-ready="!savedIssue && !loading"
    :save-changes="editableDraft ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="failed" :message="savedIssue || '加载失败，请关闭后重新打开核对'" type="error" show-icon />
      <template v-else-if="isOpen && !loading">
        <a-space v-if="original" wrap class="summary">
          <a-tag v-if="view('status') && original.status">{{ states[original.status] }}</a-tag>
          <span v-for="key in sourceLabels" :key="key">{{ labels[key] }} {{ original[key] || '—' }}</span>
          <span v-if="view('excessQty') && original.excessQty != null">超裁 {{ original.excessQty }} 件</span>
        </a-space>
        <ReferenceValues v-if="original?.mpsNumber" source="mpsOrder" label="制单" :id="original.mpsId" :enabled="view('mpsLineId') && view('mpsNumber')" />
        <ReferenceValues v-if="original?.scheduleNumber" source="supplySchedule" label="排产单" :id="original.scheduleId" :enabled="view('scheduleId') && view('scheduleNumber')" />
        <a-tabs v-model:active-key="tab" :tab-bar-style="original && view('tickets') ? undefined : { display: 'none' }">
          <a-tab-pane key="plan" tab="裁剪与拉布">
            <section v-if="!original" class="source">
              <a-alert
                v-if="batchMode"
                type="info"
                show-icon
                message="选择至少两条不同配码，每行生成一张草稿。逐行填写日期、件数和责任人，其余字段共用。任一行失败都不会保存。"
              />
              <RecordTable
                @column-visibility="rowAnchors.changed"
                ref="sourceTable"
                :columns="candidateDisplayColumns"
                :table-id="TABLE_ID_CONST.BUSINESS.CUTTING_SOURCE"
                :row-key="sourceKey"
                :data-source="sources"
                :loading="searching"
                :empty-hint="sourceHint"
                :pagination="false"
                :scroll="{ x: 'max-content', y: batchMode ? 278 : 182 }"
                size="small"
                bordered
              >
                <template v-if="sourceFailed" #emptyText>
                  <a-alert type="error" show-icon message="来源加载失败，请重新查询" />
                </template>
                <template #action>
                  <a-space wrap>
                    <a-input-search
                      v-model:value="keyword"
                      placeholder="制单号"
                      :maxlength="100"
                      :loading="searching"
                      :disabled="busy || hasBatch"
                      @search="loadSources"
                    />
                    <span v-if="batchMode">已选 {{ batchPlans.length }} / {{ maxBatchPlans }} 行，合计 {{ batchTotal }} 件</span>
                    <span v-else>选择配码行或排产，自动带入日期与可裁件数</span>
                    <a-button v-if="sourceTable?.hasQuery" type="link" :disabled="busy" @click="sourceTable.reset()">恢复全部来源</a-button>
                    <a-button v-if="hasBatch" type="link" :disabled="busy" @click="selectedRows = {}">清空已选</a-button>
                  </a-space>
                </template>
                <template #bodyCell="{ record, column }">
                  <a-checkbox
                    v-if="column.key === 'pick' && batchMode"
                    :checked="!!selectedRows[sourceKey(record)]"
                    :disabled="busy || (!selectedRows[sourceKey(record)] && unavailable(record))"
                    aria-label="选择配码行"
                    @change="toggle(record)"
                  />
                  <a-button
                    v-else-if="column.key === 'pick'"
                    class="pick"
                    type="link"
                    :disabled="busy"
                    :aria-pressed="!!selected && sourceKey(selected) === sourceKey(record)"
                    @click="pick(record)"
                  >
                    {{ selected && sourceKey(selected) === sourceKey(record) ? '已选' : '选择' }}
                  </a-button>
                  <a-input-number
                    v-else-if="column.key === 'planned' && selectedRows[sourceKey(record)]"
                    v-model:value="selectedRows[sourceKey(record)].quantity"
                    :precision="0"
                    :min="1"
                    :max="record.quantity"
                    :disabled="busy || !writable('quantity')"
                    aria-label="计划件数"
                  />
                  <a-date-picker
                    v-else-if="column.dataIndex === 'cutDate' && selectedRows[sourceKey(record)]"
                    v-model:value="selectedRows[sourceKey(record)].cutDate"
                    value-format="YYYY-MM-DD"
                    :allow-clear="false"
                    :disabled="busy || !writable('cutDate')"
                  />
                  <template v-else-if="column.dataIndex === 'scheduleNumber'">{{ record.scheduleNumber || '直接转入' }}</template>
                </template>
              </RecordTable>
            </section>
            <ReferenceValues v-if="!original && !batchMode && selected?.mpsId" source="mpsOrder" label="已选制单" :id="selected.mpsId" :enabled="view('mpsLineId') && view('mpsNumber')" />
            <ReferenceValues v-if="!original && !batchMode && selected?.scheduleId" source="supplySchedule" label="已选排产单" :id="selected.scheduleId" :enabled="view('scheduleId') && view('scheduleNumber')" />
            <a-form layout="vertical" :model="draft" :disabled="busy" @finish="save">
              <div class="grid">
                <a-form-item v-for="key in visibleFields" :key="key" :class="{ notes: key === 'remark' }" :label="labels[key]" :required="['quantity', 'cutDate'].includes(key)">
                  <a-date-picker
                    v-if="key === 'cutDate'"
                    v-model:value="draft.cutDate"
                    @change="delete suggested.cutDate"
                    value-format="YYYY-MM-DD"
                    :allow-clear="false"
                    :disabled="!writable(key)"
                  />
                  <a-input v-else-if="key === 'marker'" v-model:value.trim="draft.marker" :maxlength="64" :disabled="!writable(key)" />
                  <a-textarea v-else-if="key === 'remark'" v-model:value="draft.remark" :maxlength="500" :rows="2" :disabled="!writable(key)" />
                  <a-input-number
                    v-else-if="key === 'markerLength'"
                    v-model:value="draft.markerLength"
                    :string-mode="true"
                    :precision="3"
                    :min="'0.001'"
                    :max="'999999999.999'"
                    :disabled="!writable(key)"
                  />
                  <a-input-number
                    v-else
                    v-model:value="draft[key]"
                    :precision="0"
                    :min="1"
                    :max="100000000"
                    :disabled="!writable(key)"
                    @change="key === 'quantity' && (delete suggested.quantity)"
                  />
                </a-form-item>
              </div>
              <div v-if="batchMode && hasBatch && crewAvailable" class="crew-target">
                <label for="cutting-crew-target">当前登记的裁剪计划</label>
                <a-select
                  id="cutting-crew-target"
                  :value="crewScope"
                  :options="crewOptions"
                  :disabled="busy"
                  aria-label="当前登记的裁剪计划"
                  @update:value="activateBatch"
                />
              </div>
              <CrewFields
                v-if="crewScope && crewDraft && crewAvailable"
                :key="crewScope"
                :scope-key="crewScope"
                :original="original"
                :draft="crewDraft"
                :shown="crewShown"
                :writable="crewWritable"
                :required="crewRequired"
                :disabled="busy"
                @assign="assignCrew"
              />
              <a-alert v-if="summary" :message="summary" type="info" show-icon />
              <InlineFields :unsaved="dirty" :disabled="!editableDraft || busy" />
            </a-form>
          </a-tab-pane>
          <a-tab-pane v-if="original && view('tickets')" key="cards" tab="扎包与扫码">
            <RecordTable
              ref="ticketTable"
              row-key="id"
              :table-id="TABLE_ID_CONST.BUSINESS.CUTTING_LINES"
              :row-selection="ticketSelection"
              @local-rows="ticketRows"
              :columns="cardColumns"
              :data-source="original.tickets || []"
              :pagination="false"
              :scroll="{ x: 'max-content', y: 360 }"
              size="small"
              bordered
            >
              <template #action>
                <section v-if="original.status === 'APPROVED' && cardAccess.every(view)" class="scanner">
                  <a-space wrap>
                    <TicketLabels
                      v-if="canPrint"
                      :plan="original"
                      :blocked="printBlocked"
                      :ids="checkedTickets.length ? checkedTickets : validTickets"
                      :selected="!!checkedTickets.length"
                      :filtered="!!ticketTable?.hasQuery"
                      :skipped="visibleTickets.length - validTickets.length"
                    />
                    <a-input
                      v-model:value.trim="ticketNo"
                      :disabled="busy"
                      :maxlength="18"
                      placeholder="扫码或选择工票"
                      @press-enter.prevent="run('scan')"
                    />
                    <a-button v-if="act('scan')" type="primary" :disabled="busy || !ticketNo" @click="run('scan')">扫码确认</a-button>
                    <a-popconfirm v-if="act('unscan')" :key="ticketNo" title="确认撤销这张工票的扫码记录？" @confirm="run('unscan')">
                      <a-button :disabled="busy || !ticketNo">撤销扫码</a-button>
                    </a-popconfirm>
                  </a-space>
                  <a-space wrap>
                    <template v-if="act('split')">
                      <a-input-number v-model:value="splitQty" :min="1" :precision="0" :disabled="busy" placeholder="拆出件数" />
                      <a-button :disabled="busy || !ticketNo || !splitQty" @click="run('split')">拆扎</a-button>
                    </template>
                    <template v-if="act('exception')">
                      <a-input v-model:value.trim="reason" :maxlength="300" :disabled="busy" placeholder="异常原因" />
                      <a-button :disabled="busy || !ticketNo || !reason" @click="run('exception')">登记异常卡</a-button>
                    </template>
                    <a-button v-if="act('restore')" :disabled="busy || !ticketNo" @click="run('restore')">恢复异常卡</a-button>
                  </a-space>
                </section>
              </template>
              <template #bodyCell="{ record, column }">
                <a v-if="column.dataIndex === 'ticketNo' && record.ticketStatus !== 'VOID'" @click="!busy && (ticketNo = record.ticketNo)">{{
                  record.ticketNo
                }}</a>
                <a-tag
                  v-else-if="column.dataIndex === 'ticketStatus'"
                  :color="record.ticketStatus === 'EXCEPTION' ? 'red' : record.ticketStatus === 'SCANNED' ? 'green' : undefined"
                  >{{ states[record.ticketStatus] }}</a-tag
                >
              </template>
            </RecordTable>
          </a-tab-pane>
        </a-tabs>
      </template>
    </a-spin>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="busy" @click="requestClose">{{ editableDraft ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editableDraft" type="primary" :loading="saving" :disabled="busy || !dirty || !extra.ready.value" @click="save">
          {{ batchMode ? '批量保存草稿' : '保存' }}
        </a-button>
        <a-popconfirm
          v-for="action in mainActions"
          :key="action"
          :title="'确认' + actions[action] + '？'"
          :disabled="busy || dirty"
          @confirm="run(action)"
        >
          <a-button :danger="action === 'void'" :disabled="busy || dirty">{{ actions[action] }}</a-button>
        </a-popconfirm>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import CrewFields from './components/crew-fields.vue';
  import {
    blockedDuty, complete, crewChanges, currentCrew, duties, dutyFor, hasAssignments, matchesCrew, validMembers, type CrewKey,
  } from '/@/constants/business/cutting/plan/crew';
  import { missingRequired } from '/@/components/business/design/required-fields';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, ref, nextTick, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { RecordNavigation, RecordTableHandle } from '/@/components/framework/record-list';
  import TicketLabels from './components/ticket-labels.vue';
  import { canPrintTickets, printable } from './components/ticket-labels';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { cuttingApi as api } from '/@/api/business/cutting/plan/plan-api';
  import type {
    Bundle,
    CuttingPlan,
    CuttingAction,
    CuttingSource,
    CuttingRoster,
    CuttingFields,
    CuttingPayload,
    TicketAction,
  } from '/@/api/business/cutting/plan/plan-model';
  import {
    resource,
    access,
    editable,
    labels,
    states,
    actions,
    cardFields,
    cardAccess,
    bundleSummary,
    batchDraft,
    maxBatchPlans,
    reviewBatch,
    changes,
  } from '/@/constants/business/cutting/plan/plan-const';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore();
  const { can, view, write, act } = access(user);
  // 来源由服务端按公司开关筛选，不能把查不到的制单解释为未许可，也不能根据缺失字段猜测配置。
  const sourceHint = computed(() => user.canViewField('mpsOrder', 'cutAllowedFlag')
    ? '请核对已审核制单和剩余可裁件数。公司启用开裁许可时，请先在生产制单允许开裁'
    : '请核对已审核制单和剩余可裁件数');
  const extra = useInlineFields(resource);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const original = ref<CuttingPlan>(),
    draft = ref<CuttingFields>({}),
    selected = ref<CuttingSource>();
  const keyword = ref(''),
    sources = ref<CuttingSource[]>([]),
    tab = ref('plan');
  const ticketNo = ref(''),
    reason = ref(''),
    splitQty = ref<number>();
  watch(ticketNo, (_next, before) => {
    if (!before) return;
    splitQty.value = undefined;
    reason.value = '';
  }, { flush: 'sync' });
  const loading = ref(false),
    saving = ref(false),
    searching = ref(false),
    sourceFailed = ref(false),
    failed = ref(false),
    isOpen = ref(false);
  const busy = computed(() => loading.value || saving.value || searching.value);
  const batchMode = ref(false);
  const savedIssue = ref('');
  const batchIds = ref<Id[]>([]);
  const batchNavigation = computed<RecordNavigation | undefined>(() => {
    if (batchIds.value.length < 2 || !original.value) return;
    const index = batchIds.value.indexOf(original.value.id);
    if (index < 0) return;
    const jump = (at: number) => {
      const id = batchIds.value[at];
      if (!id || dirty.value || busy.value || failed.value) return;
      ticketNo.value = reason.value = '';
      splitQty.value = undefined;
      tab.value = 'plan';
      void load(id);
    };
    return {
      recordKey: original.value.id,
      position: '本批 ' + (index + 1) + ' / ' + batchIds.value.length,
      previous: index && !dirty.value ? () => jump(index - 1) : undefined,
      next: index + 1 < batchIds.value.length && !dirty.value ? () => jump(index + 1) : undefined,
    };
  });
  const sourceTable = ref<{ hasQuery: boolean; reset: () => void }>();
  type BatchPlan = ReturnType<typeof batchDraft> & CuttingRoster;
  const selectedRows = ref<Record<string, BatchPlan>>({});
  const currentBatch = ref('');
  const batchPlans = computed(() => Object.values(selectedRows.value));
  const hasBatch = computed(() => batchPlans.value.length > 0);
  const batchTotal = computed(() => batchPlans.value.reduce((sum, item) => sum + (item.quantity || 0), 0));
  const title = computed(() =>
    original.value ? '裁剪计划 ' + (view('number') ? original.value.number || '' : '') : batchMode.value ? '批量转裁剪计划' : '新建裁剪计划'
  );
  const editableDraft = computed(
    () => !failed.value && !loading.value && (original.value ? can('update') && view('status') && original.value.status === 'DRAFT' : can('add') && (!batchMode.value || can('batch')))
  );
  const writable = (key: string) => editableDraft.value && write(key, !original.value);
  const crewShown = (key: string) => view(key) && extra.design.shown(key);
  const crewWritable = (key: string) => {
    const role = dutyFor(key);
    return !!role && crewShown(key) && writable(key) && (!original.value || complete(original.value, role));
  };
  const crewRequired = (key: string) => crewWritable(key) && !!extra.design.schema.value?.appearance?.requiredFields?.includes(key);
  const crewAvailable = computed(() => duties.some((role) =>
    original.value ? crewShown(role.key) && complete(original.value, role) : crewWritable(role.key)));
  const patch = computed(() => ({
    ...changes(draft.value, original.value, writable),
    ...crewChanges(draft.value, original.value, crewWritable),
  }));
  const dirty = computed(() => editableDraft.value && (hasBatch.value || !!Object.keys(patch.value).length || extra.dirty.value));
  const ticketTable = ref<RecordTableHandle>();
  const checkedTickets = ref<Id[]>([]);
  const visibleTickets = ref<Id[]>([]);
  const validTickets = ref<Id[]>([]);
  const canPrint = computed(() => original.value?.status === 'APPROVED' && canPrintTickets(user));
  const printBlocked = computed(() => !isOpen.value || busy.value || dirty.value || failed.value || tab.value !== 'cards' || !!ticketTable.value?.allColumnsHidden);
  function ticketRows(rows: Bundle[]) {
    visibleTickets.value = rows.map((row) => row.id);
    validTickets.value = rows.filter(printable).map((row) => row.id);
    const selected = new Set(checkedTickets.value);
    checkedTickets.value = validTickets.value.filter((id) => selected.has(id));
  }
  const ticketSelection = computed(() => canPrint.value ? {
    selectedRowKeys: checkedTickets.value,
    getCheckboxProps: (row: Bundle) => ({ disabled: printBlocked.value || !printable(row) }),
    onChange(keys: (string | number)[]) {
      if (!canPrint.value || printBlocked.value) return;
      const selected = new Set(keys);
      checkedTickets.value = validTickets.value.filter((id) => selected.has(id));
    },
  } : undefined);
  watch([original, canPrint, () => user.permissionVersion, () => user.loginStamp], () => {
    checkedTickets.value = [];
  }, { flush: 'sync' });
  const visibleFields = computed(() => editable.filter((key) => view(key) && (!batchMode.value || !['quantity', 'cutDate'].includes(key))));
  const summary = computed(() => (['actualQty', 'layers', 'ratio', 'bundleSize'].every(view) ? bundleSummary(draft.value) : ''));
  const sourceLabels = computed(() => (['mpsNumber', 'scheduleNumber', 'itemCode', 'color', 'sizeName'] as const).filter(view));
  const sourceWidths: Record<string, number> = { mpsNumber: 158, scheduleNumber: 158, itemCode: 102, color: 96, sizeName: 96, quantity: 112, cutDate: 126 };
  const sourceColumns = computed(() => [
    { key: 'pick', title: '选择', width: 66, fixed: 'left' as const, headerQuery: false },
    ...[...sourceLabels.value, 'quantity', 'cutDate'].map((dataIndex) => ({
      dataIndex,
      key: dataIndex,
      title: dataIndex === 'quantity' ? '可裁件数' : labels[dataIndex],
      width: dataIndex === 'cutDate' && batchMode.value ? 172 : sourceWidths[dataIndex],
    })),
    ...(batchMode.value ? [{ key: 'planned', title: '计划件数', width: 132, configurable: false, headerQuery: false }] : []),
  ]);
  const cardWidths: Record<string, number> = { seq: 96, ticketNo: 162, ticketQty: 112, ticketStatus: 112, parentNo: 162, reason: 112, scanTime: 166 };
  const cardColumns = computed(() =>
    cardFields
      .filter(view)
      .map((dataIndex) => ({
        dataIndex,
        key: dataIndex,
        title: labels[dataIndex],
        width: cardWidths[dataIndex],
      }))
  );
  const mainActions = computed(() => {
    if (!original.value || failed.value || !view('status')) return [];
    const list: CuttingAction[] = original.value.status === 'DRAFT' ? ['approve', 'void'] : original.value.status === 'APPROVED' ? ['unapprove'] : [];
    return list.filter(act);
  });
  const sourceKey = (row: CuttingSource) => row.mpsLineId + '-' + (row.scheduleId ?? '');
  // 每张计划使用自己配码行的岗位集合，切换时不复制或清空其他行。
  const crewScope = computed(() => {
    if (!batchMode.value) return original.value ? 'plan-' + original.value.id : selected.value ? 'source-' + sourceKey(selected.value) : '';
    const keys = Object.keys(selectedRows.value);
    return keys.includes(currentBatch.value) ? currentBatch.value : keys[0] || '';
  });
  const crewDraft = computed<CuttingFields | undefined>(() => batchMode.value ? selectedRows.value[crewScope.value] : draft.value);
  const crewOptions = computed(() => Object.entries(selectedRows.value).map(([value, line], index) => {
    const row = sources.value.find((item) => sourceKey(item) === value);
    const info = row ? sourceLabels.value.map((key) => row[key]).filter(Boolean) : [];
    const count = duties.filter(({ key }) => crewShown(key) && line[key]?.length).length;
    const summary = ['第 ' + (index + 1) + ' 张', ...info, line.cutDate, '已登记 ' + count + ' 岗'];
    return { value, label: summary.join(' · ') };
  }));
  function activateBatch(value: string) {
    if (!busy.value && batchMode.value && Object.hasOwn(selectedRows.value, value)) currentBatch.value = value;
  }
  function assignCrew(scope: string, key: CrewKey, values: Id[]) {
    if (busy.value || !isOpen.value || !scope || scope !== crewScope.value || !crewDraft.value ||
      !crewWritable(key) || !validMembers(values)) return;
    crewDraft.value[key] = [...values];
  }
  // 使用白名单逐行提交，不把公共输入或上一张计划的员工键带入另一条配码。
  function batchPayload(line: BatchPlan) {
    const { mpsLineId, scheduleId, sourceVersion, cutDate, quantity, remaining } = line;
    return { mpsLineId, scheduleId, sourceVersion, cutDate, quantity, remaining, ...crewChanges(line, undefined, crewWritable) };
  }
  function validPlan(line: CuttingFields, prefix: string) {
    const previous = original.value;
    const blocked = blockedDuty(line, previous, crewWritable);
    if (blocked) {
      message.warning(prefix + '请重新核对' + blocked.label + '和员工权限');
      return false;
    }
    const check = (key: string) => dutyFor(key) ? crewWritable(key) : writable(key);
    const appearance = extra.design.schema.value?.appearance;
    const missing = missingRequired(appearance, line, previous, check);
    if (missing) {
      message.warning(prefix + '请填写' + labels[missing]);
      return false;
    }
    const issue = mainViolation(appearance, line, previous, check);
    if (!issue) return true;
    message.warning(prefix + labels[issue.key] + issue.message);
    return false;
  }
  const unavailable = (row: CuttingSource) =>
    batchPlans.value.length >= maxBatchPlans || batchPlans.value.some((item) => item.mpsLineId === row.mpsLineId);
  function toggle(row: CuttingSource) {
    if (busy.value || !batchMode.value || !can('batch') || !writable('mpsLineId') || (row.scheduleId && !writable('scheduleId'))) return;
    const key = sourceKey(row);
    if (selectedRows.value[key]) delete selectedRows.value[key];
    else if (!unavailable(row)) selectedRows.value[key] = batchDraft(row);
  }
  let sequence = 0;
  function close() {
    ++sequence;
    batchIds.value = [];
    currentBatch.value = '';
    isOpen.value = false;
    original.value = undefined;
    selectedRows.value = {};
    batchMode.value = false;
    draft.value = {};
    sources.value = [];
    selected.value = undefined;
    keyword.value = '';
    ticketNo.value = '';
    splitQty.value = undefined;
    reason.value = '';
    tab.value = 'plan';
  }
  async function requestClose() {
    if (!isOpen.value) return true;
    if (busy.value) return false;
    return panel.value?.requestClose() ?? false;
  }
  // 仅撤回上一个来源实际带入的值。手工填写的日期、数量保留，保存时仍核对新配码余量。
  const suggested: Pick<CuttingFields, 'quantity' | 'cutDate'> = {};
  function clearSource() {
    // 责任人只属于已经确认的来源。改选配码后须按新计划重新登记。
    if (selected.value) {
      for (const { key } of duties) delete draft.value[key];
    }
    if (selected.value && suggested.quantity != null && draft.value.quantity === suggested.quantity) delete draft.value.quantity;
    if (selected.value && suggested.cutDate && draft.value.cutDate === suggested.cutDate) delete draft.value.cutDate;
    delete suggested.quantity;
    delete suggested.cutDate;
    selected.value = undefined;
  }
  async function loadSources() {
    if (searching.value || hasBatch.value || !can('add')) return;
    searching.value = true;
    sourceFailed.value = false;
    const token = sequence,
      session = captureSession();
    try {
      sources.value = [];
      clearSource();
      const { data } = await api.sources(keyword.value || undefined);
      if (token === sequence && isCurrentSession(session)) sources.value = data.filter((s) => !s.scheduleId || write('scheduleId', true));
    } catch (e) {
      if (token !== sequence || !isCurrentSession(session)) return;
      sourceFailed.value = true;
      errorReporter.captureError(e);
    } finally {
      searching.value = false;
    }
  }
  function pick(row: CuttingSource) {
    if (busy.value || original.value || batchMode.value || !isOpen.value || !sources.value.includes(row) ||
      !writable('mpsLineId') || !writable('quantity') || !writable('cutDate') || (row.scheduleId && !writable('scheduleId'))) return;
    clearSource();
    selected.value = row;
    if (draft.value.quantity == null) suggested.quantity = draft.value.quantity = row.quantity;
    if (!draft.value.cutDate) suggested.cutDate = draft.value.cutDate = row.cutDate;
  }
  async function load(id?: Id, afterSave = false, expected: CuttingRoster[] = [], originalVersion?: number) {
    loading.value = !afterSave;
    savedIssue.value = '';
    failed.value = false;
    const token = ++sequence, session = captureSession();
    const current = () => token === sequence && isCurrentSession(session) && isOpen.value;
    try {
      if (!can('query') || (afterSave && !id)) throw new Error('裁剪计划不可用');
      const row = id ? (await api.detail(id)).data : undefined;
      if (!current()) return false;
      if (!can('query') || (id && (row?.id !== id || row.version == null))) throw new Error('裁剪计划版本不可用');
      if (id && afterSave && expected.some(hasAssignments)) {
        // 仅对实际写入人员的单据做额外回读，所有计划都按原选择顺序逐张核对。
        const ids = expected.length > 1 ? batchIds.value : [id];
        if (ids.length !== expected.length) throw new Error('裁剪计划返回数量不符');
        for (let index = 0; index < expected.length; index++) {
          if (!hasAssignments(expected[index])) continue;
          const saved = index === 0 ? row : (await api.detail(ids[index])).data;
          if (!current()) return false;
          if (!matchesCrew(saved, ids[index], expected[index], originalVersion)) throw new Error('裁剪责任人或版本待核对');
        }
      }
      await extra.load(row?.id, row?.version, false, row, row ? can('update') && row.status === 'DRAFT' : can('add'), afterSave);
      if (!current()) return false;
      if (!extra.ready.value || extra.problem.value) throw new Error('裁剪扩展资料不可用');
      original.value = row;
      draft.value = row ? {
        ...Object.fromEntries(editable.filter(view).map((k) => [k, row[k]])),
        ...currentCrew(row, crewShown),
      } : {};
      if (afterSave) {
        batchMode.value = false;
        selectedRows.value = {};
        selected.value = undefined;
        sources.value = [];
      }
      if (!id) await loadSources();
      if (!current()) return false;
      loading.value = false;
      await nextTick();
      if (!current()) return false;
      panel.value?.resetChanges?.();
      return true;
    } catch (e) {
      if (current()) {
        failed.value = true;
        savedIssue.value = afterSave ? (expected.some(hasAssignments)
          ? '已提交，未能逐张确认责任人和版本。请关闭后逐张重新打开核对，勿重复提交。'
          : '已保存，暂时无法读取最新记录。请关闭后从列表重新打开。') : '';
        original.value = undefined;
        draft.value = {};
        errorReporter.captureError(e);
      }
      return false;
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  async function showModal(id?: Id, batch = false) {
    if (busy.value || isOpen.value || !can('query')) return;
    if (batch && (id || !can('add') || !can('batch'))) return;
    if (!id) {
      const denied = ['mpsLineId', 'cutDate', 'quantity'].filter((k) => !write(k, true));
      if (denied.length) {
        message.warning('缺少新增权限 ' + denied.map((k) => labels[k]).join('、'));
        return;
      }
    }
    batchMode.value = batch;
    isOpen.value = true;
    await load(id);
  }
  function failure(error: unknown, retain = false) {
    errorReporter.captureError(error);
    const e = error as { data?: { code?: number }; response?: { status?: number } };
    if (e?.data?.code === 30004 || e?.data?.code === 30038 || (e?.data?.code == null && e?.response?.status !== 403)) {
      message.warning('结果未明或版本变化，请刷新核对后再操作');
      if (retain) {
        failed.value = true;
        savedIssue.value = '保存结果或版本待核对。请关闭后从列表重新打开，确认后再操作。';
      } else close();
      emit('reloadList');
    }
  }
  async function save() {
    if (busy.value || !isOpen.value || !editableDraft.value || !dirty.value) return false;
    saving.value = true;
    const token = sequence,
      session = captureSession();
    try {
      const row = original.value;
      if (!row && !batchMode.value && !selected.value) {
        message.warning('请选择一条制单配码或排产');
        return false;
      }
      if (!extra.validate()) return false;
      if (!batchMode.value && !validPlan(draft.value, '')) return false;
      const payload: CuttingPayload = { ...patch.value };
      let expected: CuttingRoster[] = [payload];
      for (const key of editable) {
        if (key in payload && payload[key] == null) {
          message.warning('请填写' + labels[key]);
          return false;
        }
      }
      const restore = panel.value?.captureScroll?.();
      let id = row?.id;
      const config = extra.design.actionConfig();
      if (row) {
        await api.update(extra.attach({ ...payload, id: row.id, version: row.version }), config);
      } else if (batchMode.value) {
        if (!reviewBatch(sourceTable.value)) {
          message.warning('请在完整来源列表中核对全部勾选的配码和件数，再次点击保存');
          return false;
        }
        const plans = batchPlans.value;
        if (!can('batch') || !['mpsLineId', 'cutDate', 'quantity'].every(writable) || plans.some((line) => line.scheduleId && !writable('scheduleId'))) {
          message.warning('请核对批量转入权限和来源填写权');
          return false;
        }
        if (plans.length < 2 || plans.length > maxBatchPlans || plans.some((line) => !line.cutDate || !line.quantity || line.quantity > line.remaining)) {
          message.warning('请至少选择两条配码并核对各行计划日期和可裁件数');
          return false;
        }
        for (const [index, line] of plans.entries()) {
          if (!validPlan({ ...draft.value, ...line }, '第 ' + (index + 1) + ' 张计划，')) {
            currentBatch.value = Object.keys(selectedRows.value)[index];
            return false;
          }
        }
        const entries = plans.map(batchPayload);
        expected = entries;
        const result = await api.createBatch(entries.map((line) => extra.attach({ ...payload, ...line })), config);
        if (token !== sequence || !isCurrentSession(session)) return false;
        const ids = result.data;
        if (Array.isArray(ids) && ids.length === plans.length && ids.every(Boolean) && new Set(ids).size === plans.length) {
          batchIds.value = ids;
          id = ids[0];
        }
      } else {
        const source = selected.value!;
        if (!write('mpsLineId', true) || (source.scheduleId && !write('scheduleId', true))) return false;
        if (!payload.quantity || payload.quantity > source.quantity) {
          message.warning('计划件数超过可裁余量');
          return false;
        }
        id = (await api.create(
          extra.attach({
            ...payload,
            mpsLineId: source.mpsLineId,
            scheduleId: source.scheduleId,
            sourceVersion: source.sourceVersion,
            remaining: source.quantity,
          }),
          config
        )).data;
      }
      if (token !== sequence || !isCurrentSession(session)) return false;
      const saved = batchMode.value ? '已保存 ' + batchPlans.value.length + ' 张裁剪草稿' : '已保存裁剪计划';
      emit('reloadList', id);
      const ready = await load(id, true, expected, row?.version);
      if (ready && isCurrentSession(session)) {
        message.success(saved);
        await restore?.();
      }
      return ready;
    } catch (e) {
      if (token === sequence && isCurrentSession(session)) failure(e, true);
      return false;
    } finally {
      saving.value = false;
    }
  }
  async function run(action: CuttingAction) {
    const row = original.value;
    if (!row || busy.value || dirty.value || failed.value || !act(action)) return;
    saving.value = true;
    const token = sequence,
      session = captureSession();
    try {
      const input: TicketAction = { id: row.id, version: row.version };
      if (!['approve', 'unapprove', 'void'].includes(action)) {
        if (!ticketNo.value) {
          message.warning('请扫描或选择工票');
          return;
        }
        input.ticketNo = ticketNo.value;
        if (action === 'split') input.splitQty = splitQty.value;
        if (action === 'exception') input.reason = reason.value;
      }
      await api.act(action, input);
      if (token !== sequence || !isCurrentSession(session)) return;
      message.success(actions[action] + '成功');
      ticketNo.value = '';
      reason.value = '';
      splitQty.value = undefined;
      emit('reloadList');
      if (action === 'approve') tab.value = 'cards';
      if (action === 'unapprove') tab.value = 'plan';
      await load(row.id);
    } catch (e) {
      if (token === sequence && isCurrentSession(session)) failure(e);
    } finally {
      saving.value = false;
    }
  }
  // 字段和员工范围变窄时立即丢弃旧授权下的姓名、当前草稿和在途回读。
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap,
    () => duties.flatMap(({ key }) => [view(key), write(key, true), write(key, false)]).join(',')],
    () => { if (isOpen.value) close(); }, { flush: 'sync' });
  onBeforeUnmount(() => {
    ++sequence;
  });
  defineExpose({ showModal, requestClose, isOpen, busy, dirty });

  const rowAnchors = useReferenceAnchors();
  const candidateReferences = useProductionReferences(() => sources.value, [
    {
      source: 'mpsOrder', label: '制单', slot: 'mpsId',
      enabled: () => isOpen.value && !original.value && view('mpsLineId') && view('mpsNumber') && rowAnchors.visible('mpsNumber'),
      id: row => row.mpsId,
    },
    {
      source: 'supplySchedule', label: '排产单', slot: 'scheduleId',
      enabled: () => isOpen.value && !original.value && view('scheduleId')
        && view('scheduleNumber') && rowAnchors.visible('scheduleNumber'), id: row => row.scheduleId,
    },
  ]);
  const candidateDisplayColumns = computed(() => [...(sourceColumns.value), ...candidateReferences.value]);
</script>
<style scoped>
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(195px, 100%), 1fr));
    gap: 0 16px;
  }
  .grid :deep(.ant-input-number),
  .grid :deep(.ant-picker) {
    width: 100%;
  }
  .grid .notes {
    grid-column: 1 / -1;
  }
  .crew-target {
    display: grid;
    gap: 5px;
    margin-bottom: 12px;
  }
  .crew-target :deep(.ant-select) {
    width: 100%;
    min-width: 0;
  }
  .source {
    min-width: 0;
    margin-bottom: 14px;
  }
  .source > .ant-alert {
    margin-bottom: 10px;
  }
  .pick {
    padding-inline: 4px;
  }
  .scanner {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    min-width: 0;
  }
  .source :deep(.ant-space-item),
  .scanner :deep(.ant-space-item) {
    min-width: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .summary {
    margin: 6px 0 10px;
    overflow-wrap: anywhere;
  }
</style>
