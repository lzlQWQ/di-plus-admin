<!--  * 角色 功能点  *   * @author lzl  * @date 2026-08-19  *-->
<template>
  <div class="point">
    <div class="point-label">
      <template v-for="module in props.tree" :key="module.id">
        <a-checkbox @change="emits('selectCheckbox', module)" :value="module.id">{{ module.menuName }} </a-checkbox>
      </template>
    </div>
  </div>
</template>
<script setup lang="ts">
  const props = defineProps({ tree: { type: Array, default: () => [] }, index: { type: Number, default: 0 } });
let emits = defineEmits(['selectCheckbox']);
</script>
<style scoped lang="less"></style>
