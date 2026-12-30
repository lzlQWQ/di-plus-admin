<!--
  * 工序档案新建、复制与详情编辑面板（51 项开放字段分板块承载、DecimalNumber 高精度、打单价联动、18 项标志位、已审核锁定与只读变更记录）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <RecordPanel
    ref="panelRef"
    :open="open"
    :draft="trackedDraft"
    :change-labels="CHANGE_LABELS"
    :tracking-ready="open && !loadingDetail"
    :save-changes="canSubmit && !blocked && !savedNotice ? handleSave : undefined"
    :title="savedNotice ? '工序档案' : panelTitle"
    :navigation="original && original.id === navigation?.recordKey ? navigation : undefined"
    :dirty="!savedNotice && isPanelDirty"
    :busy="saving || loadingDetail"
    @close="close"
  >
    <template v-if="savedId && canQueryLogs" #extra>
      <a-button :disabled="saving" @click="openLogPanel">
        <template #icon><HistoryOutlined /></template>
        变更记录
      </a-button>
    </template>

    <a-spin :spinning="loadingDetail">
      <div class="process-form-body">
        <a-alert v-if="blocked || savedNotice" type="warning" show-icon :message="savedNotice || blocked" />
        <a-alert v-else-if="isAuditedLocked" type="warning" show-icon message="该工序档案已审核锁定，不可编辑，请先撤销审核后再修改" />
        <a-alert v-if="loadFailed" type="error" show-icon message="工序档案详情加载失败，请关闭重试或刷新列表" />

        <a-form
          v-if="open && !loadFailed && !savedNotice"
          ref="formRef"
          :model="draft"
          layout="vertical"
          :disabled="saving || formReadonly || !!blocked"
          class="process-form"
        >
          <!-- 板块一：基础资料与归属关联 -->
          <div class="form-section-card">
            <div class="form-section-title">基础资料与归属关联</div>
            <a-row :gutter="16">
              <a-col v-if="canView('categoryId')" :xs="24" :md="8">
                <a-form-item label="所属分类" name="categoryId" :rules="categoryRules">
                  <a-tree-select
                    v-if="canQueryCategory"
                    v-model:value="draft.categoryId"
                    :tree-data="categoryTreeOptions"
                    v-bind="treeScrollProps(categoryTreeOptions)"
                    :disabled="isFieldReadonly('categoryId') || saving"
                    tree-default-expand-all
                    show-search
                    tree-node-filter-prop="title"
                    placeholder="请选择所属分类"
                    style="width: 100%"
                    @dropdown-visible-change="categoryHint.dropdown"
                  >
                    <template #title="{ title, value }">{{ title }}<ReferenceLabel :detail="categoryHint.text(value)" /></template>
                  </a-tree-select>
                  <div v-else class="readonly-field-box">{{ original?.categoryName || '—' }}</div>
                  <ReferenceLabel :detail="categoryHint.selection()" />
                  <p v-if="showNoEditTip('categoryId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('groupId')" :xs="24" :md="8">
                <a-form-item label="所属工序组" name="groupId" :rules="groupRules">
                  <CommonSelect
                    v-if="canQueryGroup"
                    v-model:value="draft.groupId"
                    type="processGroup"
                    :disabled="isFieldReadonly('groupId') || saving"
                    placeholder="请选择所属工序组"
                  />
                  <div v-else class="readonly-field-box">{{ original?.groupName || '—' }}</div>
                  <p v-if="showNoEditTip('groupId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('code')" :xs="24" :md="8">
                <a-form-item label="编码" name="code" :rules="codeRules">
                  <a-input
                    v-model:value="draft.code"
                    :disabled="isCodeDisabled || saving"
                    :maxlength="64"
                    allow-clear
                    :placeholder="original ? '请输入工序编码' : '留空由系统自动生成 PO 编号，也可输入旧编码'"
                  />
                  <p v-if="codeReadonlyTip" class="field-readonly-tip">{{ codeReadonlyTip }}</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('name')" :xs="24" :md="12">
                <a-form-item label="名称" name="name" :rules="nameRules">
                  <a-input v-model:value="draft.name" :disabled="isFieldReadonly('name') || saving" :maxlength="200" allow-clear placeholder="请输入工序名称" />
                  <p v-if="showNoEditTip('name')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('operationMark')" :xs="24" :md="6">
                <a-form-item label="工序代码" name="operationMark">
                  <a-input v-model:value="draft.operationMark" :disabled="isFieldReadonly('operationMark') || saving" :maxlength="50" allow-clear />
                  <p v-if="showNoEditTip('operationMark')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('sortOrder')" :xs="24" :md="6">
                <a-form-item label="排序号" name="sortOrder">
                  <a-input-number
                    v-model:value="draft.sortOrder"
                    :disabled="isFieldReadonly('sortOrder') || saving"
                    :min="0"
                    :max="2147483647"
                    :precision="0"
                    placeholder="留空追加末尾"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('sortOrder')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('preOperationId')" :xs="24" :md="12">
                <a-form-item label="前置工序" name="preOperationId">
                  <CommonSelect
                    v-model:value="draft.preOperationId"
                    type="processOperation"
                    :params="preOpParams"
                    :exclude-values="original ? [original.id] : []"
                    :disabled="isFieldReadonly('preOperationId') || saving"
                    placeholder="请选择前置工序"
                  />
                  <p v-if="showNoEditTip('preOperationId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('partIds')" :xs="24" :md="12">
                <a-form-item label="关联部位（按选择顺序保存）" name="partIds">
                  <CommonSelect
                    v-if="canQueryPart"
                    type="processPart"
                    multiple
                    :params="{ onlyEnabled: true }"
                    :value="activeSelectedPartIds"
                    :disabled="isFieldReadonly('partIds') || saving"
                    placeholder="请选择关联部位"
                    @update:value="handlePartsChange"
                  />
                  <div v-else class="readonly-field-box">{{ formatOriginalParts }}</div>
                  <div v-if="disabledPartItems.length" class="disabled-ref-tags">
                    <span class="disabled-ref-label">历史已停用部位：</span>
                    <a-tag
                      v-for="item in disabledPartItems"
                      :key="item.id"
                      :closable="!isFieldReadonly('partIds') && !saving"
                      @close="handleRemoveDisabledPart(item.id)"
                    >
                      {{ formatPartItemLabel(item) }}（已停用）<ReferenceLabel :detail="partHistory.text(item.id)" />
                    </a-tag>
                  </div>
                  <p v-if="showNoEditTip('partIds')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('remark')" :xs="24">
                <a-form-item label="备注" name="remark">
                  <a-textarea
                    v-model:value="draft.remark"
                    :disabled="isFieldReadonly('remark') || saving"
                    :maxlength="255"
                    :rows="2"
                    show-count
                    placeholder="请输入备注"
                  />
                  <p v-if="showNoEditTip('remark')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <!-- 板块二：工价与工时（高精度字符串） -->
          <div v-if="hasVisiblePriceField" class="form-section-card">
            <div class="form-section-title">工价与工时</div>
            <a-row :gutter="16">
              <a-col v-if="canView('benchmarkPrice')" :xs="24" :md="8">
                <a-form-item label="基准单价" name="benchmarkPrice">
                  <DecimalNumber
                    v-model:value="draft.benchmarkPrice"
                    :disabled="isFieldReadonly('benchmarkPrice') || saving"
                    :min="0"
                    :precision="4"
                    style="width: 100%"
                    placeholder="请输入基准单价"
                  />
                  <p v-if="showNoEditTip('benchmarkPrice')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('workHours')" :xs="24" :md="8">
                <a-form-item label="工时" name="workHours">
                  <DecimalNumber
                    v-model:value="draft.workHours"
                    :disabled="isFieldReadonly('workHours') || saving"
                    :min="0"
                    :precision="6"
                    style="width: 100%"
                    placeholder="请输入工时"
                  />
                  <p v-if="showNoEditTip('workHours')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('operationPrice')" :xs="24" :md="8">
                <a-form-item label="工序单价（基准单价 × 工时，只读）">
                  <a-input :value="displayOperationPrice" disabled />
                </a-form-item>
              </a-col>

              <a-col v-if="canView('price')" :xs="24" :md="8">
                <a-form-item label="工价" name="price">
                  <DecimalNumber
                    :value="draft.price"
                    :disabled="isFieldReadonly('price') || saving"
                    :min="0"
                    :precision="4"
                    style="width: 100%"
                    placeholder="请输入工价（联动建议打单价）"
                    @update:value="handlePriceChange"
                  />
                  <p v-if="showNoEditTip('price')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('dozenPrice')" :xs="24" :md="8">
                <a-form-item label="打单价（12件）" name="dozenPrice">
                  <DecimalNumber
                    v-model:value="draft.dozenPrice"
                    :disabled="isFieldReadonly('dozenPrice') || saving"
                    :min="0"
                    :precision="2"
                    style="width: 100%"
                    placeholder="录入工价时自动建议工价 × 12"
                  />
                  <p v-if="showNoEditTip('dozenPrice')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('inputPriceType')" :xs="24" :md="8">
                <a-form-item label="工价录入方式" name="inputPriceType">
                  <EnumSelect
                    :value="draft.inputPriceType ?? undefined"
                    enum-name="PROCESS_INPUT_PRICE_TYPE_ENUM"
                    :options="PROCESS_INPUT_PRICE_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('inputPriceType') || saving"
                    placeholder="请选择工价录入方式"
                    @update:value="draft.inputPriceType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('inputPriceType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <!-- 板块三：工艺与针车参数 -->
          <div v-if="hasVisibleCraftField" class="form-section-card">
            <div class="form-section-title">工艺与针车参数</div>
            <a-row :gutter="16">
              <a-col v-if="canView('sendType')" :xs="24" :md="8">
                <a-form-item label="交接点" name="sendType">
                  <EnumSelect
                    :value="draft.sendType ?? undefined"
                    enum-name="PROCESS_OPERATION_SEND_TYPE_ENUM"
                    :options="PROCESS_OPERATION_SEND_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('sendType') || saving"
                    placeholder="请选择交接点"
                    @update:value="draft.sendType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('sendType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('groupCompletion')" :xs="24" :md="8">
                <a-form-item label="分组完工" name="groupCompletion">
                  <EnumSelect
                    :value="draft.groupCompletion ?? undefined"
                    enum-name="PROCESS_GROUP_COMPLETION_ENUM"
                    :options="PROCESS_GROUP_COMPLETION_OPTIONS"
                    :disabled="isFieldReadonly('groupCompletion') || saving"
                    placeholder="请选择分组完工"
                    @update:value="draft.groupCompletion = $event ?? null"
                  />
                  <p v-if="showNoEditTip('groupCompletion')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('qtySource')" :xs="24" :md="8">
                <a-form-item label="数量来源" name="qtySource">
                  <EnumSelect
                    :value="draft.qtySource ?? undefined"
                    enum-name="PROCESS_QTY_SOURCE_ENUM"
                    :options="PROCESS_QTY_SOURCE_OPTIONS"
                    :disabled="isFieldReadonly('qtySource') || saving"
                    placeholder="请选择数量来源"
                    @update:value="draft.qtySource = $event ?? null"
                  />
                  <p v-if="showNoEditTip('qtySource')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('seamAllowance')" :xs="24" :md="6">
                <a-form-item label="止口" name="seamAllowance">
                  <DecimalNumber
                    v-model:value="draft.seamAllowance"
                    :disabled="isFieldReadonly('seamAllowance') || saving"
                    :min="0"
                    :precision="2"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('seamAllowance')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('usingNeedle')" :xs="24" :md="6">
                <a-form-item label="用针" name="usingNeedle">
                  <a-input-number
                    v-model:value="draft.usingNeedle"
                    :disabled="isFieldReadonly('usingNeedle') || saving"
                    :min="0"
                    :max="2147483647"
                    :precision="0"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('usingNeedle')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('needleCount')" :xs="24" :md="6">
                <a-form-item label="针数" name="needleCount">
                  <a-input v-model:value="draft.needleCount" :disabled="isFieldReadonly('needleCount') || saving" :maxlength="50" allow-clear />
                  <p v-if="showNoEditTip('needleCount')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('upperBottomThread')" :xs="24" :md="6">
                <a-form-item label="面线/底线" name="upperBottomThread">
                  <a-input v-model:value="draft.upperBottomThread" :disabled="isFieldReadonly('upperBottomThread') || saving" :maxlength="50" allow-clear />
                  <p v-if="showNoEditTip('upperBottomThread')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('processDesc')" :xs="24">
                <a-form-item label="工艺描述" name="processDesc">
                  <a-input v-model:value="draft.processDesc" :disabled="isFieldReadonly('processDesc') || saving" :maxlength="200" allow-clear />
                  <p v-if="showNoEditTip('processDesc')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('craft')" :xs="24" :md="12">
                <a-form-item label="工艺指示" name="craft">
                  <a-textarea
                    v-model:value="draft.craft"
                    :disabled="isFieldReadonly('craft') || saving"
                    :maxlength="500"
                    :rows="3"
                    show-count
                  />
                  <p v-if="showNoEditTip('craft')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('craftEn')" :xs="24" :md="12">
                <a-form-item label="工艺指示(英文)" name="craftEn">
                  <a-textarea
                    v-model:value="draft.craftEn"
                    :disabled="isFieldReadonly('craftEn') || saving"
                    :maxlength="500"
                    :rows="3"
                    show-count
                  />
                  <p v-if="showNoEditTip('craftEn')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <!-- 板块四：18 项业务标志位 -->
          <div v-if="visibleFlagItems.length" class="form-section-card">
            <div class="form-section-title">业务标志位（整床完工 / 整单完工 / 大包工序 / 裁剪工序最多勾选 1 项）</div>
            <a-row :gutter="[12, 8]">
              <a-col v-for="flag in visibleFlagItems" :key="flag.field" :xs="12" :sm="8" :md="6">
                <div class="flag-item-cell" :data-change-field="flag.field">
                  <a-checkbox
                    :checked="draft[flag.field] === 1"
                    :disabled="isFieldReadonly(flag.field) || saving"
                    @change="handleFlagCheckboxChange(flag.field, $event)"
                  >
                    {{ flag.label }}
                  </a-checkbox>
                  <p v-if="showNoEditTip(flag.field)" class="field-readonly-tip">【无修改权限】</p>
                </div>
              </a-col>
            </a-row>
          </div>

          <!-- 板块五：多语言名称 -->
          <div v-if="hasVisibleIntlField" class="form-section-card">
            <div class="form-section-title">多语言名称</div>
            <a-row :gutter="16">
              <a-col v-if="canView('nameEn')" :xs="24" :md="12">
                <a-form-item label="英文名称" name="nameEn">
                  <a-input v-model:value="draft.nameEn" :disabled="isFieldReadonly('nameEn') || saving" :maxlength="200" allow-clear />
                  <p v-if="showNoEditTip('nameEn')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('nameTw')" :xs="24" :md="12">
                <a-form-item label="繁体名称" name="nameTw">
                  <a-input v-model:value="draft.nameTw" :disabled="isFieldReadonly('nameTw') || saving" :maxlength="200" allow-clear />
                  <p v-if="showNoEditTip('nameTw')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('nameVi')" :xs="24" :md="12">
                <a-form-item label="越南名称" name="nameVi">
                  <a-input v-model:value="draft.nameVi" :disabled="isFieldReadonly('nameVi') || saving" :maxlength="200" allow-clear />
                  <p v-if="showNoEditTip('nameVi')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('nameJa')" :xs="24" :md="12">
                <a-form-item label="日本名称" name="nameJa">
                  <a-input v-model:value="draft.nameJa" :disabled="isFieldReadonly('nameJa') || saving" :maxlength="200" allow-clear />
                  <p v-if="showNoEditTip('nameJa')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>
          <InlineFields :unsaved="isPanelDirty" v-if="!loadingDetail && !loadFailed" :disabled="formReadonly || saving || !!blocked" />
        </a-form>

        <!-- 只读状态、审核与审计信息 -->
        <ArchiveSummary v-if="open && !loadFailed && original && summaryFields.length" :fields="summaryFields" />
      </div>
    </a-spin>

    <template #footer="{ close: closePanel }">
      <div class="process-form-footer">
        <a-space>
          <a-button :disabled="saving" @click="closePanel">{{ canSubmit && !savedNotice ? '取消' : '关闭' }}</a-button>
          <a-button
            v-if="canSubmit && !savedNotice"
            type="primary"
            :loading="saving"
            :disabled="!!blocked || loadFailed || loadingDetail || !extra.ready.value"
            data-design-button="保存" @click="handleSave"
          >
            保存
          </a-button>
        </a-space>
      </div>
    </template>
  </RecordPanel>

  <RecordPanel v-model:open="logPanelOpen" :title="logPanelTitle" :dirty="false">
    <DataChangeLog
      v-if="logPanelOpen && savedId && canQueryLogs"
      :target-data-id="savedId"
      :business-type="DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.PROCESS_OPERATION.value"
      :query-page="handleQueryLogs"
    />
  </RecordPanel>
