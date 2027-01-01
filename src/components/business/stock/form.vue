<template>
  <RecordPanel
    ref="panel"
    class="stock-panel"
    :initial-dock-width="880"
    :open="visible"
    :title="title"
    :navigation="saveIssue ? undefined : navigation"
    :busy="busy || proofUploading"
    :dirty="dirty"
    :draft="tracked"
    :change-labels="names"
    :tracking-ready="extra.ready.value"
    :save-changes="editable ? save : undefined"
    save-label="保存草稿"
    @close="reset"
  >
    <a-alert v-if="saveIssue" type="warning" show-icon :message="saveIssue" />
    <div v-else class="stock-sheet">
      <RecordSection class="sheet-card" title="单据信息">
        <template #meta>
          <a-tag v-if="status" :color="status === 'POSTED' ? 'success' : status === 'APPROVED' ? 'processing' : undefined">{{
            states[status]
          }}</a-tag>
          <a-tag v-if="view('barcodeState') && original?.barcodeState">
            {{ original.barcodeState === 'true' ? '条码已启用' : '条码已停用' }}
          </a-tag>
          <template v-if="kind === 'sale' && original">
            <a-tag v-if="view('priceApproved') && original.priceApproved === 'true'" color="success">已审价</a-tag>
            <a-tag v-if="view('financeApproved') && original.financeApproved === 'true'" color="success">已财审</a-tag>
            <a-tag v-if="view('received') && original.received === 'true'" color="success">已收货</a-tag>
          </template>
          <span v-if="kind === 'sale' && status && original?.receiptLinked">入库联动出库，仅可补录售价、备注及扩展字段。人工处理后须先撤销本单才能冲销入库。</span>
          <span v-if="status && original?.manualEditLocked">
            {{ kind === 'count' ? '关联复检或理化的盘点单不能改写和删除，请先处理来源单据。' :
              kind === 'otherout' ? '通知转出的其他出库单不能改写或删除。已过账时请先冲销，再作废。' :
              kind === 'adjust' ? '合并草稿不能改写。已过账的合并单须先冲销，再作废。' :
              kind === 'transfer' ? '关联调拨单不能改写或反审核。冲销前请核对后续步骤。' : '此单据须从原业务办理。' }}
          </span>
          <a-tag v-if="(kind === 'selfin') && view('financeApproved') && original?.financeApproved === 'true'" color="success">已财审</a-tag>
          <span v-if="collapsed" class="summary">{{ summary }}</span>
          <a-button type="link" class="collapse" :aria-expanded="!collapsed" @click="collapsed = !collapsed"
            >{{ collapsed ? '展开单头' : '收起单头' }} <DownOutlined v-if="collapsed" /><UpOutlined v-else />
          </a-button>
        </template>
        <div :hidden="collapsed">
          <a-form :model="draft" class="header-grid" layout="vertical">
            <a-form-item
              v-for="key in mainFields"
              :key="key"
              :label="names[key]"
              :name="key"
              :class="{ 'sale-images': kind === 'sale' && key === 'receiptImage' }"
              :data-design-field="key"
              :required="editable && required(key)"
            >
              <FileUpload
                v-if="key === 'receiptImage'"
                :key="(original?.id || 'new') + '-' + (original?.version ?? 0)"
                :default-file-list="proofFiles"
                :business-id="kind === 'sale' ? original?.id : undefined"
                :disabled="busy || !write(key) || proofMismatch || (kind === 'sale' && proofUploading)"
                :show-upload-btn="write(key) && !proofMismatch && user.hasPermission('support:file:upload')"
                :max-upload-size="kind === 'sale' ? SALE_PROOF_LIMIT : 1"
                accept=".jpg,.jpeg,.png,.webp"
                :button-text="kind === 'sale' && proofUploading ? '上传中' : '上传凭图'"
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
                :allocation-mode="kind === 'allocate' ? (original ? 'edit' : 'create') : undefined"
                :show-reference="visible && !collapsed"
                v-on="{ change: setHeader.bind(null, key) }"
              />
              <template v-if="recommendations[key] && write(key)">
                <span v-if="recommendations[key].value === draft[key]" class="summary">已按规则带入，可手动更换</span>
                <a-button
                  v-else
                  class="suggestion"
                  type="link"
                  size="small"
                  :disabled="busy || headerLocked(key)"
                  @click="setHeader(key, recommendations[key].value, recommendations[key])"
                  >改用推荐仓 · {{ recommendations[key].label }}</a-button
                >
              </template>
              <template v-if="kind === 'sale' && key === 'receiptImage'">
                <span v-if="proofMismatch || proofIssue" class="blocked" role="alert">
                  {{ proofIssue || '凭图顺序与首图不符，请关闭并重新读取原单' }}
                </span>
                <span v-else-if="proofUnavailable" class="blocked" role="alert">原单包含无法预览的凭图，请重新读取或在草稿中移除后保存</span>
                <span v-else-if="write(key)" class="proof-note">按添加顺序保存，第一张为首图。最多 10 张，每张小于 10 MiB。</span>
              </template>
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
              <span v-if="editable && !write(key)" class="blocked">无修改权限</span>
            </a-form-item>
          </a-form>
        </template>

        <template v-else-if="view('lines') && tab === 'lines'">
          <div v-if="canScanStock()" class="scanner">
            <a-space wrap>
              <a-checkbox v-if="kind === 'transfer' && canReadFrame()" v-model:checked="scanFrame" :disabled="busy || !!scanner.trim()">按框码</a-checkbox>
              <a-checkbox v-model:checked="multiScan" :disabled="busy || !!scanner.trim()">批量扫码</a-checkbox>
              <a-textarea
                v-if="multiScan"
                v-model:value="scanner"
                aria-label="批量扫码"
                :auto-size="{ minRows: 2, maxRows: 4 }"
                :placeholder="byFrame ? '每行一个框码，最多 50 框' : '每行一个入库条码，最多 500 个'"
                :disabled="busy || !warehouse"
                allow-clear
              />
              <a-input
                v-else
                v-model:value="scanner"
                allow-clear
                :disabled="busy || !warehouse"
                :aria-label="byFrame ? '辅料框码' : '入库条码'"
                :placeholder="kind === 'otherout' ? '扫描辅料框码' : !warehouse ? '请先选择调出仓' : byFrame ? '扫描框码后回车' : '扫描入库条码后回车'"
                @paste="pasteStockCodes"
                @press-enter="appendScans"
              />
              <a-button
                :data-design-button="kind === 'transfer' ? '扫码调拨' : '整框取批'"
                data-design-trigger="saved"
                :disabled="busy || !scanner.trim() || !warehouse"
                @click="appendScans"
              >{{ kind === 'transfer' ? '扫码调拨' : '整框取批' }}</a-button>
            </a-space>
            <p v-if="multiScan || kind === 'otherout'" class="summary">
              {{ kind === 'transfer' ? '按可用量带入，可逐行改量。' : '按框内当前实存带入出库明细，保存后预占。' }}
              <template v-if="multiScan">可连续扫码或粘贴一列。任一行无效，整批不带入。</template>
            </p>
          </div>
          <a-space v-if="kind === 'transfer' && editable && checkedRows.length && bulkKeys.length" class="scanner" wrap>
            <a-input v-for="key in bulkKeys" :key="key" v-model:value="bulkTransfer[key]" :placeholder="names[key]" :aria-label="names[key]"
              :disabled="busy" style="width: 132px" allow-clear />
            <a-button data-design-button="批量换色规" data-design-trigger="saved" :disabled="busy" @click="applyTransfer">
              应用到已选 {{ checkedRows.length }} 行
            </a-button>
          </a-space>
          <a-checkbox v-if="kind === 'frame' && can('generate') && write('barcode') && mayAppend"
            v-model:checked="generateCodes" class="scanner" :disabled="busy">保存时为新增行的空白唯一码批量发码</a-checkbox>
          <a-space v-if="(kind === 'roll' || kind === 'frame') && mayAppend && write('barcode') && checkedRows.length === 1" class="scanner" wrap>
            <strong>{{ kind === 'frame' ? '连续录码' : '连续录卷' }}</strong>
            <span v-if="view('lotId')">{{ checkedRows[0].lotName }}</span>
            <a-input
              v-model:value="scanner"
              allow-clear
              :placeholder="kind === 'frame' ? '扫描唯一码后回车' : '扫码后回车，同批加卷'"
              :aria-label="kind === 'frame' ? '连续扫码登记辅料' : '连续扫码录卷'"
              :disabled="busy"
              @press-enter="scan"
              @paste="pasteToScanner"
            />
            <span class="summary">{{ kind === 'frame' ? '优先填当前空码，其余自动新增。数量请逐行核对。' : '优先填当前空卷号，其余自动新增。数量请逐卷核对。' }}</span>
          </a-space>
          <SalesQuotaGrid
            v-if="sales.length && canUseQuotas()"
            v-model:value="activeSalesId"
            :rows="unallocated"
            :disabled="busy || !!picking"
            :allow-pick="!!warehouse && showSalesPicker"
            @pick="pickSalesRow"
          />
          <p v-if="hint" class="hint">{{ hint }}</p>
          <RecordTable
            @column-visibility="rowAnchors.changed"
            :table-id="TABLE_ID_CONST.STOCK_LINES[kind]"
            :row-key="rowKey"
            :columns="columns"
            ref="detailTable"
            :data-source="lines"
            :local-page="localPage"
            @local-rows="syncRows"
            @query-change="queryChanged"
            :pagination="false"
            :row-selection="write('lines') ? { selectedRowKeys: checked, preserveSelectedRowKeys: true, onChange: select } : undefined"
            :scroll="{ x: 'max-content', y: collapsed ? 'max(260px,calc(100dvh - 350px))' : 'max(260px,calc(100dvh - 510px))' }"
            size="small"
            bordered
            data-change-field="lines"
          >
            <template #action>
              <a-button
                v-if="mayAppend && config.sourceKey"
                type="primary"
                data-design-button="来源带入"
                data-design-trigger="saved"
                :disabled="!canPick(config.sourceKey)"
                @click="openPicker(config.sourceKey)"
                ><ImportOutlined />{{ pickLabel }}</a-button
              >
              <a-button
                v-if="mayAppend && kind === 'sale' && write('sourceLineId')"
                data-design-button="选择配货单"
                data-design-trigger="saved"
                :disabled="!canPick('sourceLineId')"
                :title="!warehouse || !draft.customerId ? '请先选择仓库和客户' : undefined"
                @click="openPicker('sourceLineId')"
                ><ImportOutlined />选择配货单</a-button
              >
              <a-button
                v-if="mayAppend && !config.sourceKey"
                type="primary"
                data-design-button="添加明细"
                data-design-trigger="saved"
                :disabled="busy"
                @click="add"
                ><PlusOutlined />添加明细</a-button
              >
              <CountPicker
                v-if="kind === 'count' && mayAppend && write('lotId') && write('quantity')"
                :key="warehouse"
                :disabled="!canPick('lotId')"
                :warehouse="warehouse"
                :lines="lines"
                @append="appendCount"
              />
              <a-button
                v-if="config.stocktake && write('quantity') && view('bookQuantity')"
                :disabled="busy || !!picking || !bookRows.length"
                :title="bookHint"
                @click="fillBook"
              >带入账面数</a-button>
              <span v-if="config.stocktake && write('quantity') && view('bookQuantity') && checkedRows.length" class="summary" role="status">
                可带入 {{ bookRows.length }} 行
              </span>
              <MaterialQuantity
                v-if="measureSource"
                :key="rowKey(checkedRows[0])"
                :stock="measureSource"
                :disabled="busy"
                @apply="applyQuantity"
              />
              <a-button
                v-if="canEstimateCartons()"
                data-design-button="按箱试算"
                data-design-trigger="saved"
                :disabled="busy || !!picking || !!cartons || !cartonSelection()"
                title="勾选报工明细，按箱数和每箱件数试算入库件数"
                @click="openCartons"
                >按箱试算</a-button
              >
              <a-button
                v-if="mayAppend && !config.stocktake && !['adjust', 'safety'].includes(kind)"
                data-design-button="复制明细"
                data-design-trigger="saved"
                :disabled="busy || !canDuplicate"
                @click="duplicate"
              >
                {{ kind === 'roll' ? '同批加卷' : kind === 'selfin' ? '同报工拆行' : '复制明细' }}</a-button
              >
              <a-button
                v-if="write('lines') && !original?.receiptLinked"
                danger
                data-design-button="移除明细"
                data-design-trigger="saved"
                :disabled="busy || !checkedRows.length"
                @click="remove"
                >移除所选</a-button
              >
              <RowSettings group="lines" :disabled="busy || dirty" />
              <span v-if="!hasPages && checkedRows.length">已选 {{ checkedRows.length }} 行</span>
              <span v-if="config.stocktake && view('difference') && lines.length">盘盈 {{ gains }} 行 · 盘亏 {{ losses }} 行</span>
            </template>
            <template #bodyCell="{ record, column }">
              <span v-if="column.dataIndex === 'idx'">{{ rowNumber(record) }}</span>

              <template v-else-if="column.dataIndex === 'product'">
                <div class="item-label">{{ productName(record) }}</div>
                <div class="summary">{{ variants(record) }}</div>
              </template>
              <RowCell v-else-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="lines" :editable="write('lines') && !busy" />
              <span v-else-if="unused(record, column.dataIndex) || !canView(kind, column.dataIndex, record)">—</span>
              <span v-else-if="column.dataIndex === 'dispatchId'">{{ record.dispatchName || '—' }}</span>
              <span v-else-if="column.dataIndex === 'amount'">{{ displayDecimal(editable ? amount(record) : record.amount) }}</span>
              <span v-else-if="column.dataIndex === 'difference'" :class="varianceClass(record)">{{ displayDecimal(variance(record)) }}</span>
              <template v-else>
                <EntryField
                  :kind="kind"
                  :row="record"
                  :field="column.dataIndex"
                  :label="names[column.dataIndex]"
                  :customer="text(draft.customerId)"
                  :warehouse="column.dataIndex === 'targetBinId' ? text(draft.targetWarehouseId) : warehouse"
                  :readonly="busy || (column.dataIndex === 'materialBarcode'
                    ? !canSelectBarcode(record)
                    : !cellWrite(record, column.dataIndex) || lockedReference(record, column.dataIndex))"
                  @rolls="pasteRolls(record, $event)"
                  v-on="{ change: setLine.bind(null, record, column.dataIndex) }"
                />
                <div v-if="column.dataIndex === 'price' && orderPrice(record)" class="summary order-price">
                  来源销售单价 {{ displayDecimal(orderPrice(record)) }} 元
                  <a-button
                    v-if="cellWrite(record, 'price') && text(record.price) !== orderPrice(record)"
                    type="link"
                    size="small"
                    :disabled="busy"
                    @click="useOrderPrice(record)"
                    >采用销售单价</a-button
                  >
                </div>
                <a-button
                  v-if="column.dataIndex === 'price' && quoteVisible(record)"
                  class="choose-price"
                  type="link"
                  size="small"
                  :disabled="busy || !!quoteIssue(record)"
                  :title="quoteIssue(record) || '按客户与业务日期查询已审核的有效价格'"
                  @click="showQuote(record)"
                  >选用价格</a-button
                >
                <span v-if="column.dataIndex === 'quantity' && canShowLimit && sourceLimits.has(record.sourceLineId)" class="summary">
                  本单{{ kind === 'sale' ? '可出库' : '可退' }} {{ displayDecimal(sourceLimits.get(record.sourceLineId)) }}
                </span>
                <span v-if="lockedReference(record, column.dataIndex)" class="blocked">关联字段不可修改</span>
                <span v-else-if="editable && config.columns.includes(column.dataIndex) && !rowWrite(record, column.dataIndex)" class="blocked"
                  >无修改权限</span
                >
              </template>
            </template>
            <template #emptyText>{{ lines.length ? '没有符合筛选条件的明细' : emptyMessage }}</template>
          </RecordTable>
          <div v-if="hasPages" class="query-table-page">
            <a-space>
              <span>已选 {{ checkedRows.length }} 行</span>
              <a-button v-if="checkedRows.length" type="link" size="small" @click="select([])">清空勾选</a-button>
            </a-space>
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
        </template>
      </section>
      <ArchiveSummary :fields="audit" />
    </div>
    <template #footer="{ close: leave }">
      <div class="stock-actions">
        <a-space wrap>
          <a-button :disabled="busy || proofUploading" @click="leave">{{ editable && (!original || dirty) ? '取消' : '关闭' }}</a-button>
          <a-button v-if="saveIssue && retryRead && can('query')" :loading="busy" @click="retryRead">重试读取</a-button>
          <a-button v-if="editable" type="primary" data-design-button="保存" :loading="busy" :disabled="proofUploading || !!proofIssue || (!!original && !dirty)" @click="save"
            >保存草稿</a-button
          >
          <a-button
            v-if="!saveIssue && target && original && status === 'POSTED'"
            :disabled="busy || dirty || !!transferIssue([original])"
            :title="transferIssue([original])"
            @click="emit('transfer', original)"
            >{{ target.label }}</a-button
          >
          <a-button
            v-for="key in operations"
            :key="key"
            :danger="['delete', 'void', 'reverse', 'close'].includes(key)"
            :data-design-button="actions[key]"
            :data-design-key="actions[key]"
            :disabled="busy || dirty || !canReviewProofs(key)"
            @click="transition(key)"
            >{{ actions[key] }}</a-button
          >
        </a-space>
        <a-space v-if="!saveIssue" wrap class="summary">
          <span v-if="kind === 'safety'">审核后生效</span>
          <span v-if="kind === 'sale'">仅销售出库，不收款</span>
          <span v-if="kind === 'allocate'">{{ status === 'CLOSED' ? '未转余量已释放，恢复时重新预占' : '过账后可转销售出库' }}</span>
          <span v-if="kind === 'salereturn'">按原批次回仓，不退款</span>
          <span v-if="totals.quantity != null"
            >总数量 <strong>{{ displayDecimal(totals.quantity) }}</strong></span
          >
          <span v-if="totals.amount != null"
            >总金额 <strong>¥ {{ displayDecimal(totals.amount) }}</strong></span
          >
        </a-space>
      </div>
    </template>
  </RecordPanel>

  <ReceiptCartons
    v-if="visible && cartons && canEstimateCartons()"
    :sources="cartons.rows"
    :show-total="view('totalQuantity')"
    @close="cartons = undefined"
    @apply="applyCartons"
  />
  <SaleQuote
    v-if="quote && visible && quoteVisible(quote.row)"
    :item-id="quote.styleId"
    :sku-id="quote.skuId"
    :customer-id="quote.customerId"
    :customer-name="text(draft.customerName)"
    :effective-date="quote.date"
    :color-name="quote.color"
    :size-name="quote.size"
    :current="quote.price"
    @close="quote = undefined"
    @apply="applyQuote"
  />
  <LotPicker
    v-if="visible && picking && warehouse && canPick(picking)"
    :task="original ? undefined : task"
    :key="picking"
    :kind="kind"
    :warehouse="warehouse"
    :warehouse-name="text(draft.warehouseName)"
    :document-id="kind === 'selfin' || picking === 'sourceLineId' ? original?.id : undefined"
    :sku-id="selectedSales?.skuId"
    :quota="selectedSales?.remaining"
    :sales-po="selectedSales?.po"
    :source-line="picking === 'sourceLineId'"
    :party-id="partyKey ? text(draft[partyKey]) : undefined"
    :party-name="partyKey ? text(draft[labelKey(partyKey)]) : undefined"
    :lines="lines"
    :previous="original?.lines ?? []"
    @append="append"
    @close="picking = ''"
  />
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { ref, computed, watch, onBeforeUnmount } from 'vue';
  import { useSavedDetail } from './saved-detail';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import dayjs from 'dayjs';
  import { Modal, message } from 'ant-design-vue';
  import { DownOutlined, UpOutlined, ImportOutlined, PlusOutlined } from '@ant-design/icons-vue';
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
  import type { Module } from '/@/components/business/design/modules';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { impactUnavailable, reverseImpact } from './reverse-impact';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import { taskApi } from '/@/api/business/tasks/tasks-api';
  import { recommendWarehouse } from '/@/api/business/basic/warehouse-rule/warehouse-rule-api';
  import {
    stockApi,
    canReadFrame,
    frameApi,
    previewStockScans,
    captions,
    configs,
    canView,
    canViewRemainder,
    canUseSource,
    actions,
    allowed,
    canWrite,
    numeric,
    labelKey,
    states,
    changes,
    type Kind,
    type DocumentRow,
    type Line,
    type Option,
  } from '/@/api/business/stock/stock-api';
  import { useStockReferences } from './stock-references';
  import EntryField from '/@/components/business/stock/components/entry-field.vue';
  import MaterialQuantity from '/@/views/business/material/conversion/quantity.vue';
  import type { MeasureSource } from '/@/api/business/material/conversion/conversion-api';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import { SALE_PROOF_LIMIT, proofChanges, proofDisplay, proofSummary, sameProofs, selectedProofs, storedProofs } from './sale-proofs';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';

  import LotPicker from '/@/components/business/stock/components/lot-picker.vue';
  import CountPicker from '/@/components/business/stock/components/count-picker.vue';
  import SaleQuote from '/@/components/business/stock/components/sale-quote.vue';
  import ReceiptCartons from '/@/components/business/stock/components/receipt-cartons.vue';
  import { cartonPreview, cartonSources, type CartonInput, type CartonSource } from '/@/components/business/stock/components/receipt-cartons';
  import SalesQuotaGrid from '/@/components/business/stock/components/sales-quota-grid.vue';
  import { salesApi } from '/@/api/business/sales/order/order-api';
  import { skuAccess } from '/@/components/business/product/sku/access';
  import { selectedQuotas, outstanding, type Quota, type SalesTransfer } from '/@/components/business/stock/components/sales-quotas';
  import { canAllocateSales, canQuoteSale, transferIssue, transferTarget } from '/@/components/business/stock/document-permissions';
  import {
    amount,
    total,
    text,
    quantityTitle,
    stockVariants,
    numberIssue,
    overSourceLimit,
    reversedBounds,
    difference,
    fromLot,
    copyStockParents,
    rememberStockParent,
    stockSalesPrice,
    choices,
    parseRolls,
    type LotChoice,
  } from '/@/components/business/stock/components/detail-lines';
  const props = defineProps<{ kind: Kind; ids?: string[]; task?: { id: string; version: number; warehouseId: string; warehouseName: string } }>();
  const emit = defineEmits<{ saved: [id?: DocumentRow['id']]; transfer: [row: DocumentRow] }>();
  const kind = props.kind;
  const config = configs[kind];
  const target = computed(() => transferTarget(kind));
  const pickLabel = kind === 'selfin' ? '选择生产报工' : kind === 'factoryreject' ? '选择原厂批次' : kind === 'salereturn' ? '选择销售出库单' : '选择库存批次';
  const api = stockApi(kind);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const { saveIssue, blockSave, readSaved } = useSavedDetail(panel);
  const retryRead = ref<() => Promise<void>>();
  const user = useUserStore();
  const extra = useInlineFields(config.resource as Module);
  const rowFields = useRowColumns(extra.design);
  const names: Record<string, string> = { ...captions, extensions: '动态字段', lines: '明细' };

  names.quantity = quantityTitle(kind);
  if (kind === 'sale') names.receiptImage = '出库凭图';
  names.sourceLineId = kind === 'sale' ? '配货单行' : '销售出库单行';
  if (kind === 'sale') names.price = '出库单价（元）';
  if (kind === 'frame') names.barcode = '辅料唯一码';
  if (kind === 'otherin') names.barcode = '期初条码';
  if (kind === 'salereturn') {
    names.warehouseId = '原出库仓库';
    names.lotId = '原批次';
    names.price = '原单价（元）';
  }
  if (config.warehouseTransfer) {
    names.warehouseId = '调出仓库';
    names.binId = '调出货位';
  } else if (kind === 'selfin') {
    names.customerId = '出库客户';
    names.warehouseId = '入库仓库';
    names.binId = '入库货位';
  }
  const visible = ref(false),
    busy = ref(false),
    picking = ref(''),
    collapsed = ref(false);
  const draft = ref<DocumentRow>({}),
    original = ref<DocumentRow>();
  const recordIds = ref<string[]>([]);
  const initial = ref('');
  const tab = ref('');
  const checked = ref<string[]>([]);
  const scanner = ref('');
  const scanFrame = ref(false);
  const multiScan = ref(false);
  const byFrame = computed(() => kind === 'otherout' || scanFrame.value);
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
  const proofUploading = ref(false);
  const proofIssue = ref('');
  const proofMismatch = computed(() => kind === 'sale' && view('receiptImage') && !storedProofs(original.value));
  const proofFiles = computed<UploadPreviewFile[]>(() => {
    const current = original.value;
    if (kind === 'sale') return proofDisplay(current, view('receiptImage'), names.receiptImage);
    if (!current || !view('receiptImage') || typeof current.receiptImage !== 'string') return [];
    return [{
      id: current.receiptImage,
      fileName: names.receiptImage,
      fileType: 'image/png',
      fileUrl: typeof current.receiptPreview === 'string' ? current.receiptPreview : undefined,
    }];
  });
  const proofUnavailable = computed(() => kind === 'sale' && proofFiles.value.some((file) => !file.fileUrl));
  function setProof(files: UploadPreviewFile[]) {
    if (kind !== 'sale') return setHeader('receiptImage', files[0]?.id);
    if (!visible.value || busy.value || proofMismatch.value || !write('receiptImage') || !isCurrentSession(session)) return;
    const ids = selectedProofs(files);
    if (!ids) {
      proofIssue.value = '凭图上传未完成、重复或数量超限，请移除后重试';
      return;
    }
    proofIssue.value = '';
    const before = storedProofs(original.value);
    if (before && sameProofs(before, ids) && original.value?.receiptImages === undefined) delete draft.value.receiptImages;
    else draft.value.receiptImages = ids;
    if (ids.length) draft.value.receiptImage = ids[0];
    else delete draft.value.receiptImage;
  }
  function canReviewProofs(key: string) {
    if (proofUploading.value || proofIssue.value) return false;
    if (kind !== 'sale' || !['approve', 'forceapprove'].includes(key)) return true;
    if (proofMismatch.value || proofUnavailable.value) return false;
    return !original.value?.receiptImage || (shown('receiptImage') && view('receiptImage') && can('proofApprove'));
  }
  const status = computed(() => (view('status') ? original.value?.status : undefined));
  const title = computed(
    () => config.title + (saveIssue.value ? ' · 核对保存结果' : original.value ? (view('number') && original.value.number ? ' · ' + original.value.number : '') : ' · 新建')
  );

  const warehouse = computed(() => (view('warehouseId') ? text(draft.value.warehouseId) : undefined));
  const lines = computed(() => draft.value.lines ?? []);
  const sourceLimits = ref(new Map<string, string>());
  const canShowLimit = computed(() => canViewRemainder(kind) && sourceLimits.value.size > 0);
  // 仅渲染当前页的控件，勾选、校验、提交始终以整单为准。
  const { detailTable, page, size, rowNumber, matched, hasPages, localPage, switchPage, queryChanged, syncRows, reveal } =
    useDetailPage(lines, checked, rowKey);
  const tracked = computed(() => ({
    ...(kind === 'sale' ? proofSummary(draft.value, original.value, view('receiptImage')) : draft.value),
    extensions: extra.design.values.value,
  }));
  const pendingScan = computed(() => (kind === 'transfer' || kind === 'otherout') && !!scanner.value.trim() && canScanStock());
  const dirty = computed(() => visible.value && !saveIssue.value && (pendingScan.value || extra.dirty.value || initial.value !== draftValue(draft.value)));

  const canTransfer = () => canUseSource(kind, original.value);
  const editable = computed(
    () => !saveIssue.value && can('query') && canTransfer() && (original.value ? status.value === 'DRAFT' && !original.value.manualEditLocked && can('update') : can('add'))
  );
  const write = (key: string) => editable.value && (!original.value?.receiptLinked || ['remark', 'lines', 'price', 'lineRemark'].includes(key)) &&
    canWrite(kind, key, !original.value);
  const required = (key: string) => config.required.includes(key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const shown = (key: string) =>
    view(key) &&
    (extra.design.shown(key) || required(key)) &&
    (editable.value || !!extra.design.designing?.value || !!text(draft.value[labelKey(key)])?.trim());
  const noteKeys = ['remark'];
  const mainFields = computed(() => config.headers.filter((key) => !noteKeys.includes(key) && shown(key)));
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
  const operations = computed(() => (original.value && !saveIssue.value ? Object.keys(actions).filter((key) => allowed(kind, original.value!, key)) : []));

  const outputTitle = {
    toolin: '入库明细',
    toolout: '出库明细',
    tooltransfer: '调拨明细',
    toolcount: '盘点明细',
    consumein: '入库明细',
    consumeout: '出库明细',
    consumetransfer: '调拨明细',
    consumecount: '盘点明细',
    count: '盘点明细',
    adjust: '调整明细',
    transfer: '调拨明细',
    sale: '销售明细',
    factoryreject: '退厂明细',
    allocate: '配货明细',
    salereturn: '退货明细',
    frame: '辅料唯一码',
    roll: '逐卷登记',
    safety: '库存上下限',
    otherin: '入库明细',
    selfin: '报工入库明细',
    otherout: '出库明细',
  }[kind];
  const tabs = computed(() => {
    const items = [];
    if (view('lines')) items.push({ key: 'lines', title: outputTitle + ' · ' + lines.value.length });
    if (notesFields.value.length) items.push({ key: 'notes', title: '备注' });
    return items;
  });
  const checkedRows = computed(() => lines.value.filter((r) => checked.value.includes(rowKey(r))));
  // 只处理筛选结果中明确勾选的原始行，翻页保留勾选。空实盘数与已录入的零必须区分。
  function eligibleBookRows() {
    if (!config.stocktake || !checked.value.length || !write('quantity') || !view('bookQuantity')) return [];
    const matches = new Set(matched.value.map(rowKey));
    return checkedRows.value.filter((row) =>
      matches.has(rowKey(row)) && canView(kind, 'bookQuantity', row) && rowWrite(row, 'quantity') &&
      (row.quantity == null || row.quantity === '') && !numberIssue(kind, 'quantity', row.bookQuantity)
    );
  }
  const bookRows = computed(eligibleBookRows);
  const bookHint = computed(() => !checkedRows.value.length
    ? '请先勾选已核实的盘点行'
    : bookRows.value.length ? '只填勾选行中的 ' + bookRows.value.length + ' 个空白实盘数' : '所选行没有可带入的空白实盘数');
  function fillBook() {
    if (busy.value || picking.value) return;
    for (const row of eligibleBookRows()) row.quantity = displayDecimal(row.bookQuantity);
  }
  const variance = (row: Line) => (!canView(kind, 'difference', row) ? undefined : editable.value ? difference(row) : text(row.difference));
  function varianceClass(row: Line) {
    const v = displayDecimal(variance(row));
    if (['0', '—', '-0'].includes(v)) return '';
    return v.startsWith('-') ? 'loss' : 'gain';
  }
  const gains = computed(() => lines.value.filter((r) => varianceClass(r) === 'gain').length);
  const losses = computed(() => lines.value.filter((r) => varianceClass(r) === 'loss').length);
  const totals = computed(() => {
    const units = new Set(lines.value.map((row) => (canView(kind, 'unit', row) ? row.unit : undefined)));
    const single = units.size === 1 && !units.has(undefined) && !units.has(null);
    return {
      quantity:
        view('totalQuantity') && kind !== 'safety' && single
          ? editable.value
            ? total(lines.value, (row) => row.quantity)
            : draft.value.totalQuantity
          : undefined,
      amount:
        view('totalAmount') && lines.value.every((r) => canView(kind, 'amount', r))
          ? editable.value
            ? total(lines.value, amount)
            : draft.value.totalAmount
          : undefined,
    };
  });
  const sales = ref<Quota[]>([]);
  const activeSalesId = ref<string>();
  const unallocated = computed(() => outstanding(sales.value, lines.value));
  const selectedSales = computed(() => unallocated.value.find((q) => q.value === activeSalesId.value));
  const canUseQuotas = () =>
    kind === 'allocate' && write('salesLineId') && canAllocateSales() &&
    (!sales.value.some((row) => row.po) || (user.canViewField('salesOrder', 'po') && view('po')));
  const showSalesPicker = computed(() => !extra.design.designing?.value && !extra.design.schema.value?.appearance.buttons?.includes('详情·来源带入'));
  const mayAppend = computed(
    () => write('lines') && config.columns.filter(required).every(write) &&
      (kind !== 'selfin' || write('skuId')) &&
      (!!config.sourceKey || write('materialId') || (write('styleId') && (kind !== 'otherin' || write('skuId'))))
  );
  const rowWrite = (row: Line, key: string) => editable.value && (!original.value?.receiptLinked || ['price', 'lineRemark'].includes(key)) &&
    canWrite(kind, key, !original.value, row);
  // 原单仅带入当前选中且允许修改数量的物料行，批次单位仍由库存服务复核。
  const measureSource = computed<MeasureSource | undefined>(() => {
    if (!['transfer', 'count', 'otherin', 'otherout', 'roll'].includes(kind) || checkedRows.value.length !== 1) return undefined;
    const row = checkedRows.value[0];
    if (!rowWrite(row, 'quantity') || !['materialId', 'unit', 'quantity'].every((field) => canView(kind, field, row))) return undefined;
    if (typeof row.materialId !== 'string' || typeof row.unit !== 'string' || !row.unit ||
      (row.materialType !== 'fabric' && row.materialType !== 'accessory')) return undefined;
    return { materialId: row.materialId, materialType: row.materialType, unit: row.unit };
  });
  function applyQuantity(value: string) {
    if (!measureSource.value || busy.value) return;
    const problem = numberIssue(kind, 'quantity', value);
    if (problem) return message.warning(problem);
    checkedRows.value[0].quantity = value;
  }
  const cellWrite = (row: Line, key: string) => rowWrite(row, key) && key !== config.sourceKey && key !== 'sourceLineId' &&
    !(key === 'salesLineId' && sales.value.length) &&
    !(kind === 'otherin' && key === 'styleId' && !write('skuId'));
  const cartons = ref<{ rows: CartonSource[]; snapshot: string }>();
  function canEstimateCartons() {
    return kind === 'selfin' && write('lines') && write('quantity') && view('progressId');
  }
  function cartonSelection() {
    if (!canEstimateCartons() || !checked.value.length || checkedRows.value.length !== checked.value.length) return;
    const matches = new Set(matched.value.map(rowKey));
    if (!checkedRows.value.every((row) => matches.has(rowKey(row)) && text(row.progressId) && cellWrite(row, 'quantity'))) return;
    return new Set(checked.value);
  }
  function cartonSnapshot() {
    if (!visible.value || busy.value || picking.value || !isCurrentSession(session)) return;
    const keys = cartonSelection();
    if (!keys) return;
    const rows = cartonSources(lines.value, keys, rowKey, (key, row) => canView(kind, key, row), sourceLimits.value);
    if (rows.length) return { rows, snapshot: draftValue([epoch, draft.value, rows]) };
  }
  function openCartons() {
    if (!cartons.value) cartons.value = cartonSnapshot();
  }
  function applyCartons(entries: CartonInput[]) {
    const preview = cartons.value;
    if (!preview) return;
    const current = cartonSnapshot();
    if (!current || current.snapshot !== preview.snapshot) {
      cartons.value = undefined;
      return message.warning('明细、勾选或权限已变化，请重新选择后试算');
    }
    const plan = cartonPreview(current.rows, entries);
    if (plan.issue) return message.warning(plan.issue);
    const changed = new Map(plan.changes.map((row) => [row.key, row.quantity]));
    for (const row of checkedRows.value) {
      const quantity = changed.get(rowKey(row));
      if (quantity) row.quantity = quantity;
    }
    cartons.value = undefined;
    if (changed.size) extra.design.queue('详情·按箱试算');
  }
  const quote = ref<{ row: Line; customerId: string; date: string; styleId: string; skuId?: string; color: string; size: string; price?: string }>();
  // 参考价和实际出库价各走各自的授权，选用前后都按当前客户、批次与精确来源复核。
  const adopted = new WeakMap<Line, string>();
  function orderPrice(row: Line) {
    if (kind !== 'sale' || !text(draft.value.customerId) || !user.hasPermission('sales:order:query')) return;
    const price = stockSalesPrice(row);
    if (!price || numberIssue(kind, 'price', price)) return;
    if (!['customerId', 'lotId', 'skuId', 'po', 'price'].every((key) => canView(kind, key, row))) return;
    if (!['status', 'number', 'customerId', 'lines', 'skuId', 'po', 'price'].every((key) => user.canViewField('salesOrder', key))) return;
    if (row.sourceLineId
      ? !canView(kind, 'sourceLineId', row) || !user.canViewField('stockAllocate', 'salesLineId')
      : !canView(kind, 'salesLineId', row)) return;
    return price;
  }
  function useOrderPrice(row: Line) {
    const price = orderPrice(row);
    if (busy.value || !price || !cellWrite(row, 'price') || text(row.price) === price) return;
    const snapshot = () => [draft.value.customerId, draft.value.warehouseId, row.sourceLineId, row.salesLineId, row.lotId, row.skuId, row.po, row.price];
    const previous = snapshot();
    const apply = () => {
      if (!isCurrentSession(session) || busy.value || !cellWrite(row, 'price') || !lines.value.includes(row)
        || price !== orderPrice(row) || snapshot().some((value, index) => value !== previous[index])) {
        message.warning('单据、来源或权限已变化，请重新核对销售单价');
        return;
      }
      setLine(row, 'price', price);
      if (text(row.price) === price) adopted.set(row, price);
    };
    if (text(row.price)) ask('确认用来源销售单价替换已填出库单价？', apply);
    else apply();
  }
  const salePricing = computed(() => kind === 'sale' && canQuoteSale());
  function quoteVisible(row: Line) {
    return salePricing.value && cellWrite(row, 'price') &&
      ['date', 'customerId', 'styleId', 'skuId', 'color', 'size', 'lotId'].every((key) => canView(kind, key, row));
  }
  function quoteIssue(row: Line) {
    if (!text(draft.value.customerId) || !text(draft.value.date)) return '请先填写客户和业务日期';
    if (!text(row.styleId) || !text(row.color) || !text(row.size)) return '需有完整的款号、颜色和尺码';
  }
  function showQuote(row: Line) {
    if (busy.value || !quoteVisible(row) || quoteIssue(row)) return;
    quote.value = {
      row, customerId: text(draft.value.customerId)!, date: text(draft.value.date)!,
      styleId: text(row.styleId)!, skuId: text(row.skuId), color: text(row.color)!, size: text(row.size)!, price: text(row.price),
    };
  }
  function applyQuote(price: string) {
    const snapshot = quote.value;
    quote.value = undefined;
    if (!snapshot || !isCurrentSession(session) || busy.value || !quoteVisible(snapshot.row)) return;
    const { row } = snapshot;
    if (!lines.value.includes(row) || snapshot.date !== draft.value.date || snapshot.customerId !== draft.value.customerId ||
        snapshot.styleId !== row.styleId || snapshot.skuId !== text(row.skuId) || snapshot.color !== row.color || snapshot.size !== row.size || snapshot.price !== text(row.price)) {
      message.warning('单据或价格已变化，请重新选用');
      return;
    }
    if (!numberIssue(kind, 'price', price)) setLine(row, 'price', price);
  }
  const partyKey = computed(() => kind === 'factoryreject' ? 'factoryId' : picking.value === 'sourceLineId' ? 'customerId' : undefined);
  const canDuplicate = computed(
    () => checkedRows.value.length > 0 && checkedRows.value.every((row) => (!row.sourceLineId || rowWrite(row, 'sourceLineId')) && (!row.salesLineId || rowWrite(row, 'salesLineId')))
  );
  function canPick(key: string) {
    if (busy.value || !mayAppend.value || !warehouse.value || !write(key)) return false;
    if (sales.value.length && (!canUseQuotas() || !selectedSales.value || numberIssue('allocate', 'quantity', selectedSales.value.remaining))) return false;
    if (key === 'sourceLineId') return !!draft.value.customerId;
    return key === config.sourceKey && (kind !== 'factoryreject' || !!draft.value.factoryId);
  }
  function openPicker(key: string) {
    if (canPick(key)) picking.value = key;
  }
  function pickSalesRow(id: string) {
    if (picking.value || !showSalesPicker.value || !config.sourceKey || selectedSales.value?.value !== id) return;
    openPicker(config.sourceKey);
  }
  const hint = computed(() => {
    if (!editable.value) return '';
    if (!mayAppend.value) return '缺少明细新增所需的字段权限';
    if (sales.value.length && warehouse.value) {
      if (!canUseQuotas()) return '销售订单转配货权限已变化，请重新打开。';
      const source = selectedSales.value;
      if (!source) return '请先在上表选择一条销售订单行。';
      const line = '订单第 ' + source.lineNo + ' 行';
      if (source.remaining.startsWith('-')) return line + '超出可配量 ' + displayDecimal(source.remaining.slice(1)) + '，请调整配货明细。';
      if (source.remaining === '0') return line + '已用完可配量。可调整配货明细或选择其他订单行。';
      return line + ' · 剩余可配 ' + displayDecimal(source.remaining) + '。保存草稿后预占销售余量与库存。';
    }
    if (config.sourceKey && !warehouse.value) return '请先选择' + names.warehouseId + '，再' + pickLabel + '。';
    if (kind === 'count' || kind === 'toolcount' || kind === 'consumecount') return (write('quantity') && view('bookQuantity')
      ? '勾选已核实的行后可带入账面数，只填空白实盘数，保留手填的 0。'
      : '实盘数可为零。') + '盘点期间发生收发时请重新选批复盘。';
    if (kind === 'factoryreject' && !draft.value.factoryId) return '请先选择加工厂，再选择原厂入库批次。';
    if (kind === 'salereturn' && !draft.value.customerId) return '请先选择客户，再选择已过账的销售出库单。';
    return {
      toolin: '从对应物料分类选择入库物料，按采购单位计量。批号留空时自动生成。',
      toolout: '按批次选择物料。保存草稿即预占，过账后扣减实存。',
      tooltransfer: '调出仓和调入仓须不同。原批扣减和新批入库同时过账。',
      consumein: '从对应物料分类选择入库物料，按采购单位计量。批号留空时自动生成。',
      consumeout: '按批次选择物料。保存草稿即预占，过账后扣减实存。',
      consumetransfer: '调出仓和调入仓须不同。原批扣减和新批入库同时过账。',
      adjust: '正数调增，负数调减。请在单头填写调整原因。',
      transfer: '同仓可换色规、记色系、变批或整批释放跟单，保留原库位。跨仓新批号留空自动生成。强制审核须先填写原因。',
      frame: '一行一个辅料唯一码。勾选单行可连续扫码。同框须在同一库位，框码留空时只登记唯一码。',
      roll: '一行一卷。勾选一行可连续扫码，或在空卷号处粘贴 Excel 的卷号、数量两列。',
      safety: '每行选面辅料或款号，物料颜色优先填库存色号，无色号填颜色名。颜色和规格留空代表全部。同仓同商品的规则不能重叠。下限可为零，上限可留空。',
      sale: write('salesLineId') && write('sourceLineId')
        ? '直接选批次可关联同客户、同规格的销售订单行，请核对 PO。承接配货行沿用原占用。'
        : write('sourceLineId')
        ? '直接选批次时保存即预占。选择客户后可带入已过账配货行，沿用原预占，过账时扣减实存。'
        : '按成品批次出库，保存草稿即预占，过账后扣减实存。',
      factoryreject: '可选原厂入库批次及可追溯至该厂的调拨批次。保存草稿即预占，过账时扣减实存。',
      allocate: (write('salesLineId') ? '选择销售订单行时请核对 PO。' : '') + '保存即预占可用库存。配货过账不扣实存，由销售出库按配货行分批承接。',
      salereturn: '只可退回同客户、同仓库的已过账销售明细。草稿占用可退量，过账后原批次增加实存。',
      otherin: '选择款号后需指定品牌与子款规格，自动带入颜色、尺码。物料按采购单位、成品按件入库。物料期初可录唯一条码，未填批号时按条码建批。',
      selfin: '勾选已审核报工，按合格余量入库。不同货位可拆行填写，草稿占用余量，过账增加成品库存。',
      otherout: '按批次出库，保存草稿即预占，过账后扣减实存。',
    }[kind];
  });
  const emptyMessage = computed(() =>
    mayAppend.value ? (config.sourceKey ? '点击「' + pickLabel + '」带入明细' : '点击「添加明细」开始录入') : '暂无明细'
  );
  // 批次已确定商品。把同一行的名称、PO 和规格合在一起，让数量和差异保持在首屏。
  const dimensions = ['materialId', 'styleId', ...(config.derived.includes('skuId') ? ['skuId'] : []), 'po', 'color', 'size', 'spec'];
  function productName(row: Line) {
    const key = row.styleId ? 'styleId' : 'materialId';
    return canView(kind, key, row) ? text(row[labelKey(key)]) || '—' : '—';
  }
  function variants(row: Line) {
    return stockVariants(row, key => dimensions.includes(key) && canView(kind, key, row), names);
  }
  const fields = [
    'sourceLineId',
    'salesLineId',
    'lotId',
    'progressId',
    'dispatchId',
    'mpsLineId',
    'product',
    'materialId',
    'styleId',
    'skuId',
    'barcode',
    'materialBarcode',
    'bookQuantity',
    'quantity',
    'rollCount',
    'difference',
    'upperQuantity',
    'unit',
    'price',
    'amount',
    'targetBinId',
    'scanCode',
    'targetColor',
    'targetSpec',
    'colorSeries',
    'releaseTrack',
    'batch',
    'binId',
    'po',
    'color',
    'size',
    'spec',
    'lineRemark',
  ];
  // 保留批次、商品、卷号、数量和单位在同一视野，长标识允许折行。
  function columnWidth(key: string) {
    if (sales.value.length) {
      if (key === 'salesLineId') return 174;
      if (key === 'lotId') return 152;
      if (key === 'product') return 158;
    }
    if (kind === 'sale' && key === 'price') return 158;
    if (key === 'unit') return 74;
    if (key === 'salesLineId') return editable.value ? 222 : 176;
    if (key === 'product' || key === 'materialBarcode') return 200;
    // 原厂入库等长批号需要完整展示，短批号仍为相邻的配码和数量留出空间。
    if (key === 'lotId') return lines.value.some((row) => typeof row.lotName === 'string' && row.lotName.length > 15) ? 206 : 142;
    if (key === 'progressId' || key === 'sourceLineId') return 180;
    if (key === 'barcode' && kind === 'frame') return editable.value ? 216 : 194;
    if (key === 'barcode') return editable.value ? 162 : 144;
    if (key.endsWith('Id') || key === 'batch' || key === 'lineRemark') return 198;
    return editable.value ? 130 : 114;
  }
  // 转单时先核对原订单行、批次和数量，避免窄窗必须横滚才看得到配货输入框。
  const allocationFields = ['salesLineId', 'lotId', 'quantity'];
  const lineFields = computed(() => {
    const first = sales.value.length ? allocationFields
      : kind === 'sale' ? ['salesLineId', 'lotId', 'quantity', 'price', 'product', 'sourceLineId'] : [];
    return [...first, ...fields.filter(key => !first.includes(key))];
  });
  const ownColumns = computed(() => [
    { dataIndex: 'idx', title: '行', width: 50, fixed: 'left', headerQuery: false },
    ...lineFields.value
      .filter((key) => {
        if (key === 'product') return !!config.sourceKey && dimensions.some(view);
        if (config.sourceKey && dimensions.includes(key)) return false;
        return view(key) && ((editable.value && key !== 'mpsLineId' && key !== 'dispatchId') || lines.value.some((r) => r[key] != null));
      })
      .map((key) => ({
        dataIndex: key,
        title: key === 'product' ? (config.finishedOnly ? '款号与配码' : '商品与规格') : names[key] + (editable.value && (required(key) || key === 'skuId') ? ' *' : ''),
        ...detailHeader(numeric.has(key), (row: Line) => {
          if (key === 'product') return productName(row) + ' ' + variants(row);
          if (unused(row, key) || !canView(kind, key, row)) return;
          if (key === 'amount' && editable.value) return amount(row);
          if (key === 'difference') return variance(row);
          return row[labelKey(key)];
        }),
        width: columnWidth(key),
      })),
    ...rowFields.columns('lines'),
  ]);
  // 表格先按原顺序查排再分页。只请求实际展示的页，隐藏商品维度时不单独带出来源。
  const referenceRows = computed(() => matched.value.slice((page.value - 1) * size.value, page.value * size.value));
  const rowAnchors = useReferenceAnchors();
  const references = useStockReferences(kind, 'detail', () => referenceRows.value, (key) =>
    visible.value && tab.value === 'lines' && view('lines') && extra.design.shown('lines') &&
    rowAnchors.visible(key) && ownColumns.value.some(column => column.dataIndex === key)
  );
  const columns = computed(() => [...ownColumns.value, ...references.value]);
  provideRowSheet(
    () => draft.value,
    () => write('lines') && !busy.value,
    () => original.value
  );
  watch(
    tab,
    () => {
      checked.value = [];
      picking.value = '';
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
    checked.value = keys;
  }
  function savedSelection(saved: Line[]) {
    if (!checked.value.length) return [];
    const retained = new Set(checked.value);
    const keys = ['sourceLineId', 'salesLineId', 'lotId', 'progressId', 'skuId', 'materialId', 'styleId'];
    // 只为勾选状态匹配唯一业务键。实际主键完全来自回读，来源重复或信息不足时不猜测。
    const result = saved.filter(row => row.id && retained.has(row.id)).map(row => row.id!);
    for (const row of checkedRows.value) {
      if (row.id) continue;
      const fields = keys.filter(key => !!row[key]);
      if (!fields.length) continue;
      const same = (other: Line) => fields.every(key => row[key] === other[key]);
      const matches = saved.filter(same);
      if (matches.length === 1 && matches[0].id && lines.value.filter(same).length === 1) result.push(matches[0].id);
    }
    return result;
  }
  function setValue(row: Line, key: string, value?: string, option?: Option) {
    row[key] = value;
    if (key.endsWith('Id')) row[labelKey(key)] = option?.label;
    if (key === 'price') adopted.delete(row);
    if (key === 'salesLineId') {
      // 只撤掉本次明确带入且尚未被手工修改的参考价，保留原单价格和独立录入。
      if (adopted.has(row) && adopted.get(row) === row.price && cellWrite(row, 'price')) row.price = undefined;
      adopted.delete(row);
      rememberStockParent(row, key, option);
    }
  }

  const recommendations = ref<Record<string, Option>>({});
  const manualWarehouses = new Set<string>();
  const recommendationVersions = new Map<string, number>();
  type WarehouseKey = 'warehouseId' | 'targetWarehouseId';
  function requestWarehouse(key: WarehouseKey, materialId?: string, finished = false) {
    if (kind === 'frame' || original.value || !write(key) || manualWarehouses.has(key)) return;
    return recommendWarehouse('stock', kind, {
      field: key,
      ...(materialId ? { materialId } : finished ? { goods: 'finished' } : {}),
    }).catch(() => undefined);
  }
  // 只给新单空字段带入。已有仓库、批次或库位时必须主动选择，沿用换仓确认流程。
  async function suggestWarehouse(key: WarehouseKey, request: ReturnType<typeof requestWarehouse>) {
    if (!request) return;
    const token = epoch,
      version = (recommendationVersions.get(key) ?? 0) + 1;
    recommendationVersions.set(key, version);
    delete recommendations.value[key];
    try {
      const result = await request;
      if (
        !result ||
        token !== epoch ||
        recommendationVersions.get(key) !== version ||
        !isCurrentSession(session) ||
        !write(key) ||
        (visible.value && busy.value) ||
        original.value ||
        manualWarehouses.has(key) ||
        headerLocked(key)
      )
        return;
      const opposite = key === 'targetWarehouseId' ? 'warehouseId' : 'targetWarehouseId';
      if (kind === 'transfer' && draft.value[opposite] === result.id) return;
      const option = { value: result.id, label: result.label };
      recommendations.value[key] = option;
      if (!draft.value[key]) setValue(draft.value, key, option.value, option);
    } catch {
      // 可选推荐加载失败时保留原有候选，仍可手工选仓。
    }
  }
  // 同单多种物料不以第一行覆盖其余行。仅单一物料或全为成品时追加精确推荐。
  watch(
    () => {
      if (!visible.value || original.value || !['otherin', 'safety', 'transfer'].includes(kind)) return;
      const products = new Set(
        lines.value.map((row) =>
          row.styleId && canView(kind, 'styleId', row) ? 'finished' : canView(kind, 'materialId', row) ? text(row.materialId) : undefined
        )
      );
      products.delete(undefined);
      return products.size === 1 ? [...products][0] : undefined;
    },
    (product, previous) => {
      if (!visible.value || busy.value || (!product && !previous)) return;
      const key = kind === 'transfer' ? 'targetWarehouseId' : 'warehouseId';
      void suggestWarehouse(key, requestWarehouse(key, product === 'finished' ? undefined : product, product === 'finished'));
    }
  );

  function unused(row: Line, key: string) {
    if (kind === 'transfer' && ['targetColor', 'targetSpec', 'colorSeries', 'releaseTrack', 'scanCode'].includes(key)) return !row.materialId;
    if (kind === 'otherin' && key === 'barcode') return !row.materialId;
    if (key === 'skuId' && !row.styleId) return true;
    if (!row.styleId && !row.materialId && ['po', 'size', 'color', 'spec'].includes(key)) return true;
    if (row.materialId && ['styleId', 'size', 'po'].includes(key)) return true;
    return !!row.styleId && ['materialId', 'spec'].includes(key);
  }
  function children(key: string) {
    return key === 'styleId' ? ['color', 'size', 'po', 'skuId'] : key === 'materialId' ? ['color', 'spec'] : [];
  }
  function lockedReference(row: Line, key: string) {
    if (kind === 'selfin' && key === 'skuId' && row.skuPinned) return true;
    if (kind === 'otherin' && row.skuId && ['color', 'size'].includes(key)) return true;
    if (!editable.value || !row[key] || !cellWrite(row, key)) return false;
    return children(key).some((k) => config.columns.includes(k) && !cellWrite(row, k) && (!!row.id || !!row[k]));
  }
  function canSelectBarcode(row: Line) {
    return kind === 'safety' && editable.value && !!row.materialId && !!row.materialType &&
      canView(kind, 'materialBarcode', row) && cellWrite(row, 'color') && cellWrite(row, 'spec');
  }
  function setLine(row: Line, key: string, value?: string, option?: Option) {
    if (key === 'materialBarcode') {
      // 条码由物料档案生成。只写用户有权操作的颜色、规格，保存后由服务端反查。
      if (busy.value || !canSelectBarcode(row) || option?.materialId !== row.materialId) return;
      setValue(row, 'color', text(option?.colorCode) || undefined);
      setValue(row, 'spec', text(option?.spec) || undefined);
      setValue(row, key, value);
      return;
    }
    if (busy.value || !cellWrite(row, key) || unused(row, key) || lockedReference(row, key) || row[key] === value) return;
    if (kind === 'safety' && ['materialId', 'styleId', 'color', 'spec'].includes(key)) row.materialBarcode = undefined;
    if (['styleId', 'materialId'].includes(key)) {
      // 更换商品时清除原维度，不能把原款的 PO、色码和规格带到新商品上。
      for (const k of children(key)) if (cellWrite(row, k)) setValue(row, k);
      row.materialType = key === 'materialId' ? option?.materialType : undefined;
    }
    if (key === 'salesLineId' && value && (!option?.skuId || option.skuId !== row.skuId)) {
      message.warning('销售订单行与库存批次的规格不一致，请重新选择');
      return;
    }
    if (kind === 'sale' && key === 'salesLineId' && value && text(option?.salesOrderPo) && option?.salesOrderPo !== row.po) {
      message.warning('销售订单行与库存批次的 PO 不一致，请重新选择');
      return;
    }
    setValue(row, key, value, option);
    if (kind === 'otherin' && key === 'skuId') {
      for (const field of ['color', 'size']) if (cellWrite(row, field)) setValue(row, field, text(option?.[field]));
    }
    if (['styleId', 'materialId'].includes(key)) row.unit = canView(kind, 'unit', row) ? option?.unit : undefined;
  }
  const binFor = (key: string) =>
    key === 'targetWarehouseId' ? 'targetBinId' : key === 'warehouseId' && config.columns.includes('binId') ? 'binId' : undefined;
  function linkedRows(key: string) {
    if (key === 'warehouseId' && (config.pick || kind === 'salereturn')) return lines.value;
    if (key === 'factoryId' && kind === 'factoryreject') return lines.value;
    if (key === 'customerId' && kind === 'salereturn') return lines.value;
    if (key === 'customerId' && (kind === 'sale' || kind === 'allocate')) return lines.value.filter((row) => !!row.sourceLineId || !!row.salesLineId);
    return [];
  }
  function headerLocked(key: string) {
    if (key === 'frameCode') return !canReadFrame() || (original.value?.frameCode ? !can('unpack') : !can('pack'));
    if (props.task && !original.value && key === 'warehouseId') return true;
    if (key === 'customerId' && sales.value.length) return true;
    if (!lines.value.length) return false;
    const linked = linkedRows(key);
    if (linked.length) return !write('lines') || !write(config.sourceKey!) || !removable(linked);
    const bin = binFor(key);
    return !!bin && !write(bin) && lines.value.some((row) => !!row[bin] || !!row.id);
  }
  function ask(title: string, action: () => void | Promise<void>, danger = false, content?: string) {
    if (confirm || busy.value) return;
    const token = epoch;
    confirm = Modal.confirm({
      title,
      content,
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

    const discard = new Set(linkedRows(key));
    const bin = binFor(key);
    const apply = () => {
      if (!write(key) || headerLocked(key)) return;
      if (key === 'warehouseId' || key === 'targetWarehouseId') {
        manualWarehouses.add(key);
        delete recommendations.value[key];
      }
      if (discard.size) {
        draft.value.lines = lines.value.filter((row) => !discard.has(row));
        sourceLimits.value.clear();
        checked.value = [];
      } else if (bin) for (const row of lines.value) setValue(row, bin);
      setValue(draft.value, key, value, option);
    };
    if (discard.size) ask('更换' + names[key] + '将移除关联的 ' + discard.size + ' 行明细，确认继续？', apply, true);
    else if (bin && lines.value.some((row) => row[bin])) ask('更换仓库将清空已选货位，确认继续？', apply, true);
    else apply();
  }
  function copyValues(row: Line, keys: string[]) {
    const result: Line = {};
    for (const key of keys) {
      if (!rowWrite(row, key) || row[key] == null) continue;
      result[key] = row[key];
      if (key.endsWith('Id')) result[labelKey(key)] = row[labelKey(key)];
    }
    return result;
  }
  function copyLine(row: Line) {
    const result = copyValues(row, config.columns);

    delete result.batch;
    delete result.barcode;
    for (const key of config.derived)
      if (canView(kind, key, row) && (!numeric.has(key) || (kind === 'salereturn' && key === 'price')) && row[key] != null) {
        result[key] = row[key];
        if (key.endsWith('Id')) result[labelKey(key)] = row[labelKey(key)];
      }
    if (result.materialId) result.materialType = row.materialType;
    if (kind === 'selfin' && result.skuId && result.mpsLineId && row.skuPinned) result.skuPinned = true;
    copyStockParents(row, result);
    rowFields.copy('lines', row, result);
    return result;
  }

  function insert(rows: Line[], button: string) {
    if (lines.value.length + rows.length > 500) {
      message.warning('每单最多 500 行明细，请分单录入');
      return;
    }
    reveal(lines.value.length);
    (draft.value.lines ??= []).push(...rows);
    picking.value = '';
    checked.value = [];
    extra.design.queue('详情·' + button);
  }
  function appendCount(items: LotChoice[]) {
    if (kind !== 'count' || !canPick('lotId') || !items.length) return;
    insert(items.map((item) => fromLot(kind, item, (key) => canView(kind, key, item))), '盘点取批');
  }
  function append(items: LotChoice[]) {
    if (!picking.value || !canPick(picking.value) || !items.length) return;
    const sourceLine = picking.value === 'sourceLineId';
    if (sourceLine && kind === 'sale' && items.some((item) => !text(item.lotId))) {
      message.warning('配货行缺少原批次，请重新查询并核对批次权限');
      return;
    }
    if ((sourceLine && canViewRemainder(kind)) || (kind === 'selfin' && view('available') && lines.value.length + items.length <= 500)) {
      for (const item of items) {
        if (item.sourceLimit) sourceLimits.value.set(item.value, item.sourceLimit);
        else sourceLimits.value.delete(item.value);
      }
    }
    const rows = items.map((item) => fromLot(kind, item, (key) => canView(kind, key, item, sourceLine), sourceLine));
    const quota = selectedSales.value;
    if (quota) {
      if (rows.some((row) => row.skuId !== quota.skuId || (quota.po && row.po !== quota.po))) {
        message.warning('批次与销售订单行的规格或 PO 不匹配');
        return;
      }
      for (const row of rows) setValue(row, 'salesLineId', quota.value, quota);
      if (outstanding([quota], [...lines.value, ...rows])[0].remaining.startsWith('-')) {
        message.warning('本订单行剩余可配 ' + quota.remaining + '，请调整本次配货量');
        return;
      }
    }
    insert(rows, sourceLine && kind === 'sale' ? '选择配货单' : '来源带入');
  }
  function add() {
    if (mayAppend.value && !config.sourceKey && !busy.value) insert([{}], '添加明细');
  }
  function duplicate() {
    if (!mayAppend.value || busy.value || !canDuplicate.value) return;
    const copies = checkedRows.value.map(copyLine);
    if (config.sourceKey)
      for (const row of copies) {
        delete row.quantity;
        if (kind === 'selfin') {
          // 实收匹数与入库数量分别登记。新拆出的货位不能重复带入原行的匹数。
          delete row.rollCount;
          delete row.binId;
          delete row.binName;
        }
      }
    insert(copies, '复制明细');
  }

  const generateCodes = ref(false);
  const bulkTransfer = ref<Record<string, string>>({});
  const bulkKeys = computed(() => kind !== 'transfer' ? [] : ['targetColor', 'targetSpec', 'colorSeries', 'batch'].filter(
    (key) => checkedRows.value.every((row) => row.materialId && rowWrite(row, key))
  ));
  watch([visible, warehouse, checked], () => {
    bulkTransfer.value = {};
    if (kind === 'frame' || kind === 'roll') scanner.value = '';
  });
  watch([visible, warehouse], () => {
    if (kind === 'selfin') sourceLimits.value.clear();
    if (kind === 'transfer' || kind === 'otherout') {
      scanner.value = '';
      scanFrame.value = false;
      multiScan.value = false;
    }
  });
  function applyTransfer() {
    if (busy.value || !checkedRows.value.length) return;
    const keys = bulkKeys.value.filter((key) => bulkTransfer.value[key]?.trim());
    if (!keys.length) return message.warning('请填写要批量更改的目标值，留空的列保持原值');
    for (const row of checkedRows.value) {
      for (const key of keys) setValue(row, key, bulkTransfer.value[key].trim());
    }
    extra.design.queue('详情·批量换色规');
    bulkTransfer.value = {};
  }
  function canScanStock() {
    if (kind !== 'transfer' && kind !== 'otherout') return false;
    return mayAppend.value && write('lotId') && write('quantity') && view('available') && view('materialId') &&
      (!byFrame.value || canReadFrame()) && (kind === 'transfer' ? write('scanCode') : view('balance'));
  }
  // 单行输入框会吞掉换行符。粘贴整列时先切换为逐行核对，不能将多个码拼成一条。
  function pasteStockCodes(event: ClipboardEvent) {
    const raw = event.clipboardData?.getData('text/plain');
    if (!raw || !/[\t\n\r]/.test(raw)) return;
    event.preventDefault();
    if (busy.value || !warehouse.value || !canScanStock()) return;
    multiScan.value = true;
    scanner.value = scanner.value.trim() ? scanner.value.trim() + '\n' + raw : raw;
  }
  async function appendScans() {
    const source = warehouse.value;
    if ((kind !== 'transfer' && kind !== 'otherout') || !source || !canPick('lotId') || !canScanStock() || !isCurrentSession(session)) return;
    const frame = byFrame.value;
    const codes = scanner.value.split(/\r\n?|\n/).map((line) => line.trim()).filter(Boolean);
    const limit = frame ? 50 : 500;
    if (!codes.length || codes.length > limit || scanner.value.includes('\t')) {
      message.warning(`请按单列录入，每行一个码，每次最多 ${limit} 个`);
      return;
    }
    const invalid = codes.findIndex((code, index) => code.length > (frame ? 100 : 160) || (!frame && code.startsWith('框#')) || codes.indexOf(code) !== index);
    if (invalid >= 0) {
      message.warning(`第 ${invalid + 1} 个码重复、过长或扫码方式不符，请核对`);
      return;
    }
    const token = epoch;
    busy.value = true;
    try {
      const labels = codes.map((code) => frame ? '框#' + code : code);
      // 单码继续使用原选批接口，批量只发一次请求。整批通过后再写入同一份明细草稿。
      const groups = codes.length > 1
        ? await previewStockScans(kind, source, codes, frame)
        : [kind === 'otherout'
          ? (await frameApi.lots(source, codes[0])).data
          : (await api.options('lotId', undefined, undefined, source, undefined, { materialCode: labels[0] })).data];
      if (token !== epoch || !isCurrentSession(session) || source !== warehouse.value || frame !== byFrame.value || !canScanStock()) return;
      const granted = (key: string, row?: Line) => canView(kind, key, row);
      const seen = new Set(lines.value.map((row) => row.lotId));
      const rows: Line[] = [];
      const items = groups.flat();
      if (groups.length !== codes.length || lines.value.length + items.length > 500) {
        message.warning('请核对扫码结果及单据 500 行上限');
        return;
      }
      // 同一份草稿的原预占和新增占用只合计一次，按返回批次还原每个来源码。
      const candidates = new Map(choices(kind, items, lines.value, original.value?.lines ?? [], granted).map((item) => [item.value, item]));
      for (const [index, group] of groups.entries()) {
        if (!group.length || (!frame && group.length !== 1)) {
          message.warning(`第 ${index + 1} 个码无可用批次或已停用，请核对后重扫`);
          return;
        }
        for (const { value } of group) {
          const item = candidates.get(value);
          if (seen.has(value)) {
            message.warning(`第 ${index + 1} 个码包含重复批次，请核对已有明细`);
            return;
          }
          if (!item?.materialId || !value || !item.available || !granted('materialId', item) ||
              !rowWrite(item, 'lotId') || !rowWrite(item, 'quantity') || (kind === 'transfer' && !rowWrite(item, 'scanCode'))) {
            message.warning(`第 ${index + 1} 个码请核对剩余量和物料权限`);
            return;
          }
          const take = text(kind === 'transfer' ? item.available : item.balance);
          if (!take) {
            message.warning(`第 ${index + 1} 个码无法确认数量，请核对库存`);
            return;
          }
          seen.add(item.value);
          const row = fromLot(kind, { ...item, take }, (key) => granted(key, item));
          if (kind === 'transfer') row.scanCode = labels[index];
          rows.push(row);
        }
      }
      insert(rows, kind === 'transfer' ? '扫码调拨' : '整框取批');
      scanner.value = '';
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function pasteRolls(source: Line, input: string, continuous = false) {
    if (
      (kind !== 'roll' && kind !== 'frame') ||
      busy.value ||
      !mayAppend.value ||
      !rowWrite(source, 'lotId') ||
      !rowWrite(source, 'barcode') ||
      !rowWrite(source, 'quantity') ||
      !source.lotId ||
      !lines.value.includes(source)
    )
      return false;
    const reuse = !text(source.barcode)?.trim();
    if (!continuous && !reuse) {
      message.warning(kind === 'frame' ? '请在空唯一码处粘贴，或先勾选一行连续录码' : '请在空卷号处粘贴，或先勾选一行进行连续录卷');
      return false;
    }
    const { entries, issue } = parseRolls(input, lines.value, reuse);
    if (issue) {
      message.warning(kind === 'frame' ? issue.replaceAll('卷号', '唯一码') : issue);
      return false;
    }
    if (reuse && entries[0].quantity && source.quantity && displayDecimal(entries[0].quantity) !== displayDecimal(source.quantity)) {
      message.warning('首行数量已填写，请先清空后再粘贴');
      return false;
    }
    if (reuse) {
      const first = entries.shift()!;
      source.barcode = first.barcode;
      if (first.quantity) source.quantity = first.quantity;
    }
    if (entries.length) {
      reveal(lines.value.length);
      (draft.value.lines ??= []).push(...entries.map((r) => ({ ...copyLine(source), ...r })));
      extra.design.queue('详情·复制明细');
    }
    return true;
  }
  function scan() {
    if (checkedRows.value.length === 1 && pasteRolls(checkedRows.value[0], scanner.value, true)) scanner.value = '';
  }
  function pasteToScanner(e: ClipboardEvent) {
    const data = e.clipboardData?.getData('text/plain');
    if (!data || !/[\t\n\r]/.test(data)) return;
    e.preventDefault();
    if (checkedRows.value.length === 1 && pasteRolls(checkedRows.value[0], data, true)) scanner.value = '';
  }
  function removable(rows: Line[]) {
    const prior = new Map((original.value?.lines ?? []).map((row) => [row.id, row]));
    return rows.every((row) => !row.id || config.columns.every((key) => prior.get(row.id)?.[key] == null || rowWrite(row, key)));
  }
  function remove() {
    if (!write('lines') || !checkedRows.value.length || busy.value) return;
    if (!removable(checkedRows.value)) return message.warning('移除已保存明细需要原行已填字段的修改权限');
    const removing = new Set(checkedRows.value);
    ask(
      '确认移除选中的 ' + removing.size + ' 行？',
      () => {
        if (!write('lines')) return;
        draft.value.lines = lines.value.filter((row) => !removing.has(row));
        checked.value = [];
        extra.design.queue('详情·移除明细');
      },
      true
    );
  }
  function reset() {
    proofIssue.value = '';
    proofUploading.value = false;
    retryRead.value = undefined;
    saveIssue.value = '';
    cartons.value = undefined;
    generateCodes.value = false;
    detailTable.value?.reset?.();
    ++epoch;
    confirm?.destroy();
    confirm = undefined;
    busy.value = false;
    visible.value = false;
    quote.value = undefined;
    picking.value = '';
    original.value = undefined;
    sourceLimits.value.clear();
    sales.value = [];
    activeSalesId.value = undefined;
    draft.value = {};
    checked.value = [];
    recordIds.value = [];
    collapsed.value = false;
    recommendations.value = {};
    manualWarehouses.clear();
    recommendationVersions.clear();
  }
  async function requestClose() {
    if (busy.value || proofUploading.value || picking.value || confirm || quote.value || cartons.value) return false;
    if (!visible.value) return true;
    return (await panel.value?.requestClose()) ?? false;
  }
  async function fromSources(rows: DocumentRow[], token: number) {
    const source = kind === 'sale' ? 'allocate' : 'sale';
    const authorized = () => transferTarget(source)?.kind === kind && !transferIssue(rows);
    if (!authorized()) return false;
    const { customerId, customerName, warehouseId, warehouseName } = rows[0];
    if (!text(customerId) || !text(warehouseId)) return false;
    const { data } = await api.options('sourceLineId', undefined, text(customerId), text(warehouseId), undefined, {
      sourceDocumentIds: rows.map((r) => r.id).join(','),
    });
    if (token !== epoch || !isCurrentSession(session) || !authorized()) return false;
    // 整批带入，不能漏掉一张单或用库存可用量替代配货 / 可退余量。
    if (!data.length || data.length > 500 || data.some((r) => !r.value || !text(r.lotId) || !text(r.available) || numberIssue(kind, 'quantity', r.available))) {
      message.warning('来源批次或可转余量已变化，请刷新后重新选择');
      return false;
    }
    const copied = data.map((item) => {
      const take = text(item.available)!;
      sourceLimits.value.set(item.value, take);
      return fromLot(kind, { ...item, take }, (key) => canView(kind, key, item, true), true);
    });
    Object.assign(draft.value, { customerId, customerName, warehouseId, warehouseName, lines: copied });
    manualWarehouses.add('warehouseId');
    extra.design.queue('详情·' + (kind === 'sale' ? '选择配货单' : '来源带入'));
    message.info(`已带入 ${rows.length} 张单据的 ${copied.length} 行余量，请核对数量后保存草稿`);
    return true;
  }
  async function fromSales(input: SalesTransfer, token: number) {
    if (kind !== 'allocate' || !canAllocateSales()) return false;
    const [{ data: order }, { data: quota }] = await Promise.all([salesApi.detail(input.salesOrderId), salesApi.quotas(input.salesOrderId)]);
    if (token !== epoch || !isCurrentSession(session) || !canAllocateSales()) return false;
    const rights = skuAccess('productBarcode', user);
    const rows = selectedQuotas(input, order, quota, (line) => [
      line.styleCode, rights.view('brandName') && line.brandName, rights.view('subItemCode') && line.subItemCode,
      view('color') && line.color, view('size') && line.size,
    ].filter(Boolean).join('/'));
    if (!rows) {
      message.warning('销售订单状态、版本或可配余量已变化，请刷新后重新选择');
      return false;
    }
    if (rows.some((q) => q.po) && (!user.canViewField('salesOrder', 'po') || !view('po'))) {
      message.warning('当前订单需按 PO 配货，请核对订单、配货单和成品台账的 PO 查看权限');
      return false;
    }
    sales.value = rows;
    activeSalesId.value = rows[0].value;
    Object.assign(draft.value, { customerId: order.customerId, customerName: order.customerName });
    return true;
  }
  type Opening = { sales?: SalesTransfer; id?: string; copy?: boolean; ids?: string[]; sources?: DocumentRow[] };
  async function open(input: Opening = {}) {
    if (busy.value || !can('query')) return;
    if (visible.value && !(await requestClose())) return;
    if (busy.value || visible.value || !can('query')) return;
    if (input.sales && (input.sources || input.id || input.copy || kind !== 'allocate' || !canAllocateSales())) return;
    sales.value = [];
    activeSalesId.value = undefined;
    const creating = !input.id || input.copy;
    if (creating) {
      if (!can('add') || !canTransfer()) return;
      const denied = ['lines', ...config.required].filter((key) => !canWrite(kind, key, true));
      if (kind === 'selfin' && !canWrite(kind, 'skuId', true)) denied.push('skuId');
      if (!config.sourceKey && !canWrite(kind, 'materialId', true) && !canWrite(kind, 'styleId', true)) denied.push('materialId', 'styleId');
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
      // 空白新单的推荐只依赖单据类型和授权。与页面设置并行查询，待草稿初始化后再回填。
      const blank = !input.id && !input.sources && !input.sales && !(props.task && kind === 'selfin');
      const sourceRecommendation = blank ? requestWarehouse('warehouseId', undefined, config.finishedOnly) : undefined;
      const targetRecommendation = blank && kind === 'transfer' ? requestWarehouse('targetWarehouseId') : undefined;
      await extra.load(creating ? undefined : record?.id, creating ? undefined : record?.version);
      if (token !== epoch || !isCurrentSession(session) || !can('query')) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '页面设置更新中，请稍后重新打开');
        return;
      }
      original.value = creating ? undefined : record;
      recordIds.value = input.ids ?? [];
      if (record && !creating) draft.value = JSON.parse(JSON.stringify(record));
      else {
        draft.value = {};
        if (record) {
          draft.value = copyValues(record, config.headers.filter((key) => key !== 'receiptImage' && key !== 'frameCode'));
          extra.design.reset(record, true);

          if (write('lines')) {
            if (config.stocktake) message.info('复制盘点只带入单头，请重新选批以获取最新账面数');
            else if (kind === 'selfin') message.info('已复制单头，请重新选择报工以核对可入库量');
            else if (kind === 'salereturn' || kind === 'factoryreject' || ((kind === 'sale' || kind === 'allocate') && record.lines?.some((row) => row.sourceLineId || row.salesLineId)))
              message.info('已复制单头，请重新选择来源并核对余量');
            else
              draft.value.lines = (record.lines ?? [])
                .filter((row) => (config.pick ? !!row.lotId : !!((row.materialId && write('materialId')) || (row.styleId && write('styleId')))))
                .map(copyLine);
          }
        }
        if (write('date')) draft.value.date = dayjs().format('YYYY-MM-DD');
        draft.value.lines ??= [];
        if (props.task && kind === 'selfin') {
          // 只使用任务服务复核过的原仓，不能由默认推荐覆盖。
          Object.assign(draft.value, { warehouseId: props.task.warehouseId, warehouseName: props.task.warehouseName });
          manualWarehouses.add('warehouseId');
        } else if (input.sources) {
          if (!(await fromSources(input.sources, token)) || token !== epoch || !isCurrentSession(session)) return;
        } else if (!record) {
          if (input.sales && !(await fromSales(input.sales, token))) return;
          await Promise.all([
            suggestWarehouse('warehouseId', input.sales ? requestWarehouse('warehouseId', undefined, config.finishedOnly) : sourceRecommendation),
            suggestWarehouse('targetWarehouseId', targetRecommendation),
          ]);
          if (token !== epoch || !isCurrentSession(session) || !can('query') || !canTransfer()) return;
        }
      }
      tab.value = tabs.value[0]?.key ?? '';
      page.value = 1;
      initial.value = input.sources || input.sales ? draftValue({}) : draftValue(draft.value);
      visible.value = true;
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
    tab.value = 'lines';
    const number = rowNumber(row);
    if (number) reveal(number - 1);
    message.warning((number ? '明细第 ' + number + ' 行，' : '') + issue);
  }
  function buildPayload() {
    if (sales.value.length && !canUseQuotas()) {
      message.warning('销售订单转配货权限已变化，请重新打开');
      return;
    }
    const old = original.value;
    if (kind === 'frame' && draft.value.frameCode !== old?.frameCode &&
        (!canReadFrame() || (!!old?.frameCode && !can('unpack')) || (!!draft.value.frameCode && !can('pack')))) {
      headerIssue('frameCode', '请核对框码、装框和清框权限');
      return;
    }
    for (const key of config.headers.filter(write)) {
      if (required(key) && (config.required.includes(key) || !old || old[key]) && !text(draft.value[key])?.trim()) {
        headerIssue(key, '请填写此项');
        return;
      }

      if ((text(draft.value[key])?.length ?? 0) > 500) {
        headerIssue(key, '最多 500 字');
        return;
      }
    }
    if (config.ledger && config.warehouseTransfer && draft.value.warehouseId === draft.value.targetWarehouseId) {
      headerIssue('targetWarehouseId', '调入仓库不能与调出仓库相同');
      return;
    }
    if (kind === 'transfer' && draft.value.warehouseId && draft.value.warehouseId === draft.value.targetWarehouseId &&
        lines.value.some((row) => !row.materialId || (!row.targetColor && !row.targetSpec && !row.colorSeries && !row.releaseTrack && !row.batch))) {
      headerIssue('targetWarehouseId', '同仓调拨只支持物料换色规、记色系、变批或整批释放跟单');
      return;
    }
    const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, old, write);
    if (issue) {
      headerIssue(issue.key, issue.message);
      return;
    }
    const payload: DocumentRow = changes(draft.value, old, config.headers.filter(write));
    if (kind === 'sale') {
      // 始终按完整顺序提交增量。旧首图、预览地址与上传组件状态不作为附图写入。
      delete payload.receiptImage;
      const images = proofChanges(draft.value, old, write('receiptImage'));
      if (!images) {
        headerIssue('receiptImage', '请重新核对凭图顺序和上传结果');
        return;
      }
      Object.assign(payload, images);
    }
    if (old) {
      payload.id = old.id;
      payload.version = old.version;
    }
    if (write('lines') && (!old || draftValue(old.lines) !== draftValue(lines.value))) {
      if (lines.value.length > 500) {
        message.warning('每单最多保存 500 行明细，请分单录入');
        return;
      }
      if (!lines.value.length) {
        tab.value = 'lines';
        message.warning('请至少填写一行' + outputTitle);
        return;
      }
      const before = new Map((old?.lines ?? []).map((row) => [row.id, row]));
      const result: Line[] = [];

      const seen = new Set<string>();
      for (const row of lines.value) {
        const prior = row.id ? before.get(row.id) : undefined;
        if (row.salesLineId && (row.sourceLineId || !row.skuId || (!prior && !rowWrite(row, 'salesLineId')))) {
          lineIssue(row, '请复核销售订单行及商品规格，配货来源不能重复关联订单');
          return;
        }
        if (sales.value.length && !sales.value.some((q) => q.value === row.salesLineId && q.skuId === row.skuId && (!q.po || q.po === row.po))) {
          lineIssue(row, '批次规格与所选销售订单行不符');
          return;
        }
        if (!prior && row.sourceLineId && !rowWrite(row, 'sourceLineId')) {
          lineIssue(row, '来源单行授权已变化，请重新选择来源');
          return;
        }

        const keys = config.columns;
        for (const key of keys) {
          const mandatory = key === 'skuId'
            ? !!row.styleId && (!prior || !!prior.skuId || ['styleId', 'color', 'size'].some((field) => prior[field] !== row[field]))
            : required(key);
          if (mandatory && !prior && !rowWrite(row, key)) {
            lineIssue(row, '没有' + names[key] + '填写权限');
            return;
          }
          if (!rowWrite(row, key)) continue;
          if (kind === 'frame' && key === 'barcode' && !prior && generateCodes.value && can('generate') && !text(row[key])?.trim()) {
            payload.generateCodes = true;
            continue;
          }
          if (mandatory && !text(row[key])?.trim()) {
            lineIssue(row, '请填写' + names[key]);
            return;
          }

          const value = text(row[key])?.trim();
          if (!value) continue;
          if (numeric.has(key)) {
            const issue = numberIssue(kind, key, value);
            if (issue) {
              lineIssue(row, names[key] + issue);
              return;
            }
          }
          const max =
            key === 'lineRemark' ? 500
              : row.materialId && ['color', 'spec'].includes(key) ? (kind === 'safety' ? 180 : 200)
              : key === 'scanCode' ? 160 : key === 'colorSeries' ? 180
              : ['batch', 'barcode', 'targetColor', 'targetSpec'].includes(key) ? 200 : 255;
          if (value.length > max) {
            lineIssue(row, names[key] + '最多 ' + max + ' 字');
            return;
          }
        }
        if (!config.sourceKey && (!prior || prior.styleId || prior.materialId) && !!row.styleId === !!row.materialId) {
          lineIssue(row, '请选择面辅料或款号');
          return;
        }
        if (kind === 'safety' && reversedBounds(row)) {
          lineIssue(row, '库存上限不能小于下限');
          return;
        }
        if (kind === 'safety' && (row.styleId || row.materialId) && canView(kind, 'color', row) && (!row.materialId || canView(kind, 'spec', row))) {
          const overlaps = (left: unknown, right: unknown) => !text(left)?.trim() || !text(right)?.trim() || text(left)?.trim() === text(right)?.trim();
          const conflict = lines.value.slice(0, lines.value.indexOf(row)).some(
            (other) => (row.styleId ? row.styleId === other.styleId : row.materialId === other.materialId)
              && overlaps(row.color, other.color) && overlaps(row.spec, other.spec)
          );
          if (conflict) {
            lineIssue(row, '同一商品的颜色和规格范围不能重叠，留空表示全部');
            return;
          }
        }
        const unique = kind === 'frame' || kind === 'roll' || kind === 'otherin' ? text(row.barcode)?.trim() : config.stocktake ? text(row.lotId) : undefined;
        if (unique && seen.has(unique)) {
          lineIssue(row, config.stocktake ? '批次重复' : kind === 'roll' ? '卷号重复' : '条码重复');
          return;
        }
        if (unique) seen.add(unique);
        const patch = changes(
          row,
          prior,
          keys.filter((key) => rowWrite(row, key))
        );
        // 即便新商品恰好用了同名颜色，换商品也必须由用户明确重新填写每一项原维度。
        if (prior && ('styleId' in patch || 'materialId' in patch)) {
          for (const k of ['po', 'color', 'size', 'spec', 'skuId']) {
            if (prior[k] == null) continue;
            if (!rowWrite(prior, k)) {
              lineIssue(row, '更换商品需要' + names[k] + '修改权限');
              return;
            }
            patch[k] = text(row[k])?.trim() || null;
          }
        }
        if (config.stocktake && !prior) {
          if (row.eventMark == null) {
            lineIssue(row, '缺少批次快照，请重新选择批次');
            return;
          }
          patch.eventMark = row.eventMark;
        }
        result.push(patch);
      }
      const overQuota = unallocated.value.find((q) => q.remaining.startsWith('-'));
      if (overQuota) {
        activeSalesId.value = overQuota.value;
        lineIssue(lines.value.find((line) => line.salesLineId === overQuota.value)!, '同一销售订单行的配货合计不能超过 ' + overQuota.available);
        return;
      }
      const overflow = canShowLimit.value && write('quantity') && overSourceLimit(lines.value, sourceLimits.value);
      if (overflow) {
        lineIssue(overflow, '同一' + names.sourceLineId + '的合计超出' + (kind === 'sale' ? '可出库量' : '可退量') + '，请核对或重新选择来源');
        return;
      }
      const missing = rowFields.missing(draft.value, old, () => write('lines'));
      if (missing) {
        tab.value = 'lines';
        reveal(missing.index);
        message.warning(missing.message);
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
  function writeFailed(error: unknown, saving = false) {
    const e = error as { data?: { code?: number }; response?: { status?: number } };
    if ((e?.data?.code == null && e?.response?.status !== 403) || e?.data?.code === 30038 || e?.data?.code === 30004) {
      if (saving) blockSave('保存结果尚未确认，请关闭后从列表核对，勿重复提交。');
      else reset();
      emit('saved');
    }
  }
  async function save() {
    if (proofUploading.value || proofIssue.value || saveIssue.value || picking.value || quote.value || confirm || cartons.value) return false;
    if (!editable.value || !visible.value || busy.value || !isCurrentSession(session) || (!!original.value && !dirty.value)) return false;
    if (pendingScan.value) {
      message.warning('请先带入扫码明细或清空待处理的码');
      return;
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
      let sent = false;
      try {
        if (props.task && kind === 'selfin' && !original.value) {
          // 任务转单时在发送保存请求前再次复核原任务、仓库和当前会话。
          const { data } = await taskApi.receipt(props.task.id, props.task.version);
          if (token !== epoch || !isCurrentSession(session) || data.warehouseId !== draft.value.warehouseId) return;
        }
        const current = () => token === epoch && visible.value && isCurrentSession(session);
        if (!current() || !editable.value) return false;
        const restore = panel.value?.captureScroll?.();
        sent = true;
        const saved = await api.save(body, extra.design.actionConfig());
        const id = saved?.data;
        const previous = original.value;
        const read = () => readSaved({
          id,
          previous,
          current,
          canRead: () => can('query'),
          read: api.detail,
          restore,
          apply: async (record) => {
            if (kind === 'sale' && Array.isArray(body.receiptImages)) {
              // 回读既要匹配版本，也要核对整组主键。不能把旧接口丢失附图误报为成功。
              const ids = storedProofs(record);
              if (!view('receiptImage') || !ids || !sameProofs(ids, body.receiptImages)) return false;
            }
            await extra.load(record.id, record.version, false, undefined, undefined, true);
            if (!current() || !can('query') || !extra.ready.value || extra.problem.value) return false;
            const retained = savedSelection(record.lines ?? []);
            original.value = record;
            draft.value = JSON.parse(JSON.stringify(record));
            // 首次转单的来源额度已被本次保存占用。后续编辑以原单主键重新查批次和可用量。
            sales.value = [];
            activeSalesId.value = undefined;
            sourceLimits.value.clear();
            saveIssue.value = '';
            checked.value = write('lines') ? retained : [];
            initial.value = draftValue(draft.value);
            return true;
          },
          success: '已保存草稿',
        });
        if (!current()) return false;
        const trusted = typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id) &&
          (id.length < 19 || id <= '9223372036854775807') && (!previous || previous.id === id);
        const ok = trusted ? await read() : blockSave();
        if (!current()) return false;
        // 仅以已确认的本单主键重读。原任务核对和写入都不会因重试再执行。
        if (!ok && trusted && can('query')) {
          saveIssue.value = '草稿已保存，暂时无法读取最新详情。可重试读取或关闭后核对。';
          const retry = async () => {
            if (retryRead.value !== retry || !current() || busy.value || !saveIssue.value || !can('query')) return;
            busy.value = true;
            try {
              if (await read() && current()) {
                retryRead.value = undefined;
                emit('saved', id);
              }
            } finally {
              if (token === epoch) busy.value = false;
            }
          };
          retryRead.value = retry;
        }
        emit('saved', ok ? original.value?.id : undefined);
        return ok;
      } catch (error) {
        if (sent && token === epoch && isCurrentSession(session)) writeFailed(error, true);
        return false;
      }
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  async function transition(key: string) {
    const row = original.value;
    if (saveIssue.value || !row || !allowed(kind, row, key) || !canReviewProofs(key) || dirty.value || busy.value) return;
    const token = epoch;
    const { id, version } = row;
    const current = () => token === epoch && isCurrentSession(session) && visible.value && !dirty.value && !saveIssue.value
      && original.value?.id === id && original.value?.version === version && allowed(kind, original.value, key);
    let impact: string | undefined;
    if (kind === 'transfer' && key === 'reverse') {
      if (confirm || !current()) return;
      busy.value = true;
      try {
        impact = await reverseImpact([{ ...row }], current);
      } catch {
        if (token === epoch && isCurrentSession(session)) message.error(impactUnavailable);
        return;
      } finally {
        if (token === epoch) busy.value = false;
      }
      if (!current()) return;
    }
    ask(
      '确认' + actions[key] + '「' + title.value + '」？' +
        (key === 'close' ? '将释放未转销售的预占量。' : key === 'reopen' ? '将重新校验库存并预占未转数量。' : ''),
      async () => {
        if (!current() || !canReviewProofs(key) || (kind === 'transfer' && key === 'reverse' && !impact)) return;
        busy.value = true;
        try {
          await api.transition(key, row);
          if (token !== epoch || !isCurrentSession(session)) return;
          message.success('已' + actions[key]);
          reset();
          emit('saved');
        } catch (error) {
          if (token === epoch && isCurrentSession(session)) writeFailed(error);
        } finally {
          if (token === epoch) busy.value = false;
        }
      },
      ['void', 'delete', 'reverse', 'close'].includes(key),
      impact
    );
  }
  watch(
    () => [
      user.loginStamp,
      user.permissionsReady,
      user.permissionVersion,
      user.fieldPermissionMap,
      can('query'),
      ...config.headers.map(view),
      ...config.columns.map(view),
    ],
    reset
  );
  onBeforeUnmount(reset);
  defineExpose({ visible, busy, open, requestClose, close: requestClose });
</script>
<style scoped lang="less">
  :global(.record-panel.stock-panel .record-panel-body) {
    background: var(--di-canvas);
  }
  :global(.record-panel.stock-panel .record-panel-footer) {
    height: auto;
    min-height: 56px;
    max-height: max(112px, 36dvh);
    overflow: auto;
    padding-block: 9px;
  }
  .stock-sheet {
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
  .suggestion {
    max-width: 100%;
    height: auto;
    white-space: normal;
    overflow-wrap: anywhere;
    text-align: left;
    padding-inline: 0;
  }
  .scanner {
    margin-bottom: 10px;
  }
  .scanner > p.summary {
    margin-top: 8px;
  }
  .order-price {
    margin-top: 4px;
    overflow-wrap: anywhere;
    white-space: normal;
    button {
      padding-inline: 0;
    }
  }
  .choose-price {
    display: block;
    margin-top: 6px;
    padding-inline: 0;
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
    .remark,
    .sale-images {
      grid-column: 1/-1;
    }
    .proof-note {
      font-size: 12px;
      color: var(--ant-color-text-secondary);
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
  @supports (scrollbar-gutter: stable) {
    .work :deep(.ant-table-body) {
      scrollbar-gutter: stable;
      overflow-y: auto !important;
    }
  }
  .stock-actions {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
    justify-content: space-between;
    width: 100%;
    min-height: 36px;
    padding-block: 2px;
    .ant-space {
      min-width: 0;
    }
  }
  .summary strong {
    color: var(--di-text);
  }
  .stock-sheet :deep(.archive-summary) {
    background: var(--di-surface);
  }
  @container (max-width:540px) {
    .header-grid {
      grid-template-columns: repeat(auto-fit, minmax(min(168px, 100%), 1fr));
    }
  }
  .item-label {
    font-weight: 500;
    overflow-wrap: anywhere;
  }
  .loss {
    color: var(--ant-color-error);
  }
  .gain {
    color: var(--ant-color-success);
  }
</style>
