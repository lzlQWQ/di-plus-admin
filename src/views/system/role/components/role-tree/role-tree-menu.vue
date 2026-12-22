<!--
  * 角色 菜单
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <li v-for="module in props.tree" :key="module.id">
    <div class="menu" :style="{ marginLeft: `${props.index * 4}%` }">
      <span v-if="module.menuType === MENU_TYPE_ENUM.CATALOG.value" class="checked-box-label catalog-label">
        {{ module.menuName }}
      </span>
      <a-checkbox
        v-else
        :checked="checkedSet.has(module.id)"
        :disabled="props.readonly"
        :value="module.id"
        class="checked-box-label"
        @change="toggleNode(module.id)"
      >
        {{ module.menuName }}
      </a-checkbox>
      <div v-if="getPointChildren(module).length">
        <RoleTreePoint
          :tree="getPointChildren(module)"
          :model-value="localValue"
          :readonly="props.readonly"
          @update:model-value="relayUpdate"
        />
      </div>
    </div>
    <template v-if="getSubMenuChildren(module).length">
      <RoleTreeMenu
        :tree="getSubMenuChildren(module)"
        :model-value="localValue"
        :readonly="props.readonly"
        :index="props.index + 1"
        @update:model-value="relayUpdate"
      />
    </template>
  </li>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import type { PermissionMenuNode } from '/@/api/system/permission-model';
  import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const';
  import type { Id } from '/@/types/id';
  import RoleTreeMenu from './role-tree-menu.vue';
  import RoleTreePoint from './role-tree-point.vue';

  defineOptions({ name: 'RoleTreeMenu' });

  const props = withDefaults(
    defineProps<{
      tree?: PermissionMenuNode[];
      modelValue?: Id[];
      readonly?: boolean;
      index?: number;
    }>(),
    {
      tree: () => [],
      modelValue: () => [],
      readonly: false,
      index: 0,
    }
  );

  const emit = defineEmits<{
    'update:modelValue': [value: Id[]];
  }>();

  const localValue = ref<Id[]>(props.modelValue);

  watch(
    () => props.modelValue,
    (val) => {
      localValue.value = val;
    }
  );

  const checkedSet = computed(() => new Set(localValue.value));

  function getPointChildren(module: PermissionMenuNode): PermissionMenuNode[] {
    return (module.children || []).filter((child) => child.menuType === MENU_TYPE_ENUM.POINTS.value);
  }

  function getSubMenuChildren(module: PermissionMenuNode): PermissionMenuNode[] {
    return (module.children || []).filter((child) => child.menuType !== MENU_TYPE_ENUM.POINTS.value);
  }

  function relayUpdate(next: Id[]) {
    localValue.value = next;
    emit('update:modelValue', next);
  }

  function toggleNode(id: Id) {
    if (props.readonly || !id) return;
    const next = checkedSet.value.has(id)
      ? localValue.value.filter((item) => item !== id)
      : [...localValue.value, id];
    relayUpdate(next);
  }
</script>
<style scoped lang="less">
  .catalog-label {
    font-weight: 500;
    color: rgba(0, 0, 0, 0.85);
  }
</style>
