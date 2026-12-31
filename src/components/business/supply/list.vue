<template>
  <section :class="{ 'supply-page': !embedded }">
    <template v-if="!embedded && canQuery">
      <a-form class="query-form" :model="query" :disabled="blocked" @finish="search">
        <a-row class="query-form-row">
          <a-form-item v-if="keywords" class="query-form-item" label="关键字">
            <a-input v-model:value.trim="query.keyword" allow-clear :placeholder="keywords" :style="{ width: 'min(320px, 100%)' }" :maxlength="100" />
          </a-form-item>
          <a-form-item v-if="!stock && view('status')" class="query-form-item" label="状态">
            <EnumSelect v-model:value="query.status" :options="statuses" width="132px" placeholder="全部状态" @change="search" />
          </a-form-item>
          <a-form-item class="query-form-item">
            <a-space wrap>
              <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
              <a-button @click="reset"><ReloadOutlined />重置</a-button>
              <QuickFilter :key="moduleKey" :module="moduleKey" :value="query.extensionFilter" :base="base" @apply="filter" @apply-defaults="defaults" />
            </a-space>
          </a-form-item>
        </a-row>
      </a-form>
      <a-card size="small" :bordered="false">
        <div class="table-btn-block">
          <div class="table-operate-block">
            <a-button v-if="!stock && can('add') && transferable && canAssignDemand" type="primary" :disabled="blocked" @click="start()">
              <PlusOutlined />新建
            </a-button>
            <a-button v-if="canReceiveFrames" data-design-button="多框入库" :disabled="blocked" @click="frameOpen = true">多框入库</a-button>
            <a-button :disabled="busy || loading || frameOpen || !list.single" @click="list.open(list.single)">详情</a-button>
            <slot v-if="kind === 'Subject'" name="subject-tree" :disabled="blocked" :reload="reloadAfterSave" />
            <a-button
              v-for="op in available"
              :key="op"
              :disabled="blocked || (batchSelected(op) ? !canBatch(op) : !operations(list.single).includes(op))"
              :danger="danger(op)"
              @click="batchSelected(op) ? transitionBatch(op) : list.single && transition(list.single, op)"
            >{{ batchSelected(op) ? '批量' : '' }}{{ actionNames[op] }}</a-button>
            <a-button v-if="kind === 'Inbound' && !inventory && can('inventory')" :disabled="blocked" @click="stock = !stock">
              {{ stock ? '返回入库单' : '库存台账' }}
            </a-button>
            <span v-if="stock" class="stock-caption">按入库批次查看，点击物料查看流水</span>
            <CompanyTools
              ref="companyTools"
              :key="moduleKey"
              :module="moduleKey"
              :targets="list.targets"
              :unsaved="frameOpen || (open && dirty)"
              :columns="columns"
              :rows="rows"
              @changed="load"
            />
          </div>
          <div class="table-setting-block">
            <TableOperator
              :key="signature"
              :model-value="columns"
              :table-id="tableId"
              :refresh="load"
              @update:model-value="changeColumns"
              @columns-state="referenceSettingsChanged"
            />
          </div>
        </div>
        <a-alert v-if="detailError && !blocked" type="error" show-icon closable :message="detailError.reason" @close="detailError = undefined">
          <template v-if="detailError.retry" #action><a-button size="small" @click="retryDetail">重新加载详情</a-button></template>
        </a-alert>
        <a-alert v-if="failed" type="error" show-icon message="列表加载失败，请刷新重试" />
        <RecordTable
          v-else
          :key="moduleKey"
          v-bind="list.table"
          row-key="id"
          :columns="personalListColumns"
          :query="query"
          :data-source="rows"
          :loading="loading"
          :pagination="false"
          size="small"
          bordered
          :scroll="{ x: 'max-content' }"
          @query-change="search"
        >
          <template #bodyCell="{ column, record }">
            <a v-if="column.dataIndex === (stock ? 'materialId' : 'number')" @click.stop="list.open(record)" @dblclick.stop>
              {{ display(record, column.dataIndex) }}
            </a>
            <a-tag v-else-if="column.dataIndex === 'status'" :color="tint(record.status)">{{ display(record, column.dataIndex) }}</a-tag>
            <template v-else>{{ display(record, column.dataIndex) }}</template>
          </template>
        </RecordTable>
        <div v-if="!failed" class="query-table-page">
          <span class="record-count">已选 {{ list.selected.length }} 条{{ reservation && list.selected.length > 50 ? '，每批最多 50 条' : '' }}</span>
          <a-pagination
            :current="query.pageNum"
            :page-size="query.pageSize"
            :total="total"
            :disabled="blocked"
            :show-total="showTableTotal"
            :page-size-options="PAGE_SIZE_OPTIONS"
            show-size-changer
            show-quick-jumper
            show-less-items
            @change="page"
          />
        </div>
      </a-card>
    </template>
    <a-result v-else-if="!embedded && user.permissionsReady" status="403" :title="'请检查' + (stock ? '库存台账' : meta.title) + '查询权限'" />
    <FrameReceipts
      v-if="frameOpen && canReceiveFrames"
      :allowed="canReceiveFrames"
      :remark-writable="shown('remark') && user.canEditField('supplyInboundCreate', 'remark')"
      @close="frameOpen = false"
      @reload-list="reloadAfterSave"
    />
    <RecordPanel
      ref="panel"
      :open="panelOpen"
      :initial-dock-width="920"
      :navigation="current && !outcome ? (embedded ? navigation : list.navigation) : undefined"
      :title="stock ? '库存台账 · ' + (current?.materialIdLabel || '批次') : meta.title + ' · ' + (outcome ? '保存结果' : current?.number || (current || opening ? '详情' : '新建'))"
      :draft="draft" :dirty="dirty"
      :change-labels="names"
      :busy="busy && !opening"
      :tracking-ready="open"
      :save-changes="open && !outcome && editable ? save : undefined"
      @close="close"
    >
      <section v-if="opening" aria-busy="true">
        <p role="status">正在加载{{ stock ? '库存台账' : meta.title }}详情…</p>
        <a-skeleton active :title="false" :paragraph="{ rows: 6 }" />
      </section>
      <section v-else-if="open && !outcome?.issue" class="sheet" :class="{ delivery: !!delivery }" :inert="busy || !!outcome || undefined">
        <div class="heading">
          <a-tag v-if="current?.status" :color="tint(current.status)">{{ states[current.status] }}</a-tag>
          <a-tag v-if="kind === 'Hold' && current?.manualEditLocked" color="purple">由库存调拨单控制</a-tag>
          <a-tag v-if="schedule && current && view('scheduleLocked')" :color="current.scheduleLocked ? 'orange' : undefined">{{ lockedLabel(current.scheduleLocked) }}</a-tag>
          <span v-if="schedule && current?.status === 'DRAFT' && view('scheduleLocked') && current.scheduleLocked">可继续审核。如需编辑、顺延或作废，请先在列表解锁。</span>
          <span v-else-if="kind === 'Rate' && current?.submitted === '已提交' && view('submitted')">
            工价已提交，请由其他人审核或驳回。若需修改，请先撤回。
          </span>
          <span v-else-if="kind === 'Rate' && current?.submitted === '未提交' && view('submitted')">
            核对加工厂、工序和单价，保存后提交给其他人审核。
          </span>
          <span v-else-if="kind === 'Hold' && current?.manualEditLocked">
            请在库存调拨单{{ current.allotNumber ? ' ' + current.allotNumber : '' }}办理审核、过账或反拨。
          </span>
          <span v-else-if="kind === 'Hold' && draft.reservationId">将生成同仓调拨草稿。过账后确认目标库存抵扣，作废或冲销时恢复原预留。</span>
          <span v-else>{{ stock ? '实存按过账流水计算，可用量已扣除出库占用和预留。' : hint }}</span>
        </div>
        <a-space v-if="queued.length" wrap>
          <span v-if="!outcome">本批待保存 {{ queued.length }} / 50，移除后可重新填写。</span>
          <a-tag v-for="(row, i) in queued" :key="i" :closable="!busy && !outcome" @close.prevent="!busy && !outcome && queued.splice(i, 1)">
            {{ i + 1 }}. {{ row.label }}
          </a-tag>
        </a-space>
        <a-form layout="vertical" class="fields" :disabled="busy || !!outcome">
          <a-form-item
            v-for="key in (stock ? keys : meta.write).filter(shown)"
            :key="key"
            :label="names[key]"
            :required="write(key) && required(key)"
            :class="{ wide: wide(key) }"
          >
            <FileUpload
              v-if="delivery && key === 'deliveryImages'"
              :default-file-list="deliveryFiles"
              multiple
              accept=".jpg,.jpeg,.png,.webp"
              :max-upload-size="9"
              button-text="添加送货图片"
              :disabled="busy || !write(key) || !deliveryPicturesReady"
              @pending="deliveryUploading = $event"
              @change="changeDeliveryFiles"
            />
            <div v-else-if="!write(key)" class="value">{{ current ? display(current, key) : '—' }}</div>
            <EnumSelect
              v-else-if="key === 'inboundMode'"
              :value="draft[key]"
              :options="inboundModes"
              :disabled-option="write('quantity') ? [] : ['FRAME']"
              placeholder="合格入库"
              :disabled="busy || !write('sourceId')"
              @update:value="changeInboundMode"
            />
            <div v-else-if="key === 'mpsLineId'" class="execution-choice">
              <a-input :value="options.mpsLineId?.[0]?.label" readonly
                :placeholder="draft.productionId ? '可关联已审核的制单配码行' : '请先选择生产明细'" />
              <a-button :disabled="busy || !draft.productionId" @click="choosingExecution = true">
                {{ draft.mpsLineId ? '更换制单' : '选择制单' }}
              </a-button>
              <a-button v-if="draft.mpsLineId" :disabled="busy" @click="clearExecution">清除</a-button>
            </div>
            <a-select
              v-else-if="refKey(key)"
              v-model:value="draft[key]"
              show-search
              allow-clear
              :options="selectOptions(options[key])"
              :loading="pending[key]"
              :filter-option="false"
              :placeholder="'选择' + names[key]"
              :disabled="busy || (dependent(key) && !parent(key)) || (kind === 'Receipt' && key === 'purchaseId' && !!draft.sourceId && !write('sourceId'))"
              @dropdown-visible-change="(v: boolean) => toggleOptions(key, v)"
              @search="(q: string) => lookup(key, q)"
              @change="changed(key)"
            >
              <template #option="{ value, label }">
                <ReferenceOption :label="label" :detail="activeOption === key ? optionText(key, value) : ''" />
              </template>
            </a-select>
            <DecimalNumber v-else-if="(delivery || kind === 'Schedule' || kind === 'Rate') && numeric(key)" v-model:value="draft[key]" :disabled="busy" :min="0" />
            <a-date-picker v-else-if="key.endsWith('Date')" v-model:value="draft[key]" :disabled="busy" value-format="YYYY-MM-DD" />
            <a-textarea v-else-if="key === 'remark'" v-model:value="draft[key]" :disabled="busy" :maxlength="1000" :auto-size="{ minRows: 2, maxRows: 5 }" />
            <a-input v-else v-model:value="draft[key]" :disabled="busy" :maxlength="key === 'rollNumber' ? 64 : 200" :inputmode="numeric(key) ? 'decimal' : 'text'" allow-clear />
            <ReferenceValues v-if="formReferences[key]" v-bind="formReferences[key]" :label="names[key]" :enabled="open && shown(key)" inline />
            <template v-if="kind === 'Schedule' && key === 'bizDate' && write(key) && open && canEstimate()" #extra>
              <WorkdaySuggestion :key="current?.id" :date="draft.bizDate" :disabled="busy" @choose="draft.bizDate = $event" />
            </template>
            <template v-else-if="key === 'warehouseId' && autoWarehouse && draft.warehouseId === autoWarehouse" #extra>
              已按采购明细推荐仓库，可手动改选
            </template>
            <template v-else-if="key === 'inboundMode' && write(key)" #extra>
              <span v-if="draft.inboundMode === 'REENTRY'">选择已过账的采购退货单，按原退货余量回引。</span>
              <span v-else-if="draft.inboundMode === 'FRAME'">在来源单据框扫描完整供应商框码，带出已检合格的整框数量。</span>
              <span v-else-if="draft.inboundMode">未检和特采须在备注中说明原因并单独强制审批。</span>
              <span v-else>默认按已审核的收货检验合格量入库。</span>
            </template>
            <template v-else-if="key === 'quantity' && (canMeasure || (write(key) && !canAssignDemand))" #extra>
              <MaterialQuantity
                v-if="canMeasure && (kind === 'Inbound' || kind === 'Issue')"
                :key="current?.id || 'new'"
                :supply="kind"
                :source-id="draft.sourceId"
                :inbound-mode="draft.inboundMode"
                :disabled="busy"
                @apply="applyQuantity"
              />
              <span v-if="!canAssignDemand">未获订单物料计划转单权限，只可减少占用数量。</span>
            </template>
            <template v-else-if="key === 'materialBarcode' && write(key)" #extra>
              {{ kind === 'Receipt' ? '每卷或每框单独登记，已绑定送货条码时自动沿用。' : '可扫码核对来源卷码或框码，留空沿用原码。' }}
            </template>
            <template v-else-if="key === 'sourceId' && kind === 'Receipt' && write(key)" #extra>
              <span v-if="pickedDelivery?.remaining">剩余可收 {{ displayDecimal(pickedDelivery.remaining) }}，可分次收货</span>
              <span v-else>可选已审核的送货单，按采购明细和批次收货</span>
            </template>
            <template v-else-if="key === 'mpsId' && write(key)" #extra>
              {{ kind === 'Issue' ? '先选订单需求，仅显示已下达该用料的制单。' : '先选生产明细，补料单独计入制单实耗。' }}
            </template>
          </a-form-item>
        </a-form>
        <InlineFields :unsaved="dirty" v-if="!stock" :disabled="busy || !!outcome || !editable" />
        <SourceFields v-else-if="current?.canReadInboundExtensions === true && can('query')" module="supplyInventory" :id="current.id" />
        <a-descriptions v-if="!stock && summary.length && !dirty" size="small" bordered :column="2">
          <a-descriptions-item v-for="key in summary" :key="key" :label="names[key]">
            {{ display(current!, key) }}
            <ReferenceValues v-if="formReferences[key]" v-bind="formReferences[key]" :label="names[key]" :enabled="open && shown(key)" inline />
          </a-descriptions-item>
        </a-descriptions>
        <a-tabs v-if="current && (tabs.length || traceable)" v-model:active-key="tab">
          <a-tab-pane v-for="item in tabs" :key="item.key" :tab="item.title">
            <RecordTable
              :on-column-visibility="item.key === 'revision' ? revisionAnchors.changed : undefined"
              :table-id="item.tableId"
              :columns="item.key === 'revision' ? [...item.columns, ...revisionReferences] : item.columns"
              :data-source="item.rows"
              :pagination="false"
              :scroll="{ x: 'max-content' }"
              size="small"
              bordered
              row-key="_key"
            />
          </a-tab-pane>
          <a-tab-pane v-if="traceable" key="inspection" :tab="delivery ? '收货与检验' : '检验追溯'">
            <InspectionLinks v-if="tab === 'inspection' && !dirty" :key="current.id + '/' + linkRevision" :kind="kind" :id="current.id" :readonly="embedded && !navigation" />
            <a-alert v-else-if="dirty" message="保存修改后查看关联记录" type="info" show-icon />
          </a-tab-pane>
        </a-tabs>
      </section>
      <template #footer="{ close: leave }">
        <a-button v-if="opening" @click="leave">取消加载</a-button>
        <div v-else-if="outcome" class="tools">
          <a-button @click="leave">关闭</a-button>
          <SavedBatchResult :result="outcome" :kind="kind" @saved="reloadAfterSave" />
        </div>
        <div v-else-if="open" class="tools">
          <a-button @click="leave">{{ editable && (dirty || !current) ? '取消' : '关闭' }}</a-button>
          <a-button v-if="reservation && editable && !current && !embedded" :disabled="busy || queued.length >= 50" @click="save(true)">加入本批</a-button>
          <a-button v-if="editable" type="primary" :loading="busy" :disabled="!!current && !dirty" :data-design-button="queued.length ? '批量保存' : '保存'" @click="save()">
            {{ queued.length ? '批量保存' : '保存草稿' }}
          </a-button>
          <slot v-if="current" name="actions" :record="current" :disabled="dirty || busy" />
          <a-button v-for="op in operations(current)" :key="op"
            :data-design-button="actionNames[op]" :data-design-key="delivery || ['approve', 'enable', 'disable'].includes(op) ? actionNames[op] : undefined" :danger="danger(op)" :disabled="dirty || busy" @click="transition(current!, op)">{{
            actionNames[op]
          }}</a-button>
        </div>
      </template>
    </RecordPanel>
    <MpsSourcePicker
      v-if="choosingExecution && open && draft.productionId && write('mpsLineId')"
      mode="single"
      :production-line-id="draft.productionId"
      @pick="assignExecution"
      @cancel="choosingExecution = false"
    />
  </section>
