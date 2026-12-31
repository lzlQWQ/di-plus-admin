<template>
  <RecordPanel
    ref="panel"
    class="finance-panel"
    :open="visible"
    :title="title"
    :navigation="original ? navigation : undefined"
    :busy="busy || !!uploading"
    :dirty="dirty"
    :draft="tracked"
    :change-labels="titles"
    :tracking-ready="extra.ready.value"
    :save-changes="editable ? save : undefined"
    save-label="保存草稿"
    @close="reset"
  >
    <a-alert v-if="readbackIssue" :message="readbackIssue" type="warning" show-icon />
    <div v-else class="finance-sheet" :inert="busy || undefined">
      <a-alert v-if="reviewIssue" :message="reviewIssue" type="warning" show-icon />
      <RecordSection class="sheet-card" title="单据信息">
        <template #meta>
          <a-tag v-if="status" :color="colors[status]">{{ states[status] }}</a-tag>
          <a-tag v-if="view('settled') && status === 'POSTED'" :color="original?.settled === 'true' ? 'success' : 'gold'">{{
            settlementLabel(original?.settled)
          }}</a-tag>
          <span v-if="collapsed" class="summary">{{ summary }}</span>
          <a-button type="link" class="collapse" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
            {{ collapsed ? '展开单头' : '收起单头' }} <DownOutlined v-if="collapsed" /><UpOutlined v-else />
          </a-button>
        </template>
        <div v-show="!collapsed">
          <a-form :model="draft" class="header-grid" layout="vertical">
            <template v-if="kind === 'advance' && draft.advanceSalesId && view('advanceSalesId')">
              <a-form-item label="来源销售单">
                <a-input disabled :value="draft.advanceSalesName" />
                <ReferenceValues
                  v-if="!collapsed && visible && !readbackIssue && draft.partnerType === 'CUSTOMER' && shown('advanceSalesId')"
                  source="salesOrder" label="来源销售单" :id="draft.advanceSalesId" enabled inline
                />
              </a-form-item>
              <a-form-item v-if="draft.advanceRemaining && view('totalAmount')" label="本期可预收上限">
                <a-input disabled :value="displayDecimal(draft.advanceRemaining)" />
              </a-form-item>
              <a-form-item v-if="view('contractNo')" label="客户合同号" :required="canEditContract">
                <a-input v-model:value.trim="draft.contractNo" :disabled="!canEditContract || locked || linkedContract" :maxlength="80" placeholder="填写原合同编号" />
                <span v-if="linkedContract">沿用同一销售单的合同号</span>
              </a-form-item>
            </template>
            <a-form-item
              v-for="key in mainFields"
              :key="key"
              :name="key"
              :label="titles[key]"
              :data-design-field="key"
              :required="write(key) && required(key)"
            >
              <a-input v-if="!write(key) || (key === 'partnerType' && !meta.payable)" disabled :value="shownValue(key)" :aria-label="titles[key]" />
              <a-date-picker v-else-if="key === 'date'" v-model:value="draft.date" :disabled="busy" value-format="YYYY-MM-DD" aria-label="开单日期" />
              <a-select
                v-else-if="key === 'partnerType'"
                :value="draft.partnerType"
                :disabled="locked || contextLocked || !write('partnerId')"
                aria-label="往来类型"
                placeholder="选择往来类型"
                @change="changeType"
              >
                <a-select-option v-for="type in partners()" :key="type" :value="type">{{ partnerNames[type] }}</a-select-option>
              </a-select>
              <a-input v-else-if="key === 'partnerId' && !draft.partnerType" disabled placeholder="请先选择往来类型" />
              <CommonSelect
                v-else-if="key === 'partnerId'"
                :key="draft.partnerType + ':' + selectionEpoch"
                :value="draft.partnerId"
                @update:value="changePartner"
                @option-change="rememberPartner"
                type="finance"
                :dropdown-match-select-width="false"
                :dropdown-style="{ maxWidth: 'min(640px, 90vw)' }"
                remote-search
                :params="partnerParams"
                :disabled="locked || contextLocked || !!draft.advanceSalesId"
                aria-label="往来对象"
                placeholder="搜索往来对象"
                :historical-labels="labels(original?.partnerType === draft.partnerType ? original?.partnerId : undefined, original?.partnerName)"
              />
              <CommonSelect
                v-else-if="key === 'currencyId'"
                v-model:value="draft.currencyId"
                @option-change="rememberCurrency"
                type="finance"
                :dropdown-match-select-width="false"
                :dropdown-style="{ maxWidth: 'min(640px, 90vw)' }"
                remote-search
                :params="currencyParams"
                :disabled="locked || contextLocked"
                aria-label="币种"
                placeholder="搜索币种"
                :historical-labels="labels(original?.currencyId, original?.currencyName)"
              />
              <DecimalNumber
                v-else-if="key === 'exchangeRate'"
                v-model:value="draft.exchangeRate"
                :controls="false"
                :disabled="busy"
                aria-label="汇率"
                placeholder="最多 6 位小数"
              />
              <CommonSelect
                v-else-if="key === 'accountId'"
                v-model:value="draft.accountId"
                type="finance"
                :dropdown-match-select-width="false"
                :dropdown-style="{ maxWidth: 'min(640px, 90vw)' }"
                remote-search
                :params="accountParams"
                :disabled="busy"
                :aria-label="titles.accountId"
                :placeholder="'搜索' + titles.accountId"
                :historical-labels="labels(original?.accountId, original?.accountName)"
              />
              <a-input
                v-else-if="key === 'receiptNo'"
                v-model:value="draft.receiptNo"
                :maxlength="80"
                :disabled="busy"
                :aria-label="titles.receiptNo"
                allow-clear
              />
              <ReferenceValues v-if="previews[key]" v-bind="previews[key]" enabled inline />
              <span v-if="editable && !write(key)" class="blocked">无修改权限</span>
              <span v-else-if="key === 'partnerType' && meta.payable && editable && !write('partnerId')" class="blocked"
                >更换类型需要往来对象修改权限</span
              >
            </a-form-item>
          </a-form>
          <span v-if="contextLocked && editable" class="hint">{{ kind === 'payableexpense' ? '更换供应商或币种前，请移除本次带入的运费行。' : '如需更换往来对象或币种，请先移除已选来源。' }}</span>
          <InlineFields :disabled="!editable || busy" :unsaved="dirty || busy" :projection-only="previewOnly" />
        </div>
      </RecordSection>
      <section v-if="tabs.length" class="sheet-card work">
        <a-tabs v-model:activeKey="tab" size="small">
          <a-tab-pane v-for="item in tabs" :key="item.key" :tab="item.title" :disabled="locked" />
        </a-tabs>
        <div v-show="tab === 'lines'" v-if="view('lines')">
          <div v-if="!previewOnly" class="table-btn-block">
            <div class="table-operate-block">
              <a-button
                v-if="meta.linked && mayAppend"
                type="primary"
                :disabled="locked || !draft.partnerId || !draft.currencyId"
                data-design-button="选择来源"
                data-design-trigger="saved"
                @click="picker?.open()"
                ><PlusOutlined />选择来源</a-button
              >
              <a-button
                v-if="mayAppend && !meta.linked"
                type="primary"
                :disabled="busy"
                data-design-button="添加明细"
                data-design-trigger="saved"
                @click="append(false)"
                ><PlusOutlined />添加明细</a-button
              >
              <a-button
                v-if="mayAppend && !meta.linked"
                :disabled="busy || !selected.length"
                data-design-button="复制明细"
                data-design-trigger="saved"
                @click="append(true)"
                >复制明细</a-button
              >
              <FreightEstimate
                v-if="canEstimate"
                :supplier-id="draft.partnerId"
                :currency-id="draft.currencyId"
                :currency-name="pickedCurrency || (original?.currencyId === draft.currencyId ? original?.currencyName : undefined)"
                :disabled="locked"
                @apply="applyFreight"
              />
              <PayableReview
                v-if="reviewLines && original"
                :kind="kind"
                :targets="[original]"
                :lines="selected"
                :blocked="locked || dirty || !!reviewIssue"
                :refresh-after-save="refreshPrice"
                @reload-list="finishReview"
              />
              <a-button
                v-if="canBring"
                :disabled="locked || !draft.partnerId || !selected.length"
                :title="!draft.partnerId ? '请先选择往来对象' : selected.length ? '核对勾选行的科目后带入' : '请先勾选要带入科目的明细'"
                data-design-button="带入往来科目"
                data-design-trigger="saved"
                @click="bringSubject"
                >带入往来科目</a-button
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
              <RowSettings group="lines" :disabled="busy || dirty" />
            </div>
            <div class="table-setting-block">
              <span>已选 {{ selected.length }} 行</span>
            </div>
          </div>
          <p v-if="editable" class="hint">{{ lineHint }}</p>
          <p v-else-if="blockedSource && status === 'DRAFT'" class="hint">部分来源不可见或已失效，请核对来源单据和权限后再修改。</p>
          <RecordTable
            @column-visibility="rowAnchors.changed"
            :table-id="TABLE_ID_CONST.FINANCE_LINES[kind]"
            :row-key="rowKey"
            :columns="columns"
            ref="detailTable"
            :data-source="lines"
            :local-page="localPage"
            @local-rows="syncRows"
            @query-change="queryChanged"
            :pagination="false"
            :row-selection="write('lines') || reviewLines ? { selectedRowKeys: checked, preserveSelectedRowKeys: true, onChange: select } : undefined"
            :scroll="{ x: 'max-content', y: collapsed ? 'max(260px,calc(100dvh - 350px))' : 'max(240px,calc(100dvh - 500px))' }"
            size="small"
            bordered
            data-change-field="lines"
          >
            <template #bodyCell="{ record, column }">
              <span v-if="column.dataIndex === 'idx'">{{ rowNumber(record) }}</span>
              <RowCell v-else-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="lines" :editable="write('lines') && !busy" />
              <template v-else-if="view(column.dataIndex)">
                <span v-if="column.dataIndex === 'sourceType'">{{ originNames[record.sourceType] || '—' }}</span>
                <span v-else-if="column.dataIndex === 'sourceId'">{{ canShowOrigin(record) ? record.sourceLabel || '—' : '—' }}</span>
                <span v-else-if="column.dataIndex === 'sourceAmount' || column.dataIndex === 'sourceRemaining'" class="readonly">{{
                  canShowOrigin(record) ? displayDecimal(record[column.dataIndex]) : '—'
                }}</span>
                <span v-else-if="column.dataIndex === 'originalAmount'">{{ displayDecimal(record.originalAmount) }}</span>
                <span v-else-if="column.dataIndex === 'confirmTime'">{{ auditTime(record.confirmTime) }}</span>
                <span v-else-if="column.dataIndex === 'amount' && meta.statement" class="readonly">{{ displayDecimal(record.amount) }}</span>
                <template v-else-if="!write(column.dataIndex)">
                  <span class="readonly">{{
                    column.dataIndex === 'amount' ? displayDecimal(record.amount) : record[labelKey(column.dataIndex)] || '—'
                  }}</span>
                  <span v-if="editable" class="blocked">{{
                    column.dataIndex === 'subjectId' && !view('amount') ? '更换科目需要金额查看权限' : '无修改权限'
                  }}</span>
                </template>
                <CommonSelect
                  v-else-if="column.dataIndex === 'subjectId'"
                  v-model:value="record.subjectId"
                  type="finance"
                  :dropdown-match-select-width="false"
                  :dropdown-style="{ maxWidth: 'min(640px, 90vw)' }"
                  :disabled="busy"
                  remote-search
                  @option-change="rememberSubject"
                  aria-label="凭证科目"
                  placeholder="搜索凭证科目"
                  :params="subjectParams"
                  :historical-labels="{ ...labels(prior.get(record.id)?.subjectId, prior.get(record.id)?.subjectName), ...subjectLabels }"
                />
                <DecimalNumber
                  v-else-if="column.dataIndex === 'amount'"
                  v-model:value="record.amount"
                  :controls="false"
                  :disabled="busy"
                  aria-label="金额"
                  :placeholder="meta.signed ? '负数调减' : '正数'"
                />
                <a-textarea
                  v-else-if="column.dataIndex === 'reason'"
                  v-model:value="record.reason"
                  :maxlength="500"
                  :disabled="busy"
                  aria-label="原因"
                  :auto-size="{ minRows: 1, maxRows: 4 }"
                />
              </template>
            </template>
            <template #emptyText>{{ lines.length ? '没有符合筛选条件的明细' : mayAppend ? (meta.linked ? '点击「选择来源」带入明细' : '点击「添加明细」录入单据') : '暂无明细' }}</template>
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
        <a-form v-if="tab === 'evidence'" :model="draft" layout="vertical" class="expense-evidence">
          <template v-if="links.length">
            <div class="hint">
              {{ draft.partnerType === 'SUPPLIER' ? '面料、辅料采购单任选一张。' : '同时关联加工和入库单时，两张单须来自同一次外协加工。' }}
            </div>
            <div class="header-grid">
              <a-form-item
                v-for="key in links"
                :key="key"
                :name="key"
                :label="titles[key]"
                :required="write(key) && required(key)"
                :data-design-field="key"
              >
                <a-input v-if="!write(key)" disabled :value="shownValue(key)" :aria-label="titles[key]" />
                <a-input v-else-if="!draft.partnerId" disabled placeholder="请先选择往来对象" />
                <CommonSelect
                  v-else
                  :key="key + ':' + selectionEpoch"
                  :value="draft[key]"
                  type="finance"
                  :dropdown-match-select-width="false"
                  :dropdown-style="{ maxWidth: 'min(640px, 90vw)' }"
                  remote-search
                  :disabled="locked"
                  :params="linkParams[key]"
                  :placeholder="'搜索' + titles[key] + '号'"
                  :aria-label="titles[key]"
                  :historical-labels="linkLabels(key)"
                  @update:value="changeLink(key, $event)"
                />
                <ReferenceValues v-if="previews[key]" v-bind="previews[key]" enabled inline />
                <span v-if="editable && !write(key)" class="blocked">无修改权限</span>
              </a-form-item>
            </div>
          </template>
          <div v-if="images.length" class="header-grid">
            <a-form-item
              v-for="key in images"
              :key="key"
              :label="titles[key]"
              :name="key"
              :required="write(key) && required(key)"
              :data-design-field="key"
            >
              <div class="expense-photo">
                <template v-if="expensePhoto(draft, key)">
                  <FilePreview :key="draft[key]" :file-list="files(key)" :content-reader="readers[key]" />
                  <a-button type="link" :loading="downloading === key" :disabled="locked || !!downloading" @click="downloadImage(key)">下载</a-button>
                </template>
                <span v-else-if="draft[key]" class="hint">历史图片暂不可预览，保留原关联</span>
                <span v-else class="hint">暂无图片</span>
                <a-space v-if="write(key) && (!draft[key] || expensePhoto(draft, key))" wrap>
                  <FileUpload
                    v-if="user.hasPermission('support:file:upload')"
                    single-slot
                    list-type="text"
                    :upload-handler="uploaders[key]"
                    accept=".png,.jpg,.jpeg,.webp"
                    :max-size="10"
                    :max-upload-size="1"
                    :disabled="locked"
                    :button-text="draft[key] ? '替换图片' : '上传图片'"
                  />
                  <a-button v-if="draft[key]" danger :disabled="locked" @click="removeImage(key)">移除图片</a-button>
                </a-space>
                <span v-if="editable && !write(key)" class="blocked">无修改权限</span>
                <span v-else-if="write(key) && !user.hasPermission('support:file:upload')" class="blocked">无文件上传权限</span>
              </div>
            </a-form-item>
          </div>
          <span v-if="images.length && editable" class="hint">每项可上传一张小于 10 MB 的 JPG、PNG 或 WebP 图片，保存草稿后生效。</span>
        </a-form>
        <MatchPanel
          v-if="!previewOnly && tab === 'matches' && original && canMatch(original)"
          :key="original.id"
          :kind="kind"
          :document="original"
          :refresh-document="reloadMatch"
          :disabled="busy"
          @locked="busy = $event"
          @stale="matchStale = true"
          @failed="writeFailed"
        />
        <a-form v-if="tab === 'remark' && shown('remark')" :model="draft" layout="vertical">
          <a-form-item label="备注" name="remark" data-design-field="remark" :required="write('remark') && required('remark')">
            <a-textarea v-model:value="draft.remark" :rows="4" :maxlength="500" :disabled="busy || !write('remark')" aria-label="备注" />
            <span v-if="editable && !write('remark')" class="blocked">无修改权限</span>
          </a-form-item>
        </a-form>
      </section>
      <OriginPicker
        v-if="visible && meta.linked && mayAppend && draft.partnerType && draft.partnerId && draft.currencyId"
        ref="picker"
        :key="kind"
        :kind="kind"
        :partner-type="draft.partnerType"
        :partner-id="draft.partnerId"
        :currency-id="draft.currencyId"
        :partner-name="
          pickedPartner ||
          (original?.partnerType === draft.partnerType && original?.partnerId === draft.partnerId ? original?.partnerName : undefined)
        "
        :currency-name="pickedCurrency || (original?.currencyId === draft.currencyId ? original?.currencyName : undefined)"
        :creating="!original"
        :types="originTypes"
        :excluded="excluded"
        @picked="addOrigins"
      />
      <ArchiveSummary :fields="audit" />
    </div>
    <template #footer="{ close }">
      <div class="finance-actions">
        <a-space wrap>
          <a-button :disabled="locked" @click="close">{{ dirty ? '取消' : '关闭' }}</a-button>
          <a-button
            v-if="editable"
            type="primary"
            data-design-button="保存"
            :loading="busy"
            :disabled="!!uploading || (!!original && !dirty)"
            @click="save()"
            >保存草稿</a-button
          >
          <a-button v-if="canSplit" :disabled="locked || lines.length < 2" @click="split">
            {{ kind === 'prepayment' ? '工厂批量预付' : '批量组单' }}
          </a-button>
          <a-button
            v-for="op in available"
            :key="op"
            :danger="op === 'void' || op === 'reverse' || op === 'unsettle'"
            :data-design-button="actions[op]"
            :data-design-key="actions[op]"
            :disabled="locked || dirty"
            :title="dirty ? '请先保存草稿' : undefined"
            @click="transition(op)"
            >{{ actions[op] }}</a-button
          >
        </a-space>
        <a-space v-if="!readbackIssue" wrap class="summary">
          <span>仅记内部往来，不发起收付款</span>
          <span v-if="balance != null" title="同对象、同币种、同往来方向的可见已过账余额"
            >往来余额 <strong>{{ displayDecimal(balance) }}</strong></span
          >
          <span v-if="view('totalAmount')"
            >原币合计 <strong>{{ displayDecimal(totals.totalAmount) }}</strong></span
          >
          <span v-if="view('baseAmount')"
            >本币合计 <strong>{{ displayDecimal(totals.baseAmount) }}</strong></span
          >
        </a-space>
      </div>
    </template>
  </RecordPanel>
  <SubjectPreview
    v-if="subjectPlan && canBring"
    :name="subjectPlan.name"
    :subject-id="subjectPlan.subjectId"
    :can-view-subject="view('subjectId') && view('lines')"
    :rows="subjectPreviewRows"
    :show-amount="shown('amount')"
    :show-origin="meta.linked && shown('sourceId')"
    @cancel="subjectPlan = undefined"
    @confirm="applySubject"
  />
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { ref, shallowRef, computed, nextTick, watch, onBeforeUnmount } from 'vue';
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
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { errorReporter } from '/@/lib/error-reporter';
  import OriginPicker from '/@/components/business/finance/origin-picker.vue';
  import { documentReference } from '/@/components/business/finance/document-references';
  import { useFinanceOrigins } from '/@/components/business/finance/reference-fields';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import SubjectPreview, { type SubjectPreviewRow } from '/@/components/business/finance/components/subject-preview.vue';
  import MatchPanel from '/@/components/business/finance/match-panel.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import { useInlineFields } from '/@/components/business/design/inline';

  import { mainViolation } from '/@/components/business/design/value-rule';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import FreightEstimate from '/@/components/business/finance/freight-estimate.vue';
  import PayableReview from '/@/components/business/finance/payable-review.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import { compareNumber, displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';

  import CommonSelect from '/@/components/system/common-select/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import {
    financeApi,
    expenseLinks,
    expenseImages,
    type ExpenseLink,
    type ExpenseImage,
    type Kind,
    type Action,
    type FinanceDocument,
    type Line,
    type Origin,
  } from '/@/api/business/finance/finance-api';
  import {
    states,
    colors,
    partnerNames,
    useFinanceAccess,
    lineKeys,
    auditKeys,
    auditTime,
    originNames,
    originIssue,
    settlementLabel,
    actions,
    operations,
    amounts,
    matchIssue,
    numberIssue,
    valuesChanged,
    labelKey,
    numeric,
    expenseKeys,
    expensePhoto,
    evidenceIssue,
    linkType,
  } from '/@/api/business/finance/finance-model';

  const props = defineProps<{ kind: Kind; navigation?: RecordNavigation; previewOnly?: boolean }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const kind = props.kind;
  const user = useUserStore();
  const api = financeApi(kind);
  const {
    can,
    meta,
    view,
    write: canWrite,
    allowed,
    sourcesVisible,
    missing,
    partners,
    canMatch,
    canBringSubject,
    canPick,
    originReadable,
  } = useFinanceAccess(kind);
  const titles = meta.fieldTitles;
  const picker = ref<InstanceType<typeof OriginPicker>>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const extra = useInlineFields(meta.resource);
  const rows = useRowColumns(extra.design);
  const busy = ref(false),
    visible = ref(false),
    collapsed = ref(false),
    tab = ref('lines');
  const draft = ref<FinanceDocument>({}),
    original = ref<FinanceDocument>();
  const uploading = ref<ExpenseImage>();
  const readbackIssue = ref('');
  const reviewIssue = ref('');
  const matchStale = ref(false);
  const subjectPlan = shallowRef<{
    name: string;
    subjectId: Id;
    rows: SubjectPreviewRow[];
    valid: () => boolean;
    apply: (replace: boolean) => void;
  }>();
  const locked = computed(() => busy.value || !!uploading.value || !!subjectPlan.value);
  const selectionEpoch = ref(0);
  const lines = computed(() => draft.value.lines ?? []);
  // 同一草稿中，已按报价试算的行与所选供应商、币种绑定。删除带入行后恢复选择。
  const estimatedLines = ref(new Set<Line>());
  const contextLocked = computed(() =>
    meta.linked ? lines.value.length > 0 || !view('lines') : kind === 'payableexpense' && lines.value.some((row) => estimatedLines.value.has(row))
  );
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
    if (!locked.value && (write('lines') || reviewLines.value)) checked.value = keys;
  }
  const reviewLines = computed(() => kind === 'payablestatement' && !props.previewOnly && original.value?.status === 'DRAFT' &&
    !original.value.submitTime && view('confirmTime') && ['confirmLines', 'resetLines', 'price'].some(can));
  function finishReview() {
    reset();
    emit('reloadList');
  }
  const selected = computed(() => {
    const keys = new Set(checked.value);
    if (!keys.size) return [];
    const scope = new Set(matched.value);
    return lines.value.filter((row) => keys.has(rowKey(row)) && scope.has(row));
  });
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const dirty = computed(() => visible.value && !readbackIssue.value && (extra.dirty.value || initial.value !== draftValue(draft.value)));
  const title = computed(
    () => meta.title + (original.value ? (view('number') && original.value.number ? ' · ' + original.value.number : '') : readbackIssue.value ? '' : ' · 新建')
  );
  const status = computed(() => (view('status') ? original.value?.status : undefined));
  const available = computed(() => (props.previewOnly || matchStale.value || readbackIssue.value || reviewIssue.value ? [] : operations.filter((op) => allowed(original.value, op))));
  const blockedSource = computed(() => meta.linked && !!original.value?.lines?.some((line) => !line.sourceId || !canShowOrigin(line)));
  const editable = computed(
    () =>
      !props.previewOnly &&
      !readbackIssue.value &&
      !reviewIssue.value &&
      !matchStale.value &&
      can('query') &&
      !original.value?.submitTime &&
      !original.value?.lines?.some((row) => row.confirmTime || row.originalAmount) &&
      (!meta.linked || (can('source') && !blockedSource.value)) &&
      (original.value ? status.value === 'DRAFT' && can('update') && sourcesVisible(original.value.partnerType) : can('add'))
  );
  const write = (key: string) =>
    editable.value && canWrite(key, !original.value, draft.value.partnerType) && (key !== 'partnerId' || view('partnerType'));
  const required = (key: string) =>
    meta.required.includes(key) || (!expenseLinks.some((f) => key === f) && !!extra.design.schema.value?.appearance.requiredFields?.includes(key));
  const shown = (key: string) => view(key, draft.value.partnerType) && (required(key) || extra.design.shown(key));
  const mainFields = computed(() => meta.headers.filter((key) => key !== 'remark' && !expenseKeys.includes(key) && shown(key)));
  const links = computed(() => expenseLinks.filter((key) => linkType(key) === draft.value.partnerType && shown(key)));
  const previews = computed(() => {
    const result: Record<string, { source: string; label: string; id: Id }> = {};
    if (!visible.value || readbackIssue.value || !can('query')) return result;
    const headers = collapsed.value ? [] : mainFields.value;
    const evidence = tab.value === 'evidence' ? links.value : [];
    for (const key of [...headers, ...evidence]) {
      if (key === 'partnerId' && !shown('partnerType')) continue;
      const info = documentReference(draft.value, key);
      if (info) result[key] = info;
    }
    return result;
  });
  const images = computed(() => expenseImages.filter(shown));
  const linkParams = computed(() =>
    Object.fromEntries(
      links.value.map((key) => [
        key,
        {
          financeKind: kind,
          financeField: key,
          partnerType: draft.value.partnerType,
          financePartnerId: draft.value.partnerId,
          financeProcessId: key === 'processInId' ? draft.value.processId : undefined,
        },
      ])
    )
  );
  const tabs = computed(() => [
    ...(view('lines') ? [{ key: 'lines', title: '单据明细（' + lines.value.length + '）' }] : []),
    ...(links.value.length || images.value.length ? [{ key: 'evidence', title: '来源与凭证' }] : []),
    ...(!props.previewOnly && canMatch(original.value) ? [{ key: 'matches', title: meta.matchTitle }] : []),
    ...(shown('remark') ? [{ key: 'remark', title: '备注' }] : []),
  ]);
  watch(tabs, (items) => {
    if (!items.some((i) => i.key === tab.value)) tab.value = items[0]?.key ?? '';
  });
  const audit = computed(() => {
    const row = original.value;
    if (!row) return [];
    return [...meta.reviewKeys, ...auditKeys].filter((key) => view(key)).map((key) => {
      if (key === 'invoiceNo' && row.invoiceParts?.length && view('invoiceAmount')) {
        const text = row.invoiceParts.map((part) => part.invoiceNo + '（' + displayDecimal(part.invoiceAmount) + '）').join('、');
        return { key, title: '分票明细', text };
      }
      const value = Reflect.get(row, key);
      const text = key.endsWith('Time') ? auditTime(value) : key === 'invoiceAmount' ? displayDecimal(value) : value || '—';
      return { key, title: titles[key], text };
    });
  });
  const summary = computed(() =>
    [
      view('date') && draft.value.date,
      view('partnerType') && partnerNames[draft.value.partnerType ?? ''],
      view('partnerId', draft.value.partnerType) &&
        original.value?.partnerType === draft.value.partnerType &&
        original.value?.partnerId === draft.value.partnerId &&
        original.value?.partnerName,
    ]
      .filter(Boolean)
      .join(' · ')
  );
  const totals = computed(() =>
    !editable.value || !view('amount') ? draft.value : amounts(lines.value, view('exchangeRate') ? draft.value.exchangeRate : undefined)
  );
  const balance = computed(() =>
    view('balance', draft.value.partnerType) &&
    original.value &&
    draft.value.partnerType === original.value.partnerType &&
    draft.value.partnerId === original.value.partnerId &&
    draft.value.currencyId === original.value.currencyId
      ? original.value.balance
      : undefined
  );
  const partnerParams = computed(() => ({ financeKind: kind, financeField: 'partnerId' as const, partnerType: draft.value.partnerType }));
  const currencyParams = { financeKind: kind, financeField: 'currencyId' as const };
  const accountParams = { financeKind: kind, financeField: 'accountId' as const };
  const subjectParams = { financeKind: kind, financeField: 'subjectId' as const };
  const labels = (id?: Id, label?: string) => (id && label ? { [id]: label } : {});
  const subjectLabels = ref<Record<Id, string>>({});
  function rememberSubject(id?: Id, label?: string) {
    if (id && label && write('subjectId')) subjectLabels.value[id] = label;
  }
  function subjectLabel(line: Line) {
    if (!line.subjectId) return;
    return subjectLabels.value[line.subjectId] ??
      (!line.id || prior.value.get(line.id)?.subjectId === line.subjectId ? line.subjectName : undefined);
  }
  const canBring = computed(() => write('subjectId') && shown('subjectId') && shown('partnerId') && canBringSubject(draft.value.partnerType));
  const subjectPreviewRows = computed(() => (subjectPlan.value?.rows ?? []).map((row) => {
    const { origin, sourceType, sourceId, sourceDocumentId, priorId, ...preview } = row;
    const visibleOrigin = meta.linked && view('lines') && shown('sourceId') && !!sourceType &&
      originReadable(sourceType, draft.value.partnerType);
    return {
      ...preview,
      ...(view('lines') && shown('subjectId') ? { priorId } : {}),
      ...(visibleOrigin ? { origin } : {}),
      ...(visibleOrigin && shown('sourceType') ? { sourceType, sourceId, sourceDocumentId } : {}),
    };
  }));
  watch(() => subjectPlan.value?.valid(), (valid) => {
    if (valid === false) subjectPlan.value = undefined;
  });
  function applySubject(replace: boolean) {
    const plan = subjectPlan.value;
    subjectPlan.value = undefined;
    if (!plan || !plan.valid() || locked.value) return;
    plan.apply(replace);
  }
  async function bringSubject() {
    const document = draft.value;
    const { partnerId, partnerType } = document;
    if (!visible.value || !partnerId || !partnerType || locked.value || confirm || !canBring.value || !selected.value.length) return;
    const token = epoch;
    // 读取期间或确认之前都不能把这次选择套到另一张单、另一批行或刚修改过的科目上。
    const picks = new Set(selected.value);
    const target = lines.value.flatMap((line, index) => picks.has(line) ? [{
      line,
      index,
      priorId: line.subjectId,
      amount: line.amount,
      sourceId: line.sourceId,
    }] : []);
    const valid = () => {
      if (token !== epoch || !visible.value || !isCurrentSession(session) || !canBring.value || !write('subjectId') ||
        !canBringSubject(partnerType) || document !== draft.value || document.partnerId !== partnerId || document.partnerType !== partnerType) return false;
      const current = selected.value;
      return current.length === target.length && target.every(({ line, index, priorId, amount, sourceId }, i) =>
        line === current[i] && line === lines.value[index] && line.subjectId === priorId && line.amount === amount && line.sourceId === sourceId);
    };
    busy.value = true;
    let subject;
    try {
      subject = (await api.partnerSubject(partnerId, partnerType)).data;
    } catch {
      if (valid()) message.warning('往来科目读取失败，明细未修改');
      return;
    } finally {
      if (token === epoch) busy.value = false;
    }
    if (!valid()) return;
    if (!subject?.subjectId || !subject.subjectName) return message.info('该往来对象暂无可用的凭证科目');
    const { subjectId, subjectName } = subject;
    if (target.every(({ priorId }) => priorId === subjectId)) return message.info('勾选的 ' + target.length + ' 行均已使用「' + subjectName + '」，无需带入');
    subjectPlan.value = {
      name: subjectName,
      subjectId,
      valid,
      rows: target.map(({ line, index, priorId, amount }) => ({
        key: rowKey(line),
        position: index + 1,
        origin: meta.linked && shown('sourceId') && canShowOrigin(line) ? line.sourceLabel : undefined,
        sourceType: line.sourceType,
        ...(meta.linked && shown('sourceId') && shown('sourceType') && canShowOrigin(line) ? {
          sourceId: line.sourceId, sourceDocumentId: line.sourceDocumentId,
        } : {}),
        amount: shown('amount') ? amount : undefined,
        prior: subjectLabel(line),
        priorId,
        change: !priorId ? 'blank' : priorId === subjectId ? 'same' : 'different',
      })),
      apply(replace) {
        const items = target.filter(({ priorId }) => !priorId || (replace && priorId !== subjectId));
        if (!items.length) return;
        subjectLabels.value[subjectId] = subjectName;
        for (const { line } of items) line.subjectId = subjectId;
        extra.design.queue('详情·带入往来科目');
        message.success('已带入「' + subjectName + '」至 ' + items.length + ' 行，保存草稿后生效');
      },
    };
  }
  const pickedPartner = ref<string>();
  const pickedCurrency = ref<string>();
  function rememberPartner(id?: Id, label?: string) {
    if (meta.linked && draft.value.partnerId === id) pickedPartner.value = label;
  }
  function rememberCurrency(id?: Id, label?: string) {
    if ((meta.linked || kind === 'payableexpense') && draft.value.currencyId === id) pickedCurrency.value = label;
  }
  function changeType(type: string) {
    if (
      locked.value ||
      contextLocked.value ||
      !write('partnerType') ||
      !write('partnerId') ||
      !meta.payable ||
      !partners().includes(type) ||
      draft.value.partnerType === type
    )
      return;
    changeContext(expenseLinks, () => {
      pickedPartner.value = undefined;
      draft.value.partnerType = type;
      draft.value.partnerId = undefined;
      draft.value.partnerName = undefined;
    });
  }
  function changePartner(value?: Id | Id[]) {
    if (locked.value || contextLocked.value || !write('partnerId') || Array.isArray(value) || value === draft.value.partnerId) return;
    changeContext(expenseLinks, () => {
      draft.value.partnerId = value;
      draft.value.partnerName = undefined;
    });
  }
  function linkLabels(key: ExpenseLink) {
    const old = original.value;
    return old?.partnerId === draft.value.partnerId && old?.partnerType === draft.value.partnerType && old
      ? labels(old[key], Reflect.get(old, labelKey(key)))
      : {};
  }
  function changeLink(key: ExpenseLink, value?: Id | Id[]) {
    if (locked.value || !write(key) || !draft.value.partnerId || Array.isArray(value) || value === draft.value[key]) return;
    const opposite: Partial<Record<ExpenseLink, ExpenseLink>> = {
      fabricPurchaseId: 'accessoryPurchaseId',
      accessoryPurchaseId: 'fabricPurchaseId',
      processId: 'processInId',
    };
    const affected = opposite[key];
    changeContext(affected && value ? [affected] : [], () => {
      draft.value[key] = value;
    });
  }
  // 上下文切换后原来源不再可选，先让用户决定是否一并移除，取消时恢复选框。
  function changeContext(keys: readonly ExpenseLink[], apply: () => void) {
    const associated = keys.filter((key) => draft.value[key]);
    if (!associated.length) {
      apply();
      return;
    }
    selectionEpoch.value++;
    if (associated.some((key) => !write(key) || !shown(key))) {
      message.warning('存在不可修改的关联单据，不能直接更换');
      return;
    }
    ask('此更改会移除已关联的' + associated.map((key) => titles[key]).join('、') + '，确认继续？', () => {
      if (!associated.every(write)) return;
      for (const key of associated) draft.value[key] = undefined;
      apply();
    });
  }
  const downloading = ref<ExpenseImage>();
  const readers = {
    imageFileId1: (file: UploadPreviewFile) => readImage('imageFileId1', file),
    imageFileId2: (file: UploadPreviewFile) => readImage('imageFileId2', file),
  };
  const uploaders = {
    imageFileId1: (file: File) => uploadImage('imageFileId1', file),
    imageFileId2: (file: File) => uploadImage('imageFileId2', file),
  };
  function canReadImage(key: ExpenseImage, file: UploadPreviewFile) {
    return visible.value && isCurrentSession(session) && images.value.includes(key) && !!file.id && draft.value[key] === file.id;
  }
  async function readImage(key: ExpenseImage, file: UploadPreviewFile) {
    if (!file.id || !canReadImage(key, file)) throw new Error('凭证已变更，请重新打开单据');
    return api.readEvidence(key, file.id, original.value?.id);
  }
  async function downloadImage(key: ExpenseImage) {
    const file = expensePhoto(draft.value, key);
    if (!file?.id || !canReadImage(key, file) || downloading.value || locked.value) return;
    downloading.value = key;
    const token = epoch;
    try {
      await api.downloadEvidence(key, file.id, original.value?.id);
    } catch {
      if (token === epoch && isCurrentSession(session)) errorReporter.captureError(new Error('异常凭据下载失败'));
    } finally {
      if (token === epoch) downloading.value = undefined;
    }
  }
  async function uploadImage(key: ExpenseImage, file: File) {
    if (
      !visible.value ||
      locked.value ||
      !isCurrentSession(session) ||
      !images.value.includes(key) ||
      !write(key) ||
      !user.hasPermission('support:file:upload')
    )
      return;
    const issue = evidenceIssue(file);
    if (issue) {
      message.warning(issue);
      return;
    }
    const token = epoch;
    uploading.value = key;
    try {
      const { data } = await api.uploadEvidence(key, file, original.value?.id);
      if (!data?.id) throw new Error('异常凭据上传结果缺少标识');
      if (token === epoch) setImage(key, { id: data.id, fileName: data.fileName, fileType: data.fileType });
    } finally {
      if (token === epoch) uploading.value = undefined;
    }
  }
  function files(key: ExpenseImage) {
    const file = expensePhoto(draft.value, key);
    return file ? [file] : [];
  }
  function setImage(key: ExpenseImage, file?: UploadPreviewFile) {
    if (!visible.value || busy.value || !isCurrentSession(session) || !write(key) || !images.value.includes(key)) return;
    if (file && (!file.id || !user.hasPermission('support:file:upload'))) return;
    draft.value[key] = file?.id;
    draft.value[key === 'imageFileId1' ? 'imageFile1' : 'imageFile2'] = file;
  }
  function removeImage(key: ExpenseImage) {
    if (!locked.value && write(key) && expensePhoto(draft.value, key)) ask('移除「' + titles[key] + '」？原文件会保留。', () => setImage(key), true);
  }
  function shownValue(key: string) {
    if (key === 'partnerType') return partnerNames[draft.value.partnerType ?? ''] ?? '—';
    const value = Reflect.get(draft.value, labelKey(key));
    return numeric.has(key) ? displayDecimal(value) : value || '—';
  }
  function canShowOrigin(row: Line) {
    return !!row.sourceType && originReadable(row.sourceType, draft.value.partnerType);
  }
  const originTypes = computed(() => meta.originTypes.filter((type) => canPick(type, draft.value.partnerType ?? '', !original.value)));
  const excluded = computed(() => lines.value.map((row) => row.sourceType + ':' + row.sourceId));
  const mayAppend = computed(
    () => write('lines') && meta.editableLine.filter(required).every(write) && (!meta.linked || originTypes.value.length > 0)
  );
  const lineHint = computed(() => {
    if (!mayAppend.value) return meta.linked ? '暂无可选来源，请检查往来类型、来源及明细字段权限。' : '缺少新增明细所需的字段权限';
    if (meta.linked && (!draft.value.partnerId || !draft.value.currencyId)) return '请先选择往来对象和币种，再选择来源单据。';
    if (kind === 'receivablestatement') return '销售出库和客户退货只按本位币对账。' + meta.hint;
    if (kind === 'payablestatement') return '外协结算和未标币种的应付结算只按本位币对账。' + meta.hint;
    if (meta.prepayment) return draft.value.partnerType === 'FACTORY' ? '外协加工和物料加工仅用本位币。' + meta.hint : meta.hint;
    if (kind === 'payout') return '正向异常费用可直接支付未转单余额。' + meta.hint;
    return meta.hint;
  });
  const widths: Record<string, number> = {
    sourceType: 132,
    sourceId: 218,
    sourceAmount: 130,
    sourceRemaining: 130,
    originalAmount: 140,
    confirmTime: 184,
    subjectId: 218,
    amount: 168,
    reason: 228,
  };
  const showDetail = () => visible.value && !readbackIssue.value && tab.value === 'lines' && view('lines');
  const rowAnchors = useReferenceAnchors();
  const subjectFields = useReferenceFields<Line>({
    source: 'supplySubject', label: '凭证科目', slot: 'subject',
    enabled: () => showDetail() && shown('subjectId') && rowAnchors.visible('subjectId'),
    rows: () => lines.value, id: (row) => row.subjectId,
  });
  const originFields = useFinanceOrigins<Line>(
    () => lines.value,
    () => showDetail() && meta.linked && shown('sourceType') && shown('sourceId') && rowAnchors.visible('sourceId'),
    canShowOrigin
  );
  const columns = computed(() => [
    { dataIndex: 'idx', title: '行', width: 50, headerQuery: false },
    ...meta.detailKeys
      .filter(shown)
      .map((key) => ({
        dataIndex: key,
        title: titles[key] + (write(key) && required(key) ? ' *' : ''),
        width: widths[key],
        ...detailHeader(numeric.has(key), (row: Line) => {
          if (key === 'sourceType') return originNames[row.sourceType ?? ''];
          if (key === 'sourceId') return canShowOrigin(row) ? row.sourceLabel : undefined;
          if ((key === 'sourceAmount' || key === 'sourceRemaining') && !canShowOrigin(row)) return;
          if (key === 'subjectId') return subjectLabel(row);
          return Reflect.get(row, labelKey(key));
        }),
      })),
    ...subjectFields.columns.value,
    ...originFields.value,
    ...rows.columns('lines'),
  ]);
  provideRowSheet(
    () => draft.value,
    () => write('lines') && !busy.value,
    () => original.value
  );
  // 仅渲染当前页的控件，勾选、校验、提交始终以整单为准。
  const { detailTable, page, size, rowNumber, matched, hasPages, localPage, switchPage, queryChanged, syncRows, reveal } =
    useDetailPage(lines, checked, rowKey);
  function ask(title: string, action: () => unknown, danger = false) {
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
    if (result.subjectId) result.subjectName = row.subjectName;
    if (estimatedLines.value.has(row)) estimatedLines.value.add(result);
    rows.copy('lines', row, result);
    return result;
  }
  function addOrigins(items: Origin[]) {
    if (
      !visible.value ||
      !isCurrentSession(session) ||
      locked.value ||
      !mayAppend.value ||
      !draft.value.partnerId ||
      !draft.value.currencyId ||
      !items.length
    )
      return;
    if (lines.value.length + items.length > 500) return message.warning('每单最多 500 行明细，请分单录入');
    const seen = new Set(excluded.value);
    const additions: Line[] = [];
    for (const item of items) {
      const key = item.sourceType + ':' + item.sourceId;
      if (!originTypes.value.includes(item.sourceType) || seen.has(key)) return message.warning('来源不可用或已选，请重新选择');
      seen.add(key);
      const { sourceId, sourceType, sourceLabel, sourceVersion, sourceAmount, sourceRemaining, sourceDocumentId } = item;
      const amount = meta.statement ? sourceAmount : sourceRemaining;
      // 销售出库、销售退货与外协对账的 sourceId 是行键。父单键只用于关联显示，提交仍按 editableLine 白名单。
      const line: Line = {
        sourceId, sourceType, sourceLabel, sourceVersion, sourceAmount, sourceRemaining, amount,
        ...(sourceDocumentId ? { sourceDocumentId } : {}),
      };
      if (numberIssue(amount ?? '', 'amount', meta.signed) || originIssue(line, meta.statement)) {
        return message.warning('来源版本或金额不可用，请重新查询');
      }
      additions.push(line);
    }
    reveal(lines.value.length);
    (draft.value.lines ??= []).push(...additions);
    checked.value = [];
    extra.design.queue('详情·选择来源');
  }
  const canEstimate = computed(
    () =>
      kind === 'payableexpense' && draft.value.partnerType === 'SUPPLIER' && mayAppend.value &&
      ['partnerId', 'currencyId', 'amount', 'reason'].every(shown) && write('reason') && write('amount')
  );
  function applyFreight(amount: string) {
    if (!visible.value || !isCurrentSession(session) || locked.value || !canEstimate.value || !draft.value.partnerId || !draft.value.currencyId) return;
    const index = lines.value.findIndex((line) => !line.id && !line.reason && !line.amount);
    if (index === -1 && lines.value.length >= 500) return message.warning('每单最多 500 行明细，请分单录入');
    reveal(index < 0 ? lines.value.length : index);
    const values = { amount, reason: '运费' };
    if (index < 0) (draft.value.lines ??= []).push(values);
    else Object.assign(lines.value[index], values);
    estimatedLines.value.add(lines.value[index < 0 ? lines.value.length - 1 : index]);
    checked.value = [];
    extra.design.queue('详情·添加明细');
  }
  function append(copy: boolean) {
    if (meta.linked || !mayAppend.value || busy.value || (copy && !selected.value.length)) return;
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
    if (selected.value.some((row) => row.id) && !meta.editableLine.every(write)) return message.warning('移除已保存明细需要所有明细列的修改权限');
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
    confirm?.destroy();
    confirm = undefined;
    visible.value = false;
    readbackIssue.value = '';
    reviewIssue.value = '';
    matchStale.value = false;
    busy.value = false;
    original.value = undefined;
    linkedContract.value = false;
    subjectLabels.value = {};
    subjectPlan.value = undefined;
    pickedPartner.value = undefined;
    pickedCurrency.value = undefined;
    estimatedLines.value.clear();
    uploading.value = undefined;
    downloading.value = undefined;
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
  const linkedContract = ref(false);
  const canEditContract = computed(
    () => editable.value && view('contractNo') && user.canEditField(meta.resource + (original.value ? '' : 'Create'), 'contractNo')
  );
  async function showModal(id?: Id, copy = false, sale?: import('/@/api/business/finance/finance-api').AdvanceSource) {
    if (sale && (kind !== 'advance' || !can('generate') || !can('pool') || !view('contractNo') || sale.closed)) return;
    if (props.previewOnly && (!id || copy)) return;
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
      await extra.load(record?.id, record?.version, copy);
      if (!valid()) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '页面设置更新中，请稍后重新打开');
        return;
      }
      original.value = creating ? undefined : record;
      linkedContract.value = !!sale?.installmentCount;
      if (record && !creating) draft.value = JSON.parse(JSON.stringify(record));
      else {
        const partnerType = meta.linked ? partners().find((partner) => meta.originTypes.some((type) => canPick(type, partner, true))) : partners()[0];
        draft.value = { date: dayjs().format('YYYY-MM-DD'), partnerType: meta.payable ? partnerType : 'CUSTOMER', lines: [] };
        if (record) {
          if (kind === 'payableexpense') message.info('复制新增不带入原单来源和图片，请按需重新选择');
          if (record.partnerType && partners().includes(record.partnerType)) draft.value.partnerType = record.partnerType;
          for (const key of meta.headers) {
            if (
              ['date', 'partnerType', 'receiptNo'].includes(key) ||
              expenseKeys.includes(key) ||
              !write(key) ||
              (record.partnerType !== draft.value.partnerType && key === 'partnerId')
            )
              continue;
            if (Reflect.get(record, key) != null) Reflect.set(draft.value, key, Reflect.get(record, key));
          }
          if (meta.linked) message.info('仅复制单头，请重新选择来源单据');
          else draft.value.lines = (record.lines ?? []).map(copyLine);
        }
        if (!meta.linked && !lines.value.length) draft.value.lines = [{}];
        if (sale) {
          Object.assign(draft.value, {
            advanceSalesId: sale.id,
            advanceSalesName: sale.number,
            advanceSalesVersion: sale.version,
            advancePoolVersion: sale.poolVersion,
            advanceRemaining: sale.remainingAmount,
            contractNo: sale.contractNo ?? undefined,
            partnerId: sale.customerId,
            partnerName: sale.customerName,
            exchangeRate: '1',
            lines: [{ amount: sale.remainingAmount }],
          });
        }
      }
      tab.value = tabs.value[0]?.key ?? '';
      initial.value = draftValue(draft.value);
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
    else if (expenseKeys.includes(key)) tab.value = 'evidence';
    else collapsed.value = false;
    message.warning((index != null ? '第 ' + (index + 1) + ' 行 ' : '') + (titles[key] ?? key) + '，' + issue);
    return undefined;
  }
  function payload(separate = false) {
    const old = original.value;
    for (const key of meta.headers.filter(write)) {
      const text = Reflect.get(draft.value, key)?.trim();
      if (required(key) && (!old || meta.required.includes(key) || Reflect.get(old, key)) && !text) return warn(key, '请填写此项');
      if (key === 'exchangeRate') {
        const issue = numberIssue(text ?? '', 'exchangeRate', false);
        if (issue) return warn(key, issue);
      }
      if (key === 'receiptNo' && text?.length > 80) return warn(key, '最多 80 字');
      if (text?.length > 500) return warn(key, '最多 500 字');
    }
    const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, old, write);
    if (issue) return warn(issue.key, issue.message);
    const patch: Record<string, unknown> = valuesChanged(draft.value, old, meta.headers.filter(write));
    if (kind === 'receivablestatement' && lines.value.length > 1 && !can('group') && (!old || draftValue(lines.value) !== draftValue(old.lines)))
      return warn('lines', '多来源组单需要按来源组单权限');
    if (kind === 'advance' && draft.value.advanceSalesId) {
      if (!old) {
        if (!can('generate') || !can('pool') || !user.canEditField(meta.resource + 'Create', 'advanceSalesId') || !canEditContract.value)
          return warn('advanceSalesId', '请检查待预收来源及合同号权限');
        patch.advanceSalesId = draft.value.advanceSalesId;
        patch.advanceSalesVersion = draft.value.advanceSalesVersion;
        patch.advancePoolVersion = draft.value.advancePoolVersion;
      }
      if (canEditContract.value && (!old || old.contractNo !== draft.value.contractNo)) {
        if (!draft.value.contractNo?.trim()) return warn('contractNo', '请填写客户合同号');
        patch.contractNo = draft.value.contractNo.trim();
      }
    }
    if (old && patch.partnerType && write('partnerId')) patch.partnerId = draft.value.partnerId;
    // 换类型后旧来源在新类型下不可见，按原类型复核写权限后显式解除关联。
    if (old && kind === 'payableexpense' && patch.partnerType) {
      for (const key of expenseLinks) {
        if (!old[key] || draft.value[key]) continue;
        if (!canWrite(key, false, old.partnerType)) return warn('partnerType', '无权移除原关联');
        patch[key] = null;
      }
    }
    if (write('lines') && (!old || draftValue(lines.value) !== draftValue(old.lines))) {
      if (!lines.value.length || lines.value.length > 500) return warn('lines', '请填写 1 至 500 行明细', 0);
      if (separate && lines.value.length > 100) return warn('lines', '批量组单每次最多 100 条来源', 0);
      const seen = new Set<string>();
      const submitted: Record<string, unknown>[] = [];
      for (const [i, row] of lines.value.entries()) {
        const before = row.id ? prior.value.get(row.id) : undefined;
        for (const key of meta.editableLine) {
          if (!write(key)) {
            if (!before && required(key)) return warn(key, '缺少填写权限', i);
            continue;
          }
          const value = row[key]?.trim();
          if (required(key) && (!before || meta.required.includes(key) || before[key]) && !value) return warn(key, '请填写此项', i);
          if (key === 'amount') {
            const problem = numberIssue(value ?? '', 'amount', meta.signed);
            if (problem) return warn(key, problem, i);
          }
          if (value && value.length > 500) return warn(key, '最多 500 字', i);
        }
        const change: Record<string, unknown> = valuesChanged(row, before, meta.editableLine.filter(write));
        if (meta.linked) {
          const source = row.sourceType + ':' + row.sourceId;
          if (seen.has(source)) return warn('sourceId', '同一来源只能选择一次', i);
          seen.add(source);
          if (!before || 'amount' in change || 'sourceType' in change || 'sourceId' in change) {
            if (!canShowOrigin(row) || !view('sourceAmount') || !view('sourceRemaining')) return warn('sourceId', '请检查来源权限', i);
            const invalidOrigin = originIssue(row, meta.statement);
            if (invalidOrigin) return warn('amount', invalidOrigin, i);
          }
          if (!before || 'sourceId' in change || 'sourceType' in change) change.sourceVersion = row.sourceVersion;
        }
        // 分单逐张折算，不能用合并后的净额替代本张草稿的校验。
        if (separate && view('amount') && view('exchangeRate') &&
          /^-?0\.00$/.test(amounts([row], draft.value.exchangeRate).baseAmount ?? '')) {
          return warn('amount', '本行单独折算本币后金额为零，请检查汇率和金额', i);
        }
        submitted.push(change);
      }
      const invalid = rows.missing(draft.value, old, () => write('lines'));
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
    if (!separate && view('amount') && totals.value.totalAmount === '0.00') return warn('lines', '原币合计不能为零', 0);
    if (!old && draft.value.advanceSalesId && totals.value.totalAmount) {
      const limitIssue = matchIssue(totals.value.totalAmount, draft.value.advanceRemaining);
      if (limitIssue) return warn('lines', limitIssue, 0);
    }
    if (!separate && view('amount') && view('exchangeRate') && /^-?0\.00$/.test(totals.value.baseAmount ?? ''))
      return warn('exchangeRate', '折算本币后金额为零，请检查汇率和明细金额');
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
  function writeFailed(error: unknown, retain = false) {
    const e = error as { data?: { code?: number }; response?: { status?: number } };
    const code = e?.data?.code;
    if (code === 30004 || code === 30038 || (code == null && e?.response?.status !== 403)) {
      if (retain) {
        readbackIssue.value = code === 30038 ? '资料已变化，请关闭后重新打开核对。' : '请求结果未知，请关闭并刷新核对后再操作。';
        message.warning(readbackIssue.value);
      } else {
        if (code === 30004) message.warning('请求结果未知，请刷新核对后再操作');
        reset();
      }
      emit('reloadList');
    }
  }
  async function reloadDetail(id: Id, valid: () => boolean, strictVersion = false, verified?: FinanceDocument) {
    const old = original.value;
    if (!id || !can('query') || (old && old.id !== id)) throw new Error('无法确认已保存的单据');
    const data = verified ?? (await api.detail(id)).data;
    if (!valid()) return false;
    if (!can('query') || data?.id !== id || data.version == null ||
        (old?.version != null && (data.version < old.version || (strictVersion && data.version === old.version)))) {
      throw new Error('无法确认单据版本');
    }
    await extra.load(id, data.version, false);
    if (!valid()) return false;
    if (!can('query') || !extra.ready.value || extra.problem.value) throw new Error('无法加载最新扩展资料');
    checked.value = retainedKeys(data);
    subjectLabels.value = {};
    pickedPartner.value = undefined;
    pickedCurrency.value = undefined;
    estimatedLines.value.clear();
    original.value = data;
    draft.value = JSON.parse(JSON.stringify(data));
    initial.value = draftValue(draft.value);
    await nextTick();
    if (!valid()) return false;
    panel.value?.resetChanges?.();
    return true;
  }
  async function refreshPrice(id: Id) {
    if (!id || id !== original.value?.id || !reviewLines.value || dirty.value || busy.value) return false;
    const token = epoch;
    const valid = () => token === epoch && isCurrentSession(session) && original.value?.id === id;
    const restore = panel.value?.captureScroll?.();
    busy.value = true;
    try {
      if (!(await reloadDetail(id, valid, true))) return false;
      await restore?.();
      return valid();
    } catch {
      if (valid()) reviewIssue.value = '无法确认最新对账金额，请关闭后重新打开。';
      return false;
    } finally {
      if (token === epoch) busy.value = false;
      if (valid()) emit('reloadList', id);
    }
  }
  // 核销会同时推进两张单据的版本，重读单头后再允许冲销或下一次核销。
  async function reloadMatch() {
    const id = original.value?.id;
    if (!id || !canMatch(original.value)) return false;
    const token = epoch;
    const valid = () => token === epoch && isCurrentSession(session) && original.value?.id === id && canMatch(original.value);
    const restore = panel.value?.captureScroll?.();
    try {
      if (!(await reloadDetail(id, valid))) return false;
      matchStale.value = false;
      await restore?.();
      return valid();
    } catch {
      if (valid()) matchStale.value = true;
      return false;
    } finally {
      if (token === epoch && isCurrentSession(session)) emit('reloadList', id);
    }
  }
  const splitAction = kind === 'prepayment' ? 'factoryBatch' : 'group';
  const canSplit = computed(() => !original.value && editable.value && can(splitAction) &&
    (meta.statement || (kind === 'prepayment' && draft.value.partnerType === 'FACTORY')));
  function split() {
    if (!canSplit.value || locked.value) return;
    const token = epoch, snapshot = draftValue(tracked.value);
    ask('按来源分别建立 ' + lines.value.length + ' 张草稿？图片请在拆单后分别上传。', () => {
      if (!isCurrentSession(session) || token !== epoch || !canSplit.value || locked.value) return;
      if (snapshot !== draftValue(tracked.value)) return message.warning('本批来源或填写内容已变化，请重新确认');
      return save(true);
    });
  }
  // 已有行只按真实主键延续勾选。新行须在保存前后按授权字段唯一匹配，避免同金额、同科目时错选。
  function retainedKeys(record: FinanceDocument) {
    if (!checked.value.length || !record.lines?.length) return [];
    const saved = new Set(record.lines.map((line) => line.id));
    const keys = checked.value.filter((key) => saved.has(key));
    const fields = meta.editableLine.filter(write);
    const signature = (line: Line) => JSON.stringify(valuesChanged(line, undefined, fields));
    const index = (items: Line[]) => {
      const unique = new Map<string, Line | null>();
      for (const line of items) {
        const value = signature(line);
        if (value !== '{}') unique.set(value, unique.has(value) ? null : line);
      }
      return unique;
    };
    const pending = index(lines.value.filter((line) => !line.id));
    const added = index(record.lines.filter((line) => line.id && !prior.value.has(line.id)));
    const previous = new Set(checked.value);
    for (const [value, line] of pending) {
      const stored = added.get(value);
      if (line && stored?.id && previous.has(rowKey(line))) keys.push(stored.id);
    }
    return keys;
  }
  // 按真实来源行核对每份草稿，不能把返回的第一张当成整批的成功依据。
  async function readSplit(ids: Id[], current: () => boolean, snapshot: string) {
    const expected = new Map(lines.value.map(line => [line.sourceType + ':' + line.sourceId, { ...line }]));
    const verifiedLines = new Set<Id>();
    let first: FinanceDocument | undefined;
    if (expected.size !== ids.length || snapshot !== draftValue(tracked.value)) return;
    for (const id of ids) {
      if (!current() || !canSplit.value || !can('query')) return;
      const { data } = await api.detail(id);
      if (!current() || !canSplit.value || !can('query') || data?.id !== id || data.status !== 'DRAFT' ||
        data.version == null || !Number.isSafeInteger(data.version) || data.version < 0 ||
        data.partnerId !== draft.value.partnerId || data.partnerType !== draft.value.partnerType ||
        data.currencyId !== draft.value.currencyId || data.lines?.length !== 1) return;
      const row = data.lines[0], key = row.sourceType + ':' + row.sourceId;
      const pending = expected.get(key);
      if (!pending || !row.id || !/^[1-9]\d*$/.test(row.id) || verifiedLines.has(row.id) ||
        !canShowOrigin(row) || !row.amount || !row.subjectId || row.subjectId !== pending.subjectId ||
        (kind === 'receivablestatement' && row.sourceVersion !== pending.sourceVersion) ||
        compareNumber(row.amount, pending.amount) !== 0) return;
      verifiedLines.add(row.id);
      expected.delete(key);
      first ??= data;
    }
    return !expected.size && snapshot === draftValue(tracked.value) ? first : undefined;
  }
  async function save(separate = false) {
    if (!editable.value || locked.value || !visible.value || !isCurrentSession(session) || (original.value && !dirty.value)) return;
    const token = epoch;
    busy.value = true;
    try {
      if (!extra.validate()) {
        collapsed.value = false;
        return;
      }
      const body = payload(separate);
      if (!body || !editable.value || !isCurrentSession(session)) return;
      const old = original.value;
      const current = () => token === epoch && visible.value && isCurrentSession(session);
      const restore = panel.value?.captureScroll?.();
      let id: Id | undefined;
      const count = lines.value.length;
      const splitSnapshot = separate ? draftValue(tracked.value) : '';
      let splitIds: Id[] | undefined;
      try {
        if (separate) {
          if (!canSplit.value || lines.value.length < 2) return;
          // 拆单按来源键顺序落单，留在接口返回的首张真实草稿，避免再次整批提交。
          const ids = (await api.review(splitAction, body))?.data;
          if (Array.isArray(ids) && ids.length === count && new Set(ids).size === count &&
            ids.every(value => typeof value === 'string' && /^[1-9]\d*$/.test(value))) {
            splitIds = ids;
            id = ids[0];
          }
        } else id = (await api.save(body, extra.design.actionConfig()))?.data;
      } catch (error) {
        if (current()) writeFailed(error, true);
        return false;
      }
      if (!current()) return false;
      emit('reloadList', old?.id ?? id);
      try {
        if (!id) throw new Error('保存未返回单据主键');
        const verified = splitIds ? await readSplit(splitIds, current, splitSnapshot) : undefined;
        if (!current()) return false;
        if (separate && !verified) throw new Error('组单回执与全部来源不一致');
        if (!(await reloadDetail(id, current, false, verified))) return false;
        await restore?.();
        if (!current()) return false;
        message.success(separate ? '已保存 ' + count + ' 张草稿，当前为首张' : '已保存草稿');
        return true;
      } catch (error) {
        if (current()) {
          readbackIssue.value = separate
            ? '批量组单的回执或逐张核对未完成，请按原来源到列表核对，勿重复提交。'
            : '已保存草稿，但无法读取最新单据。请关闭后从列表重新打开。';
          checked.value = [];
          original.value = undefined;
          draft.value = {};
          subjectLabels.value = {};
          pickedPartner.value = undefined;
          pickedCurrency.value = undefined;
          estimatedLines.value.clear();
          errorReporter.captureError(separate ? new Error('批量组单未完成逐张核对') : error);
        }
        return false;
      }
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function transition(op: Action) {
    if (props.previewOnly || readbackIssue.value || reviewIssue.value || matchStale.value) return;
    const row = original.value;
    if (!row || !allowed(row, op) || dirty.value || locked.value) return;
    const token = epoch;
    const hint =
      op === 'settle'
        ? '结算后可用于核销。'
        : op === 'unsettle'
        ? '已被占用的对账单需先解除核销或草稿占用。'
        : op === 'post' && meta.prepayment
        ? '过账减少应付余额，之后可按需抵扣。仅登记内部往来，不向银行付款。'
        : op === 'post' && meta.payment
        ? '过账即核销所选单据，仅记录内部往来，不发起收付款。'
        : op === 'post' || op === 'reverse'
        ? '此操作将变更内部往来余额，不发起收付款。'
        : '';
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
      op === 'reverse' || op === 'void' || op === 'unsettle'
    );
  }
  watch([() => user.loginStamp, () => user.permissionsReady, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], reset);
  onBeforeUnmount(reset);
  defineExpose({ visible, busy: locked, showModal, requestClose });
</script>
<style scoped lang="less">
  :global(.record-panel.finance-panel .record-panel-body) {
    background: var(--di-canvas);
  }
  :global(.record-panel.finance-panel .record-panel-footer) {
    height: auto;
    min-height: 56px;
    max-height: max(112px, 36dvh);
    overflow: auto;
    padding-block: 9px;
  }
  .finance-sheet {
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
  .finance-sheet :deep(.ant-input-number) {
    width: 100%;
    min-width: 0;
  }
  .readonly {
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
  .expense-evidence {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    .hint {
      margin: 0;
    }
  }
  .expense-photo {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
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
  .finance-actions {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .table-btn-block,
  .finance-actions {
    justify-content: space-between;
  }
  .table-btn-block {
    margin-bottom: 15px;
  }
  .finance-actions {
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
  .finance-sheet :deep(.archive-summary) {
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
