<!--  *  意见反馈提交弹窗  *  * @author lzl  * @date 2026-08-19-->
<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    title="意见反馈"
    :draft="form"
    save-label="提交反馈"
    :save-changes="!result && user.hasPermission('support:feedback:add') ? submit : undefined"
    :busy="saving"
    @close="hide"
  >
    <a-alert v-if="result === 'sent'" type="success" show-icon message="反馈已提交。可在此核对内容，关闭后可提交新反馈。" />
    <a-alert v-if="result === 'unknown'" type="warning" show-icon message="反馈提交结果未确认，请先核对，避免重复提交。" />
    <a-form :disabled="saving || !!result" :labelCol="{ span: 6 }">
      <a-form-item label="我要吐槽/建议：" data-change-field="feedbackContent">
        <a-textarea v-model:value="form.feedbackContent" placeholder="请输入让您不满意的点，我们争取做到更好～" :rows="3" />
      </a-form-item>
      <a-form-item label="反馈图片：" data-change-field="feedbackAttachment">
        <Upload
          :disabled="saving || !!result"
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
      <a-button :disabled="saving" @click="requestClose()">{{ result ? '关闭' : '取消' }}</a-button>
      <a-button v-if="!result && user.hasPermission('support:feedback:add')" type="primary" :loading="saving" @click="submit">提交</a-button>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { nextTick, onBeforeUnmount, reactive, ref } from 'vue';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { Loading } from '/@/components/framework/loading';
  import { feedbackApi } from '/@/api/support/feedback-api';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import Upload from '/@/components/support/file-upload/index.vue';

  const user = useUserStore();
  const visible = ref(false);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const result = ref<'sent' | 'unknown'>();
  let sequence = 0;
  onBeforeUnmount(() => ++sequence);
  const formDefault = { feedbackContent: '', feedbackAttachment: '' as '' | UploadPreviewFile[] };
  const form = reactive({ ...formDefault });

  function show() {
    if (visible.value || saving.value || !user.hasPermission('support:feedback:add')) return;
    result.value = undefined;
    Object.assign(form, formDefault);
    visible.value = true;
  }

  function hide() {
    ++sequence;
    visible.value = false;
    Object.assign(form, formDefault);
  }

  async function submit() {
    if (!user.hasPermission('support:feedback:add')) return;
    if (saving.value || result.value || !visible.value) return false;
    const request = ++sequence;
    const snapshot = captureSession(user.getToken);
    const current = () => visible.value && request === sequence && isCurrentSession(snapshot, user.getToken);
    try {
      saving.value = true;
      Loading.show();
      if (!form.feedbackContent) {
        message.warn('请填写具体内容');
        return;
      }
      await feedbackApi.create(form);
      if (!current()) return false;
      result.value = 'sent';
      message.success('提交成功');
      await nextTick();
      if (current()) panel.value?.resetChanges?.();
    } catch (e) {
      if (!current()) return false;
      const { code } = readSaveFailure(e);
      if (code == null || code === 30004 || code === 30009) result.value = 'unknown';
      errorReporter.captureError(e);
      return false;
    } finally {
      saving.value = false;
      Loading.hide();
    }
  }

  function changeAttachment(fileList: UploadPreviewFile[]) {
    if (visible.value && !saving.value && !result.value) form.feedbackAttachment = fileList;
  }

  defineExpose({ show });
  const saving = ref(false);
</script>
