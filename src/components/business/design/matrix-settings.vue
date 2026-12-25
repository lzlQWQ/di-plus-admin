<template>
  <template v-if="rights.fields || rights.required || rights.layout">
    <a-button type="dashed" :disabled="disabled" @click="editor?.openEditor(fields.length || !rights.fields ? undefined : 'record')">
      {{ fields.length || !rights.fields ? '字段设置' : '＋ 新增字段' }}
    </a-button>
    <DesignTools embedded ref="editor" :disabled="disabled" :anchors="[{ value: 'record', label: '当前行' }]" />
  </template>
</template>
<script setup lang="ts">
  import { ref } from 'vue';
  import DesignTools from './design-tools.vue';
  import { useDesign } from './page-design';
  defineProps<{ disabled: boolean }>();
  const { fields, rights } = useDesign();
  const editor = ref<InstanceType<typeof DesignTools>>();
</script>
