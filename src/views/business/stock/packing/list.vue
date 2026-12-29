<template>
  <section v-if="permit('query')" class="packing-list">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('status')" class="query-form-item">
          <a-radio-group v-model:value="query.status" button-style="solid" aria-label="计划状态" @change="search">
            <a-radio-button value="">全部</a-radio-button>
            <a-radio-button v-for="(title, key) in stages" :key="key" :value="key">{{ title }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="view('number')" class="query-form-item"
          ><a-input v-model:value.trim="query.number" placeholder="计划单号" allow-clear :maxlength="40"
        /></a-form-item>
        <a-form-item v-if="view('documentNumber')" class="query-form-item"
          ><a-input v-model:value.trim="query.documentNumber" placeholder="来源单号" allow-clear :maxlength="40"
        /></a-form-item>
        <FilterPins />
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <a-button v-if="searchable.length" type="link" @click="expanded = !expanded">动态筛选</a-button>
            <FilterSettings :base="baseFilters" @apply="defaults" />
          </a-space>
        </a-form-item>
      </a-row>
      <FieldFilters v-show="expanded" inline-pins @change="query.extraFilter = $event" />
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canAdd" type="primary" :disabled="blocked" @click="editor?.open()"><PlusOutlined />新建计划</a-button>
          <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">详情</a-button>
          <CompanyTools ref="company" module="stockPacking" :columns="columns" :rows="rows" inline-values @changed="refresh" />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :table-id="TABLE_ID_CONST.BUSINESS.STOCK_PACKING"
            :model-value="columns"
            :refresh="refresh"
            @update:model-value="changeColumns"
          />
        </div>
      </div>
      <RecordTable
        v-bind="list.table"
        row-key="id"
        :query="query"
        :columns="company?.arranged ?? columns"
        :data-source="rows"
        :loading="loading"
        :pagination="false"
        size="small"
        bordered
        :scroll="{ x: 'max-content' }"
        @query-change="search"
      >
        <template #bodyCell="{ column, record, text }">
          <a v-if="column.dataIndex === 'number'" @click.stop="list.open(record)">{{ text }}</a>
          <a-tag v-else-if="column.dataIndex === 'status'" :color="text === 'POSTED' ? 'success' : text === 'DRAFT' ? 'processing' : 'default'">{{
            stages[text]
          }}</a-tag>
          <span v-else-if="column.dataIndex === 'kind'">{{ sourceName(record) }}</span>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span>已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          show-size-changer
          show-quick-jumper
          @change="paginate"
        />
      </div>
    </a-card>
    <PackingForm ref="editor" @reload-list="refresh" />
  </section>
</template>
<script setup lang="ts">
  import { computed, reactive, ref, watch } from 'vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import { packingApi } from '/@/api/business/stock/packing/packing-api';
  import type { Plan } from '/@/api/business/stock/packing/packing-model';
  import { stages, sources, titles } from '/@/constants/business/stock/packing/packing-const';
  import PackingForm from '/@/views/business/stock/packing/form.vue';

  defineOptions({ name: 'StockPackingList' });
  const user = useUserStore();
  const view = (field: string) => user.canViewField('stockPacking', field);
  const permit = (op: string) => user.hasPermission('stock:packing:' + op);
  const canAdd = computed(
    () =>
      permit('add') &&
      view('status') &&
      view('quantity') &&
      ['documentNumber', 'kind', 'capacity'].every((key) => view(key) && user.canEditField('stockPackingCreate', key))
  );
  const { searchable, filters } = provideDesign('stockPacking', true);
  const expanded = ref(false);
  const company = ref<InstanceType<typeof CompanyTools>>();
  const editor = ref<InstanceType<typeof PackingForm>>();
  const rows = ref<Plan[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const blocked = computed(() => loading.value || !!editor.value?.visible);
  const list = useRecordList<Plan>(() => rows.value, { disabled: () => blocked.value, open: (row) => editor.value?.open(row.id) });
  const sourceName = (row: Plan) => (row.kind ? sources[row.kind] : '');
  const baseFilters = computed(() => Object.fromEntries(['number', 'documentNumber', 'status'].filter(view).map((key) => [key, titles[key]])));
  const headers = ['number', 'documentNumber', 'status', 'capacity', 'quantity', 'createTime'];
  const baseColumns = computed(() =>
    ['number', 'status', 'kind', 'documentNumber', 'capacity', 'quantity', 'mark', 'createTime'].filter(view).map((key) => ({
      dataIndex: key,
      title: titles[key],
      width: ['number', 'documentNumber', 'createTime', 'mark'].includes(key) ? 208 : 132,
      ellipsis: true,
      headerQuery: headers.includes(key),
    }))
  );
  const columns = ref([...baseColumns.value]);
  function changeColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (c) => view(c.dataIndex));
  }
  const query = reactive({
    pageNum: 1,
    pageSize: PAGE_SIZE,
    status: '',
    number: '',
    documentNumber: '',
    extraFilter: undefined as string | undefined,
    headerFilters: undefined as HeaderQuery['headerFilters'],
    headerSort: undefined as HeaderQuery['headerSort'],
  });
  function defaults(values: Record<string, string>) {
    for (const key of ['status', 'number', 'documentNumber'] as const) query[key] = view(key) ? values[key] ?? '' : '';
    search();
  }
  function reset() {
    filters.value = {};
    query.headerFilters = undefined;
    query.headerSort = undefined;
    query.extraFilter = undefined;
    defaults({});
  }
  function search() {
    query.pageNum = 1;
    void refresh();
  }
  function paginate(page: number, size: number) {
    query.pageNum = size === query.pageSize ? page : 1;
    query.pageSize = size;
    void refresh();
  }
  let generation = 0;
  async function refresh() {
    const run = ++generation;
    list.clear();
    if (!permit('query')) return;
    const session = captureSession();
    loading.value = true;
    try {
      const { data } = await packingApi.page({ ...query });
      if (run !== generation || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = data.total;
    } catch (error) {
      if (run === generation) {
        rows.value = [];
        total.value = 0;
      }
      throw error;
    } finally {
      if (run === generation) loading.value = false;
    }
  }
  watch(
    [() => user.permissionsReady, () => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap],
    () => {
      columns.value = [...baseColumns.value];
      rows.value = [];
      total.value = 0;
      reset();
    },
    { immediate: true }
  );
</script>
<style scoped>
  .packing-list {
    min-width: 0;
  }
  .ant-radio-group {
    display: flex;
    flex-wrap: wrap;
    row-gap: 4px;
  }
</style>
