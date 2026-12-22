<!--  * 字典表单 弹窗  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel :busy="submitting" :open="visible" :title="form.id ? '编辑字典' : '添加字典'" @cancel="onClose">
    <br />
    <a-form ref="formRef" :model="form" :rules="rules" :label-col="{ span: 5 }" :wrapper-col="{ span: 19 }">
      <a-form-item label="字典编码" name="dictCode"> <a-input v-model:value="form.dictCode" placeholder="请输入编码" /> </a-form-item>
      <a-form-item label="字典名称" name="dictName"> <a-input v-model:value="form.dictName" placeholder="请输入名称" /> </a-form-item>
      <a-form-item label="备注" name="remark">
        <a-textarea v-model:value="form.remark" style="width: 100%; height: 100px; outline: none" />
      </a-form-item>
    </a-form>

    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button @click="requestClose">取消</a-button>
        <a-button v-if="$privilege(form.id ? 'support:dict:update' : 'support:dict:add')" type="primary" :loading="submitting" @click="submitOnce"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { ref, reactive } from 'vue';
  import { message } from 'ant-design-vue';
  import { Loading } from '/@/components/framework/loading';
  import { dictApi } from '/@/api/support/dict-api';
  import { errorReporter } from '/@/lib/error-reporter'; // emit
  const emit = defineEmits(['reloadList']); //  组件
  const formRef = ref();
  const formDefault = { id: undefined, dictCode: '', dictName: '', remark: '' };
  let form = reactive({ ...formDefault });
  const rules = { dictCode: [{ required: true, message: '请输入编码' }], dictName: [{ required: true, message: '请输入名称' }] }; // 是否展示
  const visible = ref(false);
  function showModal(rowData) {
    if (visible.value) {
      message.warning('请先完成或关闭当前表单');
      return;
    }
    Object.assign(form, formDefault);
    if (rowData) {
      Object.assign(form, rowData);
    }
    visible.value = true;
  }
  function onClose() {
    Object.assign(form, formDefault);
    visible.value = false;
  }
  function onSubmit() {
    if (!useUserStore().hasPermission(form.id ? 'support:dict:update' : 'support:dict:add')) return;
    return formRef.value
      .validate()
      .then(async () => {
        if (!useUserStore().hasPermission(form.id ? 'support:dict:update' : 'support:dict:add')) return;
        Loading.show();
        try {
          if (form.id) {
            await dictApi.update(form);
          } else {
            await dictApi.create(form);
          }
          message.success(`${form.dictName ? '修改' : '添加'}成功`);
          emit('reloadList');
          onClose();
        } catch (error) {
          errorReporter.captureError(error);
        } finally {
          Loading.hide();
        }
      })
      .catch((error) => {
        message.error('参数验证错误，请仔细填写表单数据!');
      });
  } // ----------------------- 以下是暴露的方法内容 ------------------------
  defineExpose({ showModal });
  const submitting = ref(false);
  async function submitOnce() {
    if (submitting.value || !visible.value) return;
    submitting.value = true;
    try {
      await onSubmit();
    } finally {
      submitting.value = false;
    }
  }
</script>
