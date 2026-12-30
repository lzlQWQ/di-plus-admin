<!--  * 菜单列表  *  * @author lzl  * @date 2026-08-19-->
<template>
  <div class="menu-work" ref="workspace">
    <a-form :disabled="dirty || busy" @submit="query()" v-if="canQueryMenu" class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input style="width: 300px" v-model:value="queryForm.keywords" placeholder="菜单名称/路由地址/组件路径/权限字符串" />
        </a-form-item>
        <a-form-item label="类型" class="query-form-item">
          <EnumSelect width="120px" v-model:value="queryForm.menuType" placeholder="请选择类型" enum-name="MENU_TYPE_ENUM" />
        </a-form-item>
        <a-form-item label="禁用" class="query-form-item">
          <EnumSelect width="120px" enum-name="FLAG_NUMBER_ENUM" v-model:value="queryForm.disabledFlag" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit">
              <template #icon> <SearchOutlined /> </template> 查询
            </a-button>
            <a-button @click="resetQuery">
              <template #icon> <ReloadOutlined /> </template> 重置
            </a-button>
            <a-button @click="moreQueryConditionFlag = !moreQueryConditionFlag">
              <template #icon> <MoreOutlined /> </template> {{ moreQueryConditionFlag ? '收起' : '展开' }}
            </a-button>
          </a-space>
        </a-form-item>
      </a-row>
      <a-row class="query-form-row" v-show="moreQueryConditionFlag">
        <a-form-item label="外链" class="query-form-item">
          <EnumSelect width="120px" enum-name="FLAG_NUMBER_ENUM" v-model:value="queryForm.frameFlag" />
        </a-form-item>
        <a-form-item label="缓存" class="query-form-item">
          <EnumSelect width="120px" enum-name="FLAG_NUMBER_ENUM" v-model:value="queryForm.cacheFlag" />
        </a-form-item>
        <a-form-item label="显示" class="query-form-item">
          <EnumSelect width="120px" enum-name="FLAG_NUMBER_ENUM" v-model:value="queryForm.visibleFlag" />
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false" :hoverable="true">
      <a-row class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-privilege="'system:menu:add'" :disabled="dirty || busy" :aria-busy="creating === 'root' || undefined" @click="createMenu()">
            <template #icon> <PlusOutlined /> </template> 添加菜单
          </a-button>
          <template v-if="canArrange">
            <a-button :disabled="tableLoading || busy" @click="collapse">收起目录</a-button>
            <a-button :disabled="tableLoading || busy" @click="expand">展开目录</a-button>
            <a-select
              aria-label="移至目录"
              :value="undefined"
              style="width: 170px"
              show-search
              option-filter-prop="label"
              :disabled="!moveTarget || !sortable"
              placeholder="移至目录末尾"
              :options="moveTarget ? destinations : []"
              @select="moveTo"
            />
            <a-button :disabled="!history.length || busy" @click="undo"
              ><template #icon><UndoOutlined /></template>撤销</a-button
            >
            <a-button v-if="dirty" :disabled="busy" @click="restore">放弃排序</a-button>
            <a-button type="primary" :disabled="!dirty || busy" :loading="busy" @click="save">保存顺序</a-button>
          </template>
          <a-button :disabled="dirty || busy || !list.single || tableLoading" @click="list.single && list.open(list.single)">详情</a-button>
          <a-button
            v-privilege="'system:menu:add'"
            :disabled="dirty || busy || !list.single || list.single.menuType === MENU_TYPE_ENUM.POINTS.value || tableLoading"
            :aria-busy="creating === 'child' || undefined"
            @click="list.single && createMenu(list.single)"
            >添加下级</a-button
          >
          <a-button v-privilege="'system:menu:update'" :disabled="!canModify" @click="list.single && confirmStatus(list.single)">
            {{ list.single?.disabledFlag ? '启用' : '禁用' }}
          </a-button>
          <a-button v-privilege="'system:menu:batchDelete'" danger :disabled="!canModify" @click="list.single && confirmBatchDelete([list.single])"
            >删除</a-button
          >
          <a-button
            v-privilege="'system:menu:batchDelete'"
            type="primary"
            danger
            :loading="batchDeleting"
            :disabled="dirty || busy || !list.selected.length || batchDeleting || tableLoading"
            @click="confirmBatchDelete(list.selected)"
          >
            <template #icon> <DeleteOutlined /> </template> 批量删除
          </a-button>
        </div>
        <div class="table-setting-block">
          <TableOperator v-if="canQueryMenu" v-model="columns" :tableId="TABLE_ID_CONST.SYSTEM.MENU" :refresh="query" />
        </div>
      </a-row>
      <div class="layout-tip" v-if="canArrange" role="status">
        <template v-if="filtered"
          >查询或列排序期间暂停拖动。<a-button type="link" size="small" @click="clearForSort">恢复完整菜单</a-button></template
        >
        <template v-else> <HolderOutlined /> 拖动名称前的手柄。放在行间调整顺序，放在目录中间移入。也可聚焦手柄后按 Alt + ↑ / ↓。 </template>
        <strong v-if="dirty">顺序尚未保存</strong>
      </div>
      <RecordTable
        ref="tableRef"
        :local-value="menuValue"
        :row-selection="list.table.rowSelection"
        :custom-row="rowBindings"
        :expanded-row-keys="expanded"
        @expanded-rows-change="expanded = $event"
        @rows-change="displayRows = $event"
        size="small"
        :scroll="{ x: 1650, y: 'max(240px, calc(100dvh - 365px))' }"
        :dataSource="tableData"
        bordered
        :columns="visibleColumns"
        :loading="tableLoading"
        :rowKey="$idRowKey"
        :pagination="false"
      >
        <template #bodyCell="{ text, record, column }">
          <template v-if="column.dataIndex === 'menuName'">
            <button
              v-if="canArrange && record.menuType !== MENU_TYPE_ENUM.POINTS.value"
              type="button"
              class="drag-handle"
              :draggable="sortable"
              :disabled="!sortable"
              :aria-label="'移动' + record.menuName"
              :title="'拖动排序 · ' + record.menuName"
              @dragstart="start($event, record.id)"
              @dragend="clearDrag"
              @click.stop="current = record.id"
              @keydown.alt.up.prevent.stop="step(-1, record.id)"
              @keydown.alt.down.prevent.stop="step(1, record.id)"
            >
              <HolderOutlined />
            </button>
            <span>{{ record.menuName }}</span>
          </template>
          <template v-if="column.dataIndex === 'menuType'">
            <a-tag :color="menuTypeColorArray[text]">{{ $enumPlugin.getDescByValue('MENU_TYPE_ENUM', text) }}</a-tag>
          </template>
          <template v-if="column.dataIndex === 'component'">
            <span>{{ record.frameFlag ? record.frameUrl : record.component }}</span>
          </template>
          <template v-if="column.dataIndex === 'frameFlag'">
            <span>{{ $enumPlugin.getDescByValue('FLAG_NUMBER_ENUM', text) }}</span>
          </template>
          <template v-if="column.dataIndex === 'permsType'">
            <span>{{ $enumPlugin.getDescByValue('MENU_PERMS_TYPE_ENUM', text) }}</span>
          </template>
          <template v-if="column.dataIndex === 'cacheFlag'">
            <span>{{ $enumPlugin.getDescByValue('FLAG_NUMBER_ENUM', text) }}</span>
          </template>
          <template v-if="column.dataIndex === 'visibleFlag'">
            <span>{{ $enumPlugin.getDescByValue('FLAG_NUMBER_ENUM', text) }}</span>
          </template>
          <template v-if="column.dataIndex === 'disabledFlag'">
            <a-tag :color="record.disabledFlag ? 'error' : 'processing'">{{ record.disabledFlag ? '禁用' : '启用' }}</a-tag>
          </template>
          <template v-if="column.dataIndex === 'icon'"> <component :is="($antIcons as Record<string, unknown>)[text]" /> </template>
          <template v-if="column.dataIndex === 'remark'">
            <TextEllipsis :key="record.remark" :text="record.remark || '-'" />
          </template>
        </template>
      </RecordTable>
      <div class="query-table-page">
        <span class="record-count">共 {{ total }} 条，已选 {{ list.selected.length }} 条</span>
      </div>
    </a-card>
    <MenuOperateModal ref="menuOperateModal" :navigation="list.navigation" @reloadList="refreshAfterSave()" />
  </div>
