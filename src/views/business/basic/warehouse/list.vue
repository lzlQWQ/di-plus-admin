<!-- 仓库档案 @author lzl -->
<template>
  <div v-if="available" class="warehouse-page">
    <div v-if="canLocations" class="pane-switch">
      <a-radio-group v-model:value="pane" button-style="solid">
        <a-radio-button value="tree">仓库</a-radio-button>
        <a-radio-button value="locations">库位</a-radio-button>
      </a-radio-group>
    </div>
    <div class="warehouse-layout" :class="{ single: !canLocations, 'show-locations': canLocations && pane === 'locations' }">
      <section class="warehouse-list">
        <a-form :model="filters" class="query-form" :disabled="locked" @finish="queryTree()">
          <a-row class="query-form-row">
            <a-form-item v-if="view('code') || view('name')" class="query-form-item" label="仓库">
              <a-input v-model:value.trim="filters.warehouse" placeholder="编码 / 名称" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('produceUnit')" class="query-form-item" label="生产单位">
              <a-input v-model:value.trim="filters.produceUnit" allow-clear />
            </a-form-item>
            <a-form-item class="query-form-item"
              ><a-space>
                <a-button type="primary" html-type="submit">查询</a-button>
                <a-button @click="reset">重置</a-button>
              </a-space></a-form-item
            >
          <a-form-item class="query-form-item"><QuickFilter module="basicWarehouse" :value="extensionFilter" @apply="value => { extensionFilter = value; queryTree(); }" /></a-form-item>
        </a-row>
        </a-form>
        <a-card size="small" :bordered="false">
          <div class="table-btn-block">
            <div class="table-operate-block">
              <a-button v-if="can('add')" type="primary" :disabled="locked || !selected || selected.enabled === false" @click="create">新建</a-button>
              <a-button :disabled="locked || !editableNode" @click="openDetail">详情</a-button>
              <a-button v-if="can('move') && edit('parentId')" :disabled="locked || !editableNode || !!blocked || partial" @click="move">移动</a-button>
              <a-button v-if="can('up') && edit('sortOrder')" :disabled="locked || !neighbor(-1)" @click="order(-1)">上移</a-button>
              <a-button v-if="can('down') && edit('sortOrder')" :disabled="locked || !neighbor(1)" @click="order(1)">下移</a-button>
              <a-button v-if="can('import')" :disabled="locked" @click="openImport">导入</a-button>
              <a-button v-if="can('export')" v-privilege="'basic:warehouse:export'" :disabled="locked" @click="exportExcel">导出</a-button>
              <a-button v-if="can('delete')" danger :disabled="locked || !editableNode || !!blocked" @click="remove">删除</a-button>
              <CompanyTools ref="companyTools" :targets="businessTargets" module="basicWarehouse" :columns="columns" :rows="tree" />
            </div>
            <div class="table-setting-block">
              <TableOperator
                :key="signature"
                :model-value="columns"
                :table-id="TABLE_ID_CONST.BUSINESS.BASIC_WAREHOUSE"
                :refresh="reloadList"
                @update:model-value="changeColumns"
                @columns-state="referenceSettingsChanged"
              />
            </div>
          </div>
          <a-alert v-if="blocked || failed" type="warning" show-icon :message="blocked || '仓库加载失败，请刷新重试'" />
          <RecordTable
            :columns="personalListColumns"
            :query="filters"
            @query-change="queryTree()"
            :data-source="tree"
            :custom-row="list.customRow"
            :record-view="list.table.recordView"
            :row-selection="{ ...list.table.rowSelection, getCheckboxProps: (record: Node) => ({ disabled: !!record.root || locked }) }"
            :pagination="false"
            row-key="id"
            :loading="loading"
            size="small"
            bordered
            :expanded-row-keys="expanded"
            @expanded-rows-change="expanded = $event"
          >
            <template #bodyCell="{ column, record, text }">
              <span v-if="column.dataIndex === 'identity'" :title="label(record)" :class="{ 'context-only': record.matched === false }">{{
                label(record)
              }}</span>
              <template v-else-if="column.dataIndex === 'type'">{{
                Object.values(WAREHOUSE_TYPE_ENUM).find((item) => item.value === text)?.desc || '—'
              }}</template>
              <template v-else-if="column.dataIndex === 'warehouseType'">{{
                Object.values(WAREHOUSE_QUALITY_ENUM).find((item) => item.value === text)?.desc || '—'
              }}</template>
              <a-tag v-else-if="column.dataIndex === 'enabled' && typeof text === 'boolean'" :color="text ? 'success' : 'default'">{{
                text ? '启用' : '停用'
              }}</a-tag>
            </template>
          </RecordTable>
          <div class="query-table-page">
            <span>已选 {{ list.selected.length }} 条</span>
            <span>共 {{ matches }} 个仓库</span>
          </div>
        </a-card>
      </section>
      <LocationList
        v-if="canLocations"
        class="locations"
        :warehouse-id="currentWarehouse?.id"
        :warehouse-label="currentWarehouse && label(currentWarehouse)"
        :enabled="currentWarehouse?.enabled"
      />
    </div>
    <WarehouseForm ref="form" :navigation="navigation" :parents="rows" @reload-list="saved" />
    <ExcelImport v-if="can('import')" ref="importer" title="仓库导入" :columns="warehouseImportColumns" :api="warehouseApi" @success="reloadList" />
    <a-modal
      :open="!!action"
      :title="action === 'move' ? '移动仓库' : '删除仓库'"
      :mask-closable="false"
      :closable="!saving"
      :keyboard="!saving"
      @cancel="cancel"
    >
      <p v-if="action === 'delete'">确认删除 1 个仓库「{{ target && label(target) }}」？</p>
      <template v-else>
        <a-alert v-if="moveMessage" :message="moveMessage" :type="moveLocked ? 'warning' : 'success'" show-icon />
        <p>将「{{ target && label(target) }}」和下级仓库移至：</p>
        <a-select
          v-model:value="targetParentId"
          placeholder="选择新上级"
          :options="options"
          show-search
          option-filter-prop="label"
          style="width: 100%"
          :disabled="saving || moveLocked"
          @dropdown-visible-change="parentHint.dropdown"
        >
          <template #option="{ label, value }">{{ label }}<ReferenceLabel :detail="parentHint.text(value)" /></template>
        </a-select>
        <ReferenceLabel :detail="parentHint.selection()" />
      </template>
      <template #footer
        ><div style="text-align: left">
          <a-space>
            <a-button :disabled="saving" @click="cancel">{{ action === 'move' && moveMessage ? '关闭' : '取消' }}</a-button>
            <a-button
              type="primary"
              :danger="action === 'delete'"
              :loading="saving"
              :disabled="action === 'move' && (moveLocked || !targetParentId || targetParentId === target?.parentId)"
              @click="confirm"
              >{{ action === 'move' ? '确定' : '删除' }}</a-button
            >
          </a-space>
        </div></template
      >
    </a-modal>
  </div>
  <a-result v-else status="403" title="没有仓库查询权限" />
