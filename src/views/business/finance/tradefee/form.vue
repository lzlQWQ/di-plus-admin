<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    :title="draft.number || '进出口发票与费用申请'"
    :initial-dock-width="lines && draft.itemized ? 1320 : lines || savedBatch ? 1240 : undefined"
    :busy="busy || uploading"
    :navigation="old && old.id === props.currentId ? props.navigation : undefined"
    :dirty="dirty"
    :draft="{ ...draft, extensions: extra.design.values.value }"
    :change-labels="labels"
    :tracking-ready="extra.ready.value"
    :save-changes="editable && !itemsBlocked && !submitIssue ? save : undefined"
    @close="close"
  >
    <a-alert v-if="savedProblem" type="warning" show-icon :message="savedProblem" />
    <div v-else class="trade-sheet">
      <RecordSection title="单据信息">
        <template #meta
          ><a-tag v-if="view('status') && draft.status" :color="draft.status === '已作废' ? 'default' : 'processing'">{{ draft.status }}</a-tag></template
        >
        <a-alert v-if="savedBatch" type="info" show-icon :message="'本次分摊生成 ' + savedBatch + ' 张费用单，当前显示首张。后续修改仅对当前费用单生效。'" />
        <a-alert v-if="itemsBlocked" type="warning" show-icon message="当前无法查看完整的分行计价明细，请核对客户、出库、币种及票价权限后重新打开" />
        <a-form layout="vertical" :model="draft" :disabled="locked">
          <a-row :gutter="16">
            <a-col v-if="view('kind')" :xs="24" :md="12" :xl="8">
              <a-form-item label="业务类型" required>
                <a-select :value="draft.kind" :disabled="locked || !!old || !write('kind')" @change="changeKind">
                  <a-select-option v-for="kind in allowedKinds" :key="kind" :value="kind">{{ kind }}</a-select-option>
                </a-select>
              </a-form-item>
            </a-col>
            <a-col v-if="invoice && canInvoice" :xs="24" :md="12" :xl="16">
              <a-form-item label="开票方式">
                <a-radio-group :value="invoiceMode" :disabled="locked" @change="changeInvoiceMode">
                  <a-radio-button value="single">单行开票</a-radio-button>
                  <a-radio-button value="merged" :disabled="!showUnit">多行合票</a-radio-button>
                  <a-radio-button value="itemized" :disabled="!itemAccess">分行计价</a-radio-button>
                </a-radio-group>
                <div v-if="!showUnit" class="note">合票和分行计价需查看出库单位</div>
                <div v-else-if="!itemAccess" class="note">分行计价需查看客户、出库日期、币种和开票金额</div>
                <div v-else-if="draft.itemized" class="note">可跨出库单，同客户、同币种、同单位，逐行填写申报价。</div>
                <div v-else-if="draft.invoiceLines" class="note">同一出库单、同单位、同出库价，统一填写申报价。</div>
              </a-form-item>
            </a-col>
            <a-col v-if="canAllocate" :xs="24" :md="12" :xl="8">
              <a-form-item label="费用归属">
                <a-radio-group :value="!!draft.allocations" :disabled="locked" @change="changeMode">
                  <a-radio-button :value="false">单批入库</a-radio-button>
                  <a-radio-button :value="true" :disabled="!!draft.attachments?.length">多批按体积分摊</a-radio-button>
                </a-radio-group>
              </a-form-item>
            </a-col>
            <a-col
              v-if="
                !draft.itemized && !draft.invoiceLines && !draft.allocations && (draft.kind !== '费用申请' || canWorkshop) && view('sourceNumber') && view('sourceId')
              "
              :xs="24"
              :md="12"
              :xl="8"
            >
              <a-form-item
                :label="invoice ? '销售出库单' : draft.kind === '费用申请' ? '车间检验任务' : '采购入库单'"
                :required="draft.kind !== '费用申请'"
              >
                <a-input-group compact>
                  <a-input
                    :value="draft.sourceNumber"
                    readonly
                    :style="{ width: old ? '100%' : 'calc(100% - 112px)' }"
                    :placeholder="draft.kind === '费用申请' ? '可选车间检验任务' : '请选择已过账来源'"
                  />
                  <a-button v-if="sourceAccess" :disabled="locked" @click="openSource">{{
                    invoice ? '选择待开票' : draft.kind === '费用申请' ? '选择检验单' : '选择入库单'
                  }}</a-button>
                </a-input-group>
                <ReferenceValues v-if="origin" v-bind="origin" :id="draft.sourceId" :enabled="originVisible" />
              </a-form-item>
            </a-col>
            <a-col v-if="!draft.itemized && !draft.invoiceLines && !draft.allocations && view('goods') && draft.kind !== '费用申请'" :xs="24" :md="12" :xl="8"
              ><a-form-item label="货品或批次">{{ draft.goods || '—' }}</a-form-item></a-col
            >
            <template v-if="draft.allocations || draft.allocationNumber || draft.voyage">
              <a-col v-if="view('voyage')" :xs="24" :md="12" :xl="8">
                <a-form-item label="船名航次或航班" required>
                  <a-input v-if="canAllocate" v-model:value.trim="draft.voyage" :maxlength="100" />
                  <span v-else>{{ draft.voyage || '—' }}</span>
                </a-form-item>
              </a-col>
              <a-col v-if="view('departurePortId')" :xs="24" :md="12" :xl="8">
                <a-form-item label="起运港" required>
                  <CommonSelect v-if="canAllocate" v-model:value="draft.departurePortId" :disabled="locked" type="basicTrade" :params="{ tradeKind: '港口' }" />
                  <span v-else>{{ draft.departurePortName || '—' }}</span>
                  <ReferenceValues v-if="!canAllocate" source="basicTrade" label="起运港" :id="draft.departurePortId" :enabled="tradeVisible" />
                </a-form-item>
              </a-col>
              <a-col v-if="view('arrivalPortId')" :xs="24" :md="12" :xl="8">
                <a-form-item label="到达港" required>
                  <CommonSelect v-if="canAllocate" v-model:value="draft.arrivalPortId" :disabled="locked" type="basicTrade" :params="{ tradeKind: '港口' }" />
                  <span v-else>{{ draft.arrivalPortName || '—' }}</span>
                  <ReferenceValues v-if="!canAllocate" source="basicTrade" label="到达港" :id="draft.arrivalPortId" :enabled="tradeVisible" />
                </a-form-item>
              </a-col>
              <a-col v-if="draft.allocationNumber && view('allocationNumber')" :xs="24" :md="12" :xl="8">
                <a-form-item label="分摊批号">{{ draft.allocationNumber }}</a-form-item>
              </a-col>
            </template>
            <a-col v-for="key in info" :key="key" :xs="12" :md="8" :xl="6">
              <a-form-item :label="labels[key]">{{ displayDecimal(key === 'amount' && headerPreview ? headerPreview.amount : draft[key]) }}</a-form-item>
            </a-col>
            <a-col v-if="invoice && !draft.itemized && view('declarePrice')" :xs="12" :md="8" :xl="6">
              <a-form-item required label="申报价">
                <a-input-number
                  v-model:value="draft.declarePrice"
                  :disabled="locked || !write('declarePrice')"
                  :formatter="decimalInput"
                  :string-mode="true"
                  :min="0"
                  class="full"
                />
                <div v-if="headerPreview?.issue && (!draft.invoiceLines || draft.invoiceLines.length >= 2)" class="note">{{ headerPreview.issue }}</div>
              </a-form-item>
            </a-col>
            <a-col v-if="invoice && !itemsBlocked && view('verified') && old" :xs="12" :md="8" :xl="6"
              ><a-form-item label="核价">{{ verification }}</a-form-item></a-col
            >
            <a-col v-if="view('feeName') && view('feeId')" :xs="24" :md="12" :xl="8">
              <a-form-item :required="!invoice" :label="feeLabel">
                <CommonSelect
                  v-if="write('feeId') && canFee"
                  v-model:value="draft.feeId"
                  :disabled="locked"
                  type="basicTrade"
                  :params="{ tradeKind: feeLabel }"
                  allow-clear
                  :historical-labels="old?.feeId && old.feeName ? { [old.feeId]: old.feeName } : {}"
                  :placeholder="'请选择' + feeLabel"
                />
                <span v-else>{{ draft.feeName || '—' }}</span>
                <ReferenceValues v-if="!write('feeId') || !canFee" source="basicTrade" label="费用项目" :id="draft.feeId" :enabled="tradeVisible" />
              </a-form-item>
            </a-col>
            <a-col v-if="view('feeAmount')" :xs="24" :md="12" :xl="8">
              <a-form-item :required="!invoice || !!draft.feeId" :label="draft.allocations ? '分摊前总额' : '费用金额'">
                <a-input-number
                  v-model:value="draft.feeAmount"
                  :disabled="locked || !write('feeAmount') || !canFee"
                  :formatter="decimalInput"
                  :precision="2"
                  :string-mode="true"
                  class="full"
                  :min="0"
                />
              </a-form-item>
            </a-col>
          </a-row>
        </a-form>
        <SourceLines
          v-if="lines"
          ref="lineTable"
          :key="draft.kind + invoiceMode"
          :rows="lines"
          :invoice="invoice"
          :show-unit="showUnit"
          :readonly="!sourceAccess || !!submitIssue"
          :busy="locked || sourceOpen || !!pendingChange"
          :shares="shares"
          :itemized="itemPreview"
          :edit-price="write('declarePrice')"
          :edit-remark="write('remark')"
          :show-remark="view('remark')"
          @add="openSource"
          @remove="removeSources"
          @volume="setVolume"
          @edit="setItem"
        />
        <a-form layout="vertical" :class="{ evidence: lines }" :model="draft" :disabled="locked">
          <a-row :gutter="16">
            <a-col v-if="view('voucher')" :xs="24" :md="12" :xl="8">
              <a-form-item label="凭证编号"
                ><a-input
                  v-model:value.trim="draft.voucher"
                  :maxlength="100"
                  :disabled="locked || !write('voucher')"
                  :placeholder="draft.kind === '费用申请' ? '确认申请前请填写凭证编号' : '凭证编号'"
              /></a-form-item>
            </a-col>
            <a-col v-if="!draft.allocations && view('attachments')" :span="24">
              <a-form-item label="凭据附件">
                <a-space wrap>
                  <div v-for="file in draft.attachments" :key="file.id">
                    <FilePreview :file-list="[file]" :content-reader="preview" />
                    <a-button type="link" @click="download(file)">下载</a-button>
                    <a-button v-if="write('attachments')" :disabled="locked" type="link" danger @click="remove(file)">移除</a-button>
                  </div>
                  <FileUpload
                    v-if="write('attachments') && user.hasPermission('support:file:upload') && (draft.attachments?.length ?? 0) < 10"
                    single-slot
                    list-type="text"
                    :upload-handler="upload"
                    accept=".jpg,.jpeg,.png,.webp"
                    :max-size="10"
                    :max-upload-size="1"
                    :disabled="locked"
                    button-text="上传凭据图片"
                  />
                </a-space>
              </a-form-item>
            </a-col>
            <a-col v-if="view('remark')" :xs="24">
              <a-form-item label="事由" :required="draft.kind === '费用申请'"
                ><a-textarea
                  v-model:value="draft.remark"
                  :disabled="locked || !write('remark')"
                  :maxlength="500"
                  :auto-size="{ minRows: 2, maxRows: 5 }"
                  :placeholder="draft.itemized ? '填写整张发票的事由，价差请在对应行说明' : invoice ? '申报价与原价不同时请填写差异说明' : '填写申请事由'"
              /></a-form-item>
            </a-col>
            <ImportOrigin v-if="visible && old && old.kind === '进口费用' && can('query') && view('kind')" :fee-id="old.id" />
            <a-col v-if="view('expenseNumber') && draft.expenseNumber" :span="24">
              <a-form-item label="关联异常费用单">
                {{ draft.expenseNumber }}
                <ReferenceValues source="financePayableexpense" label="异常费用" :id="draft.expenseId" :enabled="can('query') && canReadExpense()" />
              </a-form-item>
            </a-col>
            <a-col v-if="view('reason') && draft.reason" :span="24"><a-alert :message="'退回原因 ' + draft.reason" type="warning" show-icon /></a-col>
          </a-row>
          <InlineFields :disabled="!editable || locked" :unsaved="dirty || locked" />
        </a-form>
      </RecordSection>
    </div>
    <template #footer>
      <a-alert v-if="submitIssue" type="warning" show-icon :message="submitIssue" />
      <a-space wrap>
        <a-button :disabled="busy" @click="requestClose">{{ submitIssue || savedProblem || (old && !dirty) ? '关闭' : '取消' }}</a-button>
        <a-button v-if="savedProblem && receipt && can('query')" :loading="busy" @click="retryRead">重新读取</a-button>
        <a-button v-if="editable" type="primary" :disabled="!!submitIssue || uploading || itemsBlocked || (!!old && !dirty)" :loading="busy" @click="save">保存</a-button>
        <a-button
          v-for="action in operations"
          :key="action"
          :disabled="locked || dirty"
          :danger="['void', 'reject'].includes(action)"
          @click="openReview(action)"
          >{{ actions[action] }}</a-button
        >
      </a-space>
    </template>
    <SourcePicker
      v-if="sourceOpen && sourceAccess && draft.kind"
      :key="draft.kind"
      :kind="draft.kind"
      :existing="lines"
      :itemized="draft.itemized"
      :show-unit="showUnit"
      @choose="chooseSources"
      @cancel="sourceOpen = false"
    />
    <a-modal
      v-if="pendingChange"
      :open="true"
      title="确认切换"
      @cancel="pendingChange = undefined"
    >
      <p>切换后会清除已选来源和相关录入。确定切换吗？</p>
      <template #footer>
        <div class="foot">
          <a-space>
            <a-button ref="cancelSwitch" @click="pendingChange = undefined">取消</a-button>
            <a-button type="primary" @click="confirmChange">确定切换</a-button>
          </a-space>
        </div>
      </template>
    </a-modal>
    <a-modal :open="!!review" :title="review ? actions[review] : ''" :closable="!busy" :mask-closable="false" @cancel="review = undefined">
      <p>{{ reviewText }}</p>
      <a-textarea v-if="review === 'reject'" v-model:value="operation.reason" placeholder="请填写退回原因" :maxlength="300" />
      <a-form v-if="showTransfer" layout="vertical" :model="operation">
        <a-form-item label="供应商"
          ><CommonSelect
            v-model:value="operation.partnerId"
            type="finance"
            :params="{ financeKind: 'payableexpense', financeField: 'partnerId', partnerType: 'SUPPLIER' }"
            remote-search
            :historical-labels="{}"
        /></a-form-item>
        <a-form-item label="币种"
          ><CommonSelect
            v-model:value="operation.currencyId"
            type="finance"
            :params="{ financeKind: 'payableexpense', financeField: 'currencyId' }"
            remote-search
            :historical-labels="{}"
        /></a-form-item>
        <a-form-item label="汇率"
          ><a-input-number v-model:value="operation.exchangeRate" :string-mode="true" :precision="6" :min="0" :formatter="decimalInput"
        /></a-form-item>
        <a-form-item label="科目"
          ><CommonSelect
            v-model:value="operation.subjectId"
            type="finance"
            :params="{ financeKind: 'payableexpense', financeField: 'subjectId' }"
            remote-search
            :historical-labels="{}"
        /></a-form-item>
      </a-form>
      <template #footer>
        <div class="foot">
          <a-space
            ><a-button :disabled="busy" @click="review = undefined">取消</a-button
            ><a-button type="primary" :loading="busy" @click="execute">确定</a-button></a-space
          >
        </div>
      </template>
    </a-modal>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, nextTick, ref, watch, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { compareNumber, displayDecimal, decimalInput } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { evidenceIssue } from '/@/api/business/finance/finance-model';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import SourceLines from '/@/views/business/finance/tradefee/components/source-lines.vue';
  import ImportOrigin from '/@/views/business/finance/importbill/components/import-origin.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { canReadExpense, canReadTrade, tradeOrigin } from './components/trade-references';
  import SourcePicker from '/@/views/business/finance/tradefee/components/source-picker.vue';
  import { batchIssue, invoiceQuantityIssue, sourceIssue, sourceKey, sourceLimit } from '/@/views/business/finance/tradefee/components/source-selection';
  import { itemWriteIssue, previewHeader, previewInvoice } from '/@/views/business/finance/tradefee/components/invoice-items';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { tradeFeeApi as api } from '/@/api/business/finance/tradefee/tradefee-api';
  import {
    kinds,
    available,
    actions,
    labels,
    patch,
    previewAllocation,
    combinedQuantity,
    type Review,
    type FeeRow,
    type FeeSource,
    type InvoiceItem,
    type FeeReview,
  } from '/@/api/business/finance/tradefee/tradefee-model';

  const props = defineProps<{ navigation?: RecordNavigation; currentId?: Id }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore();
  const extra = useInlineFields('financeTradeFee');
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const uploading = ref(false);
  const visible = ref(false),
    busy = ref(false),
    sourceOpen = ref(false);
  const old = ref<FeeRow>(),
    draft = ref<Partial<FeeRow>>({});
  const initial = ref('');
  const submitIssue = ref('');
  const savedProblem = ref('');
  const savedBatch = ref(0);
  type Receipt = { id: Id; previous?: number; kind?: string; itemized: boolean };
  const receipt = ref<Receipt>();
  const recordId = computed(() => visible.value ? old.value?.id : undefined);
  const locked = computed(() => busy.value || uploading.value || !!submitIssue.value || !!savedProblem.value);
  const review = ref<Review>();
  const operation = ref<Partial<FeeReview>>({});
  const can = (key: string) => user.permissionsReady && user.hasPermission('finance:tradefee:' + key);
  const view = (key: string) => user.canViewField('financeTradeFee', key);
  const lineTable = ref<InstanceType<typeof SourceLines>>();
  const pendingChange = ref<() => void>();
  const cancelSwitch = ref<{ focus?: () => void }>();
  watch(cancelSwitch, (el) => el?.focus?.(), { flush: 'post' });
  const fields = (resource: string, keys: string[]) => keys.every((key) => user.canViewField(resource, key));
  const showUnit = computed(() => user.canViewField('stockSale', 'unit'));
  const saleAccess = computed(() =>
    user.hasPermission('stock:sale:query') &&
    fields('stockSale', ['status', 'number', 'warehouseId', 'customerId', 'lines', 'quantity', 'price', 'lotId', 'skuId', 'styleId'])
  );
  const itemAccess = computed(() =>
    saleAccess.value && showUnit.value && fields('stockSale', ['date']) &&
    user.hasPermission('customer:archive:query') && fields('customer', ['name']) &&
    user.hasPermission('basic:currency:query') && fields('basicCurrency', ['code', 'name', 'baseFlag', 'standardId', 'beginDate', 'endDate']) &&
    ['sourceId', 'sourceLineId', 'goods', 'sourceNumber', 'quantity', 'price', 'declarePrice', 'amount'].every(view)
  );
  function unavailableItems(row: Partial<FeeRow>, saved: boolean) {
    if (!row.itemized) return false;
    if (!itemAccess.value) return true;
    if (!saved) return !can('source') || !['sourceId', 'sourceLineId'].every((key) => user.canEditField('financeTradeFeeCreate', key));
    // 旧单来源不可见时，不得退回单行界面或在空清单上继续核价、改价。
    return !row.invoiceItems || row.invoiceItems.length < 2 || !!batchIssue(row.invoiceItems, true, true) ||
      row.invoiceItems.some((item) => !item.declarePrice || !item.amount);
  }
  const itemsBlocked = computed(() => unavailableItems(old.value ?? draft.value, !!old.value));
  const inboundAccess = computed(() =>
    ['supply:inbound:query', 'supply:inbound:inventory', 'basic:warehouse:query'].every((key) => user.hasPermission(key)) &&
    fields('basicWarehouse', ['code', 'name']) && fields('supplyInbound', ['number', 'status', 'quantity', 'batch', 'warehouseId', 'materialId'])
  );
  const canWorkshop = computed(() =>
    user.hasPermission('quality:workshop:query') && fields('qualityWorkshop', ['status', 'number', 'inspectionQty']) &&
    view('quantity') && (old.value ? !!draft.value.sourceId : can('source') && write('sourceId'))
  );
  const canFee = computed(canReadTrade);
  const tradeVisible = computed(() => visible.value && can('query') && canFee.value && view('feeName') && view('feeId'));
  const origin = computed(() => tradeOrigin(draft.value.kind));
  const originVisible = computed(() => visible.value && can('query') && !savedProblem.value && ['kind', 'sourceId', 'sourceNumber', 'quantity'].every(view)
    && (draft.value.kind === '费用申请' ? canWorkshop.value : view('goods') && (draft.value.kind === '出口发票'
      ? saleAccess.value && view('sourceLineId') && view('price') : draft.value.kind === '进口费用' && inboundAccess.value)));
  const dirty = computed(() => visible.value && !savedProblem.value && (initial.value !== draftValue(draft.value) || extra.dirty.value));
  const itemChanges = computed(() => old.value?.itemized && draftValue(old.value.invoiceItems) !== draftValue(draft.value.invoiceItems));
  const verification = computed(() => {
    if (itemChanges.value) return '保存后待核价';
    if (draft.value.verified == null) return '—';
    if (draft.value.status === '已作废') return draft.value.verified ? '作废前已核价' : '作废前未核价';
    return draft.value.verified ? '已核价' : '待核价';
  });
  function canEdit(row?: FeeRow) {
    return can('query') && view('status') && view('kind') &&
      (row ? !unavailableItems(row, true) && can('update') && ['草稿', '已退回'].includes(row.status ?? '') : can('add'));
  }
  const editable = computed(() => !savedProblem.value && canEdit(old.value));
  const write = (key: string) =>
    editable.value &&
    view(key) &&
    user.canEditField(old.value ? 'financeTradeFee' : 'financeTradeFeeCreate', key) &&
    (!old.value?.allocationNumber || !['feeId', 'feeAmount'].includes(key)) &&
    (key !== 'declarePrice' || !old.value || can('refresh'));
  const canInvoice = computed(() => !old.value && saleAccess.value && can('source') && write('sourceId') && write('sourceLineId') &&
    ['sourceNumber', 'goods', 'quantity', 'price', 'declarePrice'].every(view));
  const canImport = computed(() => !old.value && inboundAccess.value && can('source') && write('sourceId') &&
    ['sourceNumber', 'goods', 'quantity'].every(view));
  const canAllocate = computed(
    () =>
      !old.value &&
      draft.value.kind === '进口费用' &&
      canImport.value &&
      canFee.value &&
      ['sourceId', 'voyage', 'departurePortId', 'arrivalPortId', 'volume', 'feeId', 'feeAmount'].every(write) &&
      ['totalVolume', 'allocationNumber', 'allocationTotal', 'number', 'sourceNumber', 'goods', 'quantity'].every(view)
  );
  const shares = computed(() => previewAllocation(draft.value));
  const allowedKinds = computed(() =>
    old.value
      ? [old.value.kind ?? '']
      : kinds.filter((kind) => {
          if (kind === '出口发票') return canInvoice.value;
          if (!canFee.value || !write('feeId') || !write('feeAmount') || !view('feeName')) return false;
          return kind === '进口费用' ? canImport.value : write('remark');
        })
  );
  const invoice = computed(() => draft.value.kind === '出口发票');
  const invoiceMode = computed(() => draft.value.itemized ? 'itemized' : draft.value.invoiceLines ? 'merged' : 'single');
  const sourceAccess = computed(() => {
    if (old.value || !view('sourceNumber') || !write('sourceId') || !can('source')) return false;
    if (invoice.value) return canInvoice.value && (draft.value.itemized ? itemAccess.value : !draft.value.invoiceLines || showUnit.value);
    if (draft.value.kind === '进口费用') return draft.value.allocations ? canAllocate.value : canImport.value;
    return draft.value.kind === '费用申请' && canWorkshop.value;
  });
  const lines = computed(() => {
    if (invoice.value && draft.value.itemized) return !itemsBlocked.value && (old.value || sourceAccess.value) ? draft.value.invoiceItems : undefined;
    if (invoice.value && saleAccess.value && showUnit.value &&
      ['sourceId', 'sourceLineId', 'goods', 'sourceNumber', 'quantity', 'price'].every(view)) return draft.value.invoiceLines;
    return canAllocate.value ? draft.value.allocations : undefined;
  });
  const itemPreview = computed(() => draft.value.itemized && lines.value
    ? previewInvoice(lines.value, view('remark'), old.value?.invoiceItems) : undefined);
  const headerPreview = computed(() =>
    invoice.value && !draft.value.itemized && draft.value.sourceId &&
    ['quantity', 'price', 'declarePrice', 'amount'].every(view) && saleAccess.value &&
    (!old.value || (write('declarePrice') && compareNumber(old.value.declarePrice, draft.value.declarePrice) !== 0))
      ? previewHeader(draft.value, old.value) : undefined
  );
  const info = computed(() =>
    (['quantity', 'price', 'amount', 'volume', 'totalVolume', 'allocationTotal'] as const).filter(
      (k) =>
        !draft.value.itemized && view(k) &&
        (['volume', 'totalVolume', 'allocationTotal'].includes(k)
          ? draft.value[k] != null
          : invoice.value || (k === 'quantity' && !!draft.value.sourceId))
    )
  );
  const feeLabel = computed(() => (invoice.value ? '出口费用' : draft.value.kind === '进口费用' ? '进口费用' : '外贸费用'));
  const transferAccess = computed(
    () =>
      can('convert') &&
      user.hasPermission('finance:payableexpense:query') &&
      user.hasPermission('finance:payableexpense:add') &&
      ['partnerId', 'currencyId', 'subjectId', 'exchangeRate', 'amount', 'reason', 'date', 'partnerType', 'lines'].every(
        (k) => user.canViewField('financePayableexpense', k) && user.canEditField('financePayableexpenseCreate', k)
      )
  );
  const operations = computed(() =>
    old.value && view('kind') && view('status') && !itemsBlocked.value &&
    (!invoice.value || ['verified', 'declarePrice', 'amount'].every(view))
      ? available(old.value).filter(
          (k) =>
            can(k) &&
            (k !== 'reject' || (user.canEditField('financeTradeFee', 'reason') && (old.value?.status !== '已审核' || can('finance')))) &&
            (k !== 'refresh' || user.canEditField('financeTradeFee', 'declarePrice')) &&
            (k !== 'convert' || transferAccess.value)
        )
      : []
  );
  const showTransfer = computed(
    () => transferAccess.value && (review.value === 'convert' || (review.value === 'approve' && invoice.value && !!draft.value.feeId))
  );
  const reviewText = computed(() => {
    if (review.value === 'convert') return '按当前费用金额生成一张应付异常费用草稿。';
    if (review.value === 'approve' && invoice.value && draft.value.feeId) return '公司开启审核转费用时，请一并填写目标资料。仅生成应付异常费用草稿。';
    if (review.value === 'refresh') return draft.value.itemized
      ? '将以各自出库价覆盖全部货品行的申报价，手工改价会丢失，整张票需要重新核价。'
      : '将以原出库单价覆盖申报价，需要重新核价。';
    if (review.value === 'verify' && itemPreview.value) {
      return '确定核价全部 ' + lines.value!.length + ' 行，合计 ' + itemPreview.value.total + ' ' + lines.value![0].currencyCode + '？';
    }
    if (review.value?.startsWith('un') && draft.value.expenseId) return '将一并作废尚未修改的异常费用草稿。已处理的目标单据需先撤销。';
    return review.value ? '确定' + actions[review.value] + '当前单据？' : '';
  });
  let session = captureSession(), epoch = 0;
  function ready() {
    return visible.value && isCurrentSession(session) && !locked.value && !old.value && !pendingChange.value;
  }
  function changing(apply: () => void, changeFee = false) {
    if (!ready() || sourceOpen.value) return;
    const row = draft.value;
    if (row.sourceId || row.allocations?.length || row.invoiceItems?.length || row.voyage || row.arrivalPortId || row.departurePortId ||
      row.declarePrice || (changeFee && (row.feeId || row.feeAmount))) pendingChange.value = apply;
    else apply();
  }
  function confirmChange() {
    const change = pendingChange.value;
    pendingChange.value = undefined;
    if (change && ready() && !sourceOpen.value) change();
  }
  function changeInvoiceMode(event: { target: { value: string } }) {
    const mode = event.target.value;
    if (!['single', 'merged', 'itemized'].includes(mode) || mode === invoiceMode.value) return;
    changing(() => {
      if (!invoice.value || !canInvoice.value || (mode === 'merged' && !showUnit.value) || (mode === 'itemized' && !itemAccess.value)) return;
      const { kind, feeId, feeAmount, voucher, remark, attachments } = draft.value;
      draft.value = { kind, feeId, feeAmount, voucher, remark, attachments };
      if (mode === 'merged') draft.value.invoiceLines = [];
      if (mode === 'itemized') Object.assign(draft.value, { itemized: true, invoiceItems: [] });
    });
  }
  function changeMode() {
    changing(() => {
      const { kind, feeId, feeAmount, voucher, remark, attachments, allocations } = draft.value;
      if (!canAllocate.value || attachments?.length) return;
      draft.value = { kind, feeId, feeAmount, voucher, remark, allocations: allocations ? undefined : [] };
    });
  }
  async function upload(file: File) {
    if (
      !visible.value ||
      locked.value ||
      !write('attachments') ||
      !isCurrentSession(session) ||
      !user.hasPermission('support:file:upload')
    )
      return;
    const issue = evidenceIssue(file);
    if (issue) {
      message.warning(issue);
      return;
    }
    const token = epoch;
    uploading.value = true;
    try {
      const saved = await api.upload(file, old.value?.id);
      if (token !== epoch || !isCurrentSession(session) || !write('attachments')) return;
      if (!saved?.id) throw new Error('上传结果缺少文件标识');
      draft.value.attachments = [...(draft.value.attachments ?? []), saved];
    } finally {
      if (token === epoch) uploading.value = false;
    }
  }
  function allowedFile(file: UploadPreviewFile) {
    return visible.value && isCurrentSession(session) && view('attachments') && draft.value.attachments?.some((item) => item.id === file.id);
  }
  async function preview(file: UploadPreviewFile) {
    if (!file.id || !allowedFile(file)) throw new Error('请重新打开凭据');
    return api.preview(file.id, old.value?.id);
  }
  async function download(file: UploadPreviewFile) {
    if (file.id && allowedFile(file)) await api.download(file.id, old.value?.id);
  }
  function remove(file: UploadPreviewFile) {
    if (!locked.value && write('attachments') && allowedFile(file)) {
      draft.value.attachments = draft.value.attachments?.filter((item) => item.id !== file.id);
    }
  }
  function changeKind(kind: string) {
    if (kind === draft.value.kind) return;
    changing(() => {
      if (!write('kind') || !allowedKinds.value.includes(kind)) return;
      draft.value = { kind, remark: draft.value.remark, voucher: draft.value.voucher, attachments: draft.value.attachments };
    }, true);
  }
  function close() {
    ++epoch;
    extra.discardLoad();
    extra.design.reset({}, false);
    pendingChange.value = undefined;
    visible.value = false;
    submitIssue.value = '';
    savedProblem.value = '';
    savedBatch.value = 0;
    receipt.value = undefined;
    initial.value = '';
    busy.value = false;
    uploading.value = false;
    sourceOpen.value = false;
    review.value = undefined;
    old.value = undefined;
    draft.value = {};
    operation.value = {};
  }
  async function requestClose() {
    return !visible.value || !!(await panel.value?.requestClose());
  }
  function fillDraft(row?: FeeRow) {
    old.value = row;
    draft.value = row ? { ...row, ...(row.itemized && row.invoiceItems ? { invoiceItems: row.invoiceItems.map((item) => ({ ...item })) } : {}) }
      : { kind: allowedKinds.value[0] };
    initial.value = draftValue(draft.value);
  }
  async function showModal(id?: Id) {
    if (busy.value || !can('query') || (visible.value && !(await requestClose()))) return;
    const token = ++epoch;
    session = captureSession();
    busy.value = true;
    try {
      const row = id ? await api.detail(id) : undefined;
      if (token !== epoch || !isCurrentSession(session)) return;
      if (id && (!row || row.id !== id)) {
        message.warning('单据与当前选择不符，请刷新列表');
        return;
      }
      if (!id && (!write('kind') || !allowedKinds.value.length)) {
        message.warning('缺少业务类型、来源或费用项目的新增权限，请先核对授权');
        return;
      }
      await extra.load(row?.id, row?.version, false, row, canEdit(row));
      if (token !== epoch || !isCurrentSession(session)) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '页面配置未就绪');
        return;
      }
      fillDraft(row);
      visible.value = true;
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function openSource() {
    if (!ready() || !sourceAccess.value || (lines.value?.length ?? 0) >= sourceLimit) return;
    sourceOpen.value = true;
  }
  function chooseSources(rows: FeeSource[]) {
    if (!ready() || !sourceOpen.value || !sourceAccess.value || !rows.length) return;
    sourceOpen.value = false;
    const existing = lines.value;
    const first = rows[0];
    const issue = existing ? batchIssue([...existing, ...rows], invoice.value, draft.value.itemized)
      : rows.length !== 1 ? '请仅选择一条来源' : sourceIssue(first, invoice.value);
    if (issue) return message.warning(issue);
    if (draft.value.allocations) {
      if (canAllocate.value) draft.value.allocations.push(...rows.map((row) => ({ ...row })));
    } else if (draft.value.itemized && draft.value.invoiceItems) {
      draft.value.invoiceItems.push(...rows.map((row) => ({ ...row, declarePrice: row.price })));
    } else if (draft.value.invoiceLines) {
      const items = draft.value.invoiceLines;
      if (!items.length) Object.assign(draft.value, {
        sourceId: first.sourceId, sourceVersion: first.sourceVersion, price: first.price, declarePrice: first.price,
      });
      items.push(...rows.map((row) => ({ ...row })));
      draft.value.quantity = combinedQuantity(items);
    } else {
      Object.assign(draft.value, first, { declarePrice: invoice.value && view('declarePrice') ? first.price : undefined });
    }
  }
  function setVolume(row: FeeSource, value?: string) {
    if (!ready() || sourceOpen.value || !canAllocate.value) return;
    const line = draft.value.allocations?.find((r) => r === row);
    if (line) line.volume = value;
  }
  function setItem(row: InvoiceItem, key: 'declarePrice' | 'remark', value?: string) {
    if (!visible.value || !isCurrentSession(session) || locked.value || pendingChange.value || sourceOpen.value ||
      review.value || !itemPreview.value || !write(key) || !draft.value.invoiceItems?.includes(row)) return;
    const before = old.value?.invoiceItems?.find((item) => item.sourceLineId === row.sourceLineId);
    if (key === 'declarePrice') {
      const original = before ? before.declarePrice : row.price;
      row.declarePrice = compareNumber(value, original) === 0 ? original : value;
    } else row.remark = value;
  }
  function removeSources(rows: FeeSource[]) {
    const items = lines.value;
    if (!ready() || !sourceAccess.value || sourceOpen.value || !items || !rows.length || rows.some((row) => !items.includes(row))) return;
    const keys = new Set(rows.map((row) => sourceKey(row, invoice.value)));
    if (draft.value.allocations) {
      draft.value.allocations = draft.value.allocations.filter((row) => !keys.has(row.sourceId));
    } else if (draft.value.itemized && draft.value.invoiceItems) {
      draft.value.invoiceItems = draft.value.invoiceItems.filter((row) => !keys.has(row.sourceLineId!));
    } else if (draft.value.invoiceLines) {
      const keep = draft.value.invoiceLines.filter((row) => !keys.has(row.sourceLineId!));
      draft.value.invoiceLines = keep;
      draft.value.quantity = keep.length ? combinedQuantity(keep) : undefined;
      if (!keep.length) Object.assign(draft.value, { sourceId: undefined, sourceVersion: undefined, price: undefined, declarePrice: undefined });
    }
  }
  watch(sourceAccess, (allowed) => {
    if (!allowed) sourceOpen.value = false;
  });
  watch(operations, (allowed) => {
    if (review.value && !allowed.includes(review.value)) review.value = undefined;
  });
  watch(() => visible.value && !isCurrentSession(session), (stale) => {
    if (stale) close();
  });
  function checkItems(action: Review | 'save') {
    if (!draft.value.itemized) return true;
    const items = draft.value.invoiceItems;
    const preview = itemPreview.value;
    if (!items || !preview || itemsBlocked.value) {
      message.warning('无法核对全部分行明细，请核对授权后重新打开单据');
      return false;
    }
    if (lineTable.value?.hidden) {
      lineTable.value.reset();
      message.warning('本次操作涉及整张票。已显示全部 ' + items.length + ' 行，请核对后再次操作');
      return false;
    }
    const issue = batchIssue(items, true, true) || (items.length < 2 && '分行计价请至少添加两行货品') || invoiceQuantityIssue(items) ||
      (action === 'save' && itemWriteIssue(items, old.value?.invoiceItems, write));
    if (issue) {
      message.warning(issue);
      return false;
    }
    const invalid = (action === 'save' && preview.invalid) || (['verify', 'submit', 'approve'].includes(action) && preview.missing);
    if (invalid) {
      lineTable.value?.locate(invalid.row, invalid.field);
      message.warning(invalid.message);
      return false;
    }
    return true;
  }
  function openReview(key: Review) {
    if (!operations.value.includes(key) || locked.value || dirty.value || !checkItems(key)) return;
    operation.value = {};
    review.value = key;
  }
  function failed(error: unknown) {
    const e = error as { code?: number; response?: { status?: number; data?: { code?: number } } };
    const code = e?.response?.data?.code ?? e?.code;
    if (code === 30038 || code === 30005 || e?.response?.status === 403) {
      message.warning('单据授权已变化，请重新打开并核对权限');
      close();
      emit('reloadList');
    } else if (code === 30004 || typeof code !== 'number') {
      // 不重试、不落地。原窗口仅供核对，即使再次触发旧保存回调也不得重复提交。
      submitIssue.value = '提交结果未明，本窗口仅供核对。请刷新列表核对记录后再操作。';
      review.value = undefined;
      operation.value = {};
      emit('reloadList');
    }
  }
  async function execute() {
    if (!old.value || !review.value || locked.value || dirty.value || !operations.value.includes(review.value) || !isCurrentSession(session)) return;
    if (!checkItems(review.value)) {
      review.value = undefined;
      return;
    }
    const action = review.value,
      token = epoch;
    if (action === 'reject' && !operation.value.reason?.trim()) {
      message.warning('请填写退回原因');
      return;
    }
    busy.value = true;
    try {
      await api.review(action, { id: old.value.id, version: old.value.version, ...operation.value });
      if (token !== epoch || !isCurrentSession(session)) return;
      message.success('已' + actions[action]);
      close();
      emit('reloadList');
    } catch (error) {
      if (token === epoch && isCurrentSession(session)) failed(error);
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  // 写入已经成功。读取失败时只保留回读依据，不让空白草稿重新走新增，也不混用旧权限或旧动态值。
  function readFailed() {
    extra.discardLoad();
    extra.design.reset({}, false);
    old.value = undefined;
    draft.value = {};
    initial.value = '';
    savedProblem.value = receipt.value
      ? '已保存，但未能读取最新单据或动态字段。请重新读取，切勿重复新建。'
      : '已保存，但未取得有效的单据标识。请关闭后刷新列表核对，切勿重复新建。';
    emit('reloadList');
    return false;
  }
  async function readSaved(token: number) {
    const target = receipt.value;
    const current = () => token === epoch && visible.value && isCurrentSession(session) && can('query');
    if (!current()) return false;
    if (!target) return readFailed();
    let row: FeeRow;
    try {
      row = await api.detail(target.id);
      if (!current()) return false;
      if (!row || row.id !== target.id || !Number.isSafeInteger(row.version) || row.version < 0 ||
        (target.previous != null && row.version <= target.previous) || !row.status || row.kind !== target.kind ||
        !view('kind') || !view('status') || !!row.itemized !== target.itemized) return readFailed();
      await extra.load(row.id, row.version, false, row, canEdit(row));
    } catch {
      return current() ? readFailed() : false;
    }
    if (!current()) return false;
    if (!extra.ready.value || extra.problem.value || !view('kind') || !view('status')) return readFailed();
    fillDraft(row);
    savedProblem.value = '';
    receipt.value = undefined;
    await nextTick();
    if (!current()) return false;
    panel.value?.resetChanges?.();
    emit('reloadList', row.id);
    return true;
  }
  async function retryRead() {
    if (busy.value || !savedProblem.value || !receipt.value || !isCurrentSession(session)) return;
    const token = epoch;
    busy.value = true;
    try {
      if (await readSaved(token)) message.success('已读取最新单据');
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  async function save() {
    if (!editable.value || locked.value || sourceOpen.value || pendingChange.value || review.value ||
      !visible.value || !isCurrentSession(session) || (old.value && !dirty.value) || !checkItems('save')) return false;
    const token = epoch;
    busy.value = true;
    try {
      if (!extra.validate()) return;
      if (!old.value) {
        if (!write('kind') || !allowedKinds.value.includes(draft.value.kind ?? '') ||
          ((draft.value.sourceId || draft.value.invoiceLines || draft.value.allocations || draft.value.itemized) && !sourceAccess.value)) {
          message.warning('来源或新增权限已变化，请重新打开单据');
          return;
        }
        if (lines.value && !draft.value.itemized) {
          const invalid = batchIssue(lines.value, invoice.value) || (invoice.value && invoiceQuantityIssue(lines.value));
          if (invalid || lines.value.length < 2) {
            lineTable.value?.reset();
            message.warning(invalid || (invoice.value ? '请至少添加两行货品后再合票' : '请至少添加两个入库批次'));
            return;
          }
        }
      }
      if (draft.value.allocations) {
        const { voyage, departurePortId, arrivalPortId, allocations } = draft.value;
        if (!canAllocate.value || !voyage?.trim() || !departurePortId || !arrivalPortId || departurePortId === arrivalPortId) {
          message.warning('请核对分摊权限、船名航次及两个不同的港口');
          return;
        }
        const invalidVolume = allocations.findIndex((row) => !row.volume || !/^\d{1,12}(?:\.\d{1,6})?$/.test(row.volume) || !/[1-9]/.test(row.volume));
        if (invalidVolume >= 0) {
          lineTable.value?.reset();
          message.warning('请为第 ' + (invalidVolume + 1) + ' 行填写正数体积，最多 6 位小数');
          return;
        }
        if (!shares.value.size || [...shares.value.values()].includes('0.00')) {
          message.warning('请核对分摊前总额和各批体积，每批分摊金额须至少为一分');
          return;
        }
      } else if (!old.value && draft.value.kind !== '费用申请' && !draft.value.itemized && !draft.value.sourceId) {
        message.warning('请先选择来源');
        return;
      }
      if (headerPreview.value?.issue) {
        message.warning(headerPreview.value.issue);
        return;
      }
      if ((!invoice.value || draft.value.feeId || draft.value.feeAmount) && (!draft.value.feeId || !draft.value.feeAmount)) {
        message.warning('请填写费用项目及费用金额');
        return;
      }
      const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, old.value, write);
      if (issue) {
        message.warning(issue.message);
        return;
      }
      const body = extra.attach(patch(draft.value, old.value, write));
      const restore = panel.value?.captureScroll?.();
      const batch = draft.value.allocations?.length ?? 0;
      const previous = old.value;
      const { kind, itemized } = draft.value;
      let id: Id;
      try {
        id = await api.save(body);
      } catch (error) {
        if (token === epoch && isCurrentSession(session)) failed(error);
        return false;
      }
      if (token !== epoch || !isCurrentSession(session)) return false;
      message.success(batch ? '已按体积分摊生成 ' + batch + ' 张费用单' : '已保存');
      if (batch) savedBatch.value = batch;
      // 分摊接口返回首张费用单的真实主键。之后仅按当前单据 id 和最新版本更新。
      receipt.value = typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id) && (!previous || previous.id === id)
        ? { id, previous: previous?.version, kind, itemized: !!itemized } : undefined;
      if (!await readSaved(token)) return false;
      await restore?.();
      return token === epoch && isCurrentSession(session) && !dirty.value;
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  watch(
    () => can('query'),
    (allowed) => {
      if (!allowed) close();
    }
  );
  watch(() => user.permissionVersion, () => {
    if (submitIssue.value) close();
  });
  onBeforeUnmount(close);
  defineExpose({ visible, busy, recordId, showModal, requestClose });
</script>
<style scoped>
  .note {
    color: var(--di-secondary);
    font-size: 13px;
    margin-top: 4px;
  }
  .trade-sheet {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
  }
  .evidence {
    margin-top: var(--record-section-gap, 16px);
  }
  .full {
    width: 100%;
  }
  .foot {
    text-align: left;
  }
</style>
