<!--
  * 部位档案列表主页面（左 4 种固定部位类型 + 中多级部位树表 + 右只读关联工序分页子表，窄屏自适应堆叠）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <div v-if="canQuery" class="process-part-page">
    <div class="process-part-layout">
      <!-- 左栏：4 种固定部位类型导航 -->
      <a-card size="small" :bordered="false" class="process-part-types" title="部位类型">
        <a-list size="small" :bordered="false" :data-source="PROCESS_PART_TYPE_OPTIONS">
          <template #renderItem="{ item }">
            <a-list-item
              class="part-type-item"
              :class="{ 'is-active': query.partType === item.value }"
              @click="handleSelectPartType(item.value)"
            >
              <span>{{ item.desc }}</span>
            </a-list-item>
          </template>
        </a-list>
      </a-card>

      <!-- 中栏：部位多级树表主工作区 -->
      <div class="process-part-main">
        <a-form class="query-form" :model="query" :disabled="busy" @finish="handleSearch">
          <a-row class="query-form-row">
            <a-form-item v-if="canView('code')" label="编码" class="query-form-item">
              <a-input v-model:value.trim="query.code" allow-clear style="width: 140px" placeholder="部位编码" />
            </a-form-item>

            <a-form-item v-if="canView('name')" label="名称" class="query-form-item">
              <a-input v-model:value.trim="query.name" allow-clear style="width: 150px" placeholder="部位名称" />
            </a-form-item>

            <a-form-item v-if="canView('status')" label="状态" class="query-form-item">
              <EnumSelect
                v-model:value="query.status"
                enum-name="PROCESS_ENABLE_STATUS_ENUM"
                :options="PROCESS_ENABLE_STATUS_OPTIONS"
                width="110px"
                placeholder="全部"
              />
            </a-form-item>

            <a-form-item v-if="canView('remark')" label="备注" class="query-form-item">
              <a-input v-model:value.trim="query.remark" allow-clear style="width: 140px" placeholder="备注" />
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
          <a-form-item class="query-form-item"><QuickFilter module="processPart" :value="extensionFilter" @apply="value => { extensionFilter = value; handleSearch(); }" /></a-form-item>
        </a-row>
        </a-form>

        <a-card size="small" :bordered="false">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-button v-if="canCreate" type="primary" :disabled="locked" @click="handleCreate(false)">
                <template #icon><PlusOutlined /></template>
                新建
              </a-button>
              <a-button v-if="canCreate && canEdit('parentId')" :disabled="locked || !list.single" @click="handleCreate(true)">
                新增下级
              </a-button>
              <a-button :disabled="locked || !list.current" @click="companyTools ? companyTools.detail(list.current?.id, () => handleOpenDetail()) : handleOpenDetail()">
                <template #icon><EyeOutlined /></template>
                详情
              </a-button>
              <a-button v-if="canEnable" :disabled="locked || !canBatchEnable" @click="handleChangeStatus(true)">
                <template #icon><CheckOutlined /></template>
                启用
              </a-button>
              <a-button v-if="canDisable" :disabled="locked || !canBatchDisable" @click="handleChangeStatus(false)">
                <template #icon><StopOutlined /></template>
                停用
              </a-button>
              <a-button v-if="canSort" :disabled="locked || !canMoveCurrent('UP')" :title="orderBlockedTip" @click="handleMoveOrder('UP')">
                <template #icon><ArrowUpOutlined /></template>
                上移
              </a-button>
              <a-button v-if="canSort" :disabled="locked || !canMoveCurrent('DOWN')" :title="orderBlockedTip" @click="handleMoveOrder('DOWN')">
                <template #icon><ArrowDownOutlined /></template>
                下移
              </a-button>
              <a-button v-if="canMove" :disabled="locked || !list.single" @click="openMoveModal">
                移动
              </a-button>
              <a-button v-if="canView('parentId')" @click="toggleExpandAll">{{ expanded ? '全部收起' : '全部展开' }}</a-button>
              <a-button v-if="canDelete" danger :disabled="locked || !actionTargets.length" @click="handleDelete">
                <template #icon><DeleteOutlined /></template>
                删除
              </a-button>
              <a-button v-if="canImport" :disabled="locked" @click="openImport">
                <template #icon><ImportOutlined /></template>
                导入
              </a-button>
              <a-button v-if="canExport" :loading="exporting" :disabled="locked" @click="handleExportExcel">
                <template #icon><ExportOutlined /></template>
                导出
              </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="processPart" :columns="columns" :rows="treeRows" />
        </div>

            <div class="table-setting-block">
              <TableOperator
                v-if="userStore.permissionsReady"
                :key="columnSignature"
                :model-value="columns"
                :table-id="partTableId"
                :refresh="queryTree"
                @update:model-value="handleColumnsChange"
              />
            </div>
          </div>

          <a-alert v-if="failed" type="error" show-icon message="部位档案列表加载失败，请刷新重试" style="margin-bottom: 12px" />
          <RecordTable
            v-else
            :columns="companyTools?.arranged ?? columns"
            :data-source="treeRows"
            :expanded-row-keys="manualExpandedKeys ?? allNodeIds"
            :pagination="false"
            :loading="loading"
            size="small"
            bordered
            row-key="id"
            v-bind="list.table"
            :scroll="{ x: 'max-content' }"
            @expanded-rows-change="handleExpandedRowsChange"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.dataIndex === 'status'">
                <EnumTag enum-name="PROCESS_ENABLE_STATUS_ENUM" :value="record.status" />
              </template>
              <template v-else-if="column.dataIndex === 'partIdentification'">
                <EnumTag enum-name="PROCESS_PART_IDENTIFICATION_ENUM" :value="record.partIdentification" />
              </template>
              <template v-else-if="column.dataIndex === 'isAccessoryBomPart'">
                <span>{{ formatYesNo(record.isAccessoryBomPart) }}</span>
              </template>
            </template>
          </RecordTable>

          <div v-if="!failed" class="query-table-page">
            <span class="record-count">已选 {{ list.selected.length }} 条</span>
            <span>共 {{ flatRows.length }} 条</span>
          </div>
        </a-card>
      </div>

      <!-- 右栏：只读关联工序分页子表（复用 /admin/process/operation/page?partId=...） -->
      <a-card v-if="canQueryOperation" size="small" :bordered="false" class="process-part-relations" :title="relationTitle">
        <div class="table-btn-block">
          <div class="table-operate-block">
            <span class="relation-hint">只读展示关联到当前部位的工序档案</span>
            <a-button v-if="list.current" :disabled="opLoading" @click="handleOpReset">重置</a-button>
          </div>
          <div class="table-setting-block">
            <TableOperator
              v-if="userStore.permissionsReady"
              :key="opColumnSignature"
              :model-value="opColumns"
              :table-id="partOpTableId"
              :show-fullscreen="false"
              :refresh="queryRelatedOperations"
              @update:model-value="handleOpColumnsChange"
            />
          </div>
        </div>

        <a-empty v-if="!list.current" description="请在左侧选择一个部位查看关联工序" />
        <template v-else>
          <a-alert v-if="opFailed" type="error" show-icon message="关联工序加载失败，请刷新重试" style="margin-bottom: 12px" />
          <RecordTable
            v-else
            :columns="opColumns"
            :data-source="opRows"
            :query="opQuery"
            @query-change="handleOpSearch"
            :pagination="false"
            :loading="opLoading"
            size="small"
            bordered
            row-key="id"
            :scroll="{ x: 'max-content' }"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="OP_DECIMAL_KEYS.has(String(column.dataIndex))">
                {{ displayDecimal(record[column.dataIndex]) }}
              </template>
              <template v-else-if="column.dataIndex === 'status'">
                <EnumTag enum-name="PROCESS_ENABLE_STATUS_ENUM" :value="record.status" />
              </template>
              <template v-else-if="column.dataIndex === 'checkState'">
                <EnumTag enum-name="PROCESS_CHECK_STATE_ENUM" :value="record.checkState" />
              </template>
            </template>
          </RecordTable>

          <div v-if="!opFailed" class="query-table-page">
            <a-pagination
              size="small"
              :current="opQuery.pageNum"
              :page-size="opQuery.pageSize"
              show-size-changer
              show-less-items
              show-quick-jumper
              :show-total="showTableTotal"
              :page-size-options="PAGE_SIZE_OPTIONS"
              :total="opTotal"
              @change="handleOpPageChange"
            />
          </div>
        </template>
      </a-card>
    </div>

    <ProcessPartForm ref="formRef" :navigation="list.navigation" :same-type-tree="treeRows" @reload-list="queryTree" />

    <ExcelImport
      ref="importRef"
      title="导入部位档案（11 列仅新增模板）"
      :columns="PART_IMPORT_COLUMNS"
      :api="processPartImportApi"
      @success="queryTree"
    />

    <a-modal
      v-model:open="moveModalOpen"
      title="移动部位（仅限同部位类型内）"
      :mask-closable="false"
      :closable="!operating"
      @cancel="moveModalOpen = false"
    >
      <a-form layout="vertical">
        <a-form-item label="目标上级部位">
          <a-tree-select
            v-model:value="moveTargetParentId"
            :tree-data="moveTargetTreeOptions"
            v-bind="treeScrollProps(moveTargetTreeOptions)"
            tree-default-expand-all
            show-search
            tree-node-filter-prop="title"
            placeholder="请选择同类型目标上级部位"
            style="width: 100%"
          />
        </a-form-item>
      </a-form>
      <template #footer>
        <a-space style="display: flex; justify-content: flex-start">
          <a-button :disabled="operating" @click="moveModalOpen = false">取消</a-button>
          <a-button type="primary" :loading="operating" :disabled="moveTargetParentId === undefined" @click="handleConfirmMove">确定</a-button>
        </a-space>
      </template>
    </a-modal>
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>

