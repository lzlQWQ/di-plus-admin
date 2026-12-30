<!--
  * 外发工序列表主页面（左 3 种固定加工类型 + 右主表含受控行内快捷开关、批量删除与全量导出）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <div v-if="canQuery" class="process-outsource-page">
    <div class="process-outsource-layout">
      <!-- 左栏：3 种固定加工类型 -->
      <a-card size="small" :bordered="false" class="process-types" title="加工类型" aria-label="加工类型">
        <a-list size="small" :bordered="false" :data-source="PROCESS_OUTSOURCE_TYPE_OPTIONS">
          <template #renderItem="{ item }">
            <a-list-item
              class="outsource-type-item"
              role="button"
              tabindex="0"
              :aria-pressed="query.outsourceType === item.value"
              :aria-disabled="locked"
              @keydown.enter.prevent="handleSelectOutsourceType(item.value)"
              @keydown.space.prevent="handleSelectOutsourceType(item.value)"
              :class="{ 'is-active': query.outsourceType === item.value }"
              @click="handleSelectOutsourceType(item.value)"
            >
              <span>{{ item.desc }}</span>
            </a-list-item>
          </template>
        </a-list>
      </a-card>

      <!-- 右栏：外发工序主工作区 -->
      <div class="process-outsource-main">
        <a-form class="query-form" :model="query" :disabled="busy" @finish="handleSearch">
          <a-row class="query-form-row">
            <a-form-item v-if="canView('code')" label="编码" class="query-form-item">
              <a-input v-model:value.trim="query.code" allow-clear style="width: 150px" placeholder="外发工序编码" />
            </a-form-item>

            <a-form-item v-if="canView('name')" label="名称" class="query-form-item">
              <a-input v-model:value.trim="query.name" allow-clear style="width: 170px" placeholder="外发工序名称" />
            </a-form-item>

            <a-form-item v-if="canView('factoryTypeId')" label="加工厂分类" class="query-form-item">
              <CommonSelect
                v-model:value="query.factoryTypeId"
                type="processOutsourceFactoryType"
                width="160px"
                placeholder="全部分类"
              />
            </a-form-item>

            <a-form-item v-if="canView('status')" label="启停状态" class="query-form-item">
              <EnumSelect
                v-model:value="query.status"
                enum-name="PROCESS_ENABLE_STATUS_ENUM"
                :options="PROCESS_ENABLE_STATUS_OPTIONS"
                width="120px"
                placeholder="全部状态"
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
          <a-form-item class="query-form-item"><QuickFilter module="processOutsource" :value="extensionFilter" @apply="extensionFilter = $event; handleSearch()" /></a-form-item>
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
              <a-button v-if="canDelete" danger :disabled="locked || !canDeleteTargets" @click="handleDelete">
                <template #icon><DeleteOutlined /></template>
                删除
              </a-button>
              <a-button v-if="canExport" :loading="exporting" :disabled="locked" @click="handleExportExcel">
                <template #icon><ExportOutlined /></template>
                导出
              </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="processOutsource" :columns="columns" :rows="rows" />
        </div>

            <div class="table-setting-block">
              <TableOperator
                v-if="userStore.permissionsReady"
                :key="columnSignature"
                :model-value="columns"
                :table-id="tableId"
                :refresh="queryPage"
                @update:model-value="handleColumnsChange"
                @columns-state="referenceSettingsChanged"
              />
            </div>
          </div>

          <a-alert v-if="failed" type="error" show-icon message="外发工序列表加载失败，请刷新重试" style="margin-bottom: 12px" />
          <RecordTable
            v-else
            :columns="personalListColumns"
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
              <template v-if="SWITCH_FIELD_SET.has(String(column.dataIndex))">
                <a-switch
                  size="small"
                  :checked="record[column.dataIndex] === 1"
                  :loading="switchingRowFieldMap.get(record.id) === column.dataIndex"
                  :disabled="isSwitchColumnDisabled(record, column.dataIndex)"
                  @change="handleInlineSwitchColumn(record, column.dataIndex, Boolean($event))"
                />
              </template>
              <template v-else-if="column.dataIndex === 'price'">
                {{ displayDecimal(record.price) }}
              </template>
              <template v-else-if="column.dataIndex === 'sendType'">
                <EnumTag enum-name="PROCESS_OUTSOURCE_SEND_TYPE_ENUM" :value="record.sendType" />
              </template>
              <template v-else-if="column.dataIndex === 'businessType'">
                <EnumTag enum-name="PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM" :value="record.businessType" />
              </template>
              <template v-else-if="column.dataIndex === 'specialProcessType'">
                <EnumTag enum-name="PROCESS_SPECIAL_PROCESS_TYPE_ENUM" :value="record.specialProcessType" />
              </template>
              <template v-else-if="column.dataIndex === 'groupNames'">
                <span>{{ formatArrayText(record.groupNames) }}</span>
              </template>
              <template v-else-if="column.dataIndex === 'operationNames'">
                <span>{{ formatArrayText(record.operationNames) }}</span>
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
      </div>
    </div>

    <ProcessOutsourceForm ref="formRef" :navigation="list.navigation" @reload-list="saved" />
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useArchiveTable } from '/@/components/business/basic/archive-reference';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import {ref as filterRef} from 'vue';
  const extensionFilter = filterRef<string>();
  const dynamicParams = () => extensionFilter.value ? {extensionFilter:extensionFilter.value} : {};
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import {
    DeleteOutlined,
    ExportOutlined,
    EyeOutlined,
    PlusOutlined,
    ReloadOutlined,
    SearchOutlined,
  } from '@ant-design/icons-vue';
  import { processOutsourceApi } from '/@/api/business/process/outsource/outsource-api';
  import type {
    ProcessOutsourceQueryDTO,
    ProcessOutsourceSwitchField,
    ProcessOutsourceVO,
  } from '/@/api/business/process/outsource/outsource-model';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import { useRecordAction } from '/@/components/business/record-action';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import {
    PROCESS_ENABLE_STATUS_OPTIONS,
    PROCESS_OUTSOURCE_TYPE_ENUM,
    PROCESS_OUTSOURCE_TYPE_OPTIONS,
    PROCESS_YES_NO_ENUM,
  } from '/@/constants/business/process/process-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import ProcessOutsourceForm from './form.vue';

  defineOptions({ name: 'ProcessOutsourceList' });

  interface OutsourceColumnDef {
    title: string;
    dataIndex: string;
    visibleCheck: () => boolean;
    width?: number;
    ellipsis?: boolean;
  }

  const RESOURCE = 'processOutsource';
  const tableId = TABLE_ID_CONST.BUSINESS.PROCESS_OUTSOURCE;
  const userStore = useUserStore();

  const SWITCH_FIELD_SET = new Set<string>(['isWholeSew', 'status', 'isScanInFilter', 'isOutsourceCut']);
  const YES_NO_COLUMN_KEYS = new Set([
    'isWholeOutsource',
    'backBySecondCard',
    'isOutsourcingIn',
    'defaultQuote',
    'defaultItemQuote',
    'defaultOrderQuote',
  ]);

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canQuery = computed(() => userStore.hasPermission('process:outsource:query'));
  const canCreate = computed(() => userStore.hasPermission('process:outsource:create'));
  const updateAllowed = () => userStore.hasPermission('process:outsource:update') && userStore.hasPermission('process:outsource:query');
  const deleteAllowed = () => userStore.hasPermission('process:outsource:delete');
  const canDelete = computed(deleteAllowed);
  const canExport = computed(() => userStore.hasPermission('process:outsource:export'));

  const query = reactive<ProcessOutsourceQueryDTO>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    outsourceType: PROCESS_OUTSOURCE_TYPE_ENUM.CUT_PIECE.value,
    code: undefined,
    name: undefined,
    factoryTypeId: undefined,
    status: undefined,
    headerFilters: undefined,
    headerSort: undefined,
  });

  const rows = ref<ProcessOutsourceVO[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const failed = ref(false);
  const operating = ref(false);
  const exporting = ref(false);
  const switchingRowFieldMap = reactive(new Map<Id, ProcessOutsourceSwitchField>());
  const formRef = ref<InstanceType<typeof ProcessOutsourceForm>>();

  const busy = computed(() => loading.value || operating.value);
  const locked = computed(() => busy.value || exporting.value);

  const ALL_COLUMNS: OutsourceColumnDef[] = [
    { title: '编码', dataIndex: 'code', visibleCheck: () => canView('code'), width: 145 },
    { title: '名称', dataIndex: 'name', visibleCheck: () => canView('name'), width: 170, ellipsis: true },
    { title: '加工厂分类', dataIndex: 'factoryTypeName', visibleCheck: () => canView('factoryTypeId'), width: 130, ellipsis: true },
    { title: '交接点', dataIndex: 'sendType', visibleCheck: () => canView('sendType'), width: 110 },
    { title: '工价', dataIndex: 'price', visibleCheck: () => canView('price'), width: 100 },
    { title: '业务类型', dataIndex: 'businessType', visibleCheck: () => canView('businessType'), width: 135 },
    { title: '特殊工艺类型', dataIndex: 'specialProcessType', visibleCheck: () => canView('specialProcessType'), width: 125 },
    {
      title: '是否外厂裁剪',
      dataIndex: 'isOutsourceCut',
      visibleCheck: () => query.outsourceType === PROCESS_OUTSOURCE_TYPE_ENUM.OUTSOURCE.value && canView('isOutsourceCut'),
      width: 115,
    },
    { title: '是否整件缝制', dataIndex: 'isWholeSew', visibleCheck: () => canView('isWholeSew'), width: 115 },
    { title: '是否启用', dataIndex: 'status', visibleCheck: () => canView('status'), width: 95 },
    { title: '是否扫码入库时过滤', dataIndex: 'isScanInFilter', visibleCheck: () => canView('isScanInFilter'), width: 150 },
    {
      title: '关联工序组',
      dataIndex: 'groupNames',
      visibleCheck: () => canView('groupIds') && userStore.canViewField('processGroup', 'name'),
      width: 160,
      ellipsis: true,
    },
    {
      title: '关联工序',
      dataIndex: 'operationNames',
      visibleCheck: () => canView('operationIds') && userStore.canViewField('processOperation', 'name'),
      width: 180,
      ellipsis: true,
    },
    { title: '是否整件外发', dataIndex: 'isWholeOutsource', visibleCheck: () => canView('isWholeOutsource'), width: 115 },
    { title: '按二次发卡回收', dataIndex: 'backBySecondCard', visibleCheck: () => canView('backBySecondCard'), width: 130 },
    { title: '是否外协入库', dataIndex: 'isOutsourcingIn', visibleCheck: () => canView('isOutsourcingIn'), width: 115 },
    { title: '默认报价单', dataIndex: 'defaultQuote', visibleCheck: () => canView('defaultQuote'), width: 105 },
    { title: '默认款号报价单', dataIndex: 'defaultItemQuote', visibleCheck: () => canView('defaultItemQuote'), width: 130 },
    { title: '默认订单报价单', dataIndex: 'defaultOrderQuote', visibleCheck: () => canView('defaultOrderQuote'), width: 130 },
    { title: '备注', dataIndex: 'remark', visibleCheck: () => canView('remark'), width: 180, ellipsis: true },
    { title: '创建人', dataIndex: 'createByName', visibleCheck: () => canView('createBy'), width: 105 },
    { title: '创建时间', dataIndex: 'createTime', visibleCheck: () => canView('createTime'), width: 160 },
    { title: '更新人', dataIndex: 'updateByName', visibleCheck: () => canView('updateBy'), width: 105 },
    { title: '更新时间', dataIndex: 'updateTime', visibleCheck: () => canView('updateTime'), width: 160 },
  ];

  const allowedColumns = computed<OutsourceColumnDef[]>(() => {
    if (!userStore.permissionsReady) return [];
    return ALL_COLUMNS.filter((col) => col.visibleCheck());
  });

  const columnSignature = computed(() => `${query.outsourceType}:${allowedColumns.value.map((col) => col.dataIndex).join(',')}`);
  const columns = ref<OutsourceColumnDef[]>([]);

  const list = useRecordList<ProcessOutsourceVO>(() => rows.value, {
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

  function handleColumnsChange(next: OutsourceColumnDef[]) {
    const allowedSet = new Set(allowedColumns.value.map((col) => col.dataIndex));
    columns.value = permittedColumns(next, (col) => allowedSet.has(col.dataIndex));
  }

  const actionTargets = computed(() => failed.value ? [] : list.targets);
  const canDeleteTargets = computed(() => actionTargets.value.length > 0 && !actionTargets.value.some((row) => switchingRowFieldMap.has(row.id)));
  const actions = useRecordAction({
    targets: () => actionTargets.value,
    blocked: () => locked.value || failed.value || !userStore.hasPermission('process:outsource:query'),
    leave: leaveEditor,
  });

  function isSwitchDisabled(row: ProcessOutsourceVO, field: ProcessOutsourceSwitchField): boolean {
    if (!updateAllowed() || !canEdit(field) || locked.value || failed.value) return true;
    if (field === 'isOutsourceCut' && query.outsourceType !== PROCESS_OUTSOURCE_TYPE_ENUM.OUTSOURCE.value) return true;
    return switchingRowFieldMap.has(row.id);
  }

  function isSwitchColumnDisabled(row: ProcessOutsourceVO, dataIndex: unknown): boolean {
    return isSwitchDisabled(row, String(dataIndex) as ProcessOutsourceSwitchField);
  }

  function handleInlineSwitchColumn(row: ProcessOutsourceVO, dataIndex: unknown, checked: boolean) {
    void handleInlineSwitch(row, String(dataIndex) as ProcessOutsourceSwitchField, checked);
  }

  async function handleInlineSwitch(row: ProcessOutsourceVO, field: ProcessOutsourceSwitchField, checked: boolean) {
    if (isSwitchDisabled(row, field) || !rows.value.includes(row)) return;
    const prevValue = (row[field] ?? 0) as number;
    const nextValue = checked ? 1 : 0;
    const session = captureSession();

    // 按整行 row.id 加锁，防止连续快点同一行多个开关共用旧 version 触发冲突回滚
    row[field] = nextValue;
    switchingRowFieldMap.set(row.id, field);
    try {
      const res = await processOutsourceApi.switchField({
        id: row.id,
        version: row.version,
        field,
        value: nextValue,
      });
      if (!mounted || !isCurrentSession(session)) return;
      const data = res?.data;
      if (typeof data === 'number') {
        row.version = data;
      } else if (data && typeof data === 'object' && typeof data.version === 'number') {
        row.version = data.version;
      } else {
        row.version = row.version + 1;
      }
      message.success('状态已更新');
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      row[field] = prevValue;
      errorReporter.captureError(error);
    } finally {
      switchingRowFieldMap.delete(row.id);
    }
  }

  function formatYesNo(value: unknown): string {
    if (value === PROCESS_YES_NO_ENUM.YES.value) return PROCESS_YES_NO_ENUM.YES.desc;
    if (value === PROCESS_YES_NO_ENUM.NO.value) return PROCESS_YES_NO_ENUM.NO.desc;
    return '—';
  }

  function formatArrayText(items?: string[] | null): string {
    return Array.isArray(items) && items.length ? items.join('、') : '—';
  }

  function buildQueryParams(): ProcessOutsourceQueryDTO {
    return {
      ...dynamicParams(),
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      outsourceType: query.outsourceType,
      code: query.code?.trim() || undefined,
      name: query.name?.trim() || undefined,
      factoryTypeId: query.factoryTypeId || undefined,
      status: query.status,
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
      const res = await processOutsourceApi.queryPage(buildQueryParams());
      if (!mounted || seq !== querySeq || !isCurrentSession(session)) return false;
      rows.value = Array.isArray(res.data?.list) ? res.data.list : [];
      total.value = Number(res.data?.total ?? 0);
      if (!retained) list.clear();
      return true;
    } catch (error) {
      if (!mounted || seq !== querySeq || !isCurrentSession(session) || isStaleSessionError(error)) return false;
      failed.value = true;
      errorReporter.captureError(error);
      return false;
    } finally {
      if (mounted && seq === querySeq) loading.value = false;
    }
  }

  async function leaveEditor(): Promise<boolean> {
    if (!formRef.value?.open) return true;
    const previous = pendingRefresh;
    if (!(await formRef.value.requestClose())) return false;
    return previous === pendingRefresh || (await pendingRefresh) === true;
  }

  async function handleSelectOutsourceType(outsourceType: number) {
    if (query.outsourceType === outsourceType || locked.value) return;
    if (!(await leaveEditor())) return;
    query.outsourceType = outsourceType;
    query.pageNum = 1;
    await queryPage();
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
    const currentType = query.outsourceType;
    query.code = undefined;
    query.name = undefined;
    query.factoryTypeId = undefined;
    query.status = undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    query.outsourceType = currentType;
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
    await formRef.value?.showCreate(query.outsourceType);
  }

  async function handleOpenDetail() {
    if (!canQuery.value || !list.single || locked.value) return;
    await list.open(list.single);
  }

  function handleDelete() {
    const action = actions.capture(() => deleteAllowed() && canDeleteTargets.value);
    if (!action) return;
    const { items: targets, session } = action;
    const names = actionTargets.value
      .slice(0, 5)
      .map((row) => (canView('name') && row.name) || (canView('code') && row.code) || '当前记录')
      .join('、');
    action.confirm({
      title: `确认删除选中的 ${targets.length} 条外发工序？`,
      content: `${names}${targets.length > 5 ? ' 等' : ''}，若已被加工厂档案关联将拒绝删除。`,
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        operating.value = true;
        try {
          await processOutsourceApi.remove({ items: targets });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`已删除 ${targets.length} 条外发工序`);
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
      await processOutsourceApi.exportExcel(buildQueryParams());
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
    handleSelectOutsourceType,
    handleSearch,
    handleReset,
    handleInlineSwitch,
    isSwitchDisabled,
    handleExportExcel,
    query,
    columns,
    rows,
  });

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => archiveColumns.value,
  );
  const archiveColumns = useArchiveTable(
    () => companyTools.value?.arranged ?? columns.value,
    () => rows.value,
    [
      {
        source: 'processGroup', label: '工序组', slot: 'groups', ids: (row) => row.groupIds ?? row.groupItems?.map((item) => item.id),
        enabled: () => !loading.value && canQuery.value && !failed.value &&
          canView('groupIds') && userStore.canViewField('processGroup', 'name') &&
          referenceVisible('groupNames'),
      },
      {
        source: 'processOperation', label: '关联工序', slot: 'operations', ids: (row) => row.operationIds ?? row.operationItems?.map((item) => item.id),
        enabled: () => !loading.value && canQuery.value && !failed.value &&
          canView('operationIds') && userStore.canViewField('processOperation', 'name') &&
          referenceVisible('operationNames'),
      },
    ]
  );
</script>

<style scoped lang="less">
  @import '../type-navigation.less';

  .process-outsource-page {
    min-width: 0;
    container: process / inline-size;
  }
  .process-outsource-layout {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    min-width: 0;
  }
  .process-outsource-main {
    flex: 1;
    min-width: 0;
  }
  @container process (max-width: 740px) {
    .process-outsource-layout {
      flex-direction: column;
    }
    .process-outsource-main {
      flex: none;
      width: 100%;
    }
  }
</style>
