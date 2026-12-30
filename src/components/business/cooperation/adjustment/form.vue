<template>
  <RecordPanel
    v-if="draft && document && book && base"
    ref="panel"
    class="coop-adjustment-panel"
    :open="visible"
    :tracking-ready="visible"
    :title="title"
    :busy="busy || uploading"
    :draft="draft"
    :dirty="dirty"
    :change-labels="labels"
    :save-changes="editable ? submit : undefined"
    save-label="提交调整"
    @close="reset"
  >
    <a-alert v-if="submitIssue" type="warning" show-icon :message="submitIssue" />
    <div v-else class="sheet">
      <RecordSection class="sheet-card" title="调整与合同">
        <template #meta>
          <a-tag :color="selected?.status === 'PENDING' ? 'gold' : 'processing'">{{ selected ? states[selected.status] : '当前单据' }}</a-tag>
          <span v-if="view('factoryId')">{{ document.factoryName }}</span>
          <ReferenceSummary v-if="view('factoryId')" :kind="kind" field="factoryId" :row="document" :enabled="visible" />
          <DesignTools :disabled="busy || dirty" :anchors="[{ value: 'record', label: '主记录 · 动态字段' }]" />
          <a-button type="link" class="collapse" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
            {{ collapsed ? '展开单头' : '收起单头' }} <DownOutlined v-if="collapsed" /><UpOutlined v-else />
          </a-button>
        </template>
        <div v-show="!collapsed">
          <a-form :model="draft" layout="vertical" class="head">
            <a-form-item label="调整记录">
              <a-select
                v-model:value="recordId"
                aria-label="调整记录"
                :options="records"
                :disabled="busy || uploading || dirty || !book.history.length"
                :dropdown-match-select-width="false"
              />
            </a-form-item>
            <a-form-item v-if="view('extraFee')" label="其他费用（元）" name="extraFee">
              <DecimalNumber
                v-if="editable && access.extraFee && !draft.fees.length"
                v-model:value="draft.extraFee"
                data-change-field="extraFee"
                aria-label="其他费用（元）"
                :disabled="busy"
                :min="0"
                :controls="false"
              />
              <span v-else-if="selected">{{ displayDecimal(selected.oldExtraFee) }} → {{ displayDecimal(selected.extraFee) }}</span>
              <span v-else>{{ displayDecimal(feeAmount(draft)) }}</span>
            </a-form-item>
            <a-form-item v-if="view('adjustmentReason') && (editable || selected)" class="wide" label="调整原因" name="reason" :required="editable">
              <a-textarea
                v-if="editable"
                v-model:value="draft.reason"
                aria-label="调整原因"
                data-change-field="reason"
                :rows="2"
                :maxlength="300"
                :disabled="busy"
              />
              <span v-else class="read">{{ selected?.reason || '—' }}</span>
            </a-form-item>
          </a-form>
          <span v-if="selected?.updateTime && view('adjustmentTime')" class="hint">最近处理时间 {{ selected.updateTime }}</span>
        </div>
      </RecordSection>
      <section ref="detail" aria-label="调整内容" class="sheet-card">
        <a-tabs :active-key="tab" size="small" @update:active-key="switchTab">
          <a-tab-pane key="lines" :tab="(selected ? '变更行' : '加工明细') + ' · ' + rows.length" />
          <a-tab-pane v-if="showCrafts" key="crafts" tab="工序计价" />
          <a-tab-pane v-if="view('contractText')" key="contract" tab="合同正文" />
          <a-tab-pane v-if="view('contractFiles')" key="files" :tab="'合同附件 · ' + attachments.length" />
          <a-tab-pane v-if="feeColumns.length" key="fees" :tab="'费用明细 · ' + fees.length" />
          <a-tab-pane v-if="termColumns.length" key="terms" :tab="'付款分期 · ' + terms.length" />
        </a-tabs>
        <template v-if="tab === 'lines'">
          <p v-if="editable && (access.quantity || access.price)" class="hint">
            目标数量不得低于已占用量，有占用的行不能调价。
            <span v-if="hiddenLimit">部分占用量不可见，提交时由系统核验。</span>
          </p>
          <p v-if="reviewable && !selected?.canApprove" class="hint">审核通过前需有权查看本次变更的全部字段。</p>
          <RecordTable
            @column-visibility="lineAnchors.changed"
            :table-id="TABLE_ID_CONST.ADJUST_LINES[kind]"
            :key="recordId"
            row-key="lineId"
            :columns="columns"
            :data-source="rows"
            :scroll="scroll"
            :pagination="false"
            size="small"
            bordered
            data-change-field="lines"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.dataIndex === 'caption'">{{ caption(record.lineId) }}</template>
              <template v-else-if="column.dataIndex === 'minimum' && record.minimum == null">不可见</template>
              <template v-else-if="column.dataIndex === 'quantity' && editable && access.quantity">
                <DecimalNumber v-model:value="record.quantity" :min="0" :controls="false" :disabled="busy" aria-label="目标数量" />
              </template>
              <template v-else-if="column.dataIndex === 'price'">
                <DecimalNumber
                  v-if="editable && access.price && !occupied(record) && !record.crafts.length"
                  v-model:value="record.price"
                  :min="0"
                  :controls="false"
                  :disabled="busy"
                  aria-label="目标单价"
                />
                <template v-else>{{ displayDecimal(unitPrice(record)) }}</template>
              </template>
              <template v-else-if="column.dataIndex === 'oldQuantity'">{{ displayDecimal(before.get(record.lineId)?.quantity) }}</template>
              <template v-else-if="column.dataIndex === 'oldPrice'">{{ displayDecimal(before.get(record.lineId)?.price) }}</template>
              <template v-else>{{ displayDecimal(record[column.dataIndex]) }}</template>
            </template>
            <template #emptyText>本次未调整加工明细</template>
          </RecordTable>
        </template>
        <CraftGrid
          v-else-if="tab === 'crafts' && showCrafts"
          :key="recordId"
          ref="craftGrid"
          :kind="kind"
          :outputs="outputs"
          :caption="caption"
          :original-line="originalLine"
          :view="view"
          :writable="editCraft"
          :history="!!selected"
          :busy="busy"
          :dirty="dirty"
          :wide="wide"
          :scroll="scroll"
        />
        <template v-else-if="tab === 'contract' && view('contractText')">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-button
                v-if="templateText && editable && access.contractText"
                :disabled="busy || !!draft.contractText"
                @click="draft.contractText = templateText"
                >带入合同条款</a-button
              >
              <span v-if="view('contractId')">{{ document.contractName }}</span>
              <ReferenceSummary v-if="view('contractId')" :kind="kind" field="contractId" :row="document" :enabled="visible" />
            </div>
          </div>
          <a-textarea
            v-if="editable && access.contractText"
            v-model:value="draft.contractText"
            :maxlength="20000"
            :rows="12"
            :disabled="busy"
            aria-label="合同正文"
            data-change-field="contractText"
          />
          <div v-else class="read">{{ (selected ? selected.contractText : draft.contractText) || '暂无合同正文' }}</div>
        </template>
        <template v-else-if="tab === 'files' && view('contractFiles')">
          <p class="hint">审批后生效。移除附件只解除本版合同的关联，历史版本保留原记录。</p>
          <FileUpload
            :key="recordId"
            :default-file-list="attachments"
            :disabled="!editable || !access.contractFiles || busy"
            :show-upload-btn="editable && access.contractFiles && user.hasPermission('support:file:upload')"
            :max-upload-size="20"
            :max-size="20"
            :business-id="document.id"
            multiple
            list-type="text"
            button-text="上传合同附件"
            data-change-field="contractFiles"
            @change="updateFiles"
            @pending="uploading = $event"
          />
        </template>
        <template v-else-if="tab === 'fees' && feeColumns.length">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-button v-if="editFees" type="primary" :disabled="busy || fees.length >= 60" @click="addDetail(fees)">
                <PlusOutlined />添加费用
              </a-button>
              <a-button v-if="editFees" danger :disabled="busy || !checked.length" @click="remove(fees)">移除所选</a-button>
              <a-button v-if="subTable?.hasQuery" :disabled="busy" @click="subTable.reset()">清空筛选</a-button>
            </div>
            <div class="table-setting-block">
              <span v-if="view('feeAmount') && fees.length">费用合计 {{ total(fees, 'amount') }} 元</span>
              <RowSettings v-if="!selected && view('feeName')" group="adjustmentFees" :disabled="busy || dirty" />
            </div>
          </div>
          <p v-if="editFees" class="hint">明细合计替换单头其他费用。清空已保存的明细后，其他费用归零，可在单头重新填写。</p>
          <RecordTable
            ref="subTable"
            :table-id="TABLE_ID_CONST.ADJUST_FEES[kind]"
            :row-key="rowKey"
            :data-source="fees"
            :columns="feeColumns"
            :row-selection="editFees ? selection : undefined"
            :scroll="scroll"
            :pagination="false"
            size="small"
            bordered
            data-change-field="fees"
            @local-rows="showDetails"
            @query-change="checked = []"
          >
            <template #bodyCell="{ column, record }">
              <RowCell v-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="adjustmentFees" :editable="editFees && !busy" />
              <template v-else-if="!editFees">{{
                column.dataIndex === 'amount' ? displayDecimal(record.amount) : record[column.dataIndex] || '—'
              }}</template>
              <a-input v-else-if="column.dataIndex === 'name'" v-model:value="record.name" :maxlength="80" :disabled="busy" aria-label="费用名称" />
              <DecimalNumber
                v-else-if="column.dataIndex === 'amount'"
                v-model:value="record.amount"
                :min="0"
                :controls="false"
                :disabled="busy"
                aria-label="费用金额"
              />
              <a-input v-else v-model:value="record.note" :maxlength="200" :disabled="busy" aria-label="费用备注" />
            </template>
            <template #emptyText>{{ fees.length ? '没有匹配的费用明细' : '未拆分费用' }}</template>
          </RecordTable>
        </template>
        <template v-else-if="tab === 'terms' && termColumns.length">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-button v-if="editTerms" type="primary" :disabled="busy || terms.length >= 60" @click="addDetail(terms)"
                ><PlusOutlined />添加分期</a-button
              >
              <a-button v-if="editTerms" danger :disabled="busy || !checked.length" @click="remove(terms)">移除所选</a-button>
              <a-button v-if="subTable?.hasQuery" :disabled="busy" @click="subTable.reset()">清空筛选</a-button>
            </div>
            <div class="table-setting-block">
              <span v-if="view('installmentAmount')">分期合计 {{ total(terms, 'amount') }} 元</span>
              <RowSettings v-if="!selected" group="adjustmentTerms" :disabled="busy || dirty" />
            </div>
          </div>
          <p v-if="editTerms" class="hint">
            按日期先后填写，最多 60 期。分期合计须等于产出金额加其他费用。币种可留空。指定币种时按申请日汇率将本位币金额折算为原币，提交后可查看。
          </p>
          <RecordTable
            @column-visibility="termAnchors.changed"
            ref="subTable"
            :table-id="TABLE_ID_CONST.ADJUST_TERMS[kind]"
            :row-key="rowKey"
            :data-source="terms"
            :columns="[...termColumns, ...currencyFields]"
            :row-selection="editTerms ? selection : undefined"
            :scroll="scroll"
            :pagination="false"
            size="small"
            bordered
            data-change-field="installments"
            @local-rows="showDetails"
            @query-change="checked = []"
          >
            <template #bodyCell="{ column, record }">
              <RowCell v-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="adjustmentTerms" :editable="editTerms && !busy" />
              <template v-else-if="column.dataIndex === 'currencyName'">
                <CommonSelect
                  v-if="editTerms && access.currency"
                  v-model:value="record.currencyId"
                  type="basicCurrency"
                  placeholder="本位币"
                  :disabled="busy"
                  :historical-label="record.currencyName"
                  aria-label="分期币种"
                  @change="clearConversion(record)"
                />
                <span v-else>{{ record.currencyName || '—' }}</span>
              </template>
              <template v-else-if="column.dataIndex === 'rate' || column.dataIndex === 'foreignAmount'">
                {{ (selected || !editTerms || !termsChanged) && record[column.dataIndex] ? displayDecimal(record[column.dataIndex]) : '—' }}
              </template>
              <template v-else-if="!editTerms">{{
                column.dataIndex === 'amount' ? displayDecimal(record.amount) : record[column.dataIndex] || '—'
              }}</template>
              <a-date-picker
                v-else-if="column.dataIndex === 'date'"
                v-model:value="record.date"
                :disabled="busy"
                value-format="YYYY-MM-DD"
                aria-label="付款日期"
              />
              <DecimalNumber
                v-else-if="column.dataIndex === 'amount'"
                v-model:value="record.amount"
                :min="0"
                :controls="false"
                :disabled="busy"
                aria-label="分期金额"
              />
              <a-input v-else v-model:value="record.note" :maxlength="200" :disabled="busy" aria-label="分期备注" />
            </template>
            <template #emptyText>{{ terms.length ? '没有匹配的付款分期' : '未安排分期' }}</template>
          </RecordTable>
        </template>
      </section>
    </div>
    <template #footer="{ close }">
      <div class="actions">
        <a-space wrap>
          <a-button :disabled="busy || uploading" @click="close">{{ editable ? '取消' : '关闭' }}</a-button>
          <a-button
            v-if="editable"
            type="primary"
            data-design-button="提交调整"
            data-design-key="提交调整"
            :disabled="!dirty || uploading"
            :loading="busy"
            @click="submit"
            >提交调整</a-button
          >
          <a-button v-if="reviewable" danger data-design-button="驳回" data-design-key="驳回" :disabled="busy" @click="review('reject')"
            >驳回</a-button
          >
          <a-button
            v-if="reviewable && selected?.canApprove"
            type="primary"
            data-design-button="审核通过"
            data-design-key="审核通过"
            :disabled="busy"
            @click="review('approve')"
            >审核通过</a-button
          >
        </a-space>
        <span v-if="!submitIssue && view('totalAmount')">
          总金额
          <template v-if="selected">{{ displayDecimal(selected.oldTotalAmount) }} → </template>
          <strong>{{ displayDecimal(selected ? selected.totalAmount : amount(draft)) }}</strong> 元
        </span>
      </div>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { DownOutlined, PlusOutlined, UpOutlined } from '@ant-design/icons-vue';
  import { Modal, message } from 'ant-design-vue';
  import { can, configs, cooperationApi, labelKey, type DocumentRow } from '/@/api/business/cooperation/cooperation-api';
  import ReferenceSummary from '../components/reference-summary.vue';
  import { useCooperationFields, useProjection } from '../references';
  import { adjustmentApi } from '/@/api/business/cooperation/adjustment/adjustment-api';
  import CraftGrid from '/@/components/business/cooperation/adjustment/components/craft-grid.vue';
  import type { AdjustmentKind, Adjustments, Installment } from '/@/api/business/cooperation/adjustment/adjustment-model';
  import {
    amount,
    feeAmount,
    adjustmentKind,
    adjustmentSheet,
    initial,
    occupied,
    rights,
    unitPrice,
    validate,
    type Draft,
    type DraftLine,
  } from '/@/components/business/cooperation/adjustment/draft';
  import { text, total } from '/@/components/business/cooperation/components/detail-lines';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import DesignTools from '/@/components/business/design/design-tools.vue';
  import { useDesign } from '/@/components/business/design/page-design';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ kind: AdjustmentKind }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const kind = props.kind;
  const api = adjustmentApi(kind);
  const user = useUserStore();
  const design = useDesign();
  const { designing } = design;
  const rowFields = useRowColumns(design);
  const access = computed(() => rights(kind));
  const view = (key: string) => access.value.view(key);
  const uploading = ref(false);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const submitIssue = ref('');
  const visible = ref(false),
    loading = ref(false),
    busy = ref(false),
    collapsed = ref(false);
  const document = ref<DocumentRow>(),
    book = ref<Adjustments>();
  const draft = ref<Draft>(),
    base = ref<Draft>();
  const tab = ref('lines'),
    recordId = ref('');
  const craftGrid = ref<InstanceType<typeof CraftGrid>>();
  const detail = ref<HTMLElement>();
  const wide = ref(false);
  watch(detail, (el, _, cleanup) => {
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => (wide.value = entry.contentRect.width >= 640));
    observer.observe(el);
    cleanup(() => observer.disconnect());
  });
  const labels = {
    reason: '调整原因',
    lines: '加工明细及工序',
    contractText: '合同正文',
    contractFiles: '合同附件',
    fees: '费用明细',
    installments: '付款分期',
    extraFee: '其他费用',
  };
  const states = { APPROVED: '已通过', REJECTED: '已驳回', PENDING: '待审核' };
  const title = computed(() => [configs[kind].title, view('number') && document.value?.number].filter(Boolean).join(' · '));
  const pending = computed(() => book.value?.history.find((item) => item.status === 'PENDING'));
  const selected = computed(() => book.value?.history.find((item) => item.id === recordId.value));
  const records = computed(() => [
    { value: '', label: '当前单据' },
    ...(book.value?.history ?? []).map((item, index, all) => ({
      value: item.id,
      label: ['第 ' + (all.length - index) + ' 次', states[item.status], view('adjustmentTime') && item.createTime].filter(Boolean).join(' · '),
    })),
  ]);
  const editable = computed(() => {
    const a = access.value;
    return (
      visible.value && !submitIssue.value &&
      document.value?.status === 'APPROVED' &&
      !recordId.value &&
      !pending.value &&
      (a.quantity || a.price || a.extraFee || a.contractText || a.installments || a.contractFiles || a.fees)
    );
  });
  const reviewable = computed(
    () => visible.value && !submitIssue.value && document.value?.status === 'APPROVED' && selected.value?.status === 'PENDING' && access.value.review
  );
  const templateText = computed(() =>
    view('contractId') && view('contractText') && user.canViewField('basicCovenant', 'covenant') ? book.value?.contractTemplate ?? '' : ''
  );
  const dirty = computed(() => editable.value && draftValue(draft.value) !== draftValue(base.value));
  const origin = computed(() => new Map(document.value?.lines?.map((row, i) => [row.id, { row, index: i + 1 }])));
  const originalLine = (id: Id) => origin.value.get(id)?.row;
  const captions = computed(() => {
    const keys = ['styleId', 'materialId', 'po', 'color', 'size', 'spec'].filter(view).map(labelKey);
    return new Map(
      [...origin.value].map(([id, { row, index }]) => {
        const name = [index + ' · ' + (row.lineType === 'BOM' ? '用料' : '产出'), ...keys.map((key) => text(row[key]))];
        return [id, name.filter(Boolean).join(' / ')] as const;
      })
    );
  });
  function caption(id: Id) {
    return captions.value.get(id) ?? '原明细已变更';
  }
  const before = computed(() => {
    if (!selected.value) return new Map(base.value?.lines.map((row) => [row.lineId, row]));
    return new Map(selected.value.lines.map((row) => [row.lineId, { quantity: row.oldQuantity, price: row.oldPrice }]));
  });
  const rows = computed<DraftLine[]>(() =>
    selected.value
      ? selected.value.lines.map((item) => ({
          lineId: item.lineId,
          lineType: text(origin.value.get(item.lineId)?.row.lineType) ?? '',
          price: item.price,
          quantity: item.quantity,
          crafts: item.crafts ?? [],
        }))
      : draft.value?.lines ?? []
  );
  const hiddenLimit = computed(() => rows.value.some((row) => row.minimum == null));
  const lineAnchors = useReferenceAnchors();
  const termAnchors = useReferenceAnchors();
  const lineFields = useCooperationFields<DraftLine>({
    kind, fields: ['styleId', 'materialId'], rows: () => rows.value, subject: row => originalLine(row.lineId),
    visible: field => visible.value && tab.value === 'lines' && !submitIssue.value && !!adjustmentKind(kind) &&
      view(field) && lineAnchors.visible('caption'),
  });
  const columns = computed(() => [
    {
      title: '原单行 / 款色码或物料',
      dataIndex: 'caption',
      width: 252,
      fixed: wide.value && 'left',
      configurable: false,
      headerValue: (row: DraftLine) => caption(row.lineId),
    },
    { title: '原数量', dataIndex: 'oldQuantity', width: 120, ...detailHeader(true, (row: DraftLine) => before.value.get(row.lineId)?.quantity) },
    ...(!selected.value && view('available')
      ? [
          {
            title: '已占用量',
            dataIndex: 'minimum',
            width: 120,
            headerValue: (row: DraftLine) => (row.minimum == null ? '不可见' : displayDecimal(row.minimum)),
          },
        ]
      : []),
    { title: '目标数量', dataIndex: 'quantity', ...detailHeader(true, (row: DraftLine) => row.quantity) },
    ...(view('price')
      ? [
          { title: '原单价', dataIndex: 'oldPrice', width: 120, ...detailHeader(true, (row: DraftLine) => before.value.get(row.lineId)?.price) },
          { title: '目标单价', dataIndex: 'price', ...detailHeader(true, unitPrice) },
        ]
      : []),
    ...lineFields.value,
  ]);
  const outputs = computed(() => rows.value.filter((row) => row.lineType === 'OUTPUT'));
  const showCrafts = computed(() => (view('craftName') || view('craftPrice')) && outputs.value.length > 0);
  const editCraft = computed(() => editable.value && access.value.crafts && outputs.value.some((row) => !occupied(row)));
  const attachments = computed(() => (selected.value ? selected.value.contractFiles : draft.value?.contractFiles) ?? []);
  const fees = computed(() => (selected.value ? selected.value.fees : draft.value?.fees) ?? []);
  const editFees = computed(() => editable.value && access.value.fees);
  const feeColumns = computed(() => [
    ...(view('feeName') ? [{ title: '费用名称', dataIndex: 'name', width: 220 }] : []),
    ...(view('feeAmount') ? [{ title: '费用金额（元）', dataIndex: 'amount', width: 176 }] : []),
    ...(view('feeNote') ? [{ title: '费用备注', dataIndex: 'note', width: 260 }] : []),
    ...(view('feeName') ? rowFields.columns('adjustmentFees') : []),
  ]);
  const termColumns = computed(() => [
    ...(view('installmentDate') ? [{ title: '付款日期', dataIndex: 'date', width: 176 }] : []),
    ...(view('installmentAmount') ? [{ title: '分期金额（元）', dataIndex: 'amount' }] : []),
    ...(view('installmentCurrencyId') ? [{ title: '币种', dataIndex: 'currencyName', width: 200 }] : []),
    ...(view('installmentRate') ? [{ title: '汇率', dataIndex: 'rate', width: 128 }] : []),
    ...(view('installmentForeignAmount') ? [{ title: '原币金额', dataIndex: 'foreignAmount', width: 158 }] : []),
    ...(view('installmentNote') ? [{ title: '分期备注', dataIndex: 'note', width: 228 }] : []),
    ...rowFields.columns('adjustmentTerms'),
  ]);
  const terms = computed(() => (selected.value ? selected.value.installments : draft.value?.installments) ?? []);
  const termsChanged = computed(() => draftValue(draft.value?.installments) !== draftValue(base.value?.installments));
  const editTerms = computed(
    () => editable.value && access.value.installments && (access.value.currency || !base.value?.installments.some((term) => term.currencyId))
  );
  // 编辑态由 CommonSelect 显示引用资料。只读历史分期使用原币种主键，不改动快照名和汇率。
  const currencyFields = useProjection<Installment>({
    source: 'basicCurrency', label: '分期币种', slot: 'termCurrency',
    rows: () => terms.value, id: row => row.currencyId,
    enabled: () => visible.value && !submitIssue.value && tab.value === 'terms' && view('installmentCurrencyId') &&
      termAnchors.visible('currencyName') && !(editTerms.value && access.value.currency),
  });
  function switchTab(next: string | number) {
    if (!uploading.value && typeof next === 'string') tab.value = next;
  }
  function updateFiles(items: UploadPreviewFile[]) {
    if (editable.value && access.value.contractFiles && !busy.value && draft.value && current(epoch)) {
      draft.value.contractFiles = items.map((item) => ({
        id: item.id,
        fileName: item.fileName,
        fileUrl: item.fileUrl,
        fileKey: item.fileKey,
        fileType: item.fileType,
      }));
    }
  }
  function clearConversion(term: Installment) {
    term.currencyName = term.rate = term.foreignAmount = undefined;
  }
  const sheet = computed(() => (draft.value && !selected.value ? { id: document.value?.id, ...adjustmentSheet(draft.value) } : {}));
  provideRowSheet(
    () => sheet.value,
    (group) =>
      can(kind, 'update') &&
      !busy.value &&
      !dirty.value &&
      (group === 'adjustmentCrafts' ? editCraft.value : group === 'adjustmentFees' ? editFees.value : group === 'adjustmentTerms' && editTerms.value),
    () => base.value && adjustmentSheet(base.value)
  );
  const scroll = computed(() => ({ x: 'max-content', y: collapsed.value ? 'max(260px,calc(100dvh - 350px))' : 'max(240px,calc(100dvh - 520px))' }));
  const checked = ref<number[]>([]);
  const subTable = ref<{ hasQuery: boolean; reset(): void }>();
  const shown = shallowRef<readonly object[]>([]);
  function showDetails(records: readonly object[]) {
    shown.value = records;
    if (checked.value.length) checked.value = checked.value.filter((key) => records.some((row) => rowKey(row) === key));
  }
  const selection = computed(() => ({
    selectedRowKeys: checked.value,
    getCheckboxProps: () => ({ disabled: busy.value }),
    onChange: (keys: number[]) => {
      if (!busy.value) checked.value = keys.filter((key) => shown.value.some((row) => rowKey(row) === key));
    },
  }));
  let sequence = 0;
  const keys = new WeakMap<object, number>();
  function rowKey(row: object) {
    if (!keys.has(row)) keys.set(row, ++sequence);
    return keys.get(row)!;
  }
  function canChangeDetail(list: object[]) {
    return (
      !busy.value &&
      ((tab.value === 'fees' && editFees.value && list === draft.value?.fees) ||
        (tab.value === 'terms' && editTerms.value && list === draft.value?.installments))
    );
  }
  function addDetail(list: object[]) {
    if (!canChangeDetail(list) || list.length >= 60) return;
    checked.value = [];
    subTable.value?.reset();
    list.push({});
    nextTick(() => {
      if (canChangeDetail(list))
        detail.value?.querySelector?.<HTMLInputElement>('tr.ant-table-row:last-of-type input:not([type="checkbox"]):not(:disabled)')?.focus();
    });
  }
  function remove(list: object[]) {
    if (!canChangeDetail(list) || !checked.value.length) return;
    const picked = shown.value.filter((row) => checked.value.includes(rowKey(row)) && list.includes(row));
    if (picked.length !== checked.value.length) return;
    for (const row of picked) list.splice(list.indexOf(row), 1);
    if (list === draft.value?.fees && !list.length && base.value?.fees.length) draft.value.extraFee = '0';
    checked.value = [];
  }
  watch(recordId, () => {
    if (!busy.value) tab.value = 'lines';
    checked.value = [];
  }, { flush: 'sync' });
  watch(tab, () => {
    checked.value = [];
  });
  let session = captureSession();
  let epoch = 0;
  let confirmation: ReturnType<typeof Modal.confirm> | undefined;
  function reset() {
    epoch++;
    submitIssue.value = '';
    if (visible.value) designing.value = false;
    confirmation?.destroy();
    confirmation = undefined;
    visible.value = loading.value = busy.value = collapsed.value = uploading.value = false;
    draft.value = base.value = undefined;
    document.value = book.value = undefined;
    checked.value = [];
    shown.value = [];
    tab.value = 'lines';
    recordId.value = '';
  }
  function current(token: number) {
    return token === epoch && isCurrentSession(session) && !!adjustmentKind(kind);
  }
  async function read(id: Id) {
    const [{ data: original }, { data }] = await Promise.all([cooperationApi(kind).detail(id), api.history(id)]);
    if (original?.id !== id || original.version == null || original.version !== data?.version ||
      !['APPROVED', 'VOID'].includes(original.status ?? '')) return;
    return { original, data };
  }
  function fill(original: DocumentRow, data: Adjustments) {
    base.value = initial(original, data, access.value);
    draft.value = initial(original, data, access.value);
    document.value = original;
    book.value = data;
  }
  async function open(id: Id) {
    if (visible.value || loading.value || busy.value || !adjustmentKind(kind)) return;
    const token = ++epoch;
    session = captureSession();
    loading.value = true;
    try {
      const latest = await read(id);
      if (!current(token)) return;
      if (!latest) {
        message.warning('原单状态或版本已变化，请重新打开');
        emit('reloadList');
        return;
      }
      fill(latest.original, latest.data);
      recordId.value = pending.value?.id ?? '';
      visible.value = true;
    } catch {
      if (current(token)) reset();
    } finally {
      if (token === epoch) loading.value = false;
    }
  }
  function submit() {
    return write('submit');
  }
  function review(action: 'approve' | 'reject') {
    if (!reviewable.value || busy.value || confirmation || !current(epoch)) return;
    const id = recordId.value;
    confirmation = Modal.confirm({
      title: action === 'approve' ? '审核通过并更新原加工单？' : '驳回本次调整申请？',
      okText: action === 'approve' ? '审核通过' : '驳回',
      cancelText: '取消',
      okButtonProps: { danger: action === 'reject' },
      onOk: () => (id === recordId.value ? write(action) : undefined),
      afterClose: () => {
        confirmation = undefined;
      },
    });
  }
  async function write(action: 'submit' | 'approve' | 'reject') {
    const original = document.value;
    if (
      designing.value ||
      busy.value ||
      uploading.value ||
      !current(epoch) ||
      !original?.id ||
      original.version == null ||
      !base.value ||
      !draft.value
    )
      return;
    const token = epoch;
    busy.value = true;
    try {
      if (action === 'submit') {
        if (!editable.value || !dirty.value) return;
        const validated = validate(original, base.value, draft.value, access.value, rowFields);
        if ('error' in validated) {
          tab.value = validated.tab;
          collapsed.value = false;
          message.warning(validated.error);
          await nextTick();
          if (current(token)) {
            if (validated.tab === 'crafts') craftGrid.value?.locate(validated.lineId, validated.craft);
            if (validated.tab === 'fees' || validated.tab === 'terms') subTable.value?.reset();
          }
          return;
        }
        const restore = panel.value?.captureScroll?.();
        const result = await api.submit(validated.body);
        if (!current(token)) return false;
        emit('reloadList');
        // 提交返回的是申请主键。沿用原加工单主键查历史，只展示本次申请，不以最新一条代替。
        const id = result?.data;
        const latest = id ? await read(original.id).catch(() => undefined) : undefined;
        if (!current(token)) return false;
        const saved = latest?.data.history?.find((row) => row.id === id);
        if (!latest || !saved || latest.data.version <= original.version) {
          submitIssue.value = '调整申请已提交，未能读取最新记录，请从列表重新打开。';
          message.warning(submitIssue.value);
          return false;
        }
        fill(latest.original, latest.data);
        recordId.value = saved.id;
        if (tab.value === 'crafts' && !showCrafts.value) tab.value = 'lines';
        busy.value = false;
        await nextTick();
        if (!current(token)) return false;
        panel.value?.resetChanges?.();
        message.success('调整申请已提交，' + states[saved.status]);
        await restore?.();
        return current(token) && !dirty.value;
      }
      if (!reviewable.value || !selected.value || (action === 'approve' && !selected.value.canApprove)) return;
      await api.review(action, { id: original.id, version: original.version, adjustmentId: selected.value.id });
      if (!current(token)) return;
      message.success({ approve: '调整已生效', reject: '调整已驳回' }[action]);
      reset();
      emit('reloadList');
    } catch (error) {
      if (!current(token)) return;
      const failure = error as { data?: { code?: number }; response?: { status?: number } };
      if ((failure?.data?.code == null && failure?.response?.status !== 403) || failure?.data?.code === 30038) {
        if (action === 'submit') {
          submitIssue.value = '提交结果或版本需核对，请在列表确认后重新打开。';
          message.warning(submitIssue.value);
        } else reset();
        emit('reloadList');
        return false;
      }
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  watch(() => [user.loginStamp, user.permissionsReady, user.permissionVersion, user.fieldPermissionMap, access.value], reset);
  onBeforeUnmount(reset);
  defineExpose({ open, visible, loading });
</script>
<style scoped lang="less">
  :global(.record-panel.coop-adjustment-panel .record-panel-body) {
    background: var(--di-canvas);
  }
  :global(.record-panel.coop-adjustment-panel .record-panel-footer) {
    height: auto;
    min-height: 56px;
    max-height: max(112px, 36dvh);
    overflow: auto;
    padding-block: 9px;
  }
  .sheet-card {
    min-width: 0;
    padding: 12px;
    background: var(--di-surface);
    border: 1px solid var(--di-line);
    border-radius: var(--ant-border-radius-lg, 8px);
  }
  .sheet {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap);
    font-variant-numeric: tabular-nums;
  }
  .collapse {
    margin-left: auto;
  }
  .head {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(316px, 100%), 1fr));
    gap: 8px 16px;
    .ant-form-item {
      min-width: 0;
      margin: 0;
    }
    .wide {
      grid-column: 1 / -1;
    }
  }
  .sheet :deep(.ant-input-number),
  .sheet :deep(.ant-picker) {
    width: 100%;
  }
  .hint {
    color: var(--di-secondary);
    font-size: 13px;
  }
  .read {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .table-btn-block,
  .table-operate-block,
  .table-setting-block,
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .table-btn-block,
  .actions {
    justify-content: space-between;
  }
  .table-btn-block {
    margin-bottom: 12px;
  }
  .actions {
    width: 100%;
  }
</style>
