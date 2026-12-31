<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    :title="title"
    :navigation="original && !saveNotice && navigation?.recordKey === original.id ? navigation : undefined"
    :busy="busy"
    :draft="tracked"
    :dirty="dirty"
    :change-labels="titles"
    :tracking-ready="extra.ready.value && !saveNotice"
    :save-changes="editable ? save : undefined"
    save-label="保存草稿"
    @close="reset"
  >
    <a-alert v-if="saveNotice" type="warning" show-icon :message="saveNotice" />
    <RecordSection v-else title="单据信息">
      <template #meta>
        <a-tag v-if="draft.status">{{ states[draft.status] }}</a-tag>
        <a-button type="link" @click="collapsed = !collapsed">{{ collapsed ? '展开单头' : '收起单头' }}</a-button>
      </template>
      <div v-show="!collapsed">
        <a-form :model="draft" layout="vertical" class="head">
          <a-form-item v-if="notice && view('salesId')" label="销售订单" required>
            <a-space wrap>
              <span>{{ draft.salesNumber || '尚未引入' }}</span>
              <a-button v-if="mayImport" :disabled="busy" @click="openSales">引入销售明细</a-button>
            </a-space>
          </a-form-item>
          <a-form-item v-if="view('customerId')" label="客户" data-design-field="customerId" required>
            <CommonSelect
              v-if="!notice && write('customerId')"
              v-model:value="draft.customerId"
              type="salesOrder"
              :params="customerParams"
              remote-search
              :historical-labels="labels(original?.customerId, original?.customerName)"
              aria-label="客户"
              :disabled="busy"
            />
            <template v-else>
              <span>{{ draft.customerName || '—' }}</span>
              <ReferenceValues v-if="draft.customerId" source="customer" label="客户" :id="draft.customerId" inline
                :enabled="visible && !collapsed && !saveNotice && view('customerId') && extra.design.shown('customerId')" />
            </template>
          </a-form-item>
          <a-form-item v-if="view('dueDate')" label="交货日期" data-design-field="dueDate" required>
            <a-date-picker v-if="!notice && write('dueDate')" v-model:value="draft.dueDate" value-format="YYYY-MM-DD" :disabled="busy" />
            <span v-else>{{ draft.dueDate || '—' }}</span>
          </a-form-item>
          <a-form-item v-if="view('remark') && extra.design.shown('remark')" label="定制要求" data-design-field="remark">
            <a-textarea v-model:value="draft.remark" :disabled="busy || !write('remark')" :maxlength="500" :auto-size="{ minRows: 1, maxRows: 4 }" />
          </a-form-item>
        </a-form>
        <InlineFields :disabled="!editable || busy" :unsaved="dirty || busy" />
      </div>
    </RecordSection>
    <RecordSection v-if="!saveNotice && view('lines')" title="单据明细">
      <a-tabs v-if="showTechnical" v-model:active-key="section" size="small">
        <a-tab-pane key="lines" tab="款色码与件数" />
        <a-tab-pane key="technical" tab="款号技术资料" />
      </a-tabs>
      <div v-if="section === 'technical' && showTechnical" class="technical">
        <a-empty v-if="!overview.length" description="暂无可见资料。保存草稿后可按明细款号带入。" />
        <template v-else>
          <RecordTable
            ref="styleTable"
            :table-id="TABLE_ID_CONST.BUSINESS.ORDER_CUSTOM_TECHNICAL"
            :columns="styleColumns"
            :data-source="overview"
            :custom-row="styles.customRow"
            :record-view="styles.table.recordView"
            :row-selection="styleSelection"
            row-key="id"
            size="small"
            bordered
            :pagination="false"
            :scroll="{ x: 'max-content', y: 'clamp(132px, 24dvh, 288px)' }"
            @local-rows="syncStyles"
          >
            <template #action>
              <strong>共 {{ overview.length }} 款</strong>
              <span v-if="styleCount !== overview.length" role="status">当前显示 {{ styleCount }} 款</span>
              <span class="transfer-hint">点选款号，在下方核对带入时的资料</span>
              <a-button v-if="styleTable?.hasQuery" @click="styleTable.reset()">清除筛选与排序</a-button>
            </template>
            <template #bodyCell="{ column, text }">
              <strong v-if="column.dataIndex === 'itemCode'" class="technical-value">{{ text }}</strong>
              <template v-else-if="column.dataIndex === 'version' || text == null">{{ displayDecimal(text) }}</template>
              <template v-else>{{ displayDecimal(text) }} {{ column.dataIndex === 'attachmentFiles' ? '份' : '行' }}</template>
            </template>
          </RecordTable>
          <template v-if="style">
            <strong class="current-style" aria-live="polite">{{ style.itemCode }} · 带入版本 {{ style.version }}</strong>
            <a-empty v-if="!activeGroup" description="此款暂无可见的技术明细" />
            <template v-else>
              <a-tabs v-model:active-key="groupKey" size="small">
                <a-tab-pane v-for="group in styleGroups" :key="group.key" :tab="group.title" />
              </a-tabs>
              <template v-if="activeGroup.key === 'attachmentFiles'">
                <a-empty v-if="!canPreviewFiles" description="预览技术附件需要文件查询权限" />
                <FileUpload
                  v-else-if="style.attachmentFiles?.length"
                  :key="styles.current?.id"
                  :default-file-list="style.attachmentFiles"
                  disabled
                  :show-upload-btn="false"
                  list-type="text"
                />
                <a-empty v-else description="此款没有可预览的附件" />
              </template>
              <RecordTable
                v-else
                :key="styles.current?.id + '-' + activeGroup.key"
                ref="groupTable"
                :table-id="activeGroup.tableId"
                :columns="activeGroup.columns"
                :data-source="style[activeGroup.key]"
                :row-key="snapshotKey"
                :empty-hint="'此款未填写' + activeGroup.title"
                size="small"
                bordered
                :pagination="false"
                :scroll="{ x: 'max-content', y: 'clamp(184px, 34dvh, 420px)' }"
              >
                <template #action>
                  <a-button v-if="groupTable?.hasQuery" @click="groupTable.reset()">清除明细筛选与排序</a-button>
                </template>
                <template #bodyCell="{ column, text }">
                  <span class="technical-value">{{ column.numeric ? displayDecimal(text) : text || '—' }}</span>
                </template>
              </RecordTable>
            </template>
          </template>
        </template>
      </div>
      <div v-else ref="lineArea" class="line-area">
        <div v-if="factoryOptions.length" class="notice-group">
          <a-select v-model:value="allocationFactory" :options="factoryOptions" aria-label="选择分单加工厂"
            placeholder="选择分单加工厂" :disabled="busy || dirty" show-search option-filter-prop="label" allow-clear />
          <a-select v-model:value="allocationKeys" mode="multiple" :options="allocationOrders" aria-label="选择同厂生产单"
            placeholder="选择同厂生产单" :disabled="busy || dirty || !allocationFactory" :max-tag-count="2" allow-clear
            show-search option-filter-prop="label" />
          <a-button :disabled="busy || dirty || !factoryPlan" @click="openFactoryBatch">同厂分单（{{ allocationKeys.length }} 张）</a-button>
          <span class="group-help">选择该厂 2 至 30 张已审生产单，逐单填写工序、数量和交期，最后统一保存外协草稿。</span>
        </div>
        <div v-if="groupProduce" class="notice-group">
          <a-select
            :value="styleGroup" :options="styleOptions" aria-label="按款选待转明细" placeholder="按款选待转明细"
            :disabled="busy || dirty" allow-clear show-search option-filter-prop="label" @change="selectStyleGroup"
          />
          <ArchiveBrowseField
            v-if="factoryEnabled" v-slot="{ browsing }" :context="draft" :value="factory?.id"
            :request="{ kind: 'partner', field: 'factory' }" label="加工厂" :disabled="busy || dirty" @choose="chooseFactory"
          >
            <PartnerSelect kind="factory" :value="factory?.id" :label="factory?.name" :disabled="busy || dirty || browsing"
              placeholder="指定加工厂（可选）" @pick="pickFactory" />
          </ArchiveBrowseField>
          <CommonSelect v-if="periodEnabled" type="apsPeriod" :value="period" :params="periodParams" :disabled="busy || dirty"
            placeholder="指定生产周期（可选）" aria-label="指定生产周期" @update:value="pickPeriod" />
          <a-button :disabled="busy || dirty || !groupRequest('produce')" type="primary" @click="confirmAction('produce', true)">
            选中 {{ pendingKeys.length }} 行按款转生产
          </a-button>
          <a-button v-if="pendingKeys.length || factory || period" :disabled="busy || dirty" @click="resetGroup">清除本组</a-button>
          <span class="group-help">勾选待转行，每款生成一张草稿。不同工厂或周期请分组办理。</span>
        </div>
        <div v-if="groupReverse && reverseOptions.length" class="notice-group">
          <a-select v-model:value="reverseId" :options="reverseOptions" :disabled="busy || dirty" allow-clear show-search
            option-filter-prop="label" placeholder="选择要撤销的生产单" aria-label="选择要撤销的生产单" />
          <a-button :disabled="busy || dirty || !groupRequest('reverse')" danger @click="confirmAction('reverse', true)">撤销该组转产</a-button>
          <span class="group-help">仅处理该生产单的全部通知行。请先撤销后续业务及生产审核。</span>
        </div>
        <RecordTable
          @column-visibility="lineAnchors.changed"
          ref="lineTable"
          :table-id="TABLE_ID_CONST.BUSINESS.ORDER_CUSTOM_LINE"
          :columns="[...columns, ...skuFields]"
          :loading="busy"
          :row-key="rowKey"
          :row-selection="pendingSelection"
          :data-source="draft.lines || []"
          size="small"
          bordered
          :pagination="false"
          :scroll="{ x: 'max-content', y: 360 }"
          @local-rows="syncLines"
        >
          <template #action>
            <a-button v-if="!notice && mayAppend" :disabled="busy" @click="append">添加明细</a-button>
            <RowSettings group="lines" :disabled="busy || dirty" />
            <template v-if="canCooperate && productionOptions.length">
              <span v-if="productionOptions.length === 1">{{ productionOptions[0].label }}</span>
              <a-select
                v-else
                v-model:value="selectedProduction"
                aria-label="选择转外协的生产单"
                placeholder="选择转外协的生产单"
                class="style-select"
                :options="productionOptions"
                :disabled="busy || dirty"
                option-filter-prop="label"
                show-search
              />
              <a-button :disabled="busy || dirty || !productionTarget" @click="openCooperation">整单转外协</a-button>
              <span v-if="hiddenProduction" class="transfer-hint">部分行已被筛除，请清除筛选后整单办理</span>
            </template>
            <a-button v-if="lineTable?.hasQuery" :disabled="busy" @click="lineTable.reset()">清除筛选与排序</a-button>
          </template>
          <template #bodyCell="{ column, record, text }">
            <RowCell v-if="column.dynamic" :item="column.dynamic" :rows="[record]" group="lines" :editable="write('lines') && !busy" />
            <template v-else-if="column.dataIndex === 'skuId'">
              <CommonSelect
                v-if="!notice && write('skuId')"
                v-model:value="record.skuId"
                type="salesOrder"
                class="custom-sku"
                popup-class-name="custom-order-sku-options"
                :virtual="false"
                :params="skuParams"
                remote-search
                :historical-labels="labels(record.skuId, record.skuLabel)"
                aria-label="款色码规格"
                :disabled="busy"
                @option-change="(_id?: Id, label?: string) => (record.skuLabel = label)"
              />
              <span v-else class="technical-value">{{ record.skuLabel || '—' }}</span>
            </template>
            <span v-else-if="column.dataIndex === 'salesPo'" class="technical-value">{{ salesPo(record) || '—' }}</span>
            <template v-else-if="column.dataIndex === 'quantity'">
              <DecimalNumber
                v-if="!notice && write('quantity')"
                v-model:value="record.quantity"
                :controls="false"
                aria-label="件数"
                :disabled="busy"
              />
              <span v-else>{{ displayDecimal(text) }}</span>
            </template>
            <a-input
              v-else-if="column.dataIndex === 'lineRemark' && write('lineRemark')"
              v-model:value="record.lineRemark"
              :disabled="busy"
              :maxlength="500"
              aria-label="明细说明"
            />
            <a-button v-else-if="column.dataIndex === 'remove'" type="link" danger :disabled="busy" @click="remove(record)">移除</a-button>
            <span v-else>{{ text || '—' }}</span>
          </template>
        </RecordTable>
      </div>
    </RecordSection>
    <template #footer="{ close }">
      <a-space wrap>
        <a-button :disabled="busy" @click="close">{{ editable && (!original || dirty) ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" type="primary" :loading="busy" :disabled="!!original && !dirty" @click="save">保存草稿</a-button>
        <a-button
          v-for="op in operations"
          :key="op"
          :danger="op === 'cancel' || op === 'reverse'"
          :disabled="busy || dirty || blockedWhole(op)"
          @click="confirmAction(op)"
          >{{ wholeTitle(op) }}</a-button
        >
        <a-button v-if="!saveNotice && original && view('status') && user.hasPermission('support:dataChangeLog:query')" :disabled="busy" @click="history"
          >变更记录</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
  <CooperationForm v-if="canCooperate" ref="cooperationPanel" kind="process" @saved="emit('reloadList')" />
  <a-modal
    :open="picker"
    title="从已审核销售单引入明细"
    width="min(920px,96vw)"
    :confirm-loading="loadingSource"
    :ok-button-props="{ disabled: !selectedSales.length || !source || loadingSource || !mayImport }"
    :ok-text="'引入选中行（' + selectedSales.length + '）'"
    @ok="acceptSales"
    @cancel="closeSales"
  >
    <a-space wrap>
      <a-input-search
        v-if="!salesLocked"
        v-model:value="keyword"
        placeholder="按销售单号查找"
        allow-clear
        :loading="loadingSource"
        @search="findSales()"
      />
      <ArchiveSelect
        v-if="!salesLocked" source="salesOrder" source-label="销售订单"
        :enabled="activeSales() && view('salesId') && sales.can('query')"
        style="width: min(260px, 74vw)"
        :value="source?.id"
        placeholder="请选择销售订单"
        :disabled="loadingSource"
        :options="choices"
        @change="selectSales"
      />
      <span v-else class="technical-value">销售订单 · {{ source?.number || draft.salesNumber || '—' }}</span>
      <a-pagination
        v-if="!salesLocked && sourceTotal > PAGE_SIZE"
        :current="sourcePage"
        :page-size="PAGE_SIZE"
        :total="sourceTotal"
        simple
        :disabled="loadingSource"
        :show-size-changer="false"
        @change="findSales"
      />
    </a-space>
    <RecordTable
      @column-visibility="salesAnchors.changed"
      ref="detailTable"
      :table-id="TABLE_ID_CONST.BUSINESS.ORDER_CUSTOM_SOURCE"
      :columns="[...sourceColumns, ...salesSkuFields]"
      row-key="id"
      :loading="loadingSource"
      :data-source="candidates"
      :row-selection="{ selectedRowKeys: checked, onChange: checkSales }"
      @local-rows="syncRows"
      size="small"
      bordered
      :pagination="false"
      :scroll="{ x: 'max-content', y: 360 }"
    >
      <template #action>
        <span v-if="source" role="status">已选 {{ selectedSales.length }} 行 · 显示 {{ matched.length }} / {{ candidates.length }} 行</span>
        <a-button v-if="detailTable?.hasQuery" :disabled="loadingSource" @click="detailTable.reset()">清除筛选与排序</a-button>
      </template>
      <template #bodyCell="{ column, text }">
        <span class="technical-value">{{ column.dataIndex === 'quantity' ? displayDecimal(text) : text || '—' }}</span>
      </template>
      <template #emptyText>{{ candidates.length ? '没有匹配的销售行，请调整筛选条件' : source ? '没有可引入的销售明细' : '请选择已审核的销售单' }}</template>
    </RecordTable>
  </a-modal>
  <a-modal v-model:open="historyOpen" title="变更记录" :footer="null">
    <a-list size="small" :data-source="events">
      <template #renderItem="{ item }"
        ><a-list-item>{{ item.operation }} · {{ item.occurTime }}</a-list-item></template
      >
    </a-list>
  </a-modal>
</template>
<script setup lang="ts">
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';
  import ArchiveSelect from '/@/components/business/order/components/archive-select.vue';
  import ArchiveBrowseField from '/@/components/business/archive-browse-field.vue';
  import type { ArchiveOption } from '/@/components/business/archive-options';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import { useOrderColumns } from '/@/components/business/order/reference-columns';
  import { computed, nextTick, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { Modal, message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { useRecordList, type RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import CooperationForm from '/@/components/business/cooperation/form.vue';
  import type { FactoryBatch } from '/@/components/business/cooperation/notice-allocation';
  import { previewProductionTransfer } from '/@/api/business/order/order-api';
  import { resolveSelection, targetAllowed } from '/@/components/business/order/components/cross-transfer';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { displayDecimal } from '/@/lib/decimal';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { customApi as api } from '/@/api/business/order/custom/custom-api';
  import {
    actions,
    allowedActions,
    cooperationSource,
    productionGroup,
    headerBody,
    lineBody,
    kinds,
    resource,
    states,
    titles,
    type Action,
    type CustomOrder,
    type Kind,
    type Line,
    type Technical,
  } from '/@/api/business/order/custom/custom-model';
  import { salesApi } from '/@/api/business/sales/order/order-api';
  import type { SalesOrder } from '/@/api/business/sales/order/order-model';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { customerParams, skuParams, useSalesAccess, numberIssue } from '/@/views/business/sales/order/access';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore(),
    sales = useSalesAccess();
  const extra = useInlineFields(resource),
    rows = useRowColumns(extra.design);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const cooperationPanel = ref<InstanceType<typeof CooperationForm>>();
  const visible = ref(false),
    busy = ref(false),
    saveNotice = ref(''),
    collapsed = ref(false);
  const draft = ref<Partial<CustomOrder>>({}),
    original = ref<CustomOrder>(),
    initial = ref('');
  const can = (op: string) => user.permissionsReady && user.hasPermission('order:custom:query') && user.hasPermission('order:custom:' + op);
  const view = (key: string) => can('query') && user.canViewField(resource, key) && (!['customerId', 'skuId'].includes(key) || sales.view(key));
  const notice = computed(() => draft.value.kind === 'NOTICE');
  const canCooperate = computed(
    () =>
      visible.value &&
      !saveNotice.value &&
      notice.value &&
      ['PRODUCED', 'PART_PRODUCED'].includes(original.value?.status ?? '') &&
      view('status') &&
      view('productionId') &&
      user.hasPermission('order:productionorder:query') &&
      user.hasPermission('order:productionorder:transfer') &&
      targetAllowed(user, 'cooperation') &&
      ['orderNo', 'status', 'lines', 'adjustmentStatus'].every((key) => user.canViewField('productionOrder', key)) &&
      ['itemId', 'itemName', 'quantity', 'po', 'color', 'sizeName'].every((key) => user.canViewField('productionOrderLine', key))
  );
  const title = computed(() => (draft.value.kind ? kinds[draft.value.kind] : '单据') + (draft.value.number ? ' · ' + draft.value.number : ''));
  const editable = computed(
    () => !saveNotice.value && view('status') && view('kind') && (original.value ? can('update') && original.value.status === 'DRAFT' : can('add'))
  );
  const writable = (key: string, add: boolean) => view(key) && user.canEditField(add ? resource + 'Create' : resource, key);
  const write = (key: string) =>
    editable.value &&
    writable(key, !original.value) &&
    (!['skuId', 'quantity', 'lineRemark', 'salesLineId'].includes(key) || writable('lines', !original.value));
  const mayAppend = computed(() => write('lines') && write('skuId') && write('quantity'));
  const mayImport = computed(
    () =>
      notice.value &&
      mayAppend.value &&
      can('importSales') &&
      write('salesLineId') &&
      view('salesId') &&
      ['number', 'dueDate', 'customerId', 'skuId', 'quantity', 'status', 'lineClosed'].every(sales.view)
  );
  const section = ref('lines');
  const sourceView = (key: string) => user.hasPermission('product:item:query') && user.canViewField('productItem', key);
  const showTechnical = computed(() => !!original.value && view('technicalData') && view('skuId') && view('lines') && sourceView('code'));
  const canPreviewFiles = computed(() => sourceView('attachments') && user.hasPermission('support:file:query'));
  // 快照没有归档明细主键。按对象分配临时键，同部位同尺码也不得合并，查排不改变原单。
  const snapshotKeys = new WeakMap<object, string>();
  let snapshotSequence = 0;
  function snapshotKey(row: object) {
    if (!snapshotKeys.has(row)) snapshotKeys.set(row, 'technical-' + ++snapshotSequence);
    return snapshotKeys.get(row)!;
  }
  function numericColumn(dataIndex: string, title: string, width = 130) {
    return { dataIndex, title, numeric: true, width, ...detailHeader(true, (row: object) => Reflect.get(row, dataIndex)) };
  }
  const position = { title: '部位', dataIndex: 'position', width: 140 };
  const remark = { title: '备注', dataIndex: 'remark', width: 240 };
  const technicalGroups = [
    {
      key: 'measurements',
      title: '尺寸表',
      tableId: TABLE_ID_CONST.BUSINESS.ORDER_CUSTOM_MEASUREMENTS,
      columns: [
        position,
        { title: '尺码', dataIndex: 'sizeCode', width: 110 },
        numericColumn('length', '尺寸', 110),
        numericColumn('tolerance', '允差', 110),
        remark,
      ],
    },
    {
      key: 'crafts',
      title: '工艺说明',
      tableId: TABLE_ID_CONST.BUSINESS.ORDER_CUSTOM_CRAFTS,
      columns: [position, { title: '工艺说明', dataIndex: 'instruction', width: 480 }],
    },
    {
      key: 'operations',
      title: '二次工艺',
      tableId: TABLE_ID_CONST.BUSINESS.ORDER_CUSTOM_OPERATIONS,
      columns: [{ title: '工艺名称', dataIndex: 'name', width: 200, configurable: false }, position, numericColumn('quantity', '数量'), remark],
    },
    { key: 'attachmentFiles', title: '技术附件' },
  ] as const;
  const permittedGroups = computed(() => technicalGroups.filter((group) => sourceView(group.key === 'attachmentFiles' ? 'attachments' : group.key)));
  const countGroups = computed(() => permittedGroups.value.filter((group) => group.key !== 'attachmentFiles' || canPreviewFiles.value));
  const technical = computed<Technical[]>(() => (showTechnical.value ? draft.value.technicalData ?? [] : []));
  const overview = computed(() =>
    technical.value.map((row) => ({
      id: snapshotKey(row),
      itemCode: row.itemCode,
      version: row.version,
      ...Object.fromEntries(countGroups.value.map(({ key }) => [key, row[key]?.length])),
    }))
  );
  // 汇总保留款号和全部可见数量。单位随数量显示，查排仍使用原值，详细页签保留全称。
  const styleColumns = computed(() => [
    { title: '款号', dataIndex: 'itemCode', width: 166, configurable: false },
    numericColumn('version', '版本', 96),
    ...countGroups.value.map(({ key, title }) => numericColumn(key, key === 'attachmentFiles' ? '附件' : key === 'crafts' ? '工艺' : title, 96)),
  ]);
  type OverviewRow = (typeof overview.value)[number];
  type QueryTable = { hasQuery: boolean; reset(): void };
  const styleTable = shallowRef<QueryTable>();
  const groupTable = shallowRef<QueryTable>();
  const styleCount = ref(0);
  const styles = useRecordList(() => overview.value, { disabled: () => busy.value });
  const styleSelection = computed(() => ({
    type: 'radio' as const,
    selectedRowKeys: styles.current ? [styles.current.id] : [],
    getCheckboxProps: (row: OverviewRow) => ({ disabled: busy.value, 'aria-label': '查看款号 ' + row.itemCode }),
    onSelect: (row: OverviewRow) => {
      if (!busy.value) styles.locate(row.id);
    },
  }));
  function syncStyles(rows: OverviewRow[]) {
    styleCount.value = rows.length;
    if (!styles.current || !rows.includes(styles.current)) styles.locate(rows[0]?.id);
  }
  const style = computed(() => technical.value.find((row) => snapshotKey(row) === styles.current?.id));
  const styleGroups = computed(() => permittedGroups.value.filter(({ key }) => style.value?.[key] != null));
  const preferredGroup = ref('measurements');
  const activeGroup = computed(() => styleGroups.value.find((group) => group.key === preferredGroup.value) ?? styleGroups.value[0]);
  const groupKey = computed({
    get: () => activeGroup.value?.key,
    set: (key: string) => (preferredGroup.value = key),
  });
  const operations = computed(() =>
    !saveNotice.value && original.value && view('status') && view('kind')
      ? allowedActions(original.value, (op) => {
          if (op === 'technical') return can(op) && showTechnical.value && ['measurements', 'crafts', 'operations', 'attachments'].every(sourceView);
          if (op !== 'produce' && op !== 'reverse') return can(op);
          return (
            can(op) &&
            view('productionId') &&
            sales.can('produce') &&
            user.hasPermission('order:productionorder:query') &&
            user.hasPermission('order:productionorder:' + (op === 'produce' ? 'add' : 'cancel'))
          );
        })
      : []
  );
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const dirty = computed(() => visible.value && !saveNotice.value && (initial.value !== draftValue(draft.value) || extra.dirty.value));
  const labels = (id?: Id, label?: string) => (id && label ? { [id]: label } : {});
  const salesLocked = computed(() => !!original.value || !!draft.value.lines?.length);
  const canReadPo = computed(() =>
    notice.value && ['lines', 'salesId', 'salesLineId', 'skuId'].every(view) && ['number', 'lines', 'po'].every(sales.view)
  );
  // PO 属于销售订单。只按有权读取的来源行键回显，不写入通知草稿和保存载荷。
  const salesPoByLine = shallowRef(new Map<Id, string>());
  function rememberSalesPo(sale: SalesOrder) {
    if (!canReadPo.value || sale.id !== draft.value.salesId) return;
    const values = new Map<Id, string>();
    for (const row of sale.lines ?? []) if (row.id && row.po) values.set(row.id, row.po);
    salesPoByLine.value = values;
  }
  const salesPo = (row: Line) => (canReadPo.value && row.salesLineId ? salesPoByLine.value.get(row.salesLineId) : undefined);
  async function readSalesPo(id: Id, ticket: number) {
    try {
      const { data } = await salesApi.detail(id);
      if (ticket === epoch && isCurrentSession(session) && data.id === id) rememberSalesPo(data);
    } catch {
      if (ticket === epoch && isCurrentSession(session) && canReadPo.value) message.warning('未取得销售明细的 PO，请重新打开核对');
    }
  }
  const columns = computed(() => [
    ...['skuId', 'salesPo', 'quantity', 'lineRemark', 'productionId']
      .filter((key) => (key === 'salesPo' ? canReadPo.value && !!draft.value.salesId : view(key) && (key !== 'productionId' || notice.value)))
      .map((key) => ({
        title: key === 'salesPo' ? '销售 PO' : titles[key],
        dataIndex: key === 'productionId' ? 'productionNo' : key,
        width: key === 'skuId' ? 320 : key === 'salesPo' ? 150 : key === 'quantity' ? 124 : 220,
        configurable: !mayAppend.value || !['skuId', 'quantity'].includes(key),
        customCell: () => ({ 'data-custom-field': key }),
        ...(key === 'skuId' ? detailHeader(false, (row: Line) => row.skuLabel) : {}),
        ...(key === 'salesPo' ? detailHeader(false, salesPo) : {}),
        ...(key === 'quantity' ? detailHeader(true, (row: Line) => row.quantity) : {}),
      })),
    ...rows.columns('lines').map((column) => ({ ...column, customCell: () => ({ 'data-custom-field': column.dataIndex }) })),
    ...(mayAppend.value && (!notice.value || mayImport.value) ? [{ title: '操作', dataIndex: 'remove', width: 80, headerQuery: false }] : []),
  ]);
  const lineArea = ref<HTMLElement>();
  const { detailTable: lineTable, matched: visibleLines, syncRows: syncLines } = useDetailPage(computed(() => draft.value.lines || []));
  const selectedProduction = ref<Id>();
  const pendingKeys = ref<Id[]>([]);
  const reverseId = ref<Id>();
  const factory = ref<{ id: Id; name: string }>();
  const period = ref<Id>();
  const periodParams = { orderType: 0, onlyEnabled: true };
  const canGroup = computed(() => original.value?.productionGroups && original.value.salesVersion != null &&
    notice.value && ['salesId', 'salesLineId', 'lines', 'skuId', 'quantity', 'productionId'].every(view) &&
    ['lines', 'skuId', 'quantity', 'lineClosed'].every(sales.view));
  const groupProduce = computed(() => canGroup.value && operations.value.includes('produce'));
  const groupReverse = computed(() => canGroup.value && operations.value.includes('reverse') && user.canViewField('productionOrder', 'status'));
  const factoryEnabled = computed(() => groupProduce.value && user.canEditField('productionOrderCreate', 'factoryId') &&
    user.canViewField('productionOrder', 'factoryId') && user.hasPermission('partner:factory:query') &&
    ['code', 'name'].every(key => user.canViewField('partnerFactory', key)));
  const periodEnabled = computed(() => groupProduce.value && user.canEditField('productionOrderCreate', 'periodName') &&
    user.canViewField('productionOrder', 'periodName') && user.canViewField('apsPeriod', 'name') &&
    ['aps:period:query', 'aps:workflow:query', 'order:productionorder:apsSelect'].every(key => user.hasPermission(key)));
  const shownIds = computed(() => new Set(visibleLines.value.flatMap(row => row.id ? [row.id] : [])));
  function resetGroup() {
    pendingKeys.value = [];
    reverseId.value = undefined;
    factory.value = undefined;
    period.value = undefined;
  }
  watch(original, resetGroup, { flush: 'sync' });
  function pickFactory(choice?: { id: Id; name: string }) {
    if (!factoryEnabled.value || busy.value || dirty.value || !isCurrentSession(session)) return;
    factory.value = choice;
  }
  function chooseFactory(choice: ArchiveOption) {
    if (choice.name) pickFactory({ id: choice.id, name: choice.name });
  }
  function pickPeriod(value?: Id | Id[]) {
    if (periodEnabled.value && !busy.value && !dirty.value && !Array.isArray(value)) period.value = value;
  }
  function groupOptions(reverse: boolean) {
    const byKey = new Map<Id, { value: Id; label: string; keys: Id[]; disabled: boolean }>();
    for (const row of draft.value.lines ?? []) {
      if (!row.id || reverse !== !!row.productionId) continue;
      const value = reverse ? row.productionId : row.itemId;
      const label = reverse ? row.productionNo : row.itemCode;
      if (!value || !label) continue;
      const entry = byKey.get(value) ?? { value, label, keys: [] as Id[], disabled: false };
      entry.keys.push(row.id);
      if (!shownIds.value.has(row.id) || (reverse && !row.reversible)) entry.disabled = true;
      byKey.set(value, entry);
    }
    return [...byKey.values()].map(group => ({ ...group, label: group.label + '（' + group.keys.length + ' 行）' }));
  }
  const styleOptions = computed(() => groupProduce.value ? groupOptions(false) : []);
  const reverseOptions = computed(() => groupReverse.value ? groupOptions(true) : []);
  const styleGroup = computed(() => styleOptions.value.find(group => !group.disabled && group.keys.length === pendingKeys.value.length &&
    group.keys.every(key => pendingKeys.value.includes(key)))?.value);
  function selectStyleGroup(value?: Id) {
    if (busy.value || dirty.value || !groupProduce.value) return;
    pendingKeys.value = styleOptions.value.find(group => group.value === value && !group.disabled)?.keys ?? [];
  }
  const pendingSelection = computed(() => groupProduce.value ? {
    selectedRowKeys: pendingKeys.value,
    getCheckboxProps: (row: Line) => ({ disabled: busy.value || dirty.value || !row.id || !!row.productionId }),
    onChange(keys: Id[]) {
      if (busy.value || dirty.value || !groupProduce.value) return;
      const allowed = new Set(visibleLines.value.filter(row => !row.productionId).map(row => row.id));
      pendingKeys.value = keys.filter(key => allowed.has(key));
    },
  } : undefined);
  function groupRequest(op: Action) {
    const doc = original.value;
    if (!doc || !operations.value.includes(op)) return;
    if (op === 'reverse' && groupReverse.value) {
      const selected = reverseOptions.value.find(group => group.value === reverseId.value && !group.disabled);
      return selected && productionGroup(doc, op, selected.keys, shownIds.value);
    }
    if (op !== 'produce' || !groupProduce.value) return;
    const group = productionGroup(doc, op, pendingKeys.value, shownIds.value);
    if (!group || (factory.value && !factoryEnabled.value) || (period.value && !periodEnabled.value)) return;
    if (factory.value) group.factoryId = factory.value.id;
    if (period.value) group.periodId = period.value;
    return group;
  }
  function blockedWhole(op: Action) {
    if (op !== 'produce' && op !== 'reverse') return false;
    return !!(pendingKeys.value.length || reverseId.value || factory.value || period.value ||
      shownIds.value.size !== draft.value.lines?.length || (original.value?.status === 'PART_PRODUCED' && original.value.salesVersion == null));
  }
  function wholeTitle(op: Action) {
    if (op === 'produce' && groupProduce.value) return '全部待转行转生产';
    if (op === 'reverse' && groupReverse.value) return '撤销全部转产';
    return actions[op].title;
  }
  // 一个通知可生成多张生产单。整单转出必须保留生产单边界，不能把被表头筛掉的行悄悄带入。
  const productionOptions = computed(() => {
    const groups = new Map<Id, { label: string; value: Id; count: number; disabled: boolean }>();
    if (!canCooperate.value || !view('lines')) return [];
    const displayed = new Set(visibleLines.value);
    for (const row of draft.value.lines || []) {
      if (!row.productionId || !row.productionNo) continue;
      const group = groups.get(row.productionId) ?? { label: row.productionNo, value: row.productionId, count: 0, disabled: false };
      group.count++;
      if (!displayed.has(row)) group.disabled = true;
      groups.set(group.value, group);
    }
    return [...groups.values()].map((option) => ({ ...option, label: option.label + '（' + option.count + ' 行）' }));
  });
  const allocationFactory = ref<Id>();
  const allocationKeys = ref<Id[]>([]);
  const factoryAccess = computed(() => canCooperate.value && user.canViewField('productionOrder', 'factoryId') &&
    user.hasPermission('partner:factory:query') && ['name', 'code'].every(key => user.canViewField('partnerFactory', key)) &&
    ['factoryId', 'productionId', 'lines', 'lineType', 'productionLineId', 'quantity', 'processId'].every(key =>
      user.canViewField('cooperationProcess', key) && user.canEditField('cooperationProcessCreate', key)) &&
    user.canViewField('cooperationProcess', 'status') && user.hasPermission('process:outsource:query') &&
    user.canViewField('processOutsource', 'name'));
  const byFactory = computed(() => {
    const groups = new Map<Id, { name: string; orders: FactoryBatch['orders'] }>();
    const doc = original.value;
    if (!doc || !factoryAccess.value) return groups;
    for (const option of productionOptions.value) {
      if (option.disabled) continue;
      const row = doc.lines?.find(line => line.productionId === option.value);
      if (!row?.productionFactoryId || !row.productionFactoryName || !row.productionNo) continue;
      const source = cooperationSource(doc, row);
      if (!source || source.ids.length !== option.count || doc.lines?.some(line => line.productionId === option.value &&
          (line.productionFactoryId !== row.productionFactoryId || line.productionFactoryName !== row.productionFactoryName))) continue;
      const factoryId = row.productionFactoryId;
      const group = groups.get(factoryId) ?? { name: row.productionFactoryName, orders: [] as FactoryBatch['orders'] };
      group.orders.push({ id: source.id, version: source.version, number: row.productionNo, lines: source.ids, factoryId });
      groups.set(factoryId, group);
    }
    return groups;
  });
  const factoryOptions = computed(() => [...byFactory.value].filter(([, group]) => group.orders.length >= 2)
    .map(([value, group]) => ({ value, label: group.name + '（' + group.orders.length + ' 张）' })));
  const allocationOrders = computed(() => (allocationFactory.value && byFactory.value.get(allocationFactory.value)?.orders || [])
    .map(order => ({ value: order.id, label: order.number + '（' + order.lines.length + ' 行）' })));
  watch([original, factoryAccess], () => {
    allocationFactory.value = undefined;
    allocationKeys.value = [];
  }, { flush: 'sync' });
  watch(allocationFactory, () => { allocationKeys.value = []; }, { flush: 'sync' });
  watch(allocationOrders, options => {
    // 筛选、撤权或重读使任一目标失效时，清空本次选择，不默默改送剩余单。
    if (allocationKeys.value.some(id => !options.some(option => option.value === id))) allocationKeys.value = [];
    if (options.length < 2) allocationFactory.value = undefined;
  }, { flush: 'sync' });
  const factoryPlan = computed<FactoryBatch | undefined>(() => {
    const doc = original.value, factoryId = allocationFactory.value;
    if (!doc || !factoryId || !factoryAccess.value || allocationKeys.value.length < 2 || allocationKeys.value.length > 30) return;
    const group = byFactory.value.get(factoryId);
    if (!group) return;
    const orders = group.orders.filter(order => allocationKeys.value.includes(order.id));
    if (orders.length !== allocationKeys.value.length) return;
    return { id: doc.id, version: doc.version, factoryId, factoryName: group.name, orders };
  });
  const hiddenProduction = computed(() => productionOptions.value.some((option) => option.disabled));
  const productionTarget = computed(() => {
    const options = productionOptions.value;
    const selected = options.length === 1 ? options[0] : options.find((option) => option.value === selectedProduction.value);
    if (!selected || selected.disabled) return;
    return draft.value.lines?.find((row) => row.productionId === selected.value);
  });
  provideRowSheet(
    () => draft.value,
    () => write('lines'),
    () => original.value
  );
  const local = new WeakMap<Line, string>();
  let seq = 0,
    epoch = 0,
    session = captureSession();
  function rowKey(row: Line) {
    if (row.id) return row.id;
    if (!local.has(row)) local.set(row, 'new-' + ++seq);
    return local.get(row)!;
  }
  function append() {
    if (!mayAppend.value || busy.value || notice.value || !draft.value.lines) return;
    draft.value.lines.push({});
    void revealLine(draft.value.lines.length - 1);
  }
  async function revealLine(index: number, field?: string) {
    const row = draft.value.lines?.[index];
    if (!row) return;
    section.value = 'lines';
    await nextTick();
    lineTable.value?.reset();
    await nextTick();
    const target = Array.from(lineArea.value?.querySelectorAll?.<HTMLElement>('tr[data-row-key]') ?? []).find((el) => el.dataset.rowKey === rowKey(row));
    const cell = field && Array.from(target?.querySelectorAll<HTMLElement>('[data-custom-field]') ?? []).find((el) => el.dataset.customField === field);
    (cell || target)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    (cell || target)?.querySelector<HTMLElement>('input:not(:disabled),textarea:not(:disabled)')?.focus({ preventScroll: true });
  }
  function remove(row: Line) {
    draft.value.lines = draft.value.lines?.filter((item) => item !== row);
  }
  const picker = ref(false),
    loadingSource = ref(false),
    keyword = ref('');
  const choices = ref<{ label: string; value: Id }[]>([]),
    source = ref<SalesOrder>(),
    checked = ref<Id[]>([]);
  const sourceTotal = ref(0),
    sourcePage = ref(1);
  const candidates = computed(() => {
    const used = new Set(draft.value.lines?.map((line) => line.salesLineId));
    return (source.value?.lines || []).flatMap(({ id, skuId, skuLabel, po, quantity, lineClosed }) =>
      id && skuId && quantity && lineClosed === 'false' && !used.has(id)
        ? [{ id, skuId, skuLabel, quantity, ...(canReadPo.value ? { po } : {}) }]
        : []
    );
  });
  const { detailTable, matched, syncRows } = useDetailPage(candidates, checked, (row) => row.id);
  const inScope = computed(() => new Set(matched.value.map((row) => row.id)));
  const selectedSales = computed(() => {
    const ids = new Set(checked.value);
    return candidates.value.filter((row) => row.id && ids.has(row.id) && inScope.value.has(row.id));
  });
  const sourceColumns = computed(() => [
    { title: '款色码规格', dataIndex: 'skuLabel', width: 320, configurable: false },
    ...(canReadPo.value ? [{ title: 'PO', dataIndex: 'po', width: 180 }] : []),
    { title: '件数', dataIndex: 'quantity', width: 150, ...detailHeader(true, (row: { quantity?: string }) => row.quantity) },
  ]);
  let sourceEpoch = 0;
  let appliedKeyword = '';
  const activeSales = () => picker.value && visible.value && !busy.value && mayImport.value && isCurrentSession(session);
  function checkSales(ids: Id[]) {
    if (activeSales() && !loadingSource.value) checked.value = ids.filter((id) => inScope.value.has(id));
  }
  function closeSales() {
    sourceEpoch++;
    picker.value = false;
    loadingSource.value = false;
    source.value = undefined;
    checked.value = [];
    choices.value = [];
    detailTable.value?.reset();
  }
  function openSales() {
    if (!mayImport.value || busy.value || picker.value || !visible.value || !isCurrentSession(session)) return;
    picker.value = true;
    keyword.value = '';
    source.value = undefined;
    choices.value = [];
    checked.value = [];
    sourceTotal.value = 0;
    if (salesLocked.value && draft.value.salesId) void selectSales(draft.value.salesId);
    else void findSales();
  }
  async function findSales(pageNum?: number) {
    if (!activeSales() || loadingSource.value || salesLocked.value) return;
    const ticket = ++sourceEpoch;
    const term = pageNum == null ? keyword.value.trim() : appliedKeyword;
    detailTable.value?.reset();
    loadingSource.value = true;
    source.value = undefined;
    checked.value = [];
    try {
      const { data } = await salesApi.page({ pageNum: pageNum ?? 1, pageSize: PAGE_SIZE, keyword: term, status: 'APPROVED' });
      if (ticket !== sourceEpoch || !activeSales()) return;
      appliedKeyword = term;
      sourcePage.value = pageNum ?? 1;
      sourceTotal.value = Number(data.total);
      choices.value = data.list.flatMap((row) => (row.number && row.customerId ? [{ label: row.number, value: row.id }] : []));
      if (!choices.value.length) message.info('没有符合条件的已审核销售单');
    } finally {
      if (ticket === sourceEpoch) loadingSource.value = false;
    }
  }
  async function selectSales(id: Id) {
    if (!activeSales() || loadingSource.value) return;
    if (salesLocked.value && draft.value.salesId !== id) {
      message.warning('同一通知只能选择一张销售单');
      return;
    }
    const ticket = ++sourceEpoch;
    detailTable.value?.reset();
    source.value = undefined;
    checked.value = [];
    loadingSource.value = true;
    try {
      const { data } = await salesApi.detail(id);
      if (ticket !== sourceEpoch || !activeSales()) return;
      if (data.id !== id || !data.number || data.status !== 'APPROVED' || !data.customerId || !data.dueDate) return message.warning('来源不可用');
      source.value = data;
    } finally {
      if (ticket === sourceEpoch) loadingSource.value = false;
    }
  }
  function acceptSales() {
    const sale = source.value;
    if (!sale || !activeSales() || loadingSource.value || !selectedSales.value.length) return;
    const selected = selectedSales.value;
    if (salesLocked.value && draft.value.salesId !== sale.id) return;
    Object.assign(draft.value, {
      salesId: sale.id,
      salesNumber: sale.number,
      salesVersion: sale.version,
      customerId: sale.customerId,
      customerName: sale.customerName,
      dueDate: sale.dueDate,
    });
    rememberSalesPo(sale);
    const index = draft.value.lines?.length ?? 0;
    draft.value.lines?.push(...selected.map((row) => ({ salesLineId: row.id, skuId: row.skuId, skuLabel: row.skuLabel, quantity: row.quantity })));
    closeSales();
    void revealLine(index);
  }
  const events = ref<{ operation: string; occurTime: string }[]>([]),
    historyOpen = ref(false);
  async function history() {
    if (!original.value || busy.value) return;
    const ticket = epoch;
    busy.value = true;
    try {
      const { data } = await api.history(original.value.id);
      if (ticket !== epoch || !isCurrentSession(session)) return;
      events.value = data;
      historyOpen.value = true;
    } finally {
      busy.value = false;
    }
  }
  function reset() {
    epoch++;
    extra.discardLoad?.();
    extra.design.reset?.({}, false);
    saveNotice.value = '';
    salesPoByLine.value = new Map();
    selectedProduction.value = undefined;
    section.value = 'lines';
    styles.locate(undefined);
    preferredGroup.value = 'measurements';
    visible.value = false;
    busy.value = false;
    collapsed.value = false;
    original.value = undefined;
    draft.value = {};
    closeSales();
    historyOpen.value = false;
    events.value = [];
  }
  async function leave() {
    return !visible.value || !!(await panel.value?.requestClose());
  }
  async function showModal(id?: Id, kind: Kind = 'CUSTOM') {
    if (busy.value || !(await leave()) || !can('query')) return;
    if (!id) {
      if (!can('add')) return;
      const missing = [
        'kind',
        'customerId',
        'dueDate',
        'lines',
        'skuId',
        'quantity',
        ...(kind === 'NOTICE' ? ['salesId', 'salesLineId'] : []),
      ].filter((k) => !writable(k, true));
      if (!view('status')) missing.push('status');
      if (missing.length) return message.warning('请先开通字段权限 ' + missing.map((k) => titles[k]).join('、'));
      if (
        kind === 'NOTICE' &&
        (!can('importSales') || !['number', 'dueDate', 'customerId', 'skuId', 'quantity', 'status', 'lineClosed'].every(sales.view))
      )
        return message.warning('请先开通销售来源字段及明细引入权限');
    }
    const ticket = ++epoch;
    session = captureSession();
    busy.value = true;
    try {
      if (await loadRecord(ticket, id, kind)) {
        if (ticket === epoch && isCurrentSession(session)) visible.value = true;
      } else if (ticket === epoch && isCurrentSession(session)) {
        message.warning(extra.problem.value || '单据或销售来源已变化，请刷新后重新打开');
      }
    } finally {
      if (ticket === epoch) busy.value = false;
    }
  }
  async function loadRecord(ticket: number, id: Id | undefined, kind: Kind, saved?: Partial<CustomOrder>) {
    const current = () => ticket === epoch && isCurrentSession(session) && can('query');
    if (!current() || (saved && !id)) return false;
    const doc = id ? (await api.detail(id)).data : undefined;
    if (!current()) return false;
    if (id && (!doc || doc.id !== id || !Number.isSafeInteger(doc.version) || doc.version < 0 ||
        (saved?.version != null && doc.version <= saved.version) ||
        (saved && view('kind') && doc.kind !== kind) ||
        (saved && doc.lines?.some(line => !line.id)) ||
        (saved?.salesId && saved.salesId !== doc.salesId))) return false;

    const selected = styles.current;
    const previous = overview.value;
    original.value = doc;
    draft.value = doc ? structuredClone(doc) : { kind, lines: kind === 'NOTICE' ? [] : [{}] };
    salesPoByLine.value = new Map();
    if (selected && previous.filter(item => item.itemCode === selected.itemCode).length === 1) {
      const matching = technical.value.filter(item => item.itemCode === selected.itemCode);
      if (matching.length === 1) snapshotKeys.set(matching[0], selected.id);
    }
    if (doc?.salesId && write('lines')) {
      if (!view('salesId') || !sales.can('query')) return false;
      const sale = (await salesApi.detail(doc.salesId)).data;
      if (!current() || !sales.can('query') || !write('lines') || sale.id !== doc.salesId || sale.version == null) return false;
      draft.value.salesVersion = sale.version;
      rememberSalesPo(sale);
    }
    await extra.load(doc?.id, doc?.version, false, doc, editable.value);
    if (!current() || !extra.ready.value || extra.problem.value) return false;
    initial.value = draftValue(draft.value);
    if (section.value === 'technical' && !showTechnical.value) section.value = 'lines';
    if (doc?.salesId && doc.lines?.length && !write('lines') && canReadPo.value) void readSalesPo(doc.salesId, ticket);
    return true;
  }
  function lockRecord(notice: string) {
    saveNotice.value = notice;
    extra.discardLoad?.();
    extra.design.reset?.({}, false);
    salesPoByLine.value = new Map();
    selectedProduction.value = undefined;
    original.value = undefined;
    draft.value = {};
    closeSales();
    message.warning(notice);
  }
  async function afterWrite(ticket: number, returnedId: Id | undefined, saved: Partial<CustomOrder>, success: string) {
    const current = () => ticket === epoch && visible.value && isCurrentSession(session);
    if (!current()) return false;
    let ready = false;
    const id = saved.id ?? returnedId;
    try {
      if (saved.kind && typeof id === 'string' && id.trim() && (!returnedId || returnedId === id)) {
        ready = await loadRecord(ticket, id, saved.kind, saved);
      }
    } catch {
      // 主单已成功，任何来源或动态字段的回读失败均不得触发重复新增。
    }
    if (!current()) return false;
    if (ready) {
      await nextTick();
      if (!current()) return false;
      panel.value?.resetChanges();
      message.success(success);
    } else lockRecord(success + '，但未能读取最新单据或销售来源。请关闭后刷新列表核对，勿重复提交。');
    emit('reloadList');
    return ready;
  }
  function failed(error: unknown) {
    const { code } = readSaveFailure(error);
    const status = (error as { response?: { status?: number } })?.response?.status;
    if (code === 30005 || code === 30038 || status === 403) {
      lockRecord('单据或权限已变化，请关闭后刷新列表核对。');
      emit('reloadList');
    } else if (code === 30004 || code == null) {
      saveNotice.value = '请求结果未知，请刷新列表核对后再操作。';
      emit('reloadList');
    }
  }
  async function save() {
    if (!visible.value || busy.value || !editable.value || !isCurrentSession(session) || (original.value && !dirty.value) || !extra.validate()) return false;
    const doc = draft.value;
    if (!doc.customerId || !doc.dueDate) return message.warning('请确认客户和交货日期');
    const body = headerBody(doc, write);
    if (write('lines')) {
      if (!doc.lines?.length) return message.warning('请至少选择一条明细');
      const index = doc.lines.findIndex((row) => !row.skuId || !row.quantity || numberIssue(row.quantity, 'quantity'));
      if (index >= 0) {
        void revealLine(index, doc.lines[index].skuId ? 'quantity' : 'skuId');
        return message.warning('请核对第 ' + (index + 1) + ' 行规格和件数');
      }
      const invalid = rows.missing(doc, original.value, () => write('lines'));
      if (invalid) {
        void revealLine(invalid.index, invalid.code);
        return message.warning(invalid.message);
      }
      const output = doc.lines.map((row) => lineBody(row, notice.value, write));
      rows.prepare('lines', doc, original.value, output);
      body.lines = output;
    }
    const ticket = ++epoch;
    const restore = panel.value?.captureScroll?.();
    const input = extra.attach(body);
    busy.value = true;
    try {
      let result;
      try {
        result = await api.save(input);
      } catch (error) {
        if (ticket === epoch && isCurrentSession(session)) failed(error);
        return false;
      }
      const ready = await afterWrite(ticket, result?.data, doc, '已保存草稿');
      if (ready && ticket === epoch && isCurrentSession(session)) await restore?.();
      return ready;
    } finally {
      if (ticket === epoch) busy.value = false;
    }
  }
  async function openFactoryBatch() {
    const batch = factoryPlan.value, ticket = epoch;
    if (!batch || busy.value || dirty.value || !isCurrentSession(session)) return;
    const snapshot = JSON.stringify(batch);
    const current = () => ticket === epoch && isCurrentSession(session) && !dirty.value && JSON.stringify(factoryPlan.value) === snapshot;
    busy.value = true;
    try {
      const orders: FactoryBatch['orders'] = [];
      for (const order of batch.orders) {
        if (!current()) return;
        const { data } = await previewProductionTransfer(order.id, order.version, 'cooperation');
        if (!current()) return;
        const selected = resolveSelection({ id: order.id, version: order.version }, data, order.lines, 'cooperation');
        if (!selected || data.id !== order.id || data.version !== order.version || data.lines?.length !== order.lines.length || !data.orderNo) {
          message.warning('所选生产单状态、版本或明细已变化，请刷新后重新选择');
          return;
        }
        orders.push({ ...order, lines: [...order.lines], number: data.orderNo, dueDate: data.deliveryDate });
      }
      if (current()) await cooperationPanel.value?.open({ productionBatch: { ...batch, orders } });
    } finally {
      if (ticket === epoch) busy.value = false;
    }
  }
  async function openCooperation() {
    const line = productionTarget.value;
    if (!line || !original.value || busy.value || dirty.value || !canCooperate.value || !isCurrentSession(session)) return;
    const source = cooperationSource(original.value, line);
    if (!source) return message.warning('生产单明细或版本不完整，请刷新后再试');
    const ticket = epoch;
    busy.value = true;
    try {
      const { data } = await previewProductionTransfer(source.id, source.version, 'cooperation');
      if (ticket !== epoch || !isCurrentSession(session) || !canCooperate.value || productionTarget.value !== line) return;
      const matched = resolveSelection({ id: source.id, version: source.version }, data, source.ids, 'cooperation');
      if (!matched || data.id !== source.id || data.version !== source.version || data.lines?.length !== source.ids.length || !data.orderNo) {
        return message.warning('生产单状态、版本或明细已变化，请核对原生产单');
      }
      await cooperationPanel.value?.open({
        production: { id: source.id, number: data.orderNo, lines: source.ids, dueDate: data.deliveryDate,
          ...(factoryAccess.value && line.productionFactoryId && line.productionFactoryName
            ? { factoryId: line.productionFactoryId, factoryName: line.productionFactoryName } : {}) },
      });
    } finally {
      if (ticket === epoch) busy.value = false;
    }
  }
  function confirmAction(op: Action, grouped = false) {
    const doc = original.value,
      ticket = epoch;
    if (!doc || !operations.value.includes(op) || busy.value || dirty.value) return;
    const request = grouped ? groupRequest(op) : undefined;
    if (grouped ? !request : blockedWhole(op)) return;
    const groupLabel = op === 'reverse' ? reverseOptions.value.find(group => group.value === reverseId.value)?.label :
      [factory.value?.name, period.value && '已选周期方案'].filter(Boolean).join(' · ');
    Modal.confirm({
      title: request ? actions[op].title + '（' + request.rows.length + ' 行）？'
        : op === 'technical' ? '按当前明细带入款号技术资料？' : wholeTitle(op) + '？',
      content: request ? [groupLabel, op === 'produce' ? '将按款生成生产草稿，其他通知行保持原状。' : '仅作废这组的生产草稿并解除转产关联。']
        .filter(Boolean).join('。') : op === 'technical'
          ? '将按款号替换本草稿的尺寸表、工艺说明、二次工艺和附件引用。原款号资料保持不变。'
          : op === 'reverse'
          ? '将一并作废本通知生成的全部生产草稿。'
          : undefined,
      async onOk() {
        if (ticket !== epoch || !isCurrentSession(session) || busy.value || dirty.value || !operations.value.includes(op)) return;
        if (doc !== original.value || (grouped ? JSON.stringify(groupRequest(op)) !== JSON.stringify(request) : blockedWhole(op))) {
          return message.warning('明细组或来源已变化，请重新选择');
        }
        const restore = panel.value?.captureScroll?.();
        busy.value = true;
        try {
          const result = await api.transition(op, doc, request);
          if (ticket !== epoch || !isCurrentSession(session)) return;
          if (op === 'produce' || op === 'reverse') {
            if (await afterWrite(ticket, result?.data, doc, '已' + actions[op].title)) {
              selectedProduction.value = undefined;
              await restore?.();
            }
            return;
          }
          if (op === 'technical') {
            if (await afterWrite(ticket, result?.data, doc, '已' + actions[op].title)) {
              if (ticket !== epoch || !isCurrentSession(session)) return;
              if (showTechnical.value) section.value = 'technical';
              await restore?.();
            }
            return;
          }
          message.success('已' + actions[op].title);
          reset();
          emit('reloadList');
        } catch (error) {
          if (ticket === epoch && isCurrentSession(session)) failed(error);
        } finally {
          if (ticket === epoch) busy.value = false;
        }
      },
    });
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], reset, { flush: 'sync' });
  onBeforeUnmount(reset);
  const activeId = computed(() => original.value?.id);
  defineExpose({ visible, busy, showModal, leave, activeId });
  const lineAnchors = useReferenceAnchors();
  const salesAnchors = useReferenceAnchors();
  const skuFields = useOrderColumns<Line>({
    source: 'productBarcode', label: '款号', slot: 'sku', rows: () => draft.value.lines ?? [], id: row => row.skuId,
    enabled: () => visible.value && !saveNotice.value && section.value === 'lines' && view('lines') && view('skuId') &&
      extra.design.shown('lines') && extra.design.shown('skuId') && lineAnchors.visible('skuId'),
  });
  const salesSkuFields = useOrderColumns({
    source: 'productBarcode', label: '款号', slot: 'salesSku', rows: () => candidates.value, id: row => row.skuId,
    enabled: () => activeSales() && !loadingSource.value && view('lines') && view('skuId') && extra.design.shown('lines') &&
      extra.design.shown('skuId') && salesAnchors.visible('skuLabel') && sales.can('query') &&
      sales.view('lines') && sales.view('skuId'),
  });
</script>

<style scoped>
  .head {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
    gap: 0 16px;
  }
  .head :deep(.ant-picker) {
    width: 100%;
  }
  .custom-sku.ant-select-single :deep(.ant-select-selector) {
    min-height: 32px;
    height: auto;
    align-items: center;
  }
  .custom-sku.ant-select-single :deep(.ant-select-selector .ant-select-selection-item) {
    padding-block: 4px;
    white-space: normal;
    overflow-wrap: anywhere;
    line-height: 20px;
  }
  :global(.custom-order-sku-options .ant-select-item-option .ant-select-item-option-content) {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  @media (max-width: 480px) {
    .custom-sku {
      max-width: 70vw;
    }
  }
  .notice-group {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
    align-items: center;
    gap: 8px 12px;
    margin-bottom: 12px;
  }
  .notice-group > * {
    min-width: 0;
  }
  .group-help {
    grid-column: 1 / -1;
    color: var(--ant-color-text-secondary);
    font-size: 12px;
  }
  .technical {
    min-width: 0;
  }
  .current-style {
    display: block;
    margin-top: 12px;
    overflow-wrap: anywhere;
  }
  .technical-value {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .style-select {
    width: min(280px, 65vw);
  }
  .line-area {
    min-width: 0;
  }
  .transfer-hint {
    color: var(--di-secondary);
  }
</style>
