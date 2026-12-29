<template>
  <a-result class="unavailable" status="info" :title="title" sub-title="当前版本尚未提供这个页面。可先使用其他功能，或联系管理员确认上线时间。">
    <template #extra>
      <a-button v-if="previous" type="primary" @click="selectTab(previous.menuName)">返回{{ previous.menuTitle }}</a-button>
      <a-button :type="previous ? 'default' : 'primary'" @click="selectTab(HOME_PAGE_NAME)">返回首页</a-button>
    </template>
  </a-result>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useRoute } from 'vue-router';
  import { HOME_PAGE_NAME } from '/@/constants/system/home-const';
  import { usePageTabs } from '/@/layout/components/page-tag/use-page-tabs';

  const route = useRoute();
  const { selectedKey, tagNav, selectTab } = usePageTabs();
  const title = computed(() => route.meta.title ? `“${route.meta.title}”暂不可用` : '页面暂不可用');
  const previous = computed(() => {
    const from = tagNav.value.find((tag) => tag.menuName === selectedKey.value)?.fromMenuName;
    if (!from || from === selectedKey.value || from === HOME_PAGE_NAME) return;
    return tagNav.value.find((tag) => tag.menuName === from);
  });
</script>

<style scoped>
  .unavailable {
    overflow-wrap: anywhere;
    background: var(--di-surface);
  }
  .unavailable :deep(.ant-result-extra) {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
  }
  .unavailable :deep(.ant-result-extra > button) {
    margin: 0;
    white-space: normal;
    height: auto;
    min-height: 32px;
  }
</style>
