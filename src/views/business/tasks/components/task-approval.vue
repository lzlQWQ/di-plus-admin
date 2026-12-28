<template>
  <section v-if="approval()">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item class="query-form-item">
          <a-input v-model:value.trim="query.keyword" placeholder="生产单号" aria-label="生产单号" :maxlength="120" allow-clear />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button type="primary" :disabled="loading || !list.single" @click="list.open(list.single)">打开原单</a-button>
          <span>仅显示待审核生产订单，在原单中核对并办理审批。</span>
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="columnKey"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.ORDER_TASK_APPROVAL"
            :refresh="load"
            @update:model-value="setColumns"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="审批待办加载失败，请重新查询" />
      <a-empty v-else-if="!columns.length" description="请在列设置中恢复已隐藏的列" />
      <RecordTable
        v-else
        v-bind="list.table"
        :data-source="rows"
        :columns="columns"
        row-key="id"
        size="small"
        :query="query"
        bordered
        :loading="loading"
        :scroll="{ x: 'max-content' }"
        :pagination="false"
        @query-change="search"
      >
        <template #bodyCell="{ column, text, record }">
          <a v-if="column.dataIndex === 'orderNo' && text" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
          <a-tag v-else-if="column.dataIndex === 'status' && text === 'DRAFT'" color="gold">待审核</a-tag>
          <template v-else>{{ text || '—' }}</template>
        </template>
        <template #emptyText>暂无待审核的生产订单</template>
      </RecordTable>
      <div class="query-table-page">
        <span>已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :disabled="loading"
          show-less-items
          show-size-changer
          show-quick-jumper
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="page"
        />
      </div>
    </a-card>
  </section>
</template>
<script setup lang="ts">
  import { computed, ref, reactive, watch, onActivated, onBeforeUnmount } from 'vue';
  import { useRouter } from 'vue-router';
  import { SearchOutlined, ReloadOutlined } from '@ant-design/icons-vue';
  import { orderApi, type Order } from '/@/api/business/order/order-api';
  import type { PageParamModel } from '/@/api/base-model/page-param-model';
  import { taskAccess } from '/@/api/business/tasks/tasks-model';
  import { modules } from '/@/components/business/design/modules';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  const user = useUserStore(),
    { approval } = taskAccess(user);
  const router = useRouter(),
    api = orderApi('productionOrder');
  const query = reactive<PageParamModel & { keyword: string }>({ keyword: '', pageNum: 1, pageSize: PAGE_SIZE });
  const rows = ref<Order[]>([]),
    total = ref(0),
    loading = ref(false),
    failed = ref(false),
    applied = ref('');
  const fields = [
    ['orderNo', '生产单号'],
    ['status', '状态'],
    ['orderDate', '开单日期'],
    ['deliveryDate', '交货日期'],
    ['createByName', '创建人', 'createBy'],
    ['createTime', '创建时间'],
  ];
  const base = computed(() =>
    fields
      .filter(([key, , field]) => user.canViewField('productionOrder', field || key))
      .map(([dataIndex, title]) => ({
        dataIndex,
        title,
        width: dataIndex === 'orderNo' ? 220 : 168,
        ellipsis: true,
        headerQuery: ['orderNo', 'orderDate', 'deliveryDate'].includes(dataIndex) ? true : 'resize',
      }))
  );
  const columnKey = computed(() => base.value.map((col) => col.dataIndex).join(','));
  const columns = ref([...base.value]);
  function setColumns(next: typeof columns.value) {
    columns.value = next.filter((c) => base.value.some((col) => col.dataIndex === c.dataIndex));
    const allowed = new Set(columns.value.filter((col) => col.headerQuery === true).map((col) => col.dataIndex));
    const count = query.headerFilters?.length;
    const removeSort = query.headerSort && !allowed.has(query.headerSort.field);
    query.headerFilters = query.headerFilters?.filter((filter) => allowed.has(filter.field));
    if (removeSort) query.headerSort = undefined;
    if (removeSort || count !== query.headerFilters?.length) search();
  }
  const list = useRecordList<Order>(() => rows.value, {
    disabled: () => loading.value || !approval(),
    open: (row) => {
      if (row.id && row.status === 'DRAFT' && approval()) return router.push({ path: modules.productionOrder.path, query: { usageId: row.id } });
    },
  });
  let generation = 0;
  function reset() {
    query.keyword = '';
    query.headerSort = undefined;
    query.headerFilters = undefined;
    search();
  }
  function search() {
    query.pageNum = 1;
    applied.value = query.keyword;
    void load();
  }
  function page(num: number, size: number) {
    query.pageNum = query.pageSize === size ? num : 1;
    query.pageSize = size;
    void load();
  }
  async function load() {
    const token = ++generation,
      session = captureSession();
    list.clear();
    list.locate(undefined);
    if (!approval()) return;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.page({ ...query, keyword: applied.value, status: 'DRAFT', approvalOnly: true });
      if (token !== generation || !isCurrentSession(session) || !approval()) return;
      total.value = Number(data.total);
      const last = Math.max(1, Math.ceil(total.value / query.pageSize));
      if (query.pageNum > last) {
        query.pageNum = last;
        await load();
        return;
      }
      rows.value = data.list;
    } catch {
      if (token !== generation || !isCurrentSession(session)) return;
      failed.value = true;
      rows.value = [];
      total.value = 0;
    } finally {
      if (token === generation) loading.value = false;
    }
  }
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, approval, columnKey],
    () => {
      rows.value = [];
      total.value = 0;
      columns.value = [...base.value];
      reset();
    },
    { immediate: true }
  );
  watch(PAGE_SIZE_OPTIONS, () => {
    query.pageSize = PAGE_SIZE;
    search();
  });
  onActivated(() => {
    if (!loading.value) void load();
  });
  onBeforeUnmount(() => {
    generation++;
  });
</script>
