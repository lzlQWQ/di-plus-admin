<!--
  * 排产档案-生产周期主页面（左主档列表/启禁用/增改删 + 右明细表/复用 workflow-graph.vue mode="period"/子流程节点页签与明细动态列）
  *
  * @author lzl
  * @since 2026-12-28
  -->
<template>
  <div v-if="canQuery" class="aps-period-page">
    <div class="aps-period-layout">
      <!-- 左侧：生产周期主档列表 -->
      <a-card size="small" :bordered="false" class="aps-period-left" title="生产周期">
        <a-form class="query-form" :model="query" :disabled="leftBusy" @finish="handleSearch">
          <a-row class="query-form-row">
            <a-form-item v-if="canView('name')" label="周期名称" class="query-form-item">
              <a-input v-model:value.trim="query.name" allow-clear style="width: 145px" placeholder="周期名称" />
            </a-form-item>
            <a-form-item v-if="canViewWorkflow('orderType')" label="订单类型" class="query-form-item">
              <EnumSelect
                v-model:value="query.orderType"
                :options="APS_PERIOD_ORDER_TYPE_OPTIONS"
                width="130px"
                placeholder="全部类型"
              />
            </a-form-item>
            <a-form-item v-if="canView('disabledFlag')" label="状态" class="query-form-item">
              <EnumSelect
                v-model:value="query.disabledFlag"
                :options="APS_PERIOD_DISABLED_OPTIONS"
                width="100px"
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
            <a-form-item class="query-form-item">
              <QuickFilter
                module="apsPeriod"
                :value="extensionFilter"
                @apply="handleApplyExtensionFilter"
              />
            </a-form-item>
          </a-row>
        </a-form>

        <div class="table-btn-block">
          <div class="table-operate-block">
            <a-button v-if="canCreate" type="primary" :disabled="leftLocked" @click="handleCreate">
              <template #icon><PlusOutlined /></template>
              新建
            </a-button>
            <a-button
              :disabled="leftLocked || !list.single"
              @click="companyTools ? companyTools.detail(list.single?.id, () => handleOpenDetail()) : handleOpenDetail()"
            >
              <template #icon><EyeOutlined /></template>
              详情
            </a-button>
            <a-button
              v-if="canEnable"
              :disabled="leftLocked || !canEnableCurrent"
              data-design-button="启用"
              @click="handleToggleStatus(0)"
            >
              启用
            </a-button>
            <a-button
              v-if="canDisable"
              :disabled="leftLocked || !canDisableCurrent"
              data-design-button="禁用"
              @click="handleToggleStatus(1)"
            >
              禁用
            </a-button>
            <a-button v-if="canDelete" danger :disabled="leftLocked || !deleteTargets.length" @click="handleDeletePeriods">
              <template #icon><DeleteOutlined /></template>
              删除
            </a-button>
            <CompanyTools
              ref="companyTools"
              :targets="list.targets"
              :unsaved="hasRightDirty"
              module="apsPeriod"
              :columns="leftColumns"
              :rows="periods"
            />
          </div>
          <div class="table-setting-block">
            <TableOperator
              v-if="userStore.permissionsReady"
              :key="leftColumnSignature"
              :model-value="leftColumns"
              :table-id="tableId"
              :refresh="handleRefresh"
              :show-fullscreen="false"
              @update:model-value="handleLeftColumnsChange"
              @columns-state="referenceSettingsChanged"
            />
          </div>
        </div>

        <a-alert v-if="leftFailed" type="error" show-icon message="生产周期列表加载失败，请刷新重试" style="margin-bottom: 12px" />
        <RecordTable
          v-else
          :columns="personalListColumns"
          :data-source="periods"
          :pagination="false"
          :loading="leftLoading"
          size="small"
          bordered
          row-key="id"
          v-bind="list.table"
          :query="query"
          :scroll="{ x: 'max-content' }"
          @query-change="handleSearch"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.dataIndex === 'orderType'">
              <a-tag :color="record.orderType === 0 ? 'blue' : record.orderType === 1 ? 'orange' : 'green'">
                {{ describePeriodOption(APS_PERIOD_ORDER_TYPE_OPTIONS, record.orderType) }}
              </a-tag>
            </template>
            <template v-else-if="column.dataIndex === 'disabledFlag'">
              <a-tag :color="record.disabledFlag === 1 ? 'default' : 'success'">
                {{ describePeriodOption(APS_PERIOD_DISABLED_OPTIONS, record.disabledFlag) }}
              </a-tag>
            </template>
            <template v-else-if="column.dataIndex === 'categoryNames'">
              {{ formatArrayText(record.categoryNames) }}
            </template>
          </template>
        </RecordTable>

        <div v-if="!leftFailed" class="query-table-page">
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

      <!-- 右侧：当前选中生产周期的节点明细表 / 共用流程图 / 子流程节点设置 -->
      <a-card size="small" :bordered="false" class="aps-period-right" :title="rightTitle">
        <a-empty v-if="!activePeriod" description="请在左侧选择一个生产周期查看或维护节点参数" />

        <a-spin v-else :spinning="rightLoading">
          <a-alert
            v-if="isDisabledActive"
            type="warning"
            show-icon
            message="当前生产周期已禁用，仅可查看，不能修改节点参数或子流程设置"
            style="margin-bottom: 12px"
          />
          <a-alert v-if="rightFailed" type="error" show-icon message="生产周期明细加载失败，请刷新重试" style="margin-bottom: 12px" />

          <a-tabs v-else v-model:active-key="activeTab">
            <!-- 页签 1：节点列表 -->
            <a-tab-pane v-if="canView('rows')" key="rows" tab="节点列表">
              <a-form class="query-form" :model="rowFilter" :disabled="rightBusy" @finish="handleRowSearch">
                <a-row class="query-form-row">
                  <a-form-item v-if="canViewWfRow('nodeId')" label="生产节点" class="query-form-item">
                    <CommonSelect
                      v-model:value="rowFilter.nodeId"
                      type="apsNode"
                      :params="activePeriod.orderType != null ? { applicableOrderType: activePeriod.orderType } : undefined"
                      width="180px"
                      placeholder="按节点筛选"
                    />
                  </a-form-item>
                  <a-form-item v-if="canViewNode('name')" label="节点名称" class="query-form-item">
                    <a-input v-model:value.trim="rowFilter.nodeName" allow-clear style="width: 150px" placeholder="节点名称" />
                  </a-form-item>
                  <a-form-item class="query-form-item">
                    <a-space>
                      <a-button type="primary" html-type="submit">
                        <template #icon><SearchOutlined /></template>
                        查询
                      </a-button>
                      <a-button @click="handleRowReset">
                        <template #icon><ReloadOutlined /></template>
                        重置
                      </a-button>
                    </a-space>
                  </a-form-item>
                </a-row>
              </a-form>

              <div class="table-btn-block">
                <div class="table-operate-block">
                  <a-button
                    v-if="canRowUpdate"
                    type="primary"
                    :disabled="rightBusy || isDisabledActive || !selectedRow"
                    @click="selectedRow && openRowModal(selectedRow)"
                  >
                    <template #icon><EditOutlined /></template>
                    编辑参数
                  </a-button>
                  <a-button
                    v-if="canRowUpdate && rowExtDirty"
                    type="primary"
                    :loading="rightSaving"
                    :disabled="isDisabledActive || rightBusy"
                    @click="handleSaveRowExtensions"
                  >
                    保存动态列
                  </a-button>
                  <a-button v-if="canExport" :loading="exporting" :disabled="rightBusy" @click="handleExportRows">
                    <template #icon><ExportOutlined /></template>
                    导出
                  </a-button>
                  <RowSettings group="rows" :disabled="rightBusy || isDisabledActive" />
                </div>
              </div>

              <RecordTable
                :columns="nodeDisplayColumns"
                :data-source="displayedRows"
                :pagination="false"
                size="small"
                bordered
                row-key="workflowRowId"
                :custom-row="customDetailRow"
                :scroll="{ x: 'max-content' }"
              >
                <template #bodyCell="{ column, record }">
                  <template v-if="column.dynamic">
                    <RowCell
                      v-if="record.id"
                      :rows="[record]"
                      :item="column.dynamic"
                      group="rows"
                      :editable="canRowUpdate && !isDisabledActive && !rightBusy"
                    />
                    <span v-else class="text-muted">待保存后填写</span>
                  </template>
                  <template v-else-if="column.dataIndex === 'nodeType'">
                    <a-tag v-if="record.nodeType === 7" color="purple">子流程</a-tag>
                    <span v-else>{{ record.nodeType ?? '—' }}</span>
                  </template>
                  <template v-else-if="column.dataIndex === 'scheduleType'">
                    <a-tag :color="record.scheduleType === 1 ? 'blue' : record.scheduleType === 2 ? 'cyan' : 'default'">
                      {{ describePeriodOption(APS_PERIOD_SCHEDULE_TYPE_OPTIONS, record.scheduleType) }}
                    </a-tag>
                  </template>
                  <template v-else-if="column.dataIndex === 'pendingStatus'">
                    <a-tag v-if="record.pendingFlag" color="warning">待填写</a-tag>
                    <a-tag v-else color="success">已配置</a-tag>
                  </template>
                  <template v-else-if="column.dataIndex === 'targetCapacity'">
                    {{ displayDecimal(record.targetCapacity) }}
                  </template>
                  <template v-else-if="column.dataIndex === 'parallelFlag'">
                    <span v-if="record.nodeType === 7">
                      {{ describePeriodOption(APS_PERIOD_PARALLEL_OPTIONS, record.parallelFlag) }}
                    </span>
                    <span v-else>—</span>
                  </template>
                  <template v-else-if="column.dataIndex === 'summaryDays'">
                    <span v-if="record.nodeType === 7">
                      {{ record.summaryDays !== null && record.summaryDays !== undefined ? record.summaryDays : '—' }}
                    </span>
                    <span v-else>—</span>
                  </template>
                  <template v-else-if="column.dataIndex === 'diffDays'">
                    <span v-if="record.diffDays !== null && record.diffDays !== undefined">
                      {{ record.diffDays > 0 ? `+${record.diffDays}` : record.diffDays }}
                    </span>
                    <span v-else>—</span>
                  </template>
                </template>
              </RecordTable>
            </a-tab-pane>

            <!-- 页签 2：共用流程图（mode="period"，仅开编辑不开增删） -->
            <a-tab-pane v-if="canView('rows')" key="graph" tab="流程图">
              <ReferenceValues v-if="selectedWorkflowRowId" source="apsNode" label="选中节点" :id="nodeForRow(selectedWorkflowRowId)" :enabled="referenceNodes && activeTab === 'graph'" />
              <WorkflowGraph
                :rows="graphRows"
                :readonly="isDisabledActive || !canRowUpdate"
                :can-add="false"
                :can-edit="!isDisabledActive && canRowUpdate"
                :can-delete="false"
                :can-sub-process="canView('children')"
                :selected-row-id="selectedWorkflowRowId"
                :highlight-row-ids="hasActiveRowFilter ? displayedRows.map((row: ApsPeriodRowVO) => row.workflowRowId) : undefined"
                :disabled="rightBusy"
                mode="period"
                @select="selectedWorkflowRowId = $event.id"
                @edit="handleGraphEdit"
                @open-sub-process="handleOpenSubProcessFromGraph"
              />
            </a-tab-pane>

            <!-- 页签 3：子流程节点设置（仅节点类型 7 父行） -->
            <a-tab-pane v-if="canView('children')" key="children" tab="子流程节点设置">
              <a-empty v-if="!subProcessRows.length" description="当前周期关联流程暂无“子流程（类型 7）”父节点" />
              <template v-else>
                <div class="table-btn-block">
                  <div class="table-operate-block">
                    <a-select
                      option-label-prop="label"
                      :value="selectedSubParentWfRowId"
                      :disabled="rightBusy"
                      style="width: 210px"
                      placeholder="选择子流程父节点"
                      @change="(val: unknown) => handleSubParentChange(val as Id)"
                    >
                      <a-select-option v-for="r in subProcessRows" :key="r.workflowRowId" :value="r.workflowRowId" :label="r.nodeName || r.workflowRowId">
                        {{ r.nodeName || r.workflowRowId }}
                      <small v-if="describeNode(r.nodeId)" style="display:block;white-space:normal">{{ describeNode(r.nodeId) }}</small>
                      </a-select-option>
                    </a-select>
                    <a-radio-group
                      v-if="canViewRow('parallelFlag')"
                      v-model:value="subParallelFlag"
                      :disabled="isDisabledActive || !canEditParallel || rightBusy"
                      option-type="button"
                      @change="subDraftDirty = true"
                    >
                      <a-radio-button v-for="opt in APS_PERIOD_PARALLEL_OPTIONS" :key="opt.value" :value="opt.value">
                        {{ opt.desc }}
                      </a-radio-button>
                    </a-radio-group>
                    <a-tag v-if="canViewRow('summaryDays')" color="blue" class="summary-preview-tag">
                      汇总周期：{{ liveSubSummaryDays }} 天
                    </a-tag>
                    <a-button
                      v-if="canChildUpdate"
                      type="primary"
                      :loading="rightSaving"
                      :disabled="isDisabledActive || rightBusy || !hasSubDirty"
                      @click="handleSaveSubProcess"
                    >
                      保存子流程
                    </a-button>
                    <RowSettings group="children" :disabled="rightBusy || isDisabledActive" />
                  </div>
                </div>

                <RecordTable
                  :columns="childDisplayColumns"
                  :data-source="childDrafts"
                  :pagination="false"
                  size="small"
                  bordered
                  row-key="workflowChildId"
                  :scroll="{ x: 'max-content' }"
                >
                  <template #bodyCell="{ column, record }">
                    <template v-if="column.dynamic">
                      <RowCell
                        v-if="record.id"
                        :rows="[record]"
                        :item="column.dynamic"
                        group="children"
                        :editable="canChildUpdate && !isDisabledActive && !rightBusy"
                      />
                      <span v-else class="text-muted">待保存后填写</span>
                    </template>
                    <template v-else-if="column.dataIndex === 'selectedFlag'">
                      <a-checkbox
                        :checked="record.selectedFlag === 1"
                        :disabled="isDisabledActive || !canChildUpdate || !canEditChild('selectedFlag') || rightBusy"
                        @change="handleChildCheckEvent(record, $event)"
                      />
                    </template>
                    <template v-else-if="column.dataIndex === 'readyDays'">
                      <a-input-number
                        v-model:value="record.readyDays"
                        size="small"
                        :min="0"
                        :precision="0"
                        :disabled="isDisabledActive || !canChildUpdate || !canEditChild('readyDays') || rightBusy"
                        style="width: 90px"
                        @change="subDraftDirty = true"
                      />
                    </template>
                    <template v-else-if="column.dataIndex === 'productionDays'">
                      <a-input-number
                        v-model:value="record.productionDays"
                        size="small"
                        :min="0"
                        :precision="0"
                        :disabled="isDisabledActive || !canChildUpdate || !canEditChild('productionDays') || rightBusy"
                        style="width: 90px"
                        @change="subDraftDirty = true"
                      />
                    </template>
                    <template v-else-if="column.dataIndex === 'warningDays'">
                      <a-input-number
                        v-model:value="record.warningDays"
                        size="small"
                        :min="0"
                        :precision="0"
                        :disabled="isDisabledActive || !canChildUpdate || !canEditChild('warningDays') || rightBusy"
                        style="width: 90px"
                        @change="subDraftDirty = true"
                      />
                    </template>
                  </template>
                </RecordTable>
              </template>
            </a-tab-pane>
          </a-tabs>
        </a-spin>
      </a-card>
    </div>

    <!-- 主档新建/详情抽屉 -->
    <ApsPeriodForm ref="formRef" :navigation="list.navigation" @reload-list="handleFormReload" />

    <!-- 周期节点参数编辑弹窗（不含提前期；只读计算列不可改） -->
    <a-modal
      v-model:open="rowModal.open"
      :title="`编辑周期节点参数 · ${rowModal.nodeName || ''}`"
      :width="640"
      :mask-closable="false"
      :keyboard="!rightSaving"
      :closable="!rightSaving"
      @cancel="rowModal.open = false"
    >
      <ReferenceValues source="apsNode" label="生产节点" :id="nodeForRow(rowModal.workflowRowId)" :enabled="referenceNodes && rowModal.open && !rowSavedIssue" />
      <a-alert
        v-if="!rowSavedIssue && rowModal.isSubProcess"
        type="info"
        show-icon
        message="子流程父行的准备周期固定为 0、生产周期由已勾选子节点自动汇总，请前往“子流程节点设置”页签维护子节点天数。"
        style="margin-bottom: 12px"
      />
      <a-alert v-if="rowSavedIssue" type="warning" show-icon :message="rowSavedIssue" />
      <a-form v-else layout="vertical" :model="rowModal.form">
        <a-row :gutter="16">
          <a-col v-if="canViewRow('readyDays')" :span="12">
            <a-form-item label="准备周期（天）">
              <a-input-number
                v-model:value="rowModal.form.readyDays"
                :min="0"
                :precision="0"
                :disabled="rowModal.isSubProcess || !canEditRow('readyDays') || rightSaving"
                placeholder="默认 0"
                style="width: 100%"
              />
              <p v-if="!rowModal.isSubProcess && !canEditRow('readyDays')" class="field-readonly-tip">【无修改权限】</p>
            </a-form-item>
          </a-col>
          <a-col v-if="canViewRow('productionDays')" :span="12">
            <a-form-item label="生产周期（天）">
              <a-input-number
                v-model:value="rowModal.form.productionDays"
                :min="0"
                :precision="0"
                :disabled="rowModal.isSubProcess || !canEditRow('productionDays') || rightSaving"
                placeholder="默认 1，允许填 0"
                style="width: 100%"
              />
              <p v-if="!rowModal.isSubProcess && !canEditRow('productionDays')" class="field-readonly-tip">【无修改权限】</p>
            </a-form-item>
          </a-col>
          <a-col v-if="canViewRow('warningDays')" :span="12">
            <a-form-item label="预警周期（天）">
              <a-input-number
                v-model:value="rowModal.form.warningDays"
                :min="0"
                :precision="0"
                :disabled="!canEditRow('warningDays') || rightSaving"
                placeholder="默认 0，可留空"
                style="width: 100%"
              />
              <p v-if="!canEditRow('warningDays')" class="field-readonly-tip">【无修改权限】</p>
            </a-form-item>
          </a-col>
          <a-col v-if="canViewRow('targetCapacity')" :span="12">
            <a-form-item label="目标产能">
              <a-input-number
                :value="decimalControlValue(rowModal.form.targetCapacity)"
                :string-mode="true"
                :min="'0'"
                :formatter="decimalInput"
                :disabled="!canEditRow('targetCapacity') || rightSaving"
                placeholder="高精度数值，最多 4 位小数"
                style="width: 100%"
                @update:value="(val: string | number | null | undefined) => (rowModal.form.targetCapacity = val == null || val === '' ? null : String(val))"
              />
              <p v-if="!canEditRow('targetCapacity')" class="field-readonly-tip">【无修改权限】</p>
            </a-form-item>
          </a-col>
          <a-col v-if="rowModal.isSubProcess && canViewRow('parallelFlag')" :span="12">
            <a-form-item label="子流程串并行">
              <EnumSelect
                :value="rowModal.form.parallelFlag ?? 1"
                :options="APS_PERIOD_PARALLEL_OPTIONS"
                :allow-clear="false"
                :disabled="!canEditRow('parallelFlag') || rightSaving"
                @update:value="rowModal.form.parallelFlag = $event ?? 1"
              />
            </a-form-item>
          </a-col>
          <a-col v-if="canViewRow('diffDays')" :span="12">
            <a-form-item label="与主节点相差天数（只读）">
              <a-input
                :value="rowModal.diffDays !== null && rowModal.diffDays !== undefined ? (rowModal.diffDays > 0 ? `+${rowModal.diffDays}` : String(rowModal.diffDays)) : '—'"
                disabled
              />
            </a-form-item>
          </a-col>
        </a-row>

        <template v-if="rowColumnsApi.fields('rows').length">
          <a-divider orientation="left" style="margin: 8px 0 12px">动态列</a-divider>
          <a-row :gutter="16">
            <a-col v-for="field in rowColumnsApi.fields('rows')" :key="field.field.code" :span="12">
              <a-form-item :label="field.field.name + (field.field.required ? ' *' : '')">
                <RowCell :rows="[rowModal.form]" :item="field" group="rows" :editable="!rightBusy && rowWritable" />
              </a-form-item>
            </a-col>
          </a-row>
        </template>
      </a-form>

      <template #footer>
        <div class="modal-left-footer">
          <a-space>
            <a-button :disabled="rightSaving" @click="rowModal.open = false">{{ rowSavedIssue ? '关闭' : '取消' }}</a-button>
            <a-button v-if="!rowSavedIssue" type="primary" :disabled="!rowWritable || rightFailed" :loading="rightSaving" @click="handleSubmitRowModal">保存</a-button>
          </a-space>
        </div>
      </template>
    </a-modal>
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>

