<template>
  <div class="path-fields">
    <span v-if="!editable || !allowed">{{ existingPath || '暂无规范分类' }}</span>
    <template v-else>
      <a-select
        :value="first"
        placeholder="一级分类"
        allow-clear
        show-search
        option-filter-prop="label"
        :loading="loading"
        :disabled="disabled || loading"
        :options="firstOptions"
        @change="setFirst"
      />
      <a-select
        :value="second"
        placeholder="二级分类"
        allow-clear
        show-search
        option-filter-prop="label"
        :disabled="disabled || loading || !first"
        :options="secondOptions"
        @dropdown-visible-change="directoryOpen = $event"
        @change="setSecond"
      >
        <template #option="{ label, value: key }">
          <span>{{ label }}</span><small v-if="directoryHint(key)">{{ directoryHint(key) }}</small>
        </template>
      </a-select>
      <a-select
        v-if="nodes.length > 1"
        :value="categoryId ? value : undefined"
        placeholder="请选择对应的物料节点"
        show-search
        option-filter-prop="label"
        :disabled="disabled"
        :options="nodes"
        @dropdown-visible-change="nodeOpen = $event"
        @change="emit('update:value', $event)"
      >
        <template #option="{ label, value: key }">
          <span>{{ label }}</span><small v-if="nodeHint(key)">{{ nodeHint(key) }}</small>
        </template>
      </a-select>
      <small v-if="selected">{{ [mainName, selected.firstName, selected.name].join(' / ') }} · {{ nodeName }}</small>
      <small v-else-if="existingPath && value">{{ existingPath }}</small>
      <a-button v-if="failed" type="link" @click="load">加载分类失败，重试</a-button>
      <small v-else-if="!loading && !firstOptions.length">{{ archiveId ? '该供方暂无可选的对应分类' : '暂无已映射的可用分类' }}</small>
    </template>
    <ReferenceValues v-if="currentDirectory" source="srmDirectory" label="当前供货分类" :id="currentDirectory"
      :enabled="!!active && allowed" />
    <ReferenceValues v-if="value" source="materialCategory" label="当前物料分类" :id="value"
      :enabled="!!active && allowed" />
    <small v-if="editable && !allowed">请核对供货分类、对应节点及物料分类的查看权</small>
  </div>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { directoryApi } from '/@/api/business/srm/directory/directory-api';
  import type { DirectoryVO } from '/@/api/business/srm/directory/directory-model';
  import { buildTree } from '/@/components/business/product/category-tree-select/tree';
  import { validChoices } from '/@/constants/business/srm/directory/directory-const';
  import { materialCategoryApi } from '/@/api/business/material/category/category-api';
  import { selectionApi } from '/@/api/business/srm/selection/selection-api';
  import { canSelect } from '/@/api/business/srm/selection/selection-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useChoiceReferences } from './reference-columns';

  const props = defineProps<{
    mainName: '面料' | '辅料';
    value?: Id | null;
    editable: boolean;
    disabled: boolean;
    archiveId?: Id;
    existingPath?: string;
    existingCategoryId?: Id;
    active?: boolean;
    version?: number;
  }>();
  const emit = defineEmits<{ 'update:value': [value?: Id | null] }>();
  const user = useUserStore();
  const allowed = computed(
    () =>
      user.hasPermission('srm:directory:query') &&
      ['mainName', 'firstName', 'name', 'enabled', 'materialCategoryIds'].every((key) => user.canViewField('srmDirectory', key)) &&
      user.hasPermission('material:category:query') &&
      user.canViewField('materialCategory', 'name')
  );
  const loading = ref(false);
  const failed = ref(false);
  const first = ref<string>();
  const second = ref<Id>();
  const rows = shallowRef<DirectoryVO[]>([]);
  const names = shallowRef(new Map<Id, string>());
  const firstOptions = computed(() => [...new Set(rows.value.map((row) => row.firstName).filter(Boolean))].map((label) => ({ label, value: label })));
  const matching = computed(() => rows.value.filter((row) => row.firstName === first.value));
  const secondOptions = computed(() => matching.value.map((row) => ({ label: row.name, value: row.id })));
  const selected = computed(() => matching.value.find((row) => row.id === second.value));
  const nodes = computed(() =>
    (selected.value?.materialCategoryIds ?? []).filter((id) => names.value.has(id)).map((id) => ({ label: names.value.get(id), value: id }))
  );
  const nodeName = computed(() => nodes.value.find((node) => node.value === props.value)?.label ?? '请选择对应节点');
  const categoryId = computed(() => (allowed.value && nodes.value.some((n) => n.value === props.value) ? second.value : undefined));
  const currentDirectory = computed(() => props.editable ? second.value : props.existingCategoryId);
  const directoryOpen = ref(false);
  const nodeOpen = ref(false);
  const canRead = () => !!props.active && allowed.value && props.editable && !loading.value;
  const directoryHint = useChoiceReferences('srmDirectory', '供货分类', 'materialDirectoryChoice',
    () => secondOptions.value, () => canRead() && directoryOpen.value && !!first.value);
  const nodeHint = useChoiceReferences('materialCategory', '物料分类', 'materialNodeChoice',
    () => nodes.value, () => canRead() && nodeOpen.value && nodes.value.length > 1);
  function setFirst(value?: string) {
    first.value = value;
    setSecond();
  }
  function setSecond(value?: Id) {
    second.value = value;
    emit('update:value', nodes.value.length === 1 ? nodes.value[0].value : null);
  }
  // 多条供货分类可能指向同一个物料节点。回读优先显示已保存且仍可见的分类，不按返回顺序猜测。
  function alignSelection() {
    const matches = rows.value.filter((row) => props.value && row.materialCategoryIds?.includes(props.value));
    const current = props.existingCategoryId
      ? matches.find((row) => row.id === props.existingCategoryId)
      : matches.length === 1 ? matches[0] : undefined;
    first.value = current?.firstName;
    second.value = current?.id;
  }
  let seq = 0;
  onBeforeUnmount(() => {
    seq++;
  });
  async function load() {
    const token = ++seq;
    rows.value = [];
    names.value = new Map();
    first.value = second.value = undefined;
    failed.value = loading.value = false;
    if (!props.editable || !allowed.value) return;
    const session = captureSession();
    loading.value = true;
    try {
      const archiveId = props.archiveId;
      const scope = archiveId && (await selectionApi.status('MATERIAL')).data;
      if (token !== seq || !isCurrentSession(session)) return;
      if (scope && !canSelect('MATERIAL')) return;
      const [directory, materials, available] = await Promise.all([
        directoryApi.queryList({ mainName: props.mainName, enabled: true }),
        materialCategoryApi.queryList(),
        scope ? selectionApi.candidates({ scene: 'MATERIAL', archiveId }) : undefined,
      ]);
      if (token !== seq || !isCurrentSession(session)) return;
      const allowedIds = available?.data.candidates.find((row) => row.archiveId === archiveId)?.lines.map((line) => line.categoryId);
      const nodes = buildTree(
        materials.data.map((row) => ({ ...row, disabled: row.disabledFlag === true })),
        (row) => [user.canViewField('materialCategory', 'code') && row.code, row.name].filter(Boolean).join(' · '),
        user.canViewField('materialCategory', 'parentId')
      );
      // 原分类有多层，只开放可达且所有可见祖先均启用的节点。
      const pending = nodes.map((node) => ({ node, path: node.title }));
      while (pending.length) {
        const { node, path } = pending.pop()!;
        if (node.disabled) continue;
        if (node.name) names.value.set(node.id, path);
        for (const child of node.children ?? []) pending.push({ node: child, path: path + ' / ' + child.title });
      }
      rows.value = validChoices(directory.data, { mainName: props.mainName }).filter(
        (row) => (!scope || allowedIds?.includes(row.id)) && row.materialCategoryIds?.some((id) => names.value.has(id))
      );
      alignSelection();
    } catch (e) {
      if (token !== seq || !isCurrentSession(session)) return;
      failed.value = true;
      errorReporter.captureError(e);
    } finally {
      if (token === seq) loading.value = false;
    }
  }
  watch([allowed, () => props.archiveId, () => props.editable, () => user.permissionVersion], load, { immediate: true });
  watch([() => props.existingCategoryId, () => props.version], alignSelection);
  defineExpose({ categoryId });
</script>
<style scoped>
  .path-fields {
    display: grid;
    gap: 8px;
    grid-template-columns: minmax(0, 1fr);
  }
  small {
    display: block;
    color: var(--di-secondary);
    overflow-wrap: anywhere;
  }
</style>
