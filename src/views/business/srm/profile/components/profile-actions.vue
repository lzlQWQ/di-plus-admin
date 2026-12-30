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
    v-if="canDetail && (can('change') || (archiveOnly && canEditArchive))"
    :disabled="disabled || !!changeIssue"
    :title="changeIssue || (archiveOnly ? '尚未在本地准入，打开原档案维护基本资料' : '修改供方资料和供货分类，提交后直接生效')"
    @click="run('CHANGE')"
    >资料变更</a-button
  >
  <a-dropdown v-if="can('status') && canDetail" :disabled="disabled || !targets.length || !!statusIssue">
    <a-button :disabled="disabled || !targets.length || !!statusIssue" :title="statusIssue || '选择一家或多家已准入单位，逐家申请'"
      >启停与清退 <DownOutlined
    /></a-button>
    <template #overlay>
      <a-menu>
        <a-menu-item
          v-for="item in statusActions"
          :key="item.value"
          :disabled="item.value === 'ENABLE' && !!activationIssue"
          :title="item.value === 'ENABLE' ? activationIssue : ''"
          @click="run(item.value)"
        >{{ item.desc }}</a-menu-item>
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
  import { externalActivationIssue, type ExternalSupplierState } from '/@/api/business/partner/supplier/supplier-model';
  import type { Id } from '/@/types/id';
  import ProfileForm from '/@/views/business/srm/profile/form.vue';

  const props = defineProps<{
    archiveType: ArchiveType;
    targets: readonly (ExternalSupplierState & { id: Id; version?: number; admitted?: boolean | null; exited?: boolean | null; status?: number | string | null })[];
    disabled?: boolean;
  }>();
  const emit = defineEmits(['reloadList']);
  const form = ref<InstanceType<typeof ProfileForm>>();
  const user = useUserStore();
  const source = computed(() => (props.archiveType === 1 ? 'supplier' : 'factory'));
  const canQuery = computed(() => user.hasPermission('srm:profile:query') && user.canViewField('srmProfile', 'archiveType')
    && user.hasPermission('partner:' + source.value + ':query'));
  const canDetail = computed(() => user.hasPermission('partner:' + source.value + ':detail'));
  const canCreate = computed(() => user.hasPermission('partner:' + source.value + ':create'));
  const canSeeAdmission = computed(() => user.canViewField('srmProfile', 'archiveType') && user.canViewField('srmProfile', 'admitted'));
  const archiveOnly = computed(() => canSeeAdmission.value && props.targets.length === 1 && props.targets[0].admitted === false);
  const canEditArchive = computed(() => canQuery.value && user.hasPermission('partner:' + source.value + ':update'));
  const activationIssue = computed(() => {
    if (props.archiveType !== 1 || !user.canViewField('partnerSupplier', 'status')) return '';
    return props.targets.map(externalActivationIssue).find(Boolean) || '';
  });
  const changeIssue = computed(() => {
    if (props.targets.length !== 1) return '请选择一家单位';
    if (user.canViewField('srmProfile', 'exited') && props.targets[0].exited) return '已清退，请先办理启用';
    return archiveOnly.value && !canEditArchive.value ? '缺少原档案修改权限' : '';
  });
  const statusIssue = computed(() =>
    canSeeAdmission.value && props.targets.some((row) => row.admitted === false) ? '未在本地准入的单位请在原档案办理启停' : ''
  );
  const linkIssue = computed(() => {
    if (props.targets.length !== 1) return '请选择一家已有档案且未准入的单位';
    const row = props.targets[0];
    if (canSeeAdmission.value && row.admitted === true) return '所选单位已准入，请使用资料变更';
    if (activationIssue.value) return activationIssue.value + '，暂不可关联准入';
    if (
      user.canViewField(props.archiveType === 1 ? 'partnerSupplier' : 'partnerFactory', 'status') &&
      row.status === PARTNER_SUPPLIER_STATUS_ENUM.DISABLED.value
    )
      return '请先启用所选未准入档案';
    return '';
  });
  const can = (operation: string) =>
    canQuery.value && user.hasPermission('srm:profile:' + operation) && (operation !== 'status' || statusActions.value.length > 0);
  const statusActions = computed(() =>
    [actions.ENABLE, actions.DISABLE, actions.EXIT].filter(
      (item) =>
        user.hasPermission('partner:' + source.value + (item.value === 'ENABLE' ? ':enable' : ':disable')) &&
        user.canEditField(props.archiveType === 1 ? 'partnerSupplier' : 'partnerFactory', 'status')
    )
  );
  function run(action: Action) {
    if (props.disabled || !props.targets.length || !canDetail.value) return;
    if (action === 'CHANGE') {
      if (changeIssue.value || (!can('change') && !(archiveOnly.value && canEditArchive.value))) return;
    } else if (action === 'ADMIT') {
      if (linkIssue.value || !can('admit')) return;
    } else if (
      statusIssue.value ||
      (action === 'ENABLE' && activationIssue.value) ||
      !can('status') ||
      !statusActions.value.some((item) => item.value === action)
    ) return;
    return form.value?.showModal(
      props.archiveType,
      action === 'CHANGE' ? 'DETAIL' : action,
      props.targets.map((row) => row.id),
      action === 'CHANGE' ? props.targets[0] : undefined
    );
  }
</script>
