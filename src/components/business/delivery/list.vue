<template>
  <div class="product-catalog material-catalog" v-if="can('query') && ownerVisible" :class="{ 'delivery-embedded': supplierId }">
    <CategoryTreeSelect
      v-if="resource === 'basicTrade' && view('parentId') && wide"
      v-model:value="query.parentId"
      sidebar="港口与进出口费用"
      trade
      :disabled="locked"
      @change="search"
    />
    <CategoryTreeSelect
      v-if="resource === 'basicDeliveryCompany' && view('categoryId') && categoryVisible && wide"
      sidebar="送货公司分类"
      delivery
      v-model:value="query.categoryId"
      :disabled="locked"
      @change="search"
    />
    <a-form class="query-form" :disabled="locked" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" allow-clear style="width: 200px" :placeholder="definition.keyword" />
        </a-form-item>
        <a-form-item v-if="resource === 'partnerSupplierAddress' && !supplierId" label="供应商" class="query-form-item">
          <CommonSelect type="deliverySupplier" v-model:value="query.supplierId" width="224px" placeholder="编码 / 供应商名称" @change="search" />
        </a-form-item>
        <a-form-item v-if="resource === 'basicDeliveryCompany' && view('categoryId') && categoryVisible && !wide" label="公司分类" class="query-form-item">
          <CategoryTreeSelect delivery v-model:value="query.categoryId" width="188px" placeholder="全部分类" @change="search" />
        </a-form-item>
        <a-form-item v-if="resource === 'basicCovenant' && view('covenantType')" label="适用单据" class="query-form-item">
          <a-select
            v-model:value="query.covenantType"
            placeholder="全部单据"
            allow-clear
            :options="covenantTypes"
            style="width: 144px"
            @change="search"
          />
        </a-form-item>
        <a-form-item v-if="resource === 'basicTrade' && view('parentId') && !wide" label="上级项目" class="query-form-item">
          <CategoryTreeSelect trade v-model:value="query.parentId" width="220px" placeholder="全部项目" @change="search" />
        </a-form-item>
        <a-form-item v-if="resource === 'basicDeliveryAddress' && view('defaultFlag')" label="默认地址" class="query-form-item">
          <BooleanSelect v-model:value="query.defaultFlag" true-label="是" false-label="否" placeholder="全部" @change="search" />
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
        <a-form-item class="query-form-item">
          <QuickFilter :module="props.resource" :value="query.extensionFilter" @apply="(value?: string) => { query.extensionFilter = value; search(); }" />
        </a-form-item>
        </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="locked || blockCreate" @click="!blockCreate && create(seed())">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button v-if="can('add')" :disabled="locked || blockCreate || copying || !list.single" @click="copyCurrent">复制新增</a-button>
          <a-button :disabled="locked || !list.single" @click="list.single && (companyTools ? companyTools.detail(list.single.id, () => list.open(list.single)) : list.open(list.single))">详情</a-button>
          <a-button
            v-if="resource === 'basicDeliveryAddress' && can('default') && view('defaultFlag') && edit('defaultFlag')"
            :disabled="locked || !canChangeState('default')"
            @click="changeState('default')"
          >{{ list.single?.defaultFlag ? '取消默认' : '设为默认' }}</a-button>
          <template v-if="resource === 'basicFreight'">
            <a-button v-if="can('approve') && readableTerms" :disabled="locked || !canChangeState('approve')" @click="changeState('approve')">审核</a-button>
            <a-button v-if="can('revoke') && readableTerms" :disabled="locked || !canChangeState('revoke')" @click="changeState('revoke')">撤审</a-button>
            <a-button v-if="can('match') && readableTerms" :disabled="locked || !list.single" @click="list.single && quote?.showModal(list.single, false)">匹配运价</a-button>
            <a-button v-if="can('history')" :disabled="locked || !list.single" @click="list.single && quote?.showModal(list.single, true)">历史运价</a-button>
          </template>
          <ArchiveImport v-if="resource !== 'basicTrade' && !supplierId && can('import') && (resource !== 'basicFreight' || (view('supplierId') && view('transportId') && user.canViewField('partnerSupplier', 'code')))" :target="resource" :disabled="locked" @success="requestRefresh" />
          <a-button v-if="can('export')" :disabled="locked" @click="exportRows">导出</a-button>
          <a-button
            v-if="user.hasPermission('support:dataChangeLog:query')"
            :disabled="locked || !list.single"
            @click="
              list.single &&
                router.push({
                  path: '/support/data-change-log/list',
                  query: { businessType: String(definition.businessType), targetDataId: list.single.id },
                })
            "
            >变更记录</a-button
          >
          <template v-if="can('disabled') && edit('disabledFlag')">
            <a-button :disabled="locked || !batchRows('disabled', false).length" @click="batch('disabled', false)">启用</a-button>
            <a-button :disabled="locked || !batchRows('disabled', true).length" @click="batch('disabled', true)">停用</a-button>
          </template>
          <a-button v-if="can('delete')" danger :disabled="locked || !batchRows('delete').length" @click="batch('delete')"> 删除 </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" :module="props.resource" :columns="columns" :rows="displayRows" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :show-fullscreen="!supplierId"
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
          <template v-if="column.dataIndex === 'approvedFlag'"><a-tag :color="text ? 'success' : 'default'">{{ text ? '已审核' : '未审核' }}</a-tag></template>
          <template v-else-if="column.dataIndex === 'factoryDeliveryAddress'">{{ text ? '是' : '否' }}</template>
          <template v-else-if="column.dataIndex === 'defaultFlag'">
            <a-tag v-if="text" color="processing">默认</a-tag>
            <span v-else>否</span>
          </template>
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
    <FreightQuote v-if="resource === 'basicFreight'" ref="quote" />
    <CatalogForm
      :resource="resource"
      :supplier-id="supplierId"
      :supplier-label="supplierLabel"
      ref="form"
      :navigation="list.navigation"
      @reload-list="saved"
    />
  </div>
  <a-result v-else status="403" :title="resource === 'partnerSupplierAddress' ? '请检查档案查询权、供应商查询权及关联字段权限' : '请检查档案查询权限'" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { message } from 'ant-design-vue';
  import { useRecordAction } from '/@/components/business/record-action';
  import FreightQuote from '/@/views/business/basic/freight/components/freight-quote.vue';
  import { basicDeliveryAddressApi } from '/@/api/business/basic/delivery-address/delivery-address-api';
  import { basicFreightApi } from '/@/api/business/basic/freight/freight-api';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import CategoryTreeSelect from '../product/category-tree-select/index.vue';
  import { useArchiveTable } from '/@/components/business/basic/archive-reference';
  import { canReadDeliverySource, deliveryId, deliverySource } from './reference';
  import { useCategorySidebar } from '../product/category-tree-select/sidebar';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { computed, ref } from 'vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import { covenantTypes, deliveryArchives, type DeliveryResource, type DeliveryField } from './fields';
  import type { Id } from '/@/types/id';
  import { isCurrentSession } from '/@/lib/session-response';
  import ArchiveImport from '/@/components/business/product/archive-import.vue';
  import { useRouter } from 'vue-router';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { onMounted } from 'vue';
  import { useCatalogTable, useCatalogAccess, type CatalogRow, type CatalogColumn } from '/@/components/business/product/catalog';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import CatalogForm from './form.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  const router = useRouter();
  const props = defineProps<{ resource: DeliveryResource; supplierId?: Id; supplierLabel?: string; blockCreate?: boolean }>();
  const wide = useCategorySidebar();
  const definition = deliveryArchives[props.resource];
  const { tableId } = definition;
  const fields: DeliveryField[] = definition.fields;
  const { api, can } = useCatalogAccess(props.resource);
  const baseColumns: CatalogColumn[] = fields
    .filter((field) => field.kind !== 'file' && !(props.supplierId && field.key === 'supplierId'))
    .map((field) => ({
      title: field.title,
      dataIndex: field.label ?? field.key,
      ellipsis: true,
      width: field.kind === 'ref' || (field.max ?? 0) > 250 ? 235 : field.key === 'name' ? 205 : field.kind === 'bool' ? 135 : 155,
    }));
  if (props.resource === 'basicDeliveryAddress') baseColumns.splice(2, 0, { title: '默认地址', dataIndex: 'defaultFlag', width: 112 });
  if (props.resource === 'basicFreight') baseColumns.splice(1, 0, { title: '审核', dataIndex: 'approvedFlag', width: 100 });
  baseColumns.splice(5, 0, { title: '状态', dataIndex: 'disabledFlag', width: 94 });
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
    busy,
    leave,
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
  } = useCatalogTable(props.resource, baseColumns);

  const quote = ref<InstanceType<typeof FreightQuote>>();
  const readableTerms = computed(() => (['supplierId', 'transportId', 'currencyId', 'depart', 'destination', 'unit', 'price',
    'minQty', 'maxQty', 'beginDate', 'endDate', 'approvedFlag', 'disabledFlag'] as const).every(view));
  const actionTargets = useRecordAction({ targets: () => list.targets, blocked: () => locked.value || !can('query'), leave });
  type StateAction = 'approve' | 'revoke' | 'default';
  function canChangeState(action: StateAction) {
    const row = list.single;
    if (!row || !can(action)) return false;
    if (action === 'default') return props.resource === 'basicDeliveryAddress' && view('defaultFlag') && edit('defaultFlag') &&
      typeof row.defaultFlag === 'boolean' && row.disabledFlag === false;
    return props.resource === 'basicFreight' && readableTerms.value &&
      (action === 'revoke' ? row.approvedFlag === true : row.approvedFlag === false && row.disabledFlag === false);
  }
  function changeState(action: StateAction) {
    const row = list.single;
    if (!row || !canChangeState(action)) return;
    const wasDefault = row.defaultFlag;
    const identity = () => [action === 'default' && view('code') && row.code, view('name') && row.name].filter(Boolean).join(' · ');
    const label = identity();
    const request = actionTargets.capture(() => canChangeState(action) && identity() === label &&
      (action !== 'default' || list.single?.defaultFlag === wasDefault));
    if (!request) return;
    const verb = action === 'default' ? (wasDefault ? '取消默认地址' : '设为默认地址') : (action === 'approve' ? '审核运价' : '撤销运价审核');
    request.confirm({
      title: '确认' + verb + '？',
      content: label || '仅处理所选的 1 条记录。',
      async onOk() {
        busy.value = true;
        try {
          const input = request.items[0];
          if (action === 'default') await basicDeliveryAddressApi.updateDefault(input);
          else await basicFreightApi[action](input);
          if (!isCurrentSession(request.session)) return;
          message.success('操作成功');
          await refresh();
        } catch (error) {
          if (isCurrentSession(request.session)) errorReporter.captureError(error);
        } finally {
          busy.value = false;
        }
      },
    });
  }
  const ownerVisible = computed(
    () =>
      props.resource !== 'partnerSupplierAddress' ||
      (view('supplierId') && user.hasPermission('partner:supplier:query') && user.canViewField('partnerSupplier', 'name'))
  );
  const categoryVisible = computed(() => user.hasPermission('basic:deliverycategory:query') && user.canViewField('basicDeliveryCategory', 'name'));
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => archiveColumns.value,
  );
  const archiveColumns = useArchiveTable(() => companyTools.value?.arranged ?? columns.value, () => displayRows.value, fields.flatMap((field) => {
    const source = deliverySource(field);
    if (!source) return [];
    return [{
      source, label: field.title, slot: field.linkedId ?? field.key, ids: (row: CatalogRow) => deliveryId(field, row),
      enabled: () => can('query') && ownerVisible.value && !loading.value && !failed.value && view(field.key) && canReadDeliverySource(user, field) &&
        referenceVisible(field.label ?? field.key),
    }];
  }));
  query.supplierId = props.supplierId;
  onMounted(() => {
    if (ownerVisible.value) void refresh();
  });
  function resetFilters() {
    query.supplierId = props.supplierId;
    return reset();
  }
  function seed() {
    if (props.resource === 'basicTrade') return { parentId: query.parentId };
    if (props.resource === 'basicCovenant') return { covenantType: query.covenantType };
    if (props.resource === 'partnerSupplierAddress') return { supplierId: props.supplierId || query.supplierId };
    if (props.resource === 'basicDeliveryCompany') return { categoryId: query.categoryId };
    return {};
  }
  function exportRows() {
    if (can('export') && ownerVisible.value && 'exportRows' in api) return api.exportRows(appliedQuery());
  }
  const copying = ref(false);
  async function copyCurrent() {
    const source = list.single;
    if (!source || copying.value) return;
    const action = actionTargets.capture(() => !!list.single && !props.blockCreate && can('add') && ownerVisible.value);
    if (!action || !(await action.prepare())) return;
    copying.value = true;
    try {
      const { data } = await api.queryDetail(source.id);
      if (!action.valid()) return;
      if (data.id !== source.id || data.version !== action.items[0].version) return message.warning('来源档案已变化，请刷新后重新选择');
      const input: Partial<CatalogRow> = {};
      for (const { key, linkedId } of fields) {
        if (['code', 'sealFileId'].includes(key) || !view(key) || !user.canEditField(props.resource + 'Create', key)) continue;
        Object.assign(input, { [key]: data[key as keyof typeof data] });
        if (linkedId) input[linkedId] = (data as Partial<CatalogRow>)[linkedId];
      }
      // 复制复用正文和银行资料，不复制默认标记或唯一银行账号。
      if (props.resource === 'basicCovenant') delete input.defaultFlag;
      if (props.resource === 'basicBankAccount') delete input.bankAccount;
      if (props.blockCreate || (props.supplierId && input.supplierId !== props.supplierId)) return;
      await create(input, true);
    } catch (error) {
      if (isCurrentSession(action.session)) errorReporter.captureError(error);
    } finally {
      copying.value = false;
    }
  }
</script>
<style scoped lang="less">
  .delivery-embedded {
    display: grid;
    gap: 12px;
    grid-template-columns: minmax(0, 1fr);
    :deep(.table-btn-block),
    :deep(.table-operate-block) {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    :deep(.table-btn-block) {
      justify-content: space-between;
      margin-bottom: 12px;
    }
    :deep(.table-operate-block .ant-btn) {
      margin: 0;
    }
    :deep(.query-table-page) {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 12px;
    }
  }
</style>
