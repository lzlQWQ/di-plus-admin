<template>
  <div class="record-heading" @click.stop>
    <span v-if="resizeOnly || filterOnly" class="record-heading-title"><slot>{{ title }}</slot></span>
    <button
      v-else
      type="button"
      class="record-sort"
      :class="{ applied: ascending != null }"
      :title="title + ' · ' + sortHint"
      :aria-label="title + ' ' + sortHint"
      :disabled="disabled"
      @click="emit('sort')"
    >
      <span
        ><slot>{{ title }}</slot></span
      >
      <SortAscendingOutlined v-if="ascending === true" />
      <SortDescendingOutlined v-else-if="ascending === false" />
      <SwapOutlined v-else :rotate="90" />
    </button>
    <slot v-if="resizeOnly || customFilter" name="filter" />
    <a-popover v-else v-model:open="open" trigger="click" placement="bottomRight" @open-change="toggle">
      <template #content>
        <form class="record-filter-form" @submit.prevent="apply(draft)">
          <label>{{ title }}</label>
          <a-input ref="input" v-model:value="draft" allow-clear :maxlength="120" :placeholder="placeholder" :aria-label="'筛选' + title" />
          <a-space>
            <a-button size="small" :disabled="disabled" @click="apply('')">重置</a-button>
            <a-button size="small" type="primary" html-type="submit" :disabled="disabled">筛选</a-button>
          </a-space>
        </form>
      </template>
      <button
        type="button"
        class="record-filter"
        :class="{ applied: !!filter }"
        :title="filter || '筛选' + title"
        :aria-label="'筛选' + title"
        :disabled="disabled"
      >
        <FilterFilled />
      </button>
    </a-popover>
    <span
      class="record-grip"
      role="separator"
      tabindex="0"
      aria-orientation="vertical"
      :aria-label="'调整' + title + '列宽'"
      title="拖动调整列宽，双击还原"
      @pointerdown.stop.prevent="start"
      @pointermove="move"
      @pointerup="end"
      @pointercancel="cancel"
      @lostpointercapture="cancel"
      @dblclick.stop="emit('resize', undefined)"
      @keydown.left.prevent="step($event, -8)"
      @keydown.right.prevent="step($event, 8)"
    />
  </div>
</template>
<script setup lang="ts">
  import { computed, nextTick, ref } from 'vue';
  import { FilterFilled, SortAscendingOutlined, SortDescendingOutlined, SwapOutlined } from '@ant-design/icons-vue';
  import { headerLabels } from './header-query';
  const props = defineProps<{
    title: string;
    field: string;
    filter?: string;
    ascending?: boolean | null;
    disabled?: boolean;
    resizeOnly?: boolean;
    filterOnly?: boolean;
    customFilter?: boolean;
  }>();
  const emit = defineEmits(['filter', 'sort', 'resize']);
  const open = ref(false);
  const draft = ref('');
  const input = ref<{ focus: () => void }>();
  const placeholder = computed(() => headerLabels[props.field]?.join(' / ') || '输入筛选内容');
  const sortHint = computed(() => (props.ascending == null ? '升序' : props.ascending ? '降序' : '取消排序'));
  function toggle(show: boolean) {
    if (!show) return;
    draft.value = props.filter || '';
    void nextTick(() => input.value?.focus());
  }
  function apply(value: string) {
    emit('filter', value.trim());
    open.value = false;
  }
  let drag: { pointer: number; x: number; width: number } | undefined;
  const measure = (e: Event) => (e.currentTarget as HTMLElement).closest('th')!.getBoundingClientRect().width;
  function start(e: PointerEvent) {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { pointer: e.pointerId, x: e.clientX, width: measure(e) };
  }
  function move(e: PointerEvent) {
    if (drag?.pointer === e.pointerId) emit('resize', drag.width + e.clientX - drag.x);
  }
  function end(e: PointerEvent) {
    if (drag?.pointer === e.pointerId) drag = undefined;
  }
  function cancel() {
    if (drag) emit('resize', drag.width);
    drag = undefined;
  }
  function step(e: KeyboardEvent, by: number) {
    emit('resize', measure(e) + by);
  }
</script>
<style lang="less">
  .record-heading,
  .record-sort,
  .record-filter {
    display: flex;
    align-items: center;
    min-width: 0;
  }
  .record-heading {
    gap: 3px;
    .record-heading-title {
      flex: 1;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .record-sort,
    .record-filter {
      background: none;
      border: none;
      font: inherit;
      color: inherit;
      cursor: pointer;
      padding: 0;
      gap: 4px;
      .anticon {
        font-size: 12px;
        opacity: 0.45;
      }
      &.applied,
      &:hover,
      &:focus-visible {
        color: var(--record-accent);
        .anticon {
          opacity: 1;
        }
      }
    }
    .record-sort {
      flex: 1;
      justify-content: space-between;
      > span:first-child {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }
    .record-filter {
      padding: 4px 1px;
    }
    .record-grip {
      position: absolute;
      inset: 0 -1px 0 auto;
      cursor: col-resize;
      width: 7px;
      touch-action: none;
      &:hover,
      &:focus,
      &:active {
        border-right: 3px solid var(--record-accent);
      }
    }
  }
  .record-filter-form {
    width: 216px;
    display: grid;
    gap: 10px;
    .ant-space {
      justify-self: end;
    }
  }
</style>
