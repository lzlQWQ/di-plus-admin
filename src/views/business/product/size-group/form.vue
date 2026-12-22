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
              label="尺码组编码"
              name="code"
              :rules="writable('code') ? [{ required: true, whitespace: true, message: '请填写尺码组编码' }] : []"
            >
              <a-input v-model:value="draft.code" :disabled="!writable('code')" :maxlength="64" allow-clear />
              <span v-if="!writable('code')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('name')" :xs="24" :md="12">
            <a-form-item
              label="尺码组名称"
              name="name"
              :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写尺码组名称' }] : []"
            >
              <a-input v-model:value="draft.name" :disabled="!writable('name')" :maxlength="160" allow-clear />
              <span v-if="!writable('name')" class="ant-form-item-explain-error">【无修改权限】</span>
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
  import { useCatalogEditor } from '/@/components/business/product/catalog';
  const emit = defineEmits<{ reloadList: [] }>();
  const { formRef, open, saving, loading, title, draft, original, writable, view, save, showModal, close } = useCatalogEditor(
    'productSizeGroup',
    [
      { key: 'code', title: '尺码组编码', required: true },
      { key: 'name', title: '尺码组名称', required: true },
      { key: 'sortOrder', title: '排序号' },
    ],
    () => emit('reloadList')
  );
  defineExpose({ showModal });
</script>
