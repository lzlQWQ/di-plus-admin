<template>
  <div class="product-photo" :aria-label="label" :style="{ '--photo-size': width + 'px' }" @click.stop @dblclick.stop>
    <span v-if="label" class="caption">{{ label }}</span>
    <div class="frame">
      <FilePreview v-if="file" :key="file.id" class="photo-preview" type="image" :file-list="[file]" :width="width" />
      <PictureOutlined v-else class="placeholder" title="暂无图片" />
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
      v-else-if="canUpload"
      :upload-handler="upload"
      list-type="text"
      :max-upload-size="1"
      :max-size="10"
      accept=".png,.jpg,.jpeg,.webp"
      :button-text="file ? '替换' : '上传'"
    />
  </div>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref } from 'vue';
  import { PictureOutlined, CloseOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { fileApi } from '/@/api/support/file-api';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';

  const props = withDefaults(defineProps<{ label?: string; file?: UploadPreviewFile | null; editable?: boolean; width?: number }>(), { width: 48 });
  const emit = defineEmits<{ change: [file?: UploadPreviewFile]; pending: [busy: boolean] }>();
  const user = useUserStore();
  const canUpload = computed(() => props.editable && user.hasPermission('support:file:upload'));
  const pending = ref(false);
  let active = true;
  function setPending(value: boolean) {
    pending.value = value;
    emit('pending', value);
  }
  onBeforeUnmount(() => {
    active = false;
    if (pending.value) setPending(false);
  });
  async function upload(file: File) {
    if (!active || pending.value || !canUpload.value) return;
    const session = captureSession();
    setPending(true);
    try {
      const data = new FormData();
      data.append('file', file);
      const { data: result } = await fileApi.upload(data, FILE_FOLDER_TYPE_ENUM.COMMON.value);
      if (!result?.id) throw new Error('图片上传缺少文件编号');
      if (active && isCurrentSession(session) && canUpload.value) emit('change', result);
    } catch (error) {
      if (active && isCurrentSession(session)) errorReporter.captureError(error);
      throw error;
    } finally {
      if (active) setPending(false);
    }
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
