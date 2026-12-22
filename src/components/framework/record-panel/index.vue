<template>
  <Teleport to="body">
    <section
      v-if="visible"
      ref="root"
      :class="{ docked: !mobile }"
      v-bind="$attrs"
      class="record-panel"
      role="dialog"
      :aria-modal="full"
      :aria-label="title || '记录窗口'"
      tabindex="-1"
      :style="panelStyle"
    >
      <div
        v-if="!mobile"
        ref="splitter"
        class="record-splitter"
        :class="{ dragging, closing: intent === 'close' }"
        title="单击选择宽度，左右拖动调节，拖窄后松开关闭"
        :aria-valuetext="intent === 'close' ? '松开关闭' : intent === 'full' ? '放手全屏' : width + ' 像素'"
        aria-description="单击或按空格选择宽度，方向键微调，拖动中按 Esc 取消"
        @click="showPresets"
        role="separator"
        tabindex="0"
        aria-label="调整窗口宽度"
        aria-orientation="vertical"
        :aria-valuemin="MIN_WIDTH"
        :aria-valuemax="viewport"
        :aria-valuenow="width"
        @keydown="resizeKey"
        @pointerdown="start"
        @pointermove="move"
        @pointerup="finish"
        @pointercancel="cancelDrag"
        @lostpointercapture="cancelDrag"
      ></div>
      <div
        v-if="intent !== 'resize'"
        role="status"
        aria-live="polite"
        class="record-resize-preview"
        :class="intent"
        :style="intent === 'full' ? { left: '0', right: width + 'px' } : { left: 'auto', right: '0', width: width + 'px' }"
      >
        <FullscreenOutlined v-if="intent === 'full'" /><CloseOutlined v-else />
        <strong>{{ intent === 'full' ? '放手全屏' : '松开关闭' }}</strong>
        <span>拉回分隔线或按 Esc 取消</span>
      </div>
      <div
        v-if="presetsOpen && !mobile"
        class="record-presets"
        role="group"
        aria-label="窗口宽度预设"
        @keydown.esc.stop.prevent="hidePresets"
        @focusout="blurPresets"
      >
        <a-button v-for="preset in presets" :key="preset" :type="width === preset ? 'primary' : 'text'" @click="chooseWidth(preset)"
          >{{ preset }} 像素</a-button
        >
      </div>
      <header class="record-panel-header">
        <strong
          ><slot name="title">{{ title }}</slot></strong
        >
        <slot name="extra" />
        <a-space v-if="navigation" :size="2">
          <a-button type="text" aria-label="上一条" title="上一条" :disabled="locked || !navigation.previous" @click="navigation.previous?.()"
            ><UpOutlined
          /></a-button>
          <a-button type="text" aria-label="下一条" title="下一条" :disabled="locked || !navigation.next" @click="navigation.next?.()"
            ><DownOutlined
          /></a-button>
        </a-space>
        <a-button v-if="!mobile" type="text" :title="full ? '还原' : '全屏'" :aria-label="full ? '还原' : '全屏'" @click="maximized = !maximized">
          <FullscreenExitOutlined v-if="full" /><FullscreenOutlined v-else />
        </a-button>
        <a-button type="text" aria-label="关闭窗口" title="关闭" :disabled="locked" @click="requestClose"><CloseOutlined /></a-button>
      </header>
      <div v-if="hasChanges && draft" class="record-dirty" role="status">
        <strong>未保存</strong>
        <button v-for="field in changedFields" :key="field.key" type="button" @click="locate(field.key)">{{ field.name }}</button>
      </div>
      <div class="record-panel-body" @input="changed = true" @change="changed = true"><slot /></div>
      <footer v-if="$slots.footer || showOk" class="record-panel-footer">
        <slot name="footer" :close="requestClose">
          <a-button :disabled="locked" @click="requestClose">{{ cancelText || '取消' }}</a-button>
          <a-button type="primary" :loading="confirmLoading" :disabled="locked" @click="emit('ok')">{{ okText || '确定' }}</a-button>
        </slot>
      </footer>
    </section>
  </Teleport>
