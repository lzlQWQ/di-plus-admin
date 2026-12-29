<template>
  <a-tag v-if="result != null" :color="result ? 'green' : 'red'">已审物测 · {{ result ? '合格' : '不合格' }}</a-tag>
</template>
<script setup lang="ts">
  import { ref, watch, onBeforeUnmount } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { physicalApi } from '/@/api/business/quality/physical/physical-api';
  import { resource } from '/@/api/business/quality/physical/physical-model';
  import type { Id } from '/@/types/id';

  const props = defineProps<{ kind: string; sourceId?: Id }>();
  const user = useUserStore(),
    result = ref<boolean>();
  let serial = 0;
  watch(
    () => [props.kind, props.sourceId, user.permissionVersion, user.fieldPermissionMap],
    async () => {
      const token = ++serial,
        session = captureSession();
      result.value = undefined;
      if (
        !props.sourceId ||
        !user.permissionsReady ||
        !user.hasPermission('quality:physical:query') ||
        !['sourceId', 'sourceType', 'status', 'passed', 'tests', 'testName', 'lowerLimit', 'upperLimit', 'measured'].every((key) =>
          user.canViewField(resource, key)
        )
      )
        return;
      if (props.kind !== 'FabricDelivery' && props.kind !== 'AccessoryDelivery') return;
      try {
        const { data } = await physicalApi.page({
          pageNum: 1,
          pageSize: PAGE_SIZE,
          sourceType: props.kind,
          sourceId: props.sourceId,
          status: 'APPROVED',
        });
        if (token !== serial || !isCurrentSession(session)) return;
        result.value = data.list.find((row) => row.sourceId === props.sourceId && row.sourceType === props.kind && row.status === 'APPROVED')?.passed;
      } catch (error) {
        if (token === serial) errorReporter.captureError(error);
      }
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    ++serial;
  });
</script>
