<template>
  <Teleport :to="pageHost || 'body'">
    <section
      v-if="visible"
      ref="root"
      :class="{ docked: resizable, workspace: !!pageHost, centered }"
      v-bind="$attrs"
      class="record-panel"
      @scroll.capture="rememberScroll"
      role="dialog"
      :aria-busy="busy || undefined"
      :aria-modal="full || centered"
      :aria-label="title || '记录窗口'"
      tabindex="-1"
      :style="panelStyle"
    >
      <div
        v-if="resizable"
        ref="splitter"
        class="record-splitter"
        :class="{ dragging, closing: intent === 'close' }"
        title="左右拖动调节宽度，拖窄后松开关闭"
        :aria-valuetext="intent === 'close' ? '松开关闭' : intent === 'full' ? '放手全屏' : width + ' 像素'"
        aria-description="方向键微调，回车切换全屏，拖动中按 Esc 取消"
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
      <header class="record-panel-header" :class="{ 'stack-title': page || !!$slots.extra || !!$slots.title }">
        <span v-if="busy" class="record-panel-progress" role="progressbar" aria-label="正在处理" />
        <a-button v-if="page" type="text" :disabled="locked" @click="requestClose">
          <template #icon><ArrowLeftOutlined /></template>返回列表
        </a-button>
        <strong
          ><slot name="title">{{ title }}</slot></strong
        >
        <slot name="extra" />
        <a-space v-if="navigation" :size="6">
          <span v-if="navigation.position && (page || dialogWidth || initialDockWidth)" class="record-position" title="当前页内位置">{{
            navigation.position
          }}</span>
          <a-button type="text" aria-label="上一条" title="上一条" :disabled="locked || !navigation.previous" @click="navigation.previous?.()"
            ><UpOutlined
          /></a-button>
          <a-button type="text" aria-label="下一条" title="下一条" :disabled="locked || !navigation.next" @click="navigation.next?.()"
            ><DownOutlined
          /></a-button>
        </a-space>
        <a-button v-if="!forcedFull" type="text" :title="full ? '还原' : '全屏'" :aria-label="full ? '还原' : '全屏'" @click="maximized = !maximized">
          <FullscreenExitOutlined v-if="full" /><FullscreenOutlined v-else />
        </a-button>
        <a-button type="text" aria-label="关闭窗口" title="关闭" :disabled="locked" @click="requestClose"><CloseOutlined /></a-button>
      </header>
      <slot name="sections" />
      <div ref="body" class="record-panel-body" :class="{ 'archive-body': page }" @input="changed = true" @change="changed = true"><slot /></div>
      <footer v-if="$slots.footer || showOk" class="record-panel-footer">
        <slot name="footer" :close="requestClose">
          <a-space wrap>
            <a-button :disabled="locked" @click="requestClose">{{ cancelText || '取消' }}</a-button>
            <a-button type="primary" :loading="confirmLoading" :disabled="locked" @click="emit('ok')">{{ okText || '确定' }}</a-button>
          </a-space>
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
      if (top?.classList.contains('docked') && !app.inert) app.style.setProperty('--record-dock', top.style.width);
      else app.style.removeProperty('--record-dock');
    }
    for (const [index, panel] of stack.entries()) panel.inert = index !== stack.length - 1;
  }
