<template>
  <section v-if="can('query')">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('kind')" class="query-form-item">
          <a-radio-group v-model:value="query.kind" button-style="solid" aria-label="业务类型" @change="search">
            <a-radio-button value="">全部</a-radio-button>
            <a-radio-button v-for="kind in kinds" :key="kind" :value="kind">{{ kind }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="view('number')" class="query-form-item">
          <a-input v-model:value.trim="query.number" allow-clear placeholder="财务单号" aria-label="财务单号" :maxlength="60" />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item">
          <a-select v-model:value="query.status" placeholder="单据状态" aria-label="单据状态" allow-clear style="width: 130px" @change="search">
            <a-select-option v-for="state in statuses" :key="state" :value="state">{{ state }}</a-select-option>
          </a-select>
        </a-form-item>
        <FilterPins />
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <a-button v-if="searchable.length" type="link" @click="expanded = !expanded"
              >动态筛选{{ activeCount ? '（' + activeCount + '）' : '' }}</a-button
            >
          </a-space>
        </a-form-item>
      </a-row>
      <FieldFilters v-show="expanded" inline-pins @change="query.extensionFilter = $event" />
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked" @click="editor?.showModal()"><PlusOutlined />新建</a-button>
          <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button
            v-if="can('history') && user.hasPermission('support:dataChangeLog:query') && view('status')"
            :disabled="blocked || !list.single"
            @click="history"
            >变更记录</a-button
          >
          <a-button
            v-if="can('export')"
            v-privilege="'finance:tradefee:export'"
            :loading="exporting"
            :disabled="blocked || !applied"
            @click="exportExcel"
            >导出</a-button
          >
          <CompanyTools
            ref="company"
            module="financeTradeFee"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="!!editor?.visible || blocked"
            inline-values
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="columnKey"
            :table-id="TABLE_ID_CONST.BUSINESS.TRADE_FEE"
            :model-value="settings"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="加载失败，请刷新重试" />
      <RecordTable
        v-else
        v-bind="list.table"
        :empty-hint="emptyHints[applied?.kind || '']"
        row-key="id"
        :query="query"
        :columns="displayColumns"
        :data-source="rows"
        :loading="loading"
        :pagination="false"
        size="small"
        bordered
        :scroll="{ x: 'max-content' }"
        @query-change="search"
      >
        <template #bodyCell="{ column, text, record }">
          <a v-if="column.dataIndex === 'number' && text" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
          <a-tag v-else-if="column.dataIndex === 'status'" :color="colors[text]">{{ text }}</a-tag>
          <span v-else-if="record.itemized && ['price', 'declarePrice'].includes(column.dataIndex)">分行计价</span>
          <span v-else-if="numeric.has(column.dataIndex) || ['volume', 'totalVolume', 'allocationTotal'].includes(column.dataIndex)">{{
            displayDecimal(text)
          }}</span>
          <span v-else-if="column.dataIndex === 'verified'">{{ record.kind === '出口发票' && text != null ? (text ? '是' : '否') : '—' }}</span>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <div class="record-count">已选 {{ list.selected.length }} 条</div>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :disabled="blocked"
          show-less-items
          show-size-changer
          show-quick-jumper
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="page"
        />
      </div>
    </a-card>
    <TradeFeeForm ref="editor" :navigation="list.navigation" :current-id="list.current?.id" @reload-list="refreshSaved" />
    <a-modal v-model:open="historyOpen" title="变更记录 · 最近 100 次操作" :footer="null">
      <a-list class="history-events" :data-source="events" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }">
        <template #renderItem="{ item }">
          <a-list-item>
            <strong>{{ item.operation }}</strong>
            <span class="event-time">{{ item.occurTime }}</span>
          </a-list-item>
        </template>
      </a-list>
    </a-modal>
  </section>
</template>

