<template>
  <div class="product-catalog" v-if="user.hasPermission('product:color:query')">
    <a-form class="query-form" :disabled="locked" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 200px" placeholder="色号 / 色名" />
        </a-form-item>
        <a-form-item v-if="view('categoryId')" label="分类" class="query-form-item">
          <CategoryTreeSelect :key="pickerKey" v-model:value="query.categoryId" color placeholder="全部分类" width="195px" @change="search" />
        </a-form-item>
        <a-form-item v-if="view('approvedFlag')" label="审核" class="query-form-item">
          <BooleanSelect v-model:value="query.approvedFlag" true-label="已审核" false-label="未审核" placeholder="全部" @change="search" />
        </a-form-item>
        <a-form-item v-if="view('commonFlag')" label="常用色" class="query-form-item">
          <BooleanSelect v-model:value="query.commonFlag" placeholder="全部" @change="search" />
        </a-form-item>
        <a-form-item v-if="view('disabledFlag')" label="状态" class="query-form-item">
          <BooleanSelect v-model:value="query.disabledFlag" true-label="停用" false-label="启用" placeholder="全部" @change="search" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space>
            <a-button type="primary" html-type="submit">
              <template #icon><SearchOutlined /></template>
              查询
            </a-button>
            <a-button @click="reset()">
              <template #icon><ReloadOutlined /></template>
              重置
            </a-button>
          </a-space>
        </a-form-item>
      <a-form-item class="query-form-item"><QuickFilter module="productColor" :value="query.extensionFilter" @apply="value => { query.extensionFilter = value; search(); }" /></a-form-item>
        </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button
            v-if="user.hasPermission('product:color:add')"
            type="primary"
            :disabled="locked"
            @click="create({ categoryId: query.categoryId })"
          >
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <ArchiveImport v-if="user.hasPermission('product:color:import')" target="productColor" :disabled="locked" @success="refreshAll" />
          <a-button :disabled="locked || !list.single" @click="handleOpenDetail">详情</a-button>
          <a-button :disabled="locked" @click="openCategories">
            <template #icon><ApartmentOutlined /></template>
            分类管理
          </a-button>
          <template v-if="user.hasPermission('product:color:approve') && edit('approvedFlag')">
            <a-button :disabled="locked || !batchRows('approve', true).length" @click="batch('approve', true)">审核</a-button>
            <a-button :disabled="locked || !batchRows('approve', false).length" @click="batch('approve', false)">撤审</a-button>
          </template>
          <template v-if="user.hasPermission('product:color:disabled') && edit('disabledFlag')">
            <a-button :disabled="locked || !batchRows('disabled', false).length" @click="batch('disabled', false)">启用</a-button>
            <a-button :disabled="locked || !batchRows('disabled', true).length" @click="batch('disabled', true)">停用</a-button>
          </template>
          <a-button
            v-if="user.hasPermission('product:color:delete')"
            danger
            :disabled="locked || !batchRows('delete').length"
            @click="batch('delete')"
          >
            删除
          </a-button>

          <DispatchPreview action="colorSync" resource="productColor" :record="list.single" :disabled="locked || failed" />
          <DispatchPreview action="colorSend" resource="productColor" :record="list.single" :disabled="locked || failed" />
          <CompanyTools :targets="list.targets" ref="companyTools" module="productColor" :columns="columns" :rows="displayRows" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :key="signature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="refreshAll"
            @update:model-value="changeColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="nameError" type="error" show-icon message="关联档案加载失败，请点击刷新" />

      <a-alert v-if="failed" type="error" show-icon message="加载失败，请刷新重试" />
      <RecordTable
        v-else
        :columns="personalListColumns"
        :data-source="displayRows"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="id"
        v-bind="list.table"
        :query="query"
        @query-change="search"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, text, record }">
          <template v-if="column.dataIndex === 'categoryId'">{{ names.get(text) || text || '—' }}</template>
          <template v-else-if="column.dataIndex === 'approvedFlag'">
            <a-tag v-if="typeof text === 'boolean'" :color="text ? 'success' : 'default'">{{ text ? '已审核' : '未审核' }}</a-tag>
            <span v-else>—</span>
          </template>
          <template v-else-if="column.dataIndex === 'commonFlag'">{{ text === true ? '是' : text === false ? '否' : '—' }}</template>
          <template v-else-if="column.dataIndex === 'imageFileId'">
            <ProductPhoto v-if="view('imageFileId')" :file="record.imageFile" />
            <span v-else>—</span>
          </template>
          <template v-else-if="column.dataIndex === 'disabledFlag'">
            <a-tag v-if="typeof text === 'boolean'" :color="text ? 'default' : 'success'">{{ text ? '停用' : '启用' }}</a-tag>
            <span v-else>—</span>
          </template>
        </template>
      </RecordTable>
      <div class="query-table-page" v-if="!failed">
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
          @change="pageChange"
        />
      </div>
    </a-card>
    <CatalogForm ref="form" :navigation="list.navigation" @reload-list="saved" />
    <RecordPanel :dialog-width="1080" title="颜色分类" :open="manage" :busy="nested?.locked || nested?.editing" :dirty="false" @close="closeCategories">
      <CategoryList ref="nested" v-if="manage" color />
    </RecordPanel>
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import DispatchPreview from '/@/components/business/product/dispatch-preview.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import ArchiveImport from '/@/components/business/product/archive-import.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { onMounted, ref } from 'vue';
  import { type CatalogRow, useCatalogTable, translationColumns, useCatalogNames } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from './form.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import CategoryList from '../category/list.vue';
  const tableId = TABLE_ID_CONST.BUSINESS.PRODUCT_COLOR;
  const {
    query,
    search,
    reset,
    displayRows,
    loading,
    failed,
    columns,
    changeColumns,
    signature,
    list,
    form,
    locked,
    saved,
    create,
    batch,
    batchRows,
    user,
    total,
    pageChange,
    edit,
    view,
    manage,
    leave,
    refresh,
  } = useCatalogTable('productColor', [
    { title: '色图', dataIndex: 'imageFileId', width: 86 },
    { title: '颜色编码', dataIndex: 'code', width: 150 },
    { title: '颜色名称', dataIndex: 'name', width: 185 },
    { title: '颜色分类', dataIndex: 'categoryId', width: 150 },
    { title: '常用色', dataIndex: 'commonFlag', width: 95 },
    { title: '审核状态', dataIndex: 'approvedFlag', width: 106 },
    { title: '状态', dataIndex: 'disabledFlag', width: 100 },
    { title: '排序号', dataIndex: 'sortOrder', width: 92 },
    { title: '客户色号', dataIndex: 'customerColorCode', width: 150 },
    { title: '客户色名', dataIndex: 'customerColorName', width: 150 },
    { title: '审核人', dataIndex: 'approvedByName', width: 128, ellipsis: true },
    { title: '审核时间', dataIndex: 'approvedTime', width: 190 },
    ...translationColumns,
  ]);
  const { names, nameError, pickerKey, reload } = useCatalogNames('productColorCategory', () => view('categoryId'), refresh);
  async function refreshAll() {
    if (await leave()) reload();
  }
  const nested = ref<InstanceType<typeof CategoryList>>();
  async function openCategories() {
    if (await leave()) manage.value = true;
  }
  function closeCategories() {
    manage.value = false;
    reload();
  }
  function handleOpenDetail() {
    const target = list.single;
    if (locked.value || !target) return;
    const open = () => list.open(target);
    return companyTools.value ? companyTools.value.detail(target.id, open) : open();
  }

  onMounted(reload);

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => [...(companyTools.value?.arranged ?? columns.value), ...referenceColumns.value],
  );
  const { columns: referenceColumns } = useReferenceFields<Pick<CatalogRow, 'id' | 'categoryId'>>({
    source: 'productColorCategory', label: '颜色分类', slot: 'categoryId',
    rows: () => displayRows.value, id: (row) => row.categoryId,
    enabled: () => user.permissionsReady && user.hasPermission('product:color:query') && view('categoryId') && referenceVisible('categoryId') && !loading.value && !failed.value,
  });
</script>
