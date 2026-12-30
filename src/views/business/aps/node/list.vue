<!--
  * 排产档案-生产节点列表主页面（支持名称与订单类型筛选、动态字段快捷筛选、默认全序相邻上下移、删除与全量导出）
  *
  * @author lzl
  * @since 2026-12-28
  -->
<template>
  <div v-if="canQuery" class="aps-node-page">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="handleSearch">
      <a-row class="query-form-row">
        <a-form-item v-if="canView('name')" label="节点名称" class="query-form-item">
          <a-input v-model:value.trim="query.name" allow-clear style="width: 180px" placeholder="请输入节点名称" />
        </a-form-item>

        <a-form-item v-if="canView('orderType')" label="适用订单类型" class="query-form-item">
          <EnumSelect
            v-model:value="query.orderType"
            :options="APS_NODE_ORDER_TYPE_OPTIONS"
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

        <a-form-item class="query-form-item">
          <QuickFilter
            module="apsNode"
            :value="extensionFilter"
            @apply="extensionFilter = $event; handleSearch()"
          />
        </a-form-item>
      </a-row>
    </a-form>

    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canCreate" type="primary" :disabled="locked" @click="handleCreate">
            <template #icon><PlusOutlined /></template>
            新建
          </a-button>
          <a-button
            :disabled="locked || !list.single"
            @click="companyTools ? companyTools.detail(list.single?.id, () => handleOpenDetail()) : handleOpenDetail()"
          >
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

          <CompanyTools ref="companyTools" :targets="list.targets" module="apsNode" :columns="columns" :rows="rows" />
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

      <a-alert v-if="failed" type="error" show-icon message="生产节点列表加载失败，请刷新重试" style="margin-bottom: 12px" />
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
          <template v-if="column.dataIndex === 'nodeType'">
            <a-tag v-if="record.nodeType !== null && record.nodeType !== undefined" :color="record.nodeType === 7 ? 'purple' : 'blue'">
              {{ describeOption(APS_NODE_TYPE_OPTIONS, record.nodeType) }}
            </a-tag>
            <span v-else>—</span>
          </template>
          <template v-else-if="column.dataIndex === 'orderType'">
            <a-tag :color="record.orderType === 0 ? 'blue' : record.orderType === 1 ? 'orange' : 'default'">
              {{ record.orderType === null || record.orderType === undefined ? '通用' : describeOption(APS_NODE_ORDER_TYPE_OPTIONS, record.orderType) }}
            </a-tag>
          </template>
          <template v-else-if="column.dataIndex === 'sourceType'">
            <span>{{ describeOption(APS_NODE_SOURCE_TYPE_OPTIONS, record.sourceType) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'dateType'">
            <span>{{ describeOption(APS_NODE_DATE_TYPE_OPTIONS, record.dateType) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'dateSource'">
            <span>{{ describeOption(APS_NODE_DATE_SOURCE_OPTIONS, record.dateSource) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'termType'">
            <span>{{ describeOption(APS_NODE_TERM_TYPE_OPTIONS, record.termType) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'materialSource'">
            <span>{{ describeOption(APS_NODE_MATERIAL_SOURCE_OPTIONS, record.materialSource) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'mainMaterialFlag'">
            <span>{{ describeOption(APS_NODE_MAIN_MATERIAL_FLAG_OPTIONS, record.mainMaterialFlag) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'processGroupType'">
            <span>{{ describeOption(APS_NODE_PROCESS_GROUP_TYPE_OPTIONS, record.processGroupType) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'sendType'">
            <span>{{ describeOption(APS_NODE_SEND_TYPE_OPTIONS, record.sendType) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'processMatchType'">
            <span>{{ describeOption(APS_NODE_PROCESS_MATCH_TYPE_OPTIONS, record.processMatchType) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'finishPercentType'">
            <span>{{ describeOption(APS_NODE_FINISH_PERCENT_TYPE_OPTIONS, record.finishPercentType) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'qtySource'">
            <span>{{ describeOption(APS_NODE_QTY_SOURCE_OPTIONS, record.qtySource) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'actualRateType'">
            <span>{{ describeOption(APS_NODE_ACTUAL_RATE_TYPE_OPTIONS, record.actualRateType) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'handoverQtyType'">
            <span>{{ describeOption(APS_NODE_HANDOVER_QTY_TYPE_OPTIONS, record.handoverQtyType) }}</span>
          </template>
          <template v-else-if="column.dataIndex === 'releaseStockType'">
            <span>{{ describeOption(APS_NODE_RELEASE_STOCK_TYPE_OPTIONS, record.releaseStockType) }}</span>
          </template>
          <template v-else-if="DECIMAL_COLUMN_KEYS.has(String(column.dataIndex))">
            <span class="decimal">{{ displayDecimal(record[column.dataIndex]) }}</span>
          </template>
          <template v-else-if="YES_NO_COLUMN_KEYS.has(String(column.dataIndex))">
            <span>{{ formatYesNo(record[column.dataIndex]) }}</span>
          </template>
          <template v-else-if="ARRAY_TEXT_COLUMN_KEYS.has(String(column.dataIndex))">
            <span>{{ formatArrayText(record[column.dataIndex]) }}</span>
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

    <ApsNodeForm ref="formRef" :navigation="list.navigation" @reload-list="list.refreshAfterSave(() => fetchRows(true), $event)" />
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>

<script setup lang="ts">
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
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
  import { apsNodeApi } from '/@/api/business/aps/node/node-api';
  import type {
    ApsNodeOrderDirection,
    ApsNodeQueryDTO,
    ApsNodeVO,
  } from '/@/api/business/aps/node/node-model';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { useRecordAction } from '/@/components/business/record-action';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import {
    APS_NODE_ACTUAL_RATE_TYPE_OPTIONS,
    APS_NODE_DATE_SOURCE_OPTIONS,
    APS_NODE_DATE_TYPE_OPTIONS,
    APS_NODE_FINISH_PERCENT_TYPE_OPTIONS,
    APS_NODE_HANDOVER_QTY_TYPE_OPTIONS,
    APS_NODE_MAIN_MATERIAL_FLAG_OPTIONS,
    APS_NODE_MATERIAL_SOURCE_OPTIONS,
    APS_NODE_ORDER_TYPE_OPTIONS,
    APS_NODE_PROCESS_GROUP_TYPE_OPTIONS,
    APS_NODE_PROCESS_MATCH_TYPE_OPTIONS,
    APS_NODE_QTY_SOURCE_OPTIONS,
    APS_NODE_RELEASE_STOCK_TYPE_OPTIONS,
    APS_NODE_SEND_TYPE_OPTIONS,
    APS_NODE_SOURCE_TYPE_OPTIONS,
    APS_NODE_TABLE_ID,
    APS_NODE_TERM_TYPE_OPTIONS,
    APS_NODE_TYPE_OPTIONS,
    APS_NODE_YES_NO_ENUM,
    describeOption,
  } from '/@/constants/business/aps/node/node-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import ApsNodeForm from './form.vue';

  defineOptions({ name: 'ApsNodeList' });

  const CompanyTools = defineAsyncComponent(() => import('/@/components/business/design/company-tools.vue'));

  interface NodeColumnDef {
    title: string;
    dataIndex: string;
    fieldCode: string;
    width?: number;
    ellipsis?: boolean;
  }

  const RESOURCE = 'apsNode';
  const tableId = APS_NODE_TABLE_ID;
  const userStore = useUserStore();

  const DECIMAL_COLUMN_KEYS = new Set(['reachRate', 'fullCapacityRate', 'previousDayRate']);
  const YES_NO_COLUMN_KEYS = new Set([
    'closeNeedQtyFlag',
    'onlineFlag',
    'manualFinishFlag',
    'orderClosedFlag',
    'mergeFlag',
    'byFinishQtyFlag',
    'preciseTimeFlag',
  ]);
  const ARRAY_TEXT_COLUMN_KEYS = new Set([
    'externalProcessNames',
    'sendFactoryNames',
    'receiveFactoryNames',
    'belongFactoryNames',
    'materialCategoryNames',
  ]);

  const ALL_COLUMNS: NodeColumnDef[] = [
    { title: '节点名称', dataIndex: 'name', fieldCode: 'name', width: 160, ellipsis: true },
    { title: '简称', dataIndex: 'shortName', fieldCode: 'shortName', width: 120, ellipsis: true },
    { title: '外部ID', dataIndex: 'externalId', fieldCode: 'externalId', width: 95 },
    { title: '节点类型', dataIndex: 'nodeType', fieldCode: 'nodeType', width: 120 },
    { title: '适用订单类型', dataIndex: 'orderType', fieldCode: 'orderType', width: 110 },
    { title: '序号', dataIndex: 'sortOrder', fieldCode: 'sortOrder', width: 85 },
    { title: '数据来源', dataIndex: 'sourceType', fieldCode: 'sourceType', width: 150 },
    { title: '日期类型', dataIndex: 'dateType', fieldCode: 'dateType', width: 100 },
    { title: '日期来源', dataIndex: 'dateSource', fieldCode: 'dateSource', width: 140 },
    { title: '期限类型', dataIndex: 'termType', fieldCode: 'termType', width: 110 },
    { title: '物料来源', dataIndex: 'materialSource', fieldCode: 'materialSource', width: 100 },
    { title: '主料或全部', dataIndex: 'mainMaterialFlag', fieldCode: 'mainMaterialFlag', width: 105 },
    { title: '结案取需求数', dataIndex: 'closeNeedQtyFlag', fieldCode: 'closeNeedQtyFlag', width: 115 },
    { title: '工序组类型', dataIndex: 'processGroupType', fieldCode: 'processGroupType', width: 110 },
    { title: '工序组', dataIndex: 'processGroupName', fieldCode: 'processGroupId', width: 130, ellipsis: true },
    { title: '交接点', dataIndex: 'sendType', fieldCode: 'sendType', width: 120 },
    { title: '单选加工工序', dataIndex: 'externalProcessName', fieldCode: 'externalProcessId', width: 140, ellipsis: true },
    { title: '多选加工工序', dataIndex: 'externalProcessNames', fieldCode: 'externalProcessIds', width: 160, ellipsis: true },
    { title: '生产工序', dataIndex: 'processName', fieldCode: 'processId', width: 140, ellipsis: true },
    { title: '生产工序匹配方式', dataIndex: 'processMatchType', fieldCode: 'processMatchType', width: 135 },
    { title: '上线工序', dataIndex: 'onlineFlag', fieldCode: 'onlineFlag', width: 95 },
    { title: '发出部门', dataIndex: 'sendFactoryNames', fieldCode: 'sendFactoryIds', width: 150, ellipsis: true },
    { title: '接收部门', dataIndex: 'receiveFactoryNames', fieldCode: 'receiveFactoryIds', width: 150, ellipsis: true },
    { title: '归属部门', dataIndex: 'belongFactoryNames', fieldCode: 'belongFactoryIds', width: 150, ellipsis: true },
    { title: '物料分类', dataIndex: 'materialCategoryNames', fieldCode: 'materialCategoryIds', width: 150, ellipsis: true },
    { title: '订单或样板节点', dataIndex: 'reportNodeName', fieldCode: 'reportNodeCode', width: 140, ellipsis: true },
    { title: '达成率%', dataIndex: 'reachRate', fieldCode: 'reachRate', width: 105 },
    { title: '产能全算', dataIndex: 'fullCapacityRate', fieldCode: 'fullCapacityRate', width: 105 },
    { title: '产能算前一天', dataIndex: 'previousDayRate', fieldCode: 'previousDayRate', width: 115 },
    { title: '实际完成率类型', dataIndex: 'finishPercentType', fieldCode: 'finishPercentType', width: 130 },
    { title: '数量来源', dataIndex: 'qtySource', fieldCode: 'qtySource', width: 130 },
    { title: '实际达成率类型', dataIndex: 'actualRateType', fieldCode: 'actualRateType', width: 130 },
    { title: '交接数量口径', dataIndex: 'handoverQtyType', fieldCode: 'handoverQtyType', width: 115 },
    { title: '手填完成数', dataIndex: 'manualFinishFlag', fieldCode: 'manualFinishFlag', width: 105 },
    { title: '订单结案', dataIndex: 'orderClosedFlag', fieldCode: 'orderClosedFlag', width: 95 },
    { title: '按款/单', dataIndex: 'mergeFlag', fieldCode: 'mergeFlag', width: 95 },
    { title: '当前进度是否考虑完工数量', dataIndex: 'byFinishQtyFlag', fieldCode: 'byFinishQtyFlag', width: 185 },
    { title: '采集时分秒', dataIndex: 'preciseTimeFlag', fieldCode: 'preciseTimeFlag', width: 105 },
    { title: '库存释放方式', dataIndex: 'releaseStockType', fieldCode: 'releaseStockType', width: 120 },
    { title: '备注', dataIndex: 'remark', fieldCode: 'remark', width: 180, ellipsis: true },
    { title: '创建人', dataIndex: 'createByName', fieldCode: 'createBy', width: 110 },
    { title: '创建时间', dataIndex: 'createTime', fieldCode: 'createTime', width: 165 },
    { title: '更新人', dataIndex: 'updateByName', fieldCode: 'updateBy', width: 110 },
    { title: '更新时间', dataIndex: 'updateTime', fieldCode: 'updateTime', width: 165 },
  ];

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canQuery = computed(() => userStore.hasPermission('aps:node:query'));
  const canCreate = computed(() => userStore.hasPermission('aps:node:add'));
  const deleteAllowed = () => userStore.hasPermission('aps:node:delete');
  const canDelete = computed(deleteAllowed);
  const sortAllowed = () => userStore.hasPermission('aps:node:sort') && canEdit('sortOrder');
  const canSort = computed(sortAllowed);
  const canExport = computed(() => userStore.hasPermission('aps:node:export'));

  const query = reactive<ApsNodeQueryDTO>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    name: undefined,
    orderType: undefined,
    headerFilters: undefined,
    headerSort: undefined,
  });

  const extensionFilter = ref<string>();
  const companyTools = shallowRef<InstanceType<typeof CompanyTools>>();
  const rows = shallowRef<ApsNodeVO[]>([]);
  const loadedQuery = ref('');
  const total = ref(0);
  const loading = ref(false);
  const failed = ref(false);
  const operating = ref(false);
  const exporting = ref(false);
  const formRef = ref<InstanceType<typeof ApsNodeForm>>();

  const busy = computed(() => loading.value || operating.value);
  const locked = computed(() => busy.value || exporting.value);

  const allowedColumns = computed<NodeColumnDef[]>(() => {
    if (!userStore.permissionsReady) return [];
    return ALL_COLUMNS.filter((col) => canView(col.fieldCode));
  });

  const columnSignature = computed(() => allowedColumns.value.map((col) => col.dataIndex).join(','));
  const columns = ref<NodeColumnDef[]>([]);

  const list = useRecordList<ApsNodeVO>(() => rows.value, {
    key: (row) => row.id,
    disabled: () => locked.value || failed.value || !canQuery.value,
    isOpen: () => Boolean(formRef.value?.open),
    beforeLeave: async () => (formRef.value ? formRef.value.requestClose() : true),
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

  function handleColumnsChange(next: NodeColumnDef[]) {
    const allowedSet = new Set(allowedColumns.value.map((col) => col.dataIndex));
    columns.value = permittedColumns(next, (col) => allowedSet.has(col.dataIndex));
  }

  const actionTargets = computed(() => failed.value ? [] : list.targets);
  const actions = useRecordAction({
    targets: () => actionTargets.value,
    blocked: () => locked.value || failed.value || !userStore.hasPermission('aps:node:query'),
    leave: leaveEditor,
  });

  /** 仅在默认排序且未开启任何筛选条件时允许相邻上移/下移 */
  const isCustomFilterOrSortActive = computed(() =>
    Boolean(
      query.name?.trim() ||
        query.orderType !== undefined ||
        extensionFilter.value ||
        query.headerSort?.field ||
        (query.headerFilters && query.headerFilters.length > 0)
    )
  );

  const orderBlockedTip = computed(() => {
    if (isCustomFilterOrSortActive.value) return '仅在默认排序且未筛选状态下支持上移/下移';
    return failed.value || loadedQuery.value !== JSON.stringify(buildQueryParams()) ? '请先查询并核对当前节点' : '';
  });

  function orderPair(direction: ApsNodeOrderDirection) {
    const target = list.single;
    if (orderBlockedTip.value || !target) return [];
    const index = rows.value.findIndex((row) => row.id === target.id);
    if (index < 0) return [];
    const adjacent = rows.value[index + (direction === 'UP' ? -1 : 1)];
    return adjacent ? [target, adjacent] : [];
  }

  function canMoveCurrent(direction: ApsNodeOrderDirection): boolean {
    return !failed.value && orderPair(direction).length === 2;
  }

  function formatYesNo(value: unknown): string {
    if (value === APS_NODE_YES_NO_ENUM.YES.value) return APS_NODE_YES_NO_ENUM.YES.desc;
    if (value === APS_NODE_YES_NO_ENUM.NO.value) return APS_NODE_YES_NO_ENUM.NO.desc;
    return '—';
  }

  function formatArrayText(value: unknown): string {
    return Array.isArray(value) && value.length ? value.join('、') : '—';
  }

  function buildQueryParams(): ApsNodeQueryDTO {
    return {
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      name: canView('name') ? query.name?.trim() || undefined : undefined,
      orderType: canView('orderType') ? query.orderType : undefined,
      extensionFilter: extensionFilter.value || undefined,
      headerFilters: query.headerFilters,
      headerSort: query.headerSort,
    };
  }

  let mounted = true;
  let querySeq = 0;

  function queryPage() {
    return fetchRows(false);
  }
  async function fetchRows(afterSave: boolean) {
    if (!canQuery.value) return;
    const seq = ++querySeq;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const params = buildQueryParams();
      const signature = JSON.stringify(params);
      const res = await apsNodeApi.queryPage(params);
      if (!mounted || seq !== querySeq || !isCurrentSession(session)) return;
      rows.value = Array.isArray(res.data?.list) ? res.data.list : [];
      total.value = Number(res.data?.total ?? 0);
      loadedQuery.value = signature;
      if (!afterSave) list.clear();
    } catch (error) {
      if (!mounted || seq !== querySeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === querySeq) loading.value = false;
    }
  }

  async function leaveEditor(): Promise<boolean> {
    if (!formRef.value?.open) return true;
    return (await formRef.value.requestClose()) === true;
  }

  async function handleSearch() {
    if (!(await leaveEditor())) return;
    query.pageNum = 1;
    await queryPage();
  }

  async function handleReset() {
    if (!(await leaveEditor())) return;
    const currentPageSize = query.pageSize;
    extensionFilter.value = undefined;
    query.name = undefined;
    query.orderType = undefined;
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

  async function handleMoveOrder(direction: ApsNodeOrderDirection) {
    const action = actions.capture(sortAllowed, () => orderPair(direction));
    if (!action || !(await action.prepare()) || !action.valid()) return;
    const { items: [target, adjacent], session } = action;
    operating.value = true;
    try {
      await apsNodeApi.moveOrder({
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
      .map((row) => (canView('name') && row.name) || '当前记录')
      .join('、');
    action.confirm({
      title: `确认删除选中的 ${targets.length} 条生产节点？`,
      content: `${names}${targets.length > 5 ? ' 等' : ''}，若已被加工厂、生产流程、生产周期或生产订单引用将拒绝删除。`,
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        operating.value = true;
        try {
          await apsNodeApi.remove({ items: targets });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`已删除 ${targets.length} 条生产节点`);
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
      await apsNodeApi.exportExcel(buildQueryParams());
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
    handleDelete,
    handleExportExcel,
    canMoveCurrent,
    query,
    columns,
    rows,
  });

  const displayedColumns = computed(() => companyTools.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: includesColumn, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => recordColumns.value
  );
  const referenceColumns = useProductionReferences(() => rows.value, [
    {
      source: 'processGroup', label: '工序组', slot: 'processGroupId',
      enabled: () => canQuery.value && canView('processGroupId') && includesColumn('processGroupName'), id: row => row.processGroupId,
    },
    {
      source: 'processOutsource', label: '单选加工工序', slot: 'externalProcessId',
      enabled: () => canQuery.value && canView('externalProcessId') && includesColumn('externalProcessName'), id: row => row.externalProcessId,
    },
    {
      source: 'processOutsource', label: '多选加工工序', slot: 'externalProcessIds',
      enabled: () => canQuery.value && canView('externalProcessIds') && includesColumn('externalProcessNames'), id: row => row.externalProcessIds,
    },
    {
      source: 'processOperation', label: '生产工序', slot: 'processId',
      enabled: () => canQuery.value && canView('processId') && includesColumn('processName'), id: row => row.processId,
    },
    {
      source: 'partnerFactory', label: '发出部门', slot: 'sendFactoryIds',
      enabled: () => canQuery.value && canView('sendFactoryIds') && includesColumn('sendFactoryNames'), id: row => row.sendFactoryIds,
    },
    {
      source: 'partnerFactory', label: '接收部门', slot: 'receiveFactoryIds',
      enabled: () => canQuery.value && canView('receiveFactoryIds') && includesColumn('receiveFactoryNames'), id: row => row.receiveFactoryIds,
    },
    {
      source: 'partnerFactory', label: '归属部门', slot: 'belongFactoryIds',
      enabled: () => canQuery.value && canView('belongFactoryIds') && includesColumn('belongFactoryNames'), id: row => row.belongFactoryIds,
    },
    {
      source: 'materialCategory', label: '物料分类', slot: 'materialCategoryIds',
      enabled: () => canQuery.value && canView('materialCategoryIds') && includesColumn('materialCategoryNames'), id: row => row.materialCategoryIds,
    },
  ]);
  const recordColumns = computed(() => [...displayedColumns.value, ...referenceColumns.value]);
</script>

<style scoped lang="less">
  .aps-node-page {
    min-width: 0;
  }
</style>