<script setup lang="ts">
  import { computed, reactive, ref, watch, onBeforeUnmount } from 'vue';
  import type { Id } from '/@/types/id';
  import { SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { usePartyTable } from '/@/components/business/partner/party-fields';
  import { useTradeListReferences } from './components/trade-references';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import { tradeFeeApi as api } from '/@/api/business/finance/tradefee/tradefee-api';
  import { kinds, statuses, labels, type FeeRow, type FeeQuery } from '/@/api/business/finance/tradefee/tradefee-model';
  import TradeFeeForm from '/@/views/business/finance/tradefee/form.vue';

  const user = useUserStore();
  const can = (key: string) => user.permissionsReady && user.hasPermission('finance:tradefee:' + key);
  const view = (key: string) => user.canViewField('financeTradeFee', key);
  const { searchable, activeCount, filters } = provideDesign('financeTradeFee', true);
  const expanded = ref(false);
  const query = reactive<FeeQuery>({ pageNum: 1, pageSize: PAGE_SIZE, kind: '' });
  const applied = ref<FeeQuery>();
  const emptyHints: Record<string, string> = {
    '': '可按出口发票、进口费用或费用申请分类查询',
    出口发票: '待开票来源为已过账且未被占用的销售出库货品行',
    进口费用: '进口费用按采购入库批次和费用项目核对',
    费用申请: '外贸费用可关联已确认或已出结果的车间检验任务',
  };
  const rows = ref<FeeRow[]>([]);
  const total = ref(0);
  const loading = ref(false),
    failed = ref(false),
    exporting = ref(false),
    historyOpen = ref(false);
  const events = ref<{ operation: string; occurTime: string }[]>([]);
  const company = ref<InstanceType<typeof CompanyTools>>();
  const editor = ref<InstanceType<typeof TradeFeeForm>>();
  const blocked = computed(() => loading.value || exporting.value || !!editor.value?.busy || !can('query'));
  const list = useRecordList<FeeRow>(() => rows.value, {
    disabled: () => blocked.value,
    open: (row) => editor.value?.showModal(row.id),
    isOpen: () => !!editor.value?.visible,
    beforeLeave: async () => !editor.value?.visible || !!(await editor.value.requestClose()),
  });
  const colors: Record<string, string> = {
    已提交: 'processing',
    已审核: 'blue',
    已财审: 'success',
    已确认: 'success',
    已退回: 'warning',
    已作废: 'default',
  };
  const numeric = new Set(['quantity', 'price', 'declarePrice', 'amount', 'feeAmount']);
  const headers = new Set(['number', 'kind', 'status', 'remark', 'createTime', 'updateTime']);
  const base = computed(() =>
    Object.keys(labels)
      .filter((key) => (!key.endsWith('Id') || key === 'departurePortId' || key === 'arrivalPortId')
        && !['attachments', 'allocations', 'invoiceLines', 'invoiceItems'].includes(key) && view(key))
      .map((key) => ({
        title: labels[key],
        dataIndex: key.replace(/PortId$/, 'PortName'),
        width: ['goods', 'sourceNumber', 'number', 'expenseNumber', 'remark', 'reason'].includes(key) ? 220 : 136,
        ellipsis: true,
        headerQuery: headers.has(key) ? true : 'resize',
      }))
  );
  const columnKey = computed(() => base.value.map((c) => c.dataIndex).join(','));
  const columns = ref([...base.value]);
  const arranged = () => company.value?.arranged ?? columns.value;
  const {
    settings, columns: displayColumns, visible: referenceVisible, changed: referenceSettingsChanged,
  } = usePartyTable(
    () => columns.value, arranged, () => references.value,
    () => company.value?.referencesReady === true
  );
  const references = useTradeListReferences(
    () => rows.value,
    (key) => !loading.value && can('query') && !failed.value && referenceVisible(key)
  );
  function setColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (c) => base.value.some((item) => item.dataIndex === c.dataIndex));
  }
  let sequence = 0;
  async function load(params: FeeQuery) {
    if (!can('query')) return;
    const ticket = ++sequence;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const result = await api.page(params);
      if (ticket !== sequence || !isCurrentSession(session) || !can('query')) return;
      rows.value = result.list;
      total.value = result.total;
      applied.value = params;
    } catch {
      if (ticket === sequence) {
        failed.value = true;
        rows.value = [];
        total.value = 0;
        applied.value = undefined;
      }
    } finally {
      if (ticket === sequence) loading.value = false;
    }
  }
  function search() {
    query.pageNum = 1;
    void load({ ...query });
  }
  function reset() {
    const size = query.pageSize;
    Object.keys(query).forEach((k) => Reflect.deleteProperty(query, k));
    Object.assign(query, { pageNum: 1, pageSize: size, kind: '' });
    filters.value = {};
    search();
  }
  function page(current: number, size: number) {
    query.pageNum = current;
    query.pageSize = size;
    void load({ ...applied.value, pageNum: current, pageSize: size });
  }
  function refresh() {
    return load({ ...(applied.value ?? query) });
  }
  async function refreshSaved(id?: Id) {
    if (!id) return refresh();
    // 新建记录在当前筛选和分页内才定位。慢请求不能覆盖新的查询或已经切换的单据。
    await list.refreshAfterSave(async () => {
      const pending = refresh();
      const ticket = sequence;
      await pending;
      return ticket === sequence && !failed.value && can('query') && editor.value?.recordId === id;
    }, id);
  }
  async function history() {
    if (!list.single || blocked.value) return;
    const session = captureSession();
    const id = list.single.id;
    const data = await api.history(id);
    if (!isCurrentSession(session) || id !== list.single?.id || !can('history')) return;
    events.value = data;
    historyOpen.value = true;
  }
  async function exportExcel() {
    if (!can('export') || !applied.value || blocked.value) return;
    exporting.value = true;
    try {
      await api.exportExcel(applied.value);
    } finally {
      exporting.value = false;
    }
  }
  watch(
    [() => can('query'), columnKey],
    ([allowed]) => {
      ++sequence;
      columns.value = [...base.value];
      rows.value = [];
      total.value = 0;
      historyOpen.value = false;
      applied.value = undefined;
      if (allowed) search();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    ++sequence;
  });
</script>
