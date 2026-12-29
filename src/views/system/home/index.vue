<template>
  <div class="home-page">
    <HomeHeader />
    <nav v-if="groups.length" class="home-directory" aria-label="功能入口">
      <section v-for="group in groups" :key="group.id">
        <h2>{{ group.title }}</h2>
        <div class="sections">
          <div v-for="section in group.sections" :key="section.id" class="directory-section">
            <h3 v-if="section.title">{{ section.title }}</h3>
            <div class="shortcuts">
              <RouterLink v-for="item in section.links" :key="item.value" :to="item.path" :title="item.title">
                {{ item.label }}
              </RouterLink>
            </div>
          </div>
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
    type Section = { id: string; title: string; links: typeof entries.value };
    const roots = new Map<string, { id: string; title: string; sections: Section[] }>();
    for (const item of entries.value) {
      let root = roots.get(item.groupId);
      if (!root) {
        root = { id: item.groupId, title: item.group, sections: [] };
        roots.set(item.groupId, root);
      }
      // 按侧栏原顺序分段，保留目录前后直接挂载在一级菜单的页面。
      let section = root.sections.at(-1);
      if (!section || section.title !== item.section) {
        section = { id: item.value, title: item.section, links: [] };
        root.sections.push(section);
      }
      section.links.push(item);
    }
    return Array.from(roots.values());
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
    .directory-section {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-items: baseline;
      &:has(h3) {
        grid-template-columns: 116px minmax(0, 1fr);
        column-gap: 10px;
      }
      + .directory-section {
        margin-top: 6px;
        padding-top: 6px;
        border-top: 1px dashed var(--di-line);
      }
    }
    h3 {
      margin: 0;
      font-size: 13px;
      font-weight: 500;
      color: var(--di-secondary);
      overflow-wrap: anywhere;
    }
    .shortcuts {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(150px, 100%), 1fr));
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
      section,
      .directory-section:has(h3) {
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
