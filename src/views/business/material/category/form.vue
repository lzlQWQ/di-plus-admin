<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :draft="trackedDraft"
    :change-labels="changeLabels"
    :tracking-ready="!loading"
    :save-changes="busy || readOnly || blocked ? undefined : save"
    :title="loading || original.id ? title + '详情' : '新建' + title"
    :navigation="loading || original.id ? navigation : undefined"
    :dirty="dirty"
    :busy="busy"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" :message="blocked" show-icon />
      <a-form v-if="open && !loading" ref="formRef" :model="draft" layout="vertical" :disabled="busy" class="material-form">
        <a-card
          v-if="
            view('code') ||
            view('name') ||
            view('parentId') ||
            view('kindId') ||
            view('sortOrder') ||
            view('inspectionFree') ||
            view('shelfLife') ||
            view('remark')
          "
          size="small"
          title="分类信息"
          ><a-row :gutter="20">
            <a-col v-if="view('code')" :xs="24" :md="12"
              ><a-form-item
                name="code"
                label="分类编码"
                :rules="original.id && writable('code') ? [{ required: true, message: '请填写分类编码' }] : []"
                ><a-input
                  v-model:value="draft.code"
                  :placeholder="original.id ? undefined : '留空自动生成，也可输入旧编码'"
                  :disabled="!writable('code') || busy"
                  :maxlength="32"
                  allow-clear
                />
                <div v-if="!original.autoCode && !writable('code') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('name')" :xs="24" :md="12"
              ><a-form-item name="name" label="分类名称" :rules="writable('name') ? [{ required: true, message: '请填写分类名称' }] : []"
                ><a-input v-model:value="draft.name" :disabled="!writable('name') || busy" :maxlength="100" allow-clear />
                <div v-if="!writable('name') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('parentId')" :xs="24" :md="12"
              ><a-form-item name="parentId" label="上级分类"
                ><CategoryTreeSelect
                  material
                  v-model:value="draft.parentId"
                  :disabled="!writable('parentId') || busy"
                  :exclude-id="original.id"
                  placeholder="留空为顶级分类"
                />
                <div v-if="!writable('parentId') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('kindId')" :xs="24" :md="12"
              ><a-form-item name="kindId" label="物料类型" :rules="writable('kindId') ? [{ required: true, message: '请填写物料类型' }] : []"
                ><DictSelect
                  :value="draft.kindId ?? undefined"
                  @update:value="draft.kindId = $event"
                  :disabled="!writable('kindId') || busy"
                  use-id
                  mode="default"
                  width="100%"
                  :dict-code="MATERIAL_KIND"
                />
                <div v-if="!writable('kindId') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('sortOrder')" :xs="24" :md="12"
              ><a-form-item name="sortOrder" label="排序号"
                ><a-input-number
                  v-model:value="draft.sortOrder"
                  :disabled="!writable('sortOrder') || busy"
                  :precision="0"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!writable('sortOrder') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('inspectionFree')" :xs="24" :md="12"
              ><a-form-item name="inspectionFree" label="免检"
                ><a-switch
                  :checked="draft.inspectionFree ?? false"
                  @update:checked="draft.inspectionFree = !!$event"
                  :disabled="!writable('inspectionFree') || busy"
                />
                <div v-if="!writable('inspectionFree') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('shelfLife')" :xs="24" :md="12"
              ><a-form-item name="shelfLife" label="保质期（天）"
                ><a-input-number
                  v-model:value="draft.shelfLife"
                  :disabled="!writable('shelfLife') || busy"
                  :precision="0"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!writable('shelfLife') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('remark')" :xs="24" :md="24"
              ><a-form-item name="remark" label="备注"
                ><a-textarea v-model:value="draft.remark" :disabled="!writable('remark') || busy" :maxlength="1000" :rows="3" show-count />
                <div v-if="!writable('remark') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
          </a-row></a-card
        >
      </a-form>
      <a-descriptions v-if="open && !loading && original.id" :column="1" bordered size="small">
        <a-descriptions-item
          v-for="field in details.filter((f) => ['disabledFlag', 'createBy', 'createTime', 'updateBy', 'updateTime'].includes(f.key))"
          :key="field.key"
          :label="field.title"
          >{{ field.text }}</a-descriptions-item
        >
      </a-descriptions>
    </a-spin>
    <template #footer="{ close: closePanel }">
      <a-space style="margin-right: auto">
        <a-button :disabled="busy" @click="closePanel()">{{ readOnly ? '关闭' : '取消' }}</a-button>
        <a-button
          v-if="!readOnly"
          v-privilege="original.id ? 'material:category:update' : 'material:category:add'"
          type="primary"
          :loading="saving"
          :disabled="busy || loading || !!blocked"
          @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { fields } from '/@/constants/business/material/category/category-const';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import { MATERIAL_KIND } from '/@/constants/support/dict-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import { useCatalogEditor } from '/@/components/business/product/catalog';
  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const {
    panel,
    requestClose,
    changeLabels,
    trackedDraft,
    blocked,
    formRef,
    open,
    saving,
    loading,
    title,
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
  } = useCatalogEditor('materialCategory', fields, (id) => emit('reloadList', id));
  const busy = saving;

  defineExpose({ showModal, open, dirty, saving: busy, requestClose });
</script>
<style scoped lang="less">
  .material-form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    background: var(--ant-color-bg-layout, #f5f6f8);
    padding: 12px;
    margin-bottom: 12px;
  }
  .denied {
    color: var(--ant-color-error, #cf1322);
  }
</style>
