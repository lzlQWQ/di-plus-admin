<!--
  * 尺寸部位分类新建与详情编辑面板（含尺码组绑定、更换二次确认与正背面测量示意图 Ctrl+V 贴图/受控流预览）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <RecordPanel
    ref="panelRef"
    :dialog-width="760"
    :open="open"
    :draft="trackedDraft"
    :change-labels="CHANGE_LABELS"
    :tracking-ready="open"
    :save-changes="canSubmit && !blocked ? handleSave : undefined"
    :title="panelTitle"
    :dirty="isPanelDirty"
    :busy="saving || uploadingSlot !== ''"
    @close="close"
  >
    <div class="category-form-body">
      <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />

      <a-form v-if="open && !refreshFailed" ref="formRef" :inert="saving || undefined" :model="draft" layout="vertical" :disabled="saving || formReadonly">
        <div class="form-section-card">
          <div class="form-section-title">基础信息与尺码组</div>
          <a-row :gutter="16">
            <a-col v-if="canView('parentId')" :xs="24" :md="12">
              <a-form-item label="上级分类" name="parentId">
                <a-tree-select
                  v-model:value="draft.parentId"
                  :tree-data="parentTreeOptions"
                  @dropdown-visible-change="referenceOpen = $event"
                  v-bind="treeScrollProps(parentTreeOptions)"
                  :disabled="isParentDisabled || saving"
                  tree-default-expand-all
                  show-search
                  tree-node-filter-prop="title"
                  placeholder="不选择则为顶级分类"
                  style="width: 100%"
                >
                  <template #title="{ title, value }">{{ title }}<ReferenceLabel :detail="parentFields(value)" /></template>
                </a-tree-select>
                <ReferenceValues v-if="draft.parentId && draft.parentId !== '0'" source="productSizePartCategory" label="上级分类" :id="draft.parentId" :enabled="canView('parentId')" inline />
                <p v-if="showNoEditTip('parentId')" class="field-readonly-tip">【无修改权限】</p>
              </a-form-item>
            </a-col>

            <a-col v-if="canView('code')" :xs="24" :md="12">
              <a-form-item label="编码" name="code" :rules="codeRules">
                <a-input
                  v-model:value="draft.code"
                  :disabled="isCodeDisabled || saving"
                  :maxlength="50"
                  allow-clear
                  :placeholder="original ? '请输入分类编码' : '留空由系统自动生成 ZC 编号，也可输入旧编码'"
                />
                <p v-if="codeReadonlyTip" class="field-readonly-tip">{{ codeReadonlyTip }}</p>
              </a-form-item>
            </a-col>

            <a-col v-if="canView('name')" :xs="24" :md="12">
              <a-form-item label="名称" name="name" :rules="nameRules">
                <a-input
                  v-model:value="draft.name"
                  :disabled="isFieldReadonly('name') || saving"
                  :maxlength="100"
                  allow-clear
                  placeholder="请输入分类名称"
                />
                <p v-if="showNoEditTip('name')" class="field-readonly-tip">【无修改权限】</p>
              </a-form-item>
            </a-col>

            <a-col v-if="canView('sizeGroupId')" :xs="24" :md="12">
              <a-form-item label="尺码组" name="sizeGroupId">
                <CommonSelect
                  v-if="canQuerySizeGroup"
                  type="productSizeGroup"
                  :value="draft.sizeGroupId ?? undefined"
                  :disabled="isFieldReadonly('sizeGroupId') || saving"
                  placeholder="请选择尺码组"
                  @update:value="handleSizeGroupChange"
                />
                <div v-else class="readonly-relation-text">{{ canViewSizeGroupName ? original?.sizeGroupName || '—' : '—' }}</div>
                <p v-if="showNoEditTip('sizeGroupId')" class="field-readonly-tip">【无修改权限】</p>
              </a-form-item>
            </a-col>

            <a-col v-if="canView('sortOrder')" :xs="24" :md="12">
              <a-form-item label="排序号" name="sortOrder">
                <a-input-number
                  v-model:value="draft.sortOrder"
                  :disabled="isFieldReadonly('sortOrder') || saving"
                  :min="0"
                  :max="2147483647"
                  :precision="0"
                  placeholder="留空自动追加到同级末尾"
                  style="width: 100%"
                />
                <p v-if="showNoEditTip('sortOrder')" class="field-readonly-tip">【无修改权限】</p>
              </a-form-item>
            </a-col>

            <a-col v-if="canView('remark')" :xs="24">
              <a-form-item label="备注" name="remark">
                <a-textarea
                  v-model:value="draft.remark"
                  :disabled="isFieldReadonly('remark') || saving"
                  :maxlength="500"
                  :rows="3"
                  show-count
                  placeholder="请输入备注"
                />
                <p v-if="showNoEditTip('remark')" class="field-readonly-tip">【无修改权限】</p>
              </a-form-item>
            </a-col>
          </a-row>
        </div>

        <div v-if="canView('frontImageFileId') || canView('backImageFileId')" class="form-section-card">
          <div class="form-section-title">正背面测量示意图（聚焦区域后支持 Ctrl+V 粘贴图片）</div>
          <a-row :gutter="16">
            <a-col v-if="canView('frontImageFileId')" :xs="24" :md="12">
              <a-form-item label="正面测量示意图" name="frontImageFileId">
                <div
                  class="sketch-slot"
                  tabindex="0"
                  @paste="handlePasteImage('front', $event)"
                >
                  <div v-if="draft.frontImageFileId" class="sketch-preview">
                    <img
                      v-if="frontBlobUrl"
                      :src="frontBlobUrl"
                      alt="正面测量示意图"
                      class="sketch-preview__img"
                      @click="handlePreviewSketch('front')"
                    />
                    <span v-else class="sketch-preview__loading">加载中...</span>
                    <div class="sketch-preview__actions">
                      <a-button size="small" type="link" @click="handlePreviewSketch('front')">放大</a-button>
                      <a-button
                        v-if="!isFieldReadonly('frontImageFileId')"
                        size="small"
                        type="link"
                        danger
                        :disabled="saving"
                        @click="clearSketch('front')"
                      >
                        移除
                      </a-button>
                    </div>
                  </div>
                  <div v-else class="sketch-empty">暂无正面测量示意图（可点击上传或聚焦后按 Ctrl+V 粘贴）</div>
                  <FileUpload
                    v-if="!isFieldReadonly('frontImageFileId')"
                    single-slot
                    list-type="text"
                    button-text="上传正面示意图"
                    accept=".jpg,.jpeg,.png,.gif,.bmp,.webp"
                    :max-upload-size="1"
                    :folder="FILE_FOLDER_TYPE_ENUM.PRODUCT_TECH_ARCHIVE.value"
                    :sub-folder="PRODUCT_TECH_ARCHIVE_SUBFOLDER.SIZE_PART"
                    :business-id="savedId"
                    :disabled="saving || uploadingSlot === 'front'"
                    :content-reader="readSizePartFile"
                    @uploaded="handleSlotUploaded('front', $event)"
                  />
                </div>
                <p v-if="showNoEditTip('frontImageFileId')" class="field-readonly-tip">【无修改权限】</p>
              </a-form-item>
            </a-col>

            <a-col v-if="canView('backImageFileId')" :xs="24" :md="12">
              <a-form-item label="背面测量示意图" name="backImageFileId">
                <div
                  class="sketch-slot"
                  tabindex="0"
                  @paste="handlePasteImage('back', $event)"
                >
                  <div v-if="draft.backImageFileId" class="sketch-preview">
                    <img
                      v-if="backBlobUrl"
                      :src="backBlobUrl"
                      alt="背面测量示意图"
                      class="sketch-preview__img"
                      @click="handlePreviewSketch('back')"
                    />
                    <span v-else class="sketch-preview__loading">加载中...</span>
                    <div class="sketch-preview__actions">
                      <a-button size="small" type="link" @click="handlePreviewSketch('back')">放大</a-button>
                      <a-button
                        v-if="!isFieldReadonly('backImageFileId')"
                        size="small"
                        type="link"
                        danger
                        :disabled="saving"
                        @click="clearSketch('back')"
                      >
                        移除
                      </a-button>
                    </div>
                  </div>
                  <div v-else class="sketch-empty">暂无背面测量示意图（可点击上传或聚焦后按 Ctrl+V 粘贴）</div>
                  <FileUpload
                    v-if="!isFieldReadonly('backImageFileId')"
                    single-slot
                    list-type="text"
                    button-text="上传背面示意图"
                    accept=".jpg,.jpeg,.png,.gif,.bmp,.webp"
                    :max-upload-size="1"
                    :folder="FILE_FOLDER_TYPE_ENUM.PRODUCT_TECH_ARCHIVE.value"
                    :sub-folder="PRODUCT_TECH_ARCHIVE_SUBFOLDER.SIZE_PART"
                    :business-id="savedId"
                    :disabled="saving || uploadingSlot === 'back'"
                    :content-reader="readSizePartFile"
                    @uploaded="handleSlotUploaded('back', $event)"
                  />
                </div>
                <p v-if="showNoEditTip('backImageFileId')" class="field-readonly-tip">【无修改权限】</p>
              </a-form-item>
            </a-col>
          </a-row>
        </div>
        <InlineFields :unsaved="isPanelDirty" :disabled="formReadonly || saving || !!blocked" />
      </a-form>

      <ArchiveSummary v-if="open && original && auditFields.length" :fields="auditFields" />
    </div>

    <template #footer="{ close: closePanel }">
      <div class="category-form-footer">
        <a-space>
          <a-button :disabled="saving" @click="closePanel">{{ canSubmit ? '取消' : '关闭' }}</a-button>
          <a-button
            v-if="canSubmit"
            type="primary"
            :loading="saving"
            :disabled="!!blocked || uploadingSlot !== '' || !extra.ready.value"
            data-design-button="保存" @click="handleSave"
          >
            保存
          </a-button>
        </a-space>
      </div>
    </template>
  </RecordPanel>

  <FilePreviewModal ref="previewModalRef" :content-reader="readSizePartFile" />
