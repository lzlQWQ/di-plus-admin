<!--
  * 尺寸部位动态尺码矩阵维护组件（选中具体分类后展示：基码/明细跳码、decimal.js 生成尺寸、行内贴图、标记待删与整分类原子保存）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <div class="size-part-matrix">
    <!-- 分类尺码配置与正背面示意图参考条 -->
    <a-card size="small" :bordered="false" class="matrix-config-card">
      <div class="matrix-config-bar">
        <div class="matrix-config-bar__fields">
          <div class="matrix-config-item">
            <span class="matrix-config-item__label">当前分类：</span>
            <span class="matrix-config-item__value">{{ categoryDisplayTitle }}</span>
          </div>

          <div v-if="canViewCat('sizeGroupId')" class="matrix-config-item">
            <span class="matrix-config-item__label">尺码组：</span>
            <span class="matrix-config-item__value">
              {{ canViewSizeGroupName ? matrixCategory?.sizeGroupName || '未绑定' : matrixCategory?.sizeGroupId ? '已绑定' : '未绑定' }}
            </span>
          </div>

          <div v-if="hasSizeGroup && canViewCat('baseSizeId')" class="matrix-config-item">
            <span class="matrix-config-item__label">基准尺码：</span>
            <a-select
              v-model:value="baseSizeIdDraft"
              allow-clear
              size="small"
              style="width: 150px"
              placeholder="请选择基准尺码"
              :disabled="!canEditBaseSize || saving || loading"
              :options="baseSizeOptions"
            >
              <template #option="{ value, label }">{{ label }}<ReferenceLabel :detail="sizeFields(value)" /></template>
            </a-select>
            <span v-if="!canEditCat('baseSizeId')" class="field-readonly-inline">【无修改权限】</span>
          </div>

          <div v-if="hasSizeGroup && canViewCat('detailSkipFlag')" class="matrix-config-item">
            <a-checkbox
              :checked="detailSkipFlagDraft === 1"
              :disabled="!canEditDetailSkip || saving || loading"
              @change="detailSkipFlagDraft = $event.target.checked ? 1 : 0"
            >
              明细跳码
            </a-checkbox>
            <span v-if="!canEditCat('detailSkipFlag')" class="field-readonly-inline">【无修改权限】</span>
          </div>
        </div>

        <div v-if="showCategorySketches" class="matrix-config-bar__sketches">
          <div v-if="canViewCat('frontImageFileId') && matrixCategory?.frontImageFileId" class="matrix-sketch-thumb">
            <button type="button" class="matrix-thumb-btn" title="正面测量示意图" @click="previewFile(matrixCategory.frontImageFileId, '正面测量示意图.png')">
              <img v-if="blobUrls[matrixCategory.frontImageFileId]" :src="blobUrls[matrixCategory.frontImageFileId]" alt="正面测量示意图" />
              <span v-else>正面</span>
            </button>
          </div>
          <div v-if="canViewCat('backImageFileId') && matrixCategory?.backImageFileId" class="matrix-sketch-thumb">
            <button type="button" class="matrix-thumb-btn" title="背面测量示意图" @click="previewFile(matrixCategory.backImageFileId, '背面测量示意图.png')">
              <img v-if="blobUrls[matrixCategory.backImageFileId]" :src="blobUrls[matrixCategory.backImageFileId]" alt="背面测量示意图" />
              <span v-else>背面</span>
            </button>
          </div>
        </div>
      </div>
      <template v-if="matrixCategory && readCategory">
        <ReferenceValues source="productSizePartCategory" label="当前分类" :id="matrixCategory.id" :enabled="readCategory" />
        <ReferenceValues v-if="canViewCat('sizeGroupId') && matrixCategory.sizeGroupId" source="productSizeGroup"
          label="尺码组" :id="matrixCategory.sizeGroupId" :enabled="readCategory" />
        <ReferenceValues v-if="hasSizeGroup && baseSizeIdDraft && canViewCat('baseSizeId')" source="productSize"
          label="基准尺码" :id="baseSizeIdDraft" :enabled="readCategory && canViewCat('sizeGroupId')" />
      </template>
    </a-card>

    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <MatrixSettings :disabled="locked || isDirty" />
          <CompanyTools compact module="productSizePart" :columns="matrixColumns" :rows="draftRows"
            :targets="selectedOrCurrentRows" :unsaved="locked || isDirty" inline-values />
          <a-button v-if="canCreate" type="primary" :disabled="locked || failed || !matrixCategory" @click="handleAddRow">
            <template #icon><PlusOutlined /></template>
            新增
          </a-button>
          <a-button v-if="canAnySave" type="primary" :loading="saving" :disabled="locked || !!blocked || !!uploadingRowKey || !isDirty" @click="handleSaveBatch">
            <template #icon><SaveOutlined /></template>
            保存
          </a-button>
          <a-button
            v-if="hasSizeGroup && canView('sizeValues') && canEdit('sizeValues') && (canCreate || canUpdate)"
            :disabled="locked || !canGenerateSizes"
            :title="generateSizesDisabledTip"
            @click="handleGenerateSizes"
          >
            生成尺寸
          </a-button>
          <a-button v-if="canSort" :disabled="locked || !canMoveCurrent('UP')" :title="sortBlockedTip" @click="handleMoveOrder('UP')">
            <template #icon><ArrowUpOutlined /></template>
            上移
          </a-button>
          <a-button v-if="canSort" :disabled="locked || !canMoveCurrent('DOWN')" :title="sortBlockedTip" @click="handleMoveOrder('DOWN')">
            <template #icon><ArrowDownOutlined /></template>
            下移
          </a-button>
          <a-button v-if="canEnable" :disabled="locked || !canBatchEnable" @click="handleChangeStatus(1)">
            启用
          </a-button>
          <a-button v-if="canDisable" :disabled="locked || !canBatchDisable" @click="handleChangeStatus(0)">
            停用
          </a-button>
          <a-button v-if="canMove" :disabled="locked || !savedActionTargets.length" @click="emit('requestMove', savedActionTargets)">
            移动分类
          </a-button>
          <a-button v-if="canDelete" danger :disabled="locked || !selectedOrCurrentRows.length" @click="handleToggleMarkDelete">
            <template #icon><DeleteOutlined /></template>
            {{ hasMarkedDeleteInTargets ? '撤销删除' : '删除' }}
          </a-button>
          <a-button
            v-if="canQueryLogs"
            :disabled="locked || !singleSavedRow"
            :title="singleSavedRow ? undefined : '请选择一条已保存且未标记删除的部位'"
            @click="handleOpenLogs"
          >
            变更记录
          </a-button>
          <a-button v-if="canImport" :disabled="locked" @click="emit('requestImport')">
            <template #icon><ImportOutlined /></template>
            导入
          </a-button>
          <a-button v-if="canExport" :loading="exporting" :disabled="locked" @click="emit('requestExport')">
            <template #icon><ExportOutlined /></template>
            导出
          </a-button>
        </div>

        <div class="table-setting-block">
          <a-button v-if="matrixTable?.hasQuery" :disabled="locked" @click="matrixTable?.reset()">清除表头筛选和排序</a-button>
          <a-button :disabled="locked" @click="handleReloadWithGuard">
            <template #icon><ReloadOutlined /></template>
            刷新
          </a-button>
        </div>
      </div>

      <a-alert v-if="blocked" type="warning" show-icon :message="blocked" style="margin-bottom: 12px" />
      <a-alert v-if="failed" type="error" show-icon message="尺寸部位矩阵加载失败，请刷新重试" style="margin-bottom: 12px" />

      <RecordTable
        v-else
        ref="matrixTable"
        :columns="editableColumns"
        :data-source="draftRows"
        :loading="loading"
        :pagination="false"
        :row-selection="rowSelection"
        :row-class-name="getRowClassName"
        :custom-row="customRow"
        size="small"
        bordered
        row-key="rowKey"
        :scroll="{ x: 'max-content' }"
        @local-rows="matrixVisibleRows = $event"
      >
        <template #headerCell="{ column, title }">
          {{ title ?? column.title }}
          <ReferenceLabel v-if="showSizeHeader(column.key)" class="matrix-size-reference"
            :detail="sizeFields(parseSizeColumnKey(column.key).sizeId)" />
        </template>
        <template #bodyCell="{ column, record }">
          <MatrixFieldCell
            v-if="column.matrixFields"
            :items="column.matrixFields"
            :grouped="column.grouped"
            :values="matrixFields.values(record)"
            :creating="!record.id"
            :disabled="locked || !matrixFields.editable(record)"
            @change="(item, values) => matrixFields.change(record, item, values)"
          />
          <template v-else-if="column.key === 'rowIndex'">
            <span :class="{ 'marked-delete-text': record.markedDelete }">{{ getRowNumber(record) }}</span>
            <a-tag v-if="record.markedDelete" color="error" style="margin-inline-start: 4px">待删</a-tag>
          </template>

          <template v-else-if="column.key === 'code'">
            <a-input
              v-model:value="record.code"
              size="small"
              :maxlength="50"
              :disabled="isRowFieldDisabled(record, 'code')"
              :placeholder="record.id ? '编码' : '留空自动发 ZP 码'"
              @click.stop
            />
          </template>

          <template v-else-if="column.key === 'name'">
            <a-input
              v-model:value="record.name"
              size="small"
              :maxlength="100"
              :disabled="isRowFieldDisabled(record, 'name')"
              placeholder="部位名称（必填）"
              @click.stop
            />
          </template>

          <template v-else-if="column.key === 'unit'">
            <a-auto-complete
              v-model:value="record.unit"
              size="small"
              :options="unitAutoOptions"
              :disabled="isRowFieldDisabled(record, 'unit')"
              style="width: 100%"
              placeholder="默认 cm"
              @click.stop
            />
          </template>

          <template v-else-if="column.key === 'measureMethod'">
            <a-auto-complete
              v-model:value="record.measureMethod"
              size="small"
              :options="measureMethodAutoOptions"
              :disabled="isRowFieldDisabled(record, 'measureMethod')"
              style="width: 100%"
              placeholder="可手填或选择"
              @click.stop
            />
          </template>

          <template v-else-if="DECIMAL_FIELDS.has(String(column.key))">
            <a-input-number
              :value="getRowDecimalControlValue(record, String(column.key))"
              :string-mode="true"
              :precision="4"
              :formatter="decimalInput"
              size="small"
              :disabled="isRowColumnDisabled(record, String(column.key))"
              style="width: 100%"
              @update:value="setRowDecimalByKey(record, String(column.key), $event)"
              @click.stop
            />
          </template>

          <template v-else-if="column.key === 'errorText' || column.key === 'permissibleTolerance' || column.key === 'locationRemark'">
            <a-input
              v-model:value="record[column.key]"
              size="small"
              :maxlength="column.key === 'locationRemark' ? 500 : 100"
              :disabled="isRowColumnDisabled(record, String(column.key))"
              @click.stop
            />
          </template>

          <template v-else-if="column.key === 'measureImageFileId'">
            <div
              class="matrix-image-cell"
              tabindex="0"
              title="聚焦后支持 Ctrl+V 粘贴上传测量图"
              @click.stop
              @paste="handlePasteRowImage(record, $event)"
            >
              <button
                v-if="record.measureImageFileId"
                type="button"
                class="matrix-thumb-btn"
                title="点击放大预览"
                @click.stop="previewFile(record.measureImageFileId, record.measureImageFileName || '测量图.png')"
              >
                <img v-if="blobUrls[record.measureImageFileId]" :src="blobUrls[record.measureImageFileId]" alt="测量图" />
                <span v-else>图</span>
              </button>
              <a-space v-if="!isRowFieldDisabled(record, 'measureImageFileId')" :size="2">
                <a-button size="small" type="link" :loading="uploadingRowKey === record.rowKey" @click.stop="triggerRowImageUpload(record)">
                  上传
                </a-button>
                <a-button v-if="record.measureImageFileId" size="small" type="link" danger @click.stop="clearRowImage(record)">
                  移除
                </a-button>
              </a-space>
              <span v-else-if="!record.measureImageFileId" class="matrix-empty-dash">—</span>
            </div>
          </template>

          <template v-else-if="column.key === 'status'">
            <EnumTag enum-name="PRODUCT_SIZE_PART_STATUS_ENUM" :value="record.status" />
          </template>

          <template v-else-if="column.key === 'sortOrder'">
            <a-input-number
              v-model:value="record.sortOrder"
              size="small"
              :min="0"
              :max="2147483647"
              :precision="0"
              :disabled="isRowFieldDisabled(record, 'sortOrder')"
              style="width: 100%"
              @click.stop
            />
          </template>

          <template v-else-if="isSizeValueColumnKey(String(column.key))">
            <a-input-number
              :value="decimalControlValue(getSizeCell(record, parseSizeColumnKey(String(column.key)).sizeId).sizeValue)"
              :string-mode="true"
              :min="'0'"
              :precision="4"
              :formatter="decimalInput"
              size="small"
              :disabled="isRowFieldDisabled(record, 'sizeValues')"
              style="width: 100%"
              @update:value="setSizeCellValue(record, parseSizeColumnKey(String(column.key)).sizeId, 'sizeValue', $event)"
              @click.stop
            />
          </template>

          <template v-else-if="isSkipValueColumnKey(String(column.key))">
            <a-input-number
              :value="decimalControlValue(getSizeCell(record, parseSizeColumnKey(String(column.key)).sizeId).skipValue)"
              :string-mode="true"
              :precision="4"
              :formatter="decimalInput"
              size="small"
              :disabled="isRowFieldDisabled(record, 'sizeValues')"
              style="width: 100%"
              @update:value="setSizeCellValue(record, parseSizeColumnKey(String(column.key)).sizeId, 'skipValue', $event)"
              @click.stop
            />
          </template>
        </template>
      </RecordTable>

      <input
        ref="hiddenFileInputRef"
        type="file"
        accept=".jpg,.jpeg,.png,.gif,.bmp,.webp"
        style="display: none"
        @change="handleHiddenFileInputChange"
      />
    </a-card>

    <FilePreviewModal ref="previewModalRef" :content-reader="readSizePartFile" />
    <GeneratedSizePreview
      v-if="preview"
      :changes="preview.plan.changes"
      :part-ids="previewPartIds"
      :enabled="readCategory && canViewCat('sizeGroupId') && canView('sizeValues')"
      :base="preview.plan.base"
      :detail-skip="preview.plan.detailSkip"
      @cancel="preview = undefined"
      @apply="applyGeneratedSizes"
    />
  </div>
