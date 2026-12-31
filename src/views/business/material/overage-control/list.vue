<!--
  * 物料超数控制主页面（供应商/物料 × 按物料/按物料分类双维度切换、行内批量维护、独立删除、审核与 15 列同步导入）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <div v-if="canQuery" class="overage-control-page">
    <!-- 顶部维度切换区 -->
    <a-card size="small" :bordered="false" class="overage-dimension-bar">
      <div class="dimension-controls">
        <div class="dimension-group">
          <span class="dimension-label">控制主体：</span>
          <a-radio-group
            :value="billType"
            button-style="solid"
            :disabled="busy"
            @change="handleBillTypeRadioChange"
          >
            <a-radio-button v-for="opt in MATERIAL_OVERAGE_BILL_TYPE_OPTIONS" :key="opt.value" :value="opt.value">
              {{ opt.desc }}
            </a-radio-button>
          </a-radio-group>
        </div>

        <div class="dimension-group">
          <span class="dimension-label">物料维度：</span>
          <a-radio-group
            :value="mateType"
            button-style="solid"
            :disabled="busy"
            @change="handleMateTypeRadioChange"
          >
            <a-radio-button v-for="opt in MATERIAL_OVERAGE_MATE_TYPE_OPTIONS" :key="opt.value" :value="opt.value">
              {{ opt.desc }}
            </a-radio-button>
          </a-radio-group>
        </div>

        <div class="dimension-group">
          <span class="dimension-label">审核状态：</span>
          <a-radio-group
            :value="checkStateFilter"
            :disabled="busy"
            @change="handleCheckStateRadioChange"
          >
            <a-radio-button value="ALL">全部</a-radio-button>
            <a-radio-button
              v-for="opt in MATERIAL_OVERAGE_CHECK_STATE_OPTIONS"
              :key="opt.value"
              :value="opt.value"
            >
              {{ opt.desc }}
            </a-radio-button>
          </a-radio-group>
        </div>
      </div>
    </a-card>

    <div class="overage-layout" :class="{ 'is-supplier-mode': isSupplierMode }">
      <!-- 左侧：供应商分页列表（仅「供应商」模式展示） -->
      <a-card v-if="isSupplierMode" size="small" :bordered="false" class="overage-left" title="供应商列表">
        <template #extra>
          <TableOperator
            v-if="canLocateSupplier && userStore.permissionsReady"
            :key="supplierColumnSignature"
            :model-value="supplierColumns"
            :table-id="TABLE_ID_CONST.BUSINESS.MATERIAL_OVERAGE_CONTROL_SUPPLIER"
            :refresh="handleSupplierRefresh"
            :show-fullscreen="false"
            @columns-state="supplierReferenceSettingsChanged"
            @update:model-value="handleSupplierColumnsChange"
          />
        </template>
        <template v-if="canLocateSupplier">
          <a-form class="query-form" :model="supplierQuery" @finish="handleSupplierSearch">
            <a-row class="query-form-row">
              <a-form-item class="query-form-item">
                <a-input
                  v-model:value.trim="supplierQuery.keyword"
                  allow-clear
                  placeholder="供应商编码/名称"
                  style="width: 180px"
                />
              </a-form-item>
              <a-form-item class="query-form-item">
                <a-space>
                  <a-button type="primary" html-type="submit">
                    <template #icon><SearchOutlined /></template>
                    查询
                  </a-button>
                  <a-button @click="handleSupplierReset">
                    <template #icon><ReloadOutlined /></template>
                    重置
                  </a-button>
                </a-space>
              </a-form-item>
            </a-row>
          </a-form>

          <a-alert
            v-if="supplierFailed"
            type="error"
            show-icon
            message="供应商列表加载失败，请刷新重试"
            style="margin-bottom: 12px"
          />
          <RecordTable
            v-else
            :columns="supplierReferenceColumns"
            :data-source="supplierRows"
            :query="supplierQuery"
            @query-change="handleSupplierSearch"
            :pagination="false"
            :loading="supplierLoading"
            size="small"
            bordered
            row-key="id"
            :custom-row="customSupplierRow"
            :row-class-name="supplierRowClassName"
            :scroll="{ x: 'max-content' }"
          />

          <div class="query-table-page">
            <a-pagination
              show-size-changer
              show-less-items
              show-quick-jumper
              :disabled="busy"
              :page-size-options="PAGE_SIZE_OPTIONS"
              :current="supplierQuery.pageNum"
              :page-size="supplierQuery.pageSize"
              :total="supplierTotal"
              :show-total="showTableTotal"
              @change="handleSupplierPageChange"
            />
          </div>
        </template>
        <a-result v-else status="403" title="需要供应商查询权限及编码或名称查看权" />
      </a-card>

      <!-- 右侧：超数控制规则列表与行内维护 -->
      <div ref="ruleContainer" class="overage-main">
        <a-form class="query-form" :model="ruleQuery" :disabled="busy" @finish="handleRuleSearch">
          <a-row class="query-form-row">
            <a-form-item label="关键字" class="query-form-item">
              <a-input
                v-model:value.trim="ruleQuery.keyword"
                allow-clear
                style="width: 220px"
                placeholder="物料/分类编码、名称或备注"
              />
            </a-form-item>
            <a-form-item class="query-form-item">
              <a-space>
                <a-button type="primary" html-type="submit">
                  <template #icon><SearchOutlined /></template>
                  查询
                </a-button>
                <a-button @click="handleRuleReset">
                  <template #icon><ReloadOutlined /></template>
                  重置
                </a-button>
              </a-space>
            </a-form-item>
          <a-form-item class="query-form-item">
            <QuickFilter module="materialControl" :value="extensionFilter" @apply="applyExtensionFilter" />
          </a-form-item>
        </a-row>
        </a-form>

        <a-card size="small" :bordered="false">
          <div v-if="isSupplierMode && !selectedSupplierId" class="supplier-empty-tip">
            <a-empty description="请在左侧选择一家供应商以查看或维护超数控制规则" />
          </div>
          <template v-else>
            <div class="table-btn-block">
              <div class="table-operate-block">
                <a-button v-if="canPickSource" type="primary" :disabled="busy" @click="handleOpenPicker">
                  <template #icon><PlusOutlined /></template>
                  新增
                </a-button>
                <a-button
                  v-if="canAddRule && isByMaterialMode"
                  :disabled="busy"
                  @click="handleAddGlobalFallbackRow"
                >
                  <template #icon><PlusSquareOutlined /></template>
                  新增行
                </a-button>
                <a-button
                  v-if="canSave"
                  type="primary"
                  :loading="saving"
                  :disabled="busy || !hasUnsavedChanges()"
                  @click="handleSave"
                >
                  <template #icon><SaveOutlined /></template>
                  保存
                </a-button>
                <a-button
                  v-if="canDelete"
                  danger
                  :loading="acting"
                  :disabled="busy || !selectedRowKeys.length"
                  @click="handleDeleteSelected"
                >
                  <template #icon><DeleteOutlined /></template>
                  删除
                </a-button>
                <a-button
                  v-if="canAudit"
                  :loading="acting"
                  :disabled="busy || !selectedSavedRows.length"
                  @click="handleAuditSelected"
                >
                  <template #icon><CheckCircleOutlined /></template>
                  审核
                </a-button>
                <a-button
                  v-if="canUnaudit"
                  :loading="acting"
                  :disabled="busy || !selectedSavedRows.length"
                  @click="handleUnauditSelected"
                >
                  <template #icon><RollbackOutlined /></template>
                  撤消审核
                </a-button>
                <a-button v-if="canImport" :disabled="busy" @click="importRef?.open()">
                  <template #icon><ImportOutlined /></template>
                  从 EXCEL 导入
                </a-button>
                <a-button v-if="canExport" :loading="exporting" :disabled="busy" @click="handleExportExcel">
                  <template #icon><ExportOutlined /></template>
                  导出
                </a-button>
                <a-button
                  v-if="canLogQuery"
                  :disabled="busy || selectedSavedRows.length !== 1"
                  @click="handleOpenLogs"
                >
                  <template #icon><HistoryOutlined /></template>
                  变更记录
                </a-button>

          <MatrixSettings :disabled="busy || hasUnsavedChanges()" />
                <CompanyTools :unsaved="hasUnsavedChanges()" :targets="selectedRows" ref="companyTools" module="materialControl" :columns="ruleColumns" :rows="draftRows" inline-values @changed="handleRuleManualRefresh" />
        </div>

              <div class="table-setting-block">
                <TableOperator
                  v-if="userStore.permissionsReady"
                  :key="ruleColumnSignature"
                  :model-value="ruleColumns"
                  :table-id="TABLE_ID_CONST.BUSINESS.MATERIAL_OVERAGE_CONTROL"
                  :refresh="handleRuleManualRefresh"
                  @columns-state="referenceSettingsChanged"
                  @update:model-value="handleRuleColumnsChange"
                />
              </div>
            </div>

            <a-alert
              v-if="ruleFailed"
              type="error"
              show-icon
              :message="saveIssue || '物料超数控制规则加载失败，请刷新重试'"
              style="margin-bottom: 12px"
            />

            <RecordTable
              v-else
              :columns="personalListColumns"
              :data-source="draftRows"
              :pagination="false"
              :loading="ruleLoading"
              size="small"
              bordered
              row-key="rowKey"
              :row-selection="ruleRowSelection"
              :query="ruleQuery"
              :scroll="{ x: 'max-content' }"
              @query-change="handleRuleSearch"
            >
              <template #bodyCell="{ column, record }">
                <MatrixFieldCell
                  v-if="column.matrixFields"
                  :items="column.matrixFields"
                  :grouped="column.grouped"
                  :values="matrixFields.values(record)"
                  :creating="!record.id"
                  :disabled="busy || !matrixFields.editable(record)"
                  @change="(item: Visible, values: string[]) => matrixFields.change(record, item, values)"
                />
                <!-- 物料列（受限物料行保护不泄露码名且禁改关联） -->
                <template v-else-if="column.dataIndex === 'materialId'">
                  <a-tag v-if="record.materialReadonly" color="warning">受限物料（无查看权限）</a-tag>
                  <a-tag v-else-if="!record.materialId || record.materialId === OVERAGE_NONE_ID" color="default">
                    全物料兜底
                  </a-tag>
                  <span v-else>{{ formatMaterialLabel(record) }}</span>
                </template>

                <!-- 物料分类列 -->
                <template v-else-if="column.dataIndex === 'categoryId'">
                  <span>{{ formatCategoryLabel(record) }}</span>
                </template>

                <!-- 单据类别（12 项，按供应商主体和品类过滤禁用） -->
                <template v-else-if="column.dataIndex === 'dataType'">
                  <a-select
                    v-if="isRowFieldEditable(record, 'dataType')"
                    v-model:value="record.dataType"
                    size="small"
                    placeholder="选择单据类别"
                    style="width: 155px"
                  >
                    <a-select-option
                      v-for="opt in getRowDataTypeOptions(record)"
                      :key="opt.value"
                      :value="opt.value"
                      :disabled="opt.disabled"
                    >
                      {{ opt.desc }}
                    </a-select-option>
                  </a-select>
                  <EnumTag v-else enum-name="MATERIAL_OVERAGE_DATA_TYPE_ENUM" :value="record.dataType" />
                </template>

                <!-- 超数类型（仅按物料分类维度展示编辑） -->
                <template v-else-if="column.dataIndex === 'superNumberType'">
                  <a-select
                    v-if="!isByMaterialMode && isRowFieldEditable(record, 'superNumberType')"
                    v-model:value="record.superNumberType"
                    size="small"
                    style="width: 125px"
                  >
                    <a-select-option
                      v-for="opt in MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_OPTIONS"
                      :key="opt.value"
                      :value="opt.value"
                    >
                      {{ opt.desc }}
                    </a-select-option>
                  </a-select>
                  <EnumTag v-else enum-name="MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM" :value="record.superNumberType" />
                </template>

                <!-- 序号 -->
                <template v-else-if="column.dataIndex === 'sortOrder'">
                  <a-input-number
                    v-if="isRowFieldEditable(record, 'sortOrder')"
                    v-model:value="record.sortOrder"
                    size="small"
                    :min="0"
                    :precision="0"
                    style="width: 76px"
                  />
                  <span v-else>{{ record.sortOrder ?? '—' }}</span>
                </template>

                <!-- 最小数量（不包含） -->
                <template v-else-if="column.dataIndex === 'minQty'">
                  <a-input-number
                    v-if="isRowFieldEditable(record, 'minQty')"
                    :value="decimalControlValue(record.minQty)"
                    size="small"
                    :string-mode="true"
                    :min="'0'"
                    :formatter="decimalInput"
                    placeholder="不限"
                    style="width: 115px"
                    @update:value="(val: string | number | null) => (record.minQty = toNullableString(val))"
                  />
                  <span v-else>{{ displayDecimal(record.minQty) }}</span>
                </template>

                <!-- 最大数量（包含） -->
                <template v-else-if="column.dataIndex === 'maxQty'">
                  <a-input-number
                    v-if="isRowFieldEditable(record, 'maxQty')"
                    :value="decimalControlValue(record.maxQty)"
                    size="small"
                    :string-mode="true"
                    :min="'0'"
                    :formatter="decimalInput"
                    placeholder="不限"
                    style="width: 115px"
                    @update:value="(val: string | number | null) => (record.maxQty = toNullableString(val))"
                  />
                  <span v-else>{{ displayDecimal(record.maxQty) }}</span>
                </template>

                <!-- 控制方式（互斥联动 + D01 切换清空权限检查） -->
                <template v-else-if="column.dataIndex === 'controlType'">
                  <a-select
                    v-if="isRowFieldEditable(record, 'controlType')"
                    :value="record.controlType ?? undefined"
                    size="small"
                    placeholder="控制方式"
                    style="width: 115px"
                    @change="(val: number) => handleControlTypeChange(record, val)"
                  >
                    <a-select-option
                      v-for="opt in MATERIAL_OVERAGE_CONTROL_TYPE_OPTIONS"
                      :key="opt.value"
                      :value="opt.value"
                    >
                      {{ opt.desc }}
                    </a-select-option>
                  </a-select>
                  <EnumTag v-else enum-name="MATERIAL_OVERAGE_CONTROL_TYPE_ENUM" :value="record.controlType" />
                </template>

                <!-- 超数率(%)（仅控制方式 2/3 允许编辑） -->
                <template v-else-if="column.dataIndex === 'overRate'">
                  <a-input-number
                    v-if="
                      isRowFieldEditable(record, 'overRate') &&
                      record.controlType !== MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.MATERIAL_QTY.value
                    "
                    :value="decimalControlValue(record.overRate)"
                    size="small"
                    :string-mode="true"
                    :min="'0'"
                    :formatter="decimalInput"
                    placeholder="超数率"
                    style="width: 110px"
                    @update:value="(val: string | number | null) => (record.overRate = toNullableString(val))"
                  />
                  <span v-else>{{ displayDecimal(record.overRate) }}</span>
                </template>

                <!-- 超数值（仅控制方式 1 允许编辑） -->
                <template v-else-if="column.dataIndex === 'overQty'">
                  <a-input-number
                    v-if="
                      isRowFieldEditable(record, 'overQty') &&
                      record.controlType === MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.MATERIAL_QTY.value
                    "
                    :value="decimalControlValue(record.overQty)"
                    size="small"
                    :string-mode="true"
                    :min="'0'"
                    :formatter="decimalInput"
                    placeholder="超数值"
                    style="width: 110px"
                    @update:value="(val: string | number | null) => (record.overQty = toNullableString(val))"
                  />
                  <span v-else>{{ displayDecimal(record.overQty) }}</span>
                </template>

                <!-- 超数上限（可空表示不封顶，非空须 > 0） -->
                <template v-else-if="column.dataIndex === 'overLimit'">
                  <a-input-number
                    v-if="isRowFieldEditable(record, 'overLimit')"
                    :value="decimalControlValue(record.overLimit)"
                    size="small"
                    :string-mode="true"
                    :min="'0'"
                    :formatter="decimalInput"
                    placeholder="不封顶"
                    style="width: 110px"
                    @update:value="(val: string | number | null) => (record.overLimit = toNullableString(val))"
                  />
                  <span v-else>{{ displayDecimal(record.overLimit) }}</span>
                </template>

                <!-- 备注 -->
                <template v-else-if="column.dataIndex === 'remark'">
                  <a-input
                    v-if="isRowFieldEditable(record, 'remark')"
                    v-model:value="record.remark"
                    size="small"
                    :maxlength="500"
                    placeholder="备注"
                    style="width: 140px"
                  />
                  <span v-else>{{ record.remark || '—' }}</span>
                </template>

                <!-- 审核状态 -->
                <template v-else-if="column.dataIndex === 'checkState'">
                  <EnumTag enum-name="MATERIAL_OVERAGE_CHECK_STATE_ENUM" :value="record.checkState" />
                </template>
              </template>
            </RecordTable>

            <div class="query-table-page">
              <span class="record-count">已选 {{ selectedRowKeys.length }} 行</span>
              <a-pagination
                show-size-changer
                show-quick-jumper
                show-less-items
                :page-size-options="PAGE_SIZE_OPTIONS"
                v-model:current="ruleQuery.pageNum"
                v-model:page-size="ruleQuery.pageSize"
                :total="ruleTotal"
                :show-total="showTableTotal"
                @change="handleRulePageChange"
              />
            </div>
          </template>
        </a-card>
      </div>
    </div>

    <!-- 多选启用物料弹窗 -->
    <MaterialPickerModal ref="materialPicker" @confirm="handleAddPickedMaterials" />

    <!-- 多选启用物料分类树弹窗 -->
    <CategoryPickerModal ref="categoryPicker" @confirm="handleAddPickedCategories" />

    <!-- 15 列同步 Excel 导入 -->
    <ExcelImport
      ref="importRef"
      title="物料超数控制导入"
      :columns="importColumns"
      :api="materialOverageControlImportApi"
      @success="loadRulePage()"
    />

    <!-- 变更记录面板 -->
    <RecordPanel :open="logPanelOpen" title="物料超数控制变更记录" :dirty="false" @close="logPanelOpen = false">
      <DataChangeLog
        v-if="logPanelOpen && logTargetId"
        :target-data-id="logTargetId"
        :business-type="DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.MATERIAL_OVERAGE_CONTROL.value"
        :query-page="queryControlLogs"
      />
    </RecordPanel>
  </div>
  <a-result v-else status="403" title="无权访问" sub-title="当前账号未授予物料超数控制查询权限" />
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import MatrixSettings from '/@/components/business/design/matrix-settings.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import {ref as filterRef} from 'vue';
  const extensionFilter = filterRef<string>();
  const dynamicParams = () => extensionFilter.value ? {extensionFilter:extensionFilter.value} : {};
  import MatrixFieldCell from '/@/components/business/design/matrix-field-cell.vue';
  import { useMatrixFields } from '/@/components/business/design/matrix-fields';
  import type { Visible } from '/@/components/business/design/page-design';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
  import { captureScroll } from '/@/components/framework/record-panel/scroll';
  import { Modal, message } from 'ant-design-vue';
  import {
    CheckCircleOutlined,
    DeleteOutlined,
    ExportOutlined,
    HistoryOutlined,
    ImportOutlined,
    PlusOutlined,
    PlusSquareOutlined,
    ReloadOutlined,
    RollbackOutlined,
    SaveOutlined,
    SearchOutlined,
  } from '@ant-design/icons-vue';
  import type { Id } from '/@/types/id';
  import type { ExcelImportColumn } from '/@/components/support/excel-import/types';
  import { useUserStore } from '/@/store/modules/system/user';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import {
    MATERIAL_OVERAGE_BILL_TYPE_ENUM,
    MATERIAL_OVERAGE_BILL_TYPE_OPTIONS,
    MATERIAL_OVERAGE_CHECK_STATE_ENUM,
    MATERIAL_OVERAGE_CHECK_STATE_OPTIONS,
    MATERIAL_OVERAGE_CONTROL_TYPE_ENUM,
    MATERIAL_OVERAGE_CONTROL_TYPE_OPTIONS,
    MATERIAL_OVERAGE_MATE_TYPE_ENUM,
    MATERIAL_OVERAGE_MATE_TYPE_OPTIONS,
    MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM,
    MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_OPTIONS,
  } from '/@/constants/business/material/overage-control/overage-control-const';
  import {
    materialOverageControlApi,
    materialOverageControlImportApi,
  } from '/@/api/business/material/overage-control/overage-control-api';
  import {
    OVERAGE_NONE_ID,
    buildOverageBatchSavePayload,
    canSwitchControlType,
    getAllowedDataTypeOptions,
    toOverageDraftRow,
    validateOverageDraftRows,
    type MaterialOverageControlImportDTO,
    type MaterialOverageControlQueryDTO,
    type MaterialOverageControlVO,
    type MaterialOverageDraftRow,
    type MaterialOverageSupplierQueryDTO,
    type MaterialOverageSupplierVO,
  } from '/@/api/business/material/overage-control/overage-control-model';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { masterRow } from '/@/components/framework/record-list/master-row';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import DataChangeLog from '/@/components/support/data-change-log/index.vue';
  import MaterialPickerModal, { type PickedMaterialItem } from './components/material-picker-modal.vue';
  import CategoryPickerModal, { type PickedMaterialCategory } from './components/category-picker-modal.vue';
  import { decimalControlValue, decimalInput, displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  const userStore = useUserStore();

  // -------------------- 权限 --------------------
  const canQuery = computed(() => userStore.hasPermission('material:control:query'));
  const canCreate = computed(() => userStore.hasPermission('material:control:create'));
  const canUpdate = computed(() => userStore.hasPermission('material:control:update'));
  const canSave = computed(() => canCreate.value || canUpdate.value);
  const canDelete = computed(() => userStore.hasPermission('material:control:delete'));
  const canAudit = computed(() => userStore.hasPermission('material:control:audit'));
  const canUnaudit = computed(() => userStore.hasPermission('material:control:unaudit'));
  const canImport = computed(() => userStore.hasPermission('material:control:import'));
  const canExport = computed(() => userStore.hasPermission('material:control:export'));
  const canLogQuery = computed(() => userStore.hasPermission('material:control:logQuery'));
  const canQuerySupplier = computed(() => userStore.hasPermission('partner:supplier:query'));

  const canView = (field: string) => userStore.canViewField('materialControl', field);
  const canEdit = (field: string) => userStore.canEditField('materialControl', field);
  const canViewSupplierCode = computed(() => userStore.canViewField('partnerSupplier', 'code'));
  const canViewSupplierName = computed(() => userStore.canViewField('partnerSupplier', 'name'));
  const canLocateSupplier = computed(() => canQuery.value && canQuerySupplier.value && (canViewSupplierCode.value || canViewSupplierName.value));

  // -------------------- 顶部控制维度 --------------------
  const billType = ref<number>(MATERIAL_OVERAGE_BILL_TYPE_ENUM.SUPPLIER.value);
  const mateType = ref<number>(MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_MATERIAL.value);
  const checkStateFilter = ref<'ALL' | number>('ALL');

  const isSupplierMode = computed(() => billType.value === MATERIAL_OVERAGE_BILL_TYPE_ENUM.SUPPLIER.value);
  const isByMaterialMode = computed(() => mateType.value === MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_MATERIAL.value);
  const canAddRule = computed(() =>
    canCreate.value && !ruleFailed.value && ['billType', 'mateType', 'dataType', 'controlType'].every(canEdit)
    && (!isSupplierMode.value || (canLocateSupplier.value && canEdit('providerId')))
  );
  const canPickSource = computed(() => canAddRule.value && canEdit(isByMaterialMode.value ? 'materialId' : 'categoryId'));

  // -------------------- 左侧供应商列表 --------------------
  const supplierQuery = reactive<MaterialOverageSupplierQueryDTO>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    keyword: undefined,
  });
  const supplierLoading = ref(false);
  const supplierFailed = ref(false);
  const supplierRows = ref<MaterialOverageSupplierVO[]>([]);
  const supplierTotal = ref(0);
  const selectedSupplierId = ref<Id | undefined>();
  let supplierSeq = 0;

  interface SimpleColumn {
    title: string;
    dataIndex: string;
    key: string;
    width?: number;
    visible?: () => boolean;
  }

  const baseSupplierColumnDefs: SimpleColumn[] = [
    { title: '供应商编码', dataIndex: 'code', key: 'code', width: 176, visible: () => canViewSupplierCode.value },
    { title: '供应商名称', dataIndex: 'name', key: 'name', width: 160, visible: () => canViewSupplierName.value },
  ];

  function buildSupplierColumns() {
    return baseSupplierColumnDefs
      .filter((c) => (c.visible ? c.visible() : true))
      .map(({ visible: _v, ...rest }) => rest);
  }

  const supplierColumns = ref(buildSupplierColumns());
  const { columns: supplierReferenceColumns, visible: supplierReferenceVisible, changed: supplierReferenceSettingsChanged } = useReferenceTable(
    () => supplierColumns.value, () => undefined, () => visibleSupplierColumns.value, () => false,
  );
  // 供应商是左侧选中主体，不在每条规则中重复加载，也不取规则行的兜底编号。
  const supplierFields = useReferenceFields<MaterialOverageSupplierVO>({
    source: 'partnerSupplier', slot: 'controlSupplier', label: '当前供应商', view: 'list',
    enabled: () => isSupplierMode.value && canLocateSupplier.value && canView('providerId') &&
      !supplierFailed.value && supplierReferenceVisible('code', 'name'),
    rows: () => supplierLoading.value ? [] : supplierRows.value,
    id: (row) => row.id === OVERAGE_NONE_ID ? undefined : row.id,
  });
  const visibleSupplierColumns = computed(() => [
    ...supplierColumns.value,
    ...supplierFields.columns.value.map((column) => ({ ...column, headerQuery: 'resize' as const })),
  ]);
  const supplierColumnSignature = computed(() => buildSupplierColumns().map((c) => c.dataIndex).join(','));
  watch(supplierColumnSignature, () => {
    supplierColumns.value = buildSupplierColumns();
  });

  function handleSupplierColumnsChange(next: SimpleColumn[]) {
    const allowed = new Set(buildSupplierColumns().map((c) => c.dataIndex));
    supplierColumns.value = permittedColumns(next, (c) => allowed.has(c.dataIndex));
  }

  // -------------------- 右侧规则表 --------------------
  const ruleQuery = reactive<MaterialOverageControlQueryDTO>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    billType: MATERIAL_OVERAGE_BILL_TYPE_ENUM.SUPPLIER.value,
    mateType: MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_MATERIAL.value,
    providerId: undefined,
    checkState: undefined,
    keyword: undefined,
    headerFilters: undefined,
    headerSort: undefined,
  });

  const ruleLoading = ref(false);
  const ruleFailed = ref(false);
  const ruleContainer = ref<HTMLElement>();
  const saveIssue = ref('');
  const saving = ref(false);
  const acting = ref(false);
  const exporting = ref(false);
  const busy = computed(() => supplierLoading.value || ruleLoading.value || saving.value || acting.value || exporting.value);

  const originalRows = ref<MaterialOverageControlVO[]>([]);
  const draftRows = ref<MaterialOverageDraftRow[]>([]);
  const ruleTotal = ref(0);
  const selectedRowKeys = ref<string[]>([]);
  let ruleSeq = 0;
  let tempRowSeq = 0;

  const materialPicker = ref<InstanceType<typeof MaterialPickerModal>>();
  const categoryPicker = ref<InstanceType<typeof CategoryPickerModal>>();
  const importRef = ref<{ open: () => void }>();
  const logPanelOpen = ref(false);
  const logTargetId = ref<Id | undefined>();

  // 15 列同步 Excel 导入列定义（顺序与后端 MaterialOverageControlImportDTO 严格一致）
  const importColumns: ExcelImportColumn<MaterialOverageControlImportDTO>[] = [
    { field: 'billType', title: '控制主体', width: 110 },
    { field: 'providerCode', title: '供应商编码', width: 130 },
    { field: 'mateType', title: '物料维度', width: 110 },
    { field: 'materialCode', title: '物料编码', width: 140 },
    { field: 'categoryCode', title: '物料分类编码', width: 140 },
    { field: 'dataType', title: '单据类别', width: 140 },
    { field: 'superNumberType', title: '超数类型', width: 120 },
    { field: 'minQty', title: '最小数量(不包含)', width: 140 },
    { field: 'maxQty', title: '最大数量(包含)', width: 130 },
    { field: 'controlType', title: '控制方式', width: 110 },
    { field: 'overRate', title: '超数率(%)', width: 110 },
    { field: 'overQty', title: '超数值', width: 110 },
    { field: 'overLimit', title: '超数上限', width: 110 },
    { field: 'sortOrder', title: '序号', width: 90 },
    { field: 'remark', title: '备注', width: 180 },
  ];

  const baseRuleColumnDefs: SimpleColumn[] = [
    { title: '物料', dataIndex: 'materialId', key: 'materialId', width: 190, visible: () => isByMaterialMode.value && canView('materialId') },
    { title: '物料分类', dataIndex: 'categoryId', key: 'categoryId', width: 180, visible: () => !isByMaterialMode.value && canView('categoryId') },
    { title: '单据类别', dataIndex: 'dataType', key: 'dataType', width: 170, visible: () => canView('dataType') },
    {
      title: '超数类型',
      dataIndex: 'superNumberType',
      key: 'superNumberType',
      width: 140,
      visible: () => !isByMaterialMode.value && canView('superNumberType'),
    },
    { title: '序号', dataIndex: 'sortOrder', key: 'sortOrder', width: 90, visible: () => canView('sortOrder') },
    { title: '最小数量(不包含)', dataIndex: 'minQty', key: 'minQty', width: 135, visible: () => canView('minQty') },
    { title: '最大数量(包含)', dataIndex: 'maxQty', key: 'maxQty', width: 135, visible: () => canView('maxQty') },
    { title: '控制方式', dataIndex: 'controlType', key: 'controlType', width: 130, visible: () => canView('controlType') },
    { title: '超数率(%)', dataIndex: 'overRate', key: 'overRate', width: 125, visible: () => canView('overRate') },
    { title: '超数值', dataIndex: 'overQty', key: 'overQty', width: 125, visible: () => canView('overQty') },
    { title: '超数上限', dataIndex: 'overLimit', key: 'overLimit', width: 125, visible: () => canView('overLimit') },
    { title: '备注', dataIndex: 'remark', key: 'remark', width: 155, visible: () => canView('remark') },
    { title: '审核状态', dataIndex: 'checkState', key: 'checkState', width: 95, visible: () => canView('checkState') },
    { title: '审核人', dataIndex: 'checkByName', key: 'checkByName', width: 105, visible: () => canView('checkBy') },
    { title: '审核时间', dataIndex: 'checkTime', key: 'checkTime', width: 165, visible: () => canView('checkTime') },
    { title: '更新人', dataIndex: 'updateByName', key: 'updateByName', width: 105, visible: () => canView('updateBy') },
    { title: '更新时间', dataIndex: 'updateTime', key: 'updateTime', width: 165, visible: () => canView('updateTime') },
  ];

  function buildRuleColumns() {
    return baseRuleColumnDefs.filter((c) => (c.visible ? c.visible() : true)).map(({ visible: _v, ...rest }) => rest);
  }

  const ruleColumns = ref(buildRuleColumns());
  const matrixFields = useMatrixFields<MaterialOverageDraftRow>('materialControl', (row) =>
    row.checkState !== MATERIAL_OVERAGE_CHECK_STATE_ENUM.APPROVED.value && (row.id ? canUpdate.value : canCreate.value)
  );
  const localRuleColumns = computed(() => matrixFields.columns(companyTools.value?.arranged ?? ruleColumns.value));
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => ruleColumns.value, () => companyTools.value, () => editableRuleColumns.value,
  );
  const visibleLink = (field: 'materialId' | 'categoryId') => canQuery.value && !ruleFailed.value && canView(field) &&
    (!isSupplierMode.value || !!selectedSupplierId.value) && referenceVisible(field) &&
    localRuleColumns.value.some((column) => column.dataIndex === field);
  const referenceRows = () => ruleLoading.value || supplierLoading.value ? [] : draftRows.value;
  const hasSourceLabel = (source: string) => userStore.canViewField(source, 'code') || userStore.canViewField(source, 'name');
  // 控制主体与单据类别不能确定面辅料类型。只接受原行及选择器明确返回的 0 / 1 标记。
  function useMaterialReferences(accessory: boolean) {
    const source = accessory ? 'materialAccessory' : 'materialItem';
    return useReferenceFields<MaterialOverageDraftRow>({
      source, slot: accessory ? 'controlAccessory' : 'controlFabric', label: accessory ? '当前辅料' : '当前面料',
      view: 'list',
      enabled: () => isByMaterialMode.value && visibleLink('materialId') && hasSourceLabel(source) &&
        userStore.hasPermission(accessory ? 'material:accessory:query' : 'material:item:query'),
      rows: referenceRows,
      id: (row) => row.mateType === MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_MATERIAL.value &&
        !row.materialReadonly && row.accessoryFlag === (accessory ? 1 : 0) && row.materialId !== OVERAGE_NONE_ID
        ? row.materialId : undefined,
    });
  }
  const fabricFields = useMaterialReferences(false);
  const accessoryFields = useMaterialReferences(true);
  const categoryFields = useReferenceFields<MaterialOverageDraftRow>({
    source: 'materialCategory', slot: 'controlCategory', label: '当前物料分类', view: 'list',
    enabled: () => !isByMaterialMode.value && visibleLink('categoryId') && hasSourceLabel('materialCategory') &&
      userStore.hasPermission('material:category:query'),
    rows: referenceRows,
    id: (row) => row.mateType === MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_CATEGORY.value && row.categoryId !== OVERAGE_NONE_ID
      ? row.categoryId : undefined,
  });
  // 只读列不参与本单的矩阵字段保存、公司字段顺序和远程表头查询。
  const editableRuleColumns = computed(() => [
    ...localRuleColumns.value,
    ...[...fabricFields.columns.value, ...accessoryFields.columns.value, ...categoryFields.columns.value]
      .map((column) => ({ ...column, headerQuery: 'resize' as const })),
  ]);
  const ruleColumnSignature = computed(() => buildRuleColumns().map((c) => c.dataIndex).join(','));
  watch(ruleColumnSignature, () => {
    ruleColumns.value = buildRuleColumns();
  });

  function handleRuleColumnsChange(next: SimpleColumn[]) {
    const allowed = new Set(buildRuleColumns().map((c) => c.dataIndex));
    ruleColumns.value = permittedColumns(next, (c) => allowed.has(c.dataIndex));
  }

  const ruleRowSelection = computed(() => ({
    selectedRowKeys: selectedRowKeys.value,
    onChange: (keys: (string | number)[]) => {
      selectedRowKeys.value = keys.map(String);
    },
  }));

  const selectedRows = computed(() => {
    const keySet = new Set(selectedRowKeys.value);
    return draftRows.value.filter((r) => keySet.has(r.rowKey));
  });

  const selectedSavedRows = computed(() => selectedRows.value.filter((r) => Boolean(r.id)));

  // -------------------- 行内编辑与展示 --------------------
  function isRowFieldEditable(row: MaterialOverageDraftRow, field: string): boolean {
    if (busy.value) return false;
    if (row.checkState === MATERIAL_OVERAGE_CHECK_STATE_ENUM.APPROVED.value) return false;
    const hasActionPerm = row.id ? canUpdate.value : canCreate.value;
    return hasActionPerm && canEdit(field);
  }

  function formatMaterialLabel(row: MaterialOverageDraftRow): string {
    const text = [row.materialCode, row.materialName].filter(Boolean).join(' · ');
    return text || row.materialId;
  }

  function formatCategoryLabel(row: MaterialOverageDraftRow): string {
    const text = [row.categoryCode, row.categoryName].filter(Boolean).join(' · ');
    return text || row.categoryId;
  }

  function getRowDataTypeOptions(row: MaterialOverageDraftRow) {
    const accessoryFlag = isByMaterialMode.value ? row.accessoryFlag : row.categoryAccessoryFlag;
    return getAllowedDataTypeOptions(row.billType, accessoryFlag);
  }

  function toNullableString(val: string | number | null | undefined): string | null {
    if (val === null || val === undefined || String(val).trim() === '') return null;
    return String(val);
  }

  function handleControlTypeChange(row: MaterialOverageDraftRow, nextControlType: number) {
    const check = canSwitchControlType(row, nextControlType, canEdit);
    if (!check.allowed) {
      message.warning(check.reason || '当前账号缺少清空关联字段的修改权限，无法切换控制方式');
      return;
    }
    row.controlType = nextControlType;
    if (nextControlType === MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.MATERIAL_QTY.value) {
      row.overRate = null;
    } else {
      row.overQty = null;
    }
  }

  // -------------------- 草稿差异与离开确认 --------------------
  function computeDiff() {
    return buildOverageBatchSavePayload({
      extensionsOf: matrixFields.patch,
      billType: billType.value,
      mateType: mateType.value,
      providerId: isSupplierMode.value ? selectedSupplierId.value || OVERAGE_NONE_ID : OVERAGE_NONE_ID,
      draftRows: draftRows.value,
      originalRows: originalRows.value,
      canEdit,
    });
  }

  function hasUnsavedChanges(): boolean {
    if (!canSave.value) return false;
    return computeDiff().hasChanges;
  }

  function resetDraftToBaseline() {
    matrixFields.reset();
    const pid = isSupplierMode.value ? selectedSupplierId.value || OVERAGE_NONE_ID : OVERAGE_NONE_ID;
    draftRows.value = originalRows.value.map((r) => toOverageDraftRow(r, billType.value, mateType.value, pid));
    selectedRowKeys.value = [];
  }

  async function confirmLeaveDraft(): Promise<boolean> {
    if (busy.value) return false;
    if (!hasUnsavedChanges()) return true;
    const { changedFields } = computeDiff();
    const decision = await confirmChanges(
      changedFields.length ? changedFields : ['物料超数控制规则'],
      canSave.value,
      '保存规则',
      '继续'
    );
    if (decision === 'stay') return false;
    if (decision === 'discard') {
      resetDraftToBaseline();
      return true;
    }
    return await saveInternal();
  }

  // -------------------- 左侧供应商加载与切换 --------------------
  let appliedSupplierQuery = { ...supplierQuery };

  watch([canLocateSupplier, supplierColumnSignature], () => {
    supplierSeq += 1;
    supplierLoading.value = false;
    supplierRows.value = [];
    supplierTotal.value = 0;
    selectedSupplierId.value = undefined;
    clearSupplierSearch();
    if (isSupplierMode.value) {
      void loadRulePage();
      void loadSupplierPage();
    }
  });

  async function loadSupplierPage() {
    if (!canLocateSupplier.value || !isSupplierMode.value) return;
    const seq = ++supplierSeq;
    const session = captureSession();
    supplierLoading.value = true;
    supplierFailed.value = false;
    try {
      const res = await materialOverageControlApi.querySupplierPage({ ...supplierQuery });
      if (seq !== supplierSeq || !isCurrentSession(session)) return;
      appliedSupplierQuery = { ...supplierQuery };
      supplierRows.value = res.data?.list || [];
      supplierTotal.value = Number(res.data?.total || 0);
      if (!supplierRows.value.some((s) => s.id === selectedSupplierId.value)) {
        selectedSupplierId.value = supplierRows.value[0]?.id;
        ruleQuery.pageNum = 1;
        void loadRulePage();
      }
    } catch (error) {
      if (seq === supplierSeq && isCurrentSession(session) && !isStaleSessionError(error)) {
        supplierFailed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === supplierSeq) supplierLoading.value = false;
    }
  }

  async function handleSupplierSearch() {
    // RecordTable 在触发事件前已替换表头条件。留在原草稿时恢复已加载的条件。
    if (!(await confirmLeaveDraft())) {
      supplierQuery.headerFilters = appliedSupplierQuery.headerFilters;
      supplierQuery.headerSort = appliedSupplierQuery.headerSort;
      return;
    }
    supplierQuery.pageNum = 1;
    await loadSupplierPage();
  }

  function clearSupplierSearch() {
    supplierQuery.keyword = undefined;
    supplierQuery.headerFilters = undefined;
    supplierQuery.headerSort = undefined;
    supplierQuery.pageNum = 1;
  }

  async function handleSupplierRefresh() {
    if (await confirmLeaveDraft()) await loadSupplierPage();
  }

  async function handleSupplierReset() {
    if (!(await confirmLeaveDraft())) return;
    clearSupplierSearch();
    await loadSupplierPage();
  }

  async function handleSupplierPageChange(pageNum: number, pageSize: number) {
    if (!(await confirmLeaveDraft())) return;
    supplierQuery.pageNum = pageNum;
    supplierQuery.pageSize = pageSize;
    await loadSupplierPage();
  }

  async function handleSelectSupplier(row: MaterialOverageSupplierVO) {
    if (selectedSupplierId.value === row.id) return;
    if (!(await confirmLeaveDraft())) return;
    selectedSupplierId.value = row.id;
    ruleQuery.pageNum = 1;
    await loadRulePage();
  }

  function customSupplierRow(record: MaterialOverageSupplierVO) {
    return masterRow(selectedSupplierId.value === record.id, !selectedSupplierId.value && supplierRows.value[0]?.id === record.id, () => {
      if (!busy.value) void handleSelectSupplier(record);
    });
  }

  function supplierRowClassName(record: MaterialOverageSupplierVO) {
    return record.id === selectedSupplierId.value ? 'supplier-selected-row' : '';
  }

  // -------------------- 顶部维度切换 --------------------
  function handleBillTypeRadioChange(e: { target?: { value?: unknown } }) {
    void handleBillTypeChange(Number(e.target?.value));
  }

  function handleMateTypeRadioChange(e: { target?: { value?: unknown } }) {
    void handleMateTypeChange(Number(e.target?.value));
  }

  function handleCheckStateRadioChange(e: { target?: { value?: unknown } }) {
    const val = e.target?.value;
    if (val === 'ALL' || typeof val === 'number') {
      void handleCheckStateFilterChange(val);
    }
  }

  async function handleBillTypeChange(nextBillType: number) {
    if (nextBillType === billType.value) return;
    if (!(await confirmLeaveDraft())) return;
    billType.value = nextBillType;
    ruleQuery.pageNum = 1;
    if (nextBillType === MATERIAL_OVERAGE_BILL_TYPE_ENUM.SUPPLIER.value) {
      selectedSupplierId.value = undefined;
      await loadRulePage();
      await loadSupplierPage();
    } else {
      await loadRulePage();
    }
  }

  async function handleMateTypeChange(nextMateType: number) {
    if (nextMateType === mateType.value) return;
    if (!(await confirmLeaveDraft())) return;
    mateType.value = nextMateType;
    ruleQuery.pageNum = 1;
    await loadRulePage();
  }

  async function handleCheckStateFilterChange(nextFilter: 'ALL' | number) {
    if (nextFilter === checkStateFilter.value) return;
    if (!(await confirmLeaveDraft())) return;
    checkStateFilter.value = nextFilter;
    ruleQuery.pageNum = 1;
    await loadRulePage();
  }

  // -------------------- 右侧规则查询与维护 --------------------
  function buildQueryParams(): MaterialOverageControlQueryDTO {
    return {
      ...dynamicParams(),
      ...ruleQuery,
      billType: billType.value,
      mateType: mateType.value,
      providerId: isSupplierMode.value ? selectedSupplierId.value : undefined,
      checkState: checkStateFilter.value === 'ALL' ? undefined : checkStateFilter.value,
    };
  }

  let appliedRuleKeyword: MaterialOverageControlQueryDTO['keyword'];
  async function loadRulePage(retain?: Set<string>) {
    const seq = ++ruleSeq;
    if (!canQuery.value) {
      ruleLoading.value = false;
      blockSavedRows('超数控制规则权限已变化，请重新查询');
      return;
    }
    if (isSupplierMode.value && !selectedSupplierId.value) {
      ruleLoading.value = false;
      matrixFields.reset();
      originalRows.value = [];
      draftRows.value = [];
      ruleTotal.value = 0;
      selectedRowKeys.value = [];
      return;
    }
    const session = captureSession();
    ruleLoading.value = true;
    ruleFailed.value = false;
    saveIssue.value = '';
    try {
      const params = buildQueryParams();
      if (retain) params.keyword = appliedRuleKeyword;
      const res = await materialOverageControlApi.queryPage(params);
      if (seq !== ruleSeq || !isCurrentSession(session)) return;
      if (!canQuery.value || !Array.isArray(res.data?.list)) throw new Error('未能读取超数控制规则');
      const list = res.data.list;
      const source = await matrixFields.read(list);
      if (seq !== ruleSeq || !isCurrentSession(session)) return;
      if (!canQuery.value) throw new Error('超数控制规则权限已变化');
      appliedRuleKeyword = params.keyword;
      matrixFields.reset(source);
      const pid = isSupplierMode.value ? selectedSupplierId.value || OVERAGE_NONE_ID : OVERAGE_NONE_ID;
      originalRows.value = list.map((r) => structuredClone(r));
      draftRows.value = list.map((r) => toOverageDraftRow(r, billType.value, mateType.value, pid));
      ruleTotal.value = Number(res.data?.total || 0);
      // 接口不返回新增主键，只恢复当前页上能按原主键确认的已存行。
      selectedRowKeys.value = draftRows.value.filter((r) => r.id && retain?.has(r.rowKey)).map((r) => r.rowKey);
      return true;
    } catch (error) {
      if (seq === ruleSeq && isCurrentSession(session) && !isStaleSessionError(error)) {
        ruleFailed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === ruleSeq) ruleLoading.value = false;
    }
  }

  function handleRuleSearch() {
    return applyExtensionFilter(extensionFilter.value);
  }

  async function applyExtensionFilter(value?: string) {
    if (!(await confirmLeaveDraft())) return;
    extensionFilter.value = value;
    ruleQuery.pageNum = 1;
    await loadRulePage();
  }

  async function handleRuleReset() {
    if (!(await confirmLeaveDraft())) return;
    extensionFilter.value = undefined;
    ruleQuery.keyword = undefined;
    ruleQuery.headerFilters = undefined;
    ruleQuery.headerSort = undefined;
    ruleQuery.pageNum = 1;
    await loadRulePage();
  }

  async function handleRulePageChange(pageNum: number, pageSize: number) {
    if (!(await confirmLeaveDraft())) return;
    ruleQuery.pageNum = pageNum;
    ruleQuery.pageSize = pageSize;
    await loadRulePage();
  }

  async function handleRuleManualRefresh() {
    if (!(await confirmLeaveDraft())) return;
    await loadRulePage();
  }

  // -------------------- 新增 / 新增行 --------------------
  function nextSortOrder(): number {
    return draftRows.value.reduce((acc, r) => Math.max(acc, r.sortOrder ?? 0), 0) + 1;
  }

  function handleOpenPicker() {
    if (!canPickSource.value || busy.value) return;
    if (isByMaterialMode.value) {
      materialPicker.value?.openModal();
    } else {
      categoryPicker.value?.openModal();
    }
  }

  function handleAddPickedMaterials(items: PickedMaterialItem[]) {
    if (!canPickSource.value || !isByMaterialMode.value || busy.value) return;
    const pid = isSupplierMode.value ? selectedSupplierId.value || OVERAGE_NONE_ID : OVERAGE_NONE_ID;
    let sort = nextSortOrder();
    for (const item of items) {
      const defaultDataType = item.accessoryFlag === 1 ? 2 : 1;
      draftRows.value.unshift({
        rowKey: `new-${++tempRowSeq}`,
        billType: billType.value,
        providerId: pid,
        mateType: MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_MATERIAL.value,
        materialId: item.id,
        materialCode: item.code ?? null,
        materialName: item.name ?? null,
        accessoryFlag: item.accessoryFlag,
        materialReadonly: false,
        categoryId: OVERAGE_NONE_ID,
        dataType: defaultDataType,
        superNumberType: MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM.BY_DETAIL_QTY.value,
        sortOrder: sort++,
        minQty: null,
        maxQty: null,
        controlType: MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.RATIO.value,
        overRate: null,
        overQty: null,
        overLimit: null,
        remark: null,
        checkState: MATERIAL_OVERAGE_CHECK_STATE_ENUM.PENDING.value,
      });
    }
  }

  function handleAddPickedCategories(items: PickedMaterialCategory[]) {
    if (!canPickSource.value || isByMaterialMode.value || busy.value) return;
    const pid = isSupplierMode.value ? selectedSupplierId.value || OVERAGE_NONE_ID : OVERAGE_NONE_ID;
    let sort = nextSortOrder();
    for (const item of items) {
      draftRows.value.unshift({
        rowKey: `new-${++tempRowSeq}`,
        billType: billType.value,
        providerId: pid,
        mateType: MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_CATEGORY.value,
        materialId: OVERAGE_NONE_ID,
        categoryId: item.id,
        categoryCode: item.code ?? null,
        categoryName: item.name ?? null,
        categoryAccessoryFlag: null,
        dataType: 1,
        superNumberType: MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM.BY_DETAIL_QTY.value,
        sortOrder: sort++,
        minQty: null,
        maxQty: null,
        controlType: MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.RATIO.value,
        overRate: null,
        overQty: null,
        overLimit: null,
        remark: null,
        checkState: MATERIAL_OVERAGE_CHECK_STATE_ENUM.PENDING.value,
      });
    }
  }

  /** 「新增行」仅在按物料维度插入全物料兜底空白行 */
  function handleAddGlobalFallbackRow() {
    if (!canAddRule.value || !isByMaterialMode.value || busy.value) return;
    const pid = isSupplierMode.value ? selectedSupplierId.value || OVERAGE_NONE_ID : OVERAGE_NONE_ID;
    draftRows.value.unshift({
      rowKey: `new-${++tempRowSeq}`,
      billType: billType.value,
      providerId: pid,
      mateType: MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_MATERIAL.value,
      materialId: OVERAGE_NONE_ID,
      accessoryFlag: null,
      materialReadonly: false,
      categoryId: OVERAGE_NONE_ID,
      dataType: 1,
      superNumberType: MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM.BY_DETAIL_QTY.value,
      sortOrder: nextSortOrder(),
      minQty: null,
      maxQty: null,
      controlType: MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.RATIO.value,
      overRate: null,
      overQty: null,
      overLimit: null,
      remark: null,
      checkState: MATERIAL_OVERAGE_CHECK_STATE_ENUM.PENDING.value,
    });
  }

  // -------------------- 批量保存（仅增改，不自动重试并发冲突） --------------------
  async function saveInternal(): Promise<boolean> {
    if (busy.value || !canSave.value || ruleFailed.value) return false;
    const { payload, hasChanges } = computeDiff();
    if (!hasChanges) {
      message.info('没有需要保存的变更');
      return true;
    }
    for (const [index, row] of draftRows.value.entries()) {
      const missing = matrixFields.issue(row)?.message;
      if (missing) {
        message.warning(`第 ${index + 1} 行 ${missing}`);
        return false;
      }
    }
    const pendingRows = draftRows.value.filter((r) => r.checkState !== MATERIAL_OVERAGE_CHECK_STATE_ENUM.APPROVED.value);
    const onlyExtensions = payload.rows.every((row) =>
      row.id && row.extensions && Object.keys(row).every((key) => ['id', 'version', 'extensions'].includes(key))
    );
    const errMsg = onlyExtensions ? null : validateOverageDraftRows(pendingRows, { canView, canEdit });
    if (errMsg) {
      message.warning(errMsg);
      return false;
    }
    const session = captureSession();
    const seq = ruleSeq;
    const restore = captureScroll(ruleContainer.value);
    const selected = new Set(selectedRowKeys.value);
    saving.value = true;
    try {
      await materialOverageControlApi.saveBatch(payload);
      if (!isCurrentSession(session) || ruleSeq !== seq) return false;
      const ok = await loadRulePage(selected);
      if (!isCurrentSession(session) || ruleSeq !== seq + 1) return false;
      if (!ok) {
        blockSavedRows('超数控制规则已保存，未能读取最新规则，请刷新核对');
        return false;
      }
      message.success('超数控制规则已保存');
      await nextTick();
      if (isCurrentSession(session) && ruleSeq === seq + 1) await restore().catch((error) => errorReporter.captureError(error));
      return true;
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        const { code } = readSaveFailure(error);
        if (!code || code === 30004) blockSavedRows('保存结果未知，请刷新核对已保存的规则');
        if (code === 30002 || code === 30005) blockSavedRows('数据或权限已变化，请刷新核对');
        if (code === 30038) {
          message.warning('检测到并发修改或区间锁冲突，请刷新核对最新规则后再重新提交');
        }
        errorReporter.captureError(error);
      }
      return false;
    } finally {
      saving.value = false;
    }
  }

  function blockSavedRows(reason: string) {
    saveIssue.value = reason;
    ruleFailed.value = true;
    matrixFields.reset();
    ruleTotal.value = 0;
    draftRows.value = [];
    originalRows.value = [];
    selectedRowKeys.value = [];
  }

  async function handleSave() {
    await saveInternal();
  }

  // -------------------- 独立确认删除、单条/批量审核与撤审 --------------------
  function confirmAction(title: string, content: string, okText: string, danger = false): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      const done = (val: boolean) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };
      Modal.confirm({
        title,
        content,
        okText,
        cancelText: '取消',
        okType: danger ? 'danger' : 'primary',
        centered: true,
        maskClosable: false,
        onOk: () => done(true),
        onCancel: () => done(false),
        afterClose: () => done(false),
      });
    });
  }

  async function handleDeleteSelected() {
    if (!canDelete.value || busy.value || !selectedRows.value.length) return;
    if (selectedRows.value.some((r) => r.checkState === MATERIAL_OVERAGE_CHECK_STATE_ENUM.APPROVED.value)) {
      message.warning('已审核规则不可删除，请先执行「撤消审核」');
      return;
    }
    const newKeys = new Set(selectedRows.value.filter((r) => !r.id).map((r) => r.rowKey));
    const savedTargets = selectedRows.value
      .filter((r): r is MaterialOverageDraftRow & { id: Id; version: number } => Boolean(r.id) && r.version !== undefined)
      .map((r) => ({ id: r.id, version: r.version }));

    if (!savedTargets.length) {
      draftRows.value = draftRows.value.filter((r) => !newKeys.has(r.rowKey));
      selectedRowKeys.value = [];
      return;
    }

    const confirmed = await confirmAction(
      `确认删除选中的 ${savedTargets.length} 条已保存规则？`,
      newKeys.size > 0
        ? `同时将移除 ${newKeys.size} 条未保存新增行，已保存规则删除后不可恢复。`
        : '删除后不可恢复，若任一条状态或版本发生变化将整批拒绝。',
      '确认删除',
      true
    );
    if (!confirmed) return;

    const session = captureSession();
    acting.value = true;
    try {
      await materialOverageControlApi.remove({ items: savedTargets });
      if (!isCurrentSession(session)) return;
      message.success(`已删除 ${savedTargets.length} 条规则`);
      await loadRulePage();
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      acting.value = false;
    }
  }

  async function handleAuditSelected() {
    if (!canAudit.value || busy.value || !selectedSavedRows.value.length) return;
    if (hasUnsavedChanges()) {
      message.warning('当前存在未保存的修改，请先保存后再执行审核');
      return;
    }
    if (selectedSavedRows.value.some((r) => r.checkState !== MATERIAL_OVERAGE_CHECK_STATE_ENUM.PENDING.value)) {
      message.warning('仅「待审核」状态的规则允许审核，请重新勾选');
      return;
    }
    const items = selectedSavedRows.value
      .filter((r): r is MaterialOverageDraftRow & { id: Id; version: number } => Boolean(r.id) && r.version !== undefined)
      .map((r) => ({ id: r.id, version: r.version }));
    const confirmed = await confirmAction(`确认审核选中的 ${items.length} 条规则？`, '审核后规则将锁定生效，不可编辑或删除。', '确认审核');
    if (!confirmed) return;

    const session = captureSession();
    acting.value = true;
    try {
      await materialOverageControlApi.audit({ items });
      if (!isCurrentSession(session)) return;
      message.success(`已审核 ${items.length} 条规则`);
      await loadRulePage();
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      acting.value = false;
    }
  }

  async function handleUnauditSelected() {
    if (!canUnaudit.value || busy.value || !selectedSavedRows.value.length) return;
    if (selectedSavedRows.value.some((r) => r.checkState !== MATERIAL_OVERAGE_CHECK_STATE_ENUM.APPROVED.value)) {
      message.warning('仅「已审核」状态的规则允许撤消审核，请重新勾选');
      return;
    }
    const items = selectedSavedRows.value
      .filter((r): r is MaterialOverageDraftRow & { id: Id; version: number } => Boolean(r.id) && r.version !== undefined)
      .map((r) => ({ id: r.id, version: r.version }));
    const confirmed = await confirmAction(`确认撤消审核选中的 ${items.length} 条规则？`, '撤消审核后规则将恢复为待审核状态并允许编辑与删除。', '确认撤消');
    if (!confirmed) return;

    const session = captureSession();
    acting.value = true;
    try {
      await materialOverageControlApi.unaudit({ items });
      if (!isCurrentSession(session)) return;
      message.success(`已撤消审核 ${items.length} 条规则`);
      await loadRulePage();
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      acting.value = false;
    }
  }

  // -------------------- 导出与变更记录 --------------------
  async function handleExportExcel() {
    if (!canExport.value || busy.value) return;
    const session = captureSession();
    exporting.value = true;
    try {
      await materialOverageControlApi.exportExcel(buildQueryParams());
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      exporting.value = false;
    }
  }

  function handleOpenLogs() {
    if (selectedSavedRows.value.length !== 1 || !selectedSavedRows.value[0].id) return;
    logTargetId.value = selectedSavedRows.value[0].id;
    logPanelOpen.value = true;
  }

  async function queryControlLogs(params: Record<string, unknown>) {
    if (!logTargetId.value) return null;
    return await materialOverageControlApi.queryLogs(logTargetId.value, {
      pageNum: Number(params.pageNum || 1),
      pageSize: Number(params.pageSize || 20),
      keywords: typeof params.keywords === 'string' ? params.keywords : undefined,
    });
  }

  function handleBeforeUnload(event: BeforeUnloadEvent) {
    if (!hasUnsavedChanges()) return;
    event.preventDefault();
    event.returnValue = true;
  }

  onMounted(() => {
    if (isSupplierMode.value) {
      void loadSupplierPage();
    } else {
      void loadRulePage();
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', handleBeforeUnload);
    }
  });

  onBeforeUnmount(() => {
    supplierSeq += 1;
    ruleSeq += 1;
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    }
  });
</script>

<style scoped lang="less">
  .overage-control-page {
    container: overage / inline-size;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .dimension-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 16px;
  }
  .dimension-group {
    display: flex;
    flex-wrap: wrap;
    min-width: 0;
    align-items: center;
    gap: 8px;
  }
  .dimension-group .ant-radio-group {
    display: flex;
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .dimension-label {
    font-weight: 500;
    white-space: nowrap;
  }
  .overage-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    align-items: start;
  }
  .overage-layout.is-supplier-mode {
    grid-template-columns: minmax(280px, 384px) minmax(0, 1fr);
  }
  .overage-left,
  .overage-main {
    min-width: 0;
  }
  .supplier-empty-tip {
    padding: 36px 0;
  }
  :deep(.supplier-selected-row > td) {
    background: var(--di-selected) !important;
    font-weight: 500;
  }
  @container overage (max-width: 920px) {
    .overage-layout.is-supplier-mode {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
