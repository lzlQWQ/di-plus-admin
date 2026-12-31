<template>
  <div v-if="can('query')" class="order-list">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item" v-if="view('status')">
          <a-radio-group v-model:value="query.status" button-style="solid" @change="search">
            <a-radio-button value="">全部</a-radio-button>
            <a-radio-button v-for="(name, key) in statusNames" :key="key" :value="key">{{ name }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="requisition && view('requestType')" class="query-form-item">
          <EnumSelect enum-name="ORDER_REQUEST_TYPE_ENUM" v-model:value="query.requestType" placeholder="申购类型" width="132px" @change="search" />
        </a-form-item>
        <a-form-item v-if="numberHint" class="query-form-item">
          <a-input v-model:value.trim="query.keyword" :placeholder="numberHint" :title="numberHint" :maxlength="120" allow-clear />
        </a-form-item>
        <a-form-item v-if="lineView('po')" class="query-form-item">
          <a-input v-model:value.trim="query.po" placeholder="PO" :maxlength="production ? 120 : 500" allow-clear style="width: 136px" />
        </a-form-item>
        <a-form-item v-if="itemHint" class="query-form-item">
          <a-input v-model:value.trim="query.itemKeyword" :placeholder="itemHint" :maxlength="160" allow-clear />
        </a-form-item>
        <a-form-item class="query-form-item" label="开单日期" v-if="view('orderDate')">
          <a-range-picker value-format="YYYY-MM-DD" v-model:value="dates" @change="changeOrderDate" />
        </a-form-item>
        <a-form-item v-if="approval.visible()" class="query-form-item">
          <a-checkbox v-model:checked="query.copiedToMe" @change="search">抄送我的</a-checkbox>
        </a-form-item>
        <FilterPins />
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button html-type="submit" type="primary"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <FilterSettings :base="baseFilters" @apply="applyDefaults" />
            <a-button v-if="searchable.length" type="link" :aria-expanded="extraOpen" @click="extraOpen = !extraOpen">
              动态筛选{{ activeCount ? '（' + activeCount + '）' : '' }}<UpOutlined v-if="extraOpen" /><DownOutlined v-else />
            </a-button>
            <a-button v-if="colorHint || view('deliveryDate') || canSelectParty" type="link" @click="toggleMore" :aria-expanded="more">
              {{ more ? '收起并清空更多条件' : '更多筛选' }}
            </a-button>
          </a-space>
        </a-form-item>
      </a-row>
      <a-row v-if="more" class="query-form-row">
        <a-form-item v-if="colorHint" class="query-form-item" label="颜色">
          <a-input v-model:value.trim="query.color" :placeholder="colorHint" :maxlength="180" allow-clear />
        </a-form-item>
        <a-form-item v-if="view('deliveryDate')" class="query-form-item" label="交货日期">
          <a-range-picker value-format="YYYY-MM-DD" v-model:value="deliveryDates" @change="changeDeliveryDate" />
        </a-form-item>
        <a-form-item v-if="canSelectParty" class="query-form-item" :label="production ? '客户' : '供应商'">
          <CommonSelect v-if="production" type="customer" v-model:value="query.partyId" style="width: 240px" />
          <PartnerSelect
            v-else
            kind="supplier"
            placeholder="选择供应商"
            :value="query.partyId"
            :label="partyLabel"
            @pick="pickParty"
            style="width: 240px"
          />
        </a-form-item>
      </a-row>
      <FieldFilters inline-pins v-show="extraOpen" @change="query.extensionFilter = $event" />
    </a-form>
    <a-card :bordered="false" size="small">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button type="primary" v-if="can('add')" :disabled="blocked || !creation.manual" :title="creation.hint || undefined" @click="startNew"><PlusOutlined />新单</a-button>
          <a-button :disabled="!target || blocked" @click="companyTools ? companyTools.detail(target?.id, () => target && list.open(target)) : target && list.open(target)">详情</a-button>
          <slot name="related" :target="target" :targets="list.targets" :blocked="blocked" :reload="load" />
          <a-button
            v-if="requisition && canTransfer(kind, user)"
            :disabled="blocked || !['APPROVED', 'FINANCED'].includes(target?.status || '')"
            @click="target && transfer(target)"
          >
            转采购单
          </a-button>
          <a-button v-if="can('add')" :disabled="!canCreate || !target || blocked" @click="target && editor?.start(target, true)">复制新增</a-button>
          <a-button v-if="kind === 'productionOrder' && can('add') && can('import') && can('sandboxImport') && view('status') && view('orderNo')"
            v-privilege="'order:productionorder:sandboxImport'" :disabled="!canCreate || blocked || !target || !['APPROVED','FINANCED','CLOSED'].includes(target.status || '')"
            @click="target && editor?.start(target, true, undefined, true)">模拟 ERP 下载</a-button>
          <span v-for="pair in operations.primary" :key="pair[0]" class="workflow-action">
            <a-button
              v-for="op in pair"
              :key="op"
              :class="{ 'inactive-action': op !== (pair.find(enabled) || pair[0]) }"
              :danger="op === 'reject'"
              :disabled="blocked || !enabled(op)"
              @click="target && act(target, op)"
              >{{ actions[op] }}</a-button
            >
          </span>
          <span v-if="operations.more.length || $slots.more" class="order-more" @keydown.esc="moreOpen = false">
            <a-popover
              v-model:open="moreOpen"
              placement="bottom"
              trigger="click"
              :force-render="true"
              :get-popup-container="actionHost"
            >
              <a-button data-ignore-buttons :aria-expanded="moreOpen">更多<DownOutlined /></a-button>
              <template #content>
                <div class="order-more-actions" @click.capture="closeActions">
                  <slot name="more" :target="target" :targets="list.targets" :blocked="blocked" :reload="load" />
                  <a-button
                    v-for="op in operations.more"
                    :key="op"
                    :danger="['cancel', 'delete'].includes(op)"
                    :disabled="blocked || !enabled(op)"
                    @click="target && act(target, op)"
                    >{{ actions[op] }}</a-button
                  >
                </div>
              </template>
            </a-popover>
          </span>
          <a-button v-if="user.hasPermission('support:dataChangeLog:query')" :disabled="blocked || !target" @click="history">变更记录</a-button>
          <a-button v-if="approval.visible()" :disabled="blocked || !target || !!editor?.open" @click="approvalPanel?.showModal(target)">审批记录</a-button>
          <a-button v-if="can('import') && canImport" v-privilege="meta.perm + ':import'" :disabled="blocked" @click="importer?.open()"
            >导入</a-button
          >
          <a-button
            v-if="can('export')"
            v-privilege="meta.perm + ':export'"
            :disabled="blocked || failed || !applied"
            :loading="exporting"
            @click="exportRows"
            >导出</a-button
          >

          <CompanyTools :targets="list.targets" ref="companyTools" :module="props.kind" :columns="columns" :rows="rows" inline-values @changed="load" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="user.permissionsReady"
            :key="availableKeys"
            :table-id="meta.tableId"
            :model-value="columns"
            :refresh="load"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="!failed && creation.hint" class="create-hint" :message="creation.hint" type="info" show-icon />
      <a-alert v-if="failed" message="加载失败，请刷新重试" type="error" show-icon />
      <RecordTable
        v-else
        v-bind="list.table"
        :query="query"
        @query-change="search"
        :columns="personalListColumns"
        :loading="loading"
        :data-source="rows"
        :pagination="false"
        size="small"
        bordered
        row-key="id"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, text, record }">
          <template v-if="column.dataIndex === 'orderNo'"
            ><a @click.stop="list.open(record)">{{ text }}</a></template
          >
          <a-tag
            v-else-if="column.dataIndex === 'adjustmentStatus' && text"
            :color="text === 'PENDING' ? 'gold' : text === 'ACCEPTED' ? 'success' : 'error'"
            >{{ text === 'PENDING' ? '待审批' : text === 'ACCEPTED' ? '已通过' : '已驳回' }}</a-tag
          >
          <template v-else-if="column.dataIndex === 'requestType'">{{ requestName(text) }}</template>
          <a-tag v-else-if="column.dataIndex === 'status'" :color="statusColor[text]">{{ statusNames[text] }}</a-tag>
          <template v-else-if="['totalQty', 'totalAmount', 'localAmount', 'actualTaxRate'].includes(column.dataIndex)">{{
            displayDecimal(text)
          }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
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
          @change="page"
        />
      </div>
    </a-card>
    <OrderForm ref="editor" :kind="kind" :navigation="list.navigation" @saved="reloadOrder(editor?.activeId)" @action="act" @transfer="transfer" />
    <OrderForm v-if="requisition" ref="purchaseEditor" :kind="transferKinds(kind).target" @saved="reloadOrder(target?.id)" />
    <ExcelImport
      v-if="can('import') && canImport"
      ref="importer"
      :title="meta.title + '导入'"
      :columns="importFields"
      :api="api.importer"
      @success="search"
    />
    <ApprovalPanel v-if="approval.visible()" ref="approvalPanel" :kind="kind" @reload-list="search" />
    <a-modal v-model:open="historyOpen" title="变更记录 · 最近 100 次操作" :footer="null">
      <a-list :data-source="events" :pagination="false" size="small">
        <template #renderItem="{ item }"
          ><a-list-item>{{ item.operation }} &nbsp; {{ item.time }}</a-list-item></template
        >
      </a-list>
    </a-modal>
    <a-modal
      v-if="command"
      :open="commandOpen"
      :after-close="clearCommand"
      :title="actions[command.op] + meta.title"
      :confirm-loading="busy"
      :ok-button-props="{ danger: command?.op === 'delete' }"
      @cancel="!busy && (commandOpen = false)"
      @ok="execute"
    >
      <p>确认{{ actions[command.op] }} {{ (view('orderNo') && command.row.orderNo) || '当前单据' }}？</p>
      <a-textarea v-if="command?.op === 'reject'" v-model:value="reason" :maxlength="500" placeholder="请填写拒绝原因" :rows="3" />
    </a-modal>
  </div>
  <a-result v-else status="403" title="请检查单据查询权限" />
</template>
<script setup lang="ts">
  import { canReadItem } from '/@/api/business/product/item/item-model';
  import { canReadPairs } from './components/production-item';
  import { orderCreationAccess } from './components/creation-access';
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useOrderColumns } from '/@/components/business/order/reference-columns';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { ref, reactive, computed, onMounted, watch } from 'vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import { canReference } from '/@/components/business/partner/reference';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import type { Id } from '/@/types/id';
  import { message } from 'ant-design-vue';
  import { PlusOutlined, SearchOutlined, ReloadOutlined, UpOutlined, DownOutlined } from '@ant-design/icons-vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import {
    actions,
    workflow,
    purchaseActionAllowed,
    isFabric,
    isRequisition,
    orderApi,
    kinds,
    lineKeys,
    orderImportColumns,
    type Kind,
    type Order,
  } from '/@/api/business/order/order-api';
  import { canTransfer, transferKinds } from '/@/components/business/order/components/requisition-transfer';
  import { groupWorkflowButtons, workflowButtons } from './components/workflow-buttons';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { ORDER_REQUEST_TYPE_ENUM } from '/@/constants/business/order/requisition-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { approvalAccess } from '/@/api/business/tasks/tasks-model';
  import ApprovalPanel from '/@/views/business/tasks/components/approval-panel.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import OrderForm from '/@/components/business/order/form.vue';
  const props = defineProps<{ kind: Kind }>();
  const { searchable, activeCount, filters, schema } = provideDesign(props.kind, true);
  const extraOpen = ref(false);
  const user = useUserStore(),
    meta = kinds[props.kind],
    api = orderApi(props.kind);
  const can = (op: string) => user.hasPermission(meta.perm + ':' + op);
  const approval = approvalAccess(user, props.kind);
  const approvalPanel = ref<InstanceType<typeof ApprovalPanel>>();
  const production = props.kind === 'productionOrder';
  const requisition = isRequisition(props.kind);
  const { transitions, statusNames } = workflow(props.kind);
  const requestName = (value: keyof typeof ORDER_REQUEST_TYPE_ENUM) => ORDER_REQUEST_TYPE_ENUM[value]?.desc || '—';
  const more = ref(false),
    deliveryDates = ref<[string, string] | null>(),
    partyLabel = ref('');
  const lineView = (key: string) => user.canViewField(props.kind, 'lines') && user.canViewField(props.kind + 'Line', key);
  const view = (key: string) => user.canViewField(props.kind, key);
  const createField = (key: string) => {
    const res = (lineKeys as readonly string[]).includes(key) ? props.kind + 'Line' : props.kind;
    return user.canViewField(res, key) && user.canEditField(res + 'Create', key);
  };
  const [archivePerm, archiveResource] = production
    ? ['product:item', 'productItem']
    : isFabric(props.kind)
    ? ['material:item', 'materialItem']
    : ['material:accessory', 'materialAccessory'];
  const partyAccess = computed(() =>
    production ? user.hasPermission('customer:archive:query') && user.canViewField('customer', 'name') : canReference('supplier')
  );
  const canSelectParty = computed(() => view('partyId') && partyAccess.value);
  const canReadArchive = computed(
    () => user.hasPermission(archivePerm + ':query') && ['code', 'name'].every((key) => user.canViewField(archiveResource, key))
  );
  const numberHint = computed(() =>
    [
      view('orderNo') && '单据编号',
      view('externalNo') && '外部单号',
      ...(production
        ? [view('difficulty') && '难度', view('priority') && '优先级', view('wave') && '波段']
        : [view('onlineOrderNo') && '网购订单号', view('purchaseSeason') && '季节', view('purchaseWave') && '波段']),
    ]
      .filter(Boolean)
      .join(' / ')
  );
  const itemHint = computed(() =>
    !canReadArchive.value || !lineView('itemId')
      ? ''
      : [lineView('itemCode') && (production ? '款号' : '物料编码'), lineView('itemName') && (production ? '款名' : '名称')]
          .filter(Boolean)
          .join(' / ')
  );
  const colorHint = computed(() =>
    [
      lineView('color') && '颜色',
      lineView('colorCode') && '色号',
      production && lineView('customerColor') && '客户颜色',
      production && lineView('colorNameEn') && '英文颜色',
      lineView(production ? 'customerColorCode' : 'supplierColorCode') && (production ? '客户色号' : '供应商色号'),
    ]
      .filter(Boolean)
      .join(' / ')
  );
  const creation = computed(() => orderCreationAccess({
    production, requisition, canAdd: can('add') && user.permissionsReady,
    archive: canReadArchive.value, party: canSelectParty.value, canListItem: !!itemHint.value, createField,
    stage: !production || canReadItem(user),
    pairs: !production || canReadPairs((resource, field) => user.canViewField(resource, field)),
  }));
  const canImport = computed(() => creation.value.importable);
  const canCreate = computed(() => creation.value.copyable);
  function startNew() {
    if (!blocked.value && creation.value.manual) editor.value?.start();
  }
  const importFields = computed(() => orderImportColumns(props.kind).filter((c) => c.field === 'groupKey' || createField(c.field)));
  const statusColor: Record<string, string> = { DRAFT: 'gold', SUBMITTED: 'gold', APPROVED: 'processing', FINANCED: 'success', CLOSED: 'default', CANCELLED: 'error' };
  const rows = ref<Order[]>([]),
    total = ref(0),
    loading = ref(false),
    failed = ref(false),
    busy = ref(false);
  const purchaseEditor = ref<InstanceType<typeof OrderForm>>();
  const blocked = computed(() => busy.value || loading.value || !!purchaseEditor.value?.open);
  async function transfer(row: Order) {
    if (blocked.value || !requisition || !row.id || !['APPROVED', 'FINANCED'].includes(row.status || '') || !canTransfer(props.kind, user)) return;
    const session = captureSession();
    if (editor.value?.open && !(await editor.value.leave())) return;
    if (isCurrentSession(session) && !blocked.value) purchaseEditor.value?.startTransfer(row.id);
  }
  const query = reactive({
      extensionFilter: undefined as string | undefined,
      pageNum: 1,
      pageSize: PAGE_SIZE,
      copiedToMe: false,
      keyword: '',
      status: '',
      requestType: undefined as Order['requestType'],
      po: '',
      color: '',
      itemKeyword: '',
      partyId: undefined as Id | undefined,
      ...({} as HeaderQuery),
    }),
    dates = ref<[string, string] | null>();
  const baseFilters=computed(()=>{
    const result:Record<string,string>={};
    if(view('status') && query.status) result.status=query.status;
    if(view('orderNo') && query.keyword) result.keyword=query.keyword;
    if(requisition && view('requestType') && query.requestType) result.requestType=query.requestType;
    if(lineView('po') && query.po) result.po=query.po;
    if(view('orderDate') && dates.value) [result.beginDate,result.endDate]=dates.value;
    return result;
  });
  function applyDefaults(base:Record<string,string>){
    query.status=view('status') && Object.hasOwn(statusNames,base.status) ? base.status : '';
    query.requestType=requisition && view('requestType') && Object.hasOwn(ORDER_REQUEST_TYPE_ENUM,base.requestType)
      ? base.requestType as Order['requestType'] : undefined;
    query.keyword=view('orderNo') ? base.keyword || '' : '';
    query.po=lineView('po') ? base.po || '' : '';
    dates.value=view('orderDate') && base.beginDate && base.endDate ? [base.beginDate,base.endDate] : null;
    search();
  }
  const applied = ref<object>();
  const exporting = ref(false);
  const editor = ref<InstanceType<typeof OrderForm>>(),
    importer = ref<{ open: () => void }>();
  const list = useRecordList<Order>(() => rows.value, {
    disabled: () => blocked.value,
    open: (r) => editor.value?.start(r),
    isOpen: () => !!editor.value?.open,
    beforeLeave: async () => {
      if (editor.value?.open && !(await editor.value.leave())) return false;
      await savingRefresh;
      return true;
    },
  });
  const target = computed(() => (list.selected.length ? list.single : list.current));
  import { useUsageLink } from '/@/components/business/product/usage-link';
  useUsageLink(props.kind, () => loading.value, async (id) => {
    if (blocked.value || editor.value?.open || !editor.value || !can('query')) return false;
    list.clear();
    list.locate(id);
    await editor.value.start({ id });
  });
  // 勾选状态只影响可用性，不能让工具栏新增一行把双击的第二次点击挤到表头。
  const operations = computed(() => groupWorkflowButtons(workflowButtons(transitions, can, view, () => user.canEditField(props.kind, 'reason'))));
  const allowedActions = (row?: Order) =>
    !row || !view('status') || row.adjustmentStatus === 'PENDING'
      ? []
      : (transitions[row.status || ''] || []).filter((op) => can(op) && purchaseActionAllowed(op, row, view) && (op !== 'reject' || user.canEditField(props.kind, 'reason')));
  const enabledOperations = computed(() => allowedActions(target.value));
  const enabled = (op: string) => enabledOperations.value.includes(op);
  const moreOpen = ref(false);
  // 让公司按钮设置仍能识别、改名和隐藏浮层中的原操作。
  const actionHost = (trigger: HTMLElement) => trigger.parentElement ?? document.body;
  function closeActions(event: MouseEvent) {
    // 子按钮启动加载时会立即禁用，在捕获阶段识别原本可执行的操作。
    if (event.target instanceof Element && event.target.closest('button:not(:disabled)')) moreOpen.value = false;
  }
  const fields = [
    ['orderNo', '单据编号', 210],
    ['status', '状态', 112],
    ...(requisition ? ([['requestType', '申购类型', 120]] as const) : []),
    ['partyName', production ? '客户' : requisition ? '建议供应商' : '供应商', 210, 'partyId'],
    ['poSummary', 'PO', 145],
    ['orderType', production ? '订单类型' : '采购类型', 115],
    ['itemSummary', production ? '款号' : '物料编码', 175],
    ...(production
      ? ([
          ['orderClass', '订单类别', 125],
          ['periodName', '周期方案', 125],
          ['sizeUnit', '尺寸单位', 106],
          ['plannedOfflineDate', '最晚下线日期', 146],
          ['adjustmentStatus', '调整状态', 105],
          ['customerStyle', '客户款号', 135],
          ['exFactoryDate', '出厂日期', 125],
          ['merchandiserName', '生产跟单', 130, 'merchandiserId'],
          ['salesmanName', '业务员', 120, 'salesmanId'],
        ] as const)
      : ([
          ['deliveryType', '交货方式', 115],
          ['payType', '付款方式', 140],
          ['paymentStages', '付款期数', 110],
          ['onlineOrderNo', '网购订单号', 140],
        ] as const)),
    ['orderDate', '开单日期', 135],
    ['deliveryDate', '交货日期', 135],
    ['totalQty', '数量', 115],
    ['totalAmount', '金额', 140],
    ['currencyName', '币种', 100, 'currencyId'],
    ['localAmount', '本币金额', 140],
    ['externalNo', '外部单号', 170],
    ['companyName', '公司', 200, 'companyId'],
    ['ownerName', '经办人', 125, 'ownerId'],
    ...(production
      ? ([
          ['shipDate', '发货日期', 130],
          ['extendedDate', '延期交货日期', 155],
          ['cycleDays', '生产周期（天）', 155],
          ['difficulty', '生产难度', 125],
          ['priority', '优先级', 110],
          ['wave', '波段', 120],
        ] as const)
      : ([
          ['purchaseSeason', '采购季节', 125],
          ['purchaseWave', '采购波段', 125],
          ['cutDate', '开裁日期', 130],
          ['payDate', '付款日期', 130],
          ['actualTaxRate', '实收税点（%）', 140],
        ] as const)),
    ['reason', '拒绝原因', 210, 'reason'],
    ['remark', '备注', 220, 'remark'],
    ['approvedByName', '审核人', 125, 'approvedBy'],
    ...(!production && !requisition ? ([['recheckedAt', '复审时间', 175], ['factoryFinancedAt', '工厂财审时间', 175]] as const) : []),
    ['financeByName', '财审人', 125, 'financeBy'],
    ['createByName', '创建人', 130, 'createBy'],
    ['createTime', '创建时间', 175],
    ['updateByName', '更新人', 130, 'updateBy'],
    ['updateTime', '更新时间', 175],
  ] as const;
  function columnVisible(key: string, source?: string) {
    if (requisition && ['orderType', 'payType', 'paymentStages', 'onlineOrderNo', 'payDate', 'actualTaxRate'].includes(key))
      return false;
    if (!view(source || key)) return false;
    if (key === 'partyName') return partyAccess.value;
    if (key === 'itemSummary') return canReadArchive.value && lineView('itemId') && lineView('itemCode');
    if (key === 'poSummary') return lineView('po');
    if (key === 'currencyName') return user.hasPermission('basic:currency:query') && user.canViewField('basicCurrency', 'name');
    if (key === 'companyName') return user.hasPermission('basic:company:query') && user.canViewField('basicCompany', 'name');
    if (['ownerName', 'merchandiserName', 'salesmanName'].includes(key))
      return user.hasPermission('system:user:query') && user.canViewField('systemUser', 'realName');
    return true;
  }
  const allowed = computed(() =>
    fields
      .filter(([key, , , source]) => columnVisible(key, source))
      .map(([dataIndex, title, width, source]) => ({
        dataIndex,
        title,
        width,
        ellipsis: true,
        headerQuery:
          !source &&
          ![
            'itemSummary',
            'poSummary',
            'adjustmentStatus',
            'customerStyle',
            'deliveryType',
            'payType',
            'cutDate',
            'payDate',
            'actualTaxRate',
          ].includes(dataIndex),
      }))
  );
  const columns = ref([...allowed.value]);
  function dropHiddenHeaders() {
    const active = new Set<string>(columns.value.filter((c) => c.headerQuery).map((c) => c.dataIndex));
    let changed = false;
    if (query.headerFilters?.some((f) => !active.has(f.field))) {
      query.headerFilters = query.headerFilters.filter((f) => active.has(f.field));
      changed = true;
    }
    if (query.headerSort && !active.has(query.headerSort.field)) {
      query.headerSort = undefined;
      changed = true;
    }
    return changed;
  }
  function setColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (c) => allowed.value.some((a) => a.dataIndex === c.dataIndex));
    if (dropHiddenHeaders()) search();
  }
  const availableKeys = computed(() => allowed.value.map((c) => c.dataIndex).join(','));
  function pickParty(row?: { id: Id; name: string }) {
    query.partyId = row?.id;
    partyLabel.value = row?.name || '';
  }
  watch([availableKeys, numberHint, itemHint, colorHint, canSelectParty, () => can('query'), () => user.permissionsReady], ([keys], [previous]) => {
    if (keys !== previous) columns.value = [...allowed.value];
    rows.value = [];
    total.value = 0;
    applied.value = undefined;
    historyOpen.value = commandOpen.value = false;
    generation++;
    reset();
  });
  watch(PAGE_SIZE_OPTIONS, () => {
    query.pageSize = PAGE_SIZE;
    search();
  });
  let generation = 0;
  watch(() => schema.value?.revision, (revision, prior) => {
    if (prior !== undefined && revision !== undefined && prior !== revision) search();
  });
  let savingRefresh: Promise<void> | undefined;
  async function reloadOrder(id?: Id) {
    const request = list.refreshAfterSave(load, id);
    savingRefresh = request;
    try {
      await request;
    } finally {
      if (savingRefresh === request) savingRefresh = undefined;
    }
  }
  defineExpose({ reloadOrder });
  async function load() {
    if (!can('query') || !user.permissionsReady) return;
    const token = ++generation,
      session = captureSession();
    loading.value = true;
    failed.value = false;
    // 查询和导出共享本次请求快照，筛选控件后续输入不能改写已查询的列条件。
    const params = {
      ...query,
      copiedToMe: approval.visible() && query.copiedToMe ? true : undefined,
      keyword: numberHint.value ? query.keyword : undefined,
      requestType: requisition && view('requestType') ? query.requestType : undefined,
      status: view('status') ? query.status : undefined,
      po: lineView('po') ? query.po : undefined,
      itemKeyword: itemHint.value ? query.itemKeyword : undefined,
      color: more.value && colorHint.value ? query.color : undefined,
      partyId: more.value && canSelectParty.value ? query.partyId : undefined,
      beginDate: view('orderDate') ? dates.value?.[0] : undefined,
      endDate: view('orderDate') ? dates.value?.[1] : undefined,
      deliveryBeginDate: more.value && view('deliveryDate') ? deliveryDates.value?.[0] : undefined,
      deliveryEndDate: more.value && view('deliveryDate') ? deliveryDates.value?.[1] : undefined,
      headerFilters: query.headerFilters?.map((f) => ({ ...f })),
      headerSort: query.headerSort ? { ...query.headerSort } : undefined,
    };
    try {
      const { data } = await api.page(params);
      if (token !== generation || !isCurrentSession(session)) return;
      rows.value = data.list || [];
      total.value = Number(data.total);
      applied.value = params;
      if (!rows.value.length && query.pageNum > 1) {
        query.pageNum--;
        await load();
      }
    } catch {
      if (token === generation) {
        rows.value = [];
        total.value = 0;
        applied.value = undefined;
        failed.value = true;
      }
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  function search() {
    query.pageNum = 1;
    list.clear();
    void load();
  }
  function changeRange(target: typeof dates) {
    return (_dates: unknown, values?: (string | null)[] | null) => {
      target.value = values?.[0] && values[1] ? [values[0], values[1]] : undefined;
      search();
    };
  }
  const changeOrderDate = changeRange(dates);
  const changeDeliveryDate = changeRange(deliveryDates);
  function clearMore() {
    query.color = '';
    query.partyId = undefined;
    deliveryDates.value = undefined;
    partyLabel.value = '';
  }
  function toggleMore() {
    more.value = !more.value;
    if (more.value) return;
    clearMore();
    search();
  }
  function reset() {
    filters.value = {};
    extraOpen.value = false;
    more.value = false;
    clearMore();
    Object.assign(query, {
      copiedToMe: false,
      requestType: undefined,
      status: '',
      keyword: '',
      po: '',
      itemKeyword: '',
      headerFilters: undefined,
      headerSort: undefined,
    });
    dates.value = undefined;
    search();
  }
  async function exportRows() {
    if (blocked.value || failed.value || !can('query') || !can('export') || exporting.value || !applied.value) return;
    exporting.value = true;
    try {
      await api.exportRows(applied.value);
    } finally {
      exporting.value = false;
    }
  }
  function page(n: number, size: number) {
    query.pageNum = n;
    query.pageSize = size;
    list.clear();
    void load();
  }
  const commandOpen = ref(false),
    command = ref<{ op: string; row: Order }>(),
    reason = ref('');
  let actionSession: ReturnType<typeof captureSession>;
  function act(row: Order, op: string) {
    if (blocked.value || !can('query') || !allowedActions(row).includes(op)) return;
    actionSession = captureSession();
    reason.value = '';
    command.value = { row, op };
    commandOpen.value = true;
  }
  // 关闭动画结束后再清空标题、单号和原因。
  function clearCommand() {
    if (commandOpen.value) return;
    command.value = undefined;
    reason.value = '';
  }
  const historyOpen = ref(false),
    events = ref<{ time: string; operation: string }[]>([]);
  async function history() {
    const id = target.value?.id;
    if (!id || blocked.value || !can('query') || !user.hasPermission('support:dataChangeLog:query')) return;
    const session = captureSession(),
      token = generation;
    const { data } = await api.history(id);
    if (token === generation && target.value?.id === id && isCurrentSession(session) && user.hasPermission('support:dataChangeLog:query')) {
      events.value = data;
      historyOpen.value = true;
    }
  }
  async function execute() {
    if (busy.value || !commandOpen.value || !command.value) return;
    const { op, row } = command.value;
    const session = actionSession;
    if (!isCurrentSession(session) || !can('query') || !allowedActions(row).includes(op)) return;
    if (op === 'reject' && !reason.value.trim()) return message.warning('请填写拒绝原因');
    busy.value = true;
    try {
      await api.action(op, row, op === 'reject' ? reason.value : undefined);
      if (!isCurrentSession(session)) return;
      message.success(actions[op] + '成功');
      commandOpen.value = false;
      editor.value?.close();
      list.clear();
      await load();
    } catch {
      // 接口层已展示具体原因，确认窗不应残留并误触第二次提交。
      if (isCurrentSession(session)) commandOpen.value = false;
    } finally {
      busy.value = false;
    }
  }
  onMounted(() => {
    if (can('query')) void load();
  });
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => [...(companyTools.value?.arranged ?? columns.value), ...partyFields.value, ...companyFields.value, ...currencyFields.value],
  );
  const shownHeader = (key: string, source: string) => can('query') && !!schema.value && columnVisible(key, source) &&
    referenceVisible(key);
  const partyFields = useOrderColumns<Order>({
    source: production ? 'customer' : 'partnerSupplier', label: production ? '客户' : requisition ? '建议供应商' : '供应商',
    slot: 'party', view: 'list', rows: () => rows.value, id: row => row.partyId,
    enabled: () => shownHeader('partyName', 'partyId'),
  });
  const companyFields = useOrderColumns<Order>({
    source: 'basicCompany', label: '公司', slot: 'company', view: 'list', rows: () => rows.value, id: row => row.companyId,
    enabled: () => shownHeader('companyName', 'companyId'),
  });
  const currencyFields = useOrderColumns<Order>({
    source: 'basicCurrency', label: '币种', slot: 'currency', view: 'list', rows: () => rows.value, id: row => row.currencyId,
    enabled: () => shownHeader('currencyName', 'currencyId'),
  });
</script>
<style scoped>
  .create-hint {
    margin-bottom: 8px;
    overflow-wrap: anywhere;
  }
  .order-list {
    min-width: 0;
    container-type: inline-size;
  }
  .query-form-item :deep(.ant-picker-range) {
    max-width: min(254px, 100%);
    min-width: 0;
  }
  .order-list :deep(.ant-radio-group) {
    display: flex;
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .workflow-action {
    display: inline-grid;
  }
  .workflow-action > button {
    grid-area: 1 / 1;
  }
  .workflow-action > .inactive-action {
    visibility: hidden;
  }
  .workflow-action:has(.company-target) {
    display: contents;
  }
  .workflow-action > .inactive-action.company-target {
    visibility: visible;
  }
  .workflow-action:not(:has(button:not(.company-hidden))),
  .order-more:has(.order-more-actions):not(:has(.order-more-actions button:not(.company-hidden))) {
    display: none;
  }
  .order-more-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    width: min(376px, calc(100vw - 64px));
    max-height: min(420px, 55dvh);
    overflow: auto;
  }
  .order-more-actions :deep(.ant-btn) {
    height: auto;
    min-height: 32px;
    white-space: normal;
    overflow-wrap: anywhere;
  }
</style>
