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
          <a-col v-if="view('name')" :xs="24" :md="12">
            <a-form-item
              label="风格名称"
              name="name"
              :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写风格名称' }] : []"
            >
              <a-input v-model:value="draft.name" :disabled="!writable('name')" :maxlength="160" allow-clear />
              <span v-if="!writable('name')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('workMinutes')" :xs="24" :md="12">
            <a-form-item label="参考工时（分钟/件）" name="workMinutes">
              <a-input-number
                v-model:value="draft.workMinutes"
                :disabled="!writable('workMinutes')"
                :min="0"
                max="99999999999999.9999"
                :precision="4"
                :string-mode="true"
                style="width: 100%"
              />
              <span v-if="!writable('workMinutes')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('remark')" :xs="24" :md="24">
            <a-form-item label="备注" name="remark">
              <a-textarea v-model:value="draft.remark" :disabled="!writable('remark')" :maxlength="1000" :rows="3" show-count />
              <span v-if="!writable('remark')" class="ant-form-item-explain-error">【无修改权限】</span>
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
    'productStyle',
    [
      { key: 'name', title: '风格名称', required: true },
      { key: 'workMinutes', title: '参考工时（分钟/件）' },
      { key: 'remark', title: '备注' },
    ],
    () => emit('reloadList')
  );
  defineExpose({ showModal });
</script>
