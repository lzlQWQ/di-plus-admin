<!--
  * 款工艺路线可复用维护面板（独立页面右侧与款号档案详情「款工艺路线」页签共用）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <div class="item-route-panel">
    <a-spin :spinning="loading">
      <a-alert
        v-if="loadFailed"
        type="error"
        show-icon
        :message="loadFailure || '款工艺路线加载失败，请点击刷新重试'"
        style="margin-bottom: 12px"
      />

      <!-- 顶部款号与审核状态摘要 -->
      <div v-if="detail" class="route-header-summary">
        <div class="route-summary-left">
          <span v-if="canViewItemCode && detail.itemCode" class="route-item-badge">{{ detail.itemCode }}</span>
          <span v-if="canViewItemName && detail.itemName" class="route-item-name">{{ detail.itemName }}</span>
          <EnumTag
            v-if="canView('checkState')"
            enum-name="PRODUCT_ITEM_ROUTE_CHECK_STATE_ENUM"
            :value="detail.header?.checkState ?? 0"
          />
          <span v-if="isAudited && canView('checkBy') && detail.header?.checkByName" class="route-audit-meta">
            审核人：{{ detail.header.checkByName }}
          </span>
          <span v-if="isAudited && canView('checkTime') && detail.header?.checkTime" class="route-audit-meta">
            审核时间：{{ detail.header.checkTime }}
          </span>
        </div>
        <a-tag v-if="deletedItems.length > 0" color="warning">
          待提交删除 {{ deletedItems.length }} 行
        </a-tag>
      </div>

      <a-alert
        v-if="isAudited"
        type="info"
        show-icon
        message="当前款工艺路线已审核锁定，不可新增、编辑、删除或复制；如需调整请先执行「撤消审核」。"
        style="margin-bottom: 12px"
      />

      <ReferenceValues v-if="!embedded && detail && (canViewItemCode || canViewItemName)" source="productItem"
        label="款号" :id="detail.itemId" :enabled="readRoute" />
      <InlineFields :unsaved="hasUnsavedChanges()" v-if="detail && !loading && !loadFailed" :disabled="busy || !canSave || isAudited" />
      <!-- 工具栏 -->
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button
            v-if="canSave"
            type="primary"
            :disabled="!canAddOutsources"
            @click="openOutsourcePicker"
          >
            <template #icon><PlusOutlined /></template>
            新增
          </a-button>
          <a-button
            v-if="canCopy"
            :disabled="busy || loadFailed || isAudited || !detail"
            @click="handleOpenCopy"
          >
            <template #icon><CopyOutlined /></template>
            复制工艺
          </a-button>
          <a-button
            v-if="canSave"
            type="primary"
            :loading="saving"
            :disabled="busy || isAudited || !detail || loadFailed || !extra.ready.value || !hasUnsavedChanges()"
            data-design-button="保存" @click="handleSave"
          >
            <template #icon><SaveOutlined /></template>
            保存
          </a-button>
          <a-button
            v-if="canDelete"
            danger
            :disabled="busy || loadFailed || isAudited || !selectedRowKeys.length"
            @click="handleDeleteSelected"
          >
            <template #icon><DeleteOutlined /></template>
            删除
          </a-button>
          <span v-if="selectedRowKeys.length" role="status">已选 {{ selectedRowKeys.length }} 行</span>
          <a-button v-if="routeTable?.hasQuery" :disabled="busy" @click="routeTable?.reset()">清除筛选与排序</a-button>
          <a-button
            v-if="canAudit && !isAudited"
            :loading="auditing"
            :disabled="busy || loadFailed || !detail || !originalRows.length"
            data-design-button="审核" data-design-key="审核" @click="handleAudit"
          >
            <template #icon><CheckCircleOutlined /></template>
            审核
          </a-button>
          <a-button
            v-if="canUnaudit && isAudited"
            :loading="auditing"
            :disabled="busy || loadFailed || !detail"
            @click="handleUnaudit"
          >
            <template #icon><RollbackOutlined /></template>
            撤消审核
          </a-button>
          <a-button
            v-if="canLogQuery"
            :disabled="busy || !detail"
            @click="logPanelOpen = true"
          >
            <template #icon><HistoryOutlined /></template>
            变更记录
          </a-button>
        </div>

        <div class="table-setting-block">
          <RowSettings group="routes" :disabled="busy || !detail || loadFailed" />
          <TableOperator
            v-if="userStore.permissionsReady"
            :key="columnSignature"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.PRODUCT_ITEM_ROUTE"
            :refresh="handleManualRefresh"
            :show-fullscreen="!embedded"
            @update:model-value="handleColumnsChange"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>

      <!-- 工艺路线行内维护表格 -->
      <RecordTable
        ref="routeTable"
        :key="itemId"
        :columns="personalListColumns"
        :data-source="draftRows"
        :pagination="false"
        :loading="loading"
        size="small"
        bordered
        row-key="rowKey"
        :row-selection="rowSelection"
        :local-value="routeValue"
        @local-rows="syncRoutes"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <!-- 序号 -->
          <RowCell v-if="column.dynamic" :item="column.dynamic" group="routes" :rows="[record]"
            :editable="canSave && !isAudited && !busy && !loadFailed" />
          <template v-else-if="column.dataIndex === 'sortOrder'">
            <a-input-number
              v-if="isCellEditable('sortOrder')"
              v-model:value="record.sortOrder"
              size="small"
              :min="0"
              :precision="0"
              style="width: 76px"
            />
            <span v-else>{{ record.sortOrder ?? '—' }}</span>
          </template>

          <!-- 子款号（仅套装款号可选，受 productItem.parts + productItemRoute.subItemId 双控） -->
          <template v-else-if="column.dataIndex === 'subItemId'">
            <a-select
              v-if="isSetItem && canEditSubItem && !isAudited && !busy"
              v-model:value="record.subItemId"
              size="small"
              allow-clear
              show-search
              option-filter-prop="label"
              :options="subItemSelectOptions(record)"
              placeholder="主款/选子款"
              style="width: 150px"
            />
            <span v-else>{{ formatSubItemLabel(record) }}</span>
          </template>

          <!-- 外发工序 -->
          <template v-else-if="column.dataIndex === 'outsourceId'">
            <a-select
              v-if="isCellEditable('outsourceId') && canQueryOutsource"
              v-model:value="record.outsourceId"
              size="small"
              show-search
              option-filter-prop="label"
              @dropdown-visible-change="setActiveSource('outsource', $event)"
              :options="outsourceSelectOptions(record)"
              placeholder="选择外发工序"
              style="width: 160px"
            >
              <template #option="{ value, label }">{{ label }}<ReferenceLabel :detail="outsourceDetails(value)" /></template>
            </a-select>
            <span v-else>{{ formatCodeName(record.outsourceCode, record.outsourceName) }}</span>
          </template>

          <!-- 加工厂 -->
          <template v-else-if="column.dataIndex === 'factoryId'">
            <PartnerSelect
              v-if="isCellEditable('factoryId') && canRefFactory"
              kind="factory"
              placeholder="选择加工厂"
              :value="record.factoryId"
              :label="formatCodeName(record.factoryCode, record.factoryName, '')"
              @pick="(picked) => handleFactoryPick(record, picked)"
            />
            <span v-else>{{ formatCodeName(record.factoryCode, record.factoryName) }}</span>
          </template>

          <!-- 工序部位 -->
          <template v-else-if="column.dataIndex === 'partId'">
            <a-select
              v-if="isCellEditable('partId') && canQueryPart"
              v-model:value="record.partId"
              size="small"
              allow-clear
              show-search
              option-filter-prop="label"
              @dropdown-visible-change="setActiveSource('part', $event)"
              :options="partSelectOptions(record)"
              placeholder="选择部位"
              style="width: 140px"
            >
              <template #option="{ value, label }">{{ label }}<ReferenceLabel :detail="partDetails(value)" /></template>
            </a-select>
            <span v-else>{{ formatCodeName(record.partCode, record.partName) }}</span>
          </template>

          <!-- 花型编码 -->
          <template v-else-if="column.dataIndex === 'patternCode'">
            <a-input
              v-if="isCellEditable('patternCode')"
              v-model:value="record.patternCode"
              size="small"
              :maxlength="100"
              placeholder="花型编码"
              style="width: 120px"
            />
            <span v-else>{{ record.patternCode || '—' }}</span>
          </template>

          <!-- 花型名称 -->
          <template v-else-if="column.dataIndex === 'patternName'">
            <a-input
              v-if="isCellEditable('patternName')"
              v-model:value="record.patternName"
              size="small"
              :maxlength="200"
              placeholder="花型名称"
              style="width: 130px"
            />
            <span v-else>{{ record.patternName || '—' }}</span>
          </template>

          <!-- 币种 -->
          <template v-else-if="column.dataIndex === 'currencyId'">
            <a-select
              v-if="isCellEditable('currencyId') && canQueryCurrency"
              :value="record.currencyId || undefined"
              size="small"
              allow-clear
              show-search
              option-filter-prop="label"
              @dropdown-visible-change="setActiveSource('currency', $event)"
              :options="currencySelectOptions(record)"
              placeholder="选择币种"
              style="width: 130px"
              @change="(val: Id | undefined) => handleCurrencyChange(record, val ?? null)"
            >
              <template #option="{ value, label }">{{ label }}<ReferenceLabel :detail="currencyDetails(value)" /></template>
            </a-select>
            <span v-else>{{ formatCodeName(record.currencyCode, record.currencyName) }}</span>
          </template>

          <!-- 汇率（decimal(24,10) 字符串模式） -->
          <template v-else-if="column.dataIndex === 'exchangeRate'">
            <a-input-number
              v-if="isCellEditable('exchangeRate')"
              :value="decimalControlValue(record.exchangeRate)"
              size="small"
              :string-mode="true"
              :min="'0'"
              :formatter="decimalInput"
              placeholder="汇率"
              style="width: 130px"
              @update:value="(val: string | number | null) => handleExchangeRateChange(record, val)"
            />
            <span v-else>{{ displayDecimal(record.exchangeRate) }}</span>
          </template>

          <!-- 原币单价 -->
          <template v-else-if="column.dataIndex === 'originalPrice'">
            <a-input-number
              v-if="isCellEditable('originalPrice')"
              :value="decimalControlValue(record.originalPrice)"
              size="small"
              :string-mode="true"
              :min="'0'"
              :formatter="decimalInput"
              placeholder="原币单价"
              style="width: 115px"
              @update:value="(val: string | number | null) => handleOriginalPriceChange(record, val)"
            />
            <span v-else>{{ displayDecimal(record.originalPrice) }}</span>
          </template>

          <!-- 工价 -->
          <template v-else-if="column.dataIndex === 'price'">
            <a-input-number
              v-if="isCellEditable('price')"
              :value="decimalControlValue(record.price)"
              size="small"
              :string-mode="true"
              :min="'0'"
              :formatter="decimalInput"
              placeholder="工价"
              style="width: 115px"
              @update:value="(val: string | number | null) => handlePriceChange(record, val)"
            />
            <span v-else>{{ displayDecimal(record.price) }}</span>
          </template>

          <!-- 其他费用 -->
          <template v-else-if="column.dataIndex === 'otherCost'">
            <a-input-number
              v-if="isCellEditable('otherCost')"
              :value="decimalControlValue(record.otherCost)"
              size="small"
              :string-mode="true"
              :min="'0'"
              :formatter="decimalInput"
              placeholder="其他费用"
              style="width: 110px"
              @update:value="(val: string | number | null) => (record.otherCost = toNullableString(val))"
            />
            <span v-else>{{ displayDecimal(record.otherCost) }}</span>
          </template>

          <!-- 成衣颜色（按本款 product_item_color.id + productItem.colors 授权） -->
          <template v-else-if="column.dataIndex === 'colorIds'">
            <a-select
              v-if="canEditColors && !isAudited && !busy"
              v-model:value="record.colorIds"
              mode="multiple"
              size="small"
              allow-clear
              :max-tag-count="2"
              :options="colorSelectOptions(record)"
              placeholder="选择本款款色"
              style="width: 180px"
            />
            <span v-else>{{ formatColorNames(record) }}</span>
          </template>

          <!-- 工艺说明 -->
          <template v-else-if="column.dataIndex === 'craftRemark'">
            <a-input
              v-if="isCellEditable('craftRemark')"
              v-model:value="record.craftRemark"
              size="small"
              :maxlength="1000"
              placeholder="工艺说明"
              style="width: 160px"
            />
            <span v-else>{{ record.craftRemark || '—' }}</span>
          </template>

          <!-- 备注 -->
          <template v-else-if="column.dataIndex === 'remark'">
            <a-input
              v-if="isCellEditable('remark')"
              v-model:value="record.remark"
              size="small"
              :maxlength="500"
              placeholder="备注"
              style="width: 140px"
            />
            <span v-else>{{ record.remark || '—' }}</span>
          </template>

          <!-- 4 类受保护图片与附件 -->
          <template v-else-if="FILE_COLUMN_MAP[String(column.dataIndex)]">
            <div class="route-file-cell">
              <template v-if="getRowFiles(record, String(column.dataIndex)).length">
                <a-button
                  v-for="(file, idx) in getRowFiles(record, String(column.dataIndex)).slice(0, 2)"
                  :key="file.id"
                  type="link"
                  size="small"
                  class="route-file-link"
                  @click="handleFileAction(file, String(column.dataIndex) === 'attachmentFileIds')"
                >
                  {{ file.fileName || (String(column.dataIndex) === 'attachmentFileIds' ? `附件${idx + 1}` : `图${idx + 1}`) }}
                </a-button>
                <span v-if="getRowFiles(record, String(column.dataIndex)).length > 2" class="route-file-more">
                  +{{ getRowFiles(record, String(column.dataIndex)).length - 2 }}
                </span>
              </template>
              <span v-else class="route-file-empty">—</span>
              <a-button
                v-if="isCellEditable(String(column.dataIndex))"
                type="link"
                size="small"
                @click="openFileManager(record, String(column.dataIndex))"
              >
                管理
              </a-button>
            </div>
          </template>
        </template>
      </RecordTable>
    </a-spin>

    <!-- 多选启用外发工序批量加行弹窗 -->
    <a-modal
      :open="outsourcePickerOpen"
      title="选择外发工序（支持多选批量添加）"
      :width="640"
      :mask-closable="false"
      @cancel="outsourcePickerOpen = false"
    >
      <a-input-search
        v-model:value.trim="outsourceKeyword"
        placeholder="按外发工序编码或名称筛选"
        allow-clear
        style="margin-bottom: 12px"
      />
      <RecordTable
        v-if="outsourcePickerOpen"
        :columns="[...outsourcePickerColumns, ...outsourcePickerFields]"
        :data-source="filteredOutsourceList"
        :pagination="false"
        :loading="loadingOutsources"
        size="small"
        bordered
        row-key="value"
        :row-selection="outsourceRowSelection"
        @local-rows="syncOutsources"
        :scroll="{ y: 340 }"
      />
      <template #footer>
        <div class="modal-left-footer">
          <a-space>
            <a-button @click="outsourcePickerOpen = false">取消</a-button>
            <a-button type="primary" :disabled="!canAddOutsources || loadingOutsources || !pickedOutsourceIds.length" @click="confirmAddOutsources">
              添加所选（{{ pickedOutsourceIds.length }}）
            </a-button>
          </a-space>
        </div>
      </template>
    </a-modal>

    <!-- 受保护图片/附件管理弹窗（支持选文件与 Ctrl+V 贴图上传、受控流预览与下载） -->
    <a-modal
      :open="fileManagerOpen"
      :title="fileManagerTitle"
      :width="620"
      :mask-closable="false"
      @cancel="fileManagerOpen = false"
    >
      <div v-if="activeFileRow" class="paste-upload-zone" tabindex="0" @paste="handlePasteUpload">
        <a-alert
          v-if="!activeFileIsAttachment"
          type="info"
          show-icon
          message="支持点击上传或直接在此区域按 Ctrl+V 粘贴剪贴板图片（受保护私有目录，仅授权用户可预览）"
          style="margin-bottom: 12px"
        />
        <FileUpload
          :default-file-list="activeFileList"
          :folder="FILE_FOLDER_TYPE_ENUM.PRODUCT_TECH_ARCHIVE.value"
          :sub-folder="PRODUCT_TECH_ARCHIVE_SUBFOLDER.ITEM_ROUTE"
          :list-type="activeFileIsAttachment ? 'text' : 'picture-card'"
          :accept="activeFileIsAttachment ? '' : '.png,.jpg,.jpeg,.gif,.bmp,.webp'"
          :max-upload-size="10"
          :max-size="20"
          :disabled="isAudited || !canEditActiveFile"
          :content-reader="readControlledFile"
          :button-text="activeFileIsAttachment ? '上传附件' : '上传图片'"
          @change="handleFileListChange"
        />
        <div v-if="activeFileList.length" class="managed-file-actions">
          <div v-for="file in activeFileList" :key="file.id" class="managed-file-item">
            <span class="managed-file-name">{{ file.fileName || file.id }}</span>
            <a-space :size="4">
              <a-button v-if="!activeFileIsAttachment" type="link" size="small" @click="previewControlledFile(file)">预览</a-button>
              <a-button type="link" size="small" @click="downloadControlledFile(file)">下载</a-button>
            </a-space>
          </div>
        </div>
      </div>
      <template #footer>
        <div class="modal-left-footer">
          <a-space>
            <a-button @click="fileManagerOpen = false">关闭</a-button>
          </a-space>
        </div>
      </template>
    </a-modal>

    <!-- 受控流式图片/PDF 预览 -->
    <FilePreviewModal ref="previewModal" :content-reader="readControlledFile" />

    <!-- 复制工艺弹窗 -->
    <CopyRouteModal ref="copyModal" @copied="afterCopy" />

    <!-- 变更记录面板 -->
    <RecordPanel :open="logPanelOpen" title="款工艺路线变更记录" :dirty="false" @close="logPanelOpen = false">
      <DataChangeLog
        v-if="logPanelOpen && detail"
        :target-data-id="itemId"
        :business-type="DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.PRODUCT_ITEM_ROUTE.value"
        :query-page="queryRouteLogs"
      />
    </RecordPanel>
  </div>
