<!--
  * 排产档案-生产流程主页面（左主档定位增改删 + 右明细列表/共用流程图/推算设置/子流程节点页签与明细动态列工作簿）
  *
  * @author lzl
  * @since 2026-12-28
  -->
<template>
  <div v-if="canQuery" class="aps-workflow-page">
    <div class="aps-workflow-layout">
      <!-- 左侧：生产流程主档定位列表 -->
      <a-card size="small" :bordered="false" class="aps-workflow-left" title="生产流程">
        <a-form class="query-form" :model="query" :disabled="leftBusy" @finish="handleSearch">
          <a-row class="query-form-row">
            <a-form-item v-if="canView('name')" label="流程名称" class="query-form-item">
              <a-input v-model:value.trim="query.name" allow-clear style="width: 150px" placeholder="流程名称" />
            </a-form-item>
            <a-form-item v-if="canView('orderType')" label="订单类型" class="query-form-item">
              <EnumSelect
                v-model:value="query.orderType"
                :options="APS_WORKFLOW_ORDER_TYPE_OPTIONS"
                width="135px"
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
                module="apsWorkflow"
                :value="extensionFilter"
                @apply="handleQuickFilterApply"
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
            <a-button v-if="canDelete" danger :disabled="leftLocked || !deleteTargets.length" @click="handleDeleteWorkflow">
              <template #icon><DeleteOutlined /></template>
              删除
            </a-button>
            <CompanyTools
              ref="companyTools"
              :targets="list.targets"
              :unsaved="hasRightDirty"
              module="apsWorkflow"
              :columns="leftColumns"
              :rows="workflows"
            />
          </div>
          <div class="table-setting-block">
            <TableOperator
              v-if="userStore.permissionsReady"
              :key="leftColumnSignature"
              :model-value="leftColumns"
              :table-id="tableId"
              :refresh="handleRefreshLeft"
              :show-fullscreen="false"
              @update:model-value="handleLeftColumnsChange"
            />
          </div>
        </div>

        <a-alert v-if="leftFailed" type="error" show-icon message="生产流程列表加载失败，请刷新重试" style="margin-bottom: 12px" />
        <RecordTable
          v-else
          :columns="companyTools?.arranged ?? leftColumns"
          :data-source="workflows"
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
                {{ describeWorkflowOption(APS_WORKFLOW_ORDER_TYPE_OPTIONS, record.orderType) }}
              </a-tag>
            </template>
            <template v-else-if="column.dataIndex === 'reverseDateType'">
              {{ describeWorkflowOption(APS_WORKFLOW_REVERSE_DATE_TYPE_OPTIONS, record.reverseDateType) }}
            </template>
            <template v-else-if="column.dataIndex === 'forwardDateType'">
              {{ describeWorkflowOption(APS_WORKFLOW_FORWARD_DATE_TYPE_OPTIONS, record.forwardDateType) }}
            </template>
            <template v-else-if="column.dataIndex === 'billTag'">
              {{ describeWorkflowOption(APS_WORKFLOW_BILL_TAG_OPTIONS, record.billTag) }}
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

      <!-- 右侧：当前选中流程的明细列表 / 流程图 / 推算设置 / 子流程节点页签 -->
      <a-card size="small" :bordered="false" class="aps-workflow-right" :title="rightTitle">
        <a-empty v-if="!activeWorkflow" description="请在左侧选择一个生产流程进行节点编排与推算设置" />

        <a-spin v-else :spinning="rightLoading">
          <a-alert v-if="rightFailed" type="error" show-icon message="流程明细加载失败，请刷新重试" style="margin-bottom: 12px" />

          <a-tabs v-else :active-key="activeTab" @change="(key: unknown) => handleTabChange(String(key))">
            <!-- 页签 1：节点列表 -->
            <a-tab-pane v-if="canView('rows')" key="rows" tab="节点列表">
              <a-form class="query-form" :model="rowFilter" :disabled="rightBusy" @finish="handleRowSearch">
                <a-row class="query-form-row">
                  <a-form-item v-if="canViewRow('nodeId')" label="生产节点" class="query-form-item">
                    <CommonSelect
                      v-model:value="rowFilter.nodeId"
                      type="apsNode"
                      :params="{ applicableOrderType: activeWorkflow.orderType }"
                      width="180px"
                      placeholder="按节点筛选"
                    />
                  </a-form-item>
                  <a-form-item v-if="canViewRow('nodeId')" label="节点名称" class="query-form-item">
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

              <RecordTable
                ref="nodeTable"
                :table-id="TABLE_ID_CONST.EMBEDDED.APS_WORKFLOW_NODES"
                @column-visibility="nodeAnchors.changed"
                :columns="nodeDisplayColumns"
                :data-source="displayedRows"
                :pagination="false"
                size="small"
                bordered
                row-key="id"
                v-bind="nodeList.table"
                @query-change="clearNodeSelection"
                :scroll="{ x: 'max-content' }"
              >
                <template #action>
                  <a-button v-if="canRowAdd" type="primary" :disabled="rightBusy" @click="openRowModal()">
                    <template #icon><PlusOutlined /></template>
                    新建节点
                  </a-button>
                  <a-button v-if="canRowUpdate" :disabled="rightBusy || !selectedRow" @click="selectedRow && openRowModal(selectedRow)">
                    <template #icon><EditOutlined /></template>
                    编辑
                  </a-button>
                  <a-button
                    v-if="canRowSort"
                    :disabled="rightBusy || !canMoveSelectedRow('UP')"
                    :title="rowOrderBlockedTip"
                    @click="handleMoveRow('UP')"
                  >
                    <template #icon><ArrowUpOutlined /></template>
                    上移
                  </a-button>
                  <a-button
                    v-if="canRowSort"
                    :disabled="rightBusy || !canMoveSelectedRow('DOWN')"
                    :title="rowOrderBlockedTip"
                    @click="handleMoveRow('DOWN')"
                  >
                    <template #icon><ArrowDownOutlined /></template>
                    下移
                  </a-button>
                  <a-button v-if="canRowDelete" danger :disabled="rightBusy || !nodeList.targets.length" @click="handleDeleteRows()">
                    <template #icon><DeleteOutlined /></template>
                    删除
                  </a-button>
                  <a-button
                    v-if="canRowUpdate && rowExtDirty"
                    type="primary"
                    :loading="rightSaving"
                    :disabled="rightBusy"
                    @click="handleSaveRowExtensions"
                  >
                    保存动态列
                  </a-button>
                  <a-button v-if="canExport" :loading="exporting" :disabled="rightBusy" @click="handleExportRows">
                    <template #icon><ExportOutlined /></template>
                    导出
                  </a-button>
                  <RowSettings group="rows" :disabled="rightBusy" />
                </template>
                <template #bodyCell="{ column, record }">
                  <template v-if="column.dynamic">
                    <RowCell :rows="[record]" :item="column.dynamic" group="rows" :editable="canRowUpdate && !rightBusy" />
                  </template>
                  <template v-else-if="column.dataIndex === 'nodeType'">
                    <a-tag v-if="record.nodeType === 7" color="purple">子流程</a-tag>
                    <span v-else>{{ record.nodeType ?? '—' }}</span>
                  </template>
                  <template v-else-if="column.dataIndex === 'scheduleType'">
                    <a-select
                      v-if="canRowUpdate && canEditRow('scheduleType')"
                      size="small"
                      style="width: 108px"
                      :value="record.scheduleType"
                      :disabled="rightBusy"
                      @change="(val: unknown) => handleInlineScheduleChange(record, Number(val))"
                    >
                      <a-select-option v-for="opt in APS_WORKFLOW_SCHEDULE_TYPE_OPTIONS" :key="opt.value" :value="opt.value">
                        {{ opt.desc }}
                      </a-select-option>
                    </a-select>
                    <a-tag v-else :color="record.scheduleType === 1 ? 'blue' : record.scheduleType === 2 ? 'cyan' : 'default'">
                      {{ describeWorkflowOption(APS_WORKFLOW_SCHEDULE_TYPE_OPTIONS, record.scheduleType) }}
                    </a-tag>
                  </template>
                  <template v-else-if="column.dataIndex === 'processGroupNames'">
                    {{ formatArrayText(record.processGroupNames) }}
                  </template>
                  <template v-else-if="column.dataIndex === 'departmentNames'">
                    {{ formatArrayText(record.departmentNames) }}
                  </template>
                  <template v-else-if="column.dataIndex === 'endFlag'">
                    <a-tag v-if="record.endFlag === 1" color="volcano">是</a-tag>
                    <span v-else>否</span>
                  </template>
                </template>
              </RecordTable>
              <div v-if="displayedRows.length" class="query-table-page">
                <span>已选 {{ nodeList.selected.length }} 条</span>
                <a-button v-if="nodeTable?.hasQuery" type="link" size="small" @click="resetNodeTable">清除表头筛选与排序</a-button>
              </div>
            </a-tab-pane>

            <!-- 页签 2：共用流程图 -->
            <a-tab-pane v-if="canView('rows')" key="graph" tab="流程图">
              <ReferenceValues v-if="selectedGraphId" source="apsNode" label="选中节点" :id="nodeForRow(selectedGraphId)" :enabled="referenceNodes && activeTab === 'graph'" />
              <WorkflowGraph
                :rows="allRows"
                :readonly="!canRowAdd && !canRowUpdate && !canRowDelete"
                :can-add="canRowAdd"
                :can-edit="canRowUpdate"
                :can-delete="canRowDelete"
                :can-sub-process="canView('children')"
                :selected-row-id="selectedGraphId"
                :highlight-row-ids="hasActiveRowFilter ? displayedRows.map((row: ApsWorkflowRowVO) => row.id) : undefined"
                :disabled="rightBusy"
                mode="workflow"
                @select="selectedGraphId = $event.id"
                @add="openRowModal()"
                @edit="openRowModal($event as ApsWorkflowRowVO)"
                @delete="handleDeleteRows([$event as ApsWorkflowRowVO])"
                @open-sub-process="handleOpenSubProcessFromGraph"
              />
            </a-tab-pane>

            <!-- 页签 3：推算设置 -->
            <a-tab-pane v-if="canView('calculations')" key="calculations" tab="推算设置">
              <div class="table-btn-block">
                <div class="table-operate-block">
                  <EnumSelect
                    :value="calcFilter.startType"
                    :options="APS_WORKFLOW_CALC_START_TYPE_OPTIONS"
                    width="140px"
                    placeholder="全部起点类别"
                    @update:value="handleCalcStartTypeChange"
                  />
                  <a-select
                    option-label-prop="label"
                    v-if="calcFilter.startType === 1"
                    :value="calcFilter.startRowId"
                    allow-clear
                    style="width: 170px"
                    placeholder="选择起点节点"
                    @change="(val: unknown) => handleCalcStartRowChange((val as Id | undefined) ?? undefined)"
                  >
                    <a-select-option v-for="r in allRows" :key="r.id" :value="r.id" :label="r.nodeName || r.id">
                      {{ r.nodeName || r.id }}
                      <small v-if="describeNode(r.nodeId)" class="node-reference">{{ describeNode(r.nodeId) }}</small>
                    </a-select-option>
                  </a-select>
                  <a-button v-if="canCalcAdd" type="primary" :disabled="rightBusy || !allRows.length" @click="handleAddCalcDraft">
                    <template #icon><PlusOutlined /></template>
                    新增推算目标
                  </a-button>
                  <a-button
                    v-if="canCalcDelete"
                    danger
                    :disabled="rightBusy || !calcList.targets.length"
                    @click="handleRemoveSelectedCalcs"
                  >
                    移除选中
                  </a-button>
                  <a-button
                    v-if="canCalcSave"
                    type="primary"
                    :loading="rightSaving"
                    :disabled="rightBusy || !calcHasChanges"
                    @click="handleSaveCalculations"
                  >
                    保存推算
                  </a-button>
                  <a-button v-if="canCalcDefault" :loading="rightSaving" :disabled="rightBusy" @click="handleRestoreDefaults">
                    生成默认推算
                  </a-button>
                  <RowSettings group="calculations" :disabled="rightBusy" />
                  <RowSettings v-if="canView('terms')" group="terms" :disabled="rightBusy" />
                </div>
              </div>

              <div class="calc-split">
                <div class="calc-panel">
                  <RecordTable
                    :table-id="TABLE_ID_CONST.EMBEDDED.APS_WORKFLOW_CALCULATIONS"
                    @column-visibility="calcAnchors.changed"
                    :columns="calcDisplayColumns"
                    :data-source="calcDrafts"
                    :pagination="false"
                    size="small"
                    bordered
                    row-key="_key"
                    v-bind="calcList.table"
                    :scroll="{ x: 'max-content' }"
                  >
                    <template #action><strong>推算目标（{{ calcDrafts.length }}）</strong></template>
                    <template #bodyCell="{ column, record }">
                      <template v-if="column.dynamic">
                        <RowCell :rows="[record]" :item="column.dynamic" group="calculations" :editable="canCalcSave && !rightBusy" />
                      </template>
                      <template v-else-if="column.dataIndex === 'startType'">
                        <a-select
                          size="small"
                          style="width: 120px"
                          :value="record.startType"
                          :disabled="!canCalcSave || rightBusy"
                          @change="(val: unknown) => onCalcStartTypeEdit(record, Number(val))"
                        >
                          <a-select-option v-for="opt in APS_WORKFLOW_CALC_START_TYPE_OPTIONS" :key="opt.value" :value="opt.value">
                            {{ opt.desc }}
                          </a-select-option>
                        </a-select>
                      </template>
                      <template v-else-if="column.dataIndex === 'startRowId'">
                        <a-select
                          option-label-prop="label"
                          v-if="record.startType === 1"
                          size="small"
                          style="width: 150px"
                          v-model:value="record.startRowId"
                          :disabled="!canCalcSave || rightBusy"
                          placeholder="选择起点行"
                          @change="markCalcDirty"
                        >
                          <a-select-option v-for="r in allRows" :key="r.id" :value="r.id" :label="r.nodeName || r.id">
                            {{ r.nodeName || r.id }}
                            <small v-if="describeNode(r.nodeId)" class="node-reference">{{ describeNode(r.nodeId) }}</small>
                          </a-select-option>
                        </a-select>
                        <span v-else>{{ describeWorkflowOption(APS_WORKFLOW_CALC_START_TYPE_OPTIONS, record.startType) }}</span>
                      </template>
                      <template v-else-if="column.dataIndex === 'targetRowId'">
                        <a-select
                          option-label-prop="label"
                          size="small"
                          style="width: 150px"
                          v-model:value="record.targetRowId"
                          :disabled="!canCalcSave || rightBusy"
                          placeholder="选择目标节点"
                          @change="markCalcDirty"
                        >
                          <a-select-option v-for="r in allRows" :key="r.id" :value="r.id" :label="r.nodeName || r.id">
                            {{ r.nodeName || r.id }}
                            <small v-if="describeNode(r.nodeId)" class="node-reference">{{ describeNode(r.nodeId) }}</small>
                          </a-select-option>
                        </a-select>
                      </template>
                    </template>
                  </RecordTable>
                </div>

                <div v-if="canView('terms')" class="calc-panel">
                  <div class="sub-panel-header">
                    <span class="sub-panel-title">参与推算的周期节点</span>
                    <a-space>
                      <a-button
                        v-if="canCalcAdd"
                        type="primary"
                        :disabled="rightBusy || !selectedCalcDraft"
                        @click="handleAddTermDraft"
                      >
                        <template #icon><PlusOutlined /></template>
                        添加周期节点
                      </a-button>
                      <a-button
                        v-if="canCalcDelete"
                        danger
                        :disabled="rightBusy || !selectedCalcDraft || !termList.targets.length"
                        @click="handleRemoveSelectedTerms"
                      >
                        移除选中
                      </a-button>
                    </a-space>
                  </div>
                  <a-empty v-if="!selectedCalcDraft" description="请先在上方选择一个推算目标" />
                  <RecordTable
                    v-else
                    :table-id="TABLE_ID_CONST.EMBEDDED.APS_WORKFLOW_TERMS"
                    @column-visibility="termAnchors.changed"
                    :columns="termDisplayColumns"
                    :data-source="selectedCalcDraft.terms"
                    :pagination="false"
                    size="small"
                    bordered
                    row-key="_key"
                    v-bind="termList.table"
                    :scroll="{ x: 'max-content' }"
                  >
                    <template #bodyCell="{ column, record }">
                      <template v-if="column.dynamic">
                        <RowCell :rows="[record]" :item="column.dynamic" group="terms" :editable="canCalcSave && !rightBusy" />
                      </template>
                      <template v-else-if="column.dataIndex === 'workflowRowId'">
                        <a-select
                          option-label-prop="label"
                          size="small"
                          style="width: 160px"
                          v-model:value="record.workflowRowId"
                          :disabled="!canCalcSave || rightBusy"
                          placeholder="选择周期节点"
                          @change="markCalcDirty"
                        >
                          <a-select-option v-for="r in allRows" :key="r.id" :value="r.id" :label="r.nodeName || r.id">
                            {{ r.nodeName || r.id }}
                            <small v-if="describeNode(r.nodeId)" class="node-reference">{{ describeNode(r.nodeId) }}</small>
                          </a-select-option>
                        </a-select>
                      </template>
                      <template v-else-if="column.dataIndex === 'mode'">
                        <a-select
                          size="small"
                          style="width: 110px"
                          v-model:value="record.mode"
                          :disabled="!canCalcSave || rightBusy"
                          @change="markCalcDirty"
                        >
                          <a-select-option v-for="opt in APS_WORKFLOW_CALC_TERM_MODE_OPTIONS" :key="opt.value" :value="opt.value">
                            {{ opt.desc }}
                          </a-select-option>
                        </a-select>
                      </template>
                    </template>
                  </RecordTable>
                </div>
              </div>
            </a-tab-pane>

            <!-- 页签 4：子流程节点设置（仅节点类型 7 父行） -->
            <a-tab-pane v-if="canView('children')" key="children" tab="子流程节点">
              <a-empty v-if="!subProcessRows.length" description="当前流程暂无“子流程（类型 7）”父节点" />
              <template v-else>
                <RecordTable
                  :table-id="TABLE_ID_CONST.EMBEDDED.APS_WORKFLOW_CHILDREN"
                  @column-visibility="childAnchors.changed"
                  :columns="childDisplayColumns"
                  :data-source="childDrafts"
                  :pagination="false"
                  size="small"
                  bordered
                  row-key="_key"
                  v-bind="childList.table"
                  :scroll="{ x: 'max-content' }"
                >
                  <template #action>
                    <a-select
                      option-label-prop="label"
                      :value="selectedSubParentId"
                      style="width: 220px"
                      placeholder="选择子流程父节点"
                      @change="(val: unknown) => handleSubParentChange(val as Id)"
                    >
                      <a-select-option v-for="r in subProcessRows" :key="r.id" :value="r.id" :label="r.nodeName || r.id">
                        {{ r.nodeName || r.id }}
                        <small v-if="describeNode(r.nodeId)" class="node-reference">{{ describeNode(r.nodeId) }}</small>
                      </a-select-option>
                    </a-select>
                    <CommonSelect
                      v-if="canChildAdd && selectedSubParentId"
                      v-model:value="pendingChildNodeIds"
                      type="apsNode"
                      :multiple="true"
                      :params="{ applicableOrderType: activeWorkflow.orderType, excludeSubProcess: true }"
                      width="240px"
                      placeholder="多选普通节点加入子流程"
                    />
                    <a-button
                      v-if="canChildAdd && selectedSubParentId"
                      :disabled="rightBusy || !pendingChildNodeIds.length"
                      @click="handleAppendChildren"
                    >
                      <template #icon><PlusOutlined /></template>
                      添加子节点
                    </a-button>
                    <a-button
                      v-if="canChildDelete && selectedSubParentId"
                      danger
                      :disabled="rightBusy || !childList.targets.length"
                      @click="handleRemoveSelectedChildren"
                    >
                      移除选中
                    </a-button>
                    <a-button
                      v-if="canChildSave && selectedSubParentId"
                      type="primary"
                      :loading="rightSaving"
                      :disabled="rightBusy || !childHasChanges"
                      @click="handleSaveChildren"
                    >
                      保存子流程
                    </a-button>
                    <RowSettings group="children" :disabled="rightBusy" />
                  </template>
                  <template #bodyCell="{ column, record }">
                    <template v-if="column.dynamic">
                      <RowCell :rows="[record]" :item="column.dynamic" group="children" :editable="canChildSave && !rightBusy" />
                    </template>
                    <template v-else-if="column.dataIndex === 'scheduleType'">
                      <a-select
                        size="small"
                        style="width: 115px"
                        v-model:value="record.scheduleType"
                        :disabled="!canChildSave || rightBusy"
                        @change="childDraftDirty = true"
                      >
                        <a-select-option v-for="opt in APS_WORKFLOW_CHILD_SCHEDULE_TYPE_OPTIONS" :key="opt.value" :value="opt.value">
                          {{ opt.desc }}
                        </a-select-option>
                      </a-select>
                    </template>
                    <template v-else-if="column.dataIndex === 'sortOrder'">
                      <a-input-number
                        size="small"
                        :min="0"
                        :precision="0"
                        v-model:value="record.sortOrder"
                        :disabled="!canChildSave || rightBusy"
                        style="width: 90px"
                        @change="childDraftDirty = true"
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

    <!-- 主档新建/详情编辑抽屉 -->
    <ApsWorkflowForm ref="formRef" :navigation="list.navigation" @reload-list="handleFormReload" />

    <!-- 流程节点行新增/编辑弹窗 -->
    <a-modal
      v-model:open="rowModal.open"
      :title="rowModal.isEdit ? '编辑流程节点' : '新增流程节点'"
      :width="680"
      :mask-closable="false"
      :keyboard="!rightSaving"
      :closable="!rightSaving"
      @cancel="rowModal.open = false"
    >
      <a-alert v-if="rowSavedIssue" type="warning" show-icon :message="rowSavedIssue" />
      <a-form v-else layout="vertical" :model="rowModal.form">
        <a-row :gutter="16">
          <a-col v-if="canViewRow('nodeId')" :span="12">
            <a-form-item label="生产节点" required>
              <CommonSelect
                v-model:value="rowModal.form.nodeId"
                type="apsNode"
                :params="{ applicableOrderType: activeWorkflow?.orderType }"
                :disabled="rowModal.isEdit || !canEditRow('nodeId') || rightSaving"
                placeholder="请选择生产节点"
              />
            </a-form-item>
          </a-col>
          <a-col v-if="canViewRow('scheduleType')" :span="12">
            <a-form-item label="排产类型" required>
              <EnumSelect
                :value="rowModal.form.scheduleType"
                :options="APS_WORKFLOW_SCHEDULE_TYPE_OPTIONS"
                :allow-clear="false"
                :disabled="!canEditRow('scheduleType') || rightSaving"
                @update:value="handleModalScheduleTypeChange"
              />
            </a-form-item>
          </a-col>
          <a-col v-if="canViewRow('previousRowId') && rowModal.form.scheduleType !== 1" :span="12">
            <a-form-item label="前置节点">
              <a-select
                option-label-prop="label"
                v-model:value="rowModal.form.previousRowId"
                allow-clear
                :disabled="!canEditRow('previousRowId') || rightSaving"
                placeholder="留空或与后续二选一"
                @change="handleModalPreviousChange"
              >
                <a-select-option v-for="r in peerRowsForModal" :key="r.id" :value="r.id" :label="r.nodeName || r.id">
                  {{ r.nodeName || r.id }}
                  <small v-if="describeNode(r.nodeId)" class="node-reference">{{ describeNode(r.nodeId) }}</small>
                </a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col v-if="canViewRow('nextRowId') && rowModal.form.scheduleType !== 1" :span="12">
            <a-form-item label="后续节点">
              <a-select
                option-label-prop="label"
                v-model:value="rowModal.form.nextRowId"
                allow-clear
                :disabled="!canEditRow('nextRowId') || rightSaving"
                placeholder="均空默认后续为主排产节点"
                @change="handleModalNextChange"
              >
                <a-select-option v-for="r in peerRowsForModal" :key="r.id" :value="r.id" :label="r.nodeName || r.id">
                  {{ r.nodeName || r.id }}
                  <small v-if="describeNode(r.nodeId)" class="node-reference">{{ describeNode(r.nodeId) }}</small>
                </a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col v-if="canViewRow('controlRowId')" :span="12">
            <a-form-item label="前置控制节点">
              <a-select
                option-label-prop="label"
                v-model:value="rowModal.form.controlRowId"
                allow-clear
                :disabled="!canEditRow('controlRowId') || rightSaving"
                placeholder="不参与天数计算，仅控制先后"
              >
                <a-select-option v-for="r in peerRowsForModal" :key="r.id" :value="r.id" :label="r.nodeName || r.id">
                  {{ r.nodeName || r.id }}
                  <small v-if="describeNode(r.nodeId)" class="node-reference">{{ describeNode(r.nodeId) }}</small>
                </a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col v-if="canViewRow('sortOrder')" :span="6">
            <a-form-item label="序号">
              <a-input-number
                v-model:value="rowModal.form.sortOrder"
                :min="0"
                :precision="0"
                :disabled="!canEditRow('sortOrder') || rightSaving"
                placeholder="留空排末尾"
                style="width: 100%"
              />
            </a-form-item>
          </a-col>
          <a-col v-if="canViewRow('endFlag')" :span="6">
            <a-form-item label="最末节点">
              <a-switch
                :checked="rowModal.form.endFlag === 1"
                :disabled="!canEditRow('endFlag') || rightSaving"
                @change="(checked: unknown) => (rowModal.form.endFlag = checked ? 1 : 0)"
              />
            </a-form-item>
          </a-col>
          <a-col v-if="canViewRow('processGroupIds')" :span="12">
            <a-form-item label="工序组">
              <CommonSelect
                v-model:value="rowModal.form.processGroupIds"
                type="processGroup"
                :multiple="true"
                :disabled="!canEditRow('processGroupIds') || rightSaving"
                placeholder="可多选工序组"
              />
            </a-form-item>
          </a-col>
          <a-col v-if="canViewRow('departmentIds')" :span="12">
            <a-form-item label="生产单位（指定部门）">
              <DepartmentTreeSelect
                v-model:value="rowModal.form.departmentIds"
                :multiple="true"
                source="options"
                :disabled="!canEditRow('departmentIds') || rightSaving"
                placeholder="可多选生产单位部门"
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

    <!-- 生成默认推算缺失必填动态字段补填弹窗（保留草稿并携带 designRevision 重交） -->
    <a-modal
      v-model:open="defaultMissingModal.open"
      title="补填默认推算必填动态字段"
      :width="760"
      :mask-closable="false"
      :keyboard="!rightSaving"
      @cancel="defaultMissingModal.open = false"
    >
      <a-alert
        type="warning"
        show-icon
        message="以下新生成的默认推算目标或参与项存在必填动态字段，请补填后重新确认生成；已存在的匹配推算将保留原值。"
        style="margin-bottom: 12px"
      />

      <div v-if="defaultMissingModal.calcEntries.length" class="missing-section">
        <div class="sub-panel-title">新推算目标（{{ defaultMissingModal.calcEntries.length }}）</div>
        <div v-for="entry in defaultMissingModal.calcEntries" :key="entry.key" class="missing-card">
          <div class="missing-card-title">
            {{ entry.label }}
            <ReferenceValues v-if="entry.startType === 1" inline source="apsNode" label="起点节点" :id="nodeForRow(entry.startRowId)" :enabled="referenceNodes && defaultMissingModal.open && canView('calculations') && userStore.canViewField(CALC_RESOURCE, 'startRowId')" />
            <ReferenceValues inline source="apsNode" label="推算节点" :id="nodeForRow(entry.targetRowId)" :enabled="referenceNodes && defaultMissingModal.open && canView('calculations') && userStore.canViewField(CALC_RESOURCE, 'targetRowId')" />
          </div>
          <a-row :gutter="12">
            <a-col v-for="item in entry.fields" :key="item.field.code" :span="12">
              <a-form-item :label="item.field.name + ' *'">
                <FieldInput
                  :item="item"
                  :value="entry.rowExtensions[item.field.code]"
                  :disabled="rightSaving"
                  @update:value="entry.rowExtensions[item.field.code] = $event ?? []"
                />
              </a-form-item>
            </a-col>
          </a-row>
        </div>
      </div>

      <div v-if="defaultMissingModal.termEntries.length" class="missing-section">
        <div class="sub-panel-title">新参与周期节点（{{ defaultMissingModal.termEntries.length }}）</div>
        <div v-for="entry in defaultMissingModal.termEntries" :key="entry.key" class="missing-card">
          <div class="missing-card-title">
            {{ entry.label }}
            <ReferenceValues v-if="entry.startType === 1" inline source="apsNode" label="起点节点" :id="nodeForRow(entry.startRowId)" :enabled="referenceNodes && defaultMissingModal.open && canView('calculations') && userStore.canViewField(CALC_RESOURCE, 'startRowId')" />
            <ReferenceValues inline source="apsNode" label="推算节点" :id="nodeForRow(entry.targetRowId)" :enabled="referenceNodes && defaultMissingModal.open && canView('calculations') && userStore.canViewField(CALC_RESOURCE, 'targetRowId')" />
            <ReferenceValues inline source="apsNode" label="周期节点" :id="nodeForRow(entry.workflowRowId)" :enabled="referenceNodes && defaultMissingModal.open && canView('terms') && userStore.canViewField(TERM_RESOURCE, 'workflowRowId')" />
          </div>
          <a-row :gutter="12">
            <a-col v-for="item in entry.fields" :key="item.field.code" :span="12">
              <a-form-item :label="item.field.name + ' *'">
                <FieldInput
                  :item="item"
                  :value="entry.rowExtensions[item.field.code]"
                  :disabled="rightSaving"
                  @update:value="entry.rowExtensions[item.field.code] = $event ?? []"
                />
              </a-form-item>
            </a-col>
          </a-row>
        </div>
      </div>

      <template #footer>
        <div class="modal-left-footer">
          <a-space>
            <a-button :disabled="rightSaving" @click="defaultMissingModal.open = false">取消</a-button>
            <a-button type="primary" :loading="rightSaving" @click="handleConfirmRestoreWithSupplements">
              确认生成默认推算
            </a-button>
          </a-space>
        </div>
      </template>
    </a-modal>
  </div>
  <a-result v-else status="403" title="没有查询权限" />
