<template>
  <section v-if="permitted('query')" class="stock-list">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('status')" class="query-form-item">
          <a-radio-group v-model:value="query.status" aria-label="单据状态" button-style="solid" @change="search">
            <a-radio-button value="">全部</a-radio-button>
            <a-radio-button v-for="status in statuses" :key="status" :value="status">{{ states[status] }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="view('number')" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" :placeholder="view('mpsLineId') ? '单据编号 / 制单号' : '搜索单据编号'" aria-label="单据编号" allow-clear :maxlength="100" />
        </a-form-item>
        <a-form-item v-if="view('warehouseId')" class="query-form-item">
          <EntryField
            :kind="kind"
            field="warehouseId"
            warehouse-filter
            :row="criteria"
            :label="fieldTitle('warehouseId')"
            class="reference"
            @change="selectWarehouse"
          />
        </a-form-item>
        <a-form-item v-if="view('date')" class="query-form-item" label="业务日期">
          <a-range-picker v-model:value="dates" value-format="YYYY-MM-DD" @change="dateChange" />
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
          <ReceiptReview
            v-if="kind === 'selfin'"
            :kind="kind"
            :rows="list.targets"
            :disabled="blocked || editing"
            @saved="refresh"
          />
          <a-button
            v-if="target"
            :disabled="blocked || editing || !!transferIssue(list.targets)"
            :title="transferIssue(list.targets) || '按可用余量生成草稿，核对后再保存'"
            @click="transfer(list.targets)"
            >{{ target.label }}</a-button
          >
          <a-space v-if="frameAction">
            <a-input v-if="frameAction === 'pack'" v-model:value="frameCode" aria-label="待装辅料框码" :maxlength="100"
              :disabled="blocked || editing" placeholder="扫描辅料框码" allow-clear @press-enter="bindFrame" />
            <a-button :disabled="blocked || editing || (frameAction === 'pack' && !frameCode.trim())" @click="bindFrame">
              {{ frameAction === 'pack' ? '装框' : '清框' }}
            </a-button>
          </a-space>
          <RollLabels v-if="kind === 'roll' && canPrintRoll()" :document-row="list.single" :disabled="blocked || editing" />
          <CountSheet v-if="kind === 'count'" :document-row="list.single" :disabled="blocked || editing" @saved="refresh" />
          <AllocationRatios
            v-if="kind === 'allocate'"
            ref="ratios"
            :rows="list.targets"
            :disabled="blocked || editing"
            @saved="refreshSaved"
          />
          <DispatchActions
            v-if="kind === 'allocate' || kind === 'sale'"
            :kind="kind"
            :rows="list.targets"
            :disabled="blocked || editing"
            @saved="refresh"
          />
          <a-button
            v-for="op in operations"
            :key="op"
            :danger="['void', 'reverse', 'delete', 'close'].includes(op)"
            :disabled="!canExecute(op)"
            :title="hint(op)"
            @click="execute(op)"
            >{{ actions[op] }}</a-button
          >
          <SettlementForm
            v-if="kind === 'sale'"
            group="sale"
            :document-row="list.single"
            :disabled="blocked || editing"
            @reload-list="refresh"
          />
          <a-button v-if="view('status')" :disabled="blocked || !list.single" :loading="historyLoading" @click="history">变更记录</a-button>
          <StockExcel v-if="applied" :kind="kind" :query="applied" :disabled="blocked || editing" @success="search" />
          <CompanyTools
            ref="company"
            :module="meta.resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            inline-values
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="columnKey"
            :table-id="meta.tableId"
            :model-value="columns"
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
        :columns="personalListColumns"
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
          <a-tag v-else-if="column.dataIndex === 'status' && states[text]" :color="statusColors[text]">{{ states[text] }}</a-tag>
          <span v-else-if="saleResults.includes(column.dataIndex)">{{ text === 'true' ? '是' : text === 'false' ? '否' : '—' }}</span>
          <span v-else-if="numeric.has(column.dataIndex)" class="decimal">{{ displayDecimal(text) }}</span>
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
    <StockForm ref="editor" :kind="kind" :ids="ids" @saved="refreshSaved" @transfer="transfer([$event])" />
    <StockForm v-if="target && transferring" ref="destination" :kind="target.kind" @saved="refreshSaved()" />
    <a-modal v-model:open="historyOpen" title="变更记录 · 最近 100 次操作" :footer="null">
      <a-list :data-source="events" :pagination="{ pageSize: PAGE_SIZE, showSizeChanger: false }" size="small">
        <template #renderItem="{ item }"
          ><a-list-item
            ><strong>{{ item.operation }}</strong
            ><span class="event-time">{{ item.occurTime }}</span></a-list-item
          ></template
        >
      </a-list>
    </a-modal>
  </section>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { DownOutlined, UpOutlined, SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useRecordList, runRecordBatch } from '/@/components/framework/record-list';
  import SettlementForm from '/@/components/business/finance/settlement/form.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { useStockReferences } from './stock-references';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import {
    stockApi,
    canReadFrame,
    frameApi,
    canView,
    can,
    allowed,
    configs,
    captions,
    states,
    actions,
    numeric,
    labelKey,
    type DocumentRow,
    type Kind,
    type Line,
    type Option,
  } from '/@/api/business/stock/stock-api';
  import StockForm from '/@/components/business/stock/form.vue';
  import StockExcel from '/@/components/business/stock/StockExcel.vue';
  import EntryField from '/@/components/business/stock/components/entry-field.vue';
  import ReceiptReview from '/@/components/business/stock/components/receipt-review.vue';

  import RollLabels from '/@/components/business/stock/components/roll-labels.vue';
  import CountSheet from '/@/components/business/stock/components/count-sheet.vue';
  import AllocationRatios from '/@/components/business/stock/components/allocation-ratios.vue';
  import DispatchActions from '/@/components/business/stock/components/dispatch-actions.vue';
  import { saleResults, transitionTransfers } from '/@/api/business/stock/stock-api';
  import { impactUnavailable, reverseImpact } from './reverse-impact';
  import { canCreateStock, canPrintRoll, transferTarget, transferIssue } from '/@/components/business/stock/document-permissions';

  const props = defineProps<{ kind: Kind }>();
  const emptyHints: Partial<Record<Kind, string>> = {
    allocate: '配货单按客户和仓库记录成品批次的预留数量',
    factoryreject: '次品退厂单关联原外协入库的成品批次',
    frame: '装框记录关联同仓同库位的辅料批次和唯一码',
    salereturn: '客户退货单关联原销售出库明细和可退数量',
    toolin: '工具入库单按仓库登记工具和入库数量',
    toolout: '工具出库单关联本仓可用的工具批次',
    tooltransfer: '工具调拨单记录原仓批次和调入仓库',
    toolcount: '工具盘点单按本仓工具批次核对账面量与实盘量',
    consumein: '易耗品入库单按仓库登记易耗品和入库数量',
    consumeout: '易耗品出库单关联本仓可用的易耗品批次',
    consumetransfer: '易耗品调拨单记录原仓批次和调入仓库',
    consumecount: '易耗品盘点单按本仓批次核对账面量与实盘量',
  };
  const kind = props.kind,
    meta = configs[kind],
    api = stockApi(kind),
    user = useUserStore();
  const view = (field: string) => canView(kind, field);
  const permitted = (op: string) => can(kind, op);
  const canCreate = computed(() => canCreateStock(kind));
  const { searchable, activeCount, filters, schema } = provideDesign(meta.resource, true);
  const expanded = ref(false);
  const statuses = Object.keys(states).filter(
    (s) => (meta.posting || s !== 'POSTED') && (kind === 'allocate' || s !== 'CLOSED') && (kind === 'count' || s !== 'SUBMITTED')
  );
  const statusColors: Record<string, string> = { DRAFT: 'gold', APPROVED: 'processing', POSTED: 'success', VOID: 'default' };
  const query = reactive({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    status: '',
    keyword: '',
    extensionFilter: undefined as string | undefined,
    headerFilters: undefined as HeaderQuery['headerFilters'],
    headerSort: undefined as HeaderQuery['headerSort'],
  });
  const dates = ref<[string, string] | null>();
  const criteria = ref<Line>({});
  function fieldTitle(field: string) {
    if (configs[kind].warehouseTransfer && field === 'warehouseId') return '调出仓库';
    if (kind === 'salereturn' && field === 'warehouseId') return '原出库仓库';
    if (field === 'totalQuantity')
      return ({ safety: '下限合计', count: '实盘合计', adjust: '调整合计' } as Record<string, string>)[kind] ?? captions[field];
    return captions[field];
  }
  function selectWarehouse(id?: string, option?: Option) {
    criteria.value = { warehouseId: id, warehouseName: option?.label };
    search();
  }
  function dateChange(_: unknown, values?: (string | null)[] | null) {
    dates.value = values?.[0] && values[1] ? [values[0], values[1]] : null;
    search();
  }
  const baseFilters = computed(() => {
    const values: Record<string, string> = {};
    if (view('date') && dates.value) [values.beginDate, values.endDate] = dates.value;
    if (view('status') && query.status) values.status = query.status;
    if (view('number') && query.keyword) values.keyword = query.keyword;
    return values;
  });
  function applyDefaults(base: Record<string, string>) {
    query.status = view('status') && statuses.includes(base.status) ? base.status : '';
    query.keyword = view('number') ? base.keyword || '' : '';
    dates.value = view('date') && base.beginDate && base.endDate ? [base.beginDate, base.endDate] : null;
    criteria.value = {};
    search();
  }
  function reset() {
    filters.value = {};
    query.extensionFilter = undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    expanded.value = false;
    applyDefaults({});
  }

  const rows = ref<DocumentRow[]>([]),
    total = ref(0),
    loading = ref(false),
    failed = ref(false),
    busy = ref(false);
  const company = ref<InstanceType<typeof CompanyTools>>();
  const editor = ref<InstanceType<typeof StockForm>>();
  const target = computed(() => transferTarget(kind));
  const transferring = ref(false);
  const destination = ref<InstanceType<typeof StockForm>>();
  const ids = computed(() => rows.value.flatMap((row) => (row.id ? [row.id] : [])));
  const ratios = ref<InstanceType<typeof AllocationRatios>>();
  const editing = computed(() => !!(editor.value?.visible || destination.value?.visible || ratios.value?.visible));
  import { useUsageLink } from '/@/components/business/product/usage-link';
  if (['selfin', 'allocate', 'sale', 'salereturn', 'factoryreject', 'otherout'].includes(kind)) useUsageLink(meta.resource, () => loading.value, async (id) => {
    if (blocked.value || editing.value || !editor.value) return false;
    list.clear();
    list.locate(id);
    await editor.value.open({ id });
  });
  const blocked = computed(() => !!(busy.value || loading.value || editor.value?.busy || destination.value?.busy || ratios.value?.busy || !permitted('query')));
  const list = useRecordList<DocumentRow>(() => rows.value, {
    disabled: () => blocked.value,
    open: (row) =>
      company.value
        ? company.value.detail(row.id, () => editor.value?.open({ id: row.id, ids: ids.value }))
        : editor.value?.open({ id: row.id, ids: ids.value }),
    isOpen: () => editing.value,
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
    if (ratios.value?.visible) return !!(await ratios.value.requestClose());
    if (destination.value?.visible) return !!(await destination.value.requestClose());
    return !editor.value?.visible || !!(await editor.value.requestClose());
  }
  async function transfer(rows: DocumentRow[]) {
    if (blocked.value || !target.value || transferIssue(rows)) return;
    const session = captureSession();
    const sources = rows.slice();
    busy.value = true;
    try {
      if (!(await leave()) || !isCurrentSession(session)) return;
      transferring.value = true;
      await nextTick();
      if (isCurrentSession(session) && target.value) await destination.value?.open({ sources });
    } finally {
      busy.value = false;
    }
  }
  async function create(row?: DocumentRow) {
    const session = captureSession();
    if (blocked.value || !canCreate.value || !(await leave()) || !isCurrentSession(session) || !canCreate.value) return;
    await editor.value?.open(row ? { id: row.id, copy: true } : {});
  }
  const operations = computed(() =>
    view('status')
      ? Object.keys(actions).filter(
          (op) => permitted(op) && (meta.posting || !['post', 'reverse'].includes(op)) && (kind === 'allocate' || !['close', 'reopen'].includes(op))
            && (op !== 'forceapprove' || ((kind === 'transfer' || kind === 'sale') && view('reason')))
            && (kind === 'count' || !['submit', 'withdraw'].includes(op))
            && (!['startcode', 'stopcode'].includes(op) || (view('barcodeState') && user.canEditField(meta.resource, 'barcodeState')))
        )
      : []
  );
  function transferBatch(op: string) {
    return kind === 'transfer' && list.targets.length > 1 && ['approve', 'post', 'reverse', 'void'].includes(op);
  }
  function canExecute(op: string) {
    if (transferBatch(op) && list.targets.length > 50) return false;
    // 凭图审核须在详情查看本单图片，列表不可绕过。
    if ((op === 'approve' || op === 'forceapprove') && list.targets.some((row) => row.receiptImage)) return false;
    return !blocked.value && !editing.value && list.targets.length > 0 && list.targets.every((row) => allowed(kind, row, op));
  }
  const reasons: Record<string, string> = {
    submit: '盘点草稿',
    withdraw: '已提交盘点单',
    approve: kind === 'count' ? '已提交盘点单或允许直接审核的草稿' : '草稿',
    forceapprove: kind === 'sale' ? '已填写原因且非入库联动的销售出库草稿' : '已填写原因的手工物料调拨草稿',
    stopcode: '已过账且条码已启用的单据',
    startcode: '已过账且条码已停用的单据',
    unapprove: '已审核单据',
    post: '已审核单据',
    reverse: '已过账单据',
    close: '已过账配货单，关闭后释放未转余量',
    reopen: '已关闭配货单，恢复时重新校验可用库存',
    void: '草稿或已审核单据',
    delete: '草稿或已作废单据',
  };
  function hint(op: string) {
    if (transferBatch(op) && list.targets.length > 50) return '一次最多选择 50 张调拨单';
    if (transferBatch(op) && canExecute(op)) return '整批一起办理，任一单据不符合要求则全部取消';
    if ((op === 'approve' || op === 'forceapprove') && list.targets.some((row) => row.receiptImage)) return '请进入详情查看凭图后审核';
    if (op === 'close' || op === 'reopen') return reasons[op];
    return canExecute(op) ? undefined : '请仅选择' + reasons[op];
  }
  const frameCode = ref('');
  const frameAction = computed(() => {
    const row = list.single;
    if (kind !== 'frame' || !row?.id || row.status !== 'POSTED' || !canReadFrame() ||
        !useUserStore().canEditField('stockFrame', 'frameCode')) return;
    const op = row.frameCode ? 'unpack' : 'pack';
    return permitted(op) ? op : undefined;
  });
  watch(() => list.single?.id, () => { frameCode.value = ''; });
  async function bindFrame() {
    const op = frameAction.value, targetRow = list.single, code = frameCode.value.trim();
    if (!op || !targetRow || blocked.value || editing.value || (op === 'pack' && !code)) return;
    const token = generation, session = captureSession();
    await runRecordBatch({
      action: op === 'pack' ? '装框' : '清框',
      rows: [targetRow],
      busy,
      label: (row) => (view('number') && row.number) || meta.title,
      execute: (row) => {
        if (generation !== token || !isCurrentSession(session) || list.single?.id !== row.id || frameAction.value !== op)
          throw new Error('列表或权限已变化');
        return op === 'pack' ? frameApi.pack(row, code) : frameApi.unpack(row);
      },
      refresh,
    });
  }
  let transferPrompt: ReturnType<typeof Modal.confirm> | undefined;
  function dismissTransferPrompt() {
    transferPrompt?.destroy();
    transferPrompt = undefined;
  }
  async function execute(op: string) {
    if (!canExecute(op)) return;
    const token = generation;
    const session = captureSession();
    const reverseTransfer = kind === 'transfer' && op === 'reverse';
    if (transferBatch(op) || reverseTransfer) {
      const selected = list.targets.map((row) => ({ ...row }));
      const names = view('number') ? selected.slice(0, 5).map((row) => row.number).filter(Boolean).join('、') : '';
      const current = () => generation === token && isCurrentSession(session) && !editing.value
        && selected.length === list.targets.length && selected.every((row, i) => row.id === list.targets[i]?.id
          && row.version === list.targets[i]?.version && allowed(kind, list.targets[i], op));
      busy.value = true;
      try {
        let impact = '';
        if (reverseTransfer) {
          try {
            impact = await reverseImpact(selected, current);
          } catch {
            if (generation === token && isCurrentSession(session)) message.error(impactUnavailable);
            return;
          }
          if (!current()) return;
        }
        const confirmed = await new Promise<boolean>((resolve) => {
          transferPrompt = Modal.confirm({
            title: selected.length === 1 ? '确认冲销所选调拨单？' : `确认一起${actions[op]} ${selected.length} 张调拨单？`,
            content: (names ? names + (selected.length > 5 ? '等。' : '。') : '') + impact
              + (selected.length > 1 ? '任何一张办理失败，整批均不生效。各单保留独立单号和处理记录。' : ''),
            okText: actions[op],
            cancelText: '取消',
            okType: 'danger',
            onOk: () => resolve(true),
            onCancel: () => resolve(false),
            afterClose: () => resolve(false),
          });
        });
        transferPrompt = undefined;
        if (!confirmed || !isCurrentSession(session)) return;
        if (!current() || (reverseTransfer && !impact)) {
          message.error('列表或权限已变化，请重新选择调拨单');
          return;
        }
        try {
          if (selected.length === 1) await api.transition(op, selected[0]);
          else await transitionTransfers(op, selected);
          if (isCurrentSession(session)) message.success(`已${actions[op]} ${selected.length} 张调拨单`);
        } catch {
          // 网络异常时不能判断整批是否已提交，刷新核对，不改用单张请求重试。
          if (isCurrentSession(session)) message.error('本次操作未确认成功，请核对调拨单状态和处理记录后再办理');
        }
        if (isCurrentSession(session) && generation === token) await refresh();
      } finally {
        busy.value = false;
      }
      return;
    }
    await runRecordBatch({
      action: actions[op],
      rows: list.targets,
      busy,
      label: (row) => (view('number') && row.number) || meta.title,
      execute: (row) => {
        if (generation !== token || !isCurrentSession(session) || !allowed(kind, row, op)) throw new Error('列表或权限已变化');
        return api.transition(op, row);
      },
      refresh,
    });
  }

  const historyOpen = ref(false),
    historyLoading = ref(false);
  const events = ref<{ occurTime: string; operation: string }[]>([]);
  async function history() {
    const id = list.single?.id;
    if (!id || blocked.value || historyLoading.value || !view('status')) return;
    const session = captureSession(),
      token = generation;
    historyLoading.value = true;
    try {
      const { data } = await api.history(id);
      if (token !== generation || !isCurrentSession(session) || list.single?.id !== id || !view('status')) return;
      events.value = data;
      historyOpen.value = true;
    } catch {
      // 统一请求层展示失败原因，不复用上次的日志。
      events.value = [];
    } finally {
      historyLoading.value = false;
    }
  }

  const order = [
    ...(kind === 'selfin' ? ['financeApproved'] : []),
    'number',
    'status',
    ...(kind === 'sale' ? saleResults : []),
    'date',
    'warehouseId',
    'targetWarehouseId',
    'customerId',
    'factoryId',
    'totalQuantity',
    'totalAmount',
    'frameCode',
    'reason',
    'remark',
    'createByName',
    'createTime',
    'updateByName',
    'updateTime',
  ];
  const widths: Record<string, number> = { number: 225, status: 112, date: 135, remark: 240, reason: 200, createTime: 174, updateTime: 174 };
  function applicable(field: string) {
    if (field === 'totalAmount') return meta.derived.includes('amount');
    if (field === 'totalQuantity') return view('unit');
    if (field.endsWith('Id') || field === 'frameCode' || field === 'reason' || field === 'remark') return meta.headers.includes(field);
    return true;
  }
  const baseColumns = computed(() =>
    order
      .filter((field) => applicable(field) && view(field))
      .map((field) => ({
        title: fieldTitle(field),
        dataIndex: labelKey(field),
        width: widths[field] ?? (field.endsWith('Id') ? 210 : 148),
        align: numeric.has(field) ? 'right' : 'left',
        ellipsis: true,
        headerQuery: true,
      }))
  );
  const baseKeys = computed(() => new Set(baseColumns.value.map((column) => column.dataIndex)));
  const columnKey = computed(() => Array.from(baseKeys.value).join(','));
  const columns = ref([...baseColumns.value]);
  const visibleColumns = computed(() => company.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => displayColumns.value
  );
  // 公司与个人布局共同决定可见锚列，源值仍按档案权限读取。
  const references = useStockReferences(kind, 'list', () => rows.value, (key) =>
    !failed.value && !!company.value && !schema.value?.appearance?.hidden?.includes(key) &&
    referenceVisible(key)
  );
  const displayColumns = computed(() => [...visibleColumns.value, ...references.value]);
  watch(visibleColumns, (next) => {
    // 公司布局和个人列偏好都可能隐藏已有条件，避免用户无法清除隐形筛选。
    const visible = new Set<string>();
    for (const column of next) {
      if (column.dataIndex) visible.add(column.dataIndex);
    }
    const retained = query.headerFilters?.filter(({ field }) => visible.has(field));
    const clearSort = query.headerSort && !visible.has(query.headerSort.field);
    if (retained?.length === query.headerFilters?.length && !clearSort) return;
    query.headerFilters = retained;
    if (clearSort) query.headerSort = undefined;
    search();
  });
  function setColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (column) => baseKeys.value.has(column.dataIndex));
  }

  // 分页与导出共用最近一次成功发出的条件，输入框中尚未查询的值不影响结果。
  function conditions() {
    return {
      status: (view('status') && query.status) || undefined,
      keyword: (view('number') && query.keyword) || undefined,
      dateStart: view('date') ? dates.value?.[0] : undefined,
      dateEnd: view('date') ? dates.value?.[1] : undefined,
      extensionFilter: query.extensionFilter,
      headerFilters: query.headerFilters?.map(({ field, value }) => ({ field, value })),
      headerSort: query.headerSort ? { ...query.headerSort } : undefined,
      warehouseId: view('warehouseId') ? criteria.value.warehouseId : undefined,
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
  function refresh() {
    return load(applied.value ?? conditions());
  }
  function refreshSaved(id?: DocumentRow['id']) {
    if (id && list.single?.id !== id) list.clear();
    return list.refreshAfterSave(refresh, id);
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
    if (!permitted('query')) {
      loading.value = false;
      return;
    }
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.page({ ...params, pageNum: query.pageNum, pageSize: query.pageSize });
      if (generation !== token || !isCurrentSession(session) || !permitted('query')) return;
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
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => permitted('query'), columnKey],
    () => {
      dismissTransferPrompt();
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
    dismissTransferPrompt();
    generation++;
  });
</script>
<style scoped>
  .stock-list {
    min-width: 0;
    container-type: inline-size;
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
</style>
