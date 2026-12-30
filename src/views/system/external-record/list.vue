<template>
  <section v-if="allowed" class="external-records">
    <a-spin v-if="loadingModules" tip="正在加载业务模块…" />
    <a-empty v-else-if="!active" :description="emptyDescription">
      <a-button @click="loadModules">重新加载</a-button>
    </a-empty>
    <template v-else>
      <a-form class="query-form" @submit="search">
        <a-row class="query-form-row">
          <a-form-item class="query-form-item" label="业务模块">
            <a-select
              :value="active.kind"
              :options="modules"
              :field-names="{ value: 'kind', label: 'title' }"
              option-filter-prop="title"
              show-search
              style="width: 190px"
              @change="switchModule"
            />
          </a-form-item>
          <a-form-item v-if="canSearch" class="query-form-item" label="关键词">
            <a-input v-model:value="query.keyword" placeholder="外部单号或标题" :maxlength="120" allow-clear />
          </a-form-item>
          <a-form-item class="query-form-item" label="来源状态">
            <BooleanSelect v-model:value="query.withdrawn" true-label="已撤回" false-label="有效" placeholder="全部" :width="118" />
          </a-form-item>
          <a-form-item v-if="expanded && view('appId')" class="query-form-item" label="来源应用">
            <a-input v-model:value="query.appId" placeholder="完整应用 ID" :maxlength="40" allow-clear />
          </a-form-item>
          <a-form-item v-if="expanded && view('externalId')" class="query-form-item" label="外部主键">
            <a-input v-model:value="query.externalId" placeholder="完整外部记录键" :maxlength="100" allow-clear />
          </a-form-item>
          <a-form-item v-if="expanded && view('referenceNo')" class="query-form-item" label="关联单号">
            <a-input v-model:value="query.referenceNo" placeholder="完整关联单号" :maxlength="100" allow-clear />
          </a-form-item>
          <a-form-item class="query-form-item">
            <a-button type="primary" html-type="submit" :loading="loading"><SearchOutlined />查询</a-button>
            <a-button @click="reset"><ReloadOutlined />重置</a-button>
            <a-button v-if="exactFields.length" type="link" :aria-expanded="expanded" class="extra-toggle" @click="expanded = !expanded">
              {{ expanded ? '收起' : '更多' }}{{ !expanded && activeFilters ? ' (' + activeFilters + ')' : '' }}
              <UpOutlined v-if="expanded" /><DownOutlined v-else />
            </a-button>
          </a-form-item>
        </a-row>
      </a-form>
      <a-card size="small" :bordered="false">
        <div class="table-btn-block">
          <div class="table-operate-block">
            <a-button :disabled="!list.single || loading" @click="list.open(list.single)">详情</a-button>
            <span class="scope-note">更正已办记录不改变本地业务单据、库存或账务。</span>
          </div>
          <div class="table-setting-block">
            <TableOperator
              :key="columnKey"
              :model-value="defaults"
              :table-id="TABLE_ID_CONST.SYSTEM.EXTERNAL_RECORD"
              :refresh="load"
              @update:model-value="columns = $event"
            />
          </div>
        </div>
        <RecordTable
          v-bind="list.table"
          size="small"
          bordered
          row-key="id"
          :columns="columns"
          :query="query"
          :data-source="rows"
          :loading="loading"
          :pagination="false"
          :empty-hint="pageError ? '加载失败，请重新查询' : '可切换业务模块或调整查询条件'"
          @query-change="search"
        >
          <template #bodyCell="{ column, record }">
            <a-tag v-if="column.dataIndex === 'withdrawn'" :color="record.withdrawn ? 'default' : 'success'">
              {{ record.withdrawn ? '已撤回' : '有效' }}
            </a-tag>
            <a-button v-else-if="column.dataIndex === 'docNo' && record.docNo" class="record-link" type="link" @click="list.open(record)">
              {{ record.docNo }}
            </a-button>
            <template v-else>{{ record[column.dataIndex] ?? '—' }}</template>
          </template>
        </RecordTable>
        <div class="query-table-page">
          <span class="record-count">已选 {{ list.selected.length }} 条</span>
          <a-pagination
            :current="query.pageNum"
            :page-size="query.pageSize"
            :page-size-options="PAGE_SIZE_OPTIONS"
            :total="total"
            :show-total="showTableTotal"
            show-size-changer
            show-quick-jumper
            show-less-items
            @change="changePage"
          />
        </div>
      </a-card>
      <RecordDetail
        v-if="detailId"
        ref="detail"
        :id="detailId"
        :module="active"
        :navigation="list.navigation"
        @close="detailId = undefined"
        @reload-list="refreshAfterSave"
        @inaccessible="clearInaccessible"
      />
    </template>
  </section>
  <a-empty v-else description="未获外部已办记录查询权限" />
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { DownOutlined, ReloadOutlined, SearchOutlined, UpOutlined } from '@ant-design/icons-vue';
  import { externalRecordApi } from '/@/api/system/external-record-api';
  import type { ExternalModule, ExternalRecord, ExternalRecordQuery } from '/@/api/system/external-record-model';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import RecordDetail from './form.vue';

  defineOptions({ name: 'ExternalRecordList' });
  const user = useUserStore();
  const allowed = computed(() => user.permissionsReady && user.hasPermission('system:externalRecord:query'));
  const view = (field: keyof ExternalRecord) => user.canViewField('externalRecord', field);
  const canSearch = computed(() => view('docNo') && view('title'));
  const fields: [keyof ExternalRecord, string, number][] = [
    ['docNo', '外部单号', 196],
    ['withdrawn', '来源状态', 118],
    ['title', '标题', 240],
    ['sourceVersion', '来源版本', 190],
    ['completedAt', '外部办结时间', 190],
    ['referenceNo', '关联单号', 196],
    ['appId', '来源应用 ID', 240],
    ['externalId', '外部记录键', 210],
    ['reason', '撤回或恢复原因', 220],
    ['updateTime', '最近更新时间', 190],
    ['createTime', '首次同步时间', 190],
  ];
  const defaults = computed(() =>
    fields
      .filter(([field]) => ['withdrawn', 'createTime', 'updateTime'].includes(field) || view(field))
      .map(([dataIndex, title, width]) => ({ dataIndex, title, width, ellipsis: true }))
  );
  const columnKey = computed(() => defaults.value.map((col) => col.dataIndex).join(','));
  const columns = ref<TableColumn[]>([]);
  const modules = shallowRef<ExternalModule[]>([]);
  const active = shallowRef<ExternalModule>();
  const loadingModules = ref(false);
  const moduleError = ref(false);
  const inaccessible = ref(false);
  const emptyDescription = computed(() =>
    inaccessible.value
      ? '记录或权限已变化，本窗口的输入已清除。请确认访问权限后重新加载。'
      : moduleError.value
      ? '业务模块加载失败'
      : '暂无可查询的业务模块'
  );
  const loading = ref(false);
  const pageError = ref(false);
  const query = ref<ExternalRecordQuery>({ pageNum: 1, pageSize: PAGE_SIZE });
  const expanded = ref(false);
  const exactFields = computed(() => (['appId', 'externalId', 'referenceNo'] as const).filter(view));
  const activeFilters = computed(() => exactFields.value.filter((field) => query.value[field]?.trim()).length);
  const rows = shallowRef<ExternalRecord[]>([]);
  const total = ref(0);
  const detailId = ref<Id>();
  const detail = ref<InstanceType<typeof RecordDetail>>();
  const session = captureSession();
  const list = useRecordList(() => rows.value, {
    disabled: () => !allowed.value || loading.value || !isCurrentSession(session),
    isOpen: () => !!detailId.value,
    beforeLeave: (next) => !detailId.value || (next.id !== detailId.value && leaveDetail()),
    open: (row) => {
      detailId.value = row.id;
    },
  });
  let epoch = 0;
  const current = (request: number) => request === epoch && allowed.value && isCurrentSession(session);
  function clearPage() {
    list.clear();
    list.locate(undefined);
    detailId.value = undefined;
    rows.value = [];
    total.value = 0;
    pageError.value = false;
  }
  function clearInaccessible() {
    ++epoch;
    clearPage();
    modules.value = [];
    active.value = undefined;
    inaccessible.value = true;
  }
  async function loadModules() {
    const request = ++epoch;
    clearPage();
    modules.value = [];
    active.value = undefined;
    columns.value = defaults.value;
    moduleError.value = false;
    inaccessible.value = false;
    loadingModules.value = current(request);
    if (!loadingModules.value) return;
    try {
      const result = await externalRecordApi.modules();
      if (!current(request)) return;
      modules.value = result.data;
      active.value = result.data[0];
    } catch (error) {
      if (current(request)) {
        moduleError.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      if (request === epoch) loadingModules.value = false;
    }
    if (current(request) && active.value) reset();
  }
  // 保存并退出可能改变筛选结果。等列表刷新后再按主键定位下一条，避免切到旧对象。
  let pendingRefresh: Promise<void> | undefined;
  function refreshAfterSave() {
    pendingRefresh = list.refreshAfterSave(() => fetchPage(true), detailId.value);
  }
  async function leaveDetail() {
    if (!(await detail.value?.requestClose())) return false;
    await pendingRefresh;
    return allowed.value && isCurrentSession(session) && !detailId.value;
  }
  async function switchModule(kind: string) {
    const next = modules.value.find((item) => item.kind === kind);
    if (!next || active.value === next) return;
    if (detailId.value && !(await leaveDetail())) return;
    if (!modules.value.includes(next)) return;
    active.value = next;
    reset();
  }
  async function reset() {
    if (detailId.value && !(await leaveDetail())) return;
    query.value = { pageNum: 1, pageSize: query.value.pageSize };
    return fetchPage();
  }
  async function search() {
    if (detailId.value && !(await leaveDetail())) {
      Object.assign(query.value, appliedHeaders);
      return;
    }
    query.value.pageNum = 1;
    return fetchPage();
  }
  async function changePage(pageNum: number, pageSize: number) {
    if (detailId.value && !(await leaveDetail())) return;
    Object.assign(query.value, { pageNum, pageSize });
    return fetchPage();
  }
  async function load() {
    if (detailId.value && !(await leaveDetail())) return;
    return fetchPage();
  }
  let appliedHeaders: Pick<ExternalRecordQuery, 'headerSort' | 'headerFilters'>;
  async function fetchPage(keepDetail = false) {
    if (!active.value || !allowed.value || !isCurrentSession(session)) return;
    const request = ++epoch;
    if (!keepDetail) clearPage();
    else pageError.value = false;
    loading.value = true;
    const params = query.value;
    appliedHeaders = { headerSort: params.headerSort, headerFilters: params.headerFilters };
    try {
      const { data } = await externalRecordApi.page(active.value.kind, {
        ...params,
        keyword: canSearch.value ? params.keyword?.trim() || undefined : undefined,
        externalId: view('externalId') ? params.externalId?.trim() || undefined : undefined,
        referenceNo: view('referenceNo') ? params.referenceNo?.trim() || undefined : undefined,
        appId: view('appId') ? params.appId?.trim() || undefined : undefined,
      });
      if (!current(request)) return;
      rows.value = data.list;
      total.value = data.total;
    } catch (error) {
      if (current(request)) {
        pageError.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      if (request === epoch) loading.value = false;
    }
  }
  watch([allowed, columnKey, () => user.permissionVersion], loadModules, { immediate: true });
  onBeforeUnmount(() => ++epoch);
</script>

<style scoped lang="less">
  .external-records {
    min-width: 0;
  }
  .extra-toggle {
    padding-inline: 3px;
  }
  .scope-note {
    color: var(--di-secondary);
    font-size: 13px;
    text-wrap: balance;
  }
  .record-link {
    max-width: 100%;
    padding: 0;
    height: auto;
  }
  .record-link :deep(span) {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
