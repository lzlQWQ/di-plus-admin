<template>
  <div v-if="can('query')" class="product-catalog material-catalog">
    <a-form class="query-form" :disabled="locked" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('name')" class="query-form-item" label="规则名称">
          <a-input v-model:value.trim="query.keyword" allow-clear placeholder="输入规则名称" style="width: 176px" />
        </a-form-item>
        <a-form-item v-if="view('business')" class="query-form-item" label="业务类型">
          <EnumSelect
            enum-name="WAREHOUSE_BUSINESS_ENUM"
            :filter-option="matchWarehouseBusiness"
            v-model:value="query.business"
            width="164px"
            placeholder="全部业务"
            @change="search"
          />
        </a-form-item>
        <a-form-item v-if="view('warehouseId')" class="query-form-item" label="仓库">
          <CommonSelect
            type="ruleWarehouse"
            :params="filterParams"
            v-model:value="query.warehouseId"
            remote-search
            width="192px"
            placeholder="全部仓库"
            @change="search"
          />
        </a-form-item>
        <a-form-item v-if="view('disabledFlag')" class="query-form-item" label="状态">
          <BooleanSelect v-model:value="query.disabledFlag" true-label="停用" false-label="启用" placeholder="全部" @change="search" />
        </a-form-item>
        <template v-if="expanded">
          <a-form-item v-if="view('departmentId')" class="query-form-item" label="部门">
            <CommonSelect
              type="ruleDepartment"
              :params="filterParams"
              v-model:value="query.departmentId"
              remote-search
              width="176px"
              placeholder="全部部门"
              @change="search"
            />
          </a-form-item>
          <a-form-item v-if="view('categoryId')" class="query-form-item" label="物料分类">
            <CommonSelect
              type="ruleCategory"
              :params="filterParams"
              v-model:value="query.categoryId"
              remote-search
              width="176px"
              placeholder="全部分类"
              @change="search"
            />
          </a-form-item>
        </template>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit"
              ><template #icon><SearchOutlined /></template>查询</a-button
            >
            <a-button @click="reset()"
              ><template #icon><ReloadOutlined /></template>重置</a-button
            >
            <a-button v-if="view('departmentId') || view('categoryId')" type="link" :aria-expanded="expanded" @click="expanded = !expanded">
              {{ expanded ? '收起' : '更多筛选' }}{{ !expanded && (query.departmentId || query.categoryId) ? '（已应用）' : '' }}
            </a-button>
            <QuickFilter module="basicWarehouseRule" :value="query.extensionFilter" @apply="applyFilter" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="locked" @click="create({ business: query.business })">
            <template #icon><PlusOutlined /></template>新建
          </a-button>
          <a-button :disabled="locked || !target" @click="detail">详情</a-button>
          <a-button v-if="can('add')" :disabled="locked || copying || !target" @click="copyRule">复制新增</a-button>
          <a-button v-if="canImport" :disabled="locked" @click="importer?.open()">导入</a-button>
          <a-button v-if="can('export')" v-privilege="'basic:warehouseRule:export'" :disabled="locked" :loading="exporting" @click="exportRows"
            >导出</a-button
          >
          <a-button v-if="user.hasPermission('support:dataChangeLog:query')" :disabled="locked || !target" @click="showLog">变更记录</a-button>
          <a-button
            v-if="can('enable') && edit('disabledFlag')"
            :disabled="locked || !batchRows('disabled', false).length"
            @click="batch('disabled', false)"
          >
            启用
          </a-button>
          <a-button
            v-if="can('disable') && edit('disabledFlag')"
            :disabled="locked || !batchRows('disabled', true).length"
            @click="batch('disabled', true)"
          >
            停用
          </a-button>
          <a-button v-if="can('delete')" danger :disabled="locked || !batchRows('delete').length" @click="batch('delete')">删除</a-button>
          <CompanyTools ref="companyTools" module="basicWarehouseRule" :columns="columns" :rows="displayRows" :targets="list.targets" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :key="signature"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.BASIC_WAREHOUSE_RULE"
            :refresh="requestRefresh"
            @update:model-value="changeColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="加载失败，请刷新重试" />
      <RecordTable
        v-else
        empty-hint="默认仓库按业务类型、适用部门和物料分类匹配。"
        :columns="personalListColumns"
        :data-source="displayRows"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 'max-content' }"
        row-key="id"
        v-bind="list.table"
        size="small"
        bordered
        :query="query"
        @query-change="search"
      >
        <template #bodyCell="{ column, text }">
          <template v-if="column.dataIndex === 'business'">{{ businessLabel(text) }}</template>
          <template v-else-if="column.dataIndex === 'disabledFlag'">
            <a-tag v-if="typeof text === 'boolean'" :color="text ? 'default' : 'success'">{{ text ? '停用' : '启用' }}</a-tag>
            <span v-else>—</span>
          </template>
        </template>
      </RecordTable>
      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :total="total"
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="pageChange"
        />
      </div>
    </a-card>
    <WarehouseRuleForm ref="form" :navigation="list.navigation" @reload-list="saved" />
    <ExcelImport v-if="canImport" ref="importer" title="默认仓库规则导入" :api="importRules" :columns="importColumns" @success="requestRefresh">
      <template #editor="{ value, disabled, update }">
        <a-textarea
          :value="value"
          :disabled="disabled"
          :auto-size="{ minRows: 2, maxRows: 6 }"
          placeholder="每行填写 字段名|值"
          @update:value="update"
        />
        <span v-if="!disabled">每行一个字段，多选值以 \n 分隔</span>
      </template>
    </ExcelImport>
  </div>
  <a-result v-else status="403" title="请检查默认仓库规则查询权限" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useArchiveTable } from '/@/components/business/basic/archive-reference';
  import { computed, defineAsyncComponent, onMounted, ref, shallowRef } from 'vue';
  import { useRouter } from 'vue-router';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { importRules, warehouseRuleApi } from '/@/api/business/basic/warehouse-rule/warehouse-rule-api';
  import type { RuleInput, RuleImportRow } from '/@/api/business/basic/warehouse-rule/warehouse-rule-model';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';
  import { ruleFields, WAREHOUSE_BUSINESS_ENUM, matchWarehouseBusiness } from '/@/constants/business/basic/warehouse-rule/warehouse-rule-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { useCatalogTable, type CatalogRow } from '/@/components/business/product/catalog';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import WarehouseRuleForm from './form.vue';

  const CompanyTools = defineAsyncComponent(() => import('/@/components/business/design/company-tools.vue'));
  const companyTools = shallowRef<InstanceType<typeof CompanyTools>>();
  const importer = ref<{ open(): void }>();
  const expanded = ref(false);
  const filterParams = { filter: true };
  const router = useRouter();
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
    can,
    refresh,
  } = useCatalogTable('basicWarehouseRule', [
    { title: '规则名称', dataIndex: 'name', width: 204, ellipsis: true },
    { title: '业务类型', dataIndex: 'business', width: 166 },
    { title: '默认仓库', dataIndex: 'warehouseName', width: 218, ellipsis: true },
    { title: '适用部门', dataIndex: 'departmentName', width: 168, ellipsis: true },
    { title: '物料分类', dataIndex: 'categoryName', width: 184, ellipsis: true },
    { title: '优先级', dataIndex: 'priority', width: 108 },
    { title: '状态', dataIndex: 'disabledFlag', width: 98 },
    { title: '备注', dataIndex: 'remark', width: 250, ellipsis: true },
  ]);
  const target = computed(() => (list.targets.length === 1 ? list.targets[0] : undefined));
  const mayCreate = (key: keyof RuleInput) => view(key) && user.canEditField('basicWarehouseRuleCreate', key);
  const canImport = computed(() => can('import') && can('add') && ruleFields.every(({ key, required }) => !required || mayCreate(key)));
  const importColumns = computed(() => {
    const columns: ExcelImportColumn<RuleImportRow>[] = ruleFields.filter(({ key }) => mayCreate(key)).map(({ field, title }) => ({ field, title }));
    if (companyTools.value?.hasCreateFields) columns.push({ field: 'extensions', title: '动态字段', editor: 'slot', width: 310 });
    return columns;
  });
  const copying = ref(false);
  const exporting = ref(false);

  onMounted(() => void refresh());
  function businessLabel(value?: string) {
    return Object.values(WAREHOUSE_BUSINESS_ENUM).find((item) => item.value === value)?.desc ?? '—';
  }
  function applyFilter(value?: string) {
    query.extensionFilter = value;
    void search();
  }
  function detail() {
    const row = target.value;
    if (!row || locked.value) return;
    const open = () => list.open(row);
    if (companyTools.value) companyTools.value.detail(row.id, open);
    else void open();
  }
  async function exportRows() {
    if (!can('export') || exporting.value || locked.value) return;
    exporting.value = true;
    try {
      await warehouseRuleApi.exportExcel(appliedQuery());
    } finally {
      exporting.value = false;
    }
  }
  function showLog() {
    if (target.value && user.hasPermission('support:dataChangeLog:query')) {
      router.push({
        path: '/support/data-change-log/list',
        query: { businessType: String(DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.BASIC_WAREHOUSE_RULE.value), targetDataId: target.value.id },
      });
    }
  }
  async function copyRule() {
    const row = target.value;
    if (!row || copying.value || locked.value || !can('add')) return;
    const session = captureSession();
    copying.value = true;
    try {
      const { data } = await warehouseRuleApi.queryDetail(row.id);
      if (!isCurrentSession(session) || target.value?.id !== row.id || !can('add') || !can('query')) return;
      if (data.id !== row.id) return;
      // 完整原记录用于核验关联可见性，编辑器只带入允许新增的字段。
      await create(data, true);
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      copying.value = false;
    }
  }

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => archiveColumns.value,
  );
  const archiveColumns = useArchiveTable<Pick<CatalogRow, 'id' | 'warehouseId' | 'categoryId'>>(
    () => companyTools.value?.arranged ?? columns.value,
    () => displayRows.value,
    [
      {
        source: 'basicWarehouse', label: '默认仓库', slot: 'warehouse', ids: (row) => row.warehouseId,
        enabled: () => !loading.value && !failed.value && can('query') &&
          view('warehouseId') &&
          referenceVisible('warehouseName'),
      },
      {
        source: 'materialCategory', label: '物料分类', slot: 'category', ids: (row) => row.categoryId,
        enabled: () => !loading.value && !failed.value && can('query') &&
          view('categoryId') &&
          referenceVisible('categoryName'),
      },
    ]
  );
</script>
