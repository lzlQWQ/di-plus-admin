<template>
  <ReferenceValues :source="module" :label="modules[modules[module].source].title"
    :id="typeof id === 'string' ? id : undefined" :enabled="true" view="detail" />
</template>
<script setup lang="ts">
  import ReferenceValues from './reference-values.vue';
  import { modules, type SourceModule } from './modules';

  // 以投影选行键请求原档显示值。严禁加载原始输入、候选或把来源值登记到当前草稿。
  defineProps<{ module: SourceModule; id: unknown }>();
</script>
