<template>
  <section v-if="can('query')" class="delivery-list">
    <a-form class="query-form" :model="query" :disabled="locked" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('number')" class="query-form-item" label="关键字">
          <a-input v-model:value.trim="query.keyword" allow-clear :placeholder="keywords" :style="{ width: 'min(320px, 100%)' }" :maxlength="100" />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item" label="状态">
          <EnumSelect v-model:value="query.status" :options="statuses" width="132px" placeholder="全部状态" @change="search" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <QuickFilter :module="resource" :value="query.extensionFilter" :base="base" @apply="filter" @apply-defaults="defaults" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="create()" type="primary" :disabled="blocked" @click="form?.open()"><PlusOutlined />新建</a-button>
          <a-button v-if="create()" :disabled="blocked" @click="batch?.show()">批量送货</a-button>
          <a-button :disabled="locked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button
            v-for="action in deliveryActions"
            :key="action"
            :data-design-button="deliveryActionsText[action]"
            :disabled="blocked || !canAct(action, list.single)"
            @click="list.single && dispatch?.show(action, list.single)"
          >{{ deliveryActionsText[action] }}</a-button>
          <a-button
            v-for="op in available"
            :key="op"
            :danger="op !== 'approve'"
            :disabled="blocked || !operations(list.single).includes(op)"
            :title="reason(op)"
            @click="list.single && form?.transition(list.single, op)"
            >{{ actions[op] }}</a-button
          >
          <a-button v-if="receipt()" :disabled="blocked || !approved(list.single)" @click="toReceipt(list.single)">转采购收货</a-button>
          <a-button v-if="canInspect" :disabled="blocked || !approved(list.single)" @click="toInspection(list.single)">转前置检验</a-button>
          <a-button v-if="canImport" :disabled="blocked" :loading="opening" @click="openImport">导入</a-button>
          <a-button v-if="can('export')" :disabled="blocked || !applied" :loading="exporting" @click="exportExcel">导出</a-button>
          <CompanyTools
            ref="company"
            :module="resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="form?.isOpen && form.dirty"
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="signature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="refresh"
            @update:model-value="changeColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="送货单加载失败，请刷新重试" />
      <RecordTable
        v-else
        v-bind="list.table"
        :empty-hint="kind === 'FabricDelivery' ? '面料送货单按已审核的面料采购明细分批或分卷登记' : '辅料送货单按已审核的辅料采购明细分批登记'"
        :columns="personalListColumns"
        :query="query" @query-change="search"
        :data-source="rows"
        :loading="loading"
        :pagination="false"
        size="small"
        row-key="id"
        bordered
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <a v-if="column.dataIndex === 'number' && record.number" @click.stop="list.open(record)" @dblclick.stop>{{ record.number }}</a>
          <a-tag v-else-if="column.dataIndex === 'status' && record.status" :color="colors[record.status]">{{ states[record.status] }}</a-tag>
          <template v-else>{{ deliveryDisplay(record, column.dataIndex) }}</template>
        </template>
      </RecordTable>
      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :disabled="locked"
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="page"
        />
      </div>
    </a-card>
    <SupplyList ref="form" :kind="kind" embedded :navigation="list.navigation" @saved="reload">
      <template #actions="{ record, disabled }">
        <DeliveryResult v-if="approved(record)" :kind="kind" :source-id="record.id" />
        <a-button v-if="receipt() && approved(record)" data-design-button="转采购收货" :disabled="disabled || locked" @click="toReceipt(record)"
          >转采购收货</a-button
        >
        <a-button v-if="canInspect && approved(record)" data-design-button="转前置检验" :disabled="disabled || locked" @click="toInspection(record)"
          >转前置检验</a-button
        >
      </template>
    </SupplyList>
    <DeliveryBatch v-if="create()" ref="batch" :kind="kind" @saved="reload" />
    <DeliveryDispatch ref="dispatch" :kind="kind" @reload-list="reload" />
    <SupplyList v-if="receipt()" ref="receiving" kind="Receipt" embedded @saved="sourceChanged" />
    <InspectionForm v-if="canInspect" ref="inspect" :kind="quality" embedded @reload-list="sourceChanged" />
    <ExcelImport
      v-if="canImport"
      :key="epoch"
      ref="importRef"
      :title="meta.title + '导入'"
      guidance="一行登记一批或一卷，卷号最长 64 个字符。请使用已审核采购单的单号和行号。导入仅生成草稿，不增加库存。"
      :columns="importColumns"
      :api="excel.importer"
      @success="search"
    >
      <template #editor="{ value, disabled, update }">
        <a-textarea :value="value" :disabled="disabled" :auto-size="{ minRows: 2, maxRows: 6 }" @update:value="update" />
      </template>
    </ExcelImport>
  </section>
  <a-result v-else status="403" :title="'请检查' + meta.title + '查询权限'" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useSupplyListReferences } from '/@/components/business/supply/references';
  import DeliveryResult from '/@/views/business/quality/physical/components/delivery-result.vue';
  import { computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { supplyApi, type SupplyRow } from '/@/api/business/supply/supply-api';
  import { actions, states } from '/@/api/business/supply/supply-meta';
  import { deliveryAccess, deliveryDisplay, deliveryLabels, type DeliveryKind } from '/@/api/business/supply/delivery-model';
  import { deliveryExcel, type DeliveryImport } from '/@/api/business/supply/delivery-excel';
  import { inspectionAccess } from '/@/api/business/supply/quality-model';
  import SupplyList from '/@/components/business/supply/list.vue';
  import DeliveryBatch from './batch.vue';
  import DeliveryDispatch from '/@/components/business/supply/delivery/components/dispatch.vue';
  import { deliveryActionsText, type DeliveryAction } from '/@/api/business/supply/delivery-model';
  import InspectionForm from '/@/components/business/supply/inspection/form.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';
  import { useUsageLink } from '/@/components/business/product/usage-link';

  const props = defineProps<{ kind: DeliveryKind }>();
  const kind = props.kind;
  const { user, can, view, create, canImport: importAllowed, operations, meta, resource, receipt, showAction, canAct } = deliveryAccess(kind);
  const api = supplyApi(kind);
  const excel = deliveryExcel(kind);
  const quality = kind === 'FabricDelivery' ? 'FabricQuality' : 'AccessoryQuality';
  const qualityAccess = inspectionAccess(quality);
  const canInspect = computed(() => [...qualityAccess.meta.required, 'sourceType'].every((key) => qualityAccess.write(key, undefined, 'DELIVERY')));
  const tableId = kind === 'FabricDelivery' ? TABLE_ID_CONST.BUSINESS.SUPPLY_FABRIC_DELIVERY : TABLE_ID_CONST.BUSINESS.SUPPLY_ACCESSORY_DELIVERY;
  const form = shallowRef<InstanceType<typeof SupplyList>>();
  const receiving = shallowRef<InstanceType<typeof SupplyList>>();
  const inspect = shallowRef<InstanceType<typeof InspectionForm>>();
  const batch = shallowRef<InstanceType<typeof DeliveryBatch>>();
  const dispatch = shallowRef<InstanceType<typeof DeliveryDispatch>>();
  const deliveryActions = computed(() => (Object.keys(deliveryActionsText) as DeliveryAction[]).filter(showAction));
  const company = shallowRef<InstanceType<typeof CompanyTools>>();
  const rows = ref<SupplyRow[]>([]);
  const total = ref(0);
  const failed = ref(false);
  const loading = ref(false);
  const epoch = ref(0);
  const exporting = ref(false);
  const opening = ref(false);
  const locked = computed(
    () =>
      loading.value ||
      exporting.value ||
      opening.value ||
      form.value?.busy ||
      batch.value?.active ||
      dispatch.value?.active ||
      receiving.value?.busy ||
      receiving.value?.isOpen ||
      inspect.value?.busy ||
      inspect.value?.open ||
      false
  );
  const blocked = computed(() => locked.value || form.value?.isOpen);
  const statuses = ['DRAFT', 'APPROVED', 'VOID', 'REVERSED'].map((value) => ({ value, desc: states[value] }));
  const colors: Record<string, string> = { DRAFT: 'gold', APPROVED: 'blue' };
  const available = computed(() => (view('status') ? ['approve', 'void', 'reverse'].filter(can) : []));
  const list = useRecordList<SupplyRow>(() => rows.value, {
    disabled: () => locked.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      const show = () => form.value?.detail(row.id);
      return company.value ? company.value.detail(row.id, show) : show();
    },
  });
  useUsageLink(
    resource,
    () => loading.value,
    async (id) => {
      if (blocked.value || !form.value || !can('query')) return false;
      list.clear();
      list.locate(id);
      await form.value.detail(id);
    }
  );
  const approved = (row?: SupplyRow) => view('status') && row?.status === 'APPROVED';
  function toReceipt(row?: SupplyRow) {
    if (!row || locked.value || !approved(row) || !receipt() || !row.purchaseId || !row.number || (form.value?.isOpen && form.value.dirty)) return;
    void receiving.value?.open({ field: 'purchaseId', value: String(row.purchaseId), keyword: row.number, deliveryId: row.id });
  }
  function toInspection(row?: SupplyRow) {
    if (!row || locked.value || !approved(row) || !canInspect.value || (form.value?.isOpen && form.value.dirty)) return;
    void inspect.value?.showModal(undefined, { type: 'DELIVERY', id: row.id });
  }
  function reason(op: string) {
    if (form.value?.isOpen) return '请在详情中操作';
    if (!list.single) return '请选择一张送货单';
    return operations(list.single).includes(op) ? '' : op === 'reverse' ? '仅已审核单据可冲销' : '仅草稿可' + actions[op];
  }

  const keywords = computed(() =>
    ['number', 'supplierNo', 'batch', 'rollNumber', 'deliveryBarcode']
      .filter(view)
      .map((key) => deliveryLabels[key])
      .join(' / ')
  );
  const signature = computed(() => meta.read.filter(view).join(','));
  const columns = ref<TableColumn[]>([]);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => [...(company.value?.arranged ?? columns.value), ...listReferences.value],
  );
  const listReferences = useSupplyListReferences(kind, () => rows.value, key =>
    can('query') && !failed.value && view(key) &&
    referenceVisible(key));
  function changeColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (item) => view(item.dataIndex));
  }
  const query = reactive({
    headerFilters: undefined as HeaderQuery['headerFilters'],
    headerSort: undefined as HeaderQuery['headerSort'],
    pageNum: 1,
    pageSize: PAGE_SIZE,
    keyword: '',
    status: undefined as string | undefined,
    extensionFilter: undefined as string | undefined,
  });
  const base = computed(() => {
    const fields: Record<string, string> = {};
    if (view('number') && query.keyword) fields.keyword = query.keyword;
    if (view('status') && query.status) fields.status = query.status;
    return fields;
  });
  const applied = shallowRef<object>();
  function defaults(base: Record<string, string>, extensionFilter?: string) {
    Object.assign(query, { headerFilters: undefined, headerSort: undefined });
    query.keyword = view('number') ? base.keyword?.slice(0, 100) || '' : '';
    query.status = view('status') && statuses.some((entry) => entry.value === base.status) ? base.status : undefined;
    filter(extensionFilter);
  }
  let request = 0;
  const refresh = () => fetchRows(false);
  async function fetchRows(keep: boolean) {
    if (!can('query') || form.value?.busy) return;
    const session = captureSession();
    const ticket = ++request;
    const params = {
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      extensionFilter: query.extensionFilter,
      headerFilters: query.headerFilters,
      headerSort: query.headerSort,
      ...base.value,
    };
    loading.value = true;
    failed.value = false;
    applied.value = undefined;
    if (!keep) {
      list.clear();
      list.locate(undefined);
    }
    try {
      const { data } = await api.page(params);
      if (request !== ticket || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
      applied.value = params;
    } catch (error) {
      if (request !== ticket || !isCurrentSession(session)) return;
      failed.value = true;
      rows.value = [];
      total.value = 0;
      errorReporter.captureError(error);
    } finally {
      if (request === ticket) loading.value = false;
    }
  }
  const reload = (id?: string) => nextTick(() => list.refreshAfterSave(() => fetchRows(true), id));
  function sourceChanged() {
    if (form.value?.isOpen) form.value.refreshLinks();
    else void reload();
  }
  function page(pageNum: number, pageSize: number) {
    if (locked.value) return;
    Object.assign(query, { pageNum, pageSize });
    void refresh();
  }
  function search() {
    query.pageNum = 1;
    void refresh();
  }
  function filter(value?: string) {
    query.extensionFilter = value;
    search();
  }
  function reset() {
    Object.assign(query, { headerFilters: undefined, headerSort: undefined });
    query.keyword = '';
    query.status = undefined;
    filter();
  }
  const canImport = computed(importAllowed);
  const importRef = ref<{ open(): void }>();
  const importColumns = ref<ExcelImportColumn<DeliveryImport>[]>([]);
  async function openImport() {
    if (!canImport.value || blocked.value) return;
    const session = captureSession(),
      token = epoch.value;
    opening.value = true;
    try {
      const { data } = await excel.columns();
      if (token !== epoch.value || !isCurrentSession(session) || !canImport.value) return;
      importColumns.value = data.map((col) => (['extensions', 'remark'].includes(col.field) ? { ...col, editor: 'slot', width: 280 } : col));
      await nextTick();
      if (token === epoch.value && isCurrentSession(session) && canImport.value) importRef.value?.open();
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      if (token === epoch.value) opening.value = false;
    }
  }
  async function exportExcel() {
    if (!applied.value || blocked.value || !can('export')) return;
    exporting.value = true;
    try {
      await excel.exportExcel({ ...applied.value, pageNum: 1 });
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      exporting.value = false;
    }
  }
  watch(
    () => [user.permissionVersion, user.fieldPermissionMap, can('query'), signature.value],
    () => {
      ++request;
      epoch.value++;
      opening.value = loading.value = false;
      rows.value = [];
      total.value = 0;
      columns.value = meta.read.filter((key) => key !== 'deliveryImages' && view(key)).map((dataIndex) => ({
        title: deliveryLabels[dataIndex],
        dataIndex,
        key: dataIndex,
        headerQuery: true,
        ellipsis: true,
        width: dataIndex.endsWith('Time')
          ? 186
          : ['number', 'supplierNo', 'materialId', 'purchaseId', 'party', 'remark'].includes(dataIndex)
          ? 212
          : 136,
      }));
      reset();
    },
    { immediate: true }
  );
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (PAGE_SIZE_OPTIONS.includes(String(query.pageSize))) return;
      query.pageSize = PAGE_SIZE;
      search();
    }
  );
  onBeforeUnmount(() => {
    ++request;
    ++epoch.value;
  });
</script>
<style scoped>
  .delivery-list {
    min-width: 0;
    container-type: inline-size;
  }
</style>
