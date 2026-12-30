<template>
  <section class="hub" :class="{ 'docs-hub': tab === 'docs' }">
    <a-tabs v-model:active-key="tab" @change="refresh">
      <a-tab-pane v-if="can('query')" key="apps" tab="应用管理" />
      <a-tab-pane v-if="can('logs')" key="logs" tab="调用日志" />
      <a-tab-pane v-if="can('catalog')" key="docs" tab="接入文档" />
    </a-tabs>
    <a-radio-group v-if="tab === 'docs' && can('catalog')" class="guide" v-model:value="guide" size="small" aria-label="接入指南">
      <a-radio-button value="list">接口目录</a-radio-button>
      <a-radio-button value="auth">认证与防重</a-radio-button>
      <a-radio-button value="help">授权与异常处理</a-radio-button>
    </a-radio-group>
    <div v-if="tab === 'apps' && can('query')" class="work">
      <div class="query-form">
        <div class="query-form-row live-filters">
          <a-input v-if="appView('name') || appView('appId')" v-model:value="keyword" placeholder="应用名称 / 应用 ID" allow-clear class="search" />
          <a-select v-if="appView('enabled')" v-model:value="active" :options="states" allow-clear placeholder="全部状态" class="select" />
        </div>
      </div>
      <div class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-if="canCreate" type="primary" :disabled="!!editing" @click="start()">新建应用</a-button>
          <a-button :disabled="!selected || !!editing" @click="list.open()">详情</a-button>
          <a-button v-if="can('grant')" :disabled="!selected || !!editing" @click="selected && start(selected, true)">授权</a-button>
          <a-button v-if="can('logs')" :disabled="!selected || !!editing" @click="selected && showLogs(selected)">日志</a-button>
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="appDefaults.length"
            :key="columnKey"
            :model-value="appDefaults"
            :refresh="load"
            :table-id="TABLE_ID_CONST.SYSTEM.OPEN_APP"
            @update:model-value="columns = $event"
          />
          <a-button v-else :loading="loading" @click="load">刷新</a-button>
        </div>
      </div>
      <RecordTable
        size="small"
        bordered
        row-key="id"
        :key="columnKey"
        :columns="columns"
        :custom-row="list.customRow"
        @rows-change="displayRows = $event"
        :local-value="displayField"
        :data-source="filtered"
        :pagination="false"
        :loading="loading"
        :scroll="{ x: 'max-content', y: 'max(220px, calc(100dvh - 320px))' }"
      >
        <template #bodyCell="{ column, record }">
          <a-tag v-if="column.key === 'enabled'" :color="record.enabled ? 'success' : 'default'">{{
            record.enabled ? '已启用' : '已停用'
          }}</a-tag>
          <template v-else-if="column.key === 'level'">{{ record.level === 'WRITE' ? '读写' : '只读' }}</template>
          <template v-else-if="column.key === 'keyTime'">{{ record.keyTime || '未签发' }}</template>
          <template v-else-if="['successDays', 'failureDays'].includes(column.key)">{{ record[column.key] }} 天</template>
          <template v-else>{{ record[column.key] ?? '—' }}</template>
        </template>
      </RecordTable>
      <p class="hint">新应用默认停用。先为专用账号分配业务权限，再选接口、签发密钥并启用。</p>
    </div>
    <a-alert
      v-else-if="tab === 'logs' && !pageSizeOptions.length"
      type="warning"
      show-icon
      message="调用日志每页最多显示 100 条，请联系管理员在分页设置中添加不超过 100 条的选项。"
    />
    <div v-else-if="tab === 'logs'" class="work">
      <div class="table-btn-block log-toolbar">
        <div class="query-form-row live-filters log-filters">
          <a-select
            v-if="can('query')"
            v-model:value="app"
            :options="choices"
            placeholder="全部应用"
            class="search"
            allow-clear
            show-search
            option-filter-prop="label"
          />
          <a-input v-if="logView('requestId')" v-model:value="rid" placeholder="完整请求 ID" allow-clear class="request-id" @press-enter="queryLogs" />
          <a-select
            v-if="logView('success')"
            v-model:value="success"
            :options="[
              { label: '成功', value: 1 },
              { label: '失败 / 未确认', value: 0 },
            ]"
            placeholder="全部结果"
            class="select"
            allow-clear
          />
          <div class="log-actions">
            <a-button type="primary" @click="queryLogs">查询</a-button>
            <a-button @click="reset">重置</a-button>
          </div>
        </div>
        <div v-if="logDefaults.length" class="table-setting-block">
          <TableOperator
            :key="logColumnKey"
            :model-value="logDefaults"
            :refresh="fetchLogs"
            :table-id="TABLE_ID_CONST.SYSTEM.OPEN_CALL"
            @update:model-value="logColumns = $event"
          />
        </div>
      </div>
      <RecordTable
        size="small"
        bordered
        row-key="id"
        :columns="logColumns"
        :query="queryForm"
        @query-change="queryLogs"
        :data-source="logs"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'max(210px,calc(100dvh - 380px))' }"
      >
        <template #bodyCell="{ column, record }">
          <a-tag v-if="column.key === 'success'" :color="record.success ? 'success' : record.code === 'PENDING' ? 'processing' : 'error'">{{
            record.success ? '成功' : !logView('code') ? '失败 / 未确认' : record.code === 'PENDING' ? '待确认' : '失败'
          }}</a-tag>
          <template v-else-if="column.key === 'delegated'">{{
            record.actor == null && !record.delegated ? '—' : record.delegated ? '人员代办' : '应用'
          }}</template>
          <template v-else-if="column.key === 'duration'">{{ record.duration == null ? '—' : record.duration + ' ms' }}</template>
          <template v-else>{{ record[column.key] ?? '—' }}</template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <a-pagination
          v-model:current="queryForm.pageNum"
          v-model:page-size="queryForm.pageSize"
          :page-size-options="pageSizeOptions"
          show-less-items
          show-quick-jumper
          :total="total"
          :show-total="showTableTotal"
          show-size-changer
          @change="fetchLogs"
        />
      </div>
    </div>
    <div v-else-if="tab === 'docs' && can('catalog')" class="work manual">
      <EndpointList v-show="guide === 'list'" fill />
      <section v-if="guide === 'auth'">
        <h4>首次调用</h4>
        <p>
          外部系统可通过 HTTP 或 HTTPS 访问 /openapi/，建议使用 HTTPS。密钥仅签发时显示一次，放在服务端保管。
          每次发送新的 X-Request-Id，限 1–64 位字母、数字、点、下划线和连字符。
        </p>
        <pre>
