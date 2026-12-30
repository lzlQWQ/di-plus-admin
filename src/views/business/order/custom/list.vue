<template>
  <section v-if="can('query')" class="custom-list">
    <a-form class="query-form" :model="query" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('kind')" class="query-form-item">
          <a-radio-group v-model:value="query.kind" button-style="solid" @change="search">
            <a-radio-button value="">全部</a-radio-button>
            <a-radio-button v-for="(label, key) in kinds" :key="key" :value="key">{{ label }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="view('number')" class="query-form-item">
          <a-input v-model:value.trim="query.number" allow-clear placeholder="单据编号" aria-label="单据编号" :maxlength="32" />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item">
          <a-select v-model:value="query.status" allow-clear placeholder="单据状态" aria-label="单据状态" style="width: 145px" @change="search">
            <a-select-option v-for="(label, key) in states" :key="key" :value="key">{{ label }}</a-select-option>
          </a-select>
        </a-form-item>
        <FilterPins />
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <a-button v-if="design.searchable.value.length" type="link" @click="expanded = !expanded">动态筛选</a-button>
            <FilterSettings :base="base" @apply="defaults" />
          </a-space>
        </a-form-item>
      </a-row>
      <FieldFilters v-show="expanded" inline-pins @change="query.extensionFilter = $event" />
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <template v-if="can('add') && view('kind')">
            <a-button
              v-for="kind in available"
              :key="kind"
              :type="kind === 'CUSTOM' ? 'primary' : 'default'"
              :disabled="blocked"
              @click="editor?.showModal(undefined, kind)"
            >
              <PlusOutlined />新建{{ kinds[kind] }}
            </a-button>
          </template>
          <a-button :disabled="blocked || !list.single" @click="list.open(list.single)">详情</a-button>
          <a-button v-if="can('export')" :disabled="blocked" :loading="exporting" @click="download">导出</a-button>
          <CompanyTools
            ref="company"
            :module="resource"
            :columns="columns"
            :rows="records"
            :targets="list.targets"
            :unsaved="!!editor?.visible"
            inline-values
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="columnKey"
            :table-id="TABLE_ID_CONST.BUSINESS.ORDER_CUSTOM"
            :model-value="columns"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" message="加载失败，请刷新重试" type="error" show-icon />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="id"
        :query="query"
        :columns="personalListColumns"
        :data-source="records"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 'max-content' }"
        size="small"
        bordered
        @query-change="search"
      >
        <template #bodyCell="{ column, record, text }">
          <a v-if="column.dataIndex === 'number'" @click.stop="list.open(record)">{{ text }}</a>
          <a-tag v-else-if="column.dataIndex === 'status'" :color="colors[text]">{{ states[text] }}</a-tag>
          <span v-else-if="column.dataIndex === 'kind'">{{ kinds[record.kind as Kind] }}</span>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :disabled="blocked"
          show-less-items
          show-size-changer
          show-quick-jumper
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          @change="page"
        />
      </div>
    </a-card>
    <CustomForm ref="editor" :navigation="list.navigation" @reload-list="reloadOrder" />
  </section>
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useOrderColumns } from '/@/components/business/order/reference-columns';
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import FilterSettings from '/@/components/business/design/filter-settings.vue';
  import FilterPins from '/@/components/business/design/filter-pins.vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import { customApi as api } from '/@/api/business/order/custom/custom-api';
  import { kinds, resource, states, titles, type CustomOrder, type Kind, type Query } from '/@/api/business/order/custom/custom-model';
  import CustomForm from '/@/views/business/order/custom/form.vue';

  const user = useUserStore();
  const can = (op: string) => user.permissionsReady && user.hasPermission('order:custom:query') && user.hasPermission('order:custom:' + op);
  const view = (key: string) => can('query') && user.canViewField(resource, key);
  const colors: Record<string, string> = { DRAFT: 'gold', SUBMITTED: 'blue', APPROVED: 'cyan', FINANCED: 'purple', PRODUCED: 'green' };
  const available = computed(() => (Object.keys(kinds) as Kind[]).filter((k) => k !== 'NOTICE' || can('importSales')));
  const design = provideDesign(resource, true);
  const query = reactive<Query>({ pageNum: 1, pageSize: PAGE_SIZE });
  const expanded = ref(false),
    loading = ref(false),
    failed = ref(false),
    exporting = ref(false);
  const records = ref<CustomOrder[]>([]),
    total = ref(0);
  const base = computed(() => ({ number: query.number || '', kind: query.kind || '', status: query.status || '' }));
  const editor = ref<InstanceType<typeof CustomForm>>();
  const company = ref<InstanceType<typeof CompanyTools>>();
  const blocked = computed(() => loading.value || exporting.value || !!editor.value?.busy);
  const list = useRecordList<CustomOrder>(() => records.value, {
    disabled: () => blocked.value,
    open: (row) => (company.value ? company.value.detail(row.id, () => editor.value?.showModal(row.id)) : editor.value?.showModal(row.id)),
    isOpen: () => !!editor.value?.visible,
    beforeLeave: async () => {
      if (editor.value?.visible && !(await editor.value.leave())) return false;
      await savingRefresh;
      return true;
    },
  });
  const aliases: Record<string, string> = { customerId: 'customerName', salesId: 'salesNumber' };
  const initial = computed(() =>
    ['number', 'kind', 'status', 'customerId', 'salesId', 'dueDate', 'remark', 'createTime', 'updateTime'].filter(view).map((key) => ({
      title: titles[key],
      dataIndex: aliases[key] ?? key,
      width: key === 'remark' ? 260 : key === 'status' ? 110 : 180,
      ellipsis: true,
      headerQuery: !aliases[key] && key !== 'dueDate',
    }))
  );
  const columns = ref([...initial.value]);
  const columnKey = computed(() => initial.value.map((c) => c.dataIndex).join(','));
  function setColumns(next: typeof columns.value) {
    columns.value = permittedColumns(next, (col) => initial.value.some((c) => c.dataIndex === col.dataIndex));
  }
  let epoch = 0;
  let applied: Query = { ...query };
  function defaults(values: Record<string, string>) {
    Object.assign(query, {
      number: view('number') ? values.number : undefined,
      kind: view('kind') ? values.kind : undefined,
      status: view('status') ? values.status : undefined,
      headerFilters: undefined,
      headerSort: undefined,
    });
    search();
  }
  function reset() {
    design.filters.value = {};
    query.extensionFilter = undefined;
    expanded.value = false;
    defaults({});
  }
  function search() {
    query.pageNum = 1;
    applied = {
      ...query,
      kind: query.kind || undefined,
      status: query.status || undefined,
      headerFilters: query.headerFilters?.map((item) => ({ ...item })),
      headerSort: query.headerSort ? { ...query.headerSort } : undefined,
    };
    void refresh();
  }
  function page(num: number, size: number) {
    query.pageNum = query.pageSize === size ? num : 1;
    query.pageSize = size;
    void refresh();
  }
  let savingRefresh: Promise<void> | undefined;
  async function reloadOrder() {
    const request = list.refreshAfterSave(load, editor.value?.activeId);
    savingRefresh = request;
    try {
      await request;
    } finally {
      if (savingRefresh === request) savingRefresh = undefined;
    }
  }
  function refresh() {
    list.clear();
    return load();
  }
  async function load() {
    const ticket = ++epoch,
      session = captureSession();
    if (!can('query')) return;
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.page({ ...applied, pageNum: query.pageNum, pageSize: query.pageSize });
      if (ticket !== epoch || !isCurrentSession(session)) return;
      records.value = data.list;
      total.value = Number(data.total);
    } catch {
      if (ticket === epoch) {
        records.value = [];
        total.value = 0;
        failed.value = true;
      }
    } finally {
      if (ticket === epoch) loading.value = false;
    }
  }
  async function download() {
    if (blocked.value || !can('export')) return;
    exporting.value = true;
    try {
      await api.exportExcel(applied);
    } finally {
      exporting.value = false;
    }
  }
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query'), columnKey],
    () => {
      columns.value = [...initial.value];
      records.value = [];
      total.value = 0;
      reset();
    },
    { immediate: true }
  );
  watch(
    () => design.schema.value?.revision,
    (next, old) => {
      if (old != null && next !== old) search();
    }
  );
  onBeforeUnmount(() => {
    epoch++;
  });
  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => [...(company.value?.arranged ?? columns.value), ...customerFields.value],
  );
  const customerFields = useOrderColumns<CustomOrder>({
    source: 'customer', label: '客户', slot: 'customer', view: 'list', rows: () => records.value, id: row => row.customerId,
    enabled: () => view('customerId') && !!design.schema.value && referenceVisible('customerName'),
  });
</script>

<style scoped>
  .custom-list {
    display: flex;
    flex-direction: column;
    min-height: 0;
    height: 100%;
  }
  .table-operate-block {
    flex-wrap: wrap;
    gap: 8px;
  }
</style>
