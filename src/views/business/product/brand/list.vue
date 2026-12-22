<template>
  <div class="product-catalog" v-if="user.hasPermission('product:brand:query')">
    <a-form class="query-form" :model="query" @finish="search">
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
            <a-button @click="reset">
              <template #icon><ReloadOutlined /></template>
              重置
            </a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="user.hasPermission('product:brand:add')" type="primary" :disabled="busy" @click="form?.showModal()">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :key="signature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="refresh"
            @update:model-value="changeColumns"
          />
        </div>
      </div>

      <a-alert v-if="failed" type="error" show-icon message="加载失败，请刷新重试" />
      <a-table
        v-else
        :columns="columns"
        :data-source="rows"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="id"
        :custom-row="productRow"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ record, column }">
          <template v-if="column.dataIndex === 'operate'">
            <div class="table-operate">
              <a-button v-if="user.hasPermission('product:brand:update')" type="link" size="small" :disabled="busy" @click="form?.showModal(record)">
                编辑
              </a-button>
              <a-button
                v-if="user.hasPermission('product:brand:delete')"
                type="link"
                size="small"
                danger
                :disabled="busy"
                @click="confirm(record, 'delete')"
              >
                删除
              </a-button>
            </div>
          </template>
          <template v-else-if="column.dataIndex === 'disabledFlag'">
            <EnableSwitch
              v-if="typeof record.disabledFlag === 'boolean'"
              :value="record.disabledFlag ? ENABLE_STATUS_ENUM.DISABLED.value : ENABLE_STATUS_ENUM.ENABLED.value"
              :disabled="busy || !user.hasPermission('product:brand:disabled') || !edit('disabledFlag')"
              :confirm-message="'确定' + (record.disabledFlag ? '启用' : '停用') + '「' + label(record) + '」？'"
              @change="perform(record, 'disabled')"
            />
            <span v-else>—</span>
          </template>
        </template>
      </a-table>
      <div class="query-table-page" v-if="!failed">
        <a-pagination
          v-model:current="query.pageNum"
          v-model:page-size="query.pageSize"
          show-size-changer
          show-quick-jumper
          show-less-items
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :total="total"
          @change="refresh"
        />
      </div>
    </a-card>
    <CatalogForm ref="form" @reload-list="refresh" />
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import { useProductRow } from '/@/components/business/product/table-row';
  import { ref, onMounted } from 'vue';
  import { useCatalogTable, translationColumns } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from './form.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal, ENABLE_STATUS_ENUM } from '/@/constants/common-const';
  import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  const form = ref<InstanceType<typeof CatalogForm>>();
  const tableId = TABLE_ID_CONST.BUSINESS.PRODUCT_BRAND;
  const {
    query,
    refresh,
    search,
    reset,
    rows,
    loading,
    failed,
    columns,
    changeColumns,
    signature,
    confirm,
    busy,
    user,
    total,
    edit,
    label,
    perform,
    view,
  } = useCatalogTable('productBrand', [
    { title: '品牌编码', dataIndex: 'code', width: 150 },
    { title: '品牌名称', dataIndex: 'name', width: 185 },
    { title: '状态', dataIndex: 'disabledFlag', width: 100 },
    { title: '目标毛利率（%）', dataIndex: 'grossMarginRate', width: 176 },
    { title: '天心代码', dataIndex: 'tianxinCode', width: 150 },
    { title: '备注', dataIndex: 'remark', width: 250, ellipsis: true },
    ...translationColumns,
    { title: '操作', dataIndex: 'operate', width: 118, fixed: 'right' },
  ]);
  onMounted(refresh);
  const productRow = useProductRow(() => rows.value);
</script>
