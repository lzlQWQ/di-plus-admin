<template>
  <a-space v-if="primary?.categoryPath" wrap>
    <strong>主要分类</strong>{{ primary.categoryPath }}
    <a-tag
      v-if="
        primary.effectiveGrade &&
        canView('effectiveGrade') &&
        user.hasPermission('srm:score:query') &&
        user.canViewField('srmScore', 'effectiveGrade')
      "
      >等级 {{ primary.effectiveGrade }}</a-tag
    >
    <EnumTag v-if="primary.cooperationState && canView('cooperationState')" enum-name="SRM_RELATION_STATE_ENUM" :value="primary.cooperationState" />
  </a-space>
  <a-alert v-else-if="failed" type="warning" message="主要分类未加载，请在供货分类中核对" show-icon />
</template>

<script setup lang="ts">
  import { ref, shallowRef, watch } from 'vue';
  import { relationApi } from '/@/api/business/srm/relation/relation-api';
  import EnumTag from '/@/components/framework/enum-tag/index.vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ archiveId: Id }>();
  const user = useUserStore();
  const primary = shallowRef<{ categoryPath?: string | null; effectiveGrade?: string | null; cooperationState?: string | null }>();
  const failed = ref(false);
  const canView = (field: string) => user.canViewField('srmRelation', field);
  let request = 0;
  async function refresh() {
    const seq = ++request;
    const session = captureSession();
    primary.value = undefined;
    failed.value = false;
    if (
      !user.hasPermission('srm:relation:query') ||
      !['archiveId', 'categoryId', 'primaryFlag', 'enabled'].every(canView) ||
      !user.hasPermission('srm:directory:query') ||
      !['mainName', 'firstName', 'name'].every((field) => user.canViewField('srmDirectory', field))
    )
      return;
    try {
      const result = await relationApi.queryPage({ archiveId: props.archiveId, enabled: true, primaryFlag: true, pageNum: 1, pageSize: PAGE_SIZE });
      if (seq === request && isCurrentSession(session)) primary.value = result.data.list[0];
    } catch {
      if (seq === request && isCurrentSession(session)) failed.value = true;
    }
  }
  watch(() => [props.archiveId, user.permissionVersion, user.fieldPermissionMap], refresh, { immediate: true });
  defineExpose({ refresh });
</script>
