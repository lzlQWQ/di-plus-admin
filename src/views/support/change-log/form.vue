<!--  * 系统更新日志  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel :busy="submitting" :title="form.id ? '编辑' : '添加'" :open="visibleFlag" @close="onClose">
    <a-form ref="formRef" :model="form" :rules="rules" :label-col="{ span: 5 }">
      <a-form-item label="版本" name="updateVersion">
        <a-input style="width: 100%" v-model:value="form.updateVersion" placeholder="版本" />
      </a-form-item>
      <a-form-item label="更新类型" name="type">
        <EnumSelect width="100%" v-model:value="form.type" enumName="CHANGE_LOG_TYPE_ENUM" placeholder="更新类型" />
      </a-form-item>
      <a-form-item label="发布人" name="publishAuthor">
        <a-input style="width: 100%" v-model:value="form.publishAuthor" placeholder="发布人" />
      </a-form-item>
      <a-form-item label="发布日期" name="publicDate">
        <a-date-picker valueFormat="YYYY-MM-DD" v-model:value="form.publicDate" style="width: 100%" placeholder="发布日期" />
      </a-form-item>
      <a-form-item label="跳转链接" name="link"> <a-input style="width: 100%" v-model:value="form.link" placeholder="跳转链接" /> </a-form-item>
      <a-form-item label="更新内容" name="content">
        <a-textarea style="width: 100%" :rows="15" v-model:value="form.content" placeholder="更新内容" />
      </a-form-item>
    </a-form>
    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button @click="requestClose">取消</a-button>
        <a-button
          v-if="$privilege(form.id ? 'support:changeLog:update' : 'support:changeLog:add')"
          type="primary"
          :loading="submitting"
          @click="submitOnce"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { reactive, ref, nextTick } from 'vue';
  import _ from 'lodash';
  import { message } from 'ant-design-vue';
  import { Loading } from '/@/components/framework/loading';
  import { changeLogApi } from '/@/api/support/change-log-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import EnumSelect from '/@/components/framework/enum-select/index.vue'; // ------------------------ 事件 ------------------------
  const emits = defineEmits(['reloadList']); // ------------------------ 显示与隐藏 ------------------------
  // 是否显示
  const visibleFlag = ref(false);
  function show(rowData) {
    if (visibleFlag.value) {
      message.warning('请先完成或关闭当前表单');
      return;
    }
    Object.assign(form, formDefault);
    if (rowData && !_.isEmpty(rowData)) {
      Object.assign(form, rowData);
    }
    visibleFlag.value = true;
    nextTick(() => {
      formRef.value.clearValidate();
    });
  }
  function onClose() {
    Object.assign(form, formDefault);
    visibleFlag.value = false;
  } // ------------------------ 表单 ------------------------
  // 组件ref
  const formRef = ref();
  const formDefault = {
    id: undefined,
    updateVersion: undefined, //版本
    type: undefined, //更新类型:[1:特大版本功能更新;2:功能更新;3:bug修复]
    publishAuthor: undefined, //发布人
    publicDate: undefined, //发布日期
    content: undefined, //更新内容
    link: undefined, //跳转链接
  };
  let form = reactive({ ...formDefault });
  const rules = {
    updateVersion: [{ required: true, message: '版本 必填' }],
    type: [{ required: true, message: '更新类型:[1:特大版本功能更新;2:功能更新;3:bug修复] 必填' }],
    publishAuthor: [{ required: true, message: '发布人 必填' }],
    publicDate: [{ required: true, message: '发布日期 必填' }],
    content: [{ required: true, message: '更新内容 必填' }],
  }; // 点击确定，验证表单
  async function onSubmit() {
    if (!useUserStore().hasPermission(form.id ? 'support:changeLog:update' : 'support:changeLog:add')) return;
    try {
      await formRef.value.validateFields();
      await save();
    } catch {
      message.error('参数验证错误，请仔细填写表单数据!');
    }
  } // 新建、编辑API
  async function save() {
    if (!useUserStore().hasPermission(form.id ? 'support:changeLog:update' : 'support:changeLog:add')) return;
    Loading.show();
    try {
      if (form.id) {
        await changeLogApi.update(form);
      } else {
        await changeLogApi.add(form);
      }
      message.success('操作成功');
      emits('reloadList');
      onClose();
    } catch (err) {
      errorReporter.captureError(err);
    } finally {
      Loading.hide();
    }
  }
  defineExpose({ show });
  const submitting = ref(false);
  async function submitOnce() {
    if (submitting.value || !visibleFlag.value) return;
    submitting.value = true;
    try {
      await onSubmit();
    } finally {
      submitting.value = false;
    }
  }
</script>
