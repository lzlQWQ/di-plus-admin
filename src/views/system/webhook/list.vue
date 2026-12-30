<template>
  <section class="hook-page">
    <a-tabs v-model:active-key="tab">
      <a-tab-pane v-if="can('query')" key="list" tab="Webhook 配置">
        <div class="query-form">
          <div class="query-form-row live-filters">
            <a-input-search v-model:value="search" placeholder="搜索配置、分类、业务动作或接口" allow-clear />
            <a-select v-model:value="category" :options="groups" show-search option-filter-prop="label" />
            <a-select show-search option-filter-prop="label" v-model:value="archive" :options="moduleOptions" />
          </div>
        </div>
        <div class="table-btn-block">
          <div class="table-operate-block">
            <a-button v-if="can('add') && allowedModules.length" type="primary" :disabled="locked() || editor?.open" @click="create(false)"
              ><PlusOutlined />新建按钮通知</a-button
            >
            <a-button v-if="can('add') && can('bind')" :disabled="locked() || editor?.open" @click="create(true)">
              <PlusOutlined />新建业务订阅
            </a-button>
            <a-button :disabled="!selected" @click="list.open()">详情</a-button>
            <a-button v-if="can('logs')" :disabled="!selected" @click="selected && (log = selected)">投递日志</a-button>
            <a-popconfirm
              v-if="can('status')"
              :key="selected?.id"
              :disabled="!mayToggle"
              :title="selected?.disabled ? '重新启用此配置？' : '停用后将取消待发送的通知，继续吗？'"
              @confirm="selected && toggle(selected)"
            >
              <a-button :disabled="!mayToggle" :danger="!!selected && !selected.disabled">{{ !selected ? '启停' : selected.disabled ? '启用' : '停用' }}</a-button>
            </a-popconfirm>
          </div>
          <div class="table-setting-block">
            <TableOperator
              v-if="options"
              :key="columnKey"
              :model-value="appDefaults"
              :refresh="load"
              :table-id="TABLE_ID_CONST.SYSTEM.WEBHOOK"
              @update:model-value="columns = $event"
            />
            <a-button v-else :loading="busy" @click="load">刷新</a-button>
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
          :loading="busy"
          :scroll="{ x: 760, y: 'max(220px,calc(100dvh - 330px))' }"
          :pagination="false"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'archive'">
              <span v-if="operations.has(record.resource)" class="operation">
                {{ operationTitle(operations.get(record.resource)) }}
                <small>{{ operations.get(record.resource)?.key }}</small>
              </span>
              <template v-else>{{ displayField(record, 'resource') }}</template>
            </template>
            <a-badge
              v-else-if="column.key === 'status'"
              :status="record.disabled ? 'default' : 'success'"
              :text="record.disabled ? '停用' : '启用'"
            />
            <template v-else>{{ record[column.dataIndex] }}</template>
          </template>
        </RecordTable>
      </a-tab-pane>
      <a-tab-pane v-if="can('logs')" key="logs" tab="投递日志"><DeliveryLog v-if="tab === 'logs'" :operations="operations" /></a-tab-pane>
    </a-tabs>
    <HookForm ref="editor" :navigation="list.navigation" :operations="operations" @saved="list.refreshAfterSave(load, $event)" />
    <a-drawer v-if="log" open :title="log.name ? log.name + ' · 投递日志' : '投递日志'" :width="'min(720px,100vw)'" @close="log = undefined"
      ><DeliveryLog :id="log.id" :operations="operations"
    /></a-drawer>
  </section>
