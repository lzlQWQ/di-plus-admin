<!--
  * 尺寸部位汇总详情复用整分类保存接口，矩阵行进入变更记录时保持只读。
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <RecordPanel
    ref="panelRef"
    :open="open"
    :title="panelTitle"
    :navigation="navigation"
    :busy="saving"
    :draft="draft"
    :tracking-ready="open && !logsOnly && extra.ready.value"
    :dirty="dirty"
    :save-changes="canSave ? handleSave : undefined"
    @close="close"
  >
    <template #sections>
      <ArchiveTabBar v-model="activeTab" :tabs="visibleTabs" />
    </template>

    <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
    <div v-if="activeTab === TAB_BASIC && record" class="size-part-detail-body">
      <ArchiveSummary :fields="detailFields" />
      <ReferenceValues v-if="record.categoryId && canView('categoryId')" source="productSizePartCategory"
        label="尺寸部位分类" :id="record.categoryId" :enabled="open && userStore.hasPermission('product:sizePart:query')" />
      <a-alert
        v-if="mayUpdate && categoryVersion == null && visibleFields.some((field) => userStore.canEditField(RESOURCE, field.key))"
        type="warning"
        show-icon
        message="当前无法核对所属分类版本，基础资料只读。请核对所属分类查看权并刷新分类树后重试。"
      />
      <a-form v-if="!logsOnly" :model="draft" layout="vertical" :inert="saving || undefined">
        <a-row :gutter="16">
          <a-col v-for="field in visibleFields" :key="field.key" :xs="24" :sm="12" :lg="8">
            <a-form-item :label="field.label" :name="field.key" :required="editable(field.key) && ['code', 'name'].includes(field.key)">
              <a-input-number
                v-if="field.decimal"
                v-model:value="draft[field.key]"
                :disabled="!editable(field.key) || saving"
                :precision="4"
                :string-mode="true"
                :formatter="decimalInput"
                style="width: 100%"
              />
              <a-input
                v-else
                v-model:value="draft[field.key]"
                :disabled="!editable(field.key) || saving"
                :maxlength="field.limit"
                :placeholder="'请输入' + field.label"
              />
            </a-form-item>
          </a-col>
          <a-col v-if="canView('sortOrder')" :xs="24" :sm="12" :lg="8">
            <a-form-item label="排序号" name="sortOrder">
              <a-input-number
                v-model:value="draft.sortOrder"
                :disabled="!editable('sortOrder') || saving"
                :min="0"
                :max="2147483647"
                :precision="0"
                style="width: 100%"
              />
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>

      <div v-if="canView('measureImageFileId') && record.measureImageFileId" class="measure-image-card">
        <div class="measure-image-card__title">测量图</div>
        <div class="measure-image-card__box">
          <img
            v-if="measureBlobUrl"
            :src="measureBlobUrl"
            alt="测量图"
            class="measure-image-card__img"
            @click="handlePreviewMeasure"
          />
          <span v-else class="measure-image-card__loading">加载中...</span>
        </div>
      </div>

      <InlineFields :unsaved="dirty" v-if="!logsOnly" :disabled="saving || !canSave" />
      <ArchiveSummary v-if="auditFields.length" :fields="auditFields" />
    </div>

    <div v-else-if="activeTab === TAB_LOGS && record?.id && canQueryLogs" class="size-part-log-body">
      <DataChangeLog
        :key="record.id"
        :target-data-id="record.id"
        :business-type="DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.PRODUCT_SIZE_PART.value"
        :query-page="handleQueryLogs"
      />
    </div>

    <template #footer="{ close: closePanel }">
      <div class="size-part-detail-footer">
        <a-space>
          <a-button :disabled="saving" @click="closePanel">{{ canSave ? '取消' : '关闭' }}</a-button>
          <a-button v-if="canSave" type="primary" :disabled="!dirty || !extra.ready.value" :loading="saving" data-design-button="保存" @click="handleSave">
            {{ mainWritable ? '保存' : '保存动态字段' }}
          </a-button>
        </a-space>
      </div>
    </template>
  </RecordPanel>

  <FilePreviewModal ref="previewModalRef" :content-reader="readSizePartFile" />
</template>

