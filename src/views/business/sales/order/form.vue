<template>
  <RecordPanel
    ref="panel"
    class="sales-panel"
    :open="visible"
    :title="title"
    :navigation="original ? props.navigation : undefined"
    :busy="locked"
    :dirty="dirty"
    :draft="tracked"
    :change-labels="titles"
    :tracking-ready="extra.ready.value"
    :save-changes="editable ? save : undefined"
    save-label="保存草稿"
    @close="reset"
  >
    <p v-if="saveIssue" role="alert">{{ saveIssue }}</p>
    <div v-else class="sales-sheet">
      <RecordSection class="sheet-card" title="单据信息">
        <template #meta>
          <a-tag v-if="status" :color="colors[status]">{{ states[status] }}</a-tag>
          <a-tag v-if="original && view('financeApproved') && ['APPROVED', 'CLOSED'].includes(status || '')">
            {{ reviewLabel('financeApproved', original.financeApproved) }}
          </a-tag>
          <span v-if="collapsed" class="summary">{{ summary }}</span>
          <a-button type="link" class="collapse" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
            {{ collapsed ? '展开单头' : '收起单头' }} <DownOutlined v-if="collapsed" /><UpOutlined v-else />
          </a-button>
        </template>
        <div v-show="!collapsed">
          <a-form :model="draft" class="header-grid" layout="vertical">
            <a-form-item
              v-for="key in mainFields"
              :key="key"
              :name="key"
              :label="titles[key]"
              :data-design-field="key"
              :required="write(key) && required(key)"
            >
              <template v-if="!write(key)">
                <span class="readonly">{{ key === 'customerId' ? draft.customerName || '—' : draft[key] || '—' }}</span>
                <ReferenceValues
                  v-if="key === 'customerId' && draft.customerId"
                  source="customer" label="客户" :id="draft.customerId" :enabled="visible && !collapsed && shown('customerId')"
                />
                <span v-if="editable" class="blocked">无修改权限</span>
              </template>
              <ArchiveBrowseField v-else-if="key === 'customerId'" v-slot="{ browsing }"
                :request="{ kind: 'sales', field: 'customerId' }" label="客户"
                :disabled="locked || !write('customerId')" :context="draft" :value="draft.customerId" @choose="chooseCustomer">
                <CommonSelect
                  type="salesOrder"
                  :params="customerParams"
                  v-model:value="draft.customerId"
                  @option-change="(_id?: Id, label?: string) => (draft.customerName = label)"
                  remote-search
                  :historical-labels="labels(original?.customerId, original?.customerName)"
                  aria-label="客户"
                  placeholder="搜索客户"
                  :disabled="locked || browsing"
                />
              </ArchiveBrowseField>
              <a-date-picker
                v-else-if="key === 'date' || key === 'dueDate'"
                v-model:value="draft[key]"
                value-format="YYYY-MM-DD"
                :aria-label="titles[key]"
                :disabled="busy"
              />
              <a-input
                v-else-if="key === 'shop'"
                v-model:value="draft.shop"
                :maxlength="120"
                placeholder="店铺名称"
                aria-label="店铺"
                :disabled="busy"
                allow-clear
              />
            </a-form-item>
          </a-form>
          <InlineFields :disabled="!editable || busy" :unsaved="dirty || busy" />
        </div>
      </RecordSection>
      <section v-if="tabs.length" class="sheet-card work">
        <a-tabs v-model:activeKey="tab" size="small">
          <a-tab-pane v-for="item in tabs" :key="item.key" :tab="item.title" :disabled="locked" />
        </a-tabs>
        <div v-show="tab === 'lines'" v-if="view('lines')">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-button
                v-if="mayAppend"
                type="primary"
                :disabled="busy"
                data-design-button="添加明细"
                data-design-trigger="saved"
                @click="append(false)"
                ><PlusOutlined />添加明细</a-button
              >
              <a-button
                v-if="mayAppend"
                :disabled="busy || !selected.length"
                data-design-button="复制明细"
                data-design-trigger="saved"
                @click="append(true)"
                >复制明细</a-button
              >
              <a-button
                v-if="write('lines')"
                :disabled="busy || !selected.length"
                danger
                data-design-button="移除明细"
                data-design-trigger="saved"
                @click="remove"
                >移除所选</a-button
              >
              <a-button
                v-for="op in reviews"
                :key="op"
                :disabled="locked || dirty || !canReview(op)"
                :data-design-button="lineActions[op]"
                :data-design-key="lineActions[op]"
                @click="review(op)"
              >{{ lineActions[op] }}</a-button>
              <a-button v-if="canQuote" :disabled="locked || !quoteReady" data-design-button="选用销售价格" @click="quotePrice">
                选用销售价格
              </a-button>
              <RowSettings group="lines" :disabled="busy || dirty" />
            </div>
            <div class="table-setting-block">
              <span>已选 {{ selected.length }} 行</span>
            </div>
          </div>
          <p v-if="editable" class="hint">
            {{ mayAppend ? '每行选择一个款色尺码，同一 PO 可分多行录入。保存后审核，审核通过才能配货。' : '缺少新增明细所需的字段权限' }}
          </p>
          <p v-else-if="status === 'SUBMITTED' && (reviews.length || mayChooseProduction)" class="hint">
            勾选任一明细代表同款全部颜色、尺码及 PO，包括筛选外的行。<template v-if="mayChooseProduction">已审核的款可先转生产。</template>
            全部款通过后按公司设置转产与配货，已转产明细不会重复下达。
          </p>
          <p v-else-if="transferable" class="hint">未勾选时带入筛选结果内的可配明细。配货草稿会占用余量，销售出库承接同一额度。</p>
          <RecordTable
            @column-visibility="lineAnchors.changed"
            :table-id="TABLE_ID_CONST.EMBEDDED.SALES_LINES"
            :row-key="rowKey"
            :columns="columns"
            ref="detailTable"
            :data-source="lines"
            :local-page="localPage"
            @local-rows="syncRows"
            @query-change="queryChanged"
            :pagination="false"
            :row-selection="
              write('lines') || transferable || reviews.length || mayChooseProduction ? { selectedRowKeys: checked, preserveSelectedRowKeys: true, onChange: select } : undefined
            "
            :scroll="{ x: 'max-content', y: collapsed ? 'max(260px,calc(100dvh - 350px))' : 'max(240px,calc(100dvh - 500px))' }"
            size="small"
            bordered
            data-change-field="lines"
          >
            <template #bodyCell="{ record, column }">
              <span v-if="column.dataIndex === 'idx'">{{ rowNumber(record) }}</span>
              <RowCell v-else-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="lines" :editable="write('lines') && !busy" />
              <template v-else-if="view(column.dataIndex)">
                <template v-if="column.dataIndex === 'skuId'">
                  <ArchiveBrowseField v-if="write('skuId')" v-slot="{ browsing }" label="款色尺码"
                    :request="{ kind: 'sales', field: 'skuId' }" :context="record" :value="record.skuId"
                    :disabled="locked || !write('lines')" @choose="chooseSku(record, $event)">
                    <CommonSelect
                      type="salesOrder"
                      :params="skuParams"
                      v-model:value="record.skuId"
                      remote-search
                      :historical-labels="labels(prior.get(record.id)?.skuId, prior.get(record.id)?.skuLabel)"
                      @option-change="(_id?: Id, label?: string) => (record.skuLabel = label)"
                      aria-label="款色尺码"
                      placeholder="搜索款号或条码"
                      :disabled="locked || !write('lines') || browsing"
                    />
                  </ArchiveBrowseField>
                  <span v-else class="readonly">{{ record.skuLabel || '—' }}</span>
                </template>
                <span v-else-if="column.dataIndex === 'amount'" class="decimal">{{
                  displayDecimal(editable ? subtotal(record) : record.amount)
                }}</span>
                <template v-else-if="!write(column.dataIndex)">
                  <span v-if="numeric.has(column.dataIndex)" class="decimal">{{ displayDecimal(record[column.dataIndex]) }}</span>
                  <span v-else-if="['styleApproved', 'styleFinanceApproved', 'lineClosed'].includes(column.dataIndex)">{{ reviewLabel(column.dataIndex, record[column.dataIndex]) }}</span>
                  <span v-else class="readonly">{{ record[column.dataIndex] || '—' }}</span>
                  <a-button
                    v-if="canCorrect(column.dataIndex) && record.lineClosed !== 'true' && record.styleFinanceApproved !== 'true'"
                    type="link"
                    size="small"
                    :disabled="locked"
                    :data-design-button="column.dataIndex === 'quantity' ? '审核后调量' : '审核后调价'"
                    @click.stop="beginCorrection(record, column.dataIndex)"
                  >{{ column.dataIndex === 'quantity' ? '调量' : '调价' }}</a-button>
                </template>
                <DecimalNumber
                  v-else-if="column.dataIndex === 'quantity' || column.dataIndex === 'price'"
                  v-model:value="record[column.dataIndex]"
                  :controls="false"
                  :disabled="busy"
                  :aria-label="titles[column.dataIndex]"
                  :placeholder="column.dataIndex === 'price' ? '留空按 0' : '大于零'"
                />
                <a-input
                  v-else-if="column.dataIndex === 'po'"
                  v-model:value="record.po"
                  :maxlength="100"
                  :disabled="busy"
                  aria-label="PO"
                  allow-clear
                />
                <a-textarea
                  v-else-if="column.dataIndex === 'lineRemark'"
                  v-model:value="record.lineRemark"
                  :maxlength="500"
                  :disabled="busy"
                  aria-label="明细备注"
                  :auto-size="{ minRows: 1, maxRows: 4 }"
                />
                <span v-if="editable && lineKeys.some((key: string) => key === column.dataIndex) && !write(column.dataIndex)" class="blocked"
                  >无修改权限</span
                >
              </template>
            </template>
            <template #emptyText>{{ lines.length ? '没有符合筛选条件的明细' : mayAppend ? '点击「添加明细」录入单据' : '暂无明细' }}</template>
          </RecordTable>
          <div v-if="hasPages" class="query-table-page">
            <span class="record-count">已选 {{ selected.length }} 行</span>
            <a-pagination
              :current="page"
              :page-size="size"
              :total="matched.length"
              :disabled="busy"
              show-less-items
              show-size-changer
              show-quick-jumper
              :page-size-options="PAGE_SIZE_OPTIONS"
              :show-total="showTableTotal"
              @change="switchPage"
            />
          </div>
        </div>
        <RecordTable
          @column-visibility="partAnchors.changed"
          v-if="tab === 'subItems' && canSeeParts"
          :table-id="TABLE_ID_CONST.BUSINESS.SALES_ORDER_SUBITEM"
          :columns="partColumns"
          :data-source="original?.subItems ?? []"
          :pagination="false"
          :scroll="{ x: 'max-content', y: 360 }"
          size="small"
          row-key="id"
          bordered
        >
          <template #bodyCell="{ column, text }">
            <span v-if="column.dataIndex === 'quantity'">{{ displayDecimal(text) }}</span>
          </template>
        </RecordTable>
        <SalesCosts
          v-if="tab === 'costs' && canSeeCosts"
          ref="costTable"
          :items="draft.costs"
          :busy="locked"
          :dirty="dirty"
          :view="view"
          :write="write"
          :summary="costTotals"
          :design="extra.design"
          @change="draft.costs = $event"
        />
        <a-form v-if="tab === 'remark' && shown('remark')" :model="draft" layout="vertical">
          <a-form-item label="备注" name="remark" data-design-field="remark" :required="write('remark') && required('remark')">
            <a-textarea v-model:value="draft.remark" :rows="4" :maxlength="500" :disabled="busy || !write('remark')" aria-label="备注" />
            <span v-if="editable && !write('remark')" class="blocked">无修改权限</span>
          </a-form-item>
        </a-form>
      </section>
      <ArchiveSummary :fields="audit" />
    </div>
    <template #footer="{ close }">
      <div class="sales-actions">
        <a-space wrap>
          <a-button :disabled="locked" @click="close">{{ editable ? '取消' : '关闭' }}</a-button>
          <a-button v-if="editable" type="primary" data-design-button="保存" :loading="busy" :disabled="!!original && !dirty" @click="save"
            >保存草稿</a-button
          >
          <a-button
            v-for="op in available"
            :key="op"
            :danger="op === 'void'"
            :data-design-button="actions[op]"
            :data-design-key="actions[op]"
            :disabled="locked || dirty"
            :title="dirty ? '请先保存草稿' : undefined"
            @click="transition(op)"
            >{{ actions[op] }}</a-button
          >
          <a-button v-if="canTrace" :disabled="locked || dirty" data-design-button="关联生产单" @click="traceProduction">关联生产单</a-button>
          <a-button
            v-if="mayProduce"
            :disabled="locked || dirty || !productionKeys"
            :title="!productionKeys ? '请勾选已通过款审、未关闭的明细' : undefined"
            data-design-button="手工转生产"
            @click="produce"
          >{{ checked.length || status === 'SUBMITTED' ? '按款转生产' : '手工转生产' }}</a-button>
          <a-button v-if="mayDeliver" :disabled="locked || dirty" data-design-button="销售交付跟踪" @click="traceDelivery">销售交付跟踪</a-button>
          <a-button v-if="mayTraceClosing" :disabled="locked || dirty" data-design-button="结案调拨" @click="traceClosing">结案调拨</a-button>
          <a-button v-if="transferable" type="primary" :disabled="locked || !matched.length" data-design-button="转配货" @click="transfer(original, checked)"
            >转配货{{ checked.length ? '（' + checked.length + ' 行）' : '' }}</a-button
          >
        </a-space>
        <a-space v-if="!saveIssue" wrap class="summary">
          <span v-if="view('totalQuantity')"
            >数量 <strong>{{ displayDecimal(totals.totalQuantity) }}</strong></span
          >
          <span v-if="view('totalAmount')"
            >金额 <strong>{{ displayDecimal(totals.totalAmount) }}</strong></span
          >
        </a-space>
      </div>
    </template>
  </RecordPanel>
  <a-modal
    v-if="correction"
    open
    :title="correction.key === 'quantity' ? '审核后调量' : '审核后调价'"
    ok-text="确认调整"
    :ok-button-props="{ disabled: !correctionChanged }"
    :confirm-loading="busy"
    :cancel-button-props="{ disabled: busy }"
    :closable="!busy"
    :mask-closable="false"
    @ok="saveCorrection"
    @cancel="!busy && (correction = undefined)"
  >
    <p v-if="saveIssue || !correction.line.id || !canCorrect(correction.key)" role="alert">
      {{ saveIssue || '当前明细不可继续调整，请关闭后核对订单状态和权限。' }}
    </p>
    <template v-else>
      <p>{{ correction.line.skuLabel }} · 原{{ titles[correction.key] }} {{ displayDecimal(correction.line[correction.key]) }}</p>
      <ReferenceValues source="productBarcode" label="销售规格" :id="correction.line.skuId" :enabled="visible && shown('skuId')" />
      <p v-if="correction.key === 'quantity'">已占用 {{ displayDecimal(correction.line.used) }}</p>
      <DecimalNumber v-model:value="correction.value" :controls="false" :disabled="busy" :aria-label="'新' + titles[correction.key]" />
      <p v-if="correction.key === 'quantity'">联动生产时，如已有制单，仅支持一张未执行的普通制单草稿。每条配码均须按原量下达，并且你有权修改该制单的配码和件数。</p>
      <p>确认后按公司设置联动关联生产单。任一环节失败，本次调整将全部撤回。</p>
    </template>
  </a-modal>
  <ClosingTransfers v-if="closing && mayTraceClosing" :rows="closing" :allowed="mayTraceClosing" @close="closing = undefined" />
  <SalesDelivery v-if="delivery && mayDeliver" :rows="delivery" :lines="lines" @close="delivery = undefined" />
  <a-modal v-if="production && canTrace" open title="关联生产单" width="min(820px, 96vw)" :footer="null" @cancel="production = undefined">
    <a-empty v-if="!production.length" description="暂无可见的关联生产单" />
    <div v-else class="production-list">
      <section v-for="item in production" :key="item.id">
        <a-space wrap>
          <strong>{{ item.orderNo }}</strong>
          <a-tag>{{ productionStates[item.status] || '未知状态' }}</a-tag>
          <a-button size="small" @click="openTarget(item, 'order')">生产详情</a-button>
          <a-button v-if="track.view('orderNo') && canTrack(item)" size="small" @click="openTarget(item, 'track')">交付进度与齐料</a-button>
          <a-button v-if="tasks.view('productionId')" size="small" @click="openTarget(item, 'tasks')">订单任务</a-button>
        </a-space>
        <ReferenceValues source="productionOrder" label="生产订单" :id="item.id" :enabled="visible && canTrace" />
        <p v-for="row in linkedRows(item)" :key="row.id">
          {{ row.skuLabel }}<span v-if="view('po') && row.po"> · PO {{ row.po }}</span>
          <span v-if="view('quantity')"> · 订单数量 {{ displayDecimal(row.quantity) }}</span>
          <span v-if="view('used')"> · 已占用 {{ displayDecimal(row.used) }}</span>
          <span v-if="view('available')"> · 可配 {{ displayDecimal(row.available) }}</span>
          <span v-for="field in linkedSkuFields" :key="field.key" class="linked-field">
            {{ field.title }} {{ field.companyDisplay(row) }}
          </span>
        </p>
      </section>
    </div>
  </a-modal>
  <SaleQuote
    v-if="quote && quoteReady"
    v-bind="quote"
    :current="selected[0]?.price"
    :customer-name="draft.customerName"
    @apply="applyQuote"
    @close="quote = undefined"
  />
  <StockForm v-if="withStock" ref="stock" kind="allocate" @saved="allocated" />