</template>

<script setup lang="ts">
  import { canQueryItem } from '/@/api/business/product/item/item-stage';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import {
    CheckCircleOutlined,
    CopyOutlined,
    DeleteOutlined,
    HistoryOutlined,
    PlusOutlined,
    RollbackOutlined,
    SaveOutlined,
  } from '@ant-design/icons-vue';
  import type { Id } from '/@/types/id';
  import type { SelectOption } from '/@/types/select-option';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { useUserStore } from '/@/store/modules/system/user';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { PRODUCT_ITEM_ROUTE_CHECK_STATE_ENUM, PRODUCT_TECH_ARCHIVE_SUBFOLDER } from '/@/constants/business/product/archive-const';
  import { itemRouteApi } from '/@/api/business/product/item-route/item-route-api';
  import {
    ROUTE_FIELD_LABELS,
    buildRouteSavePayload,
    calcOriginalFromPrice,
    calcPriceFromOriginal,
    toRouteDraftRow,
    validateRouteDraftRows,
    type ProductItemRouteDeleteItemDTO,
    type ProductItemRouteDetailVO,
    type ProductItemRouteDraftRow,
    type ProductItemRouteFileVO,
    type ProductItemRouteVO,
  } from '/@/api/business/product/item-route/item-route-model';
  import { processOutsourceApi } from '/@/api/business/process/outsource/outsource-api';
  import { processPartApi } from '/@/api/business/process/part/part-api';
  import { basicCurrencyApi } from '/@/api/business/basic/currency/currency-api';
  import type { BasicCurrencyVO } from '/@/api/business/basic/currency/currency-model';
  import { fileApi } from '/@/api/support/file-api';
  import { canReference } from '/@/components/business/partner/reference';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { confirmChanges } from '/@/components/framework/record-panel/changes';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import FilePreviewModal from '/@/components/support/file-preview-modal/index.vue';
  import DataChangeLog from '/@/components/support/data-change-log/index.vue';
  import CopyRouteModal from './copy-route-modal.vue';
  import { decimalControlValue, decimalInput, displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  const props = withDefaults(
    defineProps<{
      itemId: Id;
      embedded?: boolean;
    }>(),
    { embedded: false }
  );

  const emit = defineEmits<{ saved: []; audited: [] }>();
  const userStore = useUserStore();

  const FILE_COLUMN_MAP: Record<
    string,
    { label: string; prop: 'imageFiles' | 'colorImageFiles' | 'positionImageFiles' | 'attachmentFiles'; isAttachment: boolean }
  > = {
    imageFileIds: { label: '工艺图', prop: 'imageFiles', isAttachment: false },
    colorImageFileIds: { label: '颜色图示', prop: 'colorImageFiles', isAttachment: false },
    positionImageFileIds: { label: '位置图', prop: 'positionImageFiles', isAttachment: false },
    attachmentFileIds: { label: '附件', prop: 'attachmentFiles', isAttachment: true },
  };

  // -------------------- 权限计算 --------------------
  const canQuery = computed(() => userStore.hasPermission('product:route:query') && canQueryItem(userStore));
  const canSave = computed(() => userStore.hasPermission('product:route:save'));
  const extra = useInlineFields('productItemRoute');
  const canDelete = computed(() => userStore.hasPermission('product:route:delete'));
  const canCopy = computed(() => userStore.hasPermission('product:route:copy'));
  const canAudit = computed(() => userStore.hasPermission('product:route:audit'));
  const canUnaudit = computed(() => userStore.hasPermission('product:route:unaudit'));
  const canLogQuery = computed(() => userStore.hasPermission('product:route:logQuery'));
  const canUploadFile = computed(() => userStore.hasPermission('support:file:upload'));

  const canView = (field: string) => userStore.canViewField('productItemRoute', field);
  const canEdit = (field: string) => userStore.canEditField('productItemRoute', field);
  const canViewItemCode = computed(() => userStore.canViewField('productItem', 'code'));
  const canViewItemName = computed(() => userStore.canViewField('productItem', 'name'));
  const canViewSubItem = computed(() => canView('subItemId') && userStore.canViewField('productItem', 'parts'));
  const canEditSubItem = computed(() => canSave.value && canEdit('subItemId') && userStore.canViewField('productItem', 'parts'));
  // 成衣颜色按本款 productItem.colors + productItemRoute.colorIds 独立授权（绝不混用 productColor）
  const canViewColors = computed(() => canView('colorIds') && userStore.canViewField('productItem', 'colors'));
  const canEditColors = computed(() => canSave.value && canEdit('colorIds') && userStore.canViewField('productItem', 'colors'));
  const canRefFactory = computed(() => canReference('factory'));
  const canQueryOutsource = computed(() => userStore.hasPermission('process:outsource:query'));
  const canQueryPart = computed(() => userStore.hasPermission('process:part:query'));
  const canQueryCurrency = computed(() => userStore.hasPermission('basic:currency:query'));
  const canAutoFillExchangeRate = computed(
    () => userStore.canViewField('basicCurrency', 'exchangeRate') && canEdit('exchangeRate')
  );

  // -------------------- 状态 --------------------
  const loading = ref(false);
  const loadFailed = ref(false);
  const loadFailure = ref('');
  const saving = ref(false);
  const auditing = ref(false);
  const pasting = ref(false);
  const busy = computed(() => loading.value || saving.value || auditing.value || pasting.value);

  const detail = ref<ProductItemRouteDetailVO | null>(null);
  const rowColumns = useRowColumns(extra.design);
  const originalRows = ref<ProductItemRouteVO[]>([]);
  const draftRows = ref<ProductItemRouteDraftRow[]>([]);
  const deletedItems = ref<ProductItemRouteDeleteItemDTO[]>([]);
  const selectedRowKeys = ref<string[]>([]);
  const routeTable = ref<{ hasQuery: boolean; reset(): void; captureScroll?: () => () => Promise<void> }>();
  let matchedRoutes = new Set<string>();
  let matchedOutsources = new Set<SelectOption['value']>();

  const isSetItem = computed(() => Boolean(detail.value?.setFlag));
  const isAudited = computed(
    () => (detail.value?.header?.checkState ?? 0) === PRODUCT_ITEM_ROUTE_CHECK_STATE_ENUM.CHECKED.value
  );

  // 外部候选缓存
  const activeSource = ref<string>();
  const outsourceOptions = ref<SelectOption[]>([]);
  const loadingOutsources = ref(false);
  const partOptions = ref<SelectOption[]>([]);
  const effectiveCurrencies = ref<BasicCurrencyVO[]>([]);

  const previewModal = ref<InstanceType<typeof FilePreviewModal>>();
  const copyModal = ref<InstanceType<typeof CopyRouteModal>>();
  const logPanelOpen = ref(false);

  // 多选外发工序弹窗
  const outsourcePickerOpen = ref(false);
  const outsourceKeyword = ref('');
  const pickedOutsourceIds = ref<Id[]>([]);
  const outsourcePickerColumns = [
    { title: '外发工序', dataIndex: 'label', key: 'label' },
  ];

  // 文件管理弹窗
  const fileManagerOpen = ref(false);
  const activeFileRow = ref<ProductItemRouteDraftRow | null>(null);
  const rowSheet = computed(() => ({id:detail.value?.header?.version ? detail.value.itemId : undefined, routes:draftRows.value}));
  provideRowSheet(() => rowSheet.value, () => canSave.value && !isAudited.value && !busy.value);
  const activeFileField = ref<string>('imageFileIds');

  let mounted = true;
  let loadSeq = 0;
  let tempRowCounter = 0;

  // -------------------- 表格列构建（按字段查看权裁剪） --------------------
  interface RouteTableColumn {
    title: string;
    dataIndex: string;
    key: string;
    width?: number;
    visible?: () => boolean;
  }

  const baseColumnDefs: RouteTableColumn[] = [
    { title: '序号', dataIndex: 'sortOrder', key: 'sortOrder', width: 92, visible: () => canView('sortOrder') },
    { title: '子款号', dataIndex: 'subItemId', key: 'subItemId', width: 165, visible: () => canViewSubItem.value && isSetItem.value },
    { title: '外发工序', dataIndex: 'outsourceId', key: 'outsourceId', width: 175, visible: () => canView('outsourceId') },
    { title: '加工厂', dataIndex: 'factoryId', key: 'factoryId', width: 185, visible: () => canView('factoryId') },
    { title: '工序部位', dataIndex: 'partId', key: 'partId', width: 155, visible: () => canView('partId') },
    { title: '花型编码', dataIndex: 'patternCode', key: 'patternCode', width: 135, visible: () => canView('patternCode') },
    { title: '花型名称', dataIndex: 'patternName', key: 'patternName', width: 145, visible: () => canView('patternName') },
    { title: '币种', dataIndex: 'currencyId', key: 'currencyId', width: 145, visible: () => canView('currencyId') },
    { title: '汇率', dataIndex: 'exchangeRate', key: 'exchangeRate', width: 145, visible: () => canView('exchangeRate') },
    { title: '原币单价', dataIndex: 'originalPrice', key: 'originalPrice', width: 130, visible: () => canView('originalPrice') },
    { title: '工价', dataIndex: 'price', key: 'price', width: 130, visible: () => canView('price') },
    { title: '其他费用', dataIndex: 'otherCost', key: 'otherCost', width: 125, visible: () => canView('otherCost') },
    { title: '成衣颜色', dataIndex: 'colorIds', key: 'colorIds', width: 195, visible: () => canViewColors.value },
    { title: '工艺说明', dataIndex: 'craftRemark', key: 'craftRemark', width: 175, visible: () => canView('craftRemark') },
    { title: '工艺图', dataIndex: 'imageFileIds', key: 'imageFileIds', width: 150, visible: () => canView('imageFileIds') },
    { title: '颜色图示', dataIndex: 'colorImageFileIds', key: 'colorImageFileIds', width: 150, visible: () => canView('colorImageFileIds') },
    { title: '位置图', dataIndex: 'positionImageFileIds', key: 'positionImageFileIds', width: 150, visible: () => canView('positionImageFileIds') },
    { title: '附件', dataIndex: 'attachmentFileIds', key: 'attachmentFileIds', width: 150, visible: () => canView('attachmentFileIds') },
    { title: '备注', dataIndex: 'remark', key: 'remark', width: 155, visible: () => canView('remark') },
  ];

  function buildVisibleBaseColumns() {
    return baseColumnDefs
      .filter((col) => (col.visible ? col.visible() : true))
      .map(({ visible: _visible, ...rest }) => rest);
  }

  const columns = ref(buildVisibleBaseColumns());
  const columnSignature = computed(() =>
    baseColumnDefs
      .filter((col) => (col.visible ? col.visible() : true))
      .map((col) => col.dataIndex)
      .join(',')
  );

  watch(columnSignature, () => {
    columns.value = buildVisibleBaseColumns();
    selectedRowKeys.value = [];
  });

  function handleColumnsChange(nextColumns: RouteTableColumn[]) {
    const allowedKeys = new Set(buildVisibleBaseColumns().map((c) => c.dataIndex));
    columns.value = permittedColumns(nextColumns, (c) => allowedKeys.has(c.dataIndex));
  }

  function syncRoutes(rows: ProductItemRouteDraftRow[]) {
    matchedRoutes = new Set(rows.map((row) => row.rowKey));
    selectedRowKeys.value = selectedRowKeys.value.filter((key) => matchedRoutes.has(key));
  }
  const rowSelection = computed(() => ({
    selectedRowKeys: selectedRowKeys.value,
    onChange: (keys: string[]) => {
      if (busy.value || isAudited.value) return;
      selectedRowKeys.value = keys.filter((key) => matchedRoutes.has(key));
    },
    getCheckboxProps: () => ({ disabled: busy.value || isAudited.value }),
  }));

  function isCellEditable(field: string) {
    return canSave.value && !isAudited.value && !busy.value && !loadFailed.value && canEdit(field);
  }

  // -------------------- 候选加载与展示格式化 --------------------
  async function loadExternalOptions() {
    const session = captureSession();
    const tasks: Promise<unknown>[] = [];
    if (canQueryOutsource.value && canView('outsourceId')) {
      loadingOutsources.value = true;
      tasks.push(
        processOutsourceApi
          .queryOptions({ onlyEnabled: true })
          .then((res) => {
            if (isCurrentSession(session)) outsourceOptions.value = res.data || [];
          })
          .catch(() => undefined)
          .finally(() => {
            loadingOutsources.value = false;
          })
      );
    }
    if (canQueryPart.value && canView('partId')) {
      tasks.push(
        processPartApi
          .queryOptions({ onlyEnabled: true })
          .then((res) => {
            if (isCurrentSession(session)) partOptions.value = res.data || [];
          })
          .catch(() => undefined)
      );
    }
    if (canQueryCurrency.value && canView('currencyId')) {
      tasks.push(
        basicCurrencyApi
          .effectiveRates()
          .then((res) => {
            if (isCurrentSession(session)) effectiveCurrencies.value = res.data || [];
          })
          .catch(() => undefined)
      );
    }
    await Promise.all(tasks);
  }

  function formatCodeName(code?: string | null, name?: string | null, emptyText = '—'): string {
    const text = [code, name].filter(Boolean).join(' · ');
    return text || emptyText;
  }

  function formatSubItemLabel(row: ProductItemRouteDraftRow): string {
    if (!row.subItemId) return '—';
    const opt = detail.value?.subItemOptions?.find((s) => s.id === row.subItemId);
    return formatCodeName(opt?.code ?? row.subItemCode, opt?.name ?? row.subItemName);
  }

  function subItemSelectOptions(row: ProductItemRouteDraftRow) {
    const list = (detail.value?.subItemOptions || []).map((opt) => ({
      value: opt.id,
      label: formatCodeName(opt.code, opt.name, opt.id),
    }));
    if (row.subItemId && !list.some((o) => o.value === row.subItemId)) {
      list.unshift({
        value: row.subItemId,
        label: formatCodeName(row.subItemCode, row.subItemName, row.subItemId),
      });
    }
    return list;
  }

  function outsourceSelectOptions(row: ProductItemRouteDraftRow) {
    const list = outsourceOptions.value.map((o) => ({ value: o.value as Id, label: o.label }));
    if (row.outsourceId && !list.some((o) => o.value === row.outsourceId)) {
      list.unshift({
        value: row.outsourceId,
        label: formatCodeName(row.outsourceCode, row.outsourceName, row.outsourceId),
      });
    }
    return list;
  }

  function partSelectOptions(row: ProductItemRouteDraftRow) {
    const list = partOptions.value.map((o) => ({ value: o.value as Id, label: o.label }));
    if (row.partId && !list.some((o) => o.value === row.partId)) {
      list.unshift({
        value: row.partId,
        label: formatCodeName(row.partCode, row.partName, row.partId),
      });
    }
    return list;
  }

  function currencySelectOptions(row: ProductItemRouteDraftRow) {
    const list = effectiveCurrencies.value.map((c) => ({
      value: c.id,
      label: formatCodeName(c.code, c.name, c.id),
    }));
    if (row.currencyId && !list.some((o) => o.value === row.currencyId)) {
      list.unshift({
        value: row.currencyId,
        label: formatCodeName(row.currencyCode, row.currencyName, row.currencyId),
      });
    }
    return list;
  }

  function colorSelectOptions(row: ProductItemRouteDraftRow) {
    const list = (detail.value?.colorOptions || []).map((c) => ({
      value: c.id,
      label: formatCodeName(c.code, c.name, c.id),
    }));
    for (const colorId of row.colorIds) {
      if (!list.some((o) => o.value === colorId)) {
        list.push({ value: colorId, label: colorId });
      }
    }
    return list;
  }

  const colorLabels = computed(() => new Map((detail.value?.colorOptions || []).map((c) => [c.id, formatCodeName(c.code, c.name)])));
  function formatColorNames(row: ProductItemRouteDraftRow): string {
    if (!row.colorIds?.length) return '—';
    // 已重新选色时优先采用当前行的选项，避免仍按加载时的旧颜色筛选。
    const labels = row.colorIds.map((id) => colorLabels.value.get(id));
    if (labels.every((label) => !label) && row.colorNames?.length) return row.colorNames.join('、');
    return labels.map((label) => label || '—').join('、');
  }

  // 列头按当前可见的编码、名称查找，不要求输入关联主键。
  function routeValue(row: ProductItemRouteDraftRow, field: string) {
    switch (field) {
      case 'subItemId': return formatSubItemLabel(row);
      case 'outsourceId':
        return (canQueryOutsource.value && outsourceOptions.value.find((o) => o.value === row.outsourceId)?.label)
          || formatCodeName(row.outsourceCode, row.outsourceName);
      case 'factoryId': return formatCodeName(row.factoryCode, row.factoryName);
      case 'partId':
        return row.partId ? (canQueryPart.value && partOptions.value.find((o) => o.value === row.partId)?.label)
          || formatCodeName(row.partCode, row.partName) : '';
      case 'currencyId': return formatCodeName(row.currencyCode, row.currencyName);
      case 'colorIds': return formatColorNames(row);
      case 'imageFileIds':
      case 'colorImageFileIds':
      case 'positionImageFileIds':
      case 'attachmentFileIds':
        return getRowFiles(row, field).map((file) => file.fileName).join('、');
      default: return Reflect.get(row, field);
    }
  }

  // -------------------- 联动计算 --------------------
  function toNullableString(val: string | number | null | undefined): string | null {
    if (val === null || val === undefined || String(val).trim() === '') return null;
    return String(val);
  }

  function handleFactoryPick(row: ProductItemRouteDraftRow, picked?: { id: Id; code?: string; name: string }) {
    row.factoryId = picked?.id ?? null;
    row.factoryCode = picked?.code ?? null;
    row.factoryName = picked?.name ?? null;
  }

  function handleCurrencyChange(row: ProductItemRouteDraftRow, currencyId: Id | null) {
    row.currencyId = currencyId;
    if (!currencyId) {
      row.currencyCode = null;
      row.currencyName = null;
      return;
    }
    const matched = effectiveCurrencies.value.find((c) => c.id === currencyId);
    if (matched) {
      row.currencyCode = matched.code ?? null;
      row.currencyName = matched.name ?? null;
      // 仅当同时具备 basicCurrency.exchangeRate 查看权与 productItemRoute.exchangeRate 修改权才自动带出 10 位高精度汇率
      if (canAutoFillExchangeRate.value && matched.exchangeRate !== undefined && matched.exchangeRate !== null) {
        row.exchangeRate = matched.exchangeRate;
        if (canEdit('price')) {
          const suggested = calcPriceFromOriginal(row.originalPrice, row.exchangeRate);
          if (suggested !== null) row.price = suggested;
        }
      }
    }
  }

  function handleExchangeRateChange(row: ProductItemRouteDraftRow, val: string | number | null) {
    row.exchangeRate = toNullableString(val);
    if (canEdit('price')) {
      const suggested = calcPriceFromOriginal(row.originalPrice, row.exchangeRate);
      if (suggested !== null) row.price = suggested;
    }
  }

  function handleOriginalPriceChange(row: ProductItemRouteDraftRow, val: string | number | null) {
    row.originalPrice = toNullableString(val);
    if (canEdit('price')) {
      const suggested = calcPriceFromOriginal(row.originalPrice, row.exchangeRate);
      if (suggested !== null) row.price = suggested;
    }
  }

  function handlePriceChange(row: ProductItemRouteDraftRow, val: string | number | null) {
    row.price = toNullableString(val);
    if (canEdit('originalPrice')) {
      const suggested = calcOriginalFromPrice(row.price, row.exchangeRate);
      if (suggested !== null) row.originalPrice = suggested;
    }
  }

  // -------------------- 受保护文件预览、下载、管理与 Ctrl+V 贴图 --------------------
  function getRowFiles(row: ProductItemRouteDraftRow, field: string): ProductItemRouteFileVO[] {
    const meta = FILE_COLUMN_MAP[field];
    return meta ? row[meta.prop] : [];
  }

  const activeFileMeta = computed(() => FILE_COLUMN_MAP[activeFileField.value]);
  const activeFileIsAttachment = computed(() => Boolean(activeFileMeta.value?.isAttachment));
  const activeFileTitle = computed(() => ROUTE_FIELD_LABELS[activeFileField.value] || '文件');
  const fileManagerTitle = computed(() => `管理${activeFileTitle.value}`);
  const canEditActiveFile = computed(() => isCellEditable(activeFileField.value));
  const activeFileList = computed<ProductItemRouteFileVO[]>(() => {
    if (!activeFileRow.value || !activeFileMeta.value) return [];
    return activeFileRow.value[activeFileMeta.value.prop];
  });

  function openFileManager(row: ProductItemRouteDraftRow, field: string) {
    activeFileRow.value = row;
    activeFileField.value = field;
    fileManagerOpen.value = true;
  }

  function handleFileListChange(files: UploadPreviewFile[]) {
    if (!activeFileRow.value || !activeFileMeta.value) return;
    activeFileRow.value[activeFileMeta.value.prop] = files
      .filter((f): f is UploadPreviewFile & { id: Id } => Boolean(f.id))
      .map((f) => ({
        id: f.id,
        fileName: f.fileName || f.name || '',
        fileType: f.fileType || f.type || '',
      }));
  }

  async function readControlledFile(file: UploadPreviewFile): Promise<Blob> {
    if (!file.id) throw new Error('文件缺少标识');
    return await itemRouteApi.fetchFileBlob(file.id);
  }

  function previewControlledFile(file: ProductItemRouteFileVO) {
    void previewModal.value?.showPreview(file);
  }

  async function downloadControlledFile(file: ProductItemRouteFileVO) {
    try {
      await itemRouteApi.downloadFile(file.id);
    } catch (error) {
      if (!isStaleSessionError(error)) errorReporter.captureError(error);
    }
  }

  function handleFileAction(file: ProductItemRouteFileVO, isAttachment: boolean) {
    if (isAttachment) {
      void downloadControlledFile(file);
    } else {
      previewControlledFile(file);
    }
  }

  async function handlePasteUpload(event: ClipboardEvent) {
    if (activeFileIsAttachment.value || !activeFileRow.value || !activeFileMeta.value) return;
    if (!canEditActiveFile.value || !canUploadFile.value || pasting.value) return;
    const items = event.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) imageFiles.push(file);
      }
    }
    if (!imageFiles.length) return;
    event.preventDefault();
    const list = activeFileRow.value[activeFileMeta.value.prop];
    if (list.length + imageFiles.length > 10) {
      message.warning('单个图片字段最多上传 10 张图片');
      return;
    }
    const session = captureSession();
    pasting.value = true;
    try {
      for (const file of imageFiles) {
        const formData = new FormData();
        formData.append('file', file, file.name || `paste-${Date.now()}.png`);
        const res = await fileApi.upload(
          formData,
          FILE_FOLDER_TYPE_ENUM.PRODUCT_TECH_ARCHIVE.value,
          PRODUCT_TECH_ARCHIVE_SUBFOLDER.ITEM_ROUTE
        );
        if (!isCurrentSession(session)) return;
        const uploaded = res.data;
        if (uploaded?.id) {
          list.push({
            id: uploaded.id,
            fileName: uploaded.fileName || file.name || '粘贴图片.png',
            fileType: uploaded.fileType || file.type,
          });
        }
      }
      message.success(`已粘贴上传 ${imageFiles.length} 张图片`);
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      pasting.value = false;
    }
  }

  // -------------------- 多选启用外发工序批量加行 --------------------
  const canAddOutsources = computed(() => !!detail.value && !loadFailed.value && canQueryOutsource.value && isCellEditable('outsourceId'));
  function syncOutsources(rows: SelectOption[]) {
    matchedOutsources = new Set(rows.map((row) => row.value));
    pickedOutsourceIds.value = pickedOutsourceIds.value.filter((key) => matchedOutsources.has(key));
  }
  const filteredOutsourceList = computed(() => {
    const kw = outsourceKeyword.value.toLowerCase();
    return outsourceOptions.value.filter((item) => !kw || String(item.label || '').toLowerCase().includes(kw));
  });

  const outsourceRowSelection = computed(() => ({
    selectedRowKeys: pickedOutsourceIds.value,
    onChange: (keys: Id[]) => {
      if (!outsourcePickerOpen.value || !canAddOutsources.value || loadingOutsources.value) return;
      pickedOutsourceIds.value = keys.filter((key) => matchedOutsources.has(key));
    },
  }));

  function openOutsourcePicker() {
    if (!canAddOutsources.value) return;
    outsourceKeyword.value = '';
    pickedOutsourceIds.value = [];
    outsourcePickerOpen.value = true;
    if (!outsourceOptions.value.length && canQueryOutsource.value) {
      void loadExternalOptions();
    }
  }

  function confirmAddOutsources() {
    if (!outsourcePickerOpen.value || !canAddOutsources.value || loadingOutsources.value || !pickedOutsourceIds.value.length) return;
    const sources = new Map(filteredOutsourceList.value.map((option) => [option.value, option]));
    if (!pickedOutsourceIds.value.every((id) => matchedOutsources.has(id) && sources.has(id))) return;
    routeTable.value?.reset();
    let maxSort = draftRows.value.reduce((acc, row) => Math.max(acc, row.sortOrder ?? 0), 0);
    for (const outsourceId of pickedOutsourceIds.value) {
      const opt = sources.get(outsourceId);
      maxSort += 1;
      draftRows.value.push({
        rowKey: `new-${++tempRowCounter}`,
        sortOrder: maxSort,
        outsourceId,
        outsourceName: opt?.label ?? null,
        colorIds: [],
        imageFiles: [],
        colorImageFiles: [],
        positionImageFiles: [],
        attachmentFiles: [],
      });
    }
    outsourcePickerOpen.value = false;
    pickedOutsourceIds.value = [];
  }

  // -------------------- 加载、草稿差异与保存 --------------------
  function clearDetail() {
    activeSource.value = undefined;
    extra.discardLoad();
    detail.value = null;
    originalRows.value = [];
    draftRows.value = [];
    deletedItems.value = [];
    selectedRowKeys.value = [];
    fileManagerOpen.value = false;
    activeFileRow.value = null;
    matchedRoutes.clear();
  }

  async function reload(saved?: { version: number; detail?: ProductItemRouteDetailVO }) {
    const seq = ++loadSeq;
    const session = captureSession();
    const itemId = props.itemId;
    const current = () => mounted && seq === loadSeq && itemId === props.itemId && isCurrentSession(session);
    outsourcePickerOpen.value = false;
    pickedOutsourceIds.value = [];
    const checked = saved ? selectedRowKeys.value : [];
    if (!saved) selectedRowKeys.value = [];
    loading.value = !saved;
    loadFailed.value = false;
    loadFailure.value = '';
    try {
      if (!itemId || !canQuery.value) {
        clearDetail();
        return false;
      }
      // 新版保存接口直接返回最新整款明细。旧响应和动态字段单独保存按同一款号回读。
      const data = saved?.detail ?? (await itemRouteApi.queryDetail(itemId)).data;
      if (!current()) return false;
      if (!canQuery.value || data?.itemId !== itemId || data.header?.itemId !== itemId ||
        !Number.isSafeInteger(data.header.version) || !Array.isArray(data.routes) ||
        (saved && data.header.version <= saved.version) ||
        data.routes.some((row) => !row.id || row.itemId !== itemId || !Number.isSafeInteger(row.version))) {
        throw new Error('款工艺路线版本或归属不匹配，请刷新后核对');
      }
      await extra.load(data.header.version ? data.itemId : undefined, data.header.version, false, undefined, undefined, !!saved);
      if (!current()) return false;
      if (!canQuery.value || (saved && (!extra.ready.value || extra.problem.value || extra.recordId.value !== itemId))) {
        throw new Error('无法核对工艺路线的动态字段或权限');
      }
      const originals = data.routes.map((row) => structuredClone(row));
      detail.value = data;
      originalRows.value = originals;
      draftRows.value = originals.map(toRouteDraftRow);
      deletedItems.value = [];
      const ids = new Set(originals.map((row) => row.id));
      selectedRowKeys.value = isAudited.value ? [] : checked.filter((key) => ids.has(key));
      return true;
    } catch (error) {
      if (current() && !isStaleSessionError(error)) {
        clearDetail();
        loadFailed.value = true;
        errorReporter.captureError(error);
      }
      return false;
    } finally {
      if (current()) loading.value = false;
    }
  }

  async function afterSave(version: number, data?: ProductItemRouteDetailVO, restore?: () => Promise<void>) {
    const itemId = props.itemId;
    const session = captureSession();
    const seq = loadSeq + 1;
    const refreshed = await reload({ version, detail: data });
    if (!mounted || seq !== loadSeq || itemId !== props.itemId || !isCurrentSession(session)) return false;
    emit('saved');
    if (!refreshed) {
      loadFailed.value = true;
      loadFailure.value = '款工艺路线已保存，未能读取最新资料。请刷新核对。';
      message.warning(loadFailure.value);
      return false;
    }
    await nextTick();
    if (!mounted || seq !== loadSeq || itemId !== props.itemId || !isCurrentSession(session)) return false;
    await restore?.();
    return !hasUnsavedChanges();
  }

  async function afterCopy(id: Id) {
    if (!detail.value || busy.value || detail.value.itemId !== id || props.itemId !== id) return;
    saving.value = true;
    try {
      await afterSave(detail.value.header.version, undefined, routeTable.value?.captureScroll?.());
    } finally {
      saving.value = false;
    }
  }

  function computeDiff() {
    if (!detail.value) {
      return {
        payload: { itemId: props.itemId, headerVersion: 0, rows: [] },
        changedFields: [] as string[],
        hasChanges: false,
      };
    }
    return buildRouteSavePayload({
      itemId: detail.value.itemId,
      headerVersion: detail.value.header?.version ?? 0,
      draftRows: draftRows.value,
      originalRows: originalRows.value,
      deletedItems: deletedItems.value,
      setFlag: isSetItem.value,
      canEdit,
      canEditSubItem: canEditSubItem.value,
      canEditColors: canEditColors.value,
      patchColumns: (row,prior,output) => rowColumns.patch('routes',row,prior,output),
      canDelete: canDelete.value,
    });
  }

  function hasUnsavedChanges(): boolean {
    if (!detail.value || isAudited.value) return false;
    return extra.dirty.value || computeDiff().hasChanges;
  }

  function resetToBaseline() {
    extra.reset();
    draftRows.value = originalRows.value.map(toRouteDraftRow);
    deletedItems.value = [];
    selectedRowKeys.value = [];
  }

  function validateDraft(): string | null {
    return validateRouteDraftRows(draftRows.value, {
      canView,
      canEdit,
      canViewSubItem: isSetItem.value ? canViewSubItem.value : canView('subItemId'),
    });
  }

  async function saveInternal(): Promise<boolean> {
    if (!detail.value || detail.value.itemId !== props.itemId || !canQuery.value || loadFailed.value || busy.value || isAudited.value || !canSave.value) return false;
    const { payload, hasChanges } = computeDiff();
    const invalid = rowColumns.missing(rowSheet.value, {routes:originalRows.value}, () => true);
    if (invalid) {
      message.warning(invalid.message);
      return false;
    }
    if (!extra.validate()) return false;
    if (!hasChanges && !extra.dirty.value) {
      message.info('没有需要保存的变更');
      return true;
    }
    const errorMsg = hasChanges || !detail.value.header?.version ? validateDraft() : null;
    if (errorMsg) {
      message.warning(errorMsg);
      return false;
    }
    const session = captureSession();
    const seq = loadSeq;
    const current = () => mounted && seq === loadSeq && props.itemId === payload.itemId && isCurrentSession(session);
    const restore = routeTable.value?.captureScroll?.();
    saving.value = true;
    let submitted = false;
    try {
      let data: ProductItemRouteDetailVO | undefined;
      if (hasChanges || !detail.value.header?.version) {
        const body = extra.attach(payload);
        submitted = true;
        data = (await itemRouteApi.save(body))?.data || undefined;
      } else {
        submitted = true;
        await extra.saveOnly();
      }
      if (!current()) return false;
      const refreshed = await afterSave(payload.headerVersion, data, restore);
      if (refreshed) message.success('款工艺路线已保存');
      return refreshed;
    } catch (error) {
      if (current() && !isStaleSessionError(error)) {
        const { code } = readSaveFailure(error);
        if (submitted && (code == null || code === 30004 || code === 30038)) {
          // 保留草稿供核对，阻止旧版本经工具栏或离开确认框再次提交。
          loadFailed.value = true;
          loadFailure.value = code === 30038 ? '版本或权限已变化，请刷新核对后再操作' : '提交结果未确认，请刷新核对后再操作';
        }
        errorReporter.captureError(error);
      }
      return false;
    } finally {
      saving.value = false;
    }
  }

  async function handleSave() {
    await saveInternal();
  }

  function handleDeleteSelected() {
    if (loadFailed.value || !canDelete.value || isAudited.value || busy.value || !selectedRowKeys.value.length) return;
    const keySet = new Set(selectedRowKeys.value.filter((key) => matchedRoutes.has(key)));
    if (!keySet.size || keySet.size !== selectedRowKeys.value.length) return;
    const remaining: ProductItemRouteDraftRow[] = [];
    for (const row of draftRows.value) {
      if (keySet.has(row.rowKey)) {
        if (row.id !== undefined && row.version !== undefined) {
          deletedItems.value.push({ id: row.id, version: row.version });
        }
      } else {
        remaining.push(row);
      }
    }
    draftRows.value = remaining;
    selectedRowKeys.value = [];
    message.info('已移除选中行，点击「保存」后生效');
  }

  async function handleOpenCopy() {
    if (loadFailed.value || !detail.value || isAudited.value || busy.value) return;
    if (hasUnsavedChanges()) {
      const ok = await requestClose('继续');
      if (!ok) return;
    }
    copyModal.value?.openModal(detail.value);
  }

  async function handleAudit() {
    if (loadFailed.value || !detail.value || busy.value || isAudited.value || !canAudit.value) return;
    if (hasUnsavedChanges()) {
      message.warning('当前存在未保存的工艺路线修改，请先保存后再审核');
      return;
    }
    if (!originalRows.value.length) {
      message.warning('当前款号暂无工艺路线，不可审核');
      return;
    }
    const session = captureSession();
    auditing.value = true;
    try {
      await itemRouteApi.audit({ itemId: detail.value.itemId, headerVersion: detail.value.header?.version ?? 0 });
      if (!isCurrentSession(session)) return;
      message.success('工艺路线审核成功');
      await reload();
      emit('audited');
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      auditing.value = false;
    }
  }

  async function handleUnaudit() {
    if (loadFailed.value || !detail.value || busy.value || !isAudited.value || !canUnaudit.value) return;
    const session = captureSession();
    auditing.value = true;
    try {
      await itemRouteApi.unaudit({ itemId: detail.value.itemId, headerVersion: detail.value.header?.version ?? 0 });
      if (!isCurrentSession(session)) return;
      message.success('已撤消审核，工艺路线恢复可编辑状态');
      await reload();
      emit('audited');
    } catch (error) {
      if (isCurrentSession(session) && !isStaleSessionError(error)) {
        errorReporter.captureError(error);
      }
    } finally {
      auditing.value = false;
    }
  }

  async function handleManualRefresh() {
    if (hasUnsavedChanges()) {
      const ok = await requestClose('刷新');
      if (!ok) return;
    }
    await reload();
  }

  async function queryRouteLogs(params: Record<string, unknown>) {
    return await itemRouteApi.queryLogs(props.itemId, {
      pageNum: Number(params.pageNum || 1),
      pageSize: Number(params.pageSize || 20),
      keywords: typeof params.keywords === 'string' ? params.keywords : undefined,
    });
  }

  /**
   * 统一离开/关闭/切换检查钩子（供独立页面切款及款号详情全部退出路径调用）。
   * 返回 true 表示可继续离开；返回 false 表示中止离开并保留当前现场。
   */
  async function requestClose(destination = '切换'): Promise<boolean> {
    if (busy.value) return false;
    if (!hasUnsavedChanges()) return true;
    const { changedFields } = computeDiff();
    if (extra.dirty.value) changedFields.push('动态字段');
    const labels = changedFields.length ? changedFields.map((label) => `款工艺路线 · ${label}`) : ['款工艺路线'];
    const decision = await confirmChanges(labels, !loadFailed.value && canSave.value && !isAudited.value, '保存工艺路线', destination);
    if (decision === 'stay') return false;
    if (decision === 'discard') {
      resetToBaseline();
      return true;
    }
    return await saveInternal();
  }

  function handleBeforeUnload(event: BeforeUnloadEvent) {
    if (!hasUnsavedChanges()) return;
    event.preventDefault();
    event.returnValue = true;
  }

  watch(
    () => props.itemId,
    () => {
      void reload();
    },
    { immediate: true }
  );

  onMounted(() => {
    void loadExternalOptions();
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', handleBeforeUnload);
    }
  });

  onBeforeUnmount(() => {
    mounted = false;
    ++loadSeq;
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    }
  });

  defineExpose({ requestClose, hasUnsavedChanges, reload, saving });

  const readRoute = computed(() => canQuery.value && !loading.value && !loadFailed.value && detail.value?.itemId === props.itemId);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, undefined, () => [...columns.value, ...rowColumns.columns('routes'), ...referenceColumns.value],
  );
  function routeReference(field: 'outsourceId' | 'factoryId' | 'partId' | 'currencyId', source: string, label: string) {
    return useReferenceFields<ProductItemRouteDraftRow>({
      source, label, slot: field, rows: () => draftRows.value, id: (row) => row[field],
      enabled: () => readRoute.value && canView(field) && referenceVisible(field) &&
        (field !== 'factoryId' || canRefFactory.value),
    });
  }
  const routeReferences = [
    routeReference('outsourceId', 'processOutsource', '外发工序'),
    routeReference('factoryId', 'partnerFactory', '加工厂'),
    routeReference('partId', 'processPart', '工序部位'),
    routeReference('currencyId', 'basicCurrency', '币种'),
  ];
  const referenceColumns = computed(() => routeReferences.flatMap(({ columns }) => columns.value));
  const { columns: outsourcePickerFields } = useReferenceFields<SelectOption>({
    source: 'processOutsource', label: '外发工序', slot: 'outsource', rows: () => filteredOutsourceList.value,
    id: (row) => typeof row.value === 'string' ? row.value : undefined,
    enabled: () => readRoute.value && outsourcePickerOpen.value && canView('outsourceId') && canQueryOutsource.value,
  });
  function setActiveSource(field: string, open: boolean) {
    if (open) activeSource.value = field;
    else if (activeSource.value === field) activeSource.value = undefined;
  }
  const outsourceDetails = useReferenceOptions({
    source: 'processOutsource', label: '外发工序', rows: () => outsourceOptions.value,
    enabled: () => activeSource.value === 'outsource' && readRoute.value && canView('outsourceId') && canEdit('outsourceId') && canQueryOutsource.value,
  });
  const partDetails = useReferenceOptions({
    source: 'processPart', label: '工序部位', rows: () => partOptions.value,
    enabled: () => activeSource.value === 'part' && readRoute.value && canView('partId') && canEdit('partId') && canQueryPart.value,
  });
  const currencyDetails = useReferenceOptions({
    source: 'basicCurrency', label: '币种', rows: () => effectiveCurrencies.value.map(({ id }) => ({ value: id })),
    enabled: () => activeSource.value === 'currency' && readRoute.value && canView('currencyId') && canEdit('currencyId') && canQueryCurrency.value,
  });
</script>

<style scoped lang="less">
  .item-route-panel {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .route-header-summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 12px;
    border-radius: 6px;
    border: 1px solid var(--di-line, var(--ant-color-border-secondary));
    background: var(--di-surface, var(--ant-color-bg-container));
  }
  .route-summary-left {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .route-item-badge {
    font-weight: 600;
  }
  .route-item-name {
    color: var(--di-secondary);
  }
  .route-audit-meta {
    font-size: 12px;
    color: var(--di-secondary);
  }
  .route-file-cell {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
  }
  .route-file-link {
    padding: 0 2px;
    height: auto;
    max-width: 88px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .route-file-more,
  .route-file-empty {
    font-size: 12px;
    color: var(--di-secondary);
  }
  .paste-upload-zone {
    outline: none;
  }
  .managed-file-actions {
    margin-top: 12px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .managed-file-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 4px 8px;
    border-radius: 4px;
    border: 1px solid var(--di-line, var(--ant-color-border-secondary));
  }
  .managed-file-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
  }
  .modal-left-footer {
    display: flex;
    justify-content: flex-start;
  }
</style>
