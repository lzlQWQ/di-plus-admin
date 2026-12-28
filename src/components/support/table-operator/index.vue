<!--  *  表格列设置  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <span class="table-tool-actions">
    <a-tooltip title="全屏" v-if="showFullscreen && !fullScreenFlag">
      <a-button type="text" @click="onFullScreen" size="small">
        <template #icon><fullscreen-outlined /></template>
      </a-button>
    </a-tooltip>
    <a-tooltip title="取消全屏" v-if="showFullscreen && fullScreenFlag">
      <a-button type="text" @click="onFullScreen" size="small">
        <template #icon><fullscreen-exit-outlined /></template>
      </a-button>
    </a-tooltip>
    <a-tooltip title="刷新">
      <a-button type="text" @click="props.refresh" size="small">
        <template #icon><redo-outlined /></template>
      </a-button>
    </a-tooltip>
    <a-tooltip v-if="canConfigureColumns" title="列设置">
      <a-button type="text" @click="showModal" size="small">
        <template #icon><setting-outlined /></template>
      </a-button>
    </a-tooltip>
    <TableColumnModal ref="tableColumnModal" @change="updateColumn" />
  </span>
</template>
<script setup lang="ts">
  import _ from 'lodash';
  import { tableColumnApi } from '/@/api/support/table-column-api';
  import { computed, getCurrentInstance, onMounted, ref, watch, reactive, type PropType } from 'vue';
  import TableColumnModal from './table-column-modal.vue';
  import { message } from 'ant-design-vue';
  import { extraColumns, rememberDefaults } from '/@/components/business/design/company-order';
  import { mergeColumn, type TableColumn, type SavedColumn } from './table-column-merge';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  const props = defineProps({
    showFullscreen: { type: Boolean, default: true },
    // 表格列数组
    modelValue: { type: Array as PropType<TableColumn[]>, default: () => [] }, // 刷新表格函数
    refresh: { type: Function, required: true }, // 表格id
    tableId: { type: Number as PropType<number | null>, require: true },
  });
  const privilege: (value: string) => boolean = getCurrentInstance()!.appContext.config.globalProperties.$privilege;
  const canConfigureColumns = computed(
    () => !!props.tableId && ['query', 'update', 'delete'].some((action) => privilege(`support:tableColumn:${action}`))
  );
  const emit = defineEmits(['update:modelValue']); // 原始表格列数据（复制一份最原始的columns集合，以供后续各个地方使用）
  let originalColumn = reactive(_.cloneDeep(props.modelValue)); // 存储最新的列数据
  let newColumn = reactive(_.cloneDeep(props.modelValue)); // 用于监听表格拖拽后新的列数据
  watch(
    () => props.modelValue,
    (value) => {
      newColumn.forEach((item) => {
        value.forEach((itemNewColumns) => {
          if (item.dataIndex === itemNewColumns.dataIndex) {
            Object.assign(item, itemNewColumns);
          }
        });
      });
    },
    { deep: true }
  );
  onMounted(buildUserTableColumns); //构建用户的数据列
  async function buildUserTableColumns() {
    if (!props.tableId || !privilege('support:tableColumn:query')) {
      return;
    }
    let userTableColumnArray: SavedColumn[] = [];
    try {
      let res = await tableColumnApi.queryColumns(props.tableId);
      if (res.data) {
        try {
          userTableColumnArray = JSON.parse(res.data);
        } catch (e1) {
          errorReporter.captureError(e1);
        }
      }
    } catch (e) {
      errorReporter.captureError(e);
    }
    updateColumn(userTableColumnArray);
  } // ----------------- 全屏 -------------------
  const fullScreenFlag = ref(false);
  function onFullScreen() {
    if (fullScreenFlag.value) {
      // 退出全屏
      handleExitFullScreen();
      exitElementFullscreen();
    } else {
      fullScreenFlag.value = true;
      useAppConfigStore().startFullScreen();
      launchElementFullScreen(document.body);
    }
  } // 处理退出全屏
  function handleExitFullScreen() {
    const header = document.getElementById('adminHeader');
    if (header) header.style.display = 'block';
    fullScreenFlag.value = false;
    useAppConfigStore().exitFullScreen();
    document.removeEventListener('fullscreenchange', handleFullscreenChange);
    document.removeEventListener('mozfullscreenchange', handleFullscreenChange); // Firefox
    document.removeEventListener('webkitfullscreenchange', handleFullscreenChange); // Chrome, Safari and Opera
    document.removeEventListener('MSFullscreenChange', handleFullscreenChange); // Internet Explorer and Edge
  }
  //判断各种浏览器 -全屏
  function launchElementFullScreen(element: HTMLElement & {
    mozRequestFullScreen?: () => void;
    webkitRequestFullScreen?: () => void;
    msRequestFullscreen?: () => void;
  }) {
    const header = document.getElementById('adminHeader');
    if (header) header.style.display = 'none';
    if (element.requestFullscreen) {
      element.requestFullscreen();
    } else if (element.mozRequestFullScreen) {
      element.mozRequestFullScreen();
    } else if (element.webkitRequestFullScreen) {
      element.webkitRequestFullScreen();
    } else if (element.msRequestFullscreen) {
      element.msRequestFullscreen();
    } else {
      message.error('当前浏览器不支持部分全屏！');
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange); // Firefox
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange); // Chrome, Safari and Opera
    document.addEventListener('MSFullscreenChange', handleFullscreenChange); // Internet Explorer and Edge
  }
  type FullscreenDocument = Document & {
    mozFullScreenElement?: Element | null;
    webkitFullscreenElement?: Element | null;
    msFullscreenElement?: Element | null;
    mozCancelFullScreen?: () => void;
    webkitExitFullscreen?: () => void;
    msExitFullscreen?: () => void;
  };
  function handleFullscreenChange() {
    const browser: FullscreenDocument = document;
    if (document.fullscreenElement || browser.mozFullScreenElement || browser.webkitFullscreenElement || browser.msFullscreenElement) {
      console.log('进入全屏模式');
    } else {
      console.log('退出全屏模式');
      handleExitFullScreen();
    }
  } //判断各种浏览器 -退出全屏
  function exitElementFullscreen() {
    const browser: FullscreenDocument = document;
    if (document.exitFullscreen) {
      document.exitFullscreen();
    } else if (browser.mozCancelFullScreen) {
      browser.mozCancelFullScreen();
    } else if (browser.webkitExitFullscreen) {
      browser.webkitExitFullscreen();
    } else if (browser.msExitFullscreen) {
      browser.msExitFullscreen();
    }
  } // ----------------- 弹窗 修改表格列 -------------------
  const tableColumnModal = ref();
  function showModal() {
    if (!canConfigureColumns.value) return;
    const existing = new Set(newColumn.map(c => c.dataIndex));
    const extras = extraColumns(props.modelValue).filter(c => !existing.has(c.dataIndex));
    tableColumnModal.value.show([...newColumn, ...extras], props.tableId);
  } // 将弹窗修改的列数据，赋值给原表格 列数组
  function updateColumn(changeColumnArray: SavedColumn[]) {
    let obj: ReturnType<typeof mergeColumn>; // 如果为空数组代表恢复默认，使用原始表格数据
    //合并列
    if (_.isEmpty(changeColumnArray)) {
      obj = mergeColumn(_.cloneDeep(originalColumn), changeColumnArray);
    } else {
      obj = mergeColumn(_.cloneDeep(newColumn), changeColumnArray);
    }
    const newColumns = obj.newColumns;
    newColumn.forEach((item) => {
      obj.newColumns.forEach((itemNewColumns) => {
        if (item.dataIndex === itemNewColumns.dataIndex) {
          Object.assign(item, itemNewColumns);
        }
      });
    });
    emit(
      'update:modelValue',
      rememberDefaults(
        newColumns.filter((e) => e.showFlag).map((e: { dataIndex?: string }) => ({
          ...e,
          personalOrder: Array.isArray(changeColumnArray) && changeColumnArray.some((entry: { columnKey?: string }) => entry.columnKey === e.dataIndex),
        })),
        originalColumn,
        Array.isArray(changeColumnArray) ? changeColumnArray : []
      )
    );
  } // ========= 定义 watch 监听 ===============
  watch(
    () => props.tableId,
    (e) => {
      if (e) {
        originalColumn = _.cloneDeep(props.modelValue);
        newColumn = _.cloneDeep(props.modelValue);
        buildUserTableColumns();
      }
    },
    { immediate: false }
  );
</script>