<script setup lang="ts">
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import {
    DeleteOutlined,
    EditOutlined,
    ExportOutlined,
    EyeOutlined,
    PlusOutlined,
    ReloadOutlined,
    SearchOutlined,
  } from '@ant-design/icons-vue';
  import { apsPeriodApi } from '/@/api/business/aps/period/period-api';
  import type {
    ApsPeriodChildVO,
    ApsPeriodQueryDTO,
    ApsPeriodRowSaveDTO,
    ApsPeriodRowVO,
    ApsPeriodVO,
  } from '/@/api/business/aps/period/period-model';
  import type { WorkflowGraphNode } from '/@/api/business/aps/workflow/workflow-model';
  import { provideDesign } from '/@/components/business/design/page-design';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { useRecordAction } from '/@/components/business/record-action';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import {
    APS_PERIOD_DISABLED_OPTIONS,
    APS_PERIOD_ORDER_TYPE_OPTIONS,
    APS_PERIOD_PARALLEL_OPTIONS,
    APS_PERIOD_SCHEDULE_TYPE_OPTIONS,
    APS_PERIOD_TABLE_ID,
    describePeriodOption,
  } from '/@/constants/business/aps/period/period-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { decimalControlValue, decimalInput, displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import WorkflowGraph from '../components/workflow-graph.vue';
  import ApsPeriodForm from './form.vue';

  defineOptions({ name: 'ApsPeriodList' });

  const CompanyTools = defineAsyncComponent(() => import('/@/components/business/design/company-tools.vue'));

  const RESOURCE = 'apsPeriod';
  const ROW_RESOURCE = 'apsPeriodRow';
  const CHILD_RESOURCE = 'apsPeriodChild';
  const WORKFLOW_RESOURCE = 'apsWorkflow';
  const WF_ROW_RESOURCE = 'apsWorkflowRow';
  const NODE_RESOURCE = 'apsNode';
  const tableId = APS_PERIOD_TABLE_ID;
  const userStore = useUserStore();

  const design = provideDesign(RESOURCE, true);
  const rowColumnsApi = useRowColumns(design);

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);
  const canViewRow = (field: string) => userStore.canViewField(ROW_RESOURCE, field);
  const canEditRow = (field: string) => userStore.canEditField(ROW_RESOURCE, field);
  const canViewChild = (field: string) => userStore.canViewField(CHILD_RESOURCE, field);
  const canEditChild = (field: string) => userStore.canEditField(CHILD_RESOURCE, field);
  const canViewWorkflow = (field: string) => userStore.canViewField(WORKFLOW_RESOURCE, field);
  const canViewWfRow = (field: string) => userStore.canViewField(WF_ROW_RESOURCE, field);
  const canViewNode = (field: string) => userStore.canViewField(NODE_RESOURCE, field);

  const canQuery = computed(() => userStore.hasPermission('aps:period:query'));
  const canCreate = computed(() => userStore.hasPermission('aps:period:add'));
  const deleteAllowed = () => userStore.hasPermission('aps:period:delete');
  const canDelete = computed(deleteAllowed);
  const enableAllowed = () => userStore.hasPermission('aps:period:enable') && canEdit('disabledFlag');
  const canEnable = computed(enableAllowed);
  const disableAllowed = () => userStore.hasPermission('aps:period:disable') && canEdit('disabledFlag');
  const canDisable = computed(disableAllowed);
  const canExport = computed(() => userStore.hasPermission('aps:period:export') && canView('rows'));
  const canRowUpdate = computed(() => userStore.hasPermission('aps:period:rowUpdate') && canEdit('rows'));
  const canChildUpdate = computed(() => userStore.hasPermission('aps:period:childUpdate') && canEdit('children'));
  const canEditParallel = computed(() => (canRowUpdate.value || canChildUpdate.value) && canEditRow('parallelFlag'));

  // ==================== 左侧主档列表状态 ====================
  const query = reactive<ApsPeriodQueryDTO>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    name: undefined,
    orderType: undefined,
    disabledFlag: undefined,
    headerFilters: undefined,
    headerSort: undefined,
  });
  const extensionFilter = ref<string>();
  const leftLoading = ref(false);
  const leftFailed = ref(false);
  const leftOperating = ref(false);
  const periods = ref<ApsPeriodVO[]>([]);
  const total = ref(0);
  const formRef = ref<InstanceType<typeof ApsPeriodForm>>();
  const companyTools = shallowRef<InstanceType<typeof CompanyTools>>();
  let pageSeq = 0;

  interface LeftColDef {
    title: string;
    dataIndex: string;
    visible: () => boolean;
    width?: number;
    ellipsis?: boolean;
  }

  const ALL_LEFT_COLUMNS: LeftColDef[] = [
    { title: '周期名称', dataIndex: 'name', visible: () => canView('name'), width: 150, ellipsis: true },
    { title: '生产流程', dataIndex: 'workflowName', visible: () => canView('workflowId') && canViewWorkflow('name'), width: 135, ellipsis: true },
    { title: '订单类型', dataIndex: 'orderType', visible: () => canViewWorkflow('orderType'), width: 115 },
    { title: '机动期', dataIndex: 'flexibleDays', visible: () => canView('flexibleDays'), width: 75 },
    { title: '适用款号分类', dataIndex: 'categoryNames', visible: () => canView('categoryIds'), width: 140, ellipsis: true },
    { title: '状态', dataIndex: 'disabledFlag', visible: () => canView('disabledFlag'), width: 80 },
  ];

  function buildLeftColumns() {
    return ALL_LEFT_COLUMNS.filter((c) => c.visible()).map((c) => ({
      title: c.title,
      dataIndex: c.dataIndex,
      key: c.dataIndex,
      width: c.width,
      ellipsis: c.ellipsis,
    }));
  }

  const leftColumns = ref(buildLeftColumns());
  const leftColumnSignature = computed(() =>
    ALL_LEFT_COLUMNS.filter((c) => c.visible())
      .map((c) => c.dataIndex)
      .join(',')
  );
  watch(leftColumnSignature, () => {
    leftColumns.value = buildLeftColumns();
  });
  function handleLeftColumnsChange(next: Array<{ dataIndex?: string }>) {
    const allowed = new Set(buildLeftColumns().map((c) => c.dataIndex));
    leftColumns.value = permittedColumns(next, (c) => !!c.dataIndex && allowed.has(c.dataIndex)) as typeof leftColumns.value;
  }

  // ==================== 右侧明细、流程图与子流程状态 ====================
  const activePeriod = ref<ApsPeriodVO>();
  const activeTab = ref<'rows' | 'graph' | 'children'>('rows');
  const rightLoading = ref(false);
  const rightFailed = ref(false);
  const rightSaving = ref(false);
  const exporting = ref(false);
  const rightBusy = computed(() => rightLoading.value || rightSaving.value || rightFailed.value);
  const leftBusy = computed(() => leftLoading.value || leftOperating.value);
  const leftLocked = computed(() => leftBusy.value || rightSaving.value);
  const isDisabledActive = computed(() => activePeriod.value?.disabledFlag === 1);

  const allRows = ref<ApsPeriodRowVO[]>([]);
  const baselineRows = ref<ApsPeriodRowVO[]>([]);
  const selectedWorkflowRowId = ref<Id>();
  const rowFilter = reactive<{ nodeId?: Id; nodeName?: string }>({ nodeId: undefined, nodeName: undefined });

  const selectedSubParentWfRowId = ref<Id>();
  const subParallelFlag = ref<number>(1);
  const childDrafts = ref<ApsPeriodChildVO[]>([]);
  const baselineChildren = ref<ApsPeriodChildVO[]>([]);
  const subDraftDirty = ref(false);
  let rightSeq = 0;

  // 为 RowSettings 与 RowCell 注入当前活动周期的两组已落库明细上下文
  const sheetCurrent = computed(() => ({
    id: activePeriod.value?.id,
    rows: allRows.value.filter((r) => Boolean(r.id)),
    children: childDrafts.value.filter((c) => Boolean(c.id)),
  }));
  const sheetOriginal = computed(() => ({
    id: activePeriod.value?.id,
    rows: baselineRows.value.filter((r) => Boolean(r.id)),
    children: baselineChildren.value.filter((c) => Boolean(c.id)),
  }));
  provideRowSheet(
    () => sheetCurrent.value,
    (group: string) => {
      if (isDisabledActive.value) return false;
      if (group === 'rows') return canRowUpdate.value;
      if (group === 'children') return canChildUpdate.value;
      return false;
    },
    () => sheetOriginal.value
  );

  const rowExtDirty = computed(() => {
    const beforeMap = new Map(baselineRows.value.map((r) => [r.workflowRowId, r.rowExtensions ?? {}]));
    return allRows.value.some(
      (r) => JSON.stringify(r.rowExtensions ?? {}) !== JSON.stringify(beforeMap.get(r.workflowRowId) ?? {})
    );
  });

  const childExtDirty = computed(() => {
    const beforeMap = new Map(baselineChildren.value.map((c) => [c.workflowChildId, c.rowExtensions ?? {}]));
    return childDrafts.value.some(
      (c) => JSON.stringify(c.rowExtensions ?? {}) !== JSON.stringify(beforeMap.get(c.workflowChildId) ?? {})
    );
  });

  const hasSubDirty = computed(() => subDraftDirty.value || childExtDirty.value);
  const hasRightDirty = computed(() => rowExtDirty.value || hasSubDirty.value);

  async function confirmRightDraft(destination = '切换', childOnly = false): Promise<boolean> {
    if (!hasRightDirty.value) return true;
    if (rightBusy.value) return false;
    const session = captureSession();
    const seq = rightSeq;
    const labels: string[] = [];
    let save: (() => Promise<void>) | undefined;
    if (!childOnly && rowExtDirty.value) {
      labels.push('周期节点动态列');
      if (canRowUpdate.value) save = handleSaveRowExtensions;
    }
    if (hasSubDirty.value) {
      labels.push('周期子流程');
      if (canChildUpdate.value && !rowExtDirty.value) save = handleSaveSubProcess;
    }
    if (isDisabledActive.value || activePeriod.value?.workflowVersion == null) save = undefined;
    // 任一分区保存后会重载整页明细，不能用它代替多个分区的保存。
    if (labels.length !== 1 || rightFailed.value) save = undefined;
    const choice = await confirmChanges(labels, !!save, '保存', destination);
    if (seq !== rightSeq || !isCurrentSession(session) || rightBusy.value) return false;
    if (choice === 'discard') return true;
    if (choice !== 'save' || !save) return false;
    const id = activePeriod.value?.id;
    await save();
    return isCurrentSession(session) && activePeriod.value?.id === id && !rightFailed.value && !hasRightDirty.value;
  }

  async function guardLeftReload(destination = '刷新'): Promise<boolean> {
    const formOk = (await formRef.value?.requestClose()) ?? true;
    if (!formOk) return false;
    return confirmRightDraft(destination);
  }

  const list = useRecordList<ApsPeriodVO>(() => periods.value, {
    key: (row) => row.id,
    disabled: () => leftLocked.value || leftFailed.value || !canQuery.value,
    beforeLeave: () => guardLeftReload('切换'),
    open: (row) => canQuery.value ? formRef.value?.showModal(row.id) : undefined,
  });

  const deleteTargets = computed(() => leftFailed.value ? [] : list.targets);
  const actions = useRecordAction({
    targets: () => deleteTargets.value,
    blocked: () => leftLocked.value || leftFailed.value || !userStore.hasPermission('aps:period:query'),
    leave: guardLeftReload,
  });
  const canEnableCurrent = computed(() => list.single?.disabledFlag === 1);
  const canDisableCurrent = computed(() => list.single?.disabledFlag === 0);

  watch(
    () => list.current?.id,
    (nextId) => {
      if (!nextId) {
        activePeriod.value = undefined;
        allRows.value = [];
        baselineRows.value = [];
        childDrafts.value = [];
        return;
      }
      if (activePeriod.value?.id !== nextId) {
        void loadPeriodWorkspace(nextId);
      }
    }
  );

  const rightTitle = computed(() => {
    if (!activePeriod.value) return '周期节点参数与流程图';
    const name = canView('name') && activePeriod.value.name ? activePeriod.value.name : '当前周期';
    return `${name} · 节点周期设置`;
  });

  // 节点筛选仅改变视图，完整 allRows 保留用于流程图连线与完整结构
  const hasActiveRowFilter = computed(() => Boolean(rowFilter.nodeId || rowFilter.nodeName?.trim()));
  const displayedRows = computed(() => {
    const targetNodeId = rowFilter.nodeId;
    const keyword = rowFilter.nodeName?.trim();
    if (!targetNodeId && !keyword) return allRows.value;
    return allRows.value.filter((row) => {
      if (targetNodeId && row.nodeId !== targetNodeId) return false;
      if (keyword && !(row.nodeName ?? '').includes(keyword)) return false;
      return true;
    });
  });

  const selectedRow = computed(() =>
    selectedWorkflowRowId.value
      ? allRows.value.find((r) => r.workflowRowId === selectedWorkflowRowId.value)
      : undefined
  );

  /** 将周期行映射为共用流程图节点（使用 workflowRowId 作为图节点 id 以精确对齐前后关系连线） */
  const graphRows = computed<WorkflowGraphNode[]>(() =>
    allRows.value.map((r) => ({
      id: r.workflowRowId,
      nodeId: r.nodeId,
      nodeName: r.nodeName,
      nodeType: r.nodeType,
      scheduleType: r.scheduleType,
      sortOrder: r.sortOrder,
      previousRowId: r.previousRowId,
      nextRowId: r.nextRowId,
      controlRowId: r.controlRowId,
      endFlag: r.endFlag,
      readyDays: r.readyDays,
      productionDays: r.productionDays,
      warningDays: r.warningDays,
      summaryDays: r.summaryDays,
      diffDays: r.diffDays,
      pendingFlag: r.pendingFlag,
    }))
  );

  const subProcessRows = computed(() => allRows.value.filter((r) => r.nodeType === 7));

  /** 子流程页签实时汇总预览（串行求和、并行取最大、无勾选 0、忽略预警） */
  const liveSubSummaryDays = computed(() => {
    const selected = childDrafts.value.filter((c) => c.selectedFlag === 1);
    if (!selected.length) return 0;
    const spans = selected.map((c) => (Number(c.readyDays) || 0) + (Number(c.productionDays) || 0));
    return subParallelFlag.value === 0
      ? spans.reduce((acc, cur) => acc + cur, 0)
      : Math.max(...spans);
  });

  const rowTableColumns = computed(() => {
    const base: Array<Record<string, unknown>> = [];
    if (canViewWfRow('sortOrder')) base.push({ title: '序号', dataIndex: 'sortOrder', key: 'sortOrder', width: 64 });
    if (canViewNode('name')) base.push({ title: '生产节点', dataIndex: 'nodeName', key: 'nodeName', width: 135, ellipsis: true });
    if (canViewNode('nodeType')) base.push({ title: '节点类型', dataIndex: 'nodeType', key: 'nodeType', width: 90 });
    if (canViewWfRow('scheduleType')) base.push({ title: '排产类型', dataIndex: 'scheduleType', key: 'scheduleType', width: 96 });
    base.push({ title: '参数状态', dataIndex: 'pendingStatus', key: 'pendingStatus', width: 85 });
    if (canViewWfRow('previousRowId')) base.push({ title: '前置节点', dataIndex: 'previousNodeName', key: 'previousNodeName', width: 115 });
    if (canViewWfRow('nextRowId')) base.push({ title: '后续节点', dataIndex: 'nextNodeName', key: 'nextNodeName', width: 115 });
    if (canViewRow('readyDays')) base.push({ title: '准备周期(天)', dataIndex: 'readyDays', key: 'readyDays', width: 105 });
    if (canViewRow('productionDays')) base.push({ title: '生产周期(天)', dataIndex: 'productionDays', key: 'productionDays', width: 105 });
    if (canViewRow('summaryDays')) base.push({ title: '汇总周期(天)', dataIndex: 'summaryDays', key: 'summaryDays', width: 105 });
    if (canViewRow('warningDays')) base.push({ title: '预警周期(天)', dataIndex: 'warningDays', key: 'warningDays', width: 105 });
    if (canViewRow('targetCapacity')) base.push({ title: '目标产能', dataIndex: 'targetCapacity', key: 'targetCapacity', width: 110 });
    if (canViewRow('parallelFlag')) base.push({ title: '串并行', dataIndex: 'parallelFlag', key: 'parallelFlag', width: 78 });
    if (canViewRow('diffDays')) base.push({ title: '与主节点相差天数', dataIndex: 'diffDays', key: 'diffDays', width: 130 });
    return [...base, ...rowColumnsApi.columns('rows')];
  });

  const childTableColumns = computed(() => {
    const base: Array<Record<string, unknown>> = [];
    if (canViewChild('selectedFlag')) base.push({ title: '参与计算', dataIndex: 'selectedFlag', key: 'selectedFlag', width: 88 });
    if (canViewNode('name')) base.push({ title: '子节点', dataIndex: 'nodeName', key: 'nodeName', width: 150, ellipsis: true });
    if (canViewChild('readyDays')) base.push({ title: '准备周期(天)', dataIndex: 'readyDays', key: 'readyDays', width: 115 });
    if (canViewChild('productionDays')) base.push({ title: '生产周期(天)', dataIndex: 'productionDays', key: 'productionDays', width: 115 });
    if (canViewChild('warningDays')) base.push({ title: '预警周期(天)', dataIndex: 'warningDays', key: 'warningDays', width: 115 });
    return [...base, ...rowColumnsApi.columns('children')];
  });

  // ==================== 节点参数编辑弹窗 ====================
  const rowModal = reactive<{
    open: boolean;
    workflowRowId?: Id;
    periodRowId?: Id | null;
    nodeName: string;
    isSubProcess: boolean;
    diffDays?: number | null;
    form: {
      id?: Id;
      readyDays: number | null;
      productionDays: number | null;
      warningDays: number | null;
      targetCapacity: string | null;
      parallelFlag: number | null;
      rowExtensions?: Record<string, string[]>;
    };
  }>({
    open: false,
    nodeName: '',
    isSubProcess: false,
    form: {
      readyDays: 0,
      productionDays: 1,
      warningDays: 0,
      targetCapacity: null,
      parallelFlag: null,
    },
  });

  const rowSavedIssue = ref('');
  watch(() => activePeriod.value?.id, () => {
    rowModal.open = false;
  }, { flush: 'sync' });
  const rowWritable = computed(() => canQuery.value && canRowUpdate.value && !isDisabledActive.value);
  watch([() => userStore.loginStamp, () => userStore.permissionVersion, () => userStore.fieldPermissionMap], () => {
    ++rightSeq;
    ++pageSeq;
    rowModal.open = false;
    rowModal.form = { readyDays: 0, productionDays: 1, warningDays: 0, targetCapacity: null, parallelFlag: null };
    rowModal.nodeName = '';
    rowModal.workflowRowId = undefined;
    rightLoading.value = leftLoading.value = false;
    activePeriod.value = undefined;
    periods.value = [];
    allRows.value = [];
    baselineRows.value = [];
    childDrafts.value = [];
    if (canQuery.value) void loadPage();
  }, { flush: 'sync' });

  function openRowModal(row: ApsPeriodRowVO): void {
    if (isDisabledActive.value || !canRowUpdate.value) return;
    if (rowExtDirty.value) {
      const before = new Map(baselineRows.value.map((item) => [item.workflowRowId, item.rowExtensions]));
      if (allRows.value.some((item) => item.workflowRowId !== row.workflowRowId
        && JSON.stringify(item.rowExtensions ?? {}) !== JSON.stringify(before.get(item.workflowRowId) ?? {}))) {
        message.warning('其他节点的动态列尚未保存，请先保存动态列。');
        return;
      }
    }
    rowSavedIssue.value = '';
    selectedWorkflowRowId.value = row.workflowRowId;
    const isSub = row.nodeType === 7;
    rowModal.workflowRowId = row.workflowRowId;
    rowModal.periodRowId = row.id ?? null;
    rowModal.nodeName = row.nodeName || '';
    rowModal.isSubProcess = isSub;
    rowModal.diffDays = row.diffDays ?? null;
    rowModal.form = {
      id: row.id ?? undefined,
      readyDays: isSub ? 0 : (row.readyDays ?? 0),
      productionDays: isSub ? (row.summaryDays ?? 0) : (row.productionDays ?? 1),
      warningDays: row.warningDays ?? 0,
      targetCapacity: row.targetCapacity ?? null,
      parallelFlag: isSub ? (row.parallelFlag ?? 1) : null,
      rowExtensions: row.rowExtensions ? JSON.parse(JSON.stringify(row.rowExtensions)) : {},
    };
    rowModal.open = true;
  }

  async function handleSubmitRowModal(): Promise<void> {
    if (!rowModal.open || rowSavedIssue.value || !rowWritable.value || !activePeriod.value || !rowModal.workflowRowId || rightBusy.value || isDisabledActive.value) return;
    if (activePeriod.value.workflowVersion === undefined || activePeriod.value.workflowVersion === null) {
      message.warning('未获取到来源流程版本，请刷新后重试');
      return;
    }
    rightSaving.value = true;
    const session = captureSession();
    const periodId = activePeriod.value.id;
    const form = rowModal.form;
    const seq = rightSeq;
    const current = () => rowModal.open && rowModal.form === form && isCurrentSession(session) && activePeriod.value?.id === periodId;
    try {
      const rowPayload: ApsPeriodRowSaveDTO = {
        workflowRowId: rowModal.workflowRowId,
      };
      if (rowModal.periodRowId) {
        rowPayload.id = rowModal.periodRowId;
      }
      if (!rowModal.isSubProcess) {
        if (canEditRow('readyDays') && rowModal.form.readyDays !== null) {
          rowPayload.readyDays = rowModal.form.readyDays;
        }
        if (canEditRow('productionDays') && rowModal.form.productionDays !== null) {
          rowPayload.productionDays = rowModal.form.productionDays;
        }
      } else if (canEditRow('parallelFlag') && rowModal.form.parallelFlag !== null) {
        rowPayload.parallelFlag = rowModal.form.parallelFlag;
      }
      if (canEditRow('warningDays')) {
        if (rowModal.form.warningDays === null) {
          rowPayload.clearWarningDays = true;
        } else {
          rowPayload.warningDays = rowModal.form.warningDays;
        }
      }
      if (canEditRow('targetCapacity')) {
        if (rowModal.form.targetCapacity === null || rowModal.form.targetCapacity === '') {
          rowPayload.clearTargetCapacity = true;
        } else {
          rowPayload.targetCapacity = rowModal.form.targetCapacity;
        }
      }
      const before = baselineRows.value.find((r) => r.workflowRowId === rowModal.workflowRowId);
      rowColumnsApi.patch('rows', rowModal.form, before, rowPayload);

      await apsPeriodApi.saveRows({
        id: activePeriod.value.id,
        version: activePeriod.value.version,
        workflowVersion: activePeriod.value.workflowVersion,
        designRevision: design.schema.value?.revision,
        rows: [rowPayload],
      });
      if (seq !== rightSeq || !current()) return;
      message.success('周期节点参数保存成功');
      const issue = '周期节点已保存，暂时无法确认最新记录。请关闭后重新打开。';
      await refreshPeriodWorkspace(periodId);
      if (!current()) return;
      if (rightSeq !== seq + 1 || rightFailed.value) {
        rowSavedIssue.value = issue;
        return;
      }
      if (!canRowUpdate.value || isDisabledActive.value) {
        rowSavedIssue.value = '周期节点已保存，当前不可继续编辑。';
        return;
      }
      const matches = allRows.value.filter((row) => row.id && row.workflowRowId === rowModal.workflowRowId
        && (!rowModal.periodRowId || row.id === rowModal.periodRowId));
      if (matches.length === 1) openRowModal(matches[0]);
      else rowSavedIssue.value = issue;
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        if (seq === rightSeq) reportWriteFailure(error, '保存周期节点参数失败', true);
      }
    } finally {
      rightSaving.value = false;
    }
  }

  async function handleSaveRowExtensions(): Promise<void> {
    if (!activePeriod.value || rightBusy.value || isDisabledActive.value) return;
    if (activePeriod.value.workflowVersion == null) return;
    const beforeMap = new Map(baselineRows.value.map((r) => [r.workflowRowId, r]));
    const changedPayloads: ApsPeriodRowSaveDTO[] = [];
    for (const row of allRows.value) {
      if (!row.id) continue;
      const patchTarget: ApsPeriodRowSaveDTO = { id: row.id, workflowRowId: row.workflowRowId };
      if (rowColumnsApi.patch('rows', row, beforeMap.get(row.workflowRowId), patchTarget)) {
        changedPayloads.push(patchTarget);
      }
    }
    if (!changedPayloads.length) return;
    rightSaving.value = true;
    const session = captureSession();
    const periodId = activePeriod.value.id;
    const seq = rightSeq;
    try {
      await apsPeriodApi.saveRows({
        id: activePeriod.value.id,
        version: activePeriod.value.version,
        workflowVersion: activePeriod.value.workflowVersion,
        designRevision: design.schema.value?.revision,
        rows: changedPayloads,
      });
      if (seq !== rightSeq || !isCurrentSession(session) || activePeriod.value?.id !== periodId) return;
      message.success('周期动态列保存成功');
      await refreshPeriodWorkspace(periodId);
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        if (seq === rightSeq) reportWriteFailure(error, '保存周期动态列失败', true);
      }
    } finally {
      rightSaving.value = false;
    }
  }

  // ==================== 子流程节点设置草稿与保存 ====================
  function syncSubProcessDraft(): void {
    const parent = subProcessRows.value.find((r) => r.workflowRowId === selectedSubParentWfRowId.value);
    subParallelFlag.value = parent?.parallelFlag ?? 1;
    const listChildren = parent?.children ?? [];
    childDrafts.value = listChildren.map((c) => ({
      ...c,
      selectedFlag: c.selectedFlag ?? 1,
      readyDays: c.readyDays ?? 0,
      productionDays: c.productionDays ?? 0,
      warningDays: c.warningDays ?? 0,
      rowExtensions: c.rowExtensions ? JSON.parse(JSON.stringify(c.rowExtensions)) : {},
    }));
    baselineChildren.value = JSON.parse(JSON.stringify(childDrafts.value));
    subDraftDirty.value = false;
  }

  function onChildSelectedChange(record: ApsPeriodChildVO, checked: boolean): void {
    record.selectedFlag = checked ? 1 : 0;
    subDraftDirty.value = true;
  }

  function handleChildCheckEvent(record: ApsPeriodChildVO, event: unknown): void {
    const checked = Boolean((event as { target?: { checked?: boolean } } | null | undefined)?.target?.checked);
    onChildSelectedChange(record, checked);
  }

  async function handleSaveSubProcess(): Promise<void> {
    if (!activePeriod.value || !selectedSubParentWfRowId.value || rightBusy.value || isDisabledActive.value) return;
    if (activePeriod.value.workflowVersion == null) return;
    const parent = subProcessRows.value.find((r) => r.workflowRowId === selectedSubParentWfRowId.value);
    if (!parent) return;

    rightSaving.value = true;
    const session = captureSession();
    const periodId = activePeriod.value.id;
    const seq = rightSeq;
    try {
      const beforeChildMap = new Map(baselineChildren.value.map((c) => [c.workflowChildId, c]));
      const rowPayload: ApsPeriodRowSaveDTO = {
        workflowRowId: parent.workflowRowId,
        id: parent.id ?? undefined,
        children: childDrafts.value.map((c) => {
          const item: NonNullable<ApsPeriodRowSaveDTO['children']>[number] = {
            id: c.id ?? undefined,
            workflowChildId: c.workflowChildId,
          };
          if (canEditChild('selectedFlag')) item.selectedFlag = c.selectedFlag ?? 1;
          if (canEditChild('readyDays')) item.readyDays = c.readyDays ?? 0;
          if (canEditChild('productionDays')) item.productionDays = c.productionDays ?? 0;
          if (canEditChild('warningDays')) item.warningDays = c.warningDays ?? 0;
          rowColumnsApi.patch('children', c, beforeChildMap.get(c.workflowChildId), item);
          return item;
        }),
      };
      if (canEditParallel.value) {
        rowPayload.parallelFlag = subParallelFlag.value;
      }

      await apsPeriodApi.saveRows({
        id: activePeriod.value.id,
        version: activePeriod.value.version,
        workflowVersion: activePeriod.value.workflowVersion,
        designRevision: design.schema.value?.revision,
        rows: [rowPayload],
      });
      if (seq !== rightSeq || !isCurrentSession(session) || activePeriod.value?.id !== periodId) return;
      message.success('子流程节点周期设置保存成功');
      await refreshPeriodWorkspace(periodId);
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        if (seq === rightSeq) reportWriteFailure(error, '保存子流程节点周期设置失败', true);
      }
    } finally {
      rightSaving.value = false;
    }
  }

  // ==================== 左侧主档操作：加载、查询、启禁用、删除 ====================
  async function loadPage(focusId?: Id, afterSave = false): Promise<void> {
    if (!canQuery.value) return;
    const seq = ++pageSeq;
    const session = captureSession();
    leftLoading.value = true;
    leftFailed.value = false;
    try {
      const res = await apsPeriodApi.queryPage({
        ...query,
        extensionFilter: extensionFilter.value || undefined,
      });
      if (seq !== pageSeq || !isCurrentSession(session)) return;
      periods.value = res.data?.list ?? [];
      total.value = Number(res.data?.total ?? 0);
      if (afterSave) {
        const savedId = focusId ?? activePeriod.value?.id;
        const hit = periods.value.find((row) => row.id === savedId);
        if (!hit) {
          ++rightSeq;
          rightLoading.value = false;
          activePeriod.value = undefined;
          allRows.value = [];
          return;
        }
        if (hit.id === activePeriod.value?.id) await refreshPeriodWorkspace(hit.id);
        else {
          activePeriod.value = hit;
          await loadPeriodWorkspace(hit.id);
        }
        return;
      }
      if (focusId) {
        const hit = periods.value.find((p) => p.id === focusId);
        if (hit) {
          activePeriod.value = hit;
          list.locate(hit.id);
          await loadPeriodWorkspace(hit.id);
          return;
        }
      }
      if (activePeriod.value && periods.value.some((p) => p.id === activePeriod.value?.id)) {
        await loadPeriodWorkspace(activePeriod.value.id);
      } else if (periods.value.length) {
        activePeriod.value = periods.value[0];
        list.locate(periods.value[0].id);
        await loadPeriodWorkspace(periods.value[0].id);
      } else {
        activePeriod.value = undefined;
        allRows.value = [];
      }
    } catch (error) {
      if (seq === pageSeq && isCurrentSession(session) && !isStaleSessionError(error)) {
        leftFailed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === pageSeq) leftLoading.value = false;
    }
  }

  function refreshPeriodWorkspace(periodId: Id) {
    return loadPeriodWorkspace(periodId, true);
  }

  async function loadPeriodWorkspace(periodId: Id, afterSave = false): Promise<void> {
    const seq = ++rightSeq;
    const session = captureSession();
    rightLoading.value = true;
    rightFailed.value = false;
    if (!afterSave) selectedWorkflowRowId.value = undefined;
    try {
      const res = await apsPeriodApi.queryRows(periodId);
      if (seq !== rightSeq || !isCurrentSession(session)) return;
      if (!canQuery.value || res.data?.id !== periodId || res.data.version == null) {
        throw new Error('周期明细已不可用');
      }
      activePeriod.value = res.data;
      allRows.value = cloneRows(res.data?.rows ?? []);
      baselineRows.value = cloneRows(res.data?.rows ?? []);
      if (selectedWorkflowRowId.value && !allRows.value.some((row) => row.workflowRowId === selectedWorkflowRowId.value)) {
        selectedWorkflowRowId.value = undefined;
      }

      // 同步左侧列表中对应行的版本号与状态
      const idx = periods.value.findIndex((p) => p.id === periodId);
      if (idx >= 0 && res.data) {
        periods.value[idx] = {
          ...periods.value[idx],
          version: res.data.version,
          disabledFlag: res.data.disabledFlag,
        };
      }

      const subs = allRows.value.filter((r) => r.nodeType === 7);
      if (!selectedSubParentWfRowId.value || !subs.some((s) => s.workflowRowId === selectedSubParentWfRowId.value)) {
        selectedSubParentWfRowId.value = subs[0]?.workflowRowId;
      }
      syncSubProcessDraft();
    } catch (error) {
      if (seq === rightSeq && isCurrentSession(session) && !isStaleSessionError(error)) {
        rightFailed.value = true;
        if (afterSave) message.warning('周期已保存，明细刷新失败，请重新查询后再修改。');
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === rightSeq) rightLoading.value = false;
    }
  }

  async function handleSearch(): Promise<void> {
    if (!(await guardLeftReload())) return;
    query.pageNum = 1;
    await loadPage();
  }

  async function handleReset(): Promise<void> {
    if (!(await guardLeftReload('重置'))) return;
    query.pageNum = 1;
    query.name = undefined;
    query.orderType = undefined;
    query.disabledFlag = undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    extensionFilter.value = undefined;
    await loadPage();
  }

  async function handleApplyExtensionFilter(value?: string): Promise<void> {
    if (!(await guardLeftReload())) return;
    extensionFilter.value = value;
    query.pageNum = 1;
    await loadPage();
  }

  async function handlePageChange(page: number, pageSize: number): Promise<void> {
    if (!(await guardLeftReload('翻页'))) return;
    query.pageNum = page;
    query.pageSize = pageSize;
    await loadPage();
  }

  async function handleRefresh(): Promise<void> {
    if (!(await guardLeftReload())) return;
    await loadPage();
  }

  function handleCreate(): void {
    void formRef.value?.showModal();
  }

  async function handleOpenDetail() {
    if (!canQuery.value || !list.single || leftLocked.value) return;
    await list.open(list.single);
  }

  function handleFormReload(savedId?: Id) {
    return list.refreshAfterSave(() => loadPage(savedId, true), savedId);
  }

  function handleToggleStatus(targetDisabledFlag: 0 | 1): void {
    const action = actions.capture(() => targetDisabledFlag === 1
      ? disableAllowed() && canDisableCurrent.value
      : enableAllowed() && canEnableCurrent.value);
    if (!action) return;
    const { items: [target], session } = action;
    const name = canView('name') && list.single?.name;
    const label = targetDisabledFlag === 1 ? '禁用' : '启用';
    action.confirm({
      title: `确认${label}生产周期${name ? '「' + name + '」' : ''}？`,
      content:
        targetDisabledFlag === 1
          ? '禁用后，该周期仅可查看或恢复启用；新订单不能选它，已有订单的关联与计划保留不变。'
          : '恢复启用后，该周期可继续编辑并按权限供订单选用。',
      onOk: async () => {
        const seq = pageSeq;
        leftOperating.value = true;
        try {
          await apsPeriodApi.changeStatus({
            id: target.id,
            version: target.version,
            currentDisabledFlag: targetDisabledFlag === 1 ? 0 : 1,
            targetDisabledFlag,
          });
          if (seq !== pageSeq || !isCurrentSession(session)) return;
          message.success(`生产周期${label}成功`);
          await loadPage(target.id);
        } catch (error) {
          if (seq === pageSeq && isCurrentSession(session) && !isStaleSessionError(error)) {
            reportWriteFailure(error, `${label}生产周期失败`);
          }
        } finally {
          leftOperating.value = false;
        }
      },
    });
  }

  function handleDeletePeriods(): void {
    const action = actions.capture(deleteAllowed);
    if (!action) return;
    const { items: targets, session } = action;
    action.confirm({
      title: `确认删除所选的 ${targets.length} 条生产周期？`,
      content: '删除前系统会检查生产订单引用，存在有效或历史订单引用将阻止删除。',
      okType: 'danger',
      onOk: async () => {
        const seq = pageSeq;
        leftOperating.value = true;
        try {
          await apsPeriodApi.remove({
            items: targets,
          });
          if (seq !== pageSeq || !isCurrentSession(session)) return;
          message.success('生产周期删除成功');
          await loadPage();
        } catch (error) {
          if (seq === pageSeq && isCurrentSession(session) && !isStaleSessionError(error)) {
            reportWriteFailure(error, '删除生产周期失败');
          }
        } finally {
          leftOperating.value = false;
        }
      },
    });
  }

  function handleRowSearch(): void {
    // 筛选由 computed displayedRows 实时计算，保持完整结构不断链
  }

  function handleRowReset(): void {
    rowFilter.nodeId = undefined;
    rowFilter.nodeName = undefined;
  }

  async function handleExportRows(): Promise<void> {
    if (!activePeriod.value || exporting.value) return;
    exporting.value = true;
    const session = captureSession();
    try {
      await apsPeriodApi.exportExcel({
        periodId: activePeriod.value.id,
        nodeId: rowFilter.nodeId,
        nodeName: rowFilter.nodeName?.trim() || undefined,
      });
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      exporting.value = false;
    }
  }

  function handleGraphEdit(node: WorkflowGraphNode): void {
    const hit = allRows.value.find((r) => r.workflowRowId === node.id);
    if (hit) openRowModal(hit);
  }

  async function handleSubParentChange(id: Id): Promise<boolean> {
    if (id === selectedSubParentWfRowId.value) return true;
    if (hasSubDirty.value && !(await confirmRightDraft('切换', true))) return false;
    selectedSubParentWfRowId.value = id;
    syncSubProcessDraft();
    return true;
  }

  async function handleOpenSubProcessFromGraph(node: WorkflowGraphNode) {
    if (await handleSubParentChange(node.id)) activeTab.value = 'children';
  }

  function customDetailRow(record: ApsPeriodRowVO) {
    return {
      onClick: () => {
        selectedWorkflowRowId.value = record.workflowRowId;
      },
      onDblclick: () => {
        if (!isDisabledActive.value && canRowUpdate.value) {
          openRowModal(record);
        }
      },
    };
  }

  function cloneRows(rows: ApsPeriodRowVO[]): ApsPeriodRowVO[] {
    return JSON.parse(JSON.stringify(rows));
  }

  function formatArrayText(listText?: string[]): string {
    return listText && listText.length ? listText.join('、') : '—';
  }

  function reportWriteFailure(error: unknown, fallback: string, detailSave = false): void {
    errorReporter.captureError(error);
    const { code, msg } = readSaveFailure(error);
    if (detailSave && (!code || code === 30004 || code === 30038)) {
      rightFailed.value = true;
      if (rowModal.open) rowSavedIssue.value = '保存结果或版本待核对，请关闭后重新查询。';
    }
    if (!code || code === 30004) {
      message.warning('请求结果未知，请刷新列表核对后再操作');
    } else {
      message.error(msg || fallback);
    }
  }

  onMounted(() => {
    void loadPage();
  });

  onBeforeUnmount(() => {
    pageSeq += 1;
    rightSeq += 1;
  });

  const displayedColumns = computed(() => companyTools.value?.arranged ?? leftColumns.value);
  const { columns: personalListColumns, visible: includesColumn, changed: referenceSettingsChanged } = useReferenceTable(
    () => leftColumns.value, () => companyTools.value, () => recordColumns.value
  );
  const referenceColumns = useProductionReferences(() => periods.value, [
    {
      source: 'apsWorkflow', label: '生产流程', slot: 'workflowId',
      enabled: () => canQuery.value && canView('workflowId') && includesColumn('workflowName'), id: row => row.workflowId,
    },
    {
      source: 'productCategory', label: '款号分类', slot: 'categoryIds',
      enabled: () => canQuery.value && canView('categoryIds') && includesColumn('categoryNames'), id: row => row.categoryIds,
    },
  ]);
  const recordColumns = computed(() => [...displayedColumns.value, ...referenceColumns.value]);

  const referenceNodes = computed(() => canQuery.value && !rightLoading.value && !rightFailed.value && canView('rows') && canViewWfRow('nodeId') && canViewNode('name'));
  const nodeIds = computed(() => new Map(allRows.value.map(row => [row.workflowRowId, row.nodeId])));
  const nodeForRow = (key?: Id | null) => key ? nodeIds.value.get(key) : undefined;
  const describeNode = useReferenceOptions({
    source: 'apsNode', label: '节点',
    rows: () => subProcessRows.value.map(row => ({ value: row.nodeId })),
    enabled: () => referenceNodes.value && activeTab.value === 'children' && canView('children'),
  });

  const nodeReferences = useProductionReferences(() => displayedRows.value, [
    {
      source: 'apsNode', label: '生产节点', slot: 'nodeId',
      enabled: () => referenceNodes.value && activeTab.value === 'rows', id: row => row.nodeId,
    },
    {
      source: 'apsNode', label: '前置节点', slot: 'previousRowId',
      enabled: () => referenceNodes.value && activeTab.value === 'rows' && canViewWfRow('previousRowId') && displayedRows.value.some(row => !!row.previousRowId), id: row => nodeForRow(row.previousRowId),
    },
    {
      source: 'apsNode', label: '后续节点', slot: 'nextRowId',
      enabled: () => referenceNodes.value && activeTab.value === 'rows' && canViewWfRow('nextRowId') && displayedRows.value.some(row => !!row.nextRowId), id: row => nodeForRow(row.nextRowId),
    },
  ], 'detail');
  const nodeDisplayColumns = computed(() => [...(rowTableColumns.value), ...nodeReferences.value]);

  const childReferences = useProductionReferences(() => childDrafts.value, [
    {
      source: 'apsNode', label: '子节点', slot: 'nodeId',
      enabled: () => canQuery.value && !rightLoading.value && !rightFailed.value && canView('children') && canViewNode('name') && activeTab.value === 'children', id: row => row.nodeId,
    },
  ], 'detail');
  const childDisplayColumns = computed(() => [...(childTableColumns.value), ...childReferences.value]);
</script>

<style scoped lang="less">
  .aps-period-page {
    height: 100%;
    display: flex;
    flex-direction: column;
  }

  .aps-period-layout {
    display: flex;
    gap: 12px;
    align-items: stretch;
    flex: 1;
    min-height: 0;
  }

  .aps-period-left {
    width: 440px;
    min-width: 360px;
    flex-shrink: 0;
  }

  .aps-period-right {
    flex: 1;
    min-width: 0;
  }

  .summary-preview-tag {
    display: inline-flex;
    align-items: center;
    height: 32px;
    font-size: 13px;
  }

  .text-muted {
    color: var(--ant-color-text-tertiary, #8c8c8c);
    font-size: 12px;
  }

  .field-readonly-tip {
    margin: 4px 0 0;
    font-size: 12px;
    color: var(--ant-color-error, #ff4d4f);
  }

  .modal-left-footer {
    display: flex;
    justify-content: flex-start;
  }

  @media (max-width: 1120px) {
    .aps-period-layout {
      flex-direction: column;
    }
    .aps-period-left {
      width: 100%;
      min-width: 0;
    }
  }
</style>
