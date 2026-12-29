<template>
  <a-button
    v-if="can('admit') && canCreate"
    type="primary"
    :disabled="disabled"
    title="为尚无档案的供方办理准入，提交后直接生效"
    @click="form?.showModal(archiveType, 'ADMIT', [])"
    >新建准入</a-button
  >
  <a-button
    v-if="can('admit') && canDetail"
    :disabled="disabled || !!linkIssue"
    :title="linkIssue || '沿用所选档案办理准入，提交后直接生效'"
    @click="run('ADMIT')"
    >关联准入</a-button
  >
  <a-button
    v-if="can('change') && canDetail"
    :disabled="disabled || targets.length !== 1 || !!editIssue"
    :title="editIssue || (targets.length !== 1 ? '请选择一家已准入单位' : '修改供方资料和供货分类，提交后直接生效')"
    @click="run('CHANGE')"
    >资料变更</a-button
  >
  <a-dropdown v-if="can('status') && canDetail" :disabled="disabled || !targets.length || !!editIssue">
    <a-button :disabled="disabled || !targets.length || !!editIssue" :title="editIssue || '选择一家或多家已准入单位，逐家申请'"
      >启停与清退 <DownOutlined
    /></a-button>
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
  import { DownOutlined } from '@ant-design/icons-vue';
  import { PARTNER_SUPPLIER_STATUS_ENUM } from '/@/constants/business/partner/supplier/supplier-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { SRM_PROFILE_ACTION_ENUM as actions } from '/@/constants/business/srm/profile/profile-const';
  import type { ArchiveType, Action } from '/@/api/business/srm/profile/profile-model';
  import { isExternalSupplier, type ExternalSupplierState } from '/@/api/business/partner/supplier/supplier-model';
  import type { Id } from '/@/types/id';
  import ProfileForm from '/@/views/business/srm/profile/form.vue';

  const props = defineProps<{
    archiveType: ArchiveType;
    targets: readonly (ExternalSupplierState & { id: Id; admitted?: boolean | null; status?: number | string | null })[];
    disabled?: boolean;
  }>();
  const emit = defineEmits(['reloadList']);
  const form = ref<InstanceType<typeof ProfileForm>>();
  const user = useUserStore();
  const source = computed(() => (props.archiveType === 1 ? 'supplier' : 'factory'));
  const canDetail = computed(() => user.hasPermission('partner:' + source.value + ':detail'));
  const canCreate = computed(() => user.hasPermission('partner:' + source.value + ':create'));
  const canSeeAdmission = computed(() => user.canViewField('srmProfile', 'archiveType') && user.canViewField('srmProfile', 'admitted'));
  const sourceIssue = computed(() =>
    props.archiveType === 1 && props.targets.some(isExternalSupplier) ? '外部供应商的准入、资料和启停请在来源系统维护' : ''
  );
  const editIssue = computed(() =>
    sourceIssue.value || (canSeeAdmission.value && props.targets.some((row) => row.admitted === false) ? '请选择已准入单位' : '')
  );
  const linkIssue = computed(() => {
    if (sourceIssue.value) return sourceIssue.value;
    if (props.targets.length !== 1) return '请选择一家已有档案且未准入的单位';
    const row = props.targets[0];
    if (canSeeAdmission.value && row.admitted === true) return '所选单位已准入，请使用资料变更';
    if (
      user.canViewField(props.archiveType === 1 ? 'partnerSupplier' : 'partnerFactory', 'status') &&
      row.status === PARTNER_SUPPLIER_STATUS_ENUM.DISABLED.value
    )
      return '请先启用所选未准入档案';
    return '';
  });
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
    if (props.disabled || !props.targets.length || (action === 'ADMIT' ? linkIssue.value : editIssue.value)) return;
    if (action === 'CHANGE' && props.targets.length !== 1) return;
    return form.value?.showModal(
      props.archiveType,
      action,
      props.targets.map((row) => row.id)
    );
  }
</script>
