<template>
  <section ref="sheetHost" class="sheet" :data-change-field="group">
    <header>
      <RowSettings :group="group" />
      <strong>{{ def.title }} · {{ rows.length }} 行</strong>
      <a-space wrap v-if="editable && !sampleFixed">
        <ArchiveSelect
          v-if="group !== 'milestones' && canItem"
          source="productItem" source-label="款号"
          :enabled="user.hasPermission('order:productionorder:query') && user.canViewField('productionOrder', group) && lineView('itemId')"
          v-model:value="styleId"
          style="width: min(240px, 68vw)"
          :options="styles"
          placeholder="选择单内款号"
        />
        <a-button v-if="canBringSizes" :loading="loading" :disabled="!styleId || busy" data-design-trigger="saved"
          :data-design-button="def.title + '·按款号生成尺码组'" @click="bringSizes">按款号生成尺码组</a-button>
        <template v-if="canVersion">
          <ArchiveSelect source="supplyBom" source-label="BOM 版本" :enabled="canVersion" v-model:value="versionId" placeholder="审核版本 / 替代方案" allow-clear show-search
            option-filter-prop="label" style="width:min(260px,68vw)" :options="versions" :disabled="!styleId || busy"
            @dropdown-visible-change="loadVersions" />
          <a-button :loading="loading" :disabled="!styleId || !versionId || busy" data-design-trigger="saved" :data-design-button="def.title + '·按版本带入'" @click="pullVersion">按版本带入</a-button>
        </template>
        <a-button v-if="canPull" :disabled="!styleId || busy || !!sizeWarning" :loading="loading" data-design-trigger="saved" :data-design-button="def.title + '·从款号带入'" @click="pull">从款号带入</a-button>
        <a-space-compact v-if="canPullChild && styleId">
          <ArchiveSelect source="productItem" source-label="领料子款" :enabled="canPullChild" v-model:value="sourceChild" allow-clear show-search option-filter-prop="label"
            placeholder="选择领料子款" style="width:min(180px,45vw)" :disabled="busy || loading"
            :loading="loadingChildren.has(styleId)" :options="children.get(styleId) || []"
            :not-found-content="loadingChildren.has(styleId) ? '正在读取套装组成' : '当前款号没有可选子款'"
            @dropdown-visible-change="openChildSources" />
          <a-button :disabled="!sourceChild || busy" :loading="loading" data-design-trigger="saved"
            :data-design-button="def.title + '·从款号带入'" @click="pullChild">带入子款用料</a-button>
        </a-space-compact>
        <a-space-compact v-if="canSameStyle">
          <a-input v-model:value.trim="sourceNo" placeholder="同款已审生产单号" :maxlength="100" style="width: 175px" :disabled="busy || loading" />
          <a-button :disabled="!styleId || !sourceNo || busy || !!sizeWarning" :loading="loading" data-design-trigger="saved"
            :data-design-button="def.title + '·从同款单带入'" @click="pullSameStyle">从同款单带入</a-button>
        </a-space-compact>
        <a-button
          v-if="group === 'milestones' && hasPreviewPerm"
          :disabled="busy || previewing || !canPreviewMilestone || !order.periodId || !!periodCandidateError || !order.deliveryDate"
          :loading="previewing"
          data-design-trigger="saved"
          :data-design-button="def.title + '·按交期排节点'"
          @click="schedule"
          >按交期排节点</a-button
        >
        <a-button type="primary" v-if="canAdd" :disabled="busy || (group !== 'milestones' && !styleId)" data-design-trigger="saved" :data-design-button="def.title + '·新增行'" @click="add()">新增行</a-button>
      </a-space>
    </header>
    <a-alert v-if="sampleFixed" type="info" show-icon
      :message="group === 'productionBom' ? '样单用料按全单单耗带入。来源列和行序已锁定，可补物料来源、备料、颜色、单位、单价和本单动态字段。'
        : '带入样单标准尺寸，未换算单位。来源列和行序已锁定，可补测量方法和本单动态字段。'" />
    <a-alert v-if="group !== 'milestones' && !styles.length" show-icon message="请先在订单数据中选择款号，并确认有权查看款号。" />
    <a-alert v-if="sizeWarning && canPull" show-icon type="warning" :message="sizeWarning" />
    <template v-if="group === 'milestones'">
      <a-alert v-if="periodCandidateError" show-icon type="warning" :message="periodCandidateError" />
      <div v-else-if="periodCandidateLoading" class="hint">正在加载排产方案候选节点…</div>
      <div v-else-if="order.periodId && periodCandidates.length" class="candidate-strip">
        <span class="candidate-label">方案候选顺序（不自动插行）：</span>
        <span class="candidate-chain">
          <template v-for="(item, idx) in periodCandidates" :key="item.workflowRowId || idx">
            <a-tag>{{ idx + 1 }}. {{ item.nodeName || '未命名节点' }}</a-tag>
            <span v-if="idx < periodCandidates.length - 1" class="candidate-arrow">→</span>
          </template>
        </span>
      </div>
      <a-alert
        v-if="rescheduleSnapshot"
        show-icon
        type="info"
        :message="`已应用按交期重排预览（新增 ${rescheduleSnapshot.dto.added.length} 行、更新 ${rescheduleSnapshot.dto.updated.length} 行），请核对草稿后点击订单「保存」生效。`"
      >
        <template #action>
          <a-button v-if="editable" type="link" size="small" :disabled="busy" @click="emit('revertReschedule')">撤销预览</a-button>
        </template>
      </a-alert>
      <span v-else-if="editable && hasPreviewPerm && previewBlockedHint" class="hint">{{ previewBlockedHint }}</span>
    </template>
    <span v-if="group === 'measurements' && unitVisible && order.sizeUnit" class="hint"
      >尺寸单位 · {{ order.sizeUnit }} {{ rows.length ? '（已有尺寸，单位已锁定）' : '' }}</span
    >
    <SheetBrowser
      v-if="browser"
      :key="browser.sequence"
      :group="browser.group"
      :title="browser.title"
      :caption="browser.caption"
      :loading="browser.loading"
      :rows="browser.rows"
      :existing-count="rows.length"
      :whole="browser.whole"
      :visible="visible"
      @confirm="browser.confirm"
      @cancel="cancelBrowser"
    />
    <RecordTable
      @column-visibility="rowAnchors.changed"
      ref="sheetTable"
      class="sheet-table"
      :table-id="TABLE_ID_CONST.ORDER_SHEET[group]"
      :columns="[...columns, ...referenceFields]"
      :data-source="rows"
      :local-page="group !== 'milestones' ? localPage : undefined"
      :row-key="keyOf"
      :pagination="false"
      size="small"
      bordered
      :scroll="{ x: 'max-content', y: 'max(260px, 55dvh)' }"
      @local-rows="syncRows"
      @query-change="queryChanged"
    >
      <template #bodyCell="{ column, record }">
        <RowCell v-if="column.dynamic" :group="group" :item="column.dynamic" :rows="[record]" :editable="editable && !frozenMaterial(record) && !isRescheduleAdded(record)" />
        <span v-else-if="column.dataIndex === 'idx'">{{ rowNumbers.get(record) }}</span>
        <a-space v-else-if="column.dataIndex === 'actions'" :size="4">
          <a-tag v-if="isRescheduleAdded(record)" color="processing">待保存重排</a-tag>
          <template v-else>
            <a-button type="link" size="small" v-if="canAdd" :disabled="busy" data-design-trigger="saved" :data-design-button="def.title + '·复制'" @click="add(record)">复制</a-button>
            <a-button type="text" danger size="small" v-if="!record.id || writable(def.guard, record)" :disabled="busy" data-design-trigger="saved" :data-design-button="def.title + '·移除'" @click="remove(record)"
              >移除</a-button
            >
          </template>
        </a-space>
        <template v-else-if="group === 'milestones' && column.dataIndex === 'nodeName'">
          <div v-if="isRescheduleAdded(record) || !writable('nodeName', record)" class="milestone-readonly">
            <span>{{ record.nodeName || '—' }}</span>
            <a-tag v-if="isRescheduleAdded(record)" color="processing">重排新增</a-tag>
            <a-tag v-else-if="isRescheduleUpdated(record)" color="blue">重排更新</a-tag>
          </div>
          <div v-else class="node-cell">
            <template v-if="!isManualNodeRow(record)">
              <CommonSelect
                type="apsNode"
                :params="apsNodeParams"
                :value="record.nodeId ?? undefined"
                :historical-labels="nodeHistoricalLabels(record)"
                :disabled="busy"
                placeholder="选择生产节点"
                @update:value="handleNodePicked(record, $event)"
              />
              <a-button type="link" size="small" :disabled="busy" @click="toggleNodeMode(record, true)">手工</a-button>
            </template>
            <template v-else>
              <a-input
                :value="typeof record.nodeName === 'string' ? record.nodeName : undefined"
                :disabled="busy"
                aria-label="节点名称"
                placeholder="输入节点名称"
                :maxlength="100"
                @update:value="handleNodeTextChange(record, $event)"
              />
              <a-button v-if="canSelectApsNode" type="link" size="small" :disabled="busy" @click="toggleNodeMode(record, false)">选档案</a-button>
            </template>
          </div>
        </template>
        <template v-else-if="group === 'milestones' && column.dataIndex === 'plannedDate'">
          <div class="milestone-date-cell">
            <span v-if="isRescheduleAdded(record) || !writable('plannedDate', record)">{{ record.plannedDate ?? '—' }}</span>
            <a-date-picker
              v-else
              :value="typeof record.plannedDate === 'string' ? record.plannedDate : undefined"
              value-format="YYYY-MM-DD"
              :disabled="busy"
              @update:value="handleMilestoneDateChange(record, 'plannedDate', $event)"
            />
            <a-tag v-if="isRescheduleUpdated(record)" color="blue">重排更新</a-tag>
            <a-tag v-else-if="isManualAdjusted(record)" color="gold">手调日期</a-tag>
          </div>
        </template>
        <template v-else-if="group === 'milestones' && column.dataIndex === 'actualDate'">
          <span v-if="isRescheduleAdded(record) || !writable('actualDate', record)">{{ record.actualDate ?? '—' }}</span>
          <a-date-picker
            v-else
            :value="typeof record.actualDate === 'string' ? record.actualDate : undefined"
            value-format="YYYY-MM-DD"
            :disabled="busy"
            @update:value="handleMilestoneDateChange(record, 'actualDate', $event)"
          />
        </template>
        <template v-else-if="group === 'milestones' && column.dataIndex === 'remark' && isRescheduleAdded(record)">
          <span>{{ record.remark ?? '—' }}</span>
        </template>
        <template v-else-if="column.dataIndex === 'itemId'">{{ styleText(record) }}</template>
        <template v-else-if="column.dataIndex === 'childItemId'">
          <ArchiveSelect
            v-if="writable('childItemId', record) && record.itemId"
            source="productItem" source-label="领料子款"
            :enabled="visible('childItemId') && user.canViewField('productionOrder', 'productionBom')"
            :value="record.childItemId"
            :options="childChoices(record)"
            :loading="loadingChildren.has(record.itemId)"
            :disabled="busy"
            style="width: 100%"
            aria-label="领料子款"
            placeholder="主件"
            :not-found-content="loadingChildren.has(record.itemId) ? '读取套装组成中' : '当前款号无可选子款'"
            show-search
            option-filter-prop="label"
            allow-clear
            @dropdown-visible-change="$event && loadChildren(record)"
            @change="selectChild(record, $event)"
          />
          <span v-else>{{ childLabel(record) }}</span>
        </template>
        <template v-else-if="column.dataIndex === 'materialId'">
          <div v-if="!record.id && writable('materialId', record) && visible('accessoryFlag')" class="pick">
            <a-select
              :value="!!record.accessoryFlag ? 'accessoryPurchase' : 'fabricPurchase'"
              :disabled="busy"
              @change="typeChanged(record, $event)"
              :options="[
                { label: '面料', value: 'fabricPurchase', disabled: !canAddMaterial(false) },
                { label: '辅料', value: 'accessoryPurchase', disabled: !canAddMaterial(true) },
              ]"
            />
            <ItemPicker
              :key="record.accessoryFlag ? 'accessory' : 'fabric'"
              :kind="record.accessoryFlag ? 'accessoryPurchase' : 'fabricPurchase'"
              :show-code="visible('materialCode')"
              :show-name="visible('materialName')"
              :value="record.materialId"
              :label="materialText(record)"
              :disabled="busy || !canMaterial(record)"
              @pick="(id: string, code: string, name: string) => pick(record, id, code, name)"
            />
          </div>
          <span v-else>{{ materialText(record) || '—' }}</span>
        </template>
        <div v-else-if="column.dataIndex === 'lossRate' && canMatchLoss(record)" class="loss-trial">
          <DecimalNumber v-if="writable('lossRate', record)" v-model:value="record.lossRate" :min="0" :controls="false" :aria-label="column.title" :disabled="busy" />
          <span v-else>{{ displayDecimal(record.lossRate) }}</span>
          <a-button type="link" size="small" :disabled="busy || !record.materialId" @click="previewLoss(record)">试算</a-button>
        </div>
        <template v-else-if="column.dataIndex === 'spareFlag'">
          <a-checkbox v-if="writable('spareFlag', record)" v-model:checked="record.spareFlag" :disabled="busy" aria-label="是否备料" />
          <span v-else>{{ record.spareFlag == null ? '—' : record.spareFlag ? '是' : '否' }}</span>
        </template>
        <a-select
          v-else-if="column.dataIndex === 'mateSource' && writable('mateSource', record)"
          v-model:value="record.mateSource"
          :disabled="busy"
          :options="mateSources"
          style="width: 100%"
          allow-clear
          aria-label="物料来源"
          placeholder="选择来源"
        />
        <span v-else-if="!writable(column.dataIndex, record)">{{
          decimals.includes(column.dataIndex) ? displayDecimal(record[column.dataIndex]) : record[column.dataIndex] ?? '—'
        }}</span>
        <a-date-picker
          v-else-if="column.dataIndex.endsWith('Date')"
          v-model:value="record[column.dataIndex]"
          value-format="YYYY-MM-DD"
          :disabled="busy"
        />
        <DecimalNumber
          v-else-if="decimals.includes(column.dataIndex)"
          v-model:value="record[column.dataIndex]"
          :min="0"
          :controls="false"
          :aria-label="column.title"
          :disabled="busy"
        />
        <a-input-number
          v-else-if="['plannedQty', 'packCount', 'boxCount', 'looseQty', 'workMinutes'].includes(column.dataIndex)"
          v-model:value="record[column.dataIndex]"
          :precision="0"
          :min="0"
          :max="2147483647"
          :disabled="busy"
          :aria-label="column.title"
        />
        <PoInput v-else-if="column.dataIndex === 'po'" v-model:value="record.po" :disabled="busy" placeholder="输入或选 PO" />
        <a-auto-complete
          v-else-if="choices.includes(column.dataIndex)"
          :options="options(record, column.dataIndex)"
          v-model:value="record[column.dataIndex]"
          :disabled="busy"
          @focus="loadMaterial(record, column.dataIndex)"
        >
          <a-input allow-clear :placeholder="'选或填' + column.title" />
        </a-auto-complete>
        <a-input
          v-else
          v-model:value="record[column.dataIndex]"
          :disabled="busy"
          :aria-label="column.title"
          :maxlength="column.dataIndex === 'remark' ? 500 : 160"
        />
        <span v-if="column.dataIndex === 'lossRate' && record.id && sampleLosses?.has(record.id)" class="loss-difference">
          {{ sampleLosses.get(record.id) }}
        </span>
      </template>
    </RecordTable>
    <div v-if="group !== 'milestones' && hasPages" class="query-table-page">
      <a-pagination
        :total="matched.length"
        :current="page"
        :page-size="size"
        :page-size-options="PAGE_SIZE_OPTIONS"
        :show-total="showTableTotal"
        show-size-changer
        show-quick-jumper
        show-less-items
        @change="switchPage"
      />
    </div>
    <PricingPreview v-if="group === 'productionBom'" ref="pricingPreview" />
    <span v-if="group === 'productionBom' && !sampleFixed && visible('childItemId')" class="hint">
      拆单时，领料子款留空由主件按套数领料。指定子款后，只有该子款制单带入此行用料。
    </span>
    <span v-if="group === 'productionBom' && sampleFixed" class="hint">损耗率带入样单初值。保存时按生产订单适用件数匹配阶梯，命中后以阶梯为准，请核对保存结果。</span>
    <span v-if="group === 'productionBom' && !sampleFixed" class="hint">款色、款码或 PO 留空时适用于全部。新增行保存时按适用件数匹配阶梯损耗，已保存行不自动重算。</span>
    <span v-if="group === 'milestones'" class="hint"
      >可从排产档案选择大货/通用节点或手工录入名称；选择方案只展开候选顺序，不自动插行。点击“按交期排节点”由服务端按订单日期与周期天数试算预览，确认后随整单保存生效；手调日期、手工节点、完成日期、备注及动态列均予保留。</span
    >
    <a-modal
      v-if="group === 'milestones'"
      :open="previewOpen"
      title="按交期排节点预览"
      width="min(760px, 94vw)"
      :mask-closable="false"
      @cancel="cancelPreview"
    >
      <div v-if="previewData" class="preview-body">
        <div class="preview-summary">
          <span v-if="previewData.periodName">方案：<b>{{ previewData.periodName }}</b></span>
          <span v-if="previewData.startDate || previewData.endDate"
            >排期区间：<b>{{ previewData.startDate || '—' }}</b> 至 <b>{{ previewData.endDate || '—' }}</b></span
          >
          <a-space :size="6" wrap>
            <a-tag color="processing">新增 {{ previewData.added.length }}</a-tag>
            <a-tag color="blue">更新 {{ previewData.updated.length }}</a-tag>
            <a-tag>保留 {{ previewData.kept.length }}</a-tag>
          </a-space>
        </div>
        <a-alert
          v-if="!previewData.added.length && !previewData.updated.length"
          type="info"
          show-icon
          message="当前草稿无需新增或更新计划日期，请核对下方保留项说明。"
        />
        <div v-if="previewData.added.length" class="preview-section">
          <h4>新增节点（{{ previewData.added.length }}）</h4>
          <a-list size="small" bordered :data-source="previewData.added">
            <template #renderItem="{ item }">
              <a-list-item class="preview-row">
                <span>{{ item.nodeName || '—' }}</span>
                <span class="preview-date">{{ item.plannedDate || '—' }}</span>
              </a-list-item>
            </template>
          </a-list>
        </div>
        <div v-if="previewData.updated.length" class="preview-section">
          <h4>更新计划日期（{{ previewData.updated.length }}）</h4>
          <a-list size="small" bordered :data-source="previewData.updated">
            <template #renderItem="{ item }">
              <a-list-item class="preview-row">
                <span>{{ item.nodeName || '—' }}</span>
                <span class="preview-date">{{ item.previousPlannedDate || '—' }} → <b>{{ item.plannedDate || '—' }}</b></span>
              </a-list-item>
            </template>
          </a-list>
        </div>
        <div v-if="previewData.kept.length" class="preview-section">
          <h4>保留行（{{ previewData.kept.length }}）</h4>
          <a-list size="small" bordered :data-source="previewData.kept">
            <template #renderItem="{ item }">
              <a-list-item class="preview-row">
                <span>{{ item.nodeName || '—' }}</span>
                <span class="preview-date">{{ item.plannedDate || '—' }}</span>
                <span v-if="item.reason" class="preview-reason">{{ item.reason }}</span>
              </a-list-item>
            </template>
          </a-list>
        </div>
        <span class="hint">确认应用仅更新本地草稿并记录重排依据，不直接写库；请核对后点击订单「保存」生效。</span>
      </div>
      <template #footer>
        <div class="preview-footer">
          <a-space>
            <a-button @click="cancelPreview">取消</a-button>
            <a-button
              v-if="previewData && (previewData.added.length || previewData.updated.length)"
              type="primary"
              :disabled="busy"
              @click="confirmPreview"
              >确认应用</a-button
            >
          </a-space>
        </div>
      </template>
    </a-modal>
  </section>
