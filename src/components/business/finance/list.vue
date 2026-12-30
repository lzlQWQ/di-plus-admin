<template>
  <section v-if="can('query')" class="finance-list">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('status')" class="query-form-item">
          <a-radio-group v-model:value="query.status" aria-label="单据状态" button-style="solid" @change="search">
            <a-radio-button value="">全部</a-radio-button>
            <a-radio-button v-for="status in statuses" :key="status" :value="status">{{ states[status] }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="view('settled')" class="query-form-item">
          <a-select v-model:value="settlementFilter" class="type-filter" aria-label="结算状态" placeholder="结算状态" allow-clear @change="search">
            <a-select-option value="0">未结算</a-select-option>
            <a-select-option value="1">已结算</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item v-if="view('number')" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" placeholder="搜索单据编号" aria-label="单据编号" allow-clear :maxlength="100" />
        </a-form-item>
        <a-form-item v-if="meta.payable && view('partnerType')" class="query-form-item">
          <a-select
            v-model:value="query.partnerType"
            class="type-filter"
            aria-label="往来类型"
            placeholder="往来类型"
            allow-clear
            @change="changeType"
          >
            <a-select-option v-for="key in partnerTypes" :key="key" :value="key">{{ partnerNames[key] }}</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item v-if="view('partnerId') && view('partnerType')" class="query-form-item">
          <CommonSelect
            v-if="partnerType"
            :key="partnerType + epoch"
            v-model:value="query.partnerId"
            type="finance"
            :dropdown-match-select-width="false"
            :dropdown-style="{ maxWidth: 'min(640px, 90vw)' }"
            :params="partnerParams"
            remote-search
            :historical-labels="{}"
            class="reference"
            :placeholder="'搜索' + partnerNames[partnerType]"
            aria-label="往来对象"
            @change="search"
          />
          <a-input v-else class="reference" disabled placeholder="请先选择往来类型" aria-label="往来对象" />
        </a-form-item>
        <a-form-item v-if="view('currencyId')" class="query-form-item">
          <CommonSelect
            :key="epoch"
            v-model:value="query.currencyId"
            type="finance"
            :dropdown-match-select-width="false"
            :dropdown-style="{ maxWidth: 'min(640px, 90vw)' }"
            :params="currencyParams"
            remote-search
            class="currency"
            placeholder="币种"
            aria-label="币种"
            :historical-labels="{}"
            @change="search"
          />
        </a-form-item>
        <a-form-item v-if="view('accountId')" class="query-form-item">
          <CommonSelect
            :key="epoch"
            v-model:value="query.accountId"
            type="finance"
            :dropdown-match-select-width="false"
            :dropdown-style="{ maxWidth: 'min(640px, 90vw)' }"
            :params="accountParams"
            remote-search
            class="reference"
            :placeholder="titles.accountId"
            :aria-label="titles.accountId"
            :historical-labels="{}"
            @change="search"
          />
        </a-form-item>
        <a-form-item v-if="view('date')" class="query-form-item" label="开单日期">
          <a-range-picker v-model:value="dates" value-format="YYYY-MM-DD" @change="dateChange" />
        </a-form-item>
        <a-form-item v-if="(kind === 'prepayment' || kind === 'payout') && view('status')" class="query-form-item" label="付款提醒">
          <a-radio-group v-model:value="pool" @change="search">
            <a-radio-button value="">全部</a-radio-button>
            <a-radio-button value="pending">{{ kind === 'prepayment' ? '待预付' : '待付款' }}</a-radio-button>
            <a-radio-button v-if="view('dueDate')" value="due">已到期</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <FilterPins />
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button html-type="submit" type="primary" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <a-button v-if="searchable.length" type="link" :aria-expanded="expanded" @click="expanded = !expanded">
              动态筛选{{ activeCount ? '（' + activeCount + '）' : '' }} <UpOutlined v-if="expanded" /><DownOutlined v-else />
            </a-button>
            <FilterSettings :base="baseFilters" @apply="applyDefaults" />
          </a-space>
        </a-form-item>
      </a-row>
      <FieldFilters v-show="expanded" inline-pins @change="query.extensionFilter = $event" />
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canCreate" type="primary" :disabled="blocked" @click="create()"><PlusOutlined />新建</a-button>
          <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button v-if="canCreate" :disabled="blocked || !list.single" @click="create(list.single)">复制新增</a-button>
          <a-button
            v-for="op in operations"
            :key="op"
            :danger="['void', 'reverse', 'unsettle'].includes(op)"
            :disabled="!canExecute(op)"
            :title="hint(op)"
            @click="execute(op)"
            >{{ actions[op] }}</a-button
          >
          <PayableReview v-if="meta.payable && kind !== 'payableopening'" :kind="kind" :targets="list.targets" :blocked="blocked || editing"
            :refresh-after-save="afterSave" @reload-list="refresh" />
          <ReceivableReview
            v-if="receivableKinds.includes(kind)"
            :kind="kind"
            :targets="list.targets"
            :blocked="blocked || editing"
            @reload-list="refresh"
            @generate="editor?.showModal(undefined, false, $event)"
          />
          <a-button v-if="canHistory" :disabled="blocked || !list.single" :loading="historyLoading" @click="history">变更记录</a-button>
          <a-button
            v-if="imageFields.length"
            v-privilege="meta.permission + 'import'"
            :disabled="blocked || editing || opening"
            @click="evidenceOpen = true"
            >预传导入凭据</a-button
          >
          <a-button v-if="canImport" v-privilege="meta.permission + 'import'" :disabled="blocked || editing" :loading="opening" @click="openImport"
            >导入</a-button
          >
          <a-button
            v-if="can('export')"
            v-privilege="meta.permission + 'export'"
            :disabled="blocked || !applied"
            :loading="exporting"
            @click="exportExcel"
            >导出</a-button
          >
          <CompanyTools
            ref="company"
            :module="meta.resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="editing || busy"
            inline-values
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="columnKey"
            :table-id="meta.tableId"
            :model-value="settings"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" message="加载失败，请刷新重试" type="error" show-icon />
      <RecordTable
        v-else
        v-bind="list.table"
        :empty-hint="emptyHints[kind]"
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
          <a-tag v-else-if="column.dataIndex === 'status' && states[text]" :color="colors[text]">{{ states[text] }}</a-tag>
          <template v-else-if="column.dataIndex === 'settled'">
            <a-tag v-if="text === 'true'" color="success">{{ settlementLabel(text) }}</a-tag>
            <span v-else>{{ settlementLabel(text) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'partnerType'">{{ partnerNames[text] || '—' }}</template>
          <template v-else-if="column.dataIndex === 'partnerName'">{{ view('partnerId', record.partnerType) ? text || '—' : '—' }}</template>
          <template v-else-if="expenseColumns.has(column.dataIndex)">{{
            view(expenseColumns.get(column.dataIndex) ?? '', record.partnerType) ? text || '—' : '—'
          }}</template>
          <span v-else-if="column.dataIndex === 'balance' && !view('balance', record.partnerType)">—</span>
          <span v-else-if="numeric.has(column.dataIndex)" class="decimal">{{ displayDecimal(text) }}</span>
          <template v-else-if="auditKeys.includes(column.dataIndex) || (meta.reviewKeys.includes(column.dataIndex) && column.dataIndex.endsWith('Time'))">{{ auditTime(text) }}</template>
          <template v-else-if="baseKeys.has(column.dataIndex)">{{ text || '—' }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <div class="record-count">
          <span>已选 {{ list.selected.length }} 条</span>
          <span v-if="statusSummary && !loading" class="status-summary">本页 · {{ statusSummary }}</span>
        </div>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :disabled="loading || busy"
          show-less-items
          show-size-changer
          show-quick-jumper
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="page"
        />
      </div>
    </a-card>
    <FinanceForm ref="editor" :kind="kind" :navigation="list.navigation" @reload-list="afterSave" />
    <RecordPanel
      v-if="evidenceOpen && imageFields.length"
      :open="evidenceOpen"
      :busy="!!pendingImage"
      :dialog-width="650"
      title="预传导入凭据"
      :dirty="false"
      @close="evidenceOpen = false"
    >
      <div class="evidence-import">
        <span
          >按模板列分别上传图片，将下方文件名（含扩展名）原样填入表格。仅本人上传、尚未绑定且同列唯一的文件名可用。请为不同单据的图片分别命名。</span
        >
        <section v-for="key in imageFields" :key="key">
          <a-space wrap>
            <strong>{{ titles[key] }}</strong>
            <FileUpload
              single-slot
              list-type="text"
              button-text="上传图片"
              accept=".png,.jpg,.jpeg,.webp"
              :max-size="10"
              :max-upload-size="1"
              :disabled="!!pendingImage"
              :upload-handler="preparers[key]"
            />
            <span v-if="pendingImage === key">正在上传…</span>
          </a-space>
          <div v-for="name in prepared[key]" :key="name" class="prepared-name">{{ name }}</div>
        </section>
        <span>每张图片须小于 10 MB，支持 JPG、PNG 和 WebP。上传只暂存图片，导入成功后才与单据关联。</span>
      </div>
      <template #footer>
        <a-space wrap>
          <a-button :disabled="!!pendingImage" @click="evidenceOpen = false">关闭</a-button>
          <a-button
            :disabled="!!pendingImage || blocked"
            type="primary"
            @click="
              evidenceOpen = false;
              openImport();
            "
            >继续导入表格</a-button
          >
        </a-space>
      </template>
    </RecordPanel>
    <ExcelImport
      v-if="canImport"
      :key="epoch"
      ref="importRef"
      :title="meta.title + '导入'"
      :guidance="importHint"
      :columns="importColumns"
      :api="api.importer"
      @success="afterImport"
    >
      <template #editor="{ value, disabled, update }">
        <a-textarea :value="value" :disabled="disabled" :auto-size="{ minRows: 2, maxRows: 6 }" @update:value="update" />
      </template>
    </ExcelImport>
    <a-modal v-model:open="historyOpen" title="变更记录 · 最近 100 次操作" :footer="null">
      <a-list :data-source="events" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }" size="small">
        <template #renderItem="{ item }"
          ><a-list-item
            ><strong>{{ item.operation }}</strong
            ><span class="event-time">{{ auditTime(item.occurTime) }}</span></a-list-item
          ></template
        >
      </a-list>
    </a-modal>
  </section>
</template>
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { DownOutlined, UpOutlined, SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useRecordList, runRecordBatch } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { usePartyTable } from '/@/components/business/partner/party-fields';
  import { useDocumentReferences } from '/@/components/business/finance/document-references';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import { provideDesign } from '/@/components/business/design/page-design';

  import {
    expenseLinks,
    expenseImages,
    type ExpenseImage,
    financeApi,
    type Kind,
    type Action,
    type Query,
    type FinanceImport,
    type FinanceDocument,
  } from '/@/api/business/finance/finance-api';
  import {
    actions,
    operations as allOperations,
    colors,
    fromStatus,
    states,
    partnerNames,
    numeric,
    labelKey,
    settlementLabel,
    originNames,
    auditKeys,
    auditTime,
    useFinanceAccess,
    expenseKeys,
    evidenceIssue,
  } from '/@/api/business/finance/finance-model';
  import ReceivableReview from '/@/components/business/finance/components/receivable-review.vue';
  import { receivableKinds } from '/@/api/business/finance/finance-model';
  import PayableReview from '/@/components/business/finance/payable-review.vue';
  import FinanceForm from '/@/components/business/finance/form.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';

  import { errorReporter } from '/@/lib/error-reporter';

  const props = defineProps<{ kind: Kind }>();
  const emptyHints: Record<Kind, string> = {
    payableopening: '同一供应商或加工厂、同一币种只能有一笔已过账期初',
    payableadjust: '应付调增记正数，调减记负数，每行注明原因',
    payableexpense: '补运费和质量扣款可分别按正负金额核对',
    receivableopening: '同一客户、同一币种只能有一笔已过账期初',
    advance: '销售订单分期预收可在待预收池核对剩余额度',
    prepayment: '预付额度按采购单或加工单核算，草稿也占用额度',
    receivableadjust: '客户应收调增记正数，调减记负数，每行注明原因',
    receivableexpense: '客户异常费用可按往来单位和业务日期核对',
    receivablestatement: '对账来源为同一客户已过账的销售出库和退货明细',
    payablestatement: '对账来源为已过账且有剩余额度的应付或外协结算',
    receipt: '收款来源须已过账、同客户同币种且有可用余额',
    payout: '付款来源须已过账、同往来方同币种且有可用余额',
  };
  const kind = props.kind;
  const user = useUserStore();
  const api = financeApi(kind);
  const { meta, view, can, partners, missing, allowed, authorized, write, canPick } = useFinanceAccess(kind);
  const titles = meta.fieldTitles;
  const canCreate = computed(() => can('add'));
  const { searchable, activeCount, filters, schema } = provideDesign(meta.resource, true);
  const expanded = ref(false);
  const epoch = ref(0);
  const statuses = Object.keys(states);
  const query = reactive<Query>({ pageNum: 1, pageSize: PAGE_SIZE, status: '' });
  const pool = ref('');
  const settlementFilter = ref<'0' | '1'>();
  const dates = ref<[string, string] | null>();
  const partnerTypes = computed(() => (view('partnerId') ? partners() : ['SUPPLIER', 'FACTORY']));
  const partnerType = computed(() => (meta.payable ? query.partnerType : 'CUSTOMER'));
  const partnerParams = computed(() => ({ financeKind: kind, financeField: 'partnerId' as const, partnerType: partnerType.value, filter: true }));
  const currencyParams = { financeKind: kind, financeField: 'currencyId' as const, filter: true };
  const accountParams = { financeKind: kind, financeField: 'accountId' as const, filter: true };
  function changeType() {
    query.partnerId = undefined;
    search();
  }
  function dateChange(_: unknown, values?: (string | null)[] | null) {
    dates.value = values?.[0] && values[1] ? [values[0], values[1]] : null;
    search();
  }
  const baseFilters = computed(() => {
    const values: Record<string, string> = {};
    if (view('date') && dates.value) [values.startDate, values.endDate] = dates.value;
    if (view('status') && query.status) values.status = query.status;
    if (view('number') && query.keyword) values.keyword = query.keyword;
    return values;
  });
  function applyDefaults(base: Record<string, string>) {
    settlementFilter.value = undefined;
    query.status = view('status') && statuses.includes(base.status) ? base.status : '';
    query.keyword = view('number') ? base.keyword || '' : '';
    dates.value = view('date') && base.startDate && base.endDate ? [base.startDate, base.endDate] : null;
    Object.assign(query, {
      partnerType: undefined,
      partnerId: undefined,
      currencyId: undefined,
      accountId: undefined,
      headerFilters: undefined,
      headerSort: undefined,
    });
    search();
  }
  function reset() {
    pool.value = '';
    filters.value = {};
    query.extensionFilter = undefined;
    expanded.value = false;
    applyDefaults({});
  }

  const rows = ref<FinanceDocument[]>([]),
    total = ref(0),
    loading = ref(false),
    failed = ref(false),
    busy = ref(false);
  const company = ref<InstanceType<typeof CompanyTools>>();
  const editor = ref<InstanceType<typeof FinanceForm>>();
  const editing = computed(() => !!editor.value?.visible);
  const blocked = computed(() => !!(busy.value || loading.value || editor.value?.busy || !can('query')));
  const list = useRecordList<FinanceDocument>(() => rows.value, {
    disabled: () => blocked.value,
    open: (row) => (company.value ? company.value.detail(row.id, () => editor.value?.showModal(row.id)) : editor.value?.showModal(row.id)),
    isOpen: () => !!editor.value?.visible,
    beforeLeave: () => leave(),
  });
  const statusSummary = computed(() =>
    view('status')
      ? statuses
          .flatMap((status) => {
            const count = rows.value.filter((r) => r.status === status).length;
            return count ? [states[status] + ' ' + count] : [];
          })
          .join('　')
      : ''
  );
  async function leave() {
    return !editor.value?.visible || !!(await editor.value.requestClose());
  }
  async function create(row?: FinanceDocument) {
    const session = captureSession();
    if (blocked.value || !canCreate.value || !(await leave()) || !isCurrentSession(session) || !canCreate.value) return;
    await editor.value?.showModal(row?.id, !!row);
  }

  const operations = computed(() => allOperations.filter((op) => authorized(op)));
  function canExecute(op: Action) {
    return !blocked.value && !editing.value && list.targets.length > 0 && list.targets.every((row) => allowed(row, op));
  }
  function hint(op: Action) {
    if (editing.value) return '请先关闭详情';
    if (meta.statement && list.targets.some((row) => row.status === 'POSTED' && row.settled === 'true') && (op === 'settle' || op === 'reverse')) {
      return op === 'reverse' ? '请先撤销结算，再冲销' : '已结算单据不能重复结算';
    }
    if (op === 'unsettle' && list.targets.some((row) => row.settled !== 'true')) return '请选择已结算的对账单';
    if (list.targets.some((row) => row.status === fromStatus[op] && !allowed(row, op))) return '请检查来源档案及其查看权限';
    if (!canExecute(op)) return '请选择' + states[fromStatus[op]] + '单据';
    if (op === 'post' && meta.prepayment) return '过账减少应付余额，之后可按需抵扣。仅登记内部往来，不向银行付款';
    if (op === 'post' && meta.payment) return '过账即核销来源单据，仅记内部往来，不发起收付款';
    if (op === 'settle') return '结算后可用于核销';
    if (op === 'unsettle') return '如已被占用，请先解除核销或草稿占用';
    if (op === 'post' || op === 'reverse') return '仅变更内部往来余额，不发起收付款';
  }
  async function execute(op: Action) {
    if (!canExecute(op)) return;
    const token = generation;
    const session = captureSession();
    await runRecordBatch({
      action: actions[op],
      rows: list.targets,
      busy,
      label: (row) =>
        [
          view('number') && row.number,
          view('partnerId', row.partnerType) && row.partnerName,
          view('currencyId') && row.currencyName,
          view('totalAmount') && row.totalAmount != null && displayDecimal(row.totalAmount),
        ]
          .filter(Boolean)
          .join(' · ') || meta.title,
      execute: (row) => {
        if (generation !== token || !isCurrentSession(session) || !allowed(row, op)) throw new Error('列表或权限已变化');
        return api.transition(op, row);
      },
      refresh,
    });
  }

  const canHistory = computed(() => user.hasPermission('support:dataChangeLog:query') && view('status'));
  const historyOpen = ref(false),
    historyLoading = ref(false);
  const events = ref<{ occurTime: string; operation: string }[]>([]);
  async function history() {
    const id = list.single?.id;
    if (!id || blocked.value || historyLoading.value || !canHistory.value) return;
    const session = captureSession(),
      token = generation;
    historyLoading.value = true;
    try {
      const { data } = await api.history(id);
      if (token !== generation || !isCurrentSession(session) || list.single?.id !== id || !canHistory.value) return;
      events.value = data;
      historyOpen.value = true;
    } catch {
      // 统一请求层展示失败原因，不复用上次的日志。
      events.value = [];
    } finally {
      historyLoading.value = false;
    }
  }

  const expenseColumns = new Map(expenseKeys.map((key) => [labelKey(key), key]));
  const order = [
    'number',
    'status',
    ...(meta.statement ? ['settled'] : []),
    'date',
    'partnerType',
    'partnerId',
    'currencyId',
    'totalAmount',
    'exchangeRate',
    'baseAmount',
    'balance',
    ...(meta.account ? ['accountId', 'receiptNo'] : []),
    ...(kind === 'advance' ? ['advanceSalesId', 'contractNo'] : []),
    ...meta.headers.filter((key) => expenseKeys.includes(key)),
    'remark',
    ...meta.reviewKeys,
    ...auditKeys,
  ];
  const widths: Record<string, number> = {
    number: 222,
    status: 104,
    settled: 112,
    date: 132,
    partnerType: 120,
    currencyId: 136,
    remark: 220,
    receiptNo: 192,
  };
  const baseColumns = computed(() =>
    order
      .filter((key) => view(key))
      .map((key) => ({
        title: titles[key],
        dataIndex: labelKey(key),
        width: widths[key] ?? (key.endsWith('Id') ? 216 : key.endsWith('Time') ? 178 : 168),
        align: numeric.has(key) ? 'right' : 'left',
        ellipsis: true,
        headerQuery: key.endsWith('Id') || key === 'balance' || key === 'contractNo' || key === 'settled' || expenseKeys.includes(key) ? 'resize' : true,
      }))
  );
  const baseKeys = computed(() => new Set(baseColumns.value.map((column) => column.dataIndex)));
  const columnKey = computed(() => Array.from(baseKeys.value).join(','));
  const columns = ref([...baseColumns.value]);
  const arranged = () => company.value?.arranged ?? columns.value;
  const {
    settings, columns: displayColumns, visible: referenceVisible, changed: referenceSettingsChanged,
  } = usePartyTable(
    () => columns.value, arranged, () => references.value,
    () => company.value?.referencesReady === true
  );
  const references = useDocumentReferences(
    () => rows.value,
    (field) => can('query') && !loading.value && !failed.value && referenceVisible(labelKey(field)),
    view
  );
  function setColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (column) => baseKeys.value.has(column.dataIndex));
  }

  const importRef = ref<{ open(): void }>();
  const importColumns = ref<ExcelImportColumn<FinanceImport>[]>([]);
  const importHint = computed(() => {
    if (meta.linked) {
      const types = meta.originTypes
        .filter((code) => partners().some((partner) => canPick(code, partner, true)))
        .map((code) => originNames[code] + '（' + code + '）')
        .join('、');
      return '来源类型填写代码，来源编号按选单结果填' + (meta.statement ? '单号或单号#行序' : '单号') + '。可选来源为' + types + '。' + meta.hint;
    }
    if (kind !== 'payableexpense') return;
    const has = (field: string) => importColumns.value.some((col) => col.field === field);
    return [
      expenseLinks.some(has) ? '来源填写同一往来对象的业务单号。' : '',
      expenseImages.some(has) ? '需带图片时，先点「预传导入凭据」，按列填写本人未绑定图片的唯一文件名，含扩展名。' : '',
    ].join('');
  });
  const opening = ref(false),
    exporting = ref(false);
  const canImport = computed(() => can('import') && canCreate.value && !missing().length);
  const imageFields = computed(() =>
    meta.headers.includes('imageFileId1') && canImport.value && user.hasPermission('support:file:upload') ? expenseImages.filter((key) => write(key, true)) : []
  );
  const evidenceOpen = ref(false);
  const pendingImage = ref<ExpenseImage>();
  const preparers = {
    imageFileId1: (file: File) => prepareImage('imageFileId1', file),
    imageFileId2: (file: File) => prepareImage('imageFileId2', file),
  };
  const prepared = ref<Record<ExpenseImage, string[]>>({ imageFileId1: [], imageFileId2: [] });
  async function prepareImage(key: ExpenseImage, file: File) {
    if (!evidenceOpen.value || pendingImage.value || !imageFields.value.includes(key)) return;
    const issue = evidenceIssue(file);
    if (issue || prepared.value[key].includes(file.name)) {
      message.warning(issue || '同列已上传同名图片，请先重命名');
      return;
    }
    const token = epoch.value,
      session = captureSession();
    pendingImage.value = key;
    try {
      const { data } = await api.uploadEvidence(key, file);
      if (!data?.fileName) throw new Error('未返回凭据文件名');
      if (token === epoch.value && isCurrentSession(session) && imageFields.value.includes(key)) prepared.value[key].push(data.fileName);
    } finally {
      if (token === epoch.value) pendingImage.value = undefined;
    }
  }
  function afterImport() {
    prepared.value = { imageFileId1: [], imageFileId2: [] };
    search();
  }
  async function openImport() {
    if (!canImport.value || blocked.value || editing.value || opening.value) return;
    const session = captureSession(),
      token = epoch.value;
    opening.value = true;
    try {
      const { data } = await api.columns();
      if (token !== epoch.value || !isCurrentSession(session) || !canImport.value) return;
      importColumns.value = data.map((col) =>
        ['extensions', 'rowExtensions', 'reason', 'remark'].includes(col.field)
          ? { ...col, editor: 'slot', width: 280 }
          : expenseKeys.includes(col.field)
          ? { ...col, width: 220 }
          : col
      );
      await nextTick();
      if (token === epoch.value && isCurrentSession(session) && canImport.value && !blocked.value && !editing.value) importRef.value?.open();
    } catch {
      errorReporter.captureError(new Error('财务导入列读取失败'));
    } finally {
      opening.value = false;
    }
  }
  async function exportExcel() {
    if (!applied.value || blocked.value || exporting.value || !can('export')) return;
    exporting.value = true;
    try {
      await api.exportExcel({ ...applied.value, pageNum: 1, pageSize: query.pageSize });
    } catch {
      errorReporter.captureError(new Error('财务单据导出失败'));
    } finally {
      exporting.value = false;
    }
  }
  // 翻页和导出始终使用已执行的条件，不提交尚未查询的输入。
  function conditions() {
    const type = view('partnerType') ? partnerType.value : undefined;
    const headerFilters =
      query.headerFilters?.filter((item) => item.field !== 'settled' && baseKeys.value.has(item.field)).map((item) => ({ ...item })) ?? [];
    if (view('settled') && settlementFilter.value) headerFilters.push({ field: 'settled', value: settlementFilter.value });
    return {
      pendingOnly: view('status') && pool.value === 'pending' || undefined,
      dueOnly: view('status') && view('dueDate') && pool.value === 'due' || undefined,
      status: view('status') ? query.status || undefined : undefined,
      keyword: view('number') ? query.keyword || undefined : undefined,
      startDate: view('date') ? dates.value?.[0] : undefined,
      endDate: view('date') ? dates.value?.[1] : undefined,
      partnerType: meta.payable || query.partnerId ? type : undefined,
      partnerId: type && view('partnerId', type) ? query.partnerId : undefined,
      currencyId: view('currencyId') ? query.currencyId : undefined,
      accountId: view('accountId') ? query.accountId : undefined,
      extensionFilter: query.extensionFilter,
      headerFilters: headerFilters.length ? headerFilters : undefined,
      headerSort: query.headerSort && baseKeys.value.has(query.headerSort.field) ? { ...query.headerSort } : undefined,
    };
  }
  let generation = 0;
  const applied = ref<ReturnType<typeof conditions>>();
  function search() {
    query.pageNum = 1;
    list.clear();
    list.locate(undefined);
    void load(conditions());
  }
  function afterSave(id?: FinanceDocument['id']) {
    return list.refreshAfterSave(refresh, id);
  }
  function refresh() {
    return load(applied.value ?? conditions());
  }
  function page(num: number, size: number) {
    query.pageNum = query.pageSize === size ? num : 1;
    query.pageSize = size;
    list.clear();
    list.locate(undefined);
    void refresh();
  }
  async function load(params: ReturnType<typeof conditions>) {
    const token = ++generation,
      session = captureSession();
    historyOpen.value = false;
    events.value = [];
    if (!can('query')) {
      loading.value = false;
      return;
    }
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.page({ ...params, pageNum: query.pageNum, pageSize: query.pageSize });
      if (generation !== token || !isCurrentSession(session) || !can('query')) return;
      total.value = Number(data.total);
      const lastPage = Math.max(1, Math.ceil(total.value / query.pageSize));
      if (query.pageNum > lastPage) {
        query.pageNum = lastPage;
        await load(params);
        return;
      }
      rows.value = data.list;
      applied.value = params;
    } catch {
      if (generation !== token || !isCurrentSession(session)) return;
      rows.value = [];
      total.value = 0;
      applied.value = undefined;
      failed.value = true;
    } finally {
      if (generation === token) loading.value = false;
    }
  }
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query'), columnKey],
    () => {
      epoch.value++;
      evidenceOpen.value = false;
      pendingImage.value = undefined;
      prepared.value = { imageFileId1: [], imageFileId2: [] };
      columns.value = [...baseColumns.value];
      applied.value = undefined;
      rows.value = [];
      total.value = 0;
      events.value = [];
      reset();
    },
    { immediate: true }
  );
  watch(
    () => schema.value?.revision,
    (current, previous) => {
      if (previous != null && previous !== current) search();
    }
  );
  onBeforeUnmount(() => {
    generation++;
    epoch.value++;
  });