</script>
<script setup lang="ts">
  import { computed, inject, nextTick, onActivated, onDeactivated, onBeforeUnmount, ref, watch } from 'vue';
  import { matchedRouteKey, onBeforeRouteLeave } from 'vue-router';
  import { theme } from 'ant-design-vue';
  import { ArrowLeftOutlined, CloseOutlined, DownOutlined, UpOutlined, FullscreenExitOutlined, FullscreenOutlined } from '@ant-design/icons-vue';
  import { snapshot, changedKeys, confirmChanges, markChanges } from './changes';
  import { captureScroll as captureOffsets } from './scroll';
  import { type RecordNavigation } from '../record-list';
  import { MIN_WIDTH, MOBILE, canDock, panelWidth, resizeIntent } from './width';
  import { restoreLeadingTabs } from './tab-viewport';

  defineOptions({ inheritAttrs: false });
  const props = withDefaults(
    defineProps<{
      open: boolean;
      title?: string;
      navigation?: RecordNavigation;
      page?: boolean;
      dialogWidth?: number;
      initialDockWidth?: number;
      busy?: boolean;
      dirty?: boolean;
      draft?: object;
      changeLabels?: Record<string, string>;
      extraChangeLabels?: string[];
      saveChanges?: () => unknown;
      beforeClose?: (destination: string) => boolean | Promise<boolean>;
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
  const body = ref<HTMLElement>();
  const scrolled = new Set<HTMLElement>();
  let scrollGeneration = 0;
  function rememberScroll(event: Event) {
    const el = event.target;
    if (!(el instanceof HTMLElement)) return;
    if (el.scrollTop || el.scrollLeft) scrolled.add(el);
    else scrolled.delete(el);
  }
  function captureScroll() {
    const generation = ++scrollGeneration;
    const node = root.value;
    for (const el of scrolled) if (!node?.contains(el)) scrolled.delete(el);
    const restore = captureOffsets(node, scrolled);
    return async () => {
      await nextTick();
      if (generation === scrollGeneration && root.value === node && visible.value) await restore();
    };
  }
  watch(
    () => props.navigation?.recordKey ?? props.navigation?.position,
    (now, prior) => {
      // 保存会变更排序、页内总数或从新建进入已建记录。只有从一条切到另一条才回到正文起点。
      if (prior == null || now == null) return;
      scrollGeneration++;
      scrolled.clear();
      if (props.page || props.dialogWidth || props.initialDockWidth) body.value?.scrollTo(0, 0);
    }
  );
  const active = ref(true);
  const visible = computed(() => props.open && active.value);
  const viewport = ref(typeof window === 'undefined' ? 1200 : window.innerWidth);
  const maximized = ref(false);
  const dockable = computed(() => !props.page && !props.dialogWidth);
  const layoutWidth = ref<number>();
  const workspace = computed(() => Math.min(viewport.value, layoutWidth.value || viewport.value));
  const forcedFull = computed(() => viewport.value <= MOBILE || (dockable.value && !canDock(workspace.value)));
  const full = computed(() => forcedFull.value || maximized.value);
  // 长档案在业务区内替换列表，保留全局菜单、标签和列表实例。全屏时移动同一个面板。
  const pageHost = computed(() => (visible.value && props.page && !full.value ? document.querySelector<HTMLElement>('.admin-content') : null));
  const centered = computed(() => !!props.dialogWidth && !full.value);
  const resizable = computed(() => dockable.value && !forcedFull.value);
  const preferred = ref<number>();
  const width = computed(() =>
    full.value ? viewport.value : panelWidth(viewport.value, preferred.value ?? Math.max(props.initialDockWidth || 0, viewport.value * 0.6), workspace.value)
  );
  const panelStyle = computed(() => ({
    width: pageHost.value ? '100%' : centered.value ? 'min(' + props.dialogWidth + 'px, 96vw)' : width.value + 'px',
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
  function resetChanges() {
    baseline.value = visible.value && props.trackingReady && props.draft ? snapshot(props.draft) : undefined;
    changed.value = false;
  }
  watch([visible, () => props.trackingReady, () => !!props.draft], resetChanges, { immediate: true });
  const keys = computed(() => (baseline.value && props.draft ? changedKeys(baseline.value, props.draft) : []));
  const hasChanges = computed(() => visible.value && props.trackingReady && (props.dirty ?? (props.draft ? keys.value.length > 0 : changed.value)));
  function collectChangedLabels() {
    const el = root.value;
    if (!el || !hasChanges.value) return [];
    const fields = markChanges(el, keys.value, props.changeLabels || {});
    return [...new Set([...fields.map((field) => field.name), ...(props.extraChangeLabels ?? [])])];
  }
  function beforeUnload(event: BeforeUnloadEvent) {
    if (!hasChanges.value) return;
    event.preventDefault();
    event.returnValue = true;
  }
  async function requestClose(intent?: string | Event) {
    const destination = typeof intent === 'string' ? intent : props.navigation?.destination || (props.page ? '返回' : '关闭');
    if (!visible.value) return true;
    if (root.value && stack[stack.length - 1] !== root.value) return false;
    if (locked.value) return false;
    if (props.beforeClose) {
      asking.value = true;
      const node = root.value;
      try {
        const allow = await props.beforeClose(destination);
        if (!allow || node !== root.value || props.busy || props.confirmLoading) return false;
      } finally {
        asking.value = false;
      }
    }
    if (hasChanges.value) {
      asking.value = true;
      const node = root.value;
      try {
        const labels = collectChangedLabels();
        const decision = await confirmChanges(labels, !!props.saveChanges, props.saveLabel, destination);
        if (decision === 'stay' || node !== root.value || props.busy || props.confirmLoading) return false;
        if (decision === 'save') {
          if (!props.saveChanges) return false;
          const result = await props.saveChanges();
          await nextTick();
          if (!visible.value) return true;
          // 仅此处是用户明确选择保存后离开。普通保存留在原记录，失败或回填中绝不离开。
          if (result === false || node !== root.value || stack[stack.length - 1] !== node || !props.trackingReady
              || hasChanges.value || props.busy || props.confirmLoading) return false;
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
  defineExpose({ requestClose, resetChanges, captureScroll, dirty: hasChanges });
  const intent = ref<ReturnType<typeof resizeIntent>>('resize');
  const splitter = ref<HTMLElement>();
  const dragging = ref(false);
  let drag: { id: number; x: number; width: number; preferred?: number; full: boolean; moved: boolean } | undefined;
  function start(e: PointerEvent) {
    if (drag || e.button !== 0 || !e.isPrimary) return;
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
    intent.value = resizeIntent(workspace.value, raw);
    maximized.value = false;
    preferred.value = panelWidth(viewport.value, raw, workspace.value);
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
    dragging.value = false;
    const action = intent.value;
    if (action === 'resize') drag = undefined;
    else cancelDrag();
    if (action === 'close') void requestClose();
    if (action === 'full') maximized.value = true;
  }
  function resizeKey(e: KeyboardEvent) {
    if (drag || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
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
      preferred.value = panelWidth(viewport.value, values[e.key], workspace.value);
    } else return;
    e.preventDefault();
  }
  // 下拉框在事件冒泡到 window 前就会收起。先记录该按键是否属于浮层，避免一次 Esc 关闭两层。
  const popupEscape = new WeakSet<KeyboardEvent>();
  const completionEscape = new WeakSet<KeyboardEvent>();
  function panelEscape(e: KeyboardEvent) {
    return e.key === 'Escape' && !e.isComposing && e.keyCode !== 229 && !e.defaultPrevented && stack[stack.length - 1] === root.value;
  }
  function captureEscape(e: KeyboardEvent) {
    if (!panelEscape(e)) return;
    let fadingPopup: Element | null = null;
    const input = e.target;
    if (input instanceof HTMLInputElement && input.type === 'search' && root.value?.contains(input)) {
      const completion = input.closest('.ant-select-auto-complete');
      if (completion) {
        // Ant 使用 search 承载业务值。OptionList 收起时会阻止冒泡，须在捕获阶段禁止原生清空和随后的重新搜索。
        if (e.repeat || input.getAttribute('aria-expanded') === 'true' || completion.classList.contains('ant-select-open')) {
          popupEscape.add(e);
          e.preventDefault();
          return;
        }
        // 已收起时交给内部控件优先处理，忽略本下拉仍在播放的退场动画。
        completionEscape.add(e);
        const id = input.getAttribute('aria-controls');
        if (id) fadingPopup = document.getElementById(id)?.closest('.ant-select-dropdown') ?? null;
      } else if (input.value && !input.readOnly && !input.disabled) {
        // 独立搜索框第一次 Esc 由浏览器清空，下一次才离开面板。
        popupEscape.add(e);
        return;
      }
    }
    if (e.repeat) return;
    const overlays = document.querySelectorAll<HTMLElement>(
      '.ant-image-preview-wrap, .ant-modal-wrap, .ant-select-open, .ant-select-dropdown, .ant-picker-dropdown, .ant-dropdown, .ant-popover'
    );
    if (Array.from(overlays).some((el) => el !== fadingPopup && el.getClientRects().length && getComputedStyle(el).visibility === 'visible')) {
      popupEscape.add(e);
    }
  }
  function keydown(e: KeyboardEvent) {
    if (!panelEscape(e) || e.repeat) return;
    if (completionEscape.has(e)) e.preventDefault();
    if (drag) cancelDrag();
    else if (!popupEscape.has(e)) void requestClose();
  }
  function resize() {
    cancelDrag();
    viewport.value = window.innerWidth;
  }
  // 观察内容区的父布局。内容区本身随停靠宽度缩放，直接观察它会反复触发全屏与还原。
  watch(
    [root, dockable],
    ([el, dock], _, onCleanup) => {
      const layout = el && dock ? document.querySelector('.admin-layout-content')?.parentElement : null;
      layoutWidth.value = layout?.clientWidth;
      if (!el || typeof ResizeObserver === 'undefined') return;
      let previousWidth = el.clientWidth;
      const observer = new ResizeObserver(() => {
        if (layout && layoutWidth.value !== layout.clientWidth) {
          cancelDrag();
          layoutWidth.value = layout.clientWidth;
        }
        // 只在面板变宽时收回窄屏偏移，不干预手动横滚或拖动分隔线。
        const available = el.clientWidth;
        if (available > previousWidth) restoreLeadingTabs(el);
        previousWidth = available;
      });
      if (layout) observer.observe(layout);
      observer.observe(el);
      onCleanup(() => observer.disconnect());
    },
    { flush: 'post' }
  );
  let previous: HTMLElement | null;
  let element: HTMLElement | undefined;
  function detach() {
    if (!element) return;
    scrollGeneration++;
    scrolled.clear();
    cancelDrag();
    const index = stack.indexOf(element);
    if (index >= 0) stack.splice(index, 1);
    window.removeEventListener('resize', resize);
    window.removeEventListener('beforeunload', beforeUnload);
    window.removeEventListener('keydown', captureEscape, true);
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
      guards.set(el, () => requestClose('离开'));
      updateBackground();
      window.addEventListener('resize', resize);
      window.addEventListener('beforeunload', beforeUnload);
      window.addEventListener('keydown', captureEscape, true);
      window.addEventListener('keydown', keydown);
      el.focus({ preventScroll: true });
    },
    { flush: 'post' }
  );
  watch(
    [width, full, resizable, centered],
    () => {
      if (!element) return;
      updateBackground();
      // 停靠时焦点可能在列表或分隔线上。自动全屏后将失焦的键盘操作留在顶层窗口。
      if (forcedFull.value && !element.inert) {
        const focused = document.activeElement;
        if (focused === document.body || document.getElementById('app')?.contains(focused)) element.focus({ preventScroll: true });
      }
    },
    { flush: 'post' }
  );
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
  .record-panel {
    container: record-window / inline-size;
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
    position: relative;
    border-bottom: 1px solid var(--record-border);
    strong {
      flex: 1;
      min-width: 0;
      font-size: 16px;
      overflow-wrap: anywhere;
    }
  }
  .record-panel-progress {
    position: absolute;
    inset: auto 0 0;
    height: 2px;
    pointer-events: none;
    background: linear-gradient(90deg, transparent, var(--record-primary), transparent) no-repeat;
    background-size: 45% 100%;
    animation: panel-progress 1.2s ease-in-out -0.6s infinite;
    @media (prefers-reduced-motion: reduce) {
      animation: none;
      background-size: 100% 100%;
    }
  }
  @keyframes panel-progress {
    from { background-position-x: -85%; }
    to { background-position-x: 185%; }
  }
  .record-panel-footer {
    justify-content: flex-start;
    gap: 8px;
    max-height: max(112px, 36dvh);
    overflow: auto;
    border-top: 1px solid var(--record-border);
  }
  .archive-body {
    container-type: size;
  }
  .record-panel-body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 16px;
    overscroll-behavior: contain;
    --record-section-gap: var(--ant-margin, 16px);

    // 全局 Spin 的固定高度只适合整页列表。表单须由内容撑开，滚到底时保留正文下内边距。
    > :deep(.ant-spin-nested-loading),
    > :deep(.ant-spin-nested-loading > .ant-spin-container) {
      height: auto;
    }

    :deep(.ant-alert + .material-form),
    :deep(.ant-form + .archive-summary),
    :deep(.ant-form + .ant-descriptions-bordered) {
      margin-block-start: var(--record-section-gap);
    }
  }
  :global(.admin-content:has(> .record-panel.workspace)) {
    position: relative;
    overflow: clip;
    isolation: isolate;
  }
  :global(.admin-content:has(> .record-panel.workspace) > :not(.record-panel)) {
    visibility: hidden;
  }
  .record-panel.workspace {
    position: absolute;
    inset: 0;
    border: 0;
    box-shadow: none;
  }
  .record-panel.centered {
    inset: 0;
    margin: auto;
    height: fit-content;
    min-height: min(360px, 90dvh);
    max-height: 94dvh;
    border: 1px solid var(--record-border);
    border-radius: 8px;
    box-shadow:
      0 12px 48px rgb(0 0 0 / 18%),
      0 0 0 100vmax rgb(0 0 0 / 38%);
  }
  // 分页表按面板剩余空间计算滚动高度，面板不能再按首次空表反推自身高度。
  // 已访问的隐藏页签会保留 DOM，只有正在显示的列表才参与布局。
  // 已知勾选行数且表格按内容收缩的短表可显式保留自然高度。
  .record-panel.centered:not([data-fit-table]):has(.record-table ~ .query-table-page:not([role='tabpanel'][aria-hidden='true'] *, [hidden] *, [style*='display: none'] *)) {
    height: 86dvh;
  }
  // 供应商和加工厂档案来回切换基本信息、日志和列表时，保持页签和关闭按钮位置稳定。
  .record-panel.centered:has(.partner-archive-tabs),
  .record-panel.centered:has(.ant-tabs-tabpane-active .record-table ~ .query-table-page:not([role='tabpanel'][aria-hidden='true'] *, [hidden] *, [style*='display: none'] *)) {
    height: 94dvh;
    min-width: min(92vw, 1680px);
  }
  @media (max-height: 820px) {
    // 矮屏保留页签、按钮本身的高度，压缩相邻区块之间的留白。
    .record-panel.centered:has(.partner-archive-tabs) .record-panel-body {
      padding-block: 8px;
      :deep(.partner-archive-tabs > .ant-tabs-nav) { margin-bottom: 8px; }
      :deep(.table-btn-block) { margin-bottom: 10px; }
    }
  }
  .record-position {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    color: var(--di-secondary);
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
    background: rgb(74 47 144 / 88%);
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
  @container record-window (max-width: 540px) {
    .record-panel-header {
      padding: 8px 12px;
      strong {
        font-size: 14px;
      }
      // 普通编辑窗标题可换行，保留与导航同排的空间。返回、附加操作或自定义标题单独排布。
      &.stack-title {
        strong {
          order: 1;
          flex-basis: 100%;
        }
        > :first-child:not(strong) {
          margin-inline-end: auto;
        }
        > strong:first-child + * {
          margin-inline-start: auto;
        }
      }
    }
    .record-panel-footer {
      padding: 8px 12px;
    }
    .record-panel-body {
      // 预留栅格的半个栏距，避免 20 / 24px 的 gutter 产生水平滚动。
      padding: 8px 12px 12px;
      --record-section-gap: 12px;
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
    background: color-mix(in srgb, currentColor 5%, transparent);
    color: inherit;
    font-weight: 500;
    padding: 3px 10px;
    border: 1px solid var(--record-border);
  }
  .record-change-actions {
    justify-content: flex-end;
    gap: 12px;
    margin-top: 24px;
  }
  .record-change-list strong {
    overflow-wrap: anywhere;
  }
  .record-change-list summary {
    cursor: pointer;
    color: var(--di-link);
  }
  @media (max-width: 400px) {
    .record-change-actions > .ant-btn {
      flex: 1 1 100%;
    }
  }
</style>
