<!--
  * 富文本编辑器（支持保留并写入图片节点 data-file-id）
  *
  * @author lzl
  * @date 2026-08-19
-->
<template>
  <div class="hy-wangeditor" :class="{ 'is-disabled': disabled }" :style="wrapperStyle">
    <Toolbar v-if="!disabled" class="hy-wangeditor-toolbar" :editor="editorRef" />
    <Editor
      v-model="editorHtml"
      class="hy-wangeditor-body"
      :style="{ height: `${height}px`, overflowY: 'hidden' }"
      :default-config="editorConfig"
      @on-created="handleCreated"
      @on-change="handleChange"
    />
  </div>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { theme } from 'ant-design-vue';
  import { Boot, type IDomEditor, type IEditorConfig, type SlateElement } from '@wangeditor-next/editor';
  import '@wangeditor-next/editor/dist/css/style.css';
  import { Editor, Toolbar } from '@wangeditor-next/editor-for-vue';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { fileApi } from '/@/api/support/file-api';
  import { errorReporter } from '/@/lib/error-reporter';

  type ImageElementWithFileId = SlateElement & {
    type: 'image';
    src: string;
    alt?: string;
    href?: string;
    width?: string;
    height?: string;
    dataFileId?: string;
    displayStyle?: string;
    style?: {
      width?: string;
      height?: string;
    };
  };

  const uploadedUrlFileIdMap = new Map<string, string>();
  let imageFileIdHookRegistered = false;

  function escapeAttr(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function ensureImageFileIdHookRegistered() {
    if (imageFileIdHookRegistered) return;
    imageFileIdHookRegistered = true;

    Boot.registerParseElemHtml({
      selector: 'img:not([data-w-e-type])',
      parseElemHtml(domElem: Element): SlateElement {
        const htmlElem = domElem as HTMLElement;
        const src = domElem.getAttribute('src') || '';
        const rawHref = domElem.getAttribute('data-href') || '';
        let href = rawHref;
        try {
          href = decodeURIComponent(rawHref);
        } catch {
          href = rawHref;
        }
        const dataFileId = domElem.getAttribute('data-file-id') || uploadedUrlFileIdMap.get(src) || '';
        if (src && dataFileId) {
          uploadedUrlFileIdMap.set(src, dataFileId);
        }
        return {
          type: 'image',
          src,
          alt: domElem.getAttribute('alt') || '',
          href,
          dataFileId,
          displayStyle: htmlElem.style?.display || '',
          width: domElem.getAttribute('width') || '',
          height: domElem.getAttribute('height') || '',
          style: {
            width: htmlElem.style?.width || '',
            height: htmlElem.style?.height || '',
          },
          children: [{ text: '' }],
        } as ImageElementWithFileId;
      },
    });

    Boot.registerElemToHtml({
      type: 'image',
      elemToHtml(elem: SlateElement): string {
        const img = elem as ImageElementWithFileId;
        const src = img.src || '';
        const alt = img.alt || '';
        const href = img.href || '';
        const width = img.width || '';
        const height = img.height || '';
        const styleWidth = img.style?.width || '';
        const styleHeight = img.style?.height || '';
        const fileId = img.dataFileId || uploadedUrlFileIdMap.get(src) || '';
        const styleParts: string[] = [];
        if (styleWidth) styleParts.push(`width: ${styleWidth};`);
        if (styleHeight) styleParts.push(`height: ${styleHeight};`);
        if (img.displayStyle === 'block') {
          styleParts.push('max-width:100%;display:block;');
        }
        const attrs: string[] = [`src="${escapeAttr(src)}"`, `alt="${escapeAttr(alt)}"`];
        if (fileId) attrs.push(`data-file-id="${escapeAttr(fileId)}"`);
        if (href) attrs.push(`data-href="${escapeAttr(href)}"`);
        if (width) attrs.push(`width="${escapeAttr(width)}"`);
        if (height) attrs.push(`height="${escapeAttr(height)}"`);
        if (styleParts.length > 0) attrs.push(`style="${escapeAttr(styleParts.join(' '))}"`);
        return `<img ${attrs.join(' ')} />`;
      },
    });
  }

  ensureImageFileIdHookRegistered();

  const props = defineProps({
    modelValue: { type: String, default: '' },
    height: { type: Number, default: 500 },
    disabled: { type: Boolean, default: false },
  });
  const emit = defineEmits(['update:modelValue']);
  const { token } = theme.useToken();
  const wrapperStyle = computed(() => ({
    '--editor-border': token.value.colorBorder,
    '--editor-radius': `${token.value.borderRadius}px`,
    '--editor-bg': token.value.colorBgContainer,
    '--editor-disabled-bg': token.value.colorFillQuaternary,
  }));

  type InsertFnType = (url: string, alt?: string, href?: string) => void;

  const customUpload = {
    async customUpload(file: File, insertFn: InsertFnType) {
      try {
        const formData = new FormData();
        formData.append('file', file);
        const res = await fileApi.upload(formData, FILE_FOLDER_TYPE_ENUM.COMMON.value);
        const data = res.data;
        if (data?.fileUrl && data?.id) {
          uploadedUrlFileIdMap.set(data.fileUrl, data.id);
        }
        if (data?.fileUrl) {
          insertFn(data.fileUrl, data.fileName || '', '');
        }
      } catch (error) {
        errorReporter.captureError(error);
      }
    },
  };

  const editorConfig: Partial<IEditorConfig> = {
    readOnly: props.disabled,
    MENU_CONF: {
      uploadImage: customUpload,
      uploadVideo: customUpload,
    },
  };

  const editorHtml = ref(props.modelValue || '');
  const editorRef = shallowRef<IDomEditor>();

  watch(
    () => props.modelValue,
    (nVal) => {
      const nextHtml = nVal || '';
      if (nextHtml !== editorHtml.value) {
        editorHtml.value = nextHtml;
      }
    },
    { immediate: true }
  );

  watch(
    () => props.disabled,
    (isDisabled) => {
      const editor = editorRef.value;
      if (!editor) return;
      if (isDisabled) editor.disable();
      else editor.enable();
    }
  );

  const handleCreated = (editor: IDomEditor) => {
    editorRef.value = editor;
    if (props.disabled) {
      editor.disable();
    }
  };

  const handleChange = () => {
    const normalized = editorHtml.value === '<p><br></p>' ? '' : editorHtml.value;
    emit('update:modelValue', normalized);
  };

  function getHtml() {
    const htmlContent = editorRef.value?.getHtml() || '';
    return htmlContent === '<p><br></p>' ? '' : htmlContent;
  }

  function getText() {
    return editorRef.value?.getText() || '';
  }

  onBeforeUnmount(() => {
    const editor = editorRef.value;
    if (editor == null) return;
    editor.destroy();
  });

  defineExpose({ editorRef, getHtml, getText });
</script>
<style scoped lang="less">
  .hy-wangeditor {
    --w-e-textarea-bg-color: var(--di-surface);
    --w-e-textarea-color: var(--di-text);
    --w-e-textarea-border-color: var(--di-border);
    --w-e-textarea-slight-color: var(--di-secondary);
    --w-e-textarea-slight-bg-color: var(--di-muted);
    --w-e-textarea-slight-border-color: var(--di-line);
    --w-e-textarea-selected-border-color: var(--di-link);
    --w-e-textarea-handler-bg-color: var(--di-purple);
    --w-e-toolbar-bg-color: var(--di-surface);
    --w-e-toolbar-color: var(--di-secondary);
    --w-e-toolbar-active-bg-color: var(--di-selected);
    --w-e-toolbar-active-color: var(--di-link);
    --w-e-toolbar-disabled-color: var(--di-subtle);
    --w-e-toolbar-border-color: var(--di-line);
    --w-e-modal-button-bg-color: var(--di-muted);
    --w-e-modal-button-border-color: var(--di-border);
    border: 1px solid var(--editor-border);
    border-radius: var(--editor-radius);
    overflow: hidden;
    background: var(--editor-bg);

    &.is-disabled {
      background: var(--editor-disabled-bg);
    }
  }

  .hy-wangeditor-toolbar {
    border-bottom: 1px solid var(--editor-border);
  }

  .w-e-full-screen-container {
    z-index: 9999 !important;
  }
</style>
