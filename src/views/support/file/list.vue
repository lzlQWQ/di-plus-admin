<!--  * 文件  *  * @author lzl  * @date 2026-08-19-->
<template>
  <!---------- 查询表单form begin ----------->
  <a-form @submit="onSearch()" class="query-form" v-privilege="'support:file:query'">
    <a-row class="query-form-row">
      <a-form-item label="文件夹类型" class="query-form-item">
        <EnumSelect width="150px" v-model:value="queryForm.folderType" enumName="FILE_FOLDER_TYPE_ENUM" placeholder="文件夹类型" />
      </a-form-item>
      <a-form-item label="文件名" class="query-form-item">
        <a-input style="width: 150px" v-model:value="queryForm.fileName" placeholder="文件名" />
      </a-form-item>
      <a-form-item label="业务主键" class="query-form-item">
        <a-input v-model:value="queryForm.businessId" style="width: 200px" placeholder="所属业务记录主键" allow-clear />
      </a-form-item>
      <a-form-item label="文件Key" class="query-form-item">
        <a-input style="width: 150px" v-model:value="queryForm.fileKey" placeholder="文件Key" />
      </a-form-item>
      <a-form-item label="文件类型" class="query-form-item">
        <a-input style="width: 150px" v-model:value="queryForm.fileType" placeholder="文件类型" />
      </a-form-item>
      <a-form-item label="创建人" class="query-form-item">
        <a-input style="width: 150px" v-model:value="queryForm.creatorName" placeholder="创建人" />
      </a-form-item>
      <a-form-item label="创建时间" class="query-form-item">
        <a-range-picker v-model:value="queryForm.createTime" :presets="defaultTimeRanges" style="width: 220px" @change="onChangeCreateTime" />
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
  <!---------- 查询表单form end ----------->
  <a-card size="small" :bordered="false" :hoverable="true">
    <!---------- 表格操作行 begin ----------->
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'support:file:query'" :disabled="!list.single || tableLoading" @click="list.single && list.open(list.single)">详情</a-button>
        <a-button v-privilege="'support:file:query'" @click="list.single && view(list.single)" :disabled="!list.single || tableLoading"
          >查看</a-button
        >
        <a-button v-privilege="'support:file:query'" @click="list.single && download(list.single)" :disabled="!list.single || tableLoading"
          >下载</a-button
        >
        <a-button v-privilege="'support:file:upload'" type="primary" @click="showUploadModal">
          <template #icon> <cloud-upload-outlined /> </template> 上传文件
        </a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator v-if="$privilege('support:file:query')" v-model="columns" :table-id="TABLE_ID_CONST.SUPPORT.FILE" :refresh="queryData" />
      </div>
    </a-row>
    <!---------- 表格操作行 end ----------->
    <!---------- 表格 begin ----------->
    <RecordTable
      v-bind="list.table"
      :query="queryForm"
      @query-change="onSearch"
      size="small"
      :scroll="{ x: 1300 }"
      :data-source="tableData"
      :columns="columns"
      :row-key="$idRowKey"
      bordered
      :loading="tableLoading"
      :pagination="false"
    >
      <template #bodyCell="{ text, column }">
        <template v-if="column.dataIndex === 'folderType'">
          <span>{{ $enumPlugin.getDescByValue('FILE_FOLDER_TYPE_ENUM', text) }}</span>
        </template>
        <template v-if="column.dataIndex === 'creatorUserType'">
          <span>{{ $enumPlugin.getDescByValue('USER_TYPE_ENUM', text) }}</span>
        </template>
      </template>
    </RecordTable>
    <RecordPreview :list="list" :columns="columns" title="文件详情">
      <template #value="{ column, value }"
        ><template v-if="column.dataIndex === 'folderType'">{{
          $enumPlugin.getDescByValue('FILE_FOLDER_TYPE_ENUM', typeof value === 'number' || typeof value === 'string' ? value : undefined)
        }}</template>
        <span v-else style="white-space: pre-wrap; overflow-wrap: anywhere">{{ value ?? '—' }}</span>
      </template>
    </RecordPreview>
    <!---------- 表格 end ----------->
    <div class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        v-if="$privilege('support:file:query')"
        showSizeChanger
        showQuickJumper
        show-less-items
        :pageSizeOptions="PAGE_SIZE_OPTIONS"
        :defaultPageSize="queryForm.pageSize"
        v-model:current="queryForm.pageNum"
        v-model:pageSize="queryForm.pageSize"
        :total="total"
        @change="queryData"
        :show-total="(total: number) => `共${total}条`"
      />
    </div>
    <FilePreviewModal ref="filePreviewModalRef" />
    <RecordPanel v-model:open="uploadModalFlag" title="上传文件" @close="hideUploadModal" @ok="hideUploadModal" :show-ok="true" :dirty="false">
      <FileUpload
        v-if="$privilege('support:file:upload')"
        list-type="text"
        :maxUploadSize="5"
        buttonText="点击上传文件"
        :defaultFileList="[]"
        :multiple="true"
        :folder="FILE_FOLDER_TYPE_ENUM.COMMON.value"
      />
    </RecordPanel>
  </a-card>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { onMounted, reactive, ref } from 'vue';
  import { fileApi } from '/@/api/support/file-api';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { defaultTimeRanges } from '/@/lib/default-time-ranges';
  import { errorReporter } from '/@/lib/error-reporter';
  import FilePreviewModal from '/@/components/support/file-preview-modal/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const'; // ---------------------------- 表格列 ----------------------------
  const columns = ref([
    { title: '主键ID', dataIndex: 'id', ellipsis: true, width: 70 },
    { title: '文件夹', dataIndex: 'folderType', ellipsis: true, width: 70 },
    { title: '业务主键', dataIndex: 'businessId', ellipsis: true, width: 180 },
    { title: '文件名称', dataIndex: 'fileName', ellipsis: true, width: 200 },
    { title: '文件大小', dataIndex: 'fileSize', ellipsis: true, width: 100 },
    { title: '文件类型', dataIndex: 'fileType', ellipsis: true, width: 80 },
    { title: '上传时间', dataIndex: 'createTime', ellipsis: true, width: 150 },
    { title: '文件Key', dataIndex: 'fileKey', ellipsis: true, width: 100 },
  ]); // ---------------------------- 查询数据表单和方法 ----------------------------
  const queryFormState = {
    folderType: undefined, //文件夹类型
    businessId: '', // 所属业务记录主键，保持字符串避免精度丢失
    fileName: undefined, //文件名词
    fileKey: undefined, //文件Key
    fileType: undefined, //文件类型
    creatorName: undefined, //创建人
    createTime: [], //创建时间
    createTimeBegin: undefined as string | undefined, //创建时间 开始
    createTimeEnd: undefined as string | undefined, //创建时间 结束
    pageNum: 1,
    pageSize: PAGE_SIZE,
  }; // 查询表单form
  const queryForm = reactive({ ...queryFormState }); // 表格加载loading
  const tableLoading = ref(false); // 表格数据
  const tableData = ref<{ fileKey: string; id: string }[]>([]); // 总数
  const total = ref(0); // 重置查询条件
  function resetQuery() {
    let pageSize = queryForm.pageSize;
    Object.assign(queryForm, queryFormState, { pageSize: queryForm.pageSize, headerFilters: [], headerSort: undefined });
    queryForm.pageSize = pageSize;
    queryData();
  } // 查询数据

  let requestSeq = 0;
  async function queryData() {
    if (!useUserStore().hasPermission('support:file:query')) return;
    const seq = ++requestSeq;
    tableLoading.value = true;
    try {
      let queryResult = await fileApi.queryPage(queryForm);
      if (seq !== requestSeq) return;
      if (!useUserStore().hasPermission('support:file:query')) return;
      for (const file of queryResult.data.list) {
        file.fileSize = getFileSize(file.fileSize);
      }
      tableData.value = queryResult.data.list;
      total.value = queryResult.data.total;
    } catch (e) {
      if (seq === requestSeq) errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  }
  function onChangeCreateTime(_dates: import("dayjs").Dayjs[] | string[] | null, dateStrings: string[]) {
    queryForm.createTimeBegin = dateStrings[0];
    queryForm.createTimeEnd = dateStrings[1];
  }
  function getFileSize(size: number) {
    //把字节转换成正常文件大小
    if (!size) return '';
    var num = 1024.0; //byte
    if (size < num) return size + 'B';
    if (size < Math.pow(num, 2)) return (size / num).toFixed(2) + 'KB'; //kb
    if (size < Math.pow(num, 3)) return (size / Math.pow(num, 2)).toFixed(2) + 'MB'; //M
    if (size < Math.pow(num, 4)) return (size / Math.pow(num, 3)).toFixed(2) + 'G'; //G
    return (size / Math.pow(num, 4)).toFixed(2) + 'T'; //T
  }
  // 查看文件
  const filePreviewModalRef = ref();
  function view(file: object) {
    if (!useUserStore().hasPermission('support:file:query')) return;
    filePreviewModalRef.value.showPreview(file);
  } // 下载文件
  async function download(file: { fileKey: string }) {
    if (!useUserStore().hasPermission('support:file:query')) return;
    try {
      await fileApi.download(file.fileKey);
    } catch (e) {
      errorReporter.captureError(e);
    }
  }
  onMounted(queryData); // ------------- 上传文件 --------------------
  const uploadModalFlag = ref(false);
  function showUploadModal() {
    if (!useUserStore().hasPermission('support:file:upload')) return;
    uploadModalFlag.value = true;
  }
  function hideUploadModal() {
    uploadModalFlag.value = false;
    queryData();
  }
  function onSearch() {
    queryForm.pageNum = 1;
    queryData();
  }
  const list = useRecordList(() => tableData.value, { disabled: () => tableLoading.value });
</script>
