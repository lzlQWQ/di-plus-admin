<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    :title="saveIssue ? '订单任务' : title"
    :navigation="original ? navigation : undefined"
    :busy="locked"
    :dirty="dirty"
    :draft="tracked"
    :change-labels="labels"
    :tracking-ready="!editable || extra.ready.value"
    :save-changes="original && (editable) ? save : undefined"
    :save-label="original ? '保存' : '保存并指派'"
    @close="reset"
  >
    <p v-if="saveIssue" role="alert">{{ saveIssue }}</p>
    <RecordSection v-else title="任务信息">
      <template #meta>
        <a-tag v-if="shown('status') && original?.status" :color="colors[original.status]">{{ states[original.status] }}</a-tag>
        <a-tag v-if="shown('overdue') && original?.overdue" color="error">已逾期</a-tag>
      </template>
      <a-form :model="draft" layout="vertical" :disabled="locked" class="task-grid">
        <a-form-item
          v-for="key in mainFields"
          :key="key"
          :label="labels[key]"
          :name="key"
          :data-design-field="key"
          :required="write(key) && required(key)"
          :class="{ wide: key === 'remark' || key === 'title' }"
        >
          <template v-if="!write(key)">
            <a v-if="key === 'productionId' && draft.productionNo && draft.productionId" @click="openOrder">{{ draft.productionNo }}</a>
            <span v-else class="readonly">{{ draft[displayKey[key] ?? key] || '—' }}</span>
            <ReferenceValues
              v-if="key === 'productionId' && draft.productionId" source="productionOrder" label="生产订单"
              :id="draft.productionId" :enabled="visible && shown('productionId')"
            />
            <span v-if="editable && !fixed(key)" class="denied">【无修改权限】</span>
          </template>
          <CommonSelect
            v-else-if="key === 'productionId'"
            :key="sourceVersion"
            type="taskProduction"
            remote-search
            :value="draft.productionId"
            aria-label="生产订单"
            placeholder="搜索已审核的生产订单"
            :disabled="locked"
            :historical-labels="draft.productionId && draft.productionNo ? { [draft.productionId]: draft.productionNo } : {}"
            @option-change="chooseSource"
          />
          <a-select
            v-else-if="key === 'milestoneId'"
            v-model:value="draft.milestoneId"
            allow-clear
            :disabled="locked || !nodes.length"
            :options="nodes"
            aria-label="周期节点"
            :placeholder="!draft.productionId ? '请先选择生产订单' : nodes.length ? '选择订单周期节点（可选）' : '订单暂无可选节点'"
          />
          <CommonSelect
            v-else-if="key === 'assigneeId'"
            type="user"
            v-model:value="draft.assigneeId"
            :disabled="locked"
            aria-label="责任人"
            placeholder="选择启用的员工"
          />
          <a-input v-else-if="key === 'title'" v-model:value="draft.title" aria-label="任务名称" placeholder="填写任务名称" :maxlength="100" />
          <a-date-picker v-else-if="key === 'dueDate'" v-model:value="draft.dueDate" value-format="YYYY-MM-DD" aria-label="截止日期" />
          <a-textarea v-else v-model:value="draft.remark" :maxlength="500" aria-label="任务说明" :auto-size="{ minRows: 2, maxRows: 5 }" />
        </a-form-item>
      </a-form>
      <InlineFields v-if="editable" :disabled="locked" :unsaved="locked || dirty" />
      <a-descriptions v-else-if="original && extra.visible.value.length" bordered size="small" :column="1" title="动态字段">
        <a-descriptions-item v-for="{ field } in extra.visible.value" :key="field.code" :label="field.name">
          {{ extra.design.display(field.code, original) }}
        </a-descriptions-item>
      </a-descriptions>
    </RecordSection>
    <RecordSection v-if="original && auditFields.length" title="办理记录">
      <a-descriptions bordered size="small" :column="{ xs: 1, sm: 1, md: 2 }">
        <a-descriptions-item v-for="key in auditFields" :key="key" :label="labels[key]">
          <span class="readonly">{{ original[displayKey[key] ?? key] ?? '—' }}</span>
          <ReferenceValues
            v-if="key === 'warehouseId' && original.warehouseId" source="basicWarehouse" label="办理仓库"
            :id="original.warehouseId" :enabled="visible && shown('warehouseId')"
          />
        </a-descriptions-item>
      </a-descriptions>
    </RecordSection>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="locked" @click="requestClose">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="editable"
          type="primary"
          :disabled="locked || (!!original && !dirty)"
          :loading="saving && !command"
          data-design-button="保存"
          @click="save"
          >{{ original ? '保存' : '保存并指派' }}</a-button
        >
        <a-button
          v-for="op in operations"
          :key="op"
          :danger="op === 'cancel'"
          :disabled="locked || dirty"
          :title="dirty ? '请先保存修改' : undefined"
          :data-design-button="actions[op]"
          :data-design-key="actions[op]"
          @click="startAction(op)"
          >{{ actions[op] }}</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
  <a-modal
    :open="!!command"
    :title="command && actions[command] + '订单任务'"
    :confirm-loading="saving"
    :mask-closable="false"
    :ok-text="command && '确认' + actions[command]"
    :ok-button-props="{ danger: command === 'cancel', disabled: !!saveIssue || !!actionReceipt }"
    :cancel-button-props="{ disabled: saving }"
    @ok="execute"
    :cancel-text="saveIssue || actionReceipt ? '关闭' : '取消'"
    @cancel="closeCommand"
  >
    <p v-if="!saveIssue && (shown('number') || shown('title'))">{{ title }}</p>
    <p v-if="saveIssue" role="alert">{{ saveIssue }}</p>
    <div v-else-if="actionReceipt" role="status">
      <p>{{ actionReceipt }}</p>
      <p v-if="command === 'assign' && shown('assigneeId') && original?.assigneeName">当前责任人 {{ original.assigneeName }}</p>
      <p v-if="command === 'complete' && shown('result') && original?.result">完成说明 {{ original.result }}</p>
    </div>
    <a-form v-else-if="command" :model="input" layout="vertical" :disabled="saving">
      <template v-if="command === 'assign'">
        <p>改派后任务将回到待接收，新责任人会收到站内提醒。</p>
        <a-form-item label="新责任人" required>
          <CommonSelect
            v-model:value="input.assigneeId"
            type="user"
            placeholder="选择其他员工"
            :exclude-values="original?.assigneeId ? [original.assigneeId] : []"
            :disabled="saving"
          />
        </a-form-item>
      </template>
      <a-form-item v-else-if="command === 'cancel'" label="撤销原因" required>
        <a-textarea v-model:value="input.cancelReason" :maxlength="500" :rows="3" />
      </a-form-item>
      <template v-else-if="command === 'complete'">
        <p>完成后不能再次编辑，订单周期节点保持原值。</p>
        <a-form-item v-if="rights.write('result')" label="完成说明">
          <a-textarea v-model:value="input.result" :maxlength="500" :rows="3" />
        </a-form-item>
      </template>
      <p v-else-if="command === 'remind'">确认向当前责任人发送站内催办提醒？</p>
      <p v-else>确认接收这项任务？</p>
    </a-form>
  </a-modal>
