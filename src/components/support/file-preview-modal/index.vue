<!-- 文件预览，受控内容每次重新读取，关闭和切换时释放Blob地址。 -->
<template>
  <RecordPanel v-if="contentReader && fileType === 'pdf' && visible" :open="visible" :title="title" :dirty="false" @close="close">
    <a-spin :spinning="loading">
      <iframe v-if="previewUrl" :src="previewUrl" title="PDF附件预览" style="width: 100%; height: 75vh; border: 0" />
    </a-spin>
  </RecordPanel>
  <!-- 预览浮层由 Ant 挂到页面上，隐藏整个触发器，避免空包装元素挤占表格或表单行高。 -->
  <a-image v-else :wrapper-style="{ display: 'none' }" :preview="{ visible, onVisibleChange: setVisible }" :src="previewUrl" />
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { onBeforeUnmount, ref, watch } from 'vue';
  import { fileApi } from '/@/api/support/file-api';
  import { errorReporter } from '/@/lib/error-reporter';
  import { getPreviewFileType, isImagePreview, resolveUploadPreviewUrl, useImagePreviewEscape, type UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  const props = defineProps<{ contentReader?: (file: UploadPreviewFile) => Promise<Blob> }>();
  const visible = ref(false);
  const loading = ref(false);
  const previewUrl = ref('');
  const title = ref('附件预览');
  const fileType = ref('');
  useImagePreviewEscape(() => visible.value && isImagePreview(fileType.value), close);
  // 请求序号阻止关闭或切换后，旧异步内容重新出现。
  let sequence = 0;
  let ownedUrl = '';
  function release() {
    if (ownedUrl) URL.revokeObjectURL(ownedUrl);
    ownedUrl = '';
    previewUrl.value = '';
  }
  function close() {
    sequence++;
    visible.value = false;
    loading.value = false;
    release();
  }
  function setVisible(value: boolean) { if (!value) close(); }
  async function showPreview(file: UploadPreviewFile) {
    const current = ++sequence;
    release();
    title.value = file.fileName || file.name || '附件预览';
    fileType.value = getPreviewFileType(file);
    visible.value = false;
    try {
      if (props.contentReader) {
        visible.value = fileType.value === 'pdf';
        loading.value = true;
        const blob = await props.contentReader(file);
        if (current !== sequence) return;
        if (!isImagePreview(fileType.value) && fileType.value !== 'pdf' && blob.type) fileType.value = getPreviewFileType({ type: blob.type });
        if (!isImagePreview(fileType.value) && fileType.value !== 'pdf') throw new Error('此文件类型不支持预览');
        ownedUrl = URL.createObjectURL(blob);
        previewUrl.value = ownedUrl;
        visible.value = true;
      } else if (isImagePreview(fileType.value)) {
        const url = await resolveUploadPreviewUrl(file, fileApi.queryUrl);
        if (current !== sequence) return;
        previewUrl.value = url;
        visible.value = true;
      } else if (file.fileKey) {
        await fileApi.download(file.fileKey);
      }
    } catch (error) {
      if (current === sequence) {
        close();
        errorReporter.captureError(error);
      }
    } finally {
      if (current === sequence) loading.value = false;
    }
  }
  watch(() => props.contentReader, close);
  onBeforeUnmount(close);
  defineExpose({ showPreview, close });
</script>
