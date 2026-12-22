<template>
  <RecordPanel
    :open="open"
    :title="readOnly ? title + '详情' : (original.id ? '编辑' : '新建') + title"
    :navigation="readOnly || original.id ? navigation : undefined"
    :dirty="dirty"
    :busy="saving"
    @close="close"
  >
    <a-spin :spinning="loading">
      <template v-if="readOnly && !loading">
        <a-descriptions v-if="details.length" :column="1" bordered size="small">
          <a-descriptions-item v-for="field in details" :key="field.key" :label="field.title">
            <span style="white-space: pre-wrap; overflow-wrap: anywhere">{{ field.text }}</span>
          </a-descriptions-item>
        </a-descriptions>
        <a-empty v-else description="暂无可查看字段" />
      </template>
      <a-form v-else-if="open && !loading" ref="formRef" :model="draft" layout="vertical" :disabled="saving">
        <a-row :gutter="20">
          <a-col v-if="view('code')" :xs="24" :md="12">
            <a-form-item
              label="尺码组编码"
              name="code"
              :rules="writable('code') ? [{ required: true, whitespace: true, message: '请填写尺码组编码' }] : []"
            >
              <a-input v-model:value="draft.code" :disabled="!writable('code')" :maxlength="64" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="view('name')" :xs="24" :md="12">
            <a-form-item
              label="尺码组名称"
              name="name"
              :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写尺码组名称' }] : []"
            >
              <a-input v-model:value="draft.name" :disabled="!writable('name')" :maxlength="160" allow-clear />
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
        </a-row>
      </a-form>
    </a-spin>
    <template #footer="{ close: requestClose }">
      <a-space style="margin-right: auto">
        <a-button :disabled="saving" @click="requestClose()">{{ readOnly ? '关闭' : '取消' }}</a-button>
        <a-button v-if="!readOnly" type="primary" :loading="saving" :disabled="loading" @click="save">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import { useCatalogEditor } from '/@/components/business/product/catalog';
  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const { formRef, open, saving, loading, title, dirty, readOnly, details, draft, original, writable, view, save, showModal, close } =
    useCatalogEditor(
      'productSizeGroup',
      [
        { key: 'code', title: '尺码组编码', required: true },
        { key: 'name', title: '尺码组名称', required: true },
        { key: 'sortOrder', title: '排序号' },
      ],
      (id) => emit('reloadList', id)
    );
  defineExpose({ showModal, open, dirty, saving, close });
</script>