<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { refreshSaved } from '../refresh-saved';
  import type { Id } from '/@/types/id';
  import { message } from 'ant-design-vue';
  import type { PageResultModel } from '/@/api/base-model/page-result-model';
  import type { ResponseModel } from '/@/api/base-model/response-model';
  import { productSizePartApi } from '/@/api/business/product/size-part/size-part-api';
  import type { ProductSizePartBatchRowDTO, ProductSizePartLogVO, ProductSizePartVO } from '/@/api/business/product/size-part/size-part-model';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import DataChangeLog from '/@/components/support/data-change-log/index.vue';
  import FilePreviewModal from '/@/components/support/file-preview-modal/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { PRODUCT_SIZE_PART_STATUS_ENUM } from '/@/constants/business/product/archive-const';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import { decimalInput, displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';

  defineOptions({ name: 'ProductSizePartForm' });

  const props = defineProps<{ navigation?: RecordNavigation; reloadSaved?: (id: Id) => Promise<ProductSizePartVO | undefined> }>();
  const emit = defineEmits<{ saved: [] }>();

  const RESOURCE = 'productSizePart';
  const CATEGORY_RESOURCE = 'productSizePartCategory';
  const TAB_BASIC = '基本信息';
  const TAB_LOGS = '变更记录';
  const userStore = useUserStore();

  const panelRef = ref<InstanceType<typeof RecordPanel>>();
  const previewModalRef = ref<InstanceType<typeof FilePreviewModal>>();
  const open = ref(false);
  const activeTab = ref(TAB_BASIC);
  const record = ref<ProductSizePartVO | null>(null);
  const measureBlobUrl = ref('');
  const extra = useInlineFields(RESOURCE);
  const logsOnly = ref(false);
  const saving = ref(false);
  const blocked = ref('');
  const categoryVersion = ref<number>();
  const fields = [
    { key: 'code', label: '编码', limit: 50 },
    { key: 'name', label: '名称', limit: 100 },
    { key: 'unit', label: '单位', limit: 50 },
    { key: 'measureMethod', label: '测量方法', limit: 200 },
    { key: 'positiveError', label: '正误差', decimal: true },
    { key: 'negativeError', label: '负误差', decimal: true },
    { key: 'errorText', label: '误差文本', limit: 100 },
    { key: 'permissibleTolerance', label: '允许公差', limit: 100 },
    { key: 'locationRemark', label: '位置备注', limit: 500 },
    { key: 'preSkipRule', label: '前跳规则', decimal: true },
    { key: 'nextSkipRule', label: '后跳规则', decimal: true },
  ] as const;
  type Key = (typeof fields)[number]['key'];
  type Field = { key: Key; label: string; limit?: number; decimal?: boolean };
  const visibleFields = computed<Field[]>(() => fields.filter(({ key }) => canView(key)));
  const draft = ref<Partial<Record<Key, string>> & { sortOrder?: number }>({});
  const mayUpdate = computed(() => open.value && !logsOnly.value && !blocked.value && userStore.hasPermission('product:sizePart:update'));
  const editable = (key: Key | 'sortOrder') =>
    mayUpdate.value && categoryVersion.value != null && !!record.value?.categoryId && canView('categoryId') &&
    userStore.hasPermission('product:sizePartCategory:query') && canView(key) && userStore.canEditField(RESOURCE, key);
  const mainWritable = computed(() => editable('sortOrder') || visibleFields.value.some(({ key }) => editable(key)));
  const canSave = computed(() => mayUpdate.value && (mainWritable.value || extra.writable.value));
  function normalized(field: Field, value?: string | null) {
    const text = value?.trim();
    return text ? (field.decimal ? displayDecimal(text) : text) : null;
  }
  const changes = computed(() => {
    const patch: ProductSizePartBatchRowDTO = {};
    if (editable('sortOrder') && (draft.value.sortOrder ?? null) !== (record.value?.sortOrder ?? null)) {
      patch.sortOrder = draft.value.sortOrder ?? null;
    }
    for (const field of visibleFields.value) {
      const key = field.key;
      if (!editable(key)) continue;
      const value = normalized(field, draft.value[key]);
      if (value !== normalized(field, record.value?.[key])) patch[key] = value;
    }
    return patch;
  });
  const dirty = computed(() => open.value && !!record.value && !logsOnly.value && (extra.dirty.value || Object.keys(changes.value).length > 0));

  let mounted = true;
  let openSeq = 0;
  let logSeq = 0;
  let imageSeq = 0;

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canQueryLogs = computed(() => userStore.hasPermission('product:sizePart:logQuery'));

  const visibleTabs = computed(() => {
    const tabs = [TAB_BASIC];
    if (record.value?.id && canQueryLogs.value) tabs.push(TAB_LOGS);
    return tabs;
  });

  watch(visibleTabs, (tabs) => {
    if (!tabs.includes(activeTab.value)) activeTab.value = TAB_BASIC;
  });

  const panelTitle = computed(() => {
    if (!record.value) return '尺寸部位详情';
    const label = [canView('code') ? record.value.code : '', canView('name') ? record.value.name : ''].filter(Boolean).join(' · ');
    return label ? `尺寸部位详情 - ${label}` : '尺寸部位详情';
  });

  const detailFields = computed(() => {
    const rec = record.value;
    if (!rec) return [];
    const items: Array<{ key: string; title: string; text: string }> = [];
    if (canView('categoryId') && userStore.canViewField(CATEGORY_RESOURCE, 'name')) {
      items.push({ key: 'categoryName', title: '所属分类', text: rec.categoryName || '—' });
    }
    if (logsOnly.value) {
      for (const field of visibleFields.value) {
        items.push({ key: field.key, title: field.label, text: normalized(field, rec[field.key]) ?? '—' });
      }
      if (canView('sortOrder')) items.push({ key: 'sortOrder', title: '排序号', text: rec.sortOrder != null ? String(rec.sortOrder) : '—' });
    }
    if (canView('status')) {
      const desc =
        rec.status === PRODUCT_SIZE_PART_STATUS_ENUM.ENABLED.value
          ? PRODUCT_SIZE_PART_STATUS_ENUM.ENABLED.desc
          : rec.status === PRODUCT_SIZE_PART_STATUS_ENUM.DISABLED.value
            ? PRODUCT_SIZE_PART_STATUS_ENUM.DISABLED.desc
            : '—';
      items.push({ key: 'status', title: '启用状态', text: desc });
    }
    return items;
  });

  const auditFields = computed(() => {
    const rec = record.value;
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

  function revokeMeasureBlob() {
    imageSeq += 1;
    if (measureBlobUrl.value) URL.revokeObjectURL(measureBlobUrl.value);
    measureBlobUrl.value = '';
  }

  async function loadMeasureBlob(fileId?: string | null) {
    revokeMeasureBlob();
    if (!canView('measureImageFileId') || !fileId) return;
    const seq = ++imageSeq;
    const session = captureSession();
    try {
      const blob = await productSizePartApi.fetchFileContent(fileId);
      if (!mounted || seq !== imageSeq || !isCurrentSession(session)) return;
      measureBlobUrl.value = URL.createObjectURL(blob);
    } catch {
      // 忽略预览预加载失败
    }
  }

  async function readSizePartFile(file: UploadPreviewFile): Promise<Blob> {
    if (!file.id) throw new Error('缺少受保护文件标识');
    return productSizePartApi.fetchFileContent(file.id);
  }

  async function handlePreviewMeasure() {
    const fileId = record.value?.measureImageFileId;
    if (!fileId) return;
    await previewModalRef.value?.showPreview({
      id: fileId,
      fileName: record.value?.measureImageFile?.fileName || '测量图.png',
      fileType: record.value?.measureImageFile?.fileType || 'png',
    });
  }

  function showDetail(row: ProductSizePartVO, initialTab: 'basic' | 'logs' = 'basic', version?: number) {
    if (saving.value) return;
    openSeq++;
    logSeq += 1;
    logsOnly.value = initialTab === 'logs';
    blocked.value = '';
    activeTab.value = initialTab === 'logs' && canQueryLogs.value ? TAB_LOGS : TAB_BASIC;
    open.value = true;
    return fill(row, version);
  }

  async function fill(row: ProductSizePartVO, version?: number) {
    record.value = row;
    categoryVersion.value = version;
    draft.value = {};
    if (canView('sortOrder')) draft.value.sortOrder = row.sortOrder ?? undefined;
    for (const field of visibleFields.value) draft.value[field.key] = normalized(field, row[field.key]) ?? undefined;
    void loadMeasureBlob(row.measureImageFileId);
    if (!logsOnly.value) await extra.load(row.id, row.version, false, undefined, undefined, saving.value);
  }

  async function handleQueryLogs(
    param: Record<string, unknown>
  ): Promise<ResponseModel<PageResultModel<Record<string, unknown>>> | undefined> {
    const targetId = record.value?.id;
    if (!targetId || !canQueryLogs.value) return undefined;
    const seq = ++logSeq;
    const session = captureSession();
    const res: ResponseModel<PageResultModel<ProductSizePartLogVO>> = await productSizePartApi.queryLogs(targetId, {
      pageNum: Number(param.pageNum || 1),
      pageSize: Number(param.pageSize || PAGE_SIZE),
      keywords: typeof param.keywords === 'string' && param.keywords ? param.keywords : undefined,
    });
    if (!mounted || seq !== logSeq || record.value?.id !== targetId || !isCurrentSession(session)) return undefined;
    return res as unknown as ResponseModel<PageResultModel<Record<string, unknown>>>;
  }

  async function requestClose(): Promise<boolean> {
    if (!open.value) return true;
    return panelRef.value?.requestClose() ?? false;
  }

  async function handleSave(): Promise<boolean> {
    if (!canSave.value || saving.value || !dirty.value) return false;
    if (changes.value.code === null || changes.value.name === null) {
      activeTab.value = TAB_BASIC;
      message.warning('尺寸部位编码和名称不能为空');
      return false;
    }
    if (changes.value.sortOrder === null) {
      activeTab.value = TAB_BASIC;
      message.warning('请填写尺寸部位排序号');
      return false;
    }
    if (!extra.validate()) {
      activeTab.value = TAB_BASIC;
      return false;
    }
    const current = record.value;
    const canQuery = () => userStore.hasPermission('product:sizePart:query');
    if (!current || !canQuery()) return false;
    const session = captureSession();
    const seq = openSeq;
    const active = () => mounted && open.value && seq === openSeq && isCurrentSession(session);
    const restore = panelRef.value?.captureScroll?.();
    saving.value = true;
    try {
      if (Object.keys(changes.value).length) {
        if (!current.categoryId || categoryVersion.value == null) return false;
        await productSizePartApi.saveBatch({
          categoryId: current.categoryId,
          categoryVersion: categoryVersion.value,
          rows: [extra.attach({ id: current.id, version: current.version, ...changes.value })],
          deleteItems: [],
        });
      } else {
        await extra.saveOnly();
      }
      if (!active()) return false;
      message.success('尺寸部位已保存');
      emit('saved');
      const summary = canQuery() ? props.reloadSaved?.(current.id) : undefined;
      let version: number | undefined;
      return await refreshSaved<ProductSizePartVO>({
        id: current.id, previousVersion: current.version, current: active, canQuery, restore, extra, panel: panelRef.value,
        read: async (id) => {
          // 汇总行没有独立详情接口。分类不可见时只在本次授权列表按主键核对，不用旧行猜版本。
          if (!current.categoryId || !canView('categoryId') || !userStore.hasPermission('product:sizePartCategory:query')) return summary;
          const { data } = await productSizePartApi.queryMatrix({ categoryId: current.categoryId });
          if (data.category?.id !== current.categoryId || !Number.isSafeInteger(data.category.version) ||
            !canView('categoryId') || !userStore.hasPermission('product:sizePartCategory:query')) return;
          version = data.category.version;
          return data.rows.find((row) => row.id === id);
        },
        apply: (row) => fill(row, version),
        unavailable: (reason) => {
          blocked.value = reason;
          categoryVersion.value = undefined;
          record.value = null;
          draft.value = {};
          revokeMeasureBlob();
        },
      });
    } catch (error) {
      if (!active() || isStaleSessionError(error)) return false;
      errorReporter.captureError(error);
      const { code, msg } = readSaveFailure(error);
      if (!code || code === 30004) blocked.value = '请求结果未知，请刷新核对后再操作';
      else if ([30038, 30002, 30005].includes(code)) blocked.value = msg || '数据版本或权限已发生变化，请刷新核对后再保存';
      return false;
    } finally {
      if (mounted) saving.value = false;
    }
  }

  function close() {
    openSeq++;
    extra.discardLoad();
    logSeq += 1;
    extra.reset();
    revokeMeasureBlob();
    open.value = false;
    activeTab.value = TAB_BASIC;
    record.value = null;
    draft.value = {};
    categoryVersion.value = undefined;
  }

  onBeforeUnmount(() => {
    mounted = false;
    revokeMeasureBlob();
  });

  defineExpose({ open, activeTab, record, showDetail, handleQueryLogs, requestClose, close });
</script>

<style scoped lang="less">
  .size-part-detail-body {
    display: flex;
    flex-direction: column;
    gap: var(--record-section-gap, 16px);
  }
  .size-part-log-body {
    min-width: 0;
  }
  .measure-image-card {
    background: var(--di-surface, #fff);
    border: 1px solid var(--di-line, #f0f0f0);
    border-radius: 8px;
    padding: 12px 16px;
  }
  .measure-image-card__title {
    font-size: 13px;
    font-weight: 600;
    margin-bottom: 8px;
    color: var(--di-text);
  }
  .measure-image-card__box {
    display: flex;
    justify-content: center;
    padding: 8px;
    background: var(--di-canvas, #fafafa);
    border-radius: 6px;
  }
  .measure-image-card__img {
    max-width: 100%;
    max-height: 220px;
    object-fit: contain;
    cursor: pointer;
  }
  .measure-image-card__loading {
    font-size: 12px;
    color: var(--di-secondary);
  }
  .size-part-detail-footer {
    width: 100%;
    display: flex;
    justify-content: flex-start;
  }
</style>
