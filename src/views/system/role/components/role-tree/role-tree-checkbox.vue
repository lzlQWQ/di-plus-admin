<!--
  * 角色功能权限树选择控件
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <div style="overflow: auto">
    <div v-if="props.tree.length" class="checked-box">
      <ul>
        <RoleTreeMenu
          :tree="props.tree"
          :model-value="props.modelValue"
          :readonly="props.readonly"
          :index="0"
          @update:model-value="emit('update:modelValue', $event)"
        />
      </ul>
    </div>
    <a-empty v-else description="暂无可配置的页面与操作" />
  </div>
</template>
<script setup lang="ts">
  import type { PermissionMenuNode } from '/@/api/system/permission-model';
  import type { Id } from '/@/types/id';
  import RoleTreeMenu from './role-tree-menu.vue';

  defineOptions({ name: 'RoleTreeCheckbox' });

  const props = withDefaults(
    defineProps<{
      tree?: PermissionMenuNode[];
      modelValue?: Id[];
      readonly?: boolean;
    }>(),
    {
      tree: () => [],
      modelValue: () => [],
      readonly: false,
    }
  );

  const emit = defineEmits<{
    'update:modelValue': [value: Id[]];
  }>();
</script>
<style scoped lang="less">
  @import 'index.less';
</style>
