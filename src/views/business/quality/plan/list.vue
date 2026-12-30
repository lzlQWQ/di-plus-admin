<template>
  <section v-if="can('query')" class="quality-plan">
    <a-form class="query-form" :model="query" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('name')" class="query-form-item" label="方案名称"
          ><a-input v-model:value.trim="query.keyword" :maxlength="80" allow-clear placeholder="输入方案名称"
        /></a-form-item>
        <a-form-item v-if="view('kind')" class="query-form-item" label="方案类型"
          ><EnumSelect v-model:value="query.kind" :options="kindOptions" width="150px" placeholder="全部类型" :disabled="busy" @change="search"
        /></a-form-item>
        <a-form-item v-if="view('customerId')" class="query-form-item" label="适用客户"
          ><CommonSelect v-model:value="query.customerId" type="customer" width="190px" placeholder="全部客户" :disabled="busy" @change="search"
        /></a-form-item>
        <a-form-item v-if="view('brandId')" class="query-form-item" label="适用品牌"
          ><CommonSelect v-model:value="query.brandId" type="productBrand" width="170px" placeholder="全部品牌" :disabled="busy" @change="search"
        /></a-form-item>
        <a-form-item v-if="view('categoryId')" class="query-form-item" label="款号分类"
          ><CategoryTreeSelect v-model:value="query.categoryId" width="180px" placeholder="全部分类" :disabled="busy" @change="search"
        /></a-form-item>
        <a-form-item v-if="view('materialCategoryId')" class="query-form-item" label="物料分类">
          <CategoryTreeSelect
            v-model:value="query.materialCategoryId"
            material
            width="175px"
            placeholder="全部物料分类"
            :disabled="busy"
            @change="search"
          />
        </a-form-item>
        <a-form-item v-if="view('published')" class="query-form-item" label="发布状态"
          ><BooleanSelect v-model:value="query.published" true-label="已发布" false-label="草稿" placeholder="全部状态" @change="search"
        /></a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <QuickFilter :module="resource" :key="epoch" :base="base" :value="query.extensionFilter" @apply="filter" @apply-defaults="defaults" />
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="blocked" @click="form?.showModal()"><PlusOutlined />新建</a-button>
          <a-button :disabled="busy || !list.single" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button
            v-if="can('add') && view('kind')"
            :disabled="blocked || !list.single"
            @click="list.single && form?.showModal(list.single.id, true)"
            >复制换版</a-button
          >
          <a-button
            v-if="write('customerId', true) && write('effectiveDate', true) && view('kind') && view('published')"
            :disabled="blocked || !list.selected.length || list.selected.length > 50 || list.selected.some((r) => !r.published || r.kind === 'AQL')"
            @click="copies?.show(list.selected)"
            >批量换版</a-button
          >
          <a-button v-if="can('publish') && view('published')" :disabled="blocked || !publishable(list.single)" :loading="publishing" @click="publish"
            >发布</a-button
          >
          <a-button v-if="['kind', 'published', 'effectiveDate'].every(view)" :disabled="blocked" @click="preview?.show(query)">送检日试算</a-button>
          <a-button v-if="tiers.every(view)" :disabled="blocked" @click="baselines?.show()">旧版档位</a-button>
          <a-button v-if="can('export')" v-privilege="'quality:plan:export'" :loading="exporting" :disabled="blocked || !applied" @click="download"
            >导出</a-button
          >
          <CompanyTools
            ref="company"
            :key="epoch"
            :module="resource"
            :columns="columns"
            :rows="rows"
            :targets="list.targets"
            :unsaved="!!form?.dirty || !!baselines?.visible"
            @changed="refresh"
          />
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="epoch"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.QUALITY_PLAN"
            :refresh="refresh"
            @update:model-value="setColumns"
            @columns-state="referenceSettingsChanged"
          />
        </div>
      </div>
      <a-alert v-if="failed" message="方案列表加载失败，请重新查询" type="error" show-icon />
      <RecordTable
        v-else
        v-bind="list.table"
        row-key="id"
        :columns="personalListColumns"
        :data-source="rows"
        :query="query"
        @query-change="search"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 'max-content' }"
        size="small"
        bordered
      >
        <template #bodyCell="{ record, column }">
          <a v-if="column.dataIndex === 'name' && record.name" @click.stop="list.open(record)" @dblclick.stop>{{ record.name }}</a>
          <a-tag v-else-if="column.dataIndex === 'published' && record.published != null" :color="record.published ? 'green' : 'gold'">{{
            display(record, 'published')
          }}</a-tag>
          <template v-else-if="fields.includes(column.dataIndex)">{{ display(record, column.dataIndex) }}</template>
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
    <PlanForm ref="form" :key="'form' + epoch" :navigation="list.navigation" @saved="saved" />
    <PlanCopy ref="copies" :key="'copy' + epoch" @saved="saved" @open-draft="form?.showModal($event)" />
    <PlanPreview ref="preview" :key="'preview' + epoch" />
    <Baselines ref="baselines" :key="'tiers' + epoch" @copy="copyTier" />
  </section>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useProductionReferences } from '/@/components/business/mps/reference-columns';
  import { computed, ref, reactive, shallowRef, nextTick, watch, onBeforeUnmount } from 'vue';
  import type { Id } from '/@/types/id';
  import { Modal, message } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import CompanyTools from '/@/components/business/design/company-tools.vue';
  import { qualityPlanApi as api } from '/@/api/business/quality/plan/plan-api';
  import type { QualityPlanVO, PlanQuery, PlanKind, PlanFields } from '/@/api/business/quality/plan/plan-model';
  import { resource, planAccess, kindOptions, fields, tiers, labels, display, uncertain } from './plan';
  import PlanForm from './form.vue';
  import PlanCopy from './copy.vue';
  import PlanPreview from './preview.vue';
  import Baselines from './baselines.vue';

  defineOptions({ name: 'QualityPlanList' });
  const user = useUserStore(),
    { can, view, write, publishable } = planAccess(user);
  const query = reactive<PlanQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const applied = shallowRef<PlanQuery>();
  const rows = ref<QualityPlanVO[]>([]),
    columns = ref<TableColumn[]>([]),
    total = ref(0);
  const form = shallowRef<InstanceType<typeof PlanForm>>();
  const company = shallowRef<InstanceType<typeof CompanyTools>>();
  const copies = shallowRef<InstanceType<typeof PlanCopy>>();
  const preview = shallowRef<InstanceType<typeof PlanPreview>>();
  const baselines = shallowRef<InstanceType<typeof Baselines>>();
  const loading = ref(false),
    failed = ref(false),
    exporting = ref(false),
    publishing = ref(false),
    epoch = ref(0);
  const busy = computed(
    () =>
      loading.value ||
      exporting.value ||
      publishing.value ||
      !!form.value?.busy ||
      !!copies.value?.visible ||
      !!preview.value?.visible ||
      !!baselines.value?.visible
  );
  const blocked = computed(() => busy.value || !!form.value?.isOpen);
  const list = useRecordList<QualityPlanVO>(() => rows.value, {
    disabled: () => busy.value,
    isOpen: () => !!form.value?.isOpen,
    beforeLeave: () => form.value?.requestClose() ?? true,
    open: (row) => {
      const show = () => form.value?.showModal(row.id);
      return company.value ? company.value.detail(row.id, show) : show();
    },
  });
  const keys = computed(() => fields.filter(view));
  function setColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => keys.value.some((key) => key === c.dataIndex));
  }
  const base = computed(() => {
    const result: Record<string, string> = {};
    if (view('name') && query.keyword) result.keyword = query.keyword.trim();
    if (view('kind') && query.kind) result.kind = query.kind;
    if (view('published') && query.published != null) result.published = String(query.published);
    return result;
  });
  let request = 0;
  function reload() {
    return fetchRows(false);
  }
  async function fetchRows(afterSave: boolean) {
    if (!can('query')) return;
    const token = ++request,
      session = captureSession();
    const params: PlanQuery = {
      pageNum: query.pageNum,
      pageSize: query.pageSize,
      keyword: base.value.keyword,
      kind: base.value.kind as PlanKind | undefined,
      published: view('published') ? query.published : undefined,
      customerId: view('customerId') ? query.customerId : undefined,
      brandId: view('brandId') ? query.brandId : undefined,
      categoryId: view('categoryId') ? query.categoryId : undefined,
      materialCategoryId: view('materialCategoryId') ? query.materialCategoryId : undefined,
      extensionFilter: query.extensionFilter,
      headerSort: query.headerSort,
      headerFilters: query.headerFilters,
    };
    applied.value = undefined;
    if (!afterSave) {
      list.clear();
      list.locate(undefined);
    }
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await api.page(params);
      if (token !== request || !isCurrentSession(session)) return;
      rows.value = data.list;
      total.value = Number(data.total);
      applied.value = params;
    } catch (error) {
      if (token !== request || !isCurrentSession(session)) return;
      failed.value = true;
      rows.value = [];
      total.value = 0;
      errorReporter.captureError(error);
    } finally {
      if (token === request) loading.value = false;
    }
  }
  const saved = (id?: Id) => list.refreshAfterSave(() => nextTick(() => fetchRows(true)), id);
  async function page(pageNum: number, pageSize: number) {
    if (publishing.value || exporting.value || baselines.value?.visible || !((await form.value?.requestClose()) ?? true)) return;
    Object.assign(query, { pageNum, pageSize });
    await reload();
  }
  const refresh = () => page(query.pageNum, query.pageSize);
  const search = () => page(1, query.pageSize);
  function filter(value?: string) {
    query.extensionFilter = value;
    void search();
  }
  function defaults(values: Record<string, string>, extensionFilter?: string) {
    Object.assign(query, {
      customerId: undefined,
      brandId: undefined,
      categoryId: undefined,
      materialCategoryId: undefined,
      headerFilters: undefined,
      headerSort: undefined,
    });
    query.keyword = view('name') ? values.keyword?.slice(0, 80) : undefined;
    query.kind = view('kind') && kindOptions.some((o) => o.value === values.kind) ? (values.kind as PlanKind) : undefined;
    query.published = view('published') && ['true', 'false'].includes(values.published) ? values.published === 'true' : undefined;
    filter(extensionFilter);
  }
  function reset() {
    defaults({});
  }
  function copyTier(row: PlanFields) {
    if (can('add')) return form.value?.showModal(undefined, true, row);
  }
  async function download() {
    if (blocked.value || !applied.value || !can('export')) return;
    exporting.value = true;
    try {
      await api.exportExcel({ ...applied.value, pageNum: 1 });
    } catch (error) {
      errorReporter.captureError(error);
    } finally {
      exporting.value = false;
    }
  }
  function publish() {
    const row = list.single;
    if (blocked.value || !row || !publishable(row)) return;
    const session = captureSession(),
      revision = epoch.value;
    const valid = () => revision === epoch.value && isCurrentSession(session);
    publishing.value = true;
    Modal.confirm({
      title: '确认发布' + (view('name') && row.name ? '「' + row.name + '」' : '当前方案') + '？',
      content: '发布后无法修改。新送检记录按送检日选用生效版本，已锁定的历史记录保持不变。',
      okText: '确认发布',
      cancelText: '取消',
      async onOk() {
        if (!valid() || !publishable(row)) return;
        try {
          await api.publish(row);
          if (valid()) message.success('方案已发布');
        } catch (error) {
          if (!valid()) return;
          errorReporter.captureError(error);
          if (uncertain(error)) message.warning('发布结果或版本已变化，请刷新核对');
        } finally {
          if (valid()) await reload();
        }
      },
      afterClose() {
        publishing.value = false;
      },
    });
  }
  watch(
    () => [user.permissionVersion, user.fieldPermissionMap, can('query'), keys.value.join(',')],
    () => {
      ++request;
      ++epoch.value;
      loading.value = false;
      applied.value = undefined;
      rows.value = [];
      total.value = 0;
      list.clear();
      columns.value = keys.value.map((dataIndex) => ({
        title: labels[dataIndex],
        key: dataIndex,
        dataIndex,
        ellipsis: true,
        width:
          dataIndex === 'requirement'
            ? 310
            : ['name', 'customerId', 'categoryId', 'brandId'].includes(dataIndex)
            ? 205
            : dataIndex.endsWith('Time')
            ? 185
            : 135,
        headerQuery: ['name', 'kind', 'effectiveDate', 'published'].includes(dataIndex) ? true : 'resize',
      }));
      Object.assign(query, {
        pageNum: 1,
        keyword: undefined,
        kind: undefined,
        customerId: undefined,
        brandId: undefined,
        categoryId: undefined,
        materialCategoryId: undefined,
        published: undefined,
        extensionFilter: undefined,
        headerSort: undefined,
        headerFilters: undefined,
      });
      void reload();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    ++request;
    ++epoch.value;
  });

  const displayedColumns = computed(() => company.value?.arranged ?? columns.value);
  const { columns: personalListColumns, visible: includesColumn, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => company.value, () => recordColumns.value
  );
  const referenceColumns = useProductionReferences(() => rows.value, [
    {
      source: 'customer', label: '客户', slot: 'customerId',
      enabled: () => view('customerId') && includesColumn('customerId'), id: row => row.customerId,
    },
    {
      source: 'productBrand', label: '品牌', slot: 'brandId',
      enabled: () => view('brandId') && includesColumn('brandId'), id: row => row.brandId,
    },
    {
      source: 'productCategory', label: '款号分类', slot: 'categoryId',
      enabled: () => view('categoryId') && includesColumn('categoryId'), id: row => row.categoryId,
    },
    {
      source: 'materialCategory', label: '物料分类', slot: 'materialCategoryId',
      enabled: () => view('materialCategoryId') && includesColumn('materialCategoryId'), id: row => row.materialCategoryId,
    },
  ]);
  const recordColumns = computed(() => [...displayedColumns.value, ...referenceColumns.value]);
</script>
<style scoped>
  .quality-plan {
    min-width: 0;
    container-type: inline-size;
  }
</style>