</template>
<script setup lang="ts">
  import { ref, computed, watch, shallowRef } from 'vue';
  import { message } from 'ant-design-vue';
  import { PlusOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { modules } from '/@/components/business/design/modules';
  import { archives, hooksApi, canToggle, operationLabel, operationTitle, isOperation, type HookOperation, type Hook, type Options } from './hooks';
  import DeliveryLog from './delivery-log.vue';
  import HookForm from './form.vue';
  const user = useUserStore(),
    can = (op: string) => user.hasPermission('system:webhook:' + op);
  const allowedModules = computed(() => archives.filter(({ value }) => user.permissionsReady && user.hasPermission(modules[value].permission + ':query')));
  const operations = shallowRef(new Map<string, HookOperation>());
  const moduleOptions = computed(() => [
    { value: '', label: '全部模块和动作' },
    ...Array.from(operations.value.values(), (op) => ({ value: op.resource, label: operationLabel(op) })),
    ...allowedModules.value,
  ]);
  watch(moduleOptions, (list) => {
    if (!list.some(({ value }) => value === archive.value)) archive.value = '';
  });
  const tab = ref(can('query') ? 'list' : 'logs'),
    options = ref<Options>(),
    editor = ref<InstanceType<typeof HookForm>>(),
    log = ref<Hook>();
  const busy = ref(false),
    search = ref(''),
    category = ref(''),
    archive = ref('');
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useRecordList } from '/@/components/framework/record-list';
  const appDefaults = computed(() => [
    ...(options.value?.view.includes('category') ? [{ key: 'category', dataIndex: 'category', title: '分类', width: 180 }] : []),
    ...(options.value?.view.includes('name') ? [{ key: 'name', dataIndex: 'name', title: '配置名称', width: 240 }] : []),
    { key: 'archive', dataIndex: 'resource', title: '业务模块 / 订阅动作', width: 320 },
    { key: 'status', dataIndex: 'disabledFlag', title: '状态', width: 96 },
  ]);
  const displayRows = shallowRef<Hook[]>([]);
  const locked = () => busy.value || tab.value !== 'list' || !can('query') || !!log.value;
  const list = useRecordList(() => displayRows.value, {
    disabled: locked,
    isOpen: () => !!editor.value?.open,
    beforeLeave: () => editor.value?.open ? editor.value.requestClose() : true,
    open: (row) => editor.value?.show(row),
  });
  const selected = computed(() => locked() || editor.value?.open ? undefined : list.current);
  const mayToggle = computed(() => !!selected.value && canToggle(selected.value, operations.value.get(selected.value.resource)));
  function create(subscription: boolean) {
    if (locked() || editor.value?.open || !can('add')) return;
    const filter = archive.value;
    if (subscription && can('bind')) return editor.value?.subscribe(operations.value.get(filter));
    if (!subscription) return editor.value?.show(undefined, undefined, filter && !isOperation(filter) ? filter : undefined);
  }
  const columns = ref(appDefaults.value);
  const columnKey = computed(() => appDefaults.value.map((col) => col.dataIndex).join(','));
  watch(columnKey, () => {
    columns.value = appDefaults.value;
  });
  function displayField(row: Hook, field: string) {
    if (field === 'resource') {
      const op = operations.value.get(row.resource);
      if (isOperation(row.resource)) return op ? operationLabel(op) : '业务动作不可用';
      return archives.find((a) => a.value === row.resource)?.label;
    }
    if (field === 'disabledFlag') return row.disabled;
    return row[field as keyof Hook];
  }
  const items = computed(() => options.value?.items ?? []);
  const groups = computed(() => [
    { value: '', label: '全部分类 · ' + items.value.length },
    ...[...new Set(items.value.flatMap((i) => (i.category ? [i.category] : [])))].map((value) => ({
      value,
      label: value + ' · ' + items.value.filter((i) => i.category === value).length,
    })),
  ]);
  const filtered = computed(() =>
    items.value.filter(
      (i) =>
        (!category.value || i.category === category.value) &&
        (!archive.value || i.resource === archive.value) &&
        [i.name, i.category, displayField(i, 'resource')].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())
    )
  );
  let seq = 0;
  async function load() {
    const turn = ++seq,
      session = captureSession();
    if (!can('query')) {
      busy.value = false;
      return;
    }
    busy.value = true;
    try {
      const result = await hooksApi.list();
      if (turn !== seq || !isCurrentSession(session)) return;
      const configured = result.items.some((row) => isOperation(row.resource)) ? await hooksApi.operations(true) : [];
      if (turn === seq && isCurrentSession(session)) {
        operations.value = new Map(configured.map((op) => [op.resource, op]));
        options.value = result;
        if (!groups.value.some((g) => g.value === category.value)) category.value = '';
      }
    } finally {
      if (turn === seq) busy.value = false;
    }
  }
  async function toggle(row: Hook) {
    if (!can('status') || !mayToggle.value || selected.value !== row) return;
    const session = captureSession();
    busy.value = true;
    try {
      await hooksApi.status(row);
    } catch {
      if (isCurrentSession(session)) message.warning('启停未确认，请核对最新状态');
    } finally {
      if (isCurrentSession(session)) await load();
    }
  }
  watch(
    () => [user.permissionsReady, user.permissionVersion, user.fieldPermissionMap],
    () => {
      options.value = undefined;
      operations.value = new Map();
      search.value = category.value = archive.value = '';
      displayRows.value = [];
      log.value = undefined;
      tab.value = can('query') ? 'list' : 'logs';
      void load();
    },
    { immediate: true }
  );
</script>
<style scoped>
  .operation {
    overflow-wrap: anywhere;
  }
  .operation small {
    display: block;
    color: var(--di-secondary);
  }
  .hook-page {
    padding: 0 16px 16px;
    background: var(--di-surface);
    height: 100%;
    overflow: auto;
  }
  .live-filters {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
  }
  .live-filters .ant-input-search {
    flex: 1 1 210px;
    min-width: 0;
    max-width: 360px;
  }
  .live-filters .ant-select {
    width: min(200px, 100%);
  }
</style>
