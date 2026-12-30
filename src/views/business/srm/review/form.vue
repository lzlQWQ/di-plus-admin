<template>
  <RecordPanel
    ref="panel"
    v-model:open="open"
    :title="batch ? '批量保持原评分' : '评估任务详情'"
    :busy="busy"
    :navigation="batch || results.length ? undefined : navigation"
    :tracking-ready="!busyLoading && !warning"
    :dirty="dirty"
    :draft="{ reason, extensions: extra.patch.value }"
    :change-labels="{ reason: '保持依据', extensions: '动态字段' }"
    :save-changes="editable ? save : undefined"
    save-label="保持原评分"
  >
    <a-skeleton v-if="busyLoading" active />
    <a-alert v-else-if="warning" type="warning" show-icon :message="warning" />
    <template v-else-if="results.length && (batch || !succeeded)">
      <a-alert
        :type="succeeded === results.length ? 'success' : 'warning'"
        show-icon
        :message="`已保持 ${succeeded} 条，未确认成功 ${results.length - succeeded} 条`"
        :description="succeeded === results.length ? undefined : '请核对逐行结果，未确认成功的任务请刷新后重新核实。'"
      />
      <RecordTable
        row-key="id"
        :table-id="TABLE_ID_CONST.EMBEDDED.SRM_REVIEW_RESULTS"
        @column-visibility="resultAnchors.changed"
        :columns="[...resultColumns, ...linkedColumns]"
        :data-source="results"
        size="small"
        bordered
        :pagination="false"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <a-tag v-if="column.dataIndex === 'success'" :color="record.success ? 'green' : 'orange'">{{
            record.success ? '已保持' : '未确认成功'
          }}</a-tag>
          <template v-else-if="column.dataIndex === 'center'">{{ display(record, 'center') }}</template>
        </template>
      </RecordTable>
    </template>
    <template v-else>
      <RecordSection
        v-if="batch"
        :title="`已勾选 ${tasks.length} 条评估任务`"
        hint="同一依据将用于所有选中任务，逐条核对中心授权、历史评分、任务版本及在审状态。"
      >
        <a-alert
          v-if="ineligible"
          type="warning"
          show-icon
          :message="`有 ${ineligible} 条首次评分或在审任务不能保持原评分。其余任务仍会逐条办理，请核对提交结果。`"
        />
        <RecordTable
          row-key="id"
          :table-id="TABLE_ID_CONST.EMBEDDED.SRM_REVIEW_TASKS"
          @column-visibility="taskAnchors.changed"
          :columns="[...identityColumns, ...linkedColumns]"
          :data-source="tasks"
          size="small"
          bordered
          :pagination="false"
          :scroll="{ x: 'max-content' }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.dataIndex === 'center'">{{ display(record, 'center') }}</template>
            <template v-else-if="column.dataIndex === 'kind'">{{ display(record, 'kind') }}</template>
            <template v-else-if="column.dataIndex === 'inApproval'">{{ display(record, 'inApproval') }}</template>
          </template>
        </RecordTable>
      </RecordSection>
      <RecordSection v-else-if="current" title="评估任务" hint="供方与分类按生成任务时的资料显示。">
        <dl class="summary">
          <div v-for="key in visible" :key="key">
            <dt>{{ labels[key] }}</dt>
            <dd>{{ display(current, key, view) }}</dd>
          </div>
        </dl>
        <div v-if="linkedColumns.length" class="linked-values">{{ referenceText(linkedColumns, current) }}</div>
        <a-button v-if="source() && current.applicationId" :disabled="busy" @click="openSource">查看评分申请及差异</a-button>
      </RecordSection>
      <RecordSection v-if="editable" child title="保持原评分" hint="仅确认对应中心沿用上次获批评分，不提交评分审批。两个中心完成后才标记已评估。">
        <a-form layout="vertical" :disabled="busy" @submit.prevent>
          <a-form-item
            label="保持依据"
            required
            data-change-field="reason"
            :validate-status="reasonError ? 'error' : undefined"
            :help="reasonError"
          >
            <a-textarea ref="reasonInput" v-model:value="reason" :maxlength="500" :rows="3" show-count placeholder="请说明沿用原评分的依据" />
          </a-form-item>
        </a-form>
      </RecordSection>
      <a-alert v-else-if="current && view('status') && current.status === 'PENDING' && can('keep')" type="info" show-icon
        :message="supplyBlocked ? '当前供方暂不能发起评估或保持原评分。' : keepIssue(current)" />
      <InlineFields v-if="!batch && current" :disabled="!editable || busy" :unsaved="!!reason" />
    </template>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="busy" @click="requestClose">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="canStart"
          :type="editable ? 'default' : 'primary'"
          :disabled="busy || dirty"
          :title="dirty ? '请先处理已填写的保持依据或扩展资料' : ''"
          @click="startScore"
          >发起评估</a-button
        >
        <a-button v-if="editable" type="primary" :loading="saving" :disabled="busyLoading" @click="save">
          {{ batch ? `确认保持 ${tasks.length} 条` : '保持原评分' }}
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue';
  import { message } from 'ant-design-vue';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import { reviewApi } from '/@/api/business/srm/review/review-api';
  import type { ReviewTask } from '/@/api/business/srm/review/review-model';
  import { referenceText, useEvaluationReferences } from '/@/components/business/srm/references';
  import { batchIssue, display, fields, keepItem, keepResults, labels, resource, reviewAccess } from '/@/constants/business/srm/review/review-const';
  import type { Id } from '/@/types/id';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { readSaved, useSaveReceipt } from '../retained';

  const props = defineProps<{ navigation?: RecordNavigation; allowScore?: boolean; supplyBlocked?: boolean }>();
  const emit = defineEmits<{ reloadList: []; source: [id: Id]; score: [task: ReviewTask] }>();
  const { can, view, keep, source, keepIssue, score } = reviewAccess(useUserStore());
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const { capture, warning } = useSaveReceipt(panel);
  const open = ref(false);
  const busyLoading = ref(false);
  const saving = ref(false);
  const busy = computed(() => busyLoading.value || saving.value);
  const tasks = ref<ReviewTask[]>([]);
  const results = ref<ReturnType<typeof keepResults>>([]);
  const succeeded = computed(() => results.value.filter((row) => row.success).length);
  const reason = ref('');
  const reasonInput = shallowRef<{ focus?: () => void }>();
  const attempted = ref(false);
  const reasonError = computed(() => (attempted.value && (!reason.value.trim() || reason.value.length > 500) ? '请填写 1 至 500 字的保持依据' : undefined));
  const extra = useInlineFields(resource);
  const batch = computed(() => tasks.value.length > 1);
  const current = computed(() => (!batch.value ? tasks.value[0] : undefined));
  const resultAnchors = useReferenceAnchors();
  const taskAnchors = useReferenceAnchors();
  // 单条任务由详情字段控制。批量确认与结果回读各自应用本表可见列。
  function linkedField(key: string) {
    if (!view(key) || (key === 'applicationId' && !source())) return false;
    const table = results.value.length ? resultAnchors : batch.value ? taskAnchors : undefined;
    if (!table) return true;
    if (key === 'archiveName' || key === 'archiveId') return table.visible('archiveName');
    if (key === 'relationId') return table.visible('archiveName', 'categoryPath');
    if (key === 'applicationId') return table.visible('scoreVersion');
    return table.ready.value;
  }
  const linkedColumns = useEvaluationReferences<ReviewTask>({
    mode: 'review', view: 'detail', rows: () => results.value.length ? results.value : tasks.value,
    enabled: () => open.value && !busyLoading.value && can('query'),
    field: linkedField,
  });
  const ineligible = computed(() =>
    tasks.value.filter((task) => (view('kind') && task.kind === 'FIRST') || (view('inApproval') && task.inApproval)).length
  );
  const canStart = computed(() => {
    const row = current.value;
    return (
      !warning.value && !props.supplyBlocked && props.allowScore &&
      score() &&
      !results.value.length &&
      row?.status === 'PENDING' &&
      row.canScore === true &&
      !row.inApproval &&
      !!row.center &&
      !!row.relationId
    );
  });
  const editable = computed(
    () => !warning.value && !props.supplyBlocked && !results.value.length && (batch.value ? keep(true) && !batchIssue(tasks.value) : !!current.value && !keepIssue(current.value))
  );
  const dirty = computed(() => open.value && !warning.value && !results.value.length && (!!reason.value || (!batch.value && extra.dirty.value)));
  const visible = computed(() => fields.filter((key) => view(key) && (key !== 'reason' || !editable.value)));
  const identityColumns = computed(() =>
    (['center', 'archiveName', 'categoryPath', 'kind', 'inApproval', 'scoreVersion', 'periodStart'] as const)
      .filter((key) => view(key))
      .map((dataIndex) => ({ dataIndex, title: labels[dataIndex], width: ['categoryPath', 'archiveName'].includes(dataIndex) ? 200 : 125 }))
  );
  const resultColumns = computed(() => [
    { dataIndex: 'success', title: '结果', width: 118, configurable: false },
    ...identityColumns.value.filter((column) => ['center', 'archiveName'].includes(column.dataIndex)),
    { dataIndex: 'message', title: '说明', width: 250, configurable: false },
    ...identityColumns.value.filter((column) => ['categoryPath', 'scoreVersion', 'periodStart'].includes(column.dataIndex)),
  ]);

  let active = true;
  let session = captureSession();
  onBeforeUnmount(() => {
    active = false;
  });
  const valid = () => active && isCurrentSession(session) && can('query');
  const requestClose = () => panel.value?.requestClose() ?? true;
  async function showModal(selection: ReviewTask[]) {
    if (busy.value || !can('query') || !selection.length || (selection.length > 1 && (!keep(true) || batchIssue(selection)))) return;
    session = captureSession();
    tasks.value = [];
    warning.value = '';
    attempted.value = false;
    reason.value = '';
    results.value = [];
    open.value = true;
    if (selection.length > 1) {
      tasks.value = [...selection];
      return;
    }
    busyLoading.value = true;
    try {
      const { data } = await reviewApi.queryDetail(selection[0].id);
      if (!valid()) return;
      tasks.value = [data];
      await extra.load(data.id, data.version, false, data, editable.value);
      return valid();
    } catch (error) {
      if (valid()) {
        open.value = false;
        errorReporter.captureError(error);
      }
    } finally {
      busyLoading.value = false;
    }
  }
  async function openSource() {
    const id = current.value?.applicationId;
    if (id && (await requestClose()) && valid() && source()) emit('source', id);
  }
  function startScore() {
    if (!current.value || !canStart.value || busy.value || dirty.value || !valid()) return;
    emit('score', current.value);
  }
  async function save() {
    if (busy.value || !editable.value || !valid()) return;
    attempted.value = true;
    if (reasonError.value) {
      reasonInput.value?.focus?.();
      return;
    }
    saving.value = true;
    try {
      if (!batch.value && !extra.validate()) return;
      const items = tasks.value.map((row) => keepItem(row, reason.value));
      const sessionAtSave = session;
      const currentRecord = () => active && open.value && sessionAtSave === session && isCurrentSession(sessionAtSave);
      const retain = capture(currentRecord);
      const { data } = batch.value ? await reviewApi.batchKeep(items) : await reviewApi.keep(extra.attach(items[0]));
      if (!currentRecord()) return false;
      results.value = keepResults(tasks.value, data);
      emit('reloadList');
      if (succeeded.value === 1 && !batch.value) {
        message.success('已保持本中心原评分');
        return await retain(async () => {
          if (!can('query')) return false;
          const detail = await readSaved(items[0].id, reviewApi.queryDetail, items[0].version);
          if (!detail || !currentRecord() || !can('query')) return false;
          tasks.value = [detail];
          reason.value = '';
          attempted.value = false;
          await extra.load(detail.id, detail.version, false, detail, false, true);
          return currentRecord() && can('query') && extra.ready.value && !extra.problem.value;
        }, '已保持本中心原评分');
      }
      await nextTick();
      if (!currentRecord()) return false;
      panel.value?.resetChanges?.();
      return succeeded.value === items.length;
    } catch (error) {
      if (!valid()) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (code == null || code === 30004 || code === 30038) {
        warning.value = code === 30038 ? '任务已变化，请重新核对' : '请求结果未知，请刷新核对后再操作';
        emit('reloadList');
      }
    } finally {
      saving.value = false;
    }
  }
  defineExpose({ showModal, requestClose, isOpen: open, busy, dirty });
</script>

<style scoped>
  .summary {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 195px), 1fr));
    gap: 12px;
  }
  dt {
    color: var(--di-secondary);
  }
  dd {
    margin: 4px 0 0;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
</style>
