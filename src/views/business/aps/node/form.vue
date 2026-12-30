<!--
  * 排产档案-生产节点新建与详情编辑面板（40 项可写字段、53 种来源联动与切换确认、动态字段与只读审计）
  *
  * @author lzl
  * @since 2026-12-28
  -->
<template>
  <RecordPanel
    ref="panelRef"
    :open="open"
    :draft="trackedDraft"
    :change-labels="CHANGE_LABELS"
    :tracking-ready="open && !loadingDetail && !loadFailed"
    :save-changes="canSubmit ? handleSave : undefined"
    :title="panelTitle"
    :navigation="original && (navigation?.recordKey == null || navigation.recordKey === original.id) ? navigation : undefined"
    :dirty="isPanelDirty"
    :busy="saving || loadingDetail"
    @close="close"
  >
    <a-spin :spinning="loadingDetail">
      <div class="aps-node-form-body">
        <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
        <a-alert v-if="loadFailed && !blocked" type="error" show-icon message="生产节点详情加载失败，请关闭重试或刷新列表" />

        <a-form
          v-if="open && !loadFailed"
          ref="formRef"
          :model="draft"
          layout="vertical"
          :disabled="saving || formReadonly"
          class="aps-node-form"
        >
          <!-- 板块一：基础信息 -->
          <div class="form-section-card">
            <div class="form-section-title">基础信息</div>
            <a-row :gutter="16">
              <a-col v-if="canView('name')" :xs="24" :md="12">
                <a-form-item label="节点名称" name="name" :rules="nameRules">
                  <a-input
                    v-model:value="draft.name"
                    :disabled="isFieldReadonly('name') || saving"
                    :maxlength="100"
                    allow-clear
                    placeholder="请输入生产节点名称"
                  />
                  <p v-if="showNoEditTip('name')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('shortName')" :xs="24" :md="12">
                <a-form-item label="简称" name="shortName">
                  <a-input
                    v-model:value="draft.shortName"
                    :disabled="isFieldReadonly('shortName') || saving"
                    :maxlength="50"
                    allow-clear
                    placeholder="请输入节点简称"
                  />
                  <p v-if="showNoEditTip('shortName')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('externalId')" :xs="24" :md="6">
                <a-form-item label="外部ID" name="externalId">
                  <a-input-number
                    v-model:value="draft.externalId"
                    :disabled="isFieldReadonly('externalId') || saving"
                    :min="-2147483648"
                    :max="2147483647"
                    :precision="0"
                    placeholder="允许负整数"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('externalId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('nodeType')" :xs="24" :md="6">
                <a-form-item label="节点类型" name="nodeType">
                  <EnumSelect
                    :value="draft.nodeType ?? undefined"
                    :options="APS_NODE_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('nodeType') || saving"
                    placeholder="可留空"
                    @update:value="draft.nodeType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('nodeType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('orderType')" :xs="24" :md="6">
                <a-form-item label="适用订单类型" name="orderType">
                  <EnumSelect
                    :value="draft.orderType ?? undefined"
                    :options="APS_NODE_ORDER_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('orderType') || saving"
                    placeholder="留空表示通用"
                    @update:value="draft.orderType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('orderType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('sortOrder')" :xs="24" :md="6">
                <a-form-item label="序号" name="sortOrder">
                  <a-input-number
                    v-model:value="draft.sortOrder"
                    :disabled="isFieldReadonly('sortOrder') || saving"
                    :min="0"
                    :max="2147483647"
                    :precision="0"
                    placeholder="留空排在末尾"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('sortOrder')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('remark')" :xs="24">
                <a-form-item label="备注" name="remark">
                  <a-textarea
                    v-model:value="draft.remark"
                    :disabled="isFieldReadonly('remark') || saving"
                    :maxlength="500"
                    :rows="2"
                    show-count
                    placeholder="请输入备注"
                  />
                  <p v-if="showNoEditTip('remark')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <!-- 板块二：取数条件（按 53 种数据来源联动展示） -->
          <div class="form-section-card">
            <div class="form-section-title">取数条件</div>
            <a-row :gutter="16">
              <a-col v-if="canView('sourceType')" :xs="24" :md="8">
                <a-form-item label="数据来源" name="sourceType">
                  <EnumSelect
                    :value="draft.sourceType ?? undefined"
                    :options="APS_NODE_SOURCE_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('sourceType') || saving"
                    placeholder="请选择数据来源"
                    @update:value="handleSourceTypeChange"
                  />
                  <p v-if="showNoEditTip('sourceType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('dateType')" :xs="24" :md="8">
                <a-form-item label="日期类型" name="dateType">
                  <EnumSelect
                    :value="draft.dateType ?? undefined"
                    :options="availableDateTypeOptions"
                    :disabled="isFieldReadonly('dateType') || saving"
                    placeholder="默认最晚"
                    @update:value="draft.dateType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('dateType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('dateSource') && availableDateSourceOptions.length > 0" :xs="24" :md="8">
                <a-form-item label="日期来源" name="dateSource">
                  <EnumSelect
                    :value="draft.dateSource ?? undefined"
                    :options="availableDateSourceOptions"
                    :disabled="isFieldReadonly('dateSource') || saving"
                    placeholder="请选择日期来源"
                    @update:value="draft.dateSource = $event ?? null"
                  />
                  <p v-if="showNoEditTip('dateSource')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('termType')" :xs="24" :md="8">
                <a-form-item label="期限类型" name="termType">
                  <EnumSelect
                    :value="draft.termType ?? undefined"
                    :options="APS_NODE_TERM_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('termType') || saving"
                    placeholder="请选择期限类型"
                    @update:value="draft.termType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('termType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('materialSource')" :xs="24" :md="8">
                <a-form-item label="物料来源" name="materialSource">
                  <EnumSelect
                    :value="draft.materialSource ?? undefined"
                    :options="APS_NODE_MATERIAL_SOURCE_OPTIONS"
                    :disabled="isFieldReadonly('materialSource') || saving"
                    placeholder="请选择物料来源"
                    @update:value="draft.materialSource = $event ?? null"
                  />
                  <p v-if="showNoEditTip('materialSource')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('mainMaterialFlag') && sourceRule.supportsMainMaterial" :xs="24" :md="8">
                <a-form-item label="主料或全部" name="mainMaterialFlag">
                  <EnumSelect
                    :value="draft.mainMaterialFlag ?? undefined"
                    :options="APS_NODE_MAIN_MATERIAL_FLAG_OPTIONS"
                    :disabled="isFieldReadonly('mainMaterialFlag') || saving"
                    placeholder="默认全部"
                    @update:value="draft.mainMaterialFlag = $event ?? null"
                  />
                  <p v-if="showNoEditTip('mainMaterialFlag')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('closeNeedQtyFlag') && sourceRule.supportsCloseNeedQty" :xs="24" :md="8">
                <a-form-item label="结案取需求数" name="closeNeedQtyFlag">
                  <a-switch
                    :checked="draft.closeNeedQtyFlag === 1"
                    :disabled="isFieldReadonly('closeNeedQtyFlag') || saving"
                    @change="draft.closeNeedQtyFlag = $event ? 1 : 0"
                  />
                  <p v-if="showNoEditTip('closeNeedQtyFlag')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <!-- 产量录入单(3)专属：工序组类型、工序组、上线工序 -->
              <a-col v-if="canView('processGroupType') && sourceRule.supportsProduceRecordExtra" :xs="24" :md="8">
                <a-form-item label="工序组类型" name="processGroupType">
                  <EnumSelect
                    :value="draft.processGroupType ?? undefined"
                    :options="APS_NODE_PROCESS_GROUP_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('processGroupType') || saving"
                    placeholder="请选择工序组类型"
                    @update:value="draft.processGroupType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('processGroupType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('processGroupId') && sourceRule.supportsProduceRecordExtra" :xs="24" :md="8">
                <a-form-item label="工序组" name="processGroupId">
                  <CommonSelect
                    type="processGroup"
                    :value="draft.processGroupId ?? undefined"
                    :historical-labels="historicalProcessGroupLabels"
                    :disabled="isFieldReadonly('processGroupId') || saving"
                    placeholder="请选择工序组"
                    @update:value="setOptionalId('processGroupId', $event)"
                  />
                  <p v-if="showNoEditTip('processGroupId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('onlineFlag') && sourceRule.supportsProduceRecordExtra" :xs="24" :md="8">
                <a-form-item label="上线工序" name="onlineFlag">
                  <a-switch
                    :checked="draft.onlineFlag === 1"
                    :disabled="isFieldReadonly('onlineFlag') || saving"
                    @change="handleOnlineFlagChange(Boolean($event))"
                  />
                  <span class="field-helper-tip">与指定生产工序互斥</span>
                  <p v-if="showNoEditTip('onlineFlag')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <!-- 生产工序（3/32）与匹配方式 -->
              <a-col v-if="canView('processId') && sourceRule.supportsProcess" :xs="24" :md="8">
                <a-form-item label="生产工序" name="processId">
                  <CommonSelect
                    type="processOperation"
                    :params="{ onlyEnabled: true }"
                    :value="draft.processId ?? undefined"
                    :historical-labels="historicalProcessLabels"
                    :disabled="isFieldReadonly('processId') || saving || (sourceRule.supportsProduceRecordExtra && draft.onlineFlag === 1)"
                    placeholder="请选择生产工序"
                    @update:value="handleProcessIdChange($event)"
                  />
                  <p v-if="showNoEditTip('processId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('processMatchType') && sourceRule.supportsProcess" :xs="24" :md="8">
                <a-form-item label="生产工序匹配方式" name="processMatchType">
                  <EnumSelect
                    :value="draft.processMatchType ?? undefined"
                    :options="APS_NODE_PROCESS_MATCH_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('processMatchType') || saving"
                    placeholder="默认按编号"
                    @update:value="draft.processMatchType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('processMatchType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <!-- 车间交接单(4)专属：交接点、发出/接收部门、交接数量口径 -->
              <a-col v-if="canView('sendType') && sourceRule.supportsHandoverExtra" :xs="24" :md="8">
                <a-form-item label="交接点" name="sendType">
                  <EnumSelect
                    :value="draft.sendType ?? undefined"
                    :options="APS_NODE_SEND_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('sendType') || saving"
                    placeholder="请选择车间交接点"
                    @update:value="draft.sendType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('sendType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('handoverQtyType') && sourceRule.supportsHandoverExtra" :xs="24" :md="8">
                <a-form-item label="交接数量口径" name="handoverQtyType">
                  <EnumSelect
                    :value="draft.handoverQtyType ?? undefined"
                    :options="APS_NODE_HANDOVER_QTY_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('handoverQtyType') || saving"
                    placeholder="请选择交接数量口径"
                    @update:value="draft.handoverQtyType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('handoverQtyType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <!-- 单选加工工序（3/4 限交接点 2/4；6/18 限面料加工 6；20/21 不限） -->
              <a-col v-if="canView('externalProcessId') && isSingleExternalProcess" :xs="24" :md="8">
                <a-form-item label="单选加工工序" name="externalProcessId">
                  <CommonSelect
                    type="processOutsource"
                    :params="singleExternalProcessParams"
                    :value="draft.externalProcessId ?? undefined"
                    :historical-labels="historicalSingleOutsourceLabels"
                    :disabled="isFieldReadonly('externalProcessId') || saving"
                    placeholder="请选择加工工序"
                    @update:value="setOptionalId('externalProcessId', $event)"
                  />
                  <p v-if="showNoEditTip('externalProcessId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <!-- 多选加工工序（工艺路线 40） -->
              <a-col v-if="canView('externalProcessIds') && sourceRule.externalProcessMode === 'MULTI_ANY'" :xs="24" :md="12">
                <a-form-item label="多选加工工序" name="externalProcessIds">
                  <CommonSelect
                    type="processOutsource"
                    :multiple="true"
                    :params="{ onlyEnabled: true }"
                    :value="draft.externalProcessIds ?? []"
                    :historical-labels="historicalMultiOutsourceLabels"
                    :disabled="isFieldReadonly('externalProcessIds') || saving"
                    placeholder="请选择工艺路线加工工序"
                    @update:value="setIdList('externalProcessIds', $event)"
                  />
                  <p v-if="showNoEditTip('externalProcessIds')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <!-- 物料分类（13/36 面料、14/37 辅料隔离） -->
              <a-col v-if="canView('materialCategoryIds') && sourceRule.materialCategoryMode !== 'NONE'" :xs="24" :md="12">
                <a-form-item :label="sourceRule.materialCategoryMode === 'FABRIC' ? '面料分类' : '辅料分类'" name="materialCategoryIds">
                  <CategoryTreeSelect
                    :key="sourceRule.materialCategoryMode"
                    material
                    :multiple="true"
                    :archive="sourceRule.materialCategoryMode === 'FABRIC' ? 'materialItem' : 'materialAccessory'"
                    :values="draft.materialCategoryIds ?? []"
                    :disabled="isFieldReadonly('materialCategoryIds') || saving"
                    :placeholder="sourceRule.materialCategoryMode === 'FABRIC' ? '请选择面料分类' : '请选择辅料分类'"
                    @update:values="draft.materialCategoryIds = $event"
                  />
                  <p v-if="showNoEditTip('materialCategoryIds')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <!-- 上报节点（19 订单上报排除 009、20 样板上报） -->
              <a-col v-if="canView('reportNodeCode') && sourceRule.reportNodeMode !== 'NONE'" :xs="24" :md="8">
                <a-form-item :label="sourceRule.reportNodeMode === 'ORDER_REPORT' ? '订单进度上报节点' : '样板上报节点'" name="reportNodeCode">
                  <DictSelect
                    :key="sourceRule.reportNodeMode"
                    :dict-code="sourceRule.reportNodeMode === 'ORDER_REPORT' ? APS_ORDER_REPORT_NODE_DICT : APS_SAMPLE_NODE_DICT"
                    :hidden-option="sourceRule.reportNodeMode === 'ORDER_REPORT' ? [APS_EXCLUDED_ORDER_REPORT_CODE] : []"
                    :value="draft.reportNodeCode ?? undefined"
                    :disabled="isFieldReadonly('reportNodeCode') || saving"
                    width="100%"
                    placeholder="请选择上报节点"
                    @update:value="setReportNodeCode($event)"
                  />
                  <p v-if="showNoEditTip('reportNodeCode')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <!-- 发出/接收部门（仅来源 4，加工厂多选） -->
              <a-col v-if="canView('sendFactoryIds') && sourceRule.supportsHandoverExtra" :xs="24" :md="12">
                <a-form-item label="发出部门" name="sendFactoryIds">
                  <PartnerReferenceSelect
                    kind="factory"
                    :multiple="true"
                    :values="draft.sendFactoryIds ?? []"
                    :historical-labels="historicalSendFactoryLabels"
                    :disabled="isFieldReadonly('sendFactoryIds') || saving"
                    placeholder="请选择发出加工厂"
                    @update:values="draft.sendFactoryIds = $event"
                  />
                  <p v-if="showNoEditTip('sendFactoryIds')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('receiveFactoryIds') && sourceRule.supportsHandoverExtra" :xs="24" :md="12">
                <a-form-item label="接收部门" name="receiveFactoryIds">
                  <PartnerReferenceSelect
                    kind="factory"
                    :multiple="true"
                    :values="draft.receiveFactoryIds ?? []"
                    :historical-labels="historicalReceiveFactoryLabels"
                    :disabled="isFieldReadonly('receiveFactoryIds') || saving"
                    placeholder="请选择接收加工厂"
                    @update:values="draft.receiveFactoryIds = $event"
                  />
                  <p v-if="showNoEditTip('receiveFactoryIds')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <!-- 归属部门（通用，加工厂多选） -->
              <a-col v-if="canView('belongFactoryIds')" :xs="24" :md="12">
                <a-form-item label="归属部门" name="belongFactoryIds">
                  <PartnerReferenceSelect
                    kind="factory"
                    :multiple="true"
                    :values="draft.belongFactoryIds ?? []"
                    :historical-labels="historicalBelongFactoryLabels"
                    :disabled="isFieldReadonly('belongFactoryIds') || saving"
                    placeholder="请选择归属加工厂"
                    @update:values="draft.belongFactoryIds = $event"
                  />
                  <p v-if="showNoEditTip('belongFactoryIds')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <!-- 板块三：计算与完成规则 -->
          <div class="form-section-card">
            <div class="form-section-title">计算与完成规则</div>
            <a-row :gutter="16">
              <a-col v-if="canView('reachRate')" :xs="24" :md="8">
                <a-form-item label="达成率%" name="reachRate" :rules="reachRateRules">
                  <a-input-number
                    :value="decimalControlValue(draft.reachRate)"
                    :string-mode="true"
                    :formatter="decimalInput"
                    :min="0"
                    :max="100"
                    :disabled="isFieldReadonly('reachRate') || saving"
                    placeholder="0～100，最多 2 位小数"
                    style="width: 100%"
                    @update:value="draft.reachRate = normalizeDecimalInput($event)"
                  />
                  <p v-if="showNoEditTip('reachRate')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('fullCapacityRate')" :xs="24" :md="8">
                <a-form-item label="产能全算" name="fullCapacityRate" :rules="capacityRateRules">
                  <a-input-number
                    :value="decimalControlValue(draft.fullCapacityRate)"
                    :string-mode="true"
                    :formatter="decimalInput"
                    :min="0"
                    :disabled="isFieldReadonly('fullCapacityRate') || saving"
                    placeholder="非负小数，最多 4 位"
                    style="width: 100%"
                    @update:value="draft.fullCapacityRate = normalizeDecimalInput($event)"
                  />
                  <p v-if="showNoEditTip('fullCapacityRate')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('previousDayRate')" :xs="24" :md="8">
                <a-form-item label="产能算前一天" name="previousDayRate" :rules="capacityRateRules">
                  <a-input-number
                    :value="decimalControlValue(draft.previousDayRate)"
                    :string-mode="true"
                    :formatter="decimalInput"
                    :min="0"
                    :disabled="isFieldReadonly('previousDayRate') || saving"
                    placeholder="非负小数，最多 4 位"
                    style="width: 100%"
                    @update:value="draft.previousDayRate = normalizeDecimalInput($event)"
                  />
                  <p v-if="showNoEditTip('previousDayRate')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('finishPercentType')" :xs="24" :md="8">
                <a-form-item label="实际完成率类型" name="finishPercentType">
                  <EnumSelect
                    :value="draft.finishPercentType ?? undefined"
                    :options="APS_NODE_FINISH_PERCENT_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('finishPercentType') || saving"
                    placeholder="默认订单数"
                    @update:value="draft.finishPercentType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('finishPercentType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('qtySource') && sourceRule.supportsQtySource" :xs="24" :md="8">
                <a-form-item label="数量来源" name="qtySource">
                  <EnumSelect
                    :value="draft.qtySource ?? undefined"
                    :options="APS_NODE_QTY_SOURCE_OPTIONS"
                    :disabled="isFieldReadonly('qtySource') || saving"
                    placeholder="默认工艺正品数"
                    @update:value="draft.qtySource = $event ?? null"
                  />
                  <p v-if="showNoEditTip('qtySource')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('actualRateType') && sourceRule.supportsActualRateType" :xs="24" :md="8">
                <a-form-item label="实际达成率类型" name="actualRateType">
                  <EnumSelect
                    :value="draft.actualRateType ?? undefined"
                    :options="APS_NODE_ACTUAL_RATE_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('actualRateType') || saving"
                    placeholder="请选择实际达成率类型"
                    @update:value="draft.actualRateType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('actualRateType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('releaseStockType')" :xs="24" :md="8">
                <a-form-item label="库存释放方式" name="releaseStockType">
                  <EnumSelect
                    :value="draft.releaseStockType ?? undefined"
                    :options="APS_NODE_RELEASE_STOCK_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('releaseStockType') || saving"
                    placeholder="请选择库存释放方式"
                    @update:value="draft.releaseStockType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('releaseStockType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('manualFinishFlag')" :xs="24" :md="6">
                <a-form-item label="手填完成数" name="manualFinishFlag">
                  <a-switch
                    :checked="draft.manualFinishFlag === 1"
                    :disabled="isFieldReadonly('manualFinishFlag') || saving"
                    @change="draft.manualFinishFlag = $event ? 1 : 0"
                  />
                  <p v-if="showNoEditTip('manualFinishFlag')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('orderClosedFlag')" :xs="24" :md="6">
                <a-form-item label="订单结案" name="orderClosedFlag">
                  <a-switch
                    :checked="draft.orderClosedFlag === 1"
                    :disabled="isFieldReadonly('orderClosedFlag') || saving"
                    @change="draft.orderClosedFlag = $event ? 1 : 0"
                  />
                  <p v-if="showNoEditTip('orderClosedFlag')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('mergeFlag')" :xs="24" :md="6">
                <a-form-item label="按款/单" name="mergeFlag">
                  <a-switch
                    :checked="draft.mergeFlag === 1"
                    :disabled="isFieldReadonly('mergeFlag') || saving"
                    @change="draft.mergeFlag = $event ? 1 : 0"
                  />
                  <p v-if="showNoEditTip('mergeFlag')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('byFinishQtyFlag')" :xs="24" :md="6">
                <a-form-item label="当前进度是否考虑完工数量" name="byFinishQtyFlag">
                  <a-switch
                    :checked="draft.byFinishQtyFlag === 1"
                    :disabled="isFieldReadonly('byFinishQtyFlag') || saving"
                    @change="draft.byFinishQtyFlag = $event ? 1 : 0"
                  />
                  <p v-if="showNoEditTip('byFinishQtyFlag')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('preciseTimeFlag')" :xs="24" :md="6">
                <a-form-item label="采集时分秒" name="preciseTimeFlag">
                  <a-switch
                    :checked="draft.preciseTimeFlag === 1"
                    :disabled="isFieldReadonly('preciseTimeFlag') || saving"
                    @change="draft.preciseTimeFlag = $event ? 1 : 0"
                  />
                  <p v-if="showNoEditTip('preciseTimeFlag')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <!-- 板块四：企业动态字段 -->
          <InlineFields
            v-if="!loadingDetail && !loadFailed"
            :unsaved="isPanelDirty"
            :disabled="formReadonly || saving || !!blocked"
          />
        </a-form>

        <!-- 只读审计信息 -->
        <ArchiveSummary v-if="open && !loadFailed && original && auditFields.length" :fields="auditFields" />
      </div>
    </a-spin>

    <template #footer="{ close: closePanel }">
      <div class="aps-node-form-footer">
        <a-space>
          <a-button :disabled="saving" @click="closePanel">{{ canSubmit ? '取消' : '关闭' }}</a-button>
          <a-button
            v-if="canSubmit"
            type="primary"
            :loading="saving"
            :disabled="!!blocked || loadFailed || loadingDetail || !extra.ready.value"
            data-design-button="保存"
            @click="handleSave"
          >
            保存
          </a-button>
        </a-space>
      </div>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { watch, computed, nextTick, onBeforeUnmount, ref } from 'vue';
  import type { FormInstance, Rule } from 'ant-design-vue/es/form';
  import { Modal, message } from 'ant-design-vue';
  import { apsNodeApi } from '/@/api/business/aps/node/node-api';
  import type { ApsNodeAddDTO, ApsNodeUpdateDTO, ApsNodeVO } from '/@/api/business/aps/node/node-model';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import PartnerReferenceSelect from '/@/components/business/partner/reference-select.vue';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import type { CommonSelectParams } from '/@/components/system/common-select/loaders';
  import {
    APS_EXCLUDED_ORDER_REPORT_CODE,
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
    APS_NODE_TERM_TYPE_OPTIONS,
    APS_NODE_TYPE_OPTIONS,
    APS_ORDER_REPORT_NODE_DICT,
    APS_SAMPLE_NODE_DICT,
    getApsNodeSourceRule,
    getSourceSwitchClearableFields,
  } from '/@/constants/business/aps/node/node-const';
  import { decimalControlValue, decimalInput, displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  defineOptions({ name: 'ApsNodeForm' });

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();

  const RESOURCE = 'apsNode';
  const userStore = useUserStore();

  type NodeEditableField =
    | 'name'
    | 'shortName'
    | 'externalId'
    | 'nodeType'
    | 'orderType'
    | 'sortOrder'
    | 'remark'
    | 'sourceType'
    | 'dateType'
    | 'dateSource'
    | 'termType'
    | 'materialSource'
    | 'mainMaterialFlag'
    | 'closeNeedQtyFlag'
    | 'processGroupType'
    | 'processGroupId'
    | 'sendType'
    | 'externalProcessId'
    | 'externalProcessIds'
    | 'processId'
    | 'processMatchType'
    | 'onlineFlag'
    | 'sendFactoryIds'
    | 'receiveFactoryIds'
    | 'belongFactoryIds'
    | 'materialCategoryIds'
    | 'reportNodeCode'
    | 'reachRate'
    | 'fullCapacityRate'
    | 'previousDayRate'
    | 'finishPercentType'
    | 'qtySource'
    | 'actualRateType'
    | 'handoverQtyType'
    | 'manualFinishFlag'
    | 'orderClosedFlag'
    | 'mergeFlag'
    | 'byFinishQtyFlag'
    | 'preciseTimeFlag'
    | 'releaseStockType';

  const EDITABLE_FIELDS: NodeEditableField[] = [
    'name',
    'shortName',
    'externalId',
    'nodeType',
    'orderType',
    'sortOrder',
    'remark',
    'sourceType',
    'dateType',
    'dateSource',
    'termType',
    'materialSource',
    'mainMaterialFlag',
    'closeNeedQtyFlag',
    'processGroupType',
    'processGroupId',
    'sendType',
    'externalProcessId',
    'externalProcessIds',
    'processId',
    'processMatchType',
    'onlineFlag',
    'sendFactoryIds',
    'receiveFactoryIds',
    'belongFactoryIds',
    'materialCategoryIds',
    'reportNodeCode',
    'reachRate',
    'fullCapacityRate',
    'previousDayRate',
    'finishPercentType',
    'qtySource',
    'actualRateType',
    'handoverQtyType',
    'manualFinishFlag',
    'orderClosedFlag',
    'mergeFlag',
    'byFinishQtyFlag',
    'preciseTimeFlag',
    'releaseStockType',
  ];

  const INT_FIELDS = new Set<NodeEditableField>([
    'externalId',
    'nodeType',
    'orderType',
    'sortOrder',
    'sourceType',
    'dateType',
    'dateSource',
    'termType',
    'materialSource',
    'mainMaterialFlag',
    'closeNeedQtyFlag',
    'processGroupType',
    'sendType',
    'processMatchType',
    'onlineFlag',
    'finishPercentType',
    'qtySource',
    'actualRateType',
    'handoverQtyType',
    'manualFinishFlag',
    'orderClosedFlag',
    'mergeFlag',
    'byFinishQtyFlag',
    'preciseTimeFlag',
    'releaseStockType',
  ]);

  const DECIMAL_FIELDS = new Set<NodeEditableField>(['reachRate', 'fullCapacityRate', 'previousDayRate']);
  const ARRAY_ID_FIELDS = new Set<NodeEditableField>([
    'externalProcessIds',
    'sendFactoryIds',
    'receiveFactoryIds',
    'belongFactoryIds',
    'materialCategoryIds',
  ]);

  const CHANGE_LABELS: Record<string, string> = {
    name: '节点名称',
    shortName: '简称',
    externalId: '外部ID',
    nodeType: '节点类型',
    orderType: '适用订单类型',
    sortOrder: '序号',
    remark: '备注',
    sourceType: '数据来源',
    dateType: '日期类型',
    dateSource: '日期来源',
    termType: '期限类型',
    materialSource: '物料来源',
    mainMaterialFlag: '主料或全部',
    closeNeedQtyFlag: '结案取需求数',
    processGroupType: '工序组类型',
    processGroupId: '工序组',
    sendType: '交接点',
    externalProcessId: '单选加工工序',
    externalProcessIds: '多选加工工序',
    processId: '生产工序',
    processMatchType: '生产工序匹配方式',
    onlineFlag: '上线工序',
    sendFactoryIds: '发出部门',
    receiveFactoryIds: '接收部门',
    belongFactoryIds: '归属部门',
    materialCategoryIds: '物料分类',
    reportNodeCode: '订单或样板节点',
    reachRate: '达成率%',
    fullCapacityRate: '产能全算',
    previousDayRate: '产能算前一天',
    finishPercentType: '实际完成率类型',
    qtySource: '数量来源',
    actualRateType: '实际达成率类型',
    handoverQtyType: '交接数量口径',
    manualFinishFlag: '手填完成数',
    orderClosedFlag: '订单结案',
    mergeFlag: '按款/单',
    byFinishQtyFlag: '当前进度是否考虑完工数量',
    preciseTimeFlag: '采集时分秒',
    releaseStockType: '库存释放方式',
  };

  interface NodeFormDraft {
    name?: string | null;
    shortName?: string | null;
    externalId?: number | null;
    nodeType?: number | null;
    orderType?: number | null;
    sortOrder?: number | null;
    remark?: string | null;
    sourceType?: number | null;
    dateType?: number | null;
    dateSource?: number | null;
    termType?: number | null;
    materialSource?: number | null;
    mainMaterialFlag?: number | null;
    closeNeedQtyFlag?: number | null;
    processGroupType?: number | null;
    processGroupId?: Id | null;
    sendType?: number | null;
    externalProcessId?: Id | null;
    externalProcessIds?: Id[];
    processId?: Id | null;
    processMatchType?: number | null;
    onlineFlag?: number | null;
    sendFactoryIds?: Id[];
    receiveFactoryIds?: Id[];
    belongFactoryIds?: Id[];
    materialCategoryIds?: Id[];
    reportNodeCode?: string | null;
    reachRate?: string | null;
    fullCapacityRate?: string | null;
    previousDayRate?: string | null;
    finishPercentType?: number | null;
    qtySource?: number | null;
    actualRateType?: number | null;
    handoverQtyType?: number | null;
    manualFinishFlag?: number | null;
    orderClosedFlag?: number | null;
    mergeFlag?: number | null;
    byFinishQtyFlag?: number | null;
    preciseTimeFlag?: number | null;
    releaseStockType?: number | null;
  }

  const panelRef = ref<InstanceType<typeof RecordPanel>>();
  const formRef = ref<FormInstance>();
  const open = ref(false);
  const loadingDetail = ref(false);
  const loadFailed = ref(false);
  const saving = ref(false);
  const blocked = ref('');
  const extra = useInlineFields('apsNode');
  const original = ref<ApsNodeVO | null>(null);
  const draft = ref<NodeFormDraft>({});

  let mounted = true;
  let openSeq = 0;

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canCreatePerm = computed(() => userStore.hasPermission('aps:node:add'));
  const canUpdatePerm = computed(() => userStore.hasPermission('aps:node:update'));

  function isWritableField(field: NodeEditableField): boolean {
    if (original.value && !canUpdatePerm.value) return false;
    if (!original.value && !canCreatePerm.value) return false;
    return canView(field) && canEdit(field);
  }

  const canSubmit = computed(() => {
    if (original.value) {
      return canUpdatePerm.value && (extra.writable.value || EDITABLE_FIELDS.some((field) => isWritableField(field)));
    }
    return canCreatePerm.value && EDITABLE_FIELDS.some((field) => isWritableField(field));
  });

  const formReadonly = computed(() => !canSubmit.value);

  function isFieldReadonly(field: NodeEditableField): boolean {
    return formReadonly.value || !isWritableField(field);
  }

  function showNoEditTip(field: NodeEditableField): boolean {
    return canView(field) && !canEdit(field);
  }

  /** 当前数据来源驱动的条件规则元数据 */
  const sourceRule = computed(() => getApsNodeSourceRule(draft.value.sourceType));

  /** 日期类型选项（仅生产订单 23 开放 6 明细日期） */
  const availableDateTypeOptions = computed(() =>
    sourceRule.value.supportsDetailDateType
      ? APS_NODE_DATE_TYPE_OPTIONS
      : APS_NODE_DATE_TYPE_OPTIONS.filter((opt) => opt.value !== 6)
  );

  /** 日期来源选项（按当前 53 种数据来源允许集合过滤） */
  const availableDateSourceOptions = computed(() => {
    const allowed = new Set(sourceRule.value.allowedDateSources);
    return APS_NODE_DATE_SOURCE_OPTIONS.filter((opt) => allowed.has(opt.value));
  });

  /** 是否显示单选加工工序 */
  const isSingleExternalProcess = computed(
    () =>
      sourceRule.value.externalProcessMode === 'SINGLE_HANDOVER_2_4' ||
      sourceRule.value.externalProcessMode === 'SINGLE_FABRIC_6' ||
      sourceRule.value.externalProcessMode === 'SINGLE_ANY'
  );

  /** 单选加工工序远程下拉查询参数 */
  const singleExternalProcessParams = computed<CommonSelectParams>(() => {
    if (sourceRule.value.externalProcessMode === 'SINGLE_HANDOVER_2_4') {
      return { onlyEnabled: true, handoverPoints: [2, 4] };
    }
    if (sourceRule.value.externalProcessMode === 'SINGLE_FABRIC_6') {
      return { onlyEnabled: true, outsourceType: 6 };
    }
    return { onlyEnabled: true };
  });

  function buildLabelMap(ids?: Id[] | null, names?: string[] | null): Record<Id, string> {
    const map: Record<Id, string> = {};
    if (!ids?.length || !names?.length) return map;
    for (let i = 0; i < ids.length; i += 1) {
      if (ids[i] && names[i]) map[ids[i]] = names[i];
    }
    return map;
  }

  const historicalProcessGroupLabels = computed<Record<Id, string>>(() =>
    original.value?.processGroupId && original.value.processGroupName
      ? { [original.value.processGroupId]: original.value.processGroupName }
      : {}
  );

  const historicalProcessLabels = computed<Record<Id, string>>(() => {
    if (!original.value?.processId) return {};
    const label = [original.value.processCode, original.value.processName].filter(Boolean).join(' · ');
    return label ? { [original.value.processId]: label } : {};
  });

  const historicalSingleOutsourceLabels = computed<Record<Id, string>>(() =>
    original.value?.externalProcessId && original.value.externalProcessName
      ? { [original.value.externalProcessId]: original.value.externalProcessName }
      : {}
  );

  const historicalMultiOutsourceLabels = computed<Record<Id, string>>(() =>
    buildLabelMap(original.value?.externalProcessIds, original.value?.externalProcessNames)
  );

  const historicalSendFactoryLabels = computed<Record<Id, string>>(() =>
    buildLabelMap(original.value?.sendFactoryIds, original.value?.sendFactoryNames)
  );

  const historicalReceiveFactoryLabels = computed<Record<Id, string>>(() =>
    buildLabelMap(original.value?.receiveFactoryIds, original.value?.receiveFactoryNames)
  );

  const historicalBelongFactoryLabels = computed<Record<Id, string>>(() =>
    buildLabelMap(original.value?.belongFactoryIds, original.value?.belongFactoryNames)
  );

  const nameRules = computed<Rule[]>(() => {
    if (isFieldReadonly('name')) return [];
    return [{ required: true, whitespace: true, message: '请输入生产节点名称' }];
  });

  const reachRateRules = computed<Rule[]>(() => {
    if (isFieldReadonly('reachRate')) return [];
    return [
      {
        validator: async (_rule, value) => {
          if (value === null || value === undefined || value === '') return;
          const text = displayDecimal(value);
          if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(text)) {
            throw new Error('达成率须为 0～100 且最多保留 2 位小数');
          }
          const num = Number(text);
          if (!Number.isFinite(num) || num < 0 || num > 100) {
            throw new Error('达成率必须在 0 至 100 之间');
          }
        },
      },
    ];
  });

  const capacityRateRules = computed<Rule[]>(() => [
    {
      validator: async (_rule, value) => {
        if (value === null || value === undefined || value === '') return;
        const text = displayDecimal(value);
        if (!/^\d{1,4}(?:\.\d{1,4})?$/.test(text)) {
          throw new Error('占比须为非负小数且最多保留 4 位小数');
        }
      },
    },
  ]);

  const panelTitle = computed(() => {
    if (!original.value) return '新建生产节点';
    const label = canView('name') ? original.value.name : '';
    return label ? `生产节点详情 - ${label}` : '生产节点详情';
  });

  const auditFields = computed(() => {
    const rec = original.value;
    if (!rec) return [];
    const items: Array<{ key: string; title: string; text: string }> = [];
    if (canView('createBy')) {
      const idSuffix = userStore.administratorFlag && rec.createBy && rec.createBy !== '0' ? `（ID ${rec.createBy}）` : '';
      items.push({ key: 'createBy', title: '创建人', text: `${rec.createByName || '—'}${idSuffix}` });
    }
    if (canView('createTime')) {
      items.push({ key: 'createTime', title: '创建时间', text: rec.createTime || '—' });
    }
    if (canView('updateBy')) {
      const idSuffix = userStore.administratorFlag && rec.updateBy && rec.updateBy !== '0' ? `（ID ${rec.updateBy}）` : '';
      items.push({ key: 'updateBy', title: '更新人', text: `${rec.updateByName || '—'}${idSuffix}` });
    }
    if (canView('updateTime')) {
      items.push({ key: 'updateTime', title: '更新时间', text: rec.updateTime || '—' });
    }
    return items;
  });

  const trackedDraft = computed(() => draft.value);

  /** 处理来源切换：先列出待清除项，缺任一清除权则拒绝；有待清除项时弹窗确认，取消保留原值 */
  function handleSourceTypeChange(nextRaw: number | undefined) {
    const nextSource = nextRaw ?? null;
    const oldSource = draft.value.sourceType ?? null;
    if (oldSource === nextSource) return;

    const clearItems = getSourceSwitchClearableFields(oldSource, nextSource, draft.value);
    if (!clearItems.length) {
      applySourceType(nextSource, []);
      return;
    }

    const denied = clearItems.filter((item) => !isWritableField(item.field as NodeEditableField));
    if (denied.length) {
      message.warning(`缺少以下待清除字段的修改权限，无法切换数据来源：${denied.map((item) => item.label).join('、')}`);
      return;
    }

    Modal.confirm({
      title: '切换数据来源将清除不适用条件',
      content: `以下已填项不适用于新数据来源，确认切换后将被清除：${clearItems.map((item) => item.label).join('、')}。是否继续？`,
      okText: '确认切换',
      cancelText: '取消',
      onOk: () => {
        applySourceType(nextSource, clearItems);
      },
    });
  }

  function applySourceType(nextSource: number | null, clearItems: ReturnType<typeof getSourceSwitchClearableFields>) {
    const nextDraft: Record<string, unknown> = { ...draft.value, sourceType: nextSource };
    for (const item of clearItems) {
      nextDraft[item.field] = Array.isArray(item.clearedValue) ? [...item.clearedValue] : item.clearedValue;
    }
    const nextRule = getApsNodeSourceRule(nextSource);
    if (nextRule.supportsMainMaterial && nextDraft.mainMaterialFlag == null && isWritableField('mainMaterialFlag')) {
      nextDraft.mainMaterialFlag = 0;
    }
    if (nextRule.supportsCloseNeedQty && nextDraft.closeNeedQtyFlag == null && isWritableField('closeNeedQtyFlag')) {
      nextDraft.closeNeedQtyFlag = 0;
    }
    if (nextRule.supportsQtySource && nextDraft.qtySource == null && isWritableField('qtySource')) {
      nextDraft.qtySource = 0;
    }
    draft.value = nextDraft as NodeFormDraft;
  }

  /** 来源 3 下上线工序与指定生产工序互斥处理 */
  function handleOnlineFlagChange(checked: boolean) {
    if (checked && draft.value.processId) {
      if (!isWritableField('processId')) {
        message.warning('当前已指定生产工序且无生产工序修改权限，不能开启上线工序');
        return;
      }
      draft.value.processId = null;
    }
    draft.value.onlineFlag = checked ? 1 : 0;
  }

  function setOptionalId(field: 'processGroupId' | 'externalProcessId', value: unknown) {
    draft.value[field] = typeof value === 'string' && value ? value : null;
  }

  function setIdList(field: 'externalProcessIds', value: unknown) {
    draft.value[field] = Array.isArray(value) ? value.map((item) => String(item)) : [];
  }

  function setReportNodeCode(value: unknown) {
    draft.value.reportNodeCode = typeof value === 'string' && value ? value : null;
  }

  function handleProcessIdChange(raw: unknown) {
    const nextId = typeof raw === 'string' && raw ? raw : null;
    if (nextId && sourceRule.value.supportsProduceRecordExtra && draft.value.onlineFlag === 1) {
      if (!isWritableField('onlineFlag')) {
        message.warning('当前已启用上线工序且无上线工序修改权限，不能指定生产工序');
        return;
      }
      draft.value.onlineFlag = 0;
    }
    draft.value.processId = nextId;
    if (nextId && draft.value.processMatchType == null && isWritableField('processMatchType')) {
      draft.value.processMatchType = 0;
    }
  }

  function normalizeDecimalInput(raw: string | number | null | undefined): string | null {
    if (raw === null || raw === undefined || raw === '') return null;
    const text = String(raw).trim();
    return text === '' ? null : text;
  }

  function normalizeText(raw: unknown): string | null {
    if (raw === null || raw === undefined) return null;
    const text = String(raw).trim();
    return text === '' ? null : text;
  }

  function normalizeInt(raw: unknown): number | null {
    if (raw === null || raw === undefined || raw === '') return null;
    const num = Number(raw);
    return Number.isFinite(num) ? Math.trunc(num) : null;
  }

  function normalizeDecimalForCompare(raw: unknown): string | null {
    if (raw === null || raw === undefined || raw === '') return null;
    const text = String(raw).trim();
    return text === '' ? null : displayDecimal(text);
  }

  function normalizeIdArray(raw: unknown): Id[] {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<Id>();
    const out: Id[] = [];
    for (const item of raw) {
      const id = String(item ?? '').trim();
      if (id && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function normalizeFieldValue(field: NodeEditableField, raw: unknown): unknown {
    if (INT_FIELDS.has(field)) return normalizeInt(raw);
    if (DECIMAL_FIELDS.has(field)) return normalizeDecimalInput(raw as string | number | null | undefined);
    if (ARRAY_ID_FIELDS.has(field)) return normalizeIdArray(raw);
    return normalizeText(raw);
  }

  function isFieldChanged(field: NodeEditableField): boolean {
    if (!original.value) return true;
    const rawLeft = draft.value[field];
    const rawRight = (original.value as unknown as Record<string, unknown>)[field];
    if (ARRAY_ID_FIELDS.has(field)) {
      const left = normalizeIdArray(rawLeft);
      const right = normalizeIdArray(rawRight);
      return left.length !== right.length || left.some((id, idx) => id !== right[idx]);
    }
    if (DECIMAL_FIELDS.has(field)) {
      return normalizeDecimalForCompare(rawLeft) !== normalizeDecimalForCompare(rawRight);
    }
    return normalizeFieldValue(field, rawLeft) !== normalizeFieldValue(field, rawRight);
  }

  function buildCreateDefaults(): NodeFormDraft {
    const next: NodeFormDraft = {
      externalProcessIds: [],
      sendFactoryIds: [],
      receiveFactoryIds: [],
      belongFactoryIds: [],
      materialCategoryIds: [],
    };
    if (canView('dateType') && canEdit('dateType')) next.dateType = 2;
    if (canView('finishPercentType') && canEdit('finishPercentType')) next.finishPercentType = 0;
    for (const flagField of [
      'onlineFlag',
      'manualFinishFlag',
      'orderClosedFlag',
      'mergeFlag',
      'byFinishQtyFlag',
      'preciseTimeFlag',
    ] as const) {
      if (canView(flagField) && canEdit(flagField)) next[flagField] = 0;
    }
    return next;
  }

  function hydrateFromDetail(detail: ApsNodeVO) {
    original.value = detail;
    draft.value = {
      name: detail.name ?? null,
      shortName: detail.shortName ?? null,
      externalId: detail.externalId ?? null,
      nodeType: detail.nodeType ?? null,
      orderType: detail.orderType ?? null,
      sortOrder: detail.sortOrder ?? null,
      remark: detail.remark ?? null,
      sourceType: detail.sourceType ?? null,
      dateType: detail.dateType ?? null,
      dateSource: detail.dateSource ?? null,
      termType: detail.termType ?? null,
      materialSource: detail.materialSource ?? null,
      mainMaterialFlag: detail.mainMaterialFlag ?? null,
      closeNeedQtyFlag: detail.closeNeedQtyFlag ?? null,
      processGroupType: detail.processGroupType ?? null,
      processGroupId: detail.processGroupId ?? null,
      sendType: detail.sendType ?? null,
      externalProcessId: detail.externalProcessId ?? null,
      externalProcessIds: normalizeIdArray(detail.externalProcessIds),
      processId: detail.processId ?? null,
      processMatchType: detail.processMatchType ?? null,
      onlineFlag: detail.onlineFlag ?? 0,
      sendFactoryIds: normalizeIdArray(detail.sendFactoryIds),
      receiveFactoryIds: normalizeIdArray(detail.receiveFactoryIds),
      belongFactoryIds: normalizeIdArray(detail.belongFactoryIds),
      materialCategoryIds: normalizeIdArray(detail.materialCategoryIds),
      reportNodeCode: detail.reportNodeCode ?? null,
      reachRate: detail.reachRate ?? null,
      fullCapacityRate: detail.fullCapacityRate ?? null,
      previousDayRate: detail.previousDayRate ?? null,
      finishPercentType: detail.finishPercentType ?? null,
      qtySource: detail.qtySource ?? null,
      actualRateType: detail.actualRateType ?? null,
      handoverQtyType: detail.handoverQtyType ?? null,
      manualFinishFlag: detail.manualFinishFlag ?? 0,
      orderClosedFlag: detail.orderClosedFlag ?? 0,
      mergeFlag: detail.mergeFlag ?? 0,
      byFinishQtyFlag: detail.byFinishQtyFlag ?? 0,
      preciseTimeFlag: detail.preciseTimeFlag ?? 0,
      releaseStockType: detail.releaseStockType ?? null,
    };
  }

  function buildCreatePayload(): ApsNodeAddDTO {
    const payload: Record<string, unknown> = {};
    for (const field of EDITABLE_FIELDS) {
      if (!isWritableField(field)) continue;
      const val = normalizeFieldValue(field, draft.value[field]);
      if (ARRAY_ID_FIELDS.has(field)) {
        if ((val as Id[]).length > 0) payload[field] = val;
      } else if (val !== null && val !== undefined) {
        payload[field] = val;
      }
    }
    const attached = extra.attach(payload as ApsNodeAddDTO);
    const rev = extra.design.schema.value?.revision;
    if (rev !== undefined) {
      attached.designRevision = rev;
    }
    return attached;
  }

  function buildUpdatePayload(): { payload: ApsNodeUpdateDTO; hasChange: boolean } {
    const base = original.value!;
    const payload: Record<string, unknown> = { id: base.id, version: base.version };
    let hasChange = false;
    for (const field of EDITABLE_FIELDS) {
      if (!isWritableField(field)) continue;
      if (isFieldChanged(field)) {
        payload[field] = normalizeFieldValue(field, draft.value[field]);
        hasChange = true;
      }
    }
    const attached = extra.attach(payload as unknown as ApsNodeUpdateDTO);
    const rev = extra.design.schema.value?.revision;
    if (rev !== undefined) {
      attached.designRevision = rev;
    }
    return { payload: attached, hasChange };
  }

  const mainDirty = computed(() => {
    if (!open.value || loadFailed.value || loadingDetail.value) return false;
    if (!original.value) {
      const defaults = buildCreateDefaults();
      return EDITABLE_FIELDS.some((field) => {
        if (!isWritableField(field)) return false;
        const left = normalizeFieldValue(field, draft.value[field]);
        const right = normalizeFieldValue(field, defaults[field]);
        if (ARRAY_ID_FIELDS.has(field)) {
          return (left as Id[]).length !== (right as Id[]).length;
        }
        return left !== right;
      });
    }
    return EDITABLE_FIELDS.some((field) => isWritableField(field) && isFieldChanged(field));
  });

  const isPanelDirty = computed(() => mainDirty.value || (open.value && extra.dirty.value));

  async function showCreate() {
    if (!canCreatePerm.value) {
      message.warning('无生产节点新建权限');
      return;
    }
    if (!canView('name') || !canEdit('name')) {
      message.warning('缺少必填字段「节点名称」的修改权限，无法新建生产节点');
      return;
    }
    openSeq += 1;
    blocked.value = '';
    loadFailed.value = false;
    original.value = null;
    draft.value = buildCreateDefaults();
    open.value = true;
    await extra.load(undefined, undefined);
    await nextTick();
    panelRef.value?.resetChanges?.();
  }

  async function showDetail(id: Id) {
    const seq = ++openSeq;
    const session = captureSession();
    blocked.value = '';
    loadFailed.value = false;
    open.value = true;
    loadingDetail.value = true;
    try {
      const res = await apsNodeApi.queryDetail(id);
      if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
      hydrateFromDetail(res.data);
      await extra.load(id, original.value?.version);
      if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
      await nextTick();
      panelRef.value?.resetChanges?.();
    } catch (error) {
      if (!mounted || seq !== openSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      loadFailed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === openSeq) loadingDetail.value = false;
    }
  }

  async function refreshSaved(id: Id | undefined, current: () => boolean, restore?: () => Promise<void>) {
    try {
      if (!id || !userStore.hasPermission('aps:node:query')) throw new Error('无法回读已保存记录');
      const { data: detail } = await apsNodeApi.queryDetail(id);
      if (!current()) return false;
      if (detail?.id !== id || detail.version == null || !userStore.hasPermission('aps:node:query')) throw new Error('记录已不可用');
      hydrateFromDetail(detail);
      await extra.load(id, detail.version, false, undefined, undefined, true);
      if (!current()) return false;
      if (!extra.ready.value || extra.problem.value) throw new Error('扩展资料不可用');
      await nextTick();
      if (!current()) return false;
      formRef.value?.clearValidate?.();
      panelRef.value?.resetChanges?.();
      await restore?.();
      return current();
    } catch {
      if (current()) {
        loadFailed.value = true;
        blocked.value = '生产节点已保存，暂时无法读取最新记录。请关闭后从列表重新打开。';
      }
      return false;
    } finally {
      if (current()) emit('reloadList', id);
    }
  }
  async function handleSave(): Promise<boolean> {
    if (!open.value || loadFailed.value || saving.value || formReadonly.value || !!blocked.value) return false;
    // 防连点：在校验开始前立即锁定，finally 释放
    saving.value = true;
    const session = captureSession();
    const seq = openSeq;
    const current = () => mounted && open.value && seq === openSeq && isCurrentSession(session);
    const restore = panelRef.value?.captureScroll?.();
    try {
      if (!extra.validate()) return false;
      const onlyExtra = !!original.value && extra.dirty.value && !mainDirty.value;
      if (!onlyExtra) await formRef.value?.validate();

      if (!current() || !canSubmit.value) return false;
      if (!original.value) {
        const payload = buildCreatePayload();
        const res = await apsNodeApi.create(payload);
        if (!current()) return false;
        message.success('生产节点新建成功');
        return await refreshSaved(res.data, current, restore);
      }

      const { payload, hasChange } = buildUpdatePayload();
      if (!hasChange && !extra.dirty.value) {
        message.info('当前没有未保存的修改');
        return true;
      }
      // 生产节点禁止走通用 /values 写入，纯动态字段与主字段改动统一经主档案更新接口提交
      await apsNodeApi.update(payload);
      if (!current()) return false;
      message.success('生产节点保存成功');
      return await refreshSaved(payload.id, current, restore);
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return false;
      if (error && typeof error === 'object' && 'errorFields' in error) return false;
      errorReporter.captureError(error);
      const { code, msg } = readSaveFailure(error);
      if (!code || code === 30004) {
        blocked.value = '请求结果未知，请刷新列表核对后再操作';
      } else if (code === 30038 || code === 30002 || code === 30005) {
        blocked.value = msg || '生产节点数据或权限已发生变化，请关闭窗口后刷新核对';
      }
      return false;
    } finally {
      if (mounted) saving.value = false;
    }
  }

  async function requestClose(): Promise<boolean> {
    if (!open.value) return true;
    if (saving.value || loadingDetail.value) return false;
    if (panelRef.value) return panelRef.value.requestClose();
    close();
    return true;
  }

  function close() {
    openSeq += 1;
    open.value = false;
    blocked.value = '';
    loadFailed.value = false;
    original.value = null;
    draft.value = {};
  }

  watch([() => userStore.loginStamp, () => userStore.permissionVersion, () => userStore.fieldPermissionMap], () => {
    if (open.value) close();
  });
  onBeforeUnmount(() => {
    mounted = false;
    openSeq += 1;
  });

  defineExpose({
    open,
    saving,
    draft,
    original,
    sourceRule,
    showCreate,
    showDetail,
    handleSourceTypeChange,
    handleOnlineFlagChange,
    handleProcessIdChange,
    handleSave,
    requestClose,
    close,
  });
</script>

<style scoped lang="less">
  .aps-node-form-body {
    display: flex;
    flex-direction: column;
    gap: var(--record-section-gap, 16px);
  }
  .form-section-card {
    background: var(--di-surface, #fff);
    border: 1px solid var(--di-line, #f0f0f0);
    border-radius: 8px;
    padding: 16px 16px 4px;
  }
  .form-section-title {
    font-size: 14px;
    font-weight: 600;
    margin-bottom: 12px;
    color: var(--di-text);
  }
  .field-readonly-tip {
    margin: 4px 0 0;
    font-size: 12px;
    line-height: 1.4;
    color: var(--record-danger, #ff4d4f);
  }
  .field-helper-tip {
    margin-left: 8px;
    font-size: 12px;
    color: var(--di-text-secondary, #8c8c8c);
  }
  .aps-node-form-footer {
    width: 100%;
    display: flex;
    justify-content: flex-start;
  }
</style>
