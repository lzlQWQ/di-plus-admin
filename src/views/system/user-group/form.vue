<!--
  * 系统管理 - 用户分组新增/编辑表单抽屉
  *
  * @author lzl
  * @date 2026-12-09
-->
<template>
  <RecordPanel
    ref="panel"
    :draft="form"
    :save-changes="writable ? onSubmit : undefined"
    :title="form.id ? '用户分组详情' : '新建用户分组'"
    :navigation="form.id && !createdHere ? navigation : undefined"
    :open="visible"
    :busy="saving || memberBusy"
    :dirty="dirty"
    @close="onClose"
  >
    <a-alert v-if="blocked" type="warning" show-icon :message="savedNotice || '保存未确认，请先核对列表，再关闭此窗口重新打开。'" />
    <RecordSection title="基本信息" :hint="record?.createTime ? '创建于 ' + record.createTime : undefined">
      <a-form ref="formRef" :disabled="!writable || saving || memberBusy" :model="form" :rules="rules" layout="vertical">
        <a-row :gutter="16">
          <a-col :xs="24" :md="8">
            <a-form-item label="分组名称" name="groupName">
              <a-input
                :disabled="!writable || saving || memberBusy"
                v-model:value="form.groupName"
                :maxlength="50"
                placeholder="请输入分组名称（全局唯一）"
              />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :md="8">
            <a-form-item label="排序" name="sortOrder" extra="数值越小越靠前">
              <a-input-number
                :disabled="!writable || saving || memberBusy"
                v-model:value="form.sortOrder"
                :min="0"
                :max="999999"
                :precision="0"
                style="width: 100%"
              />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :md="8">
            <a-form-item label="状态" name="status" data-change-field="status">
              <EnumRadio :disabled="!writable || saving || memberBusy" v-model:value="form.status" enum-name="USER_GROUP_STATUS_ENUM" />
            </a-form-item>
          </a-col>
          <a-col :xs="24">
            <a-form-item label="备注" name="remark">
              <a-textarea
                :disabled="!writable || saving || memberBusy"
                v-model:value="form.remark"
                :auto-size="{ minRows: 1, maxRows: 3 }"
                :maxlength="200"
                show-count
                placeholder="请输入分组用途说明（选填）"
              />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item v-if="record && !canManage" label="成员数">{{ record.memberCount ?? '—' }}</a-form-item>
      </a-form>
    </RecordSection>
    <RecordSection v-if="canManage" title="分组成员" child :hint="record ? '添加或移出成员后立即生效' : '保存分组后即可维护成员'">
      <GroupMemberList v-if="visible && record" :key="record.id" ref="members" :group="record" :locked="saving" @reload-list="emit('reloadList')" />
    </RecordSection>
    <template #footer="{ close }">
      <a-space wrap>
        <a-button :disabled="saving || memberBusy" @click="close">{{ writable ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="writable"
          v-privilege="submitPermission"
          :type="canContinue ? 'default' : 'primary'"
          :loading="saving"
          :disabled="saving || memberBusy"
          @click="onSubmit()"
          >保存</a-button
        >
        <a-button v-if="canContinue" type="primary" :loading="saving" @click="onSubmit(true)">保存并维护成员</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import GroupMemberList from './components/group-member-list.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  defineProps<{ navigation?: RecordNavigation }>();
  import { usePanelDraft } from '/@/views/system/use-panel-draft';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { computed, nextTick, reactive, ref } from 'vue';
  import { message, type FormInstance } from 'ant-design-vue';
  import type { Rule } from 'ant-design-vue/es/form';
  import { userGroupApi } from '/@/api/system/user-group/user-group-api';
  import type { UserGroupVO } from '/@/api/system/user-group/user-group-model';
  import EnumRadio from '/@/components/framework/enum-radio/index.vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { USER_GROUP_STATUS } from '/@/constants/system/user-group-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  interface UserGroupFormState {
    id?: Id;
    groupName: string;
    sortOrder: number | null;
    status: number;
    remark: string;
  }

  const userStore = useUserStore();
  const emit = defineEmits<{ reloadList: [] }>();

  const visible = ref(false);
  const saving = ref(false);
  const members = ref<InstanceType<typeof GroupMemberList>>();
  const memberBusy = computed(() => !!members.value?.busy);
  const canManage = computed(() => userStore.hasPermission('system:userGroup:query') && userStore.hasPermission('system:userGroup:member'));
  const record = ref<UserGroupVO>();
  const formRef = ref<FormInstance>();

  function createDefaultForm(): UserGroupFormState {
    return {
      id: undefined,
      groupName: '',
      sortOrder: 0,
      status: USER_GROUP_STATUS.ENABLED,
      remark: '',
    };
  }

  const form = reactive<UserGroupFormState>(createDefaultForm());
  const { panel, dirty, markSaved, blocked, requestClose, beginSave, guardFailure, savedNotice } = usePanelDraft(form, visible, saving);
  const writable = computed(() => !blocked.value && userStore.hasPermission(form.id ? 'system:userGroup:update' : 'system:userGroup:add'));
  const createdHere = ref(false);
  const canContinue = computed(() => !form.id && writable.value && canManage.value);
  const isEdit = computed(() => Boolean(form.id));
  const submitPermission = computed(() => (isEdit.value ? 'system:userGroup:update' : 'system:userGroup:add'));

  const rules: Record<string, Rule[]> = {
    groupName: [
      { required: true, whitespace: true, message: '请输入分组名称' },
      { max: 50, message: '分组名称不能超过 50 个字符' },
    ],
    sortOrder: [{ required: true, type: 'integer', min: 0, max: 999999, message: '请输入 0—999999 的整数排序' }],
    status: [{ required: true, message: '请选择状态' }],
    remark: [{ max: 200, message: '备注不能超过 200 个字符' }],
  };

  async function showModal(row?: UserGroupVO) {
    if (visible.value && !(await requestClose())) return;
    createdHere.value = false;
    fill(row);
    markSaved();
    visible.value = true;
    void nextTick(() => formRef.value?.clearValidate());
  }
  function fill(row?: UserGroupVO) {
    record.value = row;
    Object.assign(form, createDefaultForm());
    if (row) {
      form.id = row.id;
      form.groupName = row.groupName;
      form.sortOrder = row.sortOrder ?? 0;
      form.status = row.status;
      form.remark = row.remark || '';
    }
  }

  function onClose() {
    if (saving.value) return;
    visible.value = false;
  }

  /** 校验前置位 saving 消除异步连点窗口，finally 中无条件复位。 */
  async function onSubmit(keepOpen = false) {
    if (memberBusy.value || !writable.value || saving.value || !userStore.hasPermission(submitPermission.value)) return;
    const state = beginSave();
    saving.value = true;
    try {
      form.groupName = form.groupName.trim();
      try {
        await formRef.value?.validateFields();
      } catch {
        return;
      }
      if (!writable.value || !state.current()) return false;
      const input = { groupName: form.groupName, sortOrder: form.sortOrder ?? 0, status: form.status, remark: form.remark.trim() || undefined };
      const oldId = form.id;
      const result = oldId ? await userGroupApi.update({ ...input, id: oldId }) : await userGroupApi.create(input);
      if (!state.current()) return false;
      const id = oldId ?? result?.data;
      message.success(oldId ? '保存成功' : '新建成功');
      emit('reloadList');
      if (!oldId) createdHere.value = true;
      const ok = await state.accept(async () => {
        if (!id) return;
        const { data } = await userGroupApi.queryPage({ groupName: input.groupName, pageNum: 1, pageSize: PAGE_SIZE });
        return data.list.find((group) => group.id === id);
      }, fill, () => userStore.hasPermission('system:userGroup:query'));
      if (ok && keepOpen && canManage.value) members.value?.$el?.scrollIntoView?.({ block: 'nearest' });
      return ok;
    } catch (error) {
      if (!state.current()) return false;
      guardFailure(error);
      errorReporter.captureError(error);
    } finally {
      saving.value = false;
    }
  }

  defineExpose({ memberBusy, visible, requestClose, showModal });
</script>
