<!--  * 心跳记录  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-card size="small" :bordered="false" :hoverable="true">
    <a-alert>
      <template v-slot:message> <h4>心跳服务 心跳服务介绍：</h4> </template>
      <template v-slot:description>
        <pre>
简介：心跳服务 是心跳服务，用于监测Java应用的状态等其他信息。原理：Java后端会在项目启动的时候开启一个线程，每隔一段时间将该应用的IP、进程号更新到数据库heart_beat_record表中。用途：1）在各个环境（无论开发、测试、生产）能统一看到所有启动的服务列表；2）检测Java应用是否存活；3）当某些业务只允许有一个服务启动的时候，用于排查是否别人也启动的服务；4） ※强烈推荐※</pre
        >
      </template>
    </a-alert>
    <a-form @submit="onSearch()" v-privilege="'support:heartBeat:query'" class="query-form">
      <a-row class="query-form-row">
        <a-form-item label="关键字" class="query-form-item">
          <a-input style="width: 300px" v-model:value="queryForm.keywords" placeholder="关键字" />
        </a-form-item>
        <a-form-item label="心跳时间" class="query-form-item">
          <a-range-picker @change="changeCreateDate" v-model:value="createDateRange" :presets="defaultChooseTimeRange" style="width: 240px" />
        </a-form-item>
        <a-form-item class="query-form-item margin-left10">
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
    <a-row class="table-btn-block"
      ><div class="table-operate-block">
        <a-button v-privilege="'support:heartBeat:query'" :disabled="!list.current || tableLoading" @click="list.open()">详情</a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator
          v-if="$privilege('support:heartBeat:query')"
          class="margin-bottom5"
          v-model="columns"
          :tableId="TABLE_ID_CONST.SUPPORT.HEART_BEAT"
          :refresh="ajaxQuery"
        /></div
    ></a-row>
    <RecordTable
      v-bind="list.table"
      :query="queryForm"
      @query-change="onSearch"
      size="small"
      bordered
      :loading="tableLoading"
      class="margin-top10"
      :data-source="tableData"
      :columns="columns"
      :row-key="$idRowKey"
      :pagination="false"
    />
    <RecordPreview :list="list" :columns="columns" title="服务心跳详情" />
    <div class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        v-if="$privilege('support:heartBeat:query')"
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
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { onMounted, reactive, ref } from 'vue';
  import { heartBeatApi } from '/@/api/support/heart-beat-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { defaultTimeRanges } from '/@/lib/default-time-ranges';
  import { errorReporter } from '/@/lib/error-reporter';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const'; //------------------------ 时间选择 ---------------------
  const defaultChooseTimeRange = defaultTimeRanges;
  const createDateRange = ref([]); // 时间变动
  function changeCreateDate(_dates: import("dayjs").Dayjs[] | string[] | null, dateStrings: string[]) {
    queryForm.startDate = dateStrings[0];
    queryForm.endDate = dateStrings[1];
  } //------------------------ 表格渲染 ---------------------
  const columns = ref([
    { title: '项目路径', dataIndex: 'projectPath', ellipsis: true },
    { title: '服务器ip', dataIndex: 'serverIp', ellipsis: true },
    { title: '进程号', dataIndex: 'processNo', width: 100 },
    { title: '进程开启时间', dataIndex: 'processStartTime', width: 150 },
    { title: '心跳当前时间', dataIndex: 'heartBeatTime', width: 150 },
  ]);
  const queryFormState = { pageNum: 1, pageSize: PAGE_SIZE, keywords: '', startDate: undefined as string | undefined, endDate: undefined as string | undefined };
  const queryForm = reactive({ ...queryFormState });
  const tableLoading = ref(false);
  const tableData = ref<Record<string, any>[]>([]);
  const total = ref(0);
  function resetQuery() {
    Object.assign(queryForm, queryFormState, { pageSize: queryForm.pageSize, headerFilters: [], headerSort: undefined });
    createDateRange.value = [];
    ajaxQuery();
  }
  function onSearch() {
    queryForm.pageNum = 1;
    ajaxQuery();
  }
  let requestSeq = 0;
  async function ajaxQuery() {
    if (!useUserStore().hasPermission('support:heartBeat:query')) return;
    const seq = ++requestSeq;
    try {
      tableLoading.value = true;
      let responseModel = await heartBeatApi.queryList(queryForm);
      if (seq !== requestSeq) return;
      if (!useUserStore().hasPermission('support:heartBeat:query')) return;
      const list = responseModel.data.list;
      total.value = responseModel.data.total;
      tableData.value = list;
    } catch (e) {
      if (seq === requestSeq) errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  }
  onMounted(ajaxQuery);
  const list = useRecordList(() => tableData.value, { disabled: () => tableLoading.value });
</script>
