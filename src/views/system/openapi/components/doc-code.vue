<template>
  <section class="sample">
    <header>
      <span>{{ language }}</span>
      <CopyIcon :value="source" label="复制代码" />
    </header>
    <pre tabindex="0"><code v-if="language==='JSON'" v-html="highlighted"></code><code v-else>{{source}}</code></pre>
  </section>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import CopyIcon from '/@/components/framework/copy-icon/index.vue';
  import { formatCode, highlightJson } from './doc-code';
  const props = defineProps<{ value: unknown }>();
  const source = computed(() => formatCode(props.value));
  const language = computed(() => (typeof props.value === 'string' ? 'TEXT' : 'JSON'));
  const highlighted = computed(() => highlightJson(source.value));
</script>
<style scoped>
  .sample {
    border: 1px solid var(--di-line);
    border-radius: 7px;
    background: var(--di-muted);
    display: flex;
    flex-direction: column;
    min-height: 115px;
    flex: 1;
    overflow: hidden;
    --json-key: #6234b8;
    --json-string: #086648;
    --json-number: #994203;
    --json-literal: #1856bd;
  }
  html[data-theme='dark'] .sample {
    --json-key: #c8adff;
    --json-string: #86e4bb;
    --json-number: #ffc37b;
    --json-literal: #90c2ff;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 5px 10px 5px 16px;
    border-bottom: 1px solid var(--di-line);
    color: var(--di-secondary);
    font-size: 12px;
    font-weight: 600;
  }
  pre {
    margin: 0;
    min-height: 0;
    overflow: auto;
    padding: 12px 16px;
    tab-size: 2;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    line-height: 1.65;
    font-size: 13px;
    color: var(--di-text);
    scrollbar-gutter: stable;
  }
  code {
    font-family: Consolas, 'SFMono-Regular', monospace;
  }
  code :deep(.hljs-attr) {
    color: var(--json-key);
    font-weight: 600;
  }
  code :deep(.hljs-string) {
    color: var(--json-string);
  }
  code :deep(.hljs-number) {
    color: var(--json-number);
  }
  code :deep(.hljs-literal) {
    color: var(--json-literal);
    font-weight: 600;
  }
</style>
