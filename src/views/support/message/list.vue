<template>
  <!---------- 查询表单form begin ----------->
  <a-form class="query-form" v-privilege="'system:message:query'">
    <a-row class="query-form-row">
      <a-form-item label="关键词" class="query-form-item">
        <a-input style="width: 150px" v-model:value="queryForm.searchWord" placeholder="关键词" />
      </a-form-item>
      <a-form-item label="消息渠道" class="query-form-item">
        <EnumSelect style="width: 150px" v-model:value="queryForm.messageChannel" placeholder="消息渠道" enum-name="BUSINESS_MESSAGE_CHANNEL_ENUM" />
      </a-form-item>
      <a-form-item label="是否已读" class="query-form-item">
        <EnumSelect width="120px" enum-name="FLAG_NUMBER_ENUM" v-model:value="queryForm.readFlag" />
      </a-form-item>
      <a-form-item label="创建时间" class="query-form-item">
        <a-range-picker v-model:value="queryForm.createTime" :presets="defaultTimeRanges" style="width: 200px" @change="onChangeCreateTime" />
      </a-form-item>
      <a-form-item class="query-form-item">
        <a-button type="primary" @click="searchQuery">
          <template #icon>
            <SearchOutlined />
          </template>
          查询
        </a-button>
        <a-button @click="resetQuery" class="margin-left10">
          <template #icon>
            <ReloadOutlined />
          </template>
          重置
        </a-button>
      </a-form-item>
    </a-row>
  </a-form>
  <!---------- 查询表单form end ----------->

  <a-card size="small" :bordered="false" :hoverable="true">
    <!---------- 表格操作行 begin ----------->
    <a-row class="table-btn-block">
      <div class="table-operate-block">
        <a-button v-privilege="'system:message:query'" :disabled="!list.current || tableLoading" @click="list.open()">详情</a-button>
        <a-button v-privilege="'system:message:delete'" @click="list.single && onDelete(list.single)" danger :disabled="!list.single || tableLoading"
          >删除</a-button
        >
        <a-button v-privilege="'system:message:send'" @click="showForm" type="primary">
          <template #icon>
            <PlusOutlined />
          </template>
          发送消息
        </a-button>
      </div>
      <div class="table-setting-block">
        <TableOperator v-if="store.hasPermission('system:message:query')" v-model="columns" :tableId="TABLE_ID_CONST.SUPPORT.MAIL" :refresh="queryData" />
      </div>
    </a-row>
    <!---------- 表格操作行 end ----------->

    <!---------- 表格 begin ----------->
    <RecordTable
      v-bind="list.table"
      :query="queryForm"
      @query-change="searchQuery"
      size="small"
      :data-source="tableData"
      :columns="columns"
      :row-key="$idRowKey"
      bordered
      :loading="tableLoading"
      :pagination="false"
    >
      <template #bodyCell="{ column, text }">
        <template v-if="column.dataIndex === 'businessType'">{{ $enumPlugin.getDescByValue('BUSINESS_MESSAGE_BUSINESS_TYPE_ENUM', text) }}</template>
        <template v-if="column.dataIndex === 'readFlag'">
          {{ text ? '已读' : '未读' }}
        </template>
        <template v-if="column.dataIndex === 'messageChannel'">
          {{ $enumPlugin.getDescByValue('BUSINESS_MESSAGE_CHANNEL_ENUM', text) }}
        </template>
      </template>
    </RecordTable>
    <RecordPreview :list="list" :columns="columns" title="消息详情">
      <template #value="{ column, value }"
        ><template v-if="column.dataIndex === 'readFlag'">{{ value ? '已读' : '未读' }}</template
        ><template v-else-if="column.dataIndex === 'businessType'">{{
          $enumPlugin.getDescByValue(
            'BUSINESS_MESSAGE_BUSINESS_TYPE_ENUM',
            typeof value === 'number' || typeof value === 'string' ? value : undefined
          )
        }}</template
        ><template v-else-if="column.dataIndex === 'messageChannel'">{{
          $enumPlugin.getDescByValue('BUSINESS_MESSAGE_CHANNEL_ENUM', typeof value === 'number' || typeof value === 'string' ? value : undefined)
        }}</template>
        <span v-else style="white-space: pre-wrap; overflow-wrap: anywhere">{{ value ?? '—' }}</span>
      </template>
    </RecordPreview>
    <!---------- 表格 end ----------->

    <div class="query-table-page">
      <span class="record-count">已选 {{ list.selected.length }} 条</span>
      <a-pagination
        v-if="store.hasPermission('system:message:query')"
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

    <MessageSendForm ref="formRef" @reloadList="queryData" />
  </a-card>
