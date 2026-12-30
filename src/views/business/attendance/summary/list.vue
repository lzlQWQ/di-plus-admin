<template>
  <div v-if="canQuery">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="run(false)">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item" label="员工" required
          ><CommonSelect v-model:value="query.employeeId" type="personnelEmployee" width="180px" remote-search :disabled="busy" @option-change="employeeChanged"
        /></a-form-item>
        <a-form-item class="query-form-item" label="月份" required
          ><a-date-picker v-model:value="query.month" picker="month" value-format="YYYY-MM"
        /></a-form-item>
        <a-form-item class="query-form-item"
          ><a-space><a-button html-type="submit" type="primary">查询</a-button><a-button @click="reset">重置</a-button></a-space></a-form-item
        >
        <template v-if="canCalculate">
          <a-form-item class="query-form-item" label="正常时薪"
            ><a-input-number v-model:value="query.hourlyRate" :string-mode="true" :formatter="decimalInput" :min="0" :precision="2"
          /></a-form-item>
          <a-form-item class="query-form-item" label="加班时薪"
            ><a-input-number v-model:value="query.overtimeRate" :string-mode="true" :formatter="decimalInput" :min="0" :precision="2"
          /></a-form-item>
          <a-form-item class="query-form-item"><a-button @click="run(true)">工资试算</a-button></a-form-item>
        </template>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <ReferenceValues v-if="rows.length && query.employeeId" source="personnelEmployee" label="员工"
        :id="query.employeeId" :enabled="canQuery && !busy" />
      <div class="table-btn-block">
        <div class="table-operate-block">
          <template v-if="canAct">
            <a-button v-if="can('freeze')" :disabled="busy || !command('freeze')" @click="confirmChange('freeze')">冻结</a-button>
            <a-button v-if="can('release')" :disabled="busy || !command('release')" @click="confirmChange('release')">解冻</a-button>
          </template>
          <strong v-if="canCalculate && monthly?.salary != null" role="status">月试算工资 {{ displayDecimal(monthly.salary) }}</strong>
          <span v-if="canAct" class="attendance-tip">{{ hint }}</span>
          <span v-else>{{ note }}</span>
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="signature"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.ATTENDANCE_SUMMARY"
            :refresh="() => run(false)"
            @update:model-value="setColumns"
          />
        </div>
      </div>
      <p v-if="canAct" class="attendance-tip">{{ note }}</p>
      <RecordTable
        ref="table"
        :columns="columns"
        :data-source="rows"
        :loading="busy"
        :pagination="false"
        size="small"
        bordered
        row-key="period"
        :pin-leading="['period']"
        :custom-row="canAct ? list.customRow : undefined"
        :local-value="localValue"
        :scroll="{ x: 'max-content' }"
        @local-rows="acceptRows"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'frozen'">{{ frozenLabel(record) }}</template>
          <template v-else-if="column.dataIndex === 'salary'">{{ displayDecimal(record.salary) }}</template>
        </template>
      </RecordTable>
    </a-card>
  </div>
  <a-result v-else status="403" title="需要考勤单、规则、业务员工和汇总的查询权限及员工姓名、日期查看权" />
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { attendanceApi } from '/@/api/business/attendance/record/record-api';
  import type { Calculation, FreezeCommand, Summary } from '/@/api/business/attendance/record/record-model';
  import type { Id } from '/@/types/id';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import { decimalInput, displayDecimal } from '/@/lib/decimal';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  const user = useUserStore();
  const canQuery = computed(
    () =>
      ['attendance:summary:query', 'attendance:rule:query', 'attendance:record:query', 'personnel:employee:query'].every((key) =>
        user.hasPermission(key)
      ) &&
      user.canViewField('personnelEmployee', 'name') &&
      user.canViewField('attendanceSummary', 'period') &&
      user.canViewField('attendanceRecord', 'employeeId')
  );
  const canCalculate = computed(() => user.hasPermission('attendance:summary:salary') && user.canViewField('attendanceSummary', 'salary'));
  type Operation = 'freeze' | 'release';
  const note = '仅统计可见的已审核单据，工时以分钟计。表头筛选不改变整月合计，试算不生成工资单。';
  const can = (operation: Operation) =>
    canQuery.value && user.canViewField('attendanceSummary', 'frozen') && user.hasPermission('attendance:summary:' + operation);
  const canAct = computed(() => can('freeze') || can('release'));
  const fields = {
    period: '月份 / 日期',
    frozen: '冻结状态',
    scheduled: '应到',
    worked: '实到',
    leaveMinutes: '请假',
    paidMinutes: '带薪假',
    overtime: '加班',
    late: '迟到',
    early: '早退',
    missing: '缺卡天数',
    rollCalls: '点名到场次数',
    salary: '试算工资',
  };
  const base = computed(() =>
    Object.entries(fields)
      .filter(([key]) => user.canViewField('attendanceSummary', key) && (key !== 'salary' || canCalculate.value))
      .map(([dataIndex, title]) => ({ dataIndex, title, width: dataIndex === 'period' ? 210 : 128 }))
  );
  const table = ref<{ reset: () => void }>();
  const signature = computed(() => base.value.map((c) => c.dataIndex).join(','));
  const columns = ref<TableColumn[]>([]);
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => base.value.some((b) => b.dataIndex === c.dataIndex));
  }
  const query = ref<Calculation>({}),
    busy = ref(false),
    rows = ref<Summary[]>([]);
  const visible = ref<Summary[]>([]);
  const list = useRecordList<Summary>(() => visible.value, { key: (row) => row.period!, disabled: () => busy.value });
  const monthly = computed(() => rows.value.find((row) => row.period === query.value.month + ' · 月合计'));
  const employeeName = ref('');
  function employeeChanged(id?: Id, label?: string) {
    employeeName.value = id && label && id !== label ? label : '';
  }
  function acceptRows(items: Summary[]) {
    visible.value = items;
  }
  function frozenLabel(row: Summary) {
    if (row.frozen == null) return '—';
    if (row.frozen) return '已冻结';
    return monthly.value?.frozen ? '随整月锁定' : '未冻结';
  }
  function localValue(row: Summary, field: string) {
    return field === 'frozen' ? frozenLabel(row) : Reflect.get(row, field);
  }
  const hint = computed(() => {
    const row = list.current;
    if (!row) return '选择日期行办理当天考勤，选择月合计行办理整月考勤。';
    if (row !== monthly.value && monthly.value?.frozen) return '整月已冻结，请先选中月合计行解冻。';
    if (!row.revision || row.version == null) return '当前结果不可办理，请核对来源范围和字段权限。';
    return row.period;
  });
  function command(operation: Operation): FreezeCommand | undefined {
    const row = list.current;
    const total = monthly.value;
    const { employeeId, month } = query.value;
    if (!can(operation) || !employeeId || !month || !row?.period || !row.revision || row.version == null) return;
    if (!total || total.frozen == null || row.frozen !== (operation === 'release') || !rows.value.includes(row)) return;
    if (row !== total && (total.frozen || !row.period.startsWith(month + '-'))) return;
    return { employeeId, period: row === total ? month : row.period, version: row.version, revision: row.revision };
  }
  let epoch = 0;
  let dialog: ReturnType<typeof Modal.confirm> | undefined;
  function clearResult() {
    ++epoch;
    dialog?.destroy();
    dialog = undefined;
    list.locate(undefined);
    visible.value = [];
    rows.value = [];
    busy.value = false;
  }
  onBeforeUnmount(clearResult);
  function reset() {
    table.value?.reset();
    employeeName.value = '';
    query.value = {};
  }
  watch(
    () => [signature.value, user.permissionVersion],
    () => {
      columns.value = base.value;
      reset();
    },
    { immediate: true }
  );
  watch(query, clearResult, { deep: true, flush: 'sync' });
  function confirmChange(operation: Operation) {
    const data = command(operation);
    if (!data || busy.value || dialog) return;
    const session = captureSession();
    const seq = epoch;
    const selected = list.current;
    const action = operation === 'freeze' ? '冻结' : '解冻';
    const isMonth = data.period === query.value.month;
    const target = [employeeName.value, data.period, isMonth ? '整月考勤' : '当天考勤'].filter(Boolean).join(' ');
    dialog = Modal.confirm({
      title: '确认' + action + ' ' + target + '？',
      content: operation === 'freeze' ? '冻结后，影响该期间的考勤记录不能变更。' : isMonth ? '单独冻结的日期将继续保持冻结。' : '解冻后允许更正当天考勤。',
      okText: action,
      cancelText: '取消',
      afterClose: () => {
        if (seq === epoch) dialog = undefined;
      },
      async onOk() {
        if (seq !== epoch || !isCurrentSession(session) || busy.value || list.current !== selected || !command(operation)) return;
        busy.value = true;
        try {
          await attendanceApi[operation](data);
          if (seq === epoch && isCurrentSession(session)) message.success('考勤已' + action);
        } catch (e) {
          if (seq === epoch && isCurrentSession(session)) errorReporter.captureError(e);
        } finally {
          if (seq === epoch) {
            busy.value = false;
            dialog = undefined;
            if (isCurrentSession(session)) await run(false);
          }
        }
      },
    });
  }
  async function run(calculate: boolean) {
    if (busy.value || dialog || !canQuery.value) return;
    const { employeeId, month, hourlyRate, overtimeRate } = query.value;
    if (!employeeId || !month) return message.warning('请选择员工和月份');
    if (calculate && (!canCalculate.value || hourlyRate == null || overtimeRate == null)) return message.warning('请填写正常和加班时薪');
    const session = captureSession(),
      seq = ++epoch;
    busy.value = true;
    list.locate(undefined);
    visible.value = [];
    rows.value = [];
    try {
      const { data } = calculate
        ? await attendanceApi.salary({ employeeId, month, hourlyRate, overtimeRate })
        : await attendanceApi.month({ employeeId, month });
      if (seq === epoch && isCurrentSession(session)) {
        // 接口一次返回授权月合计及全部日明细。合计明确标识，参与公共表头排序、筛选后仍可识别。
        rows.value = data.map((row) => (row.period === month ? { ...row, period: month + ' · 月合计' } : row));
      }
    } catch (e) {
      if (seq === epoch && isCurrentSession(session)) errorReporter.captureError(e);
    } finally {
      if (seq === epoch) busy.value = false;
    }
  }
</script>
<style scoped>
  .attendance-tip {
    color: var(--di-secondary);
  }
</style>
