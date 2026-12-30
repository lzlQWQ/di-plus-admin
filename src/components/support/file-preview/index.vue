<!-- 公共文件预览，访问时按稳定对象键刷新链接。外部PDF预览扩展：@author wwm @date 2026-11-12 -->
<template>
  <div>
    <FilePreviewModal v-if="contentReader" ref="controlledPreview" :content-reader="contentReader" />
    <template v-if="type === 'text' || contentReader">
      <a v-for="(item, index) in files" :key="index" @click.stop="preview(item)" @dblclick.stop>
        {{ label || item.fileName }} <span v-if="index !== files.length - 1" v-html="separator"></span>
      </a>
    </template>
    <a-image-preview-group v-if="!contentReader" :key="groupVersion" :preview="{ visible, onVisibleChange: setVisible, current: previewCurrent }">
      <!-- 文本模式保留预览组用于点击放大，整组退出排版，不留下行内占位。 -->
      <div v-show="type !== 'text'" class="file-thumbnails" @click.stop @dblclick.stop>
        <template v-for="(item, index) in imageFiles" :key="item.fileKey || item.id || index">
          <a-image
            v-if="imageUrl(item)"
            loading="lazy"
            :alt="item.fileName || '图片'"
            :src="imageUrl(item)"
            :style="{ display: 'block', width: '100%', height: '100%', padding: '2px', objectFit: 'contain', boxSizing: 'border-box' }"
            :width="width"
            @click="preview(item, $event)"
            @error="imageFailed(item)"
          >
            <template #previewMask>
              <button
                :ref="(element: unknown) => rememberTrigger(item, element)"
                type="button"
                class="preview-icon"
                :aria-label="'放大预览' + (item.fileName || label || ('图片 ' + (index + 1)))"
                title="放大预览"
                @click.stop="preview(item, $event)"
                @dblclick.stop
              >
                <EyeOutlined />
              </button>
            </template>
          </a-image>
          <button
            v-else
            type="button"
            class="missing-image"
            :style="{ width: width + 'px' }"
            :disabled="!item.fileKey"
            :title="item.fileKey ? '图片不可用，点击重试' : '图片不可用'"
            :aria-label="item.fileKey ? '图片不可用，点击重试' : '图片不可用'"
            @click="preview(item, $event)"
          >
            <PictureOutlined />
          </button>
        </template>
      </div>
    </a-image-preview-group>
  </div>
</template>
<script setup lang="ts">
  import { computed, nextTick, ref, shallowReactive } from 'vue';
  import { EyeOutlined, PictureOutlined } from '@ant-design/icons-vue';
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
  const groupVersion = ref(0);
  let previewRequest = 0;
  const triggers = new WeakMap<UploadPreviewFile, HTMLButtonElement>();
  function rememberTrigger(file: UploadPreviewFile, element: unknown) {
    if (typeof HTMLButtonElement !== 'undefined' && element instanceof HTMLButtonElement) triggers.set(file, element);
    else triggers.delete(file);
  }
  // 与当前附件对象及来源绑定，行复用、换图后不沿用其他记录的失败状态或临时链接。
  const accessUrls = shallowReactive(new WeakMap<UploadPreviewFile, { key?: string; original: string; url: string }>());
  const files = computed(() => normalizePreviewFiles(props.fileList));
  const imageFiles = computed(() => files.value.filter((file) => isImagePreview(getPreviewFileType(file))));
  const availableImages = computed(() => imageFiles.value.filter(imageUrl));

  function thumbnail(file: UploadPreviewFile) {
    return file.fileUrl || file.url || file.preview || '';
  }

  function imageUrl(file: UploadPreviewFile) {
    const entry = accessUrls.get(file);
    const original = thumbnail(file);
    return entry && entry.key === file.fileKey && entry.original === original ? entry.url : original;
  }

  function imageFailed(file: UploadPreviewFile) {
    // 缺图退出预览组，保留原文件及其业务关联，不自动尝试其他地址。
    const current = availableImages.value[previewCurrent.value];
    accessUrls.set(file, { key: file.fileKey, original: thumbnail(file), url: '' });
    if (!current || current === file) visible.value = false;
    else previewCurrent.value = availableImages.value.indexOf(current);
  }

  /** 只在访问时刷新签发地址，WebP 与其他图片共用已有格式判定。 */
  async function preview(file: UploadPreviewFile, event?: MouseEvent) {
    if (visible.value || (event && event.detail > 1)) return;
    const request = ++previewRequest;
    const key = file.fileKey;
    const original = thumbnail(file);
    const isCurrent = () =>
      request === previewRequest && !props.contentReader && files.value.includes(file) && key === file.fileKey && original === thumbnail(file);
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
      if (!key && !imageUrl(file)) return;
      // 缺图重试和签名刷新都只接受本次授权结果，拒绝或空链接不得复用失效地址。
      const url = await resolveUploadPreviewUrl(key ? { fileKey: key } : file, fileApi.queryUrl);
      if (!isCurrent()) return;
      if (!url) {
        imageFailed(file);
        return;
      }
      // 地址变化会让预览组在末尾重新登记图片，按原顺序重建后再计算索引。
      if (url !== imageUrl(file)) {
        accessUrls.set(file, { key, original, url });
        groupVersion.value++;
      }
      previewCurrent.value = availableImages.value.indexOf(file);
      await nextTick();
      if (isCurrent() && availableImages.value[previewCurrent.value] === file) {
        // 换签和重试会重建缩略图，在打开前让弹层记住新的回焦按钮。
        if (props.type !== 'text') triggers.get(file)?.focus({ preventScroll: true });
        visible.value = true;
      }
    } catch (error) {
      if (isCurrent() && isImagePreview(getPreviewFileType(file))) imageFailed(file);
      errorReporter.captureError(error);
    }
  }

  function setVisible(value: boolean) {
    if (!value) {
      previewRequest++;
      visible.value = false;
    }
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
    :deep(.ant-image-mask:focus-within) {
      opacity: 1;
    }
    .preview-icon {
      display: grid;
      place-items: center;
      width: 100%;
      height: 100%;
      padding: 0;
      border: 0;
      background: transparent;
      color: inherit;
      cursor: pointer;
      font-size: 17px;
      &:focus-visible {
        outline: 2px solid currentColor;
        outline-offset: -3px;
      }
    }
    .missing-image {
      display: grid;
      place-items: center;
      max-width: 100%;
      aspect-ratio: 1;
      border: 0;
      border-radius: 5px;
      background: #8899aa10;
      color: inherit;
      opacity: 0.55;
      font-size: 18px;
      &:enabled {
        cursor: pointer;
      }
    }
  }
</style>
