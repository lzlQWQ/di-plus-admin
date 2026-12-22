<template>
  <div ref="container" :class="classKey">
    <a-popover v-if="overflow">
      <template #content>
        <span class="full-text">{{ text }}</span>
        <CopyIcon :value="text" />
      </template>
      <div ref="content" class="ellipsis-box"><slot>{{ text }}</slot></div>
    </a-popover>
    <div v-else ref="content" class="ellipsis-box"><slot>{{ text }}</slot></div>
  </div>
</template>

<script setup lang="ts">
  import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import CopyIcon from '/@/components/framework/copy-icon/index.vue';

  const props = withDefaults(defineProps<{ text?: string; classKey?: string }>(), { text: '', classKey: '' });
  const container = ref<HTMLElement>();
  const content = ref<HTMLElement>();
  const overflow = ref(false);
  let observer: ResizeObserver | undefined;

  // 直接测量当前单元格，列宽或文本变化后重新确认是否需要展开完整内容。
  function measure() {
    const el = content.value;
    overflow.value = !!el && el.scrollWidth > el.clientWidth;
  }
  onMounted(() => {
    measure();
    if (container.value && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(container.value);
    }
  });
  watch(() => props.text, measure, { flush: 'post' });
  onBeforeUnmount(() => observer?.disconnect());
</script>

<style scoped>
  .ellipsis-box {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .full-text {
    display: inline-block;
    max-width: min(32rem, 75vw);
    overflow-wrap: anywhere;
    vertical-align: middle;
  }
</style>
