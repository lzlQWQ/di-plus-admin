<template>
  <RecordPanel
    :dialog-width="860"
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
              label="品牌编码"
              name="code"
              :rules="original.id && writable('code') ? [{ required: true, whitespace: true, message: '请填写品牌编码' }] : []"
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
              label="品牌名称"
              name="name"
              :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写品牌名称' }] : []"
            >
              <a-input v-model:value="draft.name" :disabled="!writable('name')" :maxlength="160" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="view('sortOrder')" :xs="24" :md="12" :xl="8">
            <a-form-item name="sortOrder" label="排序号" data-change-field="sortOrder">
              <a-input-number v-model:value="draft.sortOrder" :disabled="!writable('sortOrder') || saving" :min="0" :max="2147483647" :precision="0" style="width: 100%" />
            </a-form-item>
          </a-col>
          <a-col v-if="view('tianxinCode')" :xs="24" :md="12">
            <a-form-item label="天心代码" name="tianxinCode">
              <a-input v-model:value="draft.tianxinCode" :disabled="!writable('tianxinCode')" :maxlength="64" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="view('grossMarginRate')" :xs="24" :md="12">
            <a-form-item label="目标毛利率（%）" name="grossMarginRate">
              <a-input-number :formatter="decimalInput"
                v-model:value="draft.grossMarginRate"
                :disabled="!writable('grossMarginRate')"
                :min="0"
                max="100"
                :precision="4"
                :string-mode="true"
                style="width: 100%"
              />
            </a-form-item>
          </a-col>
          <template v-for="translation in translations" :key="translation.key">
            <a-col v-if="view(translation.key)" :xs="24" :md="12" :xl="6">
              <a-form-item :label="translation.title" :name="translation.key" :data-change-field="translation.key">
                <a-input v-model:value="draft[translation.key]" :disabled="!writable(translation.key)" :maxlength="200" allow-clear />
              </a-form-item>
            </a-col>
          </template>
          <a-col v-if="view('remark')" :xs="24" :md="24">
            <a-form-item label="备注" name="remark">
              <a-textarea v-model:value="draft.remark" :disabled="!writable('remark')" :maxlength="1000" :rows="3" show-count />
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
      <InlineFields :unsaved="dirty" v-if="open && !loading && !unavailable" :disabled="saving || readOnly" />
      <template v-if="open && !loading && original.id">
        <ArchiveSummary v-if="details.length" :fields="details" />
        <a-empty v-else-if="readOnly" description="暂无可查看字段" />
      </template>
    </a-spin>
    <template #footer="{ close: closePanel }">
      <a-space style="margin-right: auto">
        <a-button :disabled="saving" @click="closePanel()">{{ readOnly ? '关闭' : '取消' }}</a-button>
        <a-button
          v-if="!readOnly"
          v-privilege="original.id ? 'product:brand:update' : 'product:brand:add'"
          type="primary"
          :loading="saving"
          :disabled="loading || !!blocked"
          data-design-button="保存" @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { decimalInput } from '/@/lib/decimal';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import { useCatalogEditor, translations } from '/@/components/business/product/catalog';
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
    'productBrand',
    [
      { key: 'code', title: '品牌编码' },
      { key: 'name', title: '品牌名称', required: true },
      { key: 'sortOrder', title: '排序号' },
      { key: 'tianxinCode', title: '天心代码' },
      { key: 'grossMarginRate', title: '目标毛利率（%）' },
      ...translations,
      { key: 'remark', title: '备注' },
    ],
    (id) => emit('reloadList', id)
  );
  defineExpose({ showModal, open, dirty, saving, requestClose });
</script>
