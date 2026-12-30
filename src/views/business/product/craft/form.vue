<!--
  * 工艺说明新建与详情编辑面板（纯文本描述 2000 字、受保护多图与多附件流式预览下载 + 变更记录 Tab）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <RecordPanel
    ref="panelRef"
    :open="open"
    :draft="trackedDraft"
    :change-labels="CHANGE_LABELS"
    :tracking-ready="open && !loadingDetail"
    :save-changes="canSubmit && !blocked ? handleSave : undefined"
    :title="panelTitle"
    :navigation="original ? navigation : undefined"
    :dirty="isPanelDirty"
    :busy="saving || loadingDetail || uploadingCount > 0"
    @close="close"
  >
    <template #sections>
      <ArchiveTabBar v-model="activeTab" :tabs="visibleTabs" />
    </template>

    <a-spin :spinning="loadingDetail">
      <div v-show="activeTab === TAB_BASIC" class="craft-form-body">
        <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
        <a-alert v-if="loadFailed" type="error" show-icon message="工艺说明详情加载失败，请关闭重试或刷新列表" />

        <a-form
          v-if="open && !loadFailed && !refreshFailed"
          ref="formRef"
          :model="draft"
          layout="vertical"
          :disabled="saving || formReadonly"
          :inert="saving || undefined"
        >
          <div class="form-section-card">
            <div class="form-section-title">基础信息</div>
            <a-row :gutter="16">
              <a-col v-if="canView('categoryId')" :xs="24" :md="12">
                <a-form-item label="所属分类" name="categoryId" :rules="categoryRules">
                  <a-tree-select
                    v-if="canQueryCategory"
                    v-model:value="draft.categoryId"
                    :tree-data="categoryTreeOptions"
                    @dropdown-visible-change="referenceOpen = $event"
                    v-bind="treeScrollProps(categoryTreeOptions)"
                    :disabled="isFieldReadonly('categoryId') || saving"
                    tree-default-expand-all
                    show-search
                    tree-node-filter-prop="title"
                    placeholder="请选择所属工艺说明分类"
                    style="width: 100%"
                  >
                    <template #title="{ title, value }">{{ title }}<ReferenceLabel :detail="candidateFields(value)" /></template>
                  </a-tree-select>
                  <div v-else class="readonly-relation-text">{{ original?.categoryName || '—' }}</div>
                  <ReferenceValues v-if="draft.categoryId" source="productCraftCategory" label="工艺说明分类" :id="draft.categoryId"
                    :enabled="canQueryCategory && canView('categoryId')" inline />
                  <p v-if="showNoEditTip('categoryId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('code')" :xs="24" :md="12">
                <a-form-item label="编码" name="code" :rules="codeRules">
                  <a-input
                    v-model:value="draft.code"
                    :disabled="isCodeDisabled || saving"
                    :maxlength="50"
                    allow-clear
                    :placeholder="original ? '请输入工艺说明编码' : '留空由系统自动生成 CR 编号，也可输入旧编码'"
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
                    placeholder="请输入工艺说明名称"
                  />
                  <p v-if="showNoEditTip('name')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('description')" :xs="24">
                <a-form-item label="工艺描述" name="description">
                  <a-textarea
                    v-model:value="draft.description"
                    :disabled="isFieldReadonly('description') || saving"
                    :maxlength="2000"
                    :rows="6"
                    show-count
                    placeholder="请输入纯文本工艺描述（最多 2000 字）"
                  />
                  <p v-if="showNoEditTip('description')" class="field-readonly-tip">【无修改权限】</p>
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

          <div v-if="canView('imageFileIds') || canView('attachmentFileIds')" class="form-section-card">
            <div class="form-section-title">受保护图文与附件</div>
            <a-row :gutter="16">
              <a-col v-if="canView('imageFileIds')" :xs="24">
                <a-form-item label="工艺图片" name="imageFileIds">
                  <FileUpload
                    list-type="picture-card"
                    button-text="上传工艺图片"
                    accept=".jpg,.jpeg,.png,.gif,.bmp,.webp"
                    multiple
                    :max-upload-size="20"
                    :folder="FILE_FOLDER_TYPE_ENUM.PRODUCT_TECH_ARCHIVE.value"
                    :sub-folder="PRODUCT_TECH_ARCHIVE_SUBFOLDER.CRAFT"
                    :business-id="savedId"
                    :disabled="isFieldReadonly('imageFileIds') || saving"
                    :default-file-list="imageUploadList"
                    :content-reader="readCraftFile"
                    @change="handleImagesChange"
                    @pending="handleUploadPending"
                  />
                  <p v-if="showNoEditTip('imageFileIds')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('attachmentFileIds')" :xs="24">
                <a-form-item label="工艺附件" name="attachmentFileIds">
                  <FileUpload
                    list-type="text"
                    button-text="上传工艺附件"
                    multiple
                    :max-upload-size="20"
                    :folder="FILE_FOLDER_TYPE_ENUM.PRODUCT_TECH_ARCHIVE.value"
                    :sub-folder="PRODUCT_TECH_ARCHIVE_SUBFOLDER.CRAFT"
                    :business-id="savedId"
                    :disabled="isFieldReadonly('attachmentFileIds') || saving"
                    :default-file-list="attachmentUploadList"
                    :content-reader="readCraftFile"
                    @change="handleAttachmentsChange"
                    @pending="handleUploadPending"
                  />
                  <div v-if="attachmentMetas.length" class="attachment-download-list">
                    <div v-for="item in attachmentMetas" :key="item.id" class="attachment-download-item">
                      <span class="attachment-download-name">{{ item.fileName || '未命名附件' }}</span>
                      <a-space size="small">
                        <a-button type="link" size="small" @click="handlePreviewAttachment(item)">预览</a-button>
                        <a-button type="link" size="small" @click="handleDownloadAttachment(item)">下载</a-button>
                      </a-space>
                    </div>
                  </div>
                  <p v-if="showNoEditTip('attachmentFileIds')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>
          <InlineFields :unsaved="isPanelDirty" v-if="!loadingDetail && !loadFailed && !refreshFailed" :disabled="formReadonly || saving || !!blocked" />
        </a-form>

        <ArchiveSummary v-if="open && !loadFailed && original && auditFields.length" :fields="auditFields" />
      </div>

      <div v-if="activeTab === TAB_LOGS && savedId && canQueryLogs" class="craft-log-body">
        <DataChangeLog
          :key="savedId"
          :target-data-id="savedId"
          :business-type="DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.PRODUCT_CRAFT.value"
          :query-page="handleQueryLogs"
        />
      </div>
    </a-spin>

    <template #footer="{ close: closePanel }">
      <div class="craft-form-footer">
        <a-space>
          <a-button :disabled="saving" @click="closePanel">{{ canSubmit ? '取消' : '关闭' }}</a-button>
          <a-button
            v-if="canSubmit"
            type="primary"
            :loading="saving"
            :disabled="!!blocked || loadFailed || loadingDetail || uploadingCount > 0 || !extra.ready.value"
            data-design-button="保存" @click="handleSave"
          >
            保存
          </a-button>
        </a-space>
      </div>
    </template>
  </RecordPanel>

  <FilePreviewModal ref="previewModalRef" :content-reader="readCraftFile" />