</template>

<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
  import { Modal, message } from 'ant-design-vue';
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import {
    ArrowDownOutlined,
    ArrowUpOutlined,
    DeleteOutlined,
    EditOutlined,
    ExportOutlined,
    EyeOutlined,
    PlusOutlined,
    ReloadOutlined,
    SearchOutlined,
  } from '@ant-design/icons-vue';
  import { apsWorkflowApi } from '/@/api/business/aps/workflow/workflow-api';
  import type {
    ApsWorkflowCalculationVO,
    ApsWorkflowCalcSaveDTO,
    ApsWorkflowChildVO,
    ApsWorkflowDefaultMissingPayload,
    ApsWorkflowOrderDirection,
    ApsWorkflowQueryDTO,
    ApsWorkflowRowSaveDTO,
    ApsWorkflowRowVO,
    ApsWorkflowTermVO,
    ApsWorkflowVO,
  } from '/@/api/business/aps/workflow/workflow-model';
  import FieldInput from '/@/components/business/design/field-input.vue';
  import { provideDesign, type Visible } from '/@/components/business/design/page-design';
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
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import {
    APS_WORKFLOW_BILL_TAG_OPTIONS,
    APS_WORKFLOW_CALC_START_TYPE_OPTIONS,
    APS_WORKFLOW_CALC_TERM_MODE_OPTIONS,
    APS_WORKFLOW_CHILD_SCHEDULE_TYPE_OPTIONS,
    APS_WORKFLOW_FORWARD_DATE_TYPE_OPTIONS,
    APS_WORKFLOW_ORDER_TYPE_OPTIONS,
    APS_WORKFLOW_REVERSE_DATE_TYPE_OPTIONS,
    APS_WORKFLOW_SCHEDULE_TYPE_OPTIONS,
    APS_WORKFLOW_TABLE_ID,
    describeWorkflowOption,
  } from '/@/constants/business/aps/workflow/workflow-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import WorkflowGraph from '../components/workflow-graph.vue';
  import ApsWorkflowForm from './form.vue';

  defineOptions({ name: 'ApsWorkflowList' });

  const CompanyTools = defineAsyncComponent(() => import('/@/components/business/design/company-tools.vue'));

  const RESOURCE = 'apsWorkflow';
  const ROW_RESOURCE = 'apsWorkflowRow';
  const CHILD_RESOURCE = 'apsWorkflowChild';
  const CALC_RESOURCE = 'apsWorkflowCalc';
  const TERM_RESOURCE = 'apsWorkflowTerm';
  const tableId = APS_WORKFLOW_TABLE_ID;
  const userStore = useUserStore();

  const design = provideDesign(RESOURCE, true);
  const rowColumnsApi = useRowColumns(design);

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEditGroup = (group: string) => userStore.canEditField(RESOURCE, group);
  const canViewRow = (field: string) => userStore.canViewField(ROW_RESOURCE, field);
  const canEditRow = (field: string) => userStore.canEditField(ROW_RESOURCE, field);

  const canQuery = computed(() => userStore.hasPermission('aps:workflow:query'));
  const canCreate = computed(() => userStore.hasPermission('aps:workflow:add'));
  const deleteAllowed = () => userStore.hasPermission('aps:workflow:delete');
  const canDelete = computed(deleteAllowed);
  const canExport = computed(() => userStore.hasPermission('aps:workflow:export') && canView('rows'));
  const canRowAdd = computed(() => userStore.hasPermission('aps:workflow:rowAdd') && canEditGroup('rows'));
  const canRowUpdate = computed(() => userStore.hasPermission('aps:workflow:rowUpdate') && canEditGroup('rows'));
  const rowDeleteAllowed = () => userStore.hasPermission('aps:workflow:query') && userStore.hasPermission('aps:workflow:rowDelete')
    && canView('rows') && canEditGroup('rows');
  const canRowDelete = computed(rowDeleteAllowed);
  const canRowSort = computed(() => userStore.hasPermission('aps:workflow:rowSort') && canEditGroup('rows') && canEditRow('sortOrder'));
  const canChildAdd = computed(() => userStore.hasPermission('aps:workflow:childAdd') && canEditGroup('children'));
  const canChildUpdate = computed(() => userStore.hasPermission('aps:workflow:childUpdate') && canEditGroup('children'));
  const canChildDelete = computed(() => userStore.hasPermission('aps:workflow:childDelete') && canEditGroup('children'));
  const canChildSave = computed(() => canChildAdd.value || canChildUpdate.value || canChildDelete.value);
  const canCalcAdd = computed(() => userStore.hasPermission('aps:workflow:calcAdd') && canEditGroup('calculations'));
  const canCalcUpdate = computed(() => userStore.hasPermission('aps:workflow:calcUpdate') && canEditGroup('calculations'));
  const canCalcDelete = computed(() => userStore.hasPermission('aps:workflow:calcDelete') && canEditGroup('calculations'));
  const canCalcSave = computed(() => canCalcAdd.value || canCalcUpdate.value || canCalcDelete.value);
  const canCalcDefault = computed(
    () => userStore.hasPermission('aps:workflow:calcDefault') && canEditGroup('calculations') && canEditGroup('terms')
  );

  // ==================== 左侧主档列表状态 ====================
  const query = reactive<ApsWorkflowQueryDTO>({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    name: undefined,
    orderType: undefined,
    headerFilters: undefined,
    headerSort: undefined,
  });
  const extensionFilter = ref<string>();
  const leftLoading = ref(false);
  const leftFailed = ref(false);
  const leftOperating = ref(false);
  const workflows = ref<ApsWorkflowVO[]>([]);
  const total = ref(0);
  const formRef = ref<InstanceType<typeof ApsWorkflowForm>>();
  const companyTools = shallowRef<InstanceType<typeof CompanyTools>>();
  let pageSeq = 0;

  interface LeftColDef {
    title: string;
    dataIndex: string;
    fieldCode: string;
    width?: number;
    ellipsis?: boolean;
  }

  const ALL_LEFT_COLUMNS: LeftColDef[] = [
    { title: '流程名称', dataIndex: 'name', fieldCode: 'name', width: 150, ellipsis: true },
    { title: '订单类型', dataIndex: 'orderType', fieldCode: 'orderType', width: 120 },
    { title: '倒排依据', dataIndex: 'reverseDateType', fieldCode: 'reverseDateType', width: 100 },
    { title: '正排依据', dataIndex: 'forwardDateType', fieldCode: 'forwardDateType', width: 100 },
    { title: '订单类别', dataIndex: 'orderClassName', fieldCode: 'orderClass', width: 100, ellipsis: true },
    { title: '单据标签', dataIndex: 'billTag', fieldCode: 'billTag', width: 85 },
  ];

  function buildLeftColumns() {
    return ALL_LEFT_COLUMNS.filter((c) => canView(c.fieldCode)).map((c) => ({
      title: c.title,
      dataIndex: c.dataIndex,
      key: c.dataIndex,
      width: c.width,
      ellipsis: c.ellipsis,
    }));
  }

  const leftColumns = ref(buildLeftColumns());
  const leftColumnSignature = computed(() =>
    ALL_LEFT_COLUMNS.filter((c) => canView(c.fieldCode))
      .map((c) => c.dataIndex)
      .join(',')
  );
  watch(leftColumnSignature, () => {
    leftColumns.value = buildLeftColumns();
  });
  function handleLeftColumnsChange(next: Array<{ dataIndex?: string }>) {
    const allowed = new Set(buildLeftColumns().map((c) => c.dataIndex));
    leftColumns.value = next.filter((c) => c.dataIndex && allowed.has(c.dataIndex)) as typeof leftColumns.value;
  }

  const activeWorkflow = ref<ApsWorkflowVO>();
  const activeTab = ref<'rows' | 'graph' | 'calculations' | 'children'>('rows');
  const rightLoading = ref(false);
  const rightFailed = ref(false);
  const rightSaving = ref(false);
  const exporting = ref(false);
  const rightBusy = computed(() => rightLoading.value || rightSaving.value || rightFailed.value);
  const leftBusy = computed(() => leftLoading.value || leftOperating.value);
  const leftLocked = computed(() => leftBusy.value || rightSaving.value);

  // ==================== 右侧明细、推算与子流程状态 ====================
  const allRows = ref<ApsWorkflowRowVO[]>([]);
  const baselineRows = ref<ApsWorkflowRowVO[]>([]);
  const nodeTable = ref<{ hasQuery: boolean; reset(): void }>();
  const selectedGraphId = ref<Id>();
  const rowFilter = reactive<{ nodeId?: Id; nodeName?: string }>({ nodeId: undefined, nodeName: undefined });

  interface CalcDraftTerm {
    _key: string;
    id?: Id;
    workflowRowId?: Id;
    mode: number;
    rowExtensions?: Record<string, string[]>;
  }
  interface CalcDraftItem {
    _key: string;
    id?: Id;
    startType: number;
    startRowId?: Id | null;
    targetRowId?: Id;
    rowExtensions?: Record<string, string[]>;
    terms: CalcDraftTerm[];
    removedTermIds: Id[];
  }
  interface ChildDraftItem {
    _key: string;
    id?: Id;
    nodeId?: Id;
    nodeName?: string | null;
    scheduleType: number;
    sortOrder?: number;
    rowExtensions?: Record<string, string[]>;
  }

  const calcFilter = reactive<{ startType?: number; startRowId?: Id }>({ startType: undefined, startRowId: undefined });
  const calcDrafts = ref<CalcDraftItem[]>([]);
  const baselineCalcs = ref<ApsWorkflowCalculationVO[]>([]);
  const removedCalcIds = ref<Id[]>([]);
  const calcDraftDirty = ref(false);

  const selectedSubParentId = ref<Id>();
  const pendingChildNodeIds = ref<Id[]>([]);
  const childDrafts = ref<ChildDraftItem[]>([]);
  const baselineChildren = ref<ApsWorkflowChildVO[]>([]);
  const removedChildIds = ref<Id[]>([]);
  const childDraftDirty = ref(false);
  let draftCounter = 0;
  let rightSeq = 0;

  const calcList = useRecordList<CalcDraftItem>(() => calcDrafts.value, {
    key: (row) => row._key,
    disabled: () => rightBusy.value,
  });
  const selectedCalcDraft = computed(() => calcList.current);
  const termList = useRecordList<CalcDraftTerm>(() => selectedCalcDraft.value?.terms ?? [], {
    key: (row) => row._key,
    disabled: () => rightBusy.value,
  });
  const childList = useRecordList<ChildDraftItem>(() => childDrafts.value, {
    key: (row) => row._key,
    disabled: () => rightBusy.value,
  });

  // 为 RowSettings 与 RowCell 注入当前活动流程的四组明细上下文（支持导出/导入草稿工作簿）
  const sheetCurrent = computed(() => ({
    id: activeWorkflow.value?.id,
    rows: allRows.value,
    calculations: calcDrafts.value,
    terms: calcDrafts.value.flatMap((c) => c.terms),
    children: childDrafts.value,
  }));
  const sheetOriginal = computed(() => ({
    id: activeWorkflow.value?.id,
    rows: baselineRows.value,
    calculations: baselineCalcs.value,
    terms: baselineCalcs.value.flatMap((c) => c.terms ?? []),
    children: baselineChildren.value,
  }));
  provideRowSheet(
    () => sheetCurrent.value,
    (group: string) => {
      if (group === 'rows') return canRowUpdate.value || canRowAdd.value;
      if (group === 'children') return canChildSave.value;
      if (group === 'calculations' || group === 'terms') return canCalcSave.value;
      return false;
    },
    () => sheetOriginal.value
  );

  function normalizeRowExt(ext?: Record<string, string[]>): Record<string, string[]> {
    const normalized: Record<string, string[]> = {};
    if (!ext) return normalized;
    for (const key of Object.keys(ext).sort()) {
      const vals = ext[key];
      if (Array.isArray(vals) && vals.length > 0) {
        normalized[key] = vals;
      }
    }
    return normalized;
  }

  function hasRowExtDiff(cur?: Record<string, string[]>, before?: Record<string, string[]>): boolean {
    return JSON.stringify(normalizeRowExt(cur)) !== JSON.stringify(normalizeRowExt(before));
  }

  const rowExtDirty = computed(() => {
    const beforeMap = new Map(baselineRows.value.map((r) => [r.id, r.rowExtensions]));
    return allRows.value.some((r) => hasRowExtDiff(r.rowExtensions, beforeMap.get(r.id)));
  });

  const calcExtDirty = computed(() => {
    const beforeCalcMap = new Map(baselineCalcs.value.map((c) => [c.id, c]));
    for (const calc of calcDrafts.value) {
      const beforeCalc = calc.id ? beforeCalcMap.get(calc.id) : undefined;
      if (hasRowExtDiff(calc.rowExtensions, beforeCalc?.rowExtensions)) {
        return true;
      }
      const beforeTermMap = new Map((beforeCalc?.terms ?? []).map((t) => [t.id, t]));
      for (const term of calc.terms) {
        const beforeTerm = term.id ? beforeTermMap.get(term.id) : undefined;
        if (hasRowExtDiff(term.rowExtensions, beforeTerm?.rowExtensions)) {
          return true;
        }
      }
    }
    return false;
  });

  const childExtDirty = computed(() => {
    const beforeChildMap = new Map(baselineChildren.value.map((c) => [c.id, c.rowExtensions]));
    return childDrafts.value.some((c) =>
      hasRowExtDiff(c.rowExtensions, c.id ? beforeChildMap.get(c.id) : undefined)
    );
  });

  const calcHasChanges = computed(() => calcDraftDirty.value || calcExtDirty.value);
  const childHasChanges = computed(() => childDraftDirty.value || childExtDirty.value);
  const hasRightDirty = computed(() => rowExtDirty.value || calcHasChanges.value || childHasChanges.value);

  async function confirmRightDraft(destination = '切换'): Promise<boolean> {
    if (!hasRightDirty.value) return true;
    if (rightBusy.value) return false;
    const session = captureSession();
    const seq = rightSeq;
    const labels: string[] = [];
    let save: (() => Promise<void>) | undefined;
    if (rowExtDirty.value) {
      labels.push('流程节点动态列');
      if (canRowUpdate.value) save = handleSaveRowExtensions;
    }
    if (calcHasChanges.value) {
      labels.push('推算设置');
      if (canCalcSave.value) save = handleSaveCalculations;
    }
    if (childHasChanges.value) {
      labels.push('子流程');
      if (canChildSave.value) save = handleSaveChildren;
    }
    // 任一分区保存后会重载整页明细，不能用它代替多个分区的保存。
    if (labels.length !== 1 || rightFailed.value) save = undefined;
    const choice = await confirmChanges(labels, !!save, '保存', destination);
    if (seq !== rightSeq || !isCurrentSession(session) || rightBusy.value) return false;
    if (choice === 'discard') return true;
    if (choice !== 'save' || !save) return false;
    const id = activeWorkflow.value?.id;
    await save();
    return isCurrentSession(session) && activeWorkflow.value?.id === id && !rightFailed.value && !hasRightDirty.value;
  }

  async function guardLeftLeave(destination = '刷新'): Promise<boolean> {
    const formOk = (await formRef.value?.requestClose()) ?? true;
    if (!formOk) return false;
    return confirmRightDraft(destination);
  }

  const list = useRecordList<ApsWorkflowVO>(() => workflows.value, {
    key: (row) => row.id,
    disabled: () => leftLocked.value || leftFailed.value || !canQuery.value,
    beforeLeave: () => guardLeftLeave('切换'),
    open: (row) => canQuery.value ? formRef.value?.showModal(row.id) : undefined,
  });

  const deleteTargets = computed(() => leftFailed.value ? [] : list.targets);
  const actions = useRecordAction({
    targets: () => deleteTargets.value,
    blocked: () => leftLocked.value || leftFailed.value || !userStore.hasPermission('aps:workflow:query'),
    leave: guardLeftLeave,
  });

  watch(
    () => list.current?.id,
    (nextId) => {
      if (!nextId) {
        activeWorkflow.value = undefined;
        allRows.value = [];
        baselineRows.value = [];
        calcDrafts.value = [];
        childDrafts.value = [];
        return;
      }
      if (activeWorkflow.value?.id !== nextId) {
        void loadWorkflowWorkspace(nextId);
      }
    }
  );

  const rightTitle = computed(() => {
    if (!activeWorkflow.value) return '流程节点与推算设置';
    const name = canView('name') && activeWorkflow.value.name ? activeWorkflow.value.name : '当前流程';
    return `${name} · 节点编排与推算`;
  });

  // 节点列表筛选仅改变视图，绝不覆盖完整 allRows（保障图与保存完整性）
  const hasActiveRowFilter = computed(() => Boolean(rowFilter.nodeId || rowFilter.nodeName?.trim()));
  const displayedRows = computed(() => {
    const targetNodeId = rowFilter.nodeId;
    const keyword = rowFilter.nodeName?.trim();
    if (!targetNodeId && !keyword) {
      return allRows.value;
    }
    return allRows.value.filter((row) => {
      if (targetNodeId && row.nodeId !== targetNodeId) return false;
      if (keyword && !(row.nodeName ?? '').includes(keyword)) return false;
      return true;
    });
  });

  // 业务条件先缩小范围，通用表格再叠加表头查排。流程图仍按整份草稿独立操作。
  const nodeList = useRecordList<ApsWorkflowRowVO>(() => displayedRows.value, {
    key: (row) => row.id,
    disabled: () => rightBusy.value || activeTab.value !== 'rows',
    open: (row) => {
      if (canRowUpdate.value && !rightBusy.value) openRowModal(row);
    },
  });
  const selectedRow = computed(() => nodeList.single);
  function clearNodeSelection() {
    nodeList.clear();
    nodeList.locate(undefined);
  }
  function resetNodeTable() {
    clearNodeSelection();
    nodeTable.value?.reset();
  }
  watch(rowFilter, clearNodeSelection, { flush: 'sync' });

  const rowOrderBlockedTip = computed(() =>
    hasActiveRowFilter.value || nodeTable.value?.hasQuery ? '清除节点筛选和排序后可调整顺序' : ''
  );

  function canMoveSelectedRow(dir: ApsWorkflowOrderDirection): boolean {
    if (rowOrderBlockedTip.value || !selectedRow.value) return false;
    const idx = allRows.value.findIndex((r) => r.id === selectedRow.value?.id);
    if (idx < 0) return false;
    return dir === 'UP' ? idx > 0 : idx < allRows.value.length - 1;
  }

  const rowTableColumns = computed(() => {
    const base: Array<Record<string, unknown>> = [];
    if (canViewRow('sortOrder')) base.push({ title: '序号', dataIndex: 'sortOrder', key: 'sortOrder', width: 70 });
    if (canViewRow('nodeId')) {
      base.push({ title: '生产节点', dataIndex: 'nodeName', key: 'nodeName', width: 150, ellipsis: true });
      base.push({ title: '节点类型', dataIndex: 'nodeType', key: 'nodeType', width: 95 });
    }
    if (canViewRow('scheduleType')) base.push({ title: '排产类型', dataIndex: 'scheduleType', key: 'scheduleType', width: 124 });
    if (canViewRow('previousRowId')) base.push({ title: '前置节点', dataIndex: 'previousNodeName', key: 'previousNodeName', width: 130 });
    if (canViewRow('nextRowId')) base.push({ title: '后续节点', dataIndex: 'nextNodeName', key: 'nextNodeName', width: 130 });
    if (canViewRow('controlRowId')) base.push({ title: '前置控制节点', dataIndex: 'controlNodeName', key: 'controlNodeName', width: 135 });
    if (canViewRow('processGroupIds')) base.push({ title: '工序组', dataIndex: 'processGroupNames', key: 'processGroupNames', width: 145, ellipsis: true });
    if (canViewRow('departmentIds')) base.push({ title: '生产单位', dataIndex: 'departmentNames', key: 'departmentNames', width: 145, ellipsis: true });
    if (canViewRow('endFlag')) base.push({ title: '最末节点', dataIndex: 'endFlag', key: 'endFlag', width: 85 });
    return [...base, ...rowColumnsApi.columns('rows')];
  });

  const calcTableColumns = computed(() => {
    const base: Array<Record<string, unknown>> = [];
    if (userStore.canViewField(CALC_RESOURCE, 'startType')) base.push({ title: '起点类别', dataIndex: 'startType', key: 'startType', configurable: false, width: 135 });
    if (userStore.canViewField(CALC_RESOURCE, 'startRowId')) base.push({ title: '起点节点', dataIndex: 'startRowId', key: 'startRowId', width: 165 });
    if (userStore.canViewField(CALC_RESOURCE, 'targetRowId')) base.push({ title: '推算节点', dataIndex: 'targetRowId', key: 'targetRowId', configurable: false, width: 165 });
    return [...base, ...rowColumnsApi.columns('calculations')];
  });

  const termTableColumns = computed(() => {
    const base: Array<Record<string, unknown>> = [];
    if (userStore.canViewField(TERM_RESOURCE, 'workflowRowId')) base.push({ title: '周期节点', dataIndex: 'workflowRowId', key: 'workflowRowId', configurable: false, width: 175 });
    if (userStore.canViewField(TERM_RESOURCE, 'mode')) base.push({ title: '推算方式', dataIndex: 'mode', key: 'mode', configurable: false, width: 125 });
    return [...base, ...rowColumnsApi.columns('terms')];
  });

  const childTableColumns = computed(() => {
    const base: Array<Record<string, unknown>> = [];
    if (userStore.canViewField(CHILD_RESOURCE, 'nodeId')) base.push({ title: '子节点', dataIndex: 'nodeName', key: 'nodeName', width: 160 });
    if (userStore.canViewField(CHILD_RESOURCE, 'scheduleType')) base.push({ title: '排产类型', dataIndex: 'scheduleType', key: 'scheduleType', width: 130 });
    if (userStore.canViewField(CHILD_RESOURCE, 'sortOrder')) base.push({ title: '序号', dataIndex: 'sortOrder', key: 'sortOrder', width: 100 });
    return [...base, ...rowColumnsApi.columns('children')];
  });

  const subProcessRows = computed(() => allRows.value.filter((r) => r.nodeType === 7));

  // ==================== 左侧主档数据加载与增删 ====================
  async function loadPage(focusId?: Id, afterSave = false): Promise<void> {
    if (!canQuery.value) return;
    const seq = ++pageSeq;
    const session = captureSession();
    leftLoading.value = true;
    leftFailed.value = false;
    try {
      const res = await apsWorkflowApi.queryPage({
        ...query,
        extensionFilter: extensionFilter.value || undefined,
      });
      if (seq !== pageSeq || !isCurrentSession(session)) return;
      workflows.value = res.data?.list ?? [];
      total.value = Number(res.data?.total ?? 0);
      if (afterSave) {
        const savedId = focusId ?? activeWorkflow.value?.id;
        const hit = workflows.value.find((row) => row.id === savedId);
        if (!hit) {
          ++rightSeq;
          rightLoading.value = false;
          activeWorkflow.value = undefined;
          allRows.value = [];
          return;
        }
        if (hit.id === activeWorkflow.value?.id) await refreshWorkflowWorkspace(hit.id);
        else {
          activeWorkflow.value = hit;
          await loadWorkflowWorkspace(hit.id);
        }
        return;
      }
      if (focusId) {
        const hit = workflows.value.find((w) => w.id === focusId);
        if (hit) {
          activeWorkflow.value = hit;
          list.locate(hit.id);
          await loadWorkflowWorkspace(hit.id);
          return;
        }
      }
      if (!activeWorkflow.value && workflows.value.length) {
        activeWorkflow.value = workflows.value[0];
        list.locate(workflows.value[0].id);
        await loadWorkflowWorkspace(workflows.value[0].id);
      } else if (activeWorkflow.value && workflows.value.some((w) => w.id === activeWorkflow.value?.id)) {
        await loadWorkflowWorkspace(activeWorkflow.value.id);
      } else if (workflows.value.length) {
        activeWorkflow.value = workflows.value[0];
        list.locate(workflows.value[0].id);
        await loadWorkflowWorkspace(workflows.value[0].id);
      } else {
        activeWorkflow.value = undefined;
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

  async function handleSearch(): Promise<void> {
    if (!(await guardLeftLeave())) return;
    query.pageNum = 1;
    void loadPage();
  }

  async function handleReset(): Promise<void> {
    if (!(await guardLeftLeave('重置'))) return;
    query.pageNum = 1;
    query.name = undefined;
    query.orderType = undefined;
    query.headerFilters = undefined;
    query.headerSort = undefined;
    extensionFilter.value = undefined;
    void loadPage();
  }

  async function handleQuickFilterApply(value: string | undefined): Promise<void> {
    if (!(await guardLeftLeave())) return;
    extensionFilter.value = value;
    query.pageNum = 1;
    void loadPage();
  }

  async function handlePageChange(page: number, pageSize: number): Promise<void> {
    if (!(await guardLeftLeave('翻页'))) return;
    query.pageNum = page;
    query.pageSize = pageSize;
    void loadPage();
  }

  async function handleRefreshLeft(): Promise<void> {
    if (!(await guardLeftLeave())) return;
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

  function handleDeleteWorkflow(): void {
    const action = actions.capture(deleteAllowed);
    if (!action) return;
    const { items: targets, session } = action;
    action.confirm({
      title: `确认删除所选的 ${targets.length} 条生产流程？`,
      content: '删除前系统会检查关联的周期和订单记录，存在引用将阻止删除。',
      okType: 'danger',
      onOk: async () => {
        const seq = pageSeq;
        leftOperating.value = true;
        try {
          await apsWorkflowApi.remove({
            items: targets,
          });
          if (seq !== pageSeq || !isCurrentSession(session)) return;
          message.success('生产流程删除成功');
          await loadPage();
        } catch (error) {
          if (seq === pageSeq && isCurrentSession(session) && !isStaleSessionError(error)) {
            reportWriteFailure(error, '删除生产流程失败');
          }
        } finally {
          leftOperating.value = false;
        }
      },
    });
  }

  // ==================== 右侧工作区加载 ====================
  function refreshWorkflowWorkspace(workflowId: Id) {
    return nodeList.refreshAfterSave(() =>
      calcList.refreshAfterSave(() =>
        termList.refreshAfterSave(() =>
          childList.refreshAfterSave(() => loadWorkflowWorkspace(workflowId, true))
        )
      )
    );
  }

  async function loadWorkflowWorkspace(workflowId: Id, afterSave = false): Promise<void> {
    const seq = ++rightSeq;
    const session = captureSession();
    rightLoading.value = true;
    rightFailed.value = false;
    if (!afterSave) {
      clearNodeSelection();
      selectedGraphId.value = undefined;
    }
    try {
      const [rowRes, calcRes] = await Promise.all([
        apsWorkflowApi.queryRows(workflowId),
        canView('calculations') ? apsWorkflowApi.queryCalculations(workflowId, calcFilter) : Promise.resolve(undefined),
      ]);
      if (seq !== rightSeq || !isCurrentSession(session)) return;
      if (!canQuery.value || rowRes.data?.id !== workflowId || rowRes.data.version == null) {
        throw new Error('流程明细已不可用');
      }
      activeWorkflow.value = rowRes.data;
      // 子流程的工序由独立页签维护，不能作为主流程表格的树形子行参与勾选和删除。
      const parentRows = (rowRes.data?.rows ?? []).map((row) => ({ ...row, children: undefined }));
      allRows.value = cloneRows(parentRows);
      baselineRows.value = cloneRows(parentRows);
      if (selectedGraphId.value && !allRows.value.some((row) => row.id === selectedGraphId.value)) {
        selectedGraphId.value = undefined;
      }

      // 同步左侧列表中对应行的版本号
      const idx = workflows.value.findIndex((w) => w.id === workflowId);
      if (idx >= 0 && rowRes.data) {
        workflows.value[idx] = { ...workflows.value[idx], version: rowRes.data.version };
      }

      if (calcRes?.data) {
        applyLoadedCalculations(calcRes.data.calculations ?? [], afterSave);
      } else {
        applyLoadedCalculations([], afterSave);
      }

      // 同步子流程父行默认选中
      const subs = allRows.value.filter((r) => r.nodeType === 7);
      const previousParent = selectedSubParentId.value;
      if (!selectedSubParentId.value || !subs.some((s) => s.id === selectedSubParentId.value)) {
        selectedSubParentId.value = subs[0]?.id;
      }
      syncChildDraftFromParent(afterSave && previousParent === selectedSubParentId.value);
    } catch (error) {
      if (seq === rightSeq && isCurrentSession(session) && !isStaleSessionError(error)) {
        rightFailed.value = true;
        if (afterSave) message.warning('流程已保存，明细刷新失败，请重新查询后再修改。');
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === rightSeq) rightLoading.value = false;
    }
  }

  async function loadCalculations(): Promise<void> {
    if (!activeWorkflow.value || !canView('calculations')) return;
    const session = captureSession();
    rightLoading.value = true;
    try {
      const res = await apsWorkflowApi.queryCalculations(activeWorkflow.value.id, {
        startType: calcFilter.startType,
        startRowId: calcFilter.startType === 1 ? calcFilter.startRowId : undefined,
      });
      if (!isCurrentSession(session)) return;
      activeWorkflow.value = { ...activeWorkflow.value, version: res.data.version };
      applyLoadedCalculations(res.data.calculations ?? []);
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      rightLoading.value = false;
    }
  }

  // 只继承表格本地选中键。主键、版本和业务数据始终来自本次回读。
  function keepDraftKeys<T extends { id?: Id; _key: string }>(
    before: T[], current: T[], identity: (item: T) => string | undefined, paired?: (old: T, saved: T) => void
  ) {
    const savedById = new Map(current.map((row) => [row.id, row]));
    const known = new Set(before.map((row) => row.id));
    const added = current.filter((row) => row.id && !known.has(row.id));
    for (const old of before) {
      const key = old.id ? undefined : identity(old);
      let saved = old.id ? savedById.get(old.id) : undefined;
      if (key && before.filter((row) => !row.id && identity(row) === key).length === 1) {
        const matches = added.filter((row) => identity(row) === key);
        if (matches.length === 1) saved = matches[0];
      }
      if (!saved) continue;
      saved._key = old._key;
      paired?.(old, saved);
    }
  }

  function applyLoadedCalculations(calcs: ApsWorkflowCalculationVO[], afterSave = false): void {
    baselineCalcs.value = JSON.parse(JSON.stringify(calcs));
    const next: CalcDraftItem[] = calcs.map((c) => ({
      _key: `calc_${c.id}`,
      id: c.id,
      startType: c.startType ?? 1,
      startRowId: c.startRowId ?? null,
      targetRowId: c.targetRowId,
      rowExtensions: c.rowExtensions ? JSON.parse(JSON.stringify(c.rowExtensions)) : {},
      terms: (c.terms ?? []).map((t: ApsWorkflowTermVO) => ({
        _key: `term_${t.id}`,
        id: t.id,
        workflowRowId: t.workflowRowId,
        mode: t.mode ?? 1,
        rowExtensions: t.rowExtensions ? JSON.parse(JSON.stringify(t.rowExtensions)) : {},
      })),
      removedTermIds: [],
    }));
    if (afterSave) {
      keepDraftKeys(calcDrafts.value, next,
        (row) => row.targetRowId && JSON.stringify([row.startType, row.startRowId, row.targetRowId]),
        (old, saved) => keepDraftKeys(old.terms, saved.terms, (term) => term.workflowRowId)
      );
    }
    calcDrafts.value = next;
    removedCalcIds.value = [];
    calcDraftDirty.value = false;
    if (!afterSave) calcList.clear();
    if (!calcList.current || !calcDrafts.value.some((c) => c._key === calcList.current?._key)) {
      calcList.locate(calcDrafts.value[0]?._key);
    }
  }

  function syncChildDraftFromParent(afterSave = false): void {
    const parent = activeWorkflow.value?.rows?.find((r) => r.id === selectedSubParentId.value);
    const children = parent?.children ?? [];
    baselineChildren.value = JSON.parse(JSON.stringify(children));
    const next: ChildDraftItem[] = children.map((c) => ({
      _key: `child_${c.id}`,
      id: c.id,
      nodeId: c.nodeId,
      nodeName: c.nodeName,
      scheduleType: c.scheduleType ?? 2,
      sortOrder: c.sortOrder,
      rowExtensions: c.rowExtensions ? JSON.parse(JSON.stringify(c.rowExtensions)) : {},
    }));
    if (afterSave) keepDraftKeys(childDrafts.value, next, (child) => child.nodeId);
    childDrafts.value = next;
    removedChildIds.value = [];
    pendingChildNodeIds.value = [];
    childDraftDirty.value = false;
  }

  // ==================== 流程节点行增删改、行内换排产类型、排序与导出 ====================
  const rowModal = reactive<{
    open: boolean;
    isEdit: boolean;
    targetId?: Id;
    form: {
      id?: Id;
      nodeId?: Id;
      scheduleType: number;
      previousRowId?: Id | null;
      nextRowId?: Id | null;
      controlRowId?: Id | null;
      sortOrder?: number;
      endFlag: number;
      processGroupIds: Id[];
      departmentIds: Id[];
      rowExtensions: Record<string, string[]>;
    };
  }>({
    open: false,
    isEdit: false,
    targetId: undefined,
    form: {
      scheduleType: 1,
      previousRowId: undefined,
      nextRowId: undefined,
      controlRowId: undefined,
      sortOrder: undefined,
      endFlag: 0,
      processGroupIds: [],
      departmentIds: [],
      rowExtensions: {},
    },
  });

  const peerRowsForModal = computed(() => allRows.value.filter((r) => r.id !== rowModal.targetId));

  const rowSavedIssue = ref('');
  watch(() => activeWorkflow.value?.id, () => {
    rowModal.open = false;
  }, { flush: 'sync' });
  const rowWritable = computed(() => canQuery.value && (rowModal.isEdit ? canRowUpdate.value : canRowAdd.value));
  watch([() => userStore.loginStamp, () => userStore.permissionVersion, () => userStore.fieldPermissionMap], () => {
    ++rightSeq;
    ++pageSeq;
    rowModal.open = false;
    rowModal.form = { scheduleType: 2, endFlag: 0, processGroupIds: [], departmentIds: [], rowExtensions: {} };
    rowModal.targetId = undefined;
    rightLoading.value = leftLoading.value = false;
    activeWorkflow.value = undefined;
    workflows.value = [];
    allRows.value = [];
    baselineRows.value = [];
    calcDrafts.value = [];
    childDrafts.value = [];
    if (canQuery.value) void loadPage();
  }, { flush: 'sync' });

  function openRowModal(row?: ApsWorkflowRowVO): void {
    if (!activeWorkflow.value) return;
    if (rowExtDirty.value) {
      const before = new Map(baselineRows.value.map((item) => [item.id, item.rowExtensions]));
      if (allRows.value.some((item) => item.id !== row?.id
        && hasRowExtDiff(item.rowExtensions, before.get(item.id)))) {
        message.warning('其他节点的动态列尚未保存，请先保存动态列。');
        return;
      }
    }
    rowSavedIssue.value = '';
    if (!row) {
      rowModal.isEdit = false;
      rowModal.targetId = undefined;
      rowModal.form = {
        id: undefined,
        nodeId: undefined,
        scheduleType: allRows.value.length === 0 ? 1 : 2,
        previousRowId: undefined,
        nextRowId: undefined,
        controlRowId: undefined,
        sortOrder: undefined,
        endFlag: 0,
        processGroupIds: [],
        departmentIds: [],
        rowExtensions: {},
      };
    } else {
      rowModal.isEdit = true;
      rowModal.targetId = row.id;
      rowModal.form = {
        id: row.id,
        nodeId: row.nodeId,
        scheduleType: row.scheduleType ?? 2,
        previousRowId: row.previousRowId ?? undefined,
        nextRowId: row.nextRowId ?? undefined,
        controlRowId: row.controlRowId ?? undefined,
        sortOrder: row.sortOrder,
        endFlag: row.endFlag ?? 0,
        processGroupIds: [...(row.processGroupIds ?? [])],
        departmentIds: [...(row.departmentIds ?? [])],
        rowExtensions: row.rowExtensions ? JSON.parse(JSON.stringify(row.rowExtensions)) : {},
      };
    }
    rowModal.open = true;
  }

  function handleModalScheduleTypeChange(val: number | undefined): void {
    rowModal.form.scheduleType = val ?? 2;
    if (rowModal.form.scheduleType === 1) {
      rowModal.form.previousRowId = undefined;
      rowModal.form.nextRowId = undefined;
    }
  }

  function handleModalPreviousChange(val: unknown): void {
    if (val) rowModal.form.nextRowId = undefined;
  }

  function handleModalNextChange(val: unknown): void {
    if (val) rowModal.form.previousRowId = undefined;
  }

  async function handleSubmitRowModal(): Promise<void> {
    if (!rowModal.open || rowSavedIssue.value || !rowWritable.value || !activeWorkflow.value || rightBusy.value) return;
    if (!rowModal.isEdit && !rowModal.form.nodeId) {
      message.warning('请选择生产节点');
      return;
    }
    rightSaving.value = true;
    const session = captureSession();
    const workflowId = activeWorkflow.value.id;
    const form = rowModal.form;
    const seq = rightSeq;
    const existing = new Set(allRows.value.map((row) => row.id));
    const current = () => rowModal.open && rowModal.form === form && isCurrentSession(session) && activeWorkflow.value?.id === workflowId;
    try {
      const rowsPayload: ApsWorkflowRowSaveDTO[] = [];
      const currentMain = allRows.value.find((r) => r.scheduleType === 1);
      // 若指定新主排产且存在其他旧主行，同次将旧主行降为次要排产实现原子换主
      if (rowModal.form.scheduleType === 1 && currentMain && currentMain.id !== rowModal.targetId) {
        rowsPayload.push({
          id: currentMain.id,
          scheduleType: 2,
        });
      }
      const currentEnd = allRows.value.find((r) => r.endFlag === 1);
      if (rowModal.form.endFlag === 1 && currentEnd && currentEnd.id !== rowModal.targetId) {
        rowsPayload.push({
          id: currentEnd.id,
          endFlag: 0,
        });
      }

      if (!rowModal.isEdit) {
        const dto: ApsWorkflowRowSaveDTO = {
          nodeId: rowModal.form.nodeId,
          scheduleType: rowModal.form.scheduleType,
          previousRowId: rowModal.form.scheduleType === 1 ? null : rowModal.form.previousRowId ?? null,
          nextRowId: rowModal.form.scheduleType === 1 ? null : rowModal.form.nextRowId ?? null,
          controlRowId: rowModal.form.controlRowId ?? null,
          sortOrder: rowModal.form.sortOrder,
          endFlag: rowModal.form.endFlag,
          processGroupIds: rowModal.form.processGroupIds,
          departmentIds: rowModal.form.departmentIds,
        };
        if (Object.keys(rowModal.form.rowExtensions).length) {
          dto.rowExtensions = rowModal.form.rowExtensions;
        }
        rowsPayload.push(dto);
      } else {
        const before = allRows.value.find((r) => r.id === rowModal.targetId);
        const dto: ApsWorkflowRowSaveDTO = { id: rowModal.targetId };
        if (canEditRow('scheduleType') && before?.scheduleType !== rowModal.form.scheduleType) {
          dto.scheduleType = rowModal.form.scheduleType;
        }
        if (canEditRow('sortOrder') && before?.sortOrder !== rowModal.form.sortOrder && rowModal.form.sortOrder !== undefined) {
          dto.sortOrder = rowModal.form.sortOrder;
        }
        if (canEditRow('previousRowId')) {
          const nextPrev = rowModal.form.scheduleType === 1 ? null : rowModal.form.previousRowId ?? null;
          if ((before?.previousRowId ?? null) !== nextPrev) {
            if (nextPrev === null) dto.clearPreviousRow = true;
            else dto.previousRowId = nextPrev;
          }
        }
        if (canEditRow('nextRowId')) {
          const nextNext = rowModal.form.scheduleType === 1 ? null : rowModal.form.nextRowId ?? null;
          if ((before?.nextRowId ?? null) !== nextNext) {
            if (nextNext === null) dto.clearNextRow = true;
            else dto.nextRowId = nextNext;
          }
        }
        if (canEditRow('controlRowId')) {
          const nextCtrl = rowModal.form.controlRowId ?? null;
          if ((before?.controlRowId ?? null) !== nextCtrl) {
            if (nextCtrl === null) dto.clearControlRow = true;
            else dto.controlRowId = nextCtrl;
          }
        }
        if (canEditRow('endFlag') && (before?.endFlag ?? 0) !== rowModal.form.endFlag) {
          dto.endFlag = rowModal.form.endFlag;
        }
        if (canEditRow('processGroupIds')) {
          dto.processGroupIds = rowModal.form.processGroupIds;
        }
        if (canEditRow('departmentIds')) {
          dto.departmentIds = rowModal.form.departmentIds;
        }
        if (JSON.stringify(rowModal.form.rowExtensions) !== JSON.stringify(before?.rowExtensions ?? {})) {
          dto.rowExtensions = rowModal.form.rowExtensions;
        }
        rowsPayload.push(dto);
      }

      await apsWorkflowApi.saveRows({
        workflowId: activeWorkflow.value.id,
        version: activeWorkflow.value.version,
        designRevision: design.schema.value?.revision,
        rows: rowsPayload,
      });
      if (seq !== rightSeq || !current()) return;
      message.success(rowModal.isEdit ? '流程节点已更新' : '流程节点已新增');
      const issue = '流程节点已保存，暂时无法确认最新记录。请关闭后重新打开。';
      await refreshWorkflowWorkspace(workflowId);
      if (!current()) return;
      if (rightSeq !== seq + 1 || rightFailed.value) {
        rowSavedIssue.value = issue;
        return;
      }
      if (!canRowUpdate.value) {
        rowSavedIssue.value = '流程节点已保存，当前不可继续编辑。';
        return;
      }
      // saveRows 不返回新行主键。只接收本次新增且生产节点匹配的唯一行，不能按顺序猜测。
      const matches = allRows.value.filter((row) => row.id && (rowModal.isEdit
        ? row.id === rowModal.targetId
        : !existing.has(row.id) && row.nodeId === form.nodeId));
      if (matches.length === 1) {
        nodeList.locate(matches[0].id);
        openRowModal(matches[0]);
      } else rowSavedIssue.value = issue;
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        if (seq === rightSeq) reportWriteFailure(error, '保存流程节点失败', true);
      }
    } finally {
      rightSaving.value = false;
    }
  }

  async function handleInlineScheduleChange(row: ApsWorkflowRowVO, nextType: number): Promise<void> {
    if (!activeWorkflow.value || rightBusy.value || row.scheduleType === nextType) return;
    rightSaving.value = true;
    const session = captureSession();
    const workflowId = activeWorkflow.value.id;
    const seq = rightSeq;
    try {
      const updates: ApsWorkflowRowSaveDTO[] = [];
      if (nextType === 1) {
        const oldMain = allRows.value.find((r) => r.scheduleType === 1 && r.id !== row.id);
        if (oldMain) {
          updates.push({ id: oldMain.id, scheduleType: 2 });
        }
        const promote: ApsWorkflowRowSaveDTO = { id: row.id, scheduleType: 1 };
        if (row.previousRowId && canEditRow('previousRowId')) promote.clearPreviousRow = true;
        if (row.nextRowId && canEditRow('nextRowId')) promote.clearNextRow = true;
        updates.push(promote);
      } else {
        updates.push({ id: row.id, scheduleType: nextType });
      }
      await apsWorkflowApi.saveRows({
        workflowId: activeWorkflow.value.id,
        version: activeWorkflow.value.version,
        rows: updates,
      });
      if (seq !== rightSeq || !isCurrentSession(session) || activeWorkflow.value?.id !== workflowId) return;
      message.success('排产类型已更新');
      await refreshWorkflowWorkspace(workflowId);
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        if (seq === rightSeq) reportWriteFailure(error, '切换排产类型失败', true);
      }
    } finally {
      rightSaving.value = false;
    }
  }

  async function handleSaveRowExtensions(): Promise<void> {
    if (!activeWorkflow.value || rightBusy.value || !rowExtDirty.value) return;
    rightSaving.value = true;
    const session = captureSession();
    const workflowId = activeWorkflow.value.id;
    const seq = rightSeq;
    try {
      const beforeMap = new Map(baselineRows.value.map((r) => [r.id, r]));
      const changedRows: ApsWorkflowRowSaveDTO[] = [];
      for (const row of allRows.value) {
        const output: ApsWorkflowRowSaveDTO = { id: row.id };
        if (rowColumnsApi.patch('rows', row, beforeMap.get(row.id), output)) {
          changedRows.push(output);
        }
      }
      if (!changedRows.length) return;
      await apsWorkflowApi.saveRows({
        workflowId: activeWorkflow.value.id,
        version: activeWorkflow.value.version,
        designRevision: design.schema.value?.revision,
        rows: changedRows,
      });
      if (seq !== rightSeq || !isCurrentSession(session) || activeWorkflow.value?.id !== workflowId) return;
      message.success('流程节点动态列已保存');
      await refreshWorkflowWorkspace(workflowId);
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        if (seq === rightSeq) reportWriteFailure(error, '保存动态列失败', true);
      }
    } finally {
      rightSaving.value = false;
    }
  }

  async function handleMoveRow(direction: ApsWorkflowOrderDirection): Promise<void> {
    if (!activeWorkflow.value || !selectedRow.value || rightBusy.value || !canRowSort.value || !canMoveSelectedRow(direction)) return;
    const idx = allRows.value.findIndex((r) => r.id === selectedRow.value?.id);
    const adjIdx = direction === 'UP' ? idx - 1 : idx + 1;
    if (idx < 0 || adjIdx < 0 || adjIdx >= allRows.value.length) return;
    rightSaving.value = true;
    const session = captureSession();
    try {
      await apsWorkflowApi.moveOrder({
        workflowId: activeWorkflow.value.id,
        version: activeWorkflow.value.version,
        rowId: allRows.value[idx].id,
        adjacentRowId: allRows.value[adjIdx].id,
        direction,
      });
      if (!isCurrentSession(session)) return;
      message.success(direction === 'UP' ? '上移成功' : '下移成功');
      await loadWorkflowWorkspace(activeWorkflow.value.id);
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        reportWriteFailure(error, '调整排序失败');
      }
    } finally {
      rightSaving.value = false;
    }
  }

  function handleDeleteRows(explicitTargets?: ApsWorkflowRowVO[]): void {
    const targets = explicitTargets ?? nodeList.targets;
    if (!activeWorkflow.value || !targets.length || rightBusy.value || !rowDeleteAllowed()) return;
    const workflowId = activeWorkflow.value.id;
    const version = activeWorkflow.value.version;
    const designRevision = design.schema.value?.revision;
    const rowIds = targets.map((row) => row.id);
    const request = rightSeq;
    const session = captureSession();
    const names = canViewRow('nodeId') ? targets.slice(0, 5).map((row) => row.nodeName).filter(Boolean).join('、') : '';
    const draft = () => rowExtDirty.value ? JSON.stringify(allRows.value.map((row) => row.rowExtensions)) : '';
    const changed = draft();
    let submitted = false;
    Modal.confirm({
      title: `确认删除所选的 ${targets.length} 个流程节点？`,
      content: [names && names + (targets.length > 5 ? ' 等。' : '。'), changed && '未保存的动态列修改会被丢弃。', '已被引用的节点无法删除。'].filter(Boolean).join(''),
      okType: 'danger',
      onOk: async () => {
        if (submitted || !isCurrentSession(session) || rightBusy.value) return;
        submitted = true;
        const current = explicitTargets ? allRows.value : nodeList.targets;
        const available = new Set(current.map((row) => row.id));
        if (request !== rightSeq || activeWorkflow.value?.id !== workflowId || activeWorkflow.value.version !== version ||
            design.schema.value?.revision !== designRevision || !rowDeleteAllowed() ||
            draft() !== changed || activeTab.value !== (explicitTargets ? 'graph' : 'rows') ||
            (!explicitTargets && current.length !== rowIds.length) || rowIds.some((id) => !available.has(id))) {
          message.warning('流程或所选节点已变化，请重新选择后删除');
          return;
        }
        rightSaving.value = true;
        try {
          await apsWorkflowApi.deleteRows({
            workflowId,
            version,
            designRevision,
            rowIds,
          });
          if (!isCurrentSession(session)) return;
          message.success('流程节点删除成功');
          await loadWorkflowWorkspace(workflowId);
        } catch (error) {
          if (isCurrentSession(session) && !isStaleSessionError(error)) {
            reportWriteFailure(error, '删除流程节点失败');
          }
        } finally {
          rightSaving.value = false;
        }
      },
    });
  }

  async function handleExportRows(): Promise<void> {
    if (!activeWorkflow.value || exporting.value) return;
    exporting.value = true;
    try {
      await apsWorkflowApi.exportExcel({
        workflowId: activeWorkflow.value.id,
        nodeId: rowFilter.nodeId,
        nodeName: rowFilter.nodeName?.trim() || undefined,
      });
    } catch (error) {
      reportWriteFailure(error, '导出失败');
    } finally {
      exporting.value = false;
    }
  }

  function handleRowSearch(): void {
    // 筛选仅切换当前视图，保留完整 allRows 与图结构
  }

  function handleRowReset(): void {
    rowFilter.nodeId = undefined;
    rowFilter.nodeName = undefined;
    resetNodeTable();
  }

  async function handleTabChange(nextKey: string): Promise<void> {
    const target = nextKey as 'rows' | 'graph' | 'calculations' | 'children';
    if (target === activeTab.value) return;
    const leavingDirty =
      (activeTab.value === 'rows' && rowExtDirty.value) ||
      (activeTab.value === 'calculations' && calcHasChanges.value) ||
      (activeTab.value === 'children' && childHasChanges.value);
    if (leavingDirty) {
      if (!(await confirmRightDraft())) return;
      if (activeTab.value === 'rows') {
        allRows.value = cloneRows(baselineRows.value);
      } else if (activeTab.value === 'calculations') {
        applyLoadedCalculations(baselineCalcs.value);
      } else if (activeTab.value === 'children') {
        syncChildDraftFromParent();
      }
    }
    if (target === 'graph' && activeTab.value === 'rows') selectedGraphId.value = selectedRow.value?.id;
    activeTab.value = target;
  }

  async function handleSubParentChange(nextParentId: Id): Promise<void> {
    if (nextParentId === selectedSubParentId.value) return;
    if (childHasChanges.value && !(await confirmRightDraft())) return;
    selectedSubParentId.value = nextParentId;
    syncChildDraftFromParent();
  }

  async function handleOpenSubProcessFromGraph(row: { id: Id }): Promise<void> {
    if (childHasChanges.value && !(await confirmRightDraft())) return;
    selectedSubParentId.value = row.id;
    syncChildDraftFromParent();
    activeTab.value = 'children';
  }

  // ==================== 推算设置与生成默认推算（含缺必填动态字段补填弹窗） ====================
  async function handleCalcStartTypeChange(val: number | undefined): Promise<void> {
    if (val === calcFilter.startType) return;
    if (calcHasChanges.value && !(await confirmRightDraft())) return;
    calcFilter.startType = val;
    if (val !== 1) calcFilter.startRowId = undefined;
    void loadCalculations();
  }

  async function handleCalcStartRowChange(val: Id | undefined): Promise<void> {
    if (val === calcFilter.startRowId) return;
    if (calcHasChanges.value && !(await confirmRightDraft())) return;
    calcFilter.startRowId = val;
    void loadCalculations();
  }

  function markCalcDirty(): void {
    calcDraftDirty.value = true;
  }

  function onCalcStartTypeEdit(record: CalcDraftItem, nextType: number): void {
    record.startType = nextType;
    if (nextType !== 1) {
      record.startRowId = null;
    }
    calcDraftDirty.value = true;
  }

  function handleAddCalcDraft(): void {
    const newItem: CalcDraftItem = {
      _key: `new_calc_${++draftCounter}`,
      startType: calcFilter.startType ?? 1,
      startRowId: (calcFilter.startType ?? 1) === 1 ? calcFilter.startRowId ?? allRows.value[0]?.id ?? null : null,
      targetRowId: allRows.value[1]?.id ?? allRows.value[0]?.id,
      rowExtensions: {},
      terms: [],
      removedTermIds: [],
    };
    calcDrafts.value = [...calcDrafts.value, newItem];
    calcList.locate(newItem._key);
    calcDraftDirty.value = true;
  }

  function handleRemoveSelectedCalcs(): void {
    const targets = calcList.targets;
    if (!targets.length) return;
    const removedKeys = new Set(targets.map((c) => c._key));
    const idsToRecord = targets.map((c) => c.id).filter((id): id is Id => Boolean(id));
    if (idsToRecord.length) {
      removedCalcIds.value = [...removedCalcIds.value, ...idsToRecord];
    }
    calcDrafts.value = calcDrafts.value.filter((c) => !removedKeys.has(c._key));
    calcList.clear();
    if (!calcList.current || removedKeys.has(calcList.current._key)) {
      calcList.locate(calcDrafts.value[0]?._key);
    }
    calcDraftDirty.value = true;
  }

  function handleAddTermDraft(): void {
    if (!selectedCalcDraft.value) return;
    const newTerm: CalcDraftTerm = {
      _key: `new_term_${++draftCounter}`,
      workflowRowId: allRows.value[0]?.id,
      mode: 1,
      rowExtensions: {},
    };
    selectedCalcDraft.value.terms = [...selectedCalcDraft.value.terms, newTerm];
    termList.locate(newTerm._key);
    calcDraftDirty.value = true;
  }

  function handleRemoveSelectedTerms(): void {
    const calc = selectedCalcDraft.value;
    const targets = termList.targets;
    if (!calc || !targets.length) return;
    const removedKeys = new Set(targets.map((t) => t._key));
    for (const term of targets) {
      if (term.id) {
        calc.removedTermIds.push(term.id);
      }
    }
    calc.terms = calc.terms.filter((t) => !removedKeys.has(t._key));
    termList.clear();
    calcDraftDirty.value = true;
  }

  async function handleSaveCalculations(): Promise<void> {
    if (!activeWorkflow.value || rightBusy.value) return;
    rightSaving.value = true;
    const session = captureSession();
    const workflowId = activeWorkflow.value.id;
    const seq = rightSeq;
    try {
      const beforeCalcMap = new Map(baselineCalcs.value.map((c) => [c.id, c]));
      const payloadCalcs: ApsWorkflowCalcSaveDTO[] = calcDrafts.value.map((c) => {
        const beforeCalc = c.id ? beforeCalcMap.get(c.id) : undefined;
        const beforeTermMap = new Map((beforeCalc?.terms ?? []).map((t) => [t.id, t]));
        const calcOut: ApsWorkflowCalcSaveDTO = {
          id: c.id,
          startType: c.startType,
          startRowId: c.startType === 1 ? c.startRowId ?? null : null,
          targetRowId: c.targetRowId,
          terms: c.terms.map((t) => {
            const termOut: {
              id?: Id;
              workflowRowId?: Id;
              mode?: number;
              rowExtensions?: Record<string, string[]>;
            } = {
              id: t.id,
              workflowRowId: t.workflowRowId,
              mode: t.mode,
            };
            rowColumnsApi.patch('terms', t, t.id ? beforeTermMap.get(t.id) : undefined, termOut);
            return termOut;
          }),
          removedTermIds: c.removedTermIds.length ? c.removedTermIds : undefined,
        };
        rowColumnsApi.patch('calculations', c, beforeCalc, calcOut);
        return calcOut;
      });
      await apsWorkflowApi.saveCalculations({
        workflowId: activeWorkflow.value.id,
        version: activeWorkflow.value.version,
        designRevision: design.schema.value?.revision,
        calculations: payloadCalcs,
        removedCalcIds: removedCalcIds.value.length ? removedCalcIds.value : undefined,
      });
      if (seq !== rightSeq || !isCurrentSession(session) || activeWorkflow.value?.id !== workflowId) return;
      message.success('推算设置已保存');
      await refreshWorkflowWorkspace(workflowId);
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        if (seq === rightSeq) reportWriteFailure(error, '保存推算设置失败', true);
      }
    } finally {
      rightSaving.value = false;
    }
  }

  interface MissingCalcEntry {
    key: string;
    label: string;
    startType: number;
    startRowId?: Id | null;
    targetRowId: Id;
    fields: Visible[];
    rowExtensions: Record<string, string[]>;
  }
  interface MissingTermEntry {
    key: string;
    label: string;
    startType: number;
    startRowId?: Id | null;
    targetRowId: Id;
    workflowRowId: Id;
    fields: Visible[];
    rowExtensions: Record<string, string[]>;
  }

  const defaultMissingModal = reactive<{
    open: boolean;
    designRevision: number;
    calcEntries: MissingCalcEntry[];
    termEntries: MissingTermEntry[];
  }>({
    open: false,
    designRevision: 0,
    calcEntries: [],
    termEntries: [],
  });

  function openMissingSupplementModal(payload: ApsWorkflowDefaultMissingPayload): void {
    const calcFieldMap = new Map(rowColumnsApi.fields('calculations').map((f) => [f.field.code, f]));
    const termFieldMap = new Map(rowColumnsApi.fields('terms').map((f) => [f.field.code, f]));
    const prevCalcDrafts = new Map(defaultMissingModal.calcEntries.map((e) => [e.key, e.rowExtensions]));
    const prevTermDrafts = new Map(defaultMissingModal.termEntries.map((e) => [e.key, e.rowExtensions]));

    defaultMissingModal.designRevision = payload.designRevision;
    defaultMissingModal.calcEntries = (payload.missingCalculations ?? []).map((item) => {
      const key = `${item.startType}:${item.startRowId ?? 0}:${item.targetRowId}`;
      const startLabel = item.startNodeName || describeWorkflowOption(APS_WORKFLOW_CALC_START_TYPE_OPTIONS, item.startType);
      const targetLabel = item.targetNodeName || item.targetRowId;
      return {
        key,
        label: `起点【${startLabel}】 → 目标【${targetLabel}】`,
        startType: item.startType,
        startRowId: item.startRowId ?? null,
        targetRowId: item.targetRowId,
        fields: item.missingFieldCodes.map((code) => calcFieldMap.get(code)).filter((f): f is Visible => Boolean(f)),
        rowExtensions: prevCalcDrafts.get(key) ? { ...prevCalcDrafts.get(key) } : {},
      };
    });
    defaultMissingModal.termEntries = (payload.missingTerms ?? []).map((item) => {
      const key = `${item.startType}:${item.startRowId ?? 0}:${item.targetRowId}:${item.workflowRowId}`;
      const startLabel = item.startNodeName || describeWorkflowOption(APS_WORKFLOW_CALC_START_TYPE_OPTIONS, item.startType);
      const targetLabel = item.targetNodeName || item.targetRowId;
      const rowLabel = item.workflowRowNodeName || item.workflowRowId;
      const modeLabel = describeWorkflowOption(APS_WORKFLOW_CALC_TERM_MODE_OPTIONS, item.mode);
      return {
        key,
        label: `起点【${startLabel}】→ 目标【${targetLabel}】· ${modeLabel}【${rowLabel}】`,
        startType: item.startType,
        startRowId: item.startRowId ?? null,
        targetRowId: item.targetRowId,
        workflowRowId: item.workflowRowId,
        fields: item.missingFieldCodes.map((code) => termFieldMap.get(code)).filter((f): f is Visible => Boolean(f)),
        rowExtensions: prevTermDrafts.get(key) ? { ...prevTermDrafts.get(key) } : {},
      };
    });
    defaultMissingModal.open = true;
  }

  function extractDefaultMissingPayload(error: unknown): ApsWorkflowDefaultMissingPayload | undefined {
    const raw = (error as { data?: unknown; response?: { data?: { data?: unknown } } })?.data
      ?? (error as { response?: { data?: { data?: unknown } } })?.response?.data?.data;
    if (
      raw &&
      typeof raw === 'object' &&
      'designRevision' in raw &&
      ('missingCalculations' in raw || 'missingTerms' in raw)
    ) {
      return raw as ApsWorkflowDefaultMissingPayload;
    }
    return undefined;
  }

  function handleRestoreDefaults(): void {
    if (!activeWorkflow.value || rightSaving.value) return;
    const workflowId = activeWorkflow.value.id;
    const version = activeWorkflow.value.version;
    Modal.confirm({
      title: '确认按当前节点顺序生成默认推算？',
      content: '确认后将重建整条流程的默认推算目标与参与项（保留匹配项及动态值，不修改生产周期参数）；取消则保留原设置。',
      okText: '确认生成',
      cancelText: '取消',
      onOk: async () => {
        rightSaving.value = true;
        const session = captureSession();
        try {
          await apsWorkflowApi.restoreDefaults({
            workflowId,
            version,
            designRevision: design.schema.value?.revision,
          });
          if (!isCurrentSession(session)) return;
          message.success('默认推算已生成');
          await loadWorkflowWorkspace(workflowId);
        } catch (error) {
          if (!isCurrentSession(session) || isStaleSessionError(error)) return;
          const missing = extractDefaultMissingPayload(error);
          if (missing) {
            openMissingSupplementModal(missing);
            return;
          }
          reportWriteFailure(error, '生成默认推算失败');
        } finally {
          rightSaving.value = false;
        }
      },
    });
  }

  async function handleConfirmRestoreWithSupplements(): Promise<void> {
    if (!activeWorkflow.value || rightSaving.value) return;
    rightSaving.value = true;
    const session = captureSession();
    try {
      await apsWorkflowApi.restoreDefaults({
        workflowId: activeWorkflow.value.id,
        version: activeWorkflow.value.version,
        designRevision: defaultMissingModal.designRevision,
        calculationSupplements: defaultMissingModal.calcEntries.map((entry) => ({
          startType: entry.startType,
          startRowId: entry.startRowId ?? null,
          targetRowId: entry.targetRowId,
          rowExtensions: entry.rowExtensions,
        })),
        termSupplements: defaultMissingModal.termEntries.map((entry) => ({
          startType: entry.startType,
          startRowId: entry.startRowId ?? null,
          targetRowId: entry.targetRowId,
          workflowRowId: entry.workflowRowId,
          rowExtensions: entry.rowExtensions,
        })),
      });
      if (!isCurrentSession(session)) return;
      defaultMissingModal.open = false;
      message.success('默认推算已生成');
      await loadWorkflowWorkspace(activeWorkflow.value.id);
    } catch (error) {
      if (!isCurrentSession(session) || isStaleSessionError(error)) return;
      const missing = extractDefaultMissingPayload(error);
      if (missing) {
        openMissingSupplementModal(missing);
        message.warning('仍有未补填的必填动态字段，请核对后重试');
        return;
      }
      reportWriteFailure(error, '生成默认推算失败');
    } finally {
      rightSaving.value = false;
    }
  }

  // ==================== 子流程节点维护（仅类型 7 父行） ====================
  function handleAppendChildren(): void {
    if (!pendingChildNodeIds.value.length) return;
    const existingNodes = new Set(childDrafts.value.map((c) => c.nodeId));
    let nextSort = childDrafts.value.reduce((max, c) => Math.max(max, c.sortOrder ?? 0), 0) + 1;
    let added = 0;
    for (const nodeId of pendingChildNodeIds.value) {
      if (existingNodes.has(nodeId)) continue;
      childDrafts.value.push({
        _key: `new_child_${++draftCounter}`,
        nodeId,
        nodeName: `节点 ${nodeId}`,
        scheduleType: 2,
        sortOrder: nextSort++,
        rowExtensions: {},
      });
      existingNodes.add(nodeId);
      added++;
    }
    pendingChildNodeIds.value = [];
    if (added > 0) {
      childDraftDirty.value = true;
    } else {
      message.info('所选节点均已存在于该子流程中');
    }
  }

  function handleRemoveSelectedChildren(): void {
    const targets = childList.targets;
    if (!targets.length) return;
    const removedKeys = new Set(targets.map((c) => c._key));
    const idsToRecord = targets.map((c) => c.id).filter((id): id is Id => Boolean(id));
    if (idsToRecord.length) {
      removedChildIds.value = [...removedChildIds.value, ...idsToRecord];
    }
    childDrafts.value = childDrafts.value.filter((c) => !removedKeys.has(c._key));
    childList.clear();
    childDraftDirty.value = true;
  }

  async function handleSaveChildren(): Promise<void> {
    if (!activeWorkflow.value || !selectedSubParentId.value || rightBusy.value) return;
    rightSaving.value = true;
    const session = captureSession();
    const workflowId = activeWorkflow.value.id;
    const seq = rightSeq;
    try {
      const beforeChildMap = new Map(baselineChildren.value.map((c) => [c.id, c]));
      await apsWorkflowApi.saveRows({
        workflowId: activeWorkflow.value.id,
        version: activeWorkflow.value.version,
        designRevision: design.schema.value?.revision,
        rows: [
          {
            id: selectedSubParentId.value,
            children: childDrafts.value.map((c) => {
              const childOut: {
                id?: Id;
                nodeId?: Id;
                scheduleType?: number;
                sortOrder?: number;
                rowExtensions?: Record<string, string[]>;
              } = {
                id: c.id,
                nodeId: c.id ? undefined : c.nodeId,
                scheduleType: c.scheduleType,
                sortOrder: c.sortOrder,
              };
              rowColumnsApi.patch('children', c, c.id ? beforeChildMap.get(c.id) : undefined, childOut);
              return childOut;
            }),
            removedChildIds: removedChildIds.value.length ? removedChildIds.value : undefined,
          },
        ],
      });
      if (seq !== rightSeq || !isCurrentSession(session) || activeWorkflow.value?.id !== workflowId) return;
      message.success('子流程节点已保存');
      await refreshWorkflowWorkspace(workflowId);
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        if (seq === rightSeq) reportWriteFailure(error, '保存子流程节点失败', true);
      }
    } finally {
      rightSaving.value = false;
    }
  }

  function reportWriteFailure(error: unknown, fallback: string, detailSave = false): void {
    const { code, msg } = readSaveFailure(error);
    if (detailSave && (!code || code === 30004 || code === 30038)) {
      rightFailed.value = true;
      if (rowModal.open) rowSavedIssue.value = '保存结果或版本待核对，请关闭后重新查询。';
    }
    if (!code || code === 30004) {
      message.warning('请求结果未知，请刷新页面核对后再操作');
    } else if (msg) {
      message.error(msg);
    } else {
      message.error(fallback);
    }
  }

  function cloneRows(rows: ApsWorkflowRowVO[]): ApsWorkflowRowVO[] {
    return JSON.parse(JSON.stringify(rows));
  }

  function formatArrayText(list?: string[]): string {
    return list && list.length ? list.join('、') : '—';
  }

  onMounted(() => {
    void loadPage();
  });

  onBeforeUnmount(() => {
    pageSeq += 1;
    rightSeq += 1;
  });

  const referenceNodes = computed(() => canQuery.value && !rightLoading.value && !rightFailed.value && canView('rows') && canViewRow('nodeId'));
  const nodeIds = computed(() => new Map(allRows.value.map(row => [row.id, row.nodeId])));
  const nodeForRow = (key?: Id | null) => key ? nodeIds.value.get(key) : undefined;
  const describeNode = useReferenceOptions({
    source: 'apsNode', label: '节点',
    rows: () => allRows.value.map(row => ({ value: row.nodeId })),
    enabled: () => referenceNodes.value && (rowModal.open || activeTab.value === 'calculations' || activeTab.value === 'children'),
  });

  const nodeAnchors = useReferenceAnchors();
  const calcAnchors = useReferenceAnchors();
  const termAnchors = useReferenceAnchors();
  const childAnchors = useReferenceAnchors();
  const nodeReferences = useProductionReferences(() => displayedRows.value, [
    {
      source: 'apsNode', label: '生产节点', slot: 'nodeId',
      enabled: () => referenceNodes.value && activeTab.value === 'rows' && nodeAnchors.visible('nodeName'), id: row => row.nodeId,
    },
    {
      source: 'apsNode', label: '前置节点', slot: 'previousRowId',
      enabled: () => referenceNodes.value && activeTab.value === 'rows' && canViewRow('previousRowId') && displayedRows.value.some(row => !!row.previousRowId)
        && nodeAnchors.visible('previousNodeName'), id: row => nodeForRow(row.previousRowId),
    },
    {
      source: 'apsNode', label: '后续节点', slot: 'nextRowId',
      enabled: () => referenceNodes.value && activeTab.value === 'rows' && canViewRow('nextRowId') && displayedRows.value.some(row => !!row.nextRowId)
        && nodeAnchors.visible('nextNodeName'), id: row => nodeForRow(row.nextRowId),
    },
    {
      source: 'apsNode', label: '前置控制', slot: 'controlRowId',
      enabled: () => referenceNodes.value && activeTab.value === 'rows' && canViewRow('controlRowId') && displayedRows.value.some(row => !!row.controlRowId)
        && nodeAnchors.visible('controlNodeName'), id: row => nodeForRow(row.controlRowId),
    },
    {
      source: 'processGroup', label: '工序组', slot: 'processGroupIds',
      enabled: () => canQuery.value && !rightLoading.value && !rightFailed.value && activeTab.value === 'rows' && canView('rows') && canViewRow('processGroupIds')
        && nodeAnchors.visible('processGroupNames'), id: row => row.processGroupIds,
    },
  ], 'detail');
  const nodeDisplayColumns = computed(() => [...(rowTableColumns.value), ...nodeReferences.value]);

  const childReferences = useProductionReferences(() => childDrafts.value, [
    {
      source: 'apsNode', label: '子节点', slot: 'nodeId',
      enabled: () => canQuery.value && !rightFailed.value && !rightLoading.value && activeTab.value === 'children' && canView('children') && userStore.canViewField(CHILD_RESOURCE, 'nodeId')
        && childAnchors.visible('nodeName'), id: row => row.nodeId,
    },
  ], 'detail');
  const childDisplayColumns = computed(() => [...(childTableColumns.value), ...childReferences.value]);

  const calcReferences = useProductionReferences(() => calcDrafts.value, [
    {
      source: 'apsNode', label: '起点节点', slot: 'startRowId',
      enabled: () => referenceNodes.value && activeTab.value === 'calculations' && canView('calculations') && userStore.canViewField(CALC_RESOURCE, 'startRowId')
        && calcAnchors.visible('startRowId'), id: row => row.startType === 1 ? nodeForRow(row.startRowId) : undefined,
    },
    {
      source: 'apsNode', label: '推算节点', slot: 'targetRowId',
      enabled: () => referenceNodes.value && activeTab.value === 'calculations' && canView('calculations') && userStore.canViewField(CALC_RESOURCE, 'targetRowId')
        && calcAnchors.visible('targetRowId'), id: row => nodeForRow(row.targetRowId),
    },
  ], 'detail');
  const calcDisplayColumns = computed(() => [...(calcTableColumns.value), ...calcReferences.value]);

  const termReferences = useProductionReferences(() => selectedCalcDraft.value?.terms ?? [], [
    {
      source: 'apsNode', label: '周期节点', slot: 'workflowRowId',
      enabled: () => referenceNodes.value && activeTab.value === 'calculations' && canView('calculations') && canView('terms') && userStore.canViewField(TERM_RESOURCE, 'workflowRowId')
        && termAnchors.visible('workflowRowId'), id: row => nodeForRow(row.workflowRowId),
    },
  ], 'detail');
  const termDisplayColumns = computed(() => [...(termTableColumns.value), ...termReferences.value]);