<script setup lang="ts">
  import { treeScrollProps } from '/@/utils/tree-select';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import {ref as filterRef} from 'vue';
  const extensionFilter = filterRef<string>();
  import {filterTree} from '/@/components/business/design/tree-filter';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import {
    ArrowDownOutlined,
    ArrowUpOutlined,
    CheckOutlined,
    DeleteOutlined,
    ExportOutlined,
    EyeOutlined,
    ImportOutlined,
    PlusOutlined,
    ReloadOutlined,
    SearchOutlined,
    StopOutlined,
  } from '@ant-design/icons-vue';
  import type { ProcessOrderDirection } from '/@/api/business/process/group/group-model';
  import { processOperationApi } from '/@/api/business/process/operation/operation-api';
  import type { ProcessOperationQueryDTO, ProcessOperationVO } from '/@/api/business/process/operation/operation-model';
  import { processPartApi, processPartImportApi } from '/@/api/business/process/part/part-api';
  import type {
    ProcessPartImportDTO,
    ProcessPartQueryDTO,
    ProcessPartTargetDTO,
    ProcessPartVO,
  } from '/@/api/business/process/part/part-model';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import {
    PROCESS_ENABLE_STATUS_ENUM,
    PROCESS_ENABLE_STATUS_OPTIONS,
    PROCESS_PART_TYPE_ENUM,
    PROCESS_PART_TYPE_OPTIONS,
    PROCESS_YES_NO_ENUM,
  } from '/@/constants/business/process/process-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import ProcessPartForm from './form.vue';

  defineOptions({ name: 'ProcessPartList' });

  interface ColumnDef {
    title: string;
    dataIndex: string;
    visibleCheck: () => boolean;
    width?: number;
    ellipsis?: boolean;
  }

  const RESOURCE = 'processPart';
  const OP_RESOURCE = 'processOperation';
  const partTableId = TABLE_ID_CONST.BUSINESS.PROCESS_PART;
  const partOpTableId = TABLE_ID_CONST.BUSINESS.PROCESS_PART_OPERATION;
  const userStore = useUserStore();

  const OP_DECIMAL_KEYS = new Set(['price', 'dozenPrice', 'workHours']);

  const PART_IMPORT_COLUMNS: ExcelImportColumn<ProcessPartImportDTO>[] = [
    { field: 'partType', title: '部位类型', width: 120 },
    { field: 'parentCode', title: '上级部位编码', width: 140 },
    { field: 'code', title: '编码', width: 140 },
    { field: 'shortCode', title: '编码简称', width: 120 },
    { field: 'name', title: '名称', width: 150 },
    { field: 'nameEn', title: '英文名称', width: 140 },
    { field: 'nameTw', title: '繁体名称', width: 140 },
    { field: 'nameVi', title: '越南名称', width: 140 },
    { field: 'nameJa', title: '日本名称', width: 140 },
    { field: 'isAccessoryBomPart', title: '是否辅料BOM默认部位', width: 160 },
    { field: 'remark', title: '备注', width: 180 },
  ];

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);
  const canViewOp = (field: string) => userStore.canViewField(OP_RESOURCE, field);

  const canQuery = computed(() => userStore.hasPermission('process:part:query'));
  const canCreate = computed(() => userStore.hasPermission('process:part:create'));
  const canDelete = computed(() => userStore.hasPermission('process:part:delete'));
  const canEnable = computed(() => userStore.hasPermission('process:part:enable') && canEdit('status'));
  const canDisable = computed(() => userStore.hasPermission('process:part:disable') && canEdit('status'));
  const canSort = computed(() => userStore.hasPermission('process:part:sort') && canEdit('sortOrder'));
  const canMove = computed(() => userStore.hasPermission('process:part:move') && canEdit('parentId'));
  const canImport = computed(() => userStore.hasPermission('process:part:import'));
  const canExport = computed(() => userStore.hasPermission('process:part:export'));
  const canQueryOperation = computed(() => canQuery.value && userStore.hasPermission('process:operation:query') && canViewOp('partIds'));

  const ALL_PART_COLUMNS: ColumnDef[] = [
    { title: '名称', dataIndex: 'name', visibleCheck: () => canView('name'), width: 170, ellipsis: true },
    { title: '编码', dataIndex: 'code', visibleCheck: () => canView('code'), width: 140 },
    { title: '编码简称', dataIndex: 'shortCode', visibleCheck: () => canView('shortCode'), width: 105 },
    {
      title: '默认工序',
      dataIndex: 'defaultOperationName',
      visibleCheck: () => canView('defaultOperationId') && canViewOp('name'),
      width: 140,
      ellipsis: true,
    },
    { title: '辅料BOM默认部位', dataIndex: 'isAccessoryBomPart', visibleCheck: () => canView('isAccessoryBomPart'), width: 135 },
    { title: '部位标识', dataIndex: 'partIdentification', visibleCheck: () => canView('partIdentification'), width: 100 },
    { title: '排序号', dataIndex: 'sortOrder', visibleCheck: () => canView('sortOrder'), width: 80 },
    { title: '状态', dataIndex: 'status', visibleCheck: () => canView('status'), width: 85 },
    { title: '英文名称', dataIndex: 'nameEn', visibleCheck: () => canView('nameEn'), width: 130, ellipsis: true },
    { title: '繁体名称', dataIndex: 'nameTw', visibleCheck: () => canView('nameTw'), width: 130, ellipsis: true },
    { title: '越南名称', dataIndex: 'nameVi', visibleCheck: () => canView('nameVi'), width: 130, ellipsis: true },
    { title: '日本名称', dataIndex: 'nameJa', visibleCheck: () => canView('nameJa'), width: 130, ellipsis: true },
    { title: '备注', dataIndex: 'remark', visibleCheck: () => canView('remark'), width: 160, ellipsis: true },
    { title: '创建人', dataIndex: 'createByName', visibleCheck: () => canView('createBy'), width: 100 },
    { title: '创建时间', dataIndex: 'createTime', visibleCheck: () => canView('createTime'), width: 160 },
    { title: '更新人', dataIndex: 'updateByName', visibleCheck: () => canView('updateBy'), width: 100 },
    { title: '更新时间', dataIndex: 'updateTime', visibleCheck: () => canView('updateTime'), width: 160 },
  ];

  const ALL_OP_COLUMNS: ColumnDef[] = [
    { title: '工序编码', dataIndex: 'code', visibleCheck: () => canViewOp('code'), width: 130 },
    { title: '工序名称', dataIndex: 'name', visibleCheck: () => canViewOp('name'), width: 150, ellipsis: true },
    {
      title: '工序组',
      dataIndex: 'groupName',
      visibleCheck: () => canViewOp('groupId') && userStore.canViewField('processGroup', 'name'),
      width: 110,
      ellipsis: true,
    },
    { title: '工价', dataIndex: 'price', visibleCheck: () => canViewOp('price'), width: 90 },
    { title: '打单价', dataIndex: 'dozenPrice', visibleCheck: () => canViewOp('dozenPrice'), width: 90 },
    { title: '工时', dataIndex: 'workHours', visibleCheck: () => canViewOp('workHours'), width: 90 },
    { title: '状态', dataIndex: 'status', visibleCheck: () => canViewOp('status'), width: 80 },
    { title: '审核', dataIndex: 'checkState', visibleCheck: () => canViewOp('checkState'), width: 80 },
  ];

  const query = reactive<ProcessPartQueryDTO>({
    partType: PROCESS_PART_TYPE_ENUM.CUTTING_PART.value,
    code: undefined,
    name: undefined,
    status: undefined,
    remark: undefined,
  });

  const treeRows = shallowRef<ProcessPartVO[]>([]);
  const loading = ref(false);
  const failed = ref(false);
  const operating = ref(false);
  const exporting = ref(false);
  const expanded = ref(true);
  const manualExpandedKeys = ref<Array<string | number> | undefined>(undefined);
  const formRef = ref<InstanceType<typeof ProcessPartForm>>();
  const importRef = ref<{ open(): void }>();

  const moveModalOpen = ref(false);
  const moveTargetParentId = ref<Id | undefined>(undefined);

  // 右侧关联工序分页状态
  const opQuery = reactive<ProcessOperationQueryDTO>({ pageNum: 1, pageSize: PAGE_SIZE });
  const opRows = shallowRef<ProcessOperationVO[]>([]);
  const opTotal = ref(0);
  const opLoading = ref(false);
  const opFailed = ref(false);

  const busy = computed(() => loading.value || operating.value);
  const locked = computed(() => busy.value || exporting.value);

  function flattenTree(nodes: ProcessPartVO[]): ProcessPartVO[] {
    const out: ProcessPartVO[] = [];
    const walk = (items: ProcessPartVO[]) => {
      for (const item of items) {
        out.push(item);
        if (item.children?.length) walk(item.children);
      }
    };
    walk(nodes);
    return out;
  }

  const flatRows = computed(() => flattenTree(treeRows.value));
  const allNodeIds = computed(() => (expanded.value ? flatRows.value.map((r) => r.id) : []));

  const allowedColumns = computed(() => (userStore.permissionsReady ? ALL_PART_COLUMNS.filter((col) => col.visibleCheck()) : []));
  const columnSignature = computed(() => allowedColumns.value.map((col) => col.dataIndex).join(','));
  const columns = ref<ColumnDef[]>([]);

  const allowedOpColumns = computed(() => (userStore.permissionsReady ? ALL_OP_COLUMNS.filter((col) => col.visibleCheck()) : []));
  const opColumnSignature = computed(() => allowedOpColumns.value.map((col) => col.dataIndex).join(','));
  const opColumns = ref<ColumnDef[]>([]);

  const list = useRecordList<ProcessPartVO>(() => treeRows.value, {
    key: (row) => row.id,
    disabled: () => locked.value,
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

  watch(
    opColumnSignature,
    () => {
      opColumns.value = allowedOpColumns.value.map((col) => ({ ...col }));
    },
    { immediate: true }
  );

  function handleColumnsChange(next: ColumnDef[]) {
    const allowedSet = new Set(allowedColumns.value.map((col) => col.dataIndex));
    columns.value = permittedColumns(next, (col) => allowedSet.has(col.dataIndex), {
      fallback: () => allowedColumns.value.map((col) => ({ ...col })),
    });
  }

  function handleOpColumnsChange(next: ColumnDef[]) {
    const allowedSet = new Set(allowedOpColumns.value.map((col) => col.dataIndex));
    const filtered = next.filter((col) => allowedSet.has(col.dataIndex));
    opColumns.value = filtered.length ? filtered : allowedOpColumns.value.map((col) => ({ ...col }));
  }

  const relationTitle = computed(() => {
    const cur = list.current;
    if (!cur) return '关联工序';
    const label = [canView('code') ? cur.code : '', canView('name') ? cur.name : ''].filter(Boolean).join(' · ');
    return label ? `关联工序 - ${label}` : '关联工序';
  });

  const actionTargets = computed<ProcessPartVO[]>(() => {
    if (list.selected.length) return list.selected;
    return list.current ? [list.current] : [];
  });

  const canBatchEnable = computed(
    () =>
      actionTargets.value.length > 0 &&
      actionTargets.value.every((row) => row.status === undefined || row.status === null || row.status === PROCESS_ENABLE_STATUS_ENUM.DISABLED.value)
  );
  const canBatchDisable = computed(
    () =>
      actionTargets.value.length > 0 &&
      actionTargets.value.every((row) => row.status === undefined || row.status === null || row.status === PROCESS_ENABLE_STATUS_ENUM.ENABLED.value)
  );

  const isFilteredView = computed(() => Boolean(query.code?.trim() || query.name?.trim() || query.remark?.trim() || query.status !== undefined));
  const orderBlockedTip = computed(() => (isFilteredView.value ? '筛选视图下不支持同级上移/下移' : ''));

  function findSiblings(nodes: ProcessPartVO[], targetId: Id): { siblings: ProcessPartVO[]; index: number } | null {
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].id === targetId) return { siblings: nodes, index: i };
      if (nodes[i].children?.length) {
        const found = findSiblings(nodes[i].children!, targetId);
        if (found) return found;
      }
    }
    return null;
  }

  function canMoveCurrent(direction: ProcessOrderDirection): boolean {
    if (isFilteredView.value || !list.current) return false;
    const found = findSiblings(treeRows.value, list.current.id);
    if (!found) return false;
    return direction === 'UP' ? found.index > 0 : found.index < found.siblings.length - 1;
  }

  interface MoveTreeOption {
    value: Id;
    title: string;
    disabled?: boolean;
    children?: MoveTreeOption[];
  }

  function collectDescendantIds(nodes: ProcessPartVO[], targetId: Id, acc: Set<Id>) {
    for (const node of nodes) {
      if (node.id === targetId) {
        const mark = (cur: ProcessPartVO) => {
          acc.add(cur.id);
          cur.children?.forEach(mark);
        };
        mark(node);
        return;
      }
      if (node.children?.length) collectDescendantIds(node.children, targetId, acc);
    }
  }

  const moveTargetTreeOptions = computed<MoveTreeOption[]>(() => {
    const exclude = new Set<Id>();
    if (list.single) collectDescendantIds(treeRows.value, list.single.id, exclude);
    const convert = (nodes: ProcessPartVO[]): MoveTreeOption[] =>
      nodes.map((node) => ({
        value: node.id,
        title: [canView('code') ? node.code : '', canView('name') ? node.name : ''].filter(Boolean).join(' · ') || '未命名部位',
        disabled: exclude.has(node.id),
        children: node.children?.length ? convert(node.children) : undefined,
      }));
    return [{ value: '0', title: '设为顶级部位' }, ...convert(treeRows.value)];
  });

  function formatYesNo(value: unknown): string {
    if (value === PROCESS_YES_NO_ENUM.YES.value) return PROCESS_YES_NO_ENUM.YES.desc;
    if (value === PROCESS_YES_NO_ENUM.NO.value) return PROCESS_YES_NO_ENUM.NO.desc;
    return '—';
  }

  function buildQueryParams(): ProcessPartQueryDTO {
    return {
      partType: query.partType,
      code: query.code?.trim() || undefined,
      name: query.name?.trim() || undefined,
      status: query.status,
      remark: query.remark?.trim() || undefined,
    };
  }

  let mounted = true;
  let treeSeq = 0;
  let opSeq = 0;

  async function queryTree() {
    if (!canQuery.value) return;
    const seq = ++treeSeq;
    const session = captureSession();
    loading.value = true;
    failed.value = false;
    try {
      const result = await processPartApi.queryTree(buildQueryParams());
      const res={data:await filterTree('processPart',result.data ?? [],extensionFilter.value)};
      if (!mounted || seq !== treeSeq || !isCurrentSession(session)) return;
      treeRows.value = Array.isArray(res.data) ? res.data : [];
      list.clear();
    } catch (error) {
      if (!mounted || seq !== treeSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === treeSeq) loading.value = false;
    }
  }

  async function queryRelatedOperations() {
    if (!canQueryOperation.value || !list.current) {
      opSeq += 1;
      opRows.value = [];
      opTotal.value = 0;
      opFailed.value = false;
      opLoading.value = false;
      return;
    }
    const partId = list.current.id;
    const seq = ++opSeq;
    const session = captureSession();
    opLoading.value = true;
    opFailed.value = false;
    try {
      const res = await processOperationApi.queryPage({
        ...opQuery,
        partId,
      });
      if (!mounted || seq !== opSeq || list.current?.id !== partId || !isCurrentSession(session)) return;
      opRows.value = Array.isArray(res.data?.list) ? res.data.list : [];
      opTotal.value = Number(res.data?.total ?? 0);
    } catch (error) {
      if (!mounted || seq !== opSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      opFailed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === opSeq) opLoading.value = false;
    }
  }

  function handleOpSearch() {
    opQuery.pageNum = 1;
    return queryRelatedOperations();
  }

  function handleOpReset() {
    opQuery.headerFilters = undefined;
    opQuery.headerSort = undefined;
    return handleOpSearch();
  }

  watch([() => list.current?.id, canQueryOperation, opColumnSignature], () => {
    opRows.value = [];
    opTotal.value = 0;
    void handleOpReset();
  });

  async function leaveEditor(): Promise<boolean> {
    if (!formRef.value?.open) return true;
    return (await formRef.value.requestClose()) === true;
  }

  async function handleSelectPartType(partType: number) {
    if (query.partType === partType || locked.value) return;
    if (!(await leaveEditor())) return;
    query.partType = partType;
    list.locate(undefined);
    manualExpandedKeys.value = undefined;
    opRows.value = [];
    opTotal.value = 0;
    await queryTree();
  }

  async function handleSearch() {
    if (!(await leaveEditor())) return;
    await queryTree();
  }

  async function handleReset() {
    extensionFilter.value = undefined;
    if (!(await leaveEditor())) return;
    query.code = undefined;
    query.name = undefined;
    query.status = undefined;
    query.remark = undefined;
    await queryTree();
  }

  function handleExpandedRowsChange(keys: Array<string | number>) {
    manualExpandedKeys.value = keys;
  }

  function toggleExpandAll() {
    manualExpandedKeys.value = undefined;
    expanded.value = !expanded.value;
  }

  async function handleCreate(asChild: boolean) {
    if (!canCreate.value || locked.value) return;
    if (!(await leaveEditor())) return;
    const parentId = asChild && list.single ? list.single.id : '0';
    await formRef.value?.showCreate(query.partType, parentId);
  }

  async function handleOpenDetail() {
    if (!list.current || locked.value) return;
    await list.open(list.current);
  }

  function toTargets(items: ProcessPartVO[]): ProcessPartTargetDTO[] {
    return items.map((row) => ({ id: row.id, version: row.version }));
  }

  function handleChangeStatus(enable: boolean) {
    const allowed = enable ? canEnable.value && canBatchEnable.value : canDisable.value && canBatchDisable.value;
    if (!allowed || operating.value) return;
    const targets = toTargets(actionTargets.value);
    const actionText = enable ? '启用' : '停用';
    Modal.confirm({
      title: `确认${actionText}选中的 ${targets.length} 条部位档案？`,
      okText: actionText,
      cancelText: '取消',
      onOk: async () => {
        if (!(await leaveEditor())) return;
        const session = captureSession();
        operating.value = true;
        try {
          if (enable) await processPartApi.enable({ items: targets });
          else await processPartApi.disable({ items: targets });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`已${actionText} ${targets.length} 条部位档案`);
          await queryTree();
        } catch (error) {
          if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
          errorReporter.captureError(error);
        } finally {
          if (mounted) operating.value = false;
        }
      },
    });
  }

  async function handleMoveOrder(direction: ProcessOrderDirection) {
    if (!canSort.value || operating.value || !list.current || !canMoveCurrent(direction)) return;
    if (!(await leaveEditor())) return;
    const target = list.current;
    const session = captureSession();
    operating.value = true;
    try {
      await processPartApi.moveOrder({ id: target.id, version: target.version, direction });
      if (!mounted || !isCurrentSession(session)) return;
      message.success(direction === 'UP' ? '已上移' : '已下移');
      await queryTree();
      list.locate(target.id);
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) operating.value = false;
    }
  }

  function openMoveModal() {
    if (!canMove.value || !list.single || locked.value) return;
    moveTargetParentId.value = list.single.parentId || '0';
    moveModalOpen.value = true;
  }

  async function handleConfirmMove() {
    if (!list.single || moveTargetParentId.value === undefined || operating.value) return;
    const target = list.single;
    if ((target.parentId || '0') === moveTargetParentId.value) {
      message.warning('目标上级部位未发生变化');
      return;
    }
    if (!(await leaveEditor())) return;
    const session = captureSession();
    operating.value = true;
    try {
      await processPartApi.move({
        id: target.id,
        version: target.version,
        targetParentId: moveTargetParentId.value,
      });
      if (!mounted || !isCurrentSession(session)) return;
      message.success('部位已移动');
      moveModalOpen.value = false;
      await queryTree();
      list.locate(target.id);
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) operating.value = false;
    }
  }

  function handleDelete() {
    if (!canDelete.value || operating.value || !actionTargets.value.length) return;
    const targets = toTargets(actionTargets.value);
    const names = actionTargets.value
      .slice(0, 5)
      .map((row) => row.name || row.code || '当前记录')
      .join('、');
    Modal.confirm({
      title: `确认删除选中的 ${targets.length} 条部位档案？`,
      content: `${names}${targets.length > 5 ? ' 等' : ''}，存在子部位或已被工序档案关联时将拒绝删除。`,
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        if (!(await leaveEditor())) return;
        const session = captureSession();
        operating.value = true;
        try {
          await processPartApi.remove({ items: targets });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`已删除 ${targets.length} 条部位档案`);
          await queryTree();
        } catch (error) {
          if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
          errorReporter.captureError(error);
        } finally {
          if (mounted) operating.value = false;
        }
      },
    });
  }

  function openImport() {
    if (!canImport.value || locked.value) return;
    importRef.value?.open();
  }

  async function handleExportExcel() {
    if (!canExport.value || exporting.value) return;
    const session = captureSession();
    exporting.value = true;
    try {
      await processPartApi.exportExcel(buildQueryParams());
      if (!mounted || !isCurrentSession(session)) return;
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) exporting.value = false;
    }
  }

  async function handleOpPageChange(page: number, pageSize: number) {
    opQuery.pageNum = page;
    opQuery.pageSize = pageSize;
    await queryRelatedOperations();
  }

  onMounted(() => {
    if (canQuery.value) {
      void queryTree();
    }
  });

  onBeforeUnmount(() => {
    mounted = false;
    treeSeq += 1;
    opSeq += 1;
  });

  defineExpose({
    queryTree,
    queryRelatedOperations,
    handleSelectPartType,
    handleSearch,
    handleReset,
    handleMoveOrder,
    handleExportExcel,
    canMoveCurrent,
    query,
    columns,
    opColumns,
    treeRows,
    opRows,
  });
