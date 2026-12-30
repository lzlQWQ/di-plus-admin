<template>
  <section v-if="can('query')">
    <a-form :model="query" class="query-form" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="keywords.length" class="query-form-item" label="关键词">
          <a-input v-model:value.trim="query.keyword" allow-clear :maxlength="100" :placeholder="keywordHint" />
        </a-form-item>
        <a-form-item v-if="view('state')" class="query-form-item" label="状态">
          <EnumSelect v-model:value="query.state" :options="statusOptions" width="135px" placeholder="全部状态" :disabled="busy" @change="search" />
        </a-form-item>
        <template v-for="key in flags" :key="key">
          <a-form-item v-if="view(key)" class="query-form-item" :label="labels[key]">
            <BooleanSelect v-model:value="query[key]" placeholder="全部" true-label="是" false-label="否" @change="search" />
          </a-form-item>
        </template>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="defaults({})"><ReloadOutlined />重置</a-button>
            <QuickFilter :key="epoch" :module="resource" :base="base" :value="query.extensionFilter" @apply="filter" @apply-defaults="defaults" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked || !canCreate" @click="form?.open()"><PlusOutlined />新建</a-button>
          <a-button :disabled="blocked || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button v-if="can('update')" :disabled="blocked || !permitted('update', list.single)" @click="list.single && list.open(list.single)"
            >编辑</a-button
          >
          <template v-for="action in actions" :key="action">
            <a-button
              v-if="can(action) && (!ratio || view('state'))"
              :danger="action === 'delete'"
              :disabled="blocked || !permitted(action, list.single)"
              @click="confirmAction(action)"
              >{{ names[action] }}</a-button
            >
          </template>
          <a-button v-if="can('export')" :loading="exporting" :disabled="blocked || !applied" @click="download">导出</a-button>
          <CompanyTools
            ref="company"
            :key="epoch"
            :module="resource"
            :columns="columns"
            :rows="rows"
            inline-values
            :targets="list.targets"
            :unsaved="!!form?.dirty"
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="epoch"
            :model-value="columns"
            :table-id="tableId"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon :message="title + '加载失败，请重新查询'" />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="id"
        :columns="personalListColumns"
        :data-source="rows"
        :query="query"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 'max-content' }"
        size="small"
        bordered
        @query-change="search"
      >
        <template #bodyCell="{ column, record }">
          <a v-if="column.dataIndex === primary && record[primary]" @click.stop="list.open(record)" @dblclick.stop>{{ record[primary] }}</a>
          <a-tag
            v-else-if="column.dataIndex === 'state' && record.state != null"
            :color="record.state === 1 ? 'green' : record.state === 0 ? 'blue' : 'default'"
          >
            {{ display(record, 'state') }}
          </a-tag>
          <template v-else-if="keys.includes(column.dataIndex)">{{ display(record, column.dataIndex) }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="query.pageNum"
          :page-size="query.pageSize"
          :total="total"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          :disabled="busy"
          show-size-changer
          show-quick-jumper
          show-less-items
          @change="page"
        />
      </div>
    </a-card>
    <RuleForm
      :key="'form' + epoch"
      ref="form"
      :resource="resource"
      :navigation="form?.recordId === list.current?.id ? list.navigation : undefined"
      @saved="saved"
    />
  </section>
  <a-alert
    v-else-if="user.permissionsReady"
    type="warning"
    show-icon
    :message="ratio ? '请确认价格系数、仓库与款号分类的查询和名称查看权限' : '无权查询码制翻译'"
  />
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import type { Rule, Query } from '/@/api/business/product/price-ratio/price-ratio-model';
  import type { Id } from '/@/types/id';
  import { priceRatioApi } from '/@/api/business/product/price-ratio/price-ratio-api';
  import { sizeTranslateApi } from '/@/api/business/product/size-translate/size-translate-api';
  import { access, display, labels, states, type Resource } from './rules';
  import RuleForm from './form.vue';

  const props = defineProps<{ resource: Resource }>();
  const user = useUserStore();
  const { ratio, title, fields, required, view, can, write, permitted, searchable } = access(props.resource, user);
  const api = ratio ? priceRatioApi : sizeTranslateApi;
  const primary = ratio ? 'code' : 'sizeCode';
  const tableId = ratio ? TABLE_ID_CONST.BUSINESS.PRODUCT_PRICE_RATIO : TABLE_ID_CONST.BUSINESS.PRODUCT_SIZE_TRANSLATE;
  const statusOptions = states.map((desc, value) => ({ value, desc }));
  const flags = ['addNumber', 'addClothingNotes'] as const;
  const names = { enable: '启用', disable: '停用', delete: '删除' };
  type Action = keyof typeof names;
  const actions: Action[] = ratio ? ['enable', 'disable', 'delete'] : ['delete'];
  const query = reactive<Query & HeaderQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const applied = shallowRef<Query & HeaderQuery>();
  const rows = ref<Rule[]>([]),
    columns = ref<TableColumn[]>([]),
    total = ref(0),
    epoch = ref(0);
  const company = shallowRef<InstanceType<typeof CompanyTools>>(),
    form = shallowRef<InstanceType<typeof RuleForm>>();
  const loading = ref(false),
    exporting = ref(false),
    switching = ref(false),
    failed = ref(false);
  const busy = computed(() => loading.value || exporting.value || switching.value || !!form.value?.busy);
  const blocked = computed(() => busy.value || !!form.value?.isOpen);
  const canCreate = computed(() => required.every((key) => write(key)));
  const keys = computed(() => fields.filter(view));
  const keywords = computed(() => searchable.filter(view));
  const keywordHint = computed(() => keywords.value.map((key) => labels[key]).join(' / '));
  const list = useRecordList<Rule>(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      const show = () => form.value?.open(row.id);
      return company.value ? company.value.detail(row.id, show) : show();
    },
  });
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (col) => keys.value.some((key) => key === col.dataIndex));
  }
  const base = computed(() => {
    const values: Record<string, string> = {};
    if (keywords.value.length && query.keyword) values.keyword = query.keyword.trim();
    if (view('state') && query.state != null) values.state = String(query.state);
    for (const key of flags) if (view(key) && query[key] != null) values[key] = String(query[key]);
    return values;
  });
  let sequence = 0;
  async function reload(retain = false): Promise<boolean> {
    if (!can('query')) return false;
    const token = ++sequence,
      session = captureSession();
    const current = () => token === sequence && isCurrentSession(session) && can('query');
    const params: Query & HeaderQuery = retain && applied.value ? { ...applied.value, pageNum: query.pageNum } : {
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      keyword: base.value.keyword,
      state: view('state') ? query.state : undefined,
      addNumber: view('addNumber') ? query.addNumber : undefined,
      addClothingNotes: view('addClothingNotes') ? query.addClothingNotes : undefined,
      extensionFilter: query.extensionFilter,
      headerFilters: query.headerFilters?.map((filter) => ({ ...filter })),
      headerSort: query.headerSort ? { ...query.headerSort } : undefined,
    };
    if (!retain) {
      list.clear();
      list.locate(undefined);
    }
    if (!retain) applied.value = undefined;
    failed.value = false;
    loading.value = true;
    try {
      const { data } = await api.page(params);
      if (!current()) return false;
      total.value = Number(data.total);
      if (!data.list.length && query.pageNum > 1 && total.value <= (query.pageNum - 1) * query.pageSize) {
        query.pageNum = Math.max(1, Math.ceil(total.value / query.pageSize));
        return await reload(retain);
      }
      rows.value = data.list;
      applied.value = params;
      return true;
    } catch (error) {
      if (!current()) return false;
      applied.value = undefined;
      rows.value = [];
      total.value = 0;
      failed.value = true;
      errorReporter.captureError(error);
      return false;
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  async function page(pageNum: number, pageSize: number) {
    if (switching.value || exporting.value || !((await form.value?.requestClose()) ?? true)) return;
    Object.assign(query, { pageNum, pageSize });
    await reload();
  }
  const search = () => page(1, query.pageSize);
  const refresh = () => page(query.pageNum, query.pageSize);
  const saved = (id?: Id) => {
    void list.refreshAfterSave(() => reload(true), id);
  };
  function filter(value?: string) {
    query.extensionFilter = value;
    void search();
  }
  function defaults(values: Record<string, string>, extensionFilter?: string) {
    query.headerFilters = undefined;
    query.headerSort = undefined;
    query.keyword = keywords.value.length ? values.keyword?.slice(0, 100) : undefined;
    query.state = view('state') && ['0', '1', '2'].includes(values.state) ? Number(values.state) : undefined;
    for (const key of flags) query[key] = view(key) && ['true', 'false'].includes(values[key]) ? values[key] === 'true' : undefined;
    filter(extensionFilter);
  }
  async function download() {
    if (blocked.value || !can('export') || !applied.value) return;
    exporting.value = true;
    const session = captureSession();
    try {
      await api.exportExcel({ ...applied.value, pageNum: 1 });
    } catch (error) {
      if (isCurrentSession(session)) errorReporter.captureError(error);
    } finally {
      exporting.value = false;
    }
  }
  function confirmAction(action: Action) {
    const row = list.single;
    if (blocked.value || !row || !permitted(action, row)) return;
    const session = captureSession(),
      revision = epoch.value;
    const current = () => revision === epoch.value && isCurrentSession(session);
    const input = { id: row.id, version: row.version };
    switching.value = true;
    Modal.confirm({
      title: '确认' + names[action] + (view(primary) && row[primary] ? '「' + row[primary] + '」' : '当前' + title) + '？',
      okText: names[action],
      cancelText: '取消',
      okType: action === 'delete' ? 'danger' : 'primary',
      async onOk() {
        if (!current() || !permitted(action, row) || row.id !== input.id || row.version !== input.version) return;
        try {
          if (action === 'delete') await api.remove(input);
          else await priceRatioApi[action](input);
          if (current()) message.success('已' + names[action]);
        } catch (error) {
          if (current()) errorReporter.captureError(error);
        } finally {
          if (current()) await reload();
        }
      },
      afterClose() {
        switching.value = false;
      },
    });
  }
  watch(
    [
      () => user.sessionGeneration,
      () => user.permissionVersion,
      () => can('query'),
      () => keys.value.join(','),
      () => fields.filter((key) => user.canEditField(props.resource, key)).join(','),
      () => fields.filter((key) => user.canEditField(props.resource + 'Create', key)).join(','),
    ],
    () => {
      sequence++;
      epoch.value++;
      loading.value = false;
      rows.value = [];
      total.value = 0;
      list.clear();
      applied.value = undefined;
      columns.value = keys.value.map((dataIndex) => ({
        dataIndex,
        key: dataIndex,
        title: labels[dataIndex],
        ellipsis: true,
        width: dataIndex.endsWith('Time') ? 185 : ['warehouseId', 'categoryId', 'translation'].includes(dataIndex) ? 205 : 155,
        headerQuery: ['createBy', 'updateBy', 'warehouseId', 'categoryId'].includes(dataIndex) ? 'resize' : true,
      }));
      Object.assign(query, {
        pageNum: 1,
        keyword: undefined,
        state: undefined,
        addNumber: undefined,
        addClothingNotes: undefined,
        headerFilters: undefined,
        headerSort: undefined,
        extensionFilter: undefined,
      });
      void reload();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    sequence++;
    epoch.value++;
  });

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => [...(company.value?.arranged ?? columns.value), ...warehouseFields.value, ...categoryFields.value],
  );
  const { columns: warehouseFields } = useReferenceFields<Rule>({
    source: 'basicWarehouse', label: '车间仓库', slot: 'warehouse', rows: () => rows.value, id: (row) => row.warehouseId,
    enabled: () => ratio && can('query') && view('warehouseId') && referenceVisible('warehouseId') && !loading.value && !failed.value,
  });
  const { columns: categoryFields } = useReferenceFields<Rule>({
    source: 'productCategory', label: '款号分类', slot: 'category', rows: () => rows.value, id: (row) => row.categoryId,
    enabled: () => ratio && can('query') && view('categoryId') && referenceVisible('categoryId') && !loading.value && !failed.value,
  });
</script>
