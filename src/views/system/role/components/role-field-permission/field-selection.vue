<!--
  * 字段权限选择控件（角色与个人授权共用）
  *
  * @author lzl
  * @date 2026-12-21
-->
<template>
  <div class="field-selection">
    <template v-if="props.groups.length">
      <div v-for="group in props.groups" :key="group.resourceCode" class="field-group">
        <div class="field-group-title">{{ group.resourceName }}</div>
        <RecordTable
          :data-source="group.fields"
          :columns="columns"
          :pagination="false"
          size="small"
          row-key="fieldCode"
          bordered
          :local-value="(field, key) => fieldValue(group.resourceCode, field, key)"
        >
          <template #bodyCell="{ column, record: field }">
            <template v-if="column.dataIndex === 'fieldName'">
              <span>{{ field.fieldName }}</span>
              <a-tag v-if="changed.has(group.resourceCode + '\0' + field.fieldCode)" color="blue">已修改</a-tag>
              <a-tag v-if="!field.editable" class="readonly-tag">仅查看</a-tag>
            </template>
            <template v-else-if="column.dataIndex === 'canView'">
              <a-checkbox
                :checked="getFieldState(group.resourceCode, field.fieldCode).canView"
                :disabled="props.readonly"
                :data-resource="group.resourceCode"
                :data-field="field.fieldCode"
                data-action="view"
                @change="onViewChange(group.resourceCode, field.fieldCode, $event)"
              >
                查看
              </a-checkbox>
            </template>
            <template v-else-if="column.dataIndex === 'canEdit'">
              <a-checkbox
                :checked="getFieldState(group.resourceCode, field.fieldCode).canEdit"
                :disabled="props.readonly || !field.editable"
                :data-resource="group.resourceCode"
                :data-field="field.fieldCode"
                data-action="edit"
                @change="onEditChange(group.resourceCode, field.fieldCode, $event)"
              >
                修改
              </a-checkbox>
            </template>
          </template>
        </RecordTable>
      </div>
    </template>
    <a-empty v-else description="暂无可配置的字段权限" />
  </div>
</template>
<script setup lang="ts">
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import { computed, ref, watch } from 'vue';
  import type { FieldActionState, FieldPermissionCatalogGroup, FieldPermissionCatalogItem } from '/@/api/system/permission-model';
  import type { FieldPermission } from '/@/types/user';

  defineOptions({ name: 'FieldSelection' });

  const props = withDefaults(
    defineProps<{
      groups?: FieldPermissionCatalogGroup[];
      modelValue?: FieldPermission[];
      changedFields?: { resourceCode: string; fieldCode: string }[];
      readonly?: boolean;
    }>(),
    {
      groups: () => [],
      modelValue: () => [],
      readonly: false,
    }
  );

  const changed = computed(() => new Set(props.changedFields?.map((item) => item.resourceCode + '\0' + item.fieldCode)));
  const emit = defineEmits<{
    'update:modelValue': [value: FieldPermission[]];
  }>();

  const columns = [
    { title: '字段名称', dataIndex: 'fieldName', width: 190 },
    { title: '查看权限', dataIndex: 'canView', width: 136 },
    { title: '修改权限', dataIndex: 'canEdit', width: 136 },
  ];

  function fieldValue(resourceCode: string, field: FieldPermissionCatalogItem, key: string) {
    const state = getFieldState(resourceCode, field.fieldCode);
    if (key === 'canView') return state.canView;
    if (key === 'canEdit') return state.canEdit;
    return field.fieldName;
  }

  const localValue = ref<FieldPermission[]>(props.modelValue);

  watch(
    () => props.modelValue,
    (val) => {
      localValue.value = val;
    }
  );

  const fieldDefinitionMap = computed(() => {
    const map = new Map<string, FieldPermissionCatalogItem>();
    for (const group of props.groups) {
      for (const field of group.fields) {
        map.set(`${group.resourceCode}\0${field.fieldCode}`, field);
      }
    }
    return map;
  });

  const fieldStateMap = computed(() => {
    const map = new Map<string, FieldActionState>();
    for (const item of localValue.value) {
      const canEdit = Boolean(item.canEdit);
      const canView = Boolean(item.canView) || canEdit;
      map.set(`${item.resourceCode}\0${item.fieldCode}`, { canView, canEdit });
    }
    return map;
  });

  function getFieldState(resourceCode: string, fieldCode: string): FieldActionState {
    return fieldStateMap.value.get(`${resourceCode}\0${fieldCode}`) ?? { canView: false, canEdit: false };
  }

  function resolveChecked(event: unknown, fallback: boolean): boolean {
    if (typeof event === 'boolean') return event;
    const target = (event as { target?: { checked?: boolean } } | null | undefined)?.target;
    if (typeof target?.checked === 'boolean') return target.checked;
    return !fallback;
  }

  function onViewChange(resourceCode: string, fieldCode: string, event: unknown) {
    const current = getFieldState(resourceCode, fieldCode);
    const checked = resolveChecked(event, current.canView);
    changeField(resourceCode, fieldCode, checked, checked ? current.canEdit : false);
  }

  function onEditChange(resourceCode: string, fieldCode: string, event: unknown) {
    const current = getFieldState(resourceCode, fieldCode);
    const checked = resolveChecked(event, current.canEdit);
    changeField(resourceCode, fieldCode, checked ? true : current.canView, checked);
  }

  /**
   * 仅修改目标字段权限：勾修改同时勾查看，撤查看同时撤修改，业务只读字段禁止授予修改。
   */
  function changeField(resourceCode: string, fieldCode: string, canView: boolean, canEdit: boolean): void {
    if (props.readonly) return;
    const definition = fieldDefinitionMap.value.get(`${resourceCode}\0${fieldCode}`);
    if (!definition) return;

    const prev = getFieldState(resourceCode, fieldCode);
    let nextView = Boolean(canView);
    let nextEdit = Boolean(canEdit);

    if (!definition.editable) {
      // 业务只读字段禁止授予修改；若仅尝试勾修改而不改查看，保持原查看状态
      if (nextEdit && !prev.canView && !canView) {
        return;
      }
      nextEdit = false;
    }

    if (prev.canView && !nextView) {
      // 取消查看同时取消修改
      nextView = false;
      nextEdit = false;
    } else if (nextEdit) {
      // 勾选修改同时勾选查看
      nextView = true;
    }

    const others = localValue.value.filter((item) => !(item.resourceCode === resourceCode && item.fieldCode === fieldCode));
    const nextList = nextView || nextEdit ? [...others, { resourceCode, fieldCode, canView: nextView, canEdit: nextEdit }] : others;
    localValue.value = nextList;
    emit('update:modelValue', nextList);
  }

  defineExpose({ changeField });
</script>
<style scoped lang="less">
  .field-group {
    margin-bottom: 16px;
  }
  .field-group-title {
    font-weight: 600;
    margin-bottom: 8px;
  }
  .readonly-tag {
    margin-left: 8px;
  }
</style>
