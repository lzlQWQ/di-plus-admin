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
          <a-col v-if="view('parentId')" :xs="24" :md="12">
            <a-form-item label="上级分类" name="parentId">
              <CategoryTreeSelect
                v-model:value="draft.parentId"
                :disabled="!writable('parentId')"
                :color="color"
                :exclude-id="original.id"
                placeholder="不选择则为根分类"
              />
              <span
                v-if="original.id && !user.hasPermission(color ? 'product:color:move' : 'product:category:move')"
                class="ant-form-item-explain-error"
              >
                【无修改权限】缺少移动操作权限
              </span>
              <span v-else-if="!writable('parentId')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('code')" :xs="24" :md="12">
            <a-form-item
              label="分类编码"
              name="code"
              :rules="writable('code') ? [{ required: true, whitespace: true, message: '请填写分类编码' }] : []"
            >
              <a-input v-model:value="draft.code" :disabled="!writable('code')" :maxlength="64" allow-clear />
              <span v-if="!writable('code')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('name')" :xs="24" :md="12">
            <a-form-item
              label="分类名称"
              name="name"
              :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写分类名称' }] : []"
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
          <a-col v-if="color && view('threadFlag')" :xs="24" :md="12">
            <a-form-item
              label="线色分类"
              name="threadFlag"
              :rules="original.id && writable('threadFlag') ? [{ required: true, message: '请填写线色分类' }] : []"
            >
              <BooleanSelect
                :value="draft.threadFlag ?? undefined"
                :disabled="!writable('threadFlag') || saving"
                style="width: 100%"
                placeholder="默认为否"
                @update:value="draft.threadFlag = $event"
              />
              <span v-if="!writable('threadFlag')" class="ant-form-item-explain-error">【无修改权限】</span>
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
          <a-col v-if="!color && view('remark')" :xs="24" :md="24">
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
  import { useUserStore } from '/@/store/modules/system/user';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import { useCatalogEditor, translations } from '/@/components/business/product/catalog';
  const props = defineProps<{ color?: boolean }>();
  const user = useUserStore();
  const emit = defineEmits<{ reloadList: [] }>();
  const { formRef, open, saving, loading, title, draft, original, writable, view, save, showModal, close } = useCatalogEditor(
    props.color ? 'productColorCategory' : 'productCategory',
    [
      { key: 'parentId', title: '上级分类', move: true },
      { key: 'code', title: '分类编码', required: true },
      { key: 'name', title: '分类名称', required: true },
      { key: 'sortOrder', title: '排序号' },
      { key: 'threadFlag', title: '线色分类' },
      ...translations,
      { key: 'remark', title: '备注' },
    ],
    () => emit('reloadList')
  );
  defineExpose({ showModal });
</script>
