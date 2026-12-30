<template>
  <div class="product-catalog" v-if="user.hasPermission('product:style:query')">
    <a-form class="query-form" :disabled="locked" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 200px" placeholder="风格名称" />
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
      <a-form-item class="query-form-item"><QuickFilter module="productStyle" :value="query.extensionFilter" @apply="value => { query.extensionFilter = value; search(); }" /></a-form-item>
        </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="user.hasPermission('product:style:add')" type="primary" :disabled="locked" @click="create()">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button :disabled="locked || !list.single" @click="handleOpenDetail">详情</a-button>
          <a-button
            v-if="user.hasPermission('product:style:delete')"
            danger
            :disabled="locked || !batchRows('delete').length"
            @click="batch('delete')"
          >
            删除
          </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="productStyle" :columns="columns" :rows="displayRows" />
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
      ></RecordTable>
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
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { onMounted } from 'vue';
  import { useCatalogTable } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from './form.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  const tableId = TABLE_ID_CONST.BUSINESS.PRODUCT_STYLE;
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
    requestRefresh,
    pageChange,
    refresh,
  } = useCatalogTable('productStyle', [
    { title: '款式风格名称', dataIndex: 'name', width: 185 },
    { title: '参考工时（分钟/件）', dataIndex: 'workMinutes', width: 198 },
    { title: '备注', dataIndex: 'remark', width: 250, ellipsis: true },
  ]);
  function handleOpenDetail() {
    const target = list.single;
    if (locked.value || !target) return;
    const open = () => list.open(target);
    return companyTools.value ? companyTools.value.detail(target.id, open) : open();
  }

  onMounted(refresh);
</script>
