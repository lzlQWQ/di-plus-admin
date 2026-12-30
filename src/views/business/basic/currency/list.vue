<template>
  <div class="product-catalog material-catalog" v-if="user.hasPermission('basic:currency:query')">
    <a-form class="query-form" :disabled="locked" :model="query" @finish="runSearch">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 200px" placeholder="编码 / 名称 / 符号" />
        </a-form-item>
        <a-form-item v-if="canPeriod" label="有效期间" class="query-form-item">
          <a-range-picker :value="dates" value-format="YYYY-MM-DD" :presets="ranges" style="width: 248px; max-width: 100%" @change="changePeriod" />
        </a-form-item>
        <a-form-item v-if="canGroup" label="本位币" class="query-form-item">
          <a-select
            v-model:value="query.standardId"
            show-search
            option-filter-prop="label"
            allow-clear
            style="width: 190px"
            placeholder="全部分组"
            :options="standards"
            @change="search"
            @dropdown-visible-change="standardHint.dropdown"
          >
            <template #option="{ label, value }">{{ label }}<ReferenceLabel :detail="standardHint.text(value)" /></template>
          </a-select>
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space>
            <a-button type="primary" html-type="submit">
              <template #icon><SearchOutlined /></template>
              查询
            </a-button>
            <a-button @click="clearQuery">
              <template #icon><ReloadOutlined /></template>
              重置
            </a-button>
          </a-space>
        </a-form-item>
      <a-form-item class="query-form-item"><QuickFilter module="basicCurrency" :value="query.extensionFilter" @apply="value => { query.extensionFilter = value; runSearch(); }" /></a-form-item>
        </a-row>
    </a-form>
    <section v-if="canGroup && query.standardId" class="currency-group">
      <div>
        <span>当前本位币</span>
        <strong>{{ standards.find((item) => item.value === query.standardId)?.label || '本位币已变更' }}</strong>
        <ReferenceLabel :detail="standardHint.selection()" />
      </div>
      <div class="archive-query-actions">
        <a-button v-if="canPeriod && dates" @click="changePeriod(null, [])">全部期间</a-button>
        <a-button @click="showGroup()">返回全部币种</a-button>
      </div>
    </section>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button
            v-if="user.hasPermission('basic:currency:add')"
            type="primary"
            :disabled="locked"
            @click="create(query.standardId ? { standardId: query.standardId } : {})"
          >
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button v-if="user.hasPermission('basic:currency:add')" :disabled="locked || !list.single" @click="nextPeriod">新增汇率期间</a-button>
          <a-button v-if="canCopy" :disabled="locked || copying || !list.targets.length" @click="copyMonth(true)">复制到当月</a-button>
          <a-button :disabled="locked || !list.single" @click="list.single && (companyTools ? companyTools.detail(list.single.id, () => list.open(list.single)) : list.open(list.single))">详情</a-button>
          <a-button v-if="user.hasPermission('basic:currency:export')" :disabled="locked" @click="basicCurrencyApi.exportRows(appliedQuery())"
            >导出</a-button
          >
          <a-button
            v-if="user.hasPermission('support:dataChangeLog:query')"
            :disabled="locked || !list.single"
            @click="
              list.single &&
                router.push({
                  path: '/support/data-change-log/list',
                  query: { businessType: String(DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.BASIC_CURRENCY.value), targetDataId: list.single.id },
                })
            "
            >变更记录</a-button
          >
          <a-button
            v-if="user.hasPermission('basic:currency:delete')"
            danger
            :disabled="locked || !batchRows('delete').length"
            @click="batch('delete')"
          >
            删除
          </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="basicCurrency" :columns="columns" :rows="displayRows" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :key="signature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="requestRefresh"
            @update:model-value="changeColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>

      <a-alert v-if="failed" type="error" show-icon message="加载失败，请刷新重试" />
      <RecordTable
        v-else
        :columns="personalListColumns"
        :data-source="displayRows"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="id"
        v-bind="list.table"
        :query="query"
        @query-change="search"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, text, record }">
          <template v-if="column.dataIndex === 'beginDate' || column.dataIndex === 'endDate'">{{ text || '不限' }}</template>
          <template v-else-if="column.dataIndex === 'defaultFlag'"><a-tag v-if="text" color="success">默认</a-tag><span v-else>—</span></template>
          <template v-else-if="column.dataIndex === 'baseFlag'">
            <a-button v-if="text && canGroup" type="link" size="small" @click.stop="showGroup(record.id)">查看汇率</a-button>
            <a-tag v-else-if="text" color="processing">本位币</a-tag>
            <span v-else>否</span>
          </template>
        </template>
      </RecordTable>
      <div class="query-table-page" v-if="!failed">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          show-size-changer
          show-quick-jumper
          show-less-items
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :total="total"
          @change="pageChange"
        />
      </div>
    </a-card>
    <a-modal v-model:open="visible" :title="preview ? '复制汇率到当月' : '当月复制结果'" :width="680" :mask-closable="!copying" :closable="!copying">
      <a-alert
        show-icon
        :type="readyCount === report.length ? 'info' : 'warning'"
        :message="(preview ? '可复制 ' : '已复制 ') + readyCount + ' 条，跳过 ' + (report.length - readyCount) + ' 条。已有汇率和默认设置保持不变。'"
      />
      <div class="period-report">
        <div v-for="(item, index) in report" :key="index">
          <strong>{{ item.code }}<ReferenceLabel :detail="sourceHint.text(item.sourceId)" /></strong
          ><span>{{ item.beginDate }} 至 {{ item.endDate }}</span>
          <a-tag :color="item.ready ? 'success' : 'warning'">{{ item.message }}</a-tag>
        </div>
      </div>
      <template #footer>
        <a-button :disabled="copying" @click="visible = false">{{ preview ? '取消' : '关闭' }}</a-button>
        <a-button v-if="preview" type="primary" :loading="copying" :disabled="!readyCount" @click="copyMonth(false)"
          >确认复制 {{ readyCount }} 条</a-button
        >
      </template>
    </a-modal>
    <CatalogForm
      ref="form"
      :navigation="list.navigation"
      :standards="standards"
      @reload-list="
        (id) => {
          saved(id);
          loadStandards();
        }
      "
    />
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useArchiveOptions, useArchiveTable } from '/@/components/business/basic/archive-reference';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { basicCurrencyApi } from '/@/api/business/basic/currency/currency-api';
  import { useRouter } from 'vue-router';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { SelectOption } from '/@/types/select-option';
  import type { MonthResult } from '/@/api/business/basic/currency/currency-api';
  import type { Id } from '/@/types/id';
  import dayjs from 'dayjs';
  import { ref, computed, onBeforeUnmount, onMounted, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { useRecordAction } from '/@/components/business/record-action';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useCatalogTable, type CatalogRow } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from './form.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  const router = useRouter();
  const tableId = TABLE_ID_CONST.BUSINESS.BASIC_CURRENCY;
  const {
    view,
    edit,
    appliedQuery,
    query,
    search,
    reset,
    displayRows,
    loading,
    failed,
    columns,
    changeColumns,
    signature,
    list,
    form,
    locked,
    saved,
    leave,
    create,
    batch,
    batchRows,
    user,
    total,
    requestRefresh,
    pageChange,
    refresh,
  } = useCatalogTable('basicCurrency', [
    { title: '币种编码', dataIndex: 'code', width: 155, ellipsis: true },
    { title: '币种名称', dataIndex: 'name', width: 175, ellipsis: true },
    { title: '符号', dataIndex: 'symbol', width: 100, ellipsis: true },
    { title: '本位币', dataIndex: 'baseFlag', width: 112 },
    { title: '默认币种', dataIndex: 'defaultFlag', width: 110 },
    { title: '汇率所属本位币', dataIndex: 'standardName', width: 186, ellipsis: true },
    { title: '汇率', dataIndex: 'exchangeRate', width: 155 },
    { title: '生效日期', dataIndex: 'beginDate', width: 155 },
    { title: '截止日期', dataIndex: 'endDate', width: 155 },
    { title: '汇率类型', dataIndex: 'exchangeRateType', width: 155, ellipsis: true },
    { title: '买入汇率', dataIndex: 'inExchangeRate', width: 155 },
    { title: '卖出汇率', dataIndex: 'outExchangeRate', width: 155 },
  ]);
  const actionTargets = useRecordAction({
    targets: () => list.targets,
    blocked: () => locked.value || !user.hasPermission('basic:currency:query'),
    leave,
  });
  async function nextPeriod() {
    const action = actionTargets.capture(() => !!list.single && user.hasPermission('basic:currency:add'));
    if (!action || !(await action.prepare())) return;
    const row = list.single;
    if (!row || !action.valid()) return;
    const { code, name, symbol, exchangeRateType, standardId, baseFlag } = row;
    await create({ code, name, symbol, exchangeRateType, standardId, baseFlag });
  }
  const canPeriod = computed(() => view('beginDate') && view('endDate'));
  const canGroup = computed(() => user.permissionsReady && user.hasPermission('basic:currency:query') &&
    view('standardId') && view('baseFlag') && view('name') && view('code'));
  const canCopy = computed(
    () =>
      user.hasPermission('basic:currency:copy') &&
      user.hasPermission('basic:currency:add') &&
      (
        [
          'code',
          'name',
          'symbol',
          'baseFlag',
          'exchangeRate',
          'exchangeRateType',
          'inExchangeRate',
          'outExchangeRate',
          'beginDate',
          'endDate',
          'standardId',
        ] as const
      ).every((k) => view(k) && edit(k))
  );
  const standards = ref<SelectOption[]>([]);
  const storageKey = () => 'di-plus:currency:period:' + user.id;
  const ranges = [
    { label: '上月', value: [dayjs().subtract(1, 'month').startOf('month'), dayjs().subtract(1, 'month').endOf('month')] },
    { label: '本月', value: [dayjs().startOf('month'), dayjs().endOf('month')] },
  ];
  const dates = computed<[string, string] | undefined>(() =>
    query.periodStart && query.periodEnd ? [query.periodStart, query.periodEnd] : undefined
  );
  async function runSearch() {
    if (canPeriod.value) localStorage.setItem(storageKey(), dates.value?.join(',') || 'all');
    await search();
  }
  function changePeriod(_v: unknown, values: string[]) {
    [query.periodStart, query.periodEnd] = values?.[0] ? values : [];
    return runSearch();
  }
  function clearQuery() {
    localStorage.setItem(storageKey(), 'all');
    return reset();
  }
  function showGroup(id?: Id) {
    query.standardId = id;
    query.keyword = undefined;
    query.headerFilters = [];
    query.headerSort = undefined;
    if (id && canPeriod.value) {
      query.periodStart = undefined;
      query.periodEnd = undefined;
    }
    return search();
  }
  const copying = ref(false),
    visible = ref(false),
    preview = ref(true);
  const report = ref<MonthResult[]>([]);
  const readyCount = computed(() => report.value.filter((v) => v.ready).length);
  let copyPreview: ReturnType<typeof actionTargets.capture>;
  watch(canCopy, (allowed) => {
    if (!allowed) {
      copyPreview = undefined;
      visible.value = false;
      report.value = [];
    }
  });
  async function copyMonth(dry: boolean) {
    if (copying.value || !canCopy.value || (!dry && (!visible.value || !preview.value || !readyCount.value))) return;
    const request = dry ? actionTargets.capture(() => canCopy.value) : copyPreview;
    if (!request || !request.valid()) {
      visible.value = false;
      message.warning('所选币种、版本或权限已变化，请重新核对');
      return;
    }
    copying.value = true;
    try {
      if (dry && !(await request.prepare())) return;
      const res = await basicCurrencyApi.copyMonth(request.items, dry);
      if (!isCurrentSession(request.session) || !canCopy.value || (dry && !request.valid())) return;
      copyPreview = dry ? request : undefined;
      preview.value = dry;
      report.value = res.data;
      visible.value = true;
      if (!dry) await refresh();
    } catch (error) {
      if (isCurrentSession(request.session)) {
        errorReporter.captureError(error);
        visible.value = false;
        copyPreview = undefined;
      }
    } finally {
      copying.value = false;
    }
  }
  // 列表与留在当前页的详情共用本位币选项，保存后只发一次请求，旧响应不得覆盖新选项。
  let standardsRequest = 0;
  async function loadStandards() {
    const request = ++standardsRequest;
    if (!canGroup.value) return;
    const session = captureSession();
    const current = () => request === standardsRequest && isCurrentSession(session) && canGroup.value;
    try {
      const { data } = await basicCurrencyApi.standards();
      if (current()) standards.value = data;
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return;
      standards.value = [];
      errorReporter.captureError(error);
    }
  }
  watch([canGroup, () => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], () => {
    standards.value = [];
    void loadStandards();
  }, { immediate: true });
  watch(() => form.value?.open, (opened) => {
    if (opened) void loadStandards();
  });
  onBeforeUnmount(() => { standardsRequest++; });
  onMounted(() => {
    if (canPeriod.value) {
      const saved = localStorage.getItem(storageKey());
      if (saved !== 'all') {
        const range = saved?.split(',');
        [query.periodStart, query.periodEnd] =
          range?.length === 2 && range.every((x) => dayjs(x).isValid()) ? range : ranges[1].value.map((x) => x.format('YYYY-MM-DD'));
      }
    }
    void refresh();
  });

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => archiveColumns.value,
  );
  const archiveColumns = useArchiveTable<Pick<CatalogRow, 'id' | 'standardId'>>(
    () => companyTools.value?.arranged ?? columns.value,
    () => displayRows.value,
    [
      {
        source: 'basicCurrency', label: '本位币', slot: 'standard', ids: (row) => row.standardId,
        enabled: () => !loading.value && !failed.value && canGroup.value &&
          referenceVisible('standardName'),
      },
    ]
  );

  const standardHint = useArchiveOptions({
    source: 'basicCurrency', label: '本位币', slot: 'filterStandard', view: 'list',
    enabled: () => canGroup.value,
    selected: () => query.standardId,
    options: () => standards.value.map(({ value }) => typeof value === 'string' ? value : undefined),
  });

  const sourceHint = useArchiveOptions({
    source: 'basicCurrency', label: '原币种', slot: 'sourceRate', view: 'detail',
    enabled: () => visible.value && canCopy.value && !copying.value && view('code') && user.hasPermission('basic:currency:query'),
    selected: () => report.value.map((item) => item.sourceId),
    options: () => [],
  });
</script>

<style scoped>
  .currency-group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin: 10px 0;
    padding: 12px 16px;
    background: var(--ant-color-primary-bg, rgba(108, 80, 218, 0.08));
    border-inline-start: 3px solid var(--ant-color-primary, #7152ce);
    border-radius: 6px;
    overflow-wrap: anywhere;
  }
  .currency-group strong {
    margin-inline-start: 10px;
  }

  .period-report {
    max-height: 48vh;
    overflow: auto;
    margin-top: 12px;
  }
  .period-report > div {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 18px;
    padding: 10px 4px;
    border-bottom: 1px solid var(--ant-color-border-secondary, #8883);
  }
  .period-report strong {
    flex: 1;
    min-width: 100px;
    overflow-wrap: anywhere;
  }
</style>
