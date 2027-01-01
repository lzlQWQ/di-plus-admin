<template>
  <RecordPanel
    ref="panel"
    class="cooperation-panel"
    :open="visible"
    :title="title"
    :navigation="navigation"
    :busy="busy || proofUploading"
    :dirty="dirty"
    :draft="tracked"
    :change-labels="names"
    :tracking-ready="extra.ready.value"
    :save-changes="editable ? save : undefined"
    :save-label="nextProduction ? '继续核对生产单' : queued.length ? '批量保存草稿' : '保存草稿'"
    @close="reset"
  >
    <a-alert v-if="savedIssue" type="warning" show-icon :message="savedIssue" />
    <div v-else class="coop-sheet">
      <RecordSection class="sheet-card" title="单据信息">
        <template #meta>
          <a-tag v-if="status" :color="status === 'POSTED' ? 'success' : status === 'APPROVED' ? 'processing' : undefined">{{
            states[status]
          }}</a-tag>
          <a-tag v-if="adjustmentPending(kind, original)" color="gold">调整待审</a-tag>
          <a-tag v-if="(kind === 'buyin' || kind === 'processin') && view('financeApproved') && original?.financeApproved === 'true'" color="success">已财审</a-tag>
          <span v-if="collapsed" class="summary">{{ summary }}</span>
          <a-button type="link" class="collapse" :aria-expanded="!collapsed" @click="collapsed = !collapsed"
            >{{ collapsed ? '展开单头' : '收起单头' }} <DownOutlined v-if="collapsed" /><UpOutlined v-else />
          </a-button>
        </template>
        <div :hidden="collapsed">
          <a-alert
            v-if="sampleLinked && view('sampleOrderId')"
            type="info"
            show-icon
            :message="'来源样品订单 · ' + (sampleSource?.number || draft.sampleOrderName)"
            :description="sampleSource
              ? '请选择外发工序并核对工厂、交期和工价。保存后只生成加工草稿，不自动审核或发出通知。'
              : '原样单的配码和件数已保留。要更换工厂或工序，请先处理下游单据，再作废后重新转单。'"
          />
          <a-alert v-if="activeBatch" type="info" show-icon
            :message="'同厂分单 · 第 ' + (queued.length + 1) + ' / ' + activeBatch.origins.length + ' 张'"
            description="逐单核对工序、数量、交期和扩展资料。最后一张统一保存，当前尚未写入。" />
          <a-space v-if="queued.length && canAllocate" wrap style="margin-bottom: 12px">
            <span>待保存 {{ queued.length }} 张，当前单另计</span>
            <a-tag v-for="(item, i) in queued" :key="item.key" :closable="!busy && !activeBatch" @close.prevent="removeQueued(i)">
              {{ item.title }}
            </a-tag>
            <span v-if="!activeBatch">下一张已复制明细和扩展值，请核对数量、工价与用料。</span>
          </a-space>
          <a-form :model="draft" class="header-grid" layout="vertical">
            <a-form-item
              v-for="key in mainFields"
              :key="key"
              :label="names[key]"
              :name="key"
              :data-design-field="key"
              :required="editable && required(key)"
            >
              <FileUpload
                v-if="key === 'receiptImage'"
                :key="original?.id || 'new'"
                :default-file-list="proofFiles"
                :disabled="busy || !write(key)"
                :show-upload-btn="write(key) && user.hasPermission('support:file:upload')"
                :max-upload-size="1"
                accept=".jpg,.jpeg,.png,.webp"
                button-text="上传凭图"
                @change="setProof"
                @pending="proofUploading = $event"
              />
              <EntryField
                v-else
                :row="draft"
                :kind="kind"
                :field="key"
                :label="names[key]"
                :readonly="!write(key) || busy || headerLocked(key)"
                v-on="{ change: setHeader.bind(null, key) }"
              />
              <ReferenceSummary
                v-if="key.endsWith('Id') && draft[key]"
                :kind="kind"
                :field="key"
                :row="draft"
                :enabled="visible && !collapsed && shown(key)"
              />
              <span v-if="key === 'warehouseId' && suggested && write(key)" class="summary">按默认规则带入，可更换</span>
              <span v-if="editable && !write(key)" class="blocked">无修改权限</span>
            </a-form-item>
          </a-form>
          <InlineFields :disabled="busy || !editable" :unsaved="busy || dirty" />
        </div>
      </RecordSection>
      <section v-if="tabs.length" class="sheet-card work" aria-label="单据明细">
        <a-tabs v-model:activeKey="tab" size="small">
          <a-tab-pane v-for="item in tabs" :key="item.key" :tab="item.title" />
        </a-tabs>
        <template v-if="tab === 'notes'">
          <a-form :model="draft" class="header-grid" layout="vertical">
            <a-form-item
              v-for="key in notesFields"
              :key="key"
              :name="key"
              :label="names[key]"
              :class="{ remark: key === 'remark' }"
              :data-design-field="key"
              :required="editable && required(key)"
            >
              <a-textarea
                v-if="key === 'remark' && write(key)"
                :value="text(draft[key])"
                :rows="4"
                :maxlength="500"
                :disabled="busy"
                aria-label="备注"
                @update:value="setHeader(key, $event)"
              />
              <EntryField
                v-else
                :row="draft"
                :kind="kind"
                :field="key"
                :label="names[key]"
                :readonly="!write(key) || busy"
                v-on="{ change: setHeader.bind(null, key) }"
              />
              <ReferenceSummary
                v-if="key === 'contractId' && draft[key]"
                :kind="kind"
                :field="key"
                :row="draft"
                :enabled="visible && tab === 'notes' && shown(key)"
              />
              <span v-if="editable && !write(key)" class="blocked">无修改权限</span>
            </a-form-item>
          </a-form>
        </template>
        <SizeMatrix
          v-else-if="tab === 'matrix' && showMatrix"
          :kind="kind"
          :rows="outputs"
          :row-key="rowKey"
          :collapsed="collapsed"
          :show-sku="config.columns.includes('skuId') && view('skuId')"
          :by-bin="matrixByBin"
          :editable="!busy && cellWrite('quantity')"
          @change="changeMatrix"
        />
        <div v-else-if="view('lines') && (tab === 'OUTPUT' || tab === 'BOM')" class="line-grid">
          <div class="table-btn-block line-actions" :class="{ 'can-edit-lines': editable }">
            <div class="table-operate-block">
              <a-button
                v-if="sourced && kind !== 'material' && mayAppend && !activeBatch"
                type="primary"
                data-design-button="来源带入"
                data-design-trigger="saved"
                :disabled="busy || !source"
                @click="picking = true"
              >
                <ImportOutlined />从{{ mpsNumber ? '生产制单' : sourceTitle }}带入
              </a-button>
              <a-button
                v-if="canImportBom"
                :data-design-button="tab === 'OUTPUT' ? '按订单加工' : '带入订单 BOM'"
                data-design-trigger="saved"
                :disabled="busy"
                @click="pickingBom = true"
              ><ImportOutlined />{{ tab === 'OUTPUT' ? '按订单加工' : '带入订单 BOM' }}</a-button>
              <a-button
                v-if="!sourced && mayAppend"
                type="primary"
                data-design-button="添加明细"
                data-design-trigger="saved"
                :disabled="busy"
                @click="add"
              >
                <PlusOutlined />添加明细
              </a-button>
              <a-button
                v-if="mayAppend"
                data-design-button="复制明细"
                data-design-trigger="saved"
                :disabled="busy || !checkedRows.length || (!!activeBatch && tab === 'OUTPUT')"
                @click="duplicate"
                >复制明细</a-button
              >
              <a-button
                v-if="write('lines') && !(sampleLinked && tab === 'OUTPUT')"
                danger
                data-design-button="移除明细"
                data-design-trigger="saved"
                :disabled="busy || !checkedRows.length || (!!activeBatch && tab === 'OUTPUT')"
                @click="remove"
                >移除所选</a-button
              >
              <a-button
                v-if="kind === 'process' && tab === 'OUTPUT' && cellWrite('price')"
                :disabled="busy || checkedRows.length < 2"
                @click="copyPrice"
              >按首行填工价</a-button>
              <a-button
                v-if="mayUsePriceTemplate"
                :disabled="busy || !!priceHint"
                @click="choosePrices"
              >套用工价</a-button>
              <RowSettings group="lines" :disabled="busy || dirty" />
            </div>
            <div class="table-setting-block">
              <span v-if="checkedRows.length">已选 {{ checkedRows.length }} 行</span>
              <span v-if="view('quantity') && activeRows.length"
                >{{ kind === 'consume' ? '实耗' : '数量合计' }} <strong>{{ total(activeRows, 'quantity') }}</strong></span
              >
              <span v-if="kind === 'consume' && view('lossQuantity') && activeRows.length"
                >损耗 <strong>{{ total(activeRows, 'lossQuantity') }}</strong></span
              >
            </div>
          </div>
          <p v-if="hint || priceHint" class="hint">{{ hint }} {{ priceHint }}</p>
          <div v-if="!editable && !activeRows.length" class="line-empty" role="status">
            {{ tab === 'BOM' ? '暂无用料明细' : '暂无明细' }}
          </div>
          <RecordTable
            @column-visibility="rowAnchors.changed"
            v-else
            ref="detailTable"
            :table-id="detailTableId"
            @query-change="queryChanged"
            @local-rows="syncRows"
            :key="tab"
            :row-key="rowKey"
            :columns="columns"
            :data-source="activeRows"
            :pagination="false"
            :row-selection="write('lines') ? { selectedRowKeys: checked, onChange: select } : undefined"
            :scroll="{ x: 'max-content', y: detailHeight }"
            size="small"
            bordered
            data-change-field="lines"
          >
            <template #bodyCell="{ record, column }">
              <span v-if="column.dataIndex === 'idx'">{{ lineNumbers.get(rowKey(record)) }}</span>
              <span v-else-if="column.dataIndex === 'amount'">{{ displayDecimal(editable ? lineAmount(record) : record.amount) }}</span>
              <RowCell v-else-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="lines" :editable="write('lines') && !busy" />
              <template v-else>
                <EntryField
                  :kind="kind"
                  :row="record"
                  :field="column.dataIndex"
                  :label="names[column.dataIndex]"
                  :warehouse="text(draft.warehouseId)"
                  :readonly="busy || !cellWrite(column.dataIndex) || lockedReference(record, column.dataIndex)"
                  v-on="{ change: setLine.bind(null, record, column.dataIndex) }"
                />
                <span v-if="lockedReference(record, column.dataIndex)" class="blocked">关联字段不可修改</span>
                <span
                  v-else-if="editable && !(config.outside && column.dataIndex === 'stockId') && (!write('lines') || !write(column.dataIndex))"
                  class="blocked"
                  >无修改权限</span
                >
              </template>
            </template>
            <template #emptyText>{{ activeRows.length ? '暂无符合筛选条件的明细' : emptyMessage }}</template>
          </RecordTable>
        </div>
      </section>
      <ArchiveSummary :fields="audit" />
    </div>
    <template #footer="{ close: leave }">
      <div class="coop-actions">
        <a-space wrap>
          <a-button :disabled="busy" @click="leave">{{ editable && (!original || dirty) ? '取消' : '关闭' }}</a-button>
          <a-button v-if="nextProduction && canAllocate" type="primary" :disabled="busy" @click="advanceProduction">
            确认本单并带入下一张
          </a-button>
          <a-button v-else-if="editable" type="primary" data-design-button="保存" :loading="busy" :disabled="!!original && !dirty" @click="save"
            >{{ queued.length ? '批量保存草稿（' + (queued.length + 1) + ' 张）' : '保存草稿' }}</a-button
          >
          <a-button v-if="canAllocate && !activeBatch" :disabled="busy || !source || queued.length >= 29" @click="enqueue">
            加入批次并继续分配
          </a-button>
          <a-button
            v-for="key in operations"
            :key="key"
            :danger="['delete', 'void', 'reverse'].includes(key)"
            :data-design-button="actions[key]"
            :data-design-key="actions[key]"
            :disabled="busy || dirty"
            @click="transition(key)"
            >{{ actions[key] }}</a-button
          >
          <MaterialReceiptTrace
            v-if="visible && original && !busy && !dirty && !savedIssue && !proofUploading && materialTrace"
            :kind="kind"
            :row="original"
          />
          <BuyReceiptTrace
            v-if="visible && original && !busy && !dirty && !savedIssue && !proofUploading && currentTrace"
            :kind="kind"
            :row="original"
          />
          <a-dropdown v-if="downstream.length" :trigger="['click']" :disabled="busy || dirty">
            <a-button>转单 <DownOutlined /></a-button>
            <template #overlay>
              <a-menu>
                <a-menu-item v-for="target in downstream" :key="target" @click="transfer(target)">转{{ configs[target].title }}</a-menu-item>
              </a-menu>
            </template>
          </a-dropdown>
        </a-space>
        <a-space v-if="!savedIssue" wrap class="summary">
          <span v-if="kind === 'settle'">仅记内部台账</span>
          <span v-if="totals.quantity != null"
            >{{ names.totalQuantity }} <strong>{{ displayDecimal(totals.quantity) }}</strong></span
          >
          <span v-if="totals.amount != null"
            >总金额 <strong>¥ {{ displayDecimal(totals.amount) }}</strong></span
          >
        </a-space>
      </div>
    </template>
  </RecordPanel>
  <ProcessingBomPicker
    v-if="visible && pickingBom && canImportBom"
    :write="write"
    :output="tab === 'OUTPUT'"
    :order="text(draft.productionName)"
    :order-id="source"
    :remaining="500 - lines.length"
    @append="appendBom"
    @close="pickingBom = false"
  />
  <ProcessingApproval v-if="approval" :key="approval.row.id" :job="approval" />
  <PriceTemplate
    v-if="visible && priceScope && mayUsePriceTemplate"
    :factory-id="priceScope.factoryId"
    :process-id="priceScope.processId"
    :targets="priceScope.targets"
    @apply="applyPrices"
    @close="priceScope = undefined"
  />
  <SourcePicker
    v-if="visible && picking && source && sourced && mayAppend"
    :kind="kind"
    :source="source"
    :field="reference"
    :title="mpsNumber ? '生产制单' : sourceTitle"
    :source-label="mpsNumber || text(draft[labelKey(sourceField)])"
    :mps-id="text(draft.mpsId)"
    :process="text(draft.processId)"
    :editing-id="kind === 'processin' || kind === 'process' ? original?.id : undefined"
    :lines="lines"
    :previous="previousLines"
    :fields="sourceFields"
    :with-loss="kind === 'consume' && write('lossQuantity')"
    @append="append"
    @close="picking = false"
  />
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { ref, shallowRef, computed, watch, nextTick, onBeforeUnmount } from 'vue';
  import dayjs from 'dayjs';
  import { Modal, message } from 'ant-design-vue';
  import { DownOutlined, UpOutlined, ImportOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import { useInlineFields } from '/@/components/business/design/inline';
  import type { Module } from '/@/components/business/design/modules';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import {
    canTransferProcessing, matchesProcessingDraft, processingRequest, sampleDraft,
    type ProcessingSource, type SampleRef,
  } from '/@/api/business/sample/sample-processing';
  import { sampleProcessingApi } from '/@/api/business/sample/sample-processing-api';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { coversProduction, matchesSavedDraft, noticeInput, type FactoryBatch, type PreparedProduction, type ProductionOrigin } from './notice-allocation';
  import type { NoticeBatchInput } from '/@/api/business/cooperation/cooperation-api';
  import { recommendWarehouse } from '/@/api/business/basic/warehouse-rule/warehouse-rule-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import {
    cooperationApi,
    captions,
    configs,
    sourceCaption,
    canView,
    actions,
    allowed,
    adjustmentPending,
    canTransfer,
    canUsePick,
    pickSources,
    targets,
    labelKey,
    numeric,
    states,
    changes,
    type Kind,
    type DocumentRow,
    type Line,
    type Option,
  } from '/@/api/business/cooperation/cooperation-api';
  import EntryField from '/@/components/business/cooperation/components/entry-field.vue';
  import ReferenceSummary from './components/reference-summary.vue';
  import { outsideLots, useCooperationFields, useProjection } from './references';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import SourcePicker from '/@/components/business/cooperation/components/source-picker.vue';
  import PriceTemplate from '/@/components/business/cooperation/components/price-template.vue';
  import { decimalIssue, type PriceTarget, type PriceChange } from '/@/components/business/cooperation/components/price-template';
  import { traceEntry } from '/@/api/business/cooperation/buy-receipt-trace-api';
  import { materialTraceEntry } from '/@/api/business/cooperation/material-receipt-trace-api';
  import MaterialReceiptTrace from '/@/components/business/cooperation/components/MaterialReceiptTrace.vue';
  import BuyReceiptTrace from '/@/components/business/cooperation/components/BuyReceiptTrace.vue';
  import ProcessingBomPicker from '/@/components/business/cooperation/components/ProcessingBomPicker.vue';
  import ProcessingApproval from '/@/components/business/cooperation/components/processing-approval.vue';
  import { ApprovalStopped, useProcessingApproval } from '/@/components/business/cooperation/components/processing-approval';
  import { canUsePlan } from '/@/components/business/cooperation/components/processing';
  import SizeMatrix from '/@/components/business/cooperation/components/size-matrix.vue';
  import {
    fromSource,
    total,
    validQuantity,
    validConsumption,
    text,
    lineAmount,
    outputAmount,
    sizedOutput,
  } from '/@/components/business/cooperation/components/detail-lines';

  const props = defineProps<{ kind: Kind; ids?: string[] }>();
  const emit = defineEmits<{ saved: []; transfer: [kind: Kind, row: DocumentRow] }>();
  const kind = props.kind;
  const config = configs[kind];
  const api = cooperationApi(kind);
  const { approval, transitionWithPlan, stopApproval } = useProcessingApproval(kind);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const user = useUserStore();
  const extra = useInlineFields(config.resource as Module);
  const rowFields = useRowColumns(extra.design);
  const names: Record<string, string> = { ...captions, extensions: '动态字段', lines: '明细' };
  const sourceField = config.source ? 'sourceId' : 'productionId';
  const reference = config.source ? 'sourceLineId' : kind === 'material' ? 'sourceBomId' : 'productionLineId';
  const sourceTitle = sourceCaption(kind);
  if (config.source) names.sourceId = sourceTitle;
  if (config.outside) {
    names.warehouseId = '原发料仓库';
    names.stockId = '原库存批次';
    names.quantity = kind === 'consume' ? '实耗数量' : '退料数量';
    if (kind === 'consume') names.totalQuantity = '核销合计（含损耗）';
  }
  const readOnly = ref(false);
  const suggested = ref(false);
  let useDefault = false;
  const visible = ref(false),
    busy = ref(false),
    picking = ref(false),
    collapsed = ref(false);
  const draft = ref<DocumentRow>({}),
    original = ref<DocumentRow>();
  const materialTrace = computed(() => original.value && materialTraceEntry(kind, original.value));
  const currentTrace = computed(() => original.value && traceEntry(kind, original.value));
  const recordIds = ref<string[]>([]);
  const initial = ref('');
  const savedIssue = ref('');
  const tab = ref('');
  const checked = ref<string[]>([]);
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
  const can = (key: string) => user.permissionsReady && user.hasPermission(config.permission + key);
  const view = (key: string) => canView(kind, key);
  const sampleSource = shallowRef<ProcessingSource>();
  const sampleLinked = computed(() => kind === 'process' && !!(sampleSource.value || original.value?.sampleOrderId));
  const canProcessSample = () => kind === 'process' && canTransferProcessing(user, view);
  const proofUploading = ref(false);
  const proofFiles = computed<UploadPreviewFile[]>(() => {
    const current = original.value;
    if (!current || !view('receiptImage') || typeof current.receiptImage !== 'string') return [];
    return [{
      id: current.receiptImage,
      fileName: '入库凭图',
      fileType: 'image/png',
      fileUrl: typeof current.receiptPreview === 'string' ? current.receiptPreview : undefined,
    }];
  });
  function setProof(files: UploadPreviewFile[]) {
    setHeader('receiptImage', files[0]?.id);
  }
  const status = computed(() => (view('status') ? original.value?.status : undefined));
  const title = computed(
    () => config.title + (savedIssue.value ? '' : original.value ? (view('number') && original.value.number ? ' · ' + original.value.number : '') : ' · 新建')
  );
  const source = computed(() => (view(sourceField) ? text(draft.value[sourceField]) : undefined));
  const mpsNumber = computed(() => (kind === 'process' && view('mpsId') ? text(draft.value.mpsName) : undefined));
  const lines = computed(() => draft.value.lines ?? []);
  const queued = ref<{ body: DocumentRow; key: string; title: string }[]>([]);
  const activeBatch = shallowRef<{
    payload: NoticeBatchInput;
    origins: FactoryBatch['orders'];
    factory: Option;
    prepared: PreparedProduction[];
  }>();
  const nextProduction = computed(() => !!activeBatch.value && queued.value.length + 1 < activeBatch.value.origins.length);
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value, allocations: queued.value.map((row) => row.key) }));
  const dirty = computed(() => visible.value && !savedIssue.value && (queued.value.length > 0 || extra.dirty.value || initial.value !== draftValue(draft.value)));
  const editable = computed(
    () =>
      !readOnly.value &&
      can('query') &&
      (original.value ? status.value === 'DRAFT' && can('update') : can('add')) &&
      (!(config.source || draft.value.productionId || original.value?.productionId || sampleLinked.value) || can('transfer'))
  );
  const fieldRight = (key: string) => view(key) && user.canEditField(config.resource + (original.value ? '' : 'Create'), key);
  const write = (key: string) => editable.value && fieldRight(key) && (!['productionId', 'mpsId', 'sourceBomId'].includes(key) ||
    (can('transfer') && (kind !== 'material' || (user.hasPermission('order:materialplan:transfer') && user.hasPermission('order:productionorder:transfer')))));
  const required = (key: string) => config.required.includes(key) || (sampleLinked.value && key === 'processId') || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const shown = (key: string) =>
    view(key) &&
    (extra.design.shown(key) || required(key)) &&
    (editable.value || !!extra.design.designing?.value || !!text(draft.value[labelKey(key)])?.trim());
  const noteKeys = ['contractId', 'extraFee', 'remark'];
  const mainFields = computed(() => config.headers.filter((key) => !noteKeys.includes(key) && shown(key) &&
    (!sampleLinked.value || !['productionId', 'mpsId'].includes(key))));
  const notesFields = computed(() => config.headers.filter((key) => noteKeys.includes(key) && shown(key)));
  const summary = computed(() =>
    mainFields.value
      .map((key) => text(draft.value[labelKey(key)]))
      .filter(Boolean)
      .join(' · ')
  );
  const audit = computed(() =>
    original.value
      ? ['createByName', 'createTime', 'updateByName', 'updateTime'].filter(view).map((key) => ({
          key,
          title: names[key],
          text: text(original.value?.[key]) || '—',
        }))
      : []
  );
  const operations = computed(() =>
    !readOnly.value && original.value ? Object.keys(actions).filter((key) => allowed(kind, original.value!, key)) : []
  );
  const downstream = computed(() =>
    !readOnly.value && original.value ? targets(kind).filter((target) => canTransfer(kind, target, original.value)) : []
  );
  const outputTitle =
    kind === 'refund'
      ? '退料明细'
      : kind === 'consume'
      ? '用料核销'
      : config.pick
      ? '领料明细'
      : config.columns.includes('styleId')
      ? '款色与尺码'
      : '加工物料';
  const showMatrix = computed(
    () =>
      config.columns.includes('styleId') &&
      ['lines', 'lineType', 'styleId', 'po', 'color', 'size', 'price', 'quantity', 'totalQuantity'].every(view) &&
      ((!config.source && !source.value) || (view(sourceField) && view(reference))) &&
      outputs.value.some(sizedOutput)
  );
  const tabs = computed(() => {
    const items = [];
    if (view('lines')) {
      items.push({ key: 'OUTPUT', title: outputTitle + ' · ' + outputs.value.length });
      if (showMatrix.value) items.push({ key: 'matrix', title: '横向配码' });
      if (config.bom && view('lineType')) items.push({ key: 'BOM', title: '用料 BOM · ' + materials.value.length });
    }
    if (notesFields.value.length) items.push({ key: 'notes', title: notesFields.value.some((key) => key !== 'remark') ? '合同与费用' : '备注' });
    return items;
  });
  const outputs = computed(() => lines.value.filter((row) => row.lineType !== 'BOM'));
  const matrixByBin = computed(() => view('binId') && outputs.value.some((row) => !!row.binId));
  const materials = computed(() => lines.value.filter((row) => row.lineType === 'BOM'));
  const totals = computed(() => {
    const estimate = editable.value && view('lines') && outputs.value.length > 0;
    return {
      quantity: view('totalQuantity')
        ? estimate
          ? total(outputs.value, 'quantity', kind === 'consume' ? 'lossQuantity' : undefined)
          : draft.value.totalQuantity
        : undefined,
      amount: view('totalAmount') ? (estimate ? outputAmount(outputs.value, text(draft.value.extraFee)) : draft.value.totalAmount) : undefined,
    };
  });
  const activeRows = computed(() => (tab.value === 'BOM' ? materials.value : outputs.value));
  const detailHeight = computed(() => {
    if (activeRows.value.length < 2) return undefined;
    return collapsed.value ? 'max(260px,calc(100dvh - 350px))' : 'max(260px,calc(100dvh - 510px))';
  });
  const detailTableId = computed(() => {
    if (tab.value !== 'BOM') return TABLE_ID_CONST.COOPERATION_LINES[kind];
    return kind === 'process' ? TABLE_ID_CONST.EMBEDDED.COOPERATION_PROCESS_BOM : TABLE_ID_CONST.EMBEDDED.COOPERATION_MATERIAL_BOM;
  });
  const { detailTable, matched, syncRows, queryChanged } = useDetailPage(activeRows, checked, rowKey);
  const lineNumbers = computed(() => new Map(activeRows.value.map((row, index) => [rowKey(row), index + 1])));
  // 表头排序决定“首行”，原单行号不随排序变化。编辑后离开筛选结果的记录立即取消勾选。
  const checkedRows = computed(() => {
    const keys = new Set(checked.value);
    return matched.value.filter((row) => keys.has(rowKey(row)) && lineNumbers.value.has(rowKey(row)));
  });
  function sameSelection(rows: Line[]) {
    return rows.length === checkedRows.value.length && rows.every((row, index) => row === checkedRows.value[index]);
  }
  const sourced = computed(() => tab.value === 'OUTPUT' && (!!config.source || !!source.value));
  const lineKeys = (bom: boolean) =>
    config.columns.filter((key) => {
      if (key === 'lineType') return false;
      if (kind === 'material') return key !== 'sourceBomId' || (!bom && !!source.value);
      if (kind !== 'process') return true;
      return bom
        ? !['productionLineId', 'styleId', 'po', 'color', 'size'].includes(key)
        : !['materialId', 'spec'].includes(key) && (key !== 'productionLineId' || !!source.value);
    });
  const previousLines = computed(() =>
    original.value?.[sourceField] === source.value && original.value?.processId === draft.value.processId ? original.value?.lines ?? [] : []
  );
  // 原批次仅展示，不进入可编辑列或差异提交。
  function displayKeys(bom: boolean) {
    const fields = lineKeys(bom);
    if (config.outside) fields.splice(fields.indexOf('quantity'), 0, 'stockId');
    return fields;
  }
  const sourceFields = computed(() => [...displayKeys(false), 'available'].filter((key) =>
    (key !== 'skuId' || kind === 'processin') && (key !== 'stockId' || config.outside) && view(key)
  ));
  function columnWidth(key: string) {
    if (key === 'stockId' || key === 'lineRemark') return 218;
    if (key === reference) return 212;
    if (key.endsWith('Id')) return editable.value ? 198 : 170;
    if (['quantity', 'lossQuantity', 'price', 'amount'].includes(key)) return editable.value ? 128 : 110;
    return cellWrite(key) ? 126 : 92;
  }
  const lineColumns = computed(() => [
    { dataIndex: 'idx', title: '行', width: 52, headerQuery: false },
    ...[...displayKeys(tab.value === 'BOM'), 'amount']
      .filter((key) => view(key) && (editable.value || activeRows.value.some((row) => row[key] != null)))
      .map((key) => ({
        dataIndex: key,
        title: (kind === 'material' && tab.value === 'OUTPUT' && key === 'price' ? '加工工价（元）' : names[key]) +
          (editable.value && (required(key) || key === reference || ['styleId', 'materialId'].includes(key)) ? ' *' : ''),
        ...detailHeader(numeric.has(key), (row: Line) => key === 'amount' && editable.value ? lineAmount(row) : row[labelKey(key)]),
        width: columnWidth(key),
      })),
    ...rowFields.columns('lines'),
  ]);
  const rowAnchors = useReferenceAnchors();
  const lineVisible = (key: string) =>
    visible.value && (tab.value === 'OUTPUT' || tab.value === 'BOM') && view('lines') && view(key) &&
    rowAnchors.visible(key) && lineColumns.value.some(column => column.dataIndex === key);
  const lineReferences = useCooperationFields<Line>({
    kind, fields: config.columns, rows: () => activeRows.value, visible: lineVisible,
  });
  const outsideStock = outsideLots();
  const stockReferences = useProjection<Line>({
    source: 'supplyInventory', label: '库存批次', slot: 'outsideStock',
    rows: () => activeRows.value, id: outsideStock.id,
    enabled: () => config.outside && lineVisible('stockId') && view('sourceLineId'),
  });
  const planReferences = useProjection<Line>({
    source: 'materialPlan', label: '用料计划', slot: 'sourcePlan',
    enabled: () => kind === 'material' && lineVisible('sourceBomId') && shown('productionId'),
    rows: () => activeRows.value,
    id: row => row.sourceBomId ? draft.value.productionId : undefined,
  });
  const columns = computed(() => [...lineColumns.value, ...lineReferences.value, ...stockReferences.value, ...planReferences.value]);
  const mayAppend = computed(
    () =>
      (!sampleLinked.value || tab.value === 'BOM') &&
      write('lines') &&
      write('lineType') &&
      write('quantity') &&
      lineKeys(tab.value === 'BOM')
        .filter((key) => required(key) || key === reference || ['styleId', 'materialId'].includes(key))
        .every(write)
  );
  const pickingBom = ref(false);
  const canImportBom = computed(() =>
    kind === 'material' && mayAppend.value && canUsePlan(user, write) &&
    (tab.value === 'BOM' || (tab.value === 'OUTPUT' && (!outputs.value.length || !!source.value) &&
      write('productionId') && write('sourceBomId') && write('spec')))
  );
  function appendBom(rows: Line[], production?: Option) {
    if (!pickingBom.value || !canImportBom.value || busy.value || !isCurrentSession(session) || !rows.length) return;
    if (lines.value.length + rows.length > 500) return message.warning('产出和用料合计最多 500 行，请减少选择或按 BOM 汇总');
    if (tab.value === 'OUTPUT') {
      if (!production || (source.value && source.value !== production.value)) return message.warning('同一加工单请选同一张生产订单');
      setValue(draft.value, 'productionId', production.value, production);
    }
    (draft.value.lines ??= []).push(...rows);
    checked.value = [];
    pickingBom.value = false;
    extra.design.queue(tab.value === 'OUTPUT' ? '详情·按订单加工' : '详情·带入订单 BOM');
  }
  const cellWrite = (key: string) =>
    write('lines') &&
    write(key) &&
    key !== 'amount' &&
    !(config.outside && key === 'stockId') &&
    key !== reference &&
    !(sampleLinked.value && tab.value !== 'BOM' && ['styleId', 'quantity', 'color', 'size'].includes(key)) &&
    !(sourced.value && ['styleId', 'materialId', 'po', 'color', 'size', 'spec'].includes(key));
  const hint = computed(() => {
    if (!editable.value) return '';
    if (sampleLinked.value && tab.value === 'OUTPUT') return '样单配码和件数不可改动，可填写加工价并另录用料。';
    if (!mayAppend.value) return '缺少明细新增所需的字段权限';
    if (tab.value === 'BOM') return '填写本单耗用的面辅料总量，作为领料依据。用料不计入产出合计。';
    if (kind === 'material' && source.value) return '按同一生产订单的用料带入，审核时按公司设置校验累计量。移除全部产出可换单。';
    if (kind === 'material' && view('price')) return '按产出物料填写加工数量和每单位工价。原料请在「用料 BOM」中登记。';
    if (mpsNumber.value) return '子款按本制单、本工序剩余件数加工，工价单独填写。普通款还受生产订单剩余数量限制。';
    if (kind === 'process' && source.value && view('mpsId')) return '已拆分的套装请先选对应的子款制单，再带入明细。';
    if (kind === 'processin' && view('skuId')) return '子款按制单配码入库，请核对带入的货品规格。自制与外协入库共用同一份制单额度。';
    if (sourced.value && !source.value) return '请先选择' + sourceTitle + '，再按可用量带入明细。';
    if (kind === 'refund') return '退料与核销共用领料余额。过账后退回原仓库、原批次。';
    if (kind === 'consume') return '实耗与损耗合计冲减在外余额，不再扣减仓库库存。仅登记损耗时，实耗填 0。';
    if (kind === 'fabricissue' || kind === 'accessoryissue') {
      return '按采购单位领料，跨批次可复制行并拆分数量。专供批次仅限对应原料行，不能直接或间接领回本单产出。';
    }
    if (config.pick) return '按采购单位录入数量。选择仓库后按明细分配库存批次，跨批次可复制行并拆分数量。';
    if (sourced.value) return '保存草稿后占用来源额度。可分批带入，每次只填写本次数量。';
    return '';
  });
  const emptyMessage = computed(() => (mayAppend.value ? (sourced.value ? '选择来源并带入明细' : '点击「添加明细」开始录入') : '暂无明细'));
  provideRowSheet(
    () => draft.value,
    () => write('lines') && !busy.value,
    () => original.value
  );
  watch(
    tab,
    () => {
      checked.value = [];
      picking.value = false;
      priceScope.value = undefined;
    },
    { flush: 'sync' }
  );
  watch(tabs, (items) => {
    if (!items.some((item) => item.key === tab.value)) tab.value = items[0]?.key ?? '';
  });

  const navigation = computed(() => {
    const id = original.value?.id;
    if (!id) return;
    const ids = recordIds.value.length ? recordIds.value : props.ids ?? [];
    const index = ids.indexOf(id);
    if (index < 0) return;
    return {
      position: index + 1 + ' / ' + ids.length,
      previous: index > 0 ? () => open({ id: ids[index - 1], ids }) : undefined,
      next: index < ids.length - 1 ? () => open({ id: ids[index + 1], ids }) : undefined,
    };
  });

  function select(keys: string[]) {
    if (busy.value || !write('lines')) return;
    const available = new Set(matched.value.map(rowKey));
    checked.value = keys.filter((key) => available.has(key));
  }
  function setValue(row: Line, key: string, value?: string, option?: Option) {
    row[key] = value;
    if (key.endsWith('Id')) row[labelKey(key)] = option?.label;
  }
  function lockedReference(row: Line, key: string) {
    if (!editable.value || sourced.value || !row[key] || !cellWrite(key)) return false;
    const children = key === 'styleId' ? ['color', 'size'] : key === 'materialId' ? ['spec'] : [];
    return children.some((field) => !cellWrite(field) && (!!row.id || !!row[field]));
  }
  function setLine(row: Line, key: string, value?: string, option?: Option) {
    if (busy.value || !cellWrite(key) || lockedReference(row, key) || row[key] === value) return;
    setValue(row, key, value, option);
    if (key === 'styleId') {
      for (const variant of ['color', 'size']) if (cellWrite(variant)) row[variant] = undefined;
    }
    if (key === 'materialId' && cellWrite('spec')) row.spec = undefined;
  }
  function changeMatrix(row: Line, value?: string) {
    if (tab.value === 'matrix' && showMatrix.value && outputs.value.includes(row) && sizedOutput(row)) setLine(row, 'quantity', value);
  }
  const returning = kind === 'buyreturn' || kind === 'processreturn' || config.outside;
  const singleMaterial = computed(() => {
    if (!config.materialType || !view('materialId')) return;
    const material = text(lines.value[0]?.materialId);
    return material && lines.value.every((row) => row.materialId === material) ? material : undefined;
  });
  function mayRecommend() {
    return (
      visible.value &&
      useDefault &&
      write('warehouseId') &&
      !original.value &&
      (config.pick || config.inbound) &&
      !lines.value.some((row) => row.stockId || row.binId)
    );
  }
  // 先应用业务默认仓。带入单一物料时可再按分类匹配，用户选仓、选批次或选库位后即停止自动替换。
  watch([visible, singleMaterial], async ([open, materialId], _, onCleanup) => {
    if (!open || !mayRecommend()) return;
    const token = epoch;
    let cancelled = false;
    onCleanup(() => {
      cancelled = true;
    });
    try {
      const match = await recommendWarehouse('cooperation', kind, { field: 'warehouseId', materialId });
      if (cancelled || token !== epoch || !isCurrentSession(session) || !mayRecommend() || busy.value || confirm) return;
      if (!match && !suggested.value) return;
      const wasClean = !dirty.value;
      draft.value.warehouseId = match?.id;
      draft.value.warehouseName = match?.label;
      suggested.value = !!match;
      if (wasClean) initial.value = draftValue(draft.value);
    } catch {
      // 推荐失败时保留正常选仓入口，接口错误由公共请求层提示。
    }
  });
  function headerLocked(key: string) {
    if (sampleLinked.value && (['productionId', 'mpsId'].includes(key) ||
        (key === 'factoryId' && !!(sampleSource.value?.factoryId || original.value)) ||
        (key === 'processId' && !!original.value))) return true;
    if (activeBatch.value && ['productionId', 'factoryId', 'mpsId'].includes(key)) return true;
    if (kind === 'material' && key === 'productionId') return true;
    if (returning && key === 'sourceId' && !write('warehouseId')) return true;
    if (returning && key === 'warehouseId') return true;
    if (key === 'productionId' && draft.value.mpsId && !write('mpsId')) return true;
    if (key === 'mpsId' && (!write('lines') || !write(reference) || !user.canViewField('mpsOrder', 'quantity')
        || !user.canViewField('mpsOrder', 'lines') || !user.canViewField('mpsOrder', 'productionLineId'))) return true;
    if ((key === sourceField || key === 'mpsId') && outputs.value.length && (!write('lines') || !view(reference) || !removable(outputs.value)))
      return true;
    if (key === 'warehouseId' && config.pick && lines.value.length && (!write('lines') || !write('stockId'))) return true;
    if (key === 'warehouseId' && config.inbound && lines.value.some((row) => row.id || row.binId) && (!write('lines') || !write('binId')))
      return true;
    return false;
  }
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
  function setHeader(key: string, value?: string, option?: Option) {
    if (busy.value || !write(key) || headerLocked(key) || draft.value[key] === value) return;
    if (returning && key === 'sourceId' && value && !option?.warehouseId) {
      message.warning('该来源的原仓库不可用，请核对仓库及来源权限');
      return;
    }
    if (config.outside && key === 'sourceId' && value && !pickSources.some((s) => s === option?.sourceKind && canUsePick(s))) {
      message.warning('无法使用该领料单，请核对领料明细和库存批次权限');
      return;
    }
    const discard = (key === sourceField || key === 'mpsId') && outputs.value.length > 0;
    const dependent = config.pick ? 'stockId' : config.inbound ? 'binId' : undefined;
    const changeStock = key === 'warehouseId' && dependent && lines.value.some((r) => r[dependent]);
    const apply = () => {
      if (!write(key) || headerLocked(key)) return;
      if (discard) {
        draft.value.lines = [...materials.value];
        checked.value = [];
      }
      if (key === 'warehouseId') {
        useDefault = false;
        suggested.value = false;
      }
      if (changeStock) for (const row of lines.value) setValue(row, dependent);
      if (key === 'productionId') setValue(draft.value, 'mpsId');
      setValue(draft.value, key, value, option);
      if (returning && key === 'sourceId' && write('warehouseId')) {
        draft.value.warehouseId = option?.warehouseId;
        draft.value.warehouseName = option?.warehouseName;
      }
      if (key === sourceField || key === 'mpsId') tab.value = 'OUTPUT';
    };
    if (discard || changeStock)
      ask(
        discard
          ? '切换来源会清空现有来源明细，确认继续？'
          : config.inbound
          ? '更换仓库将清空已选择的库位，确认继续？'
          : '更换仓库需要重新选择所有库存批次，确认继续？',
        apply,
        true
      );
    else apply();
  }
  function copyValues(row: Line, keys: string[]) {
    const result: Line = {};
    for (const key of keys) {
      if (!write(key) || row[key] == null) continue;
      result[key] = row[key];
      if (key.endsWith('Id')) result[labelKey(key)] = row[labelKey(key)];
    }
    return result;
  }
  function copyLine(row: Line) {
    const result = copyValues(row, config.columns);
    if (config.outside && view('stockId') && row.stockName) {
      result.stockName = row.stockName;
      outsideStock.bind(result, row.sourceLineId, outsideStock.id(row));
    }
    rowFields.copy('lines', row, result);
    return result;
  }
  function append(rows: Option[]) {
    if (!picking.value || busy.value) return;
    addSources(rows);
  }
  function addSources(rows: Option[]) {
    if (!sourced.value || !source.value || !mayAppend.value) return;
    const incoming = rows.map((row) => fromSource(row, reference, write, (key) => lineKeys(false).includes(key) && view(key)));
    if (config.outside && view('stockId')) incoming.forEach((row, index) => {
      row.stockName = rows[index].stockName;
      outsideStock.bind(row, rows[index].value, rows[index].stockId);
    });
    const blocked = rows.some((row) =>
      ['styleId', 'materialId', 'color', 'size', 'po', 'spec'].some((key) => row[key] != null && lineKeys(false).includes(key) && !write(key))
    );
    if (blocked) return message.warning('缺少来源明细对应字段的填写权限，请联系管理员');
    if (view('price') && !write('price') && rows.some((row) => row.price != null)) message.warning('没有单价填写权限，本次未带入单价');
    (draft.value.lines ??= []).push(...incoming);
    picking.value = false;
    checked.value = [];
    extra.design.queue('详情·来源带入');
  }
  function add() {
    if (!mayAppend.value || sourced.value || busy.value) return;
    (draft.value.lines ??= []).push({ lineType: tab.value });
    extra.design.queue('详情·添加明细');
  }
  function duplicate() {
    if (!mayAppend.value || !checkedRows.value.length || busy.value) return;
    const copies = checkedRows.value.map(copyLine);
    if (sourced.value)
      for (const copy of copies) {
        delete copy.quantity;
        delete copy.lossQuantity;
        if (config.pick) setValue(copy, 'stockId');
      }
    (draft.value.lines ??= []).push(...copies);
    checked.value = [];
    extra.design.queue('详情·复制明细');
  }
  function removable(rows: Line[]) {
    if (sampleLinked.value && rows.some(row => row.lineType !== 'BOM')) return false;
    const prior = new Map((original.value?.lines ?? []).map((row) => [row.id, row]));
    return rows.every((row) => !row.id || config.columns.every((key) => prior.get(row.id)?.[key] == null || write(key)));
  }
  function remove() {
    if (!write('lines') || !checkedRows.value.length || busy.value) return;
    if (!removable(checkedRows.value)) return message.warning('移除已保存明细需要原行已填字段的修改权限');
    const rows = checkedRows.value;
    const removing = new Set(rows);
    ask(
      '确认移除选中的 ' + removing.size + ' 行？',
      () => {
        if (!write('lines') || !sameSelection(rows) || !removable(rows)) {
          message.warning('勾选明细或权限已变化，请重新选择');
          return;
        }
        draft.value.lines = lines.value.filter((row) => !removing.has(row));
        if (kind === 'material' && !outputs.value.length && write('productionId')) setValue(draft.value, 'productionId');
        checked.value = [];
        extra.design.queue('详情·移除明细');
      },
      true
    );
  }
  function reset() {
    sampleSource.value = undefined;
    activeBatch.value = undefined;
    savedIssue.value = '';
    priceScope.value = undefined;
    queued.value = [];
    ++epoch;
    stopApproval();
    confirm?.destroy();
    confirm = undefined;
    busy.value = false;
    visible.value = false;
    picking.value = false;
    pickingBom.value = false;
    original.value = undefined;
    draft.value = {};
    checked.value = [];
    recordIds.value = [];
    collapsed.value = false;
    readOnly.value = false;
    useDefault = false;
    suggested.value = false;
  }
  async function requestClose() {
    if (busy.value || picking.value || pickingBom.value || priceScope.value || confirm) return false;
    if (!visible.value) return true;
    return (await panel.value?.requestClose()) ?? false;
  }
  type Opening = {
    id?: string;
    copy?: boolean;
    sourceId?: string;
    sourceName?: string;
    sourceLineId?: string;
    readOnly?: boolean;
    ids?: string[];
    production?: ProductionOrigin;
    productionBatch?: FactoryBatch;
    sample?: SampleRef;
  };
  async function loadSource(origin: ProductionOrigin, token: number): Promise<PreparedProduction | undefined> {
    const current = () => token === epoch && isCurrentSession(session) && write('productionId') && can('transfer');
    if (!current()) return;
    // 使用加工单自己的来源和可用量，不从生产销售价或原单件数推定可用数。
    const heads = await api.options('productionId', origin.number);
    if (!current()) return;
    const head = heads.data.find(option => option.value === origin.id);
    if (!head) {
      message.warning('生产订单已变更或不可用，请重新选择');
      return;
    }
    const { data } = await api.options('productionLineId', '', head.value);
    if (!current()) return;
    const keys = new Set(origin.lines);
    const entries = data.filter(option => keys.has(option.value));
    if (!keys.size || entries.length !== origin.lines.length || new Set(entries.map(option => option.value)).size !== origin.lines.length) {
      message.warning(view('mpsId') ? '未能带入全部明细。已拆分的套装请在外协加工单选择子款制单，其他明细请核对款号范围与新增权限。' : '未能带入全部生产明细，请核对款号范围与明细新增权限');
      return;
    }
    const numbered = entries.map(entry => ({ ...entry, take: view('available') ? entry.available : undefined }));
    if (numbered.some(entry => entry.take != null && !validQuantity(entry.take))) {
      message.warning('所选明细包含已无可用量的生产行，请重新选择或在外协单按指定工序带入');
      return;
    }
    return { head, entries: numbered, dueDate: origin.dueDate };
  }
  function fillProduction(entry: PreparedProduction, factory?: Option) {
    if (!write('productionId') || !can('transfer') || (factory && !write('factoryId'))) return false;
    setValue(draft.value, 'productionId', entry.head.value, entry.head);
    if (factory) setValue(draft.value, 'factoryId', factory.value, factory);
    if (entry.dueDate && write('dueDate') && entry.dueDate >= dayjs().format('YYYY-MM-DD')) draft.value.dueDate = entry.dueDate;
    if (!mayAppend.value) {
      message.warning('请核对外协加工单来源明细的填写权限');
      return false;
    }
    addSources(entry.entries);
    return lines.value.length === entry.entries.length;
  }
  async function prepareProduction(input: Opening, token: number) {
    const batch = input.productionBatch;
    const origins = batch?.orders ?? (input.production ? [input.production] : []);
    if (kind !== 'process' || input.id || input.copy || !origins.length || !write('productionId') || !can('transfer') ||
        (batch && (input.production || !canAllocate.value || !factoryBatchRights()))) {
      message.warning('请检查外协加工单的生产来源填写和转单权限');
      return false;
    }
    const payload = batch && noticeInput(batch);
    if (batch && !payload) {
      message.warning('通知版本、加工厂或本次选择的生产单不完整，请刷新通知');
      return false;
    }
    const factoryId = batch?.factoryId ?? input.production?.factoryId;
    const factoryName = batch?.factoryName ?? input.production?.factoryName;
    let factory: Option | undefined;
    if (factoryId) {
      if (!factoryName || !write('factoryId')) return false;
      const { data } = await api.options('factoryId', factoryName.split(' · ')[0].slice(0, 80));
      if (token !== epoch || !isCurrentSession(session) || !write('factoryId')) return false;
      factory = data.find(option => option.value === factoryId);
      if (!factory) {
        message.warning('原加工厂已停用或不可见，请刷新生产通知');
        return false;
      }
    }
    const prepared: PreparedProduction[] = [];
    for (const origin of origins) {
      const entry = await loadSource(origin, token);
      if (!entry || token !== epoch || !isCurrentSession(session)) return false;
      prepared.push(entry);
    }
    if (batch && payload && factory) {
      if (!canAllocate.value || !factoryBatchRights()) return false;
      activeBatch.value = { payload, origins: batch.orders, prepared, factory };
    }
    return fillProduction(prepared[0], factory);
  }
  async function open(input: Opening = {}) {
    if (busy.value || !can('query')) return;
    if (visible.value && !(await requestClose())) return;
    if (busy.value || visible.value || !can('query')) return;
    if (input.sample && (!canProcessSample() || input.id || input.copy || input.sourceId || input.production ||
        input.productionBatch || input.readOnly || !/^[1-9]\d{0,18}$/.test(input.sample.id) ||
        !Number.isSafeInteger(input.sample.version) || input.sample.version < 0)) return;
    const creating = !input.id || input.copy;
    if (creating) {
      if (!can('add') || (config.source && !can('transfer'))) return;
      const needed = ['lines', ...config.required, ...(kind === 'process' ? ['styleId'] : [])];
      const denied = needed.filter((key) => !view(key) || !user.canEditField(config.resource + 'Create', key));
      if (!view('status')) denied.push('status');
      if (denied.length) {
        message.warning('新建缺少字段权限：' + denied.map((key) => names[key]).join('、'));
        return;
      }
    }
    const token = ++epoch;
    session = captureSession();
    busy.value = true;
    try {
      const record = input.id ? (await api.detail(input.id)).data : undefined;
      if (token !== epoch || !isCurrentSession(session) || !can('query')) return;
      if (input.id && (!record || record.id !== input.id)) return;
      if (input.copy && record?.sampleOrderId) {
        message.warning('样单转入的加工单不能复制来源，请在样品订单中重新核对');
        return;
      }
      const preview = input.sample ? (await sampleProcessingApi.source(input.sample.id)).data : undefined;
      if (token !== epoch || !isCurrentSession(session) || !can('query') || (input.sample && !canProcessSample())) return;
      await extra.load(creating ? undefined : record?.id, creating ? undefined : record?.version);
      if (token !== epoch || !isCurrentSession(session) || !can('query')) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '页面设置更新中，请稍后重新打开');
        return;
      }
      original.value = creating ? undefined : record;
      readOnly.value = !!input.readOnly;
      useDefault = !record && !returning;
      recordIds.value = input.ids ?? [];
      if (record && !creating) draft.value = JSON.parse(JSON.stringify(record));
      else {
        draft.value = {};
        if (record) {
          if (kind === 'material' && record.productionId && (!write('productionId') || !write('sourceBomId'))) {
            message.warning('缺少加工来源新增权限，不能复制关联订单的加工单');
            return;
          }
          draft.value = copyValues(record, config.headers.filter((key) => key !== 'receiptImage'));
          extra.design.reset(record, true);
          if (write('lines')) {
            const linked = kind === 'process' && !!record.productionId;
            draft.value.lines = (record.lines ?? [])
              .filter((row) => (row.lineType === 'BOM' ? write('materialId') : !linked || (!!draft.value.productionId && (!record.mpsId || !!draft.value.mpsId) && write(reference))))
              .map(copyLine);
          }
        }
        if (write('date')) draft.value.date = dayjs().format('YYYY-MM-DD');
        if (write('dueDate') && text(draft.value.dueDate) && text(draft.value.dueDate)! < dayjs().format('YYYY-MM-DD'))
          draft.value.dueDate = undefined;
        if (input.sample) {
          const seed = sampleDraft(preview, input.sample, dayjs().format('YYYY-MM-DD'));
          if (!canProcessSample() || !seed || !preview) {
            message.warning('样品订单版本、配码或权限已变化，请刷新后重新选择');
            reset();
            return;
          }
          // 锁定产出行，不阻止工价、用料和新单自己的动态字段填写。
          sampleSource.value = preview;
          draft.value = seed;
          if (!seed.dueDate) message.info('原样单交期已过，请重新填写加工交期');
        }
        draft.value.lines ??= [];
        if (input.sourceId && config.source) {
          // 从列表转单时只用旧单号缩小查询，按目标单据当前可选的来源主键重新核对。
          if (!can('transfer') || !write('sourceId')) return;
          const { data } = await api.options('sourceId', input.sourceName);
          if (token !== epoch || !isCurrentSession(session) || !can('transfer') || !write('sourceId')) return;
          const entry = data.find((item) => item.value === input.sourceId);
          if (!entry?.label || (config.outside && !pickSources.some((s) => s === entry.sourceKind && canUsePick(s)))) {
            message.warning('来源单据不可用，请刷新来源并核对状态和权限');
            return;
          }
          if (returning) {
            if (!write('warehouseId') || !entry.warehouseId) {
              message.warning('原仓库不可用，请刷新来源并核对仓库及字段权限');
              return;
            }
            draft.value.warehouseId = entry.warehouseId;
            draft.value.warehouseName = entry.warehouseName;
          }
          draft.value.sourceId = entry.value;
          draft.value.sourceName = entry.label;
        }
      }
      tab.value = tabs.value[0]?.key ?? '';
      initial.value = draftValue(draft.value);
      if (input.productionBatch || input.production) {
        if (!await prepareProduction(input, token) || token !== epoch || !isCurrentSession(session)) {
          if (token === epoch) reset();
          return;
        }
      }
      if (config.outside && input.sourceLineId && source.value && mayAppend.value) {
        // 从在外台账转单时，重查已过账来源行，不采用台账页面之前展示的可用量。
        const { data } = await api.options(reference, '', source.value);
        if (token !== epoch || !isCurrentSession(session) || !mayAppend.value) return;
        const entry = data.find((item) => item.value === input.sourceLineId);
        const take = view('available') ? entry?.available : undefined;
        if (!entry || (take != null && !validQuantity(take))) {
          message.warning('该领料行已不可用，请刷新在外台账后重新选择');
          return;
        }
        addSources([{ ...entry, take }]);
        if (!lines.value.length) return;
      }
      visible.value = true;
      if (input.sourceId && source.value && mayAppend.value && !input.sourceLineId) picking.value = true;
    } catch {
      if (token === epoch) reset();
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function headerIssue(key: string, issue: string) {
    if (noteKeys.includes(key)) tab.value = 'notes';
    else collapsed.value = false;
    message.warning((names[key] ?? key) + '，' + issue);
  }
  function lineIssue(row: Line, issue: string) {
    tab.value = row.lineType === 'BOM' ? 'BOM' : 'OUTPUT';
    if (detailTable.value?.hasQuery) detailTable.value.reset();
    const number = lineNumbers.value.get(rowKey(row));
    const group = tab.value === 'BOM' ? '用料 BOM' : outputTitle;
    message.warning((number ? group + ' 第 ' + number + ' 行，' : '') + issue);
  }
  function buildPayload() {
    const old = original.value;
    for (const key of config.headers.filter(write)) {
      if (required(key) && (config.required.includes(key) || !old || old[key]) && !text(draft.value[key])?.trim()) {
        headerIssue(key, '请填写此项');
        return;
      }
      if (key === 'extraFee' && decimalIssue(draft.value[key])) {
        headerIssue(key, '应为非负数，最多 18 位整数、8 位小数');
        return;
      }
    }
    if (
      write('dueDate') &&
      view('date') &&
      text(draft.value.dueDate) &&
      text(draft.value.date) &&
      text(draft.value.dueDate)! < text(draft.value.date)!
    ) {
      headerIssue('dueDate', '不能早于业务日期');
      return;
    }
    const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, old, write);
    if (issue) {
      headerIssue(issue.key, issue.message);
      return;
    }
    const payload: DocumentRow = changes(draft.value, old, config.headers.filter(write));
    if (old) {
      payload.id = old.id;
      payload.version = old.version;
    }
    if (write('lines') && (!old || draftValue(old.lines) !== draftValue(lines.value))) {
      if (lines.value.length > 500) {
        message.warning('每单最多保存 500 行明细，请分单录入');
        return;
      }
      if (!outputs.value.length) {
        tab.value = 'OUTPUT';
        message.warning('请至少填写一行' + outputTitle);
        return;
      }
      const before = new Map((old?.lines ?? []).map((row) => [row.id, row]));
      const result: Line[] = [];
      for (const row of lines.value) {
        const prior = row.id ? before.get(row.id) : undefined;
        const keys = ['lineType', ...lineKeys(row.lineType === 'BOM')];
        for (const key of keys) {
          const mandatory = key === 'skuId' ? !prior || !!prior.skuId : required(key) || ['styleId', 'materialId', reference].includes(key);
          if (mandatory && !prior && !write(key)) {
            lineIssue(row, '没有' + names[key] + '填写权限');
            return;
          }
          if (!write(key)) continue;
          if (mandatory && !text(row[key])?.trim()) {
            lineIssue(row, '请填写' + names[key]);
            return;
          }
          if (key === 'quantity' && kind !== 'consume' && !validQuantity(row[key])) {
            lineIssue(row, '数量必须大于零');
            return;
          }
          if (['quantity', 'lossQuantity', 'price'].includes(key) && decimalIssue(row[key])) {
            lineIssue(row, names[key] + '应为非负数，最多 18 位整数、8 位小数');
            return;
          }
        }
        if (
          kind === 'consume' &&
          view('quantity') &&
          (view('lossQuantity') || !prior) &&
          (write('quantity') || write('lossQuantity')) &&
          !validConsumption(row.quantity, row.lossQuantity)
        ) {
          lineIssue(row, '实耗和损耗合计必须大于零');
          return;
        }
        result.push(changes(row, prior, keys.filter(write)));
      }
      const missing = rowFields.missing(draft.value, old, () => write('lines'));
      if (missing) {
        const row = lines.value[missing.index];
        if (row) lineIssue(row, missing.reason);
        else message.warning(missing.message);
        return;
      }
      rowFields.prepare('lines', draft.value, old, result);
      payload.lines = result;
    }
    if (old && !extra.dirty.value && !Object.keys(payload).some((key) => !['id', 'version'].includes(key))) {
      message.info('没有需要保存的修改');
      return;
    }
    return extra.attach(payload);
  }
  const canAllocate = computed(() =>
    kind === 'process' && !sampleLinked.value && !original.value && ['productionId', 'factoryId', 'processId', 'lines', 'quantity', 'productionLineId'].every(write)
  );
  function groupKey(body: DocumentRow) {
    return [body.productionId, body.mpsId, body.processId, body.factoryId].join('|');
  }
  function validGroup(body: DocumentRow) {
    if (!canAllocate.value || !body.productionId || !body.processId || !body.factoryId) {
      message.warning('批量分配请核对生产订单、外发工序、加工厂和转单权限');
      return false;
    }
    if (queued.value.some((entry) => entry.key === groupKey(body))) {
      message.warning('同生产单、制单、工序和加工厂已在批次内，请调整或移除原分配');
      return false;
    }
    return true;
  }
  function factoryBatchRights() {
    return kind === 'process' && user.permissionsReady &&
      ['order:custom:query', 'sales:order:query', 'order:productionorder:query', 'order:productionorder:transfer',
        'cooperation:process:query', 'cooperation:process:add', 'cooperation:process:transfer'].every(key => user.hasPermission(key)) &&
      ['kind', 'status', 'salesId', 'salesLineId', 'lines', 'skuId', 'productionId'].every(key => user.canViewField('orderCustom', key)) &&
      ['orderNo', 'status', 'lines', 'adjustmentStatus', 'factoryId'].every(key => user.canViewField('productionOrder', key)) &&
      ['factoryId', 'productionId', 'quantity', 'productionLineId', 'processId', 'lineType', 'lines']
        .every(key => view(key) && user.canEditField('cooperationProcessCreate', key)) && view('status');
  }
  function freezeDraft(body: DocumentRow) {
    const title = ['factoryId', 'productionId', 'mpsId', 'processId']
      .filter(view).map((key) => text(draft.value[labelKey(key)])).filter(Boolean).join(' · ');
    return { body: JSON.parse(JSON.stringify(body)), key: groupKey(body), title: title + ' × ' + total(outputs.value, 'quantity') };
  }
  function advanceProduction() {
    const batch = activeBatch.value;
    if (!batch || !nextProduction.value || busy.value || !canAllocate.value || !factoryBatchRights() || !isCurrentSession(session)) return;
    busy.value = true;
    try {
      if (!extra.validate()) return;
      const body = buildPayload();
      if (!body || !validGroup(body)) return;
      const index = queued.value.length;
      if (!coversProduction(body, batch.origins[index])) {
        message.warning('请核对当前生产单的原始行，不能更换来源或遗漏明细');
        return;
      }
      const saved = freezeDraft(body);
      const previous = draft.value, section = tab.value;
      // 当前草稿只有在下一张成功加载后才冻结，装入新来源时不复制价格、工序或扩展值。
      draft.value = write('date') ? { date: dayjs().format('YYYY-MM-DD') } : {};
      tab.value = 'OUTPUT';
      if (!fillProduction(batch.prepared[index + 1], batch.factory)) {
        draft.value = previous;
        tab.value = section;
        return;
      }
      queued.value.push(saved);
      extra.design.reset({}, true);
      if (detailTable.value?.hasQuery) detailTable.value.reset();
      checked.value = [];
      collapsed.value = false;
    } finally {
      busy.value = false;
    }
  }
  function enqueue() {
    if (activeBatch.value || !canAllocate.value || busy.value || queued.value.length >= 29 || !isCurrentSession(session)) return;
    busy.value = true;
    try {
      if (!extra.validate()) return;
      const body = buildPayload();
      if (!body || !validGroup(body)) return;
      queued.value.push(freezeDraft(body));
      setValue(draft.value, 'factoryId');
      checked.value = [];
      collapsed.value = false;
      tab.value = 'OUTPUT';
    } finally {
      busy.value = false;
    }
  }
  function removeQueued(i: number) {
    if (activeBatch.value) return;
    ask('将第 ' + (i + 1) + ' 张草稿移出本次分配？', () => { queued.value.splice(i, 1); }, true);
  }
  const priceScope = shallowRef<{ factoryId: string; processId: string; targets: PriceTarget[]; rows: Line[] }>();
  const mayUsePriceTemplate = computed(() =>
    kind === 'process' && tab.value === 'OUTPUT' && cellWrite('price') &&
    ['number', 'status', 'factoryId', 'processId', 'lines', 'lineType', 'styleId', 'color', 'size', 'price'].every(view)
  );
  const priceHint = computed(() => {
    if (!mayUsePriceTemplate.value) return '';
    if (!draft.value.factoryId || !draft.value.processId) return '套用工价前请选择加工厂和外发工序。';
    return checkedRows.value.length ? '' : '勾选产出行后可套用工价。';
  });
  function priceTarget(row: Line): PriceTarget {
    const key = rowKey(row);
    return {
      key,
      lineNo: lineNumbers.value.get(key)!,
      styleId: text(row.styleId),
      styleName: text(row.styleName),
      color: text(row.color),
      size: text(row.size),
      price: text(row.price),
    };
  }
  function choosePrices() {
    if (busy.value || priceScope.value || !mayUsePriceTemplate.value || !isCurrentSession(session)) return;
    const factoryId = text(draft.value.factoryId);
    const processId = text(draft.value.processId);
    const rows = checkedRows.value;
    if (!factoryId || !processId || !rows.length) return;
    priceScope.value = { factoryId, processId, rows, targets: rows.map(priceTarget) };
  }
  function applyPrices(changes: PriceChange[]) {
    const scope = priceScope.value;
    if (!scope || !changes.length || busy.value || !mayUsePriceTemplate.value || !isCurrentSession(session)) return;
    priceScope.value = undefined;
    const targets = new Map(scope.rows.map((row) => [rowKey(row), row]));
    if (scope.factoryId !== draft.value.factoryId || scope.processId !== draft.value.processId || !sameSelection(scope.rows) ||
      JSON.stringify(scope.targets) !== JSON.stringify(scope.rows.map(priceTarget)) ||
      changes.some(({ key, price }) => !targets.has(key) || !price || decimalIssue(price))) {
      return message.warning('加工厂、工序或所选产出已变化，请重新核对');
    }
    changes.forEach(({ key, price }) => setLine(targets.get(key)!, 'price', price));
    message.success('已套用 ' + changes.length + ' 行工价，保存草稿后生效');
  }
  function copyPrice() {
    const rows = checkedRows.value;
    const price = text(rows[0]?.price);
    if (rows.length < 2 || !price || decimalIssue(price)) return message.warning('请先填写所选首行的工价');
    const prices = rows.map((row) => row.price);
    ask('将所选首行的工价 ' + displayDecimal(price) + ' 填到其余 ' + (rows.length - 1) + ' 行？', () => {
      if (!cellWrite('price') || tab.value !== 'OUTPUT' || !sameSelection(rows) || rows.some((row, i) => row.price !== prices[i])) {
        message.warning('所选产出或工价已变化，请重新选择');
        return;
      }
      rows.slice(1).forEach((row) => setLine(row, 'price', price));
    });
  }
  function needsReview(error: unknown) {
    const e = error as { data?: { code?: number }; response?: { status?: number } };
    return (e?.data?.code == null && e?.response?.status !== 403) || e?.data?.code === 30004 || e?.data?.code === 30038;
  }
  function lockSaved(issue: string) {
    // 写入已完成或结果待核对。不能沿用原草稿、旧版本或创建权限继续提交。
    activeBatch.value = undefined;
    sampleSource.value = undefined;
    savedIssue.value = issue;
    readOnly.value = true;
    checked.value = [];
    original.value = undefined;
    draft.value = {};
    recordIds.value = [];
    queued.value = [];
    extra.design.reset({}, true);
    message.warning(issue);
  }
  function savedSelection(rows: Line[]) {
    const persisted = new Set(lines.value.map((row) => row.id).filter(Boolean));
    const selected = new Set(checkedRows.value.map(rowKey));
    // 旧行按主键保留勾选。新行只按可见业务值识别，重复组合无法区分时不冒选。
    const fields = config.columns.filter(view);
    const signature = (row: Line) => JSON.stringify(fields.map((key) => {
      const value = text(row[key])?.trim();
      return numeric.has(key) && value ? displayDecimal(value) : value || '';
    }));
    const incoming = new Map<string, number>();
    const chosen = new Map<string, number>();
    for (const line of lines.value) {
      if (line.id) continue;
      const key = signature(line);
      incoming.set(key, (incoming.get(key) ?? 0) + 1);
      if (selected.has(rowKey(line))) chosen.set(key, (chosen.get(key) ?? 0) + 1);
    }
    const counts = new Map<string, number>();
    for (const line of rows) {
      if (!line.id || persisted.has(line.id)) continue;
      const key = signature(line);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return rows.flatMap((line) => {
      if (!line.id) return [];
      if (persisted.has(line.id)) return selected.has(line.id) ? [line.id] : [];
      const key = signature(line);
      return chosen.has(key) && chosen.get(key) === incoming.get(key) && chosen.get(key) === counts.get(key) ? [line.id] : [];
    });
  }
  async function refreshSaved(id: string, token: number, verified?: DocumentRow) {
    const previous = original.value;
    if (token !== epoch || !isCurrentSession(session) || !can('query') || (previous && previous.id !== id)) return false;
    const data = verified ?? (await api.detail(id)).data;
    if (
      token !== epoch || !isCurrentSession(session) || !can('query') || !data || data.id !== id ||
      data.version == null || !Number.isSafeInteger(data.version) || data.version < 0 ||
      (previous?.version != null && data.version <= previous.version)
    ) return false;
    await extra.load(id, data.version);
    if (token !== epoch || !isCurrentSession(session) || !can('query') || !extra.ready.value || extra.problem.value) return false;
    const selected = checked.value.length ? savedSelection(data.lines ?? []) : [];
    original.value = data;
    draft.value = JSON.parse(JSON.stringify(data));
    useDefault = false;
    suggested.value = false;
    checked.value = write('lines') ? selected : [];
    initial.value = draftValue(draft.value);
    return true;
  }
  // 收到整批回执后逐张核对，任一缺失、串行或中途失权都不能宣告整批成功。
  async function readFactoryBatch(ids: string[], drafts: DocumentRow[], token: number) {
    let last: DocumentRow | undefined;
    for (const [index, id] of ids.entries()) {
      if (token !== epoch || !isCurrentSession(session) || !factoryBatchRights()) return;
      const { data } = await api.detail(id);
      if (token !== epoch || !isCurrentSession(session) || !factoryBatchRights() || !matchesSavedDraft(data, id, drafts[index])) return;
      last = data;
    }
    return last;
  }
  async function save() {
    if (proofUploading.value) return;
    if (!editable.value || !visible.value || busy.value || !isCurrentSession(session) || (!!original.value && !dirty.value)) return;
    if (nextProduction.value) {
      message.warning('请先逐张确认所选生产单，尚未提交任何草稿');
      return false;
    }
    const token = epoch;
    busy.value = true;
    try {
      if (!extra.validate()) {
        collapsed.value = false;
        return;
      }
      const body = buildPayload();
      if (!body || !editable.value || !isCurrentSession(session)) return;
      const preview = sampleSource.value;
      const request = preview && processingRequest(preview, body);
      if (preview && (!request || !canProcessSample() || original.value || queued.value.length || activeBatch.value)) {
        message.warning('请核对样单配码、工厂、外发工序、交期和授权后再保存');
        return false;
      }
      const drafts = [...queued.value.map(row => row.body), body];
      const count = drafts.length;
      const batch = activeBatch.value;
      if (batch && (!factoryBatchRights() || !canAllocate.value || count !== batch.origins.length ||
          !drafts.every((draft, i) => coversProduction(draft, batch.origins[i])))) {
        message.warning('批次来源、选单或权限发生变化，请重新核对');
        return false;
      }
      const restore = panel.value?.captureScroll?.();
      let id: string | undefined;
      let verified: DocumentRow | undefined;
      try {
        if (preview && request) {
          // 此路径严禁降级为普通加工单新增。提交成功后先读回当前草稿，再切换到普通编辑。
          const result = await sampleProcessingApi.save(request, extra.design.actionConfig());
          if (token !== epoch || !isCurrentSession(session)) return false;
          id = result?.data;
          if (typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id) && canProcessSample()) {
            const data = await api.detail(id).then(row => row.data).catch(() => undefined);
            if (token !== epoch || !isCurrentSession(session)) return false;
            if (canProcessSample() && matchesProcessingDraft(data, id, preview, request)) verified = data;
          }
        } else if (count > 1) {
          if (!validGroup(body)) return;
          const result = await api.allocate(drafts, extra.design.actionConfig(), batch?.payload);
          if (token !== epoch || !isCurrentSession(session)) return false;
          const ids = result?.data;
          if (Array.isArray(ids) && ids.length === count && new Set(ids).size === count &&
              ids.every(key => typeof key === 'string' && /^[1-9]\d*$/.test(key))) {
            recordIds.value = [...ids];
            id = ids[count - 1];
            if (batch) verified = await readFactoryBatch(ids, drafts, token).catch(() => undefined);
          }
        } else {
          const result = await api.save(body, extra.design.actionConfig());
          id = result?.data ?? original.value?.id;
        }
      } catch (error) {
        if (token === epoch && isCurrentSession(session) && needsReview(error)) {
          lockSaved('保存结果或单据版本需核对，请在列表确认后重新打开。');
          emit('saved');
        }
        return false;
      }
      if (token !== epoch || !isCurrentSession(session)) return false;
      const result = count > 1 ? '已保存 ' + count + ' 张外协草稿' : '已保存草稿';
      queued.value = [];
      activeBatch.value = undefined;
      emit('saved');
      if (preview && (!id || !verified || !canProcessSample())) {
        lockSaved('样单转外协回执或明细未完成核对，请在外协加工单列表确认，勿重复提交。');
        return false;
      }
      if (count > 1 && (!id || (batch && !verified))) {
        lockSaved('批量保存回执或逐单核对未完成，请在列表按生产单核对，勿重复提交。');
        return false;
      }
      const refreshed = typeof id === 'string' && /^\d+$/.test(id) && await refreshSaved(id, token, verified).catch(() => false);
      if (token !== epoch || !isCurrentSession(session)) return false;
      if (!refreshed) {
        lockSaved(count > 1 ? '批量保存后未能读取完整详情，请在列表核对，勿重复提交。' : result + '，未能读取最新详情，请从列表重新打开。');
        return false;
      }
      if (preview) sampleSource.value = undefined;
      busy.value = false;
      await nextTick();
      if (token !== epoch || !isCurrentSession(session)) return false;
      panel.value?.resetChanges?.();
      message.success(result);
      await restore?.();
      return token === epoch && isCurrentSession(session) && !dirty.value;
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function transition(key: string) {
    const row = original.value;
    if (readOnly.value || !row || !allowed(kind, row, key) || dirty.value || busy.value) return;
    const token = epoch;
    const submit = async () => {
      if (!allowed(kind, row, key) || dirty.value) return;
      busy.value = true;
      try {
        await transitionWithPlan(key, row, () => token === epoch && !dirty.value && !readOnly.value);
        if (token !== epoch || !isCurrentSession(session)) return;
        message.success('已' + actions[key]);
        reset();
        emit('saved');
      } catch (error) {
        if (!(error instanceof ApprovalStopped) && token === epoch && isCurrentSession(session) && needsReview(error)) {
          reset();
          emit('saved');
        }
      } finally {
        if (token === epoch) busy.value = false;
      }
    };
    // 释放普通确认框的焦点，后续加工选批次仅保留一个模态层。
    ask('确认' + actions[key] + '「' + title.value + '」？', () => void submit(), ['void', 'delete', 'reverse'].includes(key));
  }
  async function transfer(target: Kind) {
    const row = original.value;
    if (readOnly.value || !row || !canTransfer(kind, target, row) || dirty.value || busy.value || !isCurrentSession(session)) return;
    reset();
    await nextTick();
    if (isCurrentSession(session) && canTransfer(kind, target, row)) emit('transfer', target, row);
  }
  watch(
    () => [
      user.permissionsReady,
      user.loginStamp,
      factoryBatchRights(),
      canProcessSample(),
      user.permissionVersion,
      user.fieldPermissionMap,
      can('query'),
      can('transfer'),
      ...config.headers.map(view),
      ...config.columns.map(view),
    ],
    reset,
    { flush: 'sync' }
  );
  onBeforeUnmount(reset);
  defineExpose({ visible, busy, open, requestClose, close: requestClose });
</script>
<style scoped lang="less">
  :global(.record-panel.cooperation-panel .record-panel-body) {
    background: var(--di-canvas);
  }
  :global(.record-panel.cooperation-panel .record-panel-footer) {
    height: auto;
    min-height: 56px;
    max-height: max(112px, 36dvh);
    overflow: auto;
    padding-block: 9px;
  }
  .coop-sheet {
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
    .remark {
      grid-column: 1/-1;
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
  /* 固定表头为系统滚动条预留了宽度。短表保留该位置，不显示不能操作的滚动条。 */
  @supports (scrollbar-gutter: stable) {
    .work :deep(.ant-table-body) {
      scrollbar-gutter: stable;
      overflow-y: auto !important;
    }
  }
  .line-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .line-grid > :deep(*) {
    grid-column: 1 / -1;
    min-width: 0;
  }
  /* RecordTable 在有列设置权限时生成独立的工具栏，与明细操作共享首行。 */
  .line-grid > .line-actions {
    grid-area: 1 / 1;
    &.can-edit-lines .table-operate-block {
      flex-basis: 260px;
    }
  }
  .line-grid > :deep(.table-btn-block:not(.line-actions)) {
    grid-area: 1 / 2;
    align-self: start;
    align-items: center;
    margin-inline-start: 8px;
    min-height: var(--table-control-height, 32px);
  }
  .line-empty {
    color: var(--di-secondary);
    text-align: center;
    padding: 16px;
  }
  .table-btn-block,
  .table-operate-block,
  .table-setting-block,
  .coop-actions {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .table-btn-block,
  .coop-actions {
    justify-content: space-between;
  }
  .table-btn-block {
    margin-bottom: 15px;
  }
  .coop-actions {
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
  .coop-sheet :deep(.archive-summary) {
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
