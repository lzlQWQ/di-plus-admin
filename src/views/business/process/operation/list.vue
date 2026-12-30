<!--
  * 工序档案列表主页面（左树工序分类 + 右表工序主档，含复制/启停/单级审核/上下移/移动分类/前置工序生成/19列导入/导出与全部导出）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <div v-if="canQuery" class="process-operation-page">
    <div class="process-operation-layout">
      <a-card v-if="canQueryCategory" size="small" :bordered="false" class="process-operation-sider" :class="{ compact: compactCategories }" title="工序分类">
        <template #extra>
          <a-button
            type="link"
            class="toggle-category"
            data-ignore-buttons
            :aria-expanded="!compactCategories"
            @click="compactCategories = !compactCategories"
          >{{ compactCategories ? '展开' : '收起' }}</a-button>
        </template>
        <ProcessCategoryTree
          ref="categoryTreeRef"
          :selected-id="query.categoryId"
          :disabled="operating || exportingScope !== null || formRef?.open"
          @select="handleSelectCategory"
          @tree-change="handleCategoryTreeChange"
        />
      </a-card>

      <div class="process-operation-main">
        <a-form class="query-form" :model="query" :disabled="busy" @finish="handleSearch">
          <a-row class="query-form-row">
            <a-form-item v-if="canView('code')" label="编码" class="query-form-item">
              <a-input v-model:value.trim="query.code" allow-clear style="width: 150px" placeholder="工序编码" />
            </a-form-item>

            <a-form-item v-if="canView('name')" label="名称" class="query-form-item">
              <a-input v-model:value.trim="query.name" allow-clear style="width: 170px" placeholder="工序名称" />
            </a-form-item>

            <a-form-item v-if="canView('groupId') && canQueryGroup" label="工序组" class="query-form-item">
              <CommonSelect
                v-model:value="query.groupIds"
                type="processGroup"
                multiple
                width="180px"
                placeholder="全部工序组"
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

            <a-form-item v-if="canView('checkState')" label="审核状态" class="query-form-item">
              <EnumSelect
                v-model:value="query.checkState"
                enum-name="PROCESS_CHECK_STATE_ENUM"
                :options="PROCESS_CHECK_STATE_OPTIONS"
                width="120px"
                placeholder="全部审核"
              />
            </a-form-item>

            <a-form-item v-if="query.categoryId" class="query-form-item">
              <a-checkbox v-model:checked="query.includeChildren" @change="handleSearch">含子分类</a-checkbox>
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
          <a-form-item class="query-form-item"><QuickFilter module="processOperation" :value="extensionFilter" @apply="extensionFilter = $event; handleSearch()" /></a-form-item>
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
              <a-button v-if="canCreate" :disabled="locked || !list.single" @click="handleCopy">
                <template #icon><CopyOutlined /></template>
                复制
              </a-button>
              <a-button v-if="canEnable" :disabled="locked || !canBatchEnable" @click="handleChangeStatus(true)">
                <template #icon><CheckOutlined /></template>
                启用
              </a-button>
              <a-button v-if="canDisable" :disabled="locked || !canBatchDisable" @click="handleChangeStatus(false)">
                <template #icon><StopOutlined /></template>
                停用
              </a-button>
              <a-button v-if="canAudit" :disabled="locked || !canBatchAudit" @click="handleAudit(true)">
                <template #icon><AuditOutlined /></template>
                审核
              </a-button>
              <a-button v-if="canUnaudit" :disabled="locked || !canBatchUnaudit" @click="handleAudit(false)">
                <template #icon><RollbackOutlined /></template>
                撤审
              </a-button>
              <a-button v-if="canSort" :disabled="locked || !canMoveCurrent('UP')" :title="orderBlockedTip" @click="handleMoveOrder('UP')">
                <template #icon><ArrowUpOutlined /></template>
                上移
              </a-button>
              <a-button v-if="canSort" :disabled="locked || !canMoveCurrent('DOWN')" :title="orderBlockedTip" @click="handleMoveOrder('DOWN')">
                <template #icon><ArrowDownOutlined /></template>
                下移
              </a-button>
              <a-button v-if="canMove" :disabled="locked || !canBatchMove" @click="openMoveModal">
                移动分类
              </a-button>
              <a-button
                v-if="canGeneratePre"
                :disabled="locked || !canRunGeneratePre"
                :title="generatePreBlockedTip"
                @click="handleGeneratePre('selected')"
              >
                生成所选前置工序
              </a-button>
              <a-button
                v-if="canGeneratePre && query.categoryId"
                :disabled="locked || !canGenerateCategory"
                :title="categoryPreTip"
                @click="handleGeneratePre('category')"
              >
                整类生成前置工序
              </a-button>
              <a-button v-if="canDelete" danger :disabled="locked || !canBatchDelete" @click="handleDelete">
                <template #icon><DeleteOutlined /></template>
                删除
              </a-button>
              <a-button v-if="canImport" :disabled="locked" @click="openImport">
                <template #icon><ImportOutlined /></template>
                导入
              </a-button>
              <a-button v-if="canExport" :loading="exportingScope === 'CURRENT'" :disabled="locked" @click="handleExportExcel('CURRENT')">
                <template #icon><ExportOutlined /></template>
                导出
              </a-button>
              <a-button v-if="canExport" :loading="exportingScope === 'ALL'" :disabled="locked" @click="handleExportExcel('ALL')">
                全部导出
              </a-button>

          <CompanyTools :targets="list.targets" ref="companyTools" module="processOperation" :columns="columns" :rows="rows" />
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

          <a-alert v-if="failed" type="error" show-icon message="工序档案列表加载失败，请刷新重试" style="margin-bottom: 12px" />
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
              <template v-if="DECIMAL_COLUMN_KEYS.has(String(column.dataIndex))">
                {{ displayDecimal(record[column.dataIndex]) }}
              </template>
              <template v-else-if="column.dataIndex === 'status'">
                <EnumTag enum-name="PROCESS_ENABLE_STATUS_ENUM" :value="record.status" />
              </template>
              <template v-else-if="column.dataIndex === 'checkState'">
                <EnumTag enum-name="PROCESS_CHECK_STATE_ENUM" :value="record.checkState" />
              </template>
              <template v-else-if="column.dataIndex === 'inputPriceType'">
                <EnumTag enum-name="PROCESS_INPUT_PRICE_TYPE_ENUM" :value="record.inputPriceType" />
              </template>
              <template v-else-if="column.dataIndex === 'sendType'">
                <EnumTag enum-name="PROCESS_OPERATION_SEND_TYPE_ENUM" :value="record.sendType" />
              </template>
              <template v-else-if="column.dataIndex === 'groupCompletion'">
                <EnumTag enum-name="PROCESS_GROUP_COMPLETION_ENUM" :value="record.groupCompletion" />
              </template>
              <template v-else-if="column.dataIndex === 'qtySource'">
                <EnumTag enum-name="PROCESS_QTY_SOURCE_ENUM" :value="record.qtySource" />
              </template>
              <template v-else-if="column.dataIndex === 'partNames'">
                <span>{{ formatParts(record) }}</span>
              </template>
              <template v-else-if="FLAG_COLUMN_KEYS.has(String(column.dataIndex))">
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

    <ProcessOperationForm
      ref="formRef"
      :navigation="list.navigation"
      :category-tree="categoryTree"
      @reload-list="saved"
    />

    <ExcelImport
      ref="importRef"
      title="导入工序档案（19 列标准模板）"
      :columns="OPERATION_IMPORT_COLUMNS"
      :api="processOperationImportApi"
      @success="queryPage"
    />

    <a-modal
      :open="moveModalOpen"
      :keyboard="!operating"
      :title="'批量移动工序分类（' + moveCount + ' 条）'"
      :mask-closable="false"
      :closable="!operating"
      @cancel="!operating && (moveModalOpen = false)"
    >
      <a-alert v-if="moveMessage" :message="moveMessage" :type="moveLocked ? 'warning' : 'success'" show-icon />
      <a-form layout="vertical">
        <a-form-item label="目标工序分类">
          <a-tree-select
            v-model:value="moveTarget"
            :disabled="operating || moveLocked"
            :tree-data="moveCategoryTreeOptions"
            v-bind="treeScrollProps(moveCategoryTreeOptions)"
            tree-default-expand-all
            show-search
            tree-node-filter-prop="title"
            placeholder="请选择目标工序分类"
            style="width: 100%"
            @dropdown-visible-change="categoryHint.dropdown"
          >
            <template #title="{ title, value }">{{ title }}<ReferenceLabel :detail="categoryHint.text(value)" /></template>
          </a-tree-select>
          <ReferenceLabel :detail="categoryHint.selection()" />
        </a-form-item>
      </a-form>
      <template #footer>
        <a-space style="display: flex; justify-content: flex-start">
          <a-button :disabled="operating" @click="moveModalOpen = false">{{ moveMessage ? '关闭' : '取消' }}</a-button>
          <a-button type="primary" :loading="operating" :disabled="moveDisabled" @click="confirmMove">确定</a-button>
        </a-space>
      </template>
    </a-modal>
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { treeOptionIds, useArchiveOptions, useArchiveTable } from '/@/components/business/basic/archive-reference';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useProcessMove } from '../move-editor';
  import { treeScrollProps } from '/@/utils/tree-select';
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
    AuditOutlined,
    CheckOutlined,
    CopyOutlined,
    DeleteOutlined,
    ExportOutlined,
    EyeOutlined,
    ImportOutlined,
    PlusOutlined,
    ReloadOutlined,
    RollbackOutlined,
    SearchOutlined,
    StopOutlined,
  } from '@ant-design/icons-vue';
  import type { ProcessOrderDirection } from '/@/api/business/process/group/group-model';
  import { processOperationApi, processOperationImportApi } from '/@/api/business/process/operation/operation-api';
  import type {
    ProcessCategoryVO,
    ProcessOperationExportScope,
    ProcessOperationImportDTO,
    ProcessOperationQueryDTO,
    ProcessOperationTargetDTO,
    ProcessOperationVO,
  } from '/@/api/business/process/operation/operation-model';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import { useRecordAction } from '/@/components/business/record-action';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import {
    PROCESS_CHECK_STATE_ENUM,
    PROCESS_CHECK_STATE_OPTIONS,
    PROCESS_ENABLE_STATUS_ENUM,
    PROCESS_ENABLE_STATUS_OPTIONS,
    PROCESS_OPERATION_FLAG_ITEMS,
    PROCESS_YES_NO_ENUM,
  } from '/@/constants/business/process/process-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import ProcessCategoryTree from './components/category-tree.vue';
  import ProcessOperationForm from './form.vue';

  defineOptions({ name: 'ProcessOperationList' });

  interface OperationColumnDef {
    title: string;
    dataIndex: string;
    visibleCheck: () => boolean;
    width?: number;
    ellipsis?: boolean;
  }

  const RESOURCE = 'processOperation';
  const tableId = TABLE_ID_CONST.BUSINESS.PROCESS_OPERATION;
  const userStore = useUserStore();

  const DECIMAL_COLUMN_KEYS = new Set(['benchmarkPrice', 'operationPrice', 'price', 'dozenPrice', 'workHours', 'seamAllowance']);
  const FLAG_COLUMN_KEYS = new Set<string>(PROCESS_OPERATION_FLAG_ITEMS.map((item) => item.field));

  const OPERATION_IMPORT_COLUMNS: ExcelImportColumn<ProcessOperationImportDTO>[] = [
    { field: 'categoryCode', title: '所属分类编码', width: 140 },
    { field: 'groupCode', title: '所属工序组编码', width: 140 },
    { field: 'code', title: '编码', width: 150 },
    { field: 'name', title: '名称', width: 160 },
    { field: 'nameEn', title: '英文名称', width: 140 },
    { field: 'nameTw', title: '繁体名称', width: 140 },
    { field: 'nameVi', title: '越南名称', width: 140 },
    { field: 'nameJa', title: '日本名称', width: 140 },
    { field: 'operationMark', title: '工序代码', width: 120 },
    { field: 'benchmarkPrice', title: '基准单价', width: 110 },
    { field: 'price', title: '工价', width: 110 },
    { field: 'dozenPrice', title: '打单价', width: 110 },
    { field: 'workHours', title: '工时', width: 110 },
    { field: 'partCodes', title: '关联部位编码', width: 160 },
    { field: 'preOperationCode', title: '前置工序编码', width: 140 },
    { field: 'craft', title: '工艺指示', width: 180 },
    { field: 'craftEn', title: '工艺指示英文', width: 180 },
    { field: 'processDesc', title: '工艺描述', width: 160 },
    { field: 'remark', title: '备注', width: 180 },
  ];

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canQuery = computed(() => userStore.hasPermission('process:operation:query'));
  const canQueryCategory = computed(() => userStore.hasPermission('process:category:query'));
  const canQueryGroup = computed(() => userStore.hasPermission('process:group:query'));
  const canCreate = computed(() => userStore.hasPermission('process:operation:create'));
  const deleteAllowed = () => userStore.hasPermission('process:operation:delete');
  const canDelete = computed(deleteAllowed);
  const enableAllowed = () => userStore.hasPermission('process:operation:enable') && canEdit('status');
  const canEnable = computed(enableAllowed);
  const disableAllowed = () => userStore.hasPermission('process:operation:disable') && canEdit('status');
  const canDisable = computed(disableAllowed);
  const auditAllowed = () => userStore.hasPermission('process:operation:audit');
  const canAudit = computed(auditAllowed);
  const unauditAllowed = () => userStore.hasPermission('process:operation:unaudit');
  const canUnaudit = computed(unauditAllowed);
  const sortAllowed = () => userStore.hasPermission('process:operation:sort') && canEdit('sortOrder');
  const canSort = computed(sortAllowed);
  const moveAllowed = () => userStore.hasPermission('process:operation:move') && canEdit('categoryId') &&
    userStore.hasPermission('process:category:query') && (userStore.canViewField('processCategory', 'code') || userStore.canViewField('processCategory', 'name'));
  const canMove = computed(moveAllowed);
  const generatePreAllowed = () => userStore.hasPermission('process:operation:query')
    && userStore.hasPermission('process:operation:generatePre') && canEdit('preOperationId');
  const canGeneratePre = computed(generatePreAllowed);
  const canImport = computed(() => userStore.hasPermission('process:operation:import'));
  const canExport = computed(() => userStore.hasPermission('process:operation:export'));

  const ALL_COLUMNS: OperationColumnDef[] = [
    { title: '编码', dataIndex: 'code', visibleCheck: () => canView('code'), width: 150 },
    { title: '名称', dataIndex: 'name', visibleCheck: () => canView('name'), width: 180, ellipsis: true },
    {
      title: '所属分类',
      dataIndex: 'categoryName',
      visibleCheck: () => canView('categoryId') && userStore.canViewField('processCategory', 'name'),
      width: 140,
      ellipsis: true,
    },
    {
      title: '所属工序组',
      dataIndex: 'groupName',
      visibleCheck: () => canView('groupId') && userStore.canViewField('processGroup', 'name'),
      width: 130,
      ellipsis: true,
    },
    { title: '工序代码', dataIndex: 'operationMark', visibleCheck: () => canView('operationMark'), width: 110 },
    {
      title: '关联部位',
      dataIndex: 'partNames',
      visibleCheck: () => canView('partIds') && userStore.canViewField('processPart', 'name'),
      width: 160,
      ellipsis: true,
    },
    { title: '基准单价', dataIndex: 'benchmarkPrice', visibleCheck: () => canView('benchmarkPrice'), width: 105 },
    { title: '工时', dataIndex: 'workHours', visibleCheck: () => canView('workHours'), width: 105 },
    { title: '工序单价', dataIndex: 'operationPrice', visibleCheck: () => canView('operationPrice'), width: 105 },
    { title: '工价', dataIndex: 'price', visibleCheck: () => canView('price'), width: 105 },
    { title: '打单价', dataIndex: 'dozenPrice', visibleCheck: () => canView('dozenPrice'), width: 105 },
    { title: '工价录入方式', dataIndex: 'inputPriceType', visibleCheck: () => canView('inputPriceType'), width: 120 },
    {
      title: '前置工序',
      dataIndex: 'preOperationName',
      visibleCheck: () => canView('preOperationId') && canView('name'),
      width: 150,
      ellipsis: true,
    },
    { title: '交接点', dataIndex: 'sendType', visibleCheck: () => canView('sendType'), width: 105 },
    { title: '分组完工', dataIndex: 'groupCompletion', visibleCheck: () => canView('groupCompletion'), width: 100 },
    { title: '数量来源', dataIndex: 'qtySource', visibleCheck: () => canView('qtySource'), width: 120 },
    { title: '止口', dataIndex: 'seamAllowance', visibleCheck: () => canView('seamAllowance'), width: 90 },
    { title: '用针', dataIndex: 'usingNeedle', visibleCheck: () => canView('usingNeedle'), width: 85 },
    { title: '针数', dataIndex: 'needleCount', visibleCheck: () => canView('needleCount'), width: 95 },
    { title: '面线/底线', dataIndex: 'upperBottomThread', visibleCheck: () => canView('upperBottomThread'), width: 110 },
    { title: '工艺指示', dataIndex: 'craft', visibleCheck: () => canView('craft'), width: 180, ellipsis: true },
    { title: '工艺指示(英文)', dataIndex: 'craftEn', visibleCheck: () => canView('craftEn'), width: 180, ellipsis: true },
    { title: '工艺描述', dataIndex: 'processDesc', visibleCheck: () => canView('processDesc'), width: 160, ellipsis: true },
    ...PROCESS_OPERATION_FLAG_ITEMS.map((item) => ({
      title: item.label,
      dataIndex: item.field,
      visibleCheck: () => canView(item.field),
      width: 105,
    })),
    { title: '英文名称', dataIndex: 'nameEn', visibleCheck: () => canView('nameEn'), width: 140, ellipsis: true },
    { title: '繁体名称', dataIndex: 'nameTw', visibleCheck: () => canView('nameTw'), width: 140, ellipsis: true },
    { title: '越南名称', dataIndex: 'nameVi', visibleCheck: () => canView('nameVi'), width: 140, ellipsis: true },
    { title: '日本名称', dataIndex: 'nameJa', visibleCheck: () => canView('nameJa'), width: 140, ellipsis: true },
    { title: '排序号', dataIndex: 'sortOrder', visibleCheck: () => canView('sortOrder'), width: 85 },
    { title: '启用状态', dataIndex: 'status', visibleCheck: () => canView('status'), width: 95 },
    { title: '审核状态', dataIndex: 'checkState', visibleCheck: () => canView('checkState'), width: 95 },
    { title: '审核人', dataIndex: 'checkByName', visibleCheck: () => canView('checkBy'), width: 110 },
    { title: '审核时间', dataIndex: 'checkTime', visibleCheck: () => canView('checkTime'), width: 165 },
    { title: '备注', dataIndex: 'remark', visibleCheck: () => canView('remark'), width: 180, ellipsis: true },
    { title: '创建人', dataIndex: 'createByName', visibleCheck: () => canView('createBy'), width: 110 },
    { title: '创建时间', dataIndex: 'createTime', visibleCheck: () => canView('createTime'), width: 165 },
    { title: '更新人', dataIndex: 'updateByName', visibleCheck: () => canView('updateBy'), width: 110 },
    { title: '更新时间', dataIndex: 'updateTime', visibleCheck: () => canView('updateTime'), width: 165 },
  ];

  const query = reactive<ProcessOperationQueryDTO>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    categoryId: undefined,
    includeChildren: false,
    groupIds: undefined,
    code: undefined,
    name: undefined,
    status: undefined,
    checkState: undefined,
    headerFilters: undefined,
    headerSort: undefined,
  });

  const rows = shallowRef<ProcessOperationVO[]>([]);
  const total = ref(0);
  const loadedQuery = ref('');
  const loading = ref(false);
  const failed = ref(false);
  const operating = ref(false);
  const exportingScope = ref<ProcessOperationExportScope | null>(null);
  const categoryTree = shallowRef<ProcessCategoryVO[]>([]);
  const categoryTreeRef = ref<InstanceType<typeof ProcessCategoryTree>>();
  const formRef = ref<InstanceType<typeof ProcessOperationForm>>();
  // 停靠时分类操作已锁定，窄栏默认把空间留给可继续选行的工序列表。
  const compactCategories = ref(false);
  watch(() => Boolean(formRef.value?.open), (opened) => {
    compactCategories.value = opened;
  });
  const importRef = ref<{ open(): void }>();


  const busy = computed(() => loading.value || operating.value);
  const locked = computed(() => busy.value || exportingScope.value !== null);

  const allowedColumns = computed<OperationColumnDef[]>(() => {
    if (!userStore.permissionsReady) return [];
    return ALL_COLUMNS.filter((col) => col.visibleCheck());
  });

  const columnSignature = computed(() => allowedColumns.value.map((col) => col.dataIndex).join(','));
  const columns = ref<OperationColumnDef[]>([]);

  const list = useRecordList<ProcessOperationVO>(() => rows.value, {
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

  function handleColumnsChange(next: OperationColumnDef[]) {
    const allowedSet = new Set(allowedColumns.value.map((col) => col.dataIndex));
    columns.value = permittedColumns(next, (col) => allowedSet.has(col.dataIndex));
  }

  const actionTargets = computed(() => failed.value ? [] : list.targets);
  const actions = useRecordAction({
    targets: () => actionTargets.value,
    blocked: () => locked.value || failed.value || !userStore.hasPermission('process:operation:query'),
    leave: leaveEditor,
  });

  const isRowChecked = (row: ProcessOperationVO) => row.checkState === PROCESS_CHECK_STATE_ENUM.CHECKED.value;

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
  const canBatchAudit = computed(
    () =>
      actionTargets.value.length > 0 &&
      actionTargets.value.every((row) => row.checkState === undefined || row.checkState === null || row.checkState === PROCESS_CHECK_STATE_ENUM.UNCHECKED.value)
  );
  const canBatchUnaudit = computed(
    () =>
      actionTargets.value.length > 0 &&
      actionTargets.value.every((row) => row.checkState === undefined || row.checkState === null || row.checkState === PROCESS_CHECK_STATE_ENUM.CHECKED.value)
  );
  const canBatchDelete = computed(() => actionTargets.value.length > 0 && actionTargets.value.every((row) => !isRowChecked(row)));
  const canBatchMove = computed(() => actionTargets.value.length > 0 && actionTargets.value.every((row) => !isRowChecked(row)));

  const isCustomHeaderSortActive = computed(() => Boolean(query.headerSort?.field));
  const filteredCategory = computed(() => Boolean(query.groupIds?.length || query.code?.trim() || query.name?.trim() ||
    query.status != null || query.checkState != null || query.headerFilters?.length || extensionFilter.value));

  const orderBlockedTip = computed(() => {
    if (!query.categoryId) return '请先选择具体工序分类';
    if (query.includeChildren) return '包含子分类视图下不支持上移/下移';
    if (isCustomHeaderSortActive.value || filteredCategory.value) return '请先清除筛选和排序，再调整工序顺序';
    if (failed.value || loadedQuery.value !== JSON.stringify(buildQueryParams())) return '请先查询并核对当前工序';
    return '';
  });

  const preScopeTip = computed(() => {
    if (!query.categoryId) return '请先选择具体工序分类';
    if (query.includeChildren) return '包含子分类视图下不支持生成前置工序';
    if (isCustomHeaderSortActive.value) return '请先恢复默认排序后再生成前置工序';
    if (failed.value || loadedQuery.value !== JSON.stringify(buildQueryParams())) return '请先查询并核对当前工序';
    return '';
  });

  const generatePreBlockedTip = computed(() => {
    if (preScopeTip.value) return preScopeTip.value;
    if (list.selected.length < 2) return '请先勾选至少两条未审核工序';
    if (list.selected.length > 200) return '按勾选生成一次最多支持 200 条工序';
    return list.selected.some(isRowChecked) ? '请取消勾选已审核的工序' : '';
  });
  const canRunGeneratePre = computed(() => !generatePreBlockedTip.value);
  const categoryPreTip = computed(() => {
    if (preScopeTip.value) return preScopeTip.value;
    if (list.selected.length) return '请先取消勾选，或使用生成所选前置工序';
    if (filteredCategory.value) return '请先清空其他筛选并查询完整分类';
    if (total.value < 2 || !rows.value.length) return '当前分类至少要有两条工序';
    return rows.value.some(isRowChecked) ? '当前分类含有已审核的工序' : '';
  });
  const canGenerateCategory = computed(() => !categoryPreTip.value);

  function orderPair(direction: ProcessOrderDirection) {
    const target = list.single;
    if (orderBlockedTip.value || !target) return [];
    const index = rows.value.findIndex((row) => row.id === target.id);
    if (index < 0) return [];
    const adjacent = rows.value[index + (direction === 'UP' ? -1 : 1)];
    return adjacent && !isRowChecked(target) && !isRowChecked(adjacent) ? [target, adjacent] : [];
  }

  function canMoveCurrent(direction: ProcessOrderDirection): boolean {
    return !failed.value && orderPair(direction).length === 2;
  }

  interface MoveTreeOption {
    value: Id;
    title: string;
    children?: MoveTreeOption[];
  }

  const moveCategoryTreeOptions = computed<MoveTreeOption[]>(() => {
    const canViewCatCode = userStore.canViewField('processCategory', 'code');
    const canViewCatName = userStore.canViewField('processCategory', 'name');
    const convert = (nodes: ProcessCategoryVO[]): MoveTreeOption[] =>
      nodes.map((node) => ({
        value: node.id,
        title: [canViewCatCode ? node.code : '', canViewCatName ? node.name : ''].filter(Boolean).join(' · ') || '未命名分类',
        children: node.children?.length ? convert(node.children) : undefined,
      }));
    return convert(categoryTree.value);
  });

  function formatYesNo(value: unknown): string {
    if (value === PROCESS_YES_NO_ENUM.YES.value) return PROCESS_YES_NO_ENUM.YES.desc;
    if (value === PROCESS_YES_NO_ENUM.NO.value) return PROCESS_YES_NO_ENUM.NO.desc;
    return '—';
  }

  function formatParts(row: ProcessOperationVO): string {
    if (Array.isArray(row.partNames) && row.partNames.length) return row.partNames.join('、');
    if (Array.isArray(row.partItems) && row.partItems.length) {
      return row.partItems.map((item) => item.name || item.code || '—').join('、');
    }
    return '—';
  }

  function toTargets(items: ProcessOperationVO[]): ProcessOperationTargetDTO[] {
    return items.map((row) => ({ id: row.id, version: row.version }));
  }

  function buildQueryParams(scope?: ProcessOperationExportScope): ProcessOperationQueryDTO {
    return {
      ...dynamicParams(),
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      categoryId: scope === 'ALL' ? undefined : query.categoryId || undefined,
      includeChildren: scope === 'ALL' ? undefined : query.categoryId ? query.includeChildren : undefined,
      groupIds: Array.isArray(query.groupIds) && query.groupIds.length ? query.groupIds : undefined,
      code: query.code?.trim() || undefined,
      name: query.name?.trim() || undefined,
      status: query.status,
      checkState: query.checkState,
      scope,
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
      const res = await processOperationApi.queryPage(params);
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
      if (mounted && seq === querySeq) loading.value = false;
    }
  }

  async function leaveEditor(): Promise<boolean> {
    if (!formRef.value?.open) return true;
    const previous = pendingRefresh;
    if (!(await formRef.value.requestClose())) return false;
    return previous === pendingRefresh || (await pendingRefresh) === true;
  }

  function handleCategoryTreeChange(nodes: ProcessCategoryVO[]) {
    categoryTree.value = nodes;
  }

  async function handleSelectCategory(categoryId?: Id) {
    if (!(await leaveEditor())) return;
    query.categoryId = categoryId;
    if (!categoryId) query.includeChildren = false;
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
    const currentCategoryId = query.categoryId;
    query.code = undefined;
    query.name = undefined;
    query.groupIds = undefined;
    query.status = undefined;
    query.checkState = undefined;
    query.includeChildren = false;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    query.categoryId = currentCategoryId;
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
    await formRef.value?.showCreate(query.categoryId);
  }

  async function handleOpenDetail() {
    if (!canQuery.value || !list.single || locked.value) return;
    await list.open(list.single);
  }

  async function handleCopy() {
    const action = actions.capture(() => userStore.hasPermission('process:operation:create') && !!list.single);
    if (!action || !(await action.prepare()) || !action.valid()) return;
    await formRef.value?.showCopy(action.items[0].id);
  }

  function handleChangeStatus(enable: boolean) {
    const action = actions.capture(() => enable
      ? enableAllowed() && canBatchEnable.value
      : disableAllowed() && canBatchDisable.value);
    if (!action) return;
    const { items: targets, session } = action;
    const actionText = enable ? '启用' : '停用';
    action.confirm({
      title: `确认${actionText}选中的 ${targets.length} 条工序档案？`,
      okText: actionText,
      cancelText: '取消',
      onOk: async () => {
        operating.value = true;
        try {
          if (enable) await processOperationApi.enable({ items: targets });
          else await processOperationApi.disable({ items: targets });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`已${actionText} ${targets.length} 条工序档案`);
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

  function handleAudit(approve: boolean) {
    const action = actions.capture(() => approve
      ? auditAllowed() && canBatchAudit.value
      : unauditAllowed() && canBatchUnaudit.value);
    if (!action) return;
    const { items: targets, session } = action;
    const actionText = approve ? '审核' : '撤销审核';
    action.confirm({
      title: `确认${actionText}选中的 ${targets.length} 条工序档案？`,
      content: approve ? '审核通过后将锁定编辑、删除、调序与移动分类。' : '撤销审核后可恢复编辑与删除操作。',
      okText: actionText,
      cancelText: '取消',
      onOk: async () => {
        operating.value = true;
        try {
          if (approve) await processOperationApi.audit({ items: targets });
          else await processOperationApi.unaudit({ items: targets });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`已${actionText} ${targets.length} 条工序档案`);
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

  async function handleMoveOrder(direction: ProcessOrderDirection) {
    const categoryId = query.categoryId;
    if (!categoryId) return;
    const action = actions.capture(() => sortAllowed() && categoryId === query.categoryId, () => orderPair(direction));
    if (!action || !(await action.prepare()) || !action.valid()) return;
    const { items: [current, adjacent], session } = action;
    operating.value = true;
    try {
      await processOperationApi.moveOrder({
        id: current.id,
        version: current.version,
        categoryId,
        direction,
        adjacentId: adjacent.id,
        adjacentVersion: adjacent.version,
      });
      if (!mounted || !isCurrentSession(session)) return;
      message.success(direction === 'UP' ? '已上移' : '已下移');
      await queryPage();
      list.locate(current.id);
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) operating.value = false;
    }
  }

  const { moveModalOpen, moveTarget, moveMessage, moveLocked, moveCount, moveDisabled, openMoveModal, confirmMove } = useProcessMove({
    busy: operating,
    blocked: () => locked.value || failed.value || !canQuery.value,
    allowed: () => moveAllowed() && canBatchMove.value,
    leave: leaveEditor,
    rows: () => actionTargets.value,
    choices: moveCategoryTreeOptions,
    parent: (row) => row.categoryId,
    submit: (items, targetCategoryId) => processOperationApi.moveCategory({ items, targetCategoryId }),
    refresh: () => saved(),
  });

  function handleGeneratePre(scope: 'selected' | 'category') {
    const categoryId = query.categoryId;
    const category = scope === 'category';
    if (!categoryId) return;
    const count = total.value;
    const seq = querySeq;
    const read = () => category ? rows.value : list.selected;
    const allowed = () => querySeq === seq && categoryId === query.categoryId && count === total.value &&
      userStore.hasPermission('process:operation:query') && generatePreAllowed() &&
      (category ? canGenerateCategory.value : canRunGeneratePre.value);
    const action = actions.capture(allowed, read);
    if (!action) return;
    const { items: targets, session } = action;
    const names = read().slice(0, 4)
      .map((row) => (canView('name') && row.name) || (canView('code') && row.code)).filter(Boolean).join('、');
    const categoryName = canView('categoryId') && userStore.canViewField('processCategory', 'name') && rows.value[0]?.categoryName;
    const scopeLabel = category
      ? `${categoryName ? '「' + categoryName + '」' : '当前分类'}全部 ${count} 条工序（含其他页）`
      : `勾选的 ${targets.length} 条工序`;
    action.confirm({
      title: `确认为${scopeLabel}生成前置工序？`,
      content: [names && names + ((category ? count : targets.length) > 4 ? ' 等。' : '。'),
        '按默认排序覆盖前置关系，清空首条前置工序，其余各取上一条。存在已审核工序时整批取消。'].filter(Boolean).join(''),
      okText: category ? '确认整类生成' : '生成所选',
      okType: category ? 'danger' : 'primary',
      cancelText: '取消',
      onOk: async () => {
        operating.value = true;
        try {
          let items: ProcessOperationTargetDTO[] | undefined = targets;
          if (category) {
            // 200 是写接口的明细上限。复读沿用用户的有效分页配置，不能把批量上限当作每页条数。
            const params = buildQueryParams();
            const perRow = count <= 200;
            if (!Number.isSafeInteger(params.pageSize) || params.pageSize < 1) return;
            const fresh: ProcessOperationVO[] = [];
            const pages = perRow ? Math.ceil(count / params.pageSize) : 1;
            for (let index = 0; index < pages; index++) {
              const pageNum = perRow ? index + 1 : params.pageNum;
              const { data } = await processOperationApi.queryPage({ ...params, pageNum });
              if (!mounted || !isCurrentSession(session)) return;
              const current = read();
              if (!allowed() || current.length !== targets.length ||
                  targets.some((row, i) => row.id !== current[i].id || row.version !== current[i].version) ||
                  Number(data?.total) !== count || !data?.list?.length) {
                message.warning('分类工序已变化，请刷新后重新核对');
                return;
              }
              fresh.push(...data.list);
            }
            const latest = new Map(fresh.map((row) => [row.id, row.version]));
            if (latest.size !== fresh.length || (perRow && latest.size !== count) ||
                targets.some((row) => latest.get(row.id) !== row.version)) {
              message.warning('分类工序已变化，请刷新后重新核对');
              return;
            }
            if (fresh.some(isRowChecked)) {
              message.warning('分类含有已审核的工序，未生成前置关系');
              return;
            }
            items = perRow ? toTargets(fresh) : undefined;
          }
          await processOperationApi.generatePre({ categoryId, items });
          if (!mounted || !isCurrentSession(session)) return;
          message.success('前置工序已生成');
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

  function handleDelete() {
    const action = actions.capture(() => deleteAllowed() && canBatchDelete.value);
    if (!action) return;
    const { items: targets, session } = action;
    const names = actionTargets.value
      .slice(0, 5)
      .map((row) => (canView('name') && row.name) || (canView('code') && row.code) || '当前记录')
      .join('、');
    action.confirm({
      title: `确认删除选中的 ${targets.length} 条工序档案？`,
      content: `${names}${targets.length > 5 ? ' 等' : ''}，若已审核或被前置工序/部位默认工序/外发工序引用将拒绝删除。`,
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        operating.value = true;
        try {
          await processOperationApi.remove({ items: targets });
          if (!mounted || !isCurrentSession(session)) return;
          message.success(`已删除 ${targets.length} 条工序档案`);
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

  function openImport() {
    if (!canImport.value || locked.value) return;
    importRef.value?.open();
  }

  async function handleExportExcel(scope: ProcessOperationExportScope) {
    if (!canExport.value || exportingScope.value !== null) return;
    const session = captureSession();
    exportingScope.value = scope;
    try {
      await processOperationApi.exportExcel(buildQueryParams(scope));
      if (!mounted || !isCurrentSession(session)) return;
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted) exportingScope.value = null;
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

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => archiveColumns.value,
  );
  const archiveColumns = useArchiveTable(
    () => companyTools.value?.arranged ?? columns.value,
    () => rows.value,
    [
      {
        source: 'processCategory', label: '所属分类', slot: 'category', ids: (row) => row.categoryId,
        enabled: () => !loading.value && canQuery.value && !failed.value &&
          canView('categoryId') && userStore.canViewField('processCategory', 'name') &&
          referenceVisible('categoryName'),
      },
      {
        source: 'processGroup', label: '工序组', slot: 'group', ids: (row) => row.groupId,
        enabled: () => !loading.value && canQuery.value && !failed.value &&
          canView('groupId') && userStore.canViewField('processGroup', 'name') &&
          referenceVisible('groupName'),
      },
      {
        source: 'processPart', label: '部位', slot: 'parts', ids: (row) => row.partIds ?? row.partItems?.map((item) => item.id),
        enabled: () => !loading.value && canQuery.value && !failed.value &&
          canView('partIds') && userStore.canViewField('processPart', 'name') &&
          referenceVisible('partNames'),
      },
      {
        source: 'processOperation', label: '前置工序', slot: 'previous', ids: (row) => row.preOperationId,
        enabled: () => !loading.value && canQuery.value && !failed.value &&
          canView('preOperationId') && canView('name') &&
          referenceVisible('preOperationName'),
      },
    ]
  );

  const categoryHint = useArchiveOptions({
    source: 'processCategory', label: '目标分类', slot: 'moveCategory', view: 'detail',
    enabled: () => canQuery.value && canMove.value && moveModalOpen.value && canView('categoryId') &&
      (userStore.canViewField('processCategory', 'code') || userStore.canViewField('processCategory', 'name')),
    selected: () => moveTarget.value,
    options: () => treeOptionIds(moveCategoryTreeOptions.value),
  });
</script>

<style scoped lang="less">
  .process-operation-page {
    min-width: 0;
    container: operations / inline-size;
  }
  .process-operation-layout {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    min-width: 0;
  }
  .process-operation-sider {
    width: 270px;
    flex-shrink: 0;
  }
  .process-operation-main {
    flex: 1;
    min-width: 0;
  }
  .toggle-category {
    display: none;
  }
  @container operations (max-width: 740px) {
    .process-operation-layout {
      flex-direction: column;
      align-items: stretch;
    }
    .process-operation-sider {
      width: 100%;
      &:not(.compact) {
        max-height: min(34dvh, 260px);
        overflow: auto;
      }
      .toggle-category {
        display: inline-flex;
        padding-inline: 4px;
      }
      &.compact :deep(.ant-card-body) {
        display: none;
      }
      :deep(.process-category-tree__body) {
        max-height: none;
      }
    }
    .process-operation-main {
      flex: none;
    }
  }
</style>
