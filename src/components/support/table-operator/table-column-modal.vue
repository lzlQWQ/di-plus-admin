<!--  *  表格列设置  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <RecordPanel
    ref="panel"
    :tracking-ready="ready"
    :open="visible"
    title="设置列"
    :busy="submitLoading"
    :draft="{ columns: tableData, visibleKeys: selectedRowKeyList }"
    :change-labels="{ columns: '列顺序及宽度', visibleKeys: '显示列' }"
    :save-changes="ready && !blocked && tableId && privilege('support:tableColumn:update') ? save : undefined"
    @close="hide"
  >
    <a-alert v-if="blocked" class="margin-bottom10" type="warning" show-icon message="列设置未确认，请关闭后重新打开核对。" />
    <div data-change-field="columns">
      <a-alert type="info" show-icon class="margin-bottom10">
        <template #icon><smile-outlined /></template>
        <template #message> 可以通过拖拽行直接修改顺序哦；（ <pushpin-outlined />为固定列，不可拖拽 ）</template>
      </a-alert>
      <a-space class="margin-bottom10">
        <a-button :disabled="!movable || index <= 0" @click="up(index)">上移</a-button>
        <a-button :disabled="!movable || index === tableData.length - 1" @click="down(index)">下移</a-button>
        <a-button v-if="headerQuery.headerSort || headerQuery.headerFilters?.length" @click="clearQuery">清除查排</a-button>
      </a-space>
      <RecordTable
        :query="headerQuery"
        :custom-row="customRow"
        :id="tableDomId"
        data-change-field="visibleKeys"
        rowKey="columnKey"
        row-class-name="column-row"
        :columns="tableColumns"
        :dataSource="shown"
        :rowSelection="{ checkStrictly: false, selectedRowKeys: selectedRowKeyList, onChange: onSelectChange }"
        :pagination="false"
        size="small"
        bordered
      >
        <template #bodyCell="{ text, record, column }">
          <template v-if="column.dataIndex === 'title'">
            <a-button type="text" :class="record.fixed ? '' : 'handle'" size="small" style="width: 100%; text-align: left">
              <template #icon> <drag-outlined v-if="!record.fixed" /> <pushpin-outlined v-else /> </template> {{ text }}
            </a-button>
          </template>
          <template v-if="column.dataIndex === 'width'">
            <a-input-number
              v-model:value="record.width"
              :disabled="submitLoading || blocked"
              :min="82"
              :max="1600"
              style="width: 90px; margin-left: 10px; margin-right: 3px"
              size="small"
            />px
          </template>
        </template>
      </RecordTable>
      <div class="query-table-page">共 {{ shown.length }} 列，已选 {{ selectedRowKeyList.length }} 列</div>
    </div>
    <template #footer="{ close: requestClose }">
      <a-space wrap>
        <a-button key="back" @click="requestClose()">取消</a-button>
        <a-button v-if="tableId && privilege('support:tableColumn:update')" key="submit" type="primary" :disabled="!ready || blocked" :loading="submitLoading" @click="save()"
          >保存</a-button
        >
        <a-button
          v-if="tableId && privilege('support:tableColumn:delete')"
          key="reset"
          :disabled="!ready || blocked"
          :loading="submitLoading"
          @click="reset"
          danger
          >恢复默认</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { computed, reactive, watch } from 'vue';
  import { queryLocal, type HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { Loading } from '/@/components/framework/loading';
  import { tableColumnApi } from '/@/api/support/table-column-api';
  import { getCurrentInstance, nextTick, onBeforeUnmount, ref } from 'vue';
  import _ from 'lodash';
  import Sortable from 'sortablejs';
  import { message, Modal } from 'ant-design-vue';
  import { mergeColumn, type TableColumn, type SavedColumn } from './table-column-merge';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  const privilege: (value: string) => boolean = getCurrentInstance()!.appContext.config.globalProperties.$privilege;
  const props = defineProps<{ availableColumns?: TableColumn[] }>();
  const tableDomId = 'tableColumnModalTable-' + getCurrentInstance()!.uid;
  const emit = defineEmits(['change']);
  defineExpose({ show }); // ---------------- 显示 / 隐藏 --------------------
  const tableId = ref<number | null>(null);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const blocked = ref(false);
  let defaults: TableColumn[] = [];
  let preferences: SavedColumn[] = [];
  let session: ReturnType<typeof captureSession>;
  const ready = ref(false);
  const visible = ref(false); //显示
  let sequence = 0;
  function clearQuery() {
    headerQuery.headerFilters = [];
    headerQuery.headerSort = undefined;
  }
  function show(columns: TableColumn[], showTableId: number | null, base: TableColumn[] = columns) {
    if (submitLoading.value || !showTableId || !['query', 'update', 'delete'].some((action) => privilege(`support:tableColumn:${action}`))) return;
    stopDrag();
    session = captureSession();
    defaults = _.cloneDeep(base);
    preferences = [];
    blocked.value = false;
    clearQuery();
    tableData.value = [];
    selectedRowKeyList.value = [];
    active.value = undefined;
    tableId.value = showTableId;
    ready.value = false;
    visible.value = true;
    void getUserTableColumns(tableId.value, _.cloneDeep(columns), ++sequence);
  } //隐藏
  function hide() {
    sequence++;
    ready.value = false;
    visible.value = false;
    stopDrag();
  }
  async function getUserTableColumns(id: number, columns: TableColumn[], ticket: number) {
    let userTableColumnArray = columns.map((column, index) => ({
      columnKey: column.dataIndex,
      sort: index + 1,
      width: column.width,
      showFlag: column.showFlag !== false,
    }));
    if (privilege('support:tableColumn:query')) {
      Loading.show();
      try {
        const res = await tableColumnApi.queryColumns(id);
        if (ticket !== sequence) return;
        if (!isCurrentSession(session)) return hide();
        if (!privilege('support:tableColumn:query')) return hide();
        if (res.data) {
          const saved = JSON.parse(res.data);
          if (!Array.isArray(saved) || saved.some((item) => typeof item?.columnKey !== 'string')) throw new Error('列设置格式错误');
          userTableColumnArray = saved;
        }
      } catch (e) {
        if (ticket !== sequence) return;
        errorReporter.captureError(e);
        hide();
        return;
      } finally {
        Loading.hide();
      }
    } //根据前端列和后端列构建新的列数据
    preferences = userTableColumnArray;
    const before = new Map(columns.map(column => [column.dataIndex, column]));
    const allowed = props.availableColumns?.map(column => ({
      ...column, ...before.get(column.dataIndex), title: column.title, fixed: column.fixed,
    })) ?? columns;
    const obj = mergeColumn(allowed, preferences);
    tableData.value = obj.newColumns;
    selectedRowKeyList.value = obj.newColumns.filter((item) => item.showFlag).map((item) => item.columnKey);
    ready.value = true;
    if (obj.saveFlag) void save(false);
    nextTick(() => {
      if (ticket === sequence) initDrag();
    });
  } // --------------------- 表格渲染 --------------------------------
  const active = ref<string>();
  const headerQuery = reactive<HeaderQuery>({});
  interface ColumnSetting {
    columnKey: string;
    title: string;
    width?: number;
    fixed?: unknown;
    showFlag?: boolean;
  }
  const tableData = ref<ColumnSetting[]>([]);
  const shown = computed(() => queryLocal(tableData.value, headerQuery));
  const index = computed(() => tableData.value.findIndex((c) => c.columnKey === active.value));
  const movable = computed(
    () => !blocked.value && !submitLoading.value && index.value >= 0 && !tableData.value[index.value].fixed && !headerQuery.headerSort && !headerQuery.headerFilters?.length
  );
  function customRow(row: ColumnSetting) {
    return {
      'aria-current': row.columnKey === active.value || undefined,
      onClick: () => {
        active.value = row.columnKey;
      },
    };
  }
  const tableColumns = [
    { title: '列', dataIndex: 'title' },
    { title: '宽度(像素)', dataIndex: 'width', width: 150 },
  ]; // --------------------- 表格移动【拖拽移动、上移、下移】 --------------------------------
  //初始化拖拽
  let sortable: Sortable | undefined;
  function stopDrag() {
    sortable?.destroy();
    sortable = undefined;
  }
  onBeforeUnmount(hide);
  function canMove(from: number, to: number) {
    if (!visible.value || blocked.value || submitLoading.value || headerQuery.headerSort || headerQuery.headerFilters?.length) return false;
    if (!tableData.value[from] || !tableData.value[to] || from === to) return false;
    return !tableData.value.slice(Math.min(from, to), Math.max(from, to) + 1).some((row) => row.fixed);
  }
  function initDrag() {
    stopDrag();
    if (!visible.value) return;
    const tbody = document.querySelector<HTMLElement>('#' + tableDomId + ' tbody');
    if (!tbody) return;
    sortable = Sortable.create(tbody, {
      animation: 300,
      dragClass: 'ghost-class', //设置拖拽样式类名
      ghostClass: 'ghost-class', //设置拖拽停靠样式类名
      chosenClass: 'ghost-class', //设置选中样式类名
      handle: '.handle',
      // 横向滚动时 tbody 头部包含测量行，DOM 下标与列数据下标不同。
      draggable: 'tr[data-row-key]',
      onMove({ dragged, related }) {
        const position = (row: HTMLElement) => tableData.value.findIndex((c) => c.columnKey === row.dataset.rowKey);
        return canMove(position(dragged), position(related));
      },
      onEnd({ newDraggableIndex, oldDraggableIndex, item }) {
        if (oldDraggableIndex == null || newDraggableIndex == null || oldDraggableIndex === newDraggableIndex) return;
        // Vue 根据原始顺序移动有 key 的行。先撤回 Sortable 的 DOM 移动，再更新数据。
        const siblings = Array.from(tbody.querySelectorAll('tr[data-row-key]')).filter((row) => row !== item);
        tbody.insertBefore(item, siblings[oldDraggableIndex] ?? null);
        moveTableData(oldDraggableIndex, newDraggableIndex);
      },
    });
  } //上移
  function up(oldIndex: number) {
    let newIndex = oldIndex - 1;
    if (newIndex < 0) {
      return;
    } //如果下一个是固定列，则也不可移动
    if (tableData.value[newIndex].fixed) {
      return;
    }
    moveTableData(oldIndex, newIndex);
  } //下移
  function down(oldIndex: number) {
    let newIndex = oldIndex + 1;
    if (newIndex >= tableData.value.length) {
      return;
    } //如果下一个是固定列，则也不可移动
    if (tableData.value[newIndex].fixed) {
      return;
    }
    moveTableData(oldIndex, newIndex);
  } //移动表格数据
  function moveTableData(oldIndex: number, newIndex: number) {
    if (!canMove(oldIndex, newIndex)) return;
    const currRow = tableData.value.splice(oldIndex, 1)[0];
    tableData.value.splice(newIndex, 0, currRow);
  } // ----------- table 批量操作 start -----------
  const selectedRowKeyList = ref<string[]>([]);
  // 引用列在个人设置与公司布局就绪后才出现。权限或锚列变化时立即移除不可用列，
  // 保留其余列的草稿顺序、宽度和已选状态，避免保存后关闭整个窗口。
  watch(() => props.availableColumns, columns => {
    if (!visible.value || !columns) return;
    defaults = _.cloneDeep(columns);
    if (!ready.value) return;
    const allowed = new Map(columns.map(column => [column.dataIndex, column]));
    const selected = new Set(selectedRowKeyList.value);
    const wasDirty = panel.value?.dirty;
    const next = tableData.value.flatMap(item => {
      const current = allowed.get(item.columnKey);
      if (!current) return [];
      allowed.delete(item.columnKey);
      return [{ ...item, title: current.title, fixed: current.fixed }];
    });
    // 引用列延迟到达时按已有偏好插回，移动中的其他列保持相对位置。
    const positions = new Map(preferences.map(item => [item.columnKey, item.sort]));
    for (const item of mergeColumn(_.cloneDeep([...allowed.values()]), preferences).newColumns) {
      const at = positions.get(item.columnKey);
      next.splice(at && at > 0 ? at - 1 : next.length, 0, { ...item, fixed: item.fixed });
      if (item.showFlag) selected.add(item.columnKey);
    }
    tableData.value = next;
    selectedRowKeyList.value = next.filter(item => selected.has(item.columnKey)).map(item => item.columnKey);
    if (!next.some(item => item.columnKey === active.value)) active.value = undefined;
    if (!wasDirty) {
      const ticket = sequence;
      nextTick(() => { if (ticket === sequence && ready.value) panel.value?.resetChanges?.(); });
    }
  });
  function onSelectChange(keyArray: string[]) {
    if (!ready.value || blocked.value || submitLoading.value) return;
    const visibleKeys = new Set(shown.value.map((c) => c.columnKey));
    selectedRowKeyList.value = [...new Set([
      ...selectedRowKeyList.value.filter((key) => !visibleKeys.has(key)),
      ...keyArray.filter((key) => visibleKeys.has(key)),
    ])];
  } // -------------------------提交表单【恢复默认、保存、取消】 ------------------------
  const submitLoading = ref(false); //重置
  function permitted(ticket: number, action: 'update' | 'delete') {
    return ticket === sequence && visible.value && ready.value && !blocked.value && isCurrentSession(session)
      && privilege('support:tableColumn:' + action);
  }
  function reset() {
    if (submitLoading.value || !tableId.value || !permitted(sequence, 'delete')) return;
    const ticket = sequence;
    Modal.confirm({
      title: '确定要恢复默认吗？',
      content: '恢复后会清除这张表的个人列设置。',
      okText: '确定恢复',
      okType: 'danger',
      onOk: async () => { await persist(ticket, 'delete'); },
      cancelText: '取消',
    });
  }
  function save(notify = true) {
    return persist(sequence, 'update', notify);
  }
  async function persist(ticket: number, action: 'update' | 'delete', notify = true) {
    const id = tableId.value;
    if (!id || submitLoading.value || !permitted(ticket, action)) return false;
    const resetDefaults = action === 'delete';
    if (!resetDefaults && !tableData.value.length) return false;
    const restore = panel.value?.captureScroll?.();
    submitLoading.value = true;
    let committed = false;
    try {
      // 更新接口按表号整份保存列 JSON，没有新的行号、版本或服务端生成值。
      // 单授修改权也允许使用本次成功提交的列，不能额外查询未授权的设置。
      const selected = new Set(selectedRowKeyList.value);
      const columnList: SavedColumn[] = resetDefaults ? [] : tableData.value.map((item, index) => ({
        columnKey: item.columnKey,
        sort: index + 1,
        width: item.width,
        showFlag: selected.has(item.columnKey),
      }));
      if (resetDefaults) await tableColumnApi.delete(id);
      else await tableColumnApi.update({ tableId: id, columnList });
      committed = true;
      if (!permitted(ticket, action)) return false;
      preferences = columnList;
      if (resetDefaults) {
        tableData.value = mergeColumn(_.cloneDeep(defaults), []).newColumns;
        selectedRowKeyList.value = tableData.value.map((item) => item.columnKey);
      } else {
        const visibleKeys = new Map(columnList.map(column => [column.columnKey, column.showFlag]));
        for (const item of tableData.value) {
          if (visibleKeys.has(item.columnKey)) item.showFlag = visibleKeys.get(item.columnKey);
        }
      }
      emit('change', columnList);
      await nextTick();
      if (!permitted(ticket, action)) return false;
      panel.value?.resetChanges?.();
      if (notify) message.success(resetDefaults ? '恢复默认成功' : '保存成功');
      return true;
    } catch (error) {
      if (!permitted(ticket, action)) return false;
      const { code } = readSaveFailure(error);
      if (committed || code == null || code === 30004 || code === 30038) blocked.value = true;
      errorReporter.captureError(error);
      return false;
    } finally {
      submitLoading.value = false;
      if (ticket === sequence && visible.value) {
        await nextTick();
        if (ticket === sequence && visible.value && isCurrentSession(session)) await restore?.();
      }
    }
  }
</script>
<style scoped lang="less">
  :deep(.column-row[aria-current='true'] > td) {
    background: color-mix(in srgb, var(--record-accent) 12%, transparent);
  }
</style>
