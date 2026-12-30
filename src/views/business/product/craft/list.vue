<!--
  * 工艺说明列表主页面（左分类树 + 右侧列表，支持受控文件流缩略图预览、删除与跨页导出）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <div v-if="canQuery" class="product-craft-page">
    <div class="product-craft-layout">
      <a-card v-if="canQueryCategory" size="small" :bordered="false" class="product-craft-sider" title="工艺说明分类">
        <ProductCraftCategoryTree
          ref="categoryTreeRef"
          :selected-id="query.categoryId"
          :disabled="locked"
          @select="handleSelectCategory"
          @tree-change="handleCategoryTreeChange"
        />
      </a-card>

      <div class="product-craft-main">
        <a-form class="query-form" :model="query" :disabled="busy" @finish="handleSearch">
          <a-row class="query-form-row">
            <a-form-item v-if="canView('code')" label="编码" class="query-form-item">
              <a-input v-model:value.trim="query.code" allow-clear style="width: 160px" placeholder="工艺说明编码" />
            </a-form-item>

            <a-form-item v-if="canView('name')" label="名称" class="query-form-item">
              <a-input v-model:value.trim="query.name" allow-clear style="width: 180px" placeholder="工艺说明名称" />
            </a-form-item>

            <a-form-item class="query-form-item">
              <a-space>
                <a-button type="primary" html-type="submit">
                  <template #icon><SearchOutlined /></template>
                  查询
                </a-button>
                <a-button @click="handleReset">
                  <template #icon><ReloadOutlined /></template>
                  重置
                </a-button>
              </a-space>
            </a-form-item>
          <a-form-item class="query-form-item"><QuickFilter module="productCraft" :value="extensionFilter" @apply="value => { extensionFilter = value; handleSearch(); }" /></a-form-item>
        </a-row>
        </a-form>

        <a-card size="small" :bordered="false">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-button v-if="canCreate" type="primary" :disabled="locked" @click="handleCreate">
                <template #icon><PlusOutlined /></template>
                新建
              </a-button>
              <a-button :disabled="locked || !list.single" @click="handleOpenDetail">
                <template #icon><EyeOutlined /></template>
                详情
              </a-button>
              <a-button v-if="canDelete" danger :disabled="locked || !actionTargets.length" @click="handleDelete">
                <template #icon><DeleteOutlined /></template>
                删除
              </a-button>
              <a-button v-if="canExport" :loading="exporting" :disabled="locked" @click="handleExportExcel">
                <template #icon><ExportOutlined /></template>
                导出
              </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="productCraft" :columns="columns" :rows="rows" />
        </div>

            <div class="table-setting-block">
              <TableOperator
                v-if="userStore.permissionsReady"
                :key="columnSignature"
                :model-value="columns"
                :table-id="tableId"
                :refresh="queryPage"
                @update:model-value="handleColumnsChange"
                @columns-state="referenceSettingsChanged"
              />
            </div>
          </div>

          <a-alert v-if="failed" type="error" show-icon message="工艺说明列表加载失败，请刷新重试" style="margin-bottom: 12px" />
          <RecordTable
            v-else
            :columns="personalListColumns"
            :data-source="rows"
            :pagination="false"
            :loading="loading"
            size="small"
            bordered
            row-key="id"
            v-bind="list.table"
            :query="query"
            :scroll="{ x: 'max-content' }"
            @query-change="handleSearch"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.dataIndex === 'imageFileIds'">
                <div class="craft-thumb-cell" @click.stop @dblclick.stop>
                  <button
                    v-if="getCoverFileId(record)"
                    type="button"
                    class="craft-thumb-btn"
                    title="点击放大预览"
                    @click.stop="handlePreviewCover(record)"
                  >
                    <img
                      v-if="getCoverThumbUrl(record)"
                      :src="getCoverThumbUrl(record)"
                      alt="工艺图片"
                      class="craft-thumb-img"
                    />
                    <span v-else class="craft-thumb-placeholder">图</span>
                  </button>
                  <span v-else class="craft-thumb-empty">—</span>
                  <span v-if="getImageCount(record) > 1" class="craft-thumb-count">+{{ getImageCount(record) - 1 }}</span>
                </div>
              </template>
              <template v-else-if="column.dataIndex === 'attachmentFileIds'">
                <span>{{ formatAttachmentCount(record) }}</span>
              </template>
            </template>
          </RecordTable>

          <div v-if="!failed" class="query-table-page">
            <span class="record-count">已选 {{ list.selected.length }} 条</span>
            <a-pagination
              :current="query.pageNum"
              :page-size="query.pageSize"
              show-size-changer
              show-quick-jumper
              show-less-items
              :page-size-options="PAGE_SIZE_OPTIONS"
              :show-total="showTableTotal"
              :total="total"
              @change="handlePageChange"
            />
          </div>
        </a-card>
      </div>
    </div>

    <ProductCraftForm
      ref="formRef"
      :navigation="list.navigation"
      :category-tree="categoryTree"
      @reload-list="reloadSaved"
    />

    <FilePreviewModal ref="previewModalRef" :content-reader="readCraftFile" />
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import {ref as filterRef} from 'vue';
  const extensionFilter = filterRef<string>();
  const dynamicParams = () => extensionFilter.value ? {extensionFilter:extensionFilter.value} : {};
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { useRecordAction } from '/@/components/business/record-action';
  import { DeleteOutlined, ExportOutlined, EyeOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { productCraftApi } from '/@/api/business/product/craft/craft-api';
  import type {
    ProductCraftCategoryVO,
    ProductCraftQueryDTO,
    ProductCraftVO,
  } from '/@/api/business/product/craft/craft-model';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import FilePreviewModal from '/@/components/support/file-preview-modal/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import ProductCraftCategoryTree from './components/category-tree.vue';
  import ProductCraftForm from './form.vue';

  defineOptions({ name: 'ProductCraftList' });

  interface CraftColumnDef {
    title: string;
    dataIndex: string;
    fieldCode: string;
    extraCheck?: () => boolean;
    width?: number;
    ellipsis?: boolean;
  }

  const RESOURCE = 'productCraft';
  const CATEGORY_RESOURCE = 'productCraftCategory';
  const tableId = TABLE_ID_CONST.BUSINESS.PRODUCT_CRAFT;
  const userStore = useUserStore();

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);

  const canQueryCategory = computed(() => userStore.hasPermission('product:craftCategory:query'));
  const canQuery = computed(() => userStore.hasPermission('product:craft:query'));
  const canCreate = computed(() => userStore.hasPermission('product:craft:create'));
  const canDelete = computed(() => userStore.hasPermission('product:craft:delete'));
  const canExport = computed(() => userStore.hasPermission('product:craft:export'));

  const ALL_COLUMNS: CraftColumnDef[] = [
    { title: '编码', dataIndex: 'code', fieldCode: 'code', width: 150 },
    { title: '工艺图片', dataIndex: 'imageFileIds', fieldCode: 'imageFileIds', width: 88 },
    { title: '名称', dataIndex: 'name', fieldCode: 'name', width: 160, ellipsis: true },
    {
      title: '所属分类',
      dataIndex: 'categoryName',
      fieldCode: 'categoryId',
      extraCheck: () => userStore.canViewField(CATEGORY_RESOURCE, 'name'),
      width: 150,
      ellipsis: true,
    },
    { title: '工艺描述', dataIndex: 'description', fieldCode: 'description', width: 240, ellipsis: true },
    { title: '附件', dataIndex: 'attachmentFileIds', fieldCode: 'attachmentFileIds', width: 90 },
    { title: '备注', dataIndex: 'remark', fieldCode: 'remark', width: 180, ellipsis: true },
    { title: '创建人', dataIndex: 'createByName', fieldCode: 'createBy', width: 110 },
    { title: '创建时间', dataIndex: 'createTime', fieldCode: 'createTime', width: 165 },
    { title: '更新人', dataIndex: 'updateByName', fieldCode: 'updateBy', width: 110 },
    { title: '更新时间', dataIndex: 'updateTime', fieldCode: 'updateTime', width: 165 },
  ];

  const query = reactive<ProductCraftQueryDTO>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    categoryId: undefined,
    code: undefined,
    name: undefined,
    headerFilters: undefined,
    headerSort: undefined,
  });

  const categoryTree = shallowRef<ProductCraftCategoryVO[]>([]);
  const rows = shallowRef<ProductCraftVO[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const failed = ref(false);
  const operating = ref(false);
  const exporting = ref(false);
  const thumbUrls = ref<Record<string, string>>({});

  const categoryTreeRef = ref<InstanceType<typeof ProductCraftCategoryTree>>();
  const formRef = ref<InstanceType<typeof ProductCraftForm>>();
  const previewModalRef = ref<InstanceType<typeof FilePreviewModal>>();

  const busy = computed(() => loading.value || operating.value);
  const locked = computed(() => busy.value || exporting.value);

  const allowedColumns = computed<CraftColumnDef[]>(() => {
    if (!userStore.permissionsReady) return [];
    return ALL_COLUMNS.filter((col) => canView(col.fieldCode) && (!col.extraCheck || col.extraCheck()));
  });

  const columnSignature = computed(() => allowedColumns.value.map((col) => col.dataIndex).join(','));
  const columns = ref<CraftColumnDef[]>([]);

  const list = useRecordList<ProductCraftVO>(() => rows.value, {
    key: (row) => row.id,
    disabled: () => locked.value,
    isOpen: () => Boolean(formRef.value?.open),
    beforeLeave: async () => (formRef.value ? formRef.value.requestClose() : true),
    open: async (row) => {
      if (!canQuery.value) return;
      await formRef.value?.showDetail(row.id);
    },
  });

  watch(
    columnSignature,
    () => {
      columns.value = allowedColumns.value.map((col) => ({ ...col }));
      list.clear();
      if (!canView('imageFileIds')) revokeThumbUrls();
    },
    { immediate: true }
  );

  function handleColumnsChange(next: CraftColumnDef[]) {
    const allowedSet = new Set(allowedColumns.value.map((col) => col.dataIndex));
    columns.value = permittedColumns(next, (col) => allowedSet.has(col.dataIndex), {
      fallback: () => allowedColumns.value.map((col) => ({ ...col })),
    });
  }

  const actionTargets = computed(() => list.targets);
  const actions = useRecordAction({
    targets: () => list.targets,
    blocked: () => locked.value || failed.value || !canQuery.value,
    leave: leaveEditor,
  });

  let mounted = true;
  let querySeq = 0;
  let thumbSeq = 0;

  function revokeThumbUrls() {
    Object.values(thumbUrls.value).forEach((url) => URL.revokeObjectURL(url));
    thumbUrls.value = {};
  }

  function getCoverFileId(record: ProductCraftVO): Id | undefined {
    if (!canView('imageFileIds')) return undefined;
    return record.imageFiles?.[0]?.id ?? record.imageFileIds?.[0];
  }

  function getCoverThumbUrl(record: ProductCraftVO): string {
    const fileId = getCoverFileId(record);
    return fileId ? thumbUrls.value[fileId] || '' : '';
  }

  function getImageCount(record: ProductCraftVO): number {
    if (!canView('imageFileIds')) return 0;
    return record.imageFiles?.length ?? record.imageFileIds?.length ?? 0;
  }

  function formatAttachmentCount(record: ProductCraftVO): string {
    const count = record.attachmentFiles?.length ?? record.attachmentFileIds?.length ?? 0;
    return count > 0 ? `${count} 个` : '—';
  }

  async function readCraftFile(file: UploadPreviewFile): Promise<Blob> {
    if (!file.id) throw new Error('缺少受保护文件标识');
    return productCraftApi.fetchFileContent(file.id);
  }

  async function loadPageThumbnails(records: ProductCraftVO[], session: ReturnType<typeof captureSession>) {
    const seq = ++thumbSeq;
    revokeThumbUrls();
    if (!canView('imageFileIds') || !records.length) return;
    const ids = Array.from(new Set(records.map((item) => getCoverFileId(item)).filter((id): id is Id => Boolean(id))));
    if (!ids.length) return;
    const nextUrls: Record<string, string> = {};
    await Promise.all(
      ids.map(async (fileId) => {
        try {
          const blob = await productCraftApi.fetchFileContent(fileId);
          if (!mounted || seq !== thumbSeq || !isCurrentSession(session)) return;
          nextUrls[fileId] = URL.createObjectURL(blob);
        } catch {
          // 单图受权或缺失时静默保留占位，不阻断列表展示
        }
      })
    );
    if (!mounted || seq !== thumbSeq || !isCurrentSession(session)) {
      Object.values(nextUrls).forEach((url) => URL.revokeObjectURL(url));
      return;
    }
    thumbUrls.value = nextUrls;
  }

  async function handlePreviewCover(record: ProductCraftVO) {
    const fileId = getCoverFileId(record);
    if (!fileId) return;
    const meta = record.imageFiles?.[0];
    await previewModalRef.value?.showPreview({
      id: fileId,
      fileName: meta?.fileName || '工艺图片.png',
      fileType: meta?.fileType || 'png',
    });
  }

  function buildQueryParams(): ProductCraftQueryDTO {
    return {
      ...dynamicParams(),
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      categoryId: query.categoryId,
      code: query.code?.trim() || undefined,
      name: query.name?.trim() || undefined,
      headerFilters: query.headerFilters,
      headerSort: query.headerSort,
    };
  }

  function reloadSaved(id?: Id) {
    return list.refreshAfterSave(() => queryPage(true), id);
  }

  async function queryPage(retain = false) {
    if (!canQuery.value) return;
    const seq = ++querySeq;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const res = await productCraftApi.queryPage(buildQueryParams());
      if (!mounted || seq !== querySeq || !isCurrentSession(session)) return;
      const listData = Array.isArray(res.data?.list) ? res.data.list : [];
      rows.value = listData;
      total.value = Number(res.data?.total ?? 0);
      if (!retain) list.clear();
      void loadPageThumbnails(listData, session);
    } catch (error) {
      if (!mounted || seq !== querySeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      failed.value = true;
      rows.value = [];
      total.value = 0;
      list.clear();
      revokeThumbUrls();
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === querySeq) loading.value = false;
    }
  }

  async function leaveEditor(): Promise<boolean> {
    if (!formRef.value?.open) return true;
    return (await formRef.value.requestClose()) === true;
  }

  function handleCategoryTreeChange(nodes: ProductCraftCategoryVO[]) {
    categoryTree.value = nodes;
  }

  async function handleSelectCategory(categoryId?: Id) {
    if (!(await leaveEditor())) return;
    query.categoryId = categoryId;
    query.pageNum = 1;
    await queryPage();
  }

  async function handleSearch() {
    if (!(await leaveEditor())) return;
    query.pageNum = 1;
    await queryPage();
  }

  async function handleReset() {
    extensionFilter.value = undefined;
    if (!(await leaveEditor())) return;
    const currentPageSize = query.pageSize;
    query.code = undefined;
    query.name = undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    query.pageNum = 1;
    query.pageSize = currentPageSize;
    await queryPage();
  }

  async function handlePageChange(page: number, pageSize: number) {
    if (!(await leaveEditor())) return;
    query.pageNum = page;
    query.pageSize = pageSize;
    await queryPage();
  }

  async function handleCreate() {
    if (!canCreate.value || locked.value) return;
    if (!(await leaveEditor())) return;
    await formRef.value?.showCreate(query.categoryId);
  }

  function handleOpenDetail() {
    const target = list.single;
    if (locked.value || !canQuery.value || !target) return;
    const open = () => list.open(target);
    return companyTools.value ? companyTools.value.detail(target.id, open) : open();
  }

  function handleDelete() {
    const signature = columnSignature.value;
    const action = actions.capture(() => canDelete.value && columnSignature.value === signature);
    if (!action) return;
    const { session, items: targets } = action;
    const labels = actionTargets.value
      .slice(0, 5)
      .map((row) => (canView('name') && row.name) || (canView('code') && row.code) || '所选记录')
      .join('、');
    action.confirm({
      title: `确认删除选中的 ${targets.length} 条工艺说明？`,
      content: `${labels}${targets.length > 5 ? ' 等' : ''}，删除后不影响历史快照单据。`,
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        operating.value = true;
        try {
          await productCraftApi.remove({ items: targets });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`已删除 ${targets.length} 条工艺说明`);
          await queryPage();
        } catch (error) {
          if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
          errorReporter.captureError(error);
        } finally {
          if (mounted) operating.value = false;
        }
      },
    });
  }

  async function handleExportExcel() {
    if (!canExport.value || exporting.value) return;
    const session = captureSession();
    exporting.value = true;
    try {
      await productCraftApi.exportExcel(buildQueryParams());
      if (!mounted || !isCurrentSession(session)) return;
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) exporting.value = false;
    }
  }

  onMounted(() => {
    if (canQuery.value) {
      void queryPage();
    }
  });

  onBeforeUnmount(() => {
    mounted = false;
    querySeq += 1;
    thumbSeq += 1;
    revokeThumbUrls();
  });

  defineExpose({
    queryPage,
    handleSearch,
    handleReset,
    handleSelectCategory,
    handleDelete,
    handleExportExcel,
    revokeThumbUrls,
    query,
    columns,
    rows,
    thumbUrls,
  });

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => [...(companyTools.value?.arranged ?? columns.value), ...referenceColumns.value],
  );
  const { columns: referenceColumns } = useReferenceFields({
    source: 'productCraftCategory', label: '工艺说明分类', slot: 'category',
    rows: () => rows.value, refreshKey: () => rows.value, id: (row) => row.categoryId,
    enabled: () => canQuery.value && canQueryCategory.value && canView('categoryId') && referenceVisible('categoryName') && !failed.value && !loading.value,
  });
</script>

<style scoped lang="less">
  .product-craft-page {
    min-width: 0;
    container: craft / inline-size;
  }
  .product-craft-layout {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    min-width: 0;
  }
  .product-craft-sider {
    width: 280px;
    flex: 0 0 280px;
  }
  .product-craft-main {
    flex: 1;
    min-width: 0;
  }
  .craft-thumb-cell {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .craft-thumb-btn {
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
  }
  .craft-thumb-img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
  }
  .craft-thumb-placeholder,
  .craft-thumb-empty,
  .craft-thumb-count {
    font-size: 12px;
    color: var(--di-secondary);
  }
  @container craft (max-width: 880px) {
    .product-craft-layout {
      flex-direction: column;
      align-items: stretch;
    }
    .product-craft-sider {
      width: 100%;
      flex: none;
    }
    .product-craft-sider :deep(.craft-category-tree__body) {
      max-height: min(28dvh, 220px);
    }
  }
</style>
