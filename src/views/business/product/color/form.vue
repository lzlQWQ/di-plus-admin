<template>
  <RecordPanel
    :dialog-width="860"
    ref="panel"
    :open="open"
    :draft="trackedDraft"
    :change-labels="changeLabels"
    :tracking-ready="!loading"
    :save-changes="readOnly || blocked ? undefined : save"
    :title="panelTitle"
    :navigation="loading || original.id ? navigation : undefined"
    :dirty="dirty"
    :busy="saving"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" :message="blocked" show-icon />
      <div v-if="open && !loading && !unavailable && view('imageFileId')" class="color-photo" :inert="saving || undefined" data-change-field="imageFileId">
        <ProductPhoto label="色图" :width="104" :editable="writable('imageFileId')" :file="photo" @pending="saving = $event" @change="onImage" />
      </div>
      <a-form v-if="open && !loading && !readOnly" ref="formRef" :inert="saving || undefined" :model="draft" layout="vertical" :disabled="saving">
        <a-row :gutter="20">
          <a-col v-if="view('code')" :xs="24" :md="12">
            <a-form-item
              label="颜色编码"
              name="code"
              :rules="original.id && writable('code') ? [{ required: true, whitespace: true, message: '请填写颜色编码' }] : []"
            >
              <a-input
                v-model:value="draft.code"
                :placeholder="original.id ? undefined : '留空自动生成，也可输入旧编码'"
                :disabled="!writable('code')"
                :maxlength="64"
                allow-clear
              />
            </a-form-item>
          </a-col>
          <a-col v-if="view('name')" :xs="24" :md="12">
            <a-form-item
              label="颜色名称"
              name="name"
              :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写颜色名称' }] : []"
            >
              <a-input v-model:value="draft.name" :disabled="!writable('name')" :maxlength="160" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="view('categoryId')" :xs="24" :md="12">
            <a-form-item
              label="颜色分类"
              name="categoryId"
              data-change-field="categoryId"
              :rules="
                writable('categoryId') && (!original.id || !!original.categoryId)
                  ? [{ required: true, whitespace: true, message: '请选择颜色分类' }]
                  : []
              "
            >
              <CategoryTreeSelect
                v-model:value="draft.categoryId"
                :disabled="!writable('categoryId') || (!!original.id && !user.hasPermission('product:color:move'))"
                color
              />
            </a-form-item>
          </a-col>
          <a-col v-if="view('commonFlag')" :xs="24" :md="12">
            <a-form-item
              label="常用色"
              name="commonFlag"
              data-change-field="commonFlag"
              :rules="original.id && writable('commonFlag') ? [{ required: true, message: '请填写常用色' }] : []"
            >
              <BooleanSelect
                :value="draft.commonFlag ?? undefined"
                :disabled="!writable('commonFlag') || saving"
                style="width: 100%"
                placeholder="默认为否"
                @update:value="draft.commonFlag = $event"
              />
            </a-form-item>
          </a-col>
          <a-col v-if="view('customerColorCode')" :xs="24" :md="12">
            <a-form-item label="客户色号" name="customerColorCode">
              <a-input v-model:value="draft.customerColorCode" :disabled="!writable('customerColorCode')" :maxlength="64" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="view('customerColorName')" :xs="24" :md="12">
            <a-form-item label="客户色名" name="customerColorName">
              <a-input v-model:value="draft.customerColorName" :disabled="!writable('customerColorName')" :maxlength="160" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="view('sortOrder')" :xs="24" :md="12">
            <a-form-item
              label="排序号"
              name="sortOrder"
              :rules="original.id && writable('sortOrder') ? [{ required: true, message: '请填写排序号' }] : []"
            >
              <a-input-number
                v-model:value="draft.sortOrder"
                :disabled="!writable('sortOrder')"
                :min="0"
                :max="2147483647"
                :precision="0"
                placeholder="默认为 0"
                style="width: 100%"
              />
            </a-form-item>
          </a-col>
          <template v-for="translation in translations" :key="translation.key">
            <a-col v-if="view(translation.key)" :xs="24" :md="12" :xl="6">
              <a-form-item :label="translation.title" :name="translation.key" :data-change-field="translation.key">
                <a-input v-model:value="draft[translation.key]" :disabled="!writable(translation.key)" :maxlength="200" allow-clear />
              </a-form-item>
            </a-col>
          </template>
        </a-row>
      </a-form>
      <ReferenceValues v-if="open && !loading && !unavailable && readOnly && view('categoryId') && original.categoryId"
        source="productColorCategory" label="颜色分类" :id="original.categoryId" :enabled="user.hasPermission('product:color:query') && view('categoryId')" />
      <InlineFields :unsaved="dirty" v-if="open && !loading && !unavailable" :disabled="saving || readOnly" />
      <template v-if="open && !loading && original.id">
        <ArchiveSummary v-if="visibleDetails.length" :fields="visibleDetails" />
        <a-empty v-else-if="readOnly && !view('imageFileId')" description="暂无可查看字段" />
      </template>
    </a-spin>
    <template #footer="{ close: closePanel }">
      <a-space style="margin-right: auto">
        <a-button :disabled="saving" @click="closePanel()">{{ readOnly ? '关闭' : '取消' }}</a-button>
        <a-button v-if="!readOnly" type="primary" :loading="saving" :disabled="loading || !!blocked" data-design-button="保存" @click="save">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import { computed, shallowRef, watch } from 'vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { useCatalogEditor, translations } from '/@/components/business/product/catalog';
  const user = useUserStore();
  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const {
    panel,
    requestClose,
    changeLabels,
    trackedDraft,
    blocked,
    unavailable,
    formRef,
    open,
    saving,
    loading,
    panelTitle,
    dirty,
    readOnly,
    details,
    draft,
    original,
    writable,
    view,
    save,
    showModal,
    close,
  } = useCatalogEditor(
    'productColor',
    [
      { key: 'code', title: '颜色编码' },
      { key: 'name', title: '颜色名称', required: true },
      { key: 'categoryId', title: '颜色分类', required: true, move: true },
      { key: 'commonFlag', title: '常用色' },
      { key: 'customerColorCode', title: '客户色号' },
      { key: 'customerColorName', title: '客户色名' },
      { key: 'sortOrder', title: '排序号' },
      { key: 'imageFileId', title: '色图' },
      ...translations,
    ],
    (id) => emit('reloadList', id)
  );
  const visibleDetails = computed(() => details.value.filter((field) => field.key !== 'imageFileId'));
  const photo = shallowRef<UploadPreviewFile>();
  watch(original, (row) => {
    photo.value = row.imageFile ?? undefined;
  });
  function onImage(file?: UploadPreviewFile) {
    if (!open.value || !writable('imageFileId')) return;
    photo.value = file;
    draft.value.imageFileId = file?.id ?? null;
  }
  defineExpose({ showModal, open, dirty, saving, requestClose });
</script>
<style scoped>
  .color-photo {
    margin-bottom: 12px;
  }
</style>
