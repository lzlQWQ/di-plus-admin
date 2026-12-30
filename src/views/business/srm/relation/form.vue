<template>
  <RelationEditor
    v-if="target"
    ref="editor"
    :key="key"
    :id="target.id"
    :mode="target.mode"
    :archive-type="archiveType"
    :allow-actions="allowActions"
    :supply-blocked="supplyBlocked"
    :navigation="navigation"
    @start-action="showModal"
    @close="target = undefined"
    @reload-list="emit('reloadList')"
  />
</template>
<script setup lang="ts">
  import { computed, nextTick, shallowRef, ref, watch, onBeforeUnmount } from 'vue';
  import type { Id } from '/@/types/id';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { RelationMode } from '/@/api/business/srm/relation/relation-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import RelationEditor from '/@/views/business/srm/relation/components/relation-editor.vue';

  const props = defineProps<{ navigation?: RecordNavigation; archiveType?: 'SUPPLIER' | 'FACTORY'; allowActions?: boolean; supplyBlocked?: boolean }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore();
  const editor = shallowRef<InstanceType<typeof RelationEditor>>();
  const target = shallowRef<{ id: Id; mode: RelationMode }>();
  const key = ref(0);
  let ticket = 0;
  function invalidate() {
    ++ticket;
    target.value = undefined;
  }
  watch(() => [user.loginStamp, user.permissionVersion, user.permissionsReady], invalidate);
  onBeforeUnmount(invalidate);
  async function requestClose() {
    return editor.value ? editor.value.requestClose() : !target.value;
  }
  async function showModal(row: { id: Id }, mode: RelationMode = 'DETAIL') {
    const allowed = () => user.permissionsReady && user.hasPermission('srm:relation:query') &&
      (!props.supplyBlocked || mode === 'DETAIL' || mode === 'CHANGE');
    if (!row.id || !allowed()) return;
    const session = captureSession();
    const seq = ++ticket;
    if (!(await requestClose()) || !isCurrentSession(session) || seq !== ticket || !allowed()) return;
    // 组合与申请使用独立的公司字段上下文，每次打开都从业务详情加载。
    key.value++;
    target.value = { id: row.id, mode };
    await nextTick();
    await editor.value?.load();
  }
  defineExpose({ showModal, requestClose, open: computed(() => !!target.value), saving: computed(() => !!editor.value?.saving) });
</script>
