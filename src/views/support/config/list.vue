<!--  * 系统设置 列表  *  * @author lzl  * @date 2026-08-19-->
<template>
  <div>
    <a-form @finish="onSearch()" v-privilege="'support:config:query'" :model="queryForm" class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="参数Key" class="query-form-item">
          <a-input style="width: 300px" v-model:value="queryForm.configKey" placeholder="请输入key" />
        </a-form-item>
        <a-form-item class="query-form-item margin-left10">
          <a-space wrap>
            <a-button type="primary" html-type="submit" v-privilege="'support:config:query'">
              <template #icon> <SearchOutlined /> </template> 查询
            </a-button>
            <a-button @click="resetQuery" v-privilege="'support:config:query'">
              <template #icon> <ReloadOutlined /> </template> 重置
            </a-button>
          </a-space>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false" :hoverable="true">
      <a-row class="table-btn-block">
        <div class="table-operate-block">
          <a-button v-privilege="'support:config:query'" :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)"
            >详情</a-button
          >

          <a-button @click="toEditOrAdd()" v-privilege="'support:config:add'" type="primary">
            <template #icon> <PlusOutlined /> </template> 新建
          </a-button>
          <a-button v-if="store.hasPermission('support:config:query')" @click="showPageSettings()">分页设置</a-button>
        </div>
        <div class="table-setting-block">
          <TableOperator
            v-if="store.hasPermission('support:config:query')"
            v-model="columns"
            :table-id="TABLE_ID_CONST.SUPPORT.CONFIG"
            :refresh="ajaxQuery"
          />
        </div>
      </a-row>
      <RecordTable
        v-bind="list.table"
        :query="queryForm"
        @query-change="onSearch"
        size="small"
        :loading="tableLoading"
        bordered
        :data-source="tableData"
        :columns="columns"
        :row-key="$idRowKey"
        :pagination="false"
      />

      <div class="query-table-page">
        <span class="record-count">已选 {{ list.selected.length }} 条</span>
        <a-pagination
          v-if="store.hasPermission('support:config:query')"
          showSizeChanger
          showQuickJumper
          show-less-items
          :pageSizeOptions="PAGE_SIZE_OPTIONS"
          :defaultPageSize="queryForm.pageSize"
          v-model:current="queryForm.pageNum"
          v-model:pageSize="queryForm.pageSize"
          :total="total"
          @change="ajaxQuery"
          :show-total="showTableTotal"
        />
      </div>
    </a-card>
    <PageSettingsPanel
      ref="pageSettings"
      :navigation="list.current?.configKey === 'page_settings' ? list.navigation : undefined"
      @saved="reloadSettings"
    />
    <ConfigFormModal ref="configFormModal" :navigation="list.navigation" @reload-list="ajaxQuery" />
  </div>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { watch, onMounted, reactive, ref } from 'vue';
  import { configApi, type ConfigVO } from '/@/api/support/config-api';
  import PageSettingsPanel from './components/page-settings.vue';
  import ConfigFormModal from './form.vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  const store = useUserStore();
  const columns = ref([
    { title: 'id', width: 50, dataIndex: 'id' },
    { title: '参数key', dataIndex: 'configKey', ellipsis: true },
    { title: '参数名称', dataIndex: 'configName', ellipsis: true },
    { title: '参数值', dataIndex: 'configValue', ellipsis: true },
    { title: '备注', dataIndex: 'remark', ellipsis: true, width: 150 },
    { title: '创建时间', dataIndex: 'createTime', width: 150 },
    { title: '修改时间', dataIndex: 'updateTime', width: 150 },
  ]); // ---------------- 查询数据 -----------------------
  const queryFormState = { configKey: '', pageNum: 1, pageSize: PAGE_SIZE };
  const queryForm = reactive({ ...queryFormState });
  const tableLoading = ref(false);
  const tableData = ref<ConfigVO[]>([]);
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
  async function ajaxQuery() {
    if (!useUserStore().hasPermission('support:config:query')) return;
    const seq = ++requestSeq;
    try {
      tableLoading.value = true;
      let responseModel = await configApi.queryList(queryForm);
      if (seq !== requestSeq) return;
      if (!useUserStore().hasPermission('support:config:query')) return;
      const list = responseModel.data.list;
      total.value = responseModel.data.total;
      tableData.value = list;
    } catch (e) {
      if (seq === requestSeq) errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  } // ------------------------- 表单操作 弹窗 ------------------------------
  const configFormModal = ref();
  const pageSettings = ref<InstanceType<typeof PageSettingsPanel>>();
  function reloadSettings() {
    queryForm.pageSize = PAGE_SIZE;
    onSearch();
  }
  function closeCurrent() {
    if (pageSettings.value?.visible || pageSettings.value?.busy) return pageSettings.value.requestClose();
    return configFormModal.value?.requestClose() ?? true;
  }
  async function showPageSettings() {
    if (!(await closeCurrent())) return;
    list.locate(tableData.value.find((row) => row.configKey === 'page_settings')?.id);
    return pageSettings.value?.show();
  }
  async function toEditOrAdd(rowData?: ConfigVO) {
    if (rowData?.configKey === 'page_settings') return pageSettings.value?.show();
    if (!rowData && !(await closeCurrent())) return;
    return configFormModal.value.showModal(rowData);
  }
  onMounted(ajaxQuery);
  const list = useRecordList(() => tableData.value, {
    disabled: () => tableLoading.value,
    isOpen: () => !!configFormModal.value?.visible || !!pageSettings.value?.visible,
    beforeLeave: () => closeCurrent(),
    open: (row) => {
      if (useUserStore().hasPermission('support:config:query')) return toEditOrAdd(row);
    },
  });
  watch(
    () => list.current,
    (row, previous) => {
      if (!row && previous && (configFormModal.value?.editing || pageSettings.value?.visible)) void closeCurrent();
    }
  );
</script>
