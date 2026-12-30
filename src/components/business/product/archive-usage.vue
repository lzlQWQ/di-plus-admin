<template>
  <section class="archive-usage">
    <a-empty v-if="!targets.length" description="暂无可查询的关联业务，请核对相关模块的查询权限" />
    <template v-else>
      <nav class="usage-targets" aria-label="关联业务">
        <a-button
          v-for="item in targets"
          :key="item"
          :aria-pressed="item === target"
          :type="item === target ? 'primary' : 'default'"
          @click="selectTarget(item)"
        >
          {{ usageTitle(item) }}
        </a-button>
      </nav>
      <template v-if="lot && canTrace">
        <div class="usage-trace">
          <a-button @click="lot = undefined"><ArrowLeftOutlined />返回批次列表</a-button>
          <strong>批次流水{{ lot.code ? ' · ' + lot.code : '' }}</strong>
        </div>
        <ReportTable kind="finished" level="events" :parent-id="lot.id" category="成品" :filters="{}" />
      </template>
      <template v-else>
        <div class="table-btn-block">
          <div class="table-operate-block">
            <a-button v-if="canOpen" :disabled="!list.single || loading" @click="list.open(list.single)">
              {{ target === 'stockFinished' ? '批次流水' : '查看详情' }}
            </a-button>
            <a-button v-if="query.headerFilters?.length || query.headerSort" @click="resetSearch">重置筛选和排序</a-button>
            <span class="usage-note">{{ note }}</span>
          </div>
          <div class="table-setting-block">
            <TableOperator
              v-if="target && baseColumns.length"
              :key="columnKey"
              :model-value="columns"
              :table-id="TABLE_ID_CONST.ARCHIVE_USAGE[target]"
              :show-fullscreen="false"
              :refresh="refresh"
              @update:model-value="setColumns"
              @columns-state="referenceSettingsChanged"
            />
            <a-button v-else :loading="loading" @click="refresh"><ReloadOutlined />刷新</a-button>
          </div>
        </div>
        <a-alert v-if="failed" type="error" show-icon message="关联记录加载失败，请刷新重试" />
        <a-spin v-else-if="loading && !baseColumns.length" class="usage-loading" />
        <a-empty v-else-if="!baseColumns.length" description="当前无法查看关联字段，请核对来源和目标的字段权限" />
        <a-empty v-else-if="!columns.length" description="所有列均已隐藏，请在列设置中恢复" />
        <RecordTable
          v-else
          v-bind="canOpen ? list.table : {}"
          row-key="id"
          :columns="personalListColumns"
          :data-source="rows"
          :query="query"
          :loading="loading"
          :pagination="false"
          :scroll="{ x: 'max-content' }"
          size="small"
          bordered
          @query-change="search"
        >
          <template #bodyCell="{ column, text, record }">
            <a v-if="canOpen && column.dataIndex === 'code' && text" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
            <span v-else-if="column.dataIndex === 'amount' || column.dataIndex === 'quantity'" class="usage-number">{{ displayDecimal(text) }}</span>
            <template v-else>{{ text || '—' }}</template>
          </template>
          <template #emptyText><a-empty v-if="!loading" description="可查看范围内暂无关联记录" /></template>
        </RecordTable>
        <div v-if="!failed && baseColumns.length" class="query-table-page">
          <span v-if="canOpen" class="record-count">已选 {{ list.selected.length }} 条</span>
          <a-pagination
            :current="query.pageNum"
            :page-size="query.pageSize"
            :total="total"
            :disabled="loading"
            show-less-items
            show-size-changer
            show-quick-jumper
            :page-size-options="PAGE_SIZE_OPTIONS"
            :show-total="showTableTotal"
            @change="page"
          />
        </div>
      </template>
    </template>
  </section>
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { computed, defineAsyncComponent, onActivated, onBeforeUnmount, onDeactivated, reactive, ref, shallowRef, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import { message } from 'ant-design-vue';
  import { ArrowLeftOutlined, ReloadOutlined } from '@ant-design/icons-vue';
  import type { Id } from '/@/types/id';
  import type { PageParamModel } from '/@/api/base-model/page-param-model';
  import { queryUsage, type UsageSource, type UsageField, type UsageRow, type UsageTarget } from '/@/api/business/product/usage-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { useReportAccess } from '/@/components/business/stock/report-permissions';
  import { isSkuField, reportFields, type ReportField } from '/@/components/business/stock/report-fields';
  import { useSalesAccess } from '/@/views/business/sales/order/access';
  import { canView as canViewStock } from '/@/api/business/stock/stock-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { availableUsage, usageColumns, usageLocation, usageTitle } from './usage';

  const ReportTable = defineAsyncComponent(() => import('/@/components/business/stock/components/report-table.vue'));
  const props = defineProps<{ source: UsageSource; recordId: Id; blocked?: boolean }>();
  const user = useUserStore();
  const router = useRouter();
  const targets = computed(() => availableUsage(props.source, user));
  const target = ref<UsageTarget>();
  const rows = shallowRef<UsageRow[]>([]);
  const lot = shallowRef<UsageRow>();
  const { sourceView } = useReportAccess('finished');
  const sales = useSalesAccess();
  const canTrace = computed(() => target.value === 'stockFinished' && reportFields('finished', 'events').some((key) => sourceView(key, '成品')));
  const canOpen = computed(() => !!target.value && (target.value !== 'stockFinished' || canTrace.value));
  const note = computed(() => {
    if (target.value === 'stockFinished') return canTrace.value ? '按批次查看实存，双击可查看流水' : '按批次查看实存，暂无流水查看权限';
    if (target.value === 'materialPlan') return '按生产单查看关联的订单物料计划';
    const totals = baseColumns.value.filter((c) => c.title.startsWith('整单')).map((c) => c.title.slice(2));
    if (totals.length) return totals.join('和') + '按整单统计，双击打开原单';
    return '仅显示有权查看的记录，双击打开详情';
  });
  const loading = ref(false);
  const failed = ref(false);
  const total = ref(0);
  const query = reactive<PageParamModel>({ pageNum: 1, pageSize: PAGE_SIZE });
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(query.pageSize))) page(1, PAGE_SIZE);
    }
  );
  const fields = shallowRef<UsageField[]>([]);
  const salesFields: Partial<Record<UsageField, string>> = {
    code: 'number',
    date: 'date',
    status: 'status',
    quantity: 'totalQuantity',
    amount: 'totalAmount',
  };
  const stockFields: Partial<Record<UsageField, ReportField>> = {
    code: 'batch',
    name: 'warehouseName',
    color: 'color',
    size: 'size',
    quantity: 'balance',
  };
  const baseColumns = computed(() => {
    const key = target.value;
    if (!key) return [];
    const visible = fields.value.filter((field) => {
      if (key === 'stockFinished') {
        const stockField = isSkuField(field) ? field : stockFields[field];
        return stockField && sourceView(stockField, '成品');
      }
      if (key === 'stockSelfin') {
        if (field === 'quantity') return canViewStock('selfin', 'totalQuantity') && canViewStock('selfin', 'unit');
        if (field === 'code') return canViewStock('selfin', 'number');
        return (field === 'date' || field === 'status') && canViewStock('selfin', field);
      }
      if (key !== 'salesOrder') return true;
      const salesField = salesFields[field];
      return salesField && sales.view(salesField);
    });
    return usageColumns(key, visible);
  });
  const columnKey = computed(() => [target.value, ...baseColumns.value.map((c) => c.dataIndex)].join(':'));
  const columns = ref<TableColumn[]>([]);
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => baseColumns.value.some((base) => c.dataIndex === base.dataIndex));
  }
  watch(columnKey, () => setColumns(baseColumns.value), { flush: 'sync' });
  watch(columnKey, () => {
    const unavailable = (field: string) => !baseColumns.value.some((c) => c.dataIndex === field);
    if (query.headerFilters?.some((filter) => unavailable(filter.field)) || (query.headerSort && unavailable(query.headerSort.field))) {
      resetSearch();
    }
  });

  const list = useRecordList<UsageRow>(() => rows.value, {
    disabled: () => loading.value || !canOpen.value,
    open: async (row) => {
      const key = target.value;
      if (!key || !targets.value.includes(key) || !rows.value.includes(row) || !row.id) return;
      if (key === 'stockFinished') {
        if (canTrace.value) lot.value = row;
        return;
      }
      if (props.blocked) {
        message.info('请先保存当前档案的修改或等待操作完成，再打开关联详情');
        return;
      }
      try {
        await router.push(usageLocation(key, row.id));
      } catch (error) {
        if (!isStaleSessionError(error)) errorReporter.captureError(error);
      }
    },
  });
  function selectTarget(key: UsageTarget) {
    if (!targets.value.includes(key)) return;
    lot.value = undefined;
    target.value = key;
  }
  function page(num: number, size: number) {
    query.pageNum = size === query.pageSize ? num : 1;
    query.pageSize = size;
    void refresh();
  }
  function search() {
    page(1, query.pageSize);
  }
  function clearHeaders() {
    delete query.headerFilters;
    delete query.headerSort;
  }
  function resetSearch() {
    clearHeaders();
    search();
  }
  let revision = 0;
  let inactive = false;
  // 跳转原单后，返回缓存中的档案应重新取数，保留当前业务和分页。
  onDeactivated(() => {
    inactive = true;
    ++revision;
    loading.value = false;
  });
  onActivated(() => {
    if (!inactive) return;
    inactive = false;
    void refresh();
  });
  async function refresh() {
    const key = target.value;
    if (inactive || !key || !targets.value.includes(key)) return;
    const { source, recordId } = props;
    const session = captureSession();
    const current = ++revision;
    const valid = () =>
      current === revision &&
      source === props.source &&
      recordId === props.recordId &&
      target.value === key &&
      isCurrentSession(session) &&
      targets.value.includes(key);
    list.clear();
    list.locate(undefined);
    failed.value = false;
    loading.value = true;
    try {
      const { data } = await queryUsage(source, recordId, { target: key, ...query }, session);
      if (!valid()) return;
      fields.value = data.columns ?? [];
      total.value = baseColumns.value.length ? data.total : 0;
      const last = Math.max(1, Math.ceil(total.value / query.pageSize));
      if (query.pageNum > last && total.value) return page(last, query.pageSize);
      rows.value = baseColumns.value.length ? data.list : [];
    } catch (error) {
      if (!valid() || isStaleSessionError(error)) return;
      rows.value = [];
      total.value = 0;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (current === revision) loading.value = false;
    }
  }
  watch(
    [targets, () => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => props.recordId, () => props.source, target],
    () => {
      ++revision;
      lot.value = undefined;
      rows.value = [];
      fields.value = [];
      total.value = 0;
      failed.value = false;
      loading.value = false;
      clearHeaders();
      query.pageNum = 1;
      if (!target.value || !targets.value.includes(target.value)) {
        target.value = targets.value[0];
        return;
      }
      void refresh();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => ++revision);

  // 使用页以当前目标单据主键定位。库存台账 id 表示库存批次，不能查询成品档案。
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => undefined, () => [...columns.value, ...relatedFields.value], () => false,
  );
  const { columns: relatedFields } = useReferenceFields<UsageRow>({
    source: () => target.value === 'stockFinished' ? undefined : target.value,
    label: '关联档案', slot: 'usage', rows: () => rows.value, refreshKey: () => rows.value, id: (row) => row.id,
    enabled: () => !inactive && !loading.value && !failed.value && !lot.value && !!target.value &&
      target.value !== 'stockFinished' && targets.value.includes(target.value) && referenceVisible('code', 'name'),
  });
</script>

<style scoped lang="less">
  .archive-usage {
    min-width: 0;
  }
  .usage-targets,
  .usage-trace {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
  }
  .usage-note {
    color: var(--ant-color-text-secondary, currentColor);
    font-size: 13px;
  }
  .usage-loading {
    display: block;
    padding: 32px;
  }
  .usage-number {
    font-variant-numeric: tabular-nums;
  }
</style>
