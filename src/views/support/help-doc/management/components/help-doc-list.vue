<!--  * 帮助文档 列表  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-form @submit="onSearch()" class="query-form" v-privilege="'support:helpDoc:query'">
    <a-row class="query-form-row">
      <a-form-item label="关键字" class="query-form-item">
        <a-input style="width: 300px" v-model:value="queryForm.keywords" placeholder="标题、作者" />
      </a-form-item>
      <a-form-item label="创建时间" class="query-form-item">
        <a-range-picker :presets="defaultTimeRanges" v-model:value="createDate" @change="createDateChange" style="width: 220px" />
      </a-form-item>
      <a-form-item class="query-form-item">
        <a-space wrap>
          <a-button type="primary" html-type="submit">
            <template #icon> <SearchOutlined /> </template> 查询
          </a-button>
          <a-button @click="onReload">
            <template #icon> <ReloadOutlined /> </template> 重置
          </a-button>
        </a-space>
      </a-form-item>
    </a-row>
  </a-form>
  <a-card size="small" :bordered="false">
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'support:helpDoc:query'" :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)"
          >详情</a-button
        >
        <a-button v-privilege="'support:helpDoc:query'" :disabled="!list.single || tableLoading" @click="openDocument">阅读原文</a-button>

        <a-button
          :disabled="!list.single || tableLoading"
          danger
          @click="list.single && onDelete(list.single.id)"
          v-privilege="'support:helpDoc:delete'"
          >删除</a-button
        >
        <a-button type="primary" @click="addOrUpdate()" v-privilege="'support:helpDoc:add'">
          <template #icon> <PlusOutlined /> </template> 新建
        </a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator
          v-if="$privilege('support:helpDoc:query')"
          v-model="tableColumns"
          :tableId="TABLE_ID_CONST.SUPPORT.HELP_DOC"
          :refresh="queryHelpDocList"
        />
      </div>
    </a-row>
    <RecordTable
      v-bind="list.table"
      :query="queryForm"
      @query-change="onSearch"
      :row-key="$idRowKey"
      :columns="tableColumns"
      :scroll="{ x: 1000 }"
      :data-source="tableData"
      :pagination="false"
      :loading="tableLoading"
      size="small"
      bordered
    />

    <div class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        v-if="$privilege('support:helpDoc:query')"
        showSizeChanger
        showQuickJumper
        show-less-items
        :pageSizeOptions="PAGE_SIZE_OPTIONS"
        :defaultPageSize="queryForm.pageSize"
        v-model:current="queryForm.pageNum"
        v-model:pageSize="queryForm.pageSize"
        :total="total"
        @change="queryHelpDocList"
        :show-total="(total: number) => `共${total}条`"
      />
    </div>
  </a-card>
  <HelpDocFormDrawer ref="helpDocFormDrawerRef" :navigation="list.navigation" @reload-list="reloadSaved" />
