<template>
  <section v-if="canQuery" class="plan" :class="{ 'show-detail': details && orders.current, 'is-editing': busy }">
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
          v-if="columns.length"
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
          </div>
        </div>
        <SourceFields v-if="orders.current" module="materialPlan" :id="orders.current.id" />
        <PlanDemand
          v-if="orders.current && canLines"
          :key="orders.current.id"
          :lines="orders.current.lines || []"
          :loading="loading || fetchingLines"
          :refresh="reload"
          @busy="setBusy"
          @saved="afterSave"
        />
        <a-empty
          v-else
          :description="!canLines ? '请检查计划明细、生产明细与订单 BOM 查看权限' : loading ? '正在查询订单…' : '请选择一张生产订单查看物料计划'"
        />
      </a-card>
    </div>
  </section>
  <a-result v-else status="403" title="请检查物料计划与生产订单查询权，以及单号和生产状态查看权" />
</template>
<script setup lang="ts">
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import {ref as filterRef} from 'vue';
  const extensionFilter = filterRef<string>();
  const dynamicParams = () => extensionFilter.value ? {extensionFilter:extensionFilter.value} : {};
  import SourceFields from '/@/components/business/design/source-fields.vue';
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { computed, ref, reactive, watch, onMounted, onBeforeUnmount, onActivated, onDeactivated } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import { SearchOutlined, ReloadOutlined, LeftOutlined } from '@ant-design/icons-vue';
  import { queryPlan } from '/@/api/business/order/material-plan/material-plan-api';
  import type { PlanOrder, PlanQuery } from '/@/api/business/order/material-plan/material-plan-model';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import PlanDemand from './components/plan-demand.vue';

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
    busy = ref(false),
    details = ref(false);
  function setBusy(value: boolean) {
    busy.value = value;
    // 右侧录单面板展开后，停靠区会缩窄，继续显示当前物料而不是回到选单页。
    if (value) details.value = true;
  }
  const orders = useRecordList(() => rows.value, {
    disabled: () => loading.value || busy.value,
    open: () => {
      details.value = true;
    },
  });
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
    columns.value = next.filter((c) => allowed.value.some((a) => a.dataIndex === c.dataIndex));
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
        order.lines = data.list?.[0]?.lines || [];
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
  });
  onActivated(() => {
    if (active) return;
    active = true;
    if (route.query.orderId !== query.orderId) syncSource();
    else reload();
  });
  onBeforeUnmount(() => {
    generation++;
  });
  watch(() => route.query.orderId, syncSource);
  watch([accessKey, canPO, canType, canQuery, canLines], () => {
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
  @container (max-width:540px) {
    .is-editing .query-form {
      display: none;
    }
  }
</style>
