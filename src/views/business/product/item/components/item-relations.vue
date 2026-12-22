<template>
  <a-card v-if="view('brands')" data-change-field="brands" title="品牌" size="small" :bordered="false">
    <template #extra>
      <a-button
        v-if="edit('brands') && user.hasPermission('product:brand:query')"
        type="primary"
        @click="draft.brands.push({ primaryFlag: !draft.brands.length })"
        >添加品牌</a-button
      >
      <a-button v-if="edit('brands')" danger :disabled="!checked.some(Boolean)" @click="remove">移除所选</a-button>
    </template>
    <p v-if="!readonly && !edit('brands')" class="denied">【无修改权限】</p>
    <a-empty v-if="!draft.brands.length" description="暂无关联品牌" />
    <a-row v-for="(row, i) in draft.brands" :key="row.id || i" :gutter="[12, 8]" align="middle" class="line">
      <a-col :xs="24" :sm="12">
        <CommonSelect
          v-if="!row.id && edit('brands') && user.hasPermission('product:brand:query')"
          v-model:value="row.brandId"
          type="productBrand"
          :exclude-values="draft.brands.flatMap((b) => (b !== row && b.brandId ? [b.brandId] : []))"
        />
        <span v-else>{{ row.brandName || row.brandId }}</span>
      </a-col>
      <a-col>
        <a-radio :checked="row.primaryFlag" :disabled="!edit('brands')" @change="primary(draft.brands, i)">主品牌</a-radio>
        <a-checkbox v-if="edit('brands')" v-model:checked="checked[i]" :disabled="!!row.id && draft.skus?.some((s) => s.itemBrandId === row.id)" />
      </a-col>
    </a-row>
  </a-card>
  <a-card v-if="view('images')" data-change-field="images" title="款式图片" size="small" :bordered="false">
    <p v-if="!readonly && !edit('images')" class="denied">【无修改权限】</p>
    <a-row :gutter="[16, 16]">
      <a-col v-for="group in ITEM_IMAGES" :key="group.type" :xs="24" :md="group.type === 3 ? 12 : 6">
        <a-form-item :label="group.title">
          <FileUpload
            v-if="edit('images')"
            :folder="FILE_FOLDER_TYPE_ENUM.COMMON.value"
            :default-file-list="files(group.type)"
            :multiple="group.limit > 1"
            :max-upload-size="group.limit"
            :max-size="10"
            accept=".jpg,.jpeg,.png,.webp"
            button-text="上传图片"
            @change="changeFiles(group.type, $event)"
          />
          <FilePreview v-else-if="files(group.type).length" :file-list="files(group.type)" :width="85" />
          <span v-else>—</span>
        </a-form-item>
      </a-col>
    </a-row>
  </a-card>
</template>
<script setup lang="ts">
  import { ref } from 'vue';
  import type { Draft } from '/@/api/business/product/item/item-model';
  import { useUserStore } from '/@/store/modules/system/user';
  import { ITEM_IMAGES } from '/@/constants/business/product/item/item-const';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import FilePreview from '/@/components/support/file-preview/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  const props = defineProps<{ readonly: boolean }>();
  const draft = defineModel<Draft>({ required: true });
  const user = useUserStore();
  const view = (field: string) => user.canViewField('productItem', field);
  const edit = (field: string) => !props.readonly && user.canEditField('productItem', field);
  function primary(rows: Draft['brands'], index: number) {
    rows.forEach((row, i) => {
      row.primaryFlag = i === index;
    });
  }
  const checked = ref<boolean[]>([]);
  function remove() {
    draft.value.brands = draft.value.brands.filter(
      (row, i) => !checked.value[i] || (row.id && draft.value.skus?.some((s) => s.itemBrandId === row.id))
    );
    checked.value = [];
    if (!draft.value.brands.some((row) => row.primaryFlag)) primary(draft.value.brands, 0);
  }
  function files(type: number) {
    return draft.value.images.flatMap((row) => (row.imageType === type && row.file ? [row.file] : []));
  }
  function changeFiles(type: number, list: UploadPreviewFile[]) {
    if (!edit('images')) return;
    const previous = draft.value.images;
    const next = list.flatMap((file, i) =>
      file.id
        ? [
            {
              ...previous.find((img) => img.fileId === file.id),
              fileId: file.id,
              file,
              imageType: type,
              sortOrder: i + 1,
            },
          ]
        : []
    );
    draft.value.images = [...previous.filter((row) => row.imageType !== type), ...next];
  }
</script>
<style scoped>
  .line + .line {
    margin-top: 10px;
  }
</style>
