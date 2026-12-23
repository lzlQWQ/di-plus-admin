<template>
  <div class="function-search" :class="{ dark: config.sideMenuTheme === 'dark' }">
    <a-popover v-if="collapsed" placement="rightBottom" trigger="click" v-model:open="expanded" @open-change="focusIfOpen">
      <template #content
        ><div style="width: 240px"><SearchBox /></div
      ></template>
      <a-button aria-label="搜索功能" title="搜索功能" type="text"><SearchOutlined /></a-button>
    </a-popover>
    <SearchBox v-else />
  </div>
</template>
<script setup lang="ts">
  import { computed, ref, nextTick, h, watch } from 'vue';
  import { AutoComplete, Input } from 'ant-design-vue';
  import { SearchOutlined } from '@ant-design/icons-vue';
  import { useRouter } from 'vue-router';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useAppConfigStore } from '/@/store/modules/system/app-config';
  import type { MenuVo } from '/@/types/user';
  const props = defineProps<{ collapsed?: boolean }>();
  const router = useRouter(),
    user = useUserStore(),
    config = useAppConfigStore();
  const expanded = ref(false),
    keyword = ref('');
  const control = ref<{ focus: () => void }>();
  watch(
    () => props.collapsed,
    () => {
      expanded.value = false;
      keyword.value = '';
    }
  );
  function focusIfOpen(show: boolean) {
    if (show) void nextTick(() => control.value?.focus());
    else keyword.value = '';
  }
  const entries = computed(() => {
    const result: { value: string; label: string; title: string; path: string }[] = [];
    const routes = new Set(user.getMenuRouterList.map((item) => item.id));
    function walk(nodes: MenuVo[], parents: string[]) {
      for (const item of nodes) {
        if (!item.visibleFlag || item.disabledFlag || item.deletedFlag) continue;
        const label = item.menuName || '';
        const chain = [...parents, label];
        if (item.path && routes.has(item.id)) result.push({ value: item.id, label, title: chain.join(' / '), path: item.path });
        if (item.children?.length) walk(item.children, chain);
      }
    }
    if (user.permissionsReady) walk(user.getMenuTree, []);
    return result;
  });
  const hits = computed(() => {
    const words = keyword.value.trim().toLowerCase().split(/\s+/);
    return entries.value
      .filter((item) => words.every((word) => item.title.toLowerCase().includes(word)))
      .sort((a, b) => Number(b.label.includes(words[0])) - Number(a.label.includes(words[0])));
  });
  function select(id: string) {
    const item = entries.value.find((m) => m.value === id);
    if (!item) return;
    user.deleteKeepAliveIncludes(item.value);
    expanded.value = false;
    void nextTick(() => {
      keyword.value = '';
    });
    void router.push({ path: item.path });
  }
  const SearchBox = () =>
    h(
      AutoComplete,
      {
        ref: control,
        value: keyword.value,
        style: { width: '100%' },
        placement: 'topLeft',
        dropdownMatchSelectWidth: 300,
        options: hits.value,
        allowClear: true,
        defaultActiveFirstOption: true,
        notFoundContent: '没有匹配的功能',
        onChange: (value: unknown) => {
          keyword.value = typeof value === 'string' ? value : '';
        },
        onSelect: (value: unknown) => {
          if (typeof value === 'string') select(value);
        },
      },
      {
        default: () => h(Input, { placeholder: '搜索功能', 'aria-label': '搜索功能' }, { prefix: () => h(SearchOutlined) }),
        option: (item: { label: string; title: string }) =>
          h('div', { style: 'line-height:20px' }, [h('div', item.label), h('small', { style: 'opacity:.65' }, item.title)]),
      }
    );
</script>
<style scoped>
  .function-search {
    height: 54px;
    box-sizing: border-box;
    border-top: 1px solid rgba(128, 128, 128, 0.2);
    padding: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .dark :deep(.ant-select-selector) {
    background-color: var(--di-menu-muted);
    border-color: var(--di-menu-border);
    color: var(--di-menu-text);
  }
  .dark :deep(.ant-select-selection-placeholder),
  .dark :deep(.ant-input-prefix) {
    color: var(--di-menu-secondary);
  }
  .dark :deep(.ant-btn) {
    color: var(--di-menu-text);
  }
</style>
