<template>
  <div class="product-catalog" v-if="user.hasPermission('product:sizeGroup:query')">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 200px" placeholder="组编码 / 名称" />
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
          <a-button v-if="user.hasPermission('product:sizeGroup:add')" type="primary" :disabled="busy" @click="form?.showModal()">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button @click="showSizes()">
            <template #icon><OrderedListOutlined /></template>
            全部尺码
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
              <a-button v-if="user.canViewField('productSize', 'groupId')" type="link" size="small" @click="showSizes(record)">尺码</a-button>
              <a-button
                v-if="user.hasPermission('product:sizeGroup:update')"
                type="link"
                size="small"
                :disabled="busy"
                @click="form?.showModal(record)"
              >
                编辑
              </a-button>
              <a-button
                v-if="user.hasPermission('product:sizeGroup:delete')"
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
              :disabled="busy || !user.hasPermission('product:sizeGroup:disabled') || !edit('disabledFlag')"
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
    <a-drawer :title="active ? '组内尺码 · ' + label(active) : '全部尺码'" :open="manage" width="80%" destroy-on-close @close="manage = false">
      <SizeList v-if="manage" :key="active?.id" :group-id="active?.id" />
    </a-drawer>
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import { useProductRow } from '/@/components/business/product/table-row';
  import { ref, onMounted } from 'vue';
  import { useCatalogTable } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from './form.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal, ENABLE_STATUS_ENUM } from '/@/constants/common-const';
  import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import SizeList from './components/size/list.vue';
  import type { CatalogRow } from '/@/components/business/product/catalog';
  const form = ref<InstanceType<typeof CatalogForm>>();
  const tableId = TABLE_ID_CONST.BUSINESS.PRODUCT_SIZE_GROUP;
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
  } = useCatalogTable('productSizeGroup', [
    { title: '尺码组编码', dataIndex: 'code', width: 150 },
    { title: '尺码组名称', dataIndex: 'name', width: 185 },
    { title: '排序号', dataIndex: 'sortOrder', width: 92 },
    { title: '状态', dataIndex: 'disabledFlag', width: 100 },
    { title: '操作', dataIndex: 'operate', width: 170, fixed: 'right' },
  ]);
  const manage = ref(false);
  const active = ref<CatalogRow>();
  function showSizes(row?: CatalogRow) {
    if (!user.hasPermission('product:sizeGroup:query')) return;
    active.value = row;
    manage.value = true;
  }
  onMounted(refresh);
  const productRow = useProductRow(() => rows.value);
</script>
