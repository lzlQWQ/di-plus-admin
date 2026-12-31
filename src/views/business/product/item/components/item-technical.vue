<template>
  <div class="technical-sections">
    <template v-for="group in groups" :key="group">
      <a-alert v-if="unconfirmed(group)" type="info" show-icon
        :message="(group === 'measurements' ? '尺寸表' : '工艺说明') + '审核状态不可见，当前仅可查看。'" />
      <TechnicalGrid ref="grids" :group="group" :draft="model" :readonly="readonly || technicalGroupLocked(source, group, visible)"
        :shared="groups.length > 1" :retaining="retaining" />
    </template>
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
  import { technicalGroupLocked, type Draft, type Item } from '/@/api/business/product/item/item-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import TechnicalGrid from '/@/views/business/product/item/components/technical-grid.vue';

  const props = defineProps<{ readonly: boolean; fields: string[]; retaining?: boolean; original?: Item }>();
  const emit = defineEmits<{ pending: [boolean] }>();
  const model = defineModel<Draft>({ required: true });
  const user = useUserStore();
  const source = computed(() => props.original ?? model.value);
  const visible = (key: string) => user.canViewField('productItem', key);
  const view = (key: string) => props.fields.includes(key) && visible(key);
  function unconfirmed(group: string) {
    if (!source.value.id || (group !== 'measurements' && group !== 'crafts')) return false;
    const flag = `${group}ApprovedFlag` as const;
    return !visible(flag) || typeof source.value[flag] !== 'boolean';
  }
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
