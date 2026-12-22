<!-- 公共文件预览，访问时按稳定对象键刷新链接。外部PDF预览扩展：@author wwm @date 2026-11-12 -->
<template>
  <div>
    <FilePreviewModal v-if="contentReader" ref="controlledPreview" :content-reader="contentReader" />
    <template v-if="type === 'text' || contentReader">
      <a v-for="(item, index) in files" :key="index" @click.stop="preview(item)" @dblclick.stop>
        {{ label || item.fileName }} <span v-if="index !== files.length - 1" v-html="separator"></span>
      </a>
    </template>
    <a-image-preview-group v-if="!contentReader" :preview="{ visible, onVisibleChange: setVisible, current: previewCurrent }">
      <!-- 文本模式保留预览组用于点击放大，整组退出排版，不留下行内占位。 -->
      <div v-show="type !== 'text'" class="file-thumbnails" @click.stop @dblclick.stop>
        <a-image
          v-for="(item, index) in imageFiles"
          :key="item.fileKey || index"
          loading="lazy"
          :alt="item.fileName || '图片'"
          :src="accessUrls[item.fileKey || ''] || item.fileUrl || item.url"
          :style="{ display: 'block', width: '100%', height: '100%', padding: '2px', objectFit: 'contain', boxSizing: 'border-box' }"
          :width="width"
          @click="preview(item)"
        >
          <template #previewMask>
            <span class="preview-icon" aria-label="放大预览" title="放大预览"><EyeOutlined /></span>
          </template>
        </a-image>
      </div>
    </a-image-preview-group>
  </div>
</template>
<script setup lang="ts">
  import { computed, nextTick, ref } from 'vue';
  import { EyeOutlined } from '@ant-design/icons-vue';
  import FilePreviewModal from '/@/components/support/file-preview-modal/index.vue';
  import { fileApi } from '/@/api/support/file-api';
  import {
    getPreviewFileType,
    getPreviewUrl,
    isImagePreview,
    normalizePreviewFiles,
    resolveUploadPreviewUrl,
    useImagePreviewEscape,
    type UploadPreviewFile,
  } from '/@/components/support/file-upload/file-preview';
  import { errorReporter } from '/@/lib/error-reporter';

  const props = withDefaults(
    defineProps<{ fileList?: UploadPreviewFile[] | null; type?: string; width?: number; separator?: string; label?: string; contentReader?: (file: UploadPreviewFile) => Promise<Blob> }>(),
    {
      fileList: () => [],
      type: 'text',
      width: 100,
      separator: '，',
    }
  );
  const controlledPreview = ref();
  const visible = ref(false);
  useImagePreviewEscape(() => visible.value, () => setVisible(false));
  const previewCurrent = ref(0);
  const accessUrls = ref<Record<string, string>>({});
  const files = computed(() => normalizePreviewFiles(props.fileList));
  const imageFiles = computed(() => files.value.filter((file) => isImagePreview(getPreviewFileType(file))));

  /** 只在访问时刷新签发地址，WebP 与其他图片共用已有格式判定。 */
  async function preview(file: UploadPreviewFile) {
    try {
      if (props.contentReader) {
        await controlledPreview.value.showPreview(file);
        return;
      }
      if (getPreviewFileType(file) === 'pdf' && !file.fileKey) {
        // 外部PDF已有完整地址，在点击事件内直接打开新标签页，避免内嵌预览失败和异步弹窗拦截。
        const url = getPreviewUrl(file);
        if (!/^https?:\/\//i.test(url)) throw new Error('PDF访问地址不可用');
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }
      if (!isImagePreview(getPreviewFileType(file))) {
        if (file.fileKey) await fileApi.download(file.fileKey);
        return;
      }
      const url = await resolveUploadPreviewUrl(file, fileApi.queryUrl);
      if (file.fileKey) accessUrls.value[file.fileKey] = url;
      previewCurrent.value = imageFiles.value.indexOf(file);
      await nextTick();
      visible.value = true;
    } catch (error) {
      errorReporter.captureError(error);
    }
  }

  function setVisible(value: boolean) {
    if (!value) visible.value = false;
  }
</script>
<style scoped lang="less">
  .file-thumbnails {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    line-height: 0;
    // 缩略图和悬停层共用一个方形容器，列宽小于图片宽度时等比缩小。
    :deep(.ant-image) {
      display: block;
      min-width: 0;
      max-width: 100%;
      aspect-ratio: 1;
      border-radius: 5px;
      overflow: hidden;
    }
    .preview-icon {
      display: grid;
      place-items: center;
      font-size: 17px;
    }
  }
</style>
