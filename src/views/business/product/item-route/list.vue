<!--
  * 款工艺路线独立主页面（左栏款号分页 + 右栏复用款工艺路线维护面板）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <div v-if="canQuery" class="item-route-page">
    <div class="item-route-layout">
      <!-- 左侧：款号分页列表（继承 PRODUCT_ITEM 数据范围） -->
      <a-card size="small" :bordered="false" class="item-route-left" title="款号列表">
        <a-form class="query-form" :model="query" @finish="handleSearch">
          <a-row class="query-form-row">
            <a-form-item v-if="canViewItemCode" label="款号" class="query-form-item">
              <a-input v-model:value.trim="query.code" allow-clear style="width: 140px" placeholder="款号编码" />
            </a-form-item>
            <a-form-item v-if="canViewItemName" label="款名" class="query-form-item">
              <a-input v-model:value.trim="query.name" allow-clear style="width: 140px" placeholder="款式名称" />
            </a-form-item>
            <a-form-item v-if="canViewItemCategory" label="款号分类" class="query-form-item">
              <CommonSelect v-model:value="query.categoryId" type="productCategory" width="140px" placeholder="全部分类" />
            </a-form-item>
            <a-form-item class="query-form-item">
              <a-checkbox v-model:checked="query.noPriceOnly">仅看未设工价</a-checkbox>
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
          <a-form-item class="query-form-item"><QuickFilter module="productItemRoute" :value="extensionFilter" @apply="value => { extensionFilter = value; handleSearch(); }" /></a-form-item>
        </a-row>
        </a-form>

        <div class="table-btn-block">
          <div class="table-operate-block">
          <CompanyTools :targets="hookTargets" :unsaved="!!routePanel?.hasUnsavedChanges()" ref="companyTools" module="productItemRoute" :columns="itemColumns" :rows="itemRows" />
        </div>
          <div class="table-setting-block">
            <TableOperator
              v-if="userStore.permissionsReady"
              :key="itemColumnSignature"
              :model-value="itemColumns"
              :table-id="TABLE_ID_CONST.BUSINESS.PRODUCT_ITEM_ROUTE_ITEMS"
              :refresh="loadItemPage"
              :show-fullscreen="false"
              @update:model-value="handleItemColumnsChange"
              @columns-state="referenceSettingsChanged"
            />
          </div>
        </div>

        <a-alert v-if="itemFailed" type="error" show-icon message="款号列表加载失败，请刷新重试" style="margin-bottom: 12px" />

        <RecordTable
          v-else
          :columns="personalListColumns"
          :data-source="itemRows"
          :pagination="false"
          :loading="itemLoading"
          size="small"
          bordered
          row-key="id"
          :query="query"
          :custom-row="customItemRow"
          :row-selection="{ selectedRowKeys: hookKeys, onChange: chooseRows }"
          :row-class-name="itemRowClassName"
          :scroll="{ x: 'max-content' }"
          @query-change="handleSearch"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.dataIndex === 'routeCheckState'">
              <EnumTag enum-name="PRODUCT_ITEM_ROUTE_CHECK_STATE_ENUM" :value="record.routeCheckState ?? 0" />
            </template>
          </template>
        </RecordTable>

        <div class="query-table-page">
          <span class="record-count">已选 {{ hookKeys.length }} 款</span>
          <a-pagination
            show-size-changer
            show-quick-jumper
            show-less-items
            :page-size-options="PAGE_SIZE_OPTIONS"
            :current="query.pageNum"
            :page-size="query.pageSize"
            :total="itemTotal"
            :show-total="showTableTotal"
            @change="handlePageChange"
          />
        </div>
      </a-card>

      <!-- 右侧：款工艺路线多行维护区 -->
      <a-card size="small" :bordered="false" class="item-route-right" title="款工艺路线">
        <ItemRoutePanel
          v-if="selectedItemId"
          ref="routePanel"
          :item-id="selectedItemId"
          @saved="loadItemPage(true)"
          @audited="loadItemPage"
        />
        <a-empty v-else description="请在左侧选择一个款号以维护工艺路线" />
      </a-card>
    </div>
  </div>
  <a-result v-else status="403" title="无权访问" sub-title="当前账号未授予款工艺路线查询权限" />
</template>

