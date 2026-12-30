<!--
  * 工序组档案列表主页面（无启停状态，支持查询、默认排序上下移、批量删除与全量导出）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <div v-if="canQuery" class="process-group-page">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="handleSearch">
      <a-row class="query-form-row">
        <a-form-item v-if="canView('code')" label="编码" class="query-form-item">
          <a-input v-model:value.trim="query.code" allow-clear style="width: 160px" placeholder="工序组编码" />
        </a-form-item>

        <a-form-item v-if="canView('name')" label="名称" class="query-form-item">
          <a-input v-model:value.trim="query.name" allow-clear style="width: 180px" placeholder="工序组名称" />
        </a-form-item>

        <a-form-item v-if="canView('type')" label="类型" class="query-form-item">
          <EnumSelect
            v-model:value="query.type"
            enum-name="PROCESS_GROUP_TYPE_ENUM"
            :options="PROCESS_GROUP_TYPE_OPTIONS"
            width="130px"
            placeholder="全部类型"
          />
        </a-form-item>

        <a-form-item class="query-form-item">
          <a-space>
            <a-button type="primary" html-type="submit">
              <template #icon><SearchOutlined /></template>
              查询
            </a-button>
            <a-button @click="handleReset">
              <template #icon><ReloadOutlined /></template>
              重置
            </a-button>
          </a-space>
        </a-form-item>
      <a-form-item class="query-form-item"><QuickFilter module="processGroup" :value="extensionFilter" @apply="extensionFilter = $event; handleSearch()" /></a-form-item>
        </a-row>
    </a-form>

    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canCreate" type="primary" :disabled="locked" @click="handleCreate">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button :disabled="locked || !list.single" @click="companyTools ? companyTools.detail(list.single?.id, () => handleOpenDetail()) : handleOpenDetail()">
            <template #icon><EyeOutlined /></template>
            详情
          </a-button>
          <a-button v-if="canSort" :disabled="locked || !canMoveCurrent('UP')" :title="orderBlockedTip" @click="handleMoveOrder('UP')">
            <template #icon><ArrowUpOutlined /></template>
            上移
          </a-button>
          <a-button v-if="canSort" :disabled="locked || !canMoveCurrent('DOWN')" :title="orderBlockedTip" @click="handleMoveOrder('DOWN')">
            <template #icon><ArrowDownOutlined /></template>
            下移
          </a-button>
          <a-button v-if="canDelete" danger :disabled="locked || !actionTargets.length" @click="handleDelete">
            <template #icon><DeleteOutlined /></template>
            删除
          </a-button>
          <a-button v-if="canExport" :loading="exporting" :disabled="locked" @click="handleExportExcel">
            <template #icon><ExportOutlined /></template>
            导出
          </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="processGroup" :columns="columns" :rows="rows" />
        </div>

        <div class="table-setting-block">
          <TableOperator
            v-if="userStore.permissionsReady"
            :key="columnSignature"
            :model-value="columns"
            :table-id="tableId"
            :refresh="queryPage"
            @update:model-value="handleColumnsChange"
          />
        </div>
      </div>

      <a-alert v-if="failed" type="error" show-icon message="工序组档案列表加载失败，请刷新重试" style="margin-bottom: 12px" />
      <RecordTable
        v-else
        :columns="companyTools?.arranged ?? columns"
        :data-source="rows"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="id"
        v-bind="list.table"
        :query="query"
        :scroll="{ x: 'max-content' }"
        @query-change="handleSearch"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'type'">
            <EnumTag enum-name="PROCESS_GROUP_TYPE_ENUM" :value="record.type" />
          </template>
          <template v-else-if="column.dataIndex === 'logisticsPoint'">
            <EnumTag enum-name="PROCESS_LOGISTICS_POINT_ENUM" :value="record.logisticsPoint" />
          </template>
          <template v-else-if="YES_NO_COLUMN_KEYS.has(String(column.dataIndex))">
            <span>{{ formatYesNo(record[column.dataIndex]) }}</span>
          </template>
        </template>
      </RecordTable>

      <div v-if="!failed" class="query-table-page">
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
          @change="handlePageChange"
        />
      </div>
    </a-card>

    <ProcessGroupForm ref="formRef" :navigation="list.navigation" @reload-list="saved" />
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>

