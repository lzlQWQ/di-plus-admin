<template>
  <a-form-item v-if="searchable.length" class="query-form-item">
    <a-popover v-model:open="open" trigger="click" placement="bottomRight">
      <a-button :type="count ? 'primary' : 'default'"><FilterOutlined />来源筛选{{ count ? ' · ' + count : '' }}</a-button>
      <template #content>
        <div class="source-filter" @keydown.esc.stop="open = false" @keydown.enter.stop>
          <strong>{{ modules[module].title }} · 来源字段</strong>
          <FieldFilters @change="pending = $event" />
          <a-space>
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
  import { modules, type Module } from '/@/components/business/design/modules';
  const props = defineProps<{ module: Module; value?: string }>();
  const emit = defineEmits<{ apply: [value?: string] }>();
  const { searchable, fields, schema, filters, columns, display } = provideDesign(props.module, true);
  const open = ref(false);
  const pending = ref<string>();
  const current = () => JSON.parse(props.value || '{}');
  const count = computed(() => Object.keys(current()).length);
  watch(open, (visible) => {
    if (visible) filters.value = current();
  });
  watch(schema, () => {
    open.value = false;
    if (Object.keys(current()).some((key) => !searchable.value.some((f) => f.field.code === key))) emit('apply', undefined);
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
