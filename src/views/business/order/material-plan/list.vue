<template>
  <section v-if="canQuery" class="plan" :class="{ 'show-detail': details && orders.current }">
    <a-form class="query-form" :disabled="busy" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="query.orderId" class="query-form-item">
          <a-button @click="clearSource">返回全部订单</a-button>
        </a-form-item>
        <a-form-item v-else-if="canOrderNo" class="query-form-item" label="生产单号">
          <a-input v-model:value.trim="query.keyword" :maxlength="120" placeholder="输入单号查询" allow-clear />
        </a-form-item>
        <a-form-item v-if="canPO" class="query-form-item" label="PO">
          <a-input v-model:value.trim="query.po" :maxlength="120" placeholder="输入 PO" allow-clear />
        </a-form-item>
        <a-form-item v-if="canType" class="query-form-item">
          <a-radio-group v-model:value="materialType" button-style="solid" @change="reload">
            <a-radio-button value="all">全部物料</a-radio-button>
            <a-radio-button :value="false">面料</a-radio-button>
            <a-radio-button :value="true">辅料</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
          </a-space>
        </a-form-item>
      <a-form-item class="query-form-item"><QuickFilter module="materialPlan" :value="extensionFilter" @apply="value => { extensionFilter = value; search(); }" /></a-form-item>
        </a-row>
    </a-form>
    <a-alert v-if="failed" type="error" message="物料计划加载失败，请重新查询" show-icon />
    <div v-else class="workspace">
      <a-card class="orders" size="small" :bordered="false">
        <div class="table-btn-block">
          <div class="table-operate-block">
            <strong>生产订单</strong>
            <small>已审核</small>

          <CompanyTools ref="companyTools" module="materialPlan" :columns="columns" :rows="rows" />
        </div>
          <div class="table-setting-block">
            <TableOperator
              :key="accessKey"
              :table-id="TABLE_ID_CONST.BUSINESS.MATERIAL_PLAN_ORDER"
              :model-value="columns"
              :show-fullscreen="false"
              :refresh="reload"
              @update:model-value="setColumns"
            />
          </div>
        </div>
        <RecordTable
          v-if="(companyTools?.arranged ?? columns).length"
          :custom-row="orderRow"
          :query="query"
          :columns="companyTools?.arranged ?? columns"
          :loading="loading"
          :data-source="rows"
          row-key="id"
          :pagination="false"
          size="small"
          bordered
          @query-change="search"
        >
          <template #emptyText>{{ query.orderId ? '未找到可用的来源订单，请返回全部订单查询' : '没有符合条件的已审核订单' }}</template>
        </RecordTable>
        <a-empty v-else description="请检查生产单号或交期查看权限及列设置" />
        <div class="query-table-page">
          <a-pagination
            :current="query.pageNum"
            :page-size="query.pageSize"
            :disabled="busy"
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
      <a-card class="demand" size="small" :bordered="false">
        <div class="table-btn-block">
          <div class="table-operate-block">
            <a-button class="back" :disabled="busy" @click="details = false"><LeftOutlined />选单</a-button>
            <strong>{{ (canOrderNo && orders.current?.orderNo) || '订单物料' }}</strong>
            <small v-if="canDate && orders.current?.deliveryDate">交货 {{ orders.current.deliveryDate }}</small>
            <a-tag v-if="review.required === false">计划免审</a-tag>
            <a-tag v-if="review.approved === true" color="green">计划已审核</a-tag>
            <a-tag v-else-if="review.partial" color="blue">计划部分审核</a-tag>
            <a-tag v-else-if="review.required === true" color="orange">{{ review.approved === false ? '计划待审核' : '计划需审核' }}</a-tag>
            <a-tag v-if="review.confirm && review.required">审核前须确认备料</a-tag>
            <a-button
              v-if="review.action"
              :disabled="busy || loading || fetchingLines"
              :loading="submitting"
              :danger="review.action === 'unapprove'"
              @click="openReview()"
            >{{ reviewTitle[review.action] }}</a-button
            >
          </div>
        </div>
        <SourceFields v-if="orders.current" module="materialPlan" :id="orders.current.id" />
        <PlanDemand
          v-if="orders.current && canLines"
          :key="orders.current.id"
          :lines="orders.current.lines || []"
          :loading="loading || fetchingLines || !!command || submitting"
          :transfer-warning="review.transferWarning"
          :order="orders.current"
          :review="review"
          :refresh="reload"
          @review="openReview"
          @busy="setBusy"
          @saved="afterSave"
        />
        <a-empty
          v-else
          :description="!canLines ? '请检查计划明细、生产明细与订单 BOM 查看权限' : loading ? '正在查询订单…' : '请选择一张生产订单查看物料计划'"
        />
      </a-card>
    </div>
    <a-modal
      v-if="command && permitted(command)"
      open
      :title="reviewTitle[command.action]"
      :confirm-loading="submitting"
      :ok-button-props="{ danger: command.action.startsWith('un') }"
      @cancel="!submitting && (command = undefined)"
      @ok="submitReview"
    >
      <p v-if="command.rows">对生产单「{{ orders.current?.orderNo }}」选中的 {{ command.rows.length }} 条需求执行「{{ reviewTitle[command.action] }}」？</p>
      <template v-else>
        <p>确认{{ command.action === 'approve' ? '审核' : '撤审' }}生产单「{{ orders.current?.orderNo }}」的整张物料计划？</p>
        <p>操作范围包括未勾选和被筛选隐藏的需求。</p>
      </template>
      <p v-if="command.action === 'approve'">系统会按公司配置依次抵扣库存、在途量，再按未覆盖量生成采购单。任一步失败将一并撤回本次审核。</p>
      <p v-else-if="command.action === 'confirm'">确认备料后仍需审核，确认本身不占用库存和在途量。</p>
      <p v-else-if="command.action === 'reserve'">按公司启用的抵扣规则，先匹配可用库存，再匹配在途余量。仅对匹配成功的数量生成抵扣单，按配置审核。剩余需求可继续办理，本次不会生成采购单。</p>
      <p v-else>请先释放申购、采购、物料加工、领料、库存及在途抵扣的有效占用。</p>
    </a-modal>
  </section>
  <a-result v-else status="403" title="请检查物料计划与生产订单查询权，以及单号和生产状态查看权" />