</template>
<script setup lang="ts">
  import { canQueryItem, canReadItem } from '/@/api/business/product/item/item-stage';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import ArchiveSelect from '/@/components/business/order/components/archive-select.vue';
  import { useSheetColumns } from '/@/components/business/order/reference-columns';
  import { computed, ref, onBeforeUnmount, watch, reactive, nextTick, shallowRef, toRaw } from 'vue';
  import { message } from 'ant-design-vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import ItemPicker from '/@/components/business/order/item-picker.vue';
  import PricingPreview from '/@/components/business/material/pricing/preview.vue';
  import { pricingAccess, lossMatch } from '/@/components/business/material/pricing/rules';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { appendPlanSizes, planKey } from '/@/components/business/order/components/plan-quantities';
  import SheetBrowser from '/@/components/business/order/components/sheet-browser.vue';
  import PoInput from '/@/components/business/order/components/po-input.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import type { ApsPeriodRowVO } from '/@/api/business/aps/period/period-model';
  import type { Id } from '/@/types/id';
  import {
    sheets,
    cloneForDisplay,
    orderStyles,
    mergeSheet,
    orderedStages,
    centimeterUnit,
    materialChoices,
    canViewBomChild,
    bomChildren,
    frozenChildren,
    childLabel,
    milestoneBasisKey,
    milestoneChangesPayload,
    isMilestoneManuallyAdjusted,
    isRescheduleAddedRow,
    revertMilestonePreview,
    type MilestoneRescheduleSnapshot,
    type PickSheet,
    type SheetCandidate,
    type Sheet,
    type SheetRow,
  } from './production-sheets';
  import { supplyApi, type SupplyOption } from '/@/api/business/supply/supply-api';
  import {
    fetchOrderSheets,
    orderApi,
    type Order,
    type ProductionMilestoneChangeDTO,
    type ProductionMilestonePreviewDTO,
    type ProductionMilestonePreviewVO,
  } from '/@/api/business/order/order-api';
  import { sameStyleOrder } from '/@/api/business/order/production-files';
  import { useUserStore } from '/@/store/modules/system/user';
  import { sampleEditable } from '/@/api/business/order/sample-transfer';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import { materialItemApi, materialAccessoryApi } from '/@/api/business/material/item/item-api';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useRowColumns } from '/@/components/business/design/row-columns';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  const rowColumns = useRowColumns();
  const props = withDefaults(
    defineProps<{
      group: Sheet;
      order: Order;
      rows: SheetRow[];
      initialRows?: SheetRow[];
      editable: boolean;
      sampleFixed?: boolean;
      sampleLosses?: ReadonlyMap<string, string>;
      busy: boolean;
      periodCandidates?: ApsPeriodRowVO[];
      periodCandidateLoading?: boolean;
      periodCandidateError?: string;
      removedMilestoneIds?: Id[];
      rescheduleSnapshot?: MilestoneRescheduleSnapshot | null;
    }>(),
    {
      initialRows: () => [],
      periodCandidates: () => [],
      periodCandidateLoading: false,
      periodCandidateError: '',
      removedMilestoneIds: () => [],
      rescheduleSnapshot: null,
    }
  );
  const emit = defineEmits<{
    change: [rows: SheetRow[]];
    savedAction: [key: string];
    removeMilestone: [id: Id];
    manualMilestoneEdit: [];
    applyReschedule: [preview: ProductionMilestonePreviewVO, basisKey: string];
    revertReschedule: [];
  }>();
  const onChange = (action: string) => emit('savedAction', '详情·' + def.value.title + '·' + action);
  const apsNodeParams = { applicableOrderType: 0 };
  const user = useUserStore(),
    dict = useDictStore(),
    styleId = ref<string>(),
    previewing = ref(false);
  const def = computed(() => sheets[props.group]);
  const lineView = (key: string) => user.canViewField('productionOrder', 'lines') && user.canViewField('productionOrderLine', key);
  const styles = computed(() => orderStyles(props.order, lineView));
  const visible = (key: string) => key === 'childItemId' ? props.group === 'productionBom' && canViewBomChild(user) : user.canViewField(def.value.resource, key);
  const allow = (r: string, k: string) => user.canEditField(r, k) && visible(k);
  const frozenMaterial = (row: SheetRow) => {
    if (props.group !== 'productionBom') return false;
    const review = props.order.productionReview;
    if (row.accessoryFlag == null) return !!row.id && !!(review?.fabric || review?.accessory);
    return !!(row.accessoryFlag ? review?.accessory : review?.fabric);
  };
  const materialResource = (r: SheetRow) => (r.accessoryFlag ? 'materialAccessory' : 'materialItem');
  const canAddMaterial = (accessoryFlag: boolean) => !frozenMaterial({ accessoryFlag }) && canMaterial({ accessoryFlag });
  const writable = (key: string, row: SheetRow) => props.editable && !frozenMaterial(row) &&
    (!props.sampleFixed || sampleEditable(props.group, key)) && allow(def.value.resource + (row.id ? '' : 'Create'), key);
  const canItem = computed(() => visible('itemId') && visible('itemCode'));
  const unitVisible = computed(() => user.canViewField('productionOrder', 'sizeUnit'));
  const canSelectApsNode = computed(() => user.hasPermission('aps:node:query') && user.canViewField('apsNode', 'name'));
  const hasPreviewPerm = computed(() => user.hasPermission('order:productionorder:milestonePreview'));
  const canPreviewMilestone = computed(() => {
    if (props.group !== 'milestones' || !props.editable || !hasPreviewPerm.value) return false;
    const milestoneWriteOk =
      allow('productionOrderMilestoneCreate', 'nodeName') &&
      allow('productionOrderMilestoneCreate', 'plannedDate') &&
      (!props.order.id || (allow('productionOrderMilestone', 'nodeName') && allow('productionOrderMilestone', 'plannedDate')));
    const headerViewOk = ['periodName', 'orderDate', 'plannedOfflineDate', 'exFactoryDate', 'deliveryDate', 'cycleDays'].every((k) =>
      user.canViewField('productionOrder', k)
    );
    const sourceViewOk =
      user.hasPermission('aps:period:query') &&
      user.hasPermission('aps:workflow:query') &&
      user.hasPermission('aps:node:query') &&
      ['name', 'workflowId', 'disabledFlag', 'rows'].every((k) => user.canViewField('apsPeriod', k)) &&
      ['name', 'orderType', 'rows'].every((k) => user.canViewField('apsWorkflow', k)) &&
      ['nodeId', 'scheduleType', 'sortOrder'].every((k) => user.canViewField('apsWorkflowRow', k)) &&
      ['name', 'nodeType'].every((k) => user.canViewField('apsNode', k));
    return milestoneWriteOk && headerViewOk && sourceViewOk;
  });
  const previewBlockedHint = computed(() => {
    if (!canPreviewMilestone.value) return '缺少按交期排节点所需的字段或排产来源查看权限。';
    if (!props.order.periodId) return '请先在「生产与交付」选择已启用的大货生产周期方案后再按交期排节点。';
    if (!props.order.deliveryDate) return '请先填写交货日期后再按交期排节点。';
    return '';
  });
  const sizeWarning = computed(() =>
    props.group !== 'measurements'
      ? ''
      : !unitVisible.value
      ? '无尺寸单位查看权限，无法从款号带入。'
      : !centimeterUnit(props.order.sizeUnit)
      ? '款号尺寸按 cm 记录，请先将单头尺寸单位设为 cm。其他单位可手填，不自动换算。'
      : ''
  );
  const required = { milestones: ['plannedDate'], measurements: ['position'], ratioPlans: ['planName', 'sizeName'], productionBom: ['materialId'] };
  const canAdd = computed(
    () =>
      props.editable &&
      writable(def.value.guard, {}) &&
      required[props.group].every((k) => writable(k, {})) &&
      (props.group === 'milestones' || (canItem.value && writable('itemId', {}))) &&
      (props.group !== 'productionBom' || canAddMaterial(false) || canAddMaterial(true))
  );
  const canBringSizes = computed(() => props.group === 'ratioPlans' && canAdd.value &&
    canQueryItem(user) && ['disabledFlag', 'sizes'].every((k) => user.canViewField('productItem', k)) &&
    user.canViewField('productItemSize', 'disabledFlag') &&
    ['color', 'sizeName', 'po'].every(lineView) && ['color', 'po'].every((k) => writable(k, {})));
  interface BrowseInput {
    item: string;
    title: string;
    caption?: string;
    action: string;
    whole?: boolean;
    allowed: () => boolean;
    load: () => Promise<() => SheetCandidate[]>;
  }
  interface BrowserState {
    sequence: number;
    group: PickSheet;
    title: string;
    caption: string;
    whole: boolean;
    loading: boolean;
    rows: SheetCandidate[];
    confirm?: (keys: string[]) => void;
  }
  const browser = shallowRef<BrowserState>();
  const loading = computed(() => !!browser.value?.loading);
  const { detailTable: sheetTable, localPage, matched, page, size, offset: pageOffset, hasPages, switchPage, queryChanged, syncRows, reveal } =
    useDetailPage(computed(() => props.rows));
  const rowNumbers = computed(() => new Map(props.rows.map((row, index) => [row, index + 1])));
  const sheetHost = ref<HTMLElement>();
  let sourceSequence = 0;
  function cancelBrowser() {
    sourceSequence++;
    browser.value = undefined;
  }
  function revealChanges(target: SheetRow) {
    void nextTick(async () => {
      const index = props.rows.findIndex((row) => toRaw(row) === toRaw(target));
      if (index < 0) return;
      reveal(props.group === 'milestones' ? 0 : index);
      await nextTick();
      const body = sheetHost.value?.querySelector?.('.sheet-table .ant-table-body');
      const line = body?.querySelectorAll<HTMLElement>('tr.ant-table-row')[index - pageOffset.value];
      if (!body || !line) return;
      body.scrollLeft = 0;
      const offset = line.getBoundingClientRect().top - body.getBoundingClientRect().top;
      if (offset < 0 || offset + line.offsetHeight > body.clientHeight) body.scrollTop += offset - (body.clientHeight - line.offsetHeight) / 2;
    });
  }
  function planCandidates(item: string, sizes: { name: string; sizeId?: string }[]) {
    const existing = new Set(props.rows);
    const sourceIds = new WeakMap<SheetRow, string>();
    return appendPlanSizes(item, sizes, props.order.lines || [], props.rows, true, sourceIds).map((row): SheetCandidate => ({
      key: JSON.stringify([planKey(row), row.sizeName]),
      sizeId: sourceIds.get(row),
      kind: existing.has(row) ? '已有' : '新增',
      row,
    }));
  }
  function bringSizes() {
    const item = styleId.value;
    if (!item || !canBringSizes.value) return;
    return browse({
      item,
      title: '选择款号尺码',
      action: '按款号生成尺码组',
      allowed: () => canBringSizes.value,
      async load() {
        const { data } = await itemApi.detail(item);
        return () => {
          if (data?.id !== item || !canReadItem(user, data) || data.disabledFlag !== false) throw new Error('款号已停用或不可用');
          const sizes = (data.sizes || []).filter(s => s.disabledFlag === false).map(s => ({ name: s.name?.trim() || '', sizeId: s.sizeId }));
          return planCandidates(item, sizes);
        };
      },
    });
  }
  const canPull = computed(
    () =>
      canAdd.value &&
      ['measurements', 'productionBom'].includes(props.group) &&
      canQueryItem(user) &&
      user.canViewField('productItem', props.group === 'productionBom' ? 'materials' : 'measurements')
  );
  const choices = ['unitName', 'styleColor', 'styleSize', 'sizeCode', 'color', 'sizeName', 'specName', 'colorNumber'];
  const decimals = ['quantity', 'price', 'ratio', 'lossRate', 'tolerance', 'value'];
  const mateSources = ['采购', '加工', '客供', '厂供', '库存', '代购', '包料'].map((value) => ({ value, label: value }));
  const widths: Record<string, number> = { itemId: 170, materialId: 320, nodeName: 256, plannedDate: 224, actualDate: 162, remark: 215, po: 150, method: 170, lossRate: 172 };
  const columns = computed(() => [
    { title: '行', dataIndex: 'idx', width: 44, headerQuery: false },
    ...Object.entries(def.value.fields)
      .filter(([k]) => visible(k))
      .map(([dataIndex, title]) => ({
        title,
        dataIndex,
        width: dataIndex === 'childItemId' ? 205 : widths[dataIndex] || 128,
        ...detailHeader(decimals.includes(dataIndex) || ['plannedQty', 'packCount', 'boxCount', 'looseQty', 'workMinutes'].includes(dataIndex), (row: SheetRow) => {
          if (dataIndex === 'itemId') return styleText(row);
          if (dataIndex === 'childItemId') return childLabel(row);
          if (dataIndex === 'materialId') return materialText(row);
          if (dataIndex === 'spareFlag') return row.spareFlag == null ? '' : row.spareFlag ? '是' : '否';
          return row[dataIndex];
        }),
      })),
    ...rowColumns.columns(props.group),
    ...(props.editable && !props.sampleFixed ? [{ title: '操作', dataIndex: 'actions', width: 130, headerQuery: false }] : []),
  ]);
  watch(
    styles,
    (ls) => {
      if (!ls.some((x) => x.value === styleId.value)) styleId.value = ls[0]?.value;
    },
    { immediate: true }
  );
  const keys = new WeakMap<SheetRow, number>();
  let serial = 0;
  function keyOf(r: SheetRow) {
    if (!keys.has(r)) keys.set(r, ++serial);
    return keys.get(r)!;
  }
  const styleText = (r: SheetRow) => (visible('itemCode') ? r.itemCode || styles.value.find((x) => x.value === r.itemId)?.label || '—' : '—');
  const materialText = (r: SheetRow) =>
    props.sampleFixed ? (visible('materialCode') && visible('materialName') && typeof r.materialLabel === 'string' ? r.materialLabel : '') :
    [visible('materialCode') && r.materialCode, visible('materialName') && r.materialName].filter(Boolean).join(' · ');
  // 优先使用本单冻结的组成。新增款号或旧单未留快照时，同款共用一次档案查询。
  const children = reactive(new Map<string, ReturnType<typeof bomChildren>>());
  const sourceChild = ref<string>();
  const canPullChild = computed(() => canPull.value && props.group === 'productionBom' && writable('childItemId', {})
    && ['colors', 'sizes', 'disabledFlag'].every(key => user.canViewField('productItem', key))
    && ['quantity', 'styleColor', 'styleSize', 'specName', 'colorNumber', 'usageName'].every(visible));
  watch([styleId, canPullChild], () => { sourceChild.value = undefined; });
  function openChildSources(open: boolean) {
    if (open && styleId.value && canPullChild.value) void loadChildren({ itemId: styleId.value });
  }
  const loadingChildren = reactive(new Set<string>());
  let childGeneration = 0;
  watch([() => user.permissionVersion, () => user.fieldPermissionMap, () => user.loginStamp, () => props.order], () => {
    sourceChild.value = undefined;
    childGeneration++;
    children.clear();
    loadingChildren.clear();
  });
  function childChoices(row: SheetRow) {
    const list = children.get(row.itemId || '') || [];
    return row.childItemId && !list.some((item) => item.value === row.childItemId)
      ? [...list, { value: row.childItemId, label: childLabel(row), disabled: true }]
      : list;
  }
  async function loadChildren(row: SheetRow) {
    const item = row.itemId;
    if (!item || props.busy || !isCurrentSession(session) || !writable('childItemId', row) || loadingChildren.has(item) || children.has(item)) return;
    const frozen = frozenChildren(props.order, item);
    if (frozen.length) {
      children.set(item, frozen);
      return;
    }
    const seq = childGeneration;
    loadingChildren.add(item);
    try {
      const { data } = await itemApi.detail(item);
      if (!active || !isCurrentSession(session) || seq !== childGeneration || row.itemId !== item || !writable('childItemId', row)) return;
      if (data?.id === item && canReadItem(user, data)) children.set(item, bomChildren(data.parts ?? []));
    } catch {
      if (active && isCurrentSession(session) && seq === childGeneration) message.warning('套装组成加载失败，请重新展开选择');
    } finally {
      if (seq === childGeneration) loadingChildren.delete(item);
    }
  }
  function selectChild(row: SheetRow, id?: string) {
    if (props.busy || !isCurrentSession(session) || !row.itemId || !writable('childItemId', row)) return;
    const part = children.get(row.itemId)?.find((item) => item.value === id);
    if (id && !part) return message.warning('子款已不在当前套装中，请重新选择');
    row.childItemId = part?.value;
    row.childItemCode = part?.label;
  }
  const pricingPreview = ref<InstanceType<typeof PricingPreview>>();
  const pricing = pricingAccess(user);
  const canMatchLoss = (row: SheetRow) => !props.sampleFixed && props.group === 'productionBom' && user.canViewField('productionOrder', 'orderDate') &&
    ['itemId', 'po', 'quantity'].every(lineView) &&
    (!row.styleColor || (canQueryItem(user) && user.canViewField('productItem', 'colors') && lineView('color') && lineView('colorCode'))) &&
    (!row.styleSize || (canQueryItem(user) && user.canViewField('productItem', 'sizes') && lineView('sizeName'))) &&
    ['itemId', 'materialId', 'unitName', 'specName', 'colorNumber', 'lossRate', 'po', 'styleColor', 'styleSize'].every(visible) &&
    canMaterial(row) && pricing.match(false, !!row.accessoryFlag);
  let previewToken = 0;
  async function previewLoss(row: SheetRow) {
    if (props.busy || !row.itemId || !row.materialId || !canMatchLoss(row)) return;
    const token = ++previewToken;
    const state = () => JSON.stringify([row, props.order.orderDate, props.order.lines]);
    const snapshot = state();
    const allowed = () => token === previewToken && active && isCurrentSession(session) && !props.busy &&
      props.rows.includes(row) && canMatchLoss(row) && state() === snapshot;
    try {
      const style = row.styleColor || row.styleSize ? (await itemApi.detail(row.itemId)).data : undefined;
      if (!allowed() || (style && (style.id !== row.itemId || !canReadItem(user, style)))) return;
      const query = lossMatch(props.order, row, style);
      pricingPreview.value?.open({
        price: false, accessory: !!row.accessoryFlag, title: materialText(row), query, allowed,
        current: row.lossRate == null ? undefined : String(row.lossRate),
        apply: writable('lossRate', row) ? value => { if (allowed() && writable('lossRate', row)) row.lossRate = value; } : undefined,
      });
    } catch (error) {
      if (allowed()) message.warning(error instanceof Error ? error.message : '请核对款色和款码');
    }
  }
  function canMaterial(r: SheetRow) {
    const res = materialResource(r);
    return (
      visible('materialId') &&
      (visible('materialCode') || visible('materialName')) &&
      user.hasPermission(r.accessoryFlag ? 'material:accessory:query' : 'material:item:query') &&
      user.canViewField(res, 'code') &&
      user.canViewField(res, 'name') &&
      visible('accessoryFlag')
    );
  }
  const catalogs = reactive(new Map<string, ReturnType<typeof materialChoices>>());
  const pending = new Set<string>();
  const catalogKey = (r: SheetRow) => materialResource(r) + ':' + r.materialId;
  const canSuggest = (r: SheetRow, k: string) =>
    props.group === 'productionBom' &&
    !!r.materialId &&
    canMaterial(r) &&
    writable(k, r) &&
    (k === 'specName' || k === 'colorNumber') &&
    user.canViewField(materialResource(r), k === 'specName' ? 'specifications' : 'colors');
  async function loadMaterial(r: SheetRow, k: string) {
    if (!r.materialId || props.busy || !canSuggest(r, k)) return;
    const id = r.materialId,
      key = catalogKey(r);
    if (catalogs.has(key) || pending.has(key)) return;
    pending.add(key);
    try {
      const { data } = await (r.accessoryFlag ? materialAccessoryApi : materialItemApi).queryDetail(id);
      if (!active || !isCurrentSession(session) || catalogKey(r) !== key || !canSuggest(r, k) || data?.id !== id || data.disabledFlag) return;
      catalogs.set(
        key,
        materialChoices(
          data,
          (field) => visible(field) && user.canViewField(materialResource(r), field === 'specName' ? 'specifications' : 'colors')
        )
      );
    } catch {
      if (active && isCurrentSession(session) && catalogKey(r) === key) message.warning('物料候选暂时不可用，可手填历史值。');
    } finally {
      pending.delete(key);
    }
  }
  function typeChanged(r: SheetRow, v: string) {
    if (r.id || props.busy || !writable('materialId', r) || !canAddMaterial(v === 'accessoryPurchase')) return;
    r.accessoryFlag = v === 'accessoryPurchase';
    r.materialId = r.materialCode = r.materialName = r.sourceVersion = undefined;
    for (const k of ['specName', 'colorNumber', 'price', 'unitName']) if (writable(k, r)) r[k] = undefined;
  }
  function pick(r: SheetRow, id: string, code: string, name: string) {
    if (props.busy || r.id || !canMaterial(r) || !writable('materialId', r)) return;
    if (r.materialId !== id) typeChanged(r, r.accessoryFlag ? 'accessoryPurchase' : 'fabricPurchase');
    r.materialId = id;
    if (visible('materialCode')) r.materialCode = code;
    if (visible('materialName')) r.materialName = name;
  }
  function options(r: SheetRow, k: string): { value: string }[] {
    if (k === 'specName' || k === 'colorNumber') return canSuggest(r, k) ? catalogs.get(catalogKey(r))?.[k] || [] : [];
    if (k === 'unitName') return orderedStages(dict.getDictData(MATERIAL_UNIT)).map((v) => ({ value: v.dataLabel }));
    if (!r.itemId || !visible('itemId') || !lineView('itemId')) return [];
    const color = k === 'styleColor' || k === 'color';
    const showCode = k === 'styleColor' && lineView('colorCode');
    const showValue = lineView(color ? 'color' : 'sizeName');
    return Array.from(
      new Set(
        (props.order.lines || [])
          .filter((l) => l.itemId === r.itemId)
          .map((l) => (showCode && l.colorCode) || (showValue && (color ? l.color : l.sizeName)))
          .filter((v): v is string => !!v)
      )
    ).map((value) => ({ value }));
  }
  const manualNodeModes = reactive(new Map<number, boolean>());
  const initialById = computed(() => new Map(props.initialRows.filter((r) => r.id).map((r) => [r.id!, r])));
  const isRescheduleAdded = (row: SheetRow) => isRescheduleAddedRow(row, props.rescheduleSnapshot);
  const isRescheduleUpdated = (row: SheetRow) =>
    Boolean(row.id && props.rescheduleSnapshot?.dto.updated.some((item) => item.id === row.id && item.plannedDate === row.plannedDate));
  const isManualAdjusted = (row: SheetRow) =>
    isMilestoneManuallyAdjusted(row, row.id ? initialById.value.get(row.id) : undefined, props.rescheduleSnapshot);
  function nodeHistoricalLabels(row: SheetRow): Record<Id, string> | undefined {
    if (!row.nodeId || typeof row.nodeName !== 'string' || !row.nodeName) return undefined;
    return { [row.nodeId]: row.nodeName };
  }
  function isManualNodeRow(row: SheetRow): boolean {
    if (!canSelectApsNode.value) return true;
    const key = keyOf(row);
    if (manualNodeModes.has(key)) return manualNodeModes.get(key)!;
    if (row.nodeId) return false;
    return Boolean(typeof row.nodeName === 'string' && row.nodeName.trim());
  }
  function detachAutoMilestone(row: SheetRow) {
    if (row.workflowRowId != null || row.manualAdjustedFlag != null) {
      row.workflowRowId = null;
      row.manualAdjustedFlag = null;
    }
  }
  function toggleNodeMode(row: SheetRow, manual: boolean) {
    if (props.busy || !writable('nodeName', row)) return;
    manualNodeModes.set(keyOf(row), manual);
    if (manual) {
      if (row.nodeId) {
        row.nodeId = null;
        detachAutoMilestone(row);
        emit('manualMilestoneEdit');
      }
    } else if (!row.nodeId && row.nodeName) {
      row.nodeName = undefined;
      detachAutoMilestone(row);
      emit('manualMilestoneEdit');
    }
  }
  function handleNodePicked(row: SheetRow, value?: Id | Id[]) {
    if (props.busy || !writable('nodeName', row)) return;
    const nextId = typeof value === 'string' && value ? value : null;
    if ((row.nodeId ?? null) === nextId) return;
    row.nodeId = nextId;
    const candidate = nextId ? props.periodCandidates.find((item) => item.nodeId === nextId) : undefined;
    row.nodeName = candidate?.nodeName ?? undefined;
    detachAutoMilestone(row);
    emit('manualMilestoneEdit');
  }
  function handleNodeTextChange(row: SheetRow, value?: string) {
    if (props.busy || !writable('nodeName', row)) return;
    row.nodeId = null;
    row.nodeName = value;
    detachAutoMilestone(row);
    emit('manualMilestoneEdit');
  }
  function handleMilestoneDateChange(row: SheetRow, field: 'plannedDate' | 'actualDate', value?: string | null) {
    if (props.busy || !writable(field, row)) return;
    row[field] = value ?? undefined;
    emit('manualMilestoneEdit');
  }
  const copyRows = (rows: SheetRow[]) =>
    cloneForDisplay(props.group, rows, allow, (r, k) => user.canViewField(r, k), canSelectApsNode.value);
  function add(r?: SheetRow) {
    if (r && frozenMaterial(r)) return message.warning('请先撤审该类用料');
    if (r?.childItemId && !writable('childItemId', {})) return message.warning('复制此行需要领料子款的新增填写权限');
    if (!canAdd.value || props.busy) return;
    if (r && props.group === 'productionBom' && (!r.materialId || !canMaterial(r))) return message.warning('无法复制无权查看的物料');
    if (r && props.group !== 'milestones' && !r.itemId) return message.warning('无法复制无权查看的款号');
    const row: SheetRow = r ? copyRows([r])[0] : props.group === 'milestones' ? {} : { itemId: styleId.value };
    if (r) rowColumns.copy(props.group, r, row);
    if (!r && props.group === 'productionBom') row.accessoryFlag = !canAddMaterial(false);
    const base = props.group === 'milestones' ? revertMilestonePreview(props.rows, props.rescheduleSnapshot) : props.rows;
    emit('change', [...base, row]);
    revealChanges(row);
    if (props.group === 'milestones') emit('manualMilestoneEdit');
    onChange(r ? '复制' : '新增行');
  }
  function remove(row: SheetRow) {
    const i = props.rows.indexOf(row);
    const target = props.rows[i];
    if (props.busy || !props.editable || props.sampleFixed || !target || isRescheduleAdded(target) || (target.id && !writable(def.value.guard, target))) return;
    if (props.group === 'milestones') {
      const base = revertMilestonePreview(props.rows, props.rescheduleSnapshot).filter((item) =>
        target.id ? item.id !== target.id : item !== target
      );
      emit('change', base);
      if (target.id) emit('removeMilestone', target.id);
      else emit('manualMilestoneEdit');
      onChange('移除');
      return;
    }
    emit(
      'change',
      props.rows.filter((_, j) => i !== j)
    );
    onChange('移除');
  }
  const session = captureSession();
  let active = true;
  onBeforeUnmount(() => {
    active = false;
  });
  function sourceRows(rows: SheetRow[], item: string, child?: string, whole = false): SheetCandidate[] {
    const group = props.group;
    const bom = group === 'productionBom';
    // 子款只与同一套装中同一领料子款核对，主件及其他子件用料不能被覆盖。
    const matches = (row: SheetRow) => row.itemId === item && (!bom || (row.childItemId || undefined) === child);
    if (rows.some((row) => !matches(row) || (bom && (!row.materialId || !canMaterial(row)))))
      throw new Error('请核对所选款号、领料子款与物料的查看权限');
    if (bom && !visible('childItemId') && props.rows.some((r) => r.itemId === item))
      throw new Error('请先确认已有用料的子款查看权限，避免跨子款更新');
    if (whole && rows.some(frozenMaterial)) throw new Error('审核版本含已审核的面料或辅料，请先撤审对应类别后整版带入');
    const merged = mergeSheet(group, props.rows.filter(matches), rows.filter((row) => !frozenMaterial(row)), allow, (r, k) => user.canViewField(r, k));
    const entries = new Map(merged.matches.map((match) => [match.source, match]));
    return rows.map((source) => {
      const key = 'source-' + keyOf(source);
      const match = entries.get(source);
      if (!match) return { key, kind: '已审核', row: source };
      if (match.before && frozenMaterial(match.before)) throw new Error('已有用料已审核，请先撤审对应类别');
      return { key, kind: match.kind, row: match.row, before: match.before };
    });
  }

  // 浏览阶段只读。确认时重算同一来源的整批匹配，逐项复核勾选键和修改前后值。
  async function browse(input: BrowseInput) {
    const group = props.group;
    const style = styles.value.find((entry) => entry.value === input.item);
    if (group === 'milestones' || !style || props.busy || !input.allowed() || browser.value || !active || !isCurrentSession(session)) return;
    const seq = ++sourceSequence;
    const original = props.order;
    const basis = () => JSON.stringify([props.order.id, props.order.version, props.order.sizeUnit, props.order.lines, props.order.productionReview, props.rows]);
    const snapshot = basis();
    const current = () => active && isCurrentSession(session) && seq === sourceSequence;
    const valid = () => current() && props.order === original && group === props.group && !props.busy &&
      styleId.value === input.item && styles.value.some((entry) => entry.value === input.item) && input.allowed() && basis() === snapshot;
    const opening: BrowserState = {
      sequence: seq,
      group,
      title: input.title,
      caption: [style.label, input.caption].filter(Boolean).join(' · '),
      whole: !!input.whole,
      loading: true,
      rows: [],
    };
    browser.value = opening;
    const fail = (reason = '资料或权限已变化，请重新操作') => {
      if (!active || seq !== sourceSequence) return;
      cancelBrowser();
      if (isCurrentSession(session)) message.warning(reason);
    };
    let project: () => SheetCandidate[];
    try {
      project = await input.load();
    } catch {
      return fail('资料加载失败，请重新选择');
    }
    try {
      if (!valid()) return fail();
      const rows = project();
      if (!rows.length) return fail('当前没有可带入的资料');
      browser.value = {
        ...opening,
        loading: false,
        rows,
        confirm(keys) {
          if (!valid()) return fail();
          if (!keys.length) return;
          try {
            const fresh = group === 'ratioPlans' ? rows : project();
            if (group !== 'ratioPlans' && JSON.stringify(fresh) !== JSON.stringify(rows)) return fail();
            const requested = new Set(keys);
            const changes = fresh.filter((entry) => entry.kind === '新增' || entry.kind === '更新');
            const selected = changes.filter((entry) => requested.has(entry.key));
            if (selected.length !== keys.length || (input.whole && selected.length !== changes.length)) return fail('选择范围已变化，请重新核对');
            const additions = selected.filter((entry) => entry.kind === '新增').map((entry) => entry.row);
            if (props.rows.length + additions.length > 1000) return message.warning('带入后不能超过 1000 行，请减少勾选数量');
            const updates = new Map(selected.filter((entry) => entry.before).map((entry) => [entry.before, entry.row]));
            const next = props.rows.map((row) => updates.get(row) || row);
            cancelBrowser();
            emit('change', [...next, ...additions]);
            onChange(input.action);
            revealChanges(selected[0].row);
          } catch (error) {
            fail((error as Error).message);
          }
        },
      };
    } catch (error) {
      fail((error as Error).message || '资料加载失败，请重新选择');
    }
  }
  const approved = supplyApi('Bom');
  const versions = ref<SupplyOption[]>([]), versionId = ref<string>();
  const canVersion = computed(() => props.group === 'productionBom' && canPull.value && user.hasPermission('supply:bom:query')
    && user.hasPermission('supply:bom:transfer') && ['revision', 'name', 'styleId', 'number', 'status'].every((k) => user.canViewField('supplyBom', k)));
  const sourceNo = ref('');
  const canSameStyle = computed(() => canPull.value && user.hasPermission('order:productionorder:transfer') &&
    ['orderNo', 'status'].every(k => user.canViewField('productionOrder', k)) &&
    (props.group === 'measurements' ? ['position', 'sizeCode'].every(visible) :
      lineView('po') && ['usageName', 'specName', 'colorNumber', 'styleColor', 'styleSize', 'po'].every(visible)));
  let versionSequence = 0;
  watch([styleId, canVersion, () => user.permissionVersion, () => user.fieldPermissionMap, () => props.order], () => {
    versionSequence++;
    versions.value = [];
    versionId.value = undefined;
  });
  watch([styleId, sourceChild, sourceNo, versionId, () => props.group, () => props.order, () => props.editable, () => props.busy,
    () => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], cancelBrowser, { flush: 'sync' });
  async function loadVersions(show: boolean) {
    const item = styleId.value;
    if (!show || !item || !canVersion.value || !isCurrentSession(session)) return;
    const seq = ++versionSequence;
    const { data } = await approved.versions(item);
    if (active && isCurrentSession(session) && seq === versionSequence && item === styleId.value && canVersion.value) {
      versions.value = data;
      if (!data.some((version) => version.value === versionId.value)) versionId.value = undefined;
    }
  }
  function pullVersion() {
    const item = styleId.value, choice = versionId.value;
    if (!item || !choice || !canVersion.value || loading.value || props.busy) return;
    const revision = versions.value.find((entry) => entry.value === choice);
    if (!revision) return message.warning('版本已变化，请重新选择');
    const [id, substitute] = choice.split('/');
    if (substitute && props.rows.some((r) => r.itemId === item))
      return message.warning('该款已有用料，请先核对并移除原用料行，再按替代方案带入，避免重复计算。');
    return browse({
      item,
      title: '核对审核版本用料',
      caption: revision.label,
      action: '按版本带入',
      whole: true,
      allowed: () => canVersion.value && versionId.value === choice && versions.value.some((entry) => entry.value === choice && entry.label === revision.label),
      async load() {
        const { data } = await approved.snapshot(id, item, substitute);
        const rows = data.map((row) => ({ ...row, accessoryFlag: row.accessoryFlag === 'true', sourceVersion: row.sourceVersion ? Number(row.sourceVersion) : undefined }));
        return () => sourceRows(rows, item, undefined, true);
      },
    });
  }
  function pullSameStyle() {
    const item = styleId.value, number = sourceNo.value, group = props.group;
    if (!item || !number || !canSameStyle.value || props.busy || sizeWarning.value) return;
    if (group !== 'productionBom' && group !== 'measurements') return;
    if (number === props.order.orderNo) return message.warning('不能从本单带入');
    return browse({
      item,
      title: '选择同款单' + def.value.title,
      caption: '来源 ' + number + (group === 'productionBom' ? '，不带入原价、跟单备注和指定领料子款的行。' : '，尺寸单位为厘米。'),
      action: '从同款单带入',
      allowed: () => canSameStyle.value && !sizeWarning.value && sourceNo.value === number && number !== props.order.orderNo,
      async load() {
        const { data } = await sameStyleOrder(number, item);
        return () => {
          if (data.orderNo !== number) throw new Error('来源单据已变化，请重新选择');
          if (group === 'measurements' && !centimeterUnit(data.sizeUnit)) throw new Error('来源尺寸单位不是厘米，请核对后手工换算');
          const rows = data[group] || [];
          if (group === 'productionBom' && rows.some(r => r.po && !props.order.lines?.some(l => l.itemId === item && l.po === r.po)))
            throw new Error('来源用料限定了本款不存在的 PO，请核对后再带入');
          if (group === 'productionBom' && props.rows.some(r => r.itemId === item && (!visible('childItemId') || r.childItemId)))
            throw new Error('已有用料的子款归属不明确，请逐行核对，避免跨子款更新');
          return sourceRows(rows, item);
        };
      },
    });
  }
  function pullChild() {
    const item = styleId.value, child = sourceChild.value;
    if (!item || !child || !canPullChild.value || props.busy) return;
    const part = children.get(item)?.find((option) => option.value === child);
    if (!part) return message.warning('请重新选择该套装的子款');
    const generation = childGeneration;
    return browse({
      item,
      title: '选择子款用料',
      caption: '领料子款 ' + part.label + '，单耗已按当前档案的每套件数换算。请核对组成及订单色码。',
      action: '从款号带入',
      allowed: () => canPullChild.value && generation === childGeneration && sourceChild.value === child,
      async load() {
        const { data } = await fetchOrderSheets(item, child);
        return () => sourceRows(data.productionBom || [], item, child);
      },
    });
  }
  function pull() {
    const item = styleId.value, group = props.group;
    if (!item || !canPull.value || props.busy || (group !== 'productionBom' && group !== 'measurements')) return;
    if (sizeWarning.value) return message.warning(sizeWarning.value);
    return browse({
      item,
      title: group === 'productionBom' ? '选择款号用料' : '选择分码尺寸',
      caption: group === 'measurements' ? '尺寸单位为厘米' : undefined,
      action: '从款号带入',
      allowed: () => canPull.value && !sizeWarning.value,
      async load() {
        const { data } = await fetchOrderSheets(item);
        return () => sourceRows(data[group] || [], item);
      },
    });
  }
  const previewOpen = ref(false);
  const previewData = ref<ProductionMilestonePreviewVO | null>(null);
  let milestonePreviewToken = 0;
  let previewBasisKey = '';
  let previewDraftSignature = '';
  let previewSession: ReturnType<typeof captureSession> | undefined;

  function currentDraftSignature() {
    const changes = milestoneChangesPayload(props.rows, props.initialRows, allow, {
      reschedule: props.rescheduleSnapshot,
    });
    return JSON.stringify({ changes, removed: props.removedMilestoneIds });
  }
  function cancelPreview() {
    milestonePreviewToken++;
    previewOpen.value = false;
    previewData.value = null;
  }
  watch(
    () => [props.order.id, milestoneBasisKey(props.order)] as const,
    () => {
      if (previewOpen.value || previewing.value) cancelPreview();
    }
  );
  async function schedule() {
    if (previewing.value || props.busy || props.group !== 'milestones' || !canPreviewMilestone.value) return;
    if (!props.order.periodId) return message.warning('请先在「生产与交付」选择已启用的大货生产周期方案');
    if (props.periodCandidateError) return message.warning(props.periodCandidateError);
    if (!props.order.deliveryDate) return message.warning('请先填写交货日期');
    if ((!props.order.cycleDays || props.order.cycleDays <= 0) && !props.order.orderDate) {
      return message.warning('未填生产周期天数或填 0 时，请先填写开单日期');
    }
    previewing.value = true;
    const reqToken = ++milestonePreviewToken;
    const reqSession = captureSession();
    const basisKey = milestoneBasisKey(props.order);
    const milestoneChanges = milestoneChangesPayload(props.rows, props.initialRows, allow, {
      reschedule: props.rescheduleSnapshot,
    }) as ProductionMilestoneChangeDTO[];
    const draftSig = JSON.stringify({ changes: milestoneChanges, removed: props.removedMilestoneIds });
    const input: ProductionMilestonePreviewDTO = {
      ...(props.order.id ? { orderId: props.order.id, version: props.order.version ?? null } : {}),
      periodId: props.order.periodId,
      orderDate: props.order.orderDate ?? null,
      plannedOfflineDate: props.order.plannedOfflineDate ?? null,
      exFactoryDate: props.order.exFactoryDate ?? null,
      deliveryDate: props.order.deliveryDate ?? null,
      cycleDays: props.order.cycleDays ?? null,
      ...(milestoneChanges.length ? { milestoneChanges } : {}),
      ...(props.removedMilestoneIds.length ? { removedMilestoneIds: [...props.removedMilestoneIds] } : {}),
    };
    try {
      const { data } = await orderApi('productionOrder').previewMilestones(input);
      if (
        !active ||
        reqToken !== milestonePreviewToken ||
        !isCurrentSession(reqSession) ||
        milestoneBasisKey(props.order) !== basisKey ||
        currentDraftSignature() !== draftSig ||
        !canPreviewMilestone.value
      ) {
        return;
      }
      previewData.value = data;
      previewBasisKey = basisKey;
      previewDraftSignature = draftSig;
      previewSession = reqSession;
      previewOpen.value = true;
    } catch {
      // 接口层已展示具体失败原因，保留原草稿不变。
    } finally {
      previewing.value = false;
    }
  }
  function confirmPreview() {
    if (!previewData.value || props.busy) return;
    if (
      !active ||
      !previewSession ||
      !isCurrentSession(previewSession) ||
      !canPreviewMilestone.value ||
      milestoneBasisKey(props.order) !== previewBasisKey ||
      currentDraftSignature() !== previewDraftSignature
    ) {
      cancelPreview();
      return message.warning('订单资料、排产方案或节点草稿已变化，请重新预览');
    }
    const result = previewData.value;
    const basisKey = previewBasisKey;
    previewOpen.value = false;
    previewData.value = null;
    emit('applyReschedule', result, basisKey);
    onChange('按交期排节点');
  }
  const rowAnchors = useReferenceAnchors();
  const referenceFields = useSheetColumns<SheetRow>(
    () => props.rows, row => row, () => props.group,
    key => visible(key) && (!['itemId', 'childItemId', 'materialId', 'nodeName'].includes(key) || rowAnchors.visible(key)),
    () => rowAnchors.ready.value
  );
