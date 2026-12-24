<template>
  <div v-if="tree.length">
    <div class="role-query">
      <a-input v-model:value="keyword" allow-clear placeholder="搜索菜单或操作，多个词用空格分隔" class="keyword" />
      <a-select
        v-model:value="modules"
        mode="multiple"
        show-search
        allow-clear
        option-filter-prop="label"
        :options="moduleOptions"
        placeholder="全部模块"
        :max-tag-count="1"
        class="module-filter"
      />
      <a-select v-model:value="kind" allow-clear placeholder="全部类型" :options="types" style="width: 112px" />
      <a-select v-model:value="state" :options="states" style="width: 108px" />
      <a-button @click="reset">重置</a-button>
    </div>
    <div class="table-btn-block">
      <div v-if="!readonly" class="table-operate-block">
        <a-checkbox
          :disabled="!matches.size"
          :checked="!!matches.size && !added.length"
          :indeterminate="!!added.length && !!removed.length"
          @change="batch(!!added.length)"
          >全选匹配项（{{ removed.length }}/{{ matches.size }}）</a-checkbox
        >
        <a-button :disabled="!removed.length" @click="batch(false)">取消匹配项</a-button>
        <a-button :disabled="!previous" @click="undo">撤销上一步</a-button>
      </div>
      <div class="table-setting-block">匹配 {{ matches.size }} 项 · 已授权 {{ removed.length }} 项</div>
    </div>
    <div v-if="rows.length" ref="list" class="role-scroll">
      <ul class="menu-rows">
        <RoleTreeMenu
          :tree="rows"
          :model-value="modelValue"
          :readonly="readonly"
          :matches="matches"
          :original="baseline"
          @update:model-value="apply"
        />
      </ul>
    </div>
    <a-empty v-else description="没有匹配的权限" />
    <div class="role-footer">
      <span v-if="!readonly">只修改选中项，页面和操作需分别授权</span>
      <a-pagination
        v-if="groups.length > size || size !== PAGE_SIZE"
        v-model:current="page"
        v-model:page-size="size"
        :total="groups.length"
        :page-size-options="PAGE_SIZE_OPTIONS"
        show-size-changer
        show-less-items
        size="small"
        :show-total="(total: number) => '共 ' + total + ' 组'"
      />
    </div>
  </div>
  <a-empty v-else description="暂无可配置的页面与操作" />
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { Modal } from 'ant-design-vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { PAGE_SIZE, PAGE_SIZE_OPTIONS } from '/@/constants/common-const';
  import { MENU_TYPE_ENUM } from '/@/constants/system/menu-const';
  import type { PermissionMenuNode } from '/@/api/system/permission-model';
  import type { Id } from '/@/types/id';
  import RoleTreeMenu from './role-tree-menu.vue';

  const props = withDefaults(
    defineProps<{
      tree?: PermissionMenuNode[];
      modelValue?: Id[];
      original?: Id[];
      readonly?: boolean;
      grantedOnly?: boolean;
    }>(),
    { tree: () => [], modelValue: () => [], readonly: false }
  );
  const emit = defineEmits<{ 'update:modelValue': [value: Id[]] }>();
  const user = useUserStore();
  const list = ref<HTMLElement>();
  const page = ref(1);
  const size = ref(PAGE_SIZE);
  const keyword = ref('');
  const modules = ref<Id[]>([]);
  const state = ref(props.grantedOnly ? 'granted' : 'all');
  const kind = ref<number>();
  const previous = ref<Id[]>();
  const checked = computed(() => new Set(props.modelValue));
  const baseline = computed(() => new Set(props.original ?? props.modelValue));
  const types = [
    { value: MENU_TYPE_ENUM.MENU.value, label: '页面' },
    { value: MENU_TYPE_ENUM.POINTS.value, label: '操作' },
  ];
  const states = computed(() => [
    { value: 'all', label: '全部' },
    { value: 'granted', label: '已授权' },
    { value: 'missing', label: '未授权' },
    ...(props.original ? [{ value: 'changed', label: '已变更' }] : []),
  ]);
  const moduleOptions = computed(() => props.tree.map((item) => ({ value: item.id, label: item.menuName })));
  const groups = computed(() => {
    const words = keyword.value.trim().toLowerCase().split(/\s+/);
    const result = new Map<Id, Id[]>();
    function visit(item: PermissionMenuNode, path: string) {
      const label = (path + ' ' + item.menuName).toLowerCase();
      const selected = checked.value.has(item.id);
      const visible =
        state.value === 'all' || (state.value === 'changed' ? selected !== baseline.value.has(item.id) : selected === (state.value === 'granted'));
      if (
        item.menuType !== MENU_TYPE_ENUM.CATALOG.value &&
        (kind.value == null || kind.value === item.menuType) &&
        visible &&
        words.every((word) => label.includes(word))
      ) {
        const key = item.menuType === MENU_TYPE_ENUM.POINTS.value && item.parentId ? item.parentId : item.id;
        if (!result.has(key)) result.set(key, []);
        result.get(key)!.push(item.id);
      }
      item.children?.forEach((child) => visit(child, label));
    }
    props.tree.filter((root) => !modules.value.length || modules.value.includes(root.id)).forEach((root) => visit(root, ''));
    return [...result.values()];
  });
  const matches = computed(() => new Set(groups.value.flat()));
  const rows = computed(() => {
    const ids = new Set(groups.value.slice((page.value - 1) * size.value, page.value * size.value).flat());
    function project(nodes: PermissionMenuNode[]): PermissionMenuNode[] {
      return nodes.flatMap((node) => {
        const children = project(node.children || []);
        return children.length || ids.has(node.id) ? [{ ...node, children }] : [];
      });
    }
    return project(props.tree);
  });
  const added = computed(() => [...matches.value].filter((id) => !checked.value.has(id)));
  const removed = computed(() => [...matches.value].filter((id) => checked.value.has(id)));
  let revision = 0;
  onBeforeUnmount(() => revision++);
  watch([() => props.modelValue, () => props.tree], () => revision++);
  watch([keyword, modules, kind, state, size], () => {
    page.value = 1;
    scrollTop();
  });
  watch(groups, (next) => {
    page.value = Math.min(page.value, Math.ceil(next.length / size.value) || 1);
  });
  watch(page, scrollTop);
  function scrollTop() {
    if (list.value) list.value.scrollTop = 0;
  }
  function reset() {
    keyword.value = '';
    state.value = 'all';
    modules.value = [];
    kind.value = undefined;
    page.value = 1;
  }
  function apply(next: Id[]) {
    if (props.readonly) return;
    previous.value = props.modelValue;
    emit('update:modelValue', next);
  }
  function undo() {
    if (props.readonly || !previous.value) return;
    emit('update:modelValue', previous.value);
    previous.value = undefined;
  }
  function batch(grant: boolean) {
    if (props.readonly) return;
    const ids = new Set(grant ? added.value : removed.value);
    if (!ids.size) return;
    const snapshot = captureSession(user.getToken);
    const request = revision;
    Modal.confirm({
      title: (grant ? '新增个人授权 ' : '取消个人授权 ') + ids.size + ' 项？',
      content: '作用于全部匹配结果（含其他页）。目录、未匹配项和角色授权保持原样。保存后生效。',
      okText: '应用更改',
      cancelText: '取消',
      onOk() {
        if (request !== revision || props.readonly || !isCurrentSession(snapshot, user.getToken)) return;
        apply(grant ? [...props.modelValue, ...ids] : props.modelValue.filter((id) => !ids.has(id)));
      },
    });
  }
</script>
<style scoped lang="less">
  @import './index.less';
  .menu-rows {
    margin: 0;
    padding: 0;
  }
  .menu-rows :deep(li) {
    list-style: none;
  }
  .menu-rows :deep(.menu) {
    border-bottom: 1px solid var(--di-line);
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    align-items: center;
    padding: 12px;
    overflow-wrap: anywhere;
  }
  .menu-rows :deep(.menu > div) {
    flex: 1 1 270px;
    min-width: 0;
  }
  .menu-rows :deep(.point-label) {
    display: flex;
    gap: 10px 18px;
    flex-wrap: wrap;
  }
  .menu-rows :deep(.checked-box-label) {
    flex: 0 1 170px;
    min-width: 0;
  }
  .menu-rows :deep(.ant-checkbox-wrapper) {
    margin: 0;
  }
  .menu-rows :deep(.menu:has(.catalog-label)) {
    background: var(--di-muted);
  }
  .menu-rows :deep(small) {
    color: var(--di-link);
    margin-inline-start: 6px;
  }
</style>