</template>

<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { treeScrollProps } from '/@/utils/tree-select';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
  import type { FormInstance, Rule } from 'ant-design-vue/es/form';
  import { Modal, message } from 'ant-design-vue';
  import { productSizePartApi, productSizePartCategoryApi } from '/@/api/business/product/size-part/size-part-api';
  import type {
    ProductSizePartCategoryAddDTO,
    ProductSizePartCategoryUpdateDTO,
    ProductSizePartCategoryVO,
  } from '/@/api/business/product/size-part/size-part-model';
  import { fileApi } from '/@/api/support/file-api';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import FilePreviewModal from '/@/components/support/file-preview-modal/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { PRODUCT_TECH_ARCHIVE_SUBFOLDER } from '/@/constants/business/product/archive-const';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { findSavedNode, refreshSaved } from '../../refresh-saved';

  defineOptions({ name: 'ProductSizePartCategoryForm' });

  const props = defineProps<{ treeNodes: ProductSizePartCategoryVO[] }>();
  const emit = defineEmits<{ reloadTree: [nodes?: ProductSizePartCategoryVO[]] }>();

  const RESOURCE = 'productSizePartCategory';
  const userStore = useUserStore();

  type SizePartCategoryEditableField =
    | 'parentId'
    | 'code'
    | 'name'
    | 'sizeGroupId'
    | 'frontImageFileId'
    | 'backImageFileId'
    | 'sortOrder'
    | 'remark';

  const EDITABLE_FIELDS: SizePartCategoryEditableField[] = [
    'parentId',
    'code',
    'name',
    'sizeGroupId',
    'frontImageFileId',
    'backImageFileId',
    'sortOrder',
    'remark',
  ];

  const CHANGE_LABELS: Record<string, string> = {
    parentId: '上级分类',
    code: '编码',
    name: '名称',
    sizeGroupId: '尺码组',
    frontImageFileId: '正面测量示意图',
    backImageFileId: '背面测量示意图',
    sortOrder: '排序号',
    remark: '备注',
  };

  interface SizePartCategoryDraft {
    parentId?: Id | null;
    code?: string | null;
    name?: string | null;
    sizeGroupId?: Id | null;
    frontImageFileId?: Id | null;
    backImageFileId?: Id | null;
    sortOrder?: number | null;
    remark?: string | null;
  }

  const panelRef = ref<InstanceType<typeof RecordPanel>>();
  const formRef = ref<FormInstance>();
  const previewModalRef = ref<InstanceType<typeof FilePreviewModal>>();
  const open = ref(false);
  const saving = ref(false);
  const uploadingSlot = ref<'' | 'front' | 'back'>('');
  const blocked = ref('');
  const refreshFailed = ref(false);
  const extra = useInlineFields('productSizePartCategory');
  const original = ref<ProductSizePartCategoryVO | null>(null);
  const draft = ref<SizePartCategoryDraft>({});

  const frontBlobUrl = ref('');
  const backBlobUrl = ref('');
  const frontFileName = ref('正面测量示意图.png');
  const backFileName = ref('背面测量示意图.png');

  let mounted = true;
  let frontSeq = 0;
  let backSeq = 0;

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canCreatePerm = computed(() => userStore.hasPermission('product:sizePartCategory:create'));
  const canUpdatePerm = computed(() => userStore.hasPermission('product:sizePartCategory:update'));
  const canMovePerm = computed(() => userStore.hasPermission('product:sizePartCategory:move'));
  const canQuerySizeGroup = computed(() => userStore.hasPermission('product:sizeGroup:query'));
  const canViewSizeGroupName = computed(() => userStore.canViewField('productSizeGroup', 'name'));
  const canUploadFile = computed(() => userStore.hasPermission('support:file:upload'));

  const savedId = computed(() => original.value?.id);

  function isWritableField(field: SizePartCategoryEditableField): boolean {
    if (original.value && !canUpdatePerm.value) return false;
    if (!original.value && !canCreatePerm.value) return false;
    if (!canView(field) || !canEdit(field)) return false;
    if (field === 'parentId' && original.value && !canMovePerm.value) return false;
    if (field === 'sizeGroupId' && !canQuerySizeGroup.value) return false;
    return true;
  }

  const canSubmit = computed(() => !refreshFailed.value &&
    ((!!original.value && canUpdatePerm.value && extra.writable.value) || EDITABLE_FIELDS.some((field) => isWritableField(field))));
  const formReadonly = computed(() => !canSubmit.value);

  function isFieldReadonly(field: SizePartCategoryEditableField): boolean {
    return formReadonly.value || !isWritableField(field);
  }

  function showNoEditTip(field: SizePartCategoryEditableField): boolean {
    return canView(field) && !canEdit(field);
  }

  const isParentDisabled = computed(() => isFieldReadonly('parentId'));
  const isCodeDisabled = computed(() => isFieldReadonly('code'));
  const codeReadonlyTip = computed(() => {
    if (!canView('code')) return '';
    if (!canEdit('code')) return '【无修改权限】';
    return '';
  });

  const codeRules = computed<Rule[]>(() => {
    if (!original.value || isCodeDisabled.value) return [];
    return [{ required: true, whitespace: true, message: '请输入分类编码' }];
  });

  const nameRules = computed<Rule[]>(() => {
    if (isFieldReadonly('name')) return [];
    return [{ required: true, whitespace: true, message: '请输入分类名称' }];
  });

  const panelTitle = computed(() => {
    if (refreshFailed.value) return '尺寸部位分类已保存';
    if (!original.value) return '新建尺寸部位分类';
    const title = [canView('code') ? original.value.code : '', canView('name') ? original.value.name : ''].filter(Boolean).join(' · ');
    return title ? `尺寸部位分类详情 - ${title}` : '尺寸部位分类详情';
  });

  function collectDescendantSet(nodes: ProductSizePartCategoryVO[], targetId: Id, acc: Set<Id>) {
    for (const node of nodes) {
      if (node.id === targetId) {
        const mark = (cur: ProductSizePartCategoryVO) => {
          acc.add(cur.id);
          cur.children?.forEach(mark);
        };
        mark(node);
        return;
      }
      if (node.children?.length) collectDescendantSet(node.children, targetId, acc);
    }
  }

  interface ParentTreeOption {
    value: Id;
    title: string;
    disabled?: boolean;
    children?: ParentTreeOption[];
  }

  const parentTreeOptions = computed<ParentTreeOption[]>(() => {
    const exclude = new Set<Id>();
    if (original.value) collectDescendantSet(props.treeNodes, original.value.id, exclude);
    const convert = (nodes: ProductSizePartCategoryVO[]): ParentTreeOption[] =>
      nodes.map((node) => ({
        value: node.id,
        title: [canView('code') ? node.code : '', canView('name') ? node.name : ''].filter(Boolean).join(' · ') || '未命名分类',
        disabled: exclude.has(node.id),
        children: node.children?.length ? convert(node.children) : undefined,
      }));
    return [{ value: '0', title: '顶级分类' }, ...convert(props.treeNodes)];
  });

  const auditFields = computed(() => {
    const rec = original.value;
    if (!rec) return [];
    const items: Array<{ key: string; title: string; text: string }> = [];
    if (canView('createBy')) {
      const idSuffix = userStore.administratorFlag && rec.createBy && rec.createBy !== '0' ? `（ID ${rec.createBy}）` : '';
      items.push({ key: 'createBy', title: '创建人', text: `${rec.createByName || '—'}${idSuffix}` });
    }
    if (canView('createTime')) items.push({ key: 'createTime', title: '创建时间', text: rec.createTime || '—' });
    if (canView('updateBy')) {
      const idSuffix = userStore.administratorFlag && rec.updateBy && rec.updateBy !== '0' ? `（ID ${rec.updateBy}）` : '';
      items.push({ key: 'updateBy', title: '更新人', text: `${rec.updateByName || '—'}${idSuffix}` });
    }
    if (canView('updateTime')) items.push({ key: 'updateTime', title: '更新时间', text: rec.updateTime || '—' });
    return items;
  });

  const trackedDraft = computed(() => draft.value);

  function revokeSketchUrl(slot: 'front' | 'back') {
    if (slot === 'front') {
      if (frontBlobUrl.value) URL.revokeObjectURL(frontBlobUrl.value);
      frontBlobUrl.value = '';
    } else {
      if (backBlobUrl.value) URL.revokeObjectURL(backBlobUrl.value);
      backBlobUrl.value = '';
    }
  }

  function revokeAllSketchUrls() {
    frontSeq += 1;
    backSeq += 1;
    revokeSketchUrl('front');
    revokeSketchUrl('back');
  }

  async function loadSketchBlob(slot: 'front' | 'back', fileId: Id | null | undefined, session = captureSession()) {
    const field = slot === 'front' ? 'frontImageFileId' : 'backImageFileId';
    if (!canView(field) || !fileId) {
      revokeSketchUrl(slot);
      return;
    }
    const seq = slot === 'front' ? ++frontSeq : ++backSeq;
    revokeSketchUrl(slot);
    try {
      const blob = await productSizePartApi.fetchFileContent(fileId);
      const latestSeq = slot === 'front' ? frontSeq : backSeq;
      if (!mounted || seq !== latestSeq || !isCurrentSession(session)) return;
      const url = URL.createObjectURL(blob);
      if (slot === 'front') {
        frontBlobUrl.value = url;
      } else {
        backBlobUrl.value = url;
      }
    } catch {
      // 保留 fileId，待点击放大时展示真实错误
    }
  }

  async function readSizePartFile(file: UploadPreviewFile): Promise<Blob> {
    if (!file.id) throw new Error('缺少受保护文件标识');
    return productSizePartApi.fetchFileContent(file.id);
  }

  function handleSizeGroupChange(value: Id | Id[] | undefined) {
    draft.value.sizeGroupId = typeof value === 'string' && value ? value : null;
  }

  function handleSlotUploaded(slot: 'front' | 'back', file: UploadPreviewFile) {
    if (!file?.id) return;
    if (slot === 'front') {
      draft.value.frontImageFileId = file.id;
      frontFileName.value = file.fileName || '正面测量示意图.png';
      void loadSketchBlob('front', file.id);
    } else {
      draft.value.backImageFileId = file.id;
      backFileName.value = file.fileName || '背面测量示意图.png';
      void loadSketchBlob('back', file.id);
    }
  }

  function clearSketch(slot: 'front' | 'back') {
    if (slot === 'front') {
      draft.value.frontImageFileId = null;
      frontSeq += 1;
      revokeSketchUrl('front');
    } else {
      draft.value.backImageFileId = null;
      backSeq += 1;
      revokeSketchUrl('back');
    }
  }

  async function handlePreviewSketch(slot: 'front' | 'back') {
    const fileId = slot === 'front' ? draft.value.frontImageFileId : draft.value.backImageFileId;
    if (!fileId) return;
    await previewModalRef.value?.showPreview({
      id: fileId,
      fileName: slot === 'front' ? frontFileName.value : backFileName.value,
      fileType: 'png',
    });
  }

  async function handlePasteImage(slot: 'front' | 'back', event: ClipboardEvent) {
    const field = slot === 'front' ? 'frontImageFileId' : 'backImageFileId';
    if (isFieldReadonly(field) || saving.value || uploadingSlot.value !== '') return;
    if (!canUploadFile.value) {
      message.warning('缺少文件上传权限');
      return;
    }
    const items = event.clipboardData?.items;
    if (!items?.length) return;
    let imageFile: File | null = null;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        imageFile = items[i].getAsFile();
        break;
      }
    }
    if (!imageFile) return;
    event.preventDefault();
    const session = captureSession();
    uploadingSlot.value = slot;
    try {
      const formData = new FormData();
      formData.append('file', imageFile, imageFile.name || `${slot}-sketch.png`);
      const res = await fileApi.upload(
        formData,
        FILE_FOLDER_TYPE_ENUM.PRODUCT_TECH_ARCHIVE.value,
        PRODUCT_TECH_ARCHIVE_SUBFOLDER.SIZE_PART,
        savedId.value
      );
      if (!mounted || !isCurrentSession(session)) return;
      const uploaded = res.data as UploadPreviewFile | undefined;
      if (!uploaded?.id) throw new Error('文件上传缺少文件编号');
      handleSlotUploaded(slot, uploaded);
      message.success(slot === 'front' ? '已粘贴上传正面测量示意图' : '已粘贴上传背面测量示意图');
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) uploadingSlot.value = '';
    }
  }

  function normalizeFieldValue(field: SizePartCategoryEditableField, raw: unknown): unknown {
    if (field === 'sortOrder') {
      if (raw === null || raw === undefined || raw === '') return null;
      const num = Number(raw);
      return Number.isFinite(num) ? Math.trunc(num) : null;
    }
    if (field === 'parentId') return raw ? String(raw) : '0';
    if (field === 'sizeGroupId' || field === 'frontImageFileId' || field === 'backImageFileId') {
      return raw ? String(raw) : null;
    }
    if (raw === null || raw === undefined) return null;
    const text = String(raw).trim();
    return text === '' ? null : text;
  }

  function isFieldChanged(field: SizePartCategoryEditableField): boolean {
    if (!original.value) return true;
    return normalizeFieldValue(field, draft.value[field]) !== normalizeFieldValue(field, original.value[field]);
  }

  const isPanelDirty = computed(() => !refreshFailed.value && (mainDirty.value || (open.value && extra.dirty.value)));
  const mainDirty = computed(() => {
    if (!open.value) return false;
    if (!original.value) {
      return Boolean(
        draft.value.code?.trim() ||
          draft.value.name?.trim() ||
          draft.value.sizeGroupId ||
          draft.value.frontImageFileId ||
          draft.value.backImageFileId ||
          draft.value.remark?.trim() ||
          draft.value.sortOrder != null
      );
    }
    return EDITABLE_FIELDS.some((field) => isWritableField(field) && isFieldChanged(field));
  });

  function buildCreatePayload(): ProductSizePartCategoryAddDTO {
    const payload: Record<string, unknown> = {};
    for (const field of EDITABLE_FIELDS) {
      if (!isWritableField(field)) continue;
      const val = normalizeFieldValue(field, draft.value[field]);
      if (val !== null && val !== undefined) payload[field] = val;
    }
    return payload as ProductSizePartCategoryAddDTO;
  }

  function buildUpdatePayload(): { payload: ProductSizePartCategoryUpdateDTO; hasChange: boolean } {
    const base = original.value!;
    const payload: Record<string, unknown> = { id: base.id, version: base.version };
    let hasChange = false;
    for (const field of EDITABLE_FIELDS) {
      if (!isWritableField(field)) continue;
      if (isFieldChanged(field)) {
        payload[field] = normalizeFieldValue(field, draft.value[field]);
        hasChange = true;
      }
    }
    return { payload: payload as unknown as ProductSizePartCategoryUpdateDTO, hasChange };
  }

  function confirmSizeGroupChangeIfNeeded(): Promise<boolean> {
    const base = original.value;
    if (!base || !isWritableField('sizeGroupId')) return Promise.resolve(true);
    const prevGroupId = normalizeFieldValue('sizeGroupId', base.sizeGroupId);
    const nextGroupId = normalizeFieldValue('sizeGroupId', draft.value.sizeGroupId);
    if (!prevGroupId || prevGroupId === nextGroupId) return Promise.resolve(true);
    // 二次确认严格不展示任何无查看权的原值字段
    return new Promise<boolean>((resolve) => {
      Modal.confirm({
        title: nextGroupId ? '确认更换关联尺码组？' : '确认清空关联尺码组？',
        content: '更换或清空尺码组将同步清空该分类的基准尺码，以及该分类下全部尺寸部位的尺码尺寸值与跳码值，是否继续？',
        okText: '确认保存',
        okType: 'danger',
        cancelText: '取消',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });
  }

  let openSeq = 0;
  async function showCreate(parentId: Id = '0') {
    if (saving.value) return;
    if (!canCreatePerm.value) {
      message.warning('无尺寸部位分类新建权限');
      return;
    }
    if (!canView('name') || !canEdit('name')) {
      message.warning('缺少必填字段「名称」的修改权限，无法新建尺寸部位分类');
      return;
    }
    revokeAllSketchUrls();
    const seq = ++openSeq;
    blocked.value = '';
    refreshFailed.value = false;
    original.value = null;
    frontFileName.value = '正面测量示意图.png';
    backFileName.value = '背面测量示意图.png';
    draft.value = {
      parentId: canView('parentId') && canEdit('parentId') ? parentId : undefined,
      sizeGroupId: null,
      frontImageFileId: null,
      backImageFileId: null,
    };
    open.value = true;
    await extra.load(undefined, undefined);
    await nextTick();
    if (seq === openSeq) panelRef.value?.resetChanges?.();
  }

  async function showEdit(node: ProductSizePartCategoryVO) {
    if (saving.value) return;
    const seq = ++openSeq;
    open.value = true;
    await hydrateNode(node);
    await nextTick();
    if (seq === openSeq) panelRef.value?.resetChanges?.();
  }

  async function hydrateNode(node: ProductSizePartCategoryVO) {
    revokeAllSketchUrls();
    blocked.value = '';
    refreshFailed.value = false;
    original.value = node;
    frontFileName.value = node.frontImageFile?.fileName || '正面测量示意图.png';
    backFileName.value = node.backImageFile?.fileName || '背面测量示意图.png';
    // 严格映射 frontImageFileId -> 正面、backImageFileId -> 背面，杜绝旧系统正背面互反
    draft.value = {
      parentId: node.parentId ?? '0',
      code: node.code ?? null,
      name: node.name ?? null,
      sizeGroupId: node.sizeGroupId ?? null,
      frontImageFileId: node.frontImageFileId ?? null,
      backImageFileId: node.backImageFileId ?? null,
      sortOrder: node.sortOrder ?? null,
      remark: node.remark ?? null,
    };
    const session = captureSession();
    void loadSketchBlob('front', draft.value.frontImageFileId, session);
    void loadSketchBlob('back', draft.value.backImageFileId, session);
    await extra.load(node.id, node.version, false, undefined, undefined, saving.value);
  }

  async function handleSave(): Promise<boolean> {
    if (!open.value || !!blocked.value || saving.value || formReadonly.value || uploadingSlot.value !== '') return false;
    saving.value = true;
    const session = captureSession();
    const seq = openSeq;
    const current = () => mounted && seq === openSeq && open.value && isCurrentSession(session);
    const canQuery = () => userStore.hasPermission('product:sizePartCategory:query');
    try {
      if (!extra.validate()) return false;
      const onlyExtra = !!original.value && extra.dirty.value && !mainDirty.value;
      if (!onlyExtra) await formRef.value?.validate();
      if (!current() || formReadonly.value || !canQuery()) return false;
      const restore = panelRef.value?.captureScroll?.();
      const previousVersion = original.value?.version;
      let id = original.value?.id;
      if (!original.value) {
        id = (await productSizePartCategoryApi.create(extra.attach(buildCreatePayload())))?.data;
      } else {
        const { payload, hasChange } = buildUpdatePayload();
        if (!hasChange && !extra.dirty.value) {
          message.info('当前没有未保存的修改');
          return true;
        }
        if (!(await confirmSizeGroupChangeIfNeeded()) || !current() || formReadonly.value) return false;
        if (hasChange) await productSizePartCategoryApi.update(extra.attach(payload));
        else await extra.saveOnly();
      }
      if (!current()) return false;
      message.success(previousVersion === undefined ? '尺寸部位分类已创建' : '尺寸部位分类已保存');
      let tree: ProductSizePartCategoryVO[] | undefined;
      const refreshed = await refreshSaved<ProductSizePartCategoryVO>({
        id, previousVersion, current, canQuery, extra, restore,
        panel: panelRef.value,
        read: async (key) => {
          tree = (await productSizePartCategoryApi.queryTree()).data;
          return findSavedNode(tree, key);
        },
        apply: hydrateNode,
        unavailable: (reason) => {
          refreshFailed.value = true;
          blocked.value = reason;
          original.value = null;
          draft.value = {};
          revokeAllSketchUrls();
        },
      });
      if (current()) emit('reloadTree', canQuery() ? tree : undefined);
      return refreshed;
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return false;
      if (error && typeof error === 'object' && 'errorFields' in error) return false;
      errorReporter.captureError(error);
      const { code, msg } = readSaveFailure(error);
      if (!code || code === 30004) {
        blocked.value = '请求结果未知，请刷新核对后再操作';
      } else if (code === 30038 || code === 30002 || code === 30005) {
        blocked.value = msg || '分类数据或权限已发生变化，请关闭窗口后刷新核对';
      }
      return false;
    } finally {
      if (mounted) saving.value = false;
    }
  }

  function close() {
    openSeq++;
    extra.discardLoad();
    revokeAllSketchUrls();
    open.value = false;
    blocked.value = '';
    refreshFailed.value = false;
    original.value = null;
    draft.value = {};
  }

  onBeforeUnmount(() => {
    mounted = false;
    revokeAllSketchUrls();
  });

  defineExpose({
    open,
    saving,
    draft,
    frontBlobUrl,
    backBlobUrl,
    showCreate,
    showEdit,
    handleSave,
    handlePasteImage,
    clearSketch,
    close,
  });

  const referenceOpen = ref(false);
  const parentFields = useReferenceOptions({
    source: 'productSizePartCategory', label: '上级分类',
    rows: () => parentTreeOptions.value,
    enabled: () => referenceOpen.value && open.value && !refreshFailed.value && canView('parentId') && userStore.hasPermission('product:sizePartCategory:query'),
  });
</script>

<style scoped lang="less">
  .category-form-body {
    display: flex;
    flex-direction: column;
    gap: var(--record-section-gap, 16px);
  }
  .form-section-card {
    background: var(--di-surface, #fff);
    border: 1px solid var(--di-line, #f0f0f0);
    border-radius: 8px;
    padding: 16px 16px 4px;
  }
  .form-section-title {
    font-size: 14px;
    font-weight: 600;
    margin-bottom: 12px;
    color: var(--di-text);
  }
  .sketch-slot {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border: 1px dashed var(--di-line, #d9d9d9);
    border-radius: 6px;
    background: var(--di-canvas, #fafafa);
    outline: none;
    &:focus {
      border-color: var(--di-link, #1677ff);
    }
  }
  .sketch-preview {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }
  .sketch-preview__img {
    width: 100%;
    max-height: 180px;
    object-fit: contain;
    border-radius: 4px;
    cursor: pointer;
    background: var(--di-surface, #fff);
  }
  .sketch-preview__loading,
  .sketch-empty {
    font-size: 12px;
    color: var(--di-secondary);
    text-align: center;
    padding: 12px 4px;
  }
  .sketch-preview__actions {
    display: flex;
    gap: 8px;
  }
  .field-readonly-tip {
    margin: 4px 0 0;
    font-size: 12px;
    line-height: 1.4;
    color: var(--record-danger, #ff4d4f);
  }
  .readonly-relation-text {
    min-height: 32px;
    padding: 4px 11px;
    border: 1px solid var(--di-line, #d9d9d9);
    border-radius: 6px;
    color: var(--di-secondary);
    background: var(--di-canvas, #fafafa);
  }
  .category-form-footer {
    width: 100%;
    display: flex;
    justify-content: flex-start;
  }
</style>
