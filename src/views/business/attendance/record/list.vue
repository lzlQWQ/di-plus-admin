<template>
  <div v-if="can('query')">
    <a-form class="query-form" :model="query" :disabled="loading || busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('kind')" class="query-form-item" label="类别">
          <a-select v-model:value="query.kind" allow-clear style="width: 150px" :options="options(labels)" />
        </a-form-item>
        <a-form-item v-if="rule && view('name')" class="query-form-item" label="规则名称"
          ><a-input v-model:value.trim="query.name" allow-clear
        /></a-form-item>
        <a-form-item v-if="!rule && view('number')" class="query-form-item" label="单号"
          ><a-input v-model:value.trim="query.number" allow-clear
        /></a-form-item>
        <a-form-item v-if="!rule && view('employeeId') && hasEmployee" class="query-form-item" label="员工">
          <CommonSelect v-model:value="query.employeeId" type="personnelEmployee" remote-search width="165px" />
        </a-form-item>
        <a-form-item v-if="!rule && view('day')" class="query-form-item" label="考勤日期">
          <a-date-picker v-model:value="query.day" value-format="YYYY-MM-DD" />
        </a-form-item>
        <a-form-item v-if="!rule && view('status')" class="query-form-item" label="状态">
          <a-select v-model:value="query.status" allow-clear style="width: 120px" :options="options(states)" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space><a-button type="primary" html-type="submit">查询</a-button><a-button @click="reset">重置</a-button></a-space>
        </a-form-item>
        <a-form-item class="query-form-item"
          ><QuickFilter
            :module="resource"
            :value="query.extensionFilter"
            @apply="filter"
            @apply-defaults="(_: unknown, value?: string) => filter(value)"
        /></a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="locked" @click="create">新建</a-button>
          <a-button :disabled="locked || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <template v-if="!rule && view('status')">
            <a-button
              v-for="action in visibleActions"
              :key="action.key"
              :disabled="locked || !!form?.open || !list.targets.length || !enabled(action.key)"
              @click="change(action.key, action.title)"
              >{{ action.title }}</a-button
            >
          </template>
          <CompanyTools ref="tools" :module="resource" :columns="columns" :rows="rows" :targets="list.targets" inline-values />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="signature"
            :table-id="tableId"
            :model-value="columns"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="!rule && !hasEmployee" type="warning" message="请先取得业务员工查询权及姓名查看权。" />
      <RecordTable
        :empty-hint="rule ? undefined : '考勤与人事记录包括员工排班、打卡、请假等登记。'"
        :columns="personalListColumns"
        :data-source="rows"
        :pagination="false"
        size="small"
        bordered
        row-key="id"
        :loading="loading"
        :query="query"
        :scroll="{ x: 'max-content' }"
        v-bind="list.table"
        @query-change="search"
      >
        <template #bodyCell="{ column, text }">
          <template v-if="column.dataIndex === 'kind'">{{ labels[text] }}</template>
          <a-tag v-else-if="column.dataIndex === 'status'" :color="text === 'APPROVED' ? 'green' : text === 'PENDING' ? 'blue' : 'default'">{{
            states[text]
          }}</a-tag>
          <template v-else-if="timeKeys.includes(column.dataIndex)">{{ minutes(text) }}</template>
          <template v-else-if="column.dataIndex === 'weekMask'">{{ days(text).join('、') }}</template>
          <template v-else-if="typeof text === 'boolean'">{{ text ? '是' : '否' }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :total="total"
          show-size-changer
          show-quick-jumper
          @change="pageChange"
        />
      </div>
    </a-card>
    <AttendanceForm ref="form" :mode="mode" :navigation="list.navigation" @reload-list="afterSave" />
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useSourceColumns } from '/@/components/business/workforce/references';
  import { computed, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { useRecordAction } from '/@/components/business/record-action';
  import { attendanceApi } from '/@/api/business/attendance/record/record-api';
  import {
    available,
    days,
    minutes,
    options,
    recordKinds,
    ruleKinds,
    shiftTimes,
    states,
    timeKeys,
    type Attendance,
    type Action,
    type Mode,
    type Query,
  } from '/@/api/business/attendance/record/record-model';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import AttendanceForm from './form.vue';
  const props = withDefaults(defineProps<{ mode?: Mode }>(), { mode: 'record' });
  const mode = props.mode;
  const rule = mode === 'rule';
  const resource = rule ? 'attendanceRule' : 'attendanceRecord';
  const tableId = rule ? TABLE_ID_CONST.BUSINESS.ATTENDANCE_RULE : TABLE_ID_CONST.BUSINESS.ATTENDANCE_RECORD;
  const labels = rule ? ruleKinds : recordKinds;
  const user = useUserStore();
  const can = (action: string) => user.hasPermission('attendance:' + mode + ':' + action);
  const view = (key: string) => user.canViewField(resource, key);
  const hasEmployee = computed(() => user.hasPermission('personnel:employee:query') && user.canViewField('personnelEmployee', 'name'));
  const actions: { key: Action; permission: string; title: string }[] = [
    { key: 'approval', permission: 'approve', title: '审核' },
    { key: 'reversal', permission: 'reverse', title: '撤审' },
    { key: 'rejection', permission: 'reject', title: '驳回' },
    { key: 'cancellation', permission: 'cancel', title: '作废' },
    { key: 'restoration', permission: 'restore', title: '恢复' },
  ];
  const visibleActions = computed(() => actions.filter((item) => can(item.permission)));
  function enabled(key: Action) {
    return list.targets.every((row) => available(key, row));
  }
  const fields: Record<string, string> = rule
    ? {
        kind: '类别',
        name: '规则名称',
        ...shiftTimes,
        startMinute: '开始',
        endMinute: '结束',
        breakMinutes: '休息（分钟）',
        tolerance: '宽限（分钟）',
        paid: '带薪',
        disabledFlag: '停用',
        remark: '备注',
      }
    : {
        number: '单号',
        status: '状态',
        kind: '类别',
        day: '考勤日期',
        employeeName: '员工',
        ruleName: '规则',
        weekMask: '上班日',
        startMinute: '开始',
        endMinute: '结束',
        present: '到场',
        position: '岗位或外出类别',
        headcount: '需求人数',
        amount: '参保基数',
        remark: '事由',
      };
  Object.assign(fields, { createByName: '创建人', createTime: '创建时间', updateByName: '修改人', updateTime: '修改时间' });
  const mapped: Record<string, string> = { employeeName: 'employeeId', ruleName: 'ruleId', createByName: 'createBy', updateByName: 'updateBy' };
  const base = computed(() =>
    Object.entries(fields)
      .filter(([key]) => view(mapped[key] ?? key))
      .map(([dataIndex, title]) => ({
        dataIndex,
        title,
        width: ['number', 'createTime', 'updateTime', 'weekMask'].includes(dataIndex) ? 205 : 140,
        ...(mapped[dataIndex] ? { headerQuery: 'resize' as const } : {}),
      }))
  );
  const signature = computed(() => base.value.map((c) => c.dataIndex).join(','));
  const columns = ref<TableColumn[]>([]);
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => base.value.some((b) => b.dataIndex === c.dataIndex));
  }
  const form = ref<InstanceType<typeof AttendanceForm>>();
  const tools = ref<InstanceType<typeof CompanyTools>>();
  const rows = ref<Attendance[]>([]);
  const query = ref<Query>({ pageNum: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const loading = ref(false);
  const busy = ref(false);
  const locked = computed(() => loading.value || busy.value || !!form.value?.saving);
  let refreshing: Promise<void> | undefined;
  async function leave() {
    if (form.value?.open && !(await form.value.requestClose())) return false;
    await refreshing;
    return true;
  }
  const list = useRecordList<Attendance>(() => rows.value, {
    disabled: () => locked.value,
    open: (row) => form.value?.showModal(row),
    isOpen: () => !!form.value?.open,
    beforeLeave: leave,
  });
  let epoch = 0;
  function afterSave(id?: Attendance['id']) {
    refreshing = list.refreshAfterSave(() => refresh(true), id);
  }
  async function refresh(retain = false) {
    const ticket = ++epoch,
      session = captureSession();
    if (!can('query')) return;
    loading.value = true;
    try {
      const { data } = await attendanceApi.page(mode, { ...query.value });
      if (ticket !== epoch || !isCurrentSession(session)) return;
      if (!retain) list.clear();
      rows.value = data.list;
      total.value = data.total;
    } catch (e) {
      if (ticket === epoch && isCurrentSession(session)) {
        rows.value = [];
        total.value = 0;
        errorReporter.captureError(e);
      }
    } finally {
      if (ticket === epoch) loading.value = false;
    }
  }
  watch(
    () => [user.permissionsReady, user.permissionVersion, signature.value],
    () => {
      ++epoch;
      list.clear();
      rows.value = [];
      total.value = 0;
      columns.value = base.value;
      if (user.permissionsReady && can('query')) void reset();
    },
    { immediate: true }
  );
  async function reset() {
    if (!(await leave())) return;
    query.value = { pageNum: 1, pageSize: query.value.pageSize };
    await refresh();
  }
  async function pageChange(pageNum: number, pageSize: number) {
    if (!(await leave())) return;
    Object.assign(query.value, { pageNum, pageSize });
    await refresh();
  }
  function search() {
    return pageChange(1, query.value.pageSize);
  }
  function filter(value?: string) {
    query.value.extensionFilter = value;
    void search();
  }
  async function create() {
    if (!(await leave())) return;
    const need = rule ? ['kind', 'name'] : ['kind', 'employeeId', 'day'];
    if (need.some((k) => !view(k) || !user.canEditField(resource + 'Create', k)) || (!rule && !hasEmployee.value))
      return message.warning('缺少类别、名称或员工日期的新增及来源权限');
    await form.value?.showModal();
  }
  const actionTargets = useRecordAction({
    targets: () => list.targets,
    blocked: () => locked.value || !can('query') || !!form.value?.open,
  });
  function change(action: Action, title: string) {
    const number = view('number') && list.single?.number;
    const request = actionTargets.capture(() =>
      !rule && view('status') && (!number || view('number')) && visibleActions.value.some((item) => item.key === action) && enabled(action));
    if (!request) return;
    const { items, session } = request;
    request.confirm({
      title: title + (number ? '「' + number + '」' : '所选 ' + items.length + ' 条记录') + '？',
      content: '任一记录校验失败将取消整批变更。',
      async onOk() {
        busy.value = true;
        try {
          await attendanceApi.change(action, list.targets);
          if (isCurrentSession(session)) {
            message.success(title + '成功');
            await refresh();
          }
        } catch (e) {
          if (isCurrentSession(session)) errorReporter.captureError(e);
        } finally {
          busy.value = false;
        }
      },
    });
  }

  const { columns: personalListColumns, visible: sourceShown, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => tools.value, () => [...(tools.value?.arranged ?? columns.value), ...recordFields.value],
  );
  const recordFields = useSourceColumns<Attendance>(() => rows.value, () => !rule && can('query'), [
    { source: 'personnelEmployee', slot: 'employee', label: '员工', id: (row) => row.employeeId,
      enabled: () => hasEmployee.value && view('employeeId') && sourceShown('employeeName') },
    { source: 'attendanceRule', slot: 'rule', label: '规则', id: (row) => row.ruleId,
      enabled: () => view('ruleId') && sourceShown('ruleName') && user.hasPermission('attendance:rule:query') &&
        ['kind', 'name'].every((key) => user.canViewField('attendanceRule', key)) },
  ]);
</script>
