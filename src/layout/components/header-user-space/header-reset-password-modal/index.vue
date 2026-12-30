<!--  * 修改密码  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    title="修改密码"
    :draft="{ oldPassword: !!form.oldPassword, newPassword: !!form.newPassword, confirmPwd: !!form.confirmPwd }"
    save-label="修改密码"
    :save-changes="updatePwd"
    show-ok
    ok-text="确认"
    :busy="saving"
    @ok="updatePwd"
    @close="cancelModal"
  >
    <a-form ref="formRef" :disabled="saving" :model="form" :rules="rules" :label-col="{ span: 5 }">
      <a-form-item label="原密码" name="oldPassword">
        <a-input v-model:value.trim="form.oldPassword" type="password" placeholder="请输入原密码" />
      </a-form-item>
      <a-form-item label="新密码" name="newPassword" :help="tips">
        <a-input v-model:value.trim="form.newPassword" type="password" placeholder="请输入新密码" />
      </a-form-item>
      <a-form-item label="确认密码" name="confirmPwd" :help="tips">
        <a-input v-model:value.trim="form.confirmPwd" type="password" placeholder="请输入确认密码" />
      </a-form-item>
    </a-form>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { nextTick, onBeforeUnmount, ref, reactive } from 'vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { message } from 'ant-design-vue';
  import { userApi } from '/@/api/system/user-api';
  import { Loading } from '/@/components/framework/loading';
  import { errorReporter } from '/@/lib/error-reporter';
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const visible = ref(false);
  const formRef = ref();
  const tips = '密码必须为长度8-20位且包含大小写字母、数字、特殊符号三种及以上组合'; //校验规则
  const reg = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[a-zA-Z\d]{8,20}$/;
  const rules = {
    oldPassword: [{ required: true, message: '请输入原密码' }],
    newPassword: [{ type: 'string', pattern: reg, message: '密码格式错误' }],
    confirmPwd: [{ type: 'string', pattern: reg, message: '请输入确认密码' }],
  };
  const formDefault = { oldPassword: '', newPassword: '', confirmPwd: undefined as string | undefined };
  let form = reactive({ ...formDefault });
  async function updatePwd() {
    if (saving.value || !visible.value) return false;
    const session = captureSession();
    saving.value = true;
    try {
      await formRef.value.validate();
      if (!isCurrentSession(session) || !visible.value) return false;
      if (form.newPassword !== form.confirmPwd) {
        message.error('新密码与确认密码不一致');
        return;
      }
      Loading.show();
      try {
        await userApi.updatePassword(form);
        clearPasswords();
        if (!isCurrentSession(session) || !visible.value) return false;
        message.success('修改成功');
        await nextTick();
        panel.value?.resetChanges?.();
      } catch (error) {
        clearPasswords();
        errorReporter.captureError(error);
        return false;
      } finally {
        Loading.hide();
      }
    } catch {
      message.error('请检查密码填写是否正确');
    } finally {
      saving.value = false;
    }
  }
  function showModal() {
    if (saving.value || visible.value) return;
    clearPasswords();
    visible.value = true;
  }
  function clearPasswords() {
    Object.assign(form, formDefault);
    formRef.value?.clearValidate();
  }
  function cancelModal() {
    clearPasswords();
    visible.value = false;
  }
  onBeforeUnmount(cancelModal);
  defineExpose({ showModal });
  const saving = ref(false);
</script>
