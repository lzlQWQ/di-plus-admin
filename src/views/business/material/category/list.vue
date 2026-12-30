<template>
  <div class="product-catalog material-catalog" v-if="user.hasPermission('material:category:query')">
    <a-form class="query-form" :disabled="locked" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 200px" placeholder="分类编码 / 名称" />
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
      <a-form-item class="query-form-item"><QuickFilter module="materialCategory" :value="query.extensionFilter" @apply="value => { query.extensionFilter = value; search(); }" /></a-form-item>
        </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="user.hasPermission('material:category:add')" type="primary" :disabled="locked" @click="create()">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <ArchiveImport
            v-if="user.hasPermission('material:category:import')"
            target="materialCategory"
            :disabled="locked"
            @success="requestRefresh"
          />
          <a-button :disabled="locked || !list.single" @click="list.single && (companyTools ? companyTools.detail(list.single.id, () => list.open(list.single)) : list.open(list.single))">详情</a-button>
          <a-button
            v-if="user.hasPermission('material:category:add') && edit('parentId')"
            :disabled="locked || !list.single || !!list.single.disabledFlag"
            :title="list.single?.disabledFlag ? '停用的分类不能新增下级' : undefined"
            @click="create({ parentId: list.single?.id, kindId: list.single?.kindId })"
            >新增下级</a-button
          >
          <template v-if="user.hasPermission('material:category:reorder') && user.hasPermission('material:category:update') && edit('sortOrder') && view('parentId')">
            <a-button :disabled="locked || !list.single || headerActive || !!query.keyword || query.disabledFlag != null || !!query.extensionFilter" @click="perform(list.single, 'up')">上移</a-button>
            <a-button :disabled="locked || !list.single || headerActive || !!query.keyword || query.disabledFlag != null || !!query.extensionFilter" @click="perform(list.single, 'down')">下移</a-button>
          </template>
          <template v-if="user.hasPermission('material:category:disabled') && edit('disabledFlag')">
            <a-button :disabled="locked || !batchRows('disabled', false).length" @click="batch('disabled', false)">启用</a-button>
            <a-button :disabled="locked || !batchRows('disabled', true).length" @click="batch('disabled', true)">停用</a-button>
          </template>
          <a-button
            v-if="user.hasPermission('material:category:delete')"
            danger
            :disabled="locked || !batchRows('delete').length"
            @click="batch('delete')"
          >
            删除
          </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="materialCategory" :columns="columns" :rows="displayRows" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :key="signature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="requestRefresh"
            @columns-state="referenceSettingsChanged"
            @update:model-value="changeColumns"
          />
        </div>
      </div>

      <a-alert v-if="failed" type="error" show-icon message="加载失败，请刷新重试" />
      <RecordTable
        v-else
        :columns="personalListColumns"
        :data-source="displayRows"
        default-expand-all-rows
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
          <DictLabel v-else-if="column.dataIndex === 'kindId'" use-id :dict-code="MATERIAL_KIND" :data-value="text" /><span
            v-else-if="typeof text === 'boolean'"
            >{{ text ? '是' : '否' }}</span
          >
        </template>
      </RecordTable>
      <div class="query-table-page" v-if="!failed">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <span>共 {{ total }} 条</span>
      </div>
    </a-card>
    <CatalogForm ref="form" :navigation="list.navigation" @reload-list="saved" />
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import type { MaterialCategoryVO } from '/@/api/business/material/category/category-model';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import ArchiveImport from '/@/components/business/product/archive-import.vue';
  import DictLabel from '/@/components/support/dict-label/index.vue';
  import { MATERIAL_KIND } from '/@/constants/support/dict-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { computed, onMounted } from 'vue';
  import { useCatalogTable } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from '/@/views/business/material/category/form.vue';
  import { columns as baseColumns } from '/@/constants/business/material/category/category-const';

  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  const tableId = TABLE_ID_CONST.BUSINESS.MATERIAL_CATEGORY;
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

    edit,
    view,
    refresh,
  } = useCatalogTable('materialCategory', baseColumns, true);
  // displayRows 为筛选后的树，父项可能已被数据范围过滤。只取当前可见的父级和真实 parentId。
  type CategoryRow = Pick<MaterialCategoryVO, 'id' | 'parentId'> & { children?: CategoryRow[] };
  const treeRows = computed(() => {
    const rows: CategoryRow[] = [...displayRows.value];
    for (const row of rows) if (row.children) rows.push(...row.children);
    return rows;
  });
  const visibleIds = computed(() => new Set(treeRows.value.map((row) => row.id)));
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => displayColumns.value,
  );
  const parentFields = useReferenceFields<CategoryRow>({
    source: 'materialCategory',
    slot: 'materialParentCategory',
    label: '上级分类现值',
    rows: () => treeRows.value,
    id: (row) => row.parentId && visibleIds.value.has(row.parentId) ? row.parentId : undefined,
    enabled: () => user.permissionsReady && user.hasPermission('material:category:query') && !failed.value &&
      view('parentId') && ((view('code') && referenceVisible('code')) || (view('name') && referenceVisible('name'))),
  });
  const displayColumns = computed(() => [
    ...(companyTools.value?.arranged ?? columns.value),
    ...parentFields.columns.value.map((column) => ({ ...column, headerQuery: 'resize' as const })),
  ]);
  onMounted(refresh);
</script>
