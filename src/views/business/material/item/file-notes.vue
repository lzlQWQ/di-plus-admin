<template>
  <div v-for="(file, index) in files" :key="file.id" class="note">
    <span>{{ index + 1 }}. {{ file.fileName || file.name || file.id }}</span>
    <a-input :disabled="disabled" placeholder="显示名称" :maxlength="160" :value="find(file)?.name" @update:value="change(file, 'name', $event)" />
    <a-input :disabled="disabled" placeholder="说明" :maxlength="500" :value="find(file)?.remark" @update:value="change(file, 'remark', $event)" />
    <a-input :disabled="disabled" placeholder="标注" :maxlength="300" :value="find(file)?.note" @update:value="change(file, 'note', $event)" />
    <a-checkbox :disabled="disabled" :checked="!!find(file)?.portrait" @update:checked="change(file, 'portrait', $event)">竖版</a-checkbox>
    <a-button v-if="index > 0 && !disabled" size="small" @click="up(index)">上移</a-button>
  </div>
</template>
<script setup lang="ts">
  import type { MaterialFileNote } from '/@/api/business/material/item/item-model';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  const props = defineProps<{ files: UploadPreviewFile[]; disabled: boolean }>();
  const emit = defineEmits<{ reorder: [files: UploadPreviewFile[]] }>();
  const notes = defineModel<MaterialFileNote[]>('notes');
  function find(file: UploadPreviewFile) {
    return notes.value?.find((n) => n.fileId === file.id);
  }
  function change(file: UploadPreviewFile, key: keyof Omit<MaterialFileNote, 'fileId'>, value: unknown) {
    if (props.disabled || !file.id) return;
    const row = { ...find(file), fileId: file.id, [key]: value };
    const indexed = new Map((notes.value ?? []).map((note) => [note.fileId, note]));
    if (row.name || row.note || row.remark || row.portrait) indexed.set(file.id, row);
    else indexed.delete(file.id);
    notes.value = props.files.flatMap((current) => {
      const note = current.id && indexed.get(current.id);
      return note ? [note] : [];
    });
  }
  function up(index: number) {
    const files = [...props.files];
    files.splice(index - 1, 0, ...files.splice(index, 1));
    emit('reorder', files);
  }
</script>
<style scoped>
  .note {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
  }
  .note span,
  .note > .ant-input {
    flex: 1 1 120px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
</style>
