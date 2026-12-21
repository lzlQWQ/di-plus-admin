<!-- 按枚举配置展示名称和标签颜色。 -->
<template>
  <a-tag v-if="item" :color="item.color">{{ item.desc }}</a-tag>
  <span v-else>—</span>
</template>

<script setup lang="ts">
  import { computed, inject } from 'vue';
  import type { EnumPlugin } from '/@/types/enum';

  const props = defineProps<{
    enumName: string;
    value?: string | number | boolean | null;
  }>();

  const enumPlugin = inject<EnumPlugin>('enumPlugin')!;
  const item = computed(() => enumPlugin.getValueDescList(props.enumName).find((candidate) => candidate.value === props.value));
</script>
