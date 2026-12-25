<template>
  <template v-if="user.administratorFlag">
    <a-button type="dashed" :disabled="disabled" @click="editor?.openEditor(fields.length ? undefined : 'record')">
      {{ fields.length ? '字段设置' : '＋ 新增字段' }}
    </a-button>
    <DesignTools embedded ref="editor" :disabled="disabled" :anchors="[{ value: 'record', label: '当前行' }]" />
  </template>
</template>
<script setup lang="ts">
  import { ref } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import DesignTools from './design-tools.vue';
  import { useDesign } from './page-design';
  defineProps<{ disabled: boolean }>();
  const user = useUserStore();
  const { fields } = useDesign();
  const editor = ref<InstanceType<typeof DesignTools>>();
</script>