X-App-Id: &lt;应用 ID&gt;
X-App-Key: &lt;应用密钥&gt;
X-Request-Id: erp-20261224-0001
X-Act-As: &lt;可选，人员主键&gt;</pre
        >
        <p>未指定代办时以应用专用账号执行。档案互通的接收与回执查询仅限应用自己的账号调用，携带 X-Act-As 会返回 403 ENDPOINT_DENIED。</p>
        <p>其他接口使用 X-Act-As 时，代办人必须在授权名单内并具有对应业务权限。名单外人员返回 403 DELEGATE_DENIED。</p>
        <p>请核对响应头 X-Execution-Mode 和业务 code。超时先凭请求 ID 查日志和实际单据，勿换号盲重试。</p>
      </section>
      <section v-if="guide === 'help'">
        <h4>授权与异常处理</h4>
        <p>专用账号需有菜单、操作、字段、数据范围及对应仓库权限。只读级别仅允许 GET。可在应用授权中按接口、模块进一步限制字段。</p>
        <p>读取动态字段引用时，需单独授权对应的 GET /openapi/pageFields/{kind}/references。只授权字段定义无法读取引用值。</p>
        <p>401 检查密钥及状态，403 检查权限，409 请求重复，429 等待限流窗口结束。成功和失败的日志分别按应用设置清理。</p>
      </section>
    </div>
    <Form
      v-if="editing"
      ref="editor"
      :row="editing.row"
      :grant="editing.grant"
      :navigation="editing.row && !editing.grant && tab === 'apps' ? list.navigation : undefined"
      @close="editing = undefined"
      @refresh="load"
      @saved="list.refreshAfterSave(load)"
    />
  </section>