<script setup lang="ts">
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import {ref as filterRef} from 'vue';
  const extensionFilter = filterRef<string>();
  const dynamicParams = () => extensionFilter.value ? {extensionFilter:extensionFilter.value} : {};
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import {
    ArrowDownOutlined,
    ArrowUpOutlined,
    DeleteOutlined,
    ExportOutlined,
    EyeOutlined,
    PlusOutlined,
    ReloadOutlined,
    SearchOutlined,
  } from '@ant-design/icons-vue';
  import type { Id } from '/@/types/id';
  import { processGroupApi } from '/@/api/business/process/group/group-api';
  import type {
    ProcessGroupQueryDTO,
    ProcessGroupVO,
    ProcessOrderDirection,
  } from '/@/api/business/process/group/group-model';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import { useRecordAction } from '/@/components/business/record-action';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import {
    PROCESS_GROUP_TYPE_OPTIONS,
    PROCESS_YES_NO_ENUM,
  } from '/@/constants/business/process/process-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import ProcessGroupForm from './form.vue';

  defineOptions({ name: 'ProcessGroupList' });

  interface GroupColumnDef {
    title: string;
    dataIndex: string;
    fieldCode: string;
    width?: number;
    ellipsis?: boolean;
  }

  const RESOURCE = 'processGroup';
  const tableId = TABLE_ID_CONST.BUSINESS.PROCESS_GROUP;
  const userStore = useUserStore();

  const YES_NO_COLUMN_KEYS = new Set(['isHanging', 'isDefaultGroupDefaultOp', 'isSewingPrice']);

  const ALL_COLUMNS: GroupColumnDef[] = [
    { title: '编码', dataIndex: 'code', fieldCode: 'code', width: 160 },
    { title: '名称', dataIndex: 'name', fieldCode: 'name', width: 160, ellipsis: true },
    { title: '类型', dataIndex: 'type', fieldCode: 'type', width: 100 },
    { title: '排序号', dataIndex: 'sortOrder', fieldCode: 'sortOrder', width: 90 },
    { title: '是否吊挂', dataIndex: 'isHanging', fieldCode: 'isHanging', width: 100 },
    { title: '默认工序组默认工序', dataIndex: 'isDefaultGroupDefaultOp', fieldCode: 'isDefaultGroupDefaultOp', width: 150 },
    { title: '物流点', dataIndex: 'logisticsPoint', fieldCode: 'logisticsPoint', width: 110 },
    { title: '是否产量计划车缝价', dataIndex: 'isSewingPrice', fieldCode: 'isSewingPrice', width: 150 },
    { title: '英文名称', dataIndex: 'nameEn', fieldCode: 'nameEn', width: 140, ellipsis: true },
    { title: '繁体名称', dataIndex: 'nameTw', fieldCode: 'nameTw', width: 140, ellipsis: true },
    { title: '越南名称', dataIndex: 'nameVi', fieldCode: 'nameVi', width: 140, ellipsis: true },
    { title: '日本名称', dataIndex: 'nameJa', fieldCode: 'nameJa', width: 140, ellipsis: true },
    { title: '备注', dataIndex: 'remark', fieldCode: 'remark', width: 200, ellipsis: true },
    { title: '创建人', dataIndex: 'createByName', fieldCode: 'createBy', width: 110 },
    { title: '创建时间', dataIndex: 'createTime', fieldCode: 'createTime', width: 165 },
    { title: '更新人', dataIndex: 'updateByName', fieldCode: 'updateBy', width: 110 },
    { title: '更新时间', dataIndex: 'updateTime', fieldCode: 'updateTime', width: 165 },
  ];

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canQuery = computed(() => userStore.hasPermission('process:group:query'));
  const canCreate = computed(() => userStore.hasPermission('process:group:create'));
  const deleteAllowed = () => userStore.hasPermission('process:group:delete');
  const canDelete = computed(deleteAllowed);
  const sortAllowed = () => userStore.hasPermission('process:group:sort') && canEdit('sortOrder');
  const canSort = computed(sortAllowed);
  const canExport = computed(() => userStore.hasPermission('process:group:export'));

  const query = reactive<ProcessGroupQueryDTO>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    code: undefined,
    name: undefined,
    type: undefined,
    headerFilters: undefined,
    headerSort: undefined,
  });

  const rows = shallowRef<ProcessGroupVO[]>([]);
  const loadedQuery = ref('');
  const total = ref(0);
  const loading = ref(false);
  const failed = ref(false);
  const operating = ref(false);
  const exporting = ref(false);
  const formRef = ref<InstanceType<typeof ProcessGroupForm>>();

  const busy = computed(() => loading.value || operating.value);
  const locked = computed(() => busy.value || exporting.value);

  const allowedColumns = computed<GroupColumnDef[]>(() => {
    if (!userStore.permissionsReady) return [];
    return ALL_COLUMNS.filter((col) => canView(col.fieldCode));
  });

  const columnSignature = computed(() => allowedColumns.value.map((col) => col.dataIndex).join(','));
  const columns = ref<GroupColumnDef[]>([]);

  const list = useRecordList<ProcessGroupVO>(() => rows.value, {
    key: (row) => row.id,
    disabled: () => locked.value || failed.value || !canQuery.value,
    isOpen: () => Boolean(formRef.value?.open),
    beforeLeave: leaveEditor,
    open: async (row) => {
      if (!canQuery.value) return;
      await formRef.value?.showDetail(row.id);
    },
  });

  watch(
    columnSignature,
    () => {
      columns.value = allowedColumns.value.map((col) => ({ ...col }));
      list.clear();
    },
    { immediate: true }
  );

  function handleColumnsChange(next: GroupColumnDef[]) {
    const allowedSet = new Set(allowedColumns.value.map((col) => col.dataIndex));
    columns.value = permittedColumns(next, (col) => allowedSet.has(col.dataIndex), {
      fallback: () => allowedColumns.value.map((col) => ({ ...col })),
    });
  }

  const actionTargets = computed(() => failed.value ? [] : list.targets);
  const actions = useRecordAction({
    targets: () => actionTargets.value,
    blocked: () => locked.value || failed.value || !userStore.hasPermission('process:group:query'),
    leave: leaveEditor,
  });

  const orderBlockedTip = computed(() => {
    if (query.headerSort?.field || query.headerFilters?.length || query.code?.trim() || query.name?.trim() ||
        query.type != null || extensionFilter.value) return '请先清除筛选和排序，再调整工序组顺序';
    return failed.value || loadedQuery.value !== JSON.stringify(buildQueryParams()) ? '请先查询并核对当前工序组' : '';
  });

  function orderPair(direction: ProcessOrderDirection) {
    const target = list.single;
    if (orderBlockedTip.value || !target) return [];
    const index = rows.value.findIndex((row) => row.id === target.id);
    if (index < 0) return [];
    const adjacent = rows.value[index + (direction === 'UP' ? -1 : 1)];
    return adjacent ? [target, adjacent] : [];
  }

  function canMoveCurrent(direction: ProcessOrderDirection): boolean {
    return !failed.value && orderPair(direction).length === 2;
  }

  function formatYesNo(value: unknown): string {
    if (value === PROCESS_YES_NO_ENUM.YES.value) return PROCESS_YES_NO_ENUM.YES.desc;
    if (value === PROCESS_YES_NO_ENUM.NO.value) return PROCESS_YES_NO_ENUM.NO.desc;
    return '—';
  }

  function buildQueryParams(): ProcessGroupQueryDTO {
    return {
      ...dynamicParams(),
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      code: query.code?.trim() || undefined,
      name: query.name?.trim() || undefined,
      type: query.type,
      headerFilters: query.headerFilters,
      headerSort: query.headerSort,
    };
  }

  let mounted = true;
  let querySeq = 0;

  let pendingRefresh: Promise<boolean> | undefined;
  function saved(id?: Id) {
    pendingRefresh = list.refreshAfterSave(() => fetchRecords(true), id);
    return pendingRefresh;
  }
  function queryPage() {
    return fetchRecords(false);
  }
  async function fetchRecords(retained: boolean) {
    if (!canQuery.value) return false;
    const seq = ++querySeq;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const params = buildQueryParams();
      const signature = JSON.stringify(params);
      const res = await processGroupApi.queryPage(params);
      if (!mounted || seq !== querySeq || !isCurrentSession(session)) return false;
      rows.value = Array.isArray(res.data?.list) ? res.data.list : [];
      total.value = Number(res.data?.total ?? 0);
      loadedQuery.value = signature;
      if (!retained) list.clear();
      return true;
    } catch (error) {
      if (!mounted || seq !== querySeq || !isCurrentSession(session) || isStaleSessionError(error)) return false;
      failed.value = true;
      errorReporter.captureError(error);
      return false;
    } finally {
      if (mounted && seq === querySeq) {
        loading.value = false;
      }
    }
  }

  async function leaveEditor(): Promise<boolean> {
    if (!formRef.value?.open) return true;
    const previous = pendingRefresh;
    if (!(await formRef.value.requestClose())) return false;
    return previous === pendingRefresh || (await pendingRefresh) === true;
  }

  async function handleSearch() {
    if (!(await leaveEditor())) return;
    query.pageNum = 1;
    await queryPage();
  }

  async function handleReset() {
    extensionFilter.value = undefined;
    if (!(await leaveEditor())) return;
    const currentPageSize = query.pageSize;
    query.code = undefined;
    query.name = undefined;
    query.type = undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    query.pageNum = 1;
    query.pageSize = currentPageSize;
    await queryPage();
  }

  async function handlePageChange(page: number, pageSize: number) {
    if (!(await leaveEditor())) return;
    query.pageNum = page;
    query.pageSize = pageSize;
    await queryPage();
  }

  async function handleCreate() {
    if (!canCreate.value || locked.value) return;
    if (!(await leaveEditor())) return;
    await formRef.value?.showCreate();
  }

  async function handleOpenDetail() {
    if (!canQuery.value || !list.single || locked.value) return;
    await list.open(list.single);
  }

  async function handleMoveOrder(direction: ProcessOrderDirection) {
    const action = actions.capture(sortAllowed, () => orderPair(direction));
    if (!action || !(await action.prepare()) || !action.valid()) return;
    const { items: [target, adjacent], session } = action;
    operating.value = true;
    try {
      await processGroupApi.moveOrder({
        id: target.id,
        version: target.version,
        direction,
        adjacentId: adjacent.id,
        adjacentVersion: adjacent.version,
      });
      if (!mounted || !isCurrentSession(session)) return;
      message.success(direction === 'UP' ? '已上移' : '已下移');
      await queryPage();
      list.locate(target.id);
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) operating.value = false;
    }
  }

  function handleDelete() {
    const action = actions.capture(deleteAllowed);
    if (!action) return;
    const { items: targets, session } = action;
    const names = actionTargets.value
      .slice(0, 5)
      .map((row) => (canView('name') && row.name) || (canView('code') && row.code) || '当前记录')
      .join('、');
    action.confirm({
      title: `确认删除选中的 ${targets.length} 条工序组档案？`,
      content: `${names}${targets.length > 5 ? ' 等' : ''}，若已被工序档案或外发工序引用将拒绝删除。`,
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        operating.value = true;
        try {
          await processGroupApi.remove({ items: targets });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`已删除 ${targets.length} 条工序组档案`);
          await queryPage();
        } catch (error) {
          if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
          errorReporter.captureError(error);
        } finally {
          if (mounted) operating.value = false;
        }
      },
    });
  }

  async function handleExportExcel() {
    if (!canExport.value || exporting.value) return;
    const session = captureSession();
    exporting.value = true;
    try {
      await processGroupApi.exportExcel(buildQueryParams());
      if (!mounted || !isCurrentSession(session)) return;
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) exporting.value = false;
    }
  }

  onMounted(() => {
    if (canQuery.value) {
      void queryPage();
    }
  });

  onBeforeUnmount(() => {
    mounted = false;
    querySeq += 1;
  });

  defineExpose({
    queryPage,
    handleSearch,
    handleReset,
    handleMoveOrder,
    handleExportExcel,
    canMoveCurrent,
    query,
    columns,
    rows,
  });
</script>

<style scoped lang="less">
  .process-group-page {
    min-width: 0;
  }
</style>
