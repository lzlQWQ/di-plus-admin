<template>
  <div v-if="tabs.length > 1" class="archive-nav" ref="frame">
    <nav ref="bar" class="archive-tabs" role="tablist" :aria-label="label ?? '档案分区'">
      <div ref="track" class="archive-track">
        <button
          v-for="(label, index) in tabs"
          :key="label"
          type="button"
          role="tab"
          :aria-selected="label === active"
          :tabindex="label === active ? 0 : -1"
          @click="active = label"
          @keydown="navigate($event, index)"
        >
          {{ label }}<span v-if="counts?.[label]">{{ counts[label] }}</span>
        </button>
      </div>
    </nav>
    <a-dropdown v-if="overflow" :trigger="['click']" placement="bottomRight">
      <a-button type="text" class="all-tabs" aria-label="全部页签" title="全部页签"><UnorderedListOutlined /></a-button>
      <template #overlay>
        <a-menu :selected-keys="[active]" :style="{ maxHeight: '60vh', overflowY: 'auto' }">
          <a-menu-item v-for="label in tabs" :key="label" @click="active = label">{{ label }}</a-menu-item>
        </a-menu>
      </template>
    </a-dropdown>
  </div>
</template>
<script setup lang="ts">
  import { ref, watch } from 'vue';
  import { UnorderedListOutlined } from '@ant-design/icons-vue';
  import { leadingTabOffset } from '/@/components/framework/record-panel/tab-viewport';
  const props = defineProps<{ tabs: string[]; counts?: Record<string, number | undefined>; label?: string }>();
  const active = defineModel<string>({ required: true });
  const bar = ref<HTMLElement>();
  const frame = ref<HTMLElement>();
  const track = ref<HTMLElement>();
  const overflow = ref(false);
  // 独立测量内容与完整容器，避免菜单自身的宽度使溢出状态反复切换。
  watch(
    [frame, track],
    ([wrap, content], _, cleanup) => {
      if (!wrap || !content) return;
      const observer = new ResizeObserver(() => {
        overflow.value = content.offsetWidth > wrap.clientWidth;
        revealActive();
      });
      observer.observe(wrap);
      observer.observe(content);
      cleanup(() => observer.disconnect());
    },
    { flush: 'post' }
  );
  function navigate(event: KeyboardEvent, index: number) {
    const n = props.tabs.length;
    const next = { ArrowLeft: (index + n - 1) % n, ArrowRight: (index + 1) % n, Home: 0, End: n - 1 }[event.key];
    if (next == null) return;
    event.preventDefault();
    active.value = props.tabs[next];
    bar.value?.querySelectorAll('button')[next]?.focus({ preventScroll: true });
  }
  watch(
    [active, bar],
    () => {
      const body = bar.value?.closest('.record-panel')?.querySelector('.record-panel-body');
      if (body) body.scrollTop = 0;
      revealActive();
    },
    { flush: 'post' }
  );
  watch(overflow, revealActive, { flush: 'post' });
  function revealActive() {
    const nav = bar.value;
    if (!nav) return;
    const button = nav.querySelector<HTMLElement>('[aria-selected="true"]');
    if (button) {
      const first = nav.querySelector<HTMLElement>('[role="tab"]');
      const offset = first && leadingTabOffset(nav, first, button);
      if (offset != null) {
        nav.scrollLeft = offset;
        return;
      }
      const bounds = button.getBoundingClientRect(),
        frame = nav.getBoundingClientRect();
      if (bounds.left < frame.left) nav.scrollLeft += bounds.left - frame.left - 16;
      if (bounds.right > frame.right) nav.scrollLeft += bounds.right - frame.right + 16;
    }
  }
</script>
<style scoped lang="less">
  .archive-nav {
    display: flex;
    align-items: center;
    flex: none;
    min-width: 0;
    border-bottom: 1px solid var(--record-border);
  }
  .all-tabs {
    flex: none;
    margin-inline: 4px;
    color: var(--record-primary);
  }
  .archive-tabs {
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: thin;
  }
  .archive-track {
    display: flex;
    width: max-content;
    gap: 22px;
    padding-inline: 16px;
    button {
      color: inherit;
      font: inherit;
      background: transparent;
      white-space: nowrap;
      cursor: pointer;
      padding: 10px 0;
      border: none;
      border-bottom: 2px solid transparent;
      &:focus-visible {
        outline-offset: -2px;
      }
      &:hover,
      &[aria-selected='true'] {
        color: var(--record-primary);
      }
      &[aria-selected='true'] {
        border-color: currentColor;
        font-weight: 600;
      }
    }
    span {
      margin-inline-start: 6px;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
    }
  }
</style>
