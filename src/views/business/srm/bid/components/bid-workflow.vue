<template>
  <RecordSection
    v-if="tabs.length || downstream || allowed('close') || allowed('void') || allowed('reopen') || allowed('assign') || allowed('transfer')"
    :title="referenceOnly || !view('status') || doc.status !== 'OPEN' ? '询价记录' : '询价办理'"
  >
    <template #meta>
      <span v-if="lineLabel" aria-live="polite">{{ lineLabel }}</span>
      <a-space wrap>
        <a-button v-if="allowed('assign')" :disabled="disabled || expired" type="primary" @click="chooseSupplier">分配供方</a-button>
        <a-button v-if="allowed('reopen')" :disabled="disabled" @click="start('reopen')">申请重报</a-button>
        <a-button v-if="allowed('transfer') && priceAllowed" :disabled="disabled" type="primary" @click="start('transfer')">转采购价草稿</a-button>
        <a-button v-if="cooperationAllowed" :disabled="disabled" @click="start('transfer', true)">关联外协加工单</a-button>
      </a-space>
    </template>
    <div class="summary">
      <a-tag v-if="line?.pricingId && view('pricingId') && user.hasPermission('material:pricing:query')" color="success">已转采购价草稿</a-tag>
      <a-tag v-if="line?.cooperationId && view('cooperationId') && canView('process', 'number')" color="success">已关联外协加工单</a-tag>
      <a-tag v-if="expired && view('status') && doc.status === 'OPEN'" color="warning">报价已截止</a-tag>
      <a-button v-if="downstream" type="link" @click="showDownstream = !showDownstream">{{
        showDownstream ? '收起下游单据' : '核对下游单据'
      }}</a-button>
      <span v-if="winner"><strong>已定标</strong> · {{ summary(winner) }}</span>
      <span v-if="lowest && lowest.id !== winner?.id"><strong>最低总价</strong> · {{ summary(lowest) }}</span>
      <a-tag v-if="trial" color="processing">开发演练 · 本人待审</a-tag>
    </div>
    <SourceDetail v-if="showDownstream && downstream" :row="downstream" />
    <a-tabs v-if="tabs.length" v-model:active-key="tab">
      <a-tab-pane v-for="k in tabs" :key="k" :tab="k === 'quotes' && comparable() ? '报价与比价' : labels[k]" />
    </a-tabs>
    <template v-if="tabs.includes(tab)">
      <div v-if="showTools" class="table-btn-block">
        <div class="table-operate-block">
          <template v-if="tab === 'assignments'">
            <a-button v-if="allowed('quote')" type="primary" :disabled="disabled || expired || !canQuote" @click="start('quote')">代录报价</a-button>
            <a-button v-if="allowed('withdraw')" :disabled="disabled || expired || !availableAssignment" @click="start('withdraw')"
              >撤回分配</a-button
            >
          </template>
          <template v-if="tab === 'quotes'">
            <a-button v-if="allowed('award')" type="primary" :disabled="disabled || !canApplyAward" @click="start('award')">申请定标</a-button>
            <a-button v-if="allowed('change')" :disabled="disabled || !availableQuote" @click="start('change')">申请换标</a-button>
            <a-checkbox v-if="canFilterCurrent" v-model:checked="history">包含历史报价</a-checkbox>
            <RowSettings v-if="!referenceOnly" group="quotes" :disabled="disabled || !!action" />
          </template>
          <a-button v-if="tab === 'events' && allowed('approve')" type="primary" :disabled="disabled || !pending" @click="start('approve')"
            >审批</a-button
          >
        </div>
      </div>
      <p v-if="guide" class="guide" role="status">{{ guide }}</p>
      <RecordTable
        @column-visibility="rowAnchors.changed"
        :key="tab"
        :table-id="tableIds[tab]"
        :columns="workflowColumns"
        :data-source="rows"
        :custom-row="list.customRow"
        :pagination="false"
        :scroll="{ x: 'max-content', y: '42dvh' }"
        row-key="id"
        size="small"
        bordered
        @local-rows="keepSelection"
      >
        <template #bodyCell="{ column, record }">
          <RowCell v-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="quotes" :editable="false" />
          <FilePreview
            v-else-if="column.dataIndex === 'proof'"
            :key="record.proof?.id"
            :file-list="record.proof ? [record.proof] : []"
            :content-reader="fileReader(record.proof)"
          />
          <template v-else>
            <span>{{ cell(record, column.dataIndex) }}</span>
            <template v-if="tab === 'quotes' && column.dataIndex === 'archiveName'">
              <ScoreEvidence
                v-if="view('relationId') && record.relationId"
                :relation-id="record.relationId"
                item-code="zl"
                item-name="质量"
                :archive-name="record.archiveName"
                :category-name="view('categoryId') ? line?.categoryName : undefined"
              />
              <a-tag v-if="winner?.id === record.id" color="success">已中标</a-tag>
              <a-tag v-if="lowest?.id === record.id" color="processing">最低总价</a-tag>
            </template>
          </template>
        </template>
      </RecordTable>
    </template>
    <div v-if="allowed('close') || allowed('void')" class="whole-document">
      <span>整张询价单</span>
      <a-button v-if="allowed('close')" :disabled="disabled" @click="start('close')">强制结束</a-button>
      <a-button v-if="allowed('void')" danger :disabled="disabled" @click="start('void')">作废</a-button>
    </div>
    <SupplierPicker v-if="!referenceOnly" ref="picker" @select="assign" />
    <RecordPanel
      ref="dialog"
      :open="!!action"
      :title="submitted ? receiptTitle : caption"
      :dialog-width="comparisonColumns.length > 2 ? 900 : 720"
      :busy="submitting || uploading || !!discardPrice"
      :tracking-ready="!!action"
      :draft="tracked"
      :change-labels="action === 'quote' ? entryLabels : labels"
      :save-changes="submitted ? undefined : submit"
      :save-label="caption"
      @close="cancel"
    >
      <template v-if="submitted">
        <a-alert v-if="receiptWarning" type="warning" show-icon :message="receiptWarning" />
        <template v-else-if="receipt">
          <a-descriptions size="small" bordered :column="{ xs: 1, sm: 2 }">
            <a-descriptions-item v-for="key in receiptKeys" :key="key" :label="key === 'proof' ? labels.proofId : labels[key]">
              <FilePreview v-if="key === 'proof' && receiptFile" :file-list="[receiptFile]" :content-reader="fileReader(receiptFile)" />
              <template v-else>{{ cell(receipt, key) }}</template>
            </a-descriptions-item>
          </a-descriptions>
          <div v-if="receiptColumns.length" class="wide">{{ referenceText(receiptColumns, receipt) }}</div>
          <RowFields v-if="action === 'quote'" group="quotes" :row="receipt" :editable="false" />
        </template>
        <a-spin v-else tip="正在读取已保存的明细" />
      </template>
      <a-form v-else-if="action" layout="vertical" :model="draft" :disabled="submitting || disabled" class="entry">
        <div v-if="['close', 'void'].includes(action)" class="wide">
          <a-alert type="warning" show-icon message="此操作作用于整张询价单，提交前请核对全部需求行。" />
        </div>
        <div v-else class="wide">
          <p v-if="action === 'assign' && view('archiveId')">分配给 {{ supplierName }}</p>
          <p v-if="(action === 'quote' || action === 'withdraw') && view('archiveId')">供方 · {{ assignment?.archiveName }}</p>
          <p v-if="actionParty && actionPartyColumns.length">{{ referenceText(actionPartyColumns, actionParty) }}</p>
          <p v-if="action === 'withdraw'">撤回后，该供方本轮报价失效，本轮不能再次分配给该供方。</p>
          <p v-if="action === 'reopen'">开发中心副总监审批通过后开启新一轮询价。原有效报价保留，直到新报价替代。</p>
          <p v-if="action === 'award'">{{ awardRoute }}</p>
          <p v-if="action === 'change'">换标由开发中心副总监审批。退回时保留原中标结果。</p>
          <p v-if="action === 'approve' && pending">
            <a-tag v-if="trial" color="processing">开发演练</a-tag>
            {{ eventLabels[pending.action ?? ''] }}
            <template v-if="view('applicantName') && pending.applicantName"> · {{ pending.applicantName }}</template>
            <template v-if="view('reason') && pending.reason"> · {{ pending.reason }}</template>
            <template v-if="view('deadline') && pending.deadline"> · 新截止时间 {{ pending.deadline }}</template>
          </p>
          <template v-if="['award', 'change', 'approve', 'transfer'].includes(action)">
            <RecordTable
              v-if="comparisonColumns.length"
              aria-label="中标报价对照"
              :columns="comparisonHeaders"
              :data-source="comparisonKeys"
              :pagination="false"
              :scroll="{ x: 'max-content', y: '42dvh' }"
              row-key="field"
              size="small"
              bordered
            >
              <template #bodyCell="{ column, record }">
                <template v-if="record.reference">{{ column.dataIndex === 'field' ? record.reference.title : record.reference.companyDisplay(column.quote) }}</template>
                <template v-else-if="column.dataIndex === 'field'">{{ record.field === 'proof' ? labels.proofId : labels[record.field] }}</template>
                <FilePreview
                  v-else-if="record.field === 'proof' && column.quote.proof"
                  :key="column.quote.proof.id"
                  :file-list="[column.quote.proof]"
                  :content-reader="fileReader(column.quote.proof)"
                />
                <template v-else>{{ cell(column.quote, record.field) }}</template>
              </template>
            </RecordTable>
            <a-alert
              v-if="action === 'change' || (action === 'approve' && pending?.action === 'CHANGE')"
              show-icon
              type="warning"
              message="换标将追加变更记录。已执行的下游单据须单独变更。"
            />
          </template>
        </div>
        <template v-if="action === 'quote'">
          <a-form-item v-for="key in quoteNumberKeys" :key="key" :name="key" :label="entryLabels[key]" required
            ><DecimalNumber v-model:value="draft[key]" :min="0" :controls="false"
          /></a-form-item>
          <a-form-item label="单位" name="unitName" required><a-input v-model:value.trim="draft.unitName" :maxlength="32" /></a-form-item>
          <a-form-item label="币种" name="currencyId" required
            ><CommonSelect v-model:value="draft.currencyId" type="basicCurrency" :disabled="submitting"
          /></a-form-item>
          <a-form-item :label="entryLabels.taxIncluded" name="taxIncluded" required
            ><BooleanSelect v-model:value="draft.taxIncluded" :disabled="submitting"
          /></a-form-item>
          <a-form-item v-if="metal" label="开模费计入本批" name="allocated" required
            ><BooleanSelect v-model:value="draft.allocated" :disabled="submitting"
          /></a-form-item>
          <a-form-item label="预计出样日" name="deliveryDate" required
            ><a-date-picker v-model:value="draft.deliveryDate" value-format="YYYY-MM-DD"
          /></a-form-item>
          <a-form-item class="proof" label="报价凭证" name="proofId" required extra="上传 1 份图片或 PDF，须小于 10 MB">
            <!-- 上传组件选文件时尚未返回凭证编号，保存时按实际上传结果校验。 -->
            <a-form-item-rest>
              <FileUpload
                :folder="FILE_FOLDER_TYPE_ENUM.COMMON.value"
                :disabled="submitting"
                :max-upload-size="1"
                :max-size="10"
                list-type="text"
                accept=".jpg,.jpeg,.png,.webp,.pdf"
                @change="proof"
                @pending="uploading = $event"
              />
            </a-form-item-rest>
          </a-form-item>
          <div v-if="view('total')" class="wide">
            <strong>本批总价试算 {{ displayDecimal(estimate(draft, line?.kind)) }}</strong>
            <div v-if="metal">单价 × 单套用量。税费和开模费单列，总价相同时优先选开模费低的报价。</div>
            <div v-else>按整行报价，税费单列。折算单价 {{ displayDecimal(unitPrice(draft)) }}</div>
          </div>
          <a-form-item v-if="view('qualityNote')" class="wide" label="本轮质量说明" name="qualityNote">
            <a-textarea v-model:value="draft.qualityNote" :disabled="!create('qualityNote')" :maxlength="500" />
            <span v-if="!create('qualityNote')" class="denied">【无新增权限】</span>
          </a-form-item>
          <a-form-item v-if="view('remark')" class="wide" name="remark" label="备注"
            ><a-textarea v-model:value="draft.remark" :disabled="!create('remark')" :maxlength="500" /><span v-if="!create('remark')" class="denied"
              >【无新增权限】</span
            ></a-form-item
          >
          <RowFields group="quotes" :row="draft" :editable="!submitting && create('quotes')" />
        </template>
        <a-form-item v-if="action === 'reopen'" name="deadline" label="新一轮报价截止时间" required
          ><a-date-picker v-model:value="draft.deadline" show-time value-format="YYYY-MM-DD HH:mm:ss"
        /></a-form-item>
        <a-form-item v-if="action === 'approve'" name="approved" label="审批结论" required>
          <EnumSelect
            :key="discardPrice ? 'checking' : 'editing'"
            :options="decisions"
            :value="draft.approved == null ? undefined : draft.approved ? 1 : 0"
            :disabled-option="disabledDecisions"
            :disabled="submitting || disabled || !!discardPrice"
            @update:value="selectDecision"
          />
          <span v-if="!mayApprove" class="denied">无法通过，请核对有效报价与比价字段查看权限</span>
          <span v-else-if="!write('reason')" class="denied">无审批意见填写权限，不能驳回</span>
        </a-form-item>
        <a-form-item v-if="offerDraft" name="autoDraft" class="wide">
          <a-checkbox :checked="generateDraft" @update:checked="chooseApproval(true, $event === true)">审批通过时一并生成采购价草稿</a-checkbox>
          <p v-if="generateDraft">生成草稿失败时，审批也不会生效。</p>
        </a-form-item>
        <template v-if="action === 'transfer' || autoTransfer">
          <a-form-item v-if="cooperation" class="wide" name="cooperationId" label="同工厂的外协加工单" required>
            <a-button @click="processPicker = true">{{ processLabel || '选择已审核加工单' }}</a-button>
            <ReferenceValues v-if="draft.cooperationId" source="cooperationProcess" label="外协加工单"
              :id="draft.cooperationId" :enabled="cooperationAllowed && view('cooperationId')" inline />
          </a-form-item>
          <PriceEntry
            v-else-if="priceAllowed && targetQuote?.taxIncluded != null"
            ref="price"
            class="wide"
            :disabled="disabled || submitting"
            :included="targetQuote.taxIncluded"
          />
        </template>
        <a-form-item
          v-if="!['quote', 'transfer'].includes(action) && view('reason')"
          :required="mustExplain"
          class="wide"
          name="reason"
          :label="reasonLabel"
        >
          <a-textarea v-model:value.trim="draft.reason" :disabled="!write('reason')" :rows="3" :maxlength="500" show-count />
          <span v-if="!write('reason')" class="denied">【无修改权限】</span>
        </a-form-item>
        <a-form-item v-if="['award', 'change', 'transfer'].includes(action) || autoTransfer" class="wide" name="confirmed" required>
          <a-checkbox v-model:checked="draft.confirmed">{{
            action === 'transfer' || autoTransfer
              ? cooperation
                ? '已核对中标报价，确认关联外协加工单'
                : '已核对中标报价，确认生成采购价草稿'
              : '已核对供方、报价版本、开模费和合作风险'
          }}</a-checkbox>
        </a-form-item>
      </a-form>
      <template #footer
        ><a-space wrap
          ><a-button :disabled="submitting || uploading || !!discardPrice" @click="dialog?.requestClose()">{{ submitted ? '关闭' : '取消' }}</a-button
          ><a-button v-if="!submitted" type="primary" :loading="submitting" :disabled="disabled || uploading || !!discardPrice" @click="submit">确认{{ caption }}</a-button></a-space
        ></template
      >
    </RecordPanel>
    <a-modal v-if="discardPrice" :open="true" title="放弃已填写的采购价草稿？" :mask-closable="false" @cancel="discardPrice = undefined">
      切换后将清空本次转价内容，保留审批意见。审批结论仍需单独提交。
      <template #footer>
        <a-space wrap>
          <a-button @click="discardPrice = undefined">继续编辑</a-button>
          <a-button type="primary" danger @click="discardAndSwitch">放弃并切换</a-button>
        </a-space>
      </template>
    </a-modal>
    <DocumentPicker
      v-if="processPicker && cooperationAllowed"
      process
      :factory-id="winner?.archiveId"
      :required-process="requiredProcess"
      @cancel="processPicker = false"
      @pick="pickProcess"
    />
  </RecordSection>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { ref, shallowRef, computed, nextTick, watch, onBeforeUnmount } from 'vue';
  import dayjs from 'dayjs';
  import { message } from 'ant-design-vue';
  import { bidApi, createBidFileReader } from '/@/api/business/srm/bid/bid-api';
  import {
    bidAccess,
    canOperate,
    lowestAward,
    unitPrice,
    needsReason,
    estimate,
    pickFields,
    validateQuote,
    quoteLabels,
    type Action,
    type BidVO,
    type BidLine,
    type Quote,
    type BidEvent,
    type Assignment,
    type Operation,
  } from '/@/api/business/srm/bid/bid-model';
  import { actions, labels, eventLabels, requiredQuote } from '/@/constants/business/srm/bid/bid-const';
  import type { Id } from '/@/types/id';
  import { canSelect, type SupplierChoice, stateLabel, gradeLabel } from '/@/api/business/srm/selection/selection-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { referenceText, usePartyReferences, useSrmReference } from '/@/components/business/srm/references';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowFields from '/@/components/business/design/row-fields.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import SupplierPicker from '/@/components/business/srm/supplier-picker.vue';
  import { pricingAccess } from '/@/components/business/material/pricing/rules';
  import { canView } from '/@/api/business/cooperation/cooperation-api';
  import DocumentPicker from '/@/views/business/srm/bid/components/document-picker.vue';
  import SourceDetail from '/@/views/business/srm/evidence/components/source-detail.vue';
  import ScoreEvidence from '/@/views/business/srm/evidence/form.vue';
  import PriceEntry from '/@/views/business/srm/bid/components/price-entry.vue';
  import { useSaveReceipt } from '../../retained';

  const props = defineProps<{ doc: BidVO; line?: BidLine; lineLabel?: string; disabled: boolean; referenceOnly?: boolean; refreshDocument?: () => Promise<boolean> }>();
  const fileReader = computed(() => createBidFileReader(props.doc.id));
  const emit = defineEmits<{ reload: []; blocked: [message: string] }>();
  const user = useUserStore();
  const { can, view, write, create, comparable, comparison } = bidAccess(user),
    pricing = pricingAccess(user);
  const rowFields = useRowColumns();
  const dialog = shallowRef<InstanceType<typeof RecordPanel>>();
  const { capture, warning: receiptWarning } = useSaveReceipt(dialog);
  const submitted = shallowRef<{ id?: Id }>();
  const picker = shallowRef<InstanceType<typeof SupplierPicker>>();
  const price = shallowRef<InstanceType<typeof PriceEntry>>();
  const numberKeys = ['price', 'quantity', 'taxFee', 'moldFee'] as const;
  const metal = computed(() => view('kind') && props.line?.kind === 'METAL');
  const quoteNumberKeys = computed(() => numberKeys.filter((k) => metal.value || k !== 'moldFee'));
  const entryLabels = computed(() => quoteLabels(view('kind') ? props.line?.kind : undefined));
  const tabsKeys = ['assignments', 'quotes', 'events'] as const;
  type Tab = (typeof tabsKeys)[number];
  type Row = Quote | Assignment | BidEvent;
  const tableIds = { assignments: TABLE_ID_CONST.SRM.BID_ASSIGNMENTS, quotes: TABLE_ID_CONST.SRM.BID_QUOTES, events: TABLE_ID_CONST.SRM.BID_EVENTS };
  const tabs = computed(() => tabsKeys.filter((k) => view(k) && (k === 'events' || (props.line && view('lineId')))));
  const status = view('lineStatus') ? props.line?.lineStatus : undefined;
  const tab = ref<Tab>(
    status === 'PENDING' ? 'events' : status === 'QUOTED' || status === 'AWARDED' || status === 'TRANSFERRED' ? 'quotes' : 'assignments'
  );
  const canFilterCurrent = computed(() => comparable() && view('current'));
  const history = ref(false);
  const action = ref<Action>();
  const draft = ref<Partial<Operation>>({});
  const generateDraft = ref(false);
  const discardPrice = shallowRef<{ entry: InstanceType<typeof PriceEntry>; approved?: boolean }>();
  const tracked = computed(() => ({ ...draft.value, autoDraft: generateDraft.value, ...price.value?.tracked }));
  const submitting = ref(false),
    uploading = ref(false),
    processPicker = ref(false),
    cooperation = ref(false);
  const supplierName = ref(''),
    processLabel = ref('');
  const caption = computed(() =>
    action.value === 'transfer' ? (cooperation.value ? '关联外协加工单' : '转采购价草稿') : action.value ? actions[action.value] : ''
  );
  const now = ref(dayjs());
  const clock = globalThis.setInterval(() => {
    now.value = dayjs();
  }, 15000);
  const expired = computed(() => view('deadline') && !!props.line?.deadline && !dayjs(props.line.deadline).isAfter(now.value));
  const quotes = computed(() =>
    view('quotes') && view('lineId') && props.line ? props.doc.quotes?.filter((q) => q.lineId === props.line?.id) ?? [] : []
  );
  const assignments = computed(() =>
    view('assignments') && view('lineId') && props.line ? props.doc.assignments?.filter((a) => a.lineId === props.line?.id) ?? [] : []
  );
  // 服务端按追加顺序返回。倒排本行副本，让本次待审申请和最新决定优先可见。
  const events = computed(() => (view('events') ? props.doc.events?.filter((e) => !e.lineId || e.lineId === props.line?.id).reverse() ?? [] : []));
  const findQuote = (id?: Id) => (id ? quotes.value.find((q) => q.id === id) : undefined);
  // 分配、报价及申请只返回子记录主键。按需求行和类别从最新整单取回，避免把别行同名供方当作当前结果。
  const receiptGroup = computed<Tab>(() => action.value === 'quote' ? 'quotes' : action.value === 'assign' ? 'assignments' : 'events');
  const receiptTitle = computed(() => action.value === 'quote' ? '报价详情' : action.value === 'assign' ? '分配记录' : '申请记录');
  const receipt = computed(() => {
    const id = submitted.value?.id;
    if (!id || !props.line || !view('lineId')) return;
    const group = receiptGroup.value;
    const records = group === 'quotes' ? quotes.value : group === 'assignments' ? assignments.value : events.value;
    return records.find((item) => item.id === id && item.lineId === props.line?.id);
  });
  const receiptFile = computed(() => action.value === 'quote' && view('proof') ? findQuote(submitted.value?.id)?.proof : undefined);
  const winner = computed(() => (comparable() && view('awardId') ? findQuote(props.line?.awardId) : undefined));
  const lowest = computed(() => (comparable() && view('lowestQuoteId') ? findQuote(props.line?.lowestQuoteId) : undefined));
  const pending = computed(() =>
    view('pendingId') && view('canApprove') ? events.value.find((e) => e.id === props.line?.pendingId && e.canApprove === true) : undefined
  );
  const trial = computed(
    () => view('applicantId') && view('approverId') && !!pending.value?.applicantId && pending.value.applicantId === pending.value.approverId
  );
  const rows = computed<Row[]>(() =>
    tab.value === 'assignments'
      ? assignments.value
      : tab.value === 'events'
      ? events.value
      : quotes.value.filter((q) => !canFilterCurrent.value || history.value || q.current)
  );
  const list = useRecordList<Row>(() => rows.value, { disabled: () => !!action.value || props.disabled });
  function keepSelection(visible: Row[]) {
    if (list.current && !visible.some((r) => r.id === list.current?.id)) list.locate(undefined);
  }
  const assignment = computed(() => (tab.value === 'assignments' ? assignments.value.find((a) => a.id === list.current?.id) : undefined));
  const actionParty = computed(() => {
    if (submitted.value) return undefined;
    if (action.value === 'assign' && draft.value.archiveId) return { archiveId: draft.value.archiveId };
    if (action.value === 'quote' || action.value === 'withdraw') return assignment.value;
    return undefined;
  });
  const actionPartyColumns = usePartyReferences<{ archiveId?: Id }>({
    rows: () => actionParty.value ? [actionParty.value] : [], id: (row) => row.archiveId, view: 'detail',
    enabled: () => !!actionParty.value && view('assignments') && view('archiveId'),
  });

  // 列表、办理回读与横向比价独立取当前关联。动态值不参与选商戳、最低价、定标或试算。
  const rowAnchors = useReferenceAnchors();
  function useWorkflowReferences(
    items: () => Row[], group: () => Tab, visible: () => boolean, shown: (key: string) => boolean = () => true
  ) {
    const available = () => visible() && view(group()) && (group() === 'events' || view('lineId'));
    const parties = usePartyReferences<Row>({
      rows: items, view: 'detail', id: (row) => 'archiveId' in row ? row.archiveId : undefined,
      enabled: () => available() && group() !== 'events' && view('archiveId') && shown('archiveName'), current: true,
    });
    function linked(source: string, key: 'currencyId' | 'relationId' | 'pricingId' | 'cooperationId', label: string, area: Tab) {
      return useSrmReference<Row>({
        source, slot: key, label, rows: items, view: 'detail',
        enabled: () => available() && group() === area && view(key) &&
          shown(key === 'currencyId' ? 'currencyName' : key === 'relationId' ? 'archiveName' : 'action'),
        id: (row) => {
          const value = Reflect.get(row, key);
          return typeof value === 'string' ? value : undefined;
        },
      });
    }
    const relation = linked('srmRelation', 'relationId', '当前供货组合', 'quotes');
    const currency = linked('basicCurrency', 'currencyId', '币种', 'quotes');
    const price = linked('materialPricing', 'pricingId', '采购价', 'events');
    const process = linked('cooperationProcess', 'cooperationId', '外协加工单', 'events');
    return computed(() => [...parties.value, ...relation.value, ...currency.value, ...price.value, ...process.value]);
  }
  const related = useWorkflowReferences(
    () => rows.value, () => tab.value, () => tabs.value.includes(tab.value), rowAnchors.visible
  );
  const receiptColumns = useWorkflowReferences(() => receipt.value ? [receipt.value] : [], () => receiptGroup.value,
    () => !!submitted.value && !receiptWarning.value && !!receipt.value);
  const availableAssignment = computed(
    () =>
      assignment.value?.withdrawn === false &&
      assignment.value.roundNo != null &&
      assignment.value.roundNo === props.line?.roundNo &&
      !!assignment.value.archiveName
  );
  const canQuote = computed(
    () => availableAssignment.value && (!view('assignmentId') || !quotes.value.some((q) => q.assignmentId === assignment.value?.id))
  );
  const selectedQuote = computed(() => (tab.value === 'quotes' ? findQuote(list.current?.id) : undefined));
  const availableQuote = computed(
    () => selectedQuote.value?.current === true && !!selectedQuote.value.archiveName && selectedQuote.value.id !== winner.value?.id
  );
  const direct = computed(() => lowestAward(props.line, selectedQuote.value, quotes.value));
  const awardRoute = computed(() =>
    direct.value
      ? '按总价、开模费排序，该报价排名第一。确认后直接中标并归档。'
      : '所选报价未排第一，或有效报价无法直接比较。请说明选用原因，提交开发中心副总监审批。'
  );
  const explainAward = computed(() => !direct.value || needsReason('award', props.line, selectedQuote.value));
  const canApplyAward = computed(() => availableQuote.value && (write('reason') || !explainAward.value));
  const showDownstream = ref(false);
  const downstream = computed(() => {
    const row = props.line;
    if (!row || !user.hasPermission('srm:evidence:query') || !['rows', 'source', 'sourceNo'].every((k) => user.canViewField('srmEvidence', k)))
      return undefined;
    if (row.pricingId && view('pricingId') && user.hasPermission('material:pricing:query'))
      return { id: row.id, sourceKind: 'MATERIAL_PRICING', sourceId: row.pricingId };
    if (row.cooperationId && view('cooperationId') && canView('process', 'number'))
      return { id: row.id, sourceKind: 'process', sourceId: row.cooperationId };
    return undefined;
  });
  const prior = computed(() => (action.value === 'approve' ? (view('oldQuoteId') ? findQuote(pending.value?.oldQuoteId) : undefined) : winner.value));
  const proposal = computed(() =>
    action.value === 'approve'
      ? view('quoteId')
        ? findQuote(pending.value?.quoteId)
        : undefined
      : action.value === 'transfer'
      ? undefined
      : selectedQuote.value
  );
  const mustExplain = computed(() =>
    action.value === 'award' ? explainAward.value : !!action.value && needsReason(action.value, props.line, selectedQuote.value, draft.value.approved)
  );
  const comparisonColumns = computed(() =>
    action.value && ['award', 'change', 'approve', 'transfer'].includes(action.value)
      ? comparison(prior.value, proposal.value, lowest.value, action.value === 'transfer')
      : []
  );
  const comparisonHeaders = computed(() => [
    { title: '报价项目', dataIndex: 'field', width: 150, fixed: 'left', headerQuery: false },
    ...comparisonColumns.value.map(({ title, quote }) => ({ title, quote, dataIndex: quote.id, width: 220, headerQuery: false })),
  ]);
  const compareReferences = useWorkflowReferences(
    () => comparisonColumns.value.map(({ quote }) => quote), () => 'quotes',
    () => !submitted.value && comparable() && comparisonColumns.value.length > 0
  );
  const comparisonKeys = computed(() => [
    ...[
      'archiveName',
      'total',
      'currencyName',
      'moldFee',
      'allocated',
      'delta',
      'difference',
      'deliveryDate',
      'remark',
      'proof',
      'roundNo',
      'price',
      'quantity',
      'unitName',
      'taxIncluded',
      'taxFee',
      'qualityNote',
      'grade',
      'state',
    ]
      .filter((k) => view(k) && comparisonColumns.value.some(({ quote }) => Reflect.get(quote, k) != null && Reflect.get(quote, k) !== ''))
      .map((field) => ({ field })),
    ...compareReferences.value.map((reference) => ({ field: reference.key, reference })),
  ]);
  const reasonLabel = computed(() =>
    action.value === 'award' && mustExplain.value ? '定标理由（非最低价、受限或不可比）' : action.value === 'approve' ? '审批意见' : '原因说明'
  );
  const targetQuote = computed(() => (action.value === 'approve' ? proposal.value : winner.value));
  // 通过定标、换标才会执行服务端 validateAward。驳回只核原审批范围与意见填写权。
  const decisions = [{ value: 1, desc: '通过' }, { value: 0, desc: '驳回' }];
  const mayApprove = computed(() => pending.value?.action === 'REOPEN' || (
    ['AWARD', 'CHANGE'].includes(pending.value?.action ?? '') &&
    ['current', 'assignments', 'delta', 'difference', 'lowestQuoteId'].every(view) &&
    findQuote(pending.value?.quoteId)?.current === true
  ));
  const disabledDecisions = computed(() => [1, 0].filter((v) => v ? !mayApprove.value : !write('reason')));
  const priceAllowed = computed(
    () =>
      targetQuote.value?.canTransferPricing === true &&
      view('current') && targetQuote.value.current === true &&
      view('pricingId') &&
      ((pricing.material() && user.canViewField('materialItem', 'categoryId')) ||
        (pricing.material(true) && user.canViewField('materialAccessory', 'categoryId'))) &&
      view('taxIncluded') &&
      targetQuote.value.taxIncluded != null &&
      (['materialId', 'spec', 'minQty', 'validFrom', 'validTo', 'currencyId', 'supplierId', 'unitName', 'price'] as const).every((k) =>
        pricing.write(k, {})
      )
  );
  const offerDraft = computed(
    () =>
      action.value === 'approve' &&
      allowed('approve') && mayApprove.value &&
      draft.value.approved === true &&
      view('autoDraft') &&
      props.doc.autoDraft === true &&
      ['AWARD', 'CHANGE'].includes(pending.value?.action ?? '') &&
      can('transfer') &&
      write('confirmed') &&
      view('awardId') &&
      view('categoryId') &&
      priceAllowed.value
  );
  const autoTransfer = computed(() => offerDraft.value && generateDraft.value);
  function selectDecision(value: string | number | undefined) {
    if (value !== undefined && value !== 1 && value !== 0) return;
    chooseApproval(value === undefined ? undefined : value === 1, value === 1 && generateDraft.value);
  }
  function chooseApproval(approved: boolean | undefined, generate: boolean) {
    if (!active || !isCurrentSession(session) || props.disabled || submitting.value || discardPrice.value ||
      action.value !== 'approve' || !allowed('approve') || (generate && !offerDraft.value)) return;
    if (approved !== undefined && disabledDecisions.value.includes(approved ? 1 : 0)) return;
    if (draft.value.approved === approved && generateDraft.value === generate) return;
    if (autoTransfer.value && !generate && price.value?.dirty) {
      discardPrice.value = { entry: price.value, approved };
      return;
    }
    applyChoice(approved, generate);
  }
  function applyChoice(approved: boolean | undefined, generate: boolean) {
    draft.value.approved = approved;
    generateDraft.value = generate;
    draft.value.confirmed = undefined;
  }
  function discardAndSwitch() {
    const choice = discardPrice.value;
    discardPrice.value = undefined;
    if (!choice || !active || !isCurrentSession(session) || props.disabled || submitting.value ||
      !autoTransfer.value || price.value !== choice.entry || (choice.approved === false && !write('reason'))) return;
    applyChoice(choice.approved, false);
  }
  watch(offerDraft, (open) => {
    if (!open) {
      // 转价资格失效时，不能把已选择的联合审批悄悄改成普通通过。
      if (generateDraft.value && action.value === 'approve') draft.value.approved = undefined;
      discardPrice.value = undefined;
      generateDraft.value = false;
      if (action.value === 'approve') draft.value.confirmed = undefined;
    }
  });
  const requiredProcess = computed<'ANY' | 'EMBROIDERY' | undefined>(() => {
    if (!view('kind')) return undefined;
    switch (props.line?.kind) {
      case 'EMBROIDERY':
        return 'EMBROIDERY';
      case 'METAL':
      case 'TRIM':
        return 'ANY';
      default:
        return undefined;
    }
  });
  const cooperationAllowed = computed(
    () =>
      props.line?.canLinkCooperation === true &&
      allowed('transfer') &&
      write('cooperationId') &&
      !!winner.value?.archiveId &&
      !!requiredProcess.value &&
      (requiredProcess.value !== 'EMBROIDERY' || user.canViewField('processOutsource', 'businessType')) &&
      ['number', 'status', 'factoryId', 'processId'].every((k) => canView('process', k))
  );
  // 已选加工单只适用于本次定标。换行、换标或撤权后不能沿用旧选择和确认。
  watch(
    [
      () => props.doc.id,
      () => props.doc.version,
      () => props.line?.id,
      () => props.line?.awardId,
      () => winner.value?.archiveId,
      requiredProcess,
      cooperationAllowed,
    ],
    () => {
      if (action.value === 'transfer' && cooperation.value && !submitting.value) cancel();
    }
  );
  function allowed(op: Action) {
    if (props.referenceOnly || !can(op) || !view('status') || !canOperate(props.doc, op, props.line)) return false;
    if (!view('lines') || !view('lineStatus') || !props.line) return false;
    if (op === 'close' || op === 'void')
      return write('reason') && (op !== 'void' || !props.doc.lines?.some((row) => row.lineStatus === 'TRANSFERRED'));
    switch (op) {
      case 'assign':
        return (
          !!props.line.categoryId &&
          view('deadline') &&
          view('categoryId') &&
          view('assignments') &&
          canSelect('BID') &&
          write('archiveId') &&
          write('confirmed')
        );
      case 'quote':
      case 'withdraw':
        return (
          ['assignments', 'archiveId', 'lineId', 'roundNo', 'withdrawn', 'deadline'].every(view) &&
          (op === 'quote'
            ? create('quotes') && requiredQuote.every(create) && view('categoryId') && view('kind') && !!props.line.kind
            : write('reason'))
        );
      case 'reopen':
        return view('events') && write('reason') && write('deadline');
      case 'award':
      case 'change':
        return (
          comparable() &&
          ['quotes', 'events', 'current', 'archiveId', 'total', 'lineId', 'categoryId', 'assignments', 'delta', 'difference', 'lowestQuoteId'].every(
            view
          ) &&
          write('confirmed') &&
          write('quoteId') &&
          (op === 'award' || (!!winner.value && write('reason')))
        );
      case 'approve':
        return (
          !!pending.value &&
          view('action') &&
          view('reason') &&
          (mayApprove.value || write('reason')) &&
          write('approved') &&
          (pending.value.action === 'REOPEN'
            ? view('deadline')
            : ['AWARD', 'CHANGE'].includes(pending.value.action ?? '') && comparable() && view('quoteId') && !!findQuote(pending.value.quoteId))
        );
      case 'transfer':
        return comparable() && write('confirmed') && !!winner.value && view('categoryId');
    }
  }
  const showTools = computed(() => {
    if (tab.value === 'assignments') return allowed('quote') || allowed('withdraw');
    if (tab.value === 'quotes') return !props.referenceOnly || canFilterCurrent.value;
    return allowed('approve');
  });
  const guide = computed(() => {
    if (tab.value === 'quotes' && !comparable()) return '仅显示本人可见报价，不提供跨供方比较。';
    if (props.referenceOnly) return '';
    if (tab.value === 'events' && pending.value && can('approve') && !allowed('approve'))
      return '当前无法办理，请核对申请原因、结论和关联资料权限。';
    if (tab.value === 'assignments') {
      if (expired.value && allowed('reopen')) return '本轮报价已截止。如需继续报价，请申请重报。';
      if (!rows.value.length && allowed('assign')) return '先分配供方，再选择分配记录办理报价。';
      if (allowed('quote') && !assignment.value) return '选中本轮供方后，可按凭证代录报价。';
      if (assignment.value && allowed('quote') && !availableAssignment.value) return '只能为本轮未撤回的供方代录报价。';
      if (assignment.value && allowed('quote') && !canQuote.value) return '该供方本轮已报价，请在报价页签中查看。';
    }
    if (tab.value === 'quotes' && (allowed('award') || allowed('change'))) {
      if (!selectedQuote.value) return allowed('change') ? '选中其他供方的有效报价后，可申请换标。' : '选中有效报价后，可申请定标。';
      if (!availableQuote.value) return '请选择未中标的有效报价。';
      if (allowed('change')) return '换标须说明变更原因，提交开发中心副总监审批。';
      if (explainAward.value && !write('reason')) return '该报价需要填写选用理由，请联系管理员开通原因填写权限。';
      return awardRoute.value;
    }
    return '';
  });
  const fields = {
    assignments: ['archiveName', 'roundNo', 'withdrawn', 'reason', 'createByName', 'createTime'],
    quotes: [
      'archiveName',
      'total',
      'currencyName',
      'delta',
      'difference',
      'deliveryDate',
      'state',
      'price',
      'quantity',
      'unitName',
      'taxIncluded',
      'taxFee',
      'moldFee',
      'allocated',
      'qualityNote',
      'grade',
      'roundNo',
      'firstQuote',
      'current',
      'proof',
      'remark',
      'source',
      'createByName',
      'createTime',
    ],
    events: ['action', 'reason', 'applicantName', 'approverName', 'createTime', 'quoteId', 'oldQuoteId', 'deadline', 'createByName'],
  };
  const decimalKeys = new Set<string>([...numberKeys, 'total', 'delta']);
  const receiptKeys = computed(() => fields[receiptGroup.value].filter((key) => view(key) && !['current', 'delta', 'difference'].includes(key) &&
    (comparable() || !['quoteId', 'oldQuoteId'].includes(key))));
  const columns = computed(() => {
    const compare = comparable();
    const base = fields[tab.value]
      .filter((key) => view(key) && (compare || !['current', 'delta', 'difference', 'quoteId', 'oldQuoteId'].includes(key)))
      .map((key) => ({
        title: key === 'proof' ? labels.proofId : labels[key],
        dataIndex: key,
        width:
          key === 'proof'
            ? 260
            : ['archiveName', 'reason', 'remark', 'qualityNote', 'difference', 'createTime', 'deadline'].includes(key)
            ? 200
            : key.endsWith('Id')
            ? 335
            : 130,
        ...detailHeader(decimalKeys.has(key), (r: Row) => cell(r, key)),
      }));
    return tab.value === 'quotes' ? [...base, ...rowFields.columns('quotes')] : base;
  });
  const workflowColumns = computed(() => [...columns.value, ...related.value]);
  function cell(row: Row, key: string) {
    if (!view(key)) return '—';
    const value = Reflect.get(row, key);
    if (value == null || value === '') return '—';
    if (decimalKeys.has(key)) return displayDecimal(value);
    if (key === 'action') return eventLabels[value] ?? '其他操作';
    if (key === 'proof') return row && 'proof' in row ? row.proof?.fileName : undefined;
    if (key === 'grade') return gradeLabel(value);
    if (key === 'state') return stateLabel(value);
    if (key === 'quoteId' || key === 'oldQuoteId') return comparable() ? summary(findQuote(value)) : '—';
    if (key === 'source' && value === 'PROCESS_QUOTE') return '按工艺代录';
    if (key === 'source' && ['MANUAL', 'INTERNAL', 'OFFLINE'].includes(value)) return '内部代录';
    return typeof value === 'boolean' ? (value ? '是' : '否') : value;
  }
  function summary(row?: Quote): string {
    if (!row || !comparable()) return '—';
    const fields = ['archiveName', 'roundNo', 'total', 'currencyName', 'deliveryDate'];
    return (
      fields
        .filter((k) => view(k) && Reflect.get(row, k) != null && Reflect.get(row, k) !== '')
        .map((k) => (k === 'archiveName' ? cell(row, k) : labels[k] + ' ' + cell(row, k)))
        .join(' · ') || '—'
    );
  }
  watch(
    tabs,
    (keys) => {
      if (!keys.includes(tab.value) && keys.length) tab.value = keys[0];
    },
    { immediate: true }
  );
  watch(tab, () => list.locate(undefined));
  const session = captureSession();
  let active = true;
  function start(op: Action, outsource = false) {
    if (props.disabled || action.value || !allowed(op) || !isCurrentSession(session)) return;
    if (outsource && !cooperationAllowed.value) return;
    if ((op === 'withdraw' && !availableAssignment.value) || (op === 'quote' && !canQuote.value)) return;
    if ((op === 'award' && !canApplyAward.value) || (op === 'change' && !availableQuote.value)) return;
    if (op === 'assign' || op === 'quote' || op === 'withdraw') {
      if (!props.line?.deadline || !dayjs(props.line.deadline).isAfter(dayjs())) return message.warning('请核对报价截止时间');
    }
    draft.value = {};
    cooperation.value = outsource;
    processLabel.value = '';
    if (op === 'quote')
      draft.value = {
        quantity: props.line?.quantity,
        unitName: props.line?.unitName,
        taxFee: '0',
        moldFee: '0',
        allocated: false,
      };
    action.value = op;
  }
  function cancel() {
    discardPrice.value = undefined;
    submitted.value = undefined;
    receiptWarning.value = '';
    action.value = undefined;
    generateDraft.value = false;
    draft.value = {};
    supplierName.value = '';
    processLabel.value = '';
    processPicker.value = false;
  }
  function proof(files: UploadPreviewFile[]) {
    if (create('proofId')) draft.value.proofId = files[0]?.id;
  }
  function chooseSupplier() {
    if (props.disabled || !allowed('assign')) return;
    picker.value?.showModal({ scene: 'BID', categoryId: props.line?.categoryId, canConfirm: write('confirmed'), canReason: write('reason') });
  }
  function assign(choice: SupplierChoice) {
    if (assignments.value.some((a) => a.archiveId === choice.archiveId && a.roundNo != null && a.roundNo === props.line?.roundNo))
      return message.warning('本轮已分配过该供方');
    start('assign');
    if (action.value !== 'assign') return;
    supplierName.value = choice.name;
    draft.value = { archiveId: choice.archiveId, confirmed: choice.confirmed, reason: write('reason') ? choice.reason : undefined };
  }
  function pickProcess(id: Id, name: string) {
    if (!active || !processPicker.value || props.disabled || !cooperationAllowed.value || !isCurrentSession(session)) return;
    draft.value.cooperationId = id;
    processLabel.value = name;
    processPicker.value = false;
  }
  async function submit() {
    const op = action.value;
    if (!op || submitted.value || props.disabled || submitting.value || uploading.value || discardPrice.value || !isCurrentSession(session)) return;
    const creates = ['assign', 'quote', 'award', 'change', 'reopen'].includes(op);
    submitting.value = true;
    let sending = false;
    try {
      if (!allowed(op)) return message.warning('操作权限或单据状态已变化，请刷新核对');
      const row = draft.value;
      if (mustExplain.value && !write('reason')) return message.warning('请联系管理员开通原因填写权限');
      if (mustExplain.value && !row.reason?.trim()) return message.warning('请填写' + reasonLabel.value);
      const body: Operation = { id: props.doc.id, version: props.doc.version };
      if (!['quote', 'transfer'].includes(op) && write('reason') && row.reason?.trim()) body.reason = row.reason.trim();
      if (['award', 'change', 'transfer'].includes(op) && row.confirmed !== true) return message.warning('请先勾选确认');
      switch (op) {
        case 'assign':
          if (!row.archiveId || row.confirmed == null || !props.line?.deadline || !dayjs(props.line.deadline).isAfter(dayjs()))
            return message.warning('请重新核对供方和截止时间');
          body.lineId = props.line.id;
          body.archiveId = row.archiveId;
          body.confirmed = row.confirmed;
          break;
        case 'withdraw':
        case 'quote':
          if (!availableAssignment.value || (op === 'quote' && !canQuote.value)) return message.warning('分配已失效或已有报价，请重新选择');
          body.assignmentId = assignment.value?.id;
          if (op === 'quote') {
            if (!props.line?.deadline || !dayjs(props.line.deadline).isAfter(dayjs())) return message.warning('已过报价截止时间');
            const issue = validateQuote(row, props.line?.kind) ?? rowFields.missing({ quotes: [row] }, undefined, (g) => g === 'quotes')?.message;
            if (issue) return message.warning(issue);
            Object.assign(body, pickFields(row, [...requiredQuote, 'remark', 'qualityNote'], create));
            rowFields.patch('quotes', row, undefined, body);
          }
          break;
        case 'award':
        case 'change':
          if (!availableQuote.value) return message.warning('请重新选择有效报价');
          body.quoteId = selectedQuote.value?.id;
          body.confirmed = true;
          break;
        case 'reopen':
          if (!row.deadline || !dayjs(row.deadline).isAfter(dayjs())) return message.warning('请填写晚于当前时间的报价截止时间');
          body.lineId = props.line?.id;
          body.deadline = row.deadline;
          break;
        case 'approve':
          if (row.approved == null) return message.warning('请选择审批结论');
          if (disabledDecisions.value.includes(row.approved ? 1 : 0)) return message.warning('当前审批结论不可用，请重新核对报价和权限');
          body.requestId = pending.value?.id;
          body.approved = row.approved;
          if (generateDraft.value) {
            if (!autoTransfer.value || !props.line || !row.confirmed) return message.warning('请核对审批与转价条件并确认');
            const payload = price.value?.payload();
            if (!payload) return;
            body.transfer = { ...payload, id: body.id, version: body.version, lineId: props.line.id, confirmed: true };
          }
          break;
        case 'transfer':
          body.lineId = props.line?.id;
          body.confirmed = true;
          if (cooperation.value) {
            if (!cooperationAllowed.value || !row.cooperationId) return message.warning('请选择同工厂的已审外协加工单');
            body.cooperationId = row.cooperationId;
          } else {
            if (!priceAllowed.value) return message.warning('请核对采购价新增及字段权限');
            const payload = price.value?.payload();
            if (!payload) return;
            Object.assign(body, payload);
          }
          break;
      }
      if (!isCurrentSession(session) || !active || !allowed(op)) return;
      sending = true;
      const retain = capture(() => active && action.value === op && isCurrentSession(session));
      const result = await bidApi[op](body);
      if (!active || !isCurrentSession(session)) return;
      message.success(caption.value + '成功');
      if (creates) {
        submitted.value = { id: result?.data };
        draft.value = {};
        return await retain(async () => {
          if (!props.refreshDocument) {
            emit('reload');
            return false;
          }
          const refreshed = await props.refreshDocument();
          return refreshed && !!receipt.value && receiptKeys.value.length > 0 && props.doc.id === body.id && props.doc.version !== body.version;
        }, caption.value + '已完成');
      }
      cancel();
      emit('reload');
    } catch (error) {
      if (!active || !isCurrentSession(session)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (sending && (!code || code === 30004 || [30002, 30005, 30038].includes(code))) {
        const notice = !code || code === 30004 ? '请求结果未知，请关闭窗口并刷新核对后再操作' : '数据或权限已变化，请关闭后重新查询';
        if (creates) {
          submitted.value = {};
          draft.value = {};
          receiptWarning.value = notice;
          await nextTick();
          if (active && isCurrentSession(session)) dialog.value?.resetChanges?.();
        } else cancel();
        emit('blocked', notice);
        return false;
      }
    } finally {
      submitting.value = false;
    }
  }
  onBeforeUnmount(() => {
    active = false;
    globalThis.clearInterval(clock);
    picker.value?.close();
  });
  defineExpose({ editing: computed(() => !!action.value || submitting.value || uploading.value) });
</script>
<style scoped>
  .entry {
    display: grid;
    container-type: inline-size;
    grid-template-columns: repeat(auto-fit, minmax(min(182px, 100%), 1fr));
    gap: 12px 16px;
  }
  .entry :deep(.ant-form-item) {
    min-width: 0;
    margin-bottom: 0;
  }
  .entry :deep(.ant-select) {
    width: 100% !important;
  }
  .entry :deep(.ant-input-number),
  .entry :deep(.ant-picker) {
    width: 100%;
  }
  @container (min-width: 578px) {
    .proof {
      grid-column: span 2;
    }
  }
  .wide {
    grid-column: 1/-1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .summary,
  .whole-document {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    overflow-wrap: anywhere;
  }
  .summary:not(:empty) {
    margin-bottom: 12px;
  }
  .whole-document {
    margin-top: var(--record-section-gap);
    border-top: 1px solid var(--di-line);
    padding-top: 12px;
    gap: 8px;
  }
  .guide,
  .whole-document > span {
    color: var(--di-secondary);
    font-size: 13px;
  }
  .guide {
    margin: 0 0 8px;
  }
  .denied {
    color: var(--ant-color-error);
  }
</style>
