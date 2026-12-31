<template>
  <a-form-item v-if="searchable.length" class="query-form-item">
    <a-popover v-model:open="open" trigger="click" placement="bottomRight">
      <a-button :type="count ? 'primary' : 'default'"><FilterOutlined />来源筛选{{ count ? ' · ' + count : '' }}</a-button>
      <template #content>
        <div class="source-filter" @keydown.esc.stop="open = false" @keydown.enter.stop>
          <strong>{{ modules[module].title }} · 来源字段</strong>
          <FieldFilters @change="pending = $event" />
          <a-space wrap>
            <a-button type="primary" @click="apply(pending)">应用筛选</a-button>
            <a-button @click="apply()">清空条件</a-button>
            <a-button @click="open = false">取消</a-button>
          </a-space>
        </div>
      </template>
    </a-popover>
  </a-form-item>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { FilterOutlined } from '@ant-design/icons-vue';
  import FieldFilters from '/@/components/business/design/field-filters.vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import { provideHeaderFilters } from '/@/components/framework/record-list/header-filters';
  import { reconcileAppliedFilters, useExtensionFilter } from './extension-filter';
  import { modules, type Module } from '/@/components/business/design/modules';
  const props = defineProps<{ module: Module; value?: string }>();
  const emit = defineEmits<{ apply: [value?: string] }>();
  const { searchable, fields: available, schema, filters, columns: published, display, layoutStale } = provideDesign(props.module, true);
  // 订单进度、采购进度和制单成本的详情按来源表单控显，不能沿用列表列集或发布前的定义。
  const fields = computed(() => layoutStale.value || !schema.value ? [] : available.value.filter(({ field }) =>
    field.active && !schema.value?.appearance.formHidden.includes(field.code)));
  // 已发布布局仍可能保留早期 inList 标记，来源表格以公司隐藏设置为准。
  const columns = computed(() => published.value.filter((c) => !schema.value?.appearance.hidden.includes(c.dataIndex)));
  const open = ref(false);
  const pending = ref<string>();
  const current = () => JSON.parse(props.value || '{}');
  // 表头查询直接走已应用的来源条件。浮层未确认的草稿只属于浮层自身。
  useExtensionFilter(props.module, searchable, current, (next) => {
    filters.value = next;
    apply(Object.keys(next).length ? JSON.stringify(next) : undefined);
  });
  provideHeaderFilters();
  const count = computed(() => Object.keys(current()).length);
  watch(open, (visible) => {
    if (visible) filters.value = current();
  });
  watch(schema, () => {
    open.value = false;
    pending.value = undefined;
    reconcileAppliedFilters(searchable.value, current(), value => emit('apply', value));
  });
  function apply(value?: string) {
    open.value = false;
    emit('apply', value);
  }
  defineExpose({ columns, fields, display });
</script>
<style scoped>
  .source-filter {
    width: min(560px, 80vw);
  }
</style>
