<template>
  <RecordPanel :open="visible" title="宏观计划" :dirty="false" @close="close">
    <template v-if="visible && macro()">
      <a-form class="query-form" :model="{ factoryId, lineId, dates, period }" :disabled="loading" @finish="query">
        <a-row class="query-form-row">
          <a-form-item class="query-form-item" label="加工厂" required>
            <CommonSelect
              v-model:value="factoryId"
              type="schedule"
              :params="{ scheduleField: 'factoryId' }"
              :historical-label="factoryName"
              remote-search
              width="190px"
              placeholder="选择加工厂"
              :disabled="loading"
              @change="changeFactory"
            />
          </a-form-item>
          <a-form-item class="query-form-item" label="生产线" required>
            <CommonSelect
              :key="factoryId"
              v-model:value="lineId"
              type="schedule"
              :params="{ scheduleField: 'lineId', scheduleFactoryId: factoryId }"
              :historical-label="lineName"
              :disabled="loading || !factoryId"
              remote-search
              width="160px"
              :placeholder="factoryId ? '选择生产线' : '请先选择加工厂'"
              @change="lineName = undefined"
            />
          </a-form-item>
          <a-form-item class="query-form-item" label="排产日期" required>
            <a-range-picker v-model:value="dates" value-format="YYYY-MM-DD" @change="changeDates" />
          </a-form-item>
          <a-form-item class="query-form-item" label="统计周期">
            <a-radio-group v-model:value="period" button-style="solid">
              <a-radio-button value="DAY">日</a-radio-button>
              <a-radio-button value="WEEK">周</a-radio-button>
              <a-radio-button value="MONTH">月</a-radio-button>
            </a-radio-group>
          </a-form-item>
          <a-form-item class="query-form-item">
            <a-space wrap>
              <a-button type="primary" html-type="submit" :loading="loading" :disabled="!ready"><SearchOutlined />查询</a-button>
              <a-button @click="reset"><ReloadOutlined />重置</a-button>
            </a-space>
          </a-form-item>
        </a-row>
      </a-form>
      <a-alert v-if="failed" type="error" show-icon message="宏观计划读取失败，请重新查询" />
      <template v-else-if="rows.length">
        <div class="table-btn-block">
          <div class="table-operate-block">
            <a-button v-if="selected" @click="show()">返回汇总</a-button>
            <strong>{{ selected ? rangeTitle(selected) + ' · 可见排产明细' : '全线产能与负载' }}</strong>
            <span>{{ !selected && hours() ? '数量按件，工时按人时' : '单位为件' }}</span>
          </div>
        </div>
        <p class="hint" v-if="!selected">
          点期间查看排产明细。全线占用含其他部门，草稿与已下达只计有权查看的排产及生产订单。工作日缺产能时，期间产能、余量和负载率显示为「—」。
          <span v-if="hours()">人时只合计工作日。缺少工时不作部分累计，任一天无可见拆分时只显示合计。</span>
        </p>
        <RecordTable
          @column-visibility="rowAnchors.changed"
          :key="selected?.startDate ?? 'summary'"
          :table-id="selected ? TABLE_ID_CONST.EMBEDDED.SUPPLY_SCHEDULE_PLANS : TABLE_ID_CONST.EMBEDDED.SUPPLY_SCHEDULE_MACRO"
          :columns="selected ? [...detailColumns, ...planReferences] : summaryColumns"
          :data-source="selected ? selected.plans : rows"
          :row-key="selected ? 'id' : 'startDate'"
          :local-page="page"
          :local-value="cell"
          :pagination="false"
          size="small"
          bordered
          :scroll="{ x: 'max-content', y: 'max(230px, 46dvh)' }"
          @query-change="page.current = 1"
          @local-total="total = $event"
        >
          <template #bodyCell="{ column, record }">
            <a
              v-if="column.dataIndex === 'range' && record.plans.length"
              role="button"
              tabindex="0"
              @click="show(record)"
              @keydown.enter="show(record)"
            >
              {{ rangeTitle(record) }}
            </a>
            <a-tag v-else-if="column.dataIndex === 'missingDays' && record.missingDays" color="orange">{{ record.missingDays }} 天</a-tag>
            <template v-else-if="column.dataIndex === 'loadRate' && record.loadRate != null">{{ displayDecimal(record.loadRate) }}%</template>
            <template v-else>{{ cell(record, column.dataIndex) }}</template>
          </template>
        </RecordTable>
        <div class="query-table-page">
          <a-pagination
            v-model:current="page.current"
            v-model:page-size="page.pageSize"
            :total="total"
            :page-size-options="PAGE_SIZE_OPTIONS"
            :show-total="showTableTotal"
            show-size-changer
            show-quick-jumper
            show-less-items
          />
        </div>
      </template>
      <a-spin v-else-if="loading" />
      <a-empty v-else description="选择加工厂和生产线，可按日、周或月查询最多 366 天的计划。" />
    </template>
    <template #footer="{ close: leave }"
      ><a-space><a-button @click="leave">关闭</a-button></a-space></template
    >
  </RecordPanel>
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { productionOrderId, useSupplyColumns } from '/@/components/business/supply/references';
  import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import dayjs from 'dayjs';
  import { useUserStore } from '/@/store/modules/system/user';
  import { scheduleApi } from '/@/api/business/supply/schedule/schedule-api';
  import type { MacroQuery, MacroPeriod, SchedulePlan } from '/@/api/business/supply/schedule/schedule-model';
  import type { SupplyRow } from '/@/api/business/supply/supply-api';
  import type { Id } from '/@/types/id';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { hourColumns, hourValue, scheduleAccess } from '/@/views/business/supply/schedule/access';

  const user = useUserStore();
  const { macro, hours, hourParts } = scheduleAccess(user);
  const visible = ref(false);
  const loading = ref(false);
  const failed = ref(false);
  const factoryId = ref<Id>();
  const lineId = ref<Id>();
  const factoryName = ref<string>();
  const lineName = ref<string>();
  const dates = ref<[string, string] | null>();
  const period = ref<MacroQuery['period']>('WEEK');
  const ready = computed(() => !!(factoryId.value && lineId.value && dates.value?.[0] && dates.value[1]));
  const rows = shallowRef<MacroPeriod[]>([]);
  const selected = shallowRef<MacroPeriod>();
  const showPlans = () => visible.value && !!selected.value && macro() && !failed.value && !loading.value;
  const rowAnchors = useReferenceAnchors();
  const planReferences = useSupplyColumns<SchedulePlan>(() => selected.value?.plans ?? [], [
    { source: 'supplySchedule', label: '排产单', slot: 'plan', enabled: () => showPlans() && rowAnchors.visible('number'), id: row => row.id },
    { source: 'productionOrder', label: '生产订单', slot: 'productionId', enabled: () => showPlans() && rowAnchors.visible('productionIdLabel'),
      id: row => row.productionIdLabel ? productionOrderId(row) : undefined },
  ]);
  const page = reactive({ current: 1, pageSize: PAGE_SIZE });
  const total = ref(0);
  const quantity = (title: string, dataIndex: string) => ({ title, dataIndex, width: 116, headerCompare: compareNumber, align: 'right' });
  const summaryColumns = computed(() => [
    { title: '期间', dataIndex: 'range', width: 224, configurable: false },
    quantity('全线占用', 'occupied'),
    quantity('工作日产能', 'capacity'),
    quantity('负载率', 'loadRate'),
    quantity('可排余量', 'available'),
    quantity('可见草稿', 'draftQty'),
    quantity('可见已下达', 'approvedQty'),
    quantity('工作日数', 'workingDays'),
    quantity('缺产能天数', 'missingDays'),
    ...hourColumns(hours(), hourParts()).map((column) =>
      column.dataIndex === 'hourStatus' ? column : quantity(column.title, column.dataIndex)
    ),
  ]);
  const detailColumns = [
    { title: '排产单号', dataIndex: 'number', width: 198 },
    { title: '排产日期', dataIndex: 'bizDate', width: 130 },
    { title: '状态', dataIndex: 'status', width: 96 },
    quantity('排产数量', 'quantity'),
    { title: '生产订单及配码行', dataIndex: 'productionIdLabel', width: 340 },
  ];
  const rangeTitle = (row: MacroPeriod) => (row.startDate === row.endDate ? row.startDate : row.startDate + ' 至 ' + row.endDate);
  function cell(row: MacroPeriod | SchedulePlan, key: string) {
    if (key === 'range' && 'startDate' in row) return rangeTitle(row);
    if (key === 'status' && 'status' in row) return row.status === 'APPROVED' ? '已下达' : '草稿';
    if ('startDate' in row && hours()) {
      const value = hourValue(row.laborHours, key, hourParts());
      if (value !== undefined) return value;
    }
    const value = Reflect.get(row, key);
    return ['number', 'bizDate', 'productionIdLabel'].includes(key) ? value : displayDecimal(value);
  }
  function show(row?: MacroPeriod) {
    selected.value = row;
    page.current = 1;
  }
  let revision = 0;
  function invalidate() {
    revision++;
    rows.value = [];
    show();
    loading.value = failed.value = false;
  }
  function changeFactory() {
    lineId.value = factoryName.value = lineName.value = undefined;
  }
  function changeDates(_: unknown, values?: (string | null)[] | null) {
    dates.value = values?.[0] && values[1] ? [values[0], values[1]] : null;
  }
  function reset() {
    invalidate();
    factoryId.value = undefined;
    changeFactory();
    dates.value = null;
    period.value = 'WEEK';
  }
  function showModal(row?: SupplyRow) {
    if (visible.value || !macro()) return;
    reset();
    const start = dayjs(typeof row?.bizDate === 'string' ? row.bizDate : undefined).startOf('month');
    dates.value = [start.format('YYYY-MM-DD'), start.endOf('month').format('YYYY-MM-DD')];
    if (typeof row?.factoryId === 'string' && typeof row.lineId === 'string') {
      factoryId.value = row.factoryId;
      lineId.value = row.lineId;
      if (typeof row.factoryIdLabel === 'string') factoryName.value = row.factoryIdLabel;
      if (typeof row.lineIdLabel === 'string') lineName.value = row.lineIdLabel;
    }
    visible.value = true;
    if (ready.value) void query();
  }
  function close() {
    visible.value = false;
    reset();
  }
  async function query() {
    if (!visible.value || loading.value || !macro() || !ready.value || !factoryId.value || !lineId.value || !dates.value) return;
    const [startDate, endDate] = dates.value;
    if (dayjs(endDate).diff(startDate, 'day') > 365) return message.warning('查询期间最多 366 天');
    invalidate();
    const token = revision;
    const session = captureSession();
    loading.value = true;
    try {
      const { data } = await scheduleApi.macroPlans({ factoryId: factoryId.value, lineId: lineId.value, startDate, endDate, period: period.value });
      if (token === revision && isCurrentSession(session) && macro()) rows.value = data;
    } catch (error) {
      if (token !== revision || !isCurrentSession(session)) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (token === revision) loading.value = false;
    }
  }
  watch([factoryId, lineId, dates, period], invalidate, { flush: 'sync' });
  watch(() => [user.loginStamp, user.permissionVersion, user.fieldPermissionMap, macro(), hours(), hourParts()], close);
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(page.pageSize))) Object.assign(page, { current: 1, pageSize: PAGE_SIZE });
    }
  );
  onBeforeUnmount(close);
  defineExpose({ visible, showModal });
</script>

<style scoped>
  .hint {
    color: var(--di-secondary);
    margin: 0 0 12px;
  }
</style>