</template>
<script setup lang="ts">
  import { shallowRef } from 'vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { directory, moveRow, navigationRows, outline, positions, type LayoutRow, type Placement } from './menu-layout';
  import { ROOT_ID } from '/@/types/id';
  import { loginApi } from '/@/api/system/login-api';
  import { nextTick } from 'vue';
  import { HolderOutlined, UndoOutlined, ExclamationCircleOutlined } from '@ant-design/icons-vue';
  import { message, Modal } from 'ant-design-vue';
  import { computed, createVNode, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, watch } from 'vue';
  import MenuOperateModal from './components/menu-operate-modal.vue';
  import { buildMenuTableTree, filterMenuByQueryForm } from './menu-data-handler';
  import { columns } from './menu-list-table-columns';
  import { menuApi } from '/@/api/system/menu-api';
  import TextEllipsis from '/@/components/framework/text-ellipsis/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { Loading } from '/@/components/framework/loading';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure, reportSessionCleanupIncomplete, type SessionSnapshot } from '/@/lib/session-response';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const'; // ------------------------ 表格渲染 ------------------------
  import type { Id } from '/@/types/id';
  import { ENABLE_STATUS_ENUM } from '/@/constants/common-const';

  function menuValue(row: MenuRow, field: string) {
    if (field === 'component' && row.frameFlag) return row.frameUrl;
    if (field === 'menuType') return Object.values(MENU_TYPE_ENUM).find((item) => item.value === row.menuType)?.desc;
    if (field === 'disabledFlag') return row.disabledFlag ? '禁用' : '启用';
    return row[field];
  }

  const userStore = useUserStore();
  const busy = ref(false);
  const canQueryMenu = computed(
    () =>
      userStore.hasPermission('system:menu:query') ||
      userStore.hasPermission('system:menu:add') ||
      userStore.hasPermission('system:menu:update') ||
      userStore.hasPermission('system:menu:batchDelete')
  );
  const statusSavingIds = reactive(new Set<Id>());
  const batchDeleting = ref(false);

  function confirmStatus(row: MenuRow) {
    if (!userStore.hasPermission('system:menu:update') || statusSavingIds.has(row.id)) return;
    const session = captureSession(userStore.getToken);
    const before = row.disabledFlag;
    const action = !before ? '禁用' : '启用';
    Modal.confirm({
      title: action + '菜单',
      content: '确定' + action + '「' + row.menuName + '」吗？',
      okText: action,
      cancelText: '取消',
      onOk() {
        if (!canModify.value || list.single !== row || row.disabledFlag !== before || !isCurrentSession(session, userStore.getToken)) return;
        return changeStatus(row, action === '禁用' ? ENABLE_STATUS_ENUM.DISABLED.value : ENABLE_STATUS_ENUM.ENABLED.value);
      },
      onCancel() {},
    });
  }
  async function changeStatus(record: { id: Id; disabledFlag: boolean }, status: number) {
    if (!userStore.hasPermission('system:menu:update') || statusSavingIds.has(record.id)) return;
    const snapshot = captureSession(userStore.getToken);
    statusSavingIds.add(record.id);
    try {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      await menuApi.updateStatus(record.id, status);
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      record.disabledFlag = status === ENABLE_STATUS_ENUM.DISABLED.value;
      message.success(record.disabledFlag ? '禁用成功' : '启用成功');
      await query();
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: '菜单状态已更新，但部分账号权限缓存刷新未完成',
          mode: 'saved',
        });
        await query();
      } else if (failure.code === 30038) {
        await query();
      } else if (failure.code === 30004 || !failure.code) {
        message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
        errorReporter.captureError(error);
      } else {
        errorReporter.captureError(error);
      }
    } finally {
      statusSavingIds.delete(record.id);
    }
  }

  const menuTypeColorArray = ['red', 'blue', 'orange', 'green']; // ------------------------ 查询表单 ------------------------
  const queryFormState = {
    keywords: '',
    menuType: undefined,
    frameFlag: undefined,
    cacheFlag: undefined,
    visibleFlag: undefined,
    disabledFlag: undefined,
  };
  const queryForm = reactive({ ...queryFormState }); //展开更多查询参数
  const moreQueryConditionFlag = ref(false); // ------------------------ table表格数据和查询方法 ------------------------
  const tableLoading = ref(false);
  interface MenuRow {
    id: Id;
    disabledFlag: boolean;
    menuName: string;
    menuType: number;
    frameFlag?: boolean;
    frameUrl?: string;
    children?: MenuRow[];
    [key: string]: unknown;
  }
  const tableData = ref<MenuRow[]>([]);
  const tableRef = ref<{ reset: () => void; hasQuery: boolean }>();
  const total = computed(() => {
    function count(rows: typeof tableData.value): number {
      return rows.reduce((sum, row) => sum + 1 + count(row.children || []), 0);
    }
    return count(displayRows.value);
  });
  const workspace = ref<HTMLElement>();
  const expanded = ref<Id[]>([]);
  const points = shallowRef<MenuRow[]>([]);
  const searching = ref(false);
  let initialized = false;
  const user = userStore;
  const canArrange = computed(() => user.hasPermission('system:menu:update'));
  const visibleColumns = computed(() => {
    const name = columns.value.find((c) => c.dataIndex === 'menuName');
    if (!canArrange.value || !name) return columns.value;
    return [{ ...name, width: 300 }, ...columns.value.filter((c) => c !== name)];
  });
  const filtered = computed(() => searching.value || !!tableRef.value?.hasQuery);
  const sortable = computed(
    () => canArrange.value && !tableLoading.value && !busy.value && !filtered.value && !batchDeleting.value && !statusSavingIds.size
  );
  const displayRows = shallowRef<typeof tableData.value>([]);
  const list = useRecordList(() => displayRows.value, {
    disabled: () => tableLoading.value || busy.value,
    isOpen: () => !!menuOperateModal.value?.visible,
    open: showDrawer,
    // 仅已打开的表单需要离开确认，避免普通点选让整棵目录的复选框反复禁用。
    get beforeLeave() {
      return menuOperateModal.value?.visible ? () => menuOperateModal.value.requestClose() : undefined;
    },
  });
  function resetQuery() {
    tableRef.value?.reset();
    if (!canQueryMenu.value) return;
    Object.assign(queryForm, queryFormState);
    query();
  }
  onMounted(query);
  let requestSeq = 0;
  function refreshAfterSave() {
    return list.refreshAfterSave(() => query(true));
  }
  async function query(afterSave = false) {
    if (dirty.value || busy.value) {
      message.info('请先保存或放弃排序');
      return;
    }
    const seq = ++requestSeq;
    if (!canQueryMenu.value) {
      tableData.value = [];
      return;
    }
    try {
      tableLoading.value = true;
      const session = captureSession(userStore.getToken);
      const responseModel = await menuApi.queryList();
      if (!isCurrentSession(session, userStore.getToken)) return;
      if (seq !== requestSeq) return; // 过滤搜索条件
      const results = filterMenuByQueryForm(responseModel.data, queryForm);
      searching.value = Object.values(queryForm).some((v) => v !== undefined && v !== null && v !== '');
      const source = responseModel.data as (MenuRow & Omit<LayoutRow, 'targetParentId'>)[];
      rows.value = navigationRows(source);
      original.value = rows.value;
      points.value = source.filter((r) => r.menuType === MENU_TYPE_ENUM.POINTS.value);
      baseline.value = JSON.stringify(positions(rows.value));
      history.value = [];
      if (!afterSave || !rows.value.some((row) => row.id === current.value)) current.value = undefined;
      if (searching.value) {
        tableData.value = buildMenuTableTree(results);
        if (!afterSave) expanded.value = (results as MenuRow[]).map((r) => r.id);
      } else {
        rebuild();
        if (!initialized) {
          expand();
          initialized = true;
        }
      }
    } catch (e) {
      if (seq !== requestSeq) return;
      tableData.value = [];
      errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  } // -------------- 多选操作 --------------
  const canModify = computed(
    () => !dirty.value && !busy.value && !!list.single && !tableLoading.value && !statusSavingIds.has(list.single.id) && !batchDeleting.value
  );
  function confirmBatchDelete(menuArray: MenuRow[]) {
    if (batchDeleting.value || !menuArray.length) return;
    const selected = list.selected;
    const menuNameArray = menuArray.map((e) => e.menuName);
    const idList = menuArray.map((e) => e.id);
    const confirmSnapshot = captureSession(userStore.getToken);
    Modal.confirm({
      title: '确定删除以下 ' + menuArray.length + ' 项菜单吗？',
      icon: createVNode(ExclamationCircleOutlined),
      content: menuNameArray.join('、'),
      okText: '删除',
      okType: 'danger',
      onOk() {
        if (dirty.value || busy.value || tableLoading.value || selected !== list.selected ||
            (selected.length === 0 && list.single !== menuArray[0])) return;
        return requestBatchDelete(idList, confirmSnapshot);
      },
      cancelText: '取消',
      onCancel() {},
    });
  }

  async function requestBatchDelete(idList: Id[], snapshot: SessionSnapshot = captureSession(userStore.getToken)) {
    if (!userStore.hasPermission('system:menu:batchDelete') || batchDeleting.value || !idList.length) return;
    if (!isCurrentSession(snapshot, userStore.getToken)) return;
    batchDeleting.value = true;
    Loading.show();
    try {
      await menuApi.batchDelete(idList);
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      message.success('删除成功!');
      list.clear();
      await query();
    } catch (error) {
      if (!isCurrentSession(snapshot, userStore.getToken)) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, {
          summary: '菜单已删除，但部分账号权限缓存刷新未完成',
          mode: 'saved',
        });
        list.clear();
        await query();
      } else if (failure.code === 30038) {
        list.clear();
        await query();
      } else if (failure.code === 30004 || !failure.code) {
        message.warning({ key: 'network-error', content: '请求结果未知，请刷新核对后再操作' });
        errorReporter.captureError(error);
      } else {
        errorReporter.captureError(error);
      }
    } finally {
      batchDeleting.value = false;
      Loading.hide();
    }
  } // -------------- 添加、修改 右侧抽屉 --------------

  const menuOperateModal = ref();
  function showDrawer(rowData: MenuRow) {
    if (dirty.value || busy.value) return message.info('请先保存或放弃排序');
    if (!canQueryMenu.value) return;
    const { children: _children, ...formData } = rowData;
    menuOperateModal.value.showDrawer(formData);
  }
  const creating = ref<'root' | 'child'>();
  let openFrame = 0;
  let openTimer = 0;
  function cancelCreate() {
    cancelAnimationFrame(openFrame);
    window.clearTimeout(openTimer);
    creating.value = undefined;
  }
  onDeactivated(cancelCreate);
  onBeforeUnmount(cancelCreate);
  function createMenu(parent?: MenuRow) {
    if (creating.value || dirty.value || busy.value || !userStore.hasPermission('system:menu:add')) return;
    const session = captureSession(userStore.getToken);
    creating.value = parent ? 'child' : 'root';
    // 先绘制按钮反馈，再挂载表单。切换页签、账号或选中项后不再打开旧目标。
    openFrame = requestAnimationFrame(() => {
      openTimer = window.setTimeout(() => {
        creating.value = undefined;
        if (dirty.value || busy.value || !isCurrentSession(session, userStore.getToken) || !userStore.hasPermission('system:menu:add')) return;
        if (!parent) return menuOperateModal.value.showDrawer();
        if (tableLoading.value || list.single !== parent || parent.menuType === MENU_TYPE_ENUM.POINTS.value) return;
        menuOperateModal.value.showDrawer({
          parentId: parent.id,
          menuType: parent.menuType === MENU_TYPE_ENUM.CATALOG.value ? MENU_TYPE_ENUM.MENU.value : MENU_TYPE_ENUM.POINTS.value,
          contextMenuId: parent.menuType === MENU_TYPE_ENUM.MENU.value ? parent.id : undefined,
        });
      }, 0);
    });
  }

  const rows = shallowRef<LayoutRow[]>([]);
  const history = shallowRef<LayoutRow[][]>([]);
  const baseline = ref('');
  const current = ref<Id>();
  const dragging = ref<Id>();
  const target = ref<Id>();
  const placement = ref<Placement>('before');
  const tree = computed(() => outline(rows.value));
  const selected = computed(() => rows.value.find((row) => row.id === current.value));
  // 工具栏按勾选范围移动。拖放和手柄快捷键仍操作直接抓取的节点。
  const moveTarget = computed(() => {
    const id = list.selected.length ? list.single?.id : current.value ?? list.current?.id;
    return id && lookup.value.has(id) ? id : undefined;
  });
  const destinations = computed(() => [
    { value: ROOT_ID, label: '顶级目录' },
    ...tree.value
      .filter(({ row }) => directory(row) && row.visibleFlag && !row.disabledFlag && moveTarget.value !== row.id)
      .map(({ row, path }) => ({ value: row.id, label: path })),
  ]);
  const dirty = computed(() => !!baseline.value && JSON.stringify(positions(rows.value)) !== baseline.value);
  const siblings = computed(() => rows.value.filter((row) => row.targetParentId === selected.value?.targetParentId));
  const index = computed(() => siblings.value.findIndex((row) => row.id === current.value));
  const previous = computed(() => siblings.value[index.value - 1]);
  const following = computed(() => siblings.value[index.value + 1]);

  function rebuild() {
    tableData.value = buildMenuTableTree([...rows.value.map((r) => ({ ...r, parentId: r.targetParentId })), ...points.value.map((r) => ({ ...r }))]);
  }
  function clearForSort() {
    tableRef.value?.reset();
    if (searching.value) resetQuery();
  }
  function collapse() {
    expanded.value = [];
  }
  function expand() {
    expanded.value = rows.value.filter(directory).map((row) => row.id);
  }
  function locate(id: Id) {
    current.value = id;
    const map = new Map(rows.value.map((r) => [r.id, r.targetParentId]));
    const keys = new Set(expanded.value);
    for (let p = map.get(id); p && p !== ROOT_ID && !keys.has(p); p = map.get(p)) keys.add(p);
    expanded.value = [...keys];
    void nextTick(() => {
      const el = workspace.value?.querySelector<HTMLElement>('[data-row-key="' + id + '"] .drag-handle');
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: 'nearest' });
    });
  }
  function restore() {
    if (busy.value || !original.value) return;
    rows.value = original.value;
    history.value = [];
    rebuild();
    if (current.value) locate(current.value);
  }
  const original = shallowRef<LayoutRow[]>();
  const lookup = computed(() => new Map(rows.value.map((r) => [r.id, r])));
  // 等离开检查通过再切换排序定位，避免取消换行后移动另一项菜单。
  watch(() => list.current?.id, (id) => {
    current.value = id && lookup.value.has(id) ? id : undefined;
  });
  // 菜单表没有跨行单元格，Ant 的 tr:hover 已覆盖整行。避免每次经过单元格
  // 都同步更新展开树中数千个悬停监听器。单元格内按钮和拖动手柄仍接收自己的事件。
  function useRowHover(event: MouseEvent) {
    if (event.target instanceof HTMLTableCellElement && event.target.parentElement === event.currentTarget) event.stopPropagation();
  }
  function rowBindings(row: MenuRow, index: number) {
    const attrs = { ...list.customRow(row, index), onMouseenterCapture: useRowHover, onMouseleaveCapture: useRowHover };
    const item = lookup.value.get(row.id);
    if (!item || !canArrange.value) return attrs;
    return {
      ...attrs,
      class: [
        attrs.class,
        { 'moving-source': dragging.value === row.id, 'layout-selected': current.value === row.id },
        target.value === row.id ? 'place-' + placement.value : '',
      ],
      onClick(e: MouseEvent) {
        attrs.onClick(e);
        if (list.current?.id === row.id && !(e.target as Element)?.closest?.('input,label,.ant-table-selection-column,.ant-table-row-expand-icon')) {
          current.value = row.id;
        }
      },
      onDragover(e: DragEvent) {
        if (!dragging.value || !sortable.value) return;
        e.preventDefault();
        hover(e, item);
      },
      onDrop(e: DragEvent) {
        if (!dragging.value || !sortable.value) return;
        e.preventDefault();
        drop(e, item);
      },
    };
  }
  function move(source: Id, anchor: Id, where: Placement) {
    if (!sortable.value || source === anchor) return;
    const next = moveRow(rows.value, source, anchor, where);
    if (typeof next === 'string') return message.warning(next);
    if (JSON.stringify(positions(next)) === JSON.stringify(positions(rows.value))) return;
    history.value = [...history.value.slice(-49), rows.value];
    rows.value = next;
    rebuild();
    locate(source);
  }
  function moveTo(id: Id) {
    if (moveTarget.value) move(moveTarget.value, id, 'inside');
  }
  function step(direction: number, id = current.value) {
    current.value = id;
    const anchor = direction < 0 ? previous.value : following.value;
    if (anchor && id) move(id, anchor.id, direction < 0 ? 'before' : 'after');
  }
  function undo() {
    const previousRows = history.value.at(-1);
    if (!previousRows || busy.value) return;
    rows.value = previousRows;
    rebuild();
    history.value = history.value.slice(0, -1);
    if (current.value) locate(current.value);
  }
  function start(event: DragEvent, id: Id) {
    dragging.value = current.value = id;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', id);
    }
  }
  function hover(event: DragEvent, row: LayoutRow) {
    if (!dragging.value) return;
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const ratio = (event.clientY - bounds.top) / bounds.height;
    target.value = row.id === dragging.value ? undefined : row.id;
    placement.value = directory(row) && ratio > 0.25 && ratio < 0.75 ? 'inside' : ratio < 0.5 ? 'before' : 'after';
    const body = (event.currentTarget as HTMLElement).closest('.ant-table-body');
    if (event.type === 'dragover' && body) {
      const rect = body.getBoundingClientRect();
      if (event.clientY < rect.top + 34) body.scrollTop -= 14;
      if (event.clientY > rect.bottom - 34) body.scrollTop += 14;
    }
  }
  function drop(event: DragEvent, row: LayoutRow) {
    hover(event, row);
    if (dragging.value && target.value) move(dragging.value, target.value, placement.value);
    clearDrag();
  }
  function clearDrag() {
    dragging.value = target.value = undefined;
  }
  async function save() {
    if (busy.value || !dirty.value || !user.hasPermission('system:menu:update')) return;
    const session = captureSession(user.getToken);
    busy.value = true;
    try {
      await menuApi.updateLayout(positions(rows.value));
      if (!isCurrentSession(session, user.getToken)) return;
      baseline.value = JSON.stringify(positions(rows.value));
      history.value = [];
      busy.value = false;
      await refreshAfterSave();
      message.success('菜单顺序已保存');
      try {
        const { data } = await loginApi.queryInfo({ sessionSnapshot: session, timeout: 10000 });
        if (!isCurrentSession(session, user.getToken)) return;
        if (
          data?.id === user.id &&
          data.token === session.token &&
          data.permissionVersion === user.permissionVersion &&
          Array.isArray(data.menuList) &&
          Array.isArray(data.fieldPermissions)
        )
          user.setUserLoginInfo(data);
      } catch {
        if (isCurrentSession(session, user.getToken)) message.warning('顺序已保存，刷新页面后查看最新导航');
      }
    } catch (error) {
      if (!isCurrentSession(session, user.getToken)) return;
      const failure = readSaveFailure(error);
      if (failure.code === 30039) {
        reportSessionCleanupIncomplete(failure.failedUserIds, { summary: '已保存，部分账号权限需要刷新', mode: 'saved' });
      } else if (failure.code === 30038) {
        message.warning('菜单已发生变化，已重新加载最新顺序');
      } else if (!failure.code || failure.code === 30004) {
        message.warning('保存结果未知，请刷新核对后再操作');
      } else {
        errorReporter.captureError(error);
        return;
      }
      baseline.value = JSON.stringify(positions(rows.value));
      history.value = [];
      busy.value = false;
      await query();
    } finally {
      busy.value = false;
    }
  }
