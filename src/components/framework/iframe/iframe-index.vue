<!--  * iframe 组件  *   * @author lzl  * @date 2026-08-19-->
<template><iframe :id="name" :src="url" frameborder="0" height="800" scrolling="yes" width="100%"></iframe></template>
<script setup lang="ts">
  let props = defineProps({ name: String, url: String });
</script>
