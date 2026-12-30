<template>
  <a-tree-select
    :value="displayed"
    :tree-data="tree"
    v-bind="treeScrollProps(tree)"
    :multiple="multiple"
    :disabled="disabled || !allowed || busy || failed"
    :placeholder="allowed ? placeholder : '无供货分类查看权限'"
    :loading="busy"
    :dropdown-match-select-width="TREE_SELECT_POPUP_WIDTH"
    :style="{ width, maxWidth: '100%' }"
    tree-node-filter-prop="title"
    show-search
    allow-clear
    tree-default-expand-all
    @dropdown-visible-change="expanded = $event"
    @change="change"
  >
    <template #title="node">
      {{ node.title }}
      <span v-if="categoryText(node.value)" class="reference">{{ categoryText(node.value) }}</span>
    </template>
  </a-tree-select>
  <template v-if="!hideSelected">
    <template v-for="id in list(displayed)" :key="id">
      <div v-if="categoryText(id)" class="reference">
        <strong v-if="multiple">{{ index.get(id)?.name }} · </strong>{{ categoryText(id) }}
      </div>
    </template>
  </template>
  <a-button v-if="failed" type="link" @click="reload">分类加载失败，重试</a-button>
</template>

<script setup lang="ts">
  import { treeScrollProps } from '/@/utils/tree-select';
  import { useIdReferences } from '/@/components/business/srm/references';
  import { computed, ref, shallowRef, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { TREE_SELECT_POPUP_WIDTH } from '/@/constants/common-const';
  import { directoryApi } from '/@/api/business/srm/directory/directory-api';
  import type { DirectoryVO } from '/@/api/business/srm/directory/directory-model';
  import { directoryTree, validChoices } from '/@/constants/business/srm/directory/directory-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';

  const props = withDefaults(
    defineProps<{
      value?: Id | Id[] | null;
      multiple?: boolean;
      hideSelected?: boolean;
      referenceEnabled?: boolean;
      disabled?: boolean;
      includeDisabled?: boolean;
      excludeIds?: readonly Id[];
      mainName?: string;
      firstName?: string;
      width?: string;
      placeholder?: string;
    }>(),
    { placeholder: '请选择供货二级分类', width: '100%', referenceEnabled: true }
  );
  const emit = defineEmits<{
    'update:value': [value: Id | Id[] | undefined];
    change: [value: Id | Id[] | undefined, rows: DirectoryVO[]];
  }>();
  const user = useUserStore();
  const view = (key: string) => user.canViewField('srmDirectory', key);
  const allowed = computed(() => user.hasPermission('srm:directory:query') && ['mainName', 'firstName', 'name', 'enabled'].every(view));
  const canReadNodes = computed(
    () => view('materialCategoryIds') && user.hasPermission('material:category:query') && user.canViewField('materialCategory', 'name')
  );
  const rows = shallowRef<DirectoryVO[]>([]);
  const permitted = computed(() => (allowed.value ? validChoices(rows.value, props) : []));
  const tree = computed(() => directoryTree(permitted.value, true).nodes);
  const index = computed(() => new Map(permitted.value.map((row) => [row.id, row])));
  const list = (value?: Id | Id[] | null) => (Array.isArray(value) ? value : value ? [value] : []);
  const displayed = computed(() => {
    const ids = list(props.value).filter((id) => index.value.has(id));
    return props.multiple ? ids : ids[0];
  });
  const busy = ref(false);
  const failed = ref(false);
  const expanded = ref(false);
  const categoryText = useIdReferences({
    source: 'srmDirectory', slot: 'category', label: '供货分类',
    ids: () => (expanded.value ? permitted.value.map((row) => row.id) : list(displayed.value)),
    enabled: () => props.referenceEnabled && allowed.value && !failed.value && !busy.value &&
      (expanded.value || (!props.hideSelected && list(displayed.value).length > 0)),
  });
  let sequence = 0;
  async function reload() {
    const token = ++sequence;
    rows.value = [];
    failed.value = busy.value = false;
    if (!allowed.value) return;
    const session = captureSession();
    busy.value = true;
    try {
      const { data } = await directoryApi.queryList(props.includeDisabled ? {} : { enabled: true });
      if (token !== sequence || !isCurrentSession(session) || !allowed.value) return;
      rows.value = data.map(({ id, version, name, mainName, firstName, enabled, code, materialCategoryIds }) => ({
        id,
        version,
        name,
        mainName,
        firstName,
        enabled,
        code: view('code') ? code : undefined,
        materialCategoryIds: canReadNodes.value ? materialCategoryIds : undefined,
      }));
    } catch (error) {
      if (token !== sequence || !isCurrentSession(session)) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  watch([allowed, () => view('code'), canReadNodes, () => props.includeDisabled, () => user.loginStamp, () => user.permissionVersion], reload, {
    immediate: true,
  });
  function change(value: Id | Id[] | undefined) {
    if (!allowed.value || props.disabled || busy.value || failed.value) return;
    const ids = [...new Set(list(value))];
    if ((!props.multiple && ids.length > 1) || ids.some((id) => !index.value.has(id))) return;
    const next = props.multiple ? ids : ids[0];
    emit('update:value', next);
    emit(
      'change',
      next,
      ids.map((id) => index.value.get(id)!)
    );
  }
</script>
<style scoped>
  .reference {
    color: var(--di-secondary);
    font-size: 12px;
    line-height: 1.5;
    overflow-wrap: anywhere;
    white-space: normal;
  }
</style>
