<template>
  <RecordPanel
    :dialog-width="900"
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
          <a-col v-if="view('parentId')" :xs="24" :md="12">
            <a-form-item label="上级分类" name="parentId" data-change-field="parentId">
              <CategoryTreeSelect
                v-model:value="draft.parentId"
                :disabled="!writable('parentId') || (!!original.id && !user.hasPermission(color ? 'product:color:move' : 'product:category:move'))"
                :color="color"
                :exclude-id="original.id"
                placeholder="不选择则为根分类"
              />
            </a-form-item>
          </a-col>
          <a-col v-if="view('code')" :xs="24" :md="12">
            <a-form-item
              label="分类编码"
              name="code"
              :rules="original.id && writable('code') ? [{ required: true, whitespace: true, message: '请填写分类编码' }] : []"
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
              label="分类名称"
              name="name"
              :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写分类名称' }] : []"
            >
              <a-input v-model:value="draft.name" :disabled="!writable('name')" :maxlength="160" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="!color && view('nameEnAbbr')" :xs="24" :md="12" :xl="8">
            <a-form-item name="nameEnAbbr" label="英文简称" data-change-field="nameEnAbbr">
              <a-input v-model:value="draft.nameEnAbbr" :disabled="!writable('nameEnAbbr') || saving" :maxlength="50" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="!color && view('industryCode')" :xs="24" :md="12" :xl="8">
            <a-form-item name="industryCode" label="行业编码" data-change-field="industryCode">
              <a-input v-model:value="draft.industryCode" :disabled="!writable('industryCode') || saving" :maxlength="20" allow-clear />
            </a-form-item>
          </a-col>
          <a-col v-if="!color && view('standard')" :xs="24" :md="12" :xl="8">
            <a-form-item name="standard" label="执行标准" data-change-field="standard">
              <ArchiveText kind="standard" :context="draft" v-model:value="draft.standard" :disabled="!writable('standard') || saving" :maxlength="50" placeholder="执行标准" />
            </a-form-item>
          </a-col>
          <a-col v-if="!color && view('customized')" :xs="24" :md="12" :xl="8">
            <a-form-item name="customized" label="是否定制" data-change-field="customized">
              <BooleanSelect :value="draft.customized ?? undefined" :disabled="!writable('customized') || saving" style="width: 100%" @update:value="draft.customized = $event" />
            </a-form-item>
          </a-col>
          <a-col v-if="color && view('categoryType')" :xs="24" :md="12" :xl="8">
            <a-form-item name="categoryType" label="分类用途" data-change-field="categoryType">
              <a-select v-model:value="draft.categoryType" :disabled="!writable('categoryType') || saving" :options="catalogOptions.categoryType" allow-clear placeholder="请选择" />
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
          <a-col v-if="color && view('threadFlag')" :xs="24" :md="12">
            <a-form-item
              label="线色分类"
              name="threadFlag"
              data-change-field="threadFlag"
              :rules="original.id && writable('threadFlag') ? [{ required: true, message: '请填写线色分类' }] : []"
            >
              <BooleanSelect
                :value="draft.threadFlag ?? undefined"
                :disabled="!writable('threadFlag') || saving"
                style="width: 100%"
                placeholder="默认为否"
                @update:value="draft.threadFlag = $event"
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
          <a-col v-if="!color && view('remark')" :xs="24" :md="24">
            <a-form-item label="备注" name="remark">
              <a-textarea v-model:value="draft.remark" :disabled="!writable('remark')" :maxlength="1000" :rows="3" show-count />
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
      <ReferenceValues v-if="open && !loading && !unavailable && readOnly && view('parentId') && original.parentId && original.parentId !== '0'"
        :source="color ? 'productColorCategory' : 'productCategory'" label="上级分类" :id="original.parentId" :enabled="user.hasPermission(color ? 'product:color:query' : 'product:category:query') && view('parentId')" />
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
  import ArchiveText from '/@/components/business/archive-text.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import { catalogOptions, useCatalogEditor, translations } from '/@/components/business/product/catalog';
  const props = defineProps<{ color?: boolean; navigation?: RecordNavigation }>();
  const user = useUserStore();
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
    props.color ? 'productColorCategory' : 'productCategory',
    [
      { key: 'parentId', title: '上级分类', move: true },
      { key: 'code', title: '分类编码' },
      { key: 'name', title: '分类名称', required: true },
      ...(!props.color ? [
        { key: 'nameEnAbbr' as const, title: '英文简称' },
        { key: 'industryCode' as const, title: '行业编码' },
        { key: 'standard' as const, title: '执行标准' },
        { key: 'customized' as const, title: '是否定制' },
      ] : []),
      ...(props.color ? [
        { key: 'categoryType' as const, title: '分类用途' },
      ] : []),
      { key: 'sortOrder', title: '排序号' },
      { key: 'threadFlag', title: '线色分类' },
      ...translations,
      { key: 'remark', title: '备注' },
    ],
    (id) => emit('reloadList', id)
  );
  defineExpose({ showModal, open, dirty, saving, requestClose });
</script>
