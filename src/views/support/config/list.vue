<!--  * 系统设置 列表  *  * @author lzl  * @date 2026-08-19-->
<template>
  <div>
    <a-form v-privilege="'support:config:query'" :model="queryForm" class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="参数Key" class="query-form-item">
          <a-input style="width: 300px" v-model:value="queryForm.configKey" placeholder="请输入key" />
        </a-form-item>
        <a-form-item class="query-form-item margin-left10">
          <a-button-group>
            <a-button type="primary" @click="onSearch" v-privilege="'support:config:query'">
              <template #icon> <SearchOutlined /> </template> 查询
            </a-button>
            <a-button @click="resetQuery" v-privilege="'support:config:query'">
              <template #icon> <ReloadOutlined /> </template> 重置
            </a-button>
          </a-button-group>
        </a-form-item>
      </a-row>
    </a-form>
    <a-card size="small" :bordered="false" :hoverable="true">
      <a-row class="table-btn-block">
        <div class="table-operate-block">
          <a-button @click="toEditOrAdd()" v-privilege="'support:config:add'" type="primary">
            <template #icon> <PlusOutlined /> </template> 新建
          </a-button>
        </div>
        <div class="table-setting-block">
          <TableOperator v-if="store.hasPermission('support:config:query')" v-model="columns" :table-id="TABLE_ID_CONST.SUPPORT.CONFIG" :refresh="ajaxQuery" />
        </div>
      </a-row>
      <a-table size="small" :loading="tableLoading" bordered :dataSource="tableData" :columns="columns" :rowKey="$idRowKey" :pagination="false">
        <template #bodyCell="{ record, column }">
          <template v-if="column.dataIndex === 'action'">
            <div class="table-operate">
              <a-button @click="toEditOrAdd(record)" v-privilege="'support:config:update'" type="link">编辑</a-button>
            </div>
          </template>
        </template>
      </a-table>
      <div class="query-table-page">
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
    <ConfigFormModal ref="configFormModal" @reloadList="resetQuery" />
  </div>
</template>
<script setup lang="ts">
  import { useUserStore } from '/@/store/modules/system/user';
  import { onMounted, reactive, ref } from 'vue';
  import { configApi, type ConfigVO } from '/@/api/support/config-api';
  import ConfigFormModal from './form.vue';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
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
    { title: '操作', dataIndex: 'action', fixed: 'right', width: 60 },
  ]); // ---------------- 查询数据 -----------------------
  const queryFormState = { configKey: '', pageNum: 1, pageSize: 10 };
  const queryForm = reactive({ ...queryFormState });
  const tableLoading = ref(false);
  const tableData = ref<ConfigVO[]>([]);
  const total = ref(0);
  function resetQuery() {
    Object.assign(queryForm, queryFormState);
    ajaxQuery();
  }
  function onSearch() {
    queryForm.pageNum = 1;
    ajaxQuery();
  }
  async function ajaxQuery() {
    if (!useUserStore().hasPermission('support:config:query')) return;
    try {
      tableLoading.value = true;
      let responseModel = await configApi.queryList(queryForm);
      const list = responseModel.data.list;
      total.value = responseModel.data.total;
      tableData.value = list;
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      tableLoading.value = false;
    }
  } // ------------------------- 表单操作 弹窗 ------------------------------
  const configFormModal = ref();
  function toEditOrAdd(rowData?: ConfigVO) {
    configFormModal.value.showModal(rowData);
  }
  onMounted(ajaxQuery);
</script>