</template>
<script setup lang="ts">
  import { useRouter } from 'vue-router';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { message, Modal } from 'ant-design-vue';
  import { reactive, ref, watch, nextTick } from 'vue';
  import HelpDocFormDrawer from './help-doc-form-drawer.vue';
  import { helpDocApi } from '/@/api/support/help-doc-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { defaultTimeRanges } from '/@/lib/default-time-ranges';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { toId } from '/@/types/id';
  const props = defineProps({
    // 目录id
    helpDocCatalogId: [String, Number],
  });
  const queryFormState = {
    helpDocCatalogId: props.helpDocCatalogId == null ? undefined : toId(props.helpDocCatalogId), //目录
    keywords: '', //标题、作者
    createTimeBegin: null as string | null, //创建-开始时间
    createTimeEnd: null as string | null, //创建-截止时间
    pageNum: 1,
    pageSize: PAGE_SIZE,
  };
  const queryForm = reactive({ ...queryFormState });
  const tableColumns = ref([
    { title: `标题`, dataIndex: 'title', ellipsis: true },
    { title: '目录', dataIndex: 'helpDocCatalogName', width: 120, ellipsis: true },
    { title: `作者`, dataIndex: 'author', width: 110, ellipsis: true },
    { title: '排序', dataIndex: 'sort', width: 90 },
    { title: '页面浏览量', dataIndex: 'pageViewCount', width: 90 },
    { title: '用户浏览量', dataIndex: 'userViewCount', width: 90 },
    { title: '创建时间', dataIndex: 'createTime', width: 150 },
  ]); // ------------------ 查询相关 ------------------
  const tableData = ref<Record<string, any>[]>([]);
  const total = ref(0);
  const tableLoading = ref(false);

  let requestSeq = 0;
  async function queryHelpDocList() {
    if (!useUserStore().hasPermission('support:helpDoc:query')) return;
    const seq = ++requestSeq;
    try {
      tableLoading.value = true;
      const result = await helpDocApi.query(queryForm);
      if (seq !== requestSeq) return;
      if (!useUserStore().hasPermission('support:helpDoc:query')) return;
      tableData.value = result.data.list;
      total.value = result.data.total;
    } catch (err) {
      if (seq === requestSeq) errorReporter.captureError(err);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  } // 点击查询
  function onSearch() {
    queryForm.pageNum = 1;
    queryHelpDocList();
  } // 点击重置
  function onReload() {
    Object.assign(queryForm, queryFormState, {
      pageSize: queryForm.pageSize,
      helpDocCatalogId: queryForm.helpDocCatalogId,
      headerFilters: [],
      headerSort: undefined,
    });
    publishDate.value = [];
    createDate.value = [];
    queryHelpDocList();
  } // 发布日期选择
  const publishDate = ref([]);
  // 创建日期选择
  const createDate = ref([]);
  function createDateChange(_dates: import("dayjs").Dayjs[] | string[] | null, dateStrings: string[]) {
    queryForm.createTimeBegin = dateStrings[0];
    queryForm.createTimeEnd = dateStrings[1];
  } // ------------------ 新建、编辑 ------------------
  // 新建、编辑
  const helpDocFormDrawerRef = ref();
  function addOrUpdate(row?: Record<string, any>) {
    return helpDocFormDrawerRef.value.showModal(row);
  } // ------------------ 删除 ------------------
  // 删除
  function onDelete(helpDocId: string) {
    Modal.confirm({
      title: '提示',
      content: '确认删除此数据吗?',
      onOk() {
        return deleteHelpDoc(helpDocId);
      },
    });
  } // 删除API
  async function deleteHelpDoc(helpDocId: string) {
    if (!useUserStore().hasPermission('support:helpDoc:delete')) return;
    try {
      tableLoading.value = true;
      await helpDocApi.delete(helpDocId);
      message.success('删除成功');
      queryHelpDocList();
    } catch (err) {
      errorReporter.captureError(err);
    } finally {
      tableLoading.value = false;
    }
  }
  watch(
    () => props.helpDocCatalogId,
    () => {
      tableData.value = [];
      total.value = 0;
      queryForm.helpDocCatalogId = props.helpDocCatalogId == null ? undefined : toId(props.helpDocCatalogId);
      onSearch();
    },
    { immediate: true }
  );
  const list = useRecordList(() => tableData.value, {
    disabled: () => tableLoading.value,
    isOpen: () => !!helpDocFormDrawerRef.value?.visible,
    beforeLeave: () => helpDocFormDrawerRef.value?.requestClose() ?? true,
    open: (row) => {
      if (useUserStore().hasPermission('support:helpDoc:query')) return addOrUpdate(row);
    },
  });
  // 保存可能使当前行离开筛选范围。仅调整定位，避免列表的空选中回调关掉已保存的详情。
  let savedRefresh = 0;
  async function reloadSaved(id?: string) {
    savedRefresh++;
    const ticket = requestSeq + 1;
    try {
      await list.refreshAfterSave(async () => {
        await queryHelpDocList();
        const form = helpDocFormDrawerRef.value;
        return ticket === requestSeq && !!form?.visible && form.recordId === id;
      }, id);
    } finally {
      await nextTick();
      savedRefresh--;
    }
  }
  watch(
    () => list.current,
    (row, previous) => {
      if (!savedRefresh && !row && previous && helpDocFormDrawerRef.value?.editing) void (helpDocFormDrawerRef.value?.requestClose() ?? true);
    }
  );
  const router = useRouter();
  function openDocument() {
    if (!list.single || !useUserStore().hasPermission('support:helpDoc:query')) return;
    const location = router.resolve({ path: '/help-doc/detail', query: { id: list.single.id } });
    window.open(location.href, '_blank', 'noopener');
  }
</script>
<style lang="less" scoped></style>