</script>
<style scoped>
  .evidence-import {
    display: grid;
    gap: 16px;
    line-height: 1.65;
    color: var(--di-secondary);
  }
  .evidence-import section {
    display: grid;
    gap: 8px;
    color: var(--di-text);
    padding: 12px;
    border: 1px solid var(--di-line);
    border-radius: 6px;
  }
  .prepared-name {
    overflow-wrap: anywhere;
    user-select: all;
  }
  .finance-list {
    min-width: 0;
    container-type: inline-size;
  }
  .type-filter,
  .currency,
  .reference {
    min-width: 132px;
    max-width: 100%;
  }
  .reference {
    width: 210px;
    max-width: 100%;
  }
  .query-form-item :deep(.ant-picker-range) {
    width: 258px;
    max-width: 100%;
    min-width: 0;
  }
  .query-form-item :deep(.ant-radio-group) {
    display: flex;
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .decimal,
  .event-time,
  .status-summary {
    font-variant-numeric: tabular-nums;
  }
  .event-time,
  .status-summary {
    color: var(--di-secondary);
  }
  .record-count {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 16px;
  }
  .status-summary {
    padding-inline-start: 16px;
    border-inline-start: 1px solid var(--di-line);
  }
  @container (max-width: 1024px) {
    .status-summary {
      display: none;
    }
  }
  @container (max-width: 540px) {
    .query-form-item :deep(.ant-radio-button-wrapper) {
      padding-inline: 8px;
    }
  }
  @container (max-width: 520px) {
    /* 停靠单据时查询和批量操作均会换行，给表体与两行分页留出空间。 */
    .finance-list > .query-form {
      max-height: clamp(144px, 22dvh, 268px);
    }
    .table-btn-block > .table-operate-block {
      max-height: 152px;
    }
  }
</style>