</script>

<style scoped lang="less">
  .node-reference {
    display: block;
    white-space: normal;
    overflow-wrap: anywhere;
    color: var(--di-secondary);
  }

  .aps-workflow-page {
    width: 100%;
  }

  .aps-workflow-layout {
    display: grid;
    grid-template-columns: minmax(340px, 420px) minmax(0, 1fr);
    gap: 12px;
    align-items: start;
  }

  @media (max-width: 1024px) {
    .aps-workflow-layout {
      grid-template-columns: 1fr;
    }
  }

  .aps-workflow-left,
  .aps-workflow-right {
    min-width: 0;
  }

  .calc-split {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .calc-panel {
    border: 1px solid var(--ant-color-border-secondary, #f0f0f0);
    border-radius: 6px;
    padding: 12px;
  }

  .sub-panel-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 10px;
  }

  .sub-panel-title {
    font-size: 13px;
    font-weight: 600;
    margin-bottom: 10px;
  }

  .sub-panel-header .sub-panel-title {
    margin-bottom: 0;
  }

  .missing-section {
    margin-bottom: 12px;
  }

  .missing-card {
    border: 1px solid var(--ant-color-border-secondary, #f0f0f0);
    border-radius: 6px;
    padding: 10px 12px 0;
    margin-bottom: 10px;
  }

  .missing-card-title {
    font-weight: 600;
    font-size: 13px;
    margin-bottom: 8px;
  }

  .modal-left-footer {
    display: flex;
    justify-content: flex-start;
  }
</style>