</script>
<style scoped>
  /* 停靠宽度和表体高度只由外层布局使用，避免每次开关抽屉都向全树的单元格传播。 */
  .menu-work :deep(.record-table) {
    --record-dock: initial;
  }
  .menu-work :deep(.ant-table:not(.ant-table-empty) .ant-table-body > table) {
    --record-body-height: initial;
  }
  .menu-work .ant-btn[aria-busy='true'] {
    cursor: progress;
    border-color: var(--ant-color-primary, #7950d1);
    color: var(--ant-color-primary, #7950d1);
    background: var(--ant-color-primary-bg, #f1edfd) linear-gradient(90deg, transparent, currentColor, transparent) center bottom / 65% 2px no-repeat;
  }
  @media (prefers-reduced-motion: no-preference) {
    .menu-work .ant-btn[aria-busy='true'] {
      animation: record-row-progress 1.2s linear -0.6s infinite;
    }
  }
  .layout-tip {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    margin: 0 0 12px;
    color: var(--di-secondary);
    font-size: 13px;
  }
  .layout-tip strong {
    margin-left: auto;
    color: var(--ant-color-primary, #7950d1);
  }
  .drag-handle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    vertical-align: middle;
    cursor: grab;
    color: var(--di-secondary);
    border: 0;
    border-radius: 4px;
    background: none;
    margin-right: 4px;
  }
  .drag-handle:hover,
  .drag-handle:focus-visible {
    color: var(--ant-color-primary, #7950d1);
    background: var(--di-canvas);
  }
  .drag-handle:active {
    cursor: grabbing;
  }
  .drag-handle:disabled {
    cursor: not-allowed;
    opacity: 0.4;
  }
  .drag-handle :deep(*) {
    pointer-events: none;
  }
  .menu-work :deep(tr.moving-source td) {
    opacity: 0.55;
  }
  .menu-work :deep(tr.place-before > td) {
    box-shadow: inset 0 3px var(--ant-color-primary, #7950d1) !important;
  }
  .menu-work :deep(tr.place-after > td) {
    box-shadow: inset 0 -3px var(--ant-color-primary, #7950d1) !important;
  }
  .menu-work :deep(tr.place-inside > td) {
    background: var(--ant-color-primary-bg, rgba(118, 86, 212, 0.18)) !important;
  }
  .menu-work :deep(tr.layout-selected .drag-handle) {
    color: var(--ant-color-primary, #7950d1);
  }
  .menu-work :deep(.table-operate-block) {
    flex-wrap: wrap;
    gap: 8px;
  }
</style>
