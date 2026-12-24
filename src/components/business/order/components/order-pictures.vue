<template>
  <section class="order-pictures" data-change-field="orderPictures">
    <header>
      <strong
        >单据图片 <span>{{ ids.length }} / 30</span></strong
      >
      <FileUpload
        v-if="write('orderPictures') && canUpload && ids.length < 30"
        single-slot
        multiple
        :disabled="saving"
        :max-upload-size="30 - ids.length"
        :max-size="30"
        :folder="FILE_FOLDER_TYPE_ENUM.COMMON.value"
        accept=".jpg,.jpeg,.png,.webp"
        list-type="text"
        button-text="上传图片"
        @pending="uploading"
        @uploaded="add"
      />
      <span v-if="write('orderPictures') && canUpload">支持 JPG、PNG 和 WebP，单张小于 30 MB</span>
      <span v-else-if="write('orderPictures')">当前没有文件上传权限</span>
    </header>
    <a-empty v-if="!ids.length" description="暂无图片" />
    <div v-else class="grid">
      <article v-for="(id, position) in sorted" :key="id">
        <div class="image">
          <FilePreview v-if="files.get(id)" :file-list="[files.get(id)!]" type="image" :width="176" />
          <span v-else>原图不可用</span>
        </div>
        <div class="name" :title="files.get(id)?.fileName">{{ position + 1 }} · {{ files.get(id)?.fileName || '单据图片' }}</div>
        <div v-if="view('orderPictureNotes')" data-change-field="orderPictureNotes">
          <a-textarea
            v-if="write('orderPictureNotes')"
            :aria-label="'图片 ' + (position + 1) + ' 备注'"
            :rows="2"
            :value="note(id)"
            :maxlength="300"
            placeholder="图片备注"
            :disabled="saving"
            @update:value="editNote(id, $event)"
          />
          <span v-else>{{ note(id) || '无备注' }}</span>
        </div>
        <a-space wrap :size="8">
          <template v-if="write('orderPictureSort')">
            <a-button size="small" :disabled="busy || position === 0" @click="move(position, -1)">前移</a-button>
            <a-button size="small" :disabled="busy || position === ids.length - 1" @click="move(position, 1)">后移</a-button>
          </template>
          <a-popconfirm
            v-if="write('orderPictures')"
            title="从本单移除这张图片及对应备注？"
            ok-text="移除"
            cancel-text="取消"
            :disabled="busy"
            @confirm="remove(id)"
          >
            <a-button size="small" danger :disabled="busy">移除</a-button>
          </a-popconfirm>
        </a-space>
      </article>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { computed, ref, reactive, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import type { Order } from '/@/api/business/order/order-api';
  import { useUserStore } from '/@/store/modules/system/user';
  const props = defineProps<{ order: Order; view: (field: string) => boolean; write: (field: string) => boolean; saving: boolean }>();
  const emit = defineEmits<{ pending: [boolean]; 'update:order': [Order] }>();
  // 同一轮事件循环内可能有多张图片完成上传，后一次变更必须基于先前的结果。
  const current = shallowRef(props.order);
  watch(
    () => props.order,
    (order) => (current.value = order)
  );
  function patch(values: Partial<Order>) {
    current.value = { ...current.value, ...values };
    emit('update:order', current.value);
  }
  const user = useUserStore();
  const canUpload = computed(() => user.hasPermission('support:file:upload'));
  const pending = ref(false),
    busy = computed(() => pending.value || props.saving);
  const additions = reactive(new Map<string, UploadPreviewFile>());
  const files = computed(() => {
    const result = new Map(additions);
    for (const file of props.order.orderPictureFiles || []) if (file.id) result.set(file.id, file);
    return result;
  });
  const ids = computed(() => current.value.orderPictures || []);
  const sorted = computed(() => {
    const positions = props.view('orderPictureSort') ? current.value.orderPictureSort || [] : [];
    const live = positions.filter((id) => ids.value.includes(id));
    return [...new Set([...live, ...ids.value])];
  });
  const note = (id: string) => current.value.orderPictureNotes?.[ids.value.indexOf(id)] || '';
  function uploading(value: boolean) {
    pending.value = value;
    emit('pending', value);
  }
  function add(file: UploadPreviewFile) {
    if (props.saving || !props.write('orderPictures') || !canUpload.value || !file.id || ids.value.includes(file.id)) return;
    if (ids.value.length >= 30) return message.warning('每张单据最多 30 张图片');
    const id = file.id;
    additions.set(id, file);
    updateIds([...ids.value, id]);
  }
  function remove(id: string) {
    if (!props.write('orderPictures') || busy.value) return;
    updateIds(ids.value.filter((v) => v !== id));
    additions.delete(id);
  }
  // 备注按文件主键重排。仅查看字段不进入提交，服务端保留原顺序和未公开备注。
  function updateIds(next: string[]) {
    const notes = next.map(note);
    const order = [...new Set([...sorted.value.filter((id) => next.includes(id)), ...next])];
    patch({
      orderPictures: next,
      ...(props.view('orderPictureNotes') ? { orderPictureNotes: notes } : {}),
      ...(props.write('orderPictureSort') ? { orderPictureSort: order } : {}),
    });
  }
  function editNote(id: string, value: string) {
    if (!props.write('orderPictureNotes') || props.saving || !ids.value.includes(id)) return;
    patch({ orderPictureNotes: ids.value.map((v) => (v === id ? value : note(v))) });
  }
  function move(position: number, step: -1 | 1) {
    if (!props.write('orderPictureSort') || busy.value) return;
    const order = [...sorted.value];
    if (!order[position + step]) return;
    order.splice(position + step, 0, ...order.splice(position, 1));
    patch({ orderPictureSort: order });
  }
</script>
<style scoped lang="less">
  .order-pictures {
    min-width: 0;
  }
  header {
    display: flex;
    align-items: center;
    gap: 10px 16px;
    flex-wrap: wrap;
    margin-bottom: 16px;
  }
  header span,
  .image span {
    font-weight: 400;
    color: var(--di-secondary);
    font-size: 13px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(248px, 100%), 1fr));
    gap: 14px;
  }
  article {
    min-width: 0;
    padding: 12px;
    display: grid;
    gap: 10px;
    align-content: start;
    border: 1px solid var(--di-border);
    border-radius: 8px;
    background: var(--di-surface);
    overflow-wrap: anywhere;
  }
  .image {
    display: grid;
    place-items: center;
    height: 154px;
  }
  .image :deep(.ant-image) {
    height: 150px;
  }
  .name {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
</style>
