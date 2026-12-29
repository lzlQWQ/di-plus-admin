<template>
  <div class="function-search" :class="{ dark: config.sideMenuTheme === 'dark' }">
    <a-popover v-if="collapsed" placement="rightBottom" trigger="click" v-model:open="expanded" @open-change="focusIfOpen">
      <template #content>
        <div style="width: min(240px, 100vw - 125px)"><SearchBox /></div>
      </template>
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
  import { searchMenuEntries, useMenuEntries } from './use-menu-entries';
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
  const entries = useMenuEntries();
  const hits = computed(() => searchMenuEntries(entries.value, keyword.value));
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
        dropdownMatchSelectWidth: 316,
        dropdownStyle: { maxWidth: 'calc(100vw - 24px)' },
        // 搜索项含可换行的完整路径，按真实高度计算键盘导航及滚动。
        virtual: false,
        options: hits.value,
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
        default: () => h(Input, { allowClear: true, placeholder: '搜索功能', 'aria-label': '搜索功能' }, { prefix: () => h(SearchOutlined) }),
        option: (item: { label: string; title: string }) =>
          h('div', { style: 'line-height:20px;white-space:normal;overflow-wrap:anywhere' }, [
            h('div', item.label),
            item.title !== item.label && h('small', { style: 'color:var(--di-secondary)' }, item.title.slice(0, item.title.lastIndexOf(' / '))),
          ]),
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