</template>

<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import MatrixSettings from '/@/components/business/design/matrix-settings.vue';
  import MatrixFieldCell from '/@/components/business/design/matrix-field-cell.vue';
  import { useMatrixFields } from '/@/components/business/design/matrix-fields';
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import Decimal from 'decimal.js';
  import { message } from 'ant-design-vue';
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import {
    ArrowDownOutlined,
    ArrowUpOutlined,
    DeleteOutlined,
    ExportOutlined,
    ImportOutlined,
    PlusOutlined,
    ReloadOutlined,
    SaveOutlined,
  } from '@ant-design/icons-vue';
  import { productSizePartApi } from '/@/api/business/product/size-part/size-part-api';
  import type { ProductArchiveOrderDirection } from '/@/api/business/product/craft/craft-model';
  import type {
    ProductSizePartBatchRowDTO,
    ProductSizePartBatchSaveDTO,
    ProductSizePartCategoryVO,
    ProductSizePartMatrixSizeColumnVO,
    ProductSizePartTargetDTO,
    ProductSizePartVO,
    ProductSizePartValueItemVO,
  } from '/@/api/business/product/size-part/size-part-model';
  import { fileApi } from '/@/api/support/file-api';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import FilePreviewModal from '/@/components/support/file-preview-modal/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { PRODUCT_SIZE_PART_STATUS_ENUM, PRODUCT_TECH_ARCHIVE_SUBFOLDER } from '/@/constants/business/product/archive-const';
  import { MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { decimalControlValue, decimalInput, displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import GeneratedSizePreview, { type GeneratedSizeChange } from '/@/views/business/product/size-part/components/generated-size-preview.vue';

  defineOptions({ name: 'ProductSizePartMatrix' });

  const props = defineProps<{
    categoryId: Id;
    code?: string;
    name?: string;
    status?: number;
    extensionFilter?: string;
    exporting?: boolean;
  }>();

  const emit = defineEmits<{
    requestMove: [rows: ProductSizePartVO[]];
    requestImport: [];
    requestExport: [];
    openLogs: [row: ProductSizePartVO];
    saved: [];
  }>();

  export type SizePartDecimalKey = 'positiveError' | 'negativeError' | 'preSkipRule' | 'nextSkipRule';

  export type SizePartRowEditableField =
    | 'code'
    | 'name'
    | 'unit'
    | 'measureMethod'
    | 'positiveError'
    | 'negativeError'
    | 'errorText'
    | 'permissibleTolerance'
    | 'preSkipRule'
    | 'nextSkipRule'
    | 'locationRemark'
    | 'measureImageFileId'
    | 'status'
    | 'sortOrder'
    | 'sizeValues';

  export interface SizeCellDraft {
    sizeValue: string | null;
    skipValue: string | null;
  }

  export interface MatrixDraftRow {
    rowKey: string;
    id?: Id;
    version?: number;
    markedDelete: boolean;
    code: string | null;
    name: string | null;
    unit: string | null;
    measureMethod: string | null;
    positiveError: string | null;
    negativeError: string | null;
    errorText: string | null;
    permissibleTolerance: string | null;
    preSkipRule: string | null;
    nextSkipRule: string | null;
    locationRemark: string | null;
    measureImageFileId: Id | null;
    measureImageFileName?: string;
    status: number | null;
    sortOrder: number | null;
    sizeMap: Record<string, SizeCellDraft>;
  }

  const RESOURCE = 'productSizePart';
  const CATEGORY_RESOURCE = 'productSizePartCategory';
  const DECIMAL_FIELDS = new Set<string>(['positiveError', 'negativeError', 'preSkipRule', 'nextSkipRule']);
  const SCALAR_ROW_FIELDS: Exclude<SizePartRowEditableField, 'sizeValues'>[] = [
    'code',
    'name',
    'unit',
    'measureMethod',
    'positiveError',
    'negativeError',
    'errorText',
    'permissibleTolerance',
    'preSkipRule',
    'nextSkipRule',
    'locationRemark',
    'measureImageFileId',
    'status',
    'sortOrder',
  ];

  const userStore = useUserStore();
  const dictStore = useDictStore();

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);
  const canViewCat = (field: string) => userStore.canViewField(CATEGORY_RESOURCE, field);
  const canEditCat = (field: string) => userStore.canEditField(CATEGORY_RESOURCE, field);
  const canViewSizeGroupName = computed(() => userStore.canViewField('productSizeGroup', 'name'));

  const canQuery = computed(() => userStore.hasPermission('product:sizePart:query'));
  const canCreate = computed(() => userStore.hasPermission('product:sizePart:create'));
  const canUpdate = computed(() => userStore.hasPermission('product:sizePart:update'));
  const canDelete = computed(() => userStore.hasPermission('product:sizePart:delete'));
  const canEnable = computed(() => userStore.hasPermission('product:sizePart:enable') && canEdit('status'));
  const canDisable = computed(() => userStore.hasPermission('product:sizePart:disable') && canEdit('status'));
  const canSort = computed(() => userStore.hasPermission('product:sizePart:sort') && canEdit('sortOrder'));
  const canMove = computed(
    () => userStore.hasPermission('product:sizePartCategory:query') && userStore.hasPermission('product:sizePart:move') && canEdit('categoryId')
  );
  const canImport = computed(() => userStore.hasPermission('product:sizePart:import'));
  const canExport = computed(() => userStore.hasPermission('product:sizePart:export'));
  const canQueryLogs = computed(() => userStore.hasPermission('product:sizePart:logQuery'));
  const canUpdateCategory = computed(() => userStore.hasPermission('product:sizePartCategory:update'));
  const canUploadFile = computed(() => userStore.hasPermission('support:file:upload'));

  const loading = ref(false);
  const failed = ref(false);
  const saving = ref(false);
  const operating = ref(false);
  const blocked = ref('');
  const uploadingRowKey = ref('');

  const matrixCategory = ref<ProductSizePartCategoryVO | null>(null);
  const sizeColumns = shallowRef<ProductSizePartMatrixSizeColumnVO[]>([]);
  const originRowsById = shallowRef<Map<Id, ProductSizePartVO>>(new Map());
  const draftRows = ref<MatrixDraftRow[]>([]);
  const baseSizeIdDraft = ref<Id | undefined>(undefined);
  const detailSkipFlagDraft = ref<number>(0);

  const selectedRowKeys = ref<string[]>([]);
  const currentRowKey = ref<string>('');
  const matrixTable = ref<{ hasQuery: boolean; reset(): void; captureScroll?: () => () => Promise<void> }>();
  const matrixVisibleRows = shallowRef<MatrixDraftRow[]>([]);
  const blobUrls = ref<Record<string, string>>({});

  const previewModalRef = ref<InstanceType<typeof FilePreviewModal>>();
  const hiddenFileInputRef = ref<HTMLInputElement>();
  let pendingUploadRow: MatrixDraftRow | null = null;

  let mounted = true;
  let loadSeq = 0;
  let blobSeq = 0;
  let tempSeq = 0;

  const hasSizeGroup = computed(() => Boolean(matrixCategory.value?.sizeGroupId && sizeColumns.value.length > 0));
  const canEditBaseSize = computed(() => canUpdateCategory.value && canViewCat('baseSizeId') && canEditCat('baseSizeId'));
  const canEditDetailSkip = computed(() => canUpdateCategory.value && canViewCat('detailSkipFlag') && canEditCat('detailSkipFlag'));
  const canAnySave = computed(
    () => canCreate.value || canUpdate.value || canDelete.value || canEditBaseSize.value || canEditDetailSkip.value
  );
  const locked = computed(() => loading.value || saving.value || operating.value || Boolean(props.exporting));

  const categoryDisplayTitle = computed(() => {
    const cat = matrixCategory.value;
    if (!cat) return '—';
    const parts: string[] = [];
    if (canViewCat('code') && cat.code) parts.push(cat.code);
    if (canViewCat('name') && cat.name) parts.push(cat.name);
    return parts.length ? parts.join(' · ') : '已选分类';
  });

  const showCategorySketches = computed(() =>
    Boolean(
      (canViewCat('frontImageFileId') && matrixCategory.value?.frontImageFileId) ||
        (canViewCat('backImageFileId') && matrixCategory.value?.backImageFileId)
    )
  );

  const baseSizeOptions = computed(() =>
    sizeColumns.value.map((col) => ({
      value: col.sizeId,
      label: formatSizeColumnLabel(col),
    }))
  );

  const unitAutoOptions = computed(() => {
    const dictItems = dictStore.getDictData(MATERIAL_UNIT) as Array<{ dataValue?: string; dataLabel?: string; disabledFlag?: boolean }>;
    const seen = new Set<string>(['cm', 'inch', 'mm']);
    const result = ['cm', 'inch', 'mm'].map((value) => ({ value }));
    for (const item of dictItems || []) {
      if (item.disabledFlag) continue;
      const val = (item.dataLabel || item.dataValue || '').trim();
      if (val && !seen.has(val)) {
        seen.add(val);
        result.push({ value: val });
      }
    }
    return result;
  });

  const measureMethodAutoOptions = computed(() => {
    const dictItems = dictStore.getDictData('size_measure_method') as Array<{
      dataValue?: string;
      dataLabel?: string;
      disabledFlag?: boolean;
    }>;
    const seen = new Set<string>();
    const result: Array<{ value: string }> = [];
    for (const item of dictItems || []) {
      if (item.disabledFlag) continue;
      const val = (item.dataLabel || item.dataValue || '').trim();
      if (val && !seen.has(val)) {
        seen.add(val);
        result.push({ value: val });
      }
    }
    return result;
  });

  function formatSizeColumnLabel(col: ProductSizePartMatrixSizeColumnVO): string {
    const name = userStore.canViewField('productSize', 'name') && col.name;
    const code = userStore.canViewField('productSize', 'code') && col.code;
    const parts = [name, code !== name && code].filter(Boolean);
    return parts.length ? parts.join(' / ') : `第 ${sizeColumns.value.indexOf(col) + 1} 码`;
  }

  function isSizeValueColumnKey(key: string): boolean {
    return key.startsWith('sizeVal:');
  }

  function isSkipValueColumnKey(key: string): boolean {
    return key.startsWith('skipVal:');
  }

  function parseSizeColumnKey(key: string): { sizeId: Id } {
    const idx = key.indexOf(':');
    return { sizeId: (idx >= 0 ? key.slice(idx + 1) : '') as Id };
  }

  const matrixFields = useMatrixFields<MatrixDraftRow>('productSizePart', (row) =>
    !row.markedDelete && (row.id ? canUpdate.value : canCreate.value)
  );
  const matrixColumns = computed(() => {
    if (!userStore.permissionsReady) return [];
    const cols: Array<Record<string, unknown>> = [{ title: '#', key: 'rowIndex', width: 64, fixed: 'left', headerQuery: false }];
    if (canView('code')) cols.push({ title: '编码', key: 'code', width: 140, headerQuery: 'resize' });
    if (canView('name')) cols.push({ title: '名称', key: 'name', width: 150, headerQuery: 'resize' });
    const design = matrixFields.design;
    for (const field of design.columns.value) {
      if (!design.schema.value?.appearance.hidden.includes(field.dataIndex)) cols.push({ ...field, key: field.dataIndex });
    }
    if (canView('unit')) cols.push({ title: '单位', key: 'unit', width: 96, headerQuery: 'resize' });
    if (canView('measureMethod')) cols.push({ title: '测量方法', key: 'measureMethod', width: 150, headerQuery: 'resize' });
    if (canView('positiveError')) cols.push({ title: '正误差', key: 'positiveError', width: 100, headerQuery: 'resize' });
    if (canView('negativeError')) cols.push({ title: '负误差', key: 'negativeError', width: 100, headerQuery: 'resize' });
    if (canView('errorText')) cols.push({ title: '误差文本', key: 'errorText', width: 120, headerQuery: 'resize' });
    if (canView('permissibleTolerance')) cols.push({ title: '允许公差', key: 'permissibleTolerance', width: 120, headerQuery: 'resize' });
    if (canView('preSkipRule')) cols.push({ title: '前跳规则', key: 'preSkipRule', width: 100, headerQuery: 'resize' });
    if (canView('nextSkipRule')) cols.push({ title: '后跳规则', key: 'nextSkipRule', width: 100, headerQuery: 'resize' });
    if (canView('locationRemark')) cols.push({ title: '位置备注', key: 'locationRemark', width: 160, headerQuery: 'resize' });
    if (canView('measureImageFileId')) cols.push({ title: '测量图', key: 'measureImageFileId', width: 140, headerQuery: false });
    if (canView('status')) cols.push({ title: '状态', key: 'status', width: 80, headerQuery: false });
    if (canView('sortOrder')) cols.push({ title: '排序号', key: 'sortOrder', width: 90, headerQuery: 'resize' });

    if (hasSizeGroup.value && canView('sizeValues')) {
      const showSkip = detailSkipFlagDraft.value === 1;
      for (const sizeCol of sizeColumns.value) {
        const label = formatSizeColumnLabel(sizeCol);
        const title = baseSizeIdDraft.value === sizeCol.sizeId ? `${label}（基准）` : label;
        if (showSkip) {
          cols.push({
            title,
            key: `sizeGroup:${sizeCol.sizeId}`,
            width: 192,
            headerQuery: false,
            children: [
              { title: '尺寸', key: `sizeVal:${sizeCol.sizeId}`, width: 96, headerQuery: false },
              { title: '跳码', key: `skipVal:${sizeCol.sizeId}`, width: 96, headerQuery: false },
            ],
          });
        } else {
          cols.push({ title, key: `sizeVal:${sizeCol.sizeId}`, width: 100, headerQuery: 'resize' });
        }
      }
    }
    return cols;
  });

  const editableColumns = computed(() => matrixFields.columns(matrixColumns.value));
  function isRowFieldDisabled(row: MatrixDraftRow, field: SizePartRowEditableField): boolean {
    if (saving.value || loading.value || row.markedDelete) return true;
    if (row.id) {
      if (!canUpdate.value) return true;
    } else {
      if (!canCreate.value) return true;
    }
    return !canView(field) || !canEdit(field);
  }

  function isRowColumnDisabled(row: MatrixDraftRow, key: string): boolean {
    return isRowFieldDisabled(row, key as SizePartRowEditableField);
  }

  function getRowDecimalControlValue(row: MatrixDraftRow, key: string) {
    return decimalControlValue(row[key as SizePartDecimalKey]);
  }

  function setRowDecimalByKey(row: MatrixDraftRow, key: string, value: string | number | null | undefined) {
    setRowDecimal(row, key as SizePartDecimalKey, value);
  }

  const rowNumbers = computed(() => new Map(draftRows.value.map((row, index) => [row.rowKey, index + 1])));
  function getRowNumber(row: MatrixDraftRow): number {
    return rowNumbers.value.get(row.rowKey) ?? 0;
  }

  function getSizeCell(row: MatrixDraftRow, sizeId: Id): SizeCellDraft {
    if (!row.sizeMap[sizeId]) {
      row.sizeMap[sizeId] = { sizeValue: null, skipValue: null };
    }
    return row.sizeMap[sizeId];
  }

  function setRowDecimal(row: MatrixDraftRow, field: SizePartDecimalKey, value: string | number | null | undefined) {
    if (value === null || value === undefined || value === '') {
      row[field] = null;
    } else {
      row[field] = String(value);
    }
  }

  function setSizeCellValue(
    row: MatrixDraftRow,
    sizeId: Id,
    key: 'sizeValue' | 'skipValue',
    value: string | number | null | undefined
  ) {
    const cell = getSizeCell(row, sizeId);
    cell[key] = value === null || value === undefined || value === '' ? null : String(value);
  }

  const rowSelection = computed(() => ({
    selectedRowKeys: selectedRowKeys.value,
    onChange: (keys: Array<string | number>) => {
      selectedRowKeys.value = keys.map((key) => String(key));
    },
  }));

  function getRowClassName(record: MatrixDraftRow): string {
    const classes: string[] = [];
    if (record.rowKey === currentRowKey.value) classes.push('matrix-row-current');
    if (record.markedDelete) classes.push('matrix-row-marked-delete');
    return classes.join(' ');
  }

  function customRow(record: MatrixDraftRow) {
    return {
      onClick: () => {
        currentRowKey.value = record.rowKey;
      },
    };
  }

  const selectedRows = computed(() => {
    const set = new Set(selectedRowKeys.value);
    return draftRows.value.filter((row) => set.has(row.rowKey));
  });

  watch([matrixVisibleRows, () => matrixTable.value?.hasQuery], () => {
    if (!matrixTable.value?.hasQuery) return;
    const visible = new Set(matrixVisibleRows.value.map((row) => row.rowKey));
    if (!visible.has(currentRowKey.value)) currentRowKey.value = '';
    selectedRowKeys.value = selectedRowKeys.value.filter((key) => visible.has(key));
  });

  const currentRow = computed(() => draftRows.value.find((row) => row.rowKey === currentRowKey.value) ?? null);

  const selectedOrCurrentRows = computed(() => {
    if (selectedRows.value.length) return selectedRows.value;
    return currentRow.value ? [currentRow.value] : [];
  });

  const savedActionTargets = computed<ProductSizePartVO[]>(() => {
    if (loading.value || failed.value || !canQuery.value || matrixCategory.value?.id !== props.categoryId) return [];
    const out: ProductSizePartVO[] = [];
    for (const row of selectedOrCurrentRows.value) {
      if (!row.id || row.markedDelete) continue;
      const origin = originRowsById.value.get(row.id);
      if (origin) out.push(origin);
    }
    return out;
  });

  // 即使多选中只有一条已保存，单记录操作也不能静默忽略新增或待删除行。
  const singleSavedRow = computed(() => selectedOrCurrentRows.value.length === 1 ? savedActionTargets.value[0] : undefined);

  const hasMarkedDeleteInTargets = computed(
    () => selectedOrCurrentRows.value.length > 0 && selectedOrCurrentRows.value.every((row) => row.markedDelete)
  );

  const canBatchEnable = computed(
    () =>
      savedActionTargets.value.length > 0 &&
      savedActionTargets.value.every((row) => row.status === PRODUCT_SIZE_PART_STATUS_ENUM.DISABLED.value)
  );

  const canBatchDisable = computed(
    () =>
      savedActionTargets.value.length > 0 &&
      savedActionTargets.value.every((row) => row.status === PRODUCT_SIZE_PART_STATUS_ENUM.ENABLED.value)
  );

  const isFiltered = computed(
    () => Boolean(props.code?.trim() || props.name?.trim() || props.status !== undefined || props.extensionFilter || matrixTable.value?.hasQuery)
  );
  const sortBlockedTip = computed(() => {
    if (isFiltered.value) return '筛选态下不支持行上移/下移';
    if (isDirty.value) return '请先保存未提交的修改后再调序';
    if (!singleSavedRow.value) return '请选择一条已保存的部位再调序';
    return '';
  });

  function canMoveCurrent(direction: ProductArchiveOrderDirection): boolean {
    if (isFiltered.value || isDirty.value || !singleSavedRow.value) return false;
    const saved = draftRows.value.filter((row) => Boolean(row.id) && !row.markedDelete);
    const index = saved.findIndex((row) => row.id === singleSavedRow.value?.id);
    if (index < 0) return false;
    return direction === 'UP' ? index > 0 : index < saved.length - 1;
  }

  const activeCheckedRows = computed(() => selectedRows.value.filter((row) => !row.markedDelete));

  const generateSizesDisabledTip = computed(() => {
    if (failed.value || !canQuery.value) return '请先重新加载尺寸部位';
    if (!hasSizeGroup.value) return '当前分类未绑定有效尺码组';
    if (!canViewCat('baseSizeId') || !canViewCat('detailSkipFlag')) return '需要查看基准尺码和明细跳码设置';
    if (!baseSizeIdDraft.value) return '请先在顶部选择基准尺码';
    if (!activeCheckedRows.value.length) return '请至少勾选 1 行需要生成尺寸的部位';
    if (activeCheckedRows.value.some((row) => isRowFieldDisabled(row, 'sizeValues'))) return '请仅勾选可修改尺寸的部位';
    if (detailSkipFlagDraft.value !== 1) {
      const index = sizeColumns.value.findIndex((col) => col.sizeId === baseSizeIdDraft.value);
      if (index > 0 && !canView('preSkipRule')) return '需要查看前跳规则';
      if (index < sizeColumns.value.length - 1 && !canView('nextSkipRule')) return '需要查看后跳规则';
    }
    return '';
  });
  const canGenerateSizes = computed(() => !generateSizesDisabledTip.value);

  function normalizeText(raw: unknown): string | null {
    if (raw === null || raw === undefined) return null;
    const text = String(raw).trim();
    return text === '' ? null : text;
  }

  function normalizeDecimalText(raw: unknown): string | null {
    if (raw === null || raw === undefined) return null;
    const text = String(raw).trim();
    if (text === '') return null;
    try {
      const dec = new Decimal(text);
      if (!dec.isFinite()) return text;
      const formatted = displayDecimal(dec.toFixed());
      return formatted === '—' ? null : formatted;
    } catch {
      return text;
    }
  }

  function normalizeInt(raw: unknown): number | null {
    if (raw === null || raw === undefined || raw === '') return null;
    const num = Number(raw);
    return Number.isFinite(num) ? Math.trunc(num) : null;
  }

  function normalizeRowScalar(field: Exclude<SizePartRowEditableField, 'sizeValues'>, raw: unknown): unknown {
    if (DECIMAL_FIELDS.has(field)) return normalizeDecimalText(raw);
    if (field === 'status' || field === 'sortOrder') return normalizeInt(raw);
    if (field === 'measureImageFileId') return raw ? String(raw) : null;
    return normalizeText(raw);
  }

  function isSizeValuesChanged(draftRow: MatrixDraftRow, originRow: ProductSizePartVO): boolean {
    const originMap = new Map<Id, ProductSizePartValueItemVO>();
    for (const item of originRow.sizeValues ?? []) {
      originMap.set(item.sizeId, item);
    }
    const allSizeIds = new Set<Id>([
      ...sizeColumns.value.map((col) => col.sizeId),
      ...Array.from(originMap.keys()),
      ...(Object.keys(draftRow.sizeMap) as Id[]),
    ]);
    for (const sizeId of allSizeIds) {
      const originItem = originMap.get(sizeId);
      const draftCell = draftRow.sizeMap[sizeId];
      const leftSize = normalizeDecimalText(draftCell?.sizeValue);
      const rightSize = normalizeDecimalText(originItem?.sizeValue);
      const leftSkip = normalizeDecimalText(draftCell?.skipValue);
      const rightSkip = normalizeDecimalText(originItem?.skipValue);
      if (leftSize !== rightSize || leftSkip !== rightSkip) return true;
    }
    return false;
  }

  function buildRowSizeValuesPayload(row: MatrixDraftRow): ProductSizePartValueItemVO[] {
    return sizeColumns.value.map((col) => {
      const cell = row.sizeMap[col.sizeId];
      return {
        sizeId: col.sizeId,
        sizeValue: normalizeDecimalText(cell?.sizeValue),
        skipValue: normalizeDecimalText(cell?.skipValue),
      };
    });
  }

  function isBaseSizeChanged(): boolean {
    if (!matrixCategory.value || !canEditBaseSize.value) return false;
    const next = baseSizeIdDraft.value || null;
    const prev = matrixCategory.value.baseSizeId || null;
    return next !== prev;
  }

  function isDetailSkipChanged(): boolean {
    if (!matrixCategory.value || !canEditDetailSkip.value) return false;
    const prev = matrixCategory.value.detailSkipFlag === 1 ? 1 : 0;
    const next = detailSkipFlagDraft.value === 1 ? 1 : 0;
    return next !== prev;
  }

  function buildBatchSavePayload(): { payload: ProductSizePartBatchSaveDTO; hasChange: boolean; errors: string[] } {
    const cat = matrixCategory.value!;
    const payload: ProductSizePartBatchSaveDTO = {
      categoryId: cat.id,
      categoryVersion: cat.version,
      rows: [],
      deleteItems: [],
    };
    const errors: string[] = [];
    let hasChange = false;

    if (isBaseSizeChanged()) {
      payload.baseSizeId = baseSizeIdDraft.value || null;
      hasChange = true;
    }
    if (isDetailSkipChanged()) {
      payload.detailSkipFlag = detailSkipFlagDraft.value === 1 ? 1 : 0;
      hasChange = true;
    }

    draftRows.value.forEach((row, index) => {
      const rowNo = index + 1;
      if (row.markedDelete) {
        if (row.id && row.version !== undefined) {
          payload.deleteItems.push({ id: row.id, version: row.version });
          hasChange = true;
        }
        return;
      }

      const missing = matrixFields.issue(row)?.message;
      if (missing) {
        errors.push(`第 ${rowNo} 行 ${missing}`);
        return;
      }
      const extensions = matrixFields.patch(row);
      if (!row.id) {
        if (!canCreate.value) return;
        const nameVal = normalizeText(row.name);
        if (canEdit('name') && !nameVal) {
          errors.push(`第 ${rowNo} 行名称不能为空`);
          return;
        }
        const rowDto: ProductSizePartBatchRowDTO = {};
        for (const field of SCALAR_ROW_FIELDS) {
          if (!canView(field) || !canEdit(field)) continue;
          const val = normalizeRowScalar(field, row[field]);
          if (val !== null && val !== undefined) {
            (rowDto as Record<string, unknown>)[field] = val;
          }
        }
        if (hasSizeGroup.value && canView('sizeValues') && canEdit('sizeValues')) {
          const svList = buildRowSizeValuesPayload(row).filter((item) => item.sizeValue !== null || item.skipValue !== null);
          if (svList.length) rowDto.sizeValues = svList;
        }
        if (extensions) rowDto.extensions = extensions;
        payload.rows.push(rowDto);
        hasChange = true;
        return;
      }

      if (!canUpdate.value) return;
      const origin = originRowsById.value.get(row.id);
      if (!origin) return;
      const rowDto: ProductSizePartBatchRowDTO = { id: origin.id, version: origin.version };
      let rowChanged = false;
      for (const field of SCALAR_ROW_FIELDS) {
        if (!canView(field) || !canEdit(field)) continue;
        const nextVal = normalizeRowScalar(field, row[field]);
        const prevVal = normalizeRowScalar(field, (origin as unknown as Record<string, unknown>)[field]);
        if (nextVal !== prevVal) {
          if (field === 'name' && !nextVal) {
            errors.push(`第 ${rowNo} 行名称不能为空`);
            return;
          }
          if (field === 'code' && !nextVal) {
            errors.push(`第 ${rowNo} 行编码不能为空`);
            return;
          }
          (rowDto as Record<string, unknown>)[field] = nextVal;
          rowChanged = true;
        }
      }
      if (hasSizeGroup.value && canView('sizeValues') && canEdit('sizeValues') && isSizeValuesChanged(row, origin)) {
        rowDto.sizeValues = buildRowSizeValuesPayload(row);
        rowChanged = true;
      }
      if (extensions) rowDto.extensions = extensions;
      if (rowChanged || extensions) {
        payload.rows.push(rowDto);
        hasChange = true;
      }
    });

    return { payload, hasChange, errors };
  }

  const isDirty = computed(() => {
    if (!matrixCategory.value || loading.value || failed.value) return false;
    if (isBaseSizeChanged() || isDetailSkipChanged()) return true;
    for (const row of draftRows.value) {
      if (row.markedDelete && row.id) return true;
      if (!row.id && !row.markedDelete) return true;
      if (matrixFields.patch(row)) return true;
      if (!row.id) continue;
      const origin = originRowsById.value.get(row.id);
      if (!origin) continue;
      for (const field of SCALAR_ROW_FIELDS) {
        if (!canView(field) || !canEdit(field)) continue;
        const nextVal = normalizeRowScalar(field, row[field]);
        const prevVal = normalizeRowScalar(field, (origin as unknown as Record<string, unknown>)[field]);
        if (nextVal !== prevVal) return true;
      }
      if (hasSizeGroup.value && canView('sizeValues') && canEdit('sizeValues') && isSizeValuesChanged(row, origin)) {
        return true;
      }
    }
    return false;
  });

  function revokeAllBlobUrls() {
    blobSeq += 1;
    Object.values(blobUrls.value).forEach((url) => URL.revokeObjectURL(url));
    blobUrls.value = {};
  }

  async function ensureBlobLoaded(fileId: Id | null | undefined, session = captureSession()) {
    if (!fileId || blobUrls.value[fileId]) return;
    const seq = blobSeq;
    try {
      const blob = await productSizePartApi.fetchFileContent(fileId);
      if (!mounted || seq !== blobSeq || !isCurrentSession(session)) return;
      if (blobUrls.value[fileId]) return;
      blobUrls.value = { ...blobUrls.value, [fileId]: URL.createObjectURL(blob) };
    } catch {
      // 单图受权或缺失时保留占位
    }
  }

  async function readSizePartFile(file: UploadPreviewFile): Promise<Blob> {
    if (!file.id) throw new Error('缺少受保护文件标识');
    return productSizePartApi.fetchFileContent(file.id);
  }

  async function previewFile(fileId: Id, fileName: string) {
    await previewModalRef.value?.showPreview({ id: fileId, fileName, fileType: 'png' });
  }

  function hydrateMatrix(data: { category: ProductSizePartCategoryVO; sizes: ProductSizePartMatrixSizeColumnVO[]; rows: ProductSizePartVO[] }, session: ReturnType<typeof captureSession>) {
    revokeAllBlobUrls();
    matrixCategory.value = data.category;
    sizeColumns.value = Array.isArray(data.sizes) ? data.sizes : [];
    baseSizeIdDraft.value = data.category?.baseSizeId ?? undefined;
    detailSkipFlagDraft.value = data.category?.detailSkipFlag === 1 ? 1 : 0;

    const map = new Map<Id, ProductSizePartVO>();
    const rowsList = Array.isArray(data.rows) ? data.rows : [];
    draftRows.value = rowsList.map((row) => {
      map.set(row.id, row);
      const sizeMap: Record<string, SizeCellDraft> = {};
      for (const col of sizeColumns.value) {
        sizeMap[col.sizeId] = { sizeValue: null, skipValue: null };
      }
      for (const val of row.sizeValues ?? []) {
        sizeMap[val.sizeId] = {
          sizeValue: val.sizeValue ?? null,
          skipValue: val.skipValue ?? null,
        };
      }
      return {
        rowKey: row.id,
        id: row.id,
        version: row.version,
        markedDelete: false,
        code: row.code ?? null,
        name: row.name ?? null,
        unit: row.unit ?? null,
        measureMethod: row.measureMethod ?? null,
        positiveError: row.positiveError ?? null,
        negativeError: row.negativeError ?? null,
        errorText: row.errorText ?? null,
        permissibleTolerance: row.permissibleTolerance ?? null,
        preSkipRule: row.preSkipRule ?? null,
        nextSkipRule: row.nextSkipRule ?? null,
        locationRemark: row.locationRemark ?? null,
        measureImageFileId: row.measureImageFileId ?? null,
        measureImageFileName: row.measureImageFile?.fileName || undefined,
        status: row.status ?? null,
        sortOrder: row.sortOrder ?? null,
        sizeMap,
      };
    });
    originRowsById.value = map;
    selectedRowKeys.value = [];
    currentRowKey.value = '';
    blocked.value = '';

    // 预加载当前矩阵可见受控图片（分类正背面图 + 行内测量图）
    const idsToLoad = new Set<Id>();
    if (canViewCat('frontImageFileId') && data.category?.frontImageFileId) idsToLoad.add(data.category.frontImageFileId);
    if (canViewCat('backImageFileId') && data.category?.backImageFileId) idsToLoad.add(data.category.backImageFileId);
    if (canView('measureImageFileId')) {
      for (const row of rowsList) {
        if (row.measureImageFileId) idsToLoad.add(row.measureImageFileId);
      }
    }
    idsToLoad.forEach((id) => {
      void ensureBlobLoaded(id, session);
    });
  }

  function clearMatrix() {
    matrixCategory.value = null;
    originRowsById.value = new Map();
    draftRows.value = [];
    sizeColumns.value = [];
    selectedRowKeys.value = [];
    currentRowKey.value = '';
    baseSizeIdDraft.value = undefined;
    detailSkipFlagDraft.value = 0;
    matrixFields.reset(new Map());
    revokeAllBlobUrls();
  }

  async function loadMatrix(saved?: ProductSizePartBatchSaveDTO, retain = false) {
    const seq = ++loadSeq;
    const categoryId = props.categoryId;
    if (!canQuery.value || !categoryId) {
      clearMatrix();
      loading.value = false;
      return false;
    }
    const checked = selectedRowKeys.value;
    const current = currentRowKey.value;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const res = await productSizePartApi.queryMatrix({
        categoryId: props.categoryId,
        code: props.code?.trim() || undefined,
        name: props.name?.trim() || undefined,
        status: props.status,
      });
      if (!mounted || seq !== loadSeq || categoryId !== props.categoryId || !isCurrentSession(session)) return false;
      const { category, rows } = res.data;
      if (!canQuery.value || category?.id !== categoryId || !Array.isArray(rows) || !Number.isSafeInteger(category.version)) {
        throw new Error('无法核对尺寸部位所属分类，请刷新重试');
      }
      if (saved) {
        const versions = new Map(rows.map((row) => [row.id, row.version]));
        if (rows.some((row) => !row.id || !Number.isSafeInteger(row.version)) ||
          saved.deleteItems.some(({ id }) => versions.has(id)) ||
          saved.rows.some(({ id, version }) => id && version !== undefined && versions.has(id) && versions.get(id)! <= version) ||
          (('baseSizeId' in saved || 'detailSkipFlag' in saved) && category.version <= saved.categoryVersion)) {
          throw new Error('未取得保存后的尺寸部位版本，请刷新核对');
        }
      }
      const source = await matrixFields.read(rows, props.extensionFilter);
      if (!mounted || seq !== loadSeq || categoryId !== props.categoryId || !isCurrentSession(session)) return false;
      if (!canQuery.value) throw new Error('没有尺寸部位查看权限');
      matrixFields.reset(source);
      hydrateMatrix({ ...res.data, rows: rows.filter((row) => source.has(row.id)) }, session);
      if (saved || retain) {
        // 批量新增没有返回临时键映射。只恢复仍可见的真实主键，不按序号推断新行身份。
        selectedRowKeys.value = checked.filter((key) => originRowsById.value.has(key));
        currentRowKey.value = originRowsById.value.has(current) ? current : '';
      }
      return true;
    } catch (error) {
      if (!mounted || seq !== loadSeq || !isCurrentSession(session) || isStaleSessionError(error)) return false;
      failed.value = true;
      clearMatrix();
      errorReporter.captureError(error);
      return false;
    } finally {
      if (mounted && seq === loadSeq) loading.value = false;
    }
  }

  async function reloadAfterUpdate() {
    const session = captureSession();
    const seq = loadSeq + 1;
    const restore = matrixTable.value?.captureScroll?.();
    if (!(await loadMatrix(undefined, true))) return false;
    await nextTick();
    if (!mounted || seq !== loadSeq || !isCurrentSession(session)) return false;
    await restore?.();
    return true;
  }

  async function confirmLeaveIfDirty(destination = '切换'): Promise<boolean> {
    if (saving.value || uploadingRowKey.value) return false;
    if (!isDirty.value) return true;
    if (locked.value) return false;
    const session = captureSession();
    const seq = loadSeq;
    const canSave = canAnySave.value && !blocked.value && !['启用', '停用', '移动'].includes(destination);
    const choice = await confirmChanges(['当前分类的尺寸部位矩阵'], canSave, '保存', destination);
    if (!mounted || !isCurrentSession(session) || seq !== loadSeq || locked.value || uploadingRowKey.value || choice === 'stay') return false;
    if (choice === 'save') return canSave && (await handleSaveBatch());
    return true;
  }

  async function handleReloadWithGuard() {
    const seq = loadSeq;
    if (!(await confirmLeaveIfDirty('刷新'))) return;
    // 整分类保存成功后已重新加载。
    if (seq === loadSeq) await loadMatrix();
  }

  function handleAddRow() {
    if (!canCreate.value || locked.value || failed.value || !matrixCategory.value) return;
    if (!canView('name') || !canEdit('name')) {
      message.warning('缺少必填字段「名称」的修改权限，无法新增尺寸部位');
      return;
    }
    const sizeMap: Record<string, SizeCellDraft> = {};
    for (const col of sizeColumns.value) {
      sizeMap[col.sizeId] = { sizeValue: null, skipValue: null };
    }
    const newRow: MatrixDraftRow = {
      rowKey: `draft-${++tempSeq}`,
      markedDelete: false,
      code: null,
      name: null,
      unit: canView('unit') && canEdit('unit') ? 'cm' : null,
      measureMethod: null,
      positiveError: null,
      negativeError: null,
      errorText: null,
      permissibleTolerance: null,
      preSkipRule: null,
      nextSkipRule: null,
      locationRemark: null,
      measureImageFileId: null,
      status: PRODUCT_SIZE_PART_STATUS_ENUM.ENABLED.value,
      sortOrder: null,
      sizeMap,
    };
    draftRows.value.push(newRow);
    currentRowKey.value = newRow.rowKey;
  }

  function handleToggleMarkDelete() {
    if (!canDelete.value || locked.value || !selectedOrCurrentRows.value.length) return;
    const undo = hasMarkedDeleteInTargets.value;
    const targetKeys = new Set(selectedOrCurrentRows.value.map((row) => row.rowKey));
    if (undo) {
      draftRows.value.forEach((row) => {
        if (targetKeys.has(row.rowKey)) row.markedDelete = false;
      });
      message.info('已撤销待删除标记');
      return;
    }
    // 未保存的新增草稿行直接移除；已保存行标记待删（保存前可撤销，随整分类保存原子提交）
    draftRows.value = draftRows.value.filter((row) => {
      if (!targetKeys.has(row.rowKey)) return true;
      if (!row.id) return false;
      row.markedDelete = true;
      return true;
    });
    selectedRowKeys.value = selectedRowKeys.value.filter((key) => draftRows.value.some((row) => row.rowKey === key));
    message.info('已标记待删除，点击「保存」生效，保存前可再次点击撤销');
  }

  interface GeneratedSizePlan {
    ok: true;
    base: string;
    detailSkip: boolean;
    changes: GeneratedSizeChange[];
  }

  const generated = computed(calculateGeneratedSizes);
  const preview = shallowRef<{ plan: GeneratedSizePlan; session: ReturnType<typeof captureSession> }>();

  function readGenerationValue(raw: string | null | undefined): Decimal | undefined {
    try {
      const value = new Decimal(normalizeText(raw) ?? '0');
      return value.isFinite() ? value : undefined;
    } catch {
      return undefined;
    }
  }

  /** 先推算所有勾选部位。遇到缺基码或负值整批中止，预览期间保留原草稿。 */
  function calculateGeneratedSizes(): GeneratedSizePlan | { ok: false; errorMessage: string } {
    if (!canGenerateSizes.value || !baseSizeIdDraft.value) return { ok: false, errorMessage: generateSizesDisabledTip.value };
    const sizes = sizeColumns.value;
    const baseIndex = sizes.findIndex((col) => col.sizeId === baseSizeIdDraft.value);
    if (baseIndex < 0) return { ok: false, errorMessage: '所选基准尺码不在当前尺码组启用尺码内' };
    const targets = activeCheckedRows.value;
    if (!targets.length) return { ok: false, errorMessage: '请至少勾选 1 行需要生成尺寸的部位' };

    const missingRowNumbers: number[] = [];
    for (const row of targets) {
      const baseRaw = normalizeText(row.sizeMap[baseSizeIdDraft.value]?.sizeValue);
      if (baseRaw === null) {
        missingRowNumbers.push(getRowNumber(row));
      }
    }
    if (missingRowNumbers.length) {
      return {
        ok: false,
        errorMessage: `第 ${missingRowNumbers.join('、')} 行缺少基准尺码值，已中止生成尺寸`,
      };
    }

    const changes: GeneratedSizeChange[] = [];
    const useDetailSkip = detailSkipFlagDraft.value === 1;

    for (const row of targets) {
      const rowNo = getRowNumber(row);
      const baseValue = readGenerationValue(row.sizeMap[baseSizeIdDraft.value]?.sizeValue);
      if (!baseValue) return { ok: false, errorMessage: `第 ${rowNo} 行基准尺码值无效，已中止生成尺寸` };
      if (baseValue.isNegative()) {
        return { ok: false, errorMessage: `第 ${rowNo} 行基准尺码值不能小于 0，已中止生成尺寸` };
      }
      const valuesByIndex: Decimal[] = new Array(sizes.length);
      valuesByIndex[baseIndex] = baseValue.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

      // 向左递推：V_i = V_{i+1} - step
      for (let i = baseIndex - 1; i >= 0; i--) {
        const sizeId = sizes[i].sizeId;
        const step = readGenerationValue(useDetailSkip ? row.sizeMap[sizeId]?.skipValue : row.preSkipRule);
        if (!step) return { ok: false, errorMessage: `第 ${rowNo} 行前跳值无效，已中止生成尺寸` };
        const nextVal = valuesByIndex[i + 1].minus(step).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
        if (nextVal.isNegative()) {
          return {
            ok: false,
            errorMessage: `第 ${rowNo} 行尺码「${formatSizeColumnLabel(sizes[i])}」推算结果小于 0，已中止生成尺寸`,
          };
        }
        valuesByIndex[i] = nextVal;
      }

      // 向右递推：V_i = V_{i-1} + step
      for (let i = baseIndex + 1; i < sizes.length; i++) {
        const sizeId = sizes[i].sizeId;
        const step = readGenerationValue(useDetailSkip ? row.sizeMap[sizeId]?.skipValue : row.nextSkipRule);
        if (!step) return { ok: false, errorMessage: `第 ${rowNo} 行后跳值无效，已中止生成尺寸` };
        const nextVal = valuesByIndex[i - 1].plus(step).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
        if (nextVal.isNegative()) {
          return {
            ok: false,
            errorMessage: `第 ${rowNo} 行尺码「${formatSizeColumnLabel(sizes[i])}」推算结果小于 0，已中止生成尺寸`,
          };
        }
        valuesByIndex[i] = nextVal;
      }

      const part = [`第 ${rowNo} 行`, canView('code') && row.code, canView('name') && row.name, canView('unit') && row.unit]
        .filter(Boolean)
        .join(' · ');
      sizes.forEach((size, index) => {
        if (index === baseIndex) return;
        const before = normalizeDecimalText(row.sizeMap[size.sizeId]?.sizeValue);
        const after = displayDecimal(valuesByIndex[index].toFixed());
        if (before === after) return;
        changes.push({
          key: `${row.rowKey}:${size.sizeId}`,
          rowKey: row.rowKey,
          sizeId: size.sizeId,
          part,
          size: formatSizeColumnLabel(size),
          before,
          after,
          status: before === null ? '空值' : '已有值',
        });
      });
    }
    return { ok: true, changes, base: formatSizeColumnLabel(sizes[baseIndex]), detailSkip: useDetailSkip };
  }

  // 预览按本次勾选、基码、跳码及各草稿单元格计算。任一依赖变动则原确认失效。
  function stalePreview() {
    const current = preview.value;
    return !!current && (locked.value || !isCurrentSession(current.session) || current.plan !== generated.value);
  }
  watch(stalePreview, (stale) => {
    if (stale) preview.value = undefined;
  });

  function applyGeneratedSizes(keys: string[], overwrite: boolean) {
    if (!preview.value || stalePreview()) return;
    const requested = new Set(keys);
    const updates = preview.value.plan.changes.filter((item) => requested.has(item.key) && (overwrite || item.before === null));
    const rows = new Map(activeCheckedRows.value.map((row) => [row.rowKey, row]));
    if (!updates.length || updates.length !== requested.size || !canEdit('sizeValues') || !canView('sizeValues')) return;
    if (updates.some(({ rowKey }) => !rows.has(rowKey) || isRowFieldDisabled(rows.get(rowKey)!, 'sizeValues'))) return;
    preview.value = undefined;
    for (const item of updates) {
      setSizeCellValue(rows.get(item.rowKey)!, item.sizeId, 'sizeValue', item.after);
    }
    message.success(`已将 ${updates.length} 个尺寸值填入草稿，请核对后保存`);
  }

  function computeAndApplyGeneratedSizes(): { ok: boolean; errorMessage?: string } {
    if (locked.value || preview.value) return { ok: false };
    const result = generated.value;
    if (!result.ok) return result;
    if (!result.changes.length) message.info('勾选部位的尺寸与推算结果一致，无需修改');
    else preview.value = { plan: result, session: captureSession() };
    return { ok: true };
  }

  function handleGenerateSizes() {
    if (!canGenerateSizes.value || locked.value || preview.value) return;
    const result = computeAndApplyGeneratedSizes();
    if (!result.ok) message.warning(result.errorMessage || '生成尺寸失败');
  }

  async function handleSaveBatch(): Promise<boolean> {
    if (!matrixCategory.value || !canAnySave.value || !canQuery.value || matrixCategory.value.id !== props.categoryId ||
      locked.value || uploadingRowKey.value || failed.value || blocked.value) return false;
    saving.value = true;
    const seq = loadSeq;
    const session = captureSession();
    try {
      const { payload, hasChange, errors } = buildBatchSavePayload();
      if (errors.length) {
        message.warning(errors[0]);
        return false;
      }
      if (!hasChange) {
        message.info('当前没有未保存的修改');
        return true;
      }
      const restore = matrixTable.value?.captureScroll?.();
      await productSizePartApi.saveBatch(payload);
      if (!mounted || seq !== loadSeq || payload.categoryId !== props.categoryId || !isCurrentSession(session)) return false;
      emit('saved');
      const refreshed = await loadMatrix(payload);
      if (!mounted || seq + 1 !== loadSeq || payload.categoryId !== props.categoryId || !isCurrentSession(session)) return false;
      if (!refreshed) {
        blocked.value = '尺寸部位已保存，未能读取最新资料。请刷新矩阵核对。';
        message.warning(blocked.value);
        return false;
      }
      message.success('尺寸部位已保存');
      await nextTick();
      if (mounted && seq + 1 === loadSeq && payload.categoryId === props.categoryId && isCurrentSession(session)) await restore?.();
      return true;
    } catch (error) {
      if (!mounted || seq !== loadSeq || !isCurrentSession(session) || isStaleSessionError(error)) return false;
      errorReporter.captureError(error);
      const { code, msg } = readSaveFailure(error);
      if (!code || code === 30004) {
        blocked.value = '请求结果未知，请刷新核对后再操作';
      } else if (code === 30038 || code === 30002 || code === 30005) {
        blocked.value = msg || '数据版本或权限已发生变化，请刷新核对后再保存';
      }
      return false;
    } finally {
      if (mounted) saving.value = false;
    }
  }

  async function handleMoveOrder(direction: ProductArchiveOrderDirection) {
    const target = singleSavedRow.value;
    if (!canSort.value || locked.value || !target || !canMoveCurrent(direction)) return;
    const session = captureSession();
    operating.value = true;
    try {
      await productSizePartApi.sort({ id: target.id, version: target.version, direction });
      if (!mounted || !isCurrentSession(session)) return;
      message.success(direction === 'UP' ? '已上移' : '已下移');
      await loadMatrix();
      currentRowKey.value = target.id;
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) operating.value = false;
    }
  }

  async function handleChangeStatus(status: number) {
    const allowed = status === 1 ? canEnable.value && canBatchEnable.value : canDisable.value && canBatchDisable.value;
    if (!allowed || operating.value || !savedActionTargets.value.length) return;
    if (!(await confirmLeaveIfDirty(status === 1 ? '启用' : '停用'))) return;
    const items: ProductSizePartTargetDTO[] = savedActionTargets.value.map((row) => ({ id: row.id, version: row.version }));
    const session = captureSession();
    operating.value = true;
    try {
      await productSizePartApi.updateStatus({ items, status });
      if (!mounted || !isCurrentSession(session)) return;
      message.success(status === 1 ? `已启用 ${items.length} 条尺寸部位` : `已停用 ${items.length} 条尺寸部位`);
      await loadMatrix();
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) operating.value = false;
    }
  }

  function handleOpenLogs() {
    if (locked.value || !singleSavedRow.value || !canQueryLogs.value) return;
    emit('openLogs', singleSavedRow.value);
  }

  async function uploadRowImageFile(row: MatrixDraftRow, file: File) {
    if (isRowFieldDisabled(row, 'measureImageFileId') || uploadingRowKey.value) return;
    if (!canUploadFile.value) {
      message.warning('缺少文件上传权限');
      return;
    }
    const session = captureSession();
    uploadingRowKey.value = row.rowKey;
    try {
      const formData = new FormData();
      formData.append('file', file, file.name || 'measure-image.png');
      const res = await fileApi.upload(
        formData,
        FILE_FOLDER_TYPE_ENUM.PRODUCT_TECH_ARCHIVE.value,
        PRODUCT_TECH_ARCHIVE_SUBFOLDER.SIZE_PART,
        row.id
      );
      if (!mounted || !isCurrentSession(session)) return;
      const uploaded = res.data as UploadPreviewFile | undefined;
      if (!uploaded?.id) throw new Error('文件上传缺少文件编号');
      row.measureImageFileId = uploaded.id;
      row.measureImageFileName = uploaded.fileName || file.name || '测量图.png';
      void ensureBlobLoaded(uploaded.id, session);
      message.success('已上传行内测量图，点击「保存」生效');
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) uploadingRowKey.value = '';
    }
  }

  function triggerRowImageUpload(row: MatrixDraftRow) {
    if (isRowFieldDisabled(row, 'measureImageFileId')) return;
    pendingUploadRow = row;
    hiddenFileInputRef.value?.click();
  }

  function handleHiddenFileInputChange(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const targetRow = pendingUploadRow;
    input.value = '';
    pendingUploadRow = null;
    if (file && targetRow) {
      void uploadRowImageFile(targetRow, file);
    }
  }

  function handlePasteRowImage(row: MatrixDraftRow, event: ClipboardEvent) {
    if (isRowFieldDisabled(row, 'measureImageFileId')) return;
    const items = event.clipboardData?.items;
    if (!items?.length) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) {
          event.preventDefault();
          void uploadRowImageFile(row, file);
        }
        break;
      }
    }
  }

  function clearRowImage(row: MatrixDraftRow) {
    if (isRowFieldDisabled(row, 'measureImageFileId')) return;
    row.measureImageFileId = null;
    row.measureImageFileName = undefined;
  }

  watch(
    () => [props.categoryId, props.code, props.name, props.status, props.extensionFilter],
    () => {
      void loadMatrix();
    },
    { immediate: true }
  );

  onBeforeUnmount(() => {
    mounted = false;
    loadSeq += 1;
    revokeAllBlobUrls();
  });

  defineExpose({
    loadMatrix,
    reloadAfterUpdate,
    confirmLeaveIfDirty,
    isDirty,
    draftRows,
    sizeColumns,
    baseSizeIdDraft,
    detailSkipFlagDraft,
    selectedRowKeys,
    currentRowKey,
    savedActionTargets,
    blobUrls,
    handleAddRow,
    handleToggleMarkDelete,
    computeAndApplyGeneratedSizes,
    handleGenerateSizes,
    buildBatchSavePayload,
    handleSaveBatch,
    handlePasteRowImage,
    revokeAllBlobUrls,
  });

  const readCategory = computed(() => canQuery.value && canView('categoryId') && !failed.value && !loading.value &&
    userStore.hasPermission('product:sizePartCategory:query') && matrixCategory.value?.id === props.categoryId);
  const sizeFields = useReferenceOptions({
    source: 'productSize', label: '尺码', rows: () => baseSizeOptions.value,
    enabled: () => readCategory.value && canViewCat('sizeGroupId') && (canViewCat('baseSizeId') || canView('sizeValues')),
  });
  function showSizeHeader(key?: string) {
    return !!key && canView('sizeValues') && key.startsWith(detailSkipFlagDraft.value === 1 ? 'sizeGroup:' : 'sizeVal:');
  }
  const previewPartIds = computed(() => new Map(draftRows.value.flatMap((row) =>
    row.id && !row.markedDelete ? [[row.rowKey, row.id] as const] : [])));
