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
    <div v-if="tab === 'apps'" class="work">
      <div class="tools">
        <a-input v-model:value="keyword" placeholder="应用名称 / 应用 ID" allow-clear class="search" />
        <a-select v-model:value="active" :options="states" allow-clear placeholder="全部状态" class="select" />
        <a-button @click="load">刷新</a-button>
        <a-button v-if="can('add') && user.canEditField('openAppCreate', 'name')" type="primary" @click="start()">新建应用</a-button>
      </div>
      <RecordTable
        row-key="id"
        :columns="columns"
        :data-source="filtered"
        :pagination="false"
        :loading="loading"
        :scroll="{ x: 'max-content', y: 'max(220px, calc(100dvh - 320px))' }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'actions'">
            <a-space wrap>
              <a-button size="small" type="link" @click="start(record)">详情</a-button>
              <a-button v-if="can('grant')" type="link" size="small" @click="start(record, true)">授权</a-button>
              <a-button v-if="can('logs')" type="link" size="small" @click="showLogs(record)">日志</a-button>
            </a-space>
          </template>
          <a-tag v-else-if="column.key === 'enabled'" :color="record.enabled ? 'success' : 'default'">{{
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
    <div v-else-if="tab === 'logs'" class="work">
      <div class="tools">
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
        <a-input v-if="logView('requestId')" v-model:value="rid" placeholder="完整请求 ID" allow-clear class="search" @press-enter="queryLogs" />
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
        <a-button type="primary" @click="queryLogs">查询</a-button><a-button @click="reset">重置</a-button>
      </div>
      <RecordTable
        row-key="id"
        :columns="logColumns"
        :data-source="logs"
        :loading="loading"
        :pagination="false"
        :scroll="{ x: 'max-content', y: 'max(210px,calc(100dvh - 380px))' }"
      >
        <template #bodyCell="{ column, record }">
          <a-tag v-if="column.key === 'success'" :color="record.success ? 'success' : record.code === 'PENDING' ? 'processing' : 'error'">{{
            record.success ? '成功' : record.code === 'PENDING' ? '待确认' : '失败'
          }}</a-tag>
          <template v-else-if="column.key === 'delegated'">{{
            record.actor == null && !record.delegated ? '—' : record.delegated ? '人员代办' : '应用'
          }}</template>
          <template v-else-if="column.key === 'duration'">{{ record.duration == null ? '—' : record.duration + ' ms' }}</template>
          <template v-else>{{ record[column.key] ?? '—' }}</template>
        </template>
      </RecordTable>
      <a-pagination
        v-model:current="page"
        v-model:page-size="size"
        :total="total"
        :show-total="showTableTotal"
        show-size-changer
        @change="fetchLogs"
      />
    </div>
    <div v-else-if="tab === 'docs'" class="work manual">
      <EndpointList v-show="guide === 'list'" fill />
      <section v-if="guide === 'auth'">
        <h4>首次调用</h4>
        <p>
          外部系统仅通过 HTTPS 访问 /openapi/ 下的业务路径。密钥仅签发时显示一次，放在服务端保管。每次发送新的 X-Request-Id，限 1–64
          位字母、数字、点、下划线和连字符。
        </p>
        <pre>
X-App-Id: &lt;应用 ID&gt;
X-App-Key: &lt;应用密钥&gt;
X-Request-Id: erp-20261224-0001
X-Act-As: &lt;可选，人员主键&gt;</pre
        >
        <p>未授权代办会按应用身份执行。请核对响应头 X-Execution-Mode 和返回的业务 code。超时先凭请求 ID 查日志和实际单据，勿换号盲重试。</p>
      </section>
      <section v-if="guide === 'help'">
        <h4>授权与异常处理</h4>
        专用账号需有菜单、操作、字段、数据范围及对应仓库权限。只读级别仅允许 GET。401 检查密钥及状态，403 检查权限，409 请求重复，429
        等待限流窗口结束。成功和失败的日志分别按应用设置清理。
      </section>
    </div>
    <Form v-if="editing" :row="editing.row" :grant="editing.grant" @close="editing = undefined" @saved="load" />
  </section>
</template>
<script setup lang="ts">
  import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { showTableTotal } from '/@/constants/common-const';
  import { platform, appLabels, logLabels, type AppRow } from '/@/api/system/open-api';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import EndpointList from './components/endpoint-list.vue';
  import Form from './form.vue';

  const user = useUserStore(),
    can = (op: string) => user.hasPermission('open:app:' + op),
    logView = (key: string) => user.canViewField('openCall', key);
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
    page = ref(1),
    size = ref(20),
    total = ref(0);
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
  const columns = computed(() => [
    ...['name', 'enabled', 'level', 'appId', 'rpm', 'successDays', 'failureDays', 'keyTime']
      .filter((k) => user.canViewField('openApp', k))
      .map((k) => column(k, appLabels)),
    { key: 'actions', title: '操作', width: 188, fixed: 'right' as const },
  ]);
  const logColumns = computed(() =>
    ['created', 'success', 'route', 'requestId', 'appId', 'actor', 'delegated', 'code', 'status', 'duration']
      .filter(logView)
      .map((k) => column(k, logLabels))
  );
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
        const r = await platform.logs({
          pageNum: page.value,
          pageSize: size.value,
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
  function queryLogs() {
    page.value = 1;
    fetchLogs();
  }
  function reset() {
    app.value = undefined;
    rid.value = '';
    success.value = undefined;
    queryLogs();
  }
  function showLogs(row: AppRow) {
    tab.value = 'logs';
    app.value = row.id;
    rid.value = '';
    success.value = undefined;
    queryLogs();
  }
  async function start(row?: AppRow, grant = false) {
    if (isCurrentSession(session)) editing.value = { row, grant };
  }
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
    gap: 14px;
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
    line-height: 1.75;
    overflow-wrap: anywhere;
  }
  .tools {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .search {
    width: min(290px, 100%);
  }
  .select {
    width: 155px;
  }
  .hint {
    opacity: 0.72;
  }
  .ant-pagination {
    align-self: flex-end;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  pre {
    padding: 12px 16px;
    background: rgba(115, 88, 193, 0.08);
    overflow: auto;
    border-radius: 6px;
  }
</style>