</script>
<style scoped lang="less">
  .loss-difference { display: block; color: var(--ant-color-warning-text, #875501); margin-top: 3px; white-space: normal; }
  .sheet {
    display: grid;
    min-width: 0;
    gap: 12px;
    grid-template-columns: minmax(0, 1fr);
  }
  header {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
  }
  .pick {
    display: grid;
    grid-template-columns: 84px minmax(0, 1fr);
    gap: 8px;
  }
  .loss-trial,
  .node-cell {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 4px;
  }
  .milestone-readonly,
  .milestone-date-cell {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: nowrap;
  }
  .candidate-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 8px 12px;
    border-radius: 6px;
    background: var(--di-canvas);
    font-size: 13px;
  }
  .candidate-label {
    color: var(--di-secondary);
  }
  .candidate-chain {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
  }
  .candidate-arrow {
    color: var(--di-secondary);
  }
  .preview-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .preview-summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    font-size: 13px;
  }
  .preview-section h4 {
    margin: 0 0 6px;
    font-size: 13px;
    font-weight: 600;
  }
  .preview-row {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }
  .preview-date {
    font-variant-numeric: tabular-nums;
    margin-left: auto;
  }
  .preview-reason {
    color: var(--di-secondary);
    font-size: 12px;
  }
  .preview-footer {
    display: flex;
    justify-content: flex-start;
  }
  .sheet :deep(.ant-picker),
  .sheet :deep(.ant-select),
  .sheet :deep(.ant-input-number) {
    width: 100%;
    min-width: 0;
  }
  .hint {
    font-size: 13px;
    color: var(--di-secondary);
  }
</style>
