<template>
  <section v-if="can('query')" class="inspection-list">
    <a-form class="query-form" :model="query" :disabled="locked" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('number')" class="query-form-item" label="检验单号">
          <a-input v-model:value.trim="query.keyword" allow-clear placeholder="输入检验单号" :maxlength="100" />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item" label="状态">
          <EnumSelect v-model:value="query.status" :options="statuses" width="132px" placeholder="全部状态" @change="search" />
        </a-form-item>
        <a-form-item v-if="view('sourceType')" class="query-form-item" label="检验来源">
          <EnumSelect v-model:value="query.sourceType" :options="inspectionSources" width="154px" placeholder="全部来源" @change="search" />
        </a-form-item>
        <a-form-item v-if="view('inspectionType')" class="query-form-item" label="检验方式">
          <EnumSelect v-model:value="query.inspectionType" enum-name="SUPPLY_INSPECTION_TYPE_ENUM" width="122px" placeholder="全部方式" @change="search" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <QuickFilter :module="resource" :value="query.extensionFilter" :base="baseFilters" @apply="filter" @apply-defaults="applyDefaults" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="editable()" type="primary" :disabled="locked || form?.open" @click="form?.showModal()"><PlusOutlined />新建</a-button>
          <a-button v-if="editable() && can('batch') && access.write('sourceId')" :disabled="locked || form?.open" @click="form?.showModal(undefined, undefined, true)">批量检验</a-button>
          <a-button v-if="can('batch') && can('approve') && view('status')" :disabled="locked || form?.open || !canApproveSelection"
            title="勾选 1 至 50 张可审核的检验单" @click="approveSelection">批量审核</a-button>
          <a-button :disabled="locked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button v-if="access.canStatistics()" :disabled="locked || form?.open" @click="showStatistics">检验统计</a-button>
          <a-button v-for="op in available" :key="op" :danger="!['approve', 'submit'].includes(op)" :disabled="locked || form?.open || !operations(list.single).includes(op)"
            :title="reason(op)" @click="list.single && form?.transition(list.single, op)">{{ actions[op] }}</a-button>
          <CompanyTools ref="company" :module="resource" :columns="columns" :rows="rows" :targets="list.targets" :unsaved="form?.dirty" @changed="refresh" />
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
      <a-alert v-if="failed" type="error" show-icon message="检验单加载失败，请刷新重试" />
      <RecordTable v-else v-bind="list.table" :columns="personalListColumns" :query="query" @query-change="search" :data-source="rows"
        :empty-hint="kind === 'FabricQuality' ? '面料检验可来自物料、采购、送货、收货或入库复检' : '辅料检验可来自物料、采购、送货、收货或入库复检'"
        :loading="loading" :pagination="false" size="small" row-key="id" bordered :scroll="{ x: 'max-content' }">
        <template #bodyCell="{ column, record }">
          <a v-if="column.dataIndex === 'number' && record.number" @click.stop="list.open(record)" @dblclick.stop>{{ record.number }}</a>
          <a-tag v-else-if="column.dataIndex === 'status' && record.status" :color="colors[record.status]">{{ states[record.status] }}</a-tag>
          <a-tag v-else-if="column.dataIndex === 'result' && record.result" :color="inspectionResultColor(record.result)">{{ record.result }}</a-tag>
          <template v-else>{{ access.viewForSource(column.dataIndex, record.sourceType || 'RECEIPT') ? inspectionDisplay(record, column.dataIndex) : '—' }}</template>
        </template>
      </RecordTable>
      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination :current="query.pageNum" :page-size="query.pageSize" :total="total" :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal" :disabled="locked" show-size-changer show-quick-jumper show-less-items @change="page" />
      </div>
    </a-card>
    <InspectionForm ref="form" :kind="kind" :navigation="list.navigation" @reload-list="reloadAfterSave" />
    <InspectionStatistics v-if="statistics && access.canStatistics()" :kind="kind" :filters="statistics" @close="statistics = undefined" />
  </section>
  <a-result v-else status="403" :title="'请检查' + meta.title + '查询权限'" />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useSupplyListReferences } from '/@/components/business/supply/references';
  import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { supplyApi, type SupplyRow, type InspectionFilters } from '/@/api/business/supply/supply-api';
  import { isInspectionGroup } from '/@/api/business/supply/quality-lines';
  import InspectionStatistics from './statistics.vue';
  import { actions, states } from '/@/api/business/supply/supply-meta';
  import { inspectionAccess, inspectionDisplay, inspectionLabels, inspectionResultColor, inspectionSources, planSources, type InspectionKind } from '/@/api/business/supply/quality-model';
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
  import { SUPPLY_INSPECTION_TYPE_ENUM } from '/@/constants/business/supply/quality/quality-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  const props = defineProps<{ kind: InspectionKind }>();
  const kind = props.kind;
  const access = inspectionAccess(kind);
  const { user, can, editable, operations, meta, resource } = access;
  const view = (key: string) => inspectionSources.some(item => access.viewForSource(key, item.value));
  const api = supplyApi(kind);
  const tableId = kind === 'FabricQuality' ? TABLE_ID_CONST.BUSINESS.SUPPLY_FABRIC_QUALITY : TABLE_ID_CONST.BUSINESS.SUPPLY_ACCESSORY_QUALITY;
  const form = shallowRef<InstanceType<typeof InspectionForm>>();
  const company = shallowRef<InstanceType<typeof CompanyTools>>();
  const rows = ref<SupplyRow[]>([]);
  const total = ref(0);
  const failed = ref(false);
  const loading = ref(false);
  const statistics = ref<InspectionFilters>();
  const approving = ref(false);
  const locked = computed(() => approving.value || loading.value || !!form.value?.busy || !!statistics.value);
  import { useUsageLink } from '/@/components/business/product/usage-link';
  useUsageLink(resource, () => loading.value, async (id) => {
    if (locked.value || form.value?.open || !form.value || !can('query')) return false;
    list.clear();
    list.locate(id);
    await form.value.showModal({ id });
  });
  const statuses = ['DRAFT', 'APPROVED', 'VOID', 'REVERSED'].map((value) => ({value, desc: states[value]}));
  const colors: Record<string, string> = { DRAFT: 'gold', APPROVED: 'blue' };
  const available = computed(() => {
    if (!view('status')) return [];
    const submission = view('submitted') && rows.value.some(row => row.submitted && row.status === 'DRAFT');
    return [...(submission ? ['submit', 'unsubmit'] : []), 'approve', 'void', 'reverse', ...(access.canCount() ? ['shortageCount'] : [])].filter(can);
  });
  const list = useRecordList<SupplyRow>(() => rows.value, {
    disabled: () => locked.value,
    isOpen: () => !!form.value?.open,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      const show = () => form.value?.showModal(row);
      return company.value ? company.value.detail(row.id, show) : show();
    },
  });
  const canApproveSelection = computed(() => list.selected.length > 0 && list.selected.length <= 50
    && list.selected.every(row => operations(row).includes('approve')));
  let approval: ReturnType<typeof Modal.confirm> | undefined;
  function approveSelection() {
    if (locked.value || approval || form.value?.open || !can('batch') || !canApproveSelection.value) return;
    const selected = list.selected.map(({ id, version }) => ({ id, version }));
    const session = captureSession();
    const ticket = request;
    approval = Modal.confirm({
      title: '审核勾选的 ' + selected.length + ' 张检验单？',
      content: '按公司设置，可能生成入库、退货或整卷短码盘点单并执行审核、过账。任一单据失败，整批回滚。',
      okText: '批量审核',
      cancelText: '取消',
      async onOk() {
        if (!isCurrentSession(session) || ticket !== request || locked.value || form.value?.open || !can('batch')
          || selected.length !== list.selected.length || !selected.every(({ id, version }, index) => {
            const row = list.selected[index];
            return row?.id === id && row.version === version && operations(row).includes('approve');
          })) return;
        approving.value = true;
        try {
          await api.approveInspections(selected);
          if (!isCurrentSession(session) || ticket !== request) return;
          message.success('已审核 ' + selected.length + ' 张检验单');
          await refresh();
        } catch (error) {
          if (isCurrentSession(session) && ticket === request) errorReporter.captureError(error);
        } finally {
          approving.value = false;
        }
      },
      afterClose() { approval = undefined; },
    });
  }
  function reason(op: string) {
    if (form.value?.open) return '请在详情中操作';
    if (!list.single) return '请选择一张检验单';
    if (list.single.status === 'DRAFT' && !operations(list.single).includes(op)) {
      if (list.single.submitted === '已提交') return '已提交，请先撤回';
      if (op === 'unsubmit') return '仅已提交草稿可撤回';
      if (op === 'approve' && list.single.submitted === '未提交') return '请先提交检验单';
    }
    if (op === 'shortageCount') return operations(list.single).includes(op) ? '' : '请选择已审核且未转盘点的整卷入库全检单';
    return operations(list.single).includes(op) ? '' : op === 'reverse' ? '仅已审核单据可冲销' : '仅草稿可' + actions[op];
  }

  const signature = computed(() => meta.read.filter(view).join(','));
  const columns = ref<TableColumn[]>([]);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => [...(company.value?.arranged ?? columns.value), ...listReferences.value],
  );
  const listReferences = useSupplyListReferences(kind, () => rows.value, key =>
    can('query') && !failed.value && view(key) &&
    referenceVisible(key === 'qualityPlanId' ? 'qualityPlanName' : key), (row, key) => access.viewForSource(key, String(row.sourceType || 'RECEIPT')));
  function changeColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (item) => view(item.dataIndex));
  }
  const query = reactive({
    headerFilters: undefined as HeaderQuery['headerFilters'],
    headerSort: undefined as HeaderQuery['headerSort'],
    pageNum: 1, pageSize: PAGE_SIZE, keyword: '', status: undefined as string | undefined, extensionFilter: undefined as string | undefined,
    sourceType: undefined as string | undefined, inspectionType: undefined as string | undefined,
  });
  const baseFilters = computed(() => {
    const base: Record<string, string> = {};
    if (view('number') && query.keyword) base.keyword = query.keyword;
    if (view('status') && query.status) base.status = query.status;
    if (view('sourceType') && query.sourceType) base.sourceType = query.sourceType;
    if (view('inspectionType') && query.inspectionType) base.inspectionType = query.inspectionType;
    return base;
  });
  function showStatistics() {
    if (locked.value || form.value?.open || !access.canStatistics()) return;
    const { keyword, sourceType, inspectionType } = baseFilters.value;
    statistics.value = {
      keyword, sourceType, inspectionType, extensionFilter: query.extensionFilter,
      headerFilters: query.headerFilters?.filter(({ field }) => field !== 'status'),
    };
  }
  function applyDefaults(base: Record<string, string>, extensionFilter?: string) {
    Object.assign(query, { headerFilters: undefined, headerSort: undefined });
    query.keyword = view('number') ? base.keyword?.slice(0, 100) || '' : '';
    query.status = view('status') && statuses.some((entry) => entry.value === base.status) ? base.status : undefined;
    query.sourceType = view('sourceType') && inspectionSources.some(item => item.value === base.sourceType) ? base.sourceType : undefined;
    query.inspectionType = view('inspectionType') && Object.hasOwn(SUPPLY_INSPECTION_TYPE_ENUM, base.inspectionType) ? base.inspectionType : undefined;
    filter(extensionFilter);
  }
  let request = 0;
  const refresh = () => fetchRows(false);
  const reloadAfterSave = (id?: string) => list.refreshAfterSave(() => fetchRows(true), id);
  async function fetchRows(keep: boolean) {
    if (!can('query') || form.value?.busy) return;
    const session = captureSession();
    const ticket = ++request;
    loading.value = true;
    failed.value = false;
    if (!keep) {
      list.clear();
      list.locate(undefined);
    }
    try {
      const { data } = await api.page({
        pageNum: query.pageNum, pageSize: query.pageSize, extensionFilter: query.extensionFilter,
        headerFilters: query.headerFilters, headerSort: query.headerSort,
        keyword: view('number') && query.keyword || undefined, status: view('status') && query.status || undefined, ...baseFilters.value,
      });
      if (request !== ticket || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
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
    query.sourceType = undefined;
    query.inspectionType = undefined;
    filter();
  }
  watch(() => [user.permissionVersion, user.fieldPermissionMap, can('query'), signature.value], () => {
    ++request;
    statistics.value = undefined;
    loading.value = false;
    rows.value = [];
    total.value = 0;
    // 方案版本和检验客户仅在单据详情复核并回显。
    columns.value = meta.read.filter(key => view(key) && !isInspectionGroup(key) && !['qualityCustomerId', 'qualityPlanId'].includes(key) &&
      !Object.hasOwn(planSources, key)).map((dataIndex) => ({
      title: inspectionLabels[dataIndex], dataIndex, key: dataIndex, headerQuery: dataIndex === 'defectImages' ? 'resize' : true, ellipsis: true,
      width: dataIndex.endsWith('Time') ? 186 : ['number','sourceId','materialId','purchaseId','inspectionItems','defect','remark'].includes(dataIndex) ? 212 : 126,
    }));
    reset();
  }, {immediate: true});
  watch(() => PAGE_SIZE_OPTIONS.join(','), () => {
    if (PAGE_SIZE_OPTIONS.includes(String(query.pageSize))) return;
    query.pageSize = PAGE_SIZE;
    search();
  });
  onBeforeUnmount(() => {
    ++request;
    approval?.destroy();
  });
</script>
<style scoped>
  .inspection-list { min-width: 0; container-type: inline-size; }
</style>
