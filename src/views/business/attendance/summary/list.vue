<template>
  <div v-if="canQuery">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="run(false)">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item" label="员工" required
          ><CommonSelect v-model:value="query.employeeId" type="personnelEmployee" width="180px" remote-search
        /></a-form-item>
        <a-form-item class="query-form-item" label="月份" required
          ><a-date-picker v-model:value="query.month" picker="month" value-format="YYYY-MM"
        /></a-form-item>
        <a-form-item class="query-form-item"
          ><a-space><a-button html-type="submit" type="primary">查询</a-button><a-button @click="reset">重置</a-button></a-space></a-form-item
        >
        <template v-if="canCalculate">
          <a-form-item class="query-form-item" label="正常时薪"
            ><a-input-number v-model:value="query.hourlyRate" :string-mode="true" :min="0" :precision="2"
          /></a-form-item>
          <a-form-item class="query-form-item" label="加班时薪"
            ><a-input-number v-model:value="query.overtimeRate" :string-mode="true" :min="0" :precision="2"
          /></a-form-item>
          <a-form-item class="query-form-item"><a-button @click="run(true)">工资试算</a-button></a-form-item>
        </template>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">仅统计可见的已审核单据，工时以分钟计。表头筛选不改变整月合计，试算不生成工资单。</div>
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
      <RecordTable
        ref="table"
        :columns="columns"
        :data-source="rows"
        :loading="busy"
        :pagination="false"
        size="small"
        bordered
        row-key="period"
        :scroll="{ x: 'max-content' }"
      />
    </a-card>
  </div>
  <a-result v-else status="403" title="需要考勤单、规则、业务员工和汇总的查询权限及员工姓名、日期查看权" />
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { attendanceApi } from '/@/api/business/attendance/record/record-api';
  import type { Calculation, Summary } from '/@/api/business/attendance/record/record-model';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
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
  const fields = {
    period: '月份 / 日期',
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
  let epoch = 0;
  function reset() {
    table.value?.reset();
    query.value = {};
    rows.value = [];
    ++epoch;
    busy.value = false;
  }
  watch(
    () => [signature.value, user.permissionVersion],
    () => {
      columns.value = base.value;
      reset();
    },
    { immediate: true }
  );
  watch(
    query,
    () => {
      rows.value = [];
    },
    { deep: true }
  );
  async function run(calculate: boolean) {
    if (busy.value || !canQuery.value) return;
    const { employeeId, month, hourlyRate, overtimeRate } = query.value;
    if (!employeeId || !month) return message.warning('请选择员工和月份');
    if (calculate && (!canCalculate.value || hourlyRate == null || overtimeRate == null)) return message.warning('请填写正常和加班时薪');
    const session = captureSession(),
      seq = ++epoch;
    busy.value = true;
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
      if (isCurrentSession(session)) errorReporter.captureError(e);
    } finally {
      if (seq === epoch) busy.value = false;
    }
  }
</script>
