<template>
  <div class="product-catalog" v-if="user.hasPermission('product:sizeGroup:query')">
    <a-form class="query-form" :disabled="locked" :model="query" @finish="search">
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
            <a-button @click="reset({ groupId: props.groupId })">
              <template #icon><ReloadOutlined /></template>
              重置
            </a-button>
          </a-space>
        </a-form-item>
      <a-form-item class="query-form-item"><QuickFilter module="productSize" :value="query.extensionFilter" @apply="value => { query.extensionFilter = value; search(); }" /></a-form-item>
        </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="user.hasPermission('product:sizeGroup:add')" type="primary" :disabled="locked" @click="create({ groupId: query.groupId })">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <ArchiveImport v-if="user.hasPermission('product:sizeGroup:import')" target="productSize" :disabled="locked" @success="refreshAll" />
          <a-button :disabled="locked || !list.single" @click="handleOpenDetail">详情</a-button>
          <template v-if="user.hasPermission('product:sizeGroup:disabled') && edit('disabledFlag')">
            <a-button :disabled="locked || !batchRows('disabled', false).length" @click="batch('disabled', false)">启用</a-button>
            <a-button :disabled="locked || !batchRows('disabled', true).length" @click="batch('disabled', true)">停用</a-button>
          </template>
          <a-button
            v-if="user.hasPermission('product:sizeGroup:delete')"
            danger
            :disabled="locked || !batchRows('delete').length"
            @click="batch('delete')"
          >
            删除
          </a-button>

          <DispatchPreview action="sizeSend" resource="productSize" :record="list.single" :disabled="locked || failed" />
          <CompanyTools :targets="list.targets" ref="companyTools" module="productSize" :columns="columns" :rows="displayRows" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :key="signature"
            :show-fullscreen="false"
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
        <template #bodyCell="{ column, text }">
          <template v-if="column.dataIndex === 'groupId'">{{ names.get(text) || text || '—' }}</template>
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
  import { computed, onMounted, watch } from 'vue';
  import { type CatalogRow, useCatalogTable, useCatalogNames } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from './form.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import type { Id } from '/@/types/id';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  const emit = defineEmits<{ filterActive: [active: boolean] }>();
  const props = defineProps<{ groupId?: Id }>();
  const tableId = TABLE_ID_CONST.BUSINESS.PRODUCT_SIZE;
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
    leave,
    refresh,
  } = useCatalogTable('productSize', [
    { title: '尺码编码', dataIndex: 'code', width: 150 },
    { title: '尺码名称', dataIndex: 'name', width: 185 },
    { title: '所属尺码组', dataIndex: 'groupId', width: 150 },
    { title: '客户编码', dataIndex: 'customerCode', width: 152, ellipsis: true },
    { title: '客户产品名称', dataIndex: 'customerProductName', width: 152, ellipsis: true },
    { title: '尺码别名', dataIndex: 'aliasName', width: 150 },
    { title: '号型', dataIndex: 'sizeSpec', width: 150 },
    { title: '杯型', dataIndex: 'cupModel', width: 150 },
    { title: '排序号', dataIndex: 'sortOrder', width: 92 },
    { title: '状态', dataIndex: 'disabledFlag', width: 100 },
    { title: '型号 1', dataIndex: 'model1', width: 150 },
    { title: '型号 2', dataIndex: 'model2', width: 150 },
    { title: '型号 3', dataIndex: 'model3', width: 150 },
    { title: '型号 4', dataIndex: 'model4', width: 150 },
  ]);
  const { names, nameError, pickerKey, reload } = useCatalogNames('productSizeGroup', () => view('groupId'), refresh);
  async function refreshAll() {
    if (await leave()) reload();
  }
  query.groupId = props.groupId;
  watch(() => !!query.keyword || query.disabledFlag != null, (active) => emit('filterActive', active));
  defineExpose({ locked, editing: computed(() => !!form.value?.open) });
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
  const { columns: referenceColumns } = useReferenceFields<Pick<CatalogRow, 'id' | 'groupId'>>({
    source: 'productSizeGroup', label: '尺码组', slot: 'groupId',
    rows: () => displayRows.value, id: (row) => row.groupId,
    enabled: () => user.permissionsReady && user.hasPermission('product:sizeGroup:query') && view('groupId') && referenceVisible('groupId') && !loading.value && !failed.value,
  });
</script>
