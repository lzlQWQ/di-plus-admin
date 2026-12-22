<template>
  <a-tree-select
    :dropdown-match-select-width="TREE_SELECT_POPUP_WIDTH"
    :value="value ?? undefined"
    :tree-data="nodes"
    :placeholder="placeholder"
    :loading="loading"
    :disabled="disabled || !can('query') || loading || failed"
    allow-clear
    show-search
    tree-node-filter-prop="title"
    tree-default-expand-all
    :style="{ width }"
    @change="change"
  />
  <a-button type="link" v-if="failed" @click="load">分类加载失败，点击重试</a-button>
</template>
<script setup lang="ts">
  import { TREE_SELECT_POPUP_WIDTH } from '/@/constants/common-const';
  import { computed, onMounted, ref, shallowRef } from 'vue';
  import { useCatalogAccess } from '../catalog';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { buildTree } from './tree';
  import type { ProductCategoryVO } from '/@/api/business/product/category/category-model';
  import type { Id } from '/@/types/id';

  const props = withDefaults(
    defineProps<{ value?: Id | null; disabled?: boolean; placeholder?: string; excludeId?: Id; color?: boolean; width?: string }>(),
    {
      placeholder: '请选择分类',
      width: '100%',
    }
  );
  const emit = defineEmits<{ 'update:value': [value: Id | undefined]; change: [value: Id | undefined] }>();
  const { api, label, view, can } = useCatalogAccess(props.color ? 'productColorCategory' : 'productCategory');
  const rows = shallowRef<ProductCategoryVO[]>([]);
  const nodes = computed(() => buildTree(rows.value, label, view('parentId'), props.excludeId));
  const loading = ref(false);
  const failed = ref(false);
  function change(id: Id | undefined) {
    if (props.disabled || !can('query')) return;
    emit('update:value', id);
    emit('change', id);
  }
  async function load() {
    if (!can('query') || loading.value) return;
    const session = captureSession();
    loading.value = true;
    try {
      const { data } = await api.queryList();
      if (!isCurrentSession(session)) return;
      rows.value = data;
      failed.value = false;
    } catch (error) {
      if (!isCurrentSession(session) || isStaleSessionError(error)) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      loading.value = false;
    }
  }
  onMounted(load);
</script>
