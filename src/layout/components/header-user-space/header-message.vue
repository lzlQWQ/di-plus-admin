<!--  * 消息通知  *  * @author lzl  * @date 2026-08-19-->
<template>
  <div>
    <a-popover v-model:open="show" trigger="click" placement="bottomLeft" :getPopupContainer="getPopupContainer">
      <a-button type="text" @click="showMessage" style="padding: 4px 5px">
        <a-badge :count="unreadMessageCount">
          <div style="width: 26px; height: 26px"><BellOutlined :style="{ fontSize: '16px' }" /></div>
        </a-badge>
      </a-button>
      <template #content>
        <a-spin :spinning="loading">
          <a-tabs
            v-model:active-key="activeTab"
            class="dropdown-tabs"
            centered
            :tabBarStyle="{ textAlign: 'center' }"
            style="width: 300px; z-index: 1030"
            @change="queryMessage"
          >
            <a-tab-pane v-for="tab in messageTabs" :key="tab.key">
              <template #tab>
                {{ tab.title }} <a-badge v-if="tab.key === 'unread'" :count="unreadMessageCount" :show-zero="false" :offset="[-5, -15]" />
              </template>
              <a-list v-if="messageList.length > 0" class="tab-pane" size="small">
                <a-list-item v-for="item in messageList" :key="item.id">
                  <a-list-item-meta>
                    <template #title>
                      <div class="title">
                        <a-badge v-if="tab.key === 'unread'" status="error" /> <a @click="showMessageDetail(item)">{{ item.title }}</a>
                      </div>
                    </template>
                    <template #description>
                      <span> {{ timeago(item.createTime) }}</span>
                    </template>
                  </a-list-item-meta>
                </a-list-item>
                <a-list-item>
                  <a-button type="link" @click="gotoMessage" style="margin: 0 auto"> 查看更多</a-button>
                </a-list-item>
              </a-list>
              <a-empty v-else-if="!loading" :description="`暂无${tab.title}`" />
            </a-tab-pane>
          </a-tabs>
        </a-spin>
      </template>
    </a-popover>
    <MessageDetailModal ref="messageDetailModalRef" @refresh="queryMessage" />
  </div>
</template>
<script setup lang="ts">
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { computed, ref } from 'vue';
  import { BellOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { errorReporter } from '/@/lib/error-reporter';
  import { messageApi } from '/@/api/support/message-api';
  import dayjs from 'dayjs';
  import { theme } from 'ant-design-vue';
  import { useRouter } from 'vue-router';
  import MessageDetailModal from './header-message-detail-modal.vue';
  const { useToken } = theme;
  const { token } = useToken();
  function getPopupContainer() {
    return document.body;
  }
  const loading = ref(false);
  const activeTab = ref('unread');
  const messageTabs = [
    { key: 'unread', title: '未读消息' },
    { key: 'read', title: '已读消息' },
  ];
  // 切换标签或重复打开弹窗时，仅应用最后一次查询结果。
  let messageRequestId = 0;
  const show = ref(false); // 点击按钮打开消息气泡卡片的同时刷新消息
  function showMessage() {
    activeTab.value = 'unread';
    show.value = true;
    queryMessage();
  }
  function closeMessage() {
    show.value = false;
  } // ------------------------- 查询消息  -------------------------
  // 未读消息
  const unreadMessageCount = computed(() => {
    return useUserStore().unreadMessageCount;
  }); // 消息列表
  const messageList = ref<{ id: string; title: string; createTime: string; readFlag: boolean }[]>([]);
  async function queryMessage() {
    const requestId = ++messageRequestId;
    messageList.value = [];
    try {
      loading.value = true;
      let responseModel = await messageApi.queryPage({ pageNum: 1, pageSize: PAGE_SIZE, readFlag: activeTab.value === 'read' });
      if (requestId !== messageRequestId) return;
      messageList.value = responseModel.data.list.slice(0, 3); // 若中途有新消息了 打开列表也能及时更新未读数量
      useUserStore().queryUnreadMessageCount();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      if (requestId === messageRequestId) loading.value = false;
    }
  }
  const messageDetailModalRef = ref();
  function showMessageDetail(data: any) {
    messageDetailModalRef.value.show(data);
    closeMessage();
  }
  const router = useRouter();
  function gotoMessage() {
    show.value = false;
    router.push({ path: '/account', query: { menuId: 'message' } });
  }
  function timeago(dateStr: string) {
    let dateTimeStamp = dayjs(dateStr).toDate().getTime();
    let result = '';
    let minute = 1000 * 60; //把分，时，天，周，半个月，一个月用毫秒表示
    let hour = minute * 60;
    let day = hour * 24;
    let week = day * 7;
    let month = day * 30;
    let now = new Date().getTime(); //获取当前时间毫秒
    let diffValue = now - dateTimeStamp; //时间差
    if (diffValue < 0) {
      return '刚刚';
    }
    let minC = diffValue / minute; //计算时间差的分，时，天，周，月
    let hourC = diffValue / hour;
    let dayC = diffValue / day;
    let weekC = diffValue / week;
    let monthC = diffValue / month;
    if (monthC >= 1 && monthC <= 3) {
      result = ' ' + Math.floor(monthC) + '月前';
    } else if (weekC >= 1 && weekC <= 3) {
      result = ' ' + Math.floor(weekC) + '周前';
    } else if (dayC >= 1 && dayC <= 6) {
      result = ' ' + Math.floor(dayC) + '天前';
    } else if (hourC >= 1 && hourC <= 23) {
      result = ' ' + Math.floor(hourC) + '小时前';
    } else if (minC >= 1 && minC <= 59) {
      result = ' ' + Math.floor(minC) + '分钟前';
    } else if (diffValue >= 0 && diffValue <= minute) {
      result = '刚刚';
    } else {
      let datetime = new Date();
      datetime.setTime(dateTimeStamp);
      let year = datetime.getFullYear();
      let month = datetime.getMonth() + 1 < 10 ? '0' + (datetime.getMonth() + 1) : datetime.getMonth() + 1;
      let date = datetime.getDate() < 10 ? '0' + datetime.getDate() : datetime.getDate();
      result = year + '-' + month + '-' + date;
    }
    return result;
  }
</script>
<style lang="less" scoped>
  @page-tag-operate-width: 40px;
  @color-primary: v-bind('token.colorPrimary');
  .message-icon-div {
    cursor: pointer;
    height: 32px;
    width: 42px;
    padding-left: 10px;
  }
  .message-icon-div:hover {
    background: @hover-bg-color !important;
  }
  .header-notice {
    display: inline-block;
    transition: all 0.3s;
    span {
      vertical-align: initial;
    }
    .notice-badge {
      color: inherit;
    }
  }
  .title {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: pointer;
  }
  .dropdown-tabs {
    border-radius: 4px;
  }
  .tab-pane {
    height: auto;
  }
</style>