</template>

<script lang="ts">
  const stack: HTMLElement[] = [];
  const guards = new WeakMap<HTMLElement, () => Promise<boolean>>();
  // 同一路由存在多层编辑窗口时由内至外确认，避免先卸载父组件。
  async function closeStack() {
    for (const node of [...stack].reverse()) {
      const close = guards.get(node);
      if (close && !(await close())) return false;
    }
    return true;
  }
  function updateBackground() {
    const app = document.getElementById('app');
    if (app) {
      app.inert = stack.some((el) => el.getAttribute('aria-modal') === 'true');
      const top = stack[stack.length - 1];
      if (top && !app.inert) app.style.setProperty('--record-dock', top.style.width);
      else app.style.removeProperty('--record-dock');
    }
    for (const [index, panel] of stack.entries()) panel.inert = index !== stack.length - 1;
  }
</script>
<script setup lang="ts">
  import { computed, inject, nextTick, onActivated, onDeactivated, onBeforeUnmount, ref, watch } from 'vue';
  import { matchedRouteKey, onBeforeRouteLeave } from 'vue-router';
  import { theme } from 'ant-design-vue';
  import { CloseOutlined, DownOutlined, UpOutlined, FullscreenExitOutlined, FullscreenOutlined } from '@ant-design/icons-vue';
  import { snapshot, changedKeys, confirmChanges, markChanges } from './changes';
  import { type RecordNavigation } from '../record-list';
  import { MIN_WIDTH, MOBILE, panelWidth, resizeIntent } from './width';

  defineOptions({ inheritAttrs: false });
  const props = withDefaults(
    defineProps<{
      open: boolean;
      title?: string;
      navigation?: RecordNavigation;
      busy?: boolean;
      dirty?: boolean;
      draft?: object;
      changeLabels?: Record<string, string>;
      saveChanges?: () => unknown;
      saveLabel?: string;
      trackingReady?: boolean;
      showOk?: boolean;
      confirmLoading?: boolean;
      okText?: string;
      cancelText?: string;
    }>(),
    { dirty: undefined, trackingReady: true }
  );
  const emit = defineEmits(['update:open', 'cancel', 'close', 'ok', 'locateChange']);
  const { token } = theme.useToken();
  const root = ref<HTMLElement>();
  const active = ref(true);
  const visible = computed(() => props.open && active.value);
  const viewport = ref(typeof window === 'undefined' ? 1200 : window.innerWidth);
  const maximized = ref(false);
  const mobile = computed(() => viewport.value <= MOBILE);
  const full = computed(() => mobile.value || maximized.value);
  const preferred = ref<number>();
  const width = computed(() => (full.value ? viewport.value : panelWidth(viewport.value, preferred.value)));
  const panelStyle = computed(() => ({
    width: width.value + 'px',
    background: token.value.colorBgContainer,
    color: token.value.colorText,
    '--record-border': token.value.colorBorderSecondary,
    '--record-panel-bg': token.value.colorBgContainer,
    '--record-outline': token.value.colorTextQuaternary,
    '--record-danger': token.value.colorError,
    '--record-primary': token.value.colorPrimary,
  }));
  const changed = ref(false);
  const asking = ref(false);
  const locked = computed(() => asking.value || props.busy || props.confirmLoading);
  const baseline = ref<ReturnType<typeof snapshot>>();
  const changedFields = ref<{ key: string; name: string }[]>([]);
  function resetChanges() {
    baseline.value = visible.value && props.trackingReady && props.draft ? snapshot(props.draft) : undefined;
    changed.value = false;
  }
  watch([visible, () => props.trackingReady, () => !!props.draft], resetChanges, { immediate: true });
  const keys = computed(() => (baseline.value && props.draft ? changedKeys(baseline.value, props.draft) : []));
  const hasChanges = computed(() => visible.value && props.trackingReady && (props.dirty ?? (props.draft ? keys.value.length > 0 : changed.value)));
  function mark() {
    const el = root.value;
    if (!el || !props.draft) return;
    const fields = markChanges(el, hasChanges.value ? keys.value : [], props.changeLabels || {});
    if (JSON.stringify(fields) !== JSON.stringify(changedFields.value)) changedFields.value = fields;
  }
  watch([root, keys, hasChanges], mark, { flush: 'post' });
  async function locate(key: string) {
    emit('locateChange', key);
    await nextTick();
    mark();
    const targets = Array.from(root.value?.querySelectorAll<HTMLElement>('[data-record-modified]') || []).reverse();
    const target = targets.find(
      (el) => el.offsetWidth && (el.dataset.changeField === key || el.querySelector('label')?.htmlFor?.endsWith('_' + key))
    );
    (target?.querySelector<HTMLElement>('[data-record-cell]') || target)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  function beforeUnload(event: BeforeUnloadEvent) {
    if (!hasChanges.value) return;
    event.preventDefault();
    event.returnValue = true;
  }
  async function requestClose() {
    if (!visible.value) return true;
    if (root.value && stack[stack.length - 1] !== root.value) return false;
    if (locked.value) return false;
    if (hasChanges.value) {
      asking.value = true;
      const node = root.value;
      try {
        mark();
        const labels = [...new Set(changedFields.value.map((field) => field.name))];
        const decision = await confirmChanges(labels, !!props.saveChanges, props.saveLabel);
        if (decision === 'stay' || node !== root.value || props.busy || props.confirmLoading) return false;
        if (decision === 'save') {
          if (!props.saveChanges) return false;
          await props.saveChanges();
          await nextTick();
          // 业务表单只有确认成功才会自行关闭。校验不通过或保存失败时保留原窗口。
          return !visible.value;
        }
      } finally {
        asking.value = false;
      }
    }
    if (locked.value) return false;
    emit('update:open', false);
    emit('cancel');
    emit('close');
    await nextTick();
    return !visible.value;
  }
  defineExpose({ requestClose, resetChanges, dirty: hasChanges });
  const intent = ref<ReturnType<typeof resizeIntent>>('resize');
  const splitter = ref<HTMLElement>();
  const dragging = ref(false);
  const presetsOpen = ref(false);
  const presets = computed(() => [...new Set([0.5, 0.6, 0.75].map((ratio) => panelWidth(viewport.value, viewport.value * ratio)))]);
  let tapped = false;
  function showPresets(event?: MouseEvent) {
    if (event?.detail && !tapped) return;
    presetsOpen.value = true;
    void nextTick(() => root.value?.querySelector<HTMLElement>('.record-presets button')?.focus());
  }
  function hidePresets() {
    presetsOpen.value = false;
    splitter.value?.focus({ preventScroll: true });
  }
  function blurPresets(event: FocusEvent) {
    if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node)) presetsOpen.value = false;
  }
  function chooseWidth(size: number) {
    maximized.value = false;
    preferred.value = size;
    hidePresets();
  }
  let drag: { id: number; x: number; width: number; preferred?: number; full: boolean; moved: boolean } | undefined;
  function start(e: PointerEvent) {
    if (drag || e.button !== 0 || !e.isPrimary) return;
    tapped = false;
    splitter.value?.focus({ preventScroll: true });
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, width: width.value, preferred: preferred.value, full: maximized.value, moved: false };
  }
  function move(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return;
    const delta = drag.x - e.clientX;
    if (!drag.moved && Math.abs(delta) < 4) return;
    drag.moved = true;
    dragging.value = true;
    const raw = Math.round(drag.width + delta);
    intent.value = resizeIntent(viewport.value, raw);
    maximized.value = false;
    preferred.value = panelWidth(viewport.value, raw);
  }
  function cancelDrag() {
    if (!drag) return;
    dragging.value = false;
    if (splitter.value?.hasPointerCapture(drag.id)) splitter.value.releasePointerCapture(drag.id);
    preferred.value = drag.preferred;
    maximized.value = drag.full;
    drag = undefined;
    intent.value = 'resize';
  }
  function finish(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return;
    move(e);
    tapped = !drag.moved;
    dragging.value = false;
    const action = intent.value;
    if (action === 'resize') drag = undefined;
    else cancelDrag();
    if (action === 'close') void requestClose();
    if (action === 'full') maximized.value = true;
  }
  function resizeKey(e: KeyboardEvent) {
    if (drag || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) showPresets();
      return;
    }
    const step = e.shiftKey ? 8 : 32;
    const values: Record<string, number> = {
      ArrowLeft: width.value + step,
      ArrowRight: width.value - step,
      Home: MIN_WIDTH,
      End: viewport.value,
    };
    if (e.key === 'Enter' && !e.repeat) maximized.value = !maximized.value;
    else if (e.key === 'End') maximized.value = true;
    else if (Object.prototype.hasOwnProperty.call(values, e.key)) {
      maximized.value = false;
      preferred.value = panelWidth(viewport.value, values[e.key]);
    } else return;
    e.preventDefault();
  }
  function keydown(e: KeyboardEvent) {
    if (e.key !== 'Escape' || e.defaultPrevented || stack[stack.length - 1] !== root.value) return;
    if (drag) cancelDrag();
    else if (presetsOpen.value) hidePresets();
    else if (
      !document.querySelector(
        '.ant-image-preview-wrap:not([style*="display: none"]), .ant-modal-wrap:not([style*="display: none"]), .ant-select-open, .ant-picker-focused, .ant-dropdown:not(.ant-dropdown-hidden), .ant-popover:not(.ant-popover-hidden)'
      )
    )
      void requestClose();
  }
  function resize() {
    presetsOpen.value = false;
    cancelDrag();
    viewport.value = window.innerWidth;
  }
  let previous: HTMLElement | null;
  let element: HTMLElement | undefined;
  function detach() {
    if (!element) return;
    cancelDrag();
    const index = stack.indexOf(element);
    if (index >= 0) stack.splice(index, 1);
    window.removeEventListener('resize', resize);
    window.removeEventListener('beforeunload', beforeUnload);
    window.removeEventListener('keydown', keydown);
    updateBackground();
    if (element.contains(document.activeElement) || document.activeElement === document.body) previous?.focus({ preventScroll: true });
    guards.delete(element);
    element = undefined;
  }
  watch(
    root,
    (el) => {
      detach();
      if (!el) return;
      resize();
      previous = document.activeElement as HTMLElement;
      element = el;
      stack.push(el);
      guards.set(el, requestClose);
      updateBackground();
      window.addEventListener('resize', resize);
      window.addEventListener('beforeunload', beforeUnload);
      window.addEventListener('keydown', keydown);
      el.focus({ preventScroll: true });
    },
    { flush: 'post' }
  );
  watch([width, full], () => {
    if (element) void nextTick(updateBackground);
  });
  watch(
    () => props.open,
    () => {
      changed.value = false;
      maximized.value = false;
    }
  );
  if (inject(matchedRouteKey, null)) onBeforeRouteLeave(() => !visible.value || closeStack());
  onActivated(() => {
    active.value = true;
  });
  onDeactivated(() => {
    active.value = false;
  });
  onBeforeUnmount(detach);
