<template>
  <div class="product-catalog" v-if="user.hasPermission('product:color:query')">
    <a-form class="query-form" :model="query" @finish="search">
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
            <a-button @click="resetFilters">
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
          <a-button
            v-if="user.hasPermission('product:color:add')"
            type="primary"
            :disabled="busy"
            @click="form?.showModal(undefined, { categoryId: query.categoryId })"
          >
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button @click="manage = true">
            <template #icon><ApartmentOutlined /></template>
            分类管理
          </a-button>
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :key="signature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="reload"
            @update:model-value="changeColumns"
          />
        </div>
      </div>
      <a-alert v-if="nameError" type="error" show-icon message="关联档案加载失败，请点击刷新" />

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
        <template #bodyCell="{ record, column, text }">
          <template v-if="column.dataIndex === 'operate'">
            <div class="table-operate">
              <a-button
                v-if="user.hasPermission('product:color:approve') && edit('approvedFlag') && typeof record.approvedFlag === 'boolean'"
                type="link"
                size="small"
                :disabled="busy"
                @click="confirm(record, 'approve')"
              >
                {{ record.approvedFlag ? '撤审' : '审核' }}
              </a-button>
              <a-button
                v-if="user.hasPermission('product:color:update')"
                type="link"
                size="small"
                :disabled="busy || record.approvedFlag === true"
                :title="record.approvedFlag === true ? '请先撤销审核' : undefined"
                @click="form?.showModal(record)"
              >
                编辑
              </a-button>
              <a-button
                v-if="user.hasPermission('product:color:delete')"
                type="link"
                size="small"
                danger
                :disabled="busy || record.approvedFlag === true"
                @click="confirm(record, 'delete')"
              >
                删除
              </a-button>
            </div>
          </template>
          <template v-else-if="column.dataIndex === 'categoryId'">{{ names.get(text) || text || '—' }}</template>
          <template v-else-if="column.dataIndex === 'approvedFlag'">
            <a-tag v-if="typeof text === 'boolean'" :color="text ? 'success' : 'default'">{{ text ? '已审核' : '未审核' }}</a-tag>
            <span v-else>—</span>
          </template>
          <template v-else-if="column.dataIndex === 'commonFlag'">{{ text === true ? '是' : text === false ? '否' : '—' }}</template>
          <template v-else-if="column.dataIndex === 'imageFileId'">
            <FilePreview v-if="record.imageFile && view('imageFileId')" :file-list="[record.imageFile]" type="image" :width="42" />
            <span v-else>—</span>
          </template>
          <template v-else-if="column.dataIndex === 'disabledFlag'">
            <EnableSwitch
              v-if="typeof record.disabledFlag === 'boolean'"
              :value="record.disabledFlag ? ENABLE_STATUS_ENUM.DISABLED.value : ENABLE_STATUS_ENUM.ENABLED.value"
              :disabled="busy || !user.hasPermission('product:color:disabled') || !edit('disabledFlag')"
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
    <a-drawer
      title="颜色分类"
      :open="manage"
      width="80%"
      destroy-on-close
      @close="
        manage = false;
        reload();
      "
    >
      <CategoryList color />
    </a-drawer>
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import { useProductRow } from '/@/components/business/product/table-row';
  import { ref, onMounted } from 'vue';
  import { useCatalogTable, translationColumns, useCatalogNames } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from './form.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal, ENABLE_STATUS_ENUM } from '/@/constants/common-const';
  import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import CategoryList from '../category/list.vue';
  const form = ref<InstanceType<typeof CatalogForm>>();
  const tableId = TABLE_ID_CONST.BUSINESS.PRODUCT_COLOR;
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
    { title: '审核人 ID', dataIndex: 'approvedBy', width: 210 },
    { title: '审核时间', dataIndex: 'approvedTime', width: 190 },
    ...translationColumns,
    { title: '操作', dataIndex: 'operate', width: 184, fixed: 'right' },
  ]);

  const { names, nameError, pickerKey, reload } = useCatalogNames('productColorCategory', () => view('categoryId'), refresh);
  function resetFilters() {
    query.categoryId = undefined;
    reset();
  }
  const manage = ref(false);
  onMounted(reload);
  const productRow = useProductRow(() => rows.value);
</script>
