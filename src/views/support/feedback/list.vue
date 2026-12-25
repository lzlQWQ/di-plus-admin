<!--  * 意见反馈  *   * @author lzl  * @date 2026-08-19-->
<template>
  <a-form @submit="onSearch()" v-privilege="'support:feedback:query'" class="query-form">
    <a-row class="query-form-row">
      <a-form-item label="关键字" class="query-form-item" style="margin-right: 20px">
        <a-input style="width: 240px" v-model:value.trim="queryForm.searchWord" placeholder="反馈内容/创建人" />
      </a-form-item>
      <a-form-item label="创建日期" class="query-form-item" style="margin-right: 20px">
        <a-range-picker
          v-model:value="chooseTimeRange"
          @change="changeCreateDate"
          :presets="defaultTimeRanges"
          format="YYYY-MM-DD"
          style="width: 240px"
        />
      </a-form-item>
      <a-form-item class="query-form-item">
        <a-space wrap v-privilege="'support:feedback:query'">
          <a-button type="primary" html-type="submit">
            <template #icon> <SearchOutlined /> </template> 查询
          </a-button>
          <a-button @click="onReset">
            <template #icon> <ReloadOutlined /> </template> 重置
          </a-button>
        </a-space>
      </a-form-item>
    </a-row>
  </a-form>
  <a-card size="small">
    <a-row class="table-btn-block"
      ><div class="table-operate-block">
        <a-button v-privilege="'support:feedback:query'" :disabled="!list.current || tableLoading" @click="list.open()">详情</a-button>
      </div></a-row
    >
    <RecordTable
      v-bind="list.table"
      :query="queryForm"
      @query-change="onSearch"
      :row-key="$idRowKey"
      :data-source="tableData"
      :columns="tableColumns"
      :pagination="false"
      :loading="tableLoading"
      size="small"
      bordered
    >
      <template #bodyCell="{ text, column }">
        <template v-if="column.dataIndex === 'feedbackAttachment'"> <FilePreview :fileList="text" type="picture" /> </template>
        <template v-if="column.dataIndex === 'userType'">
          <span>{{ $enumPlugin.getDescByValue('USER_TYPE_ENUM', text) }}</span>
        </template>
      </template>
    </RecordTable>
    <RecordPreview :list="list" :columns="tableColumns" title="反馈详情">
      <template #value="{ column, value }"
        ><template v-if="column.dataIndex === 'userType'">{{
          $enumPlugin.getDescByValue('USER_TYPE_ENUM', typeof value === 'number' || typeof value === 'string' ? value : undefined)
        }}</template
        ><template v-else-if="column.dataIndex === 'feedbackAttachment'"
          ><FilePreview :file-list="Array.isArray(value) ? value : []" type="picture"
        /></template>
        <span v-else style="white-space: pre-wrap; overflow-wrap: anywhere">{{ value ?? '—' }}</span>
      </template>
    </RecordPreview>
    <div class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        v-if="$privilege('support:feedback:query')"
        showSizeChanger
        showQuickJumper
        show-less-items
        :pageSizeOptions="PAGE_SIZE_OPTIONS"
        :defaultPageSize="queryForm.pageSize"
        v-model:current="queryForm.pageNum"
        v-model:pageSize="queryForm.pageSize"
        :total="total"
        @change="queryList"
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
  import { computed, onMounted, reactive, ref } from 'vue';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { defaultTimeRanges } from '/@/lib/default-time-ranges';
  import { feedbackApi } from '/@/api/support/feedback-api';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import { errorReporter } from '/@/lib/error-reporter'; // ----------------------- 表格列 --------------------------------------
  const allColumns = reactive([
    { title: '编号', dataIndex: 'id', width: 80 },
    { title: '反馈内容', dataIndex: 'feedbackContent' },
    { title: '反馈图片', dataIndex: 'feedbackAttachment' },
    { title: '反馈人', dataIndex: 'userName', width: 100 },
    { title: '反馈人类型', dataIndex: 'userType', width: 100 },
    { title: '反馈时间', dataIndex: 'createTime', width: 150 },
  ]);
  const store = useUserStore();
  const tableColumns = computed(() => allColumns.filter((col) => col.dataIndex !== 'userName' || store.canViewField('systemUser', 'realName'))); // ----------------------- 查询参数 ------------------------------------
  const defaultQueryForm = { startDate: undefined as string | undefined, endDate: undefined as string | undefined, searchWord: undefined, pageNum: 1, pageSize: PAGE_SIZE };
  const queryForm = reactive({ ...defaultQueryForm });
  const tableLoading = ref(false);
  const tableData = ref<Record<string, any>[]>([]);
  const total = ref(0);
  onMounted(() => {
    queryList();
  });
  let requestSeq = 0;
  async function queryList() {
    if (!useUserStore().hasPermission('support:feedback:query')) return;
    const seq = ++requestSeq;
    try {
      tableLoading.value = true;
      const result = await feedbackApi.queryPage(queryForm);
      if (seq !== requestSeq) return;
      if (!useUserStore().hasPermission('support:feedback:query')) return;
      tableData.value = result.data.list;
      total.value = result.data.total;
    } catch (e) {
      if (seq === requestSeq) errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  } // 处理选择日期范围
  const chooseTimeRange = ref([]);
  function changeCreateDate(_dates: import("dayjs").Dayjs[] | string[] | null, dateString: string[]) {
    queryForm.startDate = dateString[0];
    queryForm.endDate = dateString[1];
  } // 点击查询
  function onSearch() {
    queryForm.pageNum = 1;
    queryList();
  } // 点击重置
  function onReset() {
    Object.assign(queryForm, defaultQueryForm, { pageSize: queryForm.pageSize, headerFilters: [], headerSort: undefined });
    chooseTimeRange.value = [];
    queryList();
  } // ----------------------- 分页方法 ------------------------------------
  const list = useRecordList(() => tableData.value, { disabled: () => tableLoading.value });
</script>
