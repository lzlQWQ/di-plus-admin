<!--  * 文件上传  *  * @author lzl  * @date 2026-08-19  *-->
<template>
  <div class="clearfix">
    <a-upload
      :multiple="props.multiple"
      :accept="props.accept"
      :before-upload="beforeUpload"
      :customRequest="customRequest"
      :file-list="fileList"
      :disabled="props.disabled"
      :show-upload-list="{ showRemoveIcon: !props.disabled }"
      :headers="{ Authorization: 'Bearer ' + useUserStore().getToken }"
      :list-type="listType"
      @change="handleChange"
      @preview="handlePreview"
    >
      <div v-if="canUpload && props.showUploadBtn && !props.disabled && fileList.length < props.maxUploadSize">
        <template v-if="listType === 'picture-card'">
          <PlusOutlined />
          <div class="ant-upload-text">{{ buttonText }}</div>
        </template>
        <template v-if="listType === 'text'">
          <a-button> <upload-outlined /> {{ buttonText }} </a-button>
        </template>
      </div>
    </a-upload>
    <FilePreviewModal v-if="contentReader" ref="controlledPreview" :content-reader="contentReader" />
    <RecordPanel v-if="previewVisible" :open="previewVisible" title="文件预览" :dirty="false" @close="handleCancel">
      <iframe v-if="previewFileType === 'pdf'" :src="previewUrl" style="width: 100%; height: 75vh; border: none" />
      <img v-else :src="previewUrl" alt="附件预览" style="display: block; max-width: 100%; height: auto; margin-inline: auto" />
    </RecordPanel>
  </div>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { computed, ref, watch, onBeforeUnmount, type PropType } from 'vue';
  import type { UploadListType } from 'ant-design-vue/es/upload/interface';
  import type { UploadRequestOption } from 'ant-design-vue/es/vc-upload/interface';
  import type { UploadPreviewFile } from './file-preview';
  import FilePreviewModal from '/@/components/support/file-preview-modal/index.vue';
  import { Modal } from 'ant-design-vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { fileApi } from '/@/api/support/file-api';
  import { useUserStore } from '/@/store/modules/system/user';
  import { Loading } from '/@/components/framework/loading';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { getPreviewFileType, getPreviewUrl, isImagePreview, resolveUploadPreviewUrl } from './file-preview';
  const props = defineProps({
    value: String,
    // 单图槽位由父组件展示图片，上传结果不占用下次替换的名额。
    singleSlot: Boolean,
    buttonText: { type: String, default: '点击上传附件' },
    showUploadBtn: { type: Boolean, default: true },
    disabled: { type: Boolean, default: false },
    defaultFileList: { type: Array as PropType<UploadPreviewFile[]>, default: () => [] },
    multiple: { type: Boolean, default: false }, // 最多上传文件数量
    maxUploadSize: { type: Number, default: 10 },
    maxSize: { type: Number, default: 10 }, // 上传的文件类型
    accept: { type: String, default: '' }, // 文件上传类型
    folder: { type: Number, default: FILE_FOLDER_TYPE_ENUM.COMMON.value }, // 存储目录分类
    listType: { type: String as PropType<UploadListType>, default: 'picture-card' },
    subFolder: { type: String, default: '' }, // 子目录分组（如按业务id归档）
    // 所属业务记录主键；尚未创建业务记录时不传。
    businessId: { type: String, default: undefined },
    // 自定义入口仅接收通过现有检查的文件；不进入附件存储。
    uploadHandler: { type: Function as PropType<(file: File) => Promise<UploadPreviewFile | void>>, default: undefined },
    // 显式选择接收业务上传结果；旧handler仍不自动加入列表。
    appendUploadResult: { type: Boolean, default: false },
    // 内容读取在公共预览组件中生成并释放Blob地址。
    contentReader: { type: Function as PropType<(file: UploadPreviewFile) => Promise<Blob>>, default: undefined },
  });
  const canUpload = computed(() => !!props.uploadHandler || useUserStore().hasPermission('support:file:upload'));
  // 重新修改图片展示字段
  type UploadListEntry = UploadPreviewFile & { uid: string; name: string };
  const files = computed(() => {
    const res: UploadListEntry[] = [];
    if (props.defaultFileList && props.defaultFileList.length > 0) {
      props.defaultFileList.forEach((element, index) => {
        res.push({ ...element, uid: element.id || element.uid || `file-${index}`, url: element.fileUrl, name: element.fileName || element.name || '' });
      });
      return res;
    }
    return res;
  }); // -------------------- 逻辑 --------------------
  const controlledPreview = ref();
  const previewVisible = ref(false);
  const fileList = ref<UploadListEntry[]>([]);
  const previewUrl = ref('');
  // 当前预览文件的扩展类型，用于选择弹窗内的预览方式（图片用 img，pdf 用 iframe）
  const previewFileType = ref('');
  watch(
    files,
    (value) => {
      fileList.value = value;
    },
    { immediate: true }
  );
  const emit = defineEmits(['update:value', 'change', 'uploaded', 'pending']);
  let active = true;
  let pending = 0;
  onBeforeUnmount(() => {
    active = false;
    if (pending) emit('pending', false);
  });
  const customRequest = async (options: UploadRequestOption) => {
    if (!canUpload.value) {
      options.onError?.(new Error('没有文件上传权限'));
      return;
    }
    if (props.uploadHandler) {
      try {
        const result = await props.uploadHandler(options.file as File);
        if (props.appendUploadResult) {
          if (!result?.id) throw new Error('业务上传结果缺少文件ID');
          const file = { ...result, uid: result.id, name: result.fileName || '', url: result.fileUrl };
          fileList.value.push(file);
          emit('change', [...fileList.value]);
          emit('uploaded', file);
        }
        options.onSuccess?.({});
      } catch (error) {
        options.onError?.(error instanceof Error ? error : new Error('上传失败'));
      }
      return;
    }
    if (!active || props.disabled || pending + fileList.value.length >= props.maxUploadSize) return;
    const session = captureSession();
    if (++pending === 1) emit('pending', true);
    Loading.show();
    try {
      const formData = new FormData();
      formData.append('file', options.file as File);
      const res = await fileApi.upload(formData, props.folder, props.subFolder, props.businessId);
      if (!active || !isCurrentSession(session) || !canUpload.value) return;
      const file = res.data;
      if (!file?.id) throw new Error('文件上传缺少文件编号');
      if (props.singleSlot) {
        emit('uploaded', file);
        return;
      }
      file.url = file.fileUrl;
      file.name = file.fileName;
      file.uid = file.id;
      fileList.value.push(file);
      emit('change', fileList.value);
      emit('uploaded', file);
    } catch (e) {
      if (active && isCurrentSession(session)) errorReporter.captureError(e);
    } finally {
      if (--pending === 0 && active) emit('pending', false);
      Loading.hide();
    }
  };
  function handleChange(info: { file: UploadPreviewFile & { status?: string } }) {
    const fileStatus = info.file.status;
    const file = info.file;
    if (fileStatus === 'removed') {
      const index = fileList.value.findIndex((e) => e.id === file.id);
      if (index !== -1) {
        fileList.value.splice(index, 1);
        emit('change', fileList.value);
      }
    }
  }

  function beforeUpload(file: { name: string; size: number }, files: { name: string; size: number }[]) {
    if (!canUpload.value) return false;
    if (fileList.value.length + files.length > props.maxUploadSize) {
      showErrorMsgOnce(`最多支持上传 ${props.maxUploadSize} 个文件哦！`);
      return false;
    }
    if (props.accept) {
      const suffixIndex = file.name.lastIndexOf('.');
      const fileSuffix = file.name.substring(suffixIndex <= -1 ? 0 : suffixIndex).toLowerCase();
      if (props.accept.indexOf(fileSuffix) === -1) {
        showErrorMsgOnce(`只支持上传 ${props.accept.replaceAll(',', ' ')} 格式的文件`);
        return false;
      }
    }
    const isLimitSize = props.uploadHandler && !props.appendUploadResult ? file.size / 1024 / 1024 <= props.maxSize : file.size / 1024 / 1024 < props.maxSize;
    if (!isLimitSize) {
      showErrorMsgOnce(`单个文件大小必须小于 ${props.maxSize} Mb`);
    }
    return isLimitSize;
  }
  const showErrorModalFlag = ref(true);
  const showErrorMsgOnce = (content: string) => {
    if (showErrorModalFlag.value) {
      Modal.error({
        title: '提示',
        content: content,
        okType: 'danger',
        centered: true,
        onOk() {
          showErrorModalFlag.value = true;
        },
      });
      showErrorModalFlag.value = false;
    }
  };
  function handleCancel() {
    previewVisible.value = false;
  }
  const handlePreview = async (file: UploadPreviewFile) => {
    if (props.contentReader) {
      await controlledPreview.value.showPreview(file);
      return;
    }
    // 文件类型为空时从文件名后缀兜底识别，保证历史数据也能选择正确的预览方式
    const fileType = getPreviewFileType(file);
    // 存储的 fileUrl 是上传时签发的临时链接，过期后需按 fileKey 重新获取访问地址再展示
    let accessUrl = getPreviewUrl(file);
    if (file.fileKey) {
      Loading.show();
      try {
        accessUrl = await resolveUploadPreviewUrl(file, fileApi.queryUrl);
      } catch (e) {
        errorReporter.captureError(e);
      } finally {
        Loading.hide();
      }
    }
    if (isImagePreview(fileType)) {
      previewFileType.value = fileType;
      previewUrl.value = accessUrl;
      previewVisible.value = true;
    } else if (fileType === 'pdf' && accessUrl) {
      // pdf 直接在弹窗内嵌预览，避免走 fileKey 下载接口（fileKey 含路径分隔符时无法匹配下载路由）
      previewFileType.value = fileType;
      previewUrl.value = accessUrl;
      previewVisible.value = true;
    } else if (accessUrl) {
      // 其他非图片类型新窗口打开文件地址
      window.open(accessUrl, '_blank');
    } else if (file.fileKey) {
      fileApi.download(file.fileKey);
    }
  }; // ------------------------ 清空 上传 ------------------------
  function clear() {
    fileList.value = [];
  }
  defineExpose({ clear });
</script>
<style lang="less" scoped>
  :deep(.ant-upload-picture-card-wrapper) {
    display: flex;
  }
</style>