</template>
<script setup lang="ts">
  import { useRecordList } from '/@/components/framework/record-list';
  import RecordPreview from '/@/components/framework/record-list/record-preview.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { computed, onMounted, reactive, ref } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { Loading } from '/@/components/framework/loading';
  import { messageApi } from '/@/api/support/message-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import MessageSendForm from './components/message-send-form.vue';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { defaultTimeRanges } from '/@/lib/default-time-ranges';
  // ---------------------------- 表格列 ----------------------------
  const savedColumns = ref([
    { title: '业务类型', dataIndex: 'businessType', width: 170 },
    {
      title: '消息渠道',
      dataIndex: 'messageChannel',
      ellipsis: true,
      width: 100,
    },
    {
      title: '消息标题',
      dataIndex: 'title',
      ellipsis: true,
    },
    {
      title: '消息内容',
      dataIndex: 'content',
      ellipsis: true,
    },
    {
      title: '接收人',
      dataIndex: 'receiverUserName',
      ellipsis: true,
      width: 100,
    },
    {
      title: '已读',
      dataIndex: 'readFlag',
      width: 50,
    },
    {
      title: '已读时间',
      dataIndex: 'readTime',
      width: 150,
    },
    {
      title: '创建时间',
      dataIndex: 'createTime',
      width: 150,
    },
  ]);

  const store = useUserStore();
  const columns = computed({
    get: () => savedColumns.value.filter((col) => col.dataIndex !== 'receiverUserId' &&
      (col.dataIndex !== 'receiverUserName' || store.canViewField('systemUser', 'realName'))),
    set: (value) => { savedColumns.value = value; },
  });

  // ---------------------------- 查询数据表单和方法 ----------------------------
  const queryFormState = {
    searchWord: undefined, //关键词

    pageNum: 1,
    pageSize: PAGE_SIZE,
    createTime: undefined as [import('dayjs').Dayjs, import('dayjs').Dayjs] | undefined | null,
    readFlag: undefined as number | undefined,
    startDate: undefined as string | undefined,
    endDate: undefined as string | undefined,
    messageChannel: undefined as number | undefined,
  };
  function onChangeCreateTime(_dates: unknown, dateStrings: string[]) {
    queryForm.startDate = dateStrings?.[0] || undefined;
    queryForm.endDate = dateStrings?.[1] || undefined;
  }
  // 查询表单form

  const queryForm = reactive({ ...queryFormState });
  // 表格加载loading

  const tableLoading = ref(false);
  // 表格数据

  const tableData = ref<{ id: string }[]>([]);
  // 总数

  const total = ref(0);

  // 重置查询条件

  function resetQuery() {
    let pageSize = queryForm.pageSize;
    Object.assign(queryForm, queryFormState, { pageSize: queryForm.pageSize, headerFilters: [], headerSort: undefined });
    queryForm.pageSize = pageSize;
    queryData();
  }
  function searchQuery() {
    queryForm.pageNum = 1;
    queryData();
  }

  // 查询数据

  let requestSeq = 0;
  async function queryData() {
    if (!useUserStore().hasPermission('system:message:query')) return;
    const seq = ++requestSeq;
    tableLoading.value = true;
    try {
      let queryResult = await messageApi.queryAdminPage(queryForm);
      if (seq !== requestSeq) return;
      if (!useUserStore().hasPermission('system:message:query')) return;
      tableData.value = queryResult.data.list;
      total.value = queryResult.data.total;
    } catch (e) {
      if (seq === requestSeq) errorReporter.captureError(e);
    } finally {
      if (seq === requestSeq) tableLoading.value = false;
    }
  }
  onMounted(queryData);

  // ---------------------------- 添加/修改 ----------------------------
  const formRef = ref();
  function showForm() {
    formRef.value.show();
  }

  //确认删除

  function onDelete(data: { id: string }) {
    Modal.confirm({
      title: '提示',
      content: '确定要删除选吗?',
      okText: '删除',
      okType: 'danger',
      onOk() {
        return requestDelete(data);
      },
      cancelText: '取消',
      onCancel() {},
    });
  }
  async function requestDelete(data: { id: string }) {
    if (!useUserStore().hasPermission('system:message:delete')) return;

    try {
      Loading.show();
      await messageApi.delete(data.id);
      message.success('删除成功');
      queryData();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  }
  const list = useRecordList(() => tableData.value, { disabled: () => tableLoading.value });
</script>
