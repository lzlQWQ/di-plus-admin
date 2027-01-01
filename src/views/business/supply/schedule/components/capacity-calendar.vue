<template>
  <RecordPanel
    ref="panel"
    title="产能维护"
    :open="visible"
    :draft="{ capacity: edits, ...labor }"
    :change-labels="{ ...scheduleLabels, capacity: '日产能' }"
    :dirty="dirty"
    :save-changes="editable ? save : undefined"
    :busy="busy"
    @close="close"
  >
    <a-alert v-if="problem" type="warning" show-icon :message="problem" />
    <template v-else-if="visible && capacities()">
      <a-form layout="vertical" class="calendar-query" :disabled="busy || dirty" :model="{ factoryId, lineId, dates }" @finish="load">
        <a-form-item label="加工厂" name="factoryId" required>
          <CommonSelect
            v-model:value="factoryId"
            type="schedule"
            :params="{ scheduleField: 'factoryId' }"
            placeholder="选择加工厂"
            remote-search
            :disabled="busy || dirty"
            @change="lineId = undefined"
          />
        </a-form-item>
        <a-form-item label="生产线" name="lineId" required>
          <CommonSelect
            v-model:value="lineId"
            type="schedule"
            :params="{ scheduleField: 'lineId', scheduleFactoryId: factoryId }"
            :placeholder="factoryId ? '选择生产线' : '请先选择加工厂'"
            remote-search
            :disabled="busy || dirty || !factoryId"
          />
        </a-form-item>
        <a-form-item label="排产期间" name="dates" required>
          <a-range-picker v-model:value="dates" value-format="YYYY-MM-DD" @change="changeDates" />
        </a-form-item>
        <a-form-item>
          <a-button html-type="submit" type="primary" :loading="loading" :disabled="busy || dirty || !range"><SearchOutlined />查询</a-button>
        </a-form-item>
      </a-form>
      <a-alert v-if="failed" type="error" show-icon message="产能读取失败，请重新查询" />
      <div v-else-if="days.length" data-change-field="capacity">
        <div class="table-btn-block">
          <div class="table-operate-block">
            <strong>日产能</strong>
            <span>{{ days.length }} 天 · 工作日 {{ workingDays }} 天</span>
            <a-button v-if="workload(true) || workload(false)" :disabled="busy || dirty" @click="changeMode">
              {{ byLabor ? '切换到手工件数' : '按工时设置' }}
            </a-button>
            <template v-if="editable && !byLabor">
              <DecimalNumber v-model:value="fill" :disabled="busy" :min="0" placeholder="批量设置，0 停产" aria-label="批量日产能" />
              <a-button :disabled="busy || !selected.length || !amountValid(fill, true)" @click="apply">填入所选（{{ selected.length }}）</a-button>
              <a-button :disabled="busy || !dirty" @click="edits = {}">撤回更改</a-button>
            </template>
            <a-button v-if="table?.hasQuery" :disabled="busy" @click="table?.reset()">清除筛选与排序</a-button>
          </div>
        </div>
        <a-space v-if="byLabor" wrap class="labor">
          <span>排班人数</span>
          <a-input-number v-model:value="labor.workers" aria-label="排班人数" :min="0" :max="99999" :precision="0" :disabled="busy" />
          <span>人均小时</span>
          <DecimalNumber v-model:value="labor.shiftHours" aria-label="人均小时" :min="0" :disabled="busy" />
          <span>单件分钟</span>
          <DecimalNumber v-model:value="labor.minutesPerPiece" aria-label="单件分钟" :min="0" :disabled="busy" />
          <strong>预计日产 {{ limit ?? '—' }} 件</strong>
          <a-button :disabled="busy || !dirty" @click="clearLabor">撤回更改</a-button>
        </a-space>
        <p v-if="byLabor" class="hint">已选 {{ selected.length }} 天，筛选会取消隐藏日期的勾选。人均小时最多 24，保留两位小数。单件分钟必须大于 0，最多四位小数。按整件向下取整。</p>
        <p v-else-if="hiddenChanges" class="hint" role="status">当前筛选隐藏了 {{ hiddenChanges }} 天已修改的产能。保存将包含这些修改，可先清除筛选核对。</p>
        <p class="hint">已有排产的日期不可修改。休息日不参与试排。{{ editable ? '修改后请保存，再切换产线或期间。' : '' }}</p>
        <p v-if="hours()" class="hint">人时按已保存的排班计算。只有合计或无权查看拆分时显示“仅合计”，未记录工时不按零计算。</p>
        <RecordTable
          ref="table"
          :table-id="TABLE_ID_CONST.EMBEDDED.CAPACITY_CALENDAR"
          :columns="columns"
          :data-source="days"
          :row-selection="editable ? selection : undefined"
          :pagination="false"
          size="small"
          bordered
          row-key="bizDate"
          :scroll="{ x: 'max-content', y: 'max(230px, 50dvh)' }"
          :local-value="displayValue"
          @local-rows="syncDays"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.dataIndex === 'bizDate'">{{ record.bizDate }} · {{ weekDay(record.bizDate) }}</template>
            <a-tag v-else-if="column.dataIndex === 'working'" :color="record.working ? 'blue' : undefined">{{
              record.working ? '工作' : '休息'
            }}</a-tag>
            <template v-else-if="column.dataIndex === 'capacity'">
              <span v-if="byLabor && selected.includes(record.bizDate)">{{ limit ?? '待填写工时' }}</span>
              <DecimalNumber
                v-else-if="!byLabor && canWrite(record)"
                :value="current(record)"
                :aria-label="record.bizDate + ' 产能'"
                placeholder="未配置"
                :disabled="busy"
                :min="0"
                @update:value="setDay(record, $event)"
              />
              <template v-else>{{ displayDecimal(record.capacity) }}</template>
            </template>
            <template v-else-if="laborFields.includes(column.dataIndex)">{{ displayDecimal(record[column.dataIndex]) }}</template>
            <template v-else-if="hours() && hourKeys.has(column.dataIndex)">{{ displayValue(record, column.dataIndex) }}</template>
            <template v-else-if="column.dataIndex === 'history'">
              <a-button v-if="record.id && canHistory" type="link" :aria-label="'查看 ' + record.bizDate + ' 调整记录'" :disabled="busy" @click="showHistory(record)">查看</a-button>
            </template>
            <template v-else-if="column.dataIndex === 'occupied'">{{ displayDecimal(record.occupied) }}</template>
            <template v-else-if="column.dataIndex === 'available'">
              <span v-if="record.bizDate in edits" class="pending">待保存</span>
              <template v-else>{{ record.available == null ? '未配置' : displayDecimal(record.available) }}</template>
            </template>
          </template>
        </RecordTable>
        <a-modal v-model:open="historyVisible" :title="historyDay + ' · 容量调整记录'" :footer="null" destroy-on-close>
          <a-empty v-if="!history.length" description="暂无记录" />
          <p v-for="(item, index) in history" :key="index">{{ item.time.replace('T', ' ') }} · {{ item.action }}</p>
        </a-modal>
      </div>
      <a-empty v-else-if="!loading" description="选择加工厂和生产线，查询最多 93 天的产能。" />
    </template>
    <template #footer="{ close: leave }">
      <a-space wrap>
        <a-button :disabled="busy" @click="leave">{{ dirty ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" type="primary" :loading="saving" :disabled="busy || !dirty || (byLabor && !selected.length)" @click="save"
          >保存{{ dirty ? '（' + (byLabor ? selected.length : Object.keys(edits).length) + ' 天）' : '' }}</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { ref, computed, nextTick, onBeforeUnmount, shallowRef, watch } from 'vue';
  import { readBackIssue, unknownIssue } from '/@/components/business/supply/saved-record';
  import { SearchOutlined } from '@ant-design/icons-vue';
  import { message } from 'ant-design-vue';
  import dayjs from 'dayjs';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { scheduleApi } from '/@/api/business/supply/schedule/schedule-api';
  import type { CapacityDay, Labor } from '/@/api/business/supply/schedule/schedule-model';
  import type { Id } from '/@/types/id';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { amountValid, capacityChanges, hourColumns, hourValue, scheduleAccess, uncertain, laborFields, laborLimit, scheduleLabels } from '../access';

  const emit = defineEmits<{ saved: [] }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const problem = ref('');
  const laborBaseline = ref('');
  const user = useUserStore();
  const { capacities, capacityWrite, workload, hours, hourParts, view } = scheduleAccess(user);
  const byLabor = ref(false);
  const labor = ref<Partial<Labor>>({});
  const limit = computed(() => laborLimit(labor.value));
  const canHistory = computed(() => capacities() && user.hasPermission('support:dataChangeLog:query'));
  const history = ref<{ time: string; action: string }[]>([]);
  const historyDay = ref('');
  const historyVisible = ref(false);
  async function showHistory(row: CapacityDay) {
    if (!row.id || busy.value || !canHistory.value || !range.value || !isCurrentSession(session)) return;
    const token = epoch;
    loading.value = true;
    try {
      const { factoryId, lineId } = range.value;
      const { data } = await scheduleApi.history({ factoryId, lineId, bizDate: row.bizDate });
      if (token !== epoch || !isCurrentSession(session) || !canHistory.value) return;
      history.value = data;
      historyDay.value = row.bizDate;
      historyVisible.value = true;
    } catch {
      historyVisible.value = false;
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  const visible = ref(false),
    loading = ref(false),
    saving = ref(false),
    failed = ref(false);
  const busy = computed(() => loading.value || saving.value);
  const editable = computed(() => !problem.value && (capacityWrite(true) || capacityWrite(false)));
  const factoryId = ref<Id>(),
    lineId = ref<Id>(),
    dates = ref<[string, string] | null>(),
    start = ref<string>(),
    end = ref<string>();
  const range = computed(() =>
    factoryId.value && lineId.value && start.value && end.value
      ? { factoryId: factoryId.value, lineId: lineId.value, startDate: start.value, endDate: end.value }
      : undefined
  );
  const selected = ref<string[]>([]),
    fill = ref<string | null>(),
    days = ref<CapacityDay[]>([]);
  const edits = ref<Record<string, string | null>>({});
  const table = ref<{ hasQuery: boolean; reset(): void }>();
  const matched = shallowRef(new Set<string>());
  const hiddenChanges = computed(() => Object.keys(edits.value).filter((day) => !matched.value.has(day)).length);
  const laborDraft = computed(() => Object.values(labor.value).some(v => v != null)
    ? JSON.stringify([laborFields.map(key => labor.value[key]), [...selected.value].sort()]) : '');
  const dirty = computed(() => !problem.value && (byLabor.value ? !!laborDraft.value && laborDraft.value !== laborBaseline.value : Object.keys(edits.value).length > 0));
  function clearLabor() {
    laborBaseline.value = '';
    labor.value = {};
    selected.value = [];
  }
  function changeMode() {
    if (busy.value || dirty.value) return;
    clearLabor();
    byLabor.value = !byLabor.value;
  }
  const current = (row: CapacityDay) => (row.bizDate in edits.value ? edits.value[row.bizDate] : row.capacity);
  const workingDays = computed(() => days.value.filter((day) => day.working).length);
  const shownHours = computed(() => hourColumns(hours(), hourParts()));
  const hourKeys = computed(() => new Set(shownHours.value.map((item) => item.dataIndex)));
  const columns = computed(() =>
    [
      ['bizDate', '排产日期', 175],
      ['working', '日历', 100],
      ['capacity', '日产能', 160],
      ['occupied', '已排', 118],
      ['available', '可排', 118],
      ...laborFields.filter(view).map((key) => [key, scheduleLabels[key], 120]),
      ...shownHours.value.map(({ dataIndex, title, width }) => [dataIndex, title, width]),
      ...(canHistory.value ? [['history', '调整记录', 100]] : []),
    ].map(([dataIndex, title, width]) => ({
      dataIndex, title, width,
      configurable: dataIndex !== 'history' && dataIndex !== 'bizDate',
      headerQuery: dataIndex !== 'history',
    }))
  );
  const weekDay = (date: string) => '周' + '日一二三四五六'[dayjs(date).day()];
  const canWrite = (row: CapacityDay) =>
    (byLabor.value ? workload(!row.id) : capacityWrite(!row.id) && row.workers == null) &&
    row.occupied != null &&
    displayDecimal(row.occupied) === '0' &&
    (!row.id || row.version != null);
  // 手填的更改仍是整份日历草稿。批量填入、按工时维护只能作用于筛选后仍勾选的日期。
  function syncDays(rows: CapacityDay[]) {
    matched.value = new Set(rows.map((row) => row.bizDate));
    selected.value = selected.value.filter((key) => matched.value.has(key));
  }
  function selectedDays() {
    const keys = new Set(selected.value);
    return days.value.filter((row) => keys.has(row.bizDate) && matched.value.has(row.bizDate) && canWrite(row));
  }
  const selection = computed(() => ({
    selectedRowKeys: selected.value,
    getCheckboxProps: (row: CapacityDay) => ({ disabled: busy.value || !canWrite(row) }),
    onChange: (keys: string[]) => {
      if (busy.value || !editable.value) return;
      const allowed = new Set(days.value.filter(canWrite).map((row) => row.bizDate));
      selected.value = keys.filter((key) => matched.value.has(key) && allowed.has(key));
    },
  }));
  function displayValue(row: CapacityDay, key: string) {
    if (key === 'bizDate') return row.bizDate + ' · ' + weekDay(row.bizDate);
    if (key === 'working') return row.working ? '工作' : '休息';
    if (key === 'capacity') return current(row);
    if (hourKeys.value.has(key)) return hourValue(row.laborHours, key, hourParts());
    if (key === 'available' && row.bizDate in edits.value) return '待保存';
    return Reflect.get(row, key);
  }
  function setDay(row: CapacityDay, value: string | null) {
    if (!canWrite(row) || busy.value) return;
    if (displayDecimal(value) === displayDecimal(row.capacity)) delete edits.value[row.bizDate];
    else edits.value[row.bizDate] = value;
  }
  function apply() {
    if (busy.value || byLabor.value || !amountValid(fill.value, true)) return;
    selectedDays().forEach((row) => setDay(row, fill.value!));
  }
  let epoch = 0,
    session = captureSession();
  function clear() {
    ++epoch;
    problem.value = '';
    clearLabor();
    byLabor.value = false;
    historyVisible.value = false;
    history.value = [];
    edits.value = {};
    selected.value = [];
    days.value = [];
    matched.value = new Set();
    fill.value = undefined;
    failed.value = loading.value = false;
  }
  function changeDates(_v: unknown, values: string[]) {
    start.value = values?.[0] || undefined;
    end.value = values?.[1] || undefined;
  }
  watch([factoryId, lineId, start, end], clear, { flush: 'sync' });
  function showModal() {
    if (visible.value || !capacities()) return;
    clear();
    session = captureSession();
    factoryId.value = lineId.value = undefined;
    dates.value = [dayjs().startOf('month').format('YYYY-MM-DD'), dayjs().endOf('month').format('YYYY-MM-DD')];
    changeDates(null, dates.value);
    visible.value = true;
  }
  async function load() {
    if (busy.value || dirty.value || !visible.value || !capacities() || !range.value || !isCurrentSession(session)) return;
    if (dayjs(range.value.endDate).diff(range.value.startDate, 'day') > 92) {
      message.warning('请将期间控制在 93 天内');
      return;
    }
    clear();
    loading.value = true;
    const token = epoch;
    try {
      const { data } = await scheduleApi.capacities(range.value);
      if (token === epoch && isCurrentSession(session) && capacities()) days.value = data;
    } catch {
      if (token === epoch) failed.value = true;
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function close() {
    clear();
    saving.value = false;
    visible.value = false;
  }
  async function save() {
    if (busy.value || !visible.value || !dirty.value || !editable.value || !isCurrentSession(session) || !range.value) return;
    const token = epoch;
    const request = range.value;
    const active = () => token === epoch && visible.value && capacities() && isCurrentSession(session);
    const restore = panel.value?.captureScroll?.();
    const { factoryId, lineId } = request;
    let targets: Pick<CapacityDay, 'id' | 'version' | 'bizDate'>[];
    let result: number | undefined;
    saving.value = true;
    try {
      if (byLabor.value) {
        targets = selectedDays();
        if (!limit.value || !targets.length || targets.length !== selected.value.length) {
          message.warning('请勾选允许维护的日期，并检查人数、人均小时与单件分钟数');
          return;
        }
        result = (await scheduleApi.workloads({
          factoryId,
          lineId,
          days: targets.map(({ id, version, bizDate }) => ({ id, version, bizDate, ...(labor.value as Labor) })),
        })).data;
      } else {
        const { changes, issue } = capacityChanges(days.value, edits.value, capacityWrite);
        if (issue || !changes?.length) {
          message.warning(issue || '没有需要保存的产能');
          return;
        }
        targets = changes;
        result = (await scheduleApi.saveCapacity({ factoryId, lineId, days: changes })).data;
      }
      if (!active()) return false;
      const { data } = await scheduleApi.capacities(request);
      if (!active()) return false;
      const updated = new Map(data.map(day => [day.bizDate, day]));
      // 工时设置允许部分日期原值不变。已修改的日期必须取得新版本，新配置必须取得主键。
      const previous = new Map(days.value.map(day => [day.bizDate, day]));
      const valid = targets.every(({ id, version, bizDate }) => {
        const day = updated.get(bizDate);
        if (!day?.id || day.version == null || !Number.isSafeInteger(day.version) || day.version < 0) return false;
        if (!id) return true;
        const unchanged = byLabor.value && laborFields.every(key => displayDecimal(day[key]) === displayDecimal(labor.value[key]) &&
          displayDecimal(previous.get(bizDate)?.[key]) === displayDecimal(day[key]));
        return id === day.id && version != null && (day.version > version || (unchanged && day.version === version));
      });
      if (!valid || updated.size !== data.length) problem.value = readBackIssue;
      else {
        days.value = data;
        edits.value = {};
        selected.value = selected.value.filter(day => updated.has(day) && canWrite(updated.get(day)!));
        await nextTick();
        if (!active()) return false;
        laborBaseline.value = laborDraft.value;
        message.success((byLabor.value ? '已按工时设置 ' : '已保存 ') + result + ' 天产能');
      }
    } catch (error) {
      if (!active() || (result == null && !uncertain(error))) return false;
      problem.value = result != null ? readBackIssue : unknownIssue;
    } finally {
      if (token === epoch) saving.value = false;
    }
    if (problem.value) {
      clearLabor();
      days.value = [];
      edits.value = {};
    }
    await nextTick();
    if (!active()) return false;
    panel.value?.resetChanges?.();
    emit('saved');
    await restore?.();
    return !problem.value;
  }
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, capacities, hours, hourParts],
    () => {
      if (visible.value) close();
    }
  );
  onBeforeUnmount(() => ++epoch);
  defineExpose({ visible, showModal });
</script>
<style scoped>
  .calendar-query {
    display: flex;
    align-items: flex-end;
    flex-wrap: wrap;
    gap: 12px;
  }
  .calendar-query :deep(.ant-form-item) {
    margin: 0;
    flex: 1 1 180px;
    min-width: 0;
  }
  .calendar-query :deep(.ant-form-item:nth-child(3)) {
    flex-basis: 280px;
  }
  .calendar-query :deep(.ant-picker) {
    width: 100%;
  }
  .calendar-query :deep(.ant-form-item:last-child) {
    flex: 0 0 auto;
  }
  .table-operate-block :deep(.ant-input-number) {
    width: 154px;
  }
  .hint {
    color: var(--di-text-secondary);
    margin-bottom: 12px;
  }
  .labor {
    margin-bottom: 12px;
  }
  .labor :deep(.ant-input-number) {
    width: 110px;
  }
  .pending {
    color: var(--di-link);
  }
</style>