</template>

<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import { useArchiveOptions, useArchiveTable } from '/@/components/business/basic/archive-reference';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import QuickFilter from '/@/components/business/design/quick-filter.vue';
  import {ref as filterRef} from 'vue';
  const extensionFilter = filterRef<string>();
  import { defineAsyncComponent as companyComponent } from 'vue';
  const CompanyTools = companyComponent(() => import('/@/components/business/design/company-tools.vue'));
  import { shallowRef as companyRef } from 'vue';
  const companyTools = companyRef<InstanceType<typeof CompanyTools>>();
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { warehouseApi } from '/@/api/business/basic/warehouse/warehouse-api';
  import type { WarehouseVO, WarehouseFilter } from '/@/api/business/basic/warehouse/warehouse-model';
  import {
    warehouseColumns,
    warehouseImportColumns,
    WAREHOUSE_TYPE_ENUM,
    WAREHOUSE_QUALITY_ENUM,
  } from '/@/constants/business/basic/warehouse/warehouse-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { permittedColumns } from '/@/components/business/design/company-order';
  import ExcelImport from '/@/components/support/excel-import/ExcelImport.vue';
  import WarehouseForm from '/@/views/business/basic/warehouse/form.vue';
  import LocationList from '/@/views/business/basic/location/list.vue';

  type Node = WarehouseVO & { children?: Node[] };
  const user = useUserStore();
  const session = captureSession();
  const can = (key: string) => user.hasPermission('basic:warehouse:' + key);
  const view = (field: string) => user.canViewField('basicWarehouse', field);
  const edit = (field: string) => user.canEditField('basicWarehouse', field);
  const available = computed(() => user.permissionsReady && isCurrentSession(session) && can('query'));
  const canLocations = computed(() => user.hasPermission('basic:location:query'));
  const pane = ref('tree');
  const form = ref<InstanceType<typeof WarehouseForm>>();
  const importer = ref<{ open(): void }>();
  const filters = ref<WarehouseFilter>({});
  const applied = ref<WarehouseFilter>({});
  const rows = ref<Node[]>([]);
  const expanded = ref<Id[]>([]);
  const loading = ref(false);
  const saving = ref(false);
  const failed = ref(false);
  const blocked = ref('');
  const action = ref<'move' | 'delete'>();
  const target = ref<Node>();
  const targetParentId = ref<Id>();
  const moveMessage = ref('');
  const moveLocked = ref(false);
  const options = ref<{ value: Id; label: string }[]>([]);
  const locked = computed(() => loading.value || saving.value || !!action.value || !!form.value?.open);
  let sequence = 0;
  let mounted = true;
  const active = () => mounted && available.value && isCurrentSession(session);
  onBeforeUnmount(() => {
    mounted = false;
    sequence++;
  });

  const permitted = computed(() => warehouseColumns.filter((col) => col.dataIndex === 'identity' || view(col.field ?? col.dataIndex)));
  const signature = computed(() => [view('code'), view('name'), view('parentId'), ...permitted.value.map((col) => col.dataIndex)].join(','));
  const columns = ref([...permitted.value]);
  const displayColumns = computed(() => {
    const arranged = companyTools.value?.arranged ?? columns.value;
    return view('code') || view('name') ? arranged : arranged.map((col) => (col.dataIndex === 'identity' ? { ...col, headerQuery: 'resize' as const } : col));
  });
  // 表头筛选与排序只影响显示，不能拿筛选后的相邻行改写真实位置。
  const partial = computed(() => {
    const value = applied.value;
    return !!(value.warehouse || value.produceUnit || value.extensionFilter || value.headerFilters?.length || value.headerSort);
  });
  function changeColumns(next: typeof warehouseColumns) {
    if (!active()) return;
    const allowed = new Set(permitted.value.map((col) => col.dataIndex));
    columns.value = permittedColumns(next, (col) => allowed.has(col.dataIndex), { first: warehouseColumns[0] });
  }
  function label(row: WarehouseVO) {
    const name = (view('name') && row.name) || '';
    const code = (view('code') && row.code) || '';
    return name + (code ? '【' + code + '】' : '') || '仓库';
  }
  const tree = computed(() => {
    const roots: Node[] = [];
    const byId = new Map<Id, Node>(rows.value.map((row) => [row.id, { ...row }]));
    for (const node of byId.values()) {
      const parent = view('parentId') && node.parentId ? byId.get(node.parentId) : undefined;
      if (parent) (parent.children ??= []).push(node);
      else roots.push(node);
    }
    return roots;
  });
  const matches = computed(() => rows.value.filter((row) => !row.root && row.matched !== false).length);
  // 树收起后，隐藏的仓库不能继续作为操作或翻页的目标。
  const visibleNodes = computed(() => {
    const open = new Set(expanded.value);
    const nodes: Node[] = [];
    function collect(branch: Node[]) {
      for (const row of branch) {
        const { children, ...item } = row;
        nodes.push(item);
        if (children && open.has(row.id)) collect(children);
      }
    }
    collect(tree.value);
    return nodes;
  });
  const list = useRecordList<Node>(() => rows.value, {
    disabled: () => loading.value || saving.value || !!action.value || !!form.value?.saving,
    open: openRecord,
    isOpen: () => !!form.value?.open,
    beforeLeave: leaveEditor,
  });
  // 展开其他分支时保留仍然可见的勾选，避免工具栏意外退回定位行。
  const expandedView = Symbol('warehouse');
  watch(visibleNodes, (nodes) => list.table.recordView(expandedView, nodes), { immediate: true, flush: 'sync' });
  // 根节点可选但不能打开，详情翻页只遍历业务仓。
  const navigation = computed(() => {
    const records = visibleNodes.value.filter((item) => !item.root);
    const index = records.findIndex((item) => item.id === list.current?.id);
    const turn = (step: number) => (index >= 0 && records[index + step] ? () => void list.open(records[index + step]) : undefined);
    return { position: index < 0 ? undefined : index + 1 + ' / ' + records.length, recordKey: list.current?.id, previous: turn(-1), next: turn(1) };
  });
  // 右侧库位始终跟随定位。勾选只决定工具栏目标，不自动切换库位所属仓库。
  const currentWarehouse = computed(() => list.current?.root ? undefined : list.current);
  const businessTargets = computed(() => list.targets.some((row) => row.root) ? [] : list.targets);
  const selected = computed(() => list.single);
  const editableNode = computed(() => (selected.value?.root ? undefined : selected.value));
  function openDetail() {
    const row = editableNode.value;
    if (!row || locked.value || !active()) return;
    const open = () => list.open(row);
    return companyTools.value ? companyTools.value.detail(row.id, open) : open();
  }
  function selectWarehouse(id?: Id) {
    list.locate(id);
  }
  function openRecord(row: Node) {
    if (!row.root && active()) return form.value?.showModal(row.id);
  }
  function create() {
    if (!active() || locked.value || !can('add') || !selected.value || selected.value.enabled === false) return;
    void form.value?.showModal(undefined, selected.value.id);
  }
  async function queryTree(query = filters.value, locate = list.current?.id, retained = false) {
    const moving = retained && action.value === 'move';
    if (!active() || (!moving && (saving.value || action.value)) || (!retained && form.value?.open)) return false;
    const current = ++sequence;
    const input = { ...query, extensionFilter: extensionFilter.value };
    loading.value = true;
    failed.value = false;
    try {
      const { data } = await warehouseApi.queryTree(input);
      if (!active() || sequence !== current) return false;
      rows.value = data;
      applied.value = input;
      if (!retained) {
        expanded.value = data.map((row) => row.id);
        list.clear();
        selectWarehouse(data.find((row) => row.id === locate && row.matched !== false)?.id ?? data.find((row) => !row.root && row.matched !== false)?.id ?? data[0]?.id);
      }
      blocked.value = '';
      return true;
    } catch (error) {
      if (active() && sequence === current) {
        failed.value = true;
        rows.value = [];
        errorReporter.captureError(error);
      }
      return false;
    } finally {
      if (sequence === current) loading.value = false;
    }
  }
  function reloadList() {
    return queryTree(applied.value);
  }
  function reset() {
    extensionFilter.value = undefined;
    filters.value = {};
    void queryTree();
  }
  let pendingRefresh: Promise<boolean> | undefined;
  function saved(id?: Id) {
    pendingRefresh = list.refreshAfterSave(() => queryTree(applied.value, id, true), id);
    return pendingRefresh;
  }
  async function leaveEditor(): Promise<boolean> {
    if (!form.value?.open) return true;
    const previous = pendingRefresh;
    if (!(await form.value.requestClose())) return false;
    return previous === pendingRefresh || (await pendingRefresh) === true;
  }
  watch(
    [available, signature, () => user.permissionVersion, () => user.fieldPermissionMap],
    () => {
      sequence++;
      rows.value = [];
      filters.value = {};
      applied.value = {};
      extensionFilter.value = undefined;
      columns.value = [...permitted.value];
      action.value = undefined;
      target.value = undefined;
      options.value = [];
      targetParentId.value = undefined;
      selectWarehouse();
      if (available.value) void queryTree();
    },
    { immediate: true }
  );
  function neighbor(step: -1 | 1) {
    const row = editableNode.value;
    if (!row?.parentId || !view('parentId') || partial.value || blocked.value) return;
    const siblings = rows.value.filter((r) => r.parentId === row.parentId);
    return siblings[siblings.findIndex((r) => r.id === row.id) + step];
  }
  function order(step: -1 | 1) {
    const row = editableNode.value;
    const next = neighbor(step);
    if (
      !active() ||
      locked.value ||
      !row ||
      row.version == null ||
      !next ||
      next.version == null ||
      !can(step === 1 ? 'down' : 'up') ||
      !edit('sortOrder')
    )
      return;
    void execute(() =>
      warehouseApi.order({
        id: row.id,
        version: row.version!,
        direction: step === 1 ? 'DOWN' : 'UP',
        adjacentId: next.id,
        adjacentVersion: next.version!,
      })
    );
  }
  function parentChoices(data: WarehouseVO[], row: Node, includeCurrent = false) {
    const descendants = new Set<Id>();
    function collect(branch: Node[], inside = false) {
      for (const node of branch) {
        const excluded = inside || node.id === row.id;
        if (excluded) descendants.add(node.id);
        if (node.children) collect(node.children, excluded);
      }
    }
    collect(tree.value);
    return data.filter((r) => !descendants.has(r.id) && (includeCurrent || r.id !== row.parentId))
      .map((r) => ({ value: r.id, label: label(r) }));
  }
  async function move() {
    if (!active() || !editableNode.value || locked.value || partial.value || !can('move') || !edit('parentId') || blocked.value) return;
    const row = { ...editableNode.value };
    loading.value = true;
    try {
      const { data } = await warehouseApi.queryTree({ purpose: 'parent' });
      if (!active() || editableNode.value?.id !== row.id || editableNode.value.version !== row.version ||
          partial.value || !can('move') || !edit('parentId')) return;
      options.value = parentChoices(data, row);
      moveMessage.value = '';
      moveLocked.value = false;
      targetParentId.value = undefined;
      target.value = row;
      action.value = 'move';
    } catch (error) {
      if (active()) errorReporter.captureError(error);
    } finally {
      loading.value = false;
    }
  }
  function remove() {
    if (!active() || locked.value || !editableNode.value || !can('delete') || blocked.value) return;
    target.value = { ...editableNode.value };
    action.value = 'delete';
  }
  function cancel() {
    if (!saving.value) action.value = undefined;
  }
  function confirm() {
    const row = target.value;
    if (!active() || !action.value || saving.value) return;
    if (!can(action.value) || !row || row.version == null || row.id !== editableNode.value?.id ||
        row.version !== editableNode.value.version || (action.value === 'move' && (partial.value || !edit('parentId')))) {
      cancel();
      message.warning('所选仓库、版本或权限已变化，请重新选择');
      return;
    }
    const input = { id: row.id, version: row.version };
    if (action.value === 'delete') return execute(() => warehouseApi.delete(input));
    const parentId = targetParentId.value;
    if (!moveLocked.value && parentId && row.parentId !== parentId && options.value.some((item) => item.value === parentId))
      return saveMove(input, parentId);
  }
  async function saveMove(input: { id: Id; version: number }, parentId: Id) {
    const before = target.value;
    const current = () => active() && action.value === 'move' && target.value === before;
    saving.value = true;
    moveMessage.value = '';
    let committed = false;
    try {
      await warehouseApi.move({ ...input, targetParentId: parentId });
      if (!current()) return;
      committed = true;
      moveLocked.value = true;
      moveMessage.value = '仓库已移动，正在核对上级仓库。';
      const [refreshed, { data }] = await Promise.all([saved(input.id), warehouseApi.queryTree({ purpose: 'parent' })]);
      if (!current()) return;
      const latest = editableNode.value;
      if (!refreshed || latest?.id !== input.id || latest.parentId !== parentId || latest.version == null ||
          !Number.isSafeInteger(latest.version) || latest.version < input.version || !can('move') || !edit('parentId') || partial.value) {
        moveMessage.value = '仓库已移动，当前列表无法继续核对。请关闭后在新上级下查看。';
        return;
      }
      target.value = { ...latest };
      options.value = parentChoices(data, latest, true);
      moveMessage.value = '已保存，可继续修改上级仓库。';
      moveLocked.value = false;
      message.success('仓库已移动');
    } catch (error) {
      if (!current()) return;
      if (committed) moveMessage.value = '仓库已移动，读取最新资料失败。请关闭后刷新列表核对。';
      else {
        const { code } = readSaveFailure(error);
        if (!code || code === 30004 || code === 30038) {
          moveLocked.value = true;
          blocked.value = moveMessage.value = '仓库或请求结果需重新核对，请关闭后刷新列表。';
        }
      }
      errorReporter.captureError(error);
    } finally {
      saving.value = false;
    }
  }
  async function execute(send: () => Promise<unknown>) {
    if (saving.value || blocked.value) return;
    saving.value = true;
    try {
      await send();
      if (!active()) return;
      message.success('操作成功');
    } catch (error) {
      if (active()) {
        const { code } = readSaveFailure(error);
        if (!code || code === 30004) blocked.value = '请求结果未知，请刷新核对后再操作';
        if (code === 30038) blocked.value = '仓库信息已变化，请刷新核对';
        errorReporter.captureError(error);
      }
      return;
    } finally {
      saving.value = false;
      action.value = undefined;
    }
    await reloadList();
  }
  function openImport() {
    if (active() && can('import') && !locked.value) importer.value?.open();
  }
  async function exportExcel() {
    if (!active() || !can('export') || locked.value) return;
    loading.value = true;
    try {
      await warehouseApi.exportExcel(applied.value);
    } catch (error) {
      if (active()) errorReporter.captureError(error);
    } finally {
      loading.value = false;
    }
  }

  const { columns: personalListColumns, visible: referenceVisible, changed: referenceSettingsChanged } = useReferenceTable(
    () => columns.value, () => companyTools.value, () => archiveColumns.value,
  );
  const archiveColumns = useArchiveTable(
    () => displayColumns.value,
    () => visibleNodes.value,
    [
      {
        source: 'basicWarehouse', label: '上级仓库', slot: 'warehouseParent', ids: (row) => row.parentId,
        enabled: () => !loading.value && available.value && !failed.value && referenceVisible('identity') &&
          view('parentId') && (view('code') || view('name')),
      },
      {
        source: 'basicWarehouse', label: '调入仓库', slot: 'transferWarehouse', ids: (row) => row.warehouseInId,
        enabled: () => !loading.value && available.value && !failed.value && referenceVisible('identity') &&
          view('warehouseInId') && (view('code') || view('name')),
      },
      {
        source: 'basicLocation', label: '调入库位', slot: 'transferLocation', ids: (row) => row.locationInId,
        enabled: () => !loading.value && available.value && !failed.value && referenceVisible('identity') &&
          view('locationInId') && (user.canViewField('basicLocation', 'code') || user.canViewField('basicLocation', 'name')),
      },
      {
        source: 'customer', label: '客户', slot: 'customer', ids: (row) => row.customerId,
        enabled: () => !loading.value && available.value && !failed.value && referenceVisible('identity') &&
          view('customerId') && (user.canViewField('customer', 'name') || user.canViewField('customer', 'code')),
      },
      {
        source: 'basicCompany', label: '公司', slot: 'company', ids: (row) => row.companyId,
        enabled: () => !loading.value && available.value && !failed.value && referenceVisible('identity') &&
          view('companyId') && user.canViewField('basicCompany', 'name'),
      },
    ]
  );

  const parentHint = useArchiveOptions({
    source: 'basicWarehouse', label: '上级仓库', slot: 'moveParent', view: 'detail',
    enabled: () => available.value && action.value === 'move' && can('move') && view('parentId') && (view('code') || view('name')),
    selected: () => targetParentId.value,
    options: () => options.value.map((item) => item.value),
  });
</script>
<style scoped>
  .warehouse-page {
    container: warehouse / inline-size;
  }
  .warehouse-layout {
    display: grid;
    grid-template-columns: minmax(360px, 34%) minmax(0, 1fr);
    gap: 12px;
    align-items: start;
  }
  .warehouse-list,
  .locations {
    min-width: 0;
    container-type: inline-size;
  }
  .warehouse-list .ant-input-affix-wrapper {
    width: 150px;
  }
  .warehouse-layout.single {
    grid-template-columns: minmax(0, 1fr);
  }
  .context-only {
    color: var(--di-secondary);
  }
  .pane-switch {
    display: none;
    margin-bottom: 12px;
  }
  @container warehouse (max-width:960px) {
    .pane-switch {
      display: block;
    }
    .warehouse-layout {
      display: block;
    }
    .warehouse-layout.show-locations .warehouse-list,
    .warehouse-layout:not(.show-locations) .locations {
      display: none;
    }
  }
</style>
