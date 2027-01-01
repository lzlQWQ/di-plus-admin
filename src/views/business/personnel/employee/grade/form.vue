<template>
  <RecordPanel
    ref="panel"
    :open="opened"
    :title="doc ? '职务等级 · ' + doc.employeeName : '职务等级'"
    :dialog-width="980"
    :draft="draft"
    :change-labels="{ gradeId: '职务等级', gradeDate: '生效日期' }"
    :dirty="dirty"
    :tracking-ready="!!doc && !blocked && !loading"
    :busy="busy"
    :save-changes="canSave ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
      <template v-else-if="doc && rights.read">
        <p class="summary">
          <span>当前职务等级</span>
          <strong v-if="active">{{ active.gradeCode }} · {{ active.gradeName }}</strong>
          <span v-if="active">{{ active.gradeDate }} 生效</span>
          <strong v-else>未关联</strong>
        </p>
        <p class="note">关联或解除会保留历史。员工原等级文字、工资单和工价不随之变更。</p>
        <a-form v-if="rights.assign || (rights.release && active)" layout="vertical" :model="draft" :disabled="busy">
          <a-row :gutter="[16, 0]">
            <a-col v-if="rights.assign" :xs="24" :md="15">
              <a-form-item label="新职务等级" name="gradeId">
                <CommonSelect
                  :value="draft.gradeId"
                  type="personnelGrade"
                  :historical-label="label"
                  placeholder="按编码或名称选择启用等级"
                  remote-search
                  :disabled="busy"
                  @option-change="select"
                />
                <ReferenceValues
                  source="personnelGrade"
                  label="职务等级"
                  :id="draft.gradeId"
                  :enabled="rights.assign && opened && !!draft.gradeId && gradeVersion != null"
                />
              </a-form-item>
            </a-col>
            <a-col :xs="24" :md="9">
              <a-form-item label="生效日期" name="gradeDate" required>
                <a-date-picker
                  v-model:value="draft.gradeDate"
                  value-format="YYYY-MM-DD"
                  :allow-clear="false"
                  :disabled="busy"
                  class="day"
                />
              </a-form-item>
            </a-col>
          </a-row>
        </a-form>
        <RecordTable
          ref="table"
          :table-id="TABLE_ID_CONST.BUSINESS.PERSONNEL_EMPLOYEE_GRADE"
          :columns="columns"
          :data-source="history"
          row-key="id"
          :local-value="display"
          :pagination="false"
          :scroll="{ x: 'max-content', y: 'max(200px,calc(100dvh - 490px))' }"
          size="small"
          bordered
          @column-visibility="anchors.changed"
        >
          <template #action>
            <strong>变更历史</strong>
            <a-button v-if="rights.export" :disabled="busy || dirty || !history.length" @click="download">导出历史</a-button>
            <a-button v-if="table?.hasQuery" :disabled="busy" @click="table.reset()">重置筛选与排序</a-button>
          </template>
          <template #bodyCell="{ record, column }">
            <span v-if="column.dataIndex === 'assigned'">{{ display(record, 'assigned') }}</span>
            <span v-else-if="column.dataIndex === 'gradeId'">{{ record.gradeName }}</span>
            <span v-else-if="column.dataIndex === 'gradeSalary' && rights.salary">{{ display(record, 'gradeSalary') }}</span>
          </template>
        </RecordTable>
      </template>
    </a-spin>
    <template #footer="{ close: closePanel }">
      <a-space wrap>
        <a-button :disabled="busy" @click="closePanel()">{{ dirty ? '取消' : '关闭' }}</a-button>
        <a-button v-if="blocked" :disabled="busy" @click="retry">重新读取</a-button>
        <a-popconfirm
          v-if="doc && active && rights.release && !draft.gradeId"
          :title="'确认自 ' + draft.gradeDate + ' 解除当前职务等级？'"
          :disabled="busy || !draft.gradeDate"
          @confirm="release"
        >
          <a-button danger :disabled="busy || !draft.gradeDate">解除关联</a-button>
        </a-popconfirm>
        <a-button v-if="doc && rights.assign" type="primary" :loading="saving" :disabled="busy || !canSave" @click="save">
          保存关联
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import dayjs from 'dayjs';
  import { message } from 'ant-design-vue';
  import { employeeApi } from '/@/api/business/personnel/employee/employee-api';
  import { personnelGradeApi } from '/@/api/business/personnel/grade/grade-api';
  import type { EmployeeGrades, GradeAssignment, GradeChange } from '/@/api/business/personnel/personnel-model';
  import type { Id } from '/@/types/id';
  import { employeeGradeRights, gradeDocument, gradeIssue } from '/@/constants/business/personnel/employee-grade-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordTableHandle } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';

  const emit = defineEmits<{ reloadList: [id?: Id]; closed: [] }>();
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const table = ref<RecordTableHandle>();
  const user = useUserStore();
  const session = captureSession();
  const rights = computed(() => employeeGradeRights(user));
  const opened = ref(false);
  const loading = ref(false);
  const selecting = ref(false);
  const saving = ref(false);
  const downloading = ref(false);
  const busy = computed(() => loading.value || saving.value || selecting.value || downloading.value);
  const owner = ref<Id>();
  const doc = shallowRef<EmployeeGrades>();
  const blocked = ref('');
  const today = () => dayjs().format('YYYY-MM-DD');
  const initialDay = ref(today());
  const draft = ref<{ gradeId?: Id; gradeDate: string }>({ gradeDate: initialDay.value });
  const gradeVersion = ref<number>();
  const label = ref<string>();
  let seq = 0;
  const current = (token: number) => opened.value && token === seq && isCurrentSession(session) && rights.value.read;
  const history = computed(() => doc.value?.gradeAssignments ?? []);
  const active = computed(() => history.value[0]?.assigned ? history.value[0] : undefined);
  const dirty = computed(() => !!doc.value && (!!draft.value.gradeId || draft.value.gradeDate !== initialDay.value));
  const canSave = computed(() => !!doc.value && rights.value.assign && !!draft.value.gradeId && gradeVersion.value != null);
  const anchors = useReferenceAnchors();
  const source = useReferenceFields<GradeAssignment>({
    source: 'personnelGrade',
    label: '职务等级原档',
    slot: 'gradeId',
    rows: () => history.value,
    completeRows: true,
    id: (row) => row.gradeId,
    enabled: () => opened.value && !!doc.value && rights.value.read && anchors.visible('gradeId'),
  });
  const columns = computed(() => [
    { title: '生效日期', dataIndex: 'gradeDate', width: 138, fixed: 'left' },
    { title: '操作', dataIndex: 'assigned', width: 92 },
    { title: '原编码', dataIndex: 'gradeCode', width: 140 },
    { title: '原职务等级', dataIndex: 'gradeId', width: 200 },
    ...source.columns.value,
    ...(rights.value.salary ? [{ title: '关联时最低薪资', dataIndex: 'gradeSalary', width: 170, align: 'right' }] : []),
  ]);
  function display(row: GradeAssignment, key: string) {
    if (key === 'assigned') return row.assigned ? '关联' : '解除';
    if (key === 'gradeId') return row.gradeName;
    if (key === 'gradeSalary') return rights.value.salary && row.assigned ? displayDecimal(row.gradeSalary) : '—';
    return Reflect.get(row, key);
  }
  function reset() {
    initialDay.value = today();
    draft.value = { gradeDate: initialDay.value };
    label.value = undefined;
    gradeVersion.value = undefined;
    table.value?.reset();
  }
  function close() {
    seq++;
    opened.value = false;
    owner.value = undefined;
    doc.value = undefined;
    reset();
    emit('closed');
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => user.departmentId,
    () => user.permissionsReady, () => rights.value], () => {
    if (opened.value) close();
  }, { flush: 'sync' });
  onBeforeUnmount(() => { seq++; });

  async function read(token: number, expected?: GradeChange, assigning?: boolean) {
    const id = owner.value;
    if (!id || !current(token)) return false;
    loading.value = true;
    blocked.value = '';
    try {
      const { data } = await employeeApi.grades(id);
      if (!current(token)) return false;
      if (!gradeDocument(data, id, rights.value.salary, expected, assigning)) throw new Error('职务等级历史已变化');
      doc.value = data;
      reset();
      return true;
    } catch (error) {
      if (current(token)) {
        doc.value = undefined;
        reset();
        blocked.value = expected ? '操作已提交，未能核对变更结果。请重新读取，勿重复提交。' : '未能核对职务等级历史，请重新读取。';
        errorReporter.captureError(error);
      }
      return false;
    } finally {
      if (token === seq) loading.value = false;
    }
  }
  async function showModal(id: Id) {
    if (!id || opened.value || !isCurrentSession(session) || !rights.value.read) return;
    owner.value = id;
    opened.value = true;
    await read(++seq);
  }
  function beforeLeave() {
    return !opened.value || panel.value?.requestClose() || false;
  }
  function retry() {
    if (!busy.value && opened.value && blocked.value) return read(++seq);
  }
  async function select(id?: Id, optionLabel?: string) {
    const token = seq;
    if (busy.value || !doc.value || !current(token) || !rights.value.assign) return;
    draft.value.gradeId = id;
    label.value = optionLabel;
    gradeVersion.value = undefined;
    if (!id) return;
    selecting.value = true;
    try {
      const { data } = await personnelGradeApi.queryDetail(id);
      if (!current(token) || !rights.value.assign || id !== draft.value.gradeId) return;
      if (data?.id !== id || data.enabled !== true || !data.code || !data.name ||
        !Number.isSafeInteger(data.version) || data.version < 0 || optionLabel !== data.code + ' · ' + data.name) {
        throw new Error('选择项已变化');
      }
      gradeVersion.value = data.version;
    } catch (error) {
      if (current(token)) {
        draft.value.gradeId = undefined;
        label.value = undefined;
        message.warning('职务等级已变化或不可用，请重新查询后选择。');
        errorReporter.captureError(error);
      }
    } finally {
      if (token === seq) selecting.value = false;
    }
  }
  async function persist(assigning: boolean) {
    const token = seq;
    const employee = doc.value;
    if (!employee || busy.value || !current(token) || (assigning ? !canSave.value : !rights.value.release || !!draft.value.gradeId)) return false;
    const gradeId = assigning ? draft.value.gradeId : active.value?.gradeId;
    const version = assigning ? gradeVersion.value : active.value?.gradeVersion;
    if (!gradeId || version == null) return false;
    const body = {
      employeeId: employee.id, version: employee.version, gradeId, gradeVersion: version, gradeDate: draft.value.gradeDate,
    };
    const issue = gradeIssue(employee, body, assigning, today());
    if (issue) { message.warning(issue); return false; }
    const restore = panel.value?.captureScroll?.();
    saving.value = true;
    try {
      if (assigning) await employeeApi.assignGrade(body);
      else await employeeApi.releaseGrade(body);
      if (!current(token)) return false;
      emit('reloadList', employee.id);
      const confirmed = await read(token, body, assigning);
      if (!confirmed || !current(token)) return false;
      message.success(assigning ? '职务等级已关联' : '职务等级已解除');
      await nextTick();
      await restore?.();
      return true;
    } catch (error) {
      if (current(token)) {
        doc.value = undefined;
        reset();
        blocked.value = '未能确认操作结果，请先重新读取再核对历史。';
        errorReporter.captureError(error);
      }
      return false;
    } finally {
      if (token === seq) saving.value = false;
    }
  }
  const save = () => persist(true);
  const release = () => persist(false);
  async function download() {
    const token = seq;
    if (busy.value || dirty.value || !doc.value || !current(token) || !rights.value.export) return;
    downloading.value = true;
    try {
      await employeeApi.exportGrades(doc.value.id);
    } catch (error) {
      if (current(token) && rights.value.export) errorReporter.captureError(error);
    } finally {
      if (token === seq) downloading.value = false;
    }
  }
  defineExpose({ showModal, beforeLeave, busy, opened });
</script>

<style scoped>
  .summary { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 0 0 8px; overflow-wrap: anywhere; }
  .note { color: var(--ant-color-text-secondary, #68677b); margin-bottom: 16px; }
  .day { width: 100%; }
</style>
