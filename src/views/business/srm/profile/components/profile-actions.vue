<template>
  <a-button
    v-if="can('admit') && (targets.length ? canDetail : canCreate)"
    :disabled="disabled || targets.length > 1"
    title="选中一条关联已有档案，未选中时新建档案"
    @click="run('ADMIT')"
    >{{ targets.length ? '关联准入' : '新建准入' }}</a-button
  >
  <a-button v-if="can('change') && canDetail" :disabled="disabled || targets.length !== 1" title="请选择一家已准入单位" @click="run('CHANGE')"
    >资料变更</a-button
  >
  <a-dropdown v-if="can('status') && canDetail" :disabled="disabled || !targets.length">
    <a-button :disabled="disabled || !targets.length" title="选中一家或多家后按档案逐家申请">启停清退申请</a-button>
    <template #overlay>
      <a-menu>
        <a-menu-item v-for="item in statusActions" :key="item.value" @click="run(item.value)">{{ item.desc }}</a-menu-item>
      </a-menu>
    </template>
  </a-dropdown>
  <ProfileForm ref="form" @reload-list="emit('reloadList')" />
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { SRM_PROFILE_ACTION_ENUM as actions } from '/@/constants/business/srm/profile/profile-const';
  import type { ArchiveType, Action } from '/@/api/business/srm/profile/profile-model';
  import type { Id } from '/@/types/id';
  import ProfileForm from '/@/views/business/srm/profile/form.vue';

  const props = defineProps<{ archiveType: ArchiveType; targets: readonly { id: Id }[]; disabled?: boolean }>();
  const emit = defineEmits(['reloadList']);
  const form = ref<InstanceType<typeof ProfileForm>>();
  const user = useUserStore();
  const source = computed(() => (props.archiveType === 1 ? 'supplier' : 'factory'));
  const canDetail = computed(() => user.hasPermission('partner:' + source.value + ':detail'));
  const canCreate = computed(() => user.hasPermission('partner:' + source.value + ':create'));
  const can = (operation: string) =>
    user.hasPermission('srm:profile:query') &&
    user.hasPermission('srm:profile:' + operation) &&
    user.hasPermission('partner:' + source.value + ':query') &&
    (operation !== 'status' || statusActions.value.length > 0);
  const statusActions = computed(() =>
    [actions.ENABLE, actions.DISABLE, actions.EXIT].filter(
      (item) =>
        user.hasPermission('partner:' + source.value + (item.value === 'ENABLE' ? ':enable' : ':disable')) &&
        user.canEditField(props.archiveType === 1 ? 'partnerSupplier' : 'partnerFactory', 'status')
    )
  );
  function run(action: Action) {
    if (props.disabled) return;
    return form.value?.showModal(
      props.archiveType,
      action,
      props.targets.map((row) => row.id)
    );
  }
</script>