</script>
<style scoped lang="less">
  .record-dirty {
    display: flex;
    align-items: center;
    overflow-x: auto;
    flex: none;
    gap: 8px;
    padding: 7px 16px;
    white-space: nowrap;
    background: color-mix(in srgb, #faad14 15%, var(--record-panel-bg));
    border-bottom: 1px solid #e3a427;
    button {
      color: inherit;
      background: var(--record-panel-bg);
      border: 1px solid #db9319;
      padding: 1px 8px;
      border-radius: 4px;
      cursor: pointer;
    }
  }
  .record-panel-body :deep([data-record-modified]) {
    box-shadow: inset 0 0 0 2px #ed9e13;
    border-radius: 4px;
    background-color: color-mix(in srgb, #faad14 13%, var(--record-panel-bg));
  }
  .record-panel-body :deep([data-record-modified] .ant-form-item-label > label) {
    color: #b46000;
    font-weight: 600;
  }
  .record-panel-body :deep(td[data-record-cell]) {
    box-shadow: inset 0 0 0 2px #ed9e13 !important;
    background: color-mix(in srgb, #faad14 24%, var(--record-panel-bg)) !important;
  }
  .record-panel-body :deep([data-record-modified]:not(.ant-card) input:enabled) {
    background-color: color-mix(in srgb, #faad14 10%, var(--record-panel-bg));
  }
  .record-panel {
    position: fixed;
    z-index: 999;
    inset: 0 0 0 auto;
    display: flex;
    flex-direction: column;
    box-shadow: -6px 0 24px rgb(0 0 0 / 14%);
    outline: none;
    border-left: 1px solid var(--record-border);
  }
  .record-panel-header,
  .record-panel-footer {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    padding: 10px 16px;
    gap: 6px;
    flex-shrink: 0;
  }
  .record-panel-header {
    border-bottom: 1px solid var(--record-border);
    strong {
      flex: 1;
      font-size: 16px;
      overflow-wrap: anywhere;
    }
  }
  .record-panel-footer {
    justify-content: flex-start;
    border-top: 1px solid var(--record-border);
  }
  .record-panel-body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 16px;
    overscroll-behavior: contain;
  }
  .record-panel.docked {
    padding-left: 18px;
  }
  .record-splitter {
    position: absolute;
    inset: 0 auto 0 0;
    width: 18px;
    display: grid;
    place-items: center;
    z-index: 2;
    cursor: ew-resize;
    user-select: none;
    touch-action: none;
    color: var(--record-outline);
    &::before {
      content: '';
      width: 4px;
      height: 60px;
      background: currentColor;
      border-radius: 3px;
    }
    &:hover,
    &:focus-visible,
    &.dragging {
      color: var(--record-primary);
      background: color-mix(in srgb, currentColor 7%, transparent);
    }
    &.closing {
      color: var(--record-danger);
    }
  }
  .record-presets {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    white-space: nowrap;
    background: var(--record-panel-bg);
    border-radius: 5px;
  }
  .record-resize-preview {
    position: fixed;
    inset-block: 0;
    z-index: 6;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    gap: 10px;
    text-align: center;
    color: #fff;
    pointer-events: none;
    user-select: none;
    backdrop-filter: blur(3px);
    background: rgb(12 57 114 / 76%);
    border-right: 3px solid var(--record-primary);
    &.close {
      background: rgb(93 30 36 / 74%);
      border-left: 3px solid var(--record-danger);
      border-right: 0;
    }
    strong {
      font-size: 23px;
    }
    .anticon {
      font-size: 32px;
    }
    span:last-child {
      font-size: 14px;
    }
  }
  .record-presets {
    left: 23px;
    padding: 4px;
    border: 1px solid var(--record-border);
    box-shadow: 0 4px 12px rgb(0 0 0 / 14%);
    z-index: 3;
  }
  @media (max-width: 540px) {
    .record-panel-header,
    .record-panel-body {
      padding: 8px;
    }
    .record-panel-header {
      gap: 0;
    }
  }
</style>

<style>
  .record-change-list,
  .record-change-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 14px;
  }
  .record-change-list {
    max-height: 32vh;
    overflow: auto;
  }
  .record-change-list strong {
    border-radius: 4px;
    background: #fff1cc;
    color: #8b4105;
    padding: 3px 10px;
    border: 1px solid #ec9a15;
  }
  .record-change-actions {
    justify-content: flex-end;
    margin-top: 24px;
  }
  .record-change-actions > :first-child {
    margin-right: auto;
  }
</style>
