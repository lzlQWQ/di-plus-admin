<template>
  <RecordPanel
    :dialog-width="820"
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
      <a-form v-if="open && !loading && !readOnly" ref="formRef" :inert="saving || undefined" :model="draft" layout="vertical" :disabled="saving">
        <a-row :gutter="20">
          <a-col v-if="view('code')" :xs="24" :md="12">
            <a-form-item
              label="尺码编码"
              name="code"
              :rules="original.id && writable('code') ? [{ required: true, whitespace: true, message: '请填写尺码编码' }] : []"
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
              label="尺码名称"
              name="name"
              :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写尺码名称' }] : []"
            >
              <a-input v-model:value="draft.name" :disabled="!writable('name')" :maxlength="160" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="view('groupId')" :xs="24" :md="12">
            <a-form-item
              label="所属尺码组"
              name="groupId"
              data-change-field="groupId"
              :rules="
                writable('groupId') && (!original.id || !!original.groupId) ? [{ required: true, whitespace: true, message: '请选择所属尺码组' }] : []
              "
            >
              <CommonSelect
                v-model:value="draft.groupId"
                :disabled="!writable('groupId') || (!!original.id && !user.hasPermission('product:sizeGroup:move'))"
                type="productSizeGroup"
                placeholder="请选择尺码组"
              />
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
          <a-col v-if="view('customerCode')" :xs="24" :md="12" :xl="8">
            <a-form-item name="customerCode" label="客户编码" data-change-field="customerCode">
              <a-input v-model:value="draft.customerCode" :disabled="!writable('customerCode') || saving" :maxlength="50" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="view('customerProductName')" :xs="24" :md="12" :xl="8">
            <a-form-item name="customerProductName" label="客户产品名称" data-change-field="customerProductName">
              <a-input v-model:value="draft.customerProductName" :disabled="!writable('customerProductName') || saving" :maxlength="100" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="view('aliasName')" :xs="24" :md="12">
            <a-form-item label="尺码别名" name="aliasName">
              <a-input v-model:value="draft.aliasName" :disabled="!writable('aliasName')" :maxlength="100" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="view('sizeSpec')" :xs="24" :md="12">
            <a-form-item label="号型" name="sizeSpec">
              <a-input v-model:value="draft.sizeSpec" :disabled="!writable('sizeSpec')" :maxlength="100" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="view('cupModel')" :xs="24" :md="12">
            <a-form-item label="杯型" name="cupModel">
              <a-input v-model:value="draft.cupModel" :disabled="!writable('cupModel')" :maxlength="32" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="view('model1')" :xs="24" :md="12">
            <a-form-item label="型号 1" name="model1">
              <a-input v-model:value="draft.model1" :disabled="!writable('model1')" :maxlength="100" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="view('model2')" :xs="24" :md="12">
            <a-form-item label="型号 2" name="model2">
              <a-input v-model:value="draft.model2" :disabled="!writable('model2')" :maxlength="100" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="view('model3')" :xs="24" :md="12">
            <a-form-item label="型号 3" name="model3">
              <a-input v-model:value="draft.model3" :disabled="!writable('model3')" :maxlength="100" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="view('model4')" :xs="24" :md="12">
            <a-form-item label="型号 4" name="model4">
              <a-input v-model:value="draft.model4" :disabled="!writable('model4')" :maxlength="100" allow-clear />
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
      <ReferenceValues v-if="open && !loading && !unavailable && readOnly && view('groupId') && original.groupId"
        source="productSizeGroup" label="尺码组" :id="original.groupId" :enabled="user.hasPermission('product:sizeGroup:query') && view('groupId')" />
      <InlineFields :unsaved="dirty" v-if="open && !loading && !unavailable" :disabled="saving || readOnly" />
      <template v-if="open && !loading && original.id">
        <ArchiveSummary v-if="details.length" :fields="details" />
        <a-empty v-else-if="readOnly" description="暂无可查看字段" />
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
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { useCatalogEditor } from '/@/components/business/product/catalog';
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
    'productSize',
    [
      { key: 'code', title: '尺码编码' },
      { key: 'name', title: '尺码名称', required: true },
      { key: 'groupId', title: '所属尺码组', required: true, move: true },
      { key: 'sortOrder', title: '排序号' },
      { key: 'customerCode', title: '客户编码' },
      { key: 'customerProductName', title: '客户产品名称' },
      { key: 'aliasName', title: '尺码别名' },
      { key: 'sizeSpec', title: '号型' },
      { key: 'cupModel', title: '杯型' },
      { key: 'model1', title: '型号 1' },
      { key: 'model2', title: '型号 2' },
      { key: 'model3', title: '型号 3' },
      { key: 'model4', title: '型号 4' },
    ],
    (id) => emit('reloadList', id)
  );
  defineExpose({ showModal, open, dirty, saving, requestClose });
</script>
