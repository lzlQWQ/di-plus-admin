<template>
  <div class="technical-sections">
    <template v-for="group in groups" :key="group">
      <a-alert v-if="unconfirmed(group)" type="info" show-icon
        :message="(group === 'measurements' ? '尺寸表' : '工艺说明') + '审核状态不可见，当前仅可查看。'" />
      <TechnicalGrid ref="grids" :group="group" :draft="model" :readonly="readonly || technicalGroupLocked(source, group, visible)"
        :shared="groups.length > 1" :retaining="retaining" />
    </template>
    <a-card v-if="view('attachments')" size="small" title="技术附件" data-change-field="attachments">
      <div v-for="(entry, index) in persisted" :key="entry.fileId" class="attachment-row">
        <template v-if="showStatus">
          <a-checkbox v-if="selection" :checked="selection.checked.has(entry.fileId)" :disabled="selection.disabled || !entry.review"
            :aria-label="'选择技术附件 ' + (index + 1)" @update:checked="selection.toggle(entry.fileId, $event)">
            {{ entry.status }}
          </a-checkbox>
          <a-tag v-else :color="entry.review?.approvedFlag ? 'green' : undefined">{{ entry.status }}</a-tag>
        </template>
        <FileUpload v-if="entry.file" :default-file-list="[entry.file]" disabled :show-upload-btn="false" list-type="text" />
        <span v-else>技术附件 {{ index + 1 }}</span>
        <a-button v-if="canRemove(entry.fileId)" type="link" danger size="small" :aria-label="'移除技术附件 ' + (index + 1)"
          @click="remove(entry.fileId)">移除</a-button>
      </div>
      <FileUpload
        v-if="pendingFiles.length || (!persisted.length || editAttachments) && persisted.length < 20"
        :default-file-list="pendingFiles"
        :disabled="!editAttachments"
        :show-upload-btn="editAttachments && user.hasPermission('support:file:upload')"
        :max-upload-size="20 - persisted.length"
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
  import { canViewFileReviews, fileReviewRows, technicalGroupLocked, type Draft, type FileSelection, type Item } from '/@/api/business/product/item/item-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import TechnicalGrid from '/@/views/business/product/item/components/technical-grid.vue';

  const props = defineProps<{ readonly: boolean; fields: string[]; retaining?: boolean; original?: Item; selection?: FileSelection }>();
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
  const editAttachments = computed(() => view('attachments') && !props.readonly && !source.value.attachmentsApprovedFlag &&
    user.canEditField('productItem', 'attachments'));
  const showStatus = computed(() => !!source.value.id && canViewFileReviews(user, 'attachments'));
  const reviews = computed(() => showStatus.value ? fileReviewRows(source.value, 'attachments') : undefined);
  const saved = computed(() => new Set(source.value.id ? source.value.attachments : []));
  // 有附件查看权但预览信息不完整时，仍须保留已存文件的主键和顺序。
  const persisted = computed(() => model.value.attachments.filter(id => saved.value.has(id)).map(fileId => {
    const review = reviews.value?.get(fileId);
    return { fileId, review, file: model.value.attachmentFiles?.find(file => file.id === fileId),
      status: review ? (review.approvedFlag ? '已审核' : '未审核') : '待核对' };
  }));
  const pendingFiles = computed(() => (model.value.attachmentFiles ?? []).filter(file => !file.id || !saved.value.has(file.id)));
  function canRemove(fileId: string) {
    return editAttachments.value && saved.value.has(fileId) && (!showStatus.value || reviews.value?.get(fileId)?.approvedFlag === false);
  }
  function remove(fileId: string) {
    if (!canRemove(fileId)) return;
    model.value.attachments = model.value.attachments.filter(id => id !== fileId);
    model.value.attachmentFiles = model.value.attachmentFiles?.filter(file => file.id !== fileId);
  }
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
    const ids = files.flatMap((file) => file.id ? [file.id] : []);
    if (ids.length !== files.length || ids.some(id => saved.value.has(id)) || new Set(ids).size !== ids.length ||
        persisted.value.length + ids.length > 20) return;
    const previous = persisted.value;
    model.value.attachmentFiles = [...previous.flatMap(row => row.file ? [row.file] : []), ...files];
    model.value.attachments = [...previous.map(row => row.fileId), ...ids];
  }
</script>
<style scoped>
  .technical-sections {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--record-section-gap, 16px);
  }
  .attachment-row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    align-items: center;
    margin-block-end: 8px;
  }
  .attachment-row > div, .attachment-row > span:not(.ant-tag) {
    min-width: 0;
    flex: 1 1 180px;
  }
  .attachment-row :deep(.ant-upload-list-item) { margin-top: 0; }
</style>
