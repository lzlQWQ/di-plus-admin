<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :title="title"
    :navigation="batch && !blocked && navigation?.recordKey === batch.id ? navigation : undefined"
    :busy="busy || !!action"
    :tracking-ready="!loading"
    :draft="draft"
    :dirty="dirty"
    :change-labels="labels"
    :save-changes="canPrecheck ? precheck : undefined"
    save-label="登记并预检"
    @close="close"
  >
    <a-skeleton v-if="loading" active />
    <a-alert v-else-if="blocked" show-icon type="warning" :message="blocked" />
    <template v-else>
      <template v-if="creating">
        <RecordSection title="登记来源" hint="同批同内容可重复核对，更正原始数据请更换批次号。">
          <a-form class="fields" layout="vertical" :model="draft" :disabled="saving">
            <a-form-item label="来源批次号" name="batchNo" required>
              <a-input v-model:value="draft.batchNo" :maxlength="64" placeholder="字母、数字、点、下划线或短横线" />
            </a-form-item>
            <a-form-item label="来源系统" name="sourceSystem" required>
              <EnumSelect
                v-model:value="draft.sourceSystem"
                enum-name="SRM_MIGRATION_SOURCE_ENUM"
                :disabled="saving || hasSourceData"
                @change="sourceChanged"
              />
            </a-form-item>
            <a-form-item label="对象类型" name="objectType" required>
              <EnumSelect
                v-model:value="draft.objectType"
                enum-name="SRM_MIGRATION_OBJECT_ENUM"
                :disabled="saving || hasSourceData"
                :hidden-option="can('reconcile') && draft.sourceSystem === 'YIZHI' ? [] : ['RECONCILE']"
              />
            </a-form-item>
            <a-form-item label="增量截止时间" name="cutoffTime" required>
              <a-date-picker v-model:value="draft.cutoffTime" show-time value-format="YYYY-MM-DD HH:mm:ss" style="width: 100%" />
            </a-form-item>
            <a-form-item label="模板版本" name="templateVersion">
              <a-input :value="draft.templateVersion" disabled />
            </a-form-item>
          </a-form>
        </RecordSection>
        <RecordSection title="来源数据" child>
          <template #meta><CopyIcon v-if="header" :value="header" label="复制表头" /></template>
          <a-empty v-if="!draft.objectType" description="选择对象类型后可复制对应表头" />
          <template v-else>
            <a-alert show-icon type="info" :message="guidance[draft.objectType]" />
            <p v-if="hasCooperationState">合作状态可填待考察、打样中、试单中、正式合作、限制合作、暂停合作或已淘汰，也可保留原英文代码。</p>
            <p>将表头复制到表格，按文本格式填好后连同表头粘贴，每批最多 500 行。时间格式为 YYYY-MM-DD HH:mm:ss，标记填是或否。凭据只填编号。</p>
            <div class="header-hint">{{ header.split('\t').join(' · ') }}</div>
            <a-textarea
              v-model:value="draft.lines"
              :disabled="saving"
              data-change-field="lines"
              aria-label="粘贴来源表"
              :rows="6"
              wrap="off"
              placeholder="从表格粘贴，列之间用制表符分隔"
            />
            <a-alert v-if="draft.lines && parsed.issue" type="error" show-icon :message="parsed.issue" />
            <p v-else-if="parsed.lines.length">已识别 {{ parsed.lines.length }} 行。登记后逐行核对差异，确认前不会变更业务资料。</p>
            <p v-if="hasSourceData">如需切换来源系统或对象类型，请先清空已粘贴的数据，避免将同一批资料登记到其他来源。</p>
          </template>
        </RecordSection>
      </template>
      <RecordSection v-else-if="batch" title="批次核对">
        <template #meta>
          <EnumTag v-if="view('state')" enum-name="SRM_MIGRATION_STATE_ENUM" :value="batch.state" />
          <EnumTag v-if="view('objectType')" enum-name="SRM_MIGRATION_OBJECT_ENUM" :value="batch.objectType" />
          <a-button type="link" @click="collapsed = !collapsed">{{ collapsed ? '展开批次' : '收起批次' }}</a-button>
        </template>
        <div v-if="!collapsed" class="fields summary">
          <div v-for="key in summary" :key="key">
            <span>{{ batchLabels[key] }}</span>
            <EnumTag v-if="key === 'sourceSystem'" enum-name="SRM_MIGRATION_SOURCE_ENUM" :value="batch.sourceSystem" />
            <strong v-else>{{ batch[key] ?? '—' }}</strong>
          </div>
        </div>
        <strong v-if="readyCount != null">待确认 {{ readyCount }} 行</strong>
        <a-alert
          v-if="balance != null"
          show-icon
          :type="balance ? 'success' : 'warning'"
          :message="balance ? '来源行数与成功、跳过、异常合计一致' : '来源行数与成功、跳过、异常合计不一致，请核查'"
        />
        <a-alert v-if="reconcile" show-icon type="info" message="仅记录与旧衣智的差异。待同步清单供人工核对，不会写回或停用整家供方。" />
      </RecordSection>
      <InlineFields v-if="creating || !collapsed" :disabled="!creating || saving" :unsaved="dirty" />
      <RecordSection v-if="batch && view('lines') && lineColumns.length" title="逐行核对" child>
        <a-tabs v-model:active-key="tab" @change="resetDetails">
          <a-tab-pane key="all" tab="全部记录" />
          <a-tab-pane v-if="view('result')" key="failed" tab="异常清单" />
          <a-tab-pane v-if="view('result')" key="skipped" tab="已跳过" />
          <a-tab-pane v-if="reconcile && view('pendingSync')" key="pending" tab="待同步" />
        </a-tabs>
        <div v-if="tab === 'failed' && problems.length" class="problems">
          <a-button
            v-for="[description, count] in problems"
            :key="description"
            :type="issue === description ? 'primary' : 'default'"
            @click="selectProblem(description)"
          >
            {{ description }}（{{ count }}）
          </a-button>
        </div>
        <RecordTable
          @column-visibility="rowAnchors.changed"
          ref="detailTable"
          :key="batch.id"
          v-bind="lineList.table"
          :table-id="TABLE_ID_CONST.SRM.MIGRATION_LINES"
          :columns="[...lineColumns, ...linkedColumns]"
          :data-source="details"
          :local-page="localPage"
          :local-value="lineText"
          :pagination="false"
          :scroll="{ x: 'max-content' }"
          size="small"
          row-key="id"
          bordered
          @local-rows="syncRows"
          @query-change="resetSelection"
          @rows-change="pageRows = $event"
        >
          <template #action>
            <a-button @click="resetDetails">重置筛选</a-button>
            <a-button v-if="mayResolve" :disabled="!canResolve" :title="canResolve ? undefined : '请选择一条异常记录'" @click="ask('resolve')"
              >跳过异常行</a-button
            >
          </template>
          <template #bodyCell="{ column, record }">
            <EnumTag v-if="column.dataIndex === 'result'" enum-name="SRM_MIGRATION_RESULT_ENUM" :value="record.result" />
            <span v-else class="cell">{{ lineText(record, column.dataIndex) ?? '—' }}</span>
          </template>
        </RecordTable>
        <div class="query-table-page">
          <span class="record-count">已选 {{ lineList.selected.length }} 条</span>
          <a-pagination
            :current="page"
            :page-size="size"
            :total="matched.length"
            show-size-changer
            show-quick-jumper
            show-less-items
            :page-size-options="PAGE_SIZE_OPTIONS"
            :show-total="showTableTotal"
            @change="switchPage"
          />
        </div>
      </RecordSection>
    </template>

    <template #footer>
      <a-space wrap>
        <a-button :disabled="busy || !!action" @click="requestClose">{{ creating ? '取消' : '关闭' }}</a-button>
        <a-button v-if="creating && can('precheck') && !blocked" type="primary" :loading="saving" :disabled="!canPrecheck" @click="precheck"
          >预检并查看差异</a-button
        >
        <a-button v-if="checked && can('retry')" :disabled="!canRetry" @click="ask('retry')">重跑预检</a-button>
        <a-button v-if="checked && can('import')" type="primary" :disabled="!canImport" :title="importIssue" @click="ask('import')">{{
          importLabel
        }}</a-button>
        <span v-if="checked && can('import') && importIssue">{{ importIssue }}</span>
      </a-space>
    </template>
  </RecordPanel>
  <a-modal
    v-if="action && batch"
    open
    :title="action === 'resolve' ? '跳过异常行' : action === 'retry' ? '重跑预检' : importLabel"
    :mask-closable="false"
    :keyboard="!saving"
    :closable="!saving"
    @cancel="dismiss"
  >
    <p v-if="view('batchNo')">来源批次号 {{ batch.batchNo }}</p>
    <template v-if="action === 'resolve'">
      <p v-if="view('lineNo')">将跳过第 {{ target?.lineNo }} 行，保留来源记录及原因。</p>
      <p v-if="view('difference')">{{ target?.difference }}</p>
      <a-textarea
        v-model:value="reason"
        :maxlength="500"
        :rows="3"
        :disabled="saving"
        aria-label="跳过原因"
        placeholder="填写跳过原因，最多 500 字"
      />
    </template>
    <p v-else-if="action === 'retry'">按原始记录重新执行整批预检，完成后请复核最新差异。</p>
    <template v-else>
      <p>本次处理整个批次，包含其他页和当前筛选外的记录。已明确跳过的行不参与导入。</p>
      <a-alert type="warning" show-icon :message="batch.objectType && guidance[batch.objectType]" />
    </template>
    <template #footer>
      <div style="text-align: left">
        <a-space
          ><a-button :disabled="saving" @click="dismiss">取消</a-button>
          <a-button type="primary" :loading="saving" :disabled="action === 'resolve' && !reason.trim()" @click="confirm">确定</a-button>
        </a-space>
      </div>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
  import { message } from 'ant-design-vue';
  import type { Batch, BatchFields, MigrationLine, SourceLine } from '/@/api/business/srm/migration/migration-model';
  import { migrationApi as api } from '/@/api/business/srm/migration/migration-api';
  import { useDetailPage } from '/@/components/business/design/detail-page';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import CopyIcon from '/@/components/framework/copy-icon/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import { useRecordList, type RecordNavigation } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { validRecord, useSaveReceipt } from '../retained';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import {
    resource,
    required,
    batchLabels,
    sourceLabels,
    lineLabels,
    guidance,
    inputColumns,
    parseSource,
    sourceText,
    checkBalance,
    SRM_MIGRATION_RESULT_ENUM,
  } from '/@/constants/business/srm/migration/migration-const';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { usePartyReferences, useSrmReference } from '/@/components/business/srm/references';
  import type { Id } from '/@/types/id';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const user = useUserStore();
  const extra = useInlineFields(resource);
  const session = captureSession();
  const can = (op: string) => user.permissionsReady && user.hasPermission('srm:migration:' + op);
  const view = (key: string) => user.canViewField(resource, key);
  const write = (key: string) => view(key) && user.canEditField(resource + 'Create', key);
  const labels = { ...batchLabels, ...sourceLabels, lines: '来源数据' };
  const missing = computed(() => required.filter((key) => !write(key)));
  const open = ref(false);
  const loading = ref(false);
  const saving = ref(false);
  const busy = computed(() => loading.value || saving.value);
  const blocked = ref('');
  const { capture } = useSaveReceipt(panel, blocked);
  const collapsed = ref(false);
  const batch = ref<Batch>();
  const creating = ref(false);
  const draft = ref<Omit<BatchFields, 'cutoffTime'> & { cutoffTime?: string | null; lines?: string }>({});
  const hasSourceData = computed(() => !!draft.value.lines?.trim());
  function sourceChanged() {
    if (draft.value.sourceSystem !== 'YIZHI' && draft.value.objectType === 'RECONCILE') draft.value.objectType = undefined;
  }
  const dirty = computed(
    () =>
      creating.value && !blocked.value &&
      (extra.dirty.value ||
        !!(draft.value.batchNo || draft.value.sourceSystem || draft.value.objectType || draft.value.lines || draft.value.cutoffTime))
  );
  const title = computed(() =>
    creating.value ? '新建迁移预检' : '迁移批次' + (view('batchNo') && batch.value?.batchNo ? ' · ' + batch.value.batchNo : '')
  );
  const summary = computed(() =>
    (Object.keys(batchLabels) as (keyof typeof batchLabels)[]).filter((key) => view(key) && !['state', 'objectType'].includes(key))
  );
  const countsVisible = () => ['totalCount', 'failCount', 'skipCount', 'successCount', 'state'].every(view);
  const balance = computed(() => (batch.value && countsVisible() && batch.value.state === 'IMPORTED' ? checkBalance(batch.value) : undefined));
  const readyCount = computed(() => {
    const row = batch.value;
    if (!countsVisible() || row?.state !== 'CHECKED' || row.totalCount == null || row.skipCount == null || row.failCount == null) return;
    return row.totalCount - row.skipCount - row.failCount;
  });
  const template = computed(() => (draft.value.objectType ? inputColumns(draft.value.objectType, write) : []));
  const hasCooperationState = computed(() => template.value.some((column) => column.key === 'cooperationState'));
  const header = computed(() => template.value.map((c) => c.label).join('\t'));
  const parsed = computed(() => parseSource(draft.value.lines ?? '', template.value));

  const reconcile = computed(() => view('objectType') && batch.value?.objectType === 'RECONCILE' && can('reconcile'));
  const tab = ref('all');
  const issue = ref('');
  const problems = computed(() => {
    const groups = new Map<string, number>();
    if (['lines', 'result', 'difference', 'failCount'].every(view)) {
      for (const { result, difference } of batch.value?.lines ?? []) {
        if (result === 'FAILED' && difference) groups.set(difference, (groups.get(difference) ?? 0) + 1);
      }
    }
    return [...groups];
  });
  const details = computed(() => {
    if (!view('lines') || !batch.value?.lines || (batch.value.objectType === 'RECONCILE' && !can('reconcile'))) return [];
    return batch.value.lines.filter((line) => {
      if (tab.value === 'pending') return reconcile.value && view('pendingSync') && line.pendingSync === true;
      if (tab.value === 'failed') return view('result') && line.result === 'FAILED' && (!issue.value || line.difference === issue.value);
      if (tab.value === 'skipped') return view('result') && line.result === 'SKIPPED';
      return true;
    });
  });
  const lineColumns = computed(() => {
    const excluded = ['ownerId'];
    if (!user.hasPermission('srm:score:query') || !['items', 'score'].every((key) => user.canViewField('srmScore', key))) excluded.push('scores');
    if (!view('objectType') || batch.value?.objectType === 'PERSON') excluded.push('targetId', 'sourceId');
    if (!reconcile.value) excluded.push('pendingSync');
    const source = Object.entries(sourceLabels).filter(
      ([key]) => view(key) && !excluded.includes(key) && batch.value?.lines?.some((row) => row.source?.[key as keyof SourceLine] != null)
    );
    return [...Object.entries(lineLabels), ...source]
      .filter(([key]) => view(key) && !excluded.includes(key))
      .map(([dataIndex, title]) => ({
        dataIndex,
        title,
        width: ['difference', 'scores', 'reason'].includes(dataIndex) ? 300 : dataIndex === 'lineNo' ? 100 : 166,
      }));
  });
  // 仅以服务端预检确认的本系统档案 ID 作关联。未校验或已跳过的导入值、原系统流水号不能用于查档。
  const verified = computed(() => details.value.filter((line) =>
    (line.result === 'READY' || line.result === 'SUCCESS') && !!line.source && !line.source.unreadable
  ));
  const mayReadSource = () => open.value && can('query') && !blocked.value && !loading.value && !!batch.value &&
    ['objectType', 'lines', 'result'].every(view) && verified.value.length > 0;
  const archiveBatch = () => ['SUPPLIER', 'FACTORY'].includes(batch.value?.objectType ?? '');
  const verifiedRows = computed(() => new Set(verified.value));
  const verifiedRow = (line: MigrationLine) => verifiedRows.value.has(line);
  const rowAnchors = useReferenceAnchors();
  const linked = (key: string) => view(key) && rowAnchors.visible(key);
  const parties = usePartyReferences<MigrationLine>({
    rows: () => verified.value, current: true, view: 'detail',
    enabled: () => mayReadSource() && (archiveBatch() ? linked('targetId') :
      ['HISTORY', 'RELATION', 'SCORE', 'RECONCILE', 'ACCOUNT', 'MATERIAL'].includes(batch.value?.objectType ?? '') && linked('archiveId')),
    id: (line) => verifiedRow(line) ? (archiveBatch() ? line.source?.targetId : line.source?.archiveId) : undefined,
    type: () => batch.value?.objectType === 'FACTORY' ? 2 : ['SUPPLIER', 'MATERIAL'].includes(batch.value?.objectType ?? '') ? 1 : 'both',
  });
  const categories = useSrmReference<MigrationLine>({
    source: 'srmDirectory', slot: 'category', label: '当前供货分类', rows: () => verified.value, view: 'detail',
    enabled: () => mayReadSource() && (batch.value?.objectType === 'CATEGORY' ? linked('targetId') :
      ['RELATION', 'SCORE', 'RECONCILE', 'MATERIAL'].includes(batch.value?.objectType ?? '') && linked('categoryId')),
    id: (line) => verifiedRow(line) ? (batch.value?.objectType === 'CATEGORY' ? line.source?.targetId : line.source?.categoryId) : undefined,
  });
  function useMaterialColumns(source: string, name: string) {
    const match = (line: MigrationLine) => line.source?.mainName === name;
    return useSrmReference<MigrationLine>({
      source, slot: 'material', label: '当前' + name, view: 'detail', rows: () => verified.value.filter(match),
      enabled: () => mayReadSource() && batch.value?.objectType === 'MATERIAL' && view('mainName') && linked('targetId') && verified.value.some(match),
      id: (line) => verifiedRow(line) && match(line) ? line.source?.targetId : undefined,
    });
  }
  const fabrics = useMaterialColumns('materialItem', '面料');
  const accessories = useMaterialColumns('materialAccessory', '辅料');
  const linkedColumns = computed(() => [...parties.value, ...categories.value, ...fabrics.value, ...accessories.value]);
  function lineText(row: MigrationLine, key: string) {
    if (!view('lines') || !view(key)) return;
    if (key === 'result') return row.result && SRM_MIGRATION_RESULT_ENUM[row.result].desc;
    if (key === 'invoiceAbility') return row.invoiceAbility && { YES: '可开票', NO: '不可开票', UNKNOWN: '待确认' }[row.invoiceAbility];
    if (key === 'pendingSync') return row.pendingSync == null ? undefined : row.pendingSync ? '是' : '否';
    if (Object.hasOwn(sourceLabels, key)) return sourceText(row.source, key as keyof SourceLine);
    if (Object.hasOwn(lineLabels, key)) return row[key as keyof typeof lineLabels];
  }
  const { detailTable, page, size, matched, localPage, switchPage, queryChanged, syncRows } = useDetailPage(details);
  const pageRows = shallowRef<MigrationLine[]>([]);
  const lineList = useRecordList<MigrationLine>(() => pageRows.value, { disabled: () => busy.value || !!action.value });
  function resetSelection() {
    lineList.clear();
    lineList.locate(undefined);
    queryChanged();
  }
  function resetDetails() {
    issue.value = '';
    detailTable.value?.reset();
    resetSelection();
  }
  function selectProblem(value: string) {
    issue.value = issue.value === value ? '' : value;
    resetSelection();
  }

  let sequence = 0;
  onBeforeUnmount(() => {
    sequence++;
  });
  const current = (ticket: number) => ticket === sequence && isCurrentSession(session) && can('query') && open.value;
  function close() {
    sequence++;
    open.value = false;
    batch.value = undefined;
    draft.value = {};
    creating.value = false;
    resetDetails();
  }
  const requestClose = () => panel.value?.requestClose() ?? true;
  async function showModal(id?: Id) {
    if (!can('query') || !isCurrentSession(session) || open.value || busy.value) return false;
    if (!id) {
      if (!can('precheck')) return false;
      if (missing.value.length) {
        message.warning('缺少以下字段的查看或新增权限：' + missing.value.map((key) => labels[key]).join('、'));
        return false;
      }
    }
    const ticket = ++sequence;
    blocked.value = '';
    collapsed.value = false;
    creating.value = !id;
    draft.value = id ? {} : { templateVersion: 'SRM-1' };
    tab.value = 'all';
    loading.value = true;
    open.value = true;
    try {
      if (id) {
        const { data } = await api.detail(id);
        if (!current(ticket)) return false;
        if (data.id !== id || (data.objectType === 'RECONCILE' && !can('reconcile'))) {
          close();
          return false;
        }
        batch.value = data;
      }
      await extra.load(id, batch.value?.version, false, batch.value, !id && can('precheck'));
      return current(ticket);
    } catch (error) {
      if (current(ticket)) {
        errorReporter.captureError(error);
        close();
      }
      return false;
    } finally {
      loading.value = false;
    }
  }
  defineExpose({ showModal, requestClose, open, dirty });

  function handleFailure(error: unknown) {
    const { code } = readSaveFailure(error);
    if (!code || code === 30004 || code === 30038 || code === 30005) {
      blocked.value = !code || code === 30004 ? '请求结果未知，请关闭后刷新批次核对。' : '数据版本或权限已变化，请重新打开批次。';
      emit('reloadList');
    }
    errorReporter.captureError(error);
  }
  const canPrecheck = computed(() => creating.value && can('precheck') && !missing.value.length && !blocked.value && !loading.value);
  async function precheck() {
    const ticket = sequence;
    if (!canPrecheck.value || !current(ticket) || saving.value) return;
    saving.value = true;
    try {
      const { batchNo, sourceSystem, objectType, cutoffTime, templateVersion } = draft.value;
      if (!batchNo || !/^[a-zA-Z0-9_.-]{1,64}$/.test(batchNo)) return message.warning('来源批次号需为 1 至 64 位字母、数字、点、下划线或短横线。');
      if (!sourceSystem || !objectType || !cutoffTime || !templateVersion) return message.warning('请填写来源系统、对象类型和截止时间。');
      if (objectType === 'RECONCILE' && (!can('reconcile') || sourceSystem !== 'YIZHI'))
        return message.warning('旧衣智差异仅限授权人员选择旧衣智来源。');
      if (parsed.value.issue) return message.warning(parsed.value.issue);
      if (!extra.validate()) return;
      const payload = extra.attach({ batchNo, sourceSystem, objectType, cutoffTime, templateVersion, lines: parsed.value.lines });
      const retain = capture(() => ticket === sequence && open.value && isCurrentSession(session));
      const data = (await api.precheck(payload))?.data;
      if (!current(ticket)) return;
      message.success('批次已登记，请核对逐行结果。');
      emit('reloadList', data?.id);
      creating.value = false;
      draft.value = {};
      return await retain(async () => {
        if (!validRecord(data, data?.id) || (data.batchNo && data.batchNo !== batchNo) ||
            (data.objectType && data.objectType !== objectType) || (objectType === 'RECONCILE' && !can('reconcile'))) return false;
        await extra.load(data.id, data.version, false, data, false, true);
        if (!current(ticket) || !extra.ready.value || extra.problem.value) return false;
        batch.value = data;
        return true;
      }, '批次已登记');
    } catch (error) {
      if (current(ticket)) handleFailure(error);
    } finally {
      saving.value = false;
    }
  }

  type Action = 'retry' | 'import' | 'resolve';
  const action = ref<Action>();
  const reason = ref('');
  const target = ref<MigrationLine>();
  const checked = computed(() => view('state') && batch.value?.state === 'CHECKED');
  const active = computed(
    () =>
      checked.value &&
      !blocked.value &&
      view('objectType') &&
      !!batch.value?.objectType &&
      (batch.value.objectType !== 'RECONCILE' || can('reconcile'))
  );
  const mayResolve = computed(() => active.value && can('resolve') && view('result') && view('reason') && user.canEditField(resource, 'reason'));
  const canResolve = computed(() => mayResolve.value && lineList.single?.result === 'FAILED');
  const canRetry = computed(() => active.value && can('retry'));
  const importLabel = computed(() => (reconcile.value || batch.value?.objectType === 'HISTORY' ? '确认归档' : '确认导入'));
  const importIssue = computed(() => {
    if (!active.value || !view('failCount') || batch.value?.failCount == null) return '请先核对批次信息及异常数';
    if (batch.value.failCount !== 0) return '请先处理异常行';
    if (batch.value.objectType === 'SCORE' && !can('exempt')) return '历史评分导入需独立免审授权';
    if (batch.value.objectType === 'SCORE' && !['items', 'score'].every((key) => user.canEditField('srmScoreCreate', key)))
      return '缺少评分明细或分值新增权';
    return undefined;
  });
  const canImport = computed(() => can('import') && !importIssue.value);
  function allowed(op: Action) {
    return op === 'resolve' ? canResolve.value : op === 'retry' ? canRetry.value : canImport.value;
  }
  function ask(op: Action) {
    if (busy.value || action.value || !current(sequence) || !allowed(op)) return;
    reason.value = '';
    target.value = op === 'resolve' ? lineList.single : undefined;
    action.value = op;
  }
  function dismiss() {
    if (saving.value) return;
    action.value = undefined;
    reason.value = '';
    target.value = undefined;
  }
  async function confirm() {
    const ticket = sequence;
    const row = batch.value;
    const op = action.value;
    if (!op || !row || busy.value || !current(ticket) || !allowed(op)) return;
    if (op === 'resolve' && (!reason.value.trim() || !target.value || target.value.id !== lineList.single?.id)) return;
    saving.value = true;
    try {
      const retain = capture(() => ticket === sequence && open.value && isCurrentSession(session));
      const response =
        op === 'resolve'
          ? await api.resolve(row, target.value!.id, reason.value.trim())
          : op === 'retry'
          ? await api.retry(row)
          : await api.importBatch(row);
      if (!current(ticket)) return;
      const data = response?.data;
      const label = op === 'resolve' ? '已记录跳过原因' : op === 'retry' ? '已重跑预检' : '已处理，请核对逐行结果';
      message.success(label);
      emit('reloadList', row.id);
      await retain(async () => {
        if (!validRecord(data, row.id, row.version) || (data.objectType === 'RECONCILE' && !can('reconcile'))) return false;
        await extra.load(data.id, data.version, false, data, false, true);
        if (!current(ticket) || !extra.ready.value || extra.problem.value) return false;
        await lineList.refreshAfterSave(() => {
          batch.value = data;
        });
        return current(ticket);
      }, label);
    } catch (error) {
      if (current(ticket)) handleFailure(error);
    } finally {
      saving.value = false;
      dismiss();
    }
  }
</script>
<style scoped>
  .problems {
    max-width: 100%;
    margin-bottom: 12px;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .problems :deep(.ant-btn) {
    white-space: normal;
    height: auto;
    min-height: 32px;
    overflow-wrap: anywhere;
  }
  .fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(215px, 100%), 1fr));
    column-gap: 16px;
  }
  .summary {
    row-gap: 12px;
    margin-bottom: 12px;
  }
  .summary div {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
  }
  .summary span,
  p,
  .header-hint {
    color: var(--di-secondary);
  }
  .header-hint {
    margin-bottom: 8px;
    line-height: 1.75;
  }
  p {
    margin: 10px 0;
  }
  .cell,
  p,
  .summary strong {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
</style>
