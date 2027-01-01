<template>
  <RecordPanel :open="true" :title="'批量上传 · ' + category.label" :busy="busy" :dirty="!stopped && (!!entries.length || extra.dirty.value)"
    @close="close">
    <a-alert type="info" show-icon message="每个文件新建一张草稿，文件名作为可修改的材质名称。逐条保存，遇到失败即停止，已保存的草稿会保留。" />
    <a-alert v-if="stopped" type="warning" show-icon :message="stopped" />
    <a-spin :spinning="loading">
      <a-form layout="vertical" :disabled="busy || !!stopped">
        <a-form-item label="所属分类"><span>{{ category.label }}</span></a-form-item>
        <a-form-item label="附件" required extra="每份 JPG、PNG、XLS 或 XLSX 小于 10 MB，可多选。确认前文件保留在本机。">
          <a-form-item-rest>
            <FileUpload v-if="ready" multiple list-type="text" :accept="attachmentTypes" button-text="选择文件"
              :max-upload-size="100" :max-size="10" :disabled="busy || !!stopped" :upload-handler="stage" />
          </a-form-item-rest>
        </a-form-item>
        <a-list v-if="entries.length" size="small" :data-source="entries">
          <template #renderItem="{ item, index }">
            <a-list-item>
              <div class="batch-file">
                <span>{{ item.file.name }}</span>
                <a-input v-model:value="item.name" placeholder="材质名称" aria-label="材质名称" :maxlength="120" />
                <a-button type="link" danger :disabled="busy || !!stopped" @click="entries.splice(index, 1)">移除</a-button>
              </div>
            </a-list-item>
          </template>
        </a-list>
        <a-form-item v-if="writable('remark')" label="共同备注" :required="isRequired(appearance, 'remark')">
          <a-textarea v-model:value="remark" :maxlength="500" :auto-size="{ minRows: 2, maxRows: 5 }" />
        </a-form-item>
        <InlineFields :unsaved="!!entries.length" :disabled="busy || !!stopped" />
      </a-form>
    </a-spin>
    <template #footer="{ close: requestClose }">
      <a-space>
        <span v-if="savedCount">已保存 {{ savedCount }} 张</span>
        <a-button :disabled="busy" @click="requestClose">关闭</a-button>
        <a-button v-if="!stopped" type="primary" data-design-button="保存" :loading="saving" :disabled="busy || !ready || !entries.length"
          @click="save">保存 {{ entries.length }} 张</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import { galleryApi, galleryCategoryApi } from '/@/api/business/material/gallery/gallery-api';
  import type { CategoryOption } from '/@/api/business/material/gallery/gallery-model';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { isRequired, missingRequired } from '/@/components/business/design/required-fields';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import { errorReporter } from '/@/lib/error-reporter';
  import { access, attachmentTypes, option, type Field } from './rules';

  const props = defineProps<{ category: CategoryOption }>();
  const emit = defineEmits<{ close: []; saved: [] }>();
  const { resource, write, add, formFields, labels } = access(false, useUserStore());
  const extra = useInlineFields(resource);
  const appearance = computed(() => extra.design.schema.value?.appearance);
  const entries = ref<{ name: string; file: File }[]>([]);
  const remark = ref('');
  const stopped = ref('');
  const savedCount = ref(0);
  const loading = ref(true);
  const saving = ref(false);
  const busy = computed(() => loading.value || saving.value);
  const writable = (key: Field) => write(key) && extra.design.shown(key);
  const ready = computed(() => extra.ready.value && !extra.problem.value && add(props.category) &&
    writable('picture') && writable('name') && writable('categoryId'));
  const session = captureSession();
  let alive = true;
  const current = () => alive && isCurrentSession(session);
  function close() {
    if (!busy.value) emit('close');
  }
  onBeforeUnmount(() => {
    alive = false;
    extra.discardLoad();
  });
  onMounted(async () => {
    try {
      await extra.load(undefined, undefined, false, undefined, true);
      if (!current()) return;
      const source = props.category;
      if (!option(source.id, (await galleryCategoryApi.queryDetail(source.id)).data, source.version) || !ready.value) {
        stopped.value = '分类或页面设置已变化，请关闭后重新选择。';
      }
    } catch (error) {
      if (current()) {
        stopped.value = '无法确认分类、扩展字段或上传权限。';
        errorReporter.captureError(error);
      }
    } finally {
      loading.value = false;
    }
  });
  async function stage(file: File) {
    if (busy.value || stopped.value || !current() || !ready.value) return;
    if (entries.value.length >= 100) {
      message.warning('每次最多选择 100 个文件');
      return;
    }
    entries.value.push({ file, name: file.name.replace(/\.[^.]+$/, '').trim() });
  }
  async function save() {
    if (!current() || !ready.value || !entries.value.length || stopped.value || busy.value) return;
    const allowed = (key: string) => formFields.some(field => field === key && writable(field));
    const source = props.category;
    const planned = entries.value.map(item => ({
      file: item.file,
      input: { categoryId: source.id, categoryVersion: source.version, name: item.name.trim(),
        ...(writable('remark') && remark.value.trim() ? { remark: remark.value.trim() } : {}) },
    }));
    for (const [index, item] of planned.entries()) {
      const draft = { ...item.input, picture: true };
      const invalid = mainViolation(appearance.value, draft, undefined, allowed);
      const missing = missingRequired(appearance.value, draft, undefined, allowed);
      if (!item.input.name || item.input.name.length > 120 || invalid || missing) {
        message.warning('第 ' + (index + 1) + ' 项，请核对' + (invalid?.message || (missing && labels[missing as Field]) || '材质名称'));
        return;
      }
    }
    if (!extra.validate()) return;
    saving.value = true;
    let temporary: string | undefined;
    let submitted = false;
    try {
      for (const item of planned) {
        if (!current() || !ready.value) return;
        const config = extra.design.actionConfig();
        const input = extra.attach(item.input);
        temporary = (await galleryApi.upload(item.file)).data;
        if (!current() || !ready.value) return;
        if (typeof temporary !== 'string' || !/^[1-9]\d*$/.test(temporary)) throw new Error('上传结果无效');
        submitted = true;
        await galleryApi.add({ ...input, picture: temporary }, config);
        temporary = undefined;
        submitted = false;
        if (!current()) return;
        savedCount.value++;
      }
      if (current()) {
        message.success('已保存 ' + savedCount.value + ' 张草稿');
        emit('close');
      }
    } catch (error) {
      if (!current()) return;
      const code = readSaveFailure(error).code;
      const unknown = submitted && (!code || code === 30004);
      if (temporary && !unknown) void galleryApi.discard(temporary).catch((failure) => errorReporter.captureError(failure));
      stopped.value = '已保存 ' + savedCount.value + ' 张。' +
        (unknown ? '当前项结果未知，请关闭后核对，避免重复提交。' : '后续处理已停止，请核对后单独处理剩余文件。');
      errorReporter.captureError(error);
    } finally {
      saving.value = false;
      if (current() && savedCount.value > 0) emit('saved');
    }
  }
</script>
<style scoped>
  .batch-file {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
    width: 100%;
    align-items: center;
    gap: 8px;
    overflow-wrap: anywhere;
  }
</style>