</template>
<script setup lang="ts">
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import SourceFields from '/@/components/business/design/source-fields.vue';
  import { computed, defineAsyncComponent, ref, reactive, watch, onMounted, onBeforeUnmount, onActivated, onDeactivated, shallowRef } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { message } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, LeftOutlined } from '@ant-design/icons-vue';
  import { queryPlan, reviewPlan } from '/@/api/business/order/material-plan/material-plan-api';
  import { planReview, selectedForReview, type PlanAction, type PlanLine, type PlanOrder, type PlanQuery, type PlanSelection } from '/@/api/business/order/material-plan/material-plan-model';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import PlanDemand from './components/plan-demand.vue';

  const CompanyTools = defineAsyncComponent(() => import('/@/components/business/design/company-tools.vue'));
  const companyTools = shallowRef<InstanceType<typeof CompanyTools>>();
  const extensionFilter = ref<string>();
  const dynamicParams = () => extensionFilter.value ? { extensionFilter: extensionFilter.value } : {};
  const user = useUserStore();
  const canOrderNo = computed(() => user.canViewField('materialPlan', 'orderNo') && user.canViewField('productionOrder', 'orderNo'));
  const canQuery = computed(
    () =>
      canOrderNo.value &&
      user.hasPermission('order:materialplan:query') &&
      user.hasPermission('order:productionorder:query') &&
      user.canViewField('productionOrder', 'status')
  );
  const canDate = computed(() => user.canViewField('materialPlan', 'deliveryDate') && user.canViewField('productionOrder', 'deliveryDate'));
  const canLines = computed(
    () =>
      user.canViewField('materialPlan', 'lines') &&
      user.canViewField('productionOrder', 'lines') &&
      user.canViewField('productionOrder', 'productionBom') &&
      user.canViewField('materialPlanLine', 'itemId') &&
      user.canViewField('productionOrderLine', 'itemId') &&
      ['itemId', 'materialId', 'po', 'styleColor', 'styleSize'].every((key) => user.canViewField('productionOrderBom', key)) &&
      user.hasPermission('product:item:query') &&
      ['code', 'name'].every((key) => user.canViewField('productItem', key))
  );
  const canPO = computed(() => canLines.value && user.canViewField('materialPlanLine', 'po') && user.canViewField('productionOrderLine', 'po'));
  const canType = computed(
    () => canLines.value && user.canViewField('materialPlanLine', 'accessoryFlag') && user.canViewField('productionOrderBom', 'accessoryFlag')
  );
  const allowed = computed(() => [
    ...(canOrderNo.value ? [{ dataIndex: 'orderNo', title: '生产单号', width: 200, ellipsis: true }] : []),
    ...(canDate.value ? [{ dataIndex: 'deliveryDate', title: '交货日期', width: 135, ellipsis: true }] : []),
  ]);
  const accessKey = computed(() => allowed.value.map((c) => c.dataIndex).join(','));
  const columns = ref([...allowed.value]);
  const query = reactive<PlanQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const materialType = computed<boolean | 'all'>({
    get: () => query.accessoryFlag ?? 'all',
    set: (value) => (query.accessoryFlag = value === 'all' ? undefined : value),
  });
  const total = ref(0),
    rows = ref<PlanOrder[]>([]);
  const loading = ref(false),
    failed = ref(false),
    editing = ref(false),
    submitting = ref(false),
    details = ref(false);
  type Command = { action: PlanAction; id: PlanOrder['id']; version: number; session: ReturnType<typeof captureSession>; rows?: PlanSelection[] };
  const command = shallowRef<Command>();
  const busy = computed(() => editing.value || !!command.value || submitting.value);
  function setBusy(value: boolean) {
    editing.value = value;
    // 右侧录单面板展开后，停靠区会缩窄，继续显示当前物料而不是回到选单页。
    if (value) details.value = true;
  }
  const orders = useRecordList(() => rows.value, {
    disabled: () => loading.value || busy.value,
    open: () => {
      details.value = true;
    },
  });
  const reviewTitle = { approve: '审核计划', unapprove: '撤审计划', confirm: '确认备料', unconfirm: '取消确认备料', reserve: '匹配余料' };
  const review = computed(() => planReview(canQuery.value ? orders.current : undefined, user, canLines.value));
  function permitted(target: Command) {
    return target.rows ? review.value.rowActions.includes(target.action) : review.value.action === target.action;
  }
  function openReview(action: PlanAction | undefined = review.value.action, lines?: PlanLine[]) {
    const order = orders.current;
    if (!active || busy.value || loading.value || fetchingLines.value || !action || order?.version == null) return;
    const rows = lines && selectedForReview(order, action, lines);
    if (lines && (!rows || !review.value.rowActions.includes(action))) return;
    command.value = { action, id: order.id, version: order.version, session: captureSession(), rows };
  }
  async function submitReview() {
    const target = command.value;
    if (!target || submitting.value) return;
    const { id, version, session, action } = target;
    const order = orders.current;
    if (
      !active ||
      loading.value ||
      fetchingLines.value ||
      editing.value ||
      !isCurrentSession(session) ||
      order?.id !== id ||
      order.version !== version ||
      !permitted(target)
    ) {
      command.value = undefined;
      return;
    }
    submitting.value = true;
    try {
      await reviewPlan(action, id, version, target.rows);
      if (active && isCurrentSession(session) && command.value === target) message.success(reviewTitle[action] + '成功');
    } catch {
      // 公共请求层提示业务错误或结果未知，只刷新核对状态，不重发写请求。
    } finally {
      if (command.value === target) command.value = undefined;
      submitting.value = false;
      if (active && isCurrentSession(session) && canQuery.value) {
        if (route.query.orderId !== query.orderId) syncSource();
        else await load(true);
      }
    }
  }
  watch(
    () => command.value && permitted(command.value),
    (valid) => { if (valid === false) command.value = undefined; }
  );
  function orderRow(row: PlanOrder, index: number) {
    const attrs = orders.customRow(row, index);
    return {
      ...attrs,
      onClick(event: MouseEvent) {
        attrs.onClick(event);
        if (!loading.value && !busy.value) details.value = true;
      },
    };
  }
  function setColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (c) => allowed.value.some((a) => a.dataIndex === c.dataIndex));
    const active = new Set(columns.value.map((c) => c.dataIndex));
    if (query.headerFilters?.some((f) => !active.has(f.field)) || (query.headerSort && !active.has(query.headerSort.field))) {
      query.headerFilters = query.headerFilters?.filter((f) => active.has(f.field));
      if (query.headerSort && !active.has(query.headerSort.field)) query.headerSort = undefined;
      search();
    }
  }
  // 只为当前选单展开 BOM，避免列表分页时加载几十张订单的全部款色码组合。
  const fetchingLines = ref(false);
  let detailGeneration = 0;
  watch(
    () => orders.current,
    async (order) => {
      const token = ++detailGeneration;
      fetchingLines.value = false;
      if (!order || !canLines.value) return;
      const session = captureSession();
      fetchingLines.value = true;
      failed.value = false;
      order.lines = [];
      try {
        const { data } = await queryPlan({
          pageNum: 1,
          pageSize: query.pageSize,
          orderId: order.id,
          po: canPO.value ? query.po : undefined,
          accessoryFlag: canType.value ? query.accessoryFlag : undefined,
        });
        if (token !== detailGeneration || !isCurrentSession(session) || !canLines.value) return;
        const detail = data.list?.[0];
        if (!detail || detail.id !== order.id) {
          failed.value = true;
          return;
        }
        // 读取明细期间可能已经审核或撤审，用同一次响应的版本与状态办理。
        order.version = detail.version;
        order.approvalRequired = detail.approvalRequired;
        order.approved = detail.approved;
        order.partialApproved = detail.partialApproved;
        order.confirmationRequired = detail.confirmationRequired;
        order.lines = detail.lines || [];
      } catch {
        if (token === detailGeneration && isCurrentSession(session)) failed.value = true;
      } finally {
        if (token === detailGeneration) fetchingLines.value = false;
      }
    }
  );
  let generation = 0;
  async function load(keep = false) {
    if (!canQuery.value || !allowed.value.length) return;
    const token = ++generation,
      session = captureSession(),
      selected = keep ? orders.current?.id : undefined;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await queryPlan({
        ...query,
        ...dynamicParams(),
        headersOnly: true,
        keyword: canOrderNo.value ? query.keyword : undefined,
        po: canPO.value ? query.po : undefined,
        accessoryFlag: canType.value ? query.accessoryFlag : undefined,
      });
      if (token !== generation || !isCurrentSession(session) || !canQuery.value) return;
      total.value = Number(data.total);
      rows.value = data.list || [];
      if (!rows.value.length && query.pageNum > 1) {
        query.pageNum = Math.max(1, Math.min(query.pageNum - 1, Math.ceil(total.value / query.pageSize)));
        await load();
        return;
      }
      orders.locate(rows.value.find((row) => row.id === selected)?.id || rows.value[0]?.id);
    } catch {
      if (token === generation && isCurrentSession(session)) {
        total.value = 0;
        rows.value = [];
        failed.value = true;
      }
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  function reload() {
    if (!busy.value) void load(true);
  }
  function afterSave() {
    void load(true);
  }
  function page(n: number, size: number) {
    if (busy.value) return;
    query.pageNum = n;
    query.pageSize = size;
    details.value = !!query.orderId;
    void load();
  }
  function search() {
    page(1, query.pageSize);
  }
  function reset() {
    extensionFilter.value = undefined;
    Object.assign(query, { keyword: undefined, po: undefined, accessoryFlag: undefined, headerFilters: undefined, headerSort: undefined });
    search();
  }
  const route = useRoute(),
    router = useRouter(),
    path = route.path;
  function clearSource() {
    if (!busy.value) void router.replace({ path });
  }
  let active = false;
  function syncSource() {
    if (!active || route.path !== path || busy.value) return;
    const id = route.query.orderId;
    query.orderId = typeof id === 'string' && /^\d{1,19}$/.test(id) ? id : undefined;
    reset();
  }
  onMounted(() => {
    active = true;
    syncSource();
  });
  onDeactivated(() => {
    active = false;
    command.value = undefined;
  });
  onActivated(() => {
    if (active) return;
    active = true;
    if (route.query.orderId !== query.orderId) syncSource();
    else reload();
  });
  onBeforeUnmount(() => {
    active = false;
    generation++;
    detailGeneration++;
  });
  watch(() => route.query.orderId, () => {
    command.value = undefined;
    syncSource();
  });
  const reviewAccess = computed(() => ['approvalRequired', 'approved'].map((key) => user.canViewField('materialPlan', key)).join(','));
  watch([accessKey, canPO, canType, canQuery, canLines, reviewAccess], () => {
    command.value = undefined;
    generation++;
    loading.value = false;
    columns.value = [...allowed.value];
    rows.value = [];
    total.value = 0;
    reset();
  });
  watch(PAGE_SIZE_OPTIONS, () => page(1, PAGE_SIZE));
</script>
<style scoped>
  .plan {
    container-type: inline-size;
    min-width: 0;
  }
  .workspace {
    display: grid;
    grid-template-columns: minmax(300px, 362px) minmax(0, 1fr);
    gap: 12px;
    align-items: start;
  }
  .workspace > *,
  .orders,
  .demand {
    min-width: 0;
  }
  small {
    font-size: 13px;
    color: var(--di-secondary);
  }
  .table-btn-block {
    align-items: center;
    min-height: 32px;
  }
  .back {
    display: none;
  }
  .demand strong {
    overflow-wrap: anywhere;
  }
  @container (max-width:1200px) {
    .workspace {
      grid-template-columns: minmax(0, 1fr);
    }
    .plan:not(.show-detail) .demand,
    .show-detail .orders {
      display: none;
    }
    .back {
      display: inline-flex;
      align-items: center;
    }
  }
</style>
