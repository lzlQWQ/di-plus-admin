<template>
  <div class="review-link">
    <ProductPhoto v-if="existing" :file="existing" :width="40" />
    <a-button type="link" size="small" @click="begin">{{ editable ? (hasValue ? '编辑批注' : '添加图注') : '查看图注' }}</a-button>
  </div>
  <a-modal
    v-if="open"
    open
    title="评审图片与批注"
    :width="820"
    :mask-closable="false"
    :closable="!uploading"
    :keyboard="!uploading"
    @cancel="open = false"
  >
    <div class="evidence">
      <div v-if="view('reviewImageId')" class="stage">
        <div v-if="url && !failed" class="canvas">
          <img :src="url" :class="{ marking: canMark }" alt="评审图片" draggable="false" @error="failed = true" @click="place" />
          <span v-if="validCoordinate(x) && validCoordinate(y)" class="pin" :style="{ left: x + '%', top: y + '%' }" />
        </div>
        <a-empty v-else :description="failed ? '图片加载失败，请重新打开单据' : canChangeImage ? '请上传评审图片' : '暂无图片'" />
      </div>
      <div class="tools">
        <ProductPhoto
          v-if="view('reviewImageId') && editable"
          :file="file"
          :editable="canChangeImage"
          :width="70"
          @change="setImage"
          @pending="setPending('reviewImageId', $event)"
        />
        <span v-if="canMark">点选主图标记问题位置，也可以直接填写百分比。批注仅关联主图。</span>
        <div v-if="view('pointX') || view('pointY')" class="coordinates">
          <label v-if="view('pointX')">横向（%）<a-input v-model:value="x" inputmode="decimal" :disabled="!canSet('pointX')" /></label>
          <label v-if="view('pointY')">纵向（%）<a-input v-model:value="y" inputmode="decimal" :disabled="!canSet('pointY')" /></label>
        </div>
        <a-button v-if="canMark && (x || y)" size="small" @click="x = y = ''">清除标记</a-button>
        <label v-if="view('annotation')">
          批注
          <a-textarea v-model:value="note" :maxlength="300" :rows="4" :disabled="!canSet('annotation')" show-count />
        </label>
      </div>
      <div v-if="visibleExtras.length" class="extra-photos">
        <div v-for="key in visibleExtras" :key="key">
          <div>{{ captions[key] }}</div>
          <ProductPhoto
            :file="supplements[key]"
            :editable="editable && write(key)"
            :width="80"
            @change="setExtra(key, $event)"
            @pending="setPending(key, $event)"
          />
        </div>
      </div>
    </div>
    <template #footer>
      <a-button :disabled="uploading" @click="open = false">{{ editable ? '取消' : '关闭' }}</a-button>
      <a-button v-if="editable" type="primary" :disabled="uploading" @click="commit">应用到明细</a-button>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import { getPreviewUrl, type UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { evidenceError, evidenceKeys, extraPhotos, primaryEvidence, percent, validCoordinate } from '/@/api/business/sample/repair';
  import { captions, type Line } from '/@/api/business/sample/sample-api';

  const props = defineProps<{ row: Line; view: (key: string) => boolean; write: (key: string) => boolean; disabled: boolean }>();
  const emit = defineEmits<{ apply: [patch: Line] }>();
  const open = ref(false),
    pending = ref(new Set<string>()),
    uploading = computed(() => pending.value.size > 0),
    failed = ref(false);
  const visibleExtras = computed(() => extraPhotos.filter(props.view));
  const supplements = ref<Record<string, UploadPreviewFile | undefined>>({});
  const originalExtra = (key: string) => props.row[key.slice(0, -2)] as UploadPreviewFile | undefined;
  const x = ref(''),
    y = ref(''),
    note = ref(''),
    file = ref<UploadPreviewFile>();
  const existing = computed(() => (props.view('reviewImageId') ? (props.row.reviewImage as UploadPreviewFile | undefined) : undefined));
  const editable = computed(() => !props.disabled && evidenceKeys.some(props.write));
  const hasValue = computed(() => evidenceKeys.some((key) => props.view(key) && props.row[key] != null));
  const canChangeImage = computed(
    () => editable.value && props.write('reviewImageId') && ['pointX', 'pointY', 'annotation'].every((key) => !props.row[key] || props.write(key))
  );
  const url = computed(() => file.value && getPreviewUrl(file.value));
  const canSet = (key: string) => editable.value && props.write(key) && (!props.view('reviewImageId') || !!file.value?.id);
  const canMark = computed(() => !!url.value && !failed.value && canSet('pointX') && canSet('pointY') && (canSet('annotation') || !!note.value));
  let session = captureSession();
  function begin() {
    session = captureSession();
    failed.value = false;
    pending.value.clear();
    supplements.value = Object.fromEntries(visibleExtras.value.map((key) => [key, originalExtra(key)]));
    file.value = existing.value;
    x.value = props.view('pointX') ? String(props.row.pointX ?? '') : '';
    y.value = props.view('pointY') ? String(props.row.pointY ?? '') : '';
    note.value = props.view('annotation') ? String(props.row.annotation ?? '') : '';
    open.value = true;
  }
  function setPending(key: string, busy: boolean) {
    if (busy) pending.value.add(key);
    else pending.value.delete(key);
  }
  function setExtra(key: string, next?: UploadPreviewFile) {
    if (!open.value || !isCurrentSession(session) || !visibleExtras.value.includes(key) || !editable.value || !props.write(key)) return;
    if (next && !next.id) return message.warning('上传结果缺少文件编号，请重新上传');
    supplements.value[key] = next;
  }
  function setImage(next?: UploadPreviewFile) {
    if (!isCurrentSession(session) || !canChangeImage.value) return;
    if (next && !next.id) return message.warning('上传结果缺少文件编号，请重新上传');
    failed.value = false;
    file.value = next;
    x.value = y.value = '';
    if (!next) note.value = '';
  }
  function place(event: MouseEvent) {
    if (!canMark.value) return;
    const rect = (event.currentTarget as HTMLImageElement).getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    x.value = percent(event.clientX - rect.left, rect.width);
    y.value = percent(event.clientY - rect.top, rect.height);
  }
  function commit() {
    if (uploading.value || !editable.value || !isCurrentSession(session)) return;
    const nextId = file.value === existing.value ? props.row.reviewImageId : file.value?.id;
    if (primaryEvidence.every(props.view)) {
      const error = evidenceError(!!nextId, x.value, y.value, note.value);
      if (error) return message.warning(error);
    }
    const patch: Line = {};
    for (const key of visibleExtras.value) {
      const photo = supplements.value[key];
      if (!props.write(key) || photo === originalExtra(key) || photo?.id === props.row[key]) continue;
      patch[key] = photo?.id;
      patch[key.slice(0, -2)] = photo;
    }
    if (props.write('reviewImageId') && nextId !== props.row.reviewImageId) {
      patch.reviewImageId = nextId;
      patch.reviewImage = file.value;
    }
    for (const [key, value] of Object.entries({ pointX: x.value, pointY: y.value, annotation: note.value.trim() })) {
      if (props.write(key) && value !== String(props.row[key] ?? '')) patch[key] = value || undefined;
    }
    emit('apply', patch);
    open.value = false;
  }
</script>
<style scoped>
  .review-link,
  .tools,
  .coordinates {
    display: flex;
    gap: 10px;
    align-items: center;
  }
  .tools,
  .tools label {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    min-width: 0;
  }
  .tools {
    flex: 1 1 212px;
    gap: 14px;
  }
  .evidence {
    display: flex;
    gap: 20px;
    flex-wrap: wrap;
    padding: 10px 0 20px;
    max-height: 68dvh;
    overflow: auto;
  }
  .extra-photos {
    display: flex;
    flex-basis: 100%;
    flex-wrap: wrap;
    gap: 20px;
  }
  .stage {
    flex: 2 1 320px;
    min-width: 0;
    display: grid;
    place-items: center;
    min-height: 180px;
    padding: 10px;
    background: #8899aa12;
    border-radius: 6px;
  }
  .canvas {
    position: relative;
    max-width: 100%;
  }
  img {
    display: block;
    max-width: 100%;
    max-height: 48dvh;
  }
  .marking {
    cursor: crosshair;
  }
  .pin {
    position: absolute;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    border: 2px solid white;
    background: #d4380d;
    box-shadow: 0 0 4px #0008;
    transform: translate(-50%, -50%);
    pointer-events: none;
  }
</style>