</template>
<script setup lang="ts">
  import { useReferenceAnchors, useReferenceTable } from '/@/components/business/design/reference-table';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { supplyListKeys, supplyTableIds } from '/@/components/business/supply/list-columns';
  import { errorReporter } from '/@/lib/error-reporter';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import SourceFields from '/@/components/business/design/source-fields.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import ReferenceOption from './reference-option.vue';
  import { referenceText, selectOptions, supplyBindings, supplyReference, useSupplyColumns, useSupplyListReferences,
    type SupplyReferenceOwner, type SupplyReference } from './references';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  import type { Module } from '/@/components/business/design/modules';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { computed, h, nextTick, ref, watch, reactive, onBeforeUnmount } from 'vue';
  import SavedBatchResult from './saved-batch.vue';
  import { readBackIssue, readSaved, savedBatch, uncertain, unknownIssue, type SavedBatch } from './saved-record';
  import { Modal, message } from 'ant-design-vue';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import dayjs from 'dayjs';
  import Decimal from 'decimal.js';
  import { useUserStore } from '/@/store/modules/system/user';
  import WorkdaySuggestion from '/@/components/business/workday/suggestion.vue';
  import MpsSourcePicker from '/@/components/business/mps/source-picker.vue';
  import { useMpsAccess } from '/@/views/business/mps/order/access';
  import type { Execution, Line } from '/@/api/business/mps/order/order-model';
  import { access as workdayAccess } from '/@/components/business/workday/access';
  import { lockedLabel, scheduleAccess } from '/@/views/business/supply/schedule/access';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { supplyApi, type SupplyRow, type SupplyOption, type SupplyOrigin } from '/@/api/business/supply/supply-api';
  import InspectionLinks from '/@/components/business/supply/inspection/links.vue';
  import FrameReceipts from '/@/components/business/supply/inbound/frame-receipts.vue';
  import { deliverySourceReadable } from '/@/api/business/supply/delivery-source';
  import MaterialQuantity from '/@/views/business/material/conversion/quantity.vue';
  import { recommendWarehouse } from '/@/api/business/basic/warehouse-rule/warehouse-rule-api';
  import { configs, states, actions, labels, nextActions, materialOrderParams, inboundActions, inboundModes } from '/@/api/business/supply/supply-meta';
  import { runRecordBatch, useRecordList, type RecordNavigation } from '/@/components/framework/record-list';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { deliveryAccess, deliveryKinds, deliveryLabels, deliveryIssue, deliverySourceKeys, isDelivery } from '/@/api/business/supply/delivery-model';
  const props = defineProps<{ kind: string; inventory?: boolean; embedded?: boolean; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ saved: [id?: string]; close: [] }>();
  const outcome = ref<SavedBatch>();
  const kind = props.kind,
    meta = configs[kind],
    api = supplyApi(kind),
    resource = 'supply' + kind,
    user = useUserStore();
  const { estimate: canEstimate } = workdayAccess(user);
  const mpsAccess = useMpsAccess();
  const choosingExecution = ref(false);
  const reservation = kind === 'Hold' || kind === 'Transit';
  const queued = ref<{ label: string; command: { values: Record<string, string | null>; extensions?: Record<string, string[]> } }[]>([]);
  const schedule = kind === 'Schedule' ? scheduleAccess(user) : undefined;
  const names: Record<string, string> = { ...labels, action: '处理动作', time: '操作时间', delta: '库存变化', movementSource: '来源单据' };
  const actionNames: Record<string, string> = kind === 'Rate'
    ? { ...actions, financeApprove: '工价财审', financeReverse: '撤销工价财审' } : actions;
  const eventLabels: Record<string, string> = {
    reserveAllot: '同仓预留转拨',
    transitAllot: '在途预留入库转拨',
    deliveryAutoAdd: '送货流程自动生成',
    barcode: '生成条码',
    sign: '签收',
    unsign: '撤销签收',
    dispatch: '签收并代工直送',
    ...actionNames,
    add: '新建',
    update: '修改',
    'coop-post': '外协过账',
    'coop-reverse': '外协冲销',
    'stock-in': '入库过账',
    'stock-out': '出库过账',
    'stock-revin': '入库冲销',
    'stock-revout': '出库冲销',
  };
  const delivery = isDelivery(kind) ? deliveryAccess(kind) : undefined;
  const deliveryTypes = kind === 'Receipt' ? deliveryKinds.map(deliveryAccess) : [];
  if (delivery) Object.assign(names, deliveryLabels);
  if (kind === 'Receipt') names.sourceId = '送货单';
  if (kind === 'Hold') names.reservationId = '转拨来源抵扣单';
  if (kind === 'Bom') names.name = '版本名称';
  if (kind === 'Substitute') {
    names.materialId = '替代物料';
    names.quantity = '替代系数';
  }
  if (kind === 'Rate') names.price = '工序单价';
  const hints: Record<string, string> = {
    Receipt: '按采购明细分批收货。保存即占用未收数量。',
    Quality: '一批可分次质检。合格部分入库，不合格部分单独退货。',
    Inbound: '选择质检合格批次和对应库位。审核后过账增加实存。',
    Reject: '按原收货检验退回未入库的不良品。已特采或已退回的数量不能重复使用。',
    Return: '选择原入库批次。可退量同时受库存、预留、已退数量和结算占用限制。过账扣减库存，退款需另行核对。',
    Issue: '领用已抵扣的库存时，请同时选择抵扣单。超出用量请走补料。',
    Hold: '按批次预留实存。转拨时先选原批次，再选目标订单需求和已审核的来源抵扣单。普通预留不选转拨来源。',
    Transit: '仅用于未分摊的采购行。保存后预留，到货凭抵扣单领料。加入本批可继续追加。',
    Bom: '保存时读取款号当前用料，审核后锁定版本。',
    Substitute: '替代系数表示每一单位原料需要的替代用量。',
    Rate: '按加工厂和外发工序核定单价。审核通过后可用于外发加工。',
    Schedule: '按生产明细分日排产，同一生产线当日产能须一致。',
    Progress: '选择已审核排产单，制单随排产带入。分次报工的总数不能超过排产量。',
    Outsource: '可按生产明细选择制单，外发数量按同一道工序累计控制。',
    Accept: '选择已审核的外发加工单，验收沿用该单的制单配码行。',
    Payment: '仅登记内部付款台账，不会发起银行转账。',
    Settlement: '按已过账入库或已验收外发分批结算。',
  };
  const hint =
    delivery ? '每单登记一批或一卷。审核后可分次收货，送货不增加库存。' : hints[kind] || (meta.archive ? '审核后可供业务单据选用。' : meta.posting ? '审核后需过账生效，冲销时保留原始记录。' : '保存为草稿后可审核。');
  const canReadWarehouse = computed(() =>
    user.hasPermission('basic:warehouse:query') && ['name', 'code'].every((k) => user.canViewField('basicWarehouse', k))
  );
  const canReadLocation = computed(() =>
    canReadWarehouse.value && user.hasPermission('basic:location:query') && ['name', 'code'].every((k) => user.canViewField('basicLocation', k))
  );
  function view(key: string): boolean {
    if (key === 'demand' && kind === 'Receipt' && !user.hasPermission('order:materialplan:query')) return false;
    if (key === 'mpsId') {
      return user.canViewField(resource, key) && mpsAccess.view('number') && mpsAccess.view('status') &&
        view(kind === 'Issue' ? 'demand' : kind === 'Extra' ? 'productionId' : 'sourceId');
    }
    if (key === 'mpsLineId') {
      if (!mpsAccess.view('number') || !mpsAccess.view('status') || !mpsAccess.view('productionLineId')) return false;
      const source = kind === 'Progress' ? 'Schedule' : kind === 'Accept' ? 'Outsource' : undefined;
      if (source && (!user.canViewField(resource, 'sourceId') || !user.hasPermission('supply:' + source.toLowerCase() + ':query')
        || !user.canViewField('supply' + source, 'productionId') || !user.canViewField('supply' + source, 'mpsLineId'))) return false;
      if (!source && !user.canViewField(resource, 'productionId')) return false;
    }
    if (schedule) return schedule.view(key);
    if (delivery) return delivery.view(key);
    if (!user.canViewField(resource, key)) return false;
    if (kind === 'Receipt' && key === 'sourceId')
      return ['purchaseId', 'batch', 'quantity'].every((field) => user.canViewField(resource, field)) &&
        deliveryTypes.some((access) => deliverySourceKeys.every(access.view));
    if (key === 'warehouseId') return canReadWarehouse.value;
    if (key === 'binId') return canReadLocation.value;
    return true;
  }
  const can = (op: string) => user.hasPermission('supply:' + kind.toLowerCase() + ':' + op);
  const transferable = computed(() => !(delivery || meta.sources.length || ['Receipt', 'Transit', 'Schedule'].includes(kind)) || can('transfer'));
  const canAssignDemand = computed(() => !!delivery || kind === 'Receipt' || !meta.write.includes('demand') ||
    (user.hasPermission('order:materialplan:query') && user.hasPermission('order:materialplan:transfer')));
  const query = reactive({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    keyword: '',
    status: undefined as string | undefined,
    extensionFilter: undefined as string | undefined,
    headerFilters: undefined as HeaderQuery['headerFilters'],
    headerSort: undefined as HeaderQuery['headerSort'],
  });
  const total = ref(0),
    loading = ref(false),
    busy = ref(false),
    failed = ref(false),
    stock = ref(!!props.inventory);
  const current = ref<SupplyRow>(),
    rows = ref<SupplyRow[]>([]),
    open = ref(false),
    opening = ref(false),
    panelOpen = computed(() => opening.value || open.value),
    tab = ref(''),
    panel = ref<InstanceType<typeof RecordPanel>>();
  const draft = ref<Record<string, string>>({}),
    initial = ref<Record<string, string>>({});
  const extra = useInlineFields(resource as Module);
  import { mainViolation } from '/@/components/business/design/value-rule';
  // 采购收货、入库与后端共用公司必填、显示和校验规则，隐藏列不能借表单提交。
  const hasFormRules = !!delivery || schedule || reservation || kind === 'Receipt' || kind === 'Inbound';
  const required = (key: string) => meta.required.includes(key) || !!(hasFormRules && extra.design.schema.value?.appearance.requiredFields?.includes(key));
  const shown = (key: string) => view(key) && (!hasFormRules || required(key) || extra.design.shown(key));
  import { useUsageLink } from '/@/components/business/product/usage-link';
  if (!props.inventory && ['Bom', 'Issue', 'Extra', 'Refund', 'Progress', 'Accept', 'Receipt', 'Quality', 'Inbound', 'Reject', 'Return', 'Transit'].includes(kind)) useUsageLink(resource, () => loading.value, async (id) => {
    if (busy.value || open.value || frameOpen.value || stock.value || !can('query')) return false;
    list.clear();
    list.locate(id);
    await start({ id });
  });
  const linkRevision = ref(0);
  const traceable = computed(() => !stock.value && (delivery || ['Receipt', 'Inbound', 'Reject'].includes(kind)) && can('query') && view('number') && view('status'));
  const businessDirty = computed(() => meta.write.some((k) => (draft.value[k] || '') !== (initial.value[k] || '')));
  const dirty = computed(() => !outcome.value && (!!queued.value.length || businessDirty.value || (!stock.value && extra.dirty.value)));
  const editable = computed(
    () => !stock.value && !current.value?.manualEditLocked && !(kind === 'Rate' && current.value?.submitted === '已提交')
      && transferable.value && (!schedule || !current.value || (view('scheduleLocked') && current.value.scheduleLocked === false)) && (delivery
      ? current.value ? delivery.update(current.value) : delivery.create()
      : !current.value ? can('add') && canAssignDemand.value : current.value.status === 'DRAFT' && can('update'))
  );
  const fieldWritable = (k: string) => shown(k) && user.canEditField(resource + (current.value ? '' : 'Create'), k);
  const write = (k: string) =>
    editable.value && fieldWritable(k) &&
    (kind !== 'Inbound' || draft.value.inboundMode !== 'FRAME' || !['inboundMode', 'sourceId'].includes(k) || fieldWritable('quantity')) &&
    ((!delivery && kind !== 'Receipt') || k !== 'demand' || user.hasPermission('order:materialplan:transfer')) &&
    (k !== 'inboundMode' || user.canEditField(resource + (current.value ? '' : 'Create'), 'sourceId')) &&
    (kind !== 'Refund' || k !== 'sourceId' || !current.value || user.canEditField(resource, 'quantity')) &&
    (!['Return', 'Reject'].includes(kind) || k !== 'sourceId' || (fieldWritable('quantity') && (!current.value || !!current.value.sourceId))) &&
    (k !== 'mpsLineId' || (mpsAccess.canPickExecution() && view('productionId') && (!current.value || user.canEditField(resource, 'quantity')))) &&
    (k !== 'productionId' || !draft.value.mpsLineId || user.canEditField(resource + (current.value ? '' : 'Create'), 'mpsLineId')) &&
    (canAssignDemand.value || !['sourceId','demand','mpsId','purchaseId','reservationId'].includes(k)) &&
    (kind !== 'Hold' || k !== 'reservationId' || (!current.value && user.hasPermission('stock:transfer:query')
      && user.hasPermission('stock:transfer:add') && (can('allot') || user.hasPermission('supply:transit:allot')))) &&
    (!reservation || !current.value || !['demand', 'sourceId', 'purchaseId'].includes(k) || user.canEditField(resource, 'quantity')) &&
    (k !== 'mpsId' || ((!current.value || user.canEditField(resource, 'quantity')) &&
      mpsAccess.view('productionLineId') && (kind === 'Issue' ? mpsAccess.view('requiredQty') : mpsAccess.canPickExecution()))) &&
    (!['demand', 'productionId'].includes(k) || !draft.value.mpsId ||
      user.canEditField(resource + (current.value ? '' : 'Create'), 'mpsId')) &&
    (k !== 'binId' || ['Quality', 'FabricQuality', 'AccessoryQuality', 'Receipt', 'Return'].some((source) =>
      user.hasPermission('supply:' + source.toLowerCase() + ':query') && user.canViewField('supply' + source, 'warehouseId') &&
      (source === 'Quality' || source === 'Return' || user.canViewField('supplyReceipt', 'warehouseId'))
    ));
  const canMeasure = computed(() => open.value && (kind === 'Inbound' || kind === 'Issue') && !!draft.value.sourceId &&
    write('quantity') && ['quantity', 'sourceId', 'materialId', 'unit'].every(view));
  function applyQuantity(value: string) {
    if (busy.value || !canMeasure.value) return;
    if (!new Decimal(value).gt(0)) return message.warning('换算后数量必须大于零');
    if (!canAssignDemand.value && new Decimal(value).gt(initial.value.quantity || '0')) return message.warning('增加占用数量需要订单物料计划转单权限');
    draft.value.quantity = value;
  }
  const canReviewRate = (field = 'submitted') => [field, 'processId', 'factoryId', 'price', 'bizDate'].every(view)
    && user.hasPermission('partner:factory:query') && user.hasPermission('process:outsource:query')
    && ['name', 'code'].every(key => user.canViewField('partnerFactory', key)) && user.canViewField('processOutsource', 'name');
  const canOperate = (op: string) => can(op)
    && (kind !== 'Rate' || !['submit', 'unsubmit', 'reject'].includes(op) || canReviewRate())
    && (op !== 'forceApprove' || (can('approve') && view('inboundMode') && view('remark') && view('quantity')))
    && (!['financeApprove', 'financeReverse'].includes(op) || (kind === 'Rate' ? canReviewRate('financeChecked')
      : view('financeChecked') && view('purchaseId') && view('quantity') && view('sourceId')));
  const operations = (r?: SupplyRow) => {
    if (!r || r.manualEditLocked || stock.value || !view('status')) return [];
    if (kind === 'Rate' && r.status === 'DRAFT' && r.submitted) {
      if (r.submitted === '已提交') return canReviewRate() ? ['approve', 'reject', 'unsubmit'].filter(canOperate) : [];
      return ['submit', 'void'].filter(canOperate);
    }
    if (kind === 'Rate' && r.status === 'APPROVED') {
      return (r.financeChecked === true ? ['financeReverse'] : ['financeApprove', 'reverse']).filter(canOperate);
    }
    const possible = kind === 'Inbound' ? inboundActions(r.status, r.inboundMode, r.financeChecked) : nextActions(meta, r.status);
    return possible.filter(op => canOperate(op) && (!schedule || op !== 'void' || (view('scheduleLocked') && r.scheduleLocked === false)));
  };
  const statusKeys = meta.archive
    ? ['DRAFT', 'APPROVED', 'DISABLED', 'VOID']
    : Object.keys(states).filter((k) => k !== 'DISABLED' && (k !== 'POSTED' || meta.posting));
  const statuses = computed(() => (stock.value ? ['POSTED'] : statusKeys).map((value) => ({ value, desc: states[value] })));
  const numeric = (k: string) => ['quantity', 'giftQuantity', 'grossWeight', 'netWeight', 'price', 'capacity', 'amount', 'rejected', 'available', 'balance', 'delta', 'lossRate'].includes(k);
  const deliveryFiles = ref<UploadPreviewFile[]>([]);
  const deliveryUploading = ref(false);
  const deliveryPicturesReady = computed(() => (draft.value.deliveryImages || '').split(',').filter(Boolean)
    .every((id) => deliveryFiles.value.some((file) => file.id === id)));
  function changeDeliveryFiles(files: UploadPreviewFile[]) {
    if (!delivery || !write('deliveryImages') || busy.value || !deliveryPicturesReady.value || files.length > 9 || files.some((file) => !file.id)) return;
    deliveryFiles.value = [...files];
    draft.value.deliveryImages = files.map((file) => file.id).join(',');
  }
  const refKey = (k: string) => k.endsWith('Id') || k === 'demand';
  const wide = (k: string) => ['purchaseId', 'productionId', 'mpsLineId', 'remark', 'demand', 'defect', 'reason', 'sourceId'].includes(k);
  const danger = (op: string) => ['reverse', 'void', 'disable', 'reject', 'financeReverse'].includes(op);
  const tint = (s: string) => (s === 'POSTED' ? 'green' : s === 'APPROVED' ? 'blue' : s === 'DRAFT' ? 'gold' : undefined);
  function display(r: SupplyRow, k: string) {
    if (k === 'inboundMode') return inboundModes.find(item => r[k] === item.value)?.desc ?? '合格入库';
    if (k === 'financeChecked') return r[k] === true ? '已财审' : r[k] === false ? '未财审' : '—';
    if (k === 'inspectedQuantity') return displayDecimal(r[k]);
    if (k === 'scheduleLocked') return lockedLabel(r[k]);
    if (k === 'status') return states[r.status] || '—';
    if (refKey(k)) return String(r[k + 'Label'] || '—');
    if (k.endsWith('Time')) return String(r[k] ?? '—').replace('T', ' ');
    if (k === 'quantity' && kind === 'Substitute' && !r.materialId) return '—';
    if (numeric(k)) return displayDecimal(r[k]);
    return String(r[k] ?? '—');
  }
  const summary = computed(() =>
    meta.read.filter((k) => current.value?.[k] != null && shown(k) && !meta.write.includes(k) && !['number', 'status', 'scheduleLocked', 'revision'].includes(k))
  );
  const canQuery = computed(() => user.permissionsReady && can(stock.value ? 'inventory' : 'query'));
  const frameOpen = ref(false);
  const canReceiveFrames = computed(() => kind === 'Inbound' && !props.embedded && !stock.value && canQuery.value
    && can('add') && can('transfer') && deliverySourceReadable(user, 'AccessoryDelivery')
    && [...meta.required, 'materialBarcode', 'inboundMode'].every(key => shown(key) && user.canEditField('supplyInboundCreate', key))
    && user.hasPermission('supply:receipt:query') && user.hasPermission('supply:accessoryquality:query')
    && ['number', 'status', 'quantity', 'warehouseId', 'purchaseId', 'materialBarcode'].every(key => user.canViewField('supplyReceipt', key))
    && ['number', 'status', 'quantity', 'warehouseId', 'rejected', 'accepted', 'sourceId', 'sourceType']
      .every(key => user.canViewField('supplyAccessoryQuality', key)));
  watch(canReceiveFrames, allowed => { if (!allowed) frameOpen.value = false; });
  const blocked = computed(() => busy.value || loading.value || open.value || frameOpen.value);
  const moduleKey = computed(() => (stock.value ? 'supplyInventory' : resource) as Module);
  const tableId = computed(() => supplyTableIds[stock.value ? 'Inventory' : kind]);
  const keys = computed(() => supplyListKeys(meta, stock.value, view));
  const signature = computed(() => [moduleKey.value, user.permissionVersion, ...keys.value].join(','));
  const columns = ref<TableColumn[]>([]);
  const visibleColumns = computed(() => companyTools.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => [...visibleColumns.value, ...listReferences.value],
  );
  const listReferences = useSupplyListReferences(kind, () => rows.value, key =>
    !props.embedded && canQuery.value && !failed.value && view(key)
    && referenceVisible(key));
  function changeColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (item) => keys.value.includes(item.dataIndex));
  }
  watch(visibleColumns, (next) => {
    // 公司表头和个人列偏好都可能隐藏已应用的条件。动态条件由 QuickFilter 自行管理。
    const visible = new Set(next.map((column: { dataIndex?: string }) => column.dataIndex));
    const filters = query.headerFilters?.filter(({ field }) => visible.has(field));
    const dropSort = query.headerSort && !visible.has(query.headerSort.field);
    if (filters?.length === query.headerFilters?.length && !dropSort) return;
    query.headerFilters = filters;
    if (dropSort) query.headerSort = undefined;
    search();
  });
  const available = computed(() => !stock.value && view('status')
    ? [...new Set([...(kind === 'Rate' && rows.value.some(row => row.submitted) ? ['submit', 'unsubmit', 'reject'] : []),
      ...statusKeys.flatMap((state) => nextActions(meta, state)),
      ...(kind === 'Rate' ? ['financeApprove', 'financeReverse'] : []),
      ...(kind === 'Inbound' ? ['forceApprove', 'financeApprove', 'financeReverse'] : [])])].filter(canOperate) : []);
  const keywords = computed(() => {
    if (stock.value) return [view('materialId') && '物料编码 / 名称', view('batch') && '批次'].filter(Boolean).join(' / ');
    if (!view('number')) return '';
    return meta.read.includes('name') && view('name') ? '编号 / 名称' : '编号';
  });
  const base = computed(() => {
    const fields: Record<string, string> = {};
    if (keywords.value && query.keyword) fields.keyword = query.keyword.trim();
    if (!stock.value && view('status') && query.status) fields.status = query.status;
    return fields;
  });
  const tabs = computed(() => {
    const r = current.value;
    if (!r) return [];
    // 仅显示服务端已按来源业务裁剪的单号。无权限、历史断链或旧服务未返回单号时沿用三列。
    const showMovementSource = kind === 'Inbound' && can('inventory') &&
      ['warehouseId', 'materialId', 'batch', 'quantity', 'balance'].every(view) &&
      r.movements?.some((item) => item.movementSource?.trim());
    // 仅把可见三列和获准的单号交给表格，不能把内部来源键交给单元格、复制或筛选。
    const movements = r.movements?.map(({ time, action, delta, movementSource }) => {
      const entry: Record<string, string> = { time, action, delta };
      if (showMovementSource) entry.movementSource = movementSource?.trim() || '—';
      return entry;
    });
    return [
      {
        key: 'revision',
        tableId: TABLE_ID_CONST.EMBEDDED.SUPPLY_REVISION,
        title: '版本用料',
        rows: r.revision,
        keys: ['materialCode', 'materialName', 'specName', 'colorNumber', 'quantity', 'unitName', 'lossRate', 'styleColor', 'styleSize', 'usageName'],
      },
      { key: 'movements', tableId: TABLE_ID_CONST.EMBEDDED.SUPPLY_MOVEMENTS, title: '库存流水', rows: movements,
        keys: showMovementSource ? ['time', 'action', 'movementSource', 'delta'] : ['time', 'action', 'delta'] },
      { key: 'history', tableId: TABLE_ID_CONST.EMBEDDED.SUPPLY_HISTORY, title: '处理记录', rows: r.history,
        keys: kind === 'Hold' && view('allotDelta') && r.history?.some((item) => item.allotDelta)
          ? ['time', 'action', 'allotDelta'] : ['time', 'action'] },
    ]
      .filter((t) => t.rows)
      .map((t) => ({
        ...t,
        columns: t.keys
          .filter((k) => t.rows?.some((row) => k in row) || t.key !== 'revision')
          .map((k) => ({ key: k, title: names[k], dataIndex: k, width: k === 'time' ? 190 : k === 'movementSource' ? 290 : 135 })),
        rows: t.rows?.map((row, i) =>
          Object.fromEntries([
            ['_key', String(i)],
            ...Object.entries(row).map(([k, v]) => [
              k,
              k === 'action'
                ? eventLabels[v] || v
                : numeric(k) && v
                ? displayDecimal(v)
                : v || '—',
            ]),
          ])
        ),
      }));
  });
  let generation = 0,
    reading = 0,
    openingSession = captureSession();
  const revisionAnchors = useReferenceAnchors();
  const revisionReferences = useSupplyColumns<Record<string, string>>(
    () => current.value?.revision ?? [],
    ['materialItem', 'materialAccessory'].map((source, index) => ({
      slot: 'revision' + source, source, label: index ? '辅料' : '面料',
      enabled: () => open.value && tab.value === 'revision' && view('revision')
        && revisionAnchors.visible('materialCode', 'materialName') && user.canViewField('productItem', 'materials')
        && user.canViewField('supplyBomLine', 'materialId') && user.canViewField('supplyBomLine', 'accessoryFlag'),
      id: row => row.accessoryFlag === String(!!index) ? row.materialId : undefined,
    }))
  );
  type Option = SupplyOption & SupplyReferenceOwner & { disabled?: boolean };
  const options = reactive<Record<string, Option[]>>({}),
    pending = reactive<Record<string, boolean>>({}),
    ticket: Record<string, number> = {};
  const activeOption = ref('');
  function toggleOptions(key: string, visible: boolean) {
    if (visible) {
      activeOption.value = key;
      void lookup(key);
    } else if (key === activeOption.value) activeOption.value = '';
  }
  const optionColumns = useSupplyColumns<Option>(() => options[activeOption.value] ?? [],
    supplyBindings(kind, meta.write, key => activeOption.value === key && open.value && write(key) && shown(key),
      (row: Option, key) => supplyReference(kind, key, row.value, row)), 'list');
  const optionText = (key: string, value: string) =>
    referenceText(optionColumns.value, options[key]?.find(row => row.value === value));
  const formReferences = computed(() => {
    const links: Record<string, SupplyReference> = {};
    if (!open.value || outcome.value || !canQuery.value) return links;
    for (const key of stock.value ? keys.value : meta.read) {
      if (!shown(key)) continue;
      const value = write(key) && meta.write.includes(key) ? draft.value[key] : current.value?.[key];
      const owner = value === current.value?.[key] ? current.value : options[key]?.find(row => row.value === value);
      const link = supplyReference(kind, key, value, owner);
      if (link) links[key] = link;
    }
    return links;
  });
  const autoWarehouse = ref<string>();
  let warehouseRequest = 0;
  const byPurchase = (k: string) => (kind === 'Receipt' && ['warehouseId', 'sourceId', 'demand'].includes(k)) || (!!delivery && k === 'demand');
  const pickedDelivery = computed(() => kind === 'Receipt' && draft.value.sourceId
    ? options.sourceId?.find((item) => item.value === draft.value.sourceId) : undefined);
  let suggestedDelivery: SupplyOption | undefined;
  function applyDelivery(match?: SupplyOption) {
    for (const key of ['batch', 'quantity']) {
      if (!write(key)) continue;
      const field = key === 'batch' ? 'batch' : 'remaining';
      if (draft.value[key] && draft.value[key] !== suggestedDelivery?.[field]) continue;
      if (match?.[field]) draft.value[key] = match[field];
      else delete draft.value[key];
    }
    suggestedDelivery = match;
    if (match?.batch && draft.value.batch !== match.batch) message.info('已保留手填批次，请核对送货单批次');
  }
  const dependent = (k: string) => ['binId', 'lineId', 'mpsId'].includes(k) || (kind === 'Hold' && k === 'reservationId') || byPurchase(k);
  const parent = (k: string) => {
    if (kind === 'Hold' && k === 'reservationId') return draft.value.sourceId;
    if (k === 'mpsId') return materialOrderParams(kind, draft.value).parent;
    return byPurchase(k) ? draft.value.purchaseId : k === 'binId' ? draft.value.sourceId : k === 'lineId' ? draft.value.factoryId : undefined;
  };

  async function suggestWarehouse() {
    const purchaseId = draft.value.purchaseId;
    const request = ++warehouseRequest;
    if (!write('warehouseId')) return;
    // 更换采购明细时仅撤回此前带入的推荐仓，手选仓或已保存仓交由用户复核。
    if (autoWarehouse.value && draft.value.warehouseId === autoWarehouse.value) delete draft.value.warehouseId;
    autoWarehouse.value = undefined;
    ticket.warehouseId = (ticket.warehouseId || 0) + 1;
    pending.warehouseId = false;
    // 采购来源改变时只保留手选仓的回显，收到新候选前不能再次选择旧仓。
    const previous = options.warehouseId?.find((row) => row.value === draft.value.warehouseId);
    options.warehouseId = previous ? [{ ...previous, disabled: true }] : [];
    if (draft.value.warehouseId) {
      message.info('采购明细已变更，请核对原收货仓库是否适用');
      return;
    }
    if (current.value || !purchaseId) return;
    try {
      const match = await recommendWarehouse('supply', kind, { field: 'warehouseId', purchaseId });
      if (!match || request !== warehouseRequest || !isCurrentSession(openingSession) || !open.value || busy.value || !write('warehouseId')) return;
      if (draft.value.purchaseId !== purchaseId || draft.value.warehouseId) return;
      options.warehouseId = [{ value: match.id, label: match.label }, ...options.warehouseId.filter((o) => o.value !== match.id)];
      autoWarehouse.value = draft.value.warehouseId = match.id;
    } catch {
      if (request === warehouseRequest && isCurrentSession(openingSession)) message.warning('推荐仓库加载失败，请手动选择');
    }
  }
  function clearExecution() {
    if (busy.value || !write('mpsLineId')) return;
    delete draft.value.mpsLineId;
    options.mpsLineId = [];
  }
  function assignExecution(order: Execution, lines: Line[]) {
    choosingExecution.value = false;
    const line = lines[0];
    if (!open.value || busy.value || !isCurrentSession(openingSession) || !write('mpsLineId')) return;
    if (!line?.id || line.productionLineId !== draft.value.productionId) {
      message.warning('制单配码与生产明细不一致，请重新选择');
      return;
    }
    draft.value.mpsLineId = line.id;
    options.mpsLineId = [{ value: line.id, label: order.number, referenceKeys: { mpsLineId: { source: 'mpsOrder', id: order.id } } }];
  }
  function changeInboundMode(mode?: string) {
    if (kind !== 'Inbound' || busy.value || !open.value || !isCurrentSession(openingSession) || !write('inboundMode') || !write('sourceId')) return;
    if (draft.value.inboundMode === mode) return;
    // 单框必须按新来源的整框数量入库，进出该模式都不能沿用上个来源的数量。
    if (mode === 'FRAME' || draft.value.inboundMode === 'FRAME') {
      if (!write('quantity')) return;
      delete draft.value.quantity;
    }
    if (mode) draft.value.inboundMode = mode;
    else delete draft.value.inboundMode;
    changed('inboundMode');
  }
  function changed(k: string, fromOrigin = false) {
    // 换批次后不能直接沿用旧单数量。转入新单时保留上游已核对的预填值。
    if (!fromOrigin && ['Return', 'Reject'].includes(kind) && k === 'sourceId' && write('quantity')) delete draft.value.quantity;
    if (kind === 'Inbound' && k === 'sourceId' && draft.value.inboundMode === 'FRAME' && write('quantity')) {
      const frame = options.sourceId?.find(option => option.value === draft.value.sourceId);
      if (frame?.remaining) draft.value.quantity = frame.remaining;
      else delete draft.value.quantity;
    }
    // 先废弃旧候选请求，防止换源后原卷、库位或订单用料重新带回草稿。
    const clear = kind === 'Inbound' && k === 'inboundMode' ? ['sourceId', 'binId', 'materialBarcode']
      : delivery && k === 'purchaseId' ? ['demand']
      : kind === 'Receipt' && k === 'purchaseId' ? ['demand', 'materialBarcode']
      : ['Receipt', 'Inbound'].includes(kind) && k === 'sourceId' ? ['materialBarcode'] : [];
    for (const field of clear.filter(write)) {
      delete draft.value[field];
      options[field] = [];
      ticket[field] = (ticket[field] || 0) + 1;
      pending[field] = false;
    }
    if (k === 'productionId' && draft.value.mpsLineId) clearExecution();
    if (kind === 'Receipt' && k === 'warehouseId') {
      warehouseRequest++;
      autoWarehouse.value = undefined;
    }
    if (kind === 'Receipt' && k === 'sourceId') {
      applyDelivery(pickedDelivery.value);
      return;
    }
    if (kind === 'Receipt' && k === 'purchaseId') {
      if (write('sourceId')) {
        applyDelivery();
        delete draft.value.sourceId;
        options.sourceId = [];
        ticket.sourceId = (ticket.sourceId || 0) + 1;
        pending.sourceId = false;
      }
      void suggestWarehouse();
    }
    const resetMaterial = (kind === 'Issue' && k === 'demand') || (kind === 'Extra' && k === 'productionId');
    for (const child of resetMaterial ? ['mpsId'] : k === 'factoryId' ? ['lineId'] : k === 'sourceId' ? ['binId', 'reservationId'] : []) {
      if (write(child)) {
        delete draft.value[child];
        options[child] = [];
        ticket[child] = (ticket[child] || 0) + 1;
        pending[child] = false;
      }
    }
  }
  async function lookup(k: string, q = '') {
    if (!write(k) || (dependent(k) && !parent(k))) return;
    const session = captureSession(),
      token = generation,
      t = (ticket[k] = (ticket[k] || 0) + 1);
    pending[k] = true;
    try {
      const source = k === 'mpsId' ? materialOrderParams(kind, draft.value) : { parent: parent(k) };
      const mode = kind === 'Inbound' && k === 'sourceId' && view('inboundMode') ? draft.value.inboundMode : undefined;
      const { data } = await api.options(k, { keyword: q || undefined, ...source, ...(mode ? { inboundMode: mode } : {}) });
      if (t === ticket[k] && token === generation && isCurrentSession(session)) {
        const value = draft.value[k];
        const prev = options[k]?.find((x) => x.value === value);
        const display = prev && byPurchase(k) ? { ...prev, disabled: true } : prev;
        options[k] = display && !data.some((x) => x.value === value) ? [display, ...data] : data;
      }
    } finally {
      if (t === ticket[k]) pending[k] = false;
    }
  }
  let cancelOpening: (() => void) | undefined;
  const detailError = ref<{ row: SupplyRow; reason: string; retry: boolean }>();
  const list = useRecordList<SupplyRow>(() => rows.value, {
    disabled: () => loading.value || busy.value || frameOpen.value,
    isOpen: () => panelOpen.value,
    beforeLeave: () => panel.value?.requestClose() ?? !open.value,
    open: async (row) => {
      const session = captureSession();
      const show = () => start(row);
      try {
        await (companyTools.value ? companyTools.value.detail(row.id, show) : show());
      } catch (error) {
        // 原动作已失败，不发送详情通知。请求提示消失后仍允许从同一行重新读取。
        if (!isCurrentSession(session) || !canQuery.value || list.current !== row) return;
        const { code, msg } = readSaveFailure(error);
        const status = (error as { response?: { status?: number } })?.response?.status;
        if (status === 401 || [401, 30007, 30008, 30012].includes(code ?? 0)) return;
        const denied = status === 403 || code === 403 || code === 30005;
        const missing = status === 404 || code === 404 || code === 30002;
        const reason = denied ? '无权查看当前记录，请核对权限' : missing ? '未找到当前记录，请刷新列表' : '详情加载失败，请重试';
        detailError.value = { row, reason: msg?.trim() || reason, retry: !denied && !missing };
        errorReporter.captureError(error);
      }
    },
  });
  watch(() => list.current, () => { detailError.value = undefined; }, { flush: 'sync' });
  function retryDetail() {
    const row = detailError.value?.row;
    if (!row || !detailError.value?.retry || list.current !== row || blocked.value || !canQuery.value || !isCurrentSession(openingSession)) return;
    return list.open(row);
  }
  const batchSelected = (op: string) => list.selected.length > 1 && (reservation || (kind === 'Rate' && op === 'approve'));
  function canBatch(op: string) {
    if (!batchSelected(op)) return false;
    if (reservation && (list.selected.length > 50 || !['approve', 'void', 'reverse'].includes(op))) return false;
    return list.selected.every((row) => operations(row).includes(op));
  }
  function approveRates() {
    const token = generation;
    const batch = list.selected.map(({ id, version, number }, index) => ({ id, version, number, index }));
    const label = (row: typeof batch[number]) => view('number') && row.number ? row.number : `第 ${row.index + 1} 张`;
    const changed = new Error('选择、版本或审核权限已变化，请重新核对。');
    return runRecordBatch({
      action: '审核工价',
      notice: '按列表顺序逐张审核。遇到失败或结果未知立即停止，已成功的审核保留。',
      okType: 'primary',
      rows: batch,
      label,
      busy,
      isCurrent: () => token === generation,
      execute: async ({ id, version }) => {
        const selected = list.selected;
        if (!canQuery.value || !canBatch('approve') || batch.length !== selected.length
          || batch.some((row, i) => row.id !== selected[i].id || row.version !== selected[i].version)) throw changed;
        await api.transition('approve', { id, version });
      },
      onStop(error, completed) {
        const { code, msg } = readSaveFailure(error);
        const stopped = label(batch[completed]);
        const remaining = batch.slice(error === changed ? completed : completed + 1);
        const reason = error === changed ? changed.message
          : !code || code === 30004 ? `「${stopped}」结果未知，请核对该单状态，勿重复提交。`
          : `「${stopped}」审核失败。${msg || ''}`;
        const summary = [
          reason,
          `已成功 ${completed} 张 ${batch.slice(0, completed).map(label).join('、')}`,
          `未处理 ${remaining.length} 张 ${remaining.map(label).join('、')}`,
        ];
        Modal.warning({
          title: '工价批量审核已停止',
          content: h('div', { style: { whiteSpace: 'pre-line', overflowWrap: 'anywhere', maxHeight: '50vh', overflowY: 'auto' } }, summary.join('\n')),
        });
      },
      refresh: load,
    });
  }
  function transitionBatch(op: string) {
    if (blocked.value || !canBatch(op)) return;
    if (kind === 'Rate') return approveRates();
    const session = captureSession();
    const token = generation;
    const batch = list.selected.map(({ id, version }) => ({ id, version }));
    Modal.confirm({
      title: `批量${actions[op]} ${batch.length} 张${meta.title}？`,
      content: op === 'approve' ? '全部审核后可凭抵扣单领料。任一单据失败，整批保持原状。'
        : '释放所选单据的占用。若存在有效下游或单据已变化，整批保持原状。',
      okText: '批量' + actions[op],
      okType: danger(op) ? 'danger' : 'primary',
      async onOk() {
        if (blocked.value || token !== generation || !isCurrentSession(session) || !canBatch(op)) return;
        const selected = list.selected;
        if (batch.length !== selected.length || batch.some((row, i) => selected[i].id !== row.id || selected[i].version !== row.version)) {
          message.warning('选择或版本已变化，请重新确认');
          return;
        }
        busy.value = true;
        try {
          await api.transitionReservations(op, batch);
          if (token !== generation || !isCurrentSession(session)) return;
          message.success(`已${actions[op]} ${batch.length} 张${meta.title}`);
          await load();
        } finally {
          if (token === generation) busy.value = false;
        }
      },
    });
  }
  function defaults(values: Record<string, string>, extensionFilter?: string) {
    query.keyword = keywords.value ? values.keyword?.slice(0, 100) || '' : '';
    query.status = !stock.value && view('status') && statuses.value.some((item) => item.value === values.status) ? values.status : undefined;
    Object.assign(query, { headerFilters: undefined, headerSort: undefined });
    filter(extensionFilter);
  }
  function reset() {
    defaults({});
  }
  function filter(value?: string) {
    query.extensionFilter = value;
    search();
  }
  function search() {
    page(1, query.pageSize);
  }
  function page(pageNum: number, pageSize: number) {
    Object.assign(query, { pageNum, pageSize });
    void load();
  }
  const load = () => fetchRows(false);
  async function fetchRows(keep: boolean) {
    if (props.embedded) return;
    const session = captureSession(),
      id = ++reading;
    if (!keep) {
      list.clear();
      list.locate(undefined);
    }
    failed.value = false;
    if (!canQuery.value) {
      rows.value = [];
      total.value = 0;
      loading.value = false;
      return;
    }
    loading.value = true;
    try {
      const { data } = await (stock.value ? api.inventory : api.page)({
        pageNum: query.pageNum,
        pageSize: query.pageSize,
        headerFilters: query.headerFilters,
        headerSort: query.headerSort,
        extensionFilter: query.extensionFilter,
        ...base.value,
      });
      if (id !== reading || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
    } catch (error) {
      if (id !== reading || !isCurrentSession(session)) return;
      rows.value = [];
      total.value = 0;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (id === reading) loading.value = false;
    }
  }
  function close() {
    activeOption.value = '';
    outcome.value = undefined;
    detailError.value = undefined;
    if (panelOpen.value) extra.discardLoad();
    cancelOpening?.();
    cancelOpening = undefined;
    opening.value = false;
    queued.value = [];
    choosingExecution.value = false;
    const notify = props.embedded && (open.value || busy.value);
    warehouseRequest++;
    autoWarehouse.value = undefined;
    suggestedDelivery = undefined;
    generation++;
    open.value = false;
    deliveryFiles.value = [];
    for (const key of Object.keys(options)) delete options[key];
    current.value = undefined;
    draft.value = {};
    initial.value = {};
    busy.value = false;
    if (notify) emit('close');
  }
  function start(row?: Pick<SupplyRow, 'id'>, origin?: SupplyOrigin) {
    if (busy.value || open.value || frameOpen.value) return Promise.resolve();
    if (!row) return loadPanel(undefined, origin);
    // 本页和嵌入调用者均应立即结束等待，允许重新打开同一行。迟到的响应仍须通过 generation 检查。
    const cancelled = new Promise<void>((resolve) => { cancelOpening = resolve; });
    return Promise.race([loadPanel(row), cancelled]);
  }
  async function loadPanel(row?: Pick<SupplyRow, 'id'>, origin?: SupplyOrigin) {
    const session = (openingSession = captureSession()),
      id = ++generation;
    busy.value = true;
    try {
      if (!isCurrentSession(session)) return;
      if (!user.permissionsReady || !can(stock.value ? 'inventory' : 'query') || (!row && !editable.value)) {
        message.warning('缺少查询、新增或转单权限');
        return;
      }
      opening.value = !!row;
      detailError.value = undefined;
      // 仅当前授权列表中的对象可并行预读。跨单跳转、库存来源和新建均沿用原读取顺序。
      const listed = row && !stock.value && !props.embedded ? rows.value.find((item) => item === row) : undefined;
      const prepared = listed && extra.prepareDetail(listed.id, listed.version);
      const r = row
        ? stock.value
          ? (await api.inventory({ id: row.id, pageNum: 1, pageSize: query.pageSize })).data.list[0]
          : (await api.detail(row.id)).data
        : undefined;
      if (id !== generation || !isCurrentSession(session)) return;
      if (row && (!r || r.id !== row.id || (!stock.value && (!Number.isSafeInteger(r.version) || r.version < 0)))) {
        message.warning(stock.value ? '该批次已不可见，请刷新' : '未取得当前单据，请刷新列表并核对查看权限');
        return;
      }
      if (prepared && r) {
        if (!(await prepared(r))) return;
      } else if (!stock.value) await extra.load(r?.id, r?.version);
      if (id !== generation || !isCurrentSession(session)) return;
      const form = recordValues(r);
      if (!r) {
        const missing = meta.required.filter((k) => !write(k));
        if (missing.length) {
          message.warning('缺少必填项权限，请联系管理员');
          return;
        }
        form.bizDate = dayjs().format('YYYY-MM-DD');
        if (write('rejected') && meta.write.includes('rejected')) form.rejected = '0';
        if (origin) {
          const { field, keyword: searchText, value, quantity } = origin;
          if (!meta.write.includes(field) || !write(field) || !value) {
            message.warning('当前单据不支持此来源或缺少来源字段权限');
            return;
          }
          // 复用目标单据的候选校验，不接受外部传入的展示名或整份快照。
          const result = await api.options(field, field === 'sourceId' ? { keyword: searchText.trim().slice(0, 100) || undefined }
            : { parent: field === 'demand' ? value.split('/')[0] : value });
          if (id !== generation || !isCurrentSession(session) || !write(field)) return;
          const match = result.data.find((item) => item.value === value);
          if (!match) {
            message.warning('来源已不可选，请核对状态、剩余额度和数据范围后重试');
            return;
          }
          form[field] = value;
          options[field] = [match];
          if (kind === 'Receipt' && origin.deliveryId) {
            if (field !== 'purchaseId' || !write('sourceId')) {
              message.warning('缺少送货来源权限');
              return;
            }
            const linked = await api.options('sourceId', { parent: value, keyword: searchText.trim().slice(0, 100) });
            if (id !== generation || !isCurrentSession(session) || !write('sourceId')) return;
            const deliveryRow = linked.data.find((item) => item.value === origin.deliveryId);
            if (!deliveryRow?.batch || !deliveryRow.remaining || !new Decimal(deliveryRow.remaining).gt(0)) {
              message.warning('送货单已不可选，请核对状态、剩余可收数量和权限');
              return;
            }
            form.sourceId = deliveryRow.value;
            form.batch = deliveryRow.batch;
            form.quantity = deliveryRow.remaining;
            options.sourceId = [deliveryRow];
            suggestedDelivery = deliveryRow;
          }
          if (!origin.deliveryId && quantity && meta.write.includes('quantity') && write('quantity')) form.quantity = quantity;
        }
      }
      draft.value = form;
      initial.value = { ...form };
      tab.value = tabs.value.find((item) => item.rows?.length)?.key ?? tabs.value[0]?.key ?? (traceable.value ? 'inspection' : '');
      open.value = true;
      if (origin?.deliveryId && kind === 'Receipt') void suggestWarehouse();
      else if (origin) changed(origin.field, true);
    } finally {
      if (id === generation) {
        cancelOpening = undefined;
        opening.value = false;
        busy.value = false;
        if (props.embedded && !open.value) emit('close');
      }
    }
  }
  function recordValues(r?: SupplyRow) {
    warehouseRequest++;
    autoWarehouse.value = undefined;
    suggestedDelivery = undefined;
    current.value = r;
    deliveryFiles.value = delivery && view('deliveryImages') && Array.isArray(r?.deliveryFiles) ? r.deliveryFiles : [];
    const form: Record<string, string> = {};
    for (const key of meta.write) {
      ticket[key] = (ticket[key] || 0) + 1;
      pending[key] = false;
      if (!view(key)) continue;
      if (r?.[key] != null) form[key] = (delivery || schedule) && numeric(key) ? displayDecimal(r[key]) : String(r[key]);
      options[key] = form[key] && refKey(key) ? [{ value: form[key], label: String(r?.[key + 'Label'] || '') }] : [];
    }
    return form;
  }
  function reloadAfterSave(id?: string) {
    if (props.embedded) emit('saved', id);
    else void list.refreshAfterSave(() => fetchRows(true), id);
  }
  async function finishSave(restore?: () => Promise<void>, id?: string) {
    const token = generation;
    await nextTick();
    if (token !== generation || !isCurrentSession(openingSession)) return false;
    panel.value?.resetChanges?.();
    await restore?.();
    if (token !== generation || !isCurrentSession(openingSession)) return false;
    busy.value = false;
    reloadAfterSave(id);
    return !outcome.value?.issue;
  }
  defineExpose({
    open: (origin?: SupplyOrigin) => start(undefined, origin), detail: (id: string) => start({ id }),
    refreshLinks: () => ++linkRevision.value,
    isOpen: panelOpen, busy, dirty, transition, requestClose: () => (opening.value || !busy.value) && (panel.value?.requestClose() ?? !panelOpen.value),
  });
  async function save(append = false) {
    if (deliveryUploading.value) return void message.warning('请等待送货图片上传完成');
    if (!open.value || outcome.value || !editable.value || busy.value || !isCurrentSession(openingSession) || (current.value && !dirty.value)) return false;
    if (append && (!reservation || props.embedded || current.value)) return;
    if (!append && queued.value.length && !businessDirty.value && !extra.dirty.value) {
      return submitReservations();
    }
    if(!extra.validate()) return;
    const onlyExtra = current.value && !businessDirty.value && extra.dirty.value;
    const values: Record<string, string | null> = {};
    for (const key of meta.write) {
      if (onlyExtra || !write(key)) continue;
      const value = draft.value[key]?.trim() || null;
      if (required(key) && !value && (meta.required.includes(key) || !current.value || initial.value[key])) {
        message.warning('请填写' + names[key]);
        return;
      }
      if (numeric(key) && value && !/^\d{1,14}(\.\d{1,10})?$/.test(value)) {
        message.warning(names[key] + '最多支持14位整数、10位小数');
        return;
      }
      if (key === 'quantity' && !canAssignDemand.value && value && new Decimal(value).gt(initial.value.quantity || '0')) {
        message.warning('增加占用数量需要订单物料计划转单权限');
        return;
      }
      if ((kind === 'Receipt' || reservation) && key === 'quantity' && value && !new Decimal(value).gt(0)) {
        message.warning((reservation ? '抵扣' : '收货') + '数量必须大于零');
        return;
      }
      if (value !== (initial.value[key] || null) || (!current.value && value)) values[key] = value;
    }
    if (!onlyExtra && hasFormRules) {
      const violation = mainViolation(extra.design.schema.value?.appearance, draft.value, current.value ? initial.value : undefined, write);
      if (violation) return void message.warning(names[violation.key] + '，' + violation.message);
    }
    if (!onlyExtra && delivery) {
      const problem = deliveryIssue(draft.value);
      if (problem) return void message.warning(problem);
    }
    if (!onlyExtra && pickedDelivery.value?.batch) {
      if (draft.value.batch?.trim() !== pickedDelivery.value.batch) return void message.warning('收货批次必须与送货单一致');
      if (pickedDelivery.value.remaining && (!current.value || draft.value.sourceId !== initial.value.sourceId) && draft.value.quantity?.trim() &&
        new Decimal(draft.value.quantity.trim()).gt(pickedDelivery.value.remaining)) return void message.warning('本次收货数量超过送货单剩余可收数量');
    }
    if (append || queued.value.length) {
      if (queued.value.length >= 50) return void message.warning('每批最多 50 张抵扣单，请先移除一张或清空本行改动');
      if (!append) return submitReservations(extra.attach({ values }));
      const source = kind === 'Hold' ? 'sourceId' : 'purchaseId';
      const label = (key: string) => options[key]?.find((option) => option.value === values[key])?.label || names[key];
      const extensions = extra.dirty.value
        ? Object.fromEntries(Object.entries(extra.patch.value).map(([key, items]) => [key, [...items]])) : undefined;
      queued.value.push({
        label: `${label(source)} → ${label('demand')} × ${values.quantity}`,
        command: { values, extensions },
      });
      draft.value = { bizDate: draft.value.bizDate, demand: draft.value.demand };
      initial.value = { ...draft.value };
      extra.reset();
      return;
    }
    const token = generation;
    const before = current.value;
    const restore = panel.value?.captureScroll?.();
    const active = () => token === generation && open.value && current.value === before && isCurrentSession(openingSession);
    const command = !onlyExtra ? extra.attach({ id: before?.id, version: before?.version, values }) : undefined;
    let confirmed = false;
    busy.value = true;
    try {
      let id = before?.id;
      if (command) id = (await api.save(command, delivery || schedule ? extra.design.actionConfig() : undefined))?.data;
      else await extra.saveOnly();
      if (!active()) return false;
      confirmed = true;
      const row = await readSaved(id, before, api.detail, extra, () => active() && user.permissionsReady && can('query'));
      if (!active()) return false;
      if (!row) outcome.value = { ids: [], issue: readBackIssue };
      else {
        draft.value = recordValues(row);
        initial.value = { ...draft.value };
        if (!(tab.value === 'inspection' && traceable.value) && !tabs.value.some(item => item.key === tab.value)) {
          tab.value = tabs.value.find(item => item.rows?.length)?.key ?? tabs.value[0]?.key ?? (traceable.value ? 'inspection' : '');
        }
        ++linkRevision.value;
        message.success('已保存草稿');
      }
      return await finishSave(restore, row?.id);
    } catch (error) {
      if (!active()) return false;
      errorReporter.captureError(error);
      if (!confirmed && !uncertain(error)) return false;
      outcome.value = { ids: [], issue: confirmed ? readBackIssue : unknownIssue };
      return await finishSave(restore);
    } finally {
      if (token === generation) busy.value = false;
    }
  }
  async function submitReservations(last?: { values: Record<string, string | null>; extensions?: Record<string, string[]> }) {
    if (!reservation || props.embedded || current.value || outcome.value || !editable.value || !queued.value.length) return;
    const batch = queued.value.map((row) => row.command);
    if (last) batch.push(last);
    const token = generation;
    const restore = panel.value?.captureScroll?.();
    busy.value = true;
    try {
      const result = await api.batches(batch);
      if (token !== generation || !isCurrentSession(openingSession)) return false;
      outcome.value = savedBatch(result?.data, batch.length);
      if (!outcome.value.issue) message.success(`已保存 ${batch.length} 张${meta.title}草稿`);
      return await finishSave(restore);
    } catch (error) {
      if (token !== generation || !isCurrentSession(openingSession)) return false;
      errorReporter.captureError(error);
      if (!uncertain(error)) return false;
      outcome.value = { ids: [], issue: unknownIssue };
      return await finishSave(restore);
    } finally {
      if (token === generation) busy.value = false;
    }
  }
  function transition(row: SupplyRow, op: string) {
    if (busy.value || outcome.value || (open.value && dirty.value) || !operations(row).includes(op)) return;
    const session = captureSession(),
      id = generation;
    Modal.confirm({
      title: actionNames[op] + ' ' + (row.number || meta.title) + '？',
      content: kind === 'Rate' ? rateActionHint(op) : op === 'reverse' && delivery ? '冲销将释放送货占用。有收货或检验记录时须先撤销下游。' : op === 'reverse' ? '冲销将反向登记已过账变动，有下游引用时须先撤销下游。' : hint,
      okText: actionNames[op],
      cancelText: '取消',
      okType: danger(op) ? 'danger' : 'primary',
      async onOk() {
        if (id !== generation || busy.value || (open.value && dirty.value) || !isCurrentSession(session) || !operations(row).includes(op)) return;
        busy.value = true;
        try {
          await api.transition(op, { id: row.id, version: row.version });
          if (id !== generation || !isCurrentSession(session)) return;
          message.success(actionNames[op] + '成功');
          if (props.embedded) emit('saved');
          close();
          await load();
        } finally {
          if (id === generation) busy.value = false;
        }
      },
    });
  }
  function rateActionHint(op: string) {
    if (op === 'financeApprove') return '记录财务对工序单价的复核结果，不发起付款，不修改已生成的外发单。';
    if (op === 'financeReverse') return '已有外发记录时须先撤销关联单据。撤销财审后，原工价仍为已审核。';
    if (op === 'submit') return '提交后将锁定工价和扩展字段，请由其他有权人员审核。';
    if (op === 'reject' || op === 'unsubmit') return '工价将退回可编辑草稿，保留本次操作记录。';
    if (op === 'reverse') return '冲销后不能用于新外发加工。已有外发记录时须先撤销关联单据。';
    if (op === 'void') return '作废后本单工价不可再使用。';
    return hint;
  }
  watch(
    () => PAGE_SIZE_OPTIONS.join(','),
    () => {
      if (!PAGE_SIZE_OPTIONS.includes(String(query.pageSize))) page(1, PAGE_SIZE);
    }
  );
  watch(
    () => [user.permissionsReady, user.loginStamp, user.permissionVersion, user.fieldPermissionMap, can('inventory'), can('query'), signature.value],
    () => {
      frameOpen.value = false;
      close();
      if (props.embedded) return;
      if (stock.value && !props.inventory && !can('inventory')) {
        stock.value = false;
        return;
      }
      rows.value = [];
      total.value = 0;
      columns.value = keys.value.map((dataIndex) => ({
        title: names[dataIndex],
        key: dataIndex,
        dataIndex,
        width: refKey(dataIndex) || dataIndex === 'number' ? 218 : dataIndex.endsWith('Time') ? 187 : numeric(dataIndex) ? 124 : 135,
        ellipsis: true,
        headerQuery: true,
      }));
      reset();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    cancelOpening?.();
    warehouseRequest++;
    generation++;
    reading++;
  });
</script>
<style scoped lang="less">
  .supply-page {
    min-width: 0;
    container-type: inline-size;
  }
  .tools,
  .heading {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .stock-caption {
    color: var(--di-secondary);
    font-size: 13px;
  }
  .sheet {
    container-type: inline-size;
  }
  .delivery {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap);
  }
  .delivery .heading {
    margin-bottom: 0;
  }
  .heading {
    padding: 10px 12px;
    background: var(--di-canvas);
    border-radius: 6px;
    color: var(--di-secondary);
    margin-bottom: 16px;
  }
  .fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  .fields .ant-form-item {
    min-width: 0;
    margin-bottom: 0;
  }
  .execution-choice {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .execution-choice .ant-input {
    flex: 1 1 180px;
    min-width: 0;
  }
  .fields :deep(.ant-input-number),
  .fields .ant-picker {
    width: 100%;
  }
  .wide {
    grid-column: 1/-1;
  }
  .value {
    overflow-wrap: anywhere;
    line-height: 24px;
  }
  .ant-descriptions,
  .ant-tabs {
    margin-top: 20px;
  }
  @container (max-width:540px) {
    .fields {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
