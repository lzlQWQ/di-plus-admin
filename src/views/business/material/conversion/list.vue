<template>
  <div class="product-catalog material-catalog" v-if="user.hasPermission('material:conversion:query')">
    <a-form class="query-form" :disabled="locked" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 200px" placeholder="换算名称 / 备注" />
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
      <a-form-item class="query-form-item"><QuickFilter module="materialConversion" :value="query.extensionFilter" @apply="value => { query.extensionFilter = value; search(); }" /></a-form-item>
        </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="user.hasPermission('material:conversion:add')" type="primary" :disabled="locked" @click="create()">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button :disabled="locked || !list.current" @click="companyTools ? companyTools.detail(list.current?.id, () => list.open()) : list.open()">详情</a-button>
          <template v-if="user.hasPermission('material:conversion:disabled') && edit('disabledFlag')">
            <a-button :disabled="locked || !batchRows('disabled', false).length" @click="batch('disabled', false)">启用</a-button>
            <a-button :disabled="locked || !batchRows('disabled', true).length" @click="batch('disabled', true)">停用</a-button>
          </template>
          <a-button
            v-if="user.hasPermission('material:conversion:delete')"
            danger
            :disabled="locked || !batchRows('delete').length"
            @click="batch('delete')"
          >
            删除
          </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="materialConversion" :columns="columns" :rows="displayRows" />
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
          <DictLabel
            v-else-if="['purchaseUnitId', 'processUnitId'].includes(column.dataIndex)"
            use-id
            :dict-code="MATERIAL_UNIT"
            :data-value="text"
          /><span v-else-if="typeof text === 'boolean'">{{ text ? '是' : '否' }}</span>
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
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import DictLabel from '/@/components/support/dict-label/index.vue';
  import { MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { onMounted } from 'vue';
  import { useCatalogTable } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from '/@/views/business/material/conversion/form.vue';
  import { columns as baseColumns } from '/@/constants/business/material/conversion/conversion-const';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  const tableId = TABLE_ID_CONST.BUSINESS.MATERIAL_CONVERSION;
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
    edit,
    view,
    refresh,
  } = useCatalogTable('materialConversion', baseColumns);
  onMounted(refresh);
</script>
