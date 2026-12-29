<template>
  <aside v-if="sidebar" class="archive-tree" :aria-label="sidebar">
    <div class="tree-head">
      <strong>{{ sidebar }}</strong>
      <a-button size="small" :loading="loading" :disabled="disabled" @click="load">刷新</a-button>
    </div>
    <a-input v-model:value="keyword" allow-clear placeholder="定位分类" />
    <a-button block :type="value ? 'default' : 'primary'" :disabled="disabled || loading" @click="clear">全部分类</a-button>
    <a-button v-if="failed" type="link" @click="load">分类加载失败，点击重试</a-button>
    <a-tree
      v-else-if="filtered.length"
      :key="keyword"
      block-node
      default-expand-all
      :disabled="disabled || loading"
      :tree-data="filtered"
      :selected-keys="value ? [value] : []"
      @select="select"
    />
    <a-empty v-else-if="!loading" description="没有匹配的分类" />
  </aside>
  <a-tree-select
    v-else
    :dropdown-match-select-width="TREE_SELECT_POPUP_WIDTH"
    :multiple="multiple"
    :value="treeValue"
    :tree-data="nodes"
    v-bind="treeScrollProps(nodes)"
    :placeholder="awaitingLabel ? historicalLabel || '—' : placeholder"
    :loading="loading"
    :disabled="disabled || !can('query') || loading || failed"
    allow-clear
    show-search
    tree-node-filter-prop="title"
    tree-default-expand-all
    :style="{ width }"
    @change="handleTreeChange"
  />
  <a-button type="link" v-if="!sidebar && failed" @click="load">分类加载失败，点击重试</a-button>
</template>
<script setup lang="ts">
  import { treeScrollProps } from '/@/utils/tree-select';
  import { TREE_SELECT_POPUP_WIDTH } from '/@/constants/common-const';
  import { computed, onMounted, ref, shallowRef } from 'vue';
  import { useCatalogAccess } from '../catalog';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { buildTree, filterCategories, selectableCategory } from '/@/components/business/product/category-tree-select/tree';
  import type { ProductCategoryVO } from '/@/api/business/product/category/category-model';
  import type { Id } from '/@/types/id';

  import { useDictStore } from '/@/store/modules/system/dict';
  import { MATERIAL_KIND } from '/@/constants/support/dict-const';
  import type { MaterialCategoryVO } from '/@/api/business/material/category/category-model';
  const dict = useDictStore();
  const props = withDefaults(
    defineProps<{
      value?: Id | null;
      /** 多选模式（默认 false，保持原有单选 value 与 update:value/change 事件签名完全兼容） */
      multiple?: boolean;
      /** 多选模式已选分类主键数组 */
      values?: Id[] | null;
      disabled?: boolean;
      placeholder?: string;
      historicalLabel?: string;
      excludeId?: Id;
      trade?: boolean;
      delivery?: boolean;
      country?: boolean;
      color?: boolean;
      material?: boolean;
      archive?: 'materialItem' | 'materialAccessory';
      width?: string;
      sidebar?: string;
    }>(),
    {
      multiple: false,
      placeholder: '请选择分类',
      width: '100%',
    }
  );
  const emit = defineEmits<{
    'update:value': [value: Id | undefined];
    change: [value: Id | undefined];
    'update:values': [values: Id[]];
    changeMany: [values: Id[]];
  }>();
  const { api, label, view, can } = useCatalogAccess(props.trade ? 'basicTrade' : props.delivery ? 'basicDeliveryCategory' : props.country ? 'basicCountry' : props.material ? 'materialCategory' : props.color ? 'productColorCategory' : 'productCategory');
  const rows = shallowRef<ProductCategoryVO[]>([]);
  // 分类载入前仅展示已获授权的名称，避免树选择器短暂显示主键。
  const awaitingLabel = computed(
    () => !props.multiple && props.historicalLabel !== undefined && props.value && !rows.value.some((row) => row.id === props.value)
  );
  const nodes = computed(() => {
    const types = dict.getDictData(MATERIAL_KIND) as { id: Id; dataValue: string }[];
    const scoped = props.archive
      ? rows.value.filter((row) => {
          const type = types.find((d) => d.id === (row as MaterialCategoryVO).kindId);
          return type && ['面料', '纱线'].includes(type.dataValue) === (props.archive === 'materialItem');
        })
      : rows.value;
    return buildTree(scoped, label, view('parentId'), props.excludeId);
  });
  const keyword = ref('');
  const filtered = computed(() => filterCategories(nodes.value, keyword.value));
  function select(keys: (string | number)[]) {
    if (keys.length) change(String(keys[0]));
  }
  function clear() {
    keyword.value = '';
    change(undefined);
  }
  const treeValue = computed(() =>
    props.multiple ? (Array.isArray(props.values) ? props.values : []) : awaitingLabel.value ? undefined : props.value ?? undefined
  );
  const loading = ref(false);
  const failed = ref(false);
  function change(id: Id | undefined) {
    if (props.disabled || !can('query')) return;
    if (id && (loading.value || failed.value || !selectableCategory(nodes.value, id))) return;
    emit('update:value', id);
    emit('change', id);
  }
  function handleTreeChange(raw: Id | Id[] | undefined) {
    if (props.disabled || !can('query')) return;
    if (props.multiple) {
      const list = Array.isArray(raw) ? raw.map((item) => String(item)) : raw ? [String(raw)] : [];
      emit('update:values', list);
      emit('changeMany', list);
      return;
    }
    change(Array.isArray(raw) ? raw[0] : raw);
  }
  async function load() {
    if (!can('query') || loading.value || !('queryList' in api)) return;
    const session = captureSession();
    loading.value = true;
    try {
      const { data } = await api.queryList();
      if (!isCurrentSession(session)) return;
      rows.value = props.material ? data.map((row) => ({ ...row, disabled: 'disabledFlag' in row && row.disabledFlag === true })) : data;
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

<style scoped lang="less">
  .archive-tree {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 10px;
    padding: 12px;
    background: var(--di-surface);
    .tree-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .ant-tree {
      flex: 1;
      height: 0;
      overflow: auto;
      scrollbar-width: thin;
      overflow-wrap: anywhere;
    }
  }
</style>
