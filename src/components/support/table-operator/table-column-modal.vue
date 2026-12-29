<!--  *  表格列设置  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <RecordPanel
    :tracking-ready="ready"
    :open="visible"
    title="设置列"
    :busy="submitLoading"
    :draft="{ columns: tableData, visibleKeys: selectedRowKeyList }"
    :change-labels="{ columns: '列顺序及宽度', visibleKeys: '显示列' }"
    :save-changes="ready && tableId && privilege('support:tableColumn:update') ? save : undefined"
    @close="hide"
  >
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
              :disabled="submitLoading"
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
        <a-button v-if="tableId && privilege('support:tableColumn:update')" key="submit" type="primary" :disabled="!ready" :loading="submitLoading" @click="save()"
          >保存</a-button
        >
        <a-button
          v-if="tableId && privilege('support:tableColumn:delete')"
          key="reset"
          :disabled="!ready"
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
  import { computed, reactive } from 'vue';
  import { queryLocal, type HeaderQuery } from '/@/components/framework/record-list/header-query';
  import { Loading } from '/@/components/framework/loading';
  import { tableColumnApi } from '/@/api/support/table-column-api';
  import { getCurrentInstance, nextTick, onBeforeUnmount, ref } from 'vue';
  import _ from 'lodash';
  import Sortable from 'sortablejs';
  import { message, Modal } from 'ant-design-vue';
  import { mergeColumn, type TableColumn, type SavedColumn } from './table-column-merge';
  import { errorReporter } from '/@/lib/error-reporter';
  const privilege: (value: string) => boolean = getCurrentInstance()!.appContext.config.globalProperties.$privilege;
  const tableDomId = 'tableColumnModalTable-' + getCurrentInstance()!.uid;
  const emit = defineEmits(['change']);
  defineExpose({ show }); // ---------------- 显示 / 隐藏 --------------------
  const tableId = ref<number | null>(null);
  const ready = ref(false);
  const visible = ref(false); //显示
  let sequence = 0;
  function clearQuery() {
    headerQuery.headerFilters = [];
    headerQuery.headerSort = undefined;
  }
  function show(columns: TableColumn[], showTableId: number | null) {
    if (submitLoading.value || !showTableId || !['query', 'update', 'delete'].some((action) => privilege(`support:tableColumn:${action}`))) return;
    stopDrag();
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
    const obj = mergeColumn(columns, userTableColumnArray);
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
    () => index.value >= 0 && !tableData.value[index.value].fixed && !headerQuery.headerSort && !headerQuery.headerFilters?.length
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
    if (!visible.value || submitLoading.value || headerQuery.headerSort || headerQuery.headerFilters?.length) return false;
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
  function onSelectChange(keyArray: string[]) {
    if (!ready.value || submitLoading.value) return;
    const visibleKeys = new Set(shown.value.map((c) => c.columnKey));
    selectedRowKeyList.value = [...new Set([
      ...selectedRowKeyList.value.filter((key) => !visibleKeys.has(key)),
      ...keyArray.filter((key) => visibleKeys.has(key)),
    ])];
  } // -------------------------提交表单【恢复默认、保存、取消】 ------------------------
  const submitLoading = ref(false); //重置
  function reset() {
    if (!ready.value || submitLoading.value || !tableId.value || !privilege('support:tableColumn:delete')) return;
    const ticket = sequence;
    Modal.confirm({
      title: '确定要恢复默认吗？',
      content: '确定恢复默认后，该信息将不可恢复',
      okText: '确定恢复',
      okType: 'danger',
      async onOk() {
        if (ticket !== sequence || submitLoading.value || !tableId.value || !privilege('support:tableColumn:delete')) return;
        submitLoading.value = true;
        try {
          await tableColumnApi.delete(tableId.value);
          if (ticket !== sequence || !privilege('support:tableColumn:delete')) return;
          message.success('恢复默认成功');
          emit('change', []);
          hide();
        } catch (e) {
          errorReporter.captureError(e);
        } finally {
          submitLoading.value = false;
        }
      },
      cancelText: '取消',
      onCancel() {},
    });
  } //保存
  async function save(closeFlag = true) {
    if (!ready.value || submitLoading.value || !tableId.value || !privilege('support:tableColumn:update')) return;
    const ticket = sequence;
    submitLoading.value = true;
    try {
      let columnList: SavedColumn[] = [];
      for (let index = 0; index < tableData.value.length; index++) {
        let item = tableData.value[index];
        let column = { columnKey: item.columnKey, sort: index + 1, width: item.width, showFlag: false };
        if (item.width) {
          column.width = item.width;
        }
        column.showFlag = selectedRowKeyList.value.indexOf(item.columnKey) > -1;
        columnList.push(column);
      }
      columnList = _.sortBy(columnList, (e) => e.sort);
      await tableColumnApi.update({ tableId: tableId.value, columnList });
      if (ticket !== sequence || !privilege('support:tableColumn:update')) return;
      emit('change', columnList);
      if (closeFlag) {
        message.success('保存成功');
        hide();
      }
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      submitLoading.value = false;
    }
  }
</script>
<style scoped lang="less">
  :deep(.column-row[aria-current='true'] > td) {
    background: color-mix(in srgb, var(--record-accent) 12%, transparent);
  }
</style>
