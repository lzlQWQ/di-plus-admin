<template>
  <button
    type="button"
    class="copy-control"
    :class="{ compact: !label }"
    :style="{ color }"
    :title="label || '复制'"
    :aria-label="label || '复制'"
    @click.stop="copy"
  >
    <CopyOutlined /><span v-if="label">{{ label }}</span>
  </button>
</template>
<script setup lang="ts">
  import { message } from 'ant-design-vue';
  const props = defineProps({
    value: { type: [String, Number], default: '' },
    color: { type: String, default: 'var(--di-link)' },
    label: { type: String, default: '' },
  });

  // 非 HTTPS 内网和限制剪贴板权限的浏览器仍可尝试原生复制。
  function legacyCopy(text: string) {
    const previous = document.activeElement;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.readOnly = true;
    textarea.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
    document.body.appendChild(textarea);
    try {
      textarea.select();
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      textarea.remove();
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    }
  }

  async function copy() {
    const text = String(props.value);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      if (!legacyCopy(text)) {
        message.warning('浏览器未允许复制，请选中文字手动复制');
        return;
      }
    }
    message.success({ key: 'clipboard-result', content: '复制成功', duration: 1.2 });
  }
</script>
<style scoped>
  .copy-control {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 6px;
    background: transparent;
    border: 0;
    border-radius: 4px;
    cursor: pointer;
    white-space: nowrap;
    font-size: 13px;
  }
  .copy-control:hover {
    background: var(--di-selected);
  }
  .compact {
    margin: 0 10px;
    padding: 0;
    font-size: inherit;
  }
</style>
