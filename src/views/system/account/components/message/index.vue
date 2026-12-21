<template>
  <a-form v-privilege="'support:message:query'" class="query-form">
    <a-row class="query-form-row">
      <a-form-item label="关键字" class="query-form-item">
        <a-input style="width: 300px" v-model:value.trim="queryForm.searchWord" placeholder="标题/内容" />
      </a-form-item>

      <a-form-item label="消息渠道" class="query-form-item">
        <EnumSelect
          style="width: 150px"
          v-model:value="queryForm.messageChannel"
          placeholder="消息渠道"
          enum-name="BUSINESS_MESSAGE_CHANNEL_ENUM"
        />
      </a-form-item>

      <a-form-item label="消息时间" class="query-form-item">
        <a-space direction="vertical" :size="12">
          <a-range-picker v-model:value="searchDate" @change="dateChange" style="width: 220px" />
        </a-space>
      </a-form-item>

      <a-form-item label="已读" class="query-form-item">
        <a-radio-group v-model:value="queryForm.readFlag" @change="quickQuery">
          <a-radio-button :value="null">全部</a-radio-button>
          <a-radio-button :value="false">未读</a-radio-button>
          <a-radio-button :value="true">已读</a-radio-button>
        </a-radio-group>
      </a-form-item>

      <a-form-item class="query-form-item margin-left10">
        <a-button-group>
          <a-button type="primary" @click="quickQuery">
            <template #icon>
              <SearchOutlined />
            </template>
            查询
          </a-button>
          <a-button @click="resetQuery">
            <template #icon>
              <ReloadOutlined />
            </template>
            重置
          </a-button>
        </a-button-group>
      </a-form-item>
    </a-row>
  </a-form>

  <a-table size="small" :dataSource="tableData" :columns="columns" :rowKey="$idRowKey" :pagination="false" bordered>
    <template #bodyCell="{ text, record, column }">
      <template v-if="column.dataIndex === 'messageChannel'">
        <span>{{ $enumPlugin.getDescByValue('BUSINESS_MESSAGE_CHANNEL_ENUM', text) }}</span>
      </template>
      <template v-if="column.dataIndex === 'businessType'">{{ $enumPlugin.getDescByValue('BUSINESS_MESSAGE_BUSINESS_TYPE_ENUM', text) }}</template>
      <template v-if="column.dataIndex === 'readFlag'">
        <span v-show="record.readFlag">已读</span>
        <span v-show="!record.readFlag" style="color: red">未读</span>
      </template>
      <template v-if="column.dataIndex === 'title'">
        <span v-show="record.readFlag">
          <a @click="toDetail(record)" style="color: #8c8c8c"
            >【{{ $enumPlugin.getDescByValue('BUSINESS_MESSAGE_CHANNEL_ENUM', record.messageChannel) }}】{{ text }}</a
          >
        </span>
        <span v-show="!record.readFlag">
          <a @click="toDetail(record)">【{{ $enumPlugin.getDescByValue('BUSINESS_MESSAGE_CHANNEL_ENUM', record.messageChannel) }}】{{ text }} </a>
        </span>
      </template>
    </template>
  </a-table>

  <div class="query-table-page">
    <a-pagination v-if="$privilege('support:message:query')"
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

  <MessageDetail ref="messageDetailRef" @refresh="ajaxQuery" />
</template>
<script setup lang="ts">
  import { useUserStore } from '/@/store/modules/system/user';
  import { reactive, ref, onMounted } from 'vue';
  import { messageApi } from '/@/api/support/message-api';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';

  import { errorReporter } from '/@/lib/error-reporter';
  import MessageDetail from './components/message-detail.vue';

  const columns = reactive([
    { title: '消息渠道', dataIndex: 'messageChannel', width: 130 },
    { title: '业务类型', dataIndex: 'businessType', width: 170 },
    {
      title: '消息',
      dataIndex: 'title',
    },
    {
      title: '已读',
      width: 80,
      dataIndex: 'readFlag',
    },
    {
      title: '时间',
      dataIndex: 'createTime',
      width: 180,
    },
  ]);
  const queryFormState = {
    searchWord: '',
    messageChannel: undefined as number | undefined,
    dataId: null,
    readFlag: null,
    endDate: undefined as string | undefined,
    startDate: undefined as string | undefined,
    pageNum: 1,
    pageSize: PAGE_SIZE,
    searchCount: true,
    receiverType: null,
    receiverId: null,
  };
  const queryForm = reactive({ ...queryFormState });
  const tableLoading = ref(false);
  const tableData = ref([]);
  const total = ref(0);

  // 日期选择

  let searchDate = ref();
  function dateChange(_dates: unknown, dateStrings: string[]) {
    queryForm.startDate = dateStrings?.[0] || undefined;
    queryForm.endDate = dateStrings?.[1] || undefined;
  }
  function resetQuery() {
    searchDate.value = [];
    Object.assign(queryForm, queryFormState);
    ajaxQuery();
  }
  function quickQuery() {
    queryForm.pageNum = 1;
    ajaxQuery();
  }

  // 查询

  async function ajaxQuery() {
    if (!useUserStore().hasPermission('support:message:query')) return;
    try {
      tableLoading.value = true;
      let responseModel = await messageApi.queryPage(queryForm);
      const list = responseModel.data.list;
      total.value = responseModel.data.total;
      tableData.value = list;
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      tableLoading.value = false;
    }
  }

  // -------------------- 详情 -----------------------------------
  const messageDetailRef = ref();
  function toDetail(message: any) {
    messageDetailRef.value.show(message);
  }
  onMounted(ajaxQuery);
</script>
