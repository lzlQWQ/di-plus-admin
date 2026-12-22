<!--  * 修改密码  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel :open="visible" title="修改密码" show-ok ok-text="确认" :busy="saving" @ok="updatePwd" @close="cancelModal">
    <a-form ref="formRef" :model="form" :rules="rules" :label-col="{ span: 5 }">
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
  import { ref, reactive } from 'vue';
  import { message } from 'ant-design-vue';
  import { userApi } from '/@/api/system/user-api';
  import { Loading } from '/@/components/framework/loading';
  import { errorReporter } from '/@/lib/error-reporter';
  const visible = ref(false);
const formRef = ref();
const tips = '密码必须为长度8-20位且包含大小写字母、数字、特殊符号三种及以上组合'; //校验规则
  const reg = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[a-zA-Z\d]{8,20}$/;
  const rules = {
    oldPassword: [{ required: true, message: '请输入原密码' }],
    newPassword: [{ type: 'string', pattern: reg, message: '密码格式错误' }],
    confirmPwd: [{ type: 'string', pattern: reg, message: '请输入确认密码' }],
  };
  const formDefault = { oldPassword: '', newPassword: '' };
  let form = reactive({ ...formDefault });
async function updatePwd() {
    formRef.value
      .validate()
      .then(
async () => {
        if (form.newPassword != form.confirmPwd) {
          message.error('新密码与确认密码不一致');
          return;
        }
        if (saving.value) return;
          saving.value = true;
          Loading.show();
        try {
          await userApi.updatePassword(form);
          message.success('修改成功');
          visible.value = false;
        } catch (error) {
          errorReporter.captureError(error);
        } finally {
          saving.value = false;
          Loading.hide();
        }
      })
      .catch((error) => {
        console.log('error', error);
        message.error('参数验证错误，请仔细填写表单数据!');
      });
  }
function showModal() {
    visible.value = true;
    form.oldPassword = '';
    form.newPassword = '';
    form.confirmPwd = '';
  }
function cancelModal() {
    visible.value = false;
  }
defineExpose({ showModal });
  const saving=ref(false);
</script>
