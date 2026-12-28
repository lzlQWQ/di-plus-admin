<template>
  <RecordPanel
    title="产能维护"
    :open="visible"
    :draft="{ capacity: edits }"
    :change-labels="{ capacity: '日产能' }"
    :dirty="dirty"
    :save-changes="editable ? save : undefined"
    :busy="busy"
    @close="close"
  >
    <template v-if="visible && capacities()">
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
            <template v-if="editable">
              <DecimalNumber v-model:value="fill" :disabled="busy" :min="0" placeholder="批量设置，0 停产" aria-label="批量日产能" />
              <a-button :disabled="busy || !selected.length || !amountValid(fill, true)" @click="apply">填入所选（{{ selected.length }}）</a-button>
              <a-button :disabled="busy || !dirty" @click="edits = {}">撤回更改</a-button>
            </template>
          </div>
        </div>
        <p class="hint">已有排产的日期不可修改。休息日不参与试排。{{ editable ? '修改后请保存，再切换产线或期间。' : '' }}</p>
        <RecordTable
          :columns="columns"
          :data-source="days"
          :row-selection="editable ? selection : undefined"
          :pagination="false"
          size="small"
          bordered
          row-key="bizDate"
          :scroll="{ x: 'max-content', y: 'max(230px, 50dvh)' }"
          :local-value="displayValue"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.dataIndex === 'bizDate'">{{ record.bizDate }} · {{ weekDay(record.bizDate) }}</template>
            <a-tag v-else-if="column.dataIndex === 'working'" :color="record.working ? 'blue' : undefined">{{
              record.working ? '工作' : '休息'
            }}</a-tag>
            <template v-else-if="column.dataIndex === 'capacity'">
              <DecimalNumber
                v-if="canWrite(record)"
                :value="current(record)"
                :aria-label="record.bizDate + ' 产能'"
                placeholder="未配置"
                :disabled="busy"
                :min="0"
                @update:value="setDay(record, $event)"
              />
              <template v-else>{{ displayDecimal(record.capacity) }}</template>
            </template>
            <template v-else-if="column.dataIndex === 'occupied'">{{ displayDecimal(record.occupied) }}</template>
            <template v-else-if="column.dataIndex === 'available'">
              <span v-if="record.bizDate in edits" class="pending">待保存</span>
              <template v-else>{{ record.available == null ? '未配置' : displayDecimal(record.available) }}</template>
            </template>
          </template>
        </RecordTable>
      </div>
      <a-empty v-else-if="!loading" description="选择加工厂和生产线，查询最多 93 天的产能。" />
    </template>
    <template #footer="{ close: leave }">
      <a-space wrap>
        <a-button :disabled="busy" @click="leave">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" type="primary" :loading="saving" :disabled="busy || !dirty" @click="save"
          >保存{{ dirty ? '（' + Object.keys(edits).length + ' 天）' : '' }}</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { ref, computed, onBeforeUnmount, watch } from 'vue';
  import { SearchOutlined } from '@ant-design/icons-vue';
  import { message } from 'ant-design-vue';
  import dayjs from 'dayjs';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { scheduleApi } from '/@/api/business/supply/schedule/schedule-api';
  import type { CapacityDay } from '/@/api/business/supply/schedule/schedule-model';
  import type { Id } from '/@/types/id';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { amountValid, capacityChanges, scheduleAccess, uncertain } from '../access';

  const emit = defineEmits<{ saved: [] }>();
  const user = useUserStore();
  const { capacities, capacityWrite } = scheduleAccess(user);
  const visible = ref(false),
    loading = ref(false),
    saving = ref(false),
    failed = ref(false);
  const busy = computed(() => loading.value || saving.value);
  const editable = computed(() => capacityWrite(true) || capacityWrite(false));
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
  const dirty = computed(() => Object.keys(edits.value).length > 0);
  const current = (row: CapacityDay) => (row.bizDate in edits.value ? edits.value[row.bizDate] : row.capacity);
  const workingDays = computed(() => days.value.filter((day) => day.working).length);
  const columns = [
    ['bizDate', '排产日期', 175],
    ['working', '日历', 100],
    ['capacity', '日产能', 160],
    ['occupied', '已排', 118],
    ['available', '可排', 118],
  ].map(([dataIndex, title, width]) => ({ dataIndex, title, width }));
  const weekDay = (date: string) => '周' + '日一二三四五六'[dayjs(date).day()];
  const canWrite = (row: CapacityDay) =>
    capacityWrite(!row.id) && row.occupied != null && displayDecimal(row.occupied) === '0' && (!row.id || row.version != null);
  const selection = computed(() => ({
    selectedRowKeys: selected.value,
    getCheckboxProps: (row: CapacityDay) => ({ disabled: busy.value || !canWrite(row) }),
    onChange: (keys: string[]) => {
      selected.value = keys.filter((key) => days.value.some((row) => row.bizDate === key && canWrite(row)));
    },
  }));
  function displayValue(row: CapacityDay, key: string) {
    if (key === 'working') return row.working ? '工作' : '休息';
    if (key === 'capacity') return current(row);
    if (key === 'available' && row.bizDate in edits.value) return '待保存';
    return Reflect.get(row, key);
  }
  function setDay(row: CapacityDay, value: string | null) {
    if (!canWrite(row) || busy.value) return;
    if (displayDecimal(value) === displayDecimal(row.capacity)) delete edits.value[row.bizDate];
    else edits.value[row.bizDate] = value;
  }
  function apply() {
    if (busy.value || !amountValid(fill.value, true)) return;
    days.value.filter((row) => selected.value.includes(row.bizDate)).forEach((row) => setDay(row, fill.value!));
  }
  let epoch = 0,
    session = captureSession();
  function clear() {
    ++epoch;
    edits.value = {};
    selected.value = [];
    days.value = [];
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
    saving.value = true;
    try {
      const { changes, issue } = capacityChanges(days.value, edits.value, capacityWrite);
      if (issue || !changes?.length) {
        message.warning(issue || '没有需要保存的产能');
        return;
      }
      const { factoryId, lineId } = range.value;
      const { data } = await scheduleApi.saveCapacity({ factoryId, lineId, days: changes });
      if (token !== epoch || !isCurrentSession(session)) return;
      message.success('已保存 ' + data + ' 天产能');
      close();
      emit('saved');
    } catch (error) {
      if (token === epoch && isCurrentSession(session) && uncertain(error)) {
        message.warning('请重新查询核对产能后再操作');
        close();
        emit('saved');
      }
    } finally {
      if (token === epoch) saving.value = false;
    }
  }
  watch(
    () => [user.permissionVersion, user.fieldPermissionMap],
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
  .pending {
    color: var(--di-link);
  }
</style>
