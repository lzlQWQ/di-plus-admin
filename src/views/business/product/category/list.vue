<template>
  <div class="product-catalog" v-if="user.hasPermission(color ? 'product:color:query' : 'product:category:query')">
    <a-form class="query-form" :disabled="locked" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 200px" placeholder="分类编码 / 名称" />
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
      <a-form-item class="query-form-item"><QuickFilter :module="color?'productColorCategory':'productCategory'" :value="query.extensionFilter" @apply="value => { query.extensionFilter = value; search(); }" /></a-form-item>
        </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button
            v-if="user.hasPermission(color ? 'product:color:add' : 'product:category:add')"
            type="primary"
            :disabled="locked"
            @click="create()"
          >
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <ArchiveImport
            v-if="user.hasPermission(color ? 'product:color:import' : 'product:category:import')"
            :target="color ? 'productColorCategory' : 'productCategory'"
            :disabled="locked"
            @success="requestRefresh"
          />
          <a-button :disabled="locked || !list.single" @click="handleOpenDetail">详情</a-button>
          <a-button
            v-if="user.hasPermission(color ? 'product:color:add' : 'product:category:add') && edit('parentId')"
            :disabled="locked || !list.single"
            @click="list.single && create({ parentId: list.single.id })"
          >
            新增下级
          </a-button>
          <template v-if="user.hasPermission(color ? 'product:color:update' : 'product:category:update') && edit('sortOrder')">
            <a-button :disabled="locked || !list.single || !!query.keyword || headerActive" @click="perform(list.single, 'up')">上移</a-button>
            <a-button :disabled="locked || !list.single || !!query.keyword || headerActive" @click="perform(list.single, 'down')">下移</a-button>
          </template>
          <a-button v-if="view('parentId')" @click="toggleTree">{{ expanded ? '全部收起' : '全部展开' }}</a-button>
          <a-button
            v-if="user.hasPermission(color ? 'product:color:delete' : 'product:category:delete')"
            danger
            :disabled="locked || !batchRows('delete').length"
            @click="batch('delete')"
          >
            删除
          </a-button>

          <DispatchPreview v-if="!color" action="categorySync" resource="productCategory" :record="list.single" :disabled="locked || failed" />
          <DispatchPreview v-if="!color" action="categorySend" resource="productCategory" :record="list.single" :disabled="locked || failed" />
          <DispatchPreview v-if="color" action="colorcategorySend" resource="productColorCategory" :record="list.single" :disabled="locked || failed" />
          <CompanyTools :targets="list.targets" ref="companyTools" :module="color?'productColorCategory':'productCategory'" :columns="columns" :rows="displayRows" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :key="signature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="requestRefresh"
            @update:model-value="changeColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>

      <a-alert v-if="failed" type="error" show-icon message="加载失败，请刷新重试" />
      <RecordTable
        v-else
        :columns="personalListColumns"
        :data-source="displayRows"
        :expanded-row-keys="manualKeys ?? expandedKeys"
        @expanded-rows-change="manualKeys = $event"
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
          <template v-if="column.dataIndex === 'threadFlag' || column.dataIndex === 'customized'">{{ text === true ? '是' : text === false ? '否' : '—' }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page" v-if="!failed">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <span>共 {{ total }} 条</span>
      </div>
    </a-card>
    <CatalogForm ref="form" :navigation="list.navigation" @reload-list="saved" :color="color" />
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
  import { ref, onMounted, computed } from 'vue';
  import { useCatalogTable, translationColumns } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from './form.vue';
  const props = defineProps<{ color?: boolean }>();
  const tableId = props.color ? TABLE_ID_CONST.BUSINESS.PRODUCT_COLOR_CATEGORY : TABLE_ID_CONST.BUSINESS.PRODUCT_CATEGORY;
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
    perform,
    headerActive,
    rows,
    edit,
    view,
    refresh,
  } = useCatalogTable(
    props.color ? 'productColorCategory' : 'productCategory',
    [
      { title: '分类名称', dataIndex: 'name', width: 230 },
      { title: '分类编码', dataIndex: 'code', width: 150 },
      { title: '排序号', dataIndex: 'sortOrder', width: 92 },
      props.color ? { title: '线色分类', dataIndex: 'threadFlag', width: 98 } : { title: '备注', dataIndex: 'remark', width: 250, ellipsis: true },
      ...(!props.color ? [
        { title: '英文简称', dataIndex: 'nameEnAbbr' as const, width: 152, ellipsis: true },
        { title: '行业编码', dataIndex: 'industryCode' as const, width: 152, ellipsis: true },
        { title: '执行标准', dataIndex: 'standard' as const, width: 152, ellipsis: true },
        { title: '是否定制', dataIndex: 'customized' as const, width: 152, ellipsis: true },
      ] : []),
      ...(props.color ? [
        { title: '分类用途', dataIndex: 'categoryType' as const, width: 152, ellipsis: true },
      ] : []),
      ...translationColumns,
    ],
    true
  );
  const expanded = ref(true);
  const expandedKeys = computed(() => (expanded.value ? rows.value.map((r) => r.id) : []));
  const manualKeys = ref<string[]>();
  function toggleTree() {
    manualKeys.value = undefined;
    expanded.value = !expanded.value;
  }
  defineExpose({ locked, editing: computed(() => !!form.value?.open) });
  function handleOpenDetail() {
    const target = list.single;
    if (locked.value || !target) return;
    const open = () => list.open(target);
    return companyTools.value ? companyTools.value.detail(target.id, open) : open();
  }

  onMounted(refresh);

  // RecordTable 按树显示分类。取值时只展开当前可见树，不能漏掉非根层的父级。
  function categoryRows(nodes: typeof displayRows.value): { parentId?: string | null }[] {
    return nodes.flatMap((node) => {
      const children = (node as { children?: typeof displayRows.value }).children;
      return children?.length ? [node, ...categoryRows(children)] : [node];
    });
  }
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => [...(companyTools.value?.arranged ?? columns.value), ...referenceColumns.value],
  );
  const { columns: referenceColumns } = useReferenceFields({
    source: props.color ? 'productColorCategory' : 'productCategory', label: '上级分类', slot: 'parentId',
    rows: () => categoryRows(displayRows.value), id: (row) => row.parentId === '0' ? undefined : row.parentId,
    enabled: () => user.permissionsReady && user.hasPermission(props.color ? 'product:color:query' : 'product:category:query') && view('parentId') && referenceVisible('code', 'name') && !loading.value && !failed.value,
  });
</script>
