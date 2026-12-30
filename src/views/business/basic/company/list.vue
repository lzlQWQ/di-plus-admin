<template>
  <div class="product-catalog material-catalog" v-if="user.hasPermission('basic:company:query')">
    <a-form class="query-form" :disabled="locked" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 200px" placeholder="编码 / 公司名称 / 简称" />
        </a-form-item>
        <a-form-item v-if="view('bankName')" label="开户行" class="query-form-item">
          <a-input v-model:value.trim="query.bankName" allow-clear placeholder="银行 / 支行" style="width: 180px" />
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
      <a-form-item class="query-form-item"><QuickFilter module="basicCompany" :value="query.extensionFilter" @apply="value => { query.extensionFilter = value; search(); }" /></a-form-item>
        </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="user.hasPermission('basic:company:add')" type="primary" :disabled="locked" @click="create()">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button :disabled="locked || !list.single" @click="list.single && (companyTools ? companyTools.detail(list.single.id, () => list.open(list.single)) : list.open(list.single))">详情</a-button>
          <ArchiveImport v-if="user.hasPermission('basic:company:import')" target="basicCompany" :disabled="locked" @success="requestRefresh" />
          <a-button v-if="user.hasPermission('basic:company:export')" :disabled="locked" @click="basicCompanyApi.exportRows(appliedQuery())"
            >导出</a-button
          >
          <a-button
            v-if="user.hasPermission('support:dataChangeLog:query')"
            :disabled="locked || !list.single"
            @click="
              list.single &&
                router.push({
                  path: '/support/data-change-log/list',
                  query: { businessType: String(DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.BASIC_COMPANY.value), targetDataId: list.single.id },
                })
            "
            >变更记录</a-button
          >
          <template v-if="user.hasPermission('basic:company:disabled') && edit('disabledFlag')">
            <a-button :disabled="locked || !batchRows('disabled', false).length" @click="batch('disabled', false)">启用</a-button>
            <a-button :disabled="locked || !batchRows('disabled', true).length" @click="batch('disabled', true)">停用</a-button>
          </template>
          <a-button
            v-if="user.hasPermission('basic:company:delete')"
            danger
            :disabled="locked || !batchRows('delete').length"
            @click="batch('delete')"
          >
            删除
          </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="basicCompany" :columns="columns" :rows="displayRows" />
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
          <template v-if="column.dataIndex === 'multipleVouchers'">{{ text ? '多张' : '单张' }}</template>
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
  import { useArchiveTable } from '/@/components/business/basic/archive-reference';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { basicCompanyApi } from '/@/api/business/basic/company/company-api';
  import ArchiveImport from '/@/components/business/product/archive-import.vue';
  import { useRouter } from 'vue-router';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { onMounted } from 'vue';
  import { useCatalogTable, type CatalogRow } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import CatalogForm from './form.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  const router = useRouter();
  const tableId = TABLE_ID_CONST.BUSINESS.BASIC_COMPANY;
  const {
    appliedQuery,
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
  } = useCatalogTable('basicCompany', [
    { title: '公司编码', dataIndex: 'code', width: 155, ellipsis: true },
    { title: '公司名称', dataIndex: 'name', width: 260, ellipsis: true },
    { title: '简称', dataIndex: 'shortName', width: 155, ellipsis: true },
    { title: '状态', dataIndex: 'disabledFlag', width: 112 },
    { title: '联系人', dataIndex: 'linkName', width: 155, ellipsis: true },
    { title: '联系电话', dataIndex: 'linkTel', width: 155, ellipsis: true },
    { title: '公司地址', dataIndex: 'companyAddress', width: 240, ellipsis: true },
    { title: '本位币', dataIndex: 'currencyName', width: 195 },
    { title: '委外结算币种', dataIndex: 'settleCurrencyName', width: 195 },
    { title: '凭证方式', dataIndex: 'multipleVouchers', width: 112 },
    { title: '税号', dataIndex: 'taxNo', width: 155, ellipsis: true },
    { title: '开户银行', dataIndex: 'bankName', width: 155, ellipsis: true },
    { title: '银行账号', dataIndex: 'bankAccount', width: 155, ellipsis: true },
    { title: '开户地址', dataIndex: 'bankAddress', width: 240, ellipsis: true },
    { title: '英文名', dataIndex: 'nameEn', width: 155, ellipsis: true },
    { title: '繁体中文名', dataIndex: 'nameTw', width: 155, ellipsis: true },
    { title: '日文名', dataIndex: 'nameJa', width: 155, ellipsis: true },
    { title: '越南语名', dataIndex: 'nameVi', width: 155, ellipsis: true },
  ]);
  onMounted(refresh);

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => archiveColumns.value,
  );
  const archiveColumns = useArchiveTable<Pick<CatalogRow, 'id' | 'currencyId' | 'settleCurrencyId'>>(
    () => companyTools.value?.arranged ?? columns.value,
    () => displayRows.value,
    [
      {
        source: 'basicCurrency', label: '本位币', slot: 'currency', ids: (row) => row.currencyId,
        enabled: () => !loading.value && !failed.value && user.hasPermission('basic:company:query') && ['code', 'name'].every((field) => user.canViewField('basicCurrency', field)) &&
          view('currencyId') &&
          referenceVisible('currencyName'),
      },
      {
        source: 'basicCurrency', label: '委外结算币种', slot: 'settleCurrency', ids: (row) => row.settleCurrencyId,
        enabled: () => !loading.value && !failed.value && user.hasPermission('basic:company:query') && ['code', 'name'].every((field) => user.canViewField('basicCurrency', field)) &&
          view('settleCurrencyId') &&
          referenceVisible('settleCurrencyName'),
      },
    ]
  );
</script>
