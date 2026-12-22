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
              label="尺码编码"
              name="code"
              :rules="writable('code') ? [{ required: true, whitespace: true, message: '请填写尺码编码' }] : []"
            >
              <a-input v-model:value="draft.code" :disabled="!writable('code')" :maxlength="64" allow-clear />
              <span v-if="!writable('code')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('name')" :xs="24" :md="12">
            <a-form-item
              label="尺码名称"
              name="name"
              :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写尺码名称' }] : []"
            >
              <a-input v-model:value="draft.name" :disabled="!writable('name')" :maxlength="160" allow-clear />
              <span v-if="!writable('name')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('groupId')" :xs="24" :md="12">
            <a-form-item
              label="所属尺码组"
              name="groupId"
              :rules="
                writable('groupId') && (!original.id || !!original.groupId) ? [{ required: true, whitespace: true, message: '请选择所属尺码组' }] : []
              "
            >
              <CommonSelect v-model:value="draft.groupId" :disabled="!writable('groupId')" type="productSizeGroup" placeholder="请选择尺码组" />
              <span v-if="original.id && !user.hasPermission('product:sizeGroup:move')" class="ant-form-item-explain-error">
                【无修改权限】缺少移动操作权限
              </span>
              <span v-else-if="!writable('groupId')" class="ant-form-item-explain-error">【无修改权限】</span>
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
          <a-col v-if="view('aliasName')" :xs="24" :md="12">
            <a-form-item label="尺码别名" name="aliasName">
              <a-input v-model:value="draft.aliasName" :disabled="!writable('aliasName')" :maxlength="100" allow-clear />
              <span v-if="!writable('aliasName')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('sizeSpec')" :xs="24" :md="12">
            <a-form-item label="号型" name="sizeSpec">
              <a-input v-model:value="draft.sizeSpec" :disabled="!writable('sizeSpec')" :maxlength="100" allow-clear />
              <span v-if="!writable('sizeSpec')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('cupModel')" :xs="24" :md="12">
            <a-form-item label="杯型" name="cupModel">
              <a-input v-model:value="draft.cupModel" :disabled="!writable('cupModel')" :maxlength="32" allow-clear />
              <span v-if="!writable('cupModel')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('model1')" :xs="24" :md="12">
            <a-form-item label="型号 1" name="model1">
              <a-input v-model:value="draft.model1" :disabled="!writable('model1')" :maxlength="100" allow-clear />
              <span v-if="!writable('model1')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('model2')" :xs="24" :md="12">
            <a-form-item label="型号 2" name="model2">
              <a-input v-model:value="draft.model2" :disabled="!writable('model2')" :maxlength="100" allow-clear />
              <span v-if="!writable('model2')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('model3')" :xs="24" :md="12">
            <a-form-item label="型号 3" name="model3">
              <a-input v-model:value="draft.model3" :disabled="!writable('model3')" :maxlength="100" allow-clear />
              <span v-if="!writable('model3')" class="ant-form-item-explain-error">【无修改权限】</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('model4')" :xs="24" :md="12">
            <a-form-item label="型号 4" name="model4">
              <a-input v-model:value="draft.model4" :disabled="!writable('model4')" :maxlength="100" allow-clear />
              <span v-if="!writable('model4')" class="ant-form-item-explain-error">【无修改权限】</span>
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
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { useCatalogEditor } from '/@/components/business/product/catalog';
  const user = useUserStore();
  const emit = defineEmits<{ reloadList: [] }>();
  const { formRef, open, saving, loading, title, draft, original, writable, view, save, showModal, close } = useCatalogEditor(
    'productSize',
    [
      { key: 'code', title: '尺码编码', required: true },
      { key: 'name', title: '尺码名称', required: true },
      { key: 'groupId', title: '所属尺码组', required: true, move: true },
      { key: 'sortOrder', title: '排序号' },
      { key: 'aliasName', title: '尺码别名' },
      { key: 'sizeSpec', title: '号型' },
      { key: 'cupModel', title: '杯型' },
      { key: 'model1', title: '型号 1' },
      { key: 'model2', title: '型号 2' },
      { key: 'model3', title: '型号 3' },
      { key: 'model4', title: '型号 4' },
    ],
    () => emit('reloadList')
  );
  defineExpose({ showModal });
</script>