</script>

<style scoped lang="less">
  .process-part-page {
    min-width: 0;
  }
  .process-part-layout {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    min-width: 0;
  }
  .process-part-types {
    width: 170px;
    flex-shrink: 0;
  }
  .part-type-item {
    cursor: pointer;
    padding: 8px 12px;
    border-radius: 6px;
    transition: background-color 0.2s;
    &:hover {
      background: color-mix(in srgb, var(--di-link, #1677ff) 8%, transparent);
    }
    &.is-active {
      background: color-mix(in srgb, var(--di-link, #1677ff) 14%, transparent);
      color: var(--di-link, #1677ff);
      font-weight: 600;
    }
  }
  .process-part-main {
    flex: 1 1 56%;
    min-width: 0;
  }
  .process-part-relations {
    flex: 1 1 32%;
    min-width: 300px;
  }
  .relation-hint {
    font-size: 12px;
    color: var(--di-secondary);
  }
  @media (max-width: 1200px) {
    .process-part-layout {
      flex-wrap: wrap;
    }
    .process-part-relations {
      flex-basis: 100%;
      min-width: 0;
    }
  }
  @media (max-width: 768px) {
    .process-part-layout {
      flex-direction: column;
    }
    .process-part-types,
    .process-part-main,
    .process-part-relations {
      width: 100%;
    }
  }
</style>
