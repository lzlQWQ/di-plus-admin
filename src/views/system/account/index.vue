<template>
  <div class="account-container">
    <!--菜单列-->
    <div class="account-menu-list">
      <a-menu :selected-keys="[selectedMenu.menuId]" mode="inline" @click="selectMenu($event.key)">
        <a-menu-item v-for="item in menuList" :key="item.menuId">
          <span v-if="item.menuId === 'message'">
            {{ item.menuName }}
            <a-badge :count="unreadMessageCount" style="margin-left: 10px" />
          </span>
          <span v-if="item.menuId !== 'message'">{{ item.menuName }} </span>
        </a-menu-item>
      </a-menu>
    </div>
    <!--内容区域-->
    <div class="account-content">
      <component ref="content" :is="selectedMenu.components" />
    </div>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref, shallowRef, watch } from 'vue';
  import { ACCOUNT_MENU } from '/@/views/system/account/account-menu';
  import { onBeforeRouteLeave, useRoute } from 'vue-router';
  import { useUserStore } from '/@/store/modules/system/user';
  import { theme as antDesignTheme } from 'ant-design-vue';

  const userStore = useUserStore();
  const route = useRoute();
  const unreadMessageCount = computed(() => userStore.unreadMessageCount);
  const menuList = computed(() => Object.values(ACCOUNT_MENU).filter((item) => !('permission' in item) || userStore.hasPermission(item.permission)));
  const selectedMenu = shallowRef<(typeof menuList.value)[number]>(ACCOUNT_MENU.CENTER);
  const content = ref<{ requestLeave?: () => Promise<boolean> }>();
  const requestLeave = () => content.value?.requestLeave?.() ?? true;
  async function selectMenu(menuId: unknown) {
    const target = menuList.value.find((item) => item.menuId === menuId) ?? ACCOUNT_MENU.CENTER;
    if (target !== selectedMenu.value && (await requestLeave())) selectedMenu.value = target;
  }
  onBeforeRouteLeave(requestLeave);
  watch(() => route.query.menuId, selectMenu, { immediate: true });
  watch(menuList, (items) => {
    if (!items.includes(selectedMenu.value)) selectedMenu.value = ACCOUNT_MENU.CENTER;
  });
  const { useToken } = antDesignTheme;
  const { token } = useToken();
</script>
<style lang="less" scoped>
  @color-bg-container: v-bind('token.colorBgContainer');

  .account-container {
    display: flex;
    height: 100%;
    min-width: 0;
    container: account / inline-size;
    gap: 12px;
    flex-wrap: wrap;
    align-content: flex-start;

    .account-menu-list {
      width: 180px;
      flex: 0 0 180px;
    }

    .account-content {
      flex: 1 1 min(100%, 560px);
      min-width: 0;
      height: 100%;
      overflow: auto;
      padding: 20px;
      border-radius: 8px;
      background-color: @color-bg-container;
    }
    @container account (max-width: 751px) {
      .account-menu-list {
        flex: 0 0 100%;
        min-width: 0;
        :deep(.ant-menu) {
          display: flex;
          overflow-x: auto;
          scrollbar-width: thin;
          border-inline-end: 0;
        }
        :deep(.ant-menu-item) {
          flex: none;
          width: auto;
          padding-inline: 12px !important;
          margin-inline: 0;
        }
      }
      .account-content {
        padding: 12px;
        height: calc(100% - 70px);
      }
    }
  }
</style>
