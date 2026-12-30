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
          <a-col v-if="view('name')" :xs="24" :md="12">
            <a-form-item label="货品名称" name="name" :rules="writable('name') ? [{required:true,whitespace:true,message:'请填写货品名称'}] : []">
              <a-input v-model:value="draft.name" :disabled="!writable('name')" :maxlength="160" />
            </a-form-item>
          </a-col>
          <a-col v-if="view('unitId')" :xs="24" :md="6">
            <a-form-item label="计量单位" name="unitId" :rules="writable('unitId') ? [{required:true,message:'请选择单位'}] : []">
              <DictSelect :value="draft.unitId ?? undefined" @update:value="draft.unitId = $event" :dict-code="PRODUCT_DICT.unitId" mode="" use-id :disabled="!writable('unitId')" width="100%" />
            </a-form-item>
          </a-col>
          <a-col v-if="view('estimateQty')" :xs="24" :md="6">
            <a-form-item label="预计数量" name="estimateQty" :rules="writable('estimateQty') ? [{required:true,message:'请填写预计数量'}] : []">
              <a-input-number v-model:value="draft.estimateQty" :disabled="!writable('estimateQty')" :min="1" :max="2147483647" :precision="0" style="width:100%" />
            </a-form-item>
          </a-col>
          <a-col v-if="view('designDescription')" :span="24">
            <a-form-item label="款式说明" name="designDescription" :rules="writable('designDescription') ? [{required:true,whitespace:true,message:'请填写款式说明'}] : []">
              <a-textarea v-model:value="draft.designDescription" :disabled="!writable('designDescription')" :maxlength="1000" :rows="4" />
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
      <p v-if="original.id && view('number')">申请单号 {{ original.number }}</p>
      <p v-if="readOnly && view('unitId') && original.unitId">计量单位 <DictLabel :dict-code="PRODUCT_DICT.unitId" :data-value="original.unitId" use-id /></p>
      <ReferenceValues v-if="open && !loading && !unavailable && view('itemId') && original.itemId"
        source="productItem" label="生成款号" :id="original.itemId" :enabled="user.hasPermission('product:application:query') && view('itemId')" />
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
          v-privilege="original.id ? 'product:application:update' : 'product:application:add'"
          type="primary"
          :loading="saving"
          :disabled="loading || !!blocked"
          data-design-button="保存" @click="save"
          >{{ original.withdrawnFlag ? '重新提交' : '保存' }}</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useUserStore } from '/@/store/modules/system/user';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import DictLabel from '/@/components/support/dict-label/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import { PRODUCT_DICT } from '/@/constants/business/product/item/item-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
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
    'productApplication',
    [
      { key: 'name', title: '货品名称', required: true },
      { key: 'unitId', title: '计量单位', required: true },
      { key: 'estimateQty', title: '预计数量', required: true },
      { key: 'designDescription', title: '款式说明', required: true },
    ],
    (id) => emit('reloadList', id)
  );
  defineExpose({ showModal, open, dirty, saving, requestClose });
</script>
