<template>
  <div class="home-page">
    <HomeHeader />
    <a-row :gutter="[16, 16]">
      <a-col v-for="entry in entries" :key="entry.title" :xs="24" :md="8">
        <a-card hoverable :title="entry.title" @click="router.push(entry.path)">
          <p>{{ entry.description }}</p>
          <a-button type="primary" @click.stop="router.push(entry.path)">进入{{ entry.title }}</a-button>
        </a-card>
      </a-col>
    </a-row>
    <a-empty v-if="!entries.length" description="当前账号暂无可用入口，请联系管理员分配权限" />
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useRouter } from 'vue-router';
  import { useUserStore } from '/@/store/modules/system/user';
  import HomeHeader from './home-header.vue';
  const router = useRouter();
  const userStore = useUserStore();
  const entries = computed(() => [
    { title: '用户管理', description: '管理管理员与用户端账号', prefix: '/system/user' },
    { title: '系统管理', description: '配置组织、角色、菜单和岗位', prefix: '/system/', exclude: '/system/user' },
  ].flatMap(entry => {
    const menu = userStore.getMenuRouterList.find(item => item.visibleFlag && !item.disabledFlag && item.path?.startsWith(entry.prefix) && (!entry.exclude || !item.path.startsWith(entry.exclude)));
    return menu?.path ? [{ ...entry, path: menu.path }] : [];
  }));
</script>
<style scoped lang="less">
  .home-page :deep(.ant-card) { margin-bottom: 16px; }
</style>
