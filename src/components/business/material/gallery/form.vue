<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :busy="busy"
    :navigation="original ? navigation : undefined"
    :title="panelTitle"
    :draft="draft"
    :change-labels="labels"
    :dirty="dirty"
    :tracking-ready="!loading"
    :save-changes="editableDraft && !stale ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="failed" type="warning" :message="failed" show-icon>
        <template #action v-if="retryTarget && can('query')">
          <a-button :loading="loading" :disabled="busy" @click="retryRead">重新读取</a-button>
        </template>
      </a-alert>
      <a-form v-else-if="isOpen && !loading" layout="vertical" :model="draft" :disabled="locked" @finish="save">
        <a-alert v-if="stale" type="warning" :message="stale" show-icon />
        <a-row :gutter="16">
          <a-col v-if="original && !category && shown('status')" :xs="24">
            <a-form-item label="状态"><span>{{ display(original, 'status') }}</span></a-form-item>
          </a-col>
          <a-col v-if="shown(link) && relation()" :xs="24" :sm="12">
            <a-form-item :label="labels[link]" :name="link" :required="writable(link) && needed(link)" :data-change-field="link">
              <CommonSelect v-if="writable(link)" type="materialGalleryCategory" :value="draft[link]"
                :historical-label="sourceLabel" :exclude-values="category && original ? [original.id] : []"
                :placeholder="'请选择' + labels[link]" :disabled="locked" @change="choose" />
              <span v-else>{{ sourceLabel || '—' }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="category && shown('sortOrder')" :xs="24" :sm="12">
            <a-form-item label="排序" name="sortOrder" data-change-field="sortOrder">
              <a-input-number v-if="writable('sortOrder')" v-model:value="draft.sortOrder" :min="0" :max="2147483647"
                :precision="0" class="sort-order" />
              <span v-else>{{ draft.sortOrder ?? '—' }}</span>
            </a-form-item>
          </a-col>
          <a-col v-for="key in visible" :key="key" :xs="24" :sm="key === 'remark' ? 24 : 12">
            <a-form-item :label="labels[key]" :name="key" :required="writable(key) && needed(key)" :data-change-field="key">
              <span v-if="!writable(key)" class="readonly-text">{{ draft[key] || '—' }}</span>
              <a-textarea v-else-if="key === 'remark'" v-model:value="draft.remark" :maxlength="lengths.remark" :auto-size="{ minRows: 2, maxRows: 5 }" />
              <a-input v-else v-model:value="draft[key]" :maxlength="lengths[key]"
                :placeholder="key === 'code' && !original ? '留空自动生成' : '请输入' + labels[key]" />
            </a-form-item>
          </a-col>
          <a-col v-if="shown('picture')" :xs="24">
            <a-form-item label="附件" name="picture" :required="writable('picture') && needed('picture')" data-change-field="picture">
              <a-form-item-rest>
                <a-space wrap>
                  <span v-if="staged && stageWorkbook(staged.name)">工作簿待保存，保存后可预览</span>
                  <a-button v-else-if="draft.picture === true && isWorkbook(original)" :disabled="locked" @click="workbook = true">预览 Excel</a-button>
                  <a-button v-else-if="draft.picture" :disabled="locked" @click="preview?.showPreview({ fileName: title, type: 'image/png' })">
                    {{ staged ? '预览待保存图片' : '查看原图' }}
                  </a-button>
                  <span v-else-if="!writable('picture')">—</span>
                  <span v-else-if="draft.picture === null && original?.picture">保存后移除附件</span>
                  <FileUpload v-if="writable('picture')" single-slot list-type="text" :disabled="locked" :max-upload-size="1" :max-size="10"
                    :accept="attachmentTypes" :button-text="draft.picture ? '替换附件' : '上传附件'" :upload-handler="upload" />
                  <a-button v-if="writable('picture') && draft.picture" danger :disabled="locked" @click="removePicture">移除</a-button>
                  <a-button v-if="writable('picture') && original?.picture && draft.picture !== true" :disabled="locked"
                    @click="restorePicture">恢复原件</a-button>
                  <span v-if="uploading">上传中</span>
                </a-space>
              </a-form-item-rest>
            </a-form-item>
          </a-col>
        </a-row>
        <ReferenceValues v-if="draft[link] && shown(link) && relation()" source="materialGalleryCategory" :label="labels[link]"
          :id="draft[link] ?? undefined" :enabled="can('query') && !failed" />
        <InlineFields :unsaved="dirty" :disabled="!editableDraft || locked" />
        <ArchiveSummary :fields="summary" />
      </a-form>
    </a-spin>
    <FilePreviewModal v-if="isOpen && shown('picture')" ref="preview" :content-reader="readPicture" />
    <WorkbookPreview v-if="workbook && isOpen && original && shown('picture') && draft.picture === true && isWorkbook(original)"
      :category="category" :row="original" @close="workbook = false" />
    <template #footer>
      <a-space>
        <a-button :disabled="busy" @click="requestClose">{{ editableDraft && (!original || dirty) ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="editableDraft"
          type="primary"
          data-design-button="保存"
          :loading="saving"
          :disabled="locked || (!!original && !dirty) || !extra.ready.value || !!extra.problem.value"
          @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import FilePreviewModal from '/@/components/support/file-preview-modal/index.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { isRequired, missingRequired } from '/@/components/business/design/required-fields';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { galleryApi, galleryCategoryApi } from '/@/api/business/material/gallery/gallery-api';
  import type { CategoryOption, Gallery, GalleryDraft } from '/@/api/business/material/gallery/gallery-model';
  import { access, attachmentTypes, changes, isWorkbook, lengths, display, option, stageWorkbook, valid, type Field } from './rules';
  import WorkbookPreview from './workbook.vue';

  const props = defineProps<{ category: boolean; parent?: CategoryOption; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ saved: [id?: Id] }>();
  const category = props.category;
  const api = category ? galleryCategoryApi : galleryApi;
  const { can, view, write, relation, add, permitted, labels, title, link, resource, required, searchable, audit, formFields } =
    access(category, useUserStore());
  const target = ref<CategoryOption>();
  const choosing = ref(false);
  const uploading = ref(false);
  const staged = shallowRef<File>();
  const workbook = ref(false);
  const preview = ref<InstanceType<typeof FilePreviewModal>>();
  const extra = useInlineFields(resource);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const draft = ref<GalleryDraft>({});
  const original = ref<Gallery>();
  const initial = ref<GalleryDraft>({});
  const appearance = computed(() => extra.design.schema.value?.appearance);
  const shown = (key: Field) => view(key) && extra.design.shown(key);
  const needed = (key: Field) => required.includes(key) || (!!original.value && key === 'code') || isRequired(appearance.value, key);
  const visible = computed(() => searchable.filter(shown));
  const summary = computed(() => {
    const row = original.value;
    return row ? audit.filter(shown).map((key) => ({ key, title: labels[key], text: display(row, key) })) : [];
  });
  const loading = ref(false),
    saving = ref(false),
    failed = ref(''),
    stale = ref(''),
    isOpen = ref(false);
  const retryTarget = ref<{ id: Id; version?: number }>();
  const busy = computed(() => loading.value || saving.value || choosing.value || uploading.value || workbook.value);
  const locked = computed(() => busy.value || !!stale.value);
  const mayEdit = (row?: Gallery) => (row ? permitted('update', row) : add(props.parent));
  const editableDraft = computed(() => isOpen.value && !loading.value && !failed.value && mayEdit(original.value) &&
    (extra.writable.value || formFields.some((key) => shown(key) && write(key, original.value))));
  const writable = (key: Field) => editableDraft.value && shown(key) && write(key, original.value);
  const panelTitle = computed(() => {
    const section = title;
    if (loading.value || failed.value) return section;
    return (original.value ? (editableDraft.value ? '编辑' : '查看') : '新建') + section;
  });
  const sourceLabel = computed(() => {
    if (!relation() || !draft.value[link]) return undefined;
    if (target.value?.id === draft.value[link]) return target.value?.label;
    return original.value?.[link] === draft.value[link] ? (category ? original.value?.parentLabel : original.value?.categoryLabel) : undefined;
  });
  const patch = computed(() => changes(category, draft.value, original.value, writable, target.value));
  const dirty = computed(() => editableDraft.value && (extra.dirty.value || (original.value
    ? Object.keys(patch.value).length > 0
    : formFields.some(key => writable(key) && Reflect.get(draft.value, key) !== Reflect.get(initial.value, key)))));
  let sequence = 0;
  let session = captureSession();
  const current = (token: number) => token === sequence && isOpen.value && isCurrentSession(session) && can('query');
  function clearValues() {
    preview.value?.close();
    staged.value = undefined;
    target.value = undefined;
    extra.discardLoad();
    original.value = undefined;
    draft.value = {};
    initial.value = {};
  }
  function close() {
    if (busy.value) return;
    // 提交结果不明时不回收文件，避免与在途绑定争用。
    if (!stale.value) discardStaged();
    sequence++;
    isOpen.value = false;
    retryTarget.value = undefined;
    failed.value = '';
    stale.value = '';
    clearValues();
  }
  async function requestClose() {
    if (!isOpen.value) return true;
    if (busy.value) return false;
    return panel.value?.requestClose() ?? false;
  }
  // 初次打开与保存后回读共用同一套权限、默认值和扩展字段基线。回读时不卸载原表单。
  async function load(token: number, id?: Id, previousVersion?: number) {
    const row = id ? (await api.queryDetail(id)).data : undefined;
    if (!current(token)) return false;
    if (id && (!row || row.id !== id || !Number.isSafeInteger(row.version) || row.version < (previousVersion ?? 0))) {
      throw new Error('档案或版本不可用');
    }
    const values: GalleryDraft = {};
    target.value = undefined;
    staged.value = undefined;
    preview.value?.close();
    if (row) {
      for (const key of searchable) if (view(key) && row[key] != null) values[key] = row[key];
      if (category && view('sortOrder')) values.sortOrder = row.sortOrder;
      if (relation() && row[link]) values[link] = row[link] ?? undefined;
      if (view('picture') && row.picture) values.picture = true;
    } else if (props.parent && relation() && write(link)) {
      target.value = props.parent;
      values[link] = props.parent.id;
    }
    await extra.load(row?.id, row?.version, false, row, mayEdit(row));
    if (!current(token)) return false;
    if (retryTarget.value && (!extra.ready.value || extra.problem.value)) throw new Error('最新扩展字段未就绪');
    original.value = row;
    draft.value = values;
    initial.value = { ...values };
    retryTarget.value = undefined;
    failed.value = '';
    loading.value = false;
    await nextTick();
    if (!current(token)) return false;
    panel.value?.resetChanges();
    return true;
  }
  async function choose(id?: Id | Id[]) {
    if (locked.value || !writable(link)) return;
    if (!id) {
      target.value = undefined;
      draft.value[link] = undefined;
      return;
    }
    if (typeof id !== 'string') return;
    const token = sequence;
    choosing.value = true;
    try {
      const { data } = await galleryCategoryApi.queryDetail(id);
      if (!current(token) || !writable(link)) return;
      const loaded = option(id, data);
      if (!loaded) {
        message.warning('分类不可用，请重新选择');
        return;
      }
      target.value = loaded;
      draft.value[link] = loaded.id;
    } catch (error) {
      if (current(token)) errorReporter.captureError(error);
    } finally {
      choosing.value = false;
    }
  }
  function discardStaged() {
    const key = draft.value.picture;
    if (!staged.value || typeof key !== 'string' || !current(sequence)) return;
    const at = captureSession();
    void api.discard(key, original.value).catch((error) => {
      if (isCurrentSession(at)) errorReporter.captureError(error);
    });
    staged.value = undefined;
  }
  function removePicture() {
    if (locked.value || !writable('picture')) return;
    preview.value?.close();
    discardStaged();
    draft.value.picture = original.value?.picture ? null : undefined;
  }
  function restorePicture() {
    if (locked.value || !writable('picture') || !original.value?.picture) return;
    removePicture();
    draft.value.picture = true;
  }
  async function readPicture() {
    if (!shown('picture') || !current(sequence)) throw new Error('图片权限已变化');
    if (staged.value && writable('picture') && !stageWorkbook(staged.value.name)) return staged.value;
    const row = original.value, token = sequence;
    if (!row?.picture || isWorkbook(row) || !valid(row) || draft.value.picture !== true) throw new Error('当前图片不可用');
    const blob = await api.picture(row);
    if (!current(token) || !shown('picture') || draft.value.picture !== true) throw new Error('当前图片已变化');
    return blob;
  }
  async function upload(file: File) {
    const token = sequence;
    if (locked.value || !writable('picture') || !current(token)) return;
    uploading.value = true;
    try {
      const { data } = await api.upload(file, original.value);
      if (!current(token) || !writable('picture')) return;
      if (typeof data !== 'string' || !/^[1-9]\d*$/.test(data)) throw new Error('附件上传结果无效');
      preview.value?.close();
      discardStaged();
      staged.value = file;
      draft.value.picture = data;
    } catch (error) {
      if (current(token)) errorReporter.captureError(error);
    } finally {
      uploading.value = false;
    }
  }
  async function open(id?: Id) {
    if (busy.value || isOpen.value || !can('query') || (!id && !mayEdit())) return;
    const token = ++sequence;
    session = captureSession();
    isOpen.value = true;
    loading.value = true;
    try {
      await load(token, id);
    } catch (error) {
      if (!current(token)) return;
      failed.value = '档案加载失败，请关闭后重新查询';
      errorReporter.captureError(error);
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  async function readSaved(token: number) {
    const target = retryTarget.value;
    if (!target || !current(token)) return false;
    try {
      return await load(token, target.id, target.version);
    } catch (error) {
      if (current(token)) {
        clearValues();
        if (readSaveFailure(error).code === 30005) {
          retryTarget.value = undefined;
          failed.value = title + '已保存，当前已无权查看该记录。';
        } else failed.value = title + '已保存，未能读取最新详情。请重新读取，无需再次保存。';
        errorReporter.captureError(error);
      }
      return false;
    }
  }
  async function retryRead() {
    if (busy.value || !retryTarget.value || !current(sequence)) return;
    const token = ++sequence;
    loading.value = true;
    try {
      await readSaved(token);
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  async function save() {
    const token = sequence;
    if (locked.value || !editableDraft.value || !current(token) || !mayEdit(original.value)) return false;
    const row = original.value,
      values = patch.value;
    if (!category && writable(link) && !draft.value.categoryId) {
      message.warning('请选择所属分类');
      return false;
    }
    if ((draft.value[link] ?? null) !== (row?.[link] ?? null) && draft.value[link] && target.value?.id !== draft.value[link]) {
      message.warning('请重新选择' + labels[link]);
      return false;
    }
    const allowed = (key: string) => formFields.some((item) => item === key && writable(item));
    const issue = mainViolation(appearance.value, draft.value, row, allowed);
    const missing = visible.value.find((key) => writable(key) && needed(key) && !draft.value[key]?.trim() &&
      (!row || !!row[key]?.trim())) || missingRequired(appearance.value, draft.value, row, allowed);
    if (issue || missing) {
      message.warning(issue?.message || '请填写' + labels[missing as Field]);
      return false;
    }
    if (!extra.validate()) return false;
    if (row && !Object.keys(values).length && !extra.dirty.value) {
      message.info('没有需要保存的修改');
      return true;
    }
    saving.value = true;
    let started = false;
    let saved = false;
    let id = row?.id;
    try {
      const restore = panel.value?.captureScroll?.();
      const config = extra.design.actionConfig();
      const input = extra.attach(values);
      started = true;
      if (row) await api.update({ ...input, id: row.id, version: row.version }, config);
      else id = (await api.add(input, config))?.data;
      if (!current(token)) return false;
      saved = true;
      staged.value = undefined;
      if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id)) {
        id = undefined;
        clearValues();
        failed.value = title + '已保存，但未获得有效记录编号。请关闭后到列表核对，无需重新创建。';
        return false;
      }
      retryTarget.value = { id, version: row?.version };
      if (!(await readSaved(token)) || !current(token)) return false;
      message.success(title + '已保存');
      await restore?.();
      return current(token);
    } catch (error) {
      if (!current(token)) return false;
      if (started && !saved) {
        const { code } = readSaveFailure(error);
        if (code === 30005) {
          clearValues();
          failed.value = title + '操作权限已变化，请关闭后重新查询。';
        } else if (!code || code === 30004) stale.value = '保存结果未知。请关闭后在列表核对，避免重复提交。';
        else if (code === 30038) stale.value = '档案或权限已变化，请关闭后重新查询。';
      }
      errorReporter.captureError(error);
      return false;
    } finally {
      if (token === sequence) saving.value = false;
      if (saved && current(token)) emit('saved', id);
    }
  }
  onBeforeUnmount(() => {
    sequence++;
  });
  const recordId = computed(() => original.value?.id ?? retryTarget.value?.id);
  defineExpose({ open, isOpen, busy, dirty, recordId, requestClose });
</script>

<style scoped>
  .sort-order { width: 100%; }
  .readonly-text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