</template>
<script setup lang="ts">
  import { ref, shallowRef, computed, reactive, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { platform, appLabels, logLabels, type AppRow } from '/@/api/system/open-api';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import EndpointList from './components/endpoint-list.vue';
  import Form from './form.vue';

  const user = useUserStore(),
    can = (op: string) => user.hasPermission('open:app:' + op),
    appView = (key: string) => user.canViewField('openApp', key),
    logView = (key: string) => user.canViewField('openCall', key) && (key !== 'actor' || user.canViewField('systemUser', 'realName'));
  const guide = ref('list');
  const tab = ref(can('query') ? 'apps' : can('logs') ? 'logs' : 'docs'),
    keyword = ref(''),
    active = ref<number>(),
    loading = ref(false);
  const rows = ref<AppRow[]>([]),
    logs = ref<AppRow[]>([]),
    editing = ref<{ row?: AppRow; grant: boolean }>();
  const app = ref<string>(),
    rid = ref(''),
    success = ref<number>(),
    total = ref(0);
  // 调用日志沿用服务端每页最多 100 条的限制。
  const pageSizeOptions = computed(() => PAGE_SIZE_OPTIONS.filter((value) => Number(value) <= 100));
  const queryForm = reactive<HeaderQuery & { pageNum: number; pageSize: number }>({ pageNum: 1, pageSize: PAGE_SIZE });
  const states = [
    { label: '已启用', value: 1 },
    { label: '已停用', value: 0 },
  ];
  const choices = computed(() => rows.value.map((r) => ({ value: r.id, label: r.name || r.appId || '未授权名称' })));
  const filtered = computed(() =>
    rows.value.filter(
      (r) =>
        (active.value == null || Number(r.enabled) === active.value) &&
        [r.name, r.appId].join(' ').toLowerCase().includes(keyword.value.trim().toLowerCase())
    )
  );
  const column = (key: string, titles: Record<string, string>) => ({
    key,
    dataIndex: key,
    title: titles[key],
    width:
      key === 'appId'
        ? 300
        : key === 'route' || key === 'requestId'
        ? 330
        : ['keyTime', 'created', 'updated'].includes(key)
        ? 195
        : key === 'name'
        ? 190
        : 135,
  });
  const appDefaults = computed(() =>
    ['name', 'enabled', 'level', 'appId', 'rpm', 'successDays', 'failureDays', 'keyTime']
      .filter(appView)
      .map((k) => column(k, appLabels)),
  );
  const canCreate = computed(() => can('add') && user.canEditField('openAppCreate', 'name'));
  const displayRows = shallowRef<AppRow[]>([]);
  const editor = ref<InstanceType<typeof Form>>();
  const locked = () => loading.value || tab.value !== 'apps' || !can('query') || (!!editing.value && (!editing.value.row || editing.value.grant));
  const list = useRecordList(() => displayRows.value, {
    disabled: locked,
    isOpen: () => !!editing.value?.row,
    open: (row) => start(row),
    beforeLeave: async (next) => {
      if (!editing.value) return true;
      if (editing.value.row?.id === next.id || !(await editor.value?.requestClose())) return false;
      await nextTick();
      return !editing.value;
    },
  });
  const selected = computed(() => locked() ? undefined : list.current);
  const columns = ref(appDefaults.value);
  const columnKey = computed(() => appDefaults.value.map((col) => col.dataIndex).join(','));
  watch(columnKey, () => {
    columns.value = appDefaults.value;
    keyword.value = '';
    active.value = undefined;
    rows.value = [];
    if (tab.value === 'apps' && can('query')) load();
  });
  function displayField(row: AppRow, field: string) {
    if (field === 'enabled') return row.enabled ? '已启用' : '已停用';
    if (field === 'level') return row.level === 'WRITE' ? '读写' : '只读';
    if (field === 'keyTime') return row.keyTime || '未签发';
    return row[field];
  }
  const logDefaults = computed(() =>
    ['created', 'success', 'route', 'requestId', 'appId', 'actor', 'delegated', 'code', 'status', 'duration']
      .filter(logView)
      .map((k) => column(k, logLabels))
  );
  const logColumns = ref(logDefaults.value);
  const logColumnKey = computed(() => logDefaults.value.map((col) => col.dataIndex).join(','));
  watch(logColumnKey, () => {
    logColumns.value = logDefaults.value;
    logs.value = [];
    total.value = 0;
    if (tab.value === 'logs' && can('logs')) reset();
  });
  let epoch = 0;
  const session = captureSession();
  async function fetchData(kind: string) {
    const id = ++epoch;
    loading.value = true;
    try {
      if (kind === 'apps' && can('query')) {
        const r = await platform.list();
        if (id === epoch && isCurrentSession(session)) rows.value = r.data;
      }
      if (kind === 'logs' && can('logs')) {
        const sizes = pageSizeOptions.value;
        if (!sizes.length) {
          logs.value = [];
          total.value = 0;
          return;
        }
        if (!sizes.includes(String(queryForm.pageSize))) {
          queryForm.pageSize = sizes.includes(String(PAGE_SIZE)) ? PAGE_SIZE : Number(sizes[sizes.length - 1]);
          queryForm.pageNum = 1;
        }
        const r = await platform.logs({
          ...queryForm,
          app: app.value,
          requestId: rid.value.trim() || undefined,
          success: success.value == null ? undefined : !!success.value,
        });
        if (id === epoch && isCurrentSession(session)) {
          logs.value = r.data.list;
          total.value = r.data.total;
        }
      }
    } finally {
      if (id === epoch) loading.value = false;
    }
  }
  const load = () => fetchData('apps'),
    fetchLogs = () => fetchData('logs'),
    refresh = () => fetchData(tab.value);
  watch(pageSizeOptions, (sizes, previous) => {
    if (tab.value === 'logs' && (!previous.length || !sizes.includes(String(queryForm.pageSize)))) queryLogs();
  });
  function queryLogs() {
    queryForm.pageNum = 1;
    fetchLogs();
  }
  function reset() {
    clearLogFilters();
  }
  function showLogs(row: AppRow) {
    if (editing.value || !can('logs') || !isCurrentSession(session)) return;
    tab.value = 'logs';
    clearLogFilters(row.id);
  }
  function clearLogFilters(appId?: string) {
    app.value = appId;
    rid.value = '';
    success.value = undefined;
    queryForm.headerFilters = [];
    queryForm.headerSort = undefined;
    queryLogs();
  }
  function start(row?: AppRow, grant = false) {
    if (editing.value || !isCurrentSession(session) || !can('query') || tab.value !== 'apps') return;
    if (row ? loading.value || (grant && !can('grant')) : !canCreate.value) return;
    editing.value = { row, grant };
  }
  watch(() => [user.permissionsReady, user.permissionVersion], () => {
    ++epoch;
    editing.value = undefined;
    app.value = undefined;
    rows.value = [];
    logs.value = [];
    total.value = 0;
    displayRows.value = [];
    tab.value = can('query') ? 'apps' : can('logs') ? 'logs' : 'docs';
    void refresh();
  });
  onMounted(refresh);
  onBeforeUnmount(() => epoch++);
</script>
<style scoped lang="less">
  .hub {
    height: 100%;
    min-height: 0;
    background: var(--di-surface);
    padding: 0 16px 16px;
    overflow: auto;
  }
  .work {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .docs-hub {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-rows: auto minmax(0, 1fr);
  }
  .docs-hub > .guide {
    align-self: center;
    margin-bottom: 16px;
  }
  .docs-hub > .manual {
    grid-column: 1/-1;
  }
  @media (max-width: 600px) {
    .hub {
      padding-inline: 10px;
    }
    .hub > .ant-tabs :deep(.ant-tabs-tab + .ant-tabs-tab) {
      margin-inline-start: 12px;
    }
    .manual > section pre {
      padding: 10px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  }
  @media (max-width: 900px) {
    .docs-hub {
      display: flex;
      flex-direction: column;
    }
    .docs-hub > .guide {
      align-self: flex-start;
      margin-bottom: 10px;
    }
  }
  .docs-hub > .ant-tabs {
    flex: none;
  }
  .manual {
    flex: 1;
    min-height: 0;
    gap: 12px;
  }
  .docs-hub > .guide {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .manual > section {
    min-height: 0;
    overflow: auto;
    line-height: 1.75;
    overflow-wrap: anywhere;
  }
  .live-filters {
    display: flex;
    align-items: center;
    min-width: 0;
    flex-wrap: wrap;
    gap: 8px;
  }
  .query-form:has(.live-filters > *) {
    margin-bottom: 12px;
  }
  .search {
    width: min(290px, 100%);
  }
  .select {
    width: min(155px, 100%);
  }
  .log-toolbar {
    container-type: inline-size;
    .table-setting-block {
      display: flex;
      align-items: center;
      :deep(.table-tool-actions) {
        min-height: var(--table-control-height);
      }
    }
  }
  .log-filters {
    flex: 1 1 0;
    .search {
      width: min(236px, 100%);
    }
    .request-id {
      width: min(328px, 100%);
    }
    .select {
      width: min(144px, 100%);
    }
  }
  .log-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  @container (max-width: 680px) {
    .log-filters {
      flex-basis: 100%;
      .search,
      .request-id {
        flex: 1 1 210px;
      }
    }
  }
  .hint {
    margin-top: 14px;
    opacity: 0.72;
  }
  pre {
    padding: 12px 16px;
    background: rgba(115, 88, 193, 0.08);
    overflow: auto;
    border-radius: 6px;
  }
</style>
