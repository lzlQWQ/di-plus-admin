<!--  * 代码生成 列表  *  * @author lzl  * @date 2026-08-19-->
<template>
  <div v-if="canManage()">
    <a-form :model="queryForm" @finish="onSearch" v-privilege="'support:codeGenerator:manage'" class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="表名" class="query-form-item">
          <a-input style="width: 300px" v-model:value="queryForm.tableNameKeywords" placeholder="请输入表名关键字" />
        </a-form-item>
        <a-form-item class="query-form-item">
          <a-space wrap>
            <a-button type="primary" html-type="submit">
              <template #icon> <SearchOutlined /> </template> 查询
            </a-button>
            <a-button @click="resetQuery">
              <template #icon> <ReloadOutlined /> </template> 重置
            </a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false" :hoverable="true">
      <a-row class="table-btn-block"
        ><div class="table-operate-block">
          <a-button
            v-privilege="'support:codeGenerator:manage'"
            :disabled="!list.single || tableLoading"
            @click="list.single && list.open(list.single)"
            >详情</a-button
          >

          <a-button
            v-privilege="'support:codeGenerator:manage'"
            @click="list.single && showPreview(list.single)"
            :disabled="!list.single || tableLoading"
            >代码预览</a-button
          >
          <a-button
            v-privilege="'support:codeGenerator:manage'"
            @click="list.single && download(list.single)"
            :loading="downloading"
            :disabled="!list.single || tableLoading"
            >下载代码</a-button
          >
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="$privilege('support:codeGenerator:manage')"
            v-model="columns"
            :table-id="TABLE_ID_CONST.SUPPORT.CODE_GENERATOR"
            :refresh="ajaxQuery"
          /></div
      ></a-row>
      <RecordTable
        v-bind="list.table"
        :query="queryForm"
        @query-change="onSearch"
        size="small"
        :scroll="{ x: 1000 }"
        :loading="tableLoading"
        bordered
        :data-source="tableData"
        :columns="columns"
        row-key="tableName"
        :pagination="false"
      />

      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          v-if="$privilege('support:codeGenerator:manage')"
          showSizeChanger
          showQuickJumper
          show-less-items
          :pageSizeOptions="PAGE_SIZE_OPTIONS"
          :defaultPageSize="queryForm.pageSize"
          v-model:current="queryForm.pageNum"
          v-model:pageSize="queryForm.pageSize"
          :total="total"
          @change="ajaxQuery"
          :show-total="(total: number) => `共${total}条`"
        />
      </div>
    </a-card>
    <CodeGeneratorTableConfigForm ref="codeGeneratorTableConfigFormRef" :navigation="list.navigation" @reloadList="loadPage(true)" />
    <CodeGeneratorPreviewModal ref="codeGeneratorPreviewModalRef" />
  </div>
</template>
<script setup lang="ts">
  import { refreshGeneratorRows, hasGeneratorConfig, useGeneratorAccess, type GeneratorTable } from './generator-model';
  import { message } from 'ant-design-vue';
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { watch, onMounted, nextTick, reactive, ref } from 'vue';
  import { codeGeneratorApi } from '/@/api/support/code-generator-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import CodeGeneratorTableConfigForm from './components/form/code-generator-table-config-form.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';

  import CodeGeneratorPreviewModal from './components/preview/code-generator-preview-modal.vue';
  const columns = ref([
    { title: '表名', dataIndex: 'tableName' },
    { title: '备注', dataIndex: 'tableComment', ellipsis: true },
    { title: '代码配置时间', dataIndex: 'configTime', width: 150 },
  ]); // ---------------- 查询数据 -----------------------
  const queryFormState = { configKey: '', pageNum: 1, pageSize: PAGE_SIZE, tableNameKeywords: undefined };
  const queryForm = reactive({ ...queryFormState });
  const tableLoading = ref(false);
  const tableData = ref<GeneratorTable[]>([]);
  const total = ref(0);
  function resetQuery() {
    Object.assign(queryForm, queryFormState, { pageSize: queryForm.pageSize, headerFilters: [], headerSort: undefined });
    ajaxQuery();
  }
  function onSearch() {
    queryForm.pageNum = 1;
    ajaxQuery();
  }
  let requestSeq = 0;
  const canManage = useGeneratorAccess(useUserStore(), () => {
    requestSeq++;
    tableLoading.value = false;
    tableData.value = [];
    total.value = 0;
    Object.assign(queryForm, queryFormState, { headerFilters: [], headerSort: undefined });
  });
  function ajaxQuery() {
    return loadPage(false);
  }
  let savedRefresh = 0;
  async function loadPage(afterSave: boolean) {
    if (!canManage()) return;
    const seq = ++requestSeq;
    try {
      tableLoading.value = true;
      const responseModel = await codeGeneratorApi.queryPage({ ...queryForm });
      if (seq !== requestSeq || !canManage()) return;
      const list = responseModel.data.list;
      total.value = responseModel.data.total;
      if (afterSave) savedRefresh = seq;
      tableData.value = afterSave ? refreshGeneratorRows(tableData.value, list, 'tableName') : list;
    } catch (e) {
      if (seq !== requestSeq || !canManage()) return;
      if (afterSave) savedRefresh = seq;
      total.value = 0;
      tableData.value = [];
      errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
      if (savedRefresh === seq) {
        await nextTick();
        if (savedRefresh === seq) savedRefresh = 0;
      }
    }
  } // ------------------------- 表单操作 弹窗 ------------------------------
  const codeGeneratorTableConfigFormRef = ref();
  function showConfig(rowData: GeneratorTable) {
    if (canManage()) return codeGeneratorTableConfigFormRef.value?.showModal(rowData);
  } // ------------------------- 预览 弹窗 ------------------------------
  const codeGeneratorPreviewModalRef = ref();
  function showPreview(rowData: GeneratorTable) {
    if (canManage()) return codeGeneratorPreviewModalRef.value?.showModal(rowData);
  } // ------------------------- 下载 ------------------------------
  const downloading = ref(false);
  async function download(rowData: GeneratorTable) {
    if (downloading.value || tableLoading.value || !canManage()) return;
    downloading.value = true;
    const seq = requestSeq;
    try {
      const config = await codeGeneratorApi.queryConfig(rowData.tableName);
      if (seq !== requestSeq || list.single?.tableName !== rowData.tableName || !canManage()) return;
      if (!hasGeneratorConfig(config.data)) {
        message.info('请先在「详情」中保存代码配置，再下载代码');
        return;
      }
      await codeGeneratorApi.download(rowData.tableName);
    } catch (e) {
      if (seq === requestSeq && canManage()) errorReporter.captureError(e);
    } finally {
      downloading.value = false;
    }
  }
  onMounted(ajaxQuery);
  watch(canManage, (allowed) => {
    if (allowed) void ajaxQuery();
  });
  const list = useRecordList(() => tableData.value, {
    key: (row) => row.tableName,
    disabled: () => tableLoading.value || !canManage(),
    isOpen: () => !!codeGeneratorTableConfigFormRef.value?.visible,
    beforeLeave: () => codeGeneratorTableConfigFormRef.value?.requestClose() ?? true,
    open: showConfig,
  });
  watch(
    () => list.current,
    (row, previous) => {
      if (!row && previous && savedRefresh !== requestSeq && codeGeneratorTableConfigFormRef.value?.editing) void (codeGeneratorTableConfigFormRef.value?.requestClose() ?? true);
    }
  );
</script>
