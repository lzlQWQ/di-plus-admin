<template>
  <div class="home-page">
    <HomeHeader />
    <nav v-if="groups.length" class="home-directory" aria-label="功能入口">
      <section v-for="group in groups" :key="group.id">
        <h2>{{ group.title }}</h2>
        <div class="shortcuts">
          <RouterLink v-for="item in group.links" :key="item.value" :to="item.path" :title="item.title">
            {{ item.label }}
          </RouterLink>
        </div>
      </section>
    </nav>
    <a-empty v-else description="当前账号暂无可用入口，请联系管理员分配权限" />
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useMenuEntries } from '/@/layout/components/side-menu/use-menu-entries';
  import HomeHeader from './home-header.vue';
  const entries = useMenuEntries();
  const groups = computed(() => {
    const sections = new Map<string, { id: string; title: string; links: typeof entries.value }>();
    for (const item of entries.value) {
      if (!sections.has(item.groupId)) sections.set(item.groupId, { id: item.groupId, title: item.group, links: [] });
      sections.get(item.groupId)!.links.push(item);
    }
    return Array.from(sections.values());
  });
</script>

<style scoped lang="less">
  .home-page {
    container: home / inline-size;
  }
  .home-directory {
    margin-top: 14px;
    padding: 0 20px;
    background: var(--di-surface);
    border: 1px solid var(--di-line);
    border-radius: 8px;
    section {
      display: grid;
      grid-template-columns: 100px minmax(0, 1fr);
      align-items: baseline;
      gap: 8px;
      padding-block: 14px;
      + section {
        border-top: 1px solid var(--di-line);
      }
    }
    h2 {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
    }
    .shortcuts {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(122px, 100%), 1fr));
      gap: 6px 12px;
    }
    a {
      padding: 7px 10px;
      border-radius: 5px;
      color: inherit;
      overflow-wrap: anywhere;
      &:hover,
      &:focus-visible {
        color: var(--di-link);
        background: var(--di-muted);
      }
    }
    @container home (max-width: 620px) {
      padding-inline: 12px;
      section {
        grid-template-columns: minmax(0, 1fr);
      }
      .shortcuts {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 4px;
      }
      a {
        padding-inline: 0;
      }
    }
  }
</style>
