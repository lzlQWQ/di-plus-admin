<template>
  <div v-if="request" class="browse-field" ref="root">
    <div class="browse-control" @dblclick.capture="doubleClick" @keydown.f4.stop.prevent="open" @keydown.alt.enter.stop.prevent="open">
      <slot :browsing="visible" />
    </div>
    <a-button class="browse-button" :disabled="disabled" :aria-label="'浏览' + label" :title="'浏览' + label + '（F4）'"
      @mousedown.prevent @click.stop="open" @dblclick.stop>浏览</a-button>
    <slot v-if="visible && request.kind === 'brands'" name="multiple" :request="request" :cancel="cancel" :choose="chooseMany" />
    <OrderArchiveBrowser v-if="visible && request.kind !== 'brands'" kind="archive" :label="label" :request="request"
      :disabled="disabled" @close="cancel" @choose="choose" />
  </div>
  <slot v-else :browsing="false" />
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';
  import type { BrandRequest } from '/@/components/business/partner-options';
  import type { Id } from '/@/types/id';
  import type { ArchiveOption, ArchiveRequest } from '/@/components/business/archive-options';
  import OrderArchiveBrowser from '/@/components/business/order/components/order-archive-browser.vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';

  const props = defineProps<{ request?: ArchiveRequest | BrandRequest; label: string; disabled: boolean; value?: string | Id[] | null; context?: object }>();
  const emit = defineEmits<{ choose: [option: ArchiveOption]; chooseMany: [ids: Id[]] }>();
  const root = ref<HTMLElement>();
  const visible = ref(false);
  const stamp = computed(() => JSON.stringify([props.request, props.value]));
  let session: ReturnType<typeof captureSession> | undefined;
  let trigger: HTMLElement | undefined;
  let opening = '';
  let owner: object | undefined;
  let sequence = 0;

  function doubleClick(event: MouseEvent) {
    if ((event.target as Element | null)?.closest?.('button, a, .ant-select-clear, [role=button], [role=option]')) return;
    event.preventDefault();
    event.stopPropagation();
    open();
  }

  function open() {
    if (!props.request || props.disabled || visible.value) return;
    const active = typeof document !== 'undefined' ? document.activeElement : undefined;
    trigger = active && root.value?.contains?.(active) ? active as HTMLElement : root.value?.querySelector?.('input') ?? undefined;
    // 下拉菜单渲染在 body。先让原控件失焦、禁用，再挂载唯一的浏览层。
    trigger?.blur?.();
    opening = stamp.value;
    owner = props.context;
    session = captureSession();
    sequence++;
    visible.value = true;
  }

  function finish(restore: boolean) {
    const ticket = ++sequence;
    const prior = trigger;
    trigger = undefined;
    session = undefined;
    owner = undefined;
    visible.value = false;
    if (restore) void nextTick(() => {
      if (ticket !== sequence || props.disabled || !prior?.isConnected || !root.value?.contains?.(prior)) return;
      if (typeof document !== 'undefined' && document.activeElement && document.activeElement !== document.body &&
          !root.value.contains(document.activeElement)) return;
      prior.focus({ preventScroll: true });
    });
  }

  function cancel() {
    finish(!!session && isCurrentSession(session));
  }

  function accepting() {
    return visible.value && session && isCurrentSession(session) && !props.disabled && stamp.value === opening && props.context === owner;
  }
  function chooseMany(ids: Id[]) {
    if (!accepting() || props.request?.kind !== 'brands') return finish(false);
    const excluded = new Set(props.request.excluded);
    if (new Set(ids).size !== ids.length || ids.some(id => !id || excluded.has(id))) return finish(false);
    finish(true);
    emit('chooseMany', ids);
  }
  function choose(option: ArchiveOption) {
    if (!accepting() || !props.request || props.request.kind === 'brands' || !option.id || !option.label) return finish(false);
    const restore = props.request.kind !== 'mps';
    finish(restore);
    emit('choose', option);
  }

  watch([stamp, () => props.disabled, () => props.context], () => { if (visible.value) finish(false); }, { flush: 'sync' });
  onBeforeUnmount(() => finish(false));
  onDeactivated(() => finish(false));
</script>

<style scoped>
  .browse-field { display: flex; align-items: center; gap: 8px; width: 100%; min-width: 0; container-type: inline-size; }
  .browse-control { flex: 1; min-width: 0; }
  .browse-control :deep(.ant-select) { width: 100%; min-width: 0; }
  .browse-button { flex: none; padding-inline: 9px; }
  @container (max-width: 190px) {
    .browse-button { padding-inline: 5px; }
  }
</style>
