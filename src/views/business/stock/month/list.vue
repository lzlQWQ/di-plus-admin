<template>
  <a-alert v-if="blockedReason" type="warning" show-icon :message="blockedReason" />
  <section v-else-if="allowed" :key="revision" class="month-report">
    <a-form class="query-form" :model="draft" @finish="search">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item" label="仓库" required>
          <CommonSelect v-model:value="draft.warehouseId" type="stockMonthWarehouse" width="196px" placeholder="请选择仓库" :disabled="busy" @change="search" />
        </a-form-item>
        <a-form-item class="query-form-item" label="月份" required>
          <a-date-picker v-model:value="draft.month" picker="month" value-format="YYYY-MM" :disabled-date="future" :allow-clear="false" :disabled="busy" @change="search" />
        </a-form-item>
        <a-form-item v-if="keywords.label" class="query-form-item">
          <a-input v-model:value.trim="draft.keyword" :placeholder="keywords.placeholder" :aria-label="keywords.label" :title="keywords.label"
            :maxlength="255" allow-clear :disabled="busy" style="width: 254px" />
        </a-form-item>
        <a-form-item v-if="view('closing')" class="query-form-item">
          <a-checkbox v-model:checked="draft.hideZero" :disabled="busy" @change="search">隐藏期末为零</a-checkbox>
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading" :disabled="busy || !draft.warehouseId"><SearchOutlined />查询</a-button>
            <a-button :disabled="busy" @click="reset"><ReloadOutlined />重置</a-button>
            <a-button v-if="variants.length" type="link" :aria-expanded="expanded" @click="expanded = !expanded">
              {{ expanded ? '收起筛选' : '更多筛选' }}{{ activeCount ? '（' + activeCount + '）' : '' }}
              <UpOutlined v-if="expanded" /><DownOutlined v-else />
            </a-button>
          </a-space>
        </a-form-item>
      </a-row>
      <a-row v-if="expanded" class="query-form-row">
        <a-form-item v-for="key in variants" :key="key" :label="titles[key]" class="query-form-item">
          <a-input v-model:value.trim="draft[key]" :aria-label="titles[key]" :disabled="busy" :maxlength="255" allow-clear />
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div v-if="result" class="period" aria-live="polite">
        <strong>{{ result.warehouseName }}</strong>
        <strong>{{ result.month }}</strong>
        <a-tag v-if="closed !== undefined" :color="closed ? 'success' : 'processing'">{{ closed ? '已月结' : '试算' }}</a-tag>
        <span v-if="view('closedBy') && result.closedBy">月结人 {{ result.closedBy }}</span>
        <span v-if="view('closedTime') && result.closedTime">月结时间 {{ result.closedTime }}</span>
        <span v-if="nextMonth">下一结账月 {{ nextMonth }}</span>
        <span v-if="hint">{{ hint }}</span>
      </div>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button :disabled="locked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button v-if="can('export')" v-privilege="'stock:month:export'" :loading="exporting" :disabled="locked || !total" title="按已查询的条件导出所有页" @click="exportExcel">
            <DownloadOutlined />导出
          </a-button>
          <a-button v-if="can('close') && view('closed')" type="primary" :disabled="locked || !canClose" :loading="saving === 'close'" @click="confirm('close')">
            {{ catchUp ? '补结至所选月' : '月结' }}
          </a-button>
          <a-button v-if="can('reopen') && view('closed')" danger :disabled="locked || !canReopen" :loading="saving === 'reopen'" @click="confirm('reopen')">
            反月结
          </a-button>
          <a-popover v-if="result && view('history')" trigger="click" :title="result.warehouseName + ' · ' + result.month" placement="bottom">
            <template #content>
              <div v-if="history.length" class="month-history">
                <div v-for="(entry, index) in history" :key="index">
                  <time>{{ entry.time }}</time>
                  <strong>{{ entry.operation }}</strong>
                </div>
              </div>
              <span v-else>该月暂无月结记录</span>
            </template>
            <a-button>月结记录</a-button>
          </a-popover>
          <span class="note">按成品批次和过账时间统计，冲销按变动方向计入</span>
        </div>
        <div class="table-setting-block">
          <TableOperator :table-id="TABLE_ID_CONST.BUSINESS.STOCK_MONTH" :model-value="columns" :refresh="refresh" @update:model-value="setColumns" />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="月结报表读取失败，请刷新重试" />
      <a-empty v-else-if="!columns.length" description="所有列已隐藏，请在列设置中恢复" />
      <RecordTable v-else v-bind="list.table" :query="paging" :columns="columns" :data-source="result?.list || []" row-key="id"
        :loading="loading" :pagination="false" bordered size="small" @query-change="firstPage">
        <template #bodyCell="{ column, text }">
          <span v-if="quantities.has(column.dataIndex)" class="quantity" :class="{ closing: column.dataIndex === 'closing' }">{{ displayDecimal(text) }}</span>
          <template v-else>{{ text || '—' }}</template>
        </template>
        <template #emptyText>
          <a-empty v-if="!loading" :description="applied ? '当前条件下暂无成品批次' : '选择仓库后查看月结报表'" />
        </template>
      </RecordTable>
      <div v-if="!failed" class="query-table-page">
        <span>已选 {{ list.selected.length }} 条</span>
        <a-pagination :current="paging.pageNum" :page-size="paging.pageSize" :total="total" :disabled="locked"
          :page-size-options="PAGE_SIZE_OPTIONS" :show-total="showTableTotal" show-size-changer show-less-items show-quick-jumper @change="page" />
      </div>
      <RecordPreview :title="'成品批次 · ' + (result?.month || '')" :list="list" :columns="baseColumns">
        <template #value="{ value, column }">{{ quantities.has(column.dataIndex || '') ? displayDecimal(value) : value || '—' }}</template>
      </RecordPreview>
    </a-card>
  </section>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import dayjs, { type Dayjs } from 'dayjs';
  import { Modal, message } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, DownloadOutlined, DownOutlined, UpOutlined } from '@ant-design/icons-vue';
  import { stockMonthApi, type MonthFilters, type MonthPage, type MonthQuery, type MonthRow } from '/@/api/business/stock/month-api';
  import { isSkuField, skuFields, keywordPrompt, titles as reportTitles } from '/@/components/business/stock/report-fields';
  import { useStockVariantAccess } from '/@/components/business/stock/report-permissions';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  defineOptions({ name: 'StockMonthList' });

  type Field = Exclude<keyof MonthRow, 'id' | 'skuId'>;
  type Operation = 'close' | 'reopen';
  const titles = { ...reportTitles, itemCode: '款号', itemName: '款名', binName: '库位' };
  const user = useUserStore();
  const seeVariant = useStockVariantAccess();
  const see = (resource: string, ...fields: string[]) => fields.every((key) => user.canViewField(resource, key));
  const permitted = computed(() => user.permissionsReady && user.hasPermission('stock:month:query'));
  const blockedReason = computed(() => {
    if (!permitted.value) return '';
    if (!see('stockMonth', 'warehouseName', 'month')) return '请先申请月结报表的仓库、月份查看权限';
    if (!user.hasPermission('basic:warehouse:query') || !see('basicWarehouse', 'code', 'name')) return '请先申请仓库档案查询及编码、名称查看权限';
    if (!user.hasPermission('product:item:query') || !see('productItem', 'code', 'name')) return '请先申请款号档案查询及编码、名称查看权限';
    if (!user.hasPermission('stock:finished:query') || !see('stockFinished', 'warehouseName', 'itemCode', 'itemName', 'batch', 'eventTime', 'balance'))
      return '请核对成品库存台账查询及仓库、商品编码、名称、批号、过账时间、实存查看权限';
    return '';
  });
  const allowed = computed(() => permitted.value && !blockedReason.value);
  const can = (action: Operation | 'export') => allowed.value && user.hasPermission('stock:month:' + action);
  const quantities = new Set(['opening', 'inbound', 'outbound', 'closing']);
  function view(key: Field | 'closed' | 'closedTime' | 'closedBy' | 'history') {
    if (!allowed.value || !see('stockMonth', key)) return false;
    if (isSkuField(key)) return seeVariant(key);
    if (quantities.has(key) || ['closed', 'closedBy', 'closedTime', 'history'].includes(key)) return true;
    if ((key === 'color' || key === 'size') && !see('productItem', key + 's')) return false;
    if (key === 'binName' && (!user.hasPermission('basic:location:query') || !see('basicLocation', 'code', 'name'))) return false;
    return see('stockFinished', key);
  }
  const order: Field[] = [
    'itemCode', 'itemName', ...skuFields, 'batch', 'color', 'size', 'opening', 'inbound', 'outbound', 'closing', 'unit', 'po', 'spec', 'binName', 'warehouseName',
  ];
  const widths: Partial<Record<Field, number>> = { itemCode: 160, itemName: 190, batch: 196, color: 112, size: 98, unit: 96, warehouseName: 168 };
  const baseColumns = computed(() => order.filter(view).map((dataIndex) => ({
    dataIndex,
    title: titles[dataIndex],
    width: widths[dataIndex] || 136,
    align: quantities.has(dataIndex) ? 'right' : 'left',
    ellipsis: true,
    // 按整仓流水聚合后在服务端分页，禁止只对当前页过滤或排序。
    headerQuery: 'resize' as const,
  })));
  const columns = ref<TableColumn[]>([]);
  function setColumns(next: TableColumn[]) {
    columns.value = next.filter((col) => baseColumns.value.some((base) => base.dataIndex === col.dataIndex));
  }
  const keywords = computed(() => keywordPrompt((['itemCode', 'itemName', 'batch', 'po', ...skuFields] as const).filter(view).map((key) => titles[key])));
  const variants = computed(() => (['po', 'color', 'size', ...skuFields] as const).filter(view));
  const expanded = ref(false);
  const activeCount = computed(() => variants.value.filter((key) => draft.value[key]).length);
  const future = (date: Dayjs) => date.isAfter(dayjs(), 'month');
  const defaults = (): MonthFilters & { month: string; warehouseId?: Id } => ({ month: dayjs().subtract(1, 'month').format('YYYY-MM') });
  const draft = ref(defaults());
  const applied = ref<Omit<MonthQuery, 'pageNum' | 'pageSize'>>();
  const paging = reactive({ pageNum: 1, pageSize: PAGE_SIZE });
  const result = ref<MonthPage>();
  const total = computed(() => Number(result.value?.total || 0));
  const failed = ref(false);
  const loading = ref(false);
  const exporting = ref(false);
  const saving = ref<Operation>();
  const busy = computed(() => !!saving.value || exporting.value);
  const locked = computed(() => busy.value || loading.value || !result.value || !allowed.value);
  const list = useRecordList<MonthRow>(() => result.value?.list || [], { disabled: () => locked.value });
  const revision = ref(0);
  let generation = 0;

  function reset() {
    if (busy.value) return;
    draft.value = defaults();
    expanded.value = false;
    search();
  }
  function search() {
    if (busy.value) return;
    const { warehouseId, month, keyword, hideZero } = draft.value;
    applied.value = undefined;
    if (warehouseId && month && allowed.value) {
      const filters: MonthFilters = {};
      if (keywords.value.label && keyword?.trim()) filters.keyword = keyword.trim();
      for (const key of variants.value) if (draft.value[key]?.trim()) filters[key] = draft.value[key]?.trim();
      if (view('closing') && hideZero) filters.hideZero = true;
      applied.value = { warehouseId, month, ...filters };
    }
    firstPage();
  }
  function firstPage() {
    paging.pageNum = 1;
    void refresh();
  }
  function page(num: number, size: number) {
    if (locked.value) return;
    paging.pageNum = paging.pageSize === size ? num : 1;
    paging.pageSize = size;
    void refresh();
  }
  async function refresh() {
    if (busy.value) return;
    const token = ++generation;
    const session = captureSession();
    const current = () => generation === token && isCurrentSession(session) && allowed.value;
    list.clear();
    list.closePreview();
    list.locate(undefined);
    failed.value = false;
    result.value = undefined;
    loading.value = false;
    const filters = applied.value;
    if (!filters || !allowed.value) return;
    loading.value = true;
    try {
      const { data } = await stockMonthApi.page({ ...filters, ...paging });
      if (!current()) return;
      if (data.month !== filters.month || !data.warehouseName) throw new Error('月结报表期间或仓库无效');
      const last = Math.max(1, Math.ceil(Number(data.total) / paging.pageSize));
      if (paging.pageNum > last) {
        paging.pageNum = last;
        await refresh();
        return;
      }
      result.value = data;
    } catch (error) {
      if (!current()) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (generation === token) loading.value = false;
    }
  }

  async function exportExcel() {
    if (!can('export') || locked.value || !total.value || !applied.value) return;
    const token = generation;
    exporting.value = true;
    try {
      await stockMonthApi.exportExcel({ ...applied.value, pageSize: paging.pageSize, pageNum: 1 });
    } catch (error) {
      if (generation === token) errorReporter.captureError(error);
    } finally {
      if (generation === token) exporting.value = false;
    }
  }

  const closed = computed(() => view('closed') ? result.value?.closed : undefined);
  const history = computed(() => view('history') ? result.value?.history || [] : []);
  const nextMonth = computed(() => view('closed') ? result.value?.nextMonth : undefined);
  const catchUp = computed(() => !!nextMonth.value && !!result.value && result.value.month > nextMonth.value && closed.value === false);
  const canClose = computed(() => can('close') && closed.value === false && !!nextMonth.value && result.value?.canOperate === true &&
    result.value.month >= nextMonth.value && result.value.month < dayjs().format('YYYY-MM'));
  const canReopen = computed(() => can('reopen') && closed.value === true && !!nextMonth.value && result.value?.canOperate === true &&
    dayjs(result.value.month + '-01').add(1, 'month').format('YYYY-MM') === nextMonth.value);
  const hint = computed(() => {
    if (closed.value === undefined || !result.value) return '';
    if (!result.value.canOperate && (can('close') || can('reopen'))) return '当前仓库仅可查询，请核对仓库操作范围及款号范围';
    if (closed.value) return can('reopen') && !canReopen.value ? '仅可从最后已结月逐月反月结' : '';
    if (result.value.month === dayjs().format('YYYY-MM')) return '本月仅可试算，次月起可月结';
    if (!nextMonth.value) return '暂无可结账月份';
    if (result.value.month < nextMonth.value) return '尚未到首个可结账月';
    return catchUp.value && canClose.value ? '补结将从下一结账月起逐月封账' : '试算依据当前流水，尚未封账';
  });

  let dialog: ReturnType<typeof Modal.confirm> | undefined;
  function confirm(action: Operation) {
    const eligible = () => action === 'close' ? canClose.value : canReopen.value;
    if (dialog || locked.value || !eligible() || !result.value || !applied.value) return;
    const session = captureSession();
    const token = generation;
    const { month, warehouseName, version } = result.value;
    const { warehouseId } = applied.value;
    const batch = action === 'close' && catchUp.value;
    const label = action === 'reopen' ? '反月结' : batch ? '补结' : '月结';
    const period = batch ? nextMonth.value + ' 至 ' + month : month;
    const impact = action === 'reopen' ? '该月将恢复为试算状态。' : '将按成品库存流水封账。';
    const current = () => token === generation && isCurrentSession(session) && allowed.value;
    const prompt: ReturnType<typeof Modal.confirm> = Modal.confirm({
      title: '确认' + label + '？',
      content: warehouseName + ' · ' + period + '。' + impact + '操作覆盖整仓所有成品，与筛选条件、页码和勾选无关。',
      okText: '确认' + label,
      okType: action === 'reopen' ? 'danger' : 'primary',
      cancelText: '取消',
      afterClose: () => { if (dialog === prompt) dialog = undefined; },
      onCancel: () => { if (dialog === prompt) dialog = undefined; },
      async onOk() {
        if (dialog !== prompt || locked.value || !current() || !eligible()) return;
        saving.value = action;
        try {
          const params = { warehouseId, month, version };
          if (action === 'reopen') await stockMonthApi.reopen(params);
          else await stockMonthApi.close(batch ? { ...params, catchUp: true } : params);
          if (current()) message.success(period + ' ' + label + '成功');
        } catch (error) {
          if (current()) errorReporter.captureError(error);
        } finally {
          if (generation === token) {
            dialog = undefined;
            saving.value = undefined;
            // 失败或断网时也只重新读取状态，绝不重放写请求。
            if (current()) void refresh();
          }
        }
      },
    });
    dialog = prompt;
  }

  function invalidate() {
    generation++;
    dialog?.destroy();
    dialog = undefined;
    saving.value = undefined;
    exporting.value = false;
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, allowed, baseColumns], () => {
    invalidate();
    revision.value++;
    setColumns(baseColumns.value);
    reset();
  }, { immediate: true });
  onBeforeUnmount(invalidate);
</script>

<style scoped>
  .month-report {
    min-width: 0;
    container-type: inline-size;
  }
  .period {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 16px;
    padding-block: 2px 12px;
    margin-bottom: 12px;
    border-bottom: 1px solid var(--di-line);
    overflow-wrap: anywhere;
  }
  .period span:not(.ant-tag), .note {
    font-size: 13px;
    color: var(--di-secondary);
  }
  .quantity, .period {
    font-variant-numeric: tabular-nums;
  }
  .closing {
    font-weight: 600;
  }
  .month-history {
    max-height: min(320px, 50vh);
    overflow: auto;
    font-variant-numeric: tabular-nums;
  }
  .month-history > div {
    display: flex;
    gap: 16px;
    justify-content: space-between;
    padding: 5px 0;
  }
</style>
