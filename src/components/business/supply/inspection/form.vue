<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :title="title"
    :navigation="current && !outcome ? navigation : undefined"
    :draft="draft"
    :dirty="dirty"
    :change-labels="names"
    :busy="busy || uploading"
    :tracking-ready="open && extra.ready.value"
    :save-changes="canSave ? save : undefined"
    @close="close"
  >
    <div v-if="open && !outcome?.issue" class="inspection-sheet" :inert="busy || !!outcome || undefined">
      <a-tabs v-model:active-key="tab">
        <a-tab-pane key="base" :tab="batch ? '批量收货检验' : '检验信息'">
          <RecordSection :title="batch ? '共同信息' : '检验信息'" :hint="hint">
            <template #meta>
              <a-tag v-if="current && view('status')">{{ inspectionDisplay(current, 'status') }}</a-tag>
              <a-tag v-if="current && !dirty && view('result') && current.result" :color="inspectionResultColor(current.result)">
                {{ names.result }} · {{ current.result }}
              </a-tag>
              <a-tag v-if="labResult" :color="inspectionResultColor(labResult)">{{ names.testResult }} · {{ labResult }}</a-tag>
            </template>
            <a-form ref="form" :model="draft" layout="vertical" class="inspection-fields" :disabled="busy || capturing">
              <a-form-item
                v-for="key in fields"
                :key="key"
                :name="key"
                :label="names[key]"
                :required="write(key) && required(key)"
                :class="{ wide: key === 'sourceId' || key === 'defectImages' || limit[key] }"
              >
                <FileUpload
                  v-if="key === 'defectImages'"
                  :default-file-list="files"
                  multiple
                  accept=".jpg,.jpeg,.png,.webp"
                  :max-upload-size="9"
                  button-text="添加图片"
                  :disabled="busy || capturing || !write(key) || !imagesComplete"
                  @pending="uploading = $event"
                  @change="changeFiles"
                />
                <template v-else-if="!write(key)">
                  <div class="value">{{ current ? inspectionDisplay(current, key) : key === 'sourceType' ? '收货检验' : '—' }}</div>
                  <ReferenceValues v-if="inspectionReferences[key]" v-bind="inspectionReferences[key]" :label="names[key]" :enabled="shown(key)" inline />
                  <a-typography-text v-if="editable" type="danger">【无修改权限】</a-typography-text>
                </template>
                <EnumSelect
                  v-else-if="key === 'sourceType'"
                  :value="sourceType"
                  :options="sourceOptions"
                  :disabled="busy"
                  placeholder="请选择检验来源"
                  @change="changeType"
                />
                <CommonSelect
                  v-else-if="key === 'qualityCustomerId'"
                  v-model:value="draft.qualityCustomerId"
                  type="customer"
                  :historical-labels="originalLabel(key)"
                  :disabled="busy"
                  placeholder="留空匹配通用方案"
                />
                <CommonSelect
                  v-else-if="key === 'sourceId' || key === 'inspectorId'"
                  v-model:value="draft[key]"
                  :key="key === 'sourceId' ? sourceType : key"
                  :params="key === 'sourceId' ? sourceParams : undefined"
                  :type="selects[key]"
                  :historical-labels="originalLabel(key)"
                  remote-search
                  :disabled="busy"
                  :placeholder="key === 'sourceId' ? sourcePlaceholder : '按姓名搜索检验员'"
                  @change="key === 'sourceId' && selectSource()"
                />
                <a-date-picker v-else-if="key === 'bizDate'" v-model:value="draft.bizDate" value-format="YYYY-MM-DD" />
                <EnumSelect
                  v-else-if="key === 'inspectionType'"
                  v-model:value="draft.inspectionType"
                  enum-name="SUPPLY_INSPECTION_TYPE_ENUM"
                  :disabled-option="disabledTypes"
                  :disabled="busy"
                  placeholder="请选择检验方式"
                  @change="changeMethod"
                />
                <DecimalNumber
                  v-else-if="inspectionNumbers.includes(key)"
                  v-model:value="draft[key]"
                  :aria-label="names[key]"
                  :controls="false"
                  :disabled="key === 'rejected' && draft.inspectionType === 'EXEMPT'"
                />
                <EnumSelect v-else-if="key === 'samplingLevel' || key === 'qualityLevel'" :value="draft[key] ?? undefined"
                  :options="levels[key]" :disabled="busy" placeholder="留空不启用 AQL" @change="draft[key] = $event == null ? null : String($event)" />
                <a-textarea
                  v-else
                  v-model:value="draft[key]"
                  :maxlength="limit[key]"
                  :auto-size="{ minRows: 2, maxRows: 6 }"
                  :placeholder="
                    key === 'inspectionItems' ? '每行填写一个检验项目及实测结果' : key === 'defect' ? '有不合格时请说明缺陷' : '请输入备注'
                  "
                />
                <template v-if="key === 'sourceId' && source && (source.remaining != null || sourceRoll || sourceMaterial)" #extra>
                  <a-space wrap :size="8">
                    <span v-if="source.remaining != null">{{ sourceType === 'RECEIPT' ? '剩余可检' : '来源数量' }} {{ displayDecimal(source.remaining) }}</span>
                    <a-button v-if="source.remaining != null && write('quantity')" type="link" size="small" @click="draft.quantity = source.remaining">带入数量</a-button>
                    <a-tag v-if="source.exempt && canExempt()" color="green">支持免检</a-tag>
                    <span v-if="sourceRoll && draft.inspectionType !== 'EXEMPT'">逐卷检验请使用送货卷号 <strong>{{ sourceRoll }}</strong></span>
                  </a-space>
                  <ReferenceValues v-if="sourceMaterial" v-bind="sourceMaterial" label="物料" :enabled="shown('materialId')" inline />
                </template>
                <template v-else-if="key === 'defectImages' && !imagesComplete" #extra>部分原图不可访问，已保留原关联。</template>
                <template v-else-if="key === 'qualityCustomerId' && initial.qualityCustomerId && ('sourceId' in changes || 'sourceType' in changes)" #extra>
                  已切换来源，请重新选择检验客户。留空按通用方案匹配。
                </template>
              </a-form-item>
            </a-form>
            <div v-if="changedVersion || planInfo.length || matching || planFailed || unmatched || recommendation || advice" class="aql-rule">
              <a-space v-if="changedVersion" wrap>
                <a-typography-text type="warning">适用方案已变化，请核对检验要求、抽样级别和实际抽检数量。</a-typography-text>
                <a-button size="small" :disabled="busy" @click="confirmVersion">已核对新方案</a-button>
              </a-space>
              <a-space v-if="planFailed" wrap>
                <a-typography-text type="warning">检验方案预览失败，请核对检验日期和客户。</a-typography-text>
                <a-button size="small" :disabled="busy" @click="retryPlan++">重试</a-button>
              </a-space>
              <a-typography-text v-else-if="matching" type="secondary">正在匹配检验方案…</a-typography-text>
              <a-typography-text v-else-if="unmatched" type="secondary">送检日无适用的已发布方案。</a-typography-text>
              <a-descriptions v-else :title="lockedPlan ? '已锁定检验方案' : '检验方案预览'" bordered size="small" :column="{ xs: 1, sm: 1, md: 2 }">
                <a-descriptions-item v-for="field in planInfo" :key="field.key" :label="names[field.key]">
                  <span class="value">{{ field.key === 'qualityTolerance' ? displayDecimal(field.value) : field.value }}</span>
                  <ReferenceValues v-if="field.key === 'qualityPlanName' && planReference" source="qualityPlan" label="检验方案"
                    :id="planReference" :enabled="open && tab === 'base' && shown('qualityPlanId')" inline />
                </a-descriptions-item>
                <a-descriptions-item v-if="advice?.method" label="建议检验方式">
                  <a-space wrap>
                    <span>{{ advice.method }}</span>
                    <span v-if="advice.sample">建议抽检数量 {{ advice.sample }}</span>
                    <a-button v-if="advice.sample && write('sampleQuantity') && draft.inspectionType === 'SAMPLE'" size="small"
                      :disabled="busy" @click="applySuggestedQuantity">带入建议数量</a-button>
                  </a-space>
                </a-descriptions-item>
                <a-descriptions-item v-if="advice?.standard" label="疵点标准">{{ advice.standard }}</a-descriptions-item>
                <a-descriptions-item v-if="recommendation" label="建议抽样">
                  <a-space wrap>
                    水平 {{ recommendation.samplingLevel }} · AQL {{ recommendation.qualityLevel }}
                    <a-button v-if="canApplyLevels" size="small" :disabled="busy" @click="applyLevels">带入抽样级别</a-button>
                  </a-space>
                </a-descriptions-item>
              </a-descriptions>
            </div>
            <a-space v-if="canPreview && draft.samplingLevel && draft.qualityLevel" wrap :size="12" class="aql-rule">
              <template v-if="rule">
                <strong>应抽 {{ rule.aqlSample }}</strong>
                <span>接收数 Ac ≤ {{ rule.aqlAc }}</span>
                <span>拒收数 Re ≥ {{ rule.aqlRe }}</span>
                <a-button v-if="write('sampleQuantity') && displayDecimal(draft.sampleQuantity) !== String(rule.aqlSample)"
                  :disabled="busy" size="small" @click="draft.sampleQuantity = String(rule.aqlSample)">带入抽检数量</a-button>
              </template>
              <template v-else-if="previewFailed">
                <a-typography-text type="warning">未匹配到抽样规则，请核对批量与级别。</a-typography-text>
                <a-button size="small" :disabled="busy" @click="retry++">重试</a-button>
              </template>
              <template v-else>{{ previewArgs ? '正在匹配抽样规则…' : !draft.bizDate ? '请先填写检验日期。' : '请填写 2 至 99999999 的整数批量。' }}</template>
            </a-space>
          </RecordSection>
          <InlineFields :unsaved="dirty" :disabled="busy || !!outcome || !editable" />
          <BatchRows v-if="batch" ref="batchEditor" v-model:rows="batchRows" :kind="kind" :active="tab === 'base' && !outcome" :disabled="busy || !!outcome" :write="write" />
          <a-descriptions v-if="current && summary.length" bordered size="small" :column="{ xs: 1, sm: 1, md: 2 }">
            <a-descriptions-item v-for="key in summary" :key="key" :label="names[key]">
              {{ inspectionDisplay(current, key) }}
              <ReferenceValues v-if="inspectionReferences[key]" v-bind="inspectionReferences[key]" :label="names[key]" :enabled="shown(key)" inline />
            </a-descriptions-item>
          </a-descriptions>
        </a-tab-pane>
        <a-tab-pane v-for="group in groups" :key="group" :tab="names[group] + ' · ' + (inspectionLines(draft[group])?.length ?? '—')">
          <a-checkbox v-if="retained.includes(group)" :checked="confirmed.includes(group)" :disabled="busy || uploading"
            @change="confirmGroup(group, $event.target.checked)">
            已核对新来源，确认沿用原{{ names[group] }}
          </a-checkbox>
          <a-checkbox v-if="legacyGroups.includes(group)" :checked="assignKeys.includes(group)" :disabled="busy || uploading"
            @change="assignGroupKeys(group, $event.target.checked)">
            保存时为历史{{ names[group] }}补齐行标识，保存后可使用明细 Excel
          </a-checkbox>
          <InspectionLines :kind="kind" :group="group" :active="tab === group && !outcome" :draft="draft" :current="current" :files="files" :busy="busy || uploading"
            :editable="editable" :write="write" :roll-number="sourceRoll" :tolerance="tolerance" :unsaved="dirty" :sheet-rows="sheet[group]"
            :can-capture="group === 'flaws' && canCapture()" @photo="captureFlaw"
            @change="changeRows(group, $event)" />
        </a-tab-pane>
        <a-tab-pane v-if="current && view('number') && view('status')" key="links" tab="检验追溯">
          <InspectionLinks v-if="tab === 'links' && !dirty" :kind="kind" :id="current.id" :readonly="embedded" />
          <a-alert v-else-if="dirty" message="保存修改后查看关联记录" type="info" show-icon />
        </a-tab-pane>
        <a-tab-pane v-if="history.length" key="history" tab="处理记录">
          <RecordTable :table-id="TABLE_ID_CONST.INSPECTION_HISTORY[kind]" :columns="historyColumns" :data-source="history" row-key="key" bordered size="small" :pagination="false" />
        </a-tab-pane>
      </a-tabs>
    </div>
    <template #footer="{ close: leave }">
      <a-space wrap>
        <a-button :disabled="busy || uploading" @click="leave">{{ canSave && (!current || dirty) ? '取消' : '关闭' }}</a-button>
        <SavedBatchResult v-if="outcome" :result="outcome" :kind="kind" @saved="emit('reloadList', $event)" />
        <a-button v-if="canPrint()" :disabled="busy || uploading || dirty" @click="printSaved">打印检验单</a-button>
        <a-button
          v-if="canSave"
          type="primary"
          :loading="busy"
          :disabled="uploading || resolving || (!!current && !dirty)"
          data-design-button="保存"
          @click="save"
          >{{ batch ? '批量保存（' + batchRows.length + '）' : '保存' }}</a-button
        >
        <a-button
          v-for="op in outcome ? [] : operations(current)"
          :key="op"
          :danger="!['approve', 'submit'].includes(op)"
          :disabled="dirty || busy || uploading"
          :title="dirty ? '请先保存修改' : undefined"
          :data-design-button="actions[op]"
          :data-design-key="actions[op]"
          @click="current && transition(current, op)"
          >{{ actions[op] }}</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { referenceId, supplyReference, type SupplyReference } from '../references';
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import SavedBatchResult from '../saved-batch.vue';
  import { readBackIssue, readSaved, savedBatch, uncertain, unknownIssue, type SavedBatch } from '../saved-record';
  import dayjs from 'dayjs';
  import { Modal, message, type FormInstance } from 'ant-design-vue';
  import { supplyApi, type SupplyRow, type InspectionSource, type AqlRule } from '/@/api/business/supply/supply-api';
  import { inspectionGroups, inspectionLines, isInspectionGroup, levelFields, measuredVerdict, replaceable, type InspectionGroup } from '/@/api/business/supply/quality-lines';
  import { criterionAccess } from '/@/constants/business/quality/criterion/criterion-const';
  import { usePlanPreview } from './plan-preview';
  import { useInspectionSheet } from './test-sheet';
  import { printInspection } from './print-inspection';
  import InspectionLines from '/@/components/business/supply/inspection/components/line-table.vue';
  import { displayDecimal } from '/@/lib/decimal';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import { fileApi } from '/@/api/support/file-api';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import InspectionLinks from './links.vue';
  import BatchRows from './batch-rows.vue';
  import { actions } from '/@/api/business/supply/supply-meta';
  import {
    inspectionAccess,
    inspectionChanges,
    inspectionDisplay,
    inspectionIssue,
    inspectionValue,
    inspectionLabels as names,
    inspectionNumbers,
    inspectionResultColor,
    limit,
    type InspectionDraft,
    type InspectionKind,
    type BatchInspection,
    inspectionSources,
    planSources,
  } from '/@/api/business/supply/quality-model';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  const props = defineProps<{ kind: InspectionKind; navigation?: RecordNavigation; embedded?: boolean }>();
  const kind = props.kind;
  const emit = defineEmits(['reloadList', 'close']);
  const api = supplyApi(kind);
  const access = inspectionAccess(kind);
  const { user, meta, resource, operations, can, canExempt } = access;
  const selects =
    kind === 'FabricQuality'
      ? ({ sourceId: 'fabricQualitySource', inspectorId: 'fabricQualityInspector' } as const)
      : ({ sourceId: 'accessoryQualitySource', inspectorId: 'accessoryQualityInspector' } as const);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const outcome = ref<SavedBatch>();
  const form = ref<FormInstance>();
  const open = ref(false);
  const busy = ref(false);
  const current = ref<SupplyRow>();
  const draft = ref<InspectionDraft>({});
  const initial = ref<InspectionDraft>({});
  const batch = ref(false);
  const batchRows = ref<BatchInspection[]>([]);
  const batchEditor = ref<InstanceType<typeof BatchRows>>();
  const tab = ref('base');
  const source = ref<InspectionSource>();
  const sourceType = computed(() => draft.value.sourceType || 'RECEIPT');
  const sourceRoll = computed(() => {
    if (kind !== 'FabricQuality' || !source.value?.rollNumber || !shown('rolls') || !access.lineView('rolls', 'rollNo')) return undefined;
    if (!user.hasPermission('supply:fabricdelivery:query') || !user.canViewField('supplyFabricDelivery', 'rollNumber')) return undefined;
    if (sourceType.value === 'DELIVERY' || (sourceType.value === 'RECEIPT' && user.canViewField('supplyReceipt', 'sourceId')))
      return source.value.rollNumber.trim();
    return undefined;
  });
  const sourceParams = computed(() => ({ inspectionSource: sourceType.value }));
  const sourceOptions = computed(() => inspectionSources.filter((item) => access.write('sourceId', current.value, item.value)));
  const sourcePlaceholder = computed(() => inspectionSources.find((item) => item.value === sourceType.value)?.placeholder);
  const view = (key: string) => access.viewForSource(key, sourceType.value);
  const hint = computed(() =>
    batch.value
      ? '每条收货生成一张草稿。审核前可分别打开草稿补充分项检验记录。'
      : !view('sourceType')
      ? '仅收货检验可办理入库和不良退货。'
      : sourceType.value === 'RECEIPT'
      ? '合格部分可入库，不合格部分单独退货。'
      : '仅登记检验结果，不产生入库或退货额度。'
  );
  const files = ref<UploadPreviewFile[]>([]);
  const groups = computed(() => batch.value ? [] : inspectionGroups.filter(shown));
  const levels = {
    samplingLevel: ['I', 'II', 'III'].map(value => ({ value, desc: '一般检验水平 ' + value })),
    qualityLevel: ['1.0', '1.5', '2.5', '4.0', '6.5', '10'].map(value => ({ value, desc: value })),
  };
  const rule = ref<AqlRule>();
  const previewFailed = ref(false);
  const retry = ref(0);
  const canPreview = computed(() => open.value && !batch.value && editable.value && draft.value.inspectionType === 'SAMPLE' &&
    ['bizDate', 'samplingLevel', 'qualityLevel', 'quantity', 'sampleQuantity', 'aqlSample', 'aqlAc', 'aqlRe'].every(shown) &&
    (current.value?.aqlSample == null || draft.value.bizDate !== initial.value.bizDate || draft.value.samplingLevel !== initial.value.samplingLevel ||
      draft.value.qualityLevel !== initial.value.qualityLevel || displayDecimal(initial.value.quantity) !== displayDecimal(draft.value.quantity)));
  const previewArgs = computed(() => {
    const { bizDate, samplingLevel, qualityLevel, quantity } = draft.value;
    if (!canPreview.value || !bizDate || !samplingLevel || !qualityLevel || !quantity || !/^(?:[2-9]|[1-9]\d{1,7})$/.test(displayDecimal(quantity))) return;
    return { bizDate, samplingLevel, qualityLevel, quantity: displayDecimal(quantity) };
  });
  watch([previewArgs, retry], ([args], _, cleanup) => {
    rule.value = undefined;
    previewFailed.value = false;
    if (!args) return;
    const token = epoch;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.aql(args);
        if (!active || !valid(token)) return;
        if (!data || ![data.aqlSample, data.aqlAc, data.aqlRe].every(Number.isInteger) ||
          data.aqlSample > Number(args.quantity) || data.aqlAc < 0 ||
          data.aqlAc + 1 !== data.aqlRe || data.aqlRe > data.aqlSample) {
          throw new Error('抽样规则的样本量或判定阈值无效');
        }
        rule.value = data;
      } catch (error) {
        if (!active || !valid(token)) return;
        previewFailed.value = true;
        errorReporter.captureError(error);
      }
    }, 250);
    cleanup(() => {
      active = false;
      clearTimeout(timer);
    });
  });
  const uploading = ref(false);
  const capturing = ref(false);
  const resolving = ref(false);
  const imagesComplete = computed(() =>
    (draft.value.defectImages || '')
      .split(',')
      .filter(Boolean)
      .every((id) => files.value.some((file) => file.id === id))
  );
  function changeFiles(list: UploadPreviewFile[]) {
    if (!write('defectImages') || busy.value || !imagesComplete.value || !list.every((file) => file.id) || list.length > 9) return;
    files.value = [...list];
    draft.value.defectImages = list.map((file) => file.id).join(',');
  }
  function canCapture() {
    return open.value && !batch.value && !busy.value && imagesComplete.value && files.value.length < 9
      && write('defectImages') && write('flaws') && access.lineWrite('flaws', 'flawImages', current.value)
      && user.hasPermission('support:file:upload');
  }
  /** 平板相机或文件选择仅新增本单的缺陷图，上传过程中不能切换单据或移动疵点。 */
  async function captureFlaw(row: (typeof sheet.value.flaws)[number], image: File) {
    const token = epoch;
    if (!valid(token) || !canCapture() || uploading.value || !sheet.value.flaws.includes(row)) return;
    if (!/\.(jpe?g|png|webp)$/i.test(image.name) || !/^image\/(jpeg|png|webp)$/.test(image.type)
      || !image.size || image.size >= 10 * 1024 * 1024) return message.warning('请选用小于 10 MB 的 JPG、PNG 或 WebP 图片');
    const data = new FormData();
    data.append('file', image);
    capturing.value = uploading.value = true;
    try {
      const { data: file } = await fileApi.upload(data, FILE_FOLDER_TYPE_ENUM.COMMON.value);
      if (!valid(token) || !canCapture() || !sheet.value.flaws.includes(row)) return;
      if (!file?.id || typeof file.id !== 'string') throw new Error('缺陷图片上传失败，请重试');
      uploading.value = false;
      if (!files.value.some(item => item.id === file.id)) changeFiles([...files.value, file]);
      row.flawImages = [...new Set([...(row.flawImages || '').split(',').filter(Boolean), file.id])].join(',');
    } catch (error) {
      if (valid(token)) failed(error);
    } finally {
      if (token === epoch) capturing.value = uploading.value = false;
    }
  }
  const disabledTypes = computed(() => [
    ...(!access.write('sampleQuantity', current.value) || !extra.design.shown('sampleQuantity') && initial.value.inspectionType !== 'SAMPLE' ? ['SAMPLE'] : []),
    ...(draft.value.inspectionType !== 'EXEMPT' && (sourceType.value !== 'RECEIPT' || !eligible.value || !canExempt() || !write('rejected') ||
      inspectionGroups.some(group => inspectionLines(draft.value[group])?.length))
      ? ['EXEMPT']
      : []),
  ]);
  const eligible = computed(() => source.value?.exempt ??
    (!!initial.value.sourceId && draft.value.sourceId === initial.value.sourceId && current.value?.exempt === true));
  function changeMethod(method?: string | number) {
    if (method === 'EXEMPT' && write('rejected')) draft.value.rejected = '0';
    if (method !== 'SAMPLE') {
      delete draft.value.sampleQuantity;
      for (const key of Object.keys(levels)) if (write(key)) draft.value[key] = null;
    }
  }
  function changeType(type?: string | number) {
    const value = typeof type === 'string' && type ? type : 'RECEIPT';
    if (value === sourceType.value || !sourceOptions.value.some((item) => item.value === value)) return;
    draft.value.sourceType = value;
    delete draft.value.sourceId;
    void selectSource();
  }
  let sourceTicket = 0;
  async function selectSource() {
    const ticket = ++sourceTicket;
    const token = epoch;
    if (!current.value && source.value?.remaining && draft.value.quantity === displayDecimal(source.value.remaining)) delete draft.value.quantity;
    source.value = undefined;
    resolving.value = false;
    if (draft.value.inspectionType === 'EXEMPT') draft.value.inspectionType = 'FULL';
    const id = draft.value.sourceId;
    if (initial.value.qualityCustomerId && write('qualityCustomerId') &&
      (initial.value.sourceId !== id || initial.value.sourceType !== sourceType.value)) draft.value.qualityCustomerId = null;
    if (!id || !write('sourceId')) return;
    resolving.value = true;
    const before = draft.value.quantity;
    try {
      const { data } = await api.inspectionSources({ sourceType: sourceType.value, sourceId: id });
      if (ticket !== sourceTicket || !valid(token) || draft.value.sourceId !== id) return;
      const match = data.find((option) => option.value === id);
      source.value = match;
      if (!current.value && !before && !draft.value.quantity && match?.remaining && write('quantity'))
        draft.value.quantity = displayDecimal(match.remaining);
    } catch (error) {
      if (ticket === sourceTicket && valid(token)) errorReporter.captureError(error);
    } finally {
      if (ticket === sourceTicket) resolving.value = false;
    }
  }
  const extra = useInlineFields(resource);
  const { sheet, resetSheet, changeRows, validateRows, prepareRows } =
    useInspectionSheet(extra, open, draft, write, () => busy.value || uploading.value);
  const { planInfo, advice, tolerance, lockedPlan, expectedPlanId, checkingPlan, changedVersion, reloadPreview, confirmVersion,
    matching, unmatched, planFailed, retryPlan, recommendation, canApplyLevels, applyLevels, applySuggestedQuantity, canSavePreview } =
    usePlanPreview(kind, open, draft, initial, current, shown, write, source);
  const planReference = computed(() => referenceId(lockedPlan.value ? current.value?.qualityPlanId : expectedPlanId.value));
  const sourceMaterial = computed(() => {
    const item = source.value;
    if (!item || !open.value || tab.value !== 'base' || outcome.value || sourceType.value === 'MATERIAL'
      || !shown('materialId') || !write('sourceId') || item.value !== draft.value.sourceId
      || (current.value && initial.value.sourceId === item.value && sourceType.value === initial.value.sourceType)) return;
    return supplyReference(kind, 'materialId', item.materialId, item);
  });
  const editable = computed(() => access.editable(current.value));
  const canSave = computed(() => !outcome.value && editable.value && (!batch.value || can('batch')) && (meta.write.some(write) || extra.writable.value));
  const title = computed(() => meta.title + ' · ' + (outcome.value ? '保存结果' : current.value ? (view('number') && current.value.number) || '详情' : '新建'));
  function required(key: string) {
    if (key === 'sampleQuantity') return draft.value.inspectionType === 'SAMPLE';
    if (key === 'defect' && /[1-9]/.test(draft.value.rejected || '')) return true;
    return meta.required.includes(key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  }
  function shown(key: string) {
    if (key === 'sampleQuantity' && !batch.value && draft.value.inspectionType !== 'SAMPLE') return false;
    return view(key) && (required(key) || extra.design.shown(key));
  }
  function write(key: string) {
    if (isInspectionGroup(key)) {
      const group = key;
      return shown(group) && access.write(group, current.value) && replaceable(kind, group, initial.value[group],
        column => access.lineView(group, column), column => access.lineWrite(group, column, current.value));
    }
    if (key === 'sourceType' && !access.write('sourceId', current.value, sourceType.value)) return false;
    if (['sourceType', 'sourceId'].includes(key) && initial.value.qualityCustomerId && !write('qualityCustomerId')) return false;
    if (['sourceType', 'sourceId'].includes(key) && inspectionGroups.some(group =>
      inspectionLines(initial.value[group])?.length && !write(group))) return false;
    if (['sourceType', 'sourceId'].includes(key) && initial.value.inspectionType === 'EXEMPT' && (!canExempt() || !access.write('inspectionType', current.value)))
      return false;
    if (
      ['sourceType', 'sourceId'].includes(key) &&
      current.value &&
      ((!current.value.sourceType && key === 'sourceType') || !['quantity', 'rejected'].every((field) => access.write(field, current.value)))
    )
      return false;
    if (key === 'inspectionType' && initial.value.inspectionType === 'EXEMPT' && !canExempt()) return false;
    if (key === 'inspectionType' && initial.value.inspectionType === 'SAMPLE' && !access.write('sampleQuantity', current.value)) return false;
    if (key === 'inspectionType' && Object.keys(levels).some(field => initial.value[field] && !write(field))) return false;
    return shown(key) && access.write(key, current.value, sourceType.value);
  }
  const fields = computed(() =>
    meta.write.filter((key) => !isInspectionGroup(key) && (!(key in levels) || draft.value.inspectionType === 'SAMPLE') &&
      shown(key) && (!batch.value || ['bizDate', 'inspectorId', 'qualityCustomerId', 'inspectionItems', 'remark'].includes(key)))
  );
  const changes = computed(() => inspectionChanges(kind, draft.value, initial.value, write));
  const retained = computed(() => current.value && ('sourceId' in changes.value || 'sourceType' in changes.value)
    ? groups.value.filter(group => write(group) && inspectionLines(initial.value[group])?.length && !(group in changes.value))
    : []);
  const confirmed = ref<InspectionGroup[]>([]);
  const assignKeys = ref<InspectionGroup[]>([]);
  const legacyGroups = computed(() => groups.value.filter(group => group !== 'tests' && write(group)
    && inspectionLines(initial.value[group])?.some(row => !row.id)));
  watch(() => [draft.value.sourceType, draft.value.sourceId], () => { confirmed.value = []; });
  function assignGroupKeys(group: InspectionGroup, checked: boolean) {
    if (!legacyGroups.value.includes(group) || busy.value || uploading.value) return;
    assignKeys.value = assignKeys.value.filter(item => item !== group);
    if (checked) assignKeys.value.push(group);
  }
  function confirmGroup(group: InspectionGroup, checked: boolean) {
    if (!retained.value.includes(group) || busy.value || uploading.value) return;
    confirmed.value = confirmed.value.filter(item => item !== group);
    if (checked) confirmed.value.push(group);
  }
  const dirty = computed(() => open.value && !outcome.value && (Object.keys(changes.value).length > 0 || assignKeys.value.length > 0 || batchRows.value.length > 0 || extra.dirty.value));
  // 数量、理化各自判定。项目被裁剪或实测未获授权时，不能以其余项目推断整批合格。
  const labResult = computed(() => {
    if (!current.value || dirty.value || !shown('tests') || !access.lineView('tests', 'testName') || !access.lineView('tests', 'testResult')) return;
    const tests = inspectionLines(current.value.tests);
    if (!tests?.length) return;
    if (tests.some(row => row.criterionId) && !['parentId', 'disabledFlag', 'accepted'].every(criterionAccess(user).view)) return;
    for (const row of tests) {
      const keys = levelFields.some(key => row[key]) ? levelFields : ['testMin', 'testMax', 'testValue'];
      if (!row.testName?.trim() || !row.testResult || !keys.every(key => access.lineView('tests', key)) ||
        measuredVerdict(row) !== row.testResult) return;
    }
    return tests.some(row => row.testResult === '不合格') ? '不合格' : '合格';
  });
  const summary = computed(() =>
    meta.read.filter((key) => {
      if (meta.write.includes(key) || ['number', 'status', 'result', 'qualityPlanId'].includes(key) || Object.hasOwn(planSources, key) || !shown(key)) return false;
      if (['accepted', 'scoreResult'].includes(key) && dirty.value) return false;
      if (key.startsWith('aql') && (canPreview.value || draft.value.inspectionType !== 'SAMPLE' ||
        ['bizDate', 'qualityLevel', 'samplingLevel', 'quantity'].some(field => field in changes.value) ||
        (key === 'aqlResult' && 'rejected' in changes.value))) return false;
      if (('sourceId' in changes.value || 'sourceType' in changes.value) && !key.endsWith('Time')) return false;
      return current.value?.[key] != null;
    })
  );
  const inspectionReferences = computed(() => {
    const links: Record<string, SupplyReference> = {};
    const row = current.value;
    if (!open.value || tab.value !== 'base' || !row || outcome.value) return links;
    for (const key of [...summary.value, ...fields.value.filter(key => !write(key))]) {
      if (!shown(key)) continue;
      const link = supplyReference(kind, key, row[key], row);
      if (link) links[key] = link;
    }
    return links;
  });
  const historyColumns = [
    { dataIndex: 'time', title: '操作时间', width: 204 },
    { dataIndex: 'eventName', title: '处理动作', width: 140 },
  ];
  const history = computed(() =>
    view('status')
      ? current.value?.history?.map(({ time, action }, index) => ({
          key: index,
          time: time.replace('T', ' '),
          eventName: action === 'add' ? '新建' : action === 'update' ? '修改' : actions[action] || action,
        })) ?? []
      : []
  );
  function originalLabel(key: string) {
    if (key === 'sourceId' && source.value) return { [source.value.value]: source.value.label };
    const value = initial.value[key];
    return current.value && value ? { [value]: inspectionDisplay(current.value, key) } : undefined;
  }

  let epoch = 0;
  let session = captureSession();
  let confirm: ReturnType<typeof Modal.confirm> | undefined;
  const valid = (token: number) => token === epoch && isCurrentSession(session) && can('query');
  const canPrint = () => !outcome.value && !!current.value && can('query') && can('export') && view('number') && view('status');
  async function printSaved() {
    const token = epoch;
    const row = current.value;
    if (!row || !valid(token) || !canPrint() || busy.value || uploading.value || dirty.value) return;
    busy.value = true;
    try {
      const { data } = await api.inspectionPrint(row.id);
      if (!valid(token) || !canPrint() || dirty.value) return;
      if (data.id !== row.id || data.version !== row.version) return message.warning('单据已变化，请重新打开后打印');
      printInspection(data, kind, access, shown, extra.design.rowFields.value);
    } catch (error) {
      if (valid(token)) failed(error);
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function close() {
    const notify = props.embedded && (open.value || busy.value);
    ++epoch;
    ++sourceTicket;
    confirm?.destroy();
    outcome.value = undefined;
    confirm = undefined;
    open.value = false;
    resetSheet();
    assignKeys.value = [];
    busy.value = false;
    current.value = undefined;
    initial.value = {};
    draft.value = {};
    files.value = [];
    batchRows.value = [];
    source.value = undefined;
    capturing.value = uploading.value = resolving.value = batch.value = false;
    if (notify) emit('close');
  }
  function requestClose() {
    if (busy.value || uploading.value || confirm) return false;
    return panel.value?.requestClose() ?? !open.value;
  }
  async function showModal(row?: Pick<SupplyRow, 'id'>, origin?: { type: string; id: string }, multiple = false) {
    if (open.value || busy.value || confirm || !can('query')) return;
    session = captureSession();
    const token = ++epoch;
    busy.value = true;
    try {
      batch.value = multiple;
      tab.value = 'base';
      const type = origin?.type ?? (multiple || !access.write('sourceType') ? 'RECEIPT' : sourceOptions.value[0]?.value || 'RECEIPT');
      if (!row) {
        if (!access.editable() || (multiple && !can('batch'))) return;
        const missing = meta.required.filter((key) => !access.write(key, undefined, type));
        if (type !== 'RECEIPT' && !access.write('sourceType')) missing.push('sourceType');
        if (missing.length) {
          message.warning('缺少必填项或来源权限，请核对' + missing.map((key) => names[key]).join('、'));
          return;
        }
      }
      if (origin) {
        const { data } = await api.inspectionSources({ sourceType: type, sourceId: origin.id });
        if (!valid(token)) return;
        source.value = data.find((item) => item.value === origin.id);
        if (!source.value) {
          message.warning('来源不可用，请核对剩余额度、状态及权限');
          return;
        }
      }
      const detail = row ? (await api.detail(row.id)).data : undefined;
      if (!valid(token) || row?.id !== detail?.id) return;
      await extra.load(detail?.id, detail?.version);
      if (!valid(token)) return;
      const values = recordValues(detail);
      if (!detail) {
        if (view('sourceType')) values.sourceType = type;
        if (source.value) {
          values.sourceId = source.value.value;
          values.quantity = source.value.remaining;
        }
        values.bizDate = dayjs().format('YYYY-MM-DD');
        values.inspectionType = 'FULL';
        values.rejected = '0';
      }
      draft.value = values;
      resetSheet(detail, values);
      initial.value = { ...values };
      open.value = true;
    } catch (error) {
      if (valid(token)) errorReporter.captureError(error);
    } finally {
      if (token === epoch) {
        busy.value = false;
        if (props.embedded && !open.value) emit('close');
      }
    }
  }
  function recordValues(detail?: SupplyRow) {
    current.value = detail;
    const values: InspectionDraft = {};
    const type = typeof detail?.sourceType === 'string' ? detail.sourceType : 'RECEIPT';
    for (const key of meta.write) {
      const value = detail?.[key];
      if (access.viewForSource(key, type) && typeof value === 'string') values[key] = value;
    }
    files.value = detail && access.viewForSource('defectImages', type) && Array.isArray(detail.defectFiles) ? detail.defectFiles : [];
    return values;
  }
  function reload() {
    close();
    emit('reloadList');
  }
  function failed(error: unknown) {
    const response = error as { data?: { code?: number }; response?: { status?: number } };
    const code = response?.data?.code;
    if (code === 30004 || code === 30038 || (code == null && response?.response?.status !== 403)) reload();
  }
  async function save() {
    if (!open.value || busy.value || uploading.value || resolving.value || !canSave.value || !valid(epoch) || (current.value && !dirty.value)) return;
    const token = epoch;
    const before = current.value;
    const restore = panel.value?.captureScroll?.();
    let submitted = false;
    let saved = false;
    let savedId = before?.id;
    async function finish(id?: string) {
      await nextTick();
      if (!valid(token)) return false;
      panel.value?.resetChanges?.();
      await restore?.();
      if (!valid(token)) return false;
      busy.value = false;
      emit('reloadList', id);
      return !outcome.value?.issue;
    }
    busy.value = true;
    try {
      if (batch.value) {
        if (!batchRows.value.length || batchRows.value.length > 50) {
          message.warning('请选择 1 至 50 张收货单');
          return;
        }
        const commands = [];
        for (const [index, row] of batchRows.value.entries()) {
          const values: InspectionDraft = { ...draft.value, ...row.values, sourceId: row.source.value };
          if (values.inspectionType === 'EXEMPT' && (!canExempt() || !row.source.exempt)) {
            batchEditor.value?.reveal(row);
            message.warning('第 ' + (index + 1) + ' 行不符合免检条件，请重新选择检验方式');
            return;
          }
          const needed = (key: string) =>
            key === 'sampleQuantity'
              ? values.inspectionType === 'SAMPLE'
              : (key === 'defect' && /[1-9]/.test(values.rejected || '')) || required(key);
          const issue =
            inspectionIssue(kind, values, undefined, write, needed) ?? mainViolation(extra.design.schema.value?.appearance, values, undefined, write);
          if (issue) {
            batchEditor.value?.reveal(row);
            message.warning('第 ' + (index + 1) + ' 行：' + issue.message);
            return;
          }
          commands.push(extra.attach({ values: inspectionChanges(kind, values, undefined, write) }));
        }
        if (!extra.validate() || !valid(token) || !canSave.value) return;
        submitted = true;
        const result = await api.batches(commands, extra.design.actionConfig());
        if (!valid(token)) return;
        saved = true;
        outcome.value = savedBatch(result?.data, commands.length);
        if (!outcome.value.issue) message.success('已保存 ' + commands.length + ' 张检验草稿');
        return await finish();
      }
      const old = current.value ? initial.value : undefined;
      if (draft.value.inspectionType === 'EXEMPT' && sourceType.value === 'RECEIPT' && (!canExempt() || !eligible.value)) {
        message.warning('请核对免检权限及物料分类的免检标记');
        return;
      }
      const issue =
        inspectionIssue(kind, draft.value, old, write, required) ?? mainViolation(extra.design.schema.value?.appearance, draft.value, old, write);
      if (issue) {
        message.warning(issue.message);
        if (groups.value.some(group => group === issue.key)) {
          tab.value = issue.key;
          return;
        }
        tab.value = 'base';
        await nextTick();
        if (valid(token)) form.value?.scrollToField?.(issue.key, { block: 'center' });
        return;
      }
      if (previewArgs.value && !rule.value) {
        tab.value = 'base';
        message.warning(previewFailed.value ? '请重试抽样规则预览后再保存' : '抽样规则正在匹配，请核对后再保存');
        return;
      }
      if (rule.value && displayDecimal(draft.value.sampleQuantity) !== String(rule.value.aqlSample) && write('sampleQuantity')) {
        message.warning('请按 AQL 规则抽检 ' + rule.value.aqlSample + ' 件');
        return;
      }
      if (sourceRoll.value && write('rolls')) {
        const rolls = inspectionLines(draft.value.rolls);
        if (rolls?.length && (rolls.length > 1 || rolls[0].rollNo.trim() !== sourceRoll.value)) {
          tab.value = 'rolls';
          message.warning('请核对来源，仅可登记送货卷号 ' + sourceRoll.value);
          return;
        }
      }
      const values = inspectionChanges(kind, draft.value, old, write);
      for (const group of retained.value) values[group] = inspectionValue(group, draft.value);
      for (const group of assignKeys.value) {
        if (legacyGroups.value.includes(group)) values[group] = inspectionValue(group, draft.value);
      }
      const invalidRow = validateRows(values);
      if (invalidRow) {
        tab.value = invalidRow.group;
        message.warning(invalidRow.message);
        return;
      }
      const unchecked = retained.value.find(group => !confirmed.value.includes(group));
      if (unchecked) {
        tab.value = unchecked;
        message.warning('来源已变化，请重填、清空或确认沿用原' + names[unchecked]);
        return;
      }
      if (!extra.validate() || !valid(token) || !canSave.value) return;
      prepareRows(values);
      if (current.value && !Object.keys(values).length) {
        if (!extra.dirty.value) return;
        submitted = true;
        await extra.saveOnly();
      } else {
        if (changedVersion.value) {
          message.warning('请先核对新方案和实际抽检数量');
          return;
        }
        if (checkingPlan.value) {
          message.warning(planFailed.value ? '请重试检验方案预览后再保存' : '检验方案正在重新匹配，请核对后再保存');
          return;
        }
        if (!canSavePreview()) {
          message.warning('方案权限或匹配条件已变化，请重新打开检验单并核对抽检建议');
          return;
        }
        const expected = expectedPlanId.value;
        try {
          const command = extra.attach({ id: before?.id, version: before?.version, values,
            ...(expected != null ? { expectedPlanId: expected } : {}) });
          submitted = true;
          savedId = (await api.save(command, extra.design.actionConfig()))?.data;
        } catch (error) {
          if (valid(token) && expected != null && !uncertain(error)) reloadPreview(expected);
          throw error;
        }
      }
      saved = true;
      const allowed = () => valid(token) && open.value && current.value === before;
      if (!allowed()) return false;
      const detail = await readSaved(savedId, before, api.detail, extra, allowed);
      if (!allowed()) return false;
      if (!detail) outcome.value = { ids: [], issue: readBackIssue };
      else {
        ++sourceTicket;
        resolving.value = false;
        source.value = undefined;
        confirmed.value = [];
        assignKeys.value = [];
        const values = recordValues(detail);
        draft.value = values;
        resetSheet(detail, values);
        initial.value = { ...values };
        const visible = tab.value === 'links' ? view('number') && view('status') :
          tab.value === 'history' ? history.value.length : groups.value.some(key => key === tab.value);
        if (!visible) tab.value = 'base';
        message.success('已保存检验单草稿');
      }
      return await finish(detail?.id);
    } catch (error) {
      if (!valid(token)) return false;
      errorReporter.captureError(error);
      if (!saved && (!submitted || !uncertain(error))) return false;
      outcome.value = { ids: [], issue: saved ? readBackIssue : unknownIssue };
      return await finish();
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function transition(row: SupplyRow, op: string) {
    if (busy.value || outcome.value || uploading.value || confirm || dirty.value || !operations(row).includes(op) || (open.value && current.value?.id !== row.id))
      return;
    if (!open.value) session = captureSession();
    const token = epoch;
    if (!valid(token)) return;
    confirm = Modal.confirm({
      title: '确认' + actions[op] + '「' + ((view('number') && row.number) || meta.title) + '」？',
      content: ({
        submit: '提交后锁定检验内容，撤回后方可编辑。',
        unsubmit: '撤回后可修改草稿，再次提交时重新计算扣分判定。',
        approve: '审核后锁定检验数据。按公司设置，可能生成入库、退货或整卷短码盘点单，并执行审核、过账。',
        shortageCount: '请确认已量完整卷。将以该卷实测量创建库存盘点草稿，审核、过账请到库存盘点办理。',
        reverse: '冲销会同步撤销本次自动生成的退货单。请先撤销其他有效下游单据。',
        void: '作废后释放已占用的收货数量。',
      } as Record<string, string>)[op],
      okText: actions[op],
      cancelText: '取消',
      okType: ['approve', 'submit'].includes(op) ? 'primary' : 'danger',
      async onOk() {
        if (!valid(token) || busy.value || dirty.value || !operations(row).includes(op)) return;
        busy.value = true;
        try {
          await api.transition(op, { id: row.id, version: row.version });
          if (!valid(token)) return;
          message.success(actions[op] + '成功');
          reload();
        } catch (error) {
          if (valid(token)) failed(error);
        } finally {
          if (token === epoch) busy.value = false;
        }
      },
      afterClose() {
        if (token === epoch) confirm = undefined;
      },
    });
  }
  watch(() => [user.loginStamp, user.permissionsReady, user.permissionVersion, user.fieldPermissionMap, can('query'), ...meta.read.map(access.view)], close);
  onBeforeUnmount(close);
  defineExpose({ open, busy, dirty, showModal, requestClose, transition });
</script>
<style scoped>
  .inspection-sheet {
    display: grid;
    gap: var(--record-section-gap);
    grid-template-columns: minmax(0, 1fr);
  }
  .inspection-fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px 16px;
  }
  .aql-rule {
    margin-top: 12px;
    border-top: 1px solid var(--di-border);
    padding-top: 12px;
  }
  .inspection-fields .ant-form-item {
    min-width: 0;
    margin: 0;
  }
  .inspection-fields .ant-input-number,
  .inspection-fields .ant-picker {
    width: 100%;
  }
  .wide {
    grid-column: 1 / -1;
  }
  .value {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .inspection-sheet :deep(.ant-tabs-tabpane-active) {
    display: grid;
    gap: var(--record-section-gap);
    grid-template-columns: minmax(0, 1fr);
  }
  @container (max-width: 540px) {
    .inspection-fields {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
