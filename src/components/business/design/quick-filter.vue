<template>
  <FilterPins instant @apply="selectFilters" />
  <a-popover v-if="searchable.length" v-model:open="open" trigger="click" placement="bottomRight" :destroy-tooltip-on-hide="true">
    <a-button class="quick-extra" :type="count ? 'primary' : 'default'">
      <template #icon><FilterOutlined /></template>{{ projection ? '来源筛选' : '动态筛选' }}{{ count ? ' · ' + count : '' }}
    </a-button>
    <template #content>
      <div class="quick-extra-panel" @keydown.esc.stop="open = false">
        <div class="heading">
          <strong>{{ modules[module].title }} · {{ projection ? '来源字段' : '动态字段' }}</strong>
          <a-button type="link" size="small" @click="apply(true)">清空条件</a-button>
        </div>
        <div class="choices">
          <div v-for="f in searchable" :key="f.field.code" class="choice" @keydown.enter.stop="confirmInput($event, f.field.kind)">
            <label>{{ f.field.name }}</label>
            <FieldInput filter :aria-label="f.field.name" :item="f" v-model:value="draft[f.field.code]" />
          </div>
        </div>
        <div class="footer"><a-button @click="open = false">取消</a-button><a-button type="primary" @click="apply()">应用筛选</a-button></div>
      </div>
    </template>
  </a-popover>
  <FilterSettings :base="base" @apply="applyDefaults" />
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { FilterOutlined } from '@ant-design/icons-vue';
  import { modules, type Module } from './modules';
  import { filterValues, provideDesign, type Field, type Values } from './page-design';
  import FilterPins from './filter-pins.vue';
  import FilterSettings from './filter-settings.vue';
  import FieldInput from './field-input.vue';
  import { reconcileAppliedFilters, useExtensionFilter } from './extension-filter';
  const props = defineProps<{ module: Module; value?: string; base?: Record<string, string> }>();
  const emit = defineEmits<{ apply: [value?: string]; applyDefaults: [base: Record<string, string>, value?: string] }>();
  const { searchable, schema, filters } = provideDesign(props.module, true);
  const projection = modules[props.module].source !== props.module;
  const open = ref(false);
  const draft = ref<Values>({});
  const current = () => JSON.parse(props.value || '{}') as Values;
  useExtensionFilter(props.module, searchable, current, (next) => {
    open.value = false;
    filters.value = next;
    selectFilters();
  });
  const count = computed(() => Object.keys(current()).length);
  watch(open, (visible) => {
    if (visible) draft.value = current();
  });
  function selectedFilters() {
    const selected = filterValues(searchable.value, filters.value);
    return Object.keys(selected).length ? JSON.stringify(selected) : undefined;
  }
  function selectFilters() {
    emit('apply', selectedFilters());
  }
  function applyDefaults(base: Record<string, string>) {
    // 单据条件与扩展条件一次应用，避免先发出不完整的查询。
    if (props.base) emit('applyDefaults', base, selectedFilters());
    else selectFilters();
  }
  watch(() => props.value, () => { filters.value = current(); });
  watch(schema, () => {
    open.value = false;
    draft.value = {};
    reconcileAppliedFilters(searchable.value, current(), value => emit('apply', value));
  });
  function confirmInput(event: KeyboardEvent, kind: Field['kind']) {
    // 回车选字、选字典项和日期时保留面板，底部按钮使用原生键盘行为。
    if (event.isComposing || event.keyCode === 229 || event.defaultPrevented || (kind !== 'TEXT' && kind !== 'NUMBER')) return;
    if (!(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    apply();
  }
  function apply(clear = false) {
    const selected = filterValues(searchable.value, draft.value);
    open.value = false;
    filters.value = clear ? {} : selected;
    emit('apply', !clear && Object.keys(selected).length ? JSON.stringify(selected) : undefined);
  }
</script>
<style scoped lang="less">
  .quick-extra-panel {
    width: min(360px, 80vw);
    padding: 4px;
  }
  .choices {
    display: grid;
    gap: 12px;
    max-height: min(45vh, 420px);
    overflow: auto;
    padding: 4px;
  }
  .choice {
    display: grid;
    gap: 5px;
    min-width: 0;
  }
  .choice > :deep(*) {
    width: 100%;
    min-width: 0;
  }
  .heading,
  .footer {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .heading {
    justify-content: space-between;
    margin-bottom: 6px;
  }
  .footer {
    justify-content: flex-end;
    padding-top: 12px;
    margin-top: 10px;
    border-top: 1px solid var(--di-line);
  }
</style>
