<template>
  <section v-if="allowed" :key="revision" class="stock-report">
    <a-form class="query-form" :model="draft" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="kind === 'warning' && view('warningStatus')" class="query-form-item">
          <a-radio-group v-model:value="status" aria-label="预警状态" button-style="solid" @change="search">
            <a-radio-button value="">仅预警</a-radio-button>
            <a-radio-button v-for="label in ['低于下限', '高于上限', '正常', '全部']" :key="label" :value="label">{{ label }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="kind === 'report' && view('eventTime')" class="query-form-item" label="过账日期">
          <a-range-picker v-model:value="dates" value-format="YYYY-MM-DD" :presets="presets" @open-change="updatePresets" @change="dateChange" />
        </a-form-item>
        <a-form-item v-if="kind === 'report' && view('eventTime') && view('closing')" class="query-form-item" label="回溯库存">
          <a-date-picker :value="dates && dates[0] === dates[1] ? dates[0] : undefined" value-format="YYYY-MM-DD" placeholder="按日查期末"
            @change="asOfDate" />
        </a-form-item>
        <a-form-item v-if="kind === 'report' && view('eventTime')" class="query-form-item" label="截止时刻">
          <a-time-picker
            :value="draft.endTime"
            :disabled="!dates"
            value-format="HH:mm:ss"
            format="HH:mm:ss"
            :placeholder="dates ? '默认日末' : '先选日期'"
            :show-now="false"
            @change="timeChange"
          />
        </a-form-item>
        <a-form-item v-if="view('warehouseName')" class="query-form-item" label="仓库">
          <CommonSelect v-model:value="draft.warehouseId" :type="meta.warehouse" placeholder="全部仓库" width="176px" @change="search" />
        </a-form-item>
        <a-form-item v-if="kind !== 'finished' && view('category')" class="query-form-item" label="类别">
          <a-select v-model:value="draft.category" allow-clear placeholder="全部类别" :options="categories" style="width: 120px" @change="search" />
        </a-form-item>
        <a-form-item v-if="keywords.label" class="query-form-item">
          <a-input
            v-model:value.trim="draft.keyword"
            :placeholder="keywords.placeholder"
            :title="keywords.label"
            :aria-label="keywords.label"
            allow-clear
            :maxlength="255"
            style="width: 260px"
          />
        </a-form-item>
        <a-form-item v-if="kind !== 'warning' && view(kind === 'report' ? 'closing' : 'balance')" class="query-form-item">
          <a-checkbox v-model:checked="draft.hideZero" @change="search">{{ kind === 'report' ? '隐藏期末为零' : '隐藏实存为零' }}</a-checkbox>
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button html-type="submit" type="primary" :loading="master?.loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <a-button v-if="variants.length" type="link" :aria-expanded="expanded" @click="expanded = !expanded">
              {{ expanded ? '收起筛选' : '更多筛选' }}{{ activeCount ? '（' + activeCount + '）' : '' }} <UpOutlined v-if="expanded" /><DownOutlined
                v-else
              />
            </a-button>
          </a-space>
        </a-form-item>
      </a-row>
      <a-row v-if="expanded && variants.length" class="query-form-row">
        <a-form-item v-for="key in variants" :key="key" :label="titles[key]" class="query-form-item">
          <a-input v-model:value.trim="draft[key]" :aria-label="titles[key]" :placeholder="'输入' + titles[key]" allow-clear :maxlength="255" />
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <ReportTable
        ref="master"
        :kind="kind"
        level="main"
        :category="applied.category"
        :filters="applied"
        :note="note"
        :expanded="!!current"
        @open="open"
        @clear="close"
      >
        <template #actions>
          <a-button v-if="kind === 'warning' && user.hasPermission('stock:safety:query')" @click="safety"> <SettingOutlined />安全库存设置 </a-button>
        </template>
      </ReportTable>
    </a-card>
    <RecordPanel :open="!!current" :dirty="false" :initial-dock-width="740" :title="panelTitle" :navigation="master?.navigation" @close="close">
      <template v-if="current">
        <dl v-if="facts.length" class="stock-facts">
          <div>
            <dt class="scope">{{ tab === 'events' ? '本批次' : '本组合计' }}</dt>
          </div>
          <div v-for="fact in facts" :key="fact.field">
            <dt>{{ titles[fact.field] }}</dt>
            <dd>{{ fact.value }}</dd>
          </div>
          <div v-for="field in archiveFacts" :key="field.dataIndex">
            <dt>{{ field.title }}</dt>
            <dd>{{ field.value }}</dd>
          </div>
        </dl>
        <template v-if="activeRow">
          <ReferenceValues v-if="activeRow.warehouseName" source="basicWarehouse" label="仓库" :id="activeRow.warehouseId"
            :enabled="sourceView('warehouseName', activeRow.category)" />
          <ReferenceValues v-if="tab === 'events' && activeRow.binName" source="basicLocation" label="货位" :id="activeRow.binId"
            :enabled="sourceView('binName', activeRow.category)" />
          <ReferenceValues v-if="kind === 'finished' && activeRow.mpsNo" source="mpsOrder" label="制单" :id="activeRow.mpsId"
            :enabled="sourceView('mpsNo', activeRow.category)" />
          <ReferenceValues v-if="kind === 'warning' && tab === 'lots'" source="stockSafety" label="安全库存" :id="activeRow.safetyId"
            :enabled="canReadSafety" />
        </template>
        <a-tabs v-if="kind !== 'finished'" :active-key="tab" class="lot-tabs" @change="changeTab">
          <a-tab-pane key="lots" tab="批次明细" />
          <a-tab-pane v-if="canTrace" key="events" tab="批次流水" :disabled="tab !== 'events' && !lots?.canOpenSingle" />
        </a-tabs>
        <ReportTable
          v-if="kind !== 'finished'"
          ref="lots"
          :hidden="tab !== 'lots'"
          :kind="kind"
          level="lots"
          :parent-id="current.id"
          :category="current.category"
          :filters="applied"
          :note="period"
          @open="openLot"
          @clear="clearLot"
        />
        <ReportTable
          v-if="tab === 'events' && lot && canTrace"
          :kind="kind"
          level="events"
          :parent-id="lot.id"
          :category="current.category"
          :filters="applied"
          :note="traceNote"
        />
      </template>
      <template #footer="{ close: dismiss }">
        <a-button @click="dismiss">关闭</a-button>
        <a-button v-if="kind !== 'finished' && tab === 'events'" @click="tab = 'lots'">返回批次明细</a-button>
      </template>
    </RecordPanel>
  </section>
  <a-alert v-else-if="permitted" type="warning" show-icon :message="blockedReason" />
</template>

<script setup lang="ts">
  import { computed, ref, shallowRef, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import dayjs from 'dayjs';
  import { SearchOutlined, ReloadOutlined, DownOutlined, UpOutlined, SettingOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import ReportTable from './components/report-table.vue';
  import type { ReportFilters, ReportKind, StockRow } from '/@/api/business/stock/stock-report-api';
  import { reportConfig, reportFields, filterConditions, keywordFields, keywordPrompt, variantFields, skuFields, titles, type ReportField } from './report-fields';
  import { useReportAccess, safetyLinks } from './report-permissions';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { displayDecimal } from '/@/lib/decimal';

  const props = defineProps<{ kind: ReportKind }>();
  const kind = props.kind;
  const meta = reportConfig[kind];
  const user = useUserStore();
  const router = useRouter();
  const { allowed, permitted, blockedReason, view, categories: sourceCategories, sourceView } = useReportAccess(kind);
  const revision = ref(0);
  const master = ref<InstanceType<typeof ReportTable>>();
  const lots = ref<InstanceType<typeof ReportTable>>();
  const current = ref<StockRow>();
  const lot = ref<StockRow>();
  const tab = ref<'lots' | 'events'>('lots');
  const canTrace = computed(() => reportFields(kind, 'events').some((field) => sourceView(field, current.value?.category)));
  const draft = ref<ReportFilters>({});
  const applied = ref<ReportFilters>({});
  const status = ref<ReportFilters['warningStatus'] | ''>('');
  const dates = ref<[string, string] | null>(null);
  const presets = shallowRef<{ label: string; value: [dayjs.Dayjs, dayjs.Dayjs] }[]>([]);
  function updatePresets(open: boolean) {
    if (!open) return;
    const today = dayjs(),
      lastMonth = today.subtract(1, 'month');
    presets.value = [
      { label: '今天', value: [today, today] },
      { label: '近 7 天', value: [today.subtract(6, 'day'), today] },
      { label: '本月', value: [today.startOf('month'), today] },
      { label: '上月', value: [lastMonth.startOf('month'), lastMonth.endOf('month')] },
    ];
  }
  const categories = computed(() => sourceCategories.value.map((value) => ({ value, label: value })));
  const expanded = ref(false);
  const variants = computed(() => variantFields(kind, view, draft.value.category));
  const activeCount = computed(() => variants.value.filter((key) => draft.value[key]).length);
  const labels = { ...titles, itemCode: '编码', itemName: '名称', batch: '批号或条码' };
  const keywords = computed(() => keywordPrompt(keywordFields(kind, view, draft.value.category).map((key) => labels[key])));
  const period = computed(() =>
    kind === 'report' && view('eventTime')
      ? applied.value.dateStart
        ? applied.value.dateStart + ' 至 ' + applied.value.dateEnd + (applied.value.endTime ? ' ' + applied.value.endTime + '（含该秒）' : ' 日末')
        : '全部过账日期'
      : undefined
  );
  const note = computed(() => {
    if (kind === 'report') return [period.value, '按过账时间统计，冲销按变动方向计入'].filter(Boolean).join(' · ');
    if (kind === 'warning') return '以可用量对比已审核的安全库存上下限';
    if (kind === 'tool' || kind === 'consume') return '按仓库、物料、颜色、规格和单位汇总，打开详情可查看批次与流水';
    return kind === 'finished' ? '按成品批次查看实存、占用及可用量' : '按仓库、商品、货品规格、PO 及单位汇总';
  });

  function safety() {
    if (kind === 'warning' && allowed.value && user.hasPermission('stock:safety:query')) void router.push('/business/stock/safety/list');
  }
  function dateChange(_: unknown, values?: (string | null)[] | null) {
    dates.value = values?.[0] && values[1] ? [values[0], values[1]] : null;
    draft.value.endTime = undefined;
    search();
  }
  function asOfDate(_: unknown, value?: string | null) {
    // 收发存窗口先计算期初，单日窗口的期末即当天所有过账及冲销后的余额。
    dateChange(_, value ? [value, value] : null);
  }
  function timeChange(_: unknown, value?: string | null) {
    draft.value.endTime = value || undefined;
    search();
  }
  function search() {
    close();
    if (draft.value.category && draft.value.category !== '成品') {
      for (const field of skuFields) delete draft.value[field];
    }
    applied.value = filterConditions(
      kind,
      { ...draft.value, warningStatus: status.value || undefined, dateStart: dates.value?.[0], dateEnd: dates.value?.[1] },
      view
    );
  }
  function reset() {
    master.value?.resetHeaders();
    draft.value = {};
    dates.value = null;
    status.value = '';
    expanded.value = false;
    search();
  }
  function open(row: StockRow) {
    current.value = row;
    if (kind === 'finished') openLot(row);
    else clearLot();
  }
  function openLot(row: StockRow) {
    if (!canTrace.value) return;
    lot.value = row;
    tab.value = 'events';
  }
  function changeTab(key: string | number) {
    if (key === 'lots') clearLot();
    // 与工具栏共用当前唯一目标，避免切换勾选后仍查询上次打开的批次。
    else if (key === 'events' && canTrace.value) lots.value?.openSingle();
  }
  function clearLot() {
    tab.value = 'lots';
    lot.value = undefined;
  }
  function close() {
    current.value = undefined;
    clearLot();
  }
  const panelTitle = computed(() => {
    const field = kind === 'finished' ? 'batch' : 'itemCode';
    const title = kind === 'finished' ? '批次流水' : meta.title;
    return view(field) && current.value?.[field] ? title + ' · ' + current.value[field] : title;
  });
  const activeRow = computed(() => tab.value === 'events' ? lot.value : current.value);
  const canReadSafety = computed(() => !!current.value?.category && user.canViewField('stockSafety', 'number') &&
    safetyLinks.every(key => sourceView(key, current.value?.category)));
  const archiveFacts = computed(() => {
    const row = activeRow.value;
    if (!row?.itemName || !sourceView('itemName', row.category)) return [];
    const table = tab.value === 'events' && kind !== 'finished' ? lots.value : master.value;
    return table?.archiveDetails(row) ?? [];
  });
  const facts = computed(() => {
    const row = activeRow.value;
    if (!row) return [];
    const fields = (['warehouseName', 'itemName', 'mpsNo', ...skuFields, 'po', 'color', 'size', 'spec', 'unit'] as const).filter((key) => sourceView(key, row.category));
    const result: { field: ReportField; value: string }[] = [];
    for (const field of fields) if (row[field]) result.push({ field, value: row[field] });
    if (kind === 'warning' && tab.value === 'lots') {
      if (row.category && sourceView('category', row.category)) result.push({ field: 'category', value: row.category });
      for (const field of ['lowerQuantity', 'upperQuantity'] as const) {
        if (sourceView(field, row.category)) result.push({ field, value: row[field] == null ? '—' : displayDecimal(row[field]) });
      }
    }
    const quantities = kind === 'report' ? (['opening', 'inbound', 'outbound', 'closing'] as const) : (['balance', 'reserved', 'available'] as const);
    for (const field of quantities)
      if (sourceView(field, row.category) && row[field] != null) result.push({ field, value: displayDecimal(row[field]) });
    return result;
  });
  const traceNote = computed(() =>
    [kind !== 'finished' && view('batch') && lot.value?.batch, view('binName') && lot.value?.binName, period.value].filter(Boolean).join(' · ')
  );

  // 会话与字段范围变化时销毁全部表格和仓库候选，清除旧分组键与上次筛选。
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, allowed], () => {
    revision.value++;
    reset();
  });
</script>

<style scoped>
  .stock-report {
    min-width: 0;
    container-type: inline-size;
  }
  .query-form-item :deep(.ant-picker-range) {
    width: 262px;
    min-width: 0;
  }
  .query-form-item :deep(.ant-radio-group) {
    display: flex;
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .stock-facts {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px 24px;
    padding: 12px 16px;
    margin: 0 0 12px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--record-primary) 5%, var(--record-panel-bg));
  }
  .stock-facts > div {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
  }
  .stock-facts dt {
    color: var(--di-secondary);
    white-space: nowrap;
    font-weight: 400;
  }
  .stock-facts .scope {
    color: var(--record-primary);
    font-weight: 600;
  }
  .stock-facts dd {
    margin: 0;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  .lot-tabs :deep(.ant-tabs-nav) {
    margin-bottom: 12px;
  }
  @container (max-width:540px) {
    .query-form-item :deep(.ant-radio-button-wrapper) {
      padding-inline: 8px;
    }
  }
</style>