<script setup lang="ts">
  import { canQueryItem } from '/@/api/business/product/item/item-stage';
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { provideHeaderFilters } from '/@/components/framework/record-list/header-filters';
  provideHeaderFilters();
  import {ref as filterRef} from 'vue';
  const extensionFilter = filterRef<string>();
  const dynamicParams = () => extensionFilter.value ? {extensionFilter:extensionFilter.value} : {};
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { computed, onMounted, reactive, ref, watch } from 'vue';
  import { ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { itemRouteApi } from '/@/api/business/product/item-route/item-route-api';
  import type {
    ProductItemRouteItemQueryDTO,
    ProductItemRouteItemSummaryVO,
  } from '/@/api/business/product/item-route/item-route-model';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { masterRow } from '/@/components/framework/record-list/master-row';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import ItemRoutePanel from './components/item-route-panel.vue';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  const userStore = useUserStore();
  const canQuery = computed(
    () => userStore.hasPermission('product:route:query') && canQueryItem(userStore)
  );
  const canViewItemCode = computed(() => userStore.canViewField('productItem', 'code'));
  const canViewItemName = computed(() => userStore.canViewField('productItem', 'name'));
  const canViewItemCategory = computed(() => userStore.canViewField('productItem', 'categoryId'));
  const canViewCheckState = computed(() => userStore.canViewField('productItemRoute', 'checkState'));

  const query = reactive<ProductItemRouteItemQueryDTO>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    code: undefined,
    name: undefined,
    categoryId: undefined,
    noPriceOnly: false,
    headerFilters: undefined,
    headerSort: undefined,
  });

  const itemLoading = ref(false);
  const itemFailed = ref(false);
  const itemRows = ref<ProductItemRouteItemSummaryVO[]>([]);
  const itemTotal = ref(0);
  const selectedItemId = ref<Id | undefined>();
  const hookKeys = ref<string[]>([]);
  const hookTargets = computed(() =>
    itemRows.value.filter((row) => hookKeys.value.length ? hookKeys.value.includes(row.id) : selectedItemId.value === row.id)
  );
  function chooseRows(keys: (number | string)[]) {
    const ids = new Set(keys);
    hookKeys.value = itemRows.value.filter((r) => ids.has(r.id)).map((r) => r.id);
  }
  const routePanel = ref<InstanceType<typeof ItemRoutePanel>>();
  let itemSeq = 0;

  interface LeftColumn {
    title: string;
    dataIndex: string;
    key: string;
    width?: number;
    visible?: () => boolean;
  }

  const baseItemColumnDefs: LeftColumn[] = [
    { title: '款号', dataIndex: 'code', key: 'code', width: 120, visible: () => canViewItemCode.value },
    { title: '款名', dataIndex: 'name', key: 'name', width: 130, visible: () => canViewItemName.value },
    { title: '分类', dataIndex: 'categoryName', key: 'categoryName', width: 100, visible: () => canViewItemCategory.value },
    { title: '路线数', dataIndex: 'routeCount', key: 'routeCount', width: 72 },
    { title: '审核', dataIndex: 'routeCheckState', key: 'routeCheckState', width: 82, visible: () => canViewCheckState.value },
  ];

  function buildItemColumns() {
    return baseItemColumnDefs.filter((c) => (c.visible ? c.visible() : true)).map(({ visible: _v, ...rest }) => rest);
  }

  const itemColumns = ref(buildItemColumns());
  const itemColumnSignature = computed(() =>
    baseItemColumnDefs
      .filter((c) => (c.visible ? c.visible() : true))
      .map((c) => c.dataIndex)
      .join(',')
  );

  watch(itemColumnSignature, () => {
    itemColumns.value = buildItemColumns();
  });

  function handleItemColumnsChange(nextColumns: LeftColumn[]) {
    const allowed = new Set(buildItemColumns().map((c) => c.dataIndex));
    itemColumns.value = permittedColumns(nextColumns, (c) => allowed.has(c.dataIndex));
  }

  async function ensureRightClean(destination: string): Promise<boolean> {
    if (routePanel.value?.saving) return false;
    if (!routePanel.value?.hasUnsavedChanges()) return true;
    return await routePanel.value.requestClose(destination);
  }

  async function loadItemPage(retain = false) {
    if (!retain) hookKeys.value = [];
    if (!canQuery.value) return;
    const seq = ++itemSeq;
    const session = captureSession();
    itemLoading.value = true;
    itemFailed.value = false;
    try {
      const res = await itemRouteApi.queryItemPage({
        ...dynamicParams(),
        ...query,
        noPriceOnly: query.noPriceOnly ? true : undefined,
      });
      if (seq !== itemSeq || !isCurrentSession(session)) return;
      itemRows.value = res.data?.list || [];
      itemTotal.value = Number(res.data?.total || 0);
      if (retain) {
        // 例如补完工价后本款不再满足“无工价”，但仍需保留当前已保存的右侧工艺路线。
        const ids = new Set(itemRows.value.map((row) => row.id));
        hookKeys.value = hookKeys.value.filter((id) => ids.has(id));
        return;
      }
      if (selectedItemId.value && !itemRows.value.some((r) => r.id === selectedItemId.value)) {
        if (!routePanel.value?.hasUnsavedChanges()) {
          selectedItemId.value = itemRows.value[0]?.id;
        }
      } else if (!selectedItemId.value && itemRows.value.length) {
        selectedItemId.value = itemRows.value[0].id;
      }
    } catch (error) {
      if (seq === itemSeq && isCurrentSession(session) && !isStaleSessionError(error)) {
        itemFailed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === itemSeq) itemLoading.value = false;
    }
  }

  async function handleSearch() {
    if (!(await ensureRightClean('查询'))) return;
    query.pageNum = 1;
    await loadItemPage();
  }

  async function handleReset() {
    extensionFilter.value = undefined;
    if (!(await ensureRightClean('重置'))) return;
    query.code = undefined;
    query.name = undefined;
    query.categoryId = undefined;
    query.noPriceOnly = false;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    query.pageNum = 1;
    await loadItemPage();
  }

  async function handlePageChange(pageNum: number, pageSize: number) {
    if (!(await ensureRightClean('翻页'))) return;
    query.pageNum = pageNum;
    query.pageSize = pageSize;
    await loadItemPage();
  }

  async function handleSelectItem(row: ProductItemRouteItemSummaryVO) {
    if (selectedItemId.value === row.id) return;
    if (!(await ensureRightClean('切换'))) return;
    selectedItemId.value = row.id;
  }

  function customItemRow(record: ProductItemRouteItemSummaryVO) {
    return masterRow(selectedItemId.value === record.id, !selectedItemId.value && itemRows.value[0]?.id === record.id, () => {
      if (!itemLoading.value) void handleSelectItem(record);
    });
  }

  function itemRowClassName(record: ProductItemRouteItemSummaryVO) {
    return record.id === selectedItemId.value ? 'route-selected-item-row' : '';
  }

  onMounted(() => {
    void loadItemPage();
  });

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => itemColumns.value, () => companyTools.value, () => [...(companyTools.value?.arranged ?? itemColumns.value), ...itemFields.value, ...categoryFields.value],
  );
  const { columns: itemFields } = useReferenceFields<ProductItemRouteItemSummaryVO>({
    source: 'productItem', label: '款号', slot: 'item', rows: () => itemRows.value, id: (row) => row.id,
    enabled: () => canQuery.value && !itemLoading.value && !itemFailed.value &&
      ((canViewItemCode.value && referenceVisible('code')) || (canViewItemName.value && referenceVisible('name'))),
  });
  const { columns: categoryFields } = useReferenceFields<ProductItemRouteItemSummaryVO>({
    source: 'productCategory', label: '款号分类', slot: 'category', rows: () => itemRows.value, id: (row) => row.categoryId,
    enabled: () => canQuery.value && !itemLoading.value && !itemFailed.value && canViewItemCategory.value && referenceVisible('categoryName'),
  });
</script>

<style scoped lang="less">
  .item-route-page {
    width: 100%;
    container: item-route / inline-size;
  }
  .item-route-layout {
    display: grid;
    grid-template-columns: minmax(340px, 430px) minmax(0, 1fr);
    gap: 12px;
    align-items: start;
  }
  .item-route-left,
  .item-route-right {
    min-width: 0;
  }
  :deep(.route-selected-item-row > td) {
    background: var(--di-selected) !important;
    font-weight: 500;
  }
  @container item-route (max-width: 990px) {
    .item-route-layout {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
