<template>
  <div class="technical-sections">
    <TechnicalGrid v-for="group in groups" :key="group" ref="grids" :group="group" :draft="model" :readonly="readonly" :shared="groups.length > 1" :retaining="retaining" />
    <a-card v-if="view('attachments')" size="small" title="技术附件" data-change-field="attachments">
      <FileUpload
        :default-file-list="model.attachmentFiles || []"
        :disabled="!editAttachments"
        :show-upload-btn="editAttachments && user.hasPermission('support:file:upload')"
        :max-upload-size="20"
        :max-size="20"
        multiple
        list-type="text"
        button-text="上传资料"
        @change="change"
        @pending="emit('pending', $event)"
      />
    </a-card>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import type { Draft } from '/@/api/business/product/item/item-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import TechnicalGrid from '/@/views/business/product/item/components/technical-grid.vue';

  const props = defineProps<{ readonly: boolean; fields: string[]; retaining?: boolean }>();
  const emit = defineEmits<{ pending: [boolean] }>();
  const model = defineModel<Draft>({ required: true });
  const user = useUserStore();
  const view = (key: string) => props.fields.includes(key) && user.canViewField('productItem', key);
  const groups = computed(() => (['measurements', 'crafts', 'operations'] as const).filter(view));
  const editAttachments = computed(() => view('attachments') && !props.readonly && user.canEditField('productItem', 'attachments'));
  const grids = ref<InstanceType<typeof TechnicalGrid>[]>([]);
  function revealRow(group: string, index: number, field?: string) {
    return grids.value.find((grid) => grid.group === group)?.revealRow(index, field);
  }
  function capturePosition() {
    const restore = grids.value.map((grid) => grid.capturePosition());
    return () => restore.forEach((apply) => apply());
  }
  defineExpose({ revealRow, capturePosition });
  function change(files: UploadPreviewFile[]) {
    if (!editAttachments.value) return;
    model.value.attachmentFiles = files;
    model.value.attachments = files.flatMap((file) => (file.id ? [file.id] : []));
  }
</script>
<style scoped>
  .technical-sections {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap, 16px);
  }
</style>
