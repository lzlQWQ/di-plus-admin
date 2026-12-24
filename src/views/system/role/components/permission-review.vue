<template>
  <div>
    <div class="role-query">
      <a-input v-model:value="keyword" allow-clear class="keyword" placeholder="搜索变更的业务、字段或授权结果" />
      <span>匹配 {{ rows.length }} / {{ changes.length }} 项，保存包括筛选外的变更</span>
    </div>
    <div class="role-scroll">
      <RecordTable :columns="columns" :data-source="rows" row-key="key" :pagination="false" size="small" bordered />
    </div>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import type {
    FieldPermissionCatalogGroup,
    FieldActionState,
    DataScopeDefinitionVO,
    ScopeActionState,
    UserDirectPermissionChangeItem,
    PermissionMenuNode,
  } from '/@/api/system/permission-model';
  import type { Id } from '/@/types/id';

  const props = defineProps<{
    changes: UserDirectPermissionChangeItem[];
    fields: FieldPermissionCatalogGroup[];
    menu?: PermissionMenuNode[];
    scopes?: DataScopeDefinitionVO[];
  }>();
  const keyword = ref('');
  const columns = [
    { title: '权限', dataIndex: 'dimension', width: 106 },
    { title: '业务与项目', dataIndex: 'label', width: 270 },
    { title: '当前', dataIndex: 'before', width: 154 },
    { title: '保存后', dataIndex: 'after', width: 154 },
  ];
  const labels = computed(() => {
    const tree = new Map<Id, string>();
    const fields = new Map<string, string>();
    function scan(nodes: PermissionMenuNode[], parent: string) {
      for (const node of nodes) {
        tree.set(node.id, parent + node.menuName);
        if (node.children) scan(node.children, parent + node.menuName + ' / ');
      }
    }
    scan(props.menu || [], '');
    for (const group of props.fields) {
      for (const field of group.fields) fields.set(group.resourceCode + '/' + field.fieldCode, group.resourceName + ' / ' + field.fieldName);
    }
    return { tree, fields };
  });
  const fieldName = (v: FieldActionState) => (v.canEdit ? '可修改' : v.canView ? '仅查看' : '未授权');
  const entries = computed(() =>
    props.changes.map((change, key) => {
      if ('fieldCode' in change)
        return {
          key,
          dimension: '字段',
          label: labels.value.fields.get(change.resourceCode + '/' + change.fieldCode) || '目录外字段',
          before: fieldName(change.before),
          after: fieldName(change.after),
        };
      if ('menuId' in change)
        return {
          key,
          dimension: '功能',
          label: labels.value.tree.get(change.menuId) || '目录外功能',
          before: change.before ? '已授权' : '未授权',
          after: change.after ? '已授权' : '未授权',
        };
      const scope = props.scopes?.find((s) => s.dataScopeType === change.dataScopeType);
      const describe = (state: ScopeActionState | null) => {
        if (!state) return '未设置';
        const label = scope?.viewTypeList.find((v) => v.viewType === state.viewType)?.viewTypeName ?? '其他范围';
        if (state.warehouseIds?.length) return label + '（' + state.warehouseIds.length + ' 个）';
        return state.departmentIds.length ? label + '（' + state.departmentIds.length + ' 个）' : label;
      };
      const swapped = change.before && change.after && change.before.viewType === change.after.viewType;
      const adjustment = change.after?.warehouseIds ? ' · 仓库调整' : ' · 部门调整';
      return {
        key,
        dimension: '范围',
        label: scope?.dataScopeTypeName || '目录外业务',
        before: describe(change.before),
        after: describe(change.after) + (swapped ? adjustment : ''),
      };
    })
  );
  const rows = computed(() =>
    entries.value.filter((row) =>
      [row.dimension, row.label, row.before, row.after].join(' ').toLowerCase().includes(keyword.value.trim().toLowerCase())
    )
  );
</script>
<style scoped lang="less">
  @import './role-tree/index.less';
</style>