</template>
<script setup lang="ts">
  import ArchiveBrowseField from '/@/components/business/archive-browse-field.vue';
  import type { ArchiveOption } from '/@/components/business/archive-options';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { nextTick, ref, computed, watch, onBeforeUnmount, inject } from 'vue';
  import { routerKey } from 'vue-router';
  import { access as trackAccess, canTrack, trackPath } from '/@/api/business/track/track-model';
  import { taskAccess, taskPath } from '/@/api/business/tasks/tasks-model';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import dayjs from 'dayjs';
  import { Modal, message } from 'ant-design-vue';
  import { DownOutlined, UpOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';

  import { mainViolation } from '/@/components/business/design/value-rule';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';

  import CommonSelect from '/@/components/system/common-select/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import { salesApi as api } from '/@/api/business/sales/order/order-api';
  import SalesCosts from './costs.vue';
  import ClosingTransfers from './closing-transfers.vue';
  import { canTraceClosing, closingRows, type ClosingRow } from './closing-transfers';
  import { canView as stockView } from '/@/api/business/stock/stock-api';
  import SalesDelivery from './delivery.vue';
  import type { SalesDelivery as DeliveryRow } from '/@/api/business/sales/order/order-model';
  import type { Action, LineAction, ProductionLink, SalesOrder, SalesLine as Line } from '/@/api/business/sales/order/order-model';
  import {
    actions,
    lineActions,
    productionSelection,
    costKeys,
    costSummary,
    reviewLabel,
    operations,
    colors,
    states,
    numeric,
    titles,
    auditKeys,
    auditTime,
    useSalesAccess,
    meta,
    customerParams,
    skuParams,
    mandatory,
    lineKeys,
    lineColumns,
    valuesChanged,
    numberIssue,
    amounts,
    subtotal,
    quotaIds,
  } from './access';
  import { canAllocateSales, canQuoteSale } from '/@/components/business/stock/document-permissions';
  import SaleQuote from '/@/components/business/stock/components/sale-quote.vue';
  import StockForm from '/@/components/business/stock/form.vue';
  const props = defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore();
  const router = inject(routerKey, null);
  const track = trackAccess(user);
  const tasks = taskAccess(user);
  const production = ref<ProductionLink[]>();
  const closing = ref<ClosingRow[]>();
  const delivery = ref<DeliveryRow[]>();
  const costTable = ref<InstanceType<typeof SalesCosts>>();
  const productionStates: Record<string, string> = { ...states, CANCELLED: '已作废', FINANCED: '已财审' };
  const { can, view, write: canWrite, missing, allowed, mayReview, hasSources } = useSalesAccess();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const extra = useInlineFields(meta.resource);
  const rows = useRowColumns(extra.design);
  const busy = ref(false),
    visible = ref(false),
    collapsed = ref(false),
    tab = ref('lines');
  const draft = ref<Partial<SalesOrder>>({}),
    original = ref<SalesOrder>();
  const stock = ref<InstanceType<typeof StockForm>>();
  const withStock = ref(false);
  const allocationSource = ref<Id>();
  const saveIssue = ref('');
  const correction = ref<{ key: 'quantity' | 'price'; value?: string; line: Line }>();
  const quote = ref<{ itemId: Id; skuId: Id; colorName: string; sizeName: string; customerId: Id; effectiveDate: string; po?: string }>();
  const locked = computed(() => busy.value || !!correction.value || !!quote.value || !!production.value ||
    !!delivery.value || !!closing.value || !!stock.value?.busy || !!stock.value?.visible);
  const transferable = computed(() => allowed(original.value, 'transfer') && canAllocateSales());
  const lines = computed(() => draft.value.lines ?? []);
  const prior = computed(() => new Map(original.value?.lines?.map((row) => [row.id, row])));
  const checked = ref<Id[]>([]);
  const initial = ref('');
  let epoch = 0,
    sequence = 0;
  let session = captureSession();
  let confirm: ReturnType<typeof Modal.confirm> | undefined;
  const trackKeys = new WeakMap<Line, string>();
  function rowKey(row: Line) {
    if (row.id) return row.id;
    if (!trackKeys.has(row)) trackKeys.set(row, 'new-' + ++sequence);
    return trackKeys.get(row)!;
  }
  function select(keys: Id[]) {
    if (!busy.value && (write('lines') || transferable.value || reviews.value.length || mayChooseProduction.value)) checked.value = keys;
  }
  const selected = computed(() => lines.value.filter((row) => checked.value.includes(rowKey(row))));
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const dirty = computed(() => !saveIssue.value && visible.value && (extra.dirty.value || initial.value !== draftValue(draft.value)));
  const title = computed(
    () => meta.title + (original.value ? (view('number') && original.value.number ? ' · ' + original.value.number : '') : saveIssue.value ? '' : ' · 新建')
  );
  const status = computed(() => (view('status') ? original.value?.status : undefined));
  const available = computed(() => operations.filter((op) => allowed(original.value, op)));
  const reviews = computed(() => (Object.keys(lineActions) as LineAction[]).filter((op) => mayReview(original.value, op)));
  const editable = computed(
    () => !saveIssue.value && can('query') && (original.value ? status.value === 'DRAFT' && can('update') && hasSources(original.value) : can('add'))
  );
  const canSeeCosts = computed(() => view('costs') && (!original.value || Array.isArray(original.value.costs)));
  const write = (key: string) => editable.value && (!key.startsWith('cost') || canSeeCosts.value) && canWrite(key, !original.value);
  function chooseCustomer(option: ArchiveOption) {
    if (!visible.value || locked.value || !write('customerId') || !isCurrentSession(session)) return;
    draft.value.customerId = option.id;
    draft.value.customerName = option.label;
  }
  function chooseSku(row: Line, option: ArchiveOption) {
    if (!visible.value || locked.value || !write('lines') || !write('skuId') || !lines.value.includes(row) || !isCurrentSession(session)) return;
    row.skuId = option.id;
    row.skuLabel = option.label;
  }
  const canQuote = computed(() => write('price') && ['customerId', 'date', 'skuId', 'po'].every(view) && canQuoteSale());
  const quoteReady = computed(() =>
    canQuote.value && selected.value.length === 1 && !!selected.value[0]?.skuId && !!draft.value.customerId && !!draft.value.date
  );
  const required = (key: string) => mandatory(key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const shown = (key: string) => view(key) && (required(key) || extra.design.shown(key));
  const mainFields = computed(() => meta.headers.filter((key) => key !== 'remark' && shown(key)));
  const canSeeParts = computed(() => !!original.value?.subItems?.length && view('subItems') && view('skuId') && view('quantity'));
  type SubItem = NonNullable<SalesOrder['subItems']>[number];
  // 服务端仅在历史套装与已授权的原销售行仍匹配时返回成对规格键。缺键的历史名称不能借用当前行的规格。
  const linkedPart = (row: SubItem) => !!row.parentSkuId && !!row.childSkuId &&
    prior.value.get(row.salesLineId)?.skuId === row.parentSkuId;
  const showPartFields = () => visible.value && tab.value === 'subItems' && canSeeParts.value && shown('skuId') &&
    ['parts', 'mappings'].every((key) => user.canViewField('productItem', key)) && !!original.value?.subItems?.some(linkedPart);
  const lineAnchors = useReferenceAnchors();
  const partAnchors = useReferenceAnchors();
  const { columns: parentFields } = useReferenceFields<SubItem>({
    source: 'productBarcode', label: '销售套装', slot: 'parentSku', view: 'detail',
    enabled: () => showPartFields() && partAnchors.visible('parent'),
    rows: () => original.value?.subItems ?? [],
    id: (row) => linkedPart(row) ? row.parentSkuId : undefined,
  });
  const { columns: childFields } = useReferenceFields<SubItem>({
    source: 'productBarcode', label: '子款规格', slot: 'childSku', view: 'detail',
    enabled: () => showPartFields() && partAnchors.visible('child'),
    rows: () => original.value?.subItems ?? [],
    id: (row) => linkedPart(row) ? row.childSkuId : undefined,
  });
  const partColumns = computed(() => [
    { title: '销售套装', dataIndex: 'parent', width: 270 },
    { title: '子款规格', dataIndex: 'child', width: 270 },
    { title: '换算件数', dataIndex: 'quantity', width: 140 },
    ...parentFields.value,
    ...childFields.value,
  ]);
  const tabs = computed(() => [
    ...(canSeeParts.value ? [{ key: 'subItems', title: '已保存子款明细' }] : []),
    ...(view('lines') ? [{ key: 'lines', title: '单据明细（' + lines.value.length + '）' }] : []),
    ...(canSeeCosts.value ? [{ key: 'costs', title: titles.costs + '（' + (draft.value.costs?.length || 0) + '）' }] : []),
    ...(shown('remark') ? [{ key: 'remark', title: '备注' }] : []),
  ]);
  watch(tabs, (items) => {
    if (!items.some((i) => i.key === tab.value)) tab.value = items[0]?.key ?? '';
  });
  const audit = computed(() =>
    original.value ? auditKeys.filter((k) => view(k)).map((k) => ({ key: k, title: titles[k], text: auditTime(original.value?.[k]) })) : []
  );
  const summary = computed(() =>
    [
      shown('customerId') && original.value?.customerId === draft.value.customerId && original.value?.customerName,
      shown('shop') && draft.value.shop,
      shown('dueDate') && draft.value.dueDate && '交货 ' + draft.value.dueDate,
    ]
      .filter(Boolean)
      .join(' · ')
  );
  const totals = computed(() => (editable.value ? amounts(lines.value) : draft.value));
  const costTotals = computed(() => editable.value && write('costs') ? costSummary(draft.value.costs ?? [], totals.value.totalAmount) : draft.value);
  const labels = (id?: Id, label?: string) => (id && label ? { [id]: label } : {});
  const mayAppend = computed(() => write('lines') && lineKeys.filter(required).every(write));
  // 只渲染当前页的控件，勾选、校验、提交始终以整单为准。
  const { detailTable, page, size, offset, rowNumber, matched, hasPages, localPage, switchPage, queryChanged, syncRows, reveal } =
    useDetailPage(lines, checked, rowKey);
  const { columns: skuFields } = useReferenceFields<Line>({
    source: 'productBarcode', label: '销售规格', slot: 'skuId', view: 'detail',
    enabled: () => visible.value && !saveIssue.value && tab.value === 'lines' && view('lines') && shown('skuId') && lineAnchors.visible('skuId'),
    rows: () => matched.value.slice(offset.value, offset.value + size.value),
    id: (row) => row.skuId,
  });
  const widths: Record<string, number> = { skuId: 355, po: 148, styleApproved: 116, styleFinanceApproved: 132, lineClosed: 116, quantity: 132, price: 135, amount: 152, used: 120, available: 120, lineRemark: 200 };
  const columns = computed(() => [
    { dataIndex: 'idx', title: '行', width: 50, headerQuery: false },
    ...lineColumns
      .filter((key) => !['used', 'available', 'lineClosed', 'styleApproved', 'styleFinanceApproved'].includes(key) || (!!status.value && status.value !== 'DRAFT'))
      .filter(shown)
      .map((key) => ({
        dataIndex: key,
        title: titles[key] + (write(key) && required(key) ? ' *' : ''),
        width: widths[key],
        ...detailHeader(numeric.has(key), (row: Line) => {
          if (key === 'skuId') return row.skuLabel;
          if (key === 'styleApproved' || key === 'styleFinanceApproved' || key === 'lineClosed') return reviewLabel(key, row[key]);
          if (key === 'amount' && editable.value) return subtotal(row);
          return Reflect.get(row, key);
        }),
      })),
    ...skuFields.value,
    ...rows.columns('lines'),
  ]);
  provideRowSheet(
    // 来源不可见时不向明细工作簿提供单据键，保留空表设计能力。
    () => (original.value && hasSources(original.value) ? draft.value : {}),
    (group) => write(group) && !busy.value,
    () => original.value
  );
  function ask(title: string, action: () => void | Promise<void>, danger = false) {
    if (confirm || busy.value) return;
    const token = epoch;
    confirm = Modal.confirm({
      title,
      okText: '确认',
      cancelText: '取消',
      okType: danger ? 'danger' : 'primary',
      onOk: () => {
        if (token === epoch && isCurrentSession(session) && !busy.value) return action();
      },
      afterClose: () => {
        if (token === epoch) confirm = undefined;
      },
    });
  }

  function copyLine(row: Line) {
    const result: Line = {};
    for (const key of lineKeys.filter(write)) if (row[key] != null) result[key] = row[key];
    if (result.skuId) result.skuLabel = row.skuLabel;
    rows.copy('lines', row, result);
    return result;
  }
  function append(copy: boolean) {
    if (!mayAppend.value || busy.value || (copy && !selected.value.length)) return;
    const items = copy ? selected.value.map(copyLine) : [{}];
    if (lines.value.length + items.length > 500) return message.warning('每单最多 500 行明细，请分单录入');
    reveal(lines.value.length);
    (draft.value.lines ??= []).push(...items);
    checked.value = [];
    extra.design.queue(copy ? '详情·复制明细' : '详情·添加明细');
  }
  function remove() {
    if (!write('lines') || busy.value || !selected.value.length) return;
    const targets = new Set(selected.value);
    if (selected.value.some((row) => row.id) && !lineKeys.every(write)) return message.warning('移除已保存明细需要所有明细列的修改权限');
    ask(
      '确认移除选中的 ' + targets.size + ' 行明细？',
      () => {
        if (!write('lines')) return;
        draft.value.lines = lines.value.filter((row) => !targets.has(row));
        checked.value = [];
        extra.design.queue('详情·移除明细');
      },
      true
    );
  }
  function reset() {
    detailTable.value?.reset?.();
    epoch++;
    saveIssue.value = '';
    withStock.value = false;
    allocationSource.value = undefined;
    confirm?.destroy();
    confirm = undefined;
    visible.value = false;
    busy.value = false;
    original.value = undefined;
    correction.value = undefined;
    quote.value = undefined;
    production.value = undefined;
    delivery.value = undefined;
    closing.value = undefined;
    draft.value = {};
    checked.value = [];
    collapsed.value = false;
    tab.value = 'lines';
    page.value = 1;
  }
  async function requestClose() {
    if (locked.value || confirm) return false;
    return !visible.value || !!(await panel.value?.requestClose());
  }
  function fillOrder(record: SalesOrder) {
    original.value = record;
    draft.value = JSON.parse(JSON.stringify(record));
    initial.value = draftValue(draft.value);
  }
  async function showModal(id?: Id, copy = false) {
    if (locked.value || !can('query') || (visible.value && !(await requestClose()))) return;
    if (visible.value || busy.value || !can('query')) return;
    const creating = !id || copy;
    if (creating) {
      if (!can('add')) return;
      const denied = missing();
      if (denied.length) {
        message.warning('新建缺少字段或来源权限：' + denied.map((key) => titles[key]).join('、'));
        return;
      }
    }
    const token = ++epoch;
    session = captureSession();
    busy.value = true;
    const valid = () => token === epoch && isCurrentSession(session) && can('query') && (!creating || (can('add') && !missing().length));
    try {
      const record = id ? (await api.detail(id)).data : undefined;
      if (!valid() || (id && (!record || record.id !== id || record.version == null))) return;
      if (record && copy && !hasSources(record)) {
        message.warning('原订单的客户或规格不可见，无法复制');
        return;
      }
      await extra.load(record?.id, record?.version, copy);
      if (!valid()) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '页面设置更新中，请稍后重新打开');
        return;
      }
      if (record && !creating) fillOrder(record);
      else {
        original.value = undefined;
        draft.value = { date: dayjs().format('YYYY-MM-DD'), lines: [] };
        if (record) {
          for (const key of meta.headers.filter(write)) {
            if (key !== 'date' && record[key] != null) Reflect.set(draft.value, key, record[key]);
          }
          draft.value.lines = (record.lines ?? []).map(copyLine);
        }
        if (!lines.value.length) draft.value.lines = [{}];
        initial.value = draftValue(draft.value);
      }
      tab.value = tabs.value[0]?.key ?? '';
      visible.value = true;
    } catch {
      if (token === epoch) reset();
    } finally {
      if (token === epoch) busy.value = false;
    }
  }

  function warn(key: string, issue: string, index?: number) {
    if (index != null) {
      tab.value = 'lines';
      reveal(index);
    } else if (key === 'remark') tab.value = 'remark';
    else collapsed.value = false;
    message.warning((index != null ? '第 ' + (index + 1) + ' 行 ' : '') + (titles[key] ?? key) + '，' + issue);
    return undefined;
  }
  function payload() {
    const old = original.value;
    for (const key of meta.headers.filter(write)) {
      const text = Reflect.get(draft.value, key)?.trim();
      if (required(key) && (!old || mandatory(key) || Reflect.get(old, key)) && !text) return warn(key, '请填写此项');
      if (text && text.length > (key === 'shop' ? 120 : 500)) return warn(key, key === 'shop' ? '最多 120 字' : '最多 500 字');
    }
    const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, old, write);
    if (issue) return warn(issue.key, issue.message);
    const patch: Record<string, unknown> = valuesChanged(draft.value, old, meta.headers.filter(write));
    if (draft.value.date && draft.value.dueDate && draft.value.date > draft.value.dueDate) return warn('dueDate', '交货日期不能早于开单日期');
    if (write('lines') && (!old || draftValue(lines.value) !== draftValue(old.lines))) {
      if (!lines.value.length || lines.value.length > 500) return warn('lines', '请填写 1 至 500 行明细', 0);
      const submitted: Record<string, unknown>[] = [];
      for (const [i, row] of lines.value.entries()) {
        const before = row.id ? prior.value.get(row.id) : undefined;
        for (const key of lineKeys) {
          if (!write(key)) {
            if (!before && required(key)) return warn(key, '缺少填写权限', i);
            continue;
          }
          const value = row[key]?.trim();
          if (required(key) && (!before || mandatory(key) || before[key]) && !value) return warn(key, '请填写此项', i);
          if (key === 'quantity' || key === 'price') {
            const problem = numberIssue(value ?? '', key);
            if (problem) return warn(key, problem, i);
          }
          if (value && value.length > (key === 'po' ? 100 : 500)) return warn(key, key === 'po' ? '最多 100 字' : '最多 500 字', i);
        }
        submitted.push(valuesChanged(row, before, lineKeys.filter(write)));
      }
      const invalid = rows.missing(draft.value, old, (group) => group === 'lines' && write('lines'));
      if (invalid) {
        tab.value = 'lines';
        reveal(invalid.index);
        message.warning(invalid.message);
        return;
      }
      rows.prepare('lines', draft.value, old, submitted);
      if (
        !old ||
        submitted.length !== old.lines?.length ||
        submitted.some((row, i) => row.id !== old.lines?.[i].id || Object.keys(row).some((k) => k !== 'id'))
      )
        patch.lines = submitted;
    }
    if (write('costs') && draftValue(draft.value.costs ?? []) !== draftValue(old?.costs ?? [])) {
      const costs = draft.value.costs ?? [];
      const existing = new Map(old?.costs?.map((row) => [row.id, row]));
      for (const [index, row] of costs.entries()) {
        const before = row.id ? existing.get(row.id) : undefined;
        const invalid = !row.costItem?.trim() && (!before || write('costItem')) ? '请填写项目或用料部位'
          : (!before || write('costQuantity')) && numberIssue(row.costQuantity || '', 'quantity') ? '请填写有效的正数数量'
          : (!before || write('costPrice')) && (!row.costPrice || numberIssue(row.costPrice, 'price')) ? '请填写非负成本单价' : '';
        if (invalid) {
          tab.value = 'costs';
          void nextTick(() => costTable.value?.reveal(index));
          message.warning('销售成本第 ' + (index + 1) + ' 行，' + invalid);
          return;
        }
      }
      const invalid = rows.missing(draft.value, old, (group) => group === 'costs' && write('costs'));
      if (invalid) {
        tab.value = 'costs';
        void nextTick(() => costTable.value?.reveal(invalid.index));
        message.warning(invalid.message);
        return;
      }
      const submitted = costs.map((row) => valuesChanged(row, row.id ? existing.get(row.id) : undefined, costKeys.filter(write)));
      rows.prepare('costs', draft.value, old, submitted);
      patch.costs = submitted;
    }
    if (old) {
      if (!Object.keys(patch).length && !extra.dirty.value) {
        message.info('没有需要保存的修改');
        return;
      }
      patch.id = old.id;
      patch.version = old.version;
    }
    return extra.attach(patch);
  }
  function blockOrder(text: string) {
    saveIssue.value = text;
    const id = original.value?.id;
    original.value = undefined;
    draft.value = {};
    checked.value = [];
    if (correction.value) correction.value = { key: correction.value.key, line: {} };
    extra.design.reset({}, false);
    emit('reloadList', id);
    return false;
  }
  function hasSavedKeys(rows: readonly { id?: Id }[]) {
    const ids = new Set(rows.map((item) => item.id));
    return ids.size === rows.length && rows.every((item) => typeof item.id === 'string' && !!item.id.trim());
  }
  // 保存草稿和已审调量、调价共用回读，配货可能只改变占用量，不推进销售订单版本。
  async function readOrder(
    id: Id | undefined,
    token: number,
    restore: (() => Promise<void>) | undefined,
    mode: 'draft' | 'adjust' | 'allocation'
  ) {
    const active = () => token === epoch && isCurrentSession(session) && visible.value;
    const missing = () => blockOrder(mode === 'allocation'
      ? '未能核对配货后的订单状态，请关闭后重新查询销售订单。'
      : '订单已保存，未能读取最新详情。请关闭后重新查询。');
    if (!active()) return false;
    const old = original.value;
    if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id) || (old && old.id !== id) || !can('query')) return missing();
    try {
      const { data } = await api.detail(id);
      if (!active()) return false;
      if (!can('query') || data?.id !== id || !Number.isSafeInteger(data.version) || data.version < 0 ||
        (old && (data.version < old.version || (mode !== 'allocation' && data.version === old.version)))) return missing();
      if ((view('lines') && (!data.lines?.length || !hasSavedKeys(data.lines))) ||
        (view('costs') && data.costs && !hasSavedKeys(data.costs))) return missing();
      await extra.load(id, data.version, false, undefined, undefined, true);
      if (!active()) return false;
      if (!can('query') || !extra.ready.value || extra.problem.value) return missing();
      fillOrder(data);
      // 仅按持久化行键保留勾选，重复规格、同一 PO 都不能作为新行主键。
      const retained = new Set(lines.value.map((line) => line.id));
      checked.value = checked.value.filter((key) => retained.has(key));
      if (correction.value) {
        const { line, key } = correction.value;
        const updated = lines.value.find((item) => item.id && item.id === line.id);
        correction.value = { key, line: updated ?? {}, value: updated?.[key] };
      }
      await nextTick();
      if (!active()) return false;
      panel.value?.resetChanges?.();
      await restore?.();
      if (!active()) return false;
      if (mode !== 'allocation') message.success(mode === 'draft' ? '已保存草稿' : '调整已保存');
      emit('reloadList', id);
      return true;
    } catch {
      return active() ? missing() : false;
    }
  }
  function writeFailed(error: unknown, keep = false) {
    const { code } = readSaveFailure(error);
    if (code === 30005 || (error as { response?: { status?: number } })?.response?.status === 403) {
      return blockOrder('销售订单权限已变化，请关闭后重新查询。');
    }
    if (keep && code === 30038) return blockOrder('销售订单已变化，请关闭后重新查询。');
    if (code === 30004 || code === 30038 || code == null) {
      if (keep) return blockOrder('保存结果待核对，请关闭后重新查询销售订单。');
      if (code === 30004) message.warning('请求结果未知，请刷新核对后再操作');
      reset();
      emit('reloadList');
    }
  }
  async function save() {
    if (!editable.value || locked.value || !visible.value || !isCurrentSession(session) || (original.value && !dirty.value)) return;
    const token = epoch;
    busy.value = true;
    try {
      if (!extra.validate()) {
        collapsed.value = false;
        return;
      }
      const body = payload();
      if (!body || !editable.value || !isCurrentSession(session)) return;
      try {
        const restore = panel.value?.captureScroll?.();
        const result = await api.save(body, extra.design.actionConfig());
        return await readOrder(result?.data, token, restore, 'draft');
      } catch (error) {
        if (token === epoch && isCurrentSession(session)) writeFailed(error, true);
        return false;
      }
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  // 手工选价只作用于当前草稿所选行，按真实规格主键和开单日期复用客户价、等级价与常规价。
  async function quotePrice() {
    if (locked.value || !quoteReady.value) return;
    const token = epoch;
    const skuId = selected.value[0].skuId!;
    const po = selected.value[0].po?.trim() || undefined;
    const { customerId, date } = draft.value;
    if (!customerId || !date) return;
    busy.value = true;
    try {
      const { data } = await api.options('skuId', undefined, skuId);
      if (token !== epoch || !isCurrentSession(session) || !quoteReady.value || selected.value[0].skuId !== skuId) return;
      const sku = data.find((item) => item.id === skuId);
      if (!sku?.itemId || !sku.color || !sku.size) return message.warning('规格不可用，请重新选择明细规格');
      if ((selected.value[0].po?.trim() || undefined) !== po) return;
      quote.value = { itemId: sku.itemId, skuId, colorName: sku.color, sizeName: sku.size, customerId, effectiveDate: date, po };
    } catch {
      if (token === epoch && isCurrentSession(session)) message.warning('未能获取规格，原价保持不变');
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function applyQuote(value: string) {
    const source = quote.value;
    quote.value = undefined;
    if (!source || !quoteReady.value || !isCurrentSession(session) || selected.value[0].skuId !== source.skuId ||
      (selected.value[0].po?.trim() || undefined) !== source.po || draft.value.customerId !== source.customerId ||
      draft.value.date !== source.effectiveDate || !value || numberIssue(value, 'price')) return;
    selected.value[0].price = value;
    extra.design.queue('详情·选用销售价格');
  }
  function canReview(op: LineAction) {
    const key = op.endsWith('financeStyle') ? 'styleFinanceApproved' : op.endsWith('Style') ? 'styleApproved' : 'lineClosed';
    const expected = op === 'approveStyle' || op === 'closeLine' || op === 'financeStyle' ? 'false' : 'true';
    return mayReview(original.value, op) && selected.value.length > 0 && selected.value.every((line) => !!line.id && line[key] === expected);
  }
  function review(op: LineAction) {
    const row = original.value;
    if (!row || locked.value || dirty.value || !canReview(op)) return;
    const ids = selected.value.map((line) => line.id!);
    const token = epoch;
    const scope = op.endsWith('Style') ? '所选行所属款的全部明细（含筛选外的颜色、尺码和 PO）' : '所选的 ' + ids.length + ' 条明细';
    const hint = op === 'closeLine' ? '如公司已启用结案调拨，未发配货将转为调拨草稿。'
      : op === 'reopenLine' ? '将一并作废结案生成的未处理调拨草稿，恢复配货占用。' : '';
    ask('确认对' + scope + '执行' + lineActions[op] + '？' + hint, async () => {
      if (!canReview(op) || dirty.value || !isCurrentSession(session) || ids.length !== selected.value.length ||
        ids.some((id, index) => id !== selected.value[index].id)) return;
      busy.value = true;
      try {
        await api.review(op, row, ids);
        if (token !== epoch || !isCurrentSession(session)) return;
        message.success('已' + lineActions[op]);
        reset();
        emit('reloadList');
        await showModal(row.id);
      } catch (error) {
        if (token === epoch && isCurrentSession(session)) writeFailed(error);
      } finally {
        if (token === epoch) busy.value = false;
      }
    });
  }
  function transition(op: Action) {
    const row = original.value;
    if (!row || !allowed(row, op) || dirty.value || locked.value) return;
    const token = epoch;
    const hint = op === 'close' ? '关闭后不能继续配货。' : '';
    ask(
      '确认' + actions[op] + '「' + title.value + '」？' + hint,
      async () => {
        if (!allowed(row, op) || dirty.value) return;
        busy.value = true;
        try {
          await api.transition(op, row);
          if (token !== epoch || !isCurrentSession(session)) return;
          message.success('已' + actions[op]);
          reset();
          emit('reloadList');
        } catch (error) {
          if (token === epoch && isCurrentSession(session)) writeFailed(error);
        } finally {
          if (token === epoch) busy.value = false;
        }
      },
      op === 'void'
    );
  }
  const canTrace = computed(() =>
    !!original.value && hasSources(original.value) && view('number') && user.hasPermission('order:productionorder:query')
      && ['orderNo', 'status'].every((key) => user.canViewField('productionOrder', key))
  );
  const productionAccess = computed(() => canTrace.value && can('produce') && user.hasPermission('order:productionorder:add') &&
    ['date', 'dueDate', 'quantity', 'po', 'price', 'lineClosed'].every(view));
  const mayChooseProduction = computed(() => productionAccess.value && view('styleApproved') &&
    (status.value === 'APPROVED' || status.value === 'SUBMITTED'));
  const mayProduce = computed(() => mayChooseProduction.value || (productionAccess.value && status.value === 'APPROVED'));
  const productionKeys = computed(() => productionSelection(original.value, checked.value, mayChooseProduction.value));
  const mayDeliver = computed(() => !!original.value && hasSources(original.value) && can('delivery') &&
    ['number', 'status', 'quantity'].every(view) && user.hasPermission('basic:warehouse:query') &&
    ['allocate', 'sale'].some((kind) => user.hasPermission('stock:' + kind + ':query')));
  const mayTraceClosing = computed(() => canTraceClosing(original.value, mayDeliver.value, view, stockView));
  async function traceClosing() {
    const record = original.value;
    if (!record || dirty.value || locked.value || !mayTraceClosing.value) return;
    const token = epoch;
    const active = () => token === epoch && isCurrentSession(session) && original.value === record && mayTraceClosing.value;
    busy.value = true;
    try {
      const { data } = await api.closingTransfers(record.id);
      if (!active() || dirty.value) return;
      const rows = closingRows(record, data);
      if (!rows) return message.warning('销售版本或结案关联已变化，请重新打开销售订单');
      closing.value = rows;
    } catch {
      if (active()) message.warning('结案调拨暂不可用，请核对销售、配货、调拨和仓库权限');
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function produce() {
    const row = original.value;
    const ids = productionKeys.value;
    if (!row || !ids || !mayProduce.value || locked.value || dirty.value) return;
    const token = epoch;
    const scope = ids.length ? '勾选了 ' + ids.length + ' 行，将下达所选款的全部颜色、尺码和 PO，包括筛选外明细。' : '将下达整单所有款号。';
    ask('确认将「' + title.value + '」转为生产草稿？' + scope + '已有有效转产、通知占用或关闭明细时将停止。', async () => {
      const now = productionKeys.value;
      if (!mayProduce.value || dirty.value || locked.value || original.value !== row || !now ||
        ids.length !== now.length || ids.some((id, index) => id !== now[index])) return;
      busy.value = true;
      try {
        if (ids.length) await api.produceStyles(row, ids);
        else await api.produce(row);
        if (token !== epoch || !isCurrentSession(session)) return;
        message.success('已生成生产草稿');
        reset();
        emit('reloadList');
        await showModal(row.id);
      } catch (error) {
        if (token === epoch && isCurrentSession(session)) writeFailed(error);
      } finally {
        if (token === epoch) busy.value = false;
      }
    });
  }
  async function traceDelivery() {
    if (!original.value || locked.value || dirty.value || !mayDeliver.value) return;
    const token = epoch;
    busy.value = true;
    try {
      const { data } = await api.delivery(original.value.id);
      if (token === epoch && isCurrentSession(session) && mayDeliver.value) delivery.value = data;
    } catch {
      if (token === epoch && isCurrentSession(session)) message.warning('交付跟踪暂不可用，请核对库存单及仓库权限');
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function linkedRows(item: ProductionLink) {
    const ids = new Set(item.lineIds);
    return lines.value.filter((row) => row.id && ids.has(row.id));
  }
  const { columns: linkedSkuFields } = useReferenceFields<Line>({
    source: 'productBarcode', label: '销售规格', slot: 'linkedSku', view: 'detail',
    enabled: () => visible.value && !!production.value?.length && canTrace.value && shown('skuId'),
    rows: () => production.value?.flatMap(linkedRows) ?? [],
    id: (row) => row.skuId,
  });
  async function openTarget(item: ProductionLink, target: 'order' | 'track' | 'tasks') {
    if (!router || !canTrace.value || dirty.value || !isCurrentSession(session) || !production.value?.includes(item)) return;
    if (target === 'track' && (!track.view('orderNo') || !canTrack(item))) return;
    if (target === 'tasks' && !tasks.view('productionId')) return;
    production.value = undefined;
    if (!(await panel.value?.requestClose()) || !isCurrentSession(session)) return;
    if (target === 'tasks') await router.push({ path: taskPath, query: { productionId: item.id } });
    else if (target === 'track') await router.push({ path: trackPath, query: { orderId: item.id } });
    else await router.push({ path: '/business/order/production-order/list', query: { usageId: item.id } });
  }
  async function traceProduction() {
    if (!original.value || locked.value || dirty.value || !canTrace.value) return;
    const token = epoch;
    busy.value = true;
    try {
      const { data } = await api.production(original.value.id);
      if (token !== epoch || !isCurrentSession(session) || !canTrace.value) return;
      production.value = data;
    } catch {
      if (token === epoch && isCurrentSession(session)) message.warning('关联生产单加载失败，请刷新重试');
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function canCorrect(key: string) {
    if (!original.value || status.value !== 'APPROVED' || original.value.financeApproved === 'true' || !hasSources(original.value) || !canWrite(key, false)) return false;
    return key === 'quantity' ? can('adjust') && view('used') : key === 'price' && can('reprice');
  }
  function beginCorrection(line: Line, key: 'quantity' | 'price') {
    if (line.id && !locked.value && canCorrect(key)) correction.value = { line, key, value: line[key] };
  }
  const correctionChanged = computed(() => {
    const current = correction.value;
    return !!current?.line.id && canCorrect(current.key) && !!current.value && compareNumber(current.value, current.line[current.key]) !== 0;
  });
  async function saveCorrection() {
    const current = correction.value;
    const order = original.value;
    if (busy.value || !order || !current?.line.id || !correctionChanged.value || !canCorrect(current.key) || !isCurrentSession(session)) return;
    const issue = numberIssue(current.value ?? '', current.key);
    if (issue || !current.value) return message.warning(issue || '请输入新单价');
    const token = epoch;
    busy.value = true;
    try {
      const restore = panel.value?.captureScroll?.();
      const result = await api.adjust(order, current.line.id, current.key, current.value);
      await readOrder(result?.data, token, restore, 'adjust');
    } catch (error) {
      if (token === epoch && isCurrentSession(session)) writeFailed(error, true);
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  async function transfer(row?: SalesOrder, chosen: Id[] = []) {
    if (!row || locked.value || dirty.value || !canAllocateSales() || !allowed(row, 'transfer')) return;
    const scope = row.id === original.value?.id && detailTable.value?.hasQuery ? matched.value : undefined;
    const inScope = scope && new Set(scope.map((line) => line.id));
    if (inScope && !inScope.size) return;
    const token = epoch,
      snapshot = captureSession();
    const valid = () => token === epoch && isCurrentSession(snapshot) && !dirty.value && canAllocateSales() && allowed(row, 'transfer');
    busy.value = true;
    try {
      const { data } = await api.quotas(row.id);
      if (!valid()) return;
      if (scope && scope !== matched.value) return;
      const lineIds = quotaIds(inScope ? data.filter((line) => inScope.has(line.id)) : data, chosen);
      if (!lineIds.length) {
        message.warning(chosen.length ? '所选明细已无足够可配余量，请刷新后重选' : '当前订单没有可配货的明细');
        return;
      }
      if (!visible.value) session = snapshot;
      allocationSource.value = row.id;
      withStock.value = true;
      await nextTick();
      if (valid()) await stock.value?.open({ sales: { salesOrderId: row.id, version: row.version, lineIds } });
    } catch {
      if (valid()) message.warning('未能打开配货单，请刷新后核对订单余量和权限');
    } finally {
      if (epoch === token) busy.value = false;
    }
  }
  async function allocated() {
    const id = allocationSource.value;
    if (!id || !isCurrentSession(session) || !can('query')) return;
    if (!visible.value || original.value?.id !== id || dirty.value) return emit('reloadList', id);
    // 配货保存、审核均会通知来源。保留配货单实例与销售订单窗口，只更新本单的最新可配量。
    const token = ++epoch;
    busy.value = true;
    try {
      await readOrder(id, token, panel.value?.captureScroll?.(), 'allocation');
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  watch([() => user.loginStamp, () => user.permissionsReady, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], reset);
  onBeforeUnmount(reset);
  defineExpose({ visible, busy: locked, transfer, showModal, requestClose });
</script>
<style scoped lang="less">
  :global(.record-panel.sales-panel .record-panel-body) {
    background: var(--di-canvas);
  }
  :global(.record-panel.sales-panel .record-panel-footer) {
    height: auto;
    min-height: 56px;
    max-height: max(112px, 36dvh);
    overflow: auto;
    padding-block: 9px;
  }
  .sales-sheet {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap);
    align-content: start;
    color: var(--di-text);
  }
  .sheet-card {
    min-width: 0;
    background: var(--di-surface);
    padding: 12px;
    border: 1px solid var(--di-line);
    border-radius: var(--ant-border-radius-lg, 8px);
  }
  .sheet-card :deep(.inline-fields) {
    margin-bottom: 0;
  }
  .sheet-card :deep(.record-section-heading:only-child) {
    margin-bottom: 0;
  }
  .collapse {
    margin-left: auto;
  }
  .summary,
  .hint {
    font-size: 13px;
    color: var(--di-secondary);
    overflow-wrap: anywhere;
  }
  .header-grid :deep(.ant-picker),
  .sales-sheet :deep(.ant-input-number) {
    width: 100%;
    min-width: 0;
  }
  .readonly {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .linked-field {
    display: block;
    color: var(--di-secondary);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .hint {
    margin: 0 0 12px;
  }
  .header-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(196px, 100%), 1fr));
    gap: 12px 16px;
    .ant-form-item {
      margin: 0;
      min-width: 0;
    }
  }
  .blocked {
    display: block;
    font-size: 12px;
    color: var(--ant-color-error, #d4380d);
  }
  .work {
    container-type: inline-size;
  }
  .work :deep(.ant-tabs-nav) {
    margin: 0 0 14px;
  }
  .table-btn-block,
  .table-operate-block,
  .table-setting-block,
  .sales-actions {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .table-btn-block,
  .sales-actions {
    justify-content: space-between;
  }
  .table-btn-block {
    margin-bottom: 15px;
  }
  .sales-actions {
    width: 100%;
    min-height: 36px;
    padding-block: 2px;
    .ant-space {
      min-width: 0;
    }
  }
  .summary strong,
  .table-setting-block strong {
    color: var(--di-text);
  }
  .production-list {
    max-height: 64dvh;
    overflow: auto;
    section {
      border-bottom: 1px solid var(--di-border);
      padding: 12px 0;
    }
    p {
      margin: 6px 0 0;
      color: var(--di-text);
      overflow-wrap: anywhere;
    }
  }
  .sales-sheet :deep(.archive-summary) {
    background: var(--di-surface);
  }
  @container (max-width:540px) {
    .header-grid {
      grid-template-columns: repeat(auto-fit, minmax(min(168px, 100%), 1fr));
    }
    .table-btn-block .table-setting-block {
      margin-left: 0;
    }
  }
</style>