</template>

<script setup lang="ts">
  import { treeOptionIds, useArchiveOptions } from '/@/components/business/basic/archive-reference';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { treeScrollProps } from '/@/utils/tree-select';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import Decimal from 'decimal.js';
  import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
  import type { FormInstance, Rule } from 'ant-design-vue/es/form';
  import { message } from 'ant-design-vue';
  import { HistoryOutlined } from '@ant-design/icons-vue';
  import type { PageResultModel } from '/@/api/base-model/page-result-model';
  import type { ResponseModel } from '/@/api/base-model/response-model';
  import { processOperationApi } from '/@/api/business/process/operation/operation-api';
  import type {
    ProcessCategoryVO,
    ProcessOperationAddDTO,
    ProcessOperationFlagKey,
    ProcessOperationLogVO,
    ProcessOperationPartItemVO,
    ProcessOperationUpdateDTO,
    ProcessOperationVO,
  } from '/@/api/business/process/operation/operation-model';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import DataChangeLog from '/@/components/support/data-change-log/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import {
    PROCESS_CHECK_STATE_ENUM,
    PROCESS_ENABLE_STATUS_ENUM,
    PROCESS_GROUP_COMPLETION_OPTIONS,
    PROCESS_INPUT_PRICE_TYPE_ENUM,
    PROCESS_INPUT_PRICE_TYPE_OPTIONS,
    PROCESS_OPERATION_FLAG_ITEMS,
    PROCESS_OPERATION_SEND_TYPE_OPTIONS,
    PROCESS_QTY_SOURCE_OPTIONS,
  } from '/@/constants/business/process/process-const';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useProcessArchiveSave } from '/@/views/business/process/archive-save';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  defineOptions({ name: 'ProcessOperationForm' });

  const props = defineProps<{
    navigation?: RecordNavigation;
    categoryTree: ProcessCategoryVO[];
  }>();

  const emit = defineEmits<{ reloadList: [id?: Id] }>();

  const RESOURCE = 'processOperation';
  const userStore = useUserStore();

  type OperationScalarField =
    | 'categoryId'
    | 'groupId'
    | 'code'
    | 'name'
    | 'nameEn'
    | 'nameTw'
    | 'nameVi'
    | 'nameJa'
    | 'operationMark'
    | 'benchmarkPrice'
    | 'price'
    | 'dozenPrice'
    | 'workHours'
    | 'inputPriceType'
    | 'craft'
    | 'craftEn'
    | 'processDesc'
    | 'preOperationId'
    | 'sendType'
    | 'groupCompletion'
    | 'qtySource'
    | 'seamAllowance'
    | 'usingNeedle'
    | 'needleCount'
    | 'upperBottomThread'
    | 'sortOrder'
    | 'remark'
    | ProcessOperationFlagKey;

  type OperationEditableField = OperationScalarField | 'partIds';

  const FLAG_FIELDS: ProcessOperationFlagKey[] = PROCESS_OPERATION_FLAG_ITEMS.map((item) => item.field);
  const MUTEX_FLAGS: ProcessOperationFlagKey[] = ['isWholeBedComplete', 'isWholeOrderComplete', 'isBigPackage', 'isCut'];

  const SCALAR_FIELDS: OperationScalarField[] = [
    'categoryId',
    'groupId',
    'code',
    'name',
    'nameEn',
    'nameTw',
    'nameVi',
    'nameJa',
    'operationMark',
    'benchmarkPrice',
    'price',
    'dozenPrice',
    'workHours',
    'inputPriceType',
    'craft',
    'craftEn',
    'processDesc',
    'preOperationId',
    'sendType',
    'groupCompletion',
    'qtySource',
    'seamAllowance',
    'usingNeedle',
    'needleCount',
    'upperBottomThread',
    'sortOrder',
    'remark',
    ...FLAG_FIELDS,
  ];

  const ALL_EDITABLE_FIELDS: OperationEditableField[] = [...SCALAR_FIELDS, 'partIds'];
  const DECIMAL_FIELDS = new Set<OperationEditableField>(['benchmarkPrice', 'price', 'dozenPrice', 'workHours', 'seamAllowance']);
  const INT_FIELDS = new Set<OperationEditableField>(['inputPriceType', 'sendType', 'qtySource', 'usingNeedle', 'sortOrder', ...FLAG_FIELDS]);
  const FLAG_DEFAULT_MAP = new Map<string, number>(PROCESS_OPERATION_FLAG_ITEMS.map((item) => [item.field, item.defaultValue]));

  const CHANGE_LABELS: Record<string, string> = {
    categoryId: '所属分类',
    groupId: '所属工序组',
    code: '编码',
    name: '名称',
    nameEn: '英文名称',
    nameTw: '繁体名称',
    nameVi: '越南名称',
    nameJa: '日本名称',
    operationMark: '工序代码',
    partIds: '关联部位',
    benchmarkPrice: '基准单价',
    price: '工价',
    dozenPrice: '打单价',
    workHours: '工时',
    inputPriceType: '工价录入方式',
    craft: '工艺指示',
    craftEn: '工艺指示(英文)',
    processDesc: '工艺描述',
    preOperationId: '前置工序',
    sendType: '交接点',
    groupCompletion: '分组完工',
    qtySource: '数量来源',
    seamAllowance: '止口',
    usingNeedle: '用针',
    needleCount: '针数',
    upperBottomThread: '面线/底线',
    sortOrder: '排序号',
    remark: '备注',
    ...Object.fromEntries(PROCESS_OPERATION_FLAG_ITEMS.map((item) => [item.field, item.label])),
  };

  interface OperationFormDraft {
    categoryId?: Id | null;
    groupId?: Id | null;
    code?: string | null;
    name?: string | null;
    nameEn?: string | null;
    nameTw?: string | null;
    nameVi?: string | null;
    nameJa?: string | null;
    operationMark?: string | null;
    partIds?: Id[];
    benchmarkPrice?: string | null;
    price?: string | null;
    dozenPrice?: string | null;
    workHours?: string | null;
    inputPriceType?: number | null;
    craft?: string | null;
    craftEn?: string | null;
    processDesc?: string | null;
    preOperationId?: Id | null;
    sendType?: number | null;
    groupCompletion?: string | null;
    qtySource?: number | null;
    seamAllowance?: string | null;
    usingNeedle?: number | null;
    needleCount?: string | null;
    upperBottomThread?: string | null;
    sortOrder?: number | null;
    remark?: string | null;
    isGroupLast?: number | null;
    isInspect?: number | null;
    isWholeBedComplete?: number | null;
    isWholeOrderComplete?: number | null;
    isCut?: number | null;
    isKeyOperation?: number | null;
    isFinalOperation?: number | null;
    isOffline?: number | null;
    isMatchingCut?: number | null;
    isDefaultOperation?: number | null;
    isKnitting?: number | null;
    isBigPackage?: number | null;
    isOnline?: number | null;
    isEditPrice?: number | null;
    isGstIssued?: number | null;
    hasVideo?: number | null;
    isSpecial?: number | null;
    isGenerateFabricOut?: number | null;
  }

  const panelRef = ref<InstanceType<typeof RecordPanel>>();
  const formRef = ref<FormInstance>();
  const open = ref(false);
  const loadingDetail = ref(false);
  const loadFailed = ref(false);
  const saving = ref(false);
  const blocked = ref('');
  const extra = useInlineFields('processOperation');
  const original = ref<ProcessOperationVO | null>(null);
  const draft = ref<OperationFormDraft>({});
  const createBaseline = ref<OperationFormDraft | null>(null);
  const logPanelOpen = ref(false);
  const partsTouched = ref(false);
  const isCopyMode = ref(false);
  const disabledPartItems = ref<ProcessOperationPartItemVO[]>([]);

  let mounted = true;
  let openSeq = 0;
  let logRequestSeq = 0;

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canCreatePerm = computed(() => userStore.hasPermission('process:operation:create'));
  const canUpdatePerm = computed(() => userStore.hasPermission('process:operation:update'));
  const canQueryLogs = computed(() => userStore.hasPermission('process:operation:logQuery'));
  const canQueryCategory = computed(() => userStore.hasPermission('process:category:query'));
  const canQueryGroup = computed(() => userStore.hasPermission('process:group:query'));
  const canQueryPart = computed(() => userStore.hasPermission('process:part:query'));

  const savedId = computed(() => original.value?.id);
  const isAuditedLocked = computed(() => original.value?.checkState === PROCESS_CHECK_STATE_ENUM.CHECKED.value);

  function isWritableField(field: OperationEditableField): boolean {
    if (isAuditedLocked.value) return false;
    if (original.value && !canUpdatePerm.value) return false;
    if (!original.value && !canCreatePerm.value) return false;
    if (!canView(field) || !canEdit(field)) return false;
    if (field === 'partIds' && !canQueryPart.value) return false;
    return true;
  }

  const canSubmit = computed(() => {
    if (isAuditedLocked.value) return false;
    return (!!original.value && canUpdatePerm.value && extra.writable.value) || ALL_EDITABLE_FIELDS.some((field) => isWritableField(field));
  });

  const formReadonly = computed(() => !canSubmit.value);

  function isFieldReadonly(field: OperationEditableField): boolean {
    return formReadonly.value || !isWritableField(field);
  }

  function showNoEditTip(field: OperationEditableField): boolean {
    return canView(field) && !canEdit(field);
  }

  const isCodeDisabled = computed(() => isFieldReadonly('code'));
  const codeReadonlyTip = computed(() => {
    if (!canView('code')) return '';
    if (!canEdit('code')) return '【无修改权限】';
    return '';
  });

  const categoryRules = computed<Rule[]>(() => (isFieldReadonly('categoryId') ? [] : [{ required: true, message: '请选择所属分类' }]));
  const groupRules = computed<Rule[]>(() => (isFieldReadonly('groupId') ? [] : [{ required: true, message: '请选择所属工序组' }]));
  const codeRules = computed<Rule[]>(() =>
    !original.value || isCodeDisabled.value ? [] : [{ required: true, whitespace: true, message: '请输入工序编码' }]
  );
  const nameRules = computed<Rule[]>(() =>
    isFieldReadonly('name') ? [] : [{ required: true, whitespace: true, message: '请输入工序名称' }]
  );

  const visibleFlagItems = computed(() => PROCESS_OPERATION_FLAG_ITEMS.filter((item) => canView(item.field)));
  const hasVisiblePriceField = computed(() =>
    ['benchmarkPrice', 'workHours', 'operationPrice', 'price', 'dozenPrice', 'inputPriceType'].some((f) => canView(f))
  );
  const hasVisibleCraftField = computed(() =>
    ['sendType', 'groupCompletion', 'qtySource', 'seamAllowance', 'usingNeedle', 'needleCount', 'upperBottomThread', 'processDesc', 'craft', 'craftEn'].some(
      (f) => canView(f)
    )
  );
  const hasVisibleIntlField = computed(() => ['nameEn', 'nameTw', 'nameVi', 'nameJa'].some((f) => canView(f)));

  const preOpParams = computed(() => (original.value ? { excludeId: original.value.id } : {}));

  const displayOperationPrice = computed(() => {
    if (original.value) return displayDecimal(original.value.operationPrice);
    if (draft.value.benchmarkPrice && draft.value.workHours) {
      try {
        return displayDecimal(new Decimal(draft.value.benchmarkPrice).mul(new Decimal(draft.value.workHours)).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4));
      } catch {
        return '—';
      }
    }
    return '—';
  });

  interface CategoryTreeOption {
    value: Id;
    title: string;
    children?: CategoryTreeOption[];
  }

  const categoryTreeOptions = computed<CategoryTreeOption[]>(() => {
    const canViewCatCode = userStore.canViewField('processCategory', 'code');
    const canViewCatName = userStore.canViewField('processCategory', 'name');
    const convert = (nodes: ProcessCategoryVO[]): CategoryTreeOption[] =>
      nodes.map((node) => ({
        value: node.id,
        title: [canViewCatCode ? node.code : '', canViewCatName ? node.name : ''].filter(Boolean).join(' · ') || '未命名分类',
        children: node.children?.length ? convert(node.children) : undefined,
      }));
    return convert(props.categoryTree);
  });

  const disabledPartIdSet = computed(() => new Set(disabledPartItems.value.map((item) => item.id)));
  const activeSelectedPartIds = computed<Id[]>(() => (draft.value.partIds ?? []).filter((id) => !disabledPartIdSet.value.has(id)));
  const formatOriginalParts = computed(() => {
    if (original.value?.partNames?.length) return original.value.partNames.join('、');
    if (original.value?.partItems?.length) return original.value.partItems.map(formatPartItemLabel).join('、');
    return '—';
  });

  function formatPartItemLabel(item: ProcessOperationPartItemVO): string {
    const parts = [
      userStore.canViewField('processPart', 'code') ? item.code : '',
      userStore.canViewField('processPart', 'name') ? item.name : '',
    ].filter(Boolean);
    return parts.length ? parts.join(' · ') : item.id;
  }

  const panelTitle = computed(() => {
    if (!original.value) return isCopyMode.value ? '复制新建工序档案' : '新建工序档案';
    const label = [canView('code') ? original.value.code : '', canView('name') ? original.value.name : ''].filter(Boolean).join(' · ');
    return label ? `工序详情 - ${label}` : '工序详情';
  });

  const logPanelTitle = computed(() => `${panelTitle.value} - 变更记录`);

  const summaryFields = computed(() => {
    const rec = original.value;
    if (!rec) return [];
    const items: Array<{ key: string; title: string; text: string }> = [];
    if (canView('status')) {
      const statusText =
        rec.status === PROCESS_ENABLE_STATUS_ENUM.ENABLED.value
          ? PROCESS_ENABLE_STATUS_ENUM.ENABLED.desc
          : rec.status === PROCESS_ENABLE_STATUS_ENUM.DISABLED.value
            ? PROCESS_ENABLE_STATUS_ENUM.DISABLED.desc
            : '—';
      items.push({ key: 'status', title: '启用状态', text: statusText });
    }
    if (canView('checkState')) {
      const checkText =
        rec.checkState === PROCESS_CHECK_STATE_ENUM.CHECKED.value
          ? PROCESS_CHECK_STATE_ENUM.CHECKED.desc
          : rec.checkState === PROCESS_CHECK_STATE_ENUM.UNCHECKED.value
            ? PROCESS_CHECK_STATE_ENUM.UNCHECKED.desc
            : '—';
      items.push({ key: 'checkState', title: '审核状态', text: checkText });
    }
    if (canView('checkBy')) {
      const idSuffix = userStore.administratorFlag && rec.checkBy && rec.checkBy !== '0' ? `（ID ${rec.checkBy}）` : '';
      items.push({ key: 'checkBy', title: '审核人', text: `${rec.checkByName || '—'}${idSuffix}` });
    }
    if (canView('checkTime')) items.push({ key: 'checkTime', title: '审核时间', text: rec.checkTime || '—' });
    if (canView('createBy')) {
      const idSuffix = userStore.administratorFlag && rec.createBy && rec.createBy !== '0' ? `（ID ${rec.createBy}）` : '';
      items.push({ key: 'createBy', title: '创建人', text: `${rec.createByName || '—'}${idSuffix}` });
    }
    if (canView('createTime')) items.push({ key: 'createTime', title: '创建时间', text: rec.createTime || '—' });
    if (canView('updateBy')) {
      const idSuffix = userStore.administratorFlag && rec.updateBy && rec.updateBy !== '0' ? `（ID ${rec.updateBy}）` : '';
      items.push({ key: 'updateBy', title: '更新人', text: `${rec.updateByName || '—'}${idSuffix}` });
    }
    if (canView('updateTime')) items.push({ key: 'updateTime', title: '更新时间', text: rec.updateTime || '—' });
    return items;
  });

  const trackedDraft = computed(() => draft.value);

  function dedupeIds(values?: unknown): Id[] {
    if (!Array.isArray(values)) return [];
    const seen = new Set<Id>();
    const out: Id[] = [];
    for (const raw of values) {
      if (raw === null || raw === undefined || raw === '') continue;
      const id = String(raw) as Id;
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function handlePriceChange(val: string | null) {
    draft.value.price = val;
    if (val !== null && val !== '' && canView('dozenPrice') && isWritableField('dozenPrice')) {
      try {
        draft.value.dozenPrice = new Decimal(val).mul(12).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
      } catch {
        // 输入未完成数字时不改写打单价
      }
    }
  }

  function setFlag(field: ProcessOperationFlagKey, checked: boolean) {
    draft.value[field] = checked ? 1 : 0;
  }

  function handleFlagCheckboxChange(field: ProcessOperationFlagKey, event: { target?: { checked?: boolean } }) {
    setFlag(field, Boolean(event?.target?.checked));
  }

  function handlePartsChange(val: Id | Id[] | undefined) {
    partsTouched.value = true;
    const activeIds = dedupeIds(Array.isArray(val) ? val : []);
    const disabledIds = disabledPartItems.value.map((item) => item.id);
    draft.value.partIds = dedupeIds([...activeIds, ...disabledIds]);
  }

  function handleRemoveDisabledPart(partId: Id) {
    partsTouched.value = true;
    disabledPartItems.value = disabledPartItems.value.filter((item) => item.id !== partId);
    draft.value.partIds = (draft.value.partIds ?? []).filter((id) => id !== partId);
  }

  function normalizeText(raw: unknown): string | null {
    if (raw === null || raw === undefined) return null;
    const text = String(raw).trim();
    return text === '' ? null : text;
  }

  function normalizeDecimalText(raw: unknown): string | null {
    if (raw === null || raw === undefined) return null;
    const text = String(raw).trim();
    return text === '' ? null : text;
  }

  function normalizeInt(raw: unknown): number | null {
    if (raw === null || raw === undefined || raw === '') return null;
    const num = Number(raw);
    return Number.isFinite(num) ? Math.trunc(num) : null;
  }

  function sameDecimalValue(left: string | null, right: string | null): boolean {
    if (left === right) return true;
    if (left === null || right === null) return false;
    try {
      return new Decimal(left).eq(new Decimal(right));
    } catch {
      return left === right;
    }
  }

  function sameIds(a?: Id[] | null, b?: Id[] | null): boolean {
    const left = dedupeIds(a);
    const right = dedupeIds(b);
    return left.length === right.length && left.every((id, i) => id === right[i]);
  }

  function normalizeFieldValue(field: OperationScalarField, raw: unknown): unknown {
    if (DECIMAL_FIELDS.has(field)) return normalizeDecimalText(raw);
    if (INT_FIELDS.has(field)) return normalizeInt(raw);
    return normalizeText(raw);
  }

  function isFieldChanged(field: OperationEditableField): boolean {
    if (!original.value) return true;
    if (field === 'partIds') {
      if (!partsTouched.value) return false;
      return !sameIds(draft.value.partIds, original.value.partIds);
    }
    const left = normalizeFieldValue(field, draft.value[field]);
    const right = normalizeFieldValue(field, (original.value as unknown as Record<string, unknown>)[field]);
    if (DECIMAL_FIELDS.has(field)) return !sameDecimalValue(left as string | null, right as string | null);
    return left !== right;
  }

  function buildCreateDefaults(presetCategoryId?: Id): OperationFormDraft {
    const next: OperationFormDraft = { partIds: [] };
    if (presetCategoryId && canView('categoryId') && canEdit('categoryId')) next.categoryId = presetCategoryId;
    if (canView('inputPriceType') && canEdit('inputPriceType')) next.inputPriceType = PROCESS_INPUT_PRICE_TYPE_ENUM.INPUT_UNIT_PRICE.value;
    for (const flag of PROCESS_OPERATION_FLAG_ITEMS) {
      if (canView(flag.field) && canEdit(flag.field)) {
        next[flag.field] = flag.defaultValue;
      }
    }
    return next;
  }

  function hydrateFromDetail(detail: ProcessOperationVO) {
    isCopyMode.value = false;
    partsTouched.value = false;
    createBaseline.value = null;
    original.value = detail;
    const partItems = Array.isArray(detail.partItems) ? detail.partItems : [];
    disabledPartItems.value = partItems.filter((item) => item.status === PROCESS_ENABLE_STATUS_ENUM.DISABLED.value);
    const next: OperationFormDraft = {
      categoryId: detail.categoryId ?? null,
      groupId: detail.groupId ?? null,
      code: detail.code ?? null,
      name: detail.name ?? null,
      nameEn: detail.nameEn ?? null,
      nameTw: detail.nameTw ?? null,
      nameVi: detail.nameVi ?? null,
      nameJa: detail.nameJa ?? null,
      operationMark: detail.operationMark ?? null,
      partIds: dedupeIds(detail.partIds),
      benchmarkPrice: detail.benchmarkPrice ?? null,
      price: detail.price ?? null,
      dozenPrice: detail.dozenPrice ?? null,
      workHours: detail.workHours ?? null,
      inputPriceType: detail.inputPriceType ?? null,
      craft: detail.craft ?? null,
      craftEn: detail.craftEn ?? null,
      processDesc: detail.processDesc ?? null,
      preOperationId: detail.preOperationId ?? null,
      sendType: detail.sendType ?? null,
      groupCompletion: detail.groupCompletion ?? null,
      qtySource: detail.qtySource ?? null,
      seamAllowance: detail.seamAllowance ?? null,
      usingNeedle: detail.usingNeedle ?? null,
      needleCount: detail.needleCount ?? null,
      upperBottomThread: detail.upperBottomThread ?? null,
      sortOrder: detail.sortOrder ?? null,
      remark: detail.remark ?? null,
    };
    for (const flag of FLAG_FIELDS) {
      next[flag] = (detail as unknown as Record<string, number | null | undefined>)[flag] ?? null;
    }
    draft.value = next;
  }

  function buildCopyDraft(source: ProcessOperationVO): OperationFormDraft {
    const next = buildCreateDefaults();
    const skipCopyFields = new Set<OperationEditableField>(['code', 'sortOrder']);
    for (const field of SCALAR_FIELDS) {
      if (skipCopyFields.has(field)) continue;
      if (!canView(field) || !canEdit(field)) continue;
      const val = (source as unknown as Record<string, unknown>)[field];
      if (val !== undefined) {
        (next as Record<string, unknown>)[field] = val;
      }
    }
    if (canView('partIds') && canEdit('partIds') && canQueryPart.value) {
      const enabledPartIds = Array.isArray(source.partItems)
        ? source.partItems.filter((item) => item.status !== PROCESS_ENABLE_STATUS_ENUM.DISABLED.value).map((item) => item.id)
        : dedupeIds(source.partIds);
      next.partIds = dedupeIds(enabledPartIds);
    }
    return next;
  }

  function checkCreateRequiredPermissions(): boolean {
    const required: Array<[OperationEditableField, string]> = [
      ['categoryId', '所属分类'],
      ['groupId', '所属工序组'],
      ['name', '名称'],
    ];
    const missing = required.filter(([field]) => !canView(field) || !canEdit(field)).map(([, label]) => label);
    if (missing.length) {
      message.warning(`缺少必填字段「${missing.join('、')}」的修改权限，无法新建工序档案`);
      return false;
    }
    return true;
  }

  function validateMutexFlags(): boolean {
    const activeCount = MUTEX_FLAGS.filter((field) => draft.value[field] === 1).length;
    if (activeCount > 1) {
      message.warning('「整床完工」「整单完工」「大包工序」「裁剪工序」4 项标志最多勾选 1 项');
      return false;
    }
    return true;
  }

  function buildCreatePayload(): ProcessOperationAddDTO {
    const payload: Record<string, unknown> = {};
    for (const field of SCALAR_FIELDS) {
      if (!isWritableField(field)) continue;
      const val = normalizeFieldValue(field, draft.value[field]);
      if (val !== null && val !== undefined) payload[field] = val;
    }
    if (isWritableField('partIds')) {
      const ids = dedupeIds(draft.value.partIds);
      if (ids.length) payload.partIds = ids;
    }
    return payload as ProcessOperationAddDTO;
  }

  function buildUpdatePayload(): { payload: ProcessOperationUpdateDTO; hasChange: boolean } {
    const base = original.value!;
    const payload: Record<string, unknown> = { id: base.id, version: base.version };
    let hasChange = false;
    for (const field of SCALAR_FIELDS) {
      if (!isWritableField(field)) continue;
      if (isFieldChanged(field)) {
        payload[field] = normalizeFieldValue(field, draft.value[field]);
        hasChange = true;
      }
    }
    if (isWritableField('partIds') && isFieldChanged('partIds')) {
      payload.partIds = dedupeIds(draft.value.partIds);
      hasChange = true;
    }
    return { payload: payload as unknown as ProcessOperationUpdateDTO, hasChange };
  }

  const isPanelDirty = computed(() => mainDirty.value || (open.value && extra.dirty.value));
  const mainDirty = computed(() => {
    if (!open.value || loadFailed.value || loadingDetail.value) return false;
    if (!original.value) {
      const baseline = createBaseline.value;
      for (const field of SCALAR_FIELDS) {
        if (!isWritableField(field)) continue;
        const val = normalizeFieldValue(field, draft.value[field]);
        if (baseline) {
          const baseVal = normalizeFieldValue(field, baseline[field]);
          if (DECIMAL_FIELDS.has(field)) {
            if (!sameDecimalValue(val as string | null, baseVal as string | null)) return true;
          } else if (val !== baseVal) {
            return true;
          }
          continue;
        }
        if (field === 'inputPriceType' && val === PROCESS_INPUT_PRICE_TYPE_ENUM.INPUT_UNIT_PRICE.value) continue;
        if (FLAG_DEFAULT_MAP.has(field) && val === FLAG_DEFAULT_MAP.get(field)) continue;
        if (val !== null && val !== undefined) return true;
      }
      return baseline ? !sameIds(draft.value.partIds, baseline.partIds) : (draft.value.partIds?.length ?? 0) > 0;
    }
    return ALL_EDITABLE_FIELDS.some((field) => isWritableField(field) && isFieldChanged(field));
  });

  async function showCreate(presetCategoryId?: Id) {
    if (saving.value) return;
    if (!canCreatePerm.value) {
      message.warning('无工序档案新建权限');
      return;
    }
    if (!checkCreateRequiredPermissions()) return;
    const seq = ++openSeq;
    const session = captureSession();
    savedNotice.value = '';
    blocked.value = '';
    loadFailed.value = false;
    original.value = null;
    isCopyMode.value = false;
    partsTouched.value = false;
    disabledPartItems.value = [];
    const initialDraft = buildCreateDefaults(presetCategoryId);
    draft.value = initialDraft;
    createBaseline.value = { ...initialDraft, partIds: [...(initialDraft.partIds ?? [])] };
    open.value = true;
    await extra.load(undefined, undefined);
    if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
    await nextTick();
    panelRef.value?.resetChanges?.();
  }

  async function showCopy(sourceId: Id) {
    if (saving.value || !userStore.permissionsReady || !userStore.hasPermission('process:operation:query')) return;
    if (!canCreatePerm.value) {
      message.warning('无工序档案新建权限');
      return;
    }
    if (!checkCreateRequiredPermissions()) return;
    const seq = ++openSeq;
    const session = captureSession();
    savedNotice.value = '';
    blocked.value = '';
    loadFailed.value = false;
    original.value = null;
    isCopyMode.value = true;
    partsTouched.value = false;
    disabledPartItems.value = [];
    createBaseline.value = null;
    open.value = true;
    loadingDetail.value = true;
    try {
      const res = await processOperationApi.queryDetail(sourceId);
      if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
      if (!userStore.hasPermission('process:operation:query') || res.data?.id !== sourceId || !Number.isSafeInteger(res.data.version)) {
        loadFailed.value = true;
        return;
      }
      draft.value = buildCopyDraft(res.data);
      await extra.load(undefined, undefined);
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

  async function showDetail(id: Id) {
    if (saving.value || !userStore.permissionsReady || !userStore.hasPermission('process:operation:query')) return;
    const seq = ++openSeq;
    logRequestSeq += 1;
    const session = captureSession();
    savedNotice.value = '';
    blocked.value = '';
    loadFailed.value = false;
    isCopyMode.value = false;
    partsTouched.value = false;
    createBaseline.value = null;
    open.value = true;
    loadingDetail.value = true;
    try {
      const res = await processOperationApi.queryDetail(id);
      if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
      if (!userStore.hasPermission('process:operation:query') || res.data?.id !== id || !Number.isSafeInteger(res.data.version)) {
        loadFailed.value = true;
        return;
      }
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

  const { handleSave, savedNotice } = useProcessArchiveSave({
    title: '工序档案',
    permission: 'process:operation',
    open,
    saving,
    blocked,
    loadingDetail,
    loadFailed,
    formReadonly,
    original,
    mainDirty,
    extra,
    formRef,
    panelRef,
    generation: () => openSeq,
    close,
    clearRecord: () => {
      original.value = null;
      draft.value = {};
      disabledPartItems.value = [];
      createBaseline.value = null;
      isCopyMode.value = false;
    },
    check: validateMutexFlags,
    create: () => {
      if (isCopyMode.value) extra.design.markCopy();
      const config = extra.design.actionConfig();
      const input = extra.attach(buildCreatePayload());
      return config ? processOperationApi.create(input, config) : processOperationApi.create(input);
    },
    buildUpdatePayload,
    update: processOperationApi.update,
    read: processOperationApi.queryDetail,
    hydrate: hydrateFromDetail,
    reload: (id) => emit('reloadList', id),
  });

  function openLogPanel() {
    if (!savedId.value || !canQueryLogs.value) return;
    logPanelOpen.value = true;
  }

  async function handleQueryLogs(
    param: Record<string, unknown>
  ): Promise<ResponseModel<PageResultModel<Record<string, unknown>>> | undefined> {
    const targetId = savedId.value;
    if (!targetId || !canQueryLogs.value) return undefined;
    const seq = ++logRequestSeq;
    const session = captureSession();
    const res: ResponseModel<PageResultModel<ProcessOperationLogVO>> = await processOperationApi.queryLogs(targetId, {
      pageNum: Number(param.pageNum || 1),
      pageSize: Number(param.pageSize || 10),
      keywords: typeof param.keywords === 'string' && param.keywords ? param.keywords : undefined,
    });
    if (!mounted || seq !== logRequestSeq || savedId.value !== targetId || !isCurrentSession(session)) return undefined;
    return res as unknown as ResponseModel<PageResultModel<Record<string, unknown>>>;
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
    logRequestSeq += 1;
    open.value = false;
    logPanelOpen.value = false;
    blocked.value = '';
    loadFailed.value = false;
    isCopyMode.value = false;
    partsTouched.value = false;
    disabledPartItems.value = [];
    createBaseline.value = null;
    original.value = null;
    draft.value = {};
  }

  onBeforeUnmount(() => {
    mounted = false;
    openSeq += 1;
    logRequestSeq += 1;
  });

  defineExpose({
    open,
    saving,
    draft,
    original,
    logPanelOpen,
    isAuditedLocked,
    isPanelDirty,
    showCreate,
    showCopy,
    showDetail,
    handleSave,
    handlePriceChange,
    handlePartsChange,
    handleRemoveDisabledPart,
    handleQueryLogs,
    openLogPanel,
    requestClose,
    close,
  });

  const categoryHint = useArchiveOptions({
    source: 'processCategory', label: '所属分类', slot: 'category', view: 'detail',
    enabled: () => open.value && !loadingDetail.value && !loadFailed.value && !savedNotice.value &&
      userStore.hasPermission('process:operation:query') && canView('categoryId') && canQueryCategory.value &&
      (userStore.canViewField('processCategory', 'code') || userStore.canViewField('processCategory', 'name')),
    selected: () => draft.value.categoryId,
    options: () => treeOptionIds(categoryTreeOptions.value),
  });

  const partHistory = useArchiveOptions({
    source: 'processPart', label: '停用部位', slot: 'disabledPart', view: 'detail',
    enabled: () => open.value && !loadingDetail.value && !loadFailed.value && !savedNotice.value &&
      userStore.hasPermission('process:operation:query') && canView('partIds') && canQueryPart.value &&
      (userStore.canViewField('processPart', 'code') || userStore.canViewField('processPart', 'name')),
    selected: () => disabledPartItems.value.map((item) => item.id),
    options: () => [],
  });
</script>

<style scoped lang="less">
  @import '../form-sections.less';
  .flag-item-cell {
    padding-bottom: 8px;
  }
  .disabled-ref-tags {
    margin-top: 6px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .disabled-ref-label {
    font-size: 12px;
    color: var(--di-secondary);
  }
  .readonly-field-box {
    min-height: 32px;
    padding: 4px 11px;
    border: 1px solid var(--di-line, #d9d9d9);
    border-radius: 6px;
    color: var(--di-secondary);
    background: var(--di-canvas, #fafafa);
  }
  .field-readonly-tip {
    margin: 4px 0 0;
    font-size: 12px;
    line-height: 1.4;
    color: var(--record-danger, #ff4d4f);
  }
  .process-form-footer {
    width: 100%;
    display: flex;
    justify-content: flex-start;
  }
</style>