</template>
<script setup lang="ts">
  import { ref, computed, nextTick, onBeforeUnmount, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { orderApi, type Order } from '/@/api/business/order/order-api';
  import { taskApi } from '/@/api/business/tasks/tasks-api';
  import {
    taskAccess,
    taskPatch,
    actionPatch,
    labels,
    states,
    colors,
    displayKey,
    actions,
    commands,
    activeSource,
    type Task,
    type Field,
    type Action,
    type ActionFields,
  } from '/@/api/business/tasks/tasks-model';
  import type { Id } from '/@/types/id';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { modules } from '/@/components/business/design/modules';
  import { mainViolation } from '/@/components/business/design/value-rule';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const router = useRouter();
  const user = useUserStore(),
    rights = taskAccess(user);
  const extra = useInlineFields('orderTask');
  const sourceVersion = ref(0);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const visible = ref(false),
    busy = ref(false),
    saving = ref(false);
  const original = ref<Task>(),
    draft = ref<Partial<Task>>({}),
    source = ref<Order>();
  const command = ref<Action>(),
    input = ref<ActionFields>({});
  const actionReceipt = ref('');
  const locked = computed(() => busy.value || saving.value || !!command.value);
  const saveIssue = ref('');
  const editable = computed(() => !saveIssue.value && (original.value ? rights.edit(original.value) : rights.create()));
  const fixed = (key: Field) => !!original.value && ['productionId', 'milestoneId', 'assigneeId'].includes(key);
  const write = (key: Field) => editable.value && !fixed(key) && rights.write(key, !original.value);
  const required = (key: Field) =>
    ['productionId', 'assigneeId', 'title', 'dueDate'].includes(key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const shown = (key: Field) => rights.view(key) && (required(key) || extra.design.shown(key));
  const headers: Field[] = ['productionId', 'milestoneId', 'title', 'assigneeId', 'dueDate', 'remark'];
  const history: Field[] = [
    'warehouseId',
    'receivedAt',
    'completedAt',
    'result',
    'remindCount',
    'lastRemindAt',
    'cancelledAt',
    'cancelReason',
    'createBy',
    'createTime',
    'updateBy',
    'updateTime',
  ];
  const mainFields = computed(() => headers.filter(shown));
  const auditFields = computed(() => history.filter((key) => shown(key) && original.value?.[displayKey[key] ?? key] != null));
  const title = computed(() =>
    !original.value
      ? '新建订单任务'
      : [shown('number') && original.value.number, shown('title') && original.value.title].filter(Boolean).join(' · ') || '订单任务详情'
  );
  const operations = computed(() => commands.filter((op) => original.value && rights.allowed(original.value, op)));
  const nodes = computed(() =>
    shown('milestoneId')
      ? source.value?.milestones?.flatMap((row) => {
          if (!row.id || !row.nodeName) return [];
          const date = user.canViewField('productionOrderMilestone', 'plannedDate') && row.plannedDate;
          return [{ value: row.id, label: date ? row.nodeName + ' · ' + date : row.nodeName }];
        }) ?? []
      : []
  );
  const initial = ref('');
  const dirty = computed(() => editable.value && visible.value && (extra.dirty.value || initial.value !== draftValue(draft.value)));
  const tracked = computed(() => (editable.value ? { ...draft.value, extensions: extra.patch.value } : {}));
  let epoch = 0,
    session = captureSession();
  const valid = (token: number) => token === epoch && isCurrentSession(session) && rights.can('query');
  function reset() {
    epoch++;
    saveIssue.value = '';
    actionReceipt.value = '';
    visible.value = busy.value = saving.value = false;
    command.value = original.value = source.value = undefined;
    draft.value = {};
    input.value = {};
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => rights.can('query')], reset);
  onBeforeUnmount(reset);
  async function requestClose() {
    if (locked.value) return false;
    return !visible.value || !!(await panel.value?.requestClose());
  }
  async function fill(row: Task | undefined, token: number, keepDesigner = false) {
    // 跨部门责任人可办理本人任务，但没有工作簿读取权，只能使用任务接口的授权投影。
    if (!row || rights.edit(row)) {
      await extra.load(row?.id, row?.version, false, undefined, undefined, keepDesigner);
      if (!valid(token) || !extra.ready.value || extra.problem.value) return false;
    } else {
      extra.design.reset(row, false, keepDesigner);
    }
    source.value = undefined;
    original.value = row;
    draft.value = { ...row };
    initial.value = draftValue(draft.value);
    return true;
  }
  async function showModal(id?: Id, productionId?: Id, op?: Action) {
    if (locked.value || !rights.can('query') || (visible.value && !(await requestClose()))) return;
    if (locked.value || visible.value || (!id && !rights.create())) return;
    session = captureSession();
    const token = ++epoch;
    busy.value = true;
    try {
      const row = id ? (await taskApi.detail(id)).data : undefined;
      if (!valid(token) || (id && (!row || row.id !== id || row.version == null))) return;
      if (!(await fill(row, token))) {
        if (valid(token)) message.warning(extra.problem.value || '请稍后重新打开任务');
        return;
      }
      if (!valid(token)) return;
      visible.value = true;
    } catch {
      if (valid(token)) reset();
    } finally {
      if (epoch === token) busy.value = false;
    }
    if (!valid(token) || !visible.value) return;
    if (!id && productionId) await chooseSource(productionId);
    if (op) startAction(op);
  }
  async function chooseSource(id?: Id) {
    if (locked.value || !write('productionId') || !visible.value) return;
    const token = epoch;
    source.value = undefined;
    Object.assign(draft.value, { productionId: undefined, productionNo: undefined, milestoneId: undefined });
    if (!id) return;
    busy.value = true;
    try {
      const { data } = await orderApi('productionOrder').detail(id);
      if (!valid(token) || !write('productionId')) return;
      if (data?.id !== id || !activeSource(data) || !data.orderNo) return message.warning('请选择已审核且无待审批调整的生产订单');
      source.value = data;
      Object.assign(draft.value, { productionId: id, productionNo: data.orderNo });
    } catch {
      if (valid(token)) message.warning('读取生产订单失败，请重新选择');
    } finally {
      if (valid(token) && !source.value) sourceVersion.value++;
      if (epoch === token) busy.value = false;
    }
  }
  function openOrder() {
    if (locked.value || dirty.value || !shown('productionId') || !draft.value.productionId) return;
    void router.push({ path: modules.productionOrder.path, query: { usageId: draft.value.productionId } });
  }
  function startAction(op: Action) {
    if (locked.value || dirty.value || !original.value || !valid(epoch)) return;
    if (!rights.allowed(original.value, op)) return message.warning('任务状态或权限已变化，请重新核对');
    input.value = {};
    actionReceipt.value = '';
    command.value = op;
  }
  function closeCommand() {
    if (saving.value) return;
    command.value = undefined;
    input.value = {};
    actionReceipt.value = '';
  }
  function blockSavedTask(text: string, id?: Id) {
    saveIssue.value = text;
    original.value = source.value = undefined;
    draft.value = {};
    input.value = {};
    extra.design.reset({}, false);
    emit('reloadList', id);
    return false;
  }
  async function submit(send: () => ReturnType<typeof taskApi.save>, success: string, keep = false) {
    const token = epoch;
    const old = original.value;
    const restore = keep ? panel.value?.captureScroll?.() : undefined;
    let written = false;
    saving.value = true;
    try {
      const result = await send();
      if (!valid(token)) return;
      if (keep) {
        written = true;
        // 修改经服务端归一化后无实际变化时，任务接口明确返回 null 并保持原版本。
        const unchanged = !command.value && !!old && result?.data === null;
        const id = unchanged ? old?.id : result?.data;
        const failed = () => blockSavedTask('任务已保存，未能核对最新详情。请关闭后重新查询。', old?.id);
        if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id) || (old && id !== old.id)) return failed();
        const { data } = await taskApi.detail(id);
        if (!valid(token)) return false;
        if (data?.id !== id || !Number.isSafeInteger(data.version) || data.version < 0 ||
          (old && (data.version < old.version || (!unchanged && data.version === old.version)))) return failed();
        const loaded = await fill(data, token, true);
        if (!valid(token)) return false;
        if (!loaded) return failed();
        if (command.value) {
          actionReceipt.value = success;
          input.value = {};
        }
        await nextTick();
        if (!valid(token)) return false;
        panel.value?.resetChanges?.();
        await restore?.();
        if (!valid(token)) return false;
        message.success(success);
        emit('reloadList', id);
        return true;
      }
      message.success(success);
      reset();
      emit('reloadList');
      return true;
    } catch (error) {
      if (!valid(token)) return;
      if (written) return blockSavedTask('任务已保存，读取最新详情失败。请关闭后重新查询。', old?.id);
      const { code } = readSaveFailure(error);
      if (code === 30005 || (error as { response?: { status?: number } })?.response?.status === 403) {
        return blockSavedTask('任务权限已变化，请关闭后重新查询。', old?.id);
      }
      if (keep && code === 30038) return blockSavedTask('任务已变化，请关闭后重新查询。', old?.id);
      if (code == null || code === 30004 || code === 30038) {
        if (keep) return blockSavedTask('任务保存结果待核对，请关闭后重新查询。', old?.id);
        message.warning('请刷新并核对办理结果后再操作');
        reset();
        emit('reloadList');
      }
    } finally {
      if (token === epoch) saving.value = false;
    }
  }
  async function save() {
    const old = original.value;
    if (!visible.value || !editable.value || locked.value || !valid(epoch) || (old && !dirty.value)) return;
    if (!extra.validate()) return;
    for (const key of mainFields.value) {
      const value = draft.value[key];
      if (write(key) && required(key) && (!value || (typeof value === 'string' && !value.trim()))) {
        message.warning('请填写' + labels[key]);
        return;
      }
    }
    if (
      !old &&
      (!activeSource(source.value) ||
        source.value?.id !== draft.value.productionId ||
        (draft.value.milestoneId && !nodes.value.some((row) => row.value === draft.value.milestoneId)))
    ) {
      message.warning('请重新选择有效的生产订单和节点');
      return;
    }
    const issue = mainViolation(
      extra.design.schema.value?.appearance,
      draft.value,
      old,
      (key) => headers.includes(key as Field) && write(key as Field)
    );
    if (issue) {
      message.warning(labels[issue.key as Field] + '，' + issue.message);
      return;
    }
    const patch = taskPatch(draft.value, old, rights);
    if (!patch) return;
    if (old && Object.keys(patch).length === 2 && !extra.dirty.value) {
      draft.value = { ...old };
      message.info('没有需要保存的修改');
      return;
    }
    return submit(() => taskApi.save(extra.attach(patch), extra.design.actionConfig()), old ? '已保存任务' : '已指派任务', true);
  }
  async function execute() {
    const row = original.value,
      op = command.value;
    if (!row || !op || busy.value || saving.value || dirty.value || actionReceipt.value || !valid(epoch)) return;
    const body = actionPatch(row, op, input.value, rights);
    if (!body) return message.warning(op === 'assign' ? '请选择其他责任人' : op === 'cancel' ? '请填写撤销原因' : '请重新核对任务状态和权限');
    await submit(() => taskApi.action(op, body), '已' + actions[op], op === 'assign' || op === 'complete');
  }
  defineExpose({ showModal, requestClose, visible, busy: locked });
</script>
<style scoped>
  .task-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(230px, 100%), 1fr));
    gap: 0 16px;
  }
  .task-grid :deep(.ant-picker) {
    width: 100%;
  }
  .wide {
    grid-column: 1/-1;
  }
  .denied {
    display: block;
    color: var(--ant-color-error, #cf1322);
    font-size: 12px;
  }
  .readonly {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
