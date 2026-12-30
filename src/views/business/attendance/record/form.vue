<template>
  <RecordPanel
    ref="panel"
    :title="title"
    :open="open"
    :busy="saving || loading"
    :tracking-ready="!loading"
    :dirty="blocked || batchResult ? false : undefined"
    :navigation="draft.id ? navigation : undefined"
    :draft="{ ...draft, employeeIds, extensions: design.values.value }"
    :change-labels="{ ...shiftTimes, employeeIds: '员工' }"
    :save-label="saveLabel"
    :save-changes="editable ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
      <a-alert v-else-if="batchResult" type="success" show-icon :message="batchResult" />
      <a-form v-if="open && !loading && !blocked" layout="vertical" :model="draft" :disabled="saving || !!batchResult">
        <a-row :gutter="16" :inert="saving ? '' : undefined">
          <a-col v-if="shown('kind')" :xs="24" :md="12"
            ><a-form-item label="类别" required>
              <a-select
                v-model:value="draft.kind"
                :options="options(rule ? ruleKinds : recordKinds)"
                :disabled="!write('kind')"
                @change="changedKind"
              /> </a-form-item
          ></a-col>
          <a-col v-if="shown('name')" :xs="24" :md="12"
            ><a-form-item label="规则名称" required
              ><a-input v-model:value.trim="draft.name" :maxlength="80" :disabled="!write('name')" /></a-form-item
          ></a-col>
          <a-col v-if="shown('employeeId') && canReadEmployees" :span="24">
            <a-form-item :label="draft.kind === 'APPLY' ? '申请员工' : '员工'" required data-change-field="employeeIds">
              <template v-if="write('employeeId') || batchResult">
                <CommonSelect
                  v-model:value="employeeIds"
                  type="personnelEmployee"
                  remote-search
                  multiple
                  :disabled="saving || !!batchResult"
                  placeholder="搜索员工，可多选"
                />
                <div v-if="!batchResult" class="attendance-help">已选 {{ employeeIds.length }} 人，最多 100 人。每人生成一张待审单，所有人使用相同的填写内容。</div>
              </template>
              <template v-else>
                <span>{{ draft.employeeName || '—' }}</span>
                <ReferenceValues source="personnelEmployee" label="员工" :id="draft.employeeId" :enabled="open && canQuery() && canReadEmployees" />
              </template>
            </a-form-item>
          </a-col>
          <a-col v-if="shown('day')" :xs="24" :md="12"
            ><a-form-item :label="draft.kind === 'SCHEDULE' ? '排班起始日（周一）' : draft.kind === 'APPLY' ? '要求到岗日期' : '考勤日期'" required>
              <a-date-picker v-model:value="draft.day" value-format="YYYY-MM-DD" :disabled="!write('day')" /> </a-form-item
          ></a-col>
          <a-col v-if="shown('ruleId')" :xs="24" :md="12"
            ><a-form-item :label="ruleKinds[ruleFor(draft.kind) ?? '']" required>
              <a-select
                v-if="write('ruleId') && canReadRules"
                v-model:value="draft.ruleId"
                placeholder="输入规则名称检索"
                show-search
                :filter-option="false"
                :options="ruleOptions"
                @search="findRules"
                @dropdown-visible-change="(v: boolean) => v && findRules('')"
              >
                <template #option="{ label, value }">
                  {{ label }}
                  <small v-if="ruleNote(value)" style="display: block; white-space: normal; overflow-wrap: anywhere">{{ ruleNote(value) }}</small>
                </template>
              </a-select>
              <span v-else>{{ draft.ruleName || '—' }}</span>
              <ReferenceValues source="attendanceRule" label="规则" :id="draft.ruleId" :enabled="open && canQuery() && canReadRules && shown('ruleId')" />
            </a-form-item></a-col
          >
          <a-col v-if="shown('weekMask')" :span="24"
            ><a-form-item label="一周上班日" required>
              <a-checkbox-group :value="days(draft.weekMask)" :options="weekdays" :disabled="!write('weekMask')" @change="setDays" /> </a-form-item
          ></a-col>
          <a-col v-if="shift && timeKeys.some((key) => extraTime(key) && shown(key))" :span="24">
            <div class="attendance-help shift-tip">按先后顺序填写，最多三段。跨过午夜的时间请勾选“次日”。多段班次按段间间隔休息，无需再填休息分钟。</div>
          </a-col>
          <template v-for="key in timeKeys" :key="key">
            <a-col v-if="shown(key)" :xs="24" :md="12"
              ><a-form-item :name="key" :label="shift ? shiftTimes[key] : key === 'startMinute' ? '开始时间' : '结束时间'" :required="required(key)">
                <a-space
                  wrap
                  ><a-time-picker
                    :value="minutes(draft[key]).replace('次日 ', '') || undefined"
                    format="HH:mm"
                    value-format="HH:mm"
                    :disabled="!write(key)"
                    @change="(_: unknown, v: string | string[]) => setTime(key, v)"
                  />
                  <a-checkbox
                    v-if="!rule || key !== 'startMinute'"
                    :checked="(draft[key] ?? 0) >= 1440"
                    :disabled="!write(key) || draft[key] == null"
                    @change="setNextDay(key, $event)"
                    >次日</a-checkbox
                  >
                </a-space>
                <div v-if="editable && !write(key)" class="attendance-denied">【无修改权限】</div>
              </a-form-item></a-col
            >
          </template>
          <template v-for="key in countKeys" :key="key">
            <a-col v-if="shown(key)" :xs="24" :md="12"
              ><a-form-item :label="labels[key]" :required="key === 'headcount'">
                <a-input-number
                  v-model:value="draft[key]"
                  :min="key === 'headcount' ? 1 : 0"
                  :max="key === 'headcount' ? 99999 : 1439"
                  :precision="0"
                  :disabled="!write(key)"
                /> </a-form-item
            ></a-col>
          </template>
          <template v-for="key in booleanKeys" :key="key">
            <a-col v-if="shown(key)" :xs="24" :md="12"
              ><a-form-item :label="labels[key]" :required="key !== 'disabledFlag'">
                <a-radio-group v-model:value="draft[key]" :disabled="!write(key)"
                  ><a-radio :value="true">是</a-radio><a-radio :value="false">否</a-radio></a-radio-group
                >
              </a-form-item></a-col
            >
          </template>
          <a-col v-if="shown('position')" :xs="24" :md="12"
            ><a-form-item :label="draft.kind === 'APPLY' ? '申请岗位' : '外出类别'" required
              ><a-input v-model:value.trim="draft.position" :disabled="!write('position')" :maxlength="80" /></a-form-item
          ></a-col>
          <a-col v-if="shown('amount')" :xs="24" :md="12"
            ><a-form-item label="参保基数" required
              ><a-input-number v-model:value="draft.amount" :string-mode="true" :min="0" :precision="2" :disabled="!write('amount')" /></a-form-item
          ></a-col>
          <a-col v-if="shown('remark')" :span="24"
            ><a-form-item :label="rule ? '备注' : '事由'" :required="required('remark')"
              ><a-textarea v-model:value="draft.remark" :maxlength="500" :rows="3" :disabled="!write('remark')" /></a-form-item
          ></a-col>
          <FieldSlot after="record" :disabled="!editable || saving" />
        </a-row>
        <DesignTools v-if="!batchResult" :id="draft.id" :disabled="saving || !!panel?.dirty" :anchors="[{ value: 'record', label: '主记录' }]" />
        <a-descriptions v-if="draft.id" size="small" bordered :column="1">
          <a-descriptions-item v-if="!rule && view('number')" label="单号">{{ draft.number }}</a-descriptions-item>
          <a-descriptions-item v-if="!rule && view('status')" label="状态">{{ states[draft.status ?? ''] }}</a-descriptions-item>
          <a-descriptions-item v-if="view('createBy')" label="创建人">{{ draft.createByName }}</a-descriptions-item>
          <a-descriptions-item v-if="view('createTime')" label="创建时间">{{ draft.createTime }}</a-descriptions-item>
          <a-descriptions-item v-if="view('updateBy')" label="修改人">{{ draft.updateByName }}</a-descriptions-item>
          <a-descriptions-item v-if="view('updateTime')" label="修改时间">{{ draft.updateTime }}</a-descriptions-item>
          <a-descriptions-item v-if="view('history') && draft.history?.length" label="变更记录"
            ><div v-for="(entry, i) in draft.history" :key="i">{{ entry }}</div></a-descriptions-item
          ></a-descriptions
        >
      </a-form>
    </a-spin>
    <template #footer="{ close }">
      <a-space style="margin-right: auto"
        ><a-button :disabled="saving" @click="close()">{{ editable && (!draft.id || panel?.dirty) ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" type="primary" :loading="saving" :disabled="loading || (!!draft.id && !panel?.dirty)" data-design-button="保存" @click="save"
          >{{ saveLabel }}</a-button
        ></a-space
      >
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useOptionNotes } from '/@/components/business/workforce/references';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { attendanceApi } from '/@/api/business/attendance/record/record-api';
  import {
    days,
    inputKeys,
    minutes,
    options,
    recordKinds,
    ruleFor,
    ruleKinds,
    shiftIssue,
    shiftTimes,
    states,
    timeKeys,
    weekdays,
    type Attendance,
    type Mode,
    type TimeKey,
  } from '/@/api/business/attendance/record/record-model';
  import type { Id } from '/@/types/id';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import { provideDesign, fieldIssue } from '/@/components/business/design/page-design';
  import FieldSlot from '/@/components/business/design/field-slot.vue';
  import DesignTools from '/@/components/business/design/design-tools.vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  const props = defineProps<{ mode: Mode; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const rule = props.mode === 'rule';
  const resource = rule ? 'attendanceRule' : 'attendanceRecord';
  const user = useUserStore();
  const design = provideDesign(resource, true);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const draft = ref<Partial<Attendance>>({});
  const original = ref<Partial<Attendance>>({});
  const employeeIds = ref<Id[]>([]);
  const blocked = ref('');
  const batchResult = ref('');
  const canQuery = () => user.hasPermission('attendance:' + props.mode + ':query');
  const saveLabel = computed(() => (employeeIds.value.length > 1 ? '保存（' + employeeIds.value.length + ' 人）' : '保存'));
  const canReadEmployees = computed(() => user.hasPermission('personnel:employee:query') && user.canViewField('personnelEmployee', 'name'));
  const open = ref(false),
    loading = ref(false),
    saving = ref(false);
  const title = computed(() => {
    const name = rule ? '考勤规则' : '考勤与人事';
    return batchResult.value || blocked.value ? name : (draft.value.id ? '详情 · ' : '新建 · ') + name;
  });
  const view = (key: string) => user.canViewField(resource, key);
  const canReadRules = computed(
    () => user.hasPermission('attendance:rule:query') && user.canViewField('attendanceRule', 'name') && user.canViewField('attendanceRule', 'kind')
  );
  const editable = computed(
    () =>
      !blocked.value && !batchResult.value && canQuery() &&
      user.hasPermission('attendance:' + props.mode + ':' + (draft.value.id ? 'update' : 'add')) &&
      (!draft.value.id || rule || ['PENDING', 'REJECTED'].includes(draft.value.status ?? ''))
  );
  const keys = computed(() => inputKeys(props.mode, draft.value.kind));
  const shown = (key: string) => keys.value.includes(key) && view(key) && design.shown(key);
  function write(key: string) {
    if (!editable.value || !shown(key) || (draft.value.id && ['kind', 'employeeId'].includes(key))) return false;
    return user.canEditField(resource + (draft.value.id ? '' : 'Create'), key);
  }
  const labels: Record<string, string> = {
    breakMinutes: '休息分钟',
    tolerance: '迟到宽限分钟',
    headcount: '需求人数',
    paid: '是否带薪',
    present: '是否到场',
    disabledFlag: '是否停用',
  };
  const countKeys = ['breakMinutes', 'tolerance', 'headcount'] as const;
  const shift = computed(() => rule && draft.value.kind === 'SHIFT');
  const extraTime = (key: string) => key.startsWith('second') || key.startsWith('third');
  const booleanKeys = ['paid', 'present', 'disabledFlag'] as const;
  function required(key: string) {
    if (key === 'remark') return !rule && ['CORRECTION', 'OUTSIDE', 'LEAVE'].includes(draft.value.kind ?? '');
    return !extraTime(key) && !['breakMinutes', 'tolerance', 'disabledFlag'].includes(key);
  }
  function setNextDay(key: TimeKey, event: { target: { checked?: boolean } }) {
    const minute = draft.value[key];
    if (!write(key) || minute == null || (rule && key === 'startMinute')) return;
    draft.value[key] = (minute % 1440) + (event.target.checked ? 1440 : 0);
  }
  function setDays(values: unknown[]) {
    draft.value.weekMask = weekdays.reduce((mask, d, i) => (values.includes(d) ? mask | (1 << i) : mask), 0);
  }
  function setTime(key: TimeKey, value: string | string[]) {
    if (!write(key)) return;
    const nextDay = (draft.value[key] ?? 0) >= 1440;
    if (!value || typeof value !== 'string') {
      draft.value[key] = undefined;
      return;
    }
    const [hour, minute] = value.split(':').map(Number);
    draft.value[key] = hour * 60 + minute + (nextDay ? 1440 : 0);
  }
  const ruleOptions = ref<{ value: string; label: string }[]>([]);
  let epoch = 0,
    optionsEpoch = 0;
  function changedKind() {
    ++optionsEpoch;
    ruleOptions.value = [];
    draft.value = { kind: draft.value.kind, employeeId: draft.value.employeeId, day: draft.value.day, remark: draft.value.remark };
  }
  async function findRules(name: string) {
    const kind = ruleFor(draft.value.kind),
      session = captureSession(),
      seq = ++optionsEpoch;
    if (!kind || rule || !canReadRules.value) return;
    try {
      const { data } = await attendanceApi.page('rule', { kind, pageNum: 1, pageSize: PAGE_SIZE, name: name || undefined });
      if (seq !== optionsEpoch || !isCurrentSession(session)) return;
      const selected = ruleOptions.value.filter((item) => item.value === draft.value.ruleId);
      ruleOptions.value = [
        ...selected,
        ...data.list
          .filter((row) => row.name && !row.disabledFlag && !selected.some((item) => item.value === row.id))
          .map((row) => ({ value: row.id, label: row.name! })),
      ];
    } catch (e) {
      if (isCurrentSession(session)) errorReporter.captureError(e);
    }
  }
  let revision: number | undefined;
  let session = captureSession();
  function close() {
    ++epoch;
    ++optionsEpoch;
    open.value = loading.value = saving.value = false;
    draft.value = {};
    original.value = {};
    employeeIds.value = [];
    ruleOptions.value = [];
    blocked.value = batchResult.value = '';
    design.reset({}, false);
  }
  function fill(data: Partial<Attendance>, retain = false) {
    ++optionsEpoch;
    original.value = { ...data };
    draft.value = { ...data };
    employeeIds.value = [];
    ruleOptions.value = data.ruleId && data.ruleName && canReadRules.value ? [{ value: data.ruleId, label: data.ruleName }] : [];
    design.reset(data, !data.id, retain);
    revision = design.schema.value?.revision;
  }
  async function showModal(row?: Attendance) {
    if (saving.value || !canQuery()) return;
    session = captureSession();
    const seq = ++epoch;
    blocked.value = batchResult.value = '';
    ++optionsEpoch;
    loading.value = true;
    open.value = true;
    draft.value = {};
    employeeIds.value = [];
    ruleOptions.value = [];
    try {
      if (!design.schema.value) await design.refresh();
      if (seq !== epoch || !isCurrentSession(session) || !canQuery()) return;
      const data: Partial<Attendance> = row ? (await attendanceApi.detail(props.mode, row.id)).data : {};
      if (seq !== epoch || !isCurrentSession(session)) return;
      if (!canQuery() || (row && (!data || data.id !== row.id || !Number.isSafeInteger(data.version)))) return close();
      fill(data);
    } catch (e) {
      if (seq === epoch && isCurrentSession(session)) {
        close();
        errorReporter.captureError(e);
      }
    } finally {
      if (seq === epoch) loading.value = false;
    }
  }
  async function save() {
    if (!open.value || loading.value || saving.value || !editable.value || !isCurrentSession(session)) return false;
    const seq = epoch;
    const active = () => seq === epoch && open.value && isCurrentSession(session) && canQuery();
    saving.value = true;
    let saved = false;
    try {
      if (!design.schema.value || revision !== design.schema.value.revision) return message.warning('页面设置已变化，请重新打开');
      const data = { ...draft.value };
      const employees = employeeIds.value;
      if (!rule && !data.id) {
        if (!write('employeeId') || !canReadEmployees.value) return message.warning('请确认业务员工查询、姓名及考勤员工新增权限');
        if (!employees.length || employees.length > 100 || new Set(employees).size !== employees.length)
          return message.warning('请选择 1 至 100 名不同的员工');
        data.employeeId = employees[0];
      }
      const body: Record<string, unknown> = data.id ? { id: data.id, version: data.version } : {};
      for (const key of keys.value as (keyof Attendance)[]) {
        const value = data[key];
        if (required(key) && (!data.id || write(key)) && (value == null || value === '')) return message.warning('请填写必填项并确认相关字段权限');
        if (write(key) && (value ?? null) !== (original.value[key] ?? null)) body[key] = value ?? null;
      }
      if (shift.value && timeKeys.every(shown) && timeKeys.some(write)) {
        const issue = shiftIssue(data);
        if (issue) return message.warning(issue);
      }
      if (!rule && data.startMinute != null && data.endMinute != null && (write('startMinute') || write('endMinute')) && data.endMinute <= data.startMinute)
        return message.warning('结束须晚于开始，跨夜请核对起止时间是否勾选次日');
      const problem = fieldIssue(design.fields.value, design.values.value, design.initial.value, !data.id);
      if (problem) return message.warning(problem.message);
      if (data.id && Object.keys(body).length === 2 && !Object.keys(design.patch.value ?? {}).length) return message.info('没有需要保存的修改');
      body.extensions = design.patch.value;
      if (!active() || !editable.value) return false;
      const restore = panel.value?.captureScroll?.();
      const batch = !rule && !data.id && employees.length > 1;
      const result = batch
        ? await attendanceApi.createBatch(employees.map((employeeId) => ({ ...body, employeeId })))
        : data.id ? await attendanceApi.update(props.mode, body) : await attendanceApi.create(props.mode, body);
      if (!active()) return false;
      saved = true;
      if (batch && result?.data === employees.length) {
        batchResult.value = '已生成 ' + employees.length + ' 张待审单。需要修改时，请在列表中打开对应单据。';
        emit('reloadList');
        message.success('已生成 ' + employees.length + ' 张待审单');
      } else {
        const id = batch ? undefined : data.id ?? result?.data;
        emit('reloadList', typeof id === 'string' ? id : undefined);
        if (typeof id !== 'string' || !id || (data.id && result?.data != null && result.data !== id)) return unavailable();
        const { data: latest } = await attendanceApi.detail(props.mode, id);
        if (!active()) return false;
        if (!latest || latest.id !== id || !Number.isSafeInteger(latest.version) || latest.version < (data.version ?? 0) ||
            !design.schema.value || revision !== design.schema.value.revision) return unavailable();
        fill(latest, true);
        message.success('保存成功');
      }
      await nextTick();
      if (!active()) return false;
      panel.value?.resetChanges?.();
      await restore?.();
      return true;
    } catch (e) {
      if (!active()) return false;
      errorReporter.captureError(e);
      if (saved) return unavailable();
      const { code } = readSaveFailure(e);
      if (code == null || code === 30004 || code === 30038 || code === 30005) {
        blocked.value = code === 30038 || code === 30005 ? '资料或权限已变化，请重新打开核对' : '提交结果未知，请刷新列表核对';
        emit('reloadList');
      }
      return false;
    } finally {
      if (seq === epoch) saving.value = false;
    }
  }
  function unavailable() {
    blocked.value = '已保存，未能读取最新记录，请刷新列表核对';
    message.warning(blocked.value);
    return false;
  }
  watch([() => user.permissionVersion, () => user.fieldPermissionMap, canQuery], close, { flush: 'sync' });
  onBeforeUnmount(() => { ++epoch; ++optionsEpoch; });
  defineExpose({ open, saving, showModal, requestClose: () => panel.value?.requestClose() });

  const ruleNote = useOptionNotes(() => ruleOptions.value, () =>
    open.value && !blocked.value && canQuery() && canReadRules.value && write('ruleId'), [
    { source: 'attendanceRule', slot: 'ruleChoice', label: '规则', id: (row) => row.value },
  ]);
</script>
<style scoped>
  .attendance-help {
    color: var(--di-secondary);
    margin-top: 4px;
  }
  .shift-tip {
    margin: 0 0 12px;
  }
  .attendance-denied {
    color: var(--record-danger);
  }
</style>
