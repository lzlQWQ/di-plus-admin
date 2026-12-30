<template>
  <div class="product-photo" :aria-label="label" :style="{ '--photo-size': width + 'px' }" @click="guardPhoto" @dblclick="guardPhoto">
    <span v-if="label" class="caption">{{ label }}</span>
    <div class="frame">
      <FilePreview v-if="preview" :key="preview.fileUrl || preview.id" class="photo-preview" type="image"
        :file-list="[preview]" :label="label" :width="width" @error.capture="failed" />
      <button
        v-else-if="hint === '图片加载失败' && file?.fileKey?.startsWith('private/common/')"
        type="button"
        class="retry-photo"
        :aria-label="(label || '图片') + '加载失败，重试'"
        title="图片加载失败，点击重试"
        :disabled="pending"
        @click.stop="retry"
        @dblclick.stop
        @keydown.enter.stop
        @keydown.space.stop
      >
        <span v-if="width >= 74">加载失败</span>重试
      </button>
      <PictureOutlined v-else class="placeholder" :title="hint" :aria-label="hint" />
      <a-button
        v-if="editable && file"
        class="remove"
        type="primary"
        danger
        shape="circle"
        size="small"
        :aria-label="'移除' + (label || '图片')"
        :title="'移除' + (label || '图片')"
        :disabled="pending"
        @click="emit('change', undefined)"
      >
        <CloseOutlined />
      </a-button>
    </div>
    <a-spin v-if="pending" size="small" />
    <FileUpload
      v-if="canUpload"
      single-slot
      :disabled="pending"
      @pending="setPending"
      @uploaded="onUploaded"
      list-type="text"
      :max-upload-size="1"
      :max-size="10"
      accept=".png,.jpg,.jpeg,.webp"
      :button-text="file ? '替换' : '上传'"
    />
  </div>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { PictureOutlined, CloseOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { useProductThumbnail } from './product-thumbnail';

  const props = withDefaults(defineProps<{ label?: string; file?: UploadPreviewFile | null; editable?: boolean; width?: number }>(), { width: 48 });
  const emit = defineEmits<{ change: [file?: UploadPreviewFile]; pending: [busy: boolean] }>();
  const user = useUserStore();
  const { preview, hint, failed, retry } = useProductThumbnail(() => props.file,
    () => user.hasPermission('support:file:query'), () => user.loginStamp + '/' + user.permissionVersion);
  const canUpload = computed(() => props.editable && user.hasPermission('support:file:upload'));
  const pending = ref(false);
  // 列表中的空图只是行内容，预览、上传和删除操作则不传给行。
  function guardPhoto(event: MouseEvent) {
    if (preview.value || props.editable || pending.value) event.stopPropagation();
  }
  function setPending(value: boolean) {
    pending.value = value;
    emit('pending', value);
  }
  function onUploaded(file: UploadPreviewFile) {
    if (canUpload.value) emit('change', file);
  }
</script>
<style scoped lang="less">
  .product-photo {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    vertical-align: middle;
    line-height: 1;
    .caption {
      font-size: 12px;
      line-height: 18px;
    }
    .frame {
      position: relative;
      display: grid;
      place-items: center;
      width: var(--photo-size);
      height: var(--photo-size);
      border-radius: 5px;
      background: #8899aa10;
      box-shadow: inset 0 0 0 1px #8899aa30;
    }
    // 只裁剪图片和遮罩，右上角移除按钮保留完整的点击区域。
    .photo-preview {
      position: absolute;
      inset: 0;
      overflow: hidden;
      border-radius: inherit;
    }
    .placeholder {
      opacity: 0.4;
      font-size: 19px;
    }
    .retry-photo {
      cursor: pointer;
      display: grid;
      place-content: center;
      color: var(--di-link);
      border: 0;
      background: transparent;
      font: inherit;
      font-size: 12px;
      line-height: 16px;
      max-width: 100%;
      min-height: 24px;
      padding: 0 2px;
      &:hover, &:focus-visible { text-decoration: underline; }
    }
    .remove {
      position: absolute;
      top: -3px;
      right: -5px;
      width: 20px;
      min-width: 20px;
      height: 20px;
      font-size: 11px;
    }
    :deep(.ant-upload .ant-btn) {
      height: 24px;
      font-size: 12px;
      padding: 0 6px;
    }
  }
  td > .product-photo {
    display: flex;
    width: fit-content;
    margin-inline: auto;
  }
</style>
