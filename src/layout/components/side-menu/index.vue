<!--  * 传统菜单  *  * @author lzl  * @date 2026-08-19-->
<template>
  <!--左侧菜单分为两部分：1、顶部logo区域，包含 logo和名称;2、下方菜单区域-->
  <!-- 1、顶部logo区域 -->
  <div class="logo" @click="onGoHome" v-if="!collapsed">
    <img class="logo-img" :src="config.menuLogo" alt="" />
    <div class="title">
      <span class="website-name" :title="websiteName">{{ websiteName }}</span>
      <span class="identity-name" v-if="identityLabel" :title="identityLabel">{{ identityLabel }}</span>
    </div>
  </div>
  <div class="min-logo" @click="onGoHome" v-if="collapsed"><img class="logo-img" :src="config.menuLogo" alt="" /></div>
  <!-- 2、下方菜单区域： 这里使用一个递归菜单解决 -->
  <div ref="scrollArea" class="menu-scroll" :class="{ 'compact-rail': collapsed }" @transitionend="onGroupOpened">
    <RecursionMenu :collapsed="collapsed" />
  </div>
  <MenuSearch :collapsed="collapsed" />
</template>
<script setup lang="ts">
  import MenuSearch from './menu-search.vue';
  import { computed, nextTick, ref, watch, onMounted } from 'vue';
  import { useRoute, useRouter } from 'vue-router';
  import RecursionMenu from './recursion-menu.vue';
  import { HOME_PAGE_NAME } from '/@/constants/system/home-const';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import { useUserStore } from '/@/store/modules/system/user';
  const config = useAppConfigStore();
  const userStore = useUserStore();
  const websiteName = computed(() => useAppConfigStore().websiteName);
  const identityLabel = computed(() => userStore.departmentName || '');
  const props = defineProps({ collapsed: { type: Boolean, default: false } });
  const route = useRoute();
  const router = useRouter();
  const scrollArea = ref<HTMLElement>();
  function onGroupOpened(event: TransitionEvent) {
    if (event.propertyName === 'height' && event.target instanceof HTMLElement && event.target.querySelector('.ant-menu-item-selected')) {
      revealCurrentPage();
    }
  }
  function revealCurrentPage() {
    // 搜索或切换页签后只移动侧栏，避免把主表与表单一并滚走。
    void nextTick(() => {
      const area = scrollArea.value;
      const selector = props.collapsed ? '.ant-menu-item-selected, .ant-menu-submenu-selected > .ant-menu-submenu-title' : '.ant-menu-item-selected';
      const target = area?.querySelector(selector);
      if (!area || !target) return;
      const bounds = area.getBoundingClientRect();
      const row = target.getBoundingClientRect();
      if (row.top < bounds.top) area.scrollTop += row.top - bounds.top;
      else if (row.bottom > bounds.bottom) area.scrollTop += row.bottom - bounds.bottom;
    });
  }
  onMounted(revealCurrentPage);
  watch([() => route.name, () => props.collapsed, () => userStore.getMenuTree], revealCurrentPage, { flush: 'post' });

  function onGoHome() {
    router.push({ name: HOME_PAGE_NAME });
  }
</script>
<style lang="less" scoped>
  .logo, .min-logo {
    display: flex;
    align-items: center;
    justify-content: center;
    height: @header-user-height;
    gap: 8px;
    padding-inline: 12px;
    border-bottom: 1px solid var(--di-menu-border);
    cursor: pointer;
    color: var(--di-menu-text);
  }
  .logo-img {
    flex: none;
    width: 30px;
    height: 30px;
    object-fit: contain;
  }
  .title {
    min-width: 0;
    span {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .website-name { font-size: 14px; font-weight: 600; line-height: 20px; }
    .identity-name { font-size: 12px; line-height: 16px; color: var(--di-menu-secondary); }
  }
  .menu-scroll {
    height: calc(100dvh - 54px - @header-user-height);
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: thin;
    box-sizing: border-box;
  }

  .compact-rail {
    :deep(.ant-menu-inline-collapsed) {
      width: 100%;
      > .ant-menu-submenu-selected > .ant-menu-submenu-title {
        background: var(--di-menu-muted);
        box-shadow: inset 3px 0 var(--di-purple);
        font-weight: 600;
      }
      &.ant-menu-dark > .ant-menu-submenu-selected > .ant-menu-submenu-title {
        box-shadow: inset 3px 0 var(--di-yellow);
      }
      > .ant-menu-item, > .ant-menu-submenu > .ant-menu-submenu-title {
        display: flex;
        justify-content: center;
        align-items: center;
        height: 44px;
        gap: 6px;
        padding-inline: 3px !important;
        .ant-menu-item-icon { font-size: 17px; line-height: 1; }
        .ant-menu-title-content { flex: none; display: block; font-size: 12px; opacity: 1; margin: 0; width: auto; }
        .ant-menu-submenu-arrow { display: none; }
      }
    }
  }
</style>
