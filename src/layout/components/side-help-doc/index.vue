<!--  *  帮助文档  *  * @author lzl  * @date 2026-08-19-->
<template>
  <div class="help-doc-wrapper">
    <!-----头部---->
    <div class="help-doc-header">
      <strong>帮助文档</strong> <strong class="help-doc-close" @click="hideHelpDoc"><close-outlined /></strong>
    </div>
    <!-----联系客服区域---->
    <div class="help-doc-contact" @click="contactModal.show">
      <div class="help-doc-contact-left"><phone-outlined style="font-size: 23px; line-height: 50px; margin-top: 5px" /></div>
      <div class="help-doc-contact-right">
        <a>联系客服</a>
        <div class="help-doc-contac-time">9:00-17:00 5x7小时</div>
      </div>
    </div>
    <a-divider />
    <!-----意见反馈---->
    <div class="feedback">
      <div>反馈让您不满意的点，我们争取做到更好<smile-outlined style="margin-left: 5px" /></div>
      <div class="feedback-message-list">
        <div v-for="item in feedbackMessageList" :key="item.id" class="feedback-message">{{ item.feedbackContent }}</div>
      </div>
      <a v-if="useUserStore().hasPermission('support:feedback:add')" @click="feedbackModal.show">我也要反馈</a>
    </div>
    <a-divider />
    <!-----文档列表---->
    <div v-if="$privilege('support:helpDoc:query')" class="help-doc-list">
      <div class="help-doc-item-all"><router-link target="_blank" :to="{ path: '/help-doc/detail' }">系统帮助文档 >></router-link></div>
      <div class="help-doc-item" v-for="item in helpDocList" :key="item.id">
        <router-link target="_blank" :to="{ path: '/help-doc/detail', query: { id: item.id } }">{{ item.title }}</router-link>
      </div>
    </div>
    <!-----联系客服---->
    <ContactModal ref="contactModal" />
    <!----- 提交意见反馈 ---->
    <FeedbackModal ref="feedbackModal" />
  </div>
</template>
<script setup lang="ts">
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { onMounted, ref, watch, onUnmounted } from 'vue';
  import { useRoute } from 'vue-router';
  import { useUserStore } from '/@/store/modules/system/user';
  import { helpDocApi } from '/@/api/support/help-doc-api';
  import ContactModal from './components/contact-modal.vue';
  import FeedbackModal from './components/feedback-modal.vue';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import { feedbackApi } from '/@/api/support/feedback-api';
  import { HOME_PAGE_NAME } from '/@/constants/system/home-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { ROOT_ID, type Id } from '/@/types/id';
  function hideHelpDoc() {
    useAppConfigStore().hideHelpDoc();
  } // ------------------ 联系客服 --------------------------
  const contactModal = ref(); // ------------------ 意见反馈 --------------------------
  type Feedback = { id: string; feedbackContent: string };
  const feedbackMessageList = ref<Feedback[]>([]);
  onMounted(() => {
    // 首先查询多一些意见反馈
    queryFeedbackList(); // 更换显示
    scheduleShowFeedback();
  });
  onUnmounted(() => { if (scheduleShowInterval) clearInterval(scheduleShowInterval); });
  let scheduleShowInterval: ReturnType<typeof setInterval> | null = null;
  let scheduleShowIndex = 0;
  function scheduleShowFeedback() {
    if (scheduleShowInterval != null) {
      return;
    }
    scheduleShowInterval = setInterval(() => {
      if (feedbackList.length === 0) {
        return;
      } // 显示两条意见反馈
      for (let i = 0; i < 2; i++) {
        if (scheduleShowIndex >= feedbackList.length) {
          scheduleShowIndex = 0;
        }
        feedbackMessageList.value[i] = feedbackList[scheduleShowIndex];
        scheduleShowIndex++;
      }
    }, 3000);
  }
  let feedbackList: Feedback[] = []; // 查询意见反馈列表
  async function queryFeedbackList() {
    if (!useUserStore().hasPermission('support:feedback:query')) return;
    try {
      let param = { pageNum: 1, pageSize: PAGE_SIZE };
      let result = await feedbackApi.queryPage(param);
      feedbackList = result.data.list.slice(0,20);
    } catch (e) {
      errorReporter.captureError(e);
    }
  }
  const feedbackModal = ref(); // ----------------- 帮助文档列表 -------------------
  let currentRoute = useRoute();
  let helpDocList = ref<{ id: Id; title: string }[]>([]);
  watch(
    () => [currentRoute.name, currentRoute.meta.id],
    async (_route, _previous, onCleanup) => {
      // 取消旧路由的结果回填，切换到无关联菜单页面时立即清空旧文档。
      if (!useUserStore().hasPermission('support:helpDoc:query')) { helpDocList.value = []; return; }
      let cancelled = false;
      onCleanup(() => {
        cancelled = true;
      });
      helpDocList.value = [];
      // 动态菜单路由在 meta.id 中保存数据库主键；Account 等静态路由名不能作为菜单 ID。
      const menuId = currentRoute.name === HOME_PAGE_NAME ? ROOT_ID : currentRoute.meta.id;
      if (typeof menuId !== 'string' || !/^\d+$/.test(menuId)) return;
      try {
        const res = await helpDocApi.queryListByRelation(menuId);
        if (!cancelled) helpDocList.value = res.data;
      } catch (e) {
        errorReporter.captureError(e);
      }
    },
    { immediate: true }
  );
</script>
<style scoped lang="less">
  .help-doc-wrapper {
    border-left: 1px solid var(--di-line);
    height: 100vh;
    padding: 0 10px;
    .help-doc-header {
      line-height: @header-user-height;
      display: flex;
      justify-content: space-between;
      height: @header-user-height;
      border-bottom: 1px solid var(--di-line);
      .help-doc-close {
        cursor: pointer;
      }
    }
    .help-doc-contact {
      height: 50px;
      display: flex;
      cursor: pointer;
      margin-top: 5px;
      justify-content: space-between;
      .help-doc-contact-left {
        width: 30px;
        margin-top: 10px;
      }
      .help-doc-contact-right {
        margin-top: 10px;
        width: calc(100% - 40px);
        .help-doc-contac-time {
          color: var(--di-subtle);
          font-size: 12px;
          margin-top: 10px;
        }
      }
    }
    .feedback {
      .feedback-message-list {
        margin: 12px 0px;
        height: 70px;
        position: relative;
        overflow: hidden;
        .feedback-message {
          margin: 10px 2px;
          color: var(--di-subtle);
          font-size: 12px;
        }
      }
    }
    .help-doc-list {
      .help-doc-item-all {
        margin-top: 10px;
        color: @primary-color;
      }
      .help-doc-item {
        margin-top: 20px;
        a {
          color: var(--di-text);
        }
        a:hover {
          color: @primary-color;
          text-decoration: underline;
        }
      }
    }
  }
</style>
