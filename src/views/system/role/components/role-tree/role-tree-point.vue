<!--
  * 角色 功能点
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <div class="point">
    <div class="point-label">
      <template v-for="module in props.tree" :key="module.id">
        <a-checkbox :checked="checkedSet.has(module.id)" :disabled="props.readonly" :value="module.id" @change="togglePoint(module.id)">
          {{ module.menuName }}
          <small v-if="props.original && checkedSet.has(module.id) !== props.original.has(module.id)">{{
            checkedSet.has(module.id) ? '新增' : '移除'
          }}</small>
        </a-checkbox>
      </template>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import type { PermissionMenuNode } from '/@/api/system/permission-model';
  import type { Id } from '/@/types/id';

  defineOptions({ name: 'RoleTreePoint' });

  const props = withDefaults(
    defineProps<{
      tree?: PermissionMenuNode[];
      modelValue?: Id[];
      readonly?: boolean;
      index?: number;
      original?: Set<Id>;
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

  function togglePoint(id: Id) {
    if (props.readonly || !id) return;
    const next = checkedSet.value.has(id) ? localValue.value.filter((item) => item !== id) : [...localValue.value, id];
    localValue.value = next;
    emit('update:modelValue', next);
  }
</script>
<style scoped lang="less"></style>
