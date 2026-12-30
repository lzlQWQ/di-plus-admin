<!--  *  表格列设置  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <span class="table-tool-actions" :style="{ '--table-control-height': token.controlHeight + 'px' }">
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
    <a-tooltip v-if="refresh" title="刷新">
      <a-button type="text" @click="props.refresh" size="small">
        <template #icon><redo-outlined /></template>
      </a-button>
    </a-tooltip>
    <a-tooltip v-if="settingsFailed && canConfigureColumns" title="读取个人列设置失败，点击重试">
      <a-button type="text" danger @click="buildUserTableColumns" size="small" aria-label="重试读取个人列设置">
        <template #icon><redo-outlined /></template>
      </a-button>
    </a-tooltip>
    <a-tooltip v-else-if="canConfigureColumns && (!embedded || availableColumns.length)" :title="embedded ? '个人列设置' : '列设置'">
      <a-button type="text" :loading="reading" @click="showModal" size="small" aria-label="个人列设置">
        <template #icon><setting-outlined /></template>
      </a-button>
    </a-tooltip>
    <TableColumnModal :key="modalKey" ref="tableColumnModal" :available-columns="availableColumns" @change="updateColumn" />
  </span>
</template>
<script setup lang="ts">
  import _ from 'lodash';
  import { tableColumnApi } from '/@/api/support/table-column-api';
  import { computed, getCurrentInstance, onBeforeUnmount, ref, watch, type PropType } from 'vue';
  import TableColumnModal from './table-column-modal.vue';
  import { message, theme } from 'ant-design-vue';
  import { designColumns, extraColumns, rememberDefaults } from '/@/components/business/design/company-order';
  import { mergeColumn, type TableColumn, type SavedColumn } from './table-column-merge';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  const { token } = theme.useToken();
  const props = defineProps({
    showFullscreen: { type: Boolean, default: true },
    // 表格列数组
    modelValue: { type: Array as PropType<TableColumn[]>, default: () => [] }, // 刷新表格函数
    refresh: Function,
    tableId: Number as PropType<number | null>,
    embedded: Boolean,
  });
  const privilege: (value: string) => boolean = getCurrentInstance()!.appContext.config.globalProperties.$privilege;
  const canConfigureColumns = computed(
    () => !!props.tableId && ['query', 'update', 'delete'].some((action) => privilege(`support:tableColumn:${action}`))
  );
  const emit = defineEmits(['update:modelValue', 'preferences', 'columnsState']);
  // 始终从当前授权列恢复个人隐藏列。挂载时的副本可能属于上一张单据或已被撤权。
  function currentColumns() {
    const visible = new Map(props.modelValue.map(c => [c.dataIndex, c]));
    return (designColumns(props.modelValue) as readonly TableColumn[]).map(c => ({
      ...c, ...(visible.get(c.dataIndex) ?? { showFlag: false }),
    }));
  }
  let sequence = 0;
  const reading = ref(false);
  const settingsFailed = ref(false);
  const canRead = computed(() => !!props.tableId && privilege('support:tableColumn:query'));
  const generation = computed(() => captureSession().generation);
  let applied: SavedColumn[] = [];
  onBeforeUnmount(() => {
    sequence++;
    emit('columnsState', undefined);
  });
  async function buildUserTableColumns() {
    const ticket = ++sequence;
    const id = props.tableId;
    settingsFailed.value = false;
    reading.value = false;
    if (!id || !canRead.value) {
      if (applied.length) updateColumn([]);
      else emit('columnsState', []);
      return;
    }
    const session = captureSession();
    const current = () => ticket === sequence && id === props.tableId && canRead.value && isCurrentSession(session);
    reading.value = true;
    emit('columnsState', undefined);
    try {
      const res = await tableColumnApi.queryColumns(id);
      if (!current()) return;
      const saved = res.data ? JSON.parse(res.data) : [];
      if (!Array.isArray(saved) || saved.some(item => typeof item?.columnKey !== 'string')) throw new Error('列设置格式错误');
      updateColumn(saved);
    } catch (e) {
      if (!current()) return;
      settingsFailed.value = true;
      errorReporter.captureError(e);
    } finally {
      if (ticket === sequence) reading.value = false;
    }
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
  const tableColumnModal = ref<InstanceType<typeof TableColumnModal>>();
  // 身份、表或权限切换使旧弹窗失效。同表的引用列会按锚列进出，原位调整可选列以保留合法草稿。
  const modalKey = computed(() => JSON.stringify([props.tableId, generation.value, canRead.value, canConfigureColumns.value]));
  const availableColumns = computed(() => {
    const fixed = designColumns(props.modelValue) as readonly TableColumn[];
    const existing = new Set(fixed.map(c => c.dataIndex));
    return [...fixed, ...extraColumns(props.modelValue).filter(c => !existing.has(c.dataIndex))];
  });
  function showModal() {
    if (!canConfigureColumns.value || reading.value || settingsFailed.value) return;
    const newColumn = currentColumns();
    const extras = availableColumns.value.slice(newColumn.length);
    const all = [...newColumn, ...extras];
    const current = !canRead.value && applied.length ? mergeColumn(_.cloneDeep(all), applied).newColumns : all;
    tableColumnModal.value?.show(current, props.tableId ?? null, availableColumns.value);
  } // 将弹窗修改的列数据，赋值给原表格 列数组
  function updateColumn(changeColumnArray: SavedColumn[]) {
    sequence++;
    reading.value = false;
    settingsFailed.value = false;
    applied = changeColumnArray;
    if (props.embedded) {
      emit('preferences', changeColumnArray);
      emit('columnsState', changeColumnArray);
      return;
    }
    const originalColumn = designColumns(props.modelValue) as readonly TableColumn[];
    const source = changeColumnArray.length ? currentColumns() : [...originalColumn];
    const { newColumns } = mergeColumn(_.cloneDeep(source), changeColumnArray);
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
    emit('columnsState', changeColumnArray);
  }
  watch([() => props.tableId, canRead, generation], buildUserTableColumns, { immediate: true });
</script>
