<template>
  <RecordPanel
    ref="panel"
    :open="true"
    :title="schedule ? '按班组日人力刷新产线工时' : '应用班组标准工时'"
    :dialog-width="schedule ? 1300 : 1150"
    :busy="busy"
    :dirty="false"
    @close="emit('close')"
  >
    <a-result v-if="!authorized" status="403" title="权限已变化，请关闭后重新进入" />
    <template v-else>
      <a-form class="plan-range" layout="vertical" :model="{ teamId, dates, factoryId, lineId }" :disabled="busy" @finish="load()">
        <a-form-item label="生产班组" required>
          <CommonSelect v-model:value="teamId" type="personnelTeam" :historical-labels="labels" placeholder="选择班组" :disabled="busy" />
        </a-form-item>
        <a-form-item
          class="dates"
          label="工作日期（最多 31 天）"
          required
          :validate-status="invalidSpan ? 'error' : undefined"
          :help="invalidSpan ? '请选择连续的 1 至 31 天' : undefined"
        >
          <a-range-picker v-model:value="dates" value-format="YYYY-MM-DD" />
        </a-form-item>
        <template v-if="schedule">
          <a-form-item label="加工厂" required>
            <CommonSelect
              v-model:value="factoryId"
              type="schedule"
              :params="{ scheduleField: 'factoryId' }"
              placeholder="选择加工厂"
              remote-search
              :disabled="busy"
              @change="lineId = undefined"
            />
          </a-form-item>
          <a-form-item label="生产线" required>
            <CommonSelect
              v-model:value="lineId"
              type="schedule"
              :params="{ scheduleField: 'lineId', scheduleFactoryId: factoryId }"
              :placeholder="factoryId ? '选择生产线' : '请先选择加工厂'"
              remote-search
              :disabled="busy || !factoryId"
            />
          </a-form-item>
          <a-form-item label="单件标准分钟" class="minutes" required>
            <DecimalNumber v-model:value="minutes" :min="0.0001" :max="999999.9999" :precision="4" placeholder="请输入" :disabled="busy" />
          </a-form-item>
        </template>
        <a-form-item class="preview-action">
          <a-button type="primary" html-type="submit" :loading="loading" :disabled="busy || !range"><SearchOutlined />预览</a-button>
        </a-form-item>
      </a-form>
      <a-alert v-if="failure" type="warning" show-icon :message="failure" />
      <a-spin :spinning="loading" tip="正在核对已登记的人力…">
        <div v-if="loaded && rows.length" class="preview">
          <div class="summary">
            <span v-if="!schedule"
              >班组标准 <strong>{{ displayDecimal(rows[0].source.teamHours) }}</strong> 小时／人</span
            >
            <span>已有日人力 {{ rows.length }} 天</span>
            <span>当前可选 {{ available }} 天</span>
            <span
              >已选 <strong>{{ chosen.length }}</strong> 天</span
            >
            <a-button v-if="table?.hasQuery" type="link" size="small" :disabled="busy" @click="table?.reset()">清除表头筛选</a-button>
          </div>
          <p class="hint">
            {{
              schedule
                ? '按已保存的人数和工时换算整件。保留独立设置和已排产日期，休息日仍不可排产。'
                : '仅更新勾选日期的每人工时。手工固定、人数组成、加时和目标产量保持不变。'
            }}
          </p>
          <RecordTable
            @column-visibility="rowAnchors.changed"
            ref="table"
            :table-id="schedule ? TABLE_ID_CONST.BUSINESS.PERSONNEL_CAPACITY_SCHEDULE : TABLE_ID_CONST.BUSINESS.PERSONNEL_CAPACITY_STANDARDS"
            :columns="[...columns, ...dailyFields]"
            :data-source="rows"
            :row-selection="selection"
            :local-value="localValue"
            :pagination="false"
            :scroll="{ x: 'max-content', y: 'max(220px, 47dvh)' }"
            row-key="workDate"
            bordered
            size="small"
            @local-rows="filterRows"
          >
            <template #bodyCell="{ column, record, text }">
              <template v-if="column.dataIndex === 'workDate'">{{ dayLabel(record.workDate) }}</template>
              <a-tag v-else-if="column.dataIndex === 'status'" :color="record.blocked ? undefined : 'blue'">{{ text }}</a-tag>
              <template v-else>{{ text ?? '—' }}</template>
            </template>
          </RecordTable>
        </div>
        <a-empty
          v-else-if="!failure"
          :description="loaded ? '所选期间没有可见的日人力，请先新建或调整日期。' : '选择班组和期间后预览，只会变更勾选的日期。'"
        />
      </a-spin>
    </template>
    <template #footer="{ close }">
      <a-space wrap>
        <a-button :disabled="busy" @click="close">关闭</a-button>
        <a-button v-if="authorized" type="primary" :loading="saving" :disabled="busy || !!failure || !chosen.length" @click="save">
          {{ schedule ? '刷新产线工时' : '应用标准工时' }}{{ chosen.length ? '（' + chosen.length + ' 天）' : '' }}
        </a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { useSourceColumns } from '/@/components/business/workforce/references';
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { SearchOutlined } from '@ant-design/icons-vue';
  import dayjs from 'dayjs';
  import { capacityApi } from '/@/api/business/personnel/capacity/capacity-api';
  import type { CapacitySource } from '/@/api/business/personnel/personnel-model';
  import { scheduleApi, type ScheduleTeamDay } from '/@/api/business/supply/schedule/schedule-api';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { capacityDays, MAX_CAPACITY_DAYS } from '/@/constants/business/personnel/personnel-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { scheduleAccess } from '/@/views/business/supply/schedule/access';
  import { planAccess, chosenDays, scheduleRow, sourceKey, standardRow, targetKey, type PlanContext, type PlanRow } from './plan';

  const props = defineProps<{ initial: PlanContext }>();
  const emit = defineEmits<{ close: []; reloadList: [] }>();
  const schedule = props.initial.mode === 'schedule';
  const session = captureSession();
  const user = useUserStore();
  const { workload } = scheduleAccess(user);
  const authorized = computed(() => planAccess(user, props.initial.mode));
  const teamId = ref<Id | undefined>(props.initial.teamId);
  const labels = props.initial.teamId && props.initial.teamName ? { [props.initial.teamId]: props.initial.teamName } : undefined;
  const factoryId = ref<Id>();
  const lineId = ref<Id>();
  const minutes = ref<string | null>();
  const month = dayjs(props.initial.workDate);
  const dates = ref<[string, string] | null>([month.startOf('month').format('YYYY-MM-DD'), month.endOf('month').format('YYYY-MM-DD')]);
  const invalidSpan = computed(() => {
    if (!dates.value?.[0] || !dates.value[1]) return false;
    const span = capacityDays(...dates.value);
    return !(span > 0 && span <= MAX_CAPACITY_DAYS);
  });
  const range = computed(() => {
    if (!teamId.value || !dates.value?.[0] || !dates.value[1] || invalidSpan.value || (schedule && (!factoryId.value || !lineId.value))) return;
    return { teamId: teamId.value, startDate: dates.value[0], endDate: dates.value[1] };
  });
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const table = ref<{ hasQuery: boolean; reset(): void }>();
  const loading = ref(false);
  const saving = ref(false);
  const busy = computed(() => loading.value || saving.value);
  const loaded = ref(false);
  const failure = ref('');
  const standards = shallowRef<CapacitySource[]>([]);
  const lineDays = shallowRef<ScheduleTeamDay[]>([]);
  const rows = computed(() => {
    if (!authorized.value) return [];
    return schedule ? lineDays.value.map((day) => scheduleRow(day, minutes.value, workload)) : standards.value.map(standardRow);
  });
  const matched = shallowRef(new Set<string>());
  const selected = ref<string[]>([]);
  const available = computed(() => rows.value.filter((row) => !row.blocked && matched.value.has(row.workDate)).length);
  const chosen = computed(() => chosenDays(rows.value, selected.value, matched.value));
  const dayLabel = (day: string) => day + ' · 周' + '日一二三四五六'[dayjs(day).day()];
  const localValue = (row: PlanRow, key: string) => (key === 'workDate' ? dayLabel(row.workDate) : Reflect.get(row, key));
  const column = (key: keyof PlanRow, title: string, width: number, numeric = false) => ({
    dataIndex: key,
    title,
    width,
    align: numeric ? ('right' as const) : ('left' as const),
  });
  const columns = [
    column('workDate', '工作日期', 162),
    column('status', '处理结果', 150),
    ...(schedule ? [column('calendar', '日历', 72)] : [column('origin', '工时来源', 96)]),
    column('workers', '总人数', 88, true),
    column('hours', '正班／人', 98, true),
    column('extraHours', '加时／人', 98, true),
    column('personHours', '现有人时', 106, true),
    ...(schedule
      ? [
          column('regularPersonHours', '正班人时', 106, true),
          column('extraPersonHours', '加班人时', 106, true),
          column('currentMinutes', '原单件分钟', 118, true),
          column('currentLimit', '原产能（件）', 126, true),
          column('nextLimit', '试算产能（件）', 138, true),
        ]
      : [column('nextHours', '应用后正班／人', 148, true), column('nextTotal', '应用后人时', 128, true)]),
  ];
  const selection = computed(() => ({
    selectedRowKeys: chosen.value.map((row) => row.workDate),
    getCheckboxProps: (row: PlanRow) => ({ disabled: busy.value || row.blocked || !!failure.value }),
    onChange(keys: string[]) {
      if (!busy.value && !failure.value) selected.value = chosenDays(rows.value, keys, matched.value).map((row) => row.workDate);
    },
  }));
  function filterRows(filtered: PlanRow[]) {
    matched.value = new Set(filtered.map((row) => row.workDate));
    selected.value = selected.value.filter((day) => matched.value.has(day));
  }
  let epoch = 0;
  function reset() {
    epoch++;
    loading.value = false;
    loaded.value = false;
    failure.value = '';
    standards.value = [];
    lineDays.value = [];
    selected.value = [];
    matched.value = new Set();
  }
  watch([teamId, factoryId, lineId, dates, authorized], reset, { flush: 'sync' });
  watch(
    minutes,
    () => {
      selected.value = [];
    },
    { flush: 'sync' }
  );
  const current = (token: number) => token === epoch && authorized.value && isCurrentSession(session);
  async function load(applied = false) {
    const params = range.value;
    if (!params || busy.value || !authorized.value || !isCurrentSession(session)) return;
    // 同一范围应用后，保留表格内部的筛选和排序。日期已处理，不能沿用原来的提交集合。
    const retain = applied && loaded.value && !!rows.value.length;
    const restore = retain ? panel.value?.captureScroll?.() : undefined;
    if (retain) {
      epoch++;
      selected.value = [];
    } else reset();
    const token = epoch;
    loading.value = true;
    try {
      if (schedule) {
        if (!factoryId.value || !lineId.value) return;
        const { data } = await scheduleApi.previewTeam({ ...params, factoryId: factoryId.value, lineId: lineId.value });
        if (!current(token)) return;
        lineDays.value = data;
      } else {
        const { data } = await capacityApi.previewStandards(params);
        if (!current(token)) return;
        standards.value = data;
      }
      // 保留时由 @local-rows 按原查询同步命中日期。筛选前后均为空时不会再触发事件。
      if (!retain) matched.value = new Set(rows.value.map((row) => row.workDate));
      loaded.value = true;
    } catch (error) {
      if (!current(token)) return;
      reset();
      failure.value = applied ? '已保存，未能读取最新结果。请重新预览核对。' : '预览失败，请核对班组、日期和权限后重新预览。';
      errorReporter.captureError(error);
    } finally {
      if (token === epoch) loading.value = false;
    }
    if (current(token) && rows.value.length) await restore?.();
  }
  async function save() {
    const picked = chosen.value;
    if (busy.value || failure.value || !picked.length || !range.value || !current(epoch)) return;
    const batch = { teamId: range.value.teamId, teamVersion: picked[0].source.teamVersion };
    if (picked.some((row) => row.source.teamVersion !== batch.teamVersion)) return message.warning('班组版本已变化，请重新预览');
    const token = epoch;
    saving.value = true;
    try {
      let changed: number;
      if (schedule) {
        if (!factoryId.value || !lineId.value || !minutes.value) return;
        const result = await scheduleApi.refreshTeam({
          ...batch,
          factoryId: factoryId.value,
          lineId: lineId.value,
          minutesPerPiece: minutes.value,
          days: picked.map(targetKey),
        });
        changed = result.data;
      } else {
        const result = await capacityApi.applyStandards({ ...batch, days: picked.map(sourceKey) });
        changed = result.data;
      }
      if (!current(token)) return;
      message.success('已更新 ' + changed + ' 天，正在重新核对');
      if (!schedule) emit('reloadList');
    } catch (error) {
      if (!current(token)) return;
      const { code } = readSaveFailure(error);
      failure.value = !code || code === 30004 ? '请求结果未知，请重新预览并核对后再操作。' : '未能应用，请重新预览后再选择日期。';
      selected.value = [];
      errorReporter.captureError(error);
      return;
    } finally {
      saving.value = false;
    }
    if (current(token)) await load(true);
  }
  onMounted(() => {
    if (!schedule && range.value) void load();
  });
  onBeforeUnmount(() => {
    epoch++;
  });

  // 产线目标是日历配置行，并非排产单。来源主键始终取实际登记的班组日人力。
  const rowAnchors = useReferenceAnchors();
  const dailyFields = useSourceColumns<PlanRow>(() => rows.value, () =>
    authorized.value && loaded.value && !failure.value && rowAnchors.visible('workDate'), [
    {
      source: 'personnelCapacity', slot: 'capacity', label: '日人力', id: (row) => row.source.id,
      // 同一批日期重新回读也要刷新引用。仅修改单件分钟时不重新查询。
      refreshKey: () => schedule ? lineDays.value : standards.value,
    },
  ], 'detail');
</script>

<style scoped lang="less">
  .plan-range,
  .summary {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
  }
  .plan-range {
    align-items: flex-start;
    :deep(.ant-form-item) {
      flex: 1 1 160px;
      margin-bottom: 12px;
      min-width: 0;
    }
    :deep(.dates) {
      flex: 1.35 1 268px;
    }
    :deep(.minutes) {
      flex: 0 1 136px;
    }
    :deep(.preview-action) {
      flex: 0 0 auto;
      padding-top: 30px;
    }
    :deep(.ant-picker),
    :deep(.ant-input-number),
    :deep(.ant-select) {
      width: 100%;
    }
  }
  .summary {
    align-items: center;
    margin-top: 6px;
  }
  .summary strong {
    color: var(--ant-color-primary);
  }
  .hint {
    margin: 6px 0 10px;
    color: var(--ant-color-text-secondary);
  }
</style>
