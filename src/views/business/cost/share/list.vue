<template>
  <section v-if="can('query')" :key="generation" class="share-list">
    <a-form class="query-form" :model="filters" :disabled="busy" @finish="search">
      <a-row class="query-form-row">
        <a-form-item v-if="view('number')" class="query-form-item">
          <a-input v-model:value.trim="filters.number" allow-clear placeholder="分摊单号" :maxlength="64" />
        </a-form-item>
        <a-form-item v-if="view('status')" class="query-form-item">
          <a-select v-model:value="filters.status" allow-clear placeholder="全部状态" style="width: 130px" :options="choices" />
        </a-form-item>
        <a-form-item class="query-form-item"
          ><a-space>
            <a-button type="primary" html-type="submit" :loading="busy"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
          </a-space></a-form-item
        >
      </a-row>
      <FieldFilters @change="filters.extensionFilter = $event" />
    </a-form>
    <a-card size="small" :bordered="false">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="can('add')" type="primary" :disabled="busy || opened" @click="create"><PlusOutlined />新建</a-button>
          <a-button :disabled="busy || opened || !list.single" @click="list.open(list.single)">详情</a-button>
          <span>含工资的总额在详情核验来源后显示</span>
        </div>
        <div class="table-setting-block">
          <TableOperator
            :key="columnKey"
            :model-value="columns"
            :table-id="TABLE_ID_CONST.BUSINESS.COST_SHARE"
            :refresh="refresh"
            @update:model-value="applyColumns"
          />
        </div>
      </div>
      <a-alert v-if="failed" type="error" message="分摊单加载失败，请重新查询" show-icon />
      <a-empty v-else-if="!columns.length" description="没有可见列，请检查列设置和字段授权" />
      <RecordTable
        v-else
        v-bind="list.table"
        empty-hint="分摊项目可选已确认核算的制单，也可使用独立制造项目"
        row-key="id"
        bordered
        size="small"
        :columns="columns"
        :query="paging"
        :data-source="rows"
        :loading="busy"
        :scroll="{ x: 'max-content' }"
        :pagination="false"
        @query-change="search"
      >
        <template #bodyCell="{ column, text, record }">
          <a v-if="column.dataIndex === 'number'" @click.stop="list.open(record)" @dblclick.stop>{{ text }}</a>
          <a-tag v-else-if="column.dataIndex === 'status'" :color="text === 'POSTED' ? 'green' : text === 'DRAFT' ? 'blue' : undefined">{{
            states[text as keyof typeof states]
          }}</a-tag>
          <template v-else-if="!Object.hasOwn(headings, column.dataIndex)">{{ design.display(column.dataIndex, record) }}</template>
          <template v-else-if="column.align === 'right'">{{ text == null ? '—' : displayDecimal(text) }}</template>
          <template v-else>{{ text || '—' }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="paging.pageNum"
          :page-size="paging.pageSize"
          :total="total"
          :page-size-options="PAGE_SIZE_OPTIONS"
          show-size-changer
          show-quick-jumper
          :show-total="showTableTotal"
          @change="page"
        />
      </div>
    </a-card>
    <ShareForm ref="detail" :navigation="list.navigation" @reload-list="refresh" />
  </section>
</template>
<script setup lang="ts">
  import { computed, reactive, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { SearchOutlined, ReloadOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import { provideDesign } from '/@/components/business/design/page-design';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import { costShareApi } from '/@/api/business/cost/share/share-api';
  import { headings, states, type Query, type Sheet } from '/@/api/business/cost/share/share-model';
  import ShareForm from '/@/views/business/cost/share/form.vue';

  const user = useUserStore(),
    design = provideDesign('costShare', true);
  const view = (key: string) => user.canViewField('costShare', key);
  const can = (key: string) => user.permissionsReady && user.hasPermission('cost:share:' + key);
  const choices = Object.entries(states).map(([value, label]) => ({ value, label }));
  const filters = ref<Partial<Query>>({}),
    paging = reactive<Query>({ pageNum: 1, pageSize: PAGE_SIZE });
  const rows = ref<Sheet[]>([]),
    total = ref(0),
    busy = ref(false),
    failed = ref(false),
    generation = ref(0);
  const detail = ref<InstanceType<typeof ShareForm>>();
  const opened = computed(() => !!detail.value?.opened);
  const list = useRecordList(() => rows.value, {
    disabled: () => busy.value || !!detail.value?.busy,
    isOpen: () => opened.value,
    beforeLeave: () => detail.value?.requestClose() ?? true,
    open: (row) => {
      return detail.value?.showModal(row.id);
    },
  });
  const base = computed<TableColumn[]>(() => [
    ...Object.entries(headings)
      .filter(([key]) => view(key) && !design.schema.value?.appearance.hidden.includes(key))
      .map(([dataIndex, title]) => ({
        title,
        dataIndex,
        width: dataIndex === 'number' ? 200 : 144,
        align: ['expense', 'adjustment', 'amount'].includes(dataIndex) ? 'right' : undefined,
        headerQuery: ['number', 'date', 'subject', 'remark'].includes(dataIndex) ? true : ('resize' as const),
      })),
    ...design.columns.value.filter((column) => !design.schema.value?.appearance.hidden.includes(column.dataIndex)),
  ]);
  const columnKey = computed(() => base.value.map((c) => c.dataIndex + ':' + c.title).join('/'));
  const columns = ref<TableColumn[]>([]);
  function applyColumns(next: TableColumn[]) {
    columns.value = permittedColumns(next, (c) => base.value.some((item) => item.dataIndex === c.dataIndex));
  }
  watch(base, () => applyColumns(base.value), { immediate: true });
  function create() {
    const missing = (['date', 'subject', 'expense'] as const).filter((key) => !view(key) || !user.canEditField('costShareCreate', key));
    if (missing.length) return message.warning('需要新增及查看权限 ' + missing.map((key) => headings[key]).join('、'));
    void detail.value?.showModal();
  }
  let sequence = 0;
  async function refresh() {
    if (!can('query') || (opened.value && !(await detail.value?.requestClose()))) return;
    const session = captureSession(),
      token = ++sequence;
    const valid = () => token === sequence && isCurrentSession(session);
    list.clear();
    list.locate(undefined);
    rows.value = [];
    total.value = 0;
    busy.value = true;
    failed.value = false;
    try {
      const { data } = await costShareApi.page({ ...filters.value, ...paging });
      if (!valid()) return;
      rows.value = data.list;
      total.value = data.total;
    } catch {
      if (valid()) {
        failed.value = true;
        errorReporter.captureError(new Error('成本分摊查询失败'));
      }
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  function page(num: number, size: number) {
    paging.pageNum = paging.pageSize === size ? num : 1;
    paging.pageSize = size;
    void refresh();
  }
  function search() {
    page(1, paging.pageSize);
  }
  function reset() {
    filters.value = {};
    design.filters.value = {};
    paging.headerFilters = [];
    paging.headerSort = undefined;
    search();
  }
  watch(
    [() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')],
    () => {
      sequence++;
      generation.value++;
      busy.value = false;
      rows.value = [];
      reset();
    },
    { immediate: true }
  );
</script>
<style scoped>
  .share-list {
    min-width: 0;
  }
  .table-operate-block span {
    color: var(--ant-color-text-secondary);
    font-size: 12px;
  }
</style>
