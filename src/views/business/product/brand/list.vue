<template>
  <div class="product-catalog" v-if="user.hasPermission('product:brand:query')">
    <a-form class="query-form" :disabled="locked" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 200px" placeholder="品牌编码 / 名称" />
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
      <a-form-item class="query-form-item"><QuickFilter module="productBrand" :value="query.extensionFilter" @apply="value => { query.extensionFilter = value; search(); }" /></a-form-item>
        </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="user.hasPermission('product:brand:add')" type="primary" :disabled="locked" @click="create()">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <ArchiveImport v-if="user.hasPermission('product:brand:import')" target="productBrand" :disabled="locked" @success="requestRefresh" />
          <a-button :disabled="locked || !list.single" @click="handleOpenDetail">详情</a-button>
          <template v-if="user.hasPermission('product:brand:disabled') && edit('disabledFlag')">
            <a-button :disabled="locked || !batchRows('disabled', false).length" @click="batch('disabled', false)">启用</a-button>
            <a-button :disabled="locked || !batchRows('disabled', true).length" @click="batch('disabled', true)">停用</a-button>
          </template>
          <a-button
            v-if="user.hasPermission('product:brand:delete')"
            danger
            :disabled="locked || !batchRows('delete').length"
            @click="batch('delete')"
          >
            删除
          </a-button>

          <template v-if="user.hasPermission('product:brand:update') && view('sortOrder') && edit('sortOrder')">
            <a-button :disabled="locked || !list.single || !!query.keyword || headerActive || query.disabledFlag != null || !!query.extensionFilter" @click="perform(list.single, 'up')">上移</a-button>
            <a-button :disabled="locked || !list.single || !!query.keyword || headerActive || query.disabledFlag != null || !!query.extensionFilter" @click="perform(list.single, 'down')">下移</a-button>
          </template>
          <DispatchPreview action="brandSync" resource="productBrand" :record="list.single" :disabled="locked || failed" />
          <CompanyTools :targets="list.targets" ref="companyTools" module="productBrand" :columns="columns" :rows="displayRows" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :key="signature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="requestRefresh"
            @update:model-value="changeColumns"
          />
        </div>
      </div>

      <a-alert v-if="failed" type="error" show-icon message="加载失败，请刷新重试" />
      <RecordTable
        v-else
        :columns="companyTools?.arranged ?? columns"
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
        <template #bodyCell="{ column, text }">
          <template v-if="column.dataIndex === 'disabledFlag'">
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
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import DispatchPreview from '/@/components/business/product/dispatch-preview.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import ArchiveImport from '/@/components/business/product/archive-import.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { onMounted } from 'vue';
  import { useCatalogTable, translationColumns } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from './form.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  const tableId = TABLE_ID_CONST.BUSINESS.PRODUCT_BRAND;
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
    perform,
    headerActive,
    user,
    total,
    requestRefresh,
    pageChange,
    edit,
    view,
    refresh,
  } = useCatalogTable('productBrand', [
    { title: '品牌编码', dataIndex: 'code', width: 150 },
    { title: '品牌名称', dataIndex: 'name', width: 185 },
    { title: '状态', dataIndex: 'disabledFlag', width: 100 },
    { title: '目标毛利率（%）', dataIndex: 'grossMarginRate', width: 176 },
    { title: '排序号', dataIndex: 'sortOrder', width: 152, ellipsis: true },
    { title: '天心代码', dataIndex: 'tianxinCode', width: 150 },
    { title: '备注', dataIndex: 'remark', width: 250, ellipsis: true },
    ...translationColumns,
  ]);
  function handleOpenDetail() {
    const target = list.single;
    if (locked.value || !target) return;
    const open = () => list.open(target);
    return companyTools.value ? companyTools.value.detail(target.id, open) : open();
  }

  onMounted(refresh);
</script>
