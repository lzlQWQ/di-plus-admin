<!--  * reload  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-card size="small" :bordered="false" :hoverable="true">
    <a-alert class="margin-bottom10" type="info" show-icon message="选中一项后可执行热加载，无需重启服务。执行前请核对参数，执行后可在详情中查看结果。" />
    <a-row class="table-btn-block"
      ><div class="table-operate-block">
        <a-button v-privilege="'support:reload:query'" :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)">详情</a-button>
        <a-button @click="doReload(list.single?.tag)" v-privilege="'support:reload:update'" :disabled="!list.single || tableLoading">执行</a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator
          v-if="user.hasPermission('support:reload:query')"
          v-model="columns"
          :tableId="TABLE_ID_CONST.SUPPORT.RELOAD"
          :refresh="ajaxQuery"
        /></div
    ></a-row>
    <RecordTable
      v-bind="list.table"
      @rows-change="displayedRows = $event"
      size="small"
      bordered
      :data-source="tableData"
      :loading="tableLoading"
      :columns="columns"
      row-key="tag"
      :pagination="false"
    />
    <RecordPreview :list="list" :columns="columns" title="热加载详情">
      <template v-if="user.hasPermission('support:reload:result')" #children>
        <RecordSection v-if="list.current?.tag" child title="执行结果">
          <ReloadResultList :key="list.current.tag" :tag="list.current.tag" />
        </RecordSection>
      </template>
    </RecordPreview>
    <div class="query-table-page">
      <span class="record-count">共 {{ displayedRows.length }} 条，已选 {{ list.selected.length }} 条</span>
    </div>
    <DoReloadForm @refresh="ajaxQuery" ref="doReloadForm" />
  </a-card>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { onMounted, ref } from 'vue';
  import DoReloadForm from './form.vue';
  import ReloadResultList from './result/list.vue';
  import { reloadApi } from '/@/api/support/reload-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const'; //------------------------ 表格渲染 ---------------------
  const columns = ref([
    { title: '标签', dataIndex: 'tag', width: 200 },
    { title: '运行标识', dataIndex: 'identification' },
    { title: '参数', dataIndex: 'args' },
    { title: '更新时间', dataIndex: 'updateTime', width: 150 },
    { title: '创建时间', dataIndex: 'createTime', width: 150 },
  ]);
  const tableLoading = ref(false);
  const tableData = ref<Record<string, any>[]>([]);
  async function ajaxQuery() {
    if (!useUserStore().hasPermission('support:reload:query')) return;
    try {
      tableLoading.value = true;
      let res = await reloadApi.queryList();
      tableData.value = res.data;
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      tableLoading.value = false;
    }
  }
  onMounted(ajaxQuery); // ------------------------------ 表格操作列： 执行 reload ------------------------------
  const doReloadForm = ref();
  function doReload(tag?: string) {
    if (!tag || !useUserStore().hasPermission('support:reload:update')) return;
    doReloadForm.value.showModal(tag);
  }
  const user = useUserStore();
  const displayedRows = ref<typeof tableData.value>([]);
  const list = useRecordList(() => displayedRows.value, { key: (row) => row.tag, disabled: () => tableLoading.value });
</script>
