<!--  *  表格列设置  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <RecordPanel
    :tracking-ready="ready"
    :open="visible"
    title="设置列"
    :busy="submitLoading"
    :draft="{ columns: tableData, visibleKeys: selectedRowKeyList }"
    :change-labels="{ columns: '列顺序及宽度', visibleKeys: '显示列' }"
    :save-changes="tableId && privilege('support:tableColumn:update') ? save : undefined"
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
      <a-button key="back" @click="requestClose()">取消</a-button>
      <a-button v-if="tableId && privilege('support:tableColumn:update')" key="submit" type="primary" :loading="submitLoading" @click="save"
        >保存</a-button
      >
      <a-button
        v-if="tableId && privilege('support:tableColumn:delete')"
        key="back"
        :loading="submitLoading"
        @click="reset"
        danger
        style="margin-left: 20px"
        >恢复默认</a-button
      >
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
  function show(columns: TableColumn[], showTableId: number | null) {
    if (!showTableId || !['query', 'update', 'delete'].some((action) => privilege(`support:tableColumn:${action}`))) return;
    headerQuery.headerFilters = [];
    headerQuery.headerSort = undefined;
    active.value = undefined;
    tableId.value = showTableId;
    ready.value = false;
    visible.value = true;
    void getUserTableColumns(tableId.value, _.cloneDeep(columns)).finally(() => {
      ready.value = visible.value;
    });
  } //隐藏
  function hide() {
    visible.value = false;
    stopDrag();
  }
  const saveFlag = ref(false); //获取用户的列数据
  async function getUserTableColumns(tableId: number | null, columns: TableColumn[]) {
    if (!tableId) {
      return;
    }
    let userTableColumnArray = columns.map((column, index) => ({
      columnKey: column.dataIndex,
      sort: index + 1,
      width: column.width,
      showFlag: column.showFlag !== false,
    }));
    if (privilege('support:tableColumn:query')) {
      Loading.show();
      try {
        let res = await tableColumnApi.queryColumns(tableId);
        if (res.data) {
          try {
            userTableColumnArray = JSON.parse(res.data);
          } catch (e1) {
            errorReporter.captureError(e1);
          }
        }
      } catch (e) {
        errorReporter.captureError(e);
      } finally {
        Loading.hide();
      }
    } //根据前端列和后端列构建新的列数据
    let obj = mergeColumn(columns, userTableColumnArray);
    tableData.value = obj.newColumns;
    saveFlag.value = obj.saveFlag; //将已经显示的展示出来
    selectedRowKeyList.value = [];
    for (const item of tableData.value) {
      if (item.showFlag) {
        selectedRowKeyList.value.push(item.columnKey);
      }
    }
    if (saveFlag.value) {
      save(false);
    }
    nextTick(() => {
      initDrag();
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
  onBeforeUnmount(stopDrag);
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
    const visibleKeys = new Set(shown.value.map((c) => c.columnKey));
    selectedRowKeyList.value = [...new Set([...selectedRowKeyList.value.filter((key) => !visibleKeys.has(key)), ...keyArray])];
  } // -------------------------提交表单【恢复默认、保存、取消】 ------------------------
  const submitLoading = ref(false); //重置
  function reset() {
    if (!tableId.value || !privilege('support:tableColumn:delete')) return;
    Modal.confirm({
      title: '确定要恢复默认吗？',
      content: '确定恢复默认后，该信息将不可恢复',
      okText: '确定恢复',
      okType: 'danger',
      onOk() {
        (async () => {
          if (!tableId.value || !privilege('support:tableColumn:delete')) return;
          submitLoading.value = true;
          try {
            await tableColumnApi.delete(tableId.value);
            message.success('恢复默认成功');
            emit('change', []);
            hide();
          } catch (e) {
            errorReporter.captureError(e);
          } finally {
            submitLoading.value = false;
          }
        })();
      },
      cancelText: '取消',
      onCancel() {},
    });
  } //保存
  async function save(closeFlag = true) {
    if (!tableId.value || !privilege('support:tableColumn:update')) return;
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
