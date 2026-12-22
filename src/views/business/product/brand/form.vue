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
              label="品牌编码"
              name="code"
              :rules="writable('code') ? [{ required: true, whitespace: true, message: '请填写品牌编码' }] : []"
            >
              <a-input v-model:value="draft.code" :disabled="!writable('code')" :maxlength="64" allow-clear />
              <span v-if="!writable('code')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('name')" :xs="24" :md="12">
            <a-form-item
              label="品牌名称"
              name="name"
              :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写品牌名称' }] : []"
            >
              <a-input v-model:value="draft.name" :disabled="!writable('name')" :maxlength="160" allow-clear />
              <span v-if="!writable('name')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('tianxinCode')" :xs="24" :md="12">
            <a-form-item label="天心代码" name="tianxinCode">
              <a-input v-model:value="draft.tianxinCode" :disabled="!writable('tianxinCode')" :maxlength="64" allow-clear />
              <span v-if="!writable('tianxinCode')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('grossMarginRate')" :xs="24" :md="12">
            <a-form-item label="目标毛利率（%）" name="grossMarginRate">
              <a-input-number
                v-model:value="draft.grossMarginRate"
                :disabled="!writable('grossMarginRate')"
                :min="0"
                max="100"
                :precision="4"
                :string-mode="true"
                style="width: 100%"
              />
              <span v-if="!writable('grossMarginRate')" class="ant-form-item-explain-error">【无修改权限】</span>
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
  import { useCatalogEditor, translations } from '/@/components/business/product/catalog';
  const emit = defineEmits<{ reloadList: [] }>();
  const { formRef, open, saving, loading, title, draft, original, writable, view, save, showModal, close } = useCatalogEditor(
    'productBrand',
    [
      { key: 'code', title: '品牌编码', required: true },
      { key: 'name', title: '品牌名称', required: true },
      { key: 'tianxinCode', title: '天心代码' },
      { key: 'grossMarginRate', title: '目标毛利率（%）' },
      ...translations,
      { key: 'remark', title: '备注' },
    ],
    () => emit('reloadList')
  );
  defineExpose({ showModal });
</script>
