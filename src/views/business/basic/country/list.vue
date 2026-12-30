<template>
  <div class="product-catalog material-catalog" v-if="user.hasPermission('basic:country:query')">
    <a-form class="query-form" :disabled="locked" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 200px" placeholder="名称 / 简称 / 产地证号码" />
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
      <a-form-item class="query-form-item"><QuickFilter module="basicCountry" :value="query.extensionFilter" @apply="value => { query.extensionFilter = value; search(); }" /></a-form-item>
        </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button
            v-if="user.hasPermission('basic:country:add') && view('name') && edit('parentId')"
            type="primary"
            :disabled="locked || !list.single"
            @click="list.single && create({ parentId: list.single.id })"
          >
            <template #icon><PlusOutlined /></template>新增下级
          </a-button>
          <a-button
            v-if="user.hasPermission('basic:country:update') && edit('parentId')"
            :disabled="locked || !list.single || list.single.id === '1'"
            @click="list.single && list.open(list.single)"
            >调整上级</a-button
          >
          <template v-if="user.hasPermission('basic:country:update') && edit('sortOrder') && view('parentId')">
            <a-button
              :disabled="locked || !list.single || list.single.id === '1' || !!query.keyword || headerActive"
              @click="perform(list.single, 'up')"
              >上移</a-button
            >
            <a-button
              :disabled="locked || !list.single || list.single.id === '1' || !!query.keyword || headerActive"
              @click="perform(list.single, 'down')"
              >下移</a-button
            >
          </template>
          <a-button v-if="view('parentId')" @click="toggleTree">{{ expanded ? '全部收起' : '全部展开' }}</a-button>
          <a-button :disabled="locked || !list.single" @click="list.single && (companyTools ? companyTools.detail(list.single.id, () => list.open(list.single)) : list.open(list.single))">详情</a-button>
          <a-button v-if="user.hasPermission('basic:country:export')" :disabled="locked" @click="basicCountryApi.exportRows(appliedQuery())"
            >导出</a-button
          >
          <a-button
            v-if="user.hasPermission('support:dataChangeLog:query')"
            :disabled="locked || !list.single"
            @click="
              list.single &&
                router.push({
                  path: '/support/data-change-log/list',
                  query: { businessType: String(DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.BASIC_COUNTRY.value), targetDataId: list.single.id },
                })
            "
            >变更记录</a-button
          >
          <a-button
            v-if="user.hasPermission('basic:country:delete')"
            danger
            :disabled="locked || !batchRows('delete').length"
            @click="batch('delete')"
          >
            删除
          </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="basicCountry" :columns="columns" :rows="displayRows" />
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
  import { expandedArchiveRows, useArchiveTable } from '/@/components/business/basic/archive-reference';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { basicCountryApi } from '/@/api/business/basic/country/country-api';
  import { useRouter } from 'vue-router';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { onMounted, ref, computed, nextTick } from 'vue';
  import { useCatalogTable, type CatalogRow } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from './form.vue';
  const router = useRouter();
  const tableId = TABLE_ID_CONST.BUSINESS.BASIC_COUNTRY;
  const {
    appliedQuery,
    query,
    search: runSearch,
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
    rows,
    perform,
    headerActive,
    edit,
    view,
    refresh,
  } = useCatalogTable(
    'basicCountry',
    [
      { title: '国家地区名称', dataIndex: 'name', width: 260, ellipsis: true },
      { title: '简称（短码）', dataIndex: 'shortCode', width: 155, ellipsis: true },
      { title: '英文名称', dataIndex: 'enName', width: 240, ellipsis: true },
      { title: '排序号', dataIndex: 'sortOrder', width: 155 },
      { title: '产地证名称', dataIndex: 'gspFormName', width: 240, ellipsis: true },
      { title: '产地证号码', dataIndex: 'gspFormNo', width: 155, ellipsis: true },
      { title: '分类标识', dataIndex: 'categoryIdentification', width: 155, ellipsis: true },
      { title: '吊牌类别', dataIndex: 'tagCategory', width: 155, ellipsis: true },
      { title: '主唛', dataIndex: 'mainLabel', width: 155, ellipsis: true },
      { title: '洗水唛', dataIndex: 'washedLabel', width: 155, ellipsis: true },
      { title: '尺码唛', dataIndex: 'sizeLabel', width: 155, ellipsis: true },
      { title: '吊牌', dataIndex: 'listingLabel', width: 155, ellipsis: true },
      { title: '英文名', dataIndex: 'nameEn', width: 155, ellipsis: true },
      { title: '繁体中文名', dataIndex: 'nameTw', width: 155, ellipsis: true },
      { title: '日文名', dataIndex: 'nameJa', width: 155, ellipsis: true },
      { title: '越南语名', dataIndex: 'nameVi', width: 155, ellipsis: true },
    ],
    true
  );
  const expanded = ref(true);
  const expandedKeys = computed(() => (expanded.value ? rows.value.map((r) => r.id) : []));
  const manualKeys = ref<string[]>();
  let lastTerm = '';
  let matchIndex = -1;
  async function search() {
    await runSearch();
    if (query.keyword || headerActive.value) {
      manualKeys.value = undefined;
      expanded.value = true;
      const term = query.keyword?.trim().toLowerCase();
      if (!term) return;
      const hits = rows.value.filter((row) =>
        [
          row.name,
          row.shortCode,
          row.enName,
          row.gspFormNo,
          row.gspFormName,
          row.nameEn,
          row.nameTw,
          row.nameJa,
          row.nameVi,
          row.categoryIdentification,
        ].some((value) => value?.toLowerCase().includes(term))
      );
      if (!hits.length) return;
      matchIndex = lastTerm === term ? (matchIndex + 1) % hits.length : 0;
      lastTerm = term;
      const id = hits[matchIndex].id;
      list.locate(id);
      await nextTick();
      document.querySelector<HTMLElement>('[data-row-key="' + id + '"]')?.scrollIntoView({ block: 'nearest' });
    }
  }
  function toggleTree() {
    manualKeys.value = undefined;
    expanded.value = !expanded.value;
  }

  onMounted(refresh);

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => archiveColumns.value,
  );
  const archiveColumns = useArchiveTable<Pick<CatalogRow, 'id' | 'parentId'>>(
    () => companyTools.value?.arranged ?? columns.value,
    () => expandedArchiveRows<Pick<CatalogRow, 'id' | 'parentId'>>(displayRows.value, manualKeys.value ?? expandedKeys.value),
    [
      {
        source: 'basicCountry', label: '上级地区', slot: 'parentCountry', ids: (row) => row.parentId,
        enabled: () => !loading.value && !failed.value && user.hasPermission('basic:country:query') && view('parentId') && view('name') && referenceVisible('name'),
      },
    ]
  );
</script>
