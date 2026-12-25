<!--  *  意见反馈提交弹窗  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    :open="visible"
    title="意见反馈"
    :draft="form"
    save-label="提交反馈"
    :save-changes="user.hasPermission('support:feedback:add') ? submit : undefined"
    :busy="saving"
    @close="hide"
  >
    <a-form :labelCol="{ span: 6 }">
      <a-form-item label="我要吐槽/建议：" data-change-field="feedbackContent">
        <a-textarea v-model:value="form.feedbackContent" placeholder="请输入让您不满意的点，我们争取做到更好～" :rows="3" />
      </a-form-item>
      <a-form-item label="反馈图片：" data-change-field="feedbackAttachment">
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
    <template #footer="{ close: requestClose }">
      <a-button @click="requestClose()">取消</a-button>
      <a-button v-if="user.hasPermission('support:feedback:add')" type="primary" @click="submit">提交</a-button>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { reactive, ref } from 'vue';
  import { Loading } from '/@/components/framework/loading';
  import { feedbackApi } from '/@/api/support/feedback-api';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import Upload from '/@/components/support/file-upload/index.vue';

  const user = useUserStore();
  const visible = ref(false);
  const formDefault = { feedbackContent: '', feedbackAttachment: '' as '' | UploadPreviewFile[] };
  const form = reactive({ ...formDefault });

  function show() {
    if (!user.hasPermission('support:feedback:add')) return;
    Object.assign(form, formDefault);
    visible.value = true;
  }

  function hide() {
    visible.value = false;
  }

  async function submit() {
    if (!user.hasPermission('support:feedback:add')) return;
    if (saving.value) return;
    try {
      saving.value = true;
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
      saving.value = false;
      Loading.hide();
    }
  }

  function changeAttachment(fileList: UploadPreviewFile[]) {
    form.feedbackAttachment = fileList;
  }

  defineExpose({ show });
  const saving = ref(false);
</script>