</template>

<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { treeScrollProps } from '/@/utils/tree-select';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import type { FormInstance, Rule } from 'ant-design-vue/es/form';
  import { message } from 'ant-design-vue';
  import type { PageResultModel } from '/@/api/base-model/page-result-model';
  import type { ResponseModel } from '/@/api/base-model/response-model';
  import { productCraftApi } from '/@/api/business/product/craft/craft-api';
  import type {
    ProductCraftAddDTO,
    ProductCraftCategoryVO,
    ProductCraftLogVO,
    ProductCraftUpdateDTO,
    ProductCraftVO,
    ProductTechFileMetaVO,
  } from '/@/api/business/product/craft/craft-model';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import DataChangeLog from '/@/components/support/data-change-log/index.vue';
  import FilePreviewModal from '/@/components/support/file-preview-modal/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { PRODUCT_TECH_ARCHIVE_SUBFOLDER } from '/@/constants/business/product/archive-const';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { refreshSaved } from '../refresh-saved';

  defineOptions({ name: 'ProductCraftForm' });

  const props = defineProps<{
    navigation?: RecordNavigation;
    categoryTree: ProductCraftCategoryVO[];
  }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();

  const RESOURCE = 'productCraft';
  const CATEGORY_RESOURCE = 'productCraftCategory';
  const TAB_BASIC = '基本信息';
  const TAB_LOGS = '变更记录';
  const userStore = useUserStore();

  type CraftEditableField = 'categoryId' | 'code' | 'name' | 'description' | 'imageFileIds' | 'attachmentFileIds' | 'remark';

  const SCALAR_FIELDS: CraftEditableField[] = ['categoryId', 'code', 'name', 'description', 'remark'];
  const ARRAY_FIELDS: CraftEditableField[] = ['imageFileIds', 'attachmentFileIds'];
  const EDITABLE_FIELDS: CraftEditableField[] = [...SCALAR_FIELDS, ...ARRAY_FIELDS];

  const CHANGE_LABELS: Record<string, string> = {
    categoryId: '所属分类',
    code: '编码',
    name: '名称',
    description: '工艺描述',
    imageFileIds: '工艺图片',
    attachmentFileIds: '工艺附件',
    remark: '备注',
  };

  interface CraftFormDraft {
    categoryId?: Id | null;
    code?: string | null;
    name?: string | null;
    description?: string | null;
    imageFileIds?: Id[];
    attachmentFileIds?: Id[];
    remark?: string | null;
  }

  const panelRef = ref<InstanceType<typeof RecordPanel>>();
  const formRef = ref<FormInstance>();
  const previewModalRef = ref<InstanceType<typeof FilePreviewModal>>();
  const open = ref(false);
  const loadingDetail = ref(false);
  const loadFailed = ref(false);
  const saving = ref(false);
  const uploadingCount = ref(0);
  const blocked = ref('');
  const refreshFailed = ref(false);
  const extra = useInlineFields('productCraft');
  const original = ref<ProductCraftVO | null>(null);
  const draft = ref<CraftFormDraft>({});
  const activeTab = ref(TAB_BASIC);

  const imageMetas = ref<ProductTechFileMetaVO[]>([]);
  const attachmentMetas = ref<ProductTechFileMetaVO[]>([]);
  const imageBlobUrls = ref<Record<string, string>>({});
  const imagesTouched = ref(false);
  const attachmentsTouched = ref(false);

  let mounted = true;
  let openSeq = 0;
  let logRequestSeq = 0;
  let imageBlobSeq = 0;

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canQueryCategory = computed(() => userStore.hasPermission('product:craftCategory:query'));
  const canCreatePerm = computed(() => userStore.hasPermission('product:craft:create'));
  const canUpdatePerm = computed(() => userStore.hasPermission('product:craft:update'));
  const canQueryLogs = computed(() => userStore.hasPermission('product:craft:logQuery'));

  const savedId = computed(() => original.value?.id);

  const visibleTabs = computed(() => {
    const tabs = [TAB_BASIC];
    if (savedId.value && canQueryLogs.value) tabs.push(TAB_LOGS);
    return tabs;
  });

  watch(visibleTabs, (tabs) => {
    if (!tabs.includes(activeTab.value)) activeTab.value = TAB_BASIC;
  });

  function isWritableField(field: CraftEditableField): boolean {
    if (original.value && !canUpdatePerm.value) return false;
    if (!original.value && !canCreatePerm.value) return false;
    if (!canView(field) || !canEdit(field)) return false;
    if (field === 'categoryId' && !canQueryCategory.value) return false;
    return true;
  }

  const canSubmit = computed(() => !refreshFailed.value &&
    ((!!original.value && canUpdatePerm.value && extra.writable.value) || EDITABLE_FIELDS.some((field) => isWritableField(field))));
  const formReadonly = computed(() => !canSubmit.value);

  function isFieldReadonly(field: CraftEditableField): boolean {
    return formReadonly.value || !isWritableField(field);
  }

  function showNoEditTip(field: CraftEditableField): boolean {
    return canView(field) && !canEdit(field);
  }

  const isCodeDisabled = computed(() => isFieldReadonly('code'));
  const codeReadonlyTip = computed(() => {
    if (!canView('code')) return '';
    if (!canEdit('code')) return '【无修改权限】';
    return '';
  });

  const categoryRules = computed<Rule[]>(() => {
    if (isFieldReadonly('categoryId')) return [];
    return [{ required: true, message: '请选择所属分类' }];
  });

  const codeRules = computed<Rule[]>(() => {
    if (!original.value || isCodeDisabled.value) return [];
    return [{ required: true, whitespace: true, message: '请输入工艺说明编码' }];
  });

  const nameRules = computed<Rule[]>(() => {
    if (isFieldReadonly('name')) return [];
    return [{ required: true, whitespace: true, message: '请输入工艺说明名称' }];
  });

  const panelTitle = computed(() => {
    if (refreshFailed.value) return '工艺说明已保存';
    if (!original.value) return '新建工艺说明';
    const label = [canView('code') ? original.value.code : '', canView('name') ? original.value.name : ''].filter(Boolean).join(' · ');
    return label ? `工艺说明详情 - ${label}` : '工艺说明详情';
  });

  interface CategoryTreeOption {
    value: Id;
    title: string;
    children?: CategoryTreeOption[];
  }

  const categoryTreeOptions = computed<CategoryTreeOption[]>(() => {
    const canViewCatCode = userStore.canViewField(CATEGORY_RESOURCE, 'code');
    const canViewCatName = userStore.canViewField(CATEGORY_RESOURCE, 'name');
    const convert = (nodes: ProductCraftCategoryVO[]): CategoryTreeOption[] =>
      nodes.map((node) => ({
        value: node.id,
        title: [canViewCatCode ? node.code : '', canViewCatName ? node.name : ''].filter(Boolean).join(' · ') || '未命名分类',
        children: node.children?.length ? convert(node.children) : undefined,
      }));
    return convert(props.categoryTree);
  });

  const imageUploadList = computed<UploadPreviewFile[]>(() =>
    imageMetas.value.map((item) => ({
      id: item.id,
      uid: item.id,
      fileName: item.fileName || '工艺图片.png',
      fileType: item.fileType || 'png',
      fileUrl: imageBlobUrls.value[item.id] || '',
    }))
  );

  const attachmentUploadList = computed<UploadPreviewFile[]>(() =>
    attachmentMetas.value.map((item) => ({
      id: item.id,
      uid: item.id,
      fileName: item.fileName || '工艺附件',
      fileType: item.fileType || '',
      fileUrl: '',
    }))
  );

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

  function revokeAllImageBlobs() {
    Object.values(imageBlobUrls.value).forEach((url) => URL.revokeObjectURL(url));
    imageBlobUrls.value = {};
  }

  function revokeUnusedImageBlobs(keepIds: Set<Id>) {
    const next: Record<string, string> = {};
    for (const [fileId, url] of Object.entries(imageBlobUrls.value)) {
      if (keepIds.has(fileId as Id)) {
        next[fileId] = url;
      } else {
        URL.revokeObjectURL(url);
      }
    }
    imageBlobUrls.value = next;
  }

  async function syncImageBlobUrls(metas: ProductTechFileMetaVO[], session: ReturnType<typeof captureSession>) {
    const seq = ++imageBlobSeq;
    const keepIds = new Set(metas.map((item) => item.id));
    revokeUnusedImageBlobs(keepIds);
    const missing = metas.filter((item) => !imageBlobUrls.value[item.id]);
    if (!missing.length) return;
    await Promise.all(
      missing.map(async (item) => {
        try {
          const blob = await productCraftApi.fetchFileContent(item.id);
          if (!mounted || seq !== imageBlobSeq || !isCurrentSession(session)) return;
          if (!imageMetas.value.some((cur) => cur.id === item.id)) return;
          if (imageBlobUrls.value[item.id]) return;
          imageBlobUrls.value = { ...imageBlobUrls.value, [item.id]: URL.createObjectURL(blob) };
        } catch {
          // 保留元数据供点击预览时提示具体错误
        }
      })
    );
  }

  async function readCraftFile(file: UploadPreviewFile): Promise<Blob> {
    if (!file.id) throw new Error('缺少受保护文件标识');
    return productCraftApi.fetchFileContent(file.id);
  }

  function handleUploadPending(isPending: boolean) {
    uploadingCount.value = isPending ? uploadingCount.value + 1 : Math.max(0, uploadingCount.value - 1);
  }

  function normalizeUploadMetas(files: UploadPreviewFile[]): ProductTechFileMetaVO[] {
    const seen = new Set<Id>();
    const result: ProductTechFileMetaVO[] = [];
    for (const file of files) {
      if (!file.id) continue;
      const id = String(file.id) as Id;
      if (seen.has(id)) continue;
      seen.add(id);
      result.push({
        id,
        fileName: file.fileName || file.name || '',
        fileType: file.fileType || file.type || '',
      });
    }
    return result;
  }

  function handleImagesChange(files: UploadPreviewFile[]) {
    imagesTouched.value = true;
    const metas = normalizeUploadMetas(files);
    imageMetas.value = metas;
    draft.value.imageFileIds = metas.map((item) => item.id);
    void syncImageBlobUrls(metas, captureSession());
  }

  function handleAttachmentsChange(files: UploadPreviewFile[]) {
    attachmentsTouched.value = true;
    const metas = normalizeUploadMetas(files);
    attachmentMetas.value = metas;
    draft.value.attachmentFileIds = metas.map((item) => item.id);
  }

  async function handlePreviewAttachment(file: ProductTechFileMetaVO) {
    await previewModalRef.value?.showPreview({
      id: file.id,
      fileName: file.fileName || '工艺附件',
      fileType: file.fileType || '',
    });
  }

  async function handleDownloadAttachment(file: ProductTechFileMetaVO) {
    try {
      await productCraftApi.downloadFile(file.id);
    } catch (error) {
      if (!isStaleSessionError(error)) errorReporter.captureError(error);
    }
  }

  function dedupeIds(values?: unknown): Id[] {
    if (!Array.isArray(values)) return [];
    const seen = new Set<Id>();
    const out: Id[] = [];
    for (const raw of values) {
      if (raw === null || raw === undefined || raw === '') continue;
      const id = String(raw) as Id;
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function sameIds(a?: Id[] | null, b?: Id[] | null): boolean {
    const left = dedupeIds(a);
    const right = dedupeIds(b);
    return left.length === right.length && left.every((id, index) => id === right[index]);
  }

  function normalizeScalar(field: CraftEditableField, raw: unknown): string | null {
    if (raw === null || raw === undefined) return null;
    if (field === 'categoryId') return String(raw) || null;
    if (field === 'description') {
      const text = String(raw);
      return text.trim() === '' ? null : text;
    }
    const text = String(raw).trim();
    return text === '' ? null : text;
  }

  function isFieldChanged(field: CraftEditableField): boolean {
    if (!original.value) return true;
    if (field === 'imageFileIds') {
      if (!imagesTouched.value) return false;
      return !sameIds(draft.value.imageFileIds, original.value.imageFileIds);
    }
    if (field === 'attachmentFileIds') {
      if (!attachmentsTouched.value) return false;
      return !sameIds(draft.value.attachmentFileIds, original.value.attachmentFileIds);
    }
    return normalizeScalar(field, draft.value[field]) !== normalizeScalar(field, original.value[field]);
  }

  function resolveInitialMetas(files?: ProductTechFileMetaVO[] | null, ids?: Id[] | null): ProductTechFileMetaVO[] {
    if (Array.isArray(files) && files.length) {
      return files.map((item) => ({
        id: item.id,
        fileName: item.fileName || '',
        fileType: item.fileType || '',
        fileSize: item.fileSize ?? null,
      }));
    }
    return dedupeIds(ids).map((id) => ({ id, fileName: '', fileType: '' }));
  }

  function hydrateFromDetail(detail: ProductCraftVO, session: ReturnType<typeof captureSession>) {
    original.value = detail;
    imagesTouched.value = false;
    attachmentsTouched.value = false;
    const imgMetas = canView('imageFileIds') ? resolveInitialMetas(detail.imageFiles, detail.imageFileIds) : [];
    const attMetas = canView('attachmentFileIds') ? resolveInitialMetas(detail.attachmentFiles, detail.attachmentFileIds) : [];
    imageMetas.value = imgMetas;
    attachmentMetas.value = attMetas;
    draft.value = {
      categoryId: detail.categoryId ?? null,
      code: detail.code ?? null,
      name: detail.name ?? null,
      description: detail.description ?? null,
      imageFileIds: imgMetas.map((item) => item.id),
      attachmentFileIds: attMetas.map((item) => item.id),
      remark: detail.remark ?? null,
    };
    if (canView('imageFileIds') && imgMetas.length) {
      void syncImageBlobUrls(imgMetas, session);
    } else {
      revokeAllImageBlobs();
    }
  }

  function buildCreatePayload(): ProductCraftAddDTO {
    const payload: Record<string, unknown> = {};
    for (const field of SCALAR_FIELDS) {
      if (!isWritableField(field)) continue;
      const val = normalizeScalar(field, draft.value[field]);
      if (val !== null) payload[field] = val;
    }
    for (const field of ARRAY_FIELDS) {
      if (!isWritableField(field)) continue;
      const ids = dedupeIds(draft.value[field]);
      if (ids.length) payload[field] = ids;
    }
    return payload as ProductCraftAddDTO;
  }

  function buildUpdatePayload(): { payload: ProductCraftUpdateDTO; hasChange: boolean } {
    const base = original.value!;
    const payload: Record<string, unknown> = { id: base.id, version: base.version };
    let hasChange = false;
    for (const field of SCALAR_FIELDS) {
      if (!isWritableField(field)) continue;
      if (isFieldChanged(field)) {
        payload[field] = normalizeScalar(field, draft.value[field]);
        hasChange = true;
      }
    }
    for (const field of ARRAY_FIELDS) {
      if (!isWritableField(field)) continue;
      if (isFieldChanged(field)) {
        payload[field] = dedupeIds(draft.value[field]);
        hasChange = true;
      }
    }
    return { payload: payload as unknown as ProductCraftUpdateDTO, hasChange };
  }

  const isPanelDirty = computed(() => !refreshFailed.value && (mainDirty.value || (open.value && extra.dirty.value)));
  const mainDirty = computed(() => {
    if (!open.value || loadFailed.value || loadingDetail.value) return false;
    if (!original.value) {
      return Boolean(
        draft.value.code?.trim() ||
          draft.value.name?.trim() ||
          draft.value.description?.trim() ||
          draft.value.remark?.trim() ||
          (draft.value.imageFileIds?.length ?? 0) > 0 ||
          (draft.value.attachmentFileIds?.length ?? 0) > 0
      );
    }
    return EDITABLE_FIELDS.some((field) => isWritableField(field) && isFieldChanged(field));
  });

  async function showCreate(defaultCategoryId?: Id) {
    if (saving.value) return;
    if (!canCreatePerm.value) {
      message.warning('无工艺说明新建权限');
      return;
    }
    const missing: string[] = [];
    if (!canView('categoryId') || !canEdit('categoryId') || !canQueryCategory.value) missing.push('所属分类');
    if (!canView('name') || !canEdit('name')) missing.push('名称');
    if (missing.length) {
      message.warning(`缺少必填字段「${missing.join('、')}」的修改权限，无法新建工艺说明`);
      return;
    }
    const seq = ++openSeq;
    imageBlobSeq += 1;
    revokeAllImageBlobs();
    activeTab.value = TAB_BASIC;
    blocked.value = '';
    refreshFailed.value = false;
    loadFailed.value = false;
    original.value = null;
    imagesTouched.value = false;
    attachmentsTouched.value = false;
    imageMetas.value = [];
    attachmentMetas.value = [];
    draft.value = {
      categoryId: defaultCategoryId ?? null,
      imageFileIds: [],
      attachmentFileIds: [],
    };
    open.value = true;
    await extra.load(undefined, undefined);
    await nextTick();
    if (seq === openSeq) panelRef.value?.resetChanges?.();
  }

  async function showDetail(id: Id) {
    if (saving.value) return;
    const seq = ++openSeq;
    logRequestSeq += 1;
    imageBlobSeq += 1;
    revokeAllImageBlobs();
    const session = captureSession();
    activeTab.value = TAB_BASIC;
    blocked.value = '';
    refreshFailed.value = false;
    loadFailed.value = false;
    open.value = true;
    loadingDetail.value = true;
    try {
      const res = await productCraftApi.queryDetail(id);
      if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
      hydrateFromDetail(res.data, session);
      await extra.load(id, original.value?.version);
      if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
      await nextTick();
      panelRef.value?.resetChanges?.();
    } catch (error) {
      if (!mounted || seq !== openSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      loadFailed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === openSeq) loadingDetail.value = false;
    }
  }

  async function handleSave(): Promise<boolean> {
    if (!open.value || !!blocked.value || saving.value || formReadonly.value || loadingDetail.value || loadFailed.value || uploadingCount.value > 0) return false;
    saving.value = true;
    const session = captureSession();
    const seq = openSeq;
    const current = () => mounted && seq === openSeq && open.value && isCurrentSession(session);
    const canQuery = () => userStore.hasPermission('product:craft:query');
    try {
      if (!extra.validate()) {
        activeTab.value = TAB_BASIC;
        return false;
      }
      const onlyExtra = !!original.value && extra.dirty.value && !mainDirty.value;
      if (!onlyExtra) await formRef.value?.validate();
      if (!current() || formReadonly.value || !canQuery()) return false;
      const restore = panelRef.value?.captureScroll?.();
      const previousVersion = original.value?.version;
      let id = original.value?.id;
      if (!original.value) {
        id = (await productCraftApi.create(extra.attach(buildCreatePayload())))?.data;
      } else {
        const { payload, hasChange } = buildUpdatePayload();
        if (!hasChange && !extra.dirty.value) {
          message.info('当前没有未保存的修改');
          return true;
        }
        if (hasChange) await productCraftApi.update(extra.attach(payload));
        else await extra.saveOnly();
      }
      if (!current()) return false;
      message.success(previousVersion === undefined ? '工艺说明已创建' : '工艺说明已保存');
      emit('reloadList', id);
      return await refreshSaved<ProductCraftVO>({
        id, previousVersion, current, canQuery, extra, restore,
        panel: panelRef.value,
        read: async (key) => (await productCraftApi.queryDetail(key)).data,
        apply: async (detail) => {
          hydrateFromDetail(detail, session);
          await extra.load(detail.id, detail.version, false, undefined, undefined, true);
        },
        unavailable: (reason) => {
          refreshFailed.value = true;
          blocked.value = reason;
          original.value = null;
          draft.value = {};
          imageBlobSeq++;
          revokeAllImageBlobs();
          imageMetas.value = [];
          attachmentMetas.value = [];
        },
      });
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return false;
      if (error && typeof error === 'object' && 'errorFields' in error) {
        activeTab.value = TAB_BASIC;
        return false;
      }
      errorReporter.captureError(error);
      const { code, msg } = readSaveFailure(error);
      if (!code || code === 30004) {
        blocked.value = '请求结果未知，请刷新核对后再操作';
      } else if (code === 30038 || code === 30002 || code === 30005) {
        blocked.value = msg || '工艺说明数据或权限已发生变化，请关闭窗口后刷新核对';
      }
      return false;
    } finally {
      if (mounted) saving.value = false;
    }
  }

  async function handleQueryLogs(
    param: Record<string, unknown>
  ): Promise<ResponseModel<PageResultModel<Record<string, unknown>>> | undefined> {
    const targetId = savedId.value;
    if (!targetId || !canQueryLogs.value) return undefined;
    const seq = ++logRequestSeq;
    const session = captureSession();
    const res: ResponseModel<PageResultModel<ProductCraftLogVO>> = await productCraftApi.queryLogs(targetId, {
      pageNum: Number(param.pageNum || 1),
      pageSize: Number(param.pageSize || PAGE_SIZE),
      keywords: typeof param.keywords === 'string' && param.keywords ? param.keywords : undefined,
    });
    if (!mounted || seq !== logRequestSeq || savedId.value !== targetId || !isCurrentSession(session)) return undefined;
    return res as unknown as ResponseModel<PageResultModel<Record<string, unknown>>>;
  }

  async function requestClose(): Promise<boolean> {
    if (!open.value) return true;
    if (saving.value || loadingDetail.value || uploadingCount.value > 0) return false;
    if (panelRef.value) return panelRef.value.requestClose();
    close();
    return true;
  }

  function close() {
    extra.discardLoad();
    openSeq += 1;
    logRequestSeq += 1;
    imageBlobSeq += 1;
    revokeAllImageBlobs();
    open.value = false;
    activeTab.value = TAB_BASIC;
    blocked.value = '';
    refreshFailed.value = false;
    loadFailed.value = false;
    original.value = null;
    draft.value = {};
    imageMetas.value = [];
    attachmentMetas.value = [];
    imagesTouched.value = false;
    attachmentsTouched.value = false;
  }

  onBeforeUnmount(() => {
    mounted = false;
    openSeq += 1;
    logRequestSeq += 1;
    imageBlobSeq += 1;
    revokeAllImageBlobs();
  });

  defineExpose({
    open,
    saving,
    draft,
    original,
    activeTab,
    imageBlobUrls,
    showCreate,
    showDetail,
    handleSave,
    handleImagesChange,
    handleAttachmentsChange,
    handleQueryLogs,
    requestClose,
    close,
  });

  const referenceOpen = ref(false);
  const candidateFields = useReferenceOptions({
    source: 'productCraftCategory', label: '工艺说明分类', rows: () => categoryTreeOptions.value,
    enabled: () => referenceOpen.value && open.value && !refreshFailed.value && canQueryCategory.value && canView('categoryId'),
  });
</script>

<style scoped lang="less">
  .craft-form-body {
    display: flex;
    flex-direction: column;
    gap: var(--record-section-gap, 16px);
  }
  .craft-log-body {
    min-width: 0;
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
  .attachment-download-list {
    margin-top: 8px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .attachment-download-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 4px 8px;
    border-radius: 4px;
    background: var(--di-canvas, #fafafa);
    font-size: 13px;
  }
  .attachment-download-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    margin-right: 8px;
  }
  .craft-form-footer {
    width: 100%;
    display: flex;
    justify-content: flex-start;
  }
</style>
