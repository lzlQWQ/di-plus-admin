<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    :navigation="old ? navigation : undefined"
    :title="blocked ? '绩效办理结果' : title"
    :busy="busy"
    :dirty="dirty"
    :draft="tracked"
    :change-labels="labels"
    :tracking-ready="extra.ready.value"
    :save-changes="editable && !completed ? save : undefined"
    :save-label="saveLabel"
    @close="reset"
  >
    <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
    <RecordSection v-else :title="domain === 'rule' ? '规则内容' : '核算信息'">
      <template #meta
        ><a-tag v-if="old?.status && view('status')">{{ states[old.status] }}</a-tag></template
      >
      <a-alert v-if="completed" type="success" show-icon :message="completed" />
      <a-alert
        v-if="source && !tasks.length"
        type="info"
        show-icon
        :message="[source.number, source.productionNo, source.title, source.completedAt].filter(Boolean).join(' · ')"
      />
      <a-alert
        v-if="tasks.length"
        type="info"
        show-icon
        :message="completed ? '本次已处理 ' + tasks.length + ' 项任务' : '已选 ' + tasks.length + ' 项任务，按同一员工和比例分别生成草稿'"
        :description="taskNumbers"
      />
      <a-alert
        v-if="!completed && (mode === 'generate' || mode === 'batchGenerate')"
        type="info"
        message="请核实员工及订单类别比例。岗位取自业务员工档案，工时取生产订单唯一款号，调整比例默认 100%。"
      />
      <a-alert
        v-if="kind === 'BONUS' && editable && !completed"
        type="info"
        message="同月可分期登记，同一员工每期一单。工龄按月末已满周年计算，每月只计一次。培训、夜班和餐次仅登记。"
      />
      <a-alert
        v-if="mode === 'batchAdd' && !completed"
        type="warning"
        show-icon
        message="下方奖扣金额、月份、期次和补充资料将分别应用于每位员工。保存仅生成草稿。"
      />
      <a-form :model="draft" layout="vertical" :disabled="busy || !!completed" class="performance-grid">
        <a-form-item v-for="key in keys" :key="key" :name="key" :label="labels[key]" :required="write(key) && needed(key)">
          <template v-if="!write(key) || key === 'taskId'">
            <span>{{ visibleValues(key, draft[aliases[key] ?? key]) }}</span>
            <ReferenceValues v-if="key === 'taskId'" source="orderTask" label="任务" :id="draft.taskId" :enabled="taskAccess()" />
            <ReferenceValues v-if="key === 'employeeId'" source="personnelEmployee" label="员工" :id="draft.employeeId"
              :enabled="visible && can('query') && user.hasPermission('personnel:employee:query') && user.canViewField('personnelEmployee', 'name')" />
            <div v-if="editable && editableKeys.includes(key) && !write(key)" class="warning">【无修改权限】</div>
          </template>
          <a-radio-group v-else-if="key === 'kind'" v-model:value="draft.kind">
            <a-radio-button value="POSITION" :disabled="!required.POSITION.every(canCreate)">岗位绩效</a-radio-button>
            <a-radio-button value="TENURE" :disabled="!required.TENURE.every(canCreate)">工龄奖</a-radio-button>
          </a-radio-group>
          <div v-else-if="key === 'employeeId'" class="employee-list">
            <CommonSelect
              v-model:value="draft.employeeId"
              type="personnelEmployee"
              remote-search
              placeholder="选择业务员工"
              :exclude-values="excluded(draft.employeeId)"
              :disabled="busy || !!completed"
            />
            <template v-if="mode === 'batchAdd'">
              <div v-for="(item, index) in extraEmployees" :key="item.key" class="employee-row">
                <CommonSelect
                  v-model:value="item.id"
                  type="personnelEmployee"
                  remote-search
                  placeholder="选择业务员工"
                  :exclude-values="excluded(item.id)"
                  :disabled="busy || !!completed"
                />
                <a-button :disabled="busy || !!completed" @click="extraEmployees.splice(index, 1)">移除</a-button>
              </div>
              <a-button :disabled="busy || !!completed || extraEmployees.length >= batchLimit - 1" @click="appendEmployee">添加员工</a-button>
            </template>
          </div>
          <a-date-picker v-else-if="key === 'period'" v-model:value="draft.period" picker="month" value-format="YYYY-MM" placeholder="选择核算月份" />
          <BooleanSelect v-else-if="key === 'enabled' || key === 'includeTenure'" v-model:value="draft[key]" :width="160" :disabled="busy || !!completed" />
          <a-input-number
            v-else-if="types[key] === 'I'"
            :value="draft[key] as number"
            :min="key === 'bonusTerm' ? 1 : 0"
            :max="key === 'bonusTerm' ? 2147483647 : 366"
            :precision="0"
            @change="setValue(key, $event)"
          />
          <a-input-number
            v-else-if="['M', 'P', 'H'].includes(types[key])"
            :value="decimalControlValue(draft[key] as string)"
            :formatter="decimalInput"
            :string-mode="true"
            :min="0"
            :max="types[key] === 'P' ? 100 : undefined"
            :precision="types[key] === 'M' ? 2 : 4"
            @change="setValue(key, $event)"
          />
          <a-textarea
            v-else-if="types[key] === '500' || types[key] === '300'"
            :value="draft[key] as string"
            :maxlength="Number(types[key])"
            :rows="2"
            @update:value="setValue(key, $event)"
          />
          <a-input v-else :value="draft[key] as string" :maxlength="Number(types[key])" @update:value="setValue(key, $event)" />
        </a-form-item>
      </a-form>
      <InlineFields v-if="editable" :disabled="busy || !!completed" :unsaved="dirty || busy" />
      <a-descriptions v-else-if="old && extra.visible.value.length" bordered size="small" :column="1" title="动态字段">
        <a-descriptions-item v-for="{ field } in extra.visible.value" :key="field.code" :label="field.name">{{
          extra.design.display(field.code, old)
        }}</a-descriptions-item>
      </a-descriptions>
    </RecordSection>
    <RecordSection v-if="!blocked && old && auditKeys.length" title="办理记录">
      <a-descriptions bordered size="small" :column="{ xs: 1, sm: 1, md: 2 }">
        <a-descriptions-item v-for="key in auditKeys" :key="key" :label="labels[key]">{{ old[aliases[key] ?? key] }}</a-descriptions-item>
      </a-descriptions>
    </RecordSection>
    <template #footer>
      <a-space wrap>
        <a-button :disabled="busy" @click="requestClose">{{ editable && !completed && (!old || dirty) ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable && !completed" type="primary" :loading="saving" :disabled="busy || (!!old && !dirty)" data-design-button="保存" @click="save">{{
          saveLabel
        }}</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useOptionNotes } from '/@/components/business/workforce/references';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, nextTick, ref, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { decimalControlValue, decimalInput } from '/@/lib/decimal';
  import type { Id } from '/@/types/id';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { performanceApi } from '/@/api/business/performance/performance-api';
  import {
    labels,
    batchRows,
    batchLimit,
    types,
    columns,
    aliases,
    states,
    visibleValues,
    patch,
    writeKeys,
    required,
    type Kind,
    type Row,
    type Mode,
    type Domain,
    type Field,
  } from '/@/api/business/performance/performance-model';

  const props = defineProps<{ domain: Domain; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const { domain } = props;
  const resource = domain === 'account' ? 'performanceAccount' : 'performanceRule';
  const extra = useInlineFields(resource),
    api = performanceApi(domain),
    user = useUserStore();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const mode = ref<Mode>('add'),
    visible = ref(false),
    loading = ref(false),
    saving = ref(false);
  const blocked = ref('');
  const completed = ref('');
  const busy = computed(() => loading.value || saving.value);
  const old = ref<Row>(),
    source = ref<Row>(),
    draft = ref<Partial<Row>>({}),
    initial = ref('');
  const tasks = ref<Row[]>([]);
  const extraEmployees = ref<{ key: number; id?: Id }[]>([]);
  let employeeKey = 0;
  const employees = computed(() => [draft.value.employeeId, ...extraEmployees.value.map((item) => item.id)].filter((id): id is Id => !!id));
  const excluded = (current?: Id) => employees.value.filter((id) => id !== current);
  function appendEmployee() {
    if (!busy.value && !completed.value && extraEmployees.value.length < batchLimit - 1) extraEmployees.value.push({ key: ++employeeKey });
  }
  const saveLabel = computed(() => {
    if (mode.value === 'batchAdd') return '登记 ' + employees.value.length + ' 人的奖励草稿';
    if (mode.value === 'batchGenerate') return '生成 ' + tasks.value.length + ' 张绩效草稿';
    return mode.value === 'generate' ? '生成绩效' : mode.value === 'close' ? '确认关单' : '保存';
  });
  const can = (key: string) => user.hasPermission('performance:' + domain + ':' + key);
  const canAct = (intent: Mode) =>
    can(intent) && (intent !== 'batchAdd' || can('add')) && (intent !== 'batchGenerate' || (can('generate') && can('pending')));
  const view = (key: string) => user.canViewField(resource, key);
  const kind = computed<Kind | 'CLOSE'>(() => (mode.value === 'close' ? 'CLOSE' : draft.value.kind ?? (domain === 'rule' ? 'POSITION' : 'BONUS')));
  const title = computed(() =>
    old.value
      ? old.value.number || old.value.position || '详情'
      : mode.value === 'batchAdd'
      ? '批量登记奖励'
      : mode.value === 'batchGenerate'
      ? '批量生成绩效'
      : mode.value === 'generate'
      ? '生成绩效'
      : mode.value === 'close'
      ? '关闭待核算任务'
      : domain === 'account'
      ? '新增额外奖励'
      : '新建绩效规则'
  );
  const editable = computed(
    () => !blocked.value && canAct(mode.value) && view('status') && (!old.value || (old.value.status === 'DRAFT' && view('kind') && !!old.value.kind))
  );
  const editableKeys = computed(() => writeKeys(kind.value, !old.value));
  const canCreate = (key: Field) => view(key) && user.canEditField(resource + 'Create', key);
  const write = (key: Field) =>
    editable.value && editableKeys.value.includes(key) && view(key) && user.canEditField(old.value ? resource : resource + 'Create', key);
  const needed = (key: Field) =>
    (key === 'bonusTerm' && write(key)) ||
    required[kind.value].includes(key) ||
    !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const audit: Field[] = ['approvedBy', 'approvedAt', 'createBy', 'createTime', 'updateBy', 'updateTime'];
  const auditKeys = computed(() => audit.filter((k) => view(k) && old.value?.[aliases[k] ?? k] != null));
  const keys = computed(() =>
    columns[domain].filter(
      (key) =>
        !audit.includes(key) &&
        key !== 'status' &&
        view(key) &&
        (needed(key) || extra.design.shown(key)) &&
        !(tasks.value.length && key === 'taskId') &&
        (editableKeys.value.includes(key) || old.value?.[aliases[key] ?? key] != null)
    )
  );
  const tracked = computed(() => (editable.value ? { ...draft.value, extensions: extra.patch.value } : {}));
  const dirty = computed(
    () => editable.value && !completed.value && visible.value && (extra.dirty.value || extraEmployees.value.length > 0 || draftValue(draft.value) !== initial.value)
  );
  let epoch = 0,
    session = captureSession();
  const valid = (token: number) => token === epoch && isCurrentSession(session) && can('query');
  function setValue(key: Field, value: unknown) {
    if (!completed.value && !busy.value && write(key)) Object.assign(draft.value, { [key]: value });
  }
  function reset() {
    epoch++;
    loading.value = saving.value = visible.value = false;
    blocked.value = completed.value = '';
    old.value = source.value = undefined;
    tasks.value = [];
    extraEmployees.value = [];
    draft.value = {};
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], reset);
  onBeforeUnmount(reset);
  async function requestClose() {
    if (busy.value) return false;
    return !visible.value || !!(await panel.value?.requestClose());
  }
  async function showModal(intent: Mode, row?: Row, selection: Row[] = []) {
    if (busy.value || !can('query') || (visible.value && !(await requestClose()))) return;
    if (intent !== 'update' && !canAct(intent)) return;
    if (intent === 'batchGenerate' && (!row || !selection.length || selection.length > batchLimit)) return;
    session = captureSession();
    const token = ++epoch;
    loading.value = true;
    try {
      blocked.value = completed.value = '';
      mode.value = intent;
      const entry = intent === 'update' && row ? (await api.detail(row.id)).data : undefined;
      if (!valid(token) || (intent === 'update' && (!entry || entry.id !== row?.id || entry.version == null))) return;
      old.value = entry;
      tasks.value = intent === 'batchGenerate' ? [...selection] : [];
      extraEmployees.value = [];
      source.value = intent === 'generate' || intent === 'batchGenerate' || intent === 'close' ? row : undefined;
      draft.value = entry
        ? { ...entry }
        : domain === 'rule'
        ? { kind: 'POSITION' }
        : source.value
        ? { taskId: source.value.id, taskNumber: source.value.number, kind: 'TASK' }
        : { kind: 'BONUS' };
      if (!entry) {
        if (!view('status')) {
          message.warning('请申请状态查看权限');
          return;
        }
        const needs = domain === 'rule' ? [...required.POSITION, ...required.TENURE] : required[kind.value];
        const missing = [...new Set(needs.filter((k) => !canCreate(k)))];
        if (domain === 'rule' && required.TENURE.every(canCreate)) draft.value.kind = required.POSITION.every(canCreate) ? 'POSITION' : 'TENURE';
        if (missing.length && !(domain === 'rule' && (required.POSITION.every(canCreate) || required.TENURE.every(canCreate)))) {
          message.warning('请申请新增填写权限：' + missing.map((k) => labels[k]).join('、'));
          return;
        }
        if (write('enabled')) draft.value.enabled = true;
        if (kind.value === 'BONUS' && view('bonusTerm')) draft.value.bonusTerm = 1;
        if (write('adjustRate')) draft.value.adjustRate = '100';
      }
      await extra.load(entry?.id, entry?.version, false, entry, editable.value);
      if (!valid(token)) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '请重新打开');
        return;
      }
      initial.value = draftValue(draft.value);
      visible.value = true;
    } catch {
      if (valid(token)) reset();
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function unavailable() {
    blocked.value = '已保存，未能读取最新记录，请刷新列表核对';
    message.warning(blocked.value);
    return false;
  }
  async function save() {
    if (busy.value || completed.value || !visible.value || !editable.value || !valid(epoch)) return false;
    let saved = false;
    saving.value = true;
    const token = epoch;
    try {
      if (!extra.validate()) return false;
      for (const key of required[kind.value]) {
        if (!old.value && !write(key)) {
          message.warning('请申请' + labels[key] + '新增权限');
          return;
        }
      }
      for (const key of keys.value) {
        const value = draft.value[key];
        if (write(key) && needed(key) && (value == null || (typeof value === 'string' && !value.trim()))) {
          message.warning('请填写' + labels[key]);
          return;
        }
      }
      const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, old.value, (k) => write(k as Field));
      if (issue) {
        message.warning(labels[issue.key as Field] + '，' + issue.message);
        return;
      }
      const body = patch(kind.value, draft.value, old.value, write);
      if (source.value) body.taskVersion = source.value.version;
      if (old.value && !extra.dirty.value && Object.keys(body).length === 2) {
        message.info('没有需要保存的修改');
        return;
      }
      if (!valid(token)) return;
      const restore = panel.value?.captureScroll?.();
      let id: Id | undefined;
      if (mode.value === 'batchAdd' || mode.value === 'batchGenerate') {
        if (
          mode.value === 'batchAdd' &&
          (employees.value.length !== extraEmployees.value.length + 1 || new Set(employees.value).size !== employees.value.length)
        ) {
          message.warning('请选择不同的员工，并移除未填写的员工行');
          return;
        }
        const rows = batchRows(extra.attach(body), employees.value, tasks.value);
        if (!rows.length || rows.length > batchLimit) return;
        const { data: ids } = await api.saveBatch(mode.value, rows, extra.design.actionConfig());
        if (!valid(token)) return false;
        saved = true;
        if (!Array.isArray(ids) || ids.length !== rows.length || ids.some((key) => typeof key !== 'string' || !key) || new Set(ids).size !== rows.length) {
          emit('reloadList');
          return unavailable();
        }
        if (ids.length === 1) id = ids[0];
        else completed.value = '已生成 ' + ids.length + ' 张草稿。需要修改时，请在核算单列表中打开对应单据。';
      } else {
        const response = await api.save(mode.value, extra.attach(body), extra.design.actionConfig());
        if (!valid(token)) return false;
        saved = true;
        id = old.value?.id ?? response?.data;
        if (old.value && response?.data != null && response.data !== old.value.id) {
          emit('reloadList');
          return unavailable();
        }
      }
      emit('reloadList', id);
      if (!completed.value) {
        if (!id || typeof id !== 'string') return unavailable();
        const { data: entry } = await api.detail(id);
        if (!valid(token)) return false;
        if (!entry || entry.id !== id || !Number.isSafeInteger(entry.version) || entry.version < (old.value?.version ?? 0)) return unavailable();
        mode.value = 'update';
        source.value = undefined;
        extraEmployees.value = [];
        tasks.value = [];
        old.value = entry;
        draft.value = { ...entry };
        await extra.load(id, entry.version, false, entry, editable.value, true);
        if (!valid(token)) return false;
        if (!extra.ready.value || extra.problem.value) return unavailable();
      }
      initial.value = draftValue(draft.value);
      await nextTick();
      if (!valid(token)) return false;
      panel.value?.resetChanges?.();
      message.success(completed.value || '已保存');
      await restore?.();
      return true;
    } catch (error) {
      if (!valid(token)) return false;
      if (saved) return unavailable();
      const { code } = readSaveFailure(error);
      if (code == null || [30004, 30005, 30038].includes(code)) {
        blocked.value = code === 30038 || code === 30005 ? '资料或权限已变化，请重新打开核对' : '提交结果未知，请刷新列表核对';
        emit('reloadList');
      }
      return false;
    } finally {
      if (token === epoch) saving.value = false;
    }
  }
  defineExpose({ showModal, requestClose, busy, visible });

  const taskAccess = () => visible.value && !blocked.value && can('query') && view('taskId') &&
    user.hasPermission('order:task:query') && user.canViewField('orderTask', 'number');
  const taskNote = useOptionNotes(() => tasks.value, () => taskAccess() && can('pending') && !!tasks.value.length, [
    { source: 'orderTask', slot: 'batchTask', label: '任务', id: (row) => row.id },
  ]);
  const taskNumbers = computed(() => tasks.value.map((row) => [row.number, taskNote(row.id)].filter(Boolean).join(' · ')).join('、'));
</script>
<style scoped>
  .ant-alert + .ant-alert {
    margin-top: 8px;
  }
  .performance-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 205px), 1fr));
    column-gap: 16px;
    margin-top: 12px;
  }
  .performance-grid :deep(.ant-input-number),
  .performance-grid :deep(.ant-picker) {
    width: 100%;
  }
  .employee-list {
    grid-template-columns: minmax(0, 1fr);
    display: grid;
    gap: 8px;
  }
  .employee-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
  }
  .warning {
    color: var(--ant-color-error, #c33030);
  }
</style>
