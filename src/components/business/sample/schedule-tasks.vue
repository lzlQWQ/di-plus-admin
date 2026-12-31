<template>
  <a-modal :open="true" :title="title + ' · 选择排期任务'" :width="1020" @cancel="cancel">
    <p v-if="loading" role="status"><a-spin size="small" /> 正在读取排期任务…</p>
    <template v-else-if="plan">
      <p>
        <span v-if="canSee('number') && source.number">排期 {{ source.number }} · </span>样品订单 {{ plan.sourceName }}
      </p>
      <ReferenceValues v-if="canSee('number')" source="sampleSchedule" label="排期" :id="plan.id" :enabled="allowed" />
      <ReferenceValues source="sampleOrder" label="样品订单" :id="referenceId(plan.sourceId)" :enabled="allowed && !!plan.sourceName" />
      <p class="hint">
        只预填勾选任务的计划件数。请在草稿中核对实际件数，并另填{{ target === 'progress' ? '进度' : '工时' }}。
        <span v-if="carryCode">任务条码将带入计件工作号。</span>
      </p>
      <SampleImportLines
        v-if="rows.length"
        title="排期任务"
        :table-id="TABLE_ID_CONST.BUSINESS.SAMPLE_SCHEDULE_TASK_PICK"
        :rows="rows"
        :columns="columns"
        :disabled="checking"
        @pick="selected = $event"
      />
      <a-empty v-else description="排期没有可查看的任务，请核对排期和字段权限" />
    </template>
    <template #footer>
      <a-space wrap style="display: flex">
        <a-button @click="cancel">取消</a-button>
        <a-button type="primary" :disabled="!seed || !allowed" :loading="checking" @click="apply"> {{ title }}（{{ selected.length }} 项） </a-button>
        <span v-if="seed" aria-live="polite">{{ summary }}</span>
      </a-space>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
  import { referenceId } from '/@/components/business/workforce/references';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { compareNumber } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { sampleApi, type DocumentRow } from '/@/api/business/sample/sample-api';
  import { scheduleSeed, taskIssue, type ScheduleTarget } from '/@/api/business/sample/sample-drafts';
  import { canReadScheduleLine, completeTask, hasTaskReference } from '/@/api/business/sample/task-source';
  import SampleImportLines from './sample-import-lines.vue';

  const props = defineProps<{ source: DocumentRow; target: ScheduleTarget; enabled: boolean; write: (key: string) => boolean }>();
  const emit = defineEmits<{ cancel: []; apply: [seed: DocumentRow] }>();
  const user = useUserStore();
  const title = computed(() => (props.target === 'progress' ? '填报进度' : '登记产能'));
  const canSee = (key: string) => user.canViewField('sampleSchedule', key);
  const node = computed(() => canSee('nodeId') && user.hasPermission('support:dict:query'));
  const allowed = computed(
    () =>
      props.enabled &&
      user.permissionsReady &&
      user.hasPermission('sample:schedule:query') &&
      ['status', 'sourceId', 'lines', 'employeeId', 'quantity'].every(canSee) &&
      (props.target !== 'progress' || node.value)
  );
  const carryCode = computed(() => canSee('number') && canSee('taskCode') && props.write('workCode'));
  const loading = ref(true);
  const checking = ref(false);
  const plan = ref<DocumentRow>();
  const selected = ref<number[]>([]);
  function canCarry() {
    return canReadScheduleLine(user, props.target === 'progress') && props.write('orderLineId') && props.write('scheduleLineId');
  }
  function prepare(source: DocumentRow, choice: number[]) {
    const draft = scheduleSeed(source, props.target, choice, carryCode.value);
    if (draft?.lines?.some(hasTaskReference) && !canCarry()) return;
    return draft;
  }
  const rows = computed(() =>
    (plan.value?.lines ?? []).map((row, index) => ({
      seq: index + 1,
      employeeName: row.employeeName,
      quantity: row.quantity,
      ...(node.value ? { nodeName: row.nodeName } : {}),
      ...(carryCode.value ? { taskCode: row.taskCode } : {}),
      ...(canCarry() && completeTask(row) ? { orderLineName: row.orderLineName, scheduleLineName: row.scheduleLineName } : {}),
      issue: hasTaskReference(row) && !canCarry() ? '缺少配码或排期任务权限' : taskIssue(row, props.target),
    }))
  );
  const columns = computed(() => [
    { title: '行', dataIndex: 'seq', width: 52, headerQuery: false },
    ...(rows.value.some((row) => row.orderLineName) ? [
      { title: '样单配码行', dataIndex: 'orderLineName', width: 224, configurable: false },
      { title: '排期任务行', dataIndex: 'scheduleLineName', width: 185, configurable: false },
    ] : []),
    { title: '员工', dataIndex: 'employeeName', width: 136, configurable: false },
    ...(node.value && rows.value.some((row) => row.nodeName) ? [{ title: '节点', dataIndex: 'nodeName', width: 134 }] : []),
    { title: '计划件数', dataIndex: 'quantity', width: 128, align: 'right', headerCompare: compareNumber, configurable: false },
    ...(carryCode.value ? [{ title: '任务条码', dataIndex: 'taskCode', width: 248 }] : []),
    { title: '可用情况', dataIndex: 'issue', width: 164, configurable: false, headerValue: (row: { issue?: string }) => row.issue || '可勾选' },
  ]);
  const seed = computed(() => plan.value && prepare(plan.value, selected.value));
  const summary = computed(() => {
    const lines = seed.value?.lines ?? [];
    const count = new Set(lines.map((row) => row.employeeId)).size;
    const total = lines.reduce((sum, row) => sum + BigInt(String(row.quantity)), 0n);
    return count + ' 位员工，计划共 ' + total + ' 件';
  });
  const session = captureSession();
  let active = true;
  function cancel() {
    active = false;
    emit('cancel');
  }
  async function read() {
    const { id, version, status } = props.source;
    if (!active || !allowed.value || !isCurrentSession(session) || !id || version == null || status !== 'APPROVED') return;
    const { data } = await sampleApi('schedule').detail(id, true);
    if (!active || !allowed.value || !isCurrentSession(session)) return;
    if (data.id !== id || data.version !== version || data.status !== 'APPROVED' || !data.sourceId || !data.sourceName) {
      message.warning('排期或样品订单已变化，请刷新后重新选择');
      return;
    }
    return data;
  }
  onMounted(async () => {
    try {
      plan.value = await read();
    } finally {
      loading.value = false;
      if (!plan.value && active) cancel();
    }
  });
  async function apply() {
    if (!active || !allowed.value || !seed.value || checking.value || !isCurrentSession(session)) return;
    const choice = [...selected.value];
    const preview = plan.value && prepare(plan.value, choice);
    if (!preview) return cancel();
    checking.value = true;
    try {
      const current = await read();
      if (!active) return;
      if (!current) return cancel();
      if (selected.value.length !== choice.length || !selected.value.every((seq) => choice.includes(seq))) return;
      // 同员工、同节点可能有多条同色码任务。二次读取同时核对原任务键、配码键及已授权快照。
      const next = prepare(current, choice);
      if (!next || JSON.stringify(preview) !== JSON.stringify(next)) {
        message.warning('所选任务已变化，请刷新排期后重新选择');
        return cancel();
      }
      active = false;
      emit('apply', next);
    } finally {
      checking.value = false;
    }
  }
  watch(() => [props.source.id, props.source.version, props.source.status, props.target, allowed.value, carryCode.value,
    user.permissionVersion, user.fieldPermissionMap, canCarry()], cancel);
  onBeforeUnmount(() => {
    active = false;
  });
</script>

<style scoped>
  .hint {
    color: var(--di-text-secondary);
  }
</style>
