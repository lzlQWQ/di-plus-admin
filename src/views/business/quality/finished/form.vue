<template>
  <RecordPanel
    ref="panel"
    class="finished-panel"
    :open="visible"
    :title="savedIssue ? '保存结果' : title"
    :navigation="savedIssue ? undefined : original && (props.navigation?.recordKey == null || props.navigation.recordKey === original.id) ? props.navigation : undefined"
    :busy="locked"
    :dirty="!savedIssue && dirty"
    :draft="tracked"
    :change-labels="titles"
    :tracking-ready="!savedIssue && extra.ready.value"
    :save-changes="savedIssue ? undefined : editable ? save : undefined"
    save-label="保存草稿"
    @close="reset"
  >
    <a-alert v-if="savedIssue" type="warning" show-icon :message="savedIssue" />
    <div v-else class="sheet">
      <RecordSection class="sheet-card" title="检验信息">
        <template #meta>
          <a-tag v-if="original?.status && view('status')" :color="colors[original.status]">{{ states[original.status] }}</a-tag>
          <a-tag v-if="!dirty && original?.pendingResult && view('passed')" color="gold">待确认</a-tag>
          <a-tag v-else-if="!dirty && original && view('passed') && original.passed != null" :color="original.passed ? 'success' : 'error'">{{
            original.passed ? '合格' : '不合格'
          }}</a-tag>
          <span v-if="!dirty && original && view('goodQty') && original.goodQty != null">合格 {{ displayDecimal(original.goodQty) }} 件</span>
          <span v-if="collapsed">{{ brief }}</span>
          <a-button type="link" :aria-expanded="!collapsed" @click="collapsed = !collapsed"
            >{{ collapsed ? '展开单头' : '收起单头' }}<DownOutlined v-if="collapsed" /><UpOutlined v-else
          /></a-button>
        </template>
        <div v-show="!collapsed">
          <dl v-if="summary.length" class="summary">
            <div v-for="key in summary" :key="key" :data-design-field="key" :class="{ wide: key === 'remark' || key === 'requirement' }">
              <dt>{{ titles[key] }}</dt>
              <dd class="readonly">
                <a
                  v-if="key === 'mpsNo' && draft.mpsId && view('mpsId') && router && original && !dirty && !locked"
                  title="查看生产制单"
                  @click="openMps"
                  >{{ draft.mpsNo }}</a
                >
                <a
                  v-else-if="key === 'sampleNo' && draft.sampleId && view('sampleId') && router && original && !dirty && !locked"
                  title="查看样品订单"
                  @click="openSample"
                  >{{ draft.sampleNo }}</a
                >
                <template v-else>{{ headerText(key) }}</template>
                <ReferenceValues v-if="key === 'productionNo' && draft.productionId" inline source="productionOrder" label="生产订单" :id="draft.productionId" :enabled="!collapsed && view('mpsId') && view('productionNo')" />
                <ReferenceValues v-if="key === 'itemCode' && draft.itemId" inline source="productItem" label="款号" :id="draft.itemId" :enabled="!collapsed && view('mpsId') && view('itemCode')" />
                <ReferenceValues v-if="key === 'mpsNo'" inline source="mpsOrder" label="制单" :id="draft.mpsId" :enabled="!collapsed && view('mpsId')" />
                <ReferenceValues v-if="key === 'sampleNo'" inline source="sampleOrder" label="样品订单" :id="draft.sampleId" :enabled="!collapsed && view('sampleId')" />
                <ReferenceValues v-if="key === 'planName'" inline source="qualityPlan" label="检验方案" :id="draft.planId" :enabled="!collapsed && view('planId')" />
                <ReferenceValues v-if="key === 'parentNo'" inline source="finishedInspection" label="原检验单" :id="draft.parentId" :enabled="!collapsed && view('parentId')" />
              </dd>
            </div>
          </dl>
          <a-form v-if="editable" class="header-grid" :model="draft" layout="vertical" :disabled="locked">
            <a-form-item
              v-for="key in fields"
              :key="key"
              :label="titles[key]"
              :name="key"
              :required="write(key) && required(key)"
              :data-design-field="key"
              :class="{ wide: key === 'remark' }"
            >
              <template v-if="!write(key)">
                <span class="readonly">{{ headerText(key) }}</span>
                <span v-if="key !== 'date'" class="blocked">【无修改权限】</span>
              </template>
              <a-date-picker
                v-else-if="key === 'date'"
                :value="draft.date"
                :allow-clear="false"
                value-format="YYYY-MM-DD"
                aria-label="送检日期"
                @change="changeDate"
              />
              <a-select
                v-else-if="key === 'inspectionStage'"
                v-model:value="draft.inspectionStage"
                aria-label="检验阶段"
                placeholder="选择阶段"
                :options="stageOptions"
              />
              <DecimalNumber
                v-else-if="key === 'batchQty' || key === 'inspectionQty' || key === 'badQty' || key === 'minorQty' || key === 'majorQty'"
                v-model:value="draft[key]"
                :aria-label="titles[key]"
                :controls="false"
              />
              <a-textarea v-else v-model:value="draft.remark" :maxlength="1000" :auto-size="{ minRows: 1, maxRows: 4 }" aria-label="备注" />
            </a-form-item>
          </a-form>
          <a-space v-if="editable" class="hint" wrap>
            <strong v-if="availableQty != null">本次可送检 {{ displayDecimal(availableQty) }} 件</strong>
            <span v-if="parent">复检保留原检验记录，不占初检件数，也不增加入库额度。</span>
            <span v-else-if="!original">分批送检请按本批件数填写。抽检时实检件数填样本量。</span>
            <a-button
              v-if="write('inspectionQty') && shown('batchQty') && draft.batchQty"
              size="small"
              :disabled="locked"
              @click="draft.inspectionQty = draft.batchQty"
              >全检带入件数</a-button
            >
            <span v-if="!original">保存后锁定送检日期和方案。</span>
          </a-space>
          <CriterionPicker
            v-if="canPickResult"
            kind="ITEM"
            with-levels
            :target="draft"
            :disabled="locked"
            :remaining="2000 - lines.length"
            :existing="existingResult"
            :apply-batch="pickResults"
          />
          <InlineFields :disabled="!editable || locked" :unsaved="dirty || locked" />
        </div>
      </RecordSection>
      <section v-if="tabs.length" class="sheet-card">
        <a-tabs v-model:active-key="tab" size="small">
          <a-tab-pane v-for="item in tabs" :key="item.key" :tab="item.label" :disabled="locked" />
          <template #rightExtra><RowSettings v-if="tab !== 'defect'" group="lines" :disabled="locked || dirty" /></template>
        </a-tabs>
        <a-form v-if="tab === 'defect'" :model="draft" layout="vertical">
          <a-form-item
            v-if="shown('defect')"
            name="defect"
            label="缺陷描述"
            data-design-field="defect"
            :required="write('defect') && (required('defect') || defective)"
          >
            <a-textarea
              v-if="write('defect')"
              v-model:value="draft.defect"
              :disabled="locked"
              :maxlength="1000"
              show-count
              :auto-size="{ minRows: 3, maxRows: 8 }"
              aria-label="缺陷描述"
              placeholder="有不良件或项目判定不合格时，请说明缺陷和位置"
            />
            <template v-else
              ><span class="readonly">{{ draft.defect || '—' }}</span
              ><span v-if="editable" class="blocked">【无修改权限】</span></template
            >
          </a-form-item>
          <a-form-item
            v-if="shown('defectImages')"
            name="defectImages"
            label="缺陷图片"
            data-design-field="defectImages"
            :required="write('defectImages') && required('defectImages')"
          >
            <FileUpload
              :default-file-list="files"
              multiple
              accept=".jpg,.jpeg,.png,.webp"
              :max-upload-size="9"
              button-text="添加图片"
              :disabled="busy || !write('defectImages') || !imagesComplete"
              @pending="toggleUpload('defect', $event)"
              @change="changeFiles"
            />
            <span v-if="editable && !write('defectImages')" class="blocked">【无修改权限】</span>
            <span v-if="!imagesComplete" class="hint">部分原图不可访问，已保留原关联。</span>
          </a-form-item>
          <a-form-item v-if="shown('prenatalImages')" name="prenatalImages" label="产前图片" data-design-field="prenatalImages">
            <FileUpload
              :default-file-list="draft.prenatalFiles ?? []"
              multiple
              accept=".jpg,.jpeg,.png,.webp"
              :max-upload-size="9"
              button-text="添加产前图"
              :disabled="busy || !write('prenatalImages') || !availableImages(draft.prenatalImages, draft.prenatalFiles)"
              @pending="toggleUpload('prenatal', $event)"
              @change="prenatalFiles"
            />
            <span v-if="!availableImages(draft.prenatalImages, draft.prenatalFiles)" class="hint">部分产前图不可访问，已保留原关联。</span>
          </a-form-item>
        </a-form>
        <template v-else>
          <a-space v-if="tab === 'RESULT' && write('resultStatus')" wrap>
            <span>{{ matched.length === activeRows.length ? '整组判定' : '筛选内判定' }}（{{ matched.length }} 项）</span>
            <a-button v-for="item in resultChoices" :key="item.value" :disabled="locked || !matched.length" @click="setResultGroup(item.value)">{{
              item.label
            }}</a-button>
            <span class="hint">待确认项目可存草稿，完成判定后才能审核。</span>
          </a-space>
          <RecordTable
            @column-visibility="rowAnchors.changed"
            :table-id="TABLE_ID_CONST.EMBEDDED.FINISHED_LINES"
            :key="tab"
            :row-key="lineKey"
            :columns="sourceDisplayColumns"
            ref="detailTable"
            :data-source="activeRows"
            :local-page="localPage"
            @local-rows="syncRows"
            @query-change="queryChanged"
            :pagination="false"
            size="small"
            bordered
            :scroll="{ x: 'max-content' }"
          >
            <template #bodyCell="{ column, record, text }">
              <template v-if="column.dataIndex === 'idx'">{{ rowNumber(record) }}</template>
              <a-select
                v-else-if="column.dataIndex === 'resultStatus' && write('resultStatus')"
                v-model:value="record.resultStatus"
                :options="resultChoices"
                aria-label="项目检验结果"
                :disabled="locked"
              />
              <template v-else-if="column.dataIndex === 'resultStatus'">{{ resultNames[record.resultStatus] || '—' }}</template>
              <template v-else-if="column.dataIndex === 'resultImages'">
                <FileUpload
                  :key="lineKey(record)"
                  :default-file-list="record.resultFiles ?? []"
                  multiple
                  accept=".jpg,.jpeg,.png,.webp"
                  :max-upload-size="9"
                  button-text="添加项目图"
                  :disabled="busy || !write('resultImages') || !availableImages(record.resultImages, record.resultFiles)"
                  @pending="toggleUpload('result-' + lineKey(record), $event)"
                  @change="resultFiles(record, $event)"
                />
                <span v-if="!availableImages(record.resultImages, record.resultFiles)" class="hint">原图不可访问，已保留原关联。</span>
              </template>
              <a-button
                v-else-if="column.dataIndex === 'removeResult'"
                type="link"
                danger
                :disabled="locked || !canRemoveResult(record)"
                @click="removeResult(record)"
                >移除</a-button
              >
              <RowCell v-else-if="column.dynamic" group="lines" :item="column.dynamic" :rows="[record]" :editable="write('lines') && !locked" />
              <a-input
                v-else-if="column.dataIndex === 'craftPosition' && write('craftPosition')"
                v-model:value="record.craftPosition"
                :maxlength="160"
                aria-label="检验工艺部位"
                :disabled="locked"
              />
              <FileUpload
                v-else-if="column.dataIndex === 'craftImages'"
                :key="lineKey(record)"
                :default-file-list="record.craftFiles ?? []"
                multiple
                accept=".jpg,.jpeg,.png,.webp"
                :max-upload-size="9"
                button-text="添加工艺图"
                :disabled="busy || !write('craftImages') || !availableImages(record.craftImages, record.craftFiles)"
                @pending="toggleUpload('craft-' + lineKey(record), $event)"
                @change="craftFiles(record, $event)"
              />
              <a-radio-group
                v-else-if="column.dataIndex === 'bomInspected' && write('bomInspected')"
                v-model:value="record.bomInspected"
                :disabled="locked"
                aria-label="用料检查状态"
              >
                <a-radio :value="true">已检</a-radio><a-radio :value="false">未检</a-radio>
              </a-radio-group>
              <template v-else-if="column.dataIndex === 'bomInspected' || column.dataIndex === 'priorBomInspected'">{{
                text == null ? '—' : text ? '已检' : '未检'
              }}</template>
              <DecimalNumber
                v-else-if="['actual', 'washActual', 'minorDefects', 'majorDefects'].includes(column.dataIndex) && write(column.dataIndex)"
                v-model:value="record[column.dataIndex]"
                :disabled="locked"
                :controls="false"
                :aria-label="titles[column.dataIndex]"
              />
              <a-radio-group
                v-else-if="column.dataIndex === 'qualified' && record.kind !== 'SIZE' && write('qualified')"
                v-model:value="record.qualified"
                :disabled="locked"
                aria-label="项目判定"
              >
                <a-radio :value="true">合格</a-radio><a-radio :value="false">不合格</a-radio>
              </a-radio-group>
              <a-input
                v-else-if="column.dataIndex === 'note' && write('note')"
                v-model:value="record.note"
                :maxlength="500"
                :disabled="locked"
                aria-label="项目说明"
              />
              <template v-else>
                <template v-if="column.dataIndex === 'qualified'">
                  <a-tag v-if="verdict(record) != null" :color="verdict(record) ? 'success' : 'error'">{{
                    verdict(record) ? '合格' : '不合格'
                  }}</a-tag>
                  <span v-else>{{ record.kind === 'SIZE' ? '按实测值判定' : '—' }}</span>
                </template>
                <template v-else>{{ numeric.has(column.dataIndex) ? displayDecimal(text) : text ?? '—' }}</template>
                <span v-if="editable && inputColumn(column.dataIndex)" class="blocked">【无修改权限】</span>
              </template>
            </template>
          </RecordTable>
          <div v-if="hasPages" class="query-table-page">
            <a-pagination
              :current="page"
              :page-size="size"
              :total="matched.length"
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
      <a-space v-if="original" wrap class="hint"
        ><span v-for="key in auditKeys.filter(view)" :key="key">{{ titles[key] }} {{ auditTime(original[key]) }}</span></a-space
      >
    </div>
    <template #footer="{ close }">
      <a-button v-if="savedIssue" @click="requestClose">关闭</a-button>
      <a-space v-else wrap>
        <a-button :disabled="locked" @click="close">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="editable"
          type="primary"
          data-design-button="保存"
          :loading="busy"
          :disabled="uploading || (!!original && !dirty)"
          @click="save"
          >保存草稿</a-button
        >
        <a-button
          v-if="original && recheck(original)"
          :disabled="locked || dirty"
          data-design-button="复检"
          data-design-key="复检"
          @click="startRecheck(original)"
          >复检</a-button
        >
        <a-button v-if="original && view('parentId') && original.parentId" :disabled="locked || dirty" @click="showModal(original.parentId)"
          >查看原单</a-button
        >
        <a-button
          v-for="op in available"
          :key="op"
          :data-design-button="actions[op]"
          :data-design-key="actions[op]"
          :danger="op === 'void'"
          :disabled="locked || dirty"
          @click="transition(op)"
          >{{ actions[op] }}</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { nextTick, computed, inject, onBeforeUnmount, ref, toRaw, watch } from 'vue';
  import { routerKey } from 'vue-router';
  import dayjs from 'dayjs';
  import Decimal from 'decimal.js';
  import { Modal, message } from 'ant-design-vue';
  import { DownOutlined, UpOutlined } from '@ant-design/icons-vue';
  import { detailHeader, useDetailPage, useSourceRowNumber } from '/@/components/business/design/detail-page';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { useUserStore } from '/@/store/modules/system/user';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import CriterionPicker from '/@/views/business/quality/criterion/components/criterion-picker.vue';
  import type { QualityCriterionVO } from '/@/api/business/quality/criterion/criterion-model';
  import type { ResultStatus } from '/@/api/business/quality/finished/finished-model';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { Id } from '/@/types/id';
  import { finishedApi as api } from '/@/api/business/quality/finished/finished-api';
  import {
    headerInputs,
    lineInputs,
    requiredFields,
    type Action,
    type Inspection,
    type InspectionLine,
    type Source,
    type Kind,
  } from '/@/api/business/quality/finished/finished-model';
  import {
    actions,
    operations,
    colors,
    states,
    stages,
    numeric,
    titles,
    auditKeys,
    auditTime,
    useFinishedAccess,
    meta,
    changes,
    lineChanges,
    quantityIssue,
    summaryKeys,
    groups,
  } from './access';
  const props = defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore();
  const router = inject(routerKey, null);
  const stageOptions = Object.entries(stages).map(([value, label]) => ({ value, label }));
  const { can, view, write: canWrite, missing, allowed, transfer, sampleTransfer, recheck } = useFinishedAccess();
  const savedIssue = ref('');
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const extra = useInlineFields(meta.resource);
  const rows = useRowColumns(extra.design);
  const busy = ref(false),
    pendingUploads = ref(new Set<string>()),
    visible = ref(false),
    collapsed = ref(false);
  const uploading = computed(() => pendingUploads.value.size > 0);
  function toggleUpload(key: string, pending: boolean) {
    if (pending) pendingUploads.value.add(key);
    else pendingUploads.value.delete(key);
  }
  const locked = computed(() => busy.value || uploading.value);
  const files = ref<UploadPreviewFile[]>([]);
  const draft = ref<Partial<Inspection>>({}),
    original = ref<Inspection>(),
    source = ref<Source>(),
    parent = ref<Inspection>();
  const initial = ref('');
  let epoch = 0,
    session = captureSession();
  let confirm: ReturnType<typeof Modal.confirm> | undefined;
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const dirty = computed(() => visible.value && (extra.dirty.value || initial.value !== draftValue(draft.value)));
  const mode = computed(() => (original.value ? 'update' : parent.value ? 'recheck' : 'add'));
  const title = computed(
    () =>
      meta.title +
      (original.value ? (view('number') && original.value.number ? ' · ' + original.value.number : '') : parent.value ? ' · 复检' : ' · 初检')
  );
  const available = computed(() => operations.filter((op) => allowed(original.value, op)));
  const editable = computed(() =>
    original.value
      ? can('update') && view('status') && view('lineQuantity') && original.value.status === 'DRAFT'
      : !!source.value && (parent.value ? recheck(parent.value) : 'sampleId' in source.value ? sampleTransfer() : transfer())
  );
  const complete = computed(
    () =>
      ['kind', 'label', 'standard', 'qualified'].every(view) &&
      (draft.value.lines ?? []).every((row) => !!row.sourceKey && (row.kind !== 'SIZE' || (view('actual') && view('tolerance'))))
  );
  const lineKey = (line: InspectionLine) => line.id ?? line.sourceKey;
  const write = (key: string) => editable.value && canWrite(key, mode.value) && (!['lines', ...lineInputs].includes(key) || complete.value);
  const required = (key: string) => requiredFields.some((f) => f === key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  const shown = (key: string) => view(key) && (required(key) || extra.design.shown(key));
  const fields = computed(() => headerInputs.filter((k) => k !== 'defect' && k !== 'defectImages' && k !== 'prenatalImages' && shown(k)));
  const summary = computed(() => {
    const sourceFields = summaryKeys.filter((k) => shown(k) && draft.value[k] != null && draft.value[k] !== '');
    return editable.value ? sourceFields : [...sourceFields, ...fields.value];
  });
  function headerText(key: (typeof summary.value)[number]) {
    if (key === 'inspectionStage') return stages[draft.value.inspectionStage ?? ''] || '—';
    const value = draft.value[key];
    return numeric.has(key) ? displayDecimal(value) : value || '—';
  }
  const brief = computed(() =>
    summary.value
      .filter((k) => ['mpsNo', 'sampleNo', 'itemCode', 'color', 'sizeName'].includes(k))
      .map((k) => draft.value[k])
      .join(' · ')
  );
  const availableQty = computed(() => (shown('availableQty') ? draft.value.availableQty : undefined));
  const limit = computed(() => {
    if (availableQty.value != null) return availableQty.value;
    const row = parent.value;
    if (!row) return shown('lineQuantity') ? draft.value.lineQuantity : undefined;
    if (!view('badQty') || row.badQty == null) return;
    return displayDecimal(row.badQty) !== '0' ? row.badQty : view('inspectionQty') ? row.inspectionQty : undefined;
  });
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

  function availableImages(ids?: string, list?: UploadPreviewFile[]) {
    return !ids || ids.split(',').every((id) => list?.some((file) => file.id === id));
  }
  function prenatalFiles(list: UploadPreviewFile[]) {
    const doc = draft.value;
    if (
      !write('prenatalImages') ||
      busy.value ||
      !availableImages(doc.prenatalImages, doc.prenatalFiles) ||
      list.length > 9 ||
      list.some((file) => !file.id)
    )
      return;
    doc.prenatalFiles = [...list];
    doc.prenatalImages = list.map((file) => file.id).join(',');
  }
  function craftFiles(row: InspectionLine, list: UploadPreviewFile[]) {
    if (
      row.kind !== 'CRAFT' ||
      !write('craftImages') ||
      busy.value ||
      !availableImages(row.craftImages, row.craftFiles) ||
      list.length > 9 ||
      list.some((file) => !file.id)
    )
      return;
    row.craftFiles = [...list];
    row.craftImages = list.map((file) => file.id).join(',');
  }
  const resultNames: Record<string, string> = { PASS: '合格', FAIL: '不合格', PENDING: '待确认', NA: '不适用' };
  const resultChoices = Object.entries(resultNames).map(([value, label]) => ({ value: value as ResultStatus, label }));
  const canPickResult = computed(
    () => write('criterionId') && write('lines') && write('resultStatus') && view('label') && !parent.value && !original.value?.parentId
  );
  const criterionIds = computed(() => new Set(lines.value.map((line) => line.criterionId).filter(Boolean)));
  const existingResult = (item: QualityCriterionVO) => criterionIds.value.has(item.id) ? '已带入' : undefined;
  function pickResults(choices: { item: QualityCriterionVO }[]) {
    if (!choices.length || !visible.value || !canPickResult.value || locked.value) return '当前检验单不可添加项目。';
    if (lines.value.length + choices.length > 2000) return '检验明细不能超过两千条。';
    const seen = new Set(criterionIds.value);
    const additions: InspectionLine[] = [];
    for (const { item } of choices) {
      if (!item.id || item.version == null || item.kind !== 'ITEM' || item.disabledFlag !== false || !item.name?.trim()) {
        return '项目已变化，请重新查询后选择。';
      }
      if (seen.has(item.id)) return '该项目已选，请勿重复添加。';
      seen.add(item.id);
      additions.push({
        newResult: true,
        kind: 'RESULT',
        sourceKey: 'RESULT-' + item.id,
        criterionId: item.id,
        criterionVersion: item.version,
        label: item.name,
        resultStatus: 'PENDING',
      });
    }
    const first = lines.value.length;
    draft.value.lines = [...lines.value, ...additions];
    reveal(lines.value[first]);
  }
  function resultFiles(row: InspectionLine, list: UploadPreviewFile[]) {
    if (
      row.kind !== 'RESULT' ||
      !write('resultImages') ||
      busy.value ||
      !availableImages(row.resultImages, row.resultFiles) ||
      list.length > 9 ||
      list.some((file) => !file.id)
    )
      return;
    row.resultFiles = [...list];
    row.resultImages = list.map((file) => file.id).join(',');
  }
  function setResultGroup(status: ResultStatus) {
    if (locked.value || !write('resultStatus') || tab.value !== 'RESULT') return;
    // 按表头过滤后的全集办理，不能把被隐藏的项目一起判定或只改当前页。
    const selected = matched.value.filter((row) => row.kind === 'RESULT');
    const changed = selected.filter((row) => row.resultStatus !== status);
    if (!changed.length) return;
    const apply = () => {
      if (locked.value || !write('resultStatus') || tab.value !== 'RESULT') return;
      const scope = new Set(matched.value);
      if (selected.length !== scope.size || selected.some((row) => !scope.has(row))) {
        message.warning('筛选范围已变化，请重新核对。');
        return;
      }
      for (const row of changed) row.resultStatus = status;
    };
    const overwritten = changed.filter((row) => row.resultStatus && row.resultStatus !== 'PENDING').length;
    if (!overwritten) apply();
    else ask('将本次 ' + changed.length + ' 项改为“' + resultNames[status] + '”，其中 ' + overwritten + ' 项已有判定。确认覆盖？', apply);
  }
  function canRemoveResult(row: InspectionLine) {
    return (
      row.kind === 'RESULT' &&
      canPickResult.value &&
      (!row.resultImages || write('resultImages')) &&
      (!row.note || write('note')) &&
      (row.minorDefects == null || write('minorDefects')) &&
      (row.majorDefects == null || write('majorDefects'))
    );
  }
  function removeResult(row: InspectionLine) {
    if (!canRemoveResult(row) || locked.value) return;
    ask(
      '移除当前检验项目及其图片关联？',
      () => {
        if (canRemoveResult(row)) draft.value.lines = lines.value.filter((other) => other.sourceKey !== row.sourceKey);
      },
      true
    );
  }
  type Tab = Kind | 'defect' | 'all';
  const tab = ref<Tab>('defect');
  const lines = computed(() => (view('lines') ? draft.value.lines ?? [] : []));
  // 行号与整单校验一致。只有翻页定位按所属页签的明细顺序计算。
  const rowNumber = useSourceRowNumber(lines);
  const tabs = computed(() => {
    const result: { key: Tab; label: string }[] = [];
    if (view('kind')) {
      for (const key of Object.keys(groups) as Kind[]) {
        const count = lines.value.filter((line) => line.kind === key).length;
        if (count) result.push({ key, label: groups[key] + ' · ' + count });
      }
    } else if (lines.value.length) result.push({ key: 'all', label: '检验明细' });
    if (shown('defect') || shown('defectImages') || shown('prenatalImages')) result.push({ key: 'defect', label: '缺陷与图片' });
    return result;
  });
  watch(tabs, (items) => {
    if (!items.some((item) => item.key === tab.value)) tab.value = items[0]?.key ?? 'defect';
  });
  const activeRows = computed(() => lines.value.filter((line) => tab.value === 'all' || line.kind === tab.value));
  const widths: Record<string, number> = {
    label: 180,
    standard: 246,
    tolerance: 106,
    negativeTolerance: 106,
    washStandard: 122,
    washActual: 140,
    craftPosition: 180,
    craftImages: 270,
    bomInspected: 168,
    resultStatus: 155,
    resultImages: 285,
    priorBomInspected: 175,
    minorDefects: 148,
    majorDefects: 148,
    qualified: 190,
    actual: 140,
    note: 234,
  };
  const inputColumn = (key: string) =>
    lineInputs.some((field) => field === key) && !(tab.value === 'SIZE' && key === 'qualified') && tab.value !== 'all';
  const columns = computed(() => {
    const keys =
      tab.value === 'RESULT'
        ? ['label', 'resultStatus', 'resultImages', 'minorDefects', 'majorDefects', 'note']
        : tab.value === 'SIZE' || tab.value === 'all'
        ? [
            'label',
            'standard',
            'tolerance',
            'negativeTolerance',
            'actual',
            'washStandard',
            'washActual',
            'qualified',
            'minorDefects',
            'majorDefects',
            'note',
          ]
        : [
            'label',
            'standard',
            ...(tab.value === 'CRAFT' ? ['craftPosition', 'craftImages'] : ['priorBomInspected', 'bomInspected']),
            'qualified',
            'minorDefects',
            'majorDefects',
            'note',
          ];
    return [
      { dataIndex: 'idx', title: '行', width: 50, headerQuery: false },
      ...keys.filter(shown).map((key) => ({
        dataIndex: key,
        title: titles[key] + (inputColumn(key) && write(key) && ['actual', 'qualified'].includes(key) ? ' *' : ''),
        width: widths[key],
        ...(key === 'craftImages' || key === 'resultImages'
          ? { headerQuery: false }
          : detailHeader(numeric.has(key) || (key === 'standard' && tab.value === 'SIZE'), (row: InspectionLine) => {
              if (key === 'resultStatus') return resultNames[row.resultStatus ?? ''] || '';
              if (key !== 'qualified') return Reflect.get(row, key);
              const result = verdict(row);
              return result == null ? (row.kind === 'SIZE' ? '按实测值判定' : '') : result ? '合格' : '不合格';
            })),
      })),
      ...rows.columns('lines'),
      ...(tab.value === 'RESULT' && canPickResult.value ? [{ dataIndex: 'removeResult', title: '操作', width: 90, headerQuery: false }] : []),
    ];
  });
  provideRowSheet(
    () => draft.value,
    (key) => write(key) && !locked.value,
    () => original.value
  );
  const {
    detailTable,
    page,
    size,
    rowNumber: tabRowNumber,
    matched,
    hasPages,
    localPage,
    switchPage,
    queryChanged,
    syncRows,
    reveal: revealIndex,
  } = useDetailPage(activeRows);
  watch(tab, () => (page.value = 1), { flush: 'sync' });
  function reveal(row?: InspectionLine) {
    if (!row) return;
    tab.value = (view('kind') && row.kind) || 'all';
    const number = tabRowNumber(row);
    if (number) revealIndex(number - 1);
  }
  function verdict(row: InspectionLine) {
    if (!view('qualified')) return;
    if (row.kind === 'RESULT') return row.resultStatus === 'FAIL' ? false : row.resultStatus === 'PASS' ? true : undefined;
    if (row.kind !== 'SIZE' || !editable.value) return row.qualified;
    if (original.value && (!view('washActual') || !view('washStandard') || !view('negativeTolerance'))) return row.qualified;
    if (!view('actual') || !view('standard') || !view('tolerance')) return row.qualified;
    const actual = displayDecimal(row.actual),
      standard = displayDecimal(row.standard);
    if (!/^\d+(?:\.\d+)?$/.test(actual) || !/^\d+(?:\.\d+)?$/.test(standard)) return;
    const within = (actual: string, standard: string) => {
      const delta = new Decimal(actual).minus(standard);
      return delta.abs().lte((delta.isNegative() ? row.negativeTolerance : undefined) ?? row.tolerance ?? '0');
    };
    if (!within(actual, standard)) return false;
    if (row.washStandard != null && row.washActual != null) {
      const wash = displayDecimal(row.washActual);
      if (!/^\d+(?:\.\d+)?$/.test(wash)) return;
      return within(wash, row.washStandard);
    }
    return true;
  }
  const defective = computed(
    () =>
      (view('badQty') && draft.value.badQty != null && displayDecimal(draft.value.badQty) !== '0') ||
      lines.value.some((row) => verdict(row) === false)
  );
  function reset() {
    savedIssue.value = '';
    detailTable.value?.reset?.();
    epoch++;
    confirm?.destroy();
    confirm = undefined;
    pendingUploads.value.clear();
    visible.value = busy.value = collapsed.value = false;
    original.value = parent.value = source.value = undefined;
    files.value = [];
    draft.value = {};
    page.value = 1;
  }
  async function requestClose() {
    if (locked.value || confirm) return false;
    return !visible.value || !!(await panel.value?.requestClose());
  }
  const valid = (token: number) => token === epoch && isCurrentSession(session) && can('query');
  function openSample() {
    const id = original.value?.sampleId;
    if (id && shown('sampleNo') && view('sampleId') && !dirty.value && !locked.value && isCurrentSession(session))
      void router?.push({ path: '/business/sample/order/list', query: { sampleId: id } });
  }
  function openMps() {
    const id = original.value?.mpsId;
    if (id && shown('mpsNo') && view('mpsId') && !dirty.value && !locked.value && isCurrentSession(session))
      void router?.push({ path: '/business/mps/order/list', query: { usageId: id } });
  }
  async function startRecheck(row: Inspection) {
    if (!recheck(row) || dirty.value || locked.value) return;
    await showModal(undefined, { parentId: row.id, parentVersion: row.version }, row);
  }
  function previewIssue(record: Partial<Inspection>, op: 'add' | 'recheck') {
    if (!record.lines?.length) return;
    const keys = ['kind', 'label', 'standard', 'qualified'];
    if (record.lines.some((line) => line.kind === 'SIZE')) keys.push('tolerance');
    const denied = keys.filter((k) => !view(k));
    if (record.lines.some((row) => row.kind === 'RESULT') && !canWrite('resultStatus', op)) denied.push('resultStatus');
    for (const k of ['actual', 'qualified']) {
      if (record.lines.some((r) => (k === 'actual' ? r.kind === 'SIZE' : r.kind !== 'SIZE' && r.kind !== 'RESULT')) && !canWrite(k, op))
        denied.push(k);
    }
    if (denied.length) return '缺少检验项目查看或新增权限 · ' + denied.map((k) => titles[k]).join('、');
  }
  async function showModal(id?: Id, origin?: Source, ancestor?: Inspection) {
    if (locked.value || !can('query') || (visible.value && !(await requestClose()))) return;
    if (visible.value || locked.value || !can('query')) return;
    const op = ancestor ? 'recheck' : 'add';
    if (!id) {
      if (!origin || (ancestor ? !recheck(ancestor) : 'sampleId' in origin ? !sampleTransfer() : !transfer())) return;
      const denied = missing(op, 'sampleId' in origin);
      if (denied.length) {
        message.warning('缺少新增或查看权限 · ' + denied.map((k) => titles[k]).join('、'));
        return;
      }
    }
    const token = ++epoch;
    session = captureSession();
    busy.value = true;
    try {
      const record = id ? (await api.detail(id)).data : undefined;
      if (!valid(token) || (id && (!record || record.id !== id || record.version == null))) return;
      const today = dayjs().format('YYYY-MM-DD');
      const date = view('date') && ancestor?.date && ancestor.date > today ? ancestor.date : today;
      const preview = origin ? (await api.preview(origin, date)).data : undefined;
      if (!valid(token)) return;
      if (preview) {
        const issue = previewIssue(preview, op);
        if (issue) {
          message.warning(issue);
          return;
        }
      }
      await extra.load(record?.id, record?.version);
      if (!valid(token)) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '页面设置更新中，请稍后重新打开');
        return;
      }
      original.value = record;
      source.value = origin;
      parent.value = ancestor;
      draft.value = record ? JSON.parse(JSON.stringify(record)) : { ...preview, date, badQty: '0' };
      files.value = view('defectImages') ? record?.defectFiles ?? [] : [];
      tab.value = tabs.value[0]?.key ?? 'defect';
      initial.value = draftValue(toRaw(draft.value));
      visible.value = true;
    } catch {
      if (valid(token)) reset();
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  async function changeDate(_: unknown, date: string) {
    if (!source.value || !date || !write('date') || locked.value || date === draft.value.date) return;
    const token = epoch;
    busy.value = true;
    try {
      const { data } = await api.preview(source.value, date);
      if (!valid(token) || !write('date')) return;
      const issue = previewIssue(data, parent.value ? 'recheck' : 'add');
      if (issue) {
        message.warning(issue);
        return;
      }
      const signature = (entries: InspectionLine[] = []) =>
        entries
          .filter((row) => !row.newResult)
          .map(({ sourceKey, kind, label, standard, tolerance, negativeTolerance, washStandard }) => ({
            sourceKey,
            kind,
            label,
            standard,
            tolerance,
            negativeTolerance,
            washStandard,
          }));
      if (draftValue(signature(data.lines)) !== draftValue(signature(lines.value))) {
        message.warning('来源检验项目已变化，请重新选择来源');
        return;
      }
      const current = draft.value;
      draft.value = {
        ...data,
        date,
        lines: current.lines,
        batchQty: current.batchQty,
        inspectionQty: current.inspectionQty,
        badQty: current.badQty,
        inspectionStage: current.inspectionStage,
        minorQty: current.minorQty,
        majorQty: current.majorQty,
        defect: current.defect,
        prenatalImages: current.prenatalImages,
        prenatalFiles: current.prenatalFiles,
        defectImages: current.defectImages,
        remark: current.remark,
      };
    } catch {
      if (valid(token)) message.warning('未能更新方案，已保留原送检日期');
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function warn(text: string, field?: string) {
    if (field === 'defect' || field === 'defectImages' || field === 'prenatalImages') tab.value = 'defect';
    else collapsed.value = false;
    message.warning(text);
    return undefined;
  }
  function payload() {
    const old = original.value;
    for (const key of headerInputs.filter(write)) {
      const value = draft.value[key];
      if (required(key) && (value == null || (typeof value === 'string' && !value.trim()))) return warn('请填写' + titles[key], key);
    }
    const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, old, write);
    if (issue) return warn(titles[issue.key] + '，' + issue.message, issue.key);
    const quantities = quantityIssue(draft.value, limit.value);
    if (quantities) return warn(quantities);
    const patch = changes(draft.value, old, write);
    if (write('lines') && (!old || draftValue(lines.value) !== draftValue(old.lines))) {
      const originalRows = new Map(old?.lines?.map((row) => [row.id, row]));
      const removed = (old?.lines ?? [])
        .filter((row) => row.id && row.kind === 'RESULT' && !lines.value.some((current) => current.id === row.id))
        .map((row) => row.id);
      if (removed.length) patch.removedResultIds = removed;
      const submitted: Record<string, unknown>[] = [];
      for (const row of lines.value) {
        const previous = row.id ? originalRows.get(row.id) : undefined;
        const size = row.kind === 'SIZE';
        if (
          (size && write('actual') && !/^\d{1,16}(?:\.\d{1,8})?$/.test(displayDecimal(row.actual))) ||
          (!size && row.kind !== 'RESULT' && write('qualified') && row.qualified == null) ||
          (row.kind === 'RESULT' && write('resultStatus') && !row.resultStatus)
        ) {
          reveal(row);
          return warn('检验明细第 ' + rowNumber(row) + ' 行，' + (size ? '请填写非负实测值，最多16位整数、8位小数' : '请选择合格或不合格'));
        }
        if (size && write('washActual') && row.washActual != null && !/^\d{1,16}(?:\.\d{1,8})?$/.test(displayDecimal(row.washActual))) {
          reveal(row);
          return warn('检验明细第 ' + rowNumber(row) + ' 行，请填写有效的洗后实测值');
        }
        for (const key of ['minorDefects', 'majorDefects'] as const) {
          if (write(key) && row[key] != null && !/^\d{1,9}$/.test(displayDecimal(row[key]))) {
            reveal(row);
            return warn('检验明细第 ' + rowNumber(row) + ' 行，' + titles[key] + '必须为9位以内非负整数');
          }
        }
        submitted.push(lineChanges(row, previous, write));
      }
      const invalid = rows.missing(draft.value, old, write);
      if (invalid) {
        reveal(lines.value[invalid.index]);
        return warn(invalid.message);
      }
      rows.prepare('lines', draft.value, old, submitted);
      if (submitted.length && (!old || submitted.some((r) => Object.keys(r).some((k) => k !== 'sourceKey' && k !== 'id')))) patch.lines = submitted;
    }
    if (defective.value && view('defect') && !draft.value.defect?.trim())
      return warn(write('defect') ? '有不良件或项目不合格，请填写缺陷描述' : '不合格必须说明缺陷，请核对缺陷描述权限', 'defect');
    if (!old && source.value) {
      Object.assign(patch, source.value);
      // 预览时尚未匹配到方案也要校验，避免保存时无提示地改用新发布版本。
      if (draft.value.mpsVersion != null || draft.value.sampleVersion != null) {
        if (draft.value.mpsVersion != null) patch.mpsVersion = draft.value.mpsVersion;
        if (draft.value.sampleVersion != null) patch.sampleVersion = draft.value.sampleVersion;
        if (draft.value.gradeVersion != null) patch.gradeVersion = draft.value.gradeVersion;
        if (view('planId')) patch.expectedPlanId = draft.value.planId ?? '0';
      }
    }
    return patch;
  }
  function ask(title: string, action: () => void | Promise<void>, danger = false) {
    if (confirm || locked.value) return;
    const token = epoch;
    confirm = Modal.confirm({
      title,
      okText: '确认',
      cancelText: '取消',
      okType: danger ? 'danger' : 'primary',
      onOk: () => {
        if (token === epoch && isCurrentSession(session) && !locked.value) return action();
      },
      afterClose: () => {
        if (token === epoch) confirm = undefined;
      },
    });
  }
  function writeFailed(error: unknown, retain = false) {
    const e = error as { data?: { code?: number }; response?: { status?: number } };
    const code = e?.data?.code;
    if (code === 30004 || code === 30038 || (code == null && e?.response?.status !== 403)) {
      if (code === 30004) message.warning('请求结果未知，请刷新核对后再操作');
      if (retain) savedIssue.value = '保存结果或版本待核对。请关闭后从列表重新打开，确认后再操作。';
      else reset();
      emit('reloadList');
    }
  }
  async function save() {
    if (savedIssue.value || !editable.value || locked.value || !visible.value || !isCurrentSession(session) || (original.value && !dirty.value)) return;
    const token = epoch;
    const restore = panel.value?.captureScroll?.();
    busy.value = true;
    try {
      if (!extra.validate()) {
        collapsed.value = false;
        return;
      }
      const body = payload();
      if (!body || !editable.value || !isCurrentSession(session)) return;
      let id = original.value?.id;
      try {
        if (original.value && !Object.keys(body).length) {
          if (!extra.dirty.value) {
            message.info('没有需要保存的修改');
            return;
          }
          await extra.saveOnly();
        } else {
          if (original.value) Object.assign(body, { id: original.value.id, version: original.value.version });
          const result = await api.save(extra.attach(body), extra.design.actionConfig());
          id ??= result.data;
        }
      } catch (error) {
        if (token === epoch && isCurrentSession(session)) writeFailed(error, true);
        return false;
      }
      if (token !== epoch || !isCurrentSession(session)) return false;
      message.success('已保存草稿');
      const current = () => token === epoch && visible.value && isCurrentSession(session) && can('query');
      try {
        if (!id || !current()) throw new Error('无法回读已保存草稿');
        const record = (await api.detail(id)).data;
        if (!current()) return false;
        if (!record || record.id !== id || record.version == null) throw new Error('草稿版本不可用');
        await extra.load(record.id, record.version, false, undefined, undefined, true);
        if (!current()) return false;
        if (!extra.ready.value || extra.problem.value) throw new Error('扩展资料不可用');
        original.value = record;
        draft.value = JSON.parse(JSON.stringify(record));
        parent.value = undefined;
        source.value = undefined;
        files.value = view('defectImages') ? record.defectFiles ?? [] : [];
        initial.value = draftValue(toRaw(draft.value));
        await nextTick();
        if (!current()) return false;
        panel.value?.resetChanges?.();
        await restore?.();
        return current();
      } catch {
        if (token === epoch && isCurrentSession(session)) savedIssue.value = '已保存，暂时无法读取最新记录。请关闭后从列表重新打开。';
        return false;
      } finally {
        if (token === epoch && isCurrentSession(session)) emit('reloadList', id);
      }
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function transition(op: Action) {
    const row = original.value;
    if (!row || !allowed(row, op) || dirty.value || locked.value) return;
    const token = epoch;
    const hint = op === 'void' ? '作废后无法恢复。' : '';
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
  watch([() => user.loginStamp, () => user.permissionsReady, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], reset);
  onBeforeUnmount(reset);
  defineExpose({ visible, busy: locked, showModal, startRecheck, requestClose });

  const rowAnchors = useReferenceAnchors();
  const sourceReferences = useProductionReferences(() => activeRows.value, [
    {
      source: 'qualityCriterion', label: '检验项目', slot: 'criterionId',
      enabled: () => visible.value && shown('lines') && view('criterionId') && shown('label') && activeRows.value.some(row => !!row.criterionId)
        && rowAnchors.visible('label'), id: row => row.criterionId,
    },
  ], 'detail');
  const sourceDisplayColumns = computed(() => [...(columns.value), ...sourceReferences.value]);
</script>
<style scoped>
  :global(.record-panel.finished-panel .record-panel-body) {
    background: var(--di-canvas);
  }
  :global(.record-panel.finished-panel .record-panel-footer) {
    height: auto;
    min-height: 56px;
    max-height: max(112px, 36dvh);
    overflow: auto;
    padding-block: 9px;
  }
  .sheet {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap);
    align-content: start;
    color: var(--di-text);
    container-type: inline-size;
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
  .summary {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
    gap: 8px 16px;
    margin: 0 0 8px;
  }
  .summary > div {
    display: flex;
    gap: 8px;
    min-width: 0;
  }
  .summary dt {
    flex-shrink: 0;
    color: var(--di-secondary);
    font-weight: normal;
  }
  .summary dd {
    min-width: 0;
    margin: 0;
  }
  .header-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px 16px;
    align-items: start;
  }
  .wide {
    grid-column: 1 / -1;
  }
  .header-grid :deep(.ant-form-item) {
    min-width: 0;
    margin: 0;
  }
  .sheet-card :deep(.ant-input-number),
  .header-grid :deep(.ant-picker) {
    width: 100%;
  }
  .hint {
    color: var(--di-secondary);
    line-height: 1.65;
  }
  .blocked {
    color: var(--ant-color-error, #d4380d);
    font-size: 12px;
    margin-inline-start: 8px;
  }
  .readonly {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .header-grid {
    margin-block-end: 12px;
  }
  @container (max-width:980px) {
    .header-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @container (max-width:480px) {
    .header-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
