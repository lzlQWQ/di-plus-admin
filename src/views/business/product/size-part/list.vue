<!--
  * 尺寸部位档案列表主页面（左分类树 + 右侧双视图：未选分类汇总分页与独立删除 / 选中分类动态尺码矩阵 + 13列导入导出）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <div v-if="canQuery" class="product-size-part-page">
    <div class="product-size-part-layout">
      <a-card v-if="canQueryCategory" size="small" :bordered="false" class="product-size-part-sider" title="尺寸部位分类">
        <ProductSizePartCategoryTree
          ref="categoryTreeRef"
          :selected-id="selectedCategoryId"
          :disabled="locked"
          @select="handleSelectCategory"
          @tree-change="handleCategoryTreeChange"
          @category-updated="handleCategoryUpdated"
        />
      </a-card>

      <div class="product-size-part-main">
        <a-form class="query-form" :model="query" :disabled="busy" @finish="handleSearch">
          <a-row class="query-form-row">
            <a-form-item v-if="canView('code')" label="编码" class="query-form-item">
              <a-input v-model:value.trim="query.code" allow-clear style="width: 150px" placeholder="尺寸部位编码" />
            </a-form-item>

            <a-form-item v-if="canView('name')" label="名称" class="query-form-item">
              <a-input v-model:value.trim="query.name" allow-clear style="width: 170px" placeholder="尺寸部位名称" />
            </a-form-item>

            <a-form-item v-if="canView('status')" label="启用状态" class="query-form-item">
              <EnumSelect
                v-model:value="query.status"
                enum-name="PRODUCT_SIZE_PART_STATUS_ENUM"
                :options="PRODUCT_SIZE_PART_STATUS_OPTIONS"
                width="120px"
                placeholder="全部状态"
              />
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
          <a-form-item class="query-form-item">
            <QuickFilter module="productSizePart" :value="extensionFilter" @apply="applyExtensionFilter" />
          </a-form-item>
        </a-row>
        </a-form>

        <!-- 视图 B：选中具体分类 -> 动态尺码矩阵 -->
        <ProductSizePartMatrix
          v-if="selectedCategoryId"
          ref="matrixRef"
          :category-id="selectedCategoryId"
          :extension-filter="extensionFilter" :code="appliedFilter.code"
          :name="appliedFilter.name"
          :status="appliedFilter.status"
          :exporting="exporting"
          @request-move="openMoveModal"
          @request-import="openImport"
          @request-export="handleExportExcel"
          @open-logs="handleOpenRowLogs"
          @saved="categoryTreeRef?.loadTree()"
        />

        <!-- 视图 A：未选具体分类 -> 全部分类汇总分页列表与独立删除 -->
        <a-card v-else size="small" :bordered="false">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-button :disabled="locked || !list.single" @click="handleOpenDetail">
                <template #icon><EyeOutlined /></template>
                详情
              </a-button>
              <a-button v-if="canEnable" :disabled="locked || !canBatchEnable" @click="handleSummaryStatus(1)">
                启用
              </a-button>
              <a-button v-if="canDisable" :disabled="locked || !canBatchDisable" @click="handleSummaryStatus(0)">
                停用
              </a-button>
              <a-button v-if="canMove" :disabled="locked || !actionTargets.length" @click="openMoveModal(actionTargets)">
                移动分类
              </a-button>
              <a-button v-if="canDelete" danger :disabled="locked || !actionTargets.length" @click="handleSummaryDelete">
                <template #icon><DeleteOutlined /></template>
                删除
              </a-button>
              <a-button v-if="canImport" :disabled="locked" @click="openImport">
                <template #icon><ImportOutlined /></template>
                导入
              </a-button>
              <a-button v-if="canExport" :loading="exporting" :disabled="locked" @click="handleExportExcel">
                <template #icon><ExportOutlined /></template>
                导出
              </a-button>

              <CompanyTools :targets="list.targets" ref="companyTools" module="productSizePart" :columns="columns" :rows="rows" @changed="queryPage()" />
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

          <a-alert v-if="failed" type="error" show-icon message="尺寸部位汇总列表加载失败，请刷新重试" style="margin-bottom: 12px" />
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
              <template v-if="DECIMAL_COLUMN_KEYS.has(String(column.dataIndex))">
                {{ displayDecimal(record[column.dataIndex]) }}
              </template>
              <template v-else-if="column.dataIndex === 'status'">
                <EnumTag enum-name="PRODUCT_SIZE_PART_STATUS_ENUM" :value="record.status" />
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

    <ProductSizePartForm ref="detailFormRef" :navigation="selectedCategoryId ? undefined : list.navigation" :reload-saved="reloadSaved" />

    <ExcelImport
      ref="importRef"
      title="导入尺寸部位档案（13 列标准模板）"
      :columns="SIZE_PART_IMPORT_COLUMNS"
      :api="productSizePartImportApi"
      @success="handleImportSuccess"
    />

    <a-modal
      :open="moveModalOpen"
      title="批量移动尺寸部位分类"
      :mask-closable="false"
      :closable="!operating"
      :keyboard="!operating"
      @cancel="!operating && (moveModalOpen = false)"
    >
      <a-alert v-if="moveWarning" type="warning" :message="moveWarning" />
      <a-alert v-else-if="moveReceipt" type="success" :message="moveReceipt" />
      <a-form v-if="moveAction && canMove" layout="vertical">
        <a-form-item label="待移动尺寸部位">
          <span class="move-source">共 {{ moveSourceRows.length }} 条 · {{ targetNames(moveSourceRows) }}</span>
        </a-form-item>
        <a-form-item label="目标尺寸部位分类">
          <a-tree-select
            v-model:value="moveTargetCategoryId"
            :disabled="operating"
            :tree-data="moveCategoryTreeOptions"
            @dropdown-visible-change="referenceOpen = $event"
            v-bind="treeScrollProps(moveCategoryTreeOptions)"
            tree-default-expand-all
            show-search
            tree-node-filter-prop="title"
            placeholder="请选择目标尺寸部位分类"
            style="width: 100%"
          >
            <template #title="{ title, value }">{{ title }}<ReferenceLabel :detail="moveFields(value)" /></template>
          </a-tree-select>
          <ReferenceValues v-if="moveTargetCategoryId && moveTarget" source="productSizePartCategory" label="目标分类"
            :id="moveTargetCategoryId" :enabled="moveModalOpen && canMove && !!moveAction" inline />
          <a-alert v-if="moveTargetCategoryId && !moveTarget" type="warning" message="目标分类已变化，请重新选择。" />
        </a-form-item>
      </a-form>
      <template #footer>
        <a-space style="display: flex; justify-content: flex-start">
          <a-button :disabled="operating" @click="moveModalOpen = false">{{ moveReceipt || moveWarning ? '关闭' : '取消' }}</a-button>
          <a-button v-if="moveAction" type="primary" :loading="operating" :disabled="!canConfirmMove" @click="handleConfirmMove">
            确认移动
          </a-button>
        </a-space>
      </template>
    </a-modal>
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { treeScrollProps } from '/@/utils/tree-select';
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
  import {
    DeleteOutlined,
    ExportOutlined,
    EyeOutlined,
    ImportOutlined,
    ReloadOutlined,
    SearchOutlined,
  } from '@ant-design/icons-vue';
  import { productSizePartApi, productSizePartImportApi } from '/@/api/business/product/size-part/size-part-api';
  import type {
    ProductSizePartCategoryVO,
    ProductSizePartImportDTO,
    ProductSizePartQueryDTO,
    ProductSizePartVO,
  } from '/@/api/business/product/size-part/size-part-model';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import {
    PRODUCT_SIZE_PART_STATUS_ENUM,
    PRODUCT_SIZE_PART_STATUS_OPTIONS,
  } from '/@/constants/business/product/archive-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import ProductSizePartCategoryTree from './components/category-tree.vue';
  import ProductSizePartMatrix from './components/size-part-matrix.vue';
  import ProductSizePartForm from './form.vue';

  defineOptions({ name: 'ProductSizePartList' });

  interface SizePartColumnDef {
    title: string;
    dataIndex: string;
    fieldCode: string;
    extraCheck?: () => boolean;
    width?: number;
    ellipsis?: boolean;
  }

  const RESOURCE = 'productSizePart';
  const CATEGORY_RESOURCE = 'productSizePartCategory';
  const tableId = TABLE_ID_CONST.BUSINESS.PRODUCT_SIZE_PART;
  const userStore = useUserStore();

  const DECIMAL_COLUMN_KEYS = new Set(['positiveError', 'negativeError', 'preSkipRule', 'nextSkipRule']);

  const SIZE_PART_IMPORT_COLUMNS: ExcelImportColumn<ProductSizePartImportDTO>[] = [
    { field: 'categoryCode', title: '所属分类编码', width: 150 },
    { field: 'code', title: '编码', width: 140 },
    { field: 'name', title: '名称', width: 160 },
    { field: 'unit', title: '单位', width: 100 },
    { field: 'measureMethod', title: '测量方法', width: 180 },
    { field: 'positiveError', title: '正误差', width: 110 },
    { field: 'negativeError', title: '负误差', width: 110 },
    { field: 'errorText', title: '误差文本', width: 140 },
    { field: 'permissibleTolerance', title: '允许公差', width: 140 },
    { field: 'preSkipRule', title: '前跳规则', width: 110 },
    { field: 'nextSkipRule', title: '后跳规则', width: 110 },
    { field: 'locationRemark', title: '位置备注', width: 200 },
    { field: 'status', title: '启用状态', width: 100 },
  ];

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canQueryCategory = computed(() => userStore.hasPermission('product:sizePartCategory:query'));
  const canQuery = computed(() => userStore.hasPermission('product:sizePart:query'));
  const canDelete = computed(() => userStore.hasPermission('product:sizePart:delete'));
  const canEnable = computed(() => userStore.hasPermission('product:sizePart:enable') && canEdit('status'));
  const canDisable = computed(() => userStore.hasPermission('product:sizePart:disable') && canEdit('status'));
  const canMove = computed(() => canQueryCategory.value && userStore.hasPermission('product:sizePart:move') && canView('categoryId') && canEdit('categoryId'));
  const canImport = computed(() => userStore.hasPermission('product:sizePart:import'));
  const canExport = computed(() => userStore.hasPermission('product:sizePart:export'));

  const ALL_COLUMNS: SizePartColumnDef[] = [
    {
      title: '所属分类',
      dataIndex: 'categoryName',
      fieldCode: 'categoryId',
      extraCheck: () => userStore.canViewField(CATEGORY_RESOURCE, 'name'),
      width: 150,
      ellipsis: true,
    },
    { title: '编码', dataIndex: 'code', fieldCode: 'code', width: 150 },
    { title: '名称', dataIndex: 'name', fieldCode: 'name', width: 160, ellipsis: true },
    { title: '单位', dataIndex: 'unit', fieldCode: 'unit', width: 85 },
    { title: '测量方法', dataIndex: 'measureMethod', fieldCode: 'measureMethod', width: 160, ellipsis: true },
    { title: '正误差', dataIndex: 'positiveError', fieldCode: 'positiveError', width: 95 },
    { title: '负误差', dataIndex: 'negativeError', fieldCode: 'negativeError', width: 95 },
    { title: '误差文本', dataIndex: 'errorText', fieldCode: 'errorText', width: 120, ellipsis: true },
    { title: '允许公差', dataIndex: 'permissibleTolerance', fieldCode: 'permissibleTolerance', width: 120, ellipsis: true },
    { title: '前跳规则', dataIndex: 'preSkipRule', fieldCode: 'preSkipRule', width: 95 },
    { title: '后跳规则', dataIndex: 'nextSkipRule', fieldCode: 'nextSkipRule', width: 95 },
    { title: '位置备注', dataIndex: 'locationRemark', fieldCode: 'locationRemark', width: 180, ellipsis: true },
    { title: '状态', dataIndex: 'status', fieldCode: 'status', width: 85 },
    { title: '排序号', dataIndex: 'sortOrder', fieldCode: 'sortOrder', width: 85 },
    { title: '创建人', dataIndex: 'createByName', fieldCode: 'createBy', width: 110 },
    { title: '创建时间', dataIndex: 'createTime', fieldCode: 'createTime', width: 165 },
    { title: '更新人', dataIndex: 'updateByName', fieldCode: 'updateBy', width: 110 },
    { title: '更新时间', dataIndex: 'updateTime', fieldCode: 'updateTime', width: 165 },
  ];

  const selectedCategoryId = ref<Id | undefined>(undefined);
  const categoryTree = shallowRef<ProductSizePartCategoryVO[]>([]);

  const query = reactive<ProductSizePartQueryDTO>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    code: undefined,
    name: undefined,
    status: undefined,
    headerFilters: undefined,
    headerSort: undefined,
  });

  const appliedFilter = reactive<{ code?: string; name?: string; status?: number }>({
    code: undefined,
    name: undefined,
    status: undefined,
  });

  const rows = shallowRef<ProductSizePartVO[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const failed = ref(false);
  const operating = ref(false);
  const exporting = ref(false);

  const moveModalOpen = ref(false);
  const moveReceipt = ref('');
  const moveWarning = ref('');
  const moveTargetCategoryId = ref<Id | undefined>(undefined);
  const moveSourceRows = shallowRef<ProductSizePartVO[]>([]);

  const categoryTreeRef = ref<InstanceType<typeof ProductSizePartCategoryTree>>();
  const matrixRef = ref<InstanceType<typeof ProductSizePartMatrix>>();
  const detailFormRef = ref<InstanceType<typeof ProductSizePartForm>>();
  const importRef = ref<{ open(): void }>();

  const busy = computed(() => loading.value || operating.value);
  const locked = computed(() => busy.value || exporting.value);

  const allowedColumns = computed<SizePartColumnDef[]>(() => {
    if (!userStore.permissionsReady) return [];
    return ALL_COLUMNS.filter((col) => canView(col.fieldCode) && (!col.extraCheck || col.extraCheck()));
  });

  const columnSignature = computed(() => allowedColumns.value.map((col) => col.dataIndex).join(','));
  const columns = ref<SizePartColumnDef[]>([]);

  const list = useRecordList<ProductSizePartVO>(() => selectedCategoryId.value ? [] : rows.value, {
    key: (row) => row.id,
    disabled: () => locked.value,
    isOpen: () => Boolean(detailFormRef.value?.open),
    beforeLeave: async () => (detailFormRef.value ? detailFormRef.value.requestClose() : true),
    open: (row) => {
      if (!canQuery.value) return;
      const version = canQueryCategory.value && canView('categoryId') ? findCategoryById(categoryTree.value, row.categoryId)?.version : undefined;
      return detailFormRef.value?.showDetail(row, 'basic', version);
    },
  });

  watch(
    columnSignature,
    () => {
      columns.value = allowedColumns.value.map((col) => ({ ...col }));
      list.clear();
    },
    { immediate: true }
  );

  function handleColumnsChange(next: SizePartColumnDef[]) {
    const allowedSet = new Set(allowedColumns.value.map((col) => col.dataIndex));
    columns.value = permittedColumns(next, (col) => allowedSet.has(col.dataIndex), {
      fallback: () => allowedColumns.value.map((col) => ({ ...col })),
    });
  }

  const actionTargets = computed(() => list.targets);
  const actions = useRecordAction({
    targets: () => list.targets,
    blocked: () => locked.value || failed.value || !canQuery.value || !!selectedCategoryId.value,
    leave: guardBeforeSwitch,
  });
  const moves = useRecordAction({
    targets: () => selectedCategoryId.value ? matrixRef.value?.savedActionTargets ?? [] : list.targets,
    blocked: () => locked.value || !canQuery.value || (!selectedCategoryId.value && failed.value),
  });
  const moveAction = shallowRef<ReturnType<typeof moves.capture>>();
  const moveTarget = computed(() => findCategoryById(categoryTree.value, moveTargetCategoryId.value));
  const canConfirmMove = computed(() => !!moveTarget.value && moveAction.value?.valid() &&
    !moveSourceRows.value.some((row) => (row.categoryId || selectedCategoryId.value) === moveTargetCategoryId.value));
  function clearMoveSource() {
    moveAction.value = undefined;
    moveSourceRows.value = [];
    moveTargetCategoryId.value = undefined;
  }
  watch(() => !operating.value && moveAction.value?.valid() === false, (invalid) => {
    if (!invalid) return;
    if (moveReceipt.value) clearMoveSource();
    else moveModalOpen.value = false;
  });
  watch(moveModalOpen, (open) => {
    if (open) return;
    clearMoveSource();
    moveReceipt.value = '';
    moveWarning.value = '';
  });

  const canBatchEnable = computed(
    () =>
      actionTargets.value.length > 0 &&
      actionTargets.value.every((row) => row.status === PRODUCT_SIZE_PART_STATUS_ENUM.DISABLED.value)
  );

  const canBatchDisable = computed(
    () =>
      actionTargets.value.length > 0 &&
      actionTargets.value.every((row) => row.status === PRODUCT_SIZE_PART_STATUS_ENUM.ENABLED.value)
  );

  interface CategoryTreeOption {
    value: Id;
    title: string;
    children?: CategoryTreeOption[];
  }

  const moveCategoryTreeOptions = computed<CategoryTreeOption[]>(() => {
    const canViewCatCode = userStore.canViewField(CATEGORY_RESOURCE, 'code');
    const canViewCatName = userStore.canViewField(CATEGORY_RESOURCE, 'name');
    const convert = (nodes: ProductSizePartCategoryVO[]): CategoryTreeOption[] =>
      nodes.map((node) => ({
        value: node.id,
        title: [canViewCatCode ? node.code : '', canViewCatName ? node.name : ''].filter(Boolean).join(' · ') || '未命名分类',
        children: node.children?.length ? convert(node.children) : undefined,
      }));
    return convert(categoryTree.value);
  });

  function findCategoryById(nodes: ProductSizePartCategoryVO[], id?: Id | null): ProductSizePartCategoryVO | null {
    if (!id) return null;
    for (const node of nodes) {
      if (node.id === id) return node;
      if (node.children?.length) {
        const found = findCategoryById(node.children, id);
        if (found) return found;
      }
    }
    return null;
  }

  function buildQueryParams(): ProductSizePartQueryDTO {
    return {
      ...dynamicParams(),
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      categoryId: selectedCategoryId.value,
      code: query.code?.trim() || undefined,
      name: query.name?.trim() || undefined,
      status: query.status,
      headerFilters: query.headerFilters,
      headerSort: query.headerSort,
    };
  }

  let mounted = true;
  let querySeq = 0;

  async function queryPage(retain = false) {
    if (!canQuery.value || selectedCategoryId.value) return;
    const seq = ++querySeq;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const res = await productSizePartApi.queryPage(buildQueryParams());
      if (!mounted || seq !== querySeq || !isCurrentSession(session)) return;
      rows.value = Array.isArray(res.data?.list) ? res.data.list : [];
      total.value = Number(res.data?.total ?? 0);
      if (!retain) list.clear();
    } catch (error) {
      if (!mounted || seq !== querySeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      failed.value = true;
      rows.value = [];
      total.value = 0;
      list.clear();
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === querySeq) loading.value = false;
    }
  }

  async function reloadSaved(id: Id) {
    const session = captureSession();
    const seq = querySeq + 1;
    await list.refreshAfterSave(() => queryPage(true), id);
    if (!mounted || seq !== querySeq || !isCurrentSession(session) || failed.value || !canQuery.value) return;
    return rows.value.find((item) => item.id === id);
  }

  async function guardBeforeSwitch(destination = '切换'): Promise<boolean> {
    if (selectedCategoryId.value && matrixRef.value) {
      return matrixRef.value.confirmLeaveIfDirty(destination);
    }
    if (detailFormRef.value?.open) {
      return detailFormRef.value.requestClose();
    }
    return true;
  }

  function handleCategoryTreeChange(nodes: ProductSizePartCategoryVO[]) {
    categoryTree.value = nodes;
  }

  async function handleCategoryUpdated() {
    if (matrixRef.value?.isDirty) {
      message.warning('分类已保存。当前尺寸矩阵有未保存的修改，已保留，请核对后手动刷新。');
      return;
    }
    if (selectedCategoryId.value) await matrixRef.value?.reloadAfterUpdate();
    else await list.refreshAfterSave(() => queryPage(true));
  }

  async function handleSelectCategory(categoryId?: Id) {
    if (categoryId === selectedCategoryId.value) return;
    if (!(await guardBeforeSwitch())) return;
    selectedCategoryId.value = categoryId;
    query.pageNum = 1;
    if (!categoryId) {
      await queryPage();
    }
  }

  function handleSearch() {
    return applyExtensionFilter(extensionFilter.value);
  }

  async function applyExtensionFilter(value?: string) {
    // 字段条件会触发子矩阵重载，必须在确认放弃草稿后才能写入。
    if (!(await guardBeforeSwitch('刷新'))) return;
    extensionFilter.value = value;
    if (selectedCategoryId.value) {
      appliedFilter.code = query.code?.trim() || undefined;
      appliedFilter.name = query.name?.trim() || undefined;
      appliedFilter.status = query.status;
      return;
    }
    query.pageNum = 1;
    await queryPage();
  }

  async function handleReset() {
    if (!(await guardBeforeSwitch('重置'))) return;
    extensionFilter.value = undefined;
    const currentPageSize = query.pageSize;
    query.code = undefined;
    query.name = undefined;
    query.status = undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    query.pageNum = 1;
    query.pageSize = currentPageSize;
    appliedFilter.code = undefined;
    appliedFilter.name = undefined;
    appliedFilter.status = undefined;
    if (!selectedCategoryId.value) {
      await queryPage();
    }
  }

  async function handlePageChange(page: number, pageSize: number) {
    query.pageNum = page;
    query.pageSize = pageSize;
    await queryPage();
  }

  function handleOpenDetail() {
    const target = list.single;
    if (locked.value || !canQuery.value || !target) return;
    const open = () => list.open(target);
    return companyTools.value ? companyTools.value.detail(target.id, open) : open();
  }

  function handleOpenRowLogs(row: ProductSizePartVO) {
    detailFormRef.value?.showDetail(row, 'logs');
  }

  function targetNames(rows: ProductSizePartVO[]) {
    const names = rows.slice(0, 5)
      .map((row) => (canView('name') && row.name) || (canView('code') && row.code) || '所选记录')
      .join('、');
    return names + (rows.length > 5 ? ' 等' : '');
  }

  function handleSummaryStatus(status: 0 | 1) {
    const signature = columnSignature.value;
    const action = actions.capture(() => columnSignature.value === signature &&
      (status === 1 ? canEnable.value && canBatchEnable.value : canDisable.value && canBatchDisable.value));
    if (!action) return;
    const { items, session } = action;
    const verb = status === 1 ? '启用' : '停用';
    action.confirm({
      title: `确认${verb}选中的 ${items.length} 条尺寸部位？`,
      content: targetNames(actionTargets.value),
      okText: verb,
      cancelText: '取消',
      onOk: async () => {
        operating.value = true;
        try {
          await productSizePartApi.updateStatus({ items, status });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`已${verb} ${items.length} 条尺寸部位`);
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

  function handleSummaryDelete() {
    const signature = columnSignature.value;
    const action = actions.capture(() => canDelete.value && columnSignature.value === signature);
    if (!action) return;
    const { session, items: targets } = action;
    action.confirm({
      title: `确认删除选中的 ${targets.length} 条尺寸部位档案？`,
      content: `${targetNames(actionTargets.value)}，将同时删除对应尺码与跳码明细。`,
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        operating.value = true;
        try {
          await productSizePartApi.remove({ items: targets });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`已删除 ${targets.length} 条尺寸部位档案`);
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

  let preparingMove = false;
  async function openMoveModal(targets: ProductSizePartVO[]) {
    if (preparingMove || moveModalOpen.value) return;
    const sourceCategory = selectedCategoryId.value;
    const action = moves.capture(() => canMove.value && sourceCategory === selectedCategoryId.value);
    if (!action || action.items.length !== targets.length ||
      !action.items.every(({ id, version }, index) => id === targets[index].id && version === targets[index].version)) return;
    preparingMove = true;
    try {
      if (!(await guardBeforeSwitch('移动')) || !action.valid()) return;
      moveSourceRows.value = [...targets];
      moveTargetCategoryId.value = undefined;
      moveAction.value = action;
      moveModalOpen.value = true;
    } finally {
      preparingMove = false;
    }
  }

  // 跨组移动会清除尺码明细。这里只为仍在原汇总选区、同组且取得新版本的记录准备下一次编辑。
  function retainMovedRows(items: { id: Id; version: number }[], targetId: Id) {
    if (!canMove.value || selectedCategoryId.value) return;
    const before = new Map(items.map(({ id, version }) => [id, version]));
    const fresh = list.targets;
    if (fresh.length !== items.length || !fresh.every((row) => row.categoryId === targetId &&
      before.has(row.id) && Number.isSafeInteger(row.version) && row.version > before.get(row.id)!)) return;
    const next = moves.capture(() => canMove.value && !selectedCategoryId.value);
    if (!next) return;
    moveAction.value = next;
    moveSourceRows.value = [...fresh];
    moveTargetCategoryId.value = targetId;
  }

  async function handleConfirmMove() {
    const source = moveAction.value;
    const targetId = moveTargetCategoryId.value;
    const tree = categoryTree.value;
    const target = moveTarget.value;
    if (!target || !targetId || !source?.valid() || !moveModalOpen.value || !canConfirmMove.value) return;
    // 切换分类或改选目标后，旧的跨组清空确认不能授权新的移动。
    const action = moves.capture(() => moveModalOpen.value && moveAction.value === source && source.valid() &&
      moveTargetCategoryId.value === targetId && tree === categoryTree.value);
    if (!action) return;
    const { session, items } = action;
    const groups = moveSourceRows.value.map((row) => findCategoryById(tree, row.categoryId || selectedCategoryId.value)?.sizeGroupId);
    const unknown = !userStore.canViewField(CATEGORY_RESOURCE, 'sizeGroupId') ||
      target.sizeGroupId === undefined || groups.includes(undefined);
    const sameGroup = !unknown && groups.every((group) => group === target.sizeGroupId);
    const submit = async () => {
      operating.value = true;
      let committed = false;
      let refreshed = false;
      const current = () => mounted && isCurrentSession(session) && moveModalOpen.value && moveAction.value === source;
      try {
        await productSizePartApi.move({ items, targetCategoryId: targetId });
        if (!current()) return;
        committed = true;
        moveReceipt.value = '已移动 ' + items.length + ' 条尺寸部位。';
        message.success(moveReceipt.value);
        if (selectedCategoryId.value) {
          if (!(await matrixRef.value?.reloadAfterUpdate()) && current()) moveWarning.value = '已移动，当前分类刷新失败，请关闭后刷新核对。';
        } else {
          const seq = querySeq + 1;
          await list.refreshAfterSave(() => queryPage(true));
          if (!current()) return;
          refreshed = seq === querySeq && !failed.value && canQuery.value;
          if (!refreshed) moveWarning.value = '已移动，汇总列表刷新失败，请关闭后刷新核对。';
        }
      } catch (error) {
        if (!current() || isStaleSessionError(error)) return;
        errorReporter.captureError(error);
        const { code } = readSaveFailure(error);
        if (committed) moveWarning.value = '已移动，未能核对最新资料，请关闭后刷新核对。';
        else if (!code || code === 30004) moveWarning.value = '移动结果未知，请关闭后刷新核对。';
        else if ([30038, 30002, 30005].includes(code)) moveWarning.value = '分类或权限已变化，请关闭后刷新核对。';
      } finally {
        if (mounted) operating.value = false;
      }
      if (!current() || (!committed && !moveWarning.value)) return;
      clearMoveSource();
      if (sameGroup && refreshed && categoryTree.value === tree) retainMovedRows(items, targetId);
      if (committed && !moveAction.value) moveReceipt.value += '如需继续移动，请关闭后重新选择。';
    };
    if (sameGroup) return submit();
    action.confirm({
      title: unknown ? '无法核对尺码组，确认移动？' : '目标分类尺码组不同，确认移动？',
      content: `本次移动 ${items.length} 条尺寸部位。跨尺码组的部位将清空已有的尺码与跳码明细。`,
      okText: '确认移动',
      okType: 'danger',
      cancelText: '取消',
      onOk: submit,
    });
  }

  function openImport() {
    if (!canImport.value || locked.value) return;
    importRef.value?.open();
  }

  async function handleImportSuccess() {
    if (selectedCategoryId.value) {
      await matrixRef.value?.loadMatrix();
    } else {
      await queryPage();
    }
  }

  async function handleExportExcel() {
    if (!canExport.value || exporting.value) return;
    const session = captureSession();
    exporting.value = true;
    try {
      await productSizePartApi.exportExcel(buildQueryParams());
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
  });

  defineExpose({
    selectedCategoryId,
    queryPage,
    handleSelectCategory,
    handleSearch,
    handleReset,
    handleSummaryDelete,
    handleExportExcel,
    openMoveModal,
    handleConfirmMove,
    moveTargetCategoryId,
    moveSourceRows,
    categoryTree,
    query,
    columns,
    rows,
    matrixRef,
  });

  const referenceOpen = ref(false);
  const moveFields = useReferenceOptions({
    source: 'productSizePartCategory', label: '目标分类', rows: () => moveCategoryTreeOptions.value,
    enabled: () => referenceOpen.value && moveModalOpen.value && !!moveAction.value && canMove.value,
  });

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => [...(companyTools.value?.arranged ?? columns.value), ...referenceColumns.value],
  );
  const { columns: referenceColumns } = useReferenceFields({
    source: 'productSizePartCategory', label: '尺寸部位分类', slot: 'category',
    rows: () => rows.value, refreshKey: () => rows.value, id: (row) => row.categoryId,
    enabled: () => !selectedCategoryId.value && canQuery.value && canQueryCategory.value && canView('categoryId') && referenceVisible('categoryName') && !failed.value && !loading.value,
  });
</script>

<style scoped lang="less">
  .move-source {
    overflow-wrap: anywhere;
  }

  .product-size-part-page {
    min-width: 0;
    container: size-part / inline-size;
  }
  .product-size-part-layout {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    min-width: 0;
  }
  .product-size-part-sider {
    width: 280px;
    flex: 0 0 280px;
  }
  .product-size-part-main {
    flex: 1;
    min-width: 0;
  }
  @container size-part (max-width: 880px) {
    .product-size-part-layout {
      flex-direction: column;
      align-items: stretch;
    }
    .product-size-part-sider {
      width: 100%;
      flex: none;
    }
    .product-size-part-sider :deep(.size-part-category-tree__body) {
      max-height: min(28dvh, 220px);
    }
  }
</style>
