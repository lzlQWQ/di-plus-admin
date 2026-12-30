<template>
  <a-result v-if="!authorized" status="403" title="没有打印工作台查询权限" />
  <a-empty v-else-if="!options.length" description="暂无可打印的业务模块，请核对原模块查询和打印预览权限" />
  <div v-else-if="source" class="print-workbench">
    <a-form class="query-form" @submit="load(1)">
      <a-row class="query-form-row">
        <a-form-item label="来源模块" class="query-form-item">
          <a-select
            v-model:value="source"
            show-search
            option-filter-prop="label"
            :options="options"
            style="width: min(220px, 65vw)"
          />
        </a-form-item>
        <a-form-item label="关键词" class="query-form-item">
          <a-input
            v-model:value.trim="keyword"
            :placeholder="source === 'financeTradeFee' ? '财务单号' : '单号、编码或名称'"
            :maxlength="source === 'financeTradeFee' ? 60 : 100"
            allow-clear
            style="width: min(220px, 65vw)"
          />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
          </a-space>
        </a-form-item>
        <a-form-item class="query-form-item">
          <QuickFilter :key="source" :module="source" :value="filter" @apply="applyFilter" />
        </a-form-item>
      </a-row>
    </a-form>
    <a-card :bordered="false" size="small">
      <div class="table-btn-block">
        <div class="table-operate-block">
          <PrintPreview ref="preview" :module="source" :ids="printIds" :disabled="loading" />
          <RouterLink :to="modules[source].path">打开{{ modules[source].title }}</RouterLink>
          <span class="hint">勾选后可批量预览，单次最多 20 条。内容以重新读取的原单为准。</span>
        </div>
        <div class="table-setting-block">
          <TableOperator v-model="columns" :table-id="TABLE_ID_CONST.BUSINESS.PRINT_WORKBENCH" :refresh="refresh" @columns-state="referenceSettingsChanged" />
        </div>
      </div>
      <a-alert v-if="failed" type="error" show-icon message="无法读取当前来源，请检查权限后刷新" />
      <RecordTable
        v-else
        :columns="personalListColumns"
        :data-source="rows"
        :loading="loading"
        v-bind="list.table"
        :query="header"
        :pagination="false"
        row-key="id"
        size="small"
        bordered
        :scroll="{ x: 'max-content' }"
        @query-change="load(1)"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'record'">{{ [record.code, record.label].filter(Boolean).join(' · ') || '未提供可见编号或名称' }}</template>
          <a-button v-else-if="column.dataIndex === 'preview'" size="small" type="link" @click.stop="preview?.showModal([record.id])">预览</a-button>
        </template>
      </RecordTable>
      <div v-if="!failed" class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          :current="page"
          :total="total"
          :page-size="size"
          :page-size-options="PAGE_SIZE_OPTIONS"
          :show-total="showTableTotal"
          show-quick-jumper
          show-size-changer
          show-less-items
          @change="pageChange"
        />
      </div>
    </a-card>
  </div>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useSourceColumns } from '/@/components/business/workforce/references';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { RouterLink } from 'vue-router';
  import { ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, getSessionGeneration, isCurrentSession } from '/@/lib/session-response';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { modules, type Module } from '/@/components/business/design/modules';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import PrintPreview from '/@/components/business/print/print-preview.vue';
  import { printApi } from '/@/api/business/print/print-api';
  import { canPreview, printableModules, type PrintSelection } from '/@/api/business/print/print-model';

  const user = useUserStore();
  const authorized = computed(() => user.permissionsReady && user.hasPermission('print:workbench:query'));
  const options = computed(() => authorized.value
    ? printableModules.filter(module => canPreview(module, user)).map(value => ({ label: modules[value].title, value })) : []);
  const source = ref<Module>();
  const preview = ref<InstanceType<typeof PrintPreview>>();
  const keyword = ref('');
  const filter = ref<string>();
  const total = ref(0);
  const page = ref(1);
  const size = ref(PAGE_SIZE);
  const loading = ref(false);
  const failed = ref(false);
  const rows = ref<PrintSelection[]>([]);
  const list = useRecordList(() => rows.value, {
    disabled: () => loading.value,
    open: row => preview.value?.showModal([row.id]),
  });
  const printIds = computed(() => list.targets.map(row => row.id));
  const columns = ref<(TableColumn & { headerQuery?: string })[]>([
    { dataIndex: 'record', title: '单号、编码或名称', width: 420, headerQuery: 'filter' },
    { dataIndex: 'preview', title: '操作', width: 96, headerQuery: 'resize' },
  ]);
  const header: HeaderQuery = {
    get headerFilters() {
      return keyword.value ? [{ field: 'record', value: keyword.value }] : [];
    },
    set headerFilters(next) {
      keyword.value = next?.find(item => item.field === 'record')?.value ?? '';
    },
  };
  let sequence = 0;

  function clear() {
    ++sequence;
    loading.value = false;
    preview.value?.close();
    list.clear();
    list.locate(undefined);
    rows.value = [];
    total.value = 0;
    failed.value = false;
  }

  async function load(next: number) {
    clear();
    const module = source.value;
    if (!module || !authorized.value || !canPreview(module, user)) return;
    if (module === 'financeTradeFee' && keyword.value.length > 60) {
      message.warning('财务单号筛选最多 60 个字符');
      return;
    }
    const session = captureSession();
    const token = sequence;
    loading.value = true;
    try {
      const { data } = await printApi.page(module, { page: next, size: size.value, keyword: keyword.value || undefined, extensionFilter: filter.value });
      if (token !== sequence || !isCurrentSession(session) || !authorized.value || !canPreview(module, user)) return;
      page.value = next;
      rows.value = data.rows;
      total.value = data.total;
    } catch {
      if (token === sequence && isCurrentSession(session)) failed.value = true;
    } finally {
      if (token === sequence) loading.value = false;
    }
  }

  function pageChange(next: number, count: number) {
    const target = size.value === count ? next : 1;
    size.value = count;
    void load(target);
  }
  function refresh() {
    void load(page.value);
  }
  function applyFilter(value?: string) {
    filter.value = value;
    void load(1);
  }
  function reset() {
    keyword.value = '';
    applyFilter();
  }
  watch([source, () => user.permissionVersion, () => user.fieldPermissions, getSessionGeneration], reset);
  watch(options, values => {
    if (!values.some(item => item.value === source.value)) source.value = values[0]?.value;
  }, { immediate: true });
  watch(() => PAGE_SIZE_OPTIONS.join(','), () => {
    if (!PAGE_SIZE_OPTIONS.includes(String(size.value))) pageChange(1, PAGE_SIZE);
  });
  onBeforeUnmount(clear);

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => undefined, () => [...columns.value, ...sourceFields.value], () => false,
  );
  const sourceFields = useSourceColumns<PrintSelection>(() => rows.value, () =>
    !!source.value && authorized.value && canPreview(source.value, user) && referenceVisible('record'), [
    { source: () => source.value, slot: 'printSource', label: '来源', id: (row) => row.id },
  ]);
</script>
<style scoped>
  .print-workbench { min-width: 0; }
  .hint { color: var(--di-secondary); }
</style>