</script>

<style scoped lang="less">
  .matrix-size-reference {
    display: block;
    max-width: 100%;
    margin-inline-start: 0;
    font-weight: normal;
  }
  .size-part-matrix {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }
  .matrix-config-card {
    background: var(--di-surface, #fff);
  }
  .matrix-config-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
  }
  .matrix-config-bar__fields {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 16px;
  }
  .matrix-config-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .matrix-config-item__label {
    color: var(--di-secondary);
    font-size: 13px;
  }
  .matrix-config-item__value {
    color: var(--di-text);
    font-weight: 500;
  }
  .field-readonly-inline {
    font-size: 12px;
    color: var(--record-danger, #ff4d4f);
  }
  .matrix-config-bar__sketches {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .matrix-thumb-btn {
    width: 36px;
    height: 36px;
    padding: 0;
    border: 1px solid var(--di-line, #d9d9d9);
    border-radius: 4px;
    background: var(--di-canvas, #fafafa);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    cursor: pointer;
    font-size: 11px;
    color: var(--di-secondary);
    img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
    }
  }
  .matrix-image-cell {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 4px;
    border-radius: 4px;
    outline: none;
    &:focus {
      box-shadow: 0 0 0 1px var(--di-link, #1677ff);
    }
  }
  .matrix-empty-dash {
    color: var(--di-secondary);
  }
  .marked-delete-text {
    text-decoration: line-through;
    color: var(--record-danger, #ff4d4f);
  }
  :deep(.matrix-row-marked-delete td) {
    background: rgba(255, 77, 79, 0.06) !important;
  }
  :deep(.matrix-row-current td) {
    background: rgba(22, 119, 255, 0.04);
  }
</style>
