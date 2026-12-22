<template>
  <div class="product-catalog" v-if="user.hasPermission('product:sizeGroup:query')">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 200px" placeholder="尺码编码 / 名称" />
        </a-form-item>
        <a-form-item v-if="!props.groupId && view('groupId')" label="尺码组" class="query-form-item">
          <CommonSelect
            :key="pickerKey"
            v-model:value="query.groupId"
            type="productSizeGroup"
            width="190px"
            placeholder="全部尺码组"
            @change="search"
          />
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
            v-if="user.hasPermission('product:sizeGroup:add')"
            type="primary"
            :disabled="busy"
            @click="form?.showModal(undefined, { groupId: query.groupId })"
          >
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
          <template v-else-if="column.dataIndex === 'groupId'">{{ names.get(text) || text || '—' }}</template>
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
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import { useProductRow } from '/@/components/business/product/table-row';
  import { ref, onMounted } from 'vue';
  import { useCatalogTable, useCatalogNames } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from './form.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal, ENABLE_STATUS_ENUM } from '/@/constants/common-const';
  import EnableSwitch from '/@/components/framework/enable-switch/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import type { Id } from '/@/types/id';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  const form = ref<InstanceType<typeof CatalogForm>>();
  const props = defineProps<{ groupId?: Id }>();
  const tableId = TABLE_ID_CONST.BUSINESS.PRODUCT_SIZE;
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
  } = useCatalogTable('productSize', [
    { title: '尺码编码', dataIndex: 'code', width: 150 },
    { title: '尺码名称', dataIndex: 'name', width: 185 },
    { title: '所属尺码组', dataIndex: 'groupId', width: 150 },
    { title: '尺码别名', dataIndex: 'aliasName', width: 150 },
    { title: '号型', dataIndex: 'sizeSpec', width: 150 },
    { title: '杯型', dataIndex: 'cupModel', width: 150 },
    { title: '排序号', dataIndex: 'sortOrder', width: 92 },
    { title: '状态', dataIndex: 'disabledFlag', width: 100 },
    { title: '型号 1', dataIndex: 'model1', width: 150 },
    { title: '型号 2', dataIndex: 'model2', width: 150 },
    { title: '型号 3', dataIndex: 'model3', width: 150 },
    { title: '型号 4', dataIndex: 'model4', width: 150 },
    { title: '操作', dataIndex: 'operate', width: 118, fixed: 'right' },
  ]);

  const { names, nameError, pickerKey, reload } = useCatalogNames('productSizeGroup', () => view('groupId'), refresh);
  function resetFilters() {
    query.groupId = props.groupId;
    reset();
  }
  query.groupId = props.groupId;
  onMounted(reload);
  const productRow = useProductRow(() => rows.value);
</script>
