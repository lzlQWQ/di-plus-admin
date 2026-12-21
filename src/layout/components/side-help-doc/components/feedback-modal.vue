<!--  *  意见反馈提交弹窗  *  * @author lzl  * @date 2026-08-19-->
<template>
  <a-modal :open="visible" title="意见反馈" :closable="false" :maskClosable="true">
    <a-form :labelCol="{ span: 6 }">
      <a-form-item label="我要吐槽/建议：">
        <a-textarea v-model:value="form.feedbackContent" placeholder="请输入让您不满意的点，我们争取做到更好～" :rows="3" />
      </a-form-item>
      <a-form-item label="反馈图片：">
        <Upload
          accept=".jpg,.jpeg,.png,.gif"
          :maxUploadSize="3"
          buttonText="点击上传反馈图片"
          :default-file-list="form.feedbackAttachment || []"
          listType="picture-card"
          @change="changeAttachment"
          :folder="FILE_FOLDER_TYPE_ENUM.FEEDBACK.value"
        />
      </a-form-item>
    </a-form>
    <template #footer> <a-button @click="hide">取消</a-button> <a-button v-if="$privilege('support:feedback:add')" type="primary" @click="submit">提交</a-button> </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { reactive, ref } from 'vue';
  import { Loading } from '/@/components/framework/loading';
  import { feedbackApi } from '/@/api/support/feedback-api';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import Upload from '/@/components/support/file-upload/index.vue';

  const visible = ref(false);
  const formDefault = { feedbackContent: '', feedbackAttachment: '' };
  const form = reactive({ ...formDefault });

  function show() {
    if (!useUserStore().hasPermission('support:feedback:add')) return;
    Object.assign(form, formDefault);
    visible.value = true;
  }

  function hide() {
    visible.value = false;
  }

  async function submit() {
    if (!useUserStore().hasPermission('support:feedback:add')) return;
    try {
      Loading.show();
      if (!form.feedbackContent) {
        message.warn('请填写具体内容');
        return;
      }
      await feedbackApi.create(form);
      message.success('提交成功');
      hide();
    } catch (e) {
      errorReporter.captureError(e);
    } finally {
      Loading.hide();
    }
  }

  function changeAttachment(fileList) {
    form.feedbackAttachment = fileList;
  }

  defineExpose({ show });
</script>
