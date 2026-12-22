<template>
  <a-modal
    :open="open"
    :title="(original.id ? '编辑' : '新建') + title"
    width="80%"
    :mask-closable="false"
    :closable="!saving"
    :keyboard="!saving"
    destroy-on-close
    @cancel="close"
  >
    <a-spin :spinning="loading">
      <a-form v-if="open && !loading" ref="formRef" :model="draft" layout="vertical" :disabled="saving">
        <a-row :gutter="20">
          <a-col v-if="view('code')" :xs="24" :md="12">
            <a-form-item
              label="颜色编码"
              name="code"
              :rules="writable('code') ? [{ required: true, whitespace: true, message: '请填写颜色编码' }] : []"
            >
              <a-input v-model:value="draft.code" :disabled="!writable('code')" :maxlength="64" allow-clear />
              <span v-if="!writable('code')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('name')" :xs="24" :md="12">
            <a-form-item
              label="颜色名称"
              name="name"
              :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写颜色名称' }] : []"
            >
              <a-input v-model:value="draft.name" :disabled="!writable('name')" :maxlength="160" allow-clear />
              <span v-if="!writable('name')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('categoryId')" :xs="24" :md="12">
            <a-form-item
              label="颜色分类"
              name="categoryId"
              :rules="
                writable('categoryId') && (!original.id || !!original.categoryId)
                  ? [{ required: true, whitespace: true, message: '请选择颜色分类' }]
                  : []
              "
            >
              <CategoryTreeSelect v-model:value="draft.categoryId" :disabled="!writable('categoryId')" color />
              <span v-if="original.id && !user.hasPermission('product:color:move')" class="ant-form-item-explain-error">
                【无修改权限】缺少移动操作权限
              </span>
              <span v-else-if="!writable('categoryId')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('commonFlag')" :xs="24" :md="12">
            <a-form-item
              label="常用色"
              name="commonFlag"
              :rules="original.id && writable('commonFlag') ? [{ required: true, message: '请填写常用色' }] : []"
            >
              <BooleanSelect
                :value="draft.commonFlag ?? undefined"
                :disabled="!writable('commonFlag') || saving"
                style="width: 100%"
                placeholder="默认为否"
                @update:value="draft.commonFlag = $event"
              />
              <span v-if="!writable('commonFlag')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('customerColorCode')" :xs="24" :md="12">
            <a-form-item label="客户色号" name="customerColorCode">
              <a-input v-model:value="draft.customerColorCode" :disabled="!writable('customerColorCode')" :maxlength="64" allow-clear />
              <span v-if="!writable('customerColorCode')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('customerColorName')" :xs="24" :md="12">
            <a-form-item label="客户色名" name="customerColorName">
              <a-input v-model:value="draft.customerColorName" :disabled="!writable('customerColorName')" :maxlength="160" allow-clear />
              <span v-if="!writable('customerColorName')" class="ant-form-item-explain-error">【无修改权限】</span>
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
              <span v-if="!writable('sortOrder')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('imageFileId')" :xs="24" :md="12">
            <a-form-item label="色图" name="imageFileId">
              <FileUpload
                :default-file-list="images"
                :folder="FILE_FOLDER_TYPE_ENUM.COMMON.value"
                :max-size="10"
                :max-upload-size="1"
                accept=".png,.jpg,.jpeg,.webp"
                :disabled="!writable('imageFileId') || saving"
                button-text="上传色图"
                @change="onImage"
              />
              <span v-if="!writable('imageFileId')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <template v-for="translation in translations" :key="translation.key">
            <a-col v-if="view(translation.key)" :xs="24" :md="12" :xl="6">
              <a-form-item :label="translation.title" :name="translation.key">
                <a-input v-model:value="draft[translation.key]" :disabled="!writable(translation.key)" :maxlength="200" allow-clear />
                <span v-if="!writable(translation.key)" class="ant-form-item-explain-error">【无修改权限】</span>
              </a-form-item>
            </a-col>
          </template>
        </a-row>
      </a-form>
    </a-spin>
    <template #footer>
      <div style="text-align: left">
        <a-space>
          <a-button :disabled="saving" @click="close">取消</a-button>
          <a-button type="primary" :loading="saving" :disabled="loading" @click="save">保存</a-button>
        </a-space>
      </div>
    </template>
  </a-modal>
</template>
<script setup lang="ts">
  import { useUserStore } from '/@/store/modules/system/user';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import { computed } from 'vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import { useCatalogEditor, translations } from '/@/components/business/product/catalog';
  const user = useUserStore();
  const emit = defineEmits<{ reloadList: [] }>();
  const { formRef, open, saving, loading, title, draft, original, writable, view, save, showModal, close } = useCatalogEditor(
    'productColor',
    [
      { key: 'code', title: '颜色编码', required: true },
      { key: 'name', title: '颜色名称', required: true },
      { key: 'categoryId', title: '颜色分类', required: true, move: true },
      { key: 'commonFlag', title: '常用色' },
      { key: 'customerColorCode', title: '客户色号' },
      { key: 'customerColorName', title: '客户色名' },
      { key: 'sortOrder', title: '排序号' },
      { key: 'imageFileId', title: '色图' },
      ...translations,
    ],
    () => emit('reloadList')
  );
  const images = computed(() => (original.value.imageFile ? [original.value.imageFile] : []));
  function onImage(files: UploadPreviewFile[]) {
    if (open.value && writable('imageFileId')) draft.value.imageFileId = files[0]?.id ?? null;
  }
  defineExpose({ showModal });
</script>
