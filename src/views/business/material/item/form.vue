<template>
  <RecordPanel
    page
    ref="panel"
    :open="open"
    :draft="trackedDraft"
    :change-labels="changeLabels"
    :tracking-ready="!loading"
    :save-changes="busy || readOnly || blocked ? undefined : save"
    :title="loading || original.id ? title + '详情' + (view('code') && original.code ? ' · ' + original.code : '') : '新建' + title"
    :navigation="loading || original.id ? navigation : undefined"
    :dirty="dirty"
    :busy="busy"
    @close="close"
  >
    <template #sections>
      <nav v-if="sections.length" class="material-nav" aria-label="物料资料分区">
        <button v-for="label in sections" :key="label" type="button" @click="jump(label)">{{ label }}</button>
      </nav>
    </template>
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" :message="blocked" show-icon />
      <a-form v-if="open && !loading" ref="formRef" :model="draft" layout="vertical" :disabled="busy" class="material-form">
        <a-alert v-if="!original.id && view('code')" type="info" show-icon message="编码留空时自动生成，也可录入旧编码。保存后编码固定。" />
        <MaterialVariants
          :id="original.id"
          :version="original.version"
          :dirty="dirty"
          v-model:specs="draft.specs"
          v-model:units="draft.units"
          v-model:seasons="draft.seasons"
          :purchase="draft.purchaseUnitId"
          :process="draft.processUnitId"
          :busy="busy"
          :view="view"
          :writable="writable"
        >
          <template #basic>
            <a-card
              v-if="view('code') || view('composition') || view('gramWeight') || view('fabricWidth') || view('name') || view('categoryId')"
              size="small"
              title="基本信息"
              ><a-row :gutter="20">
                <a-col v-if="view('code')" :span="24"
                  ><a-form-item label="物料编码"
                    ><strong v-if="original.id">{{ original.code }}</strong>
                    <a-input
                      v-else
                      v-model:value="draft.code"
                      :maxlength="80"
                      :disabled="!writable('code') || busy"
                      allow-clear
                      placeholder="留空自动生成，也可输入旧编码" /></a-form-item
                ></a-col>
                <a-col v-if="view('name')" :xs="24" :md="24"
                  ><a-form-item name="name" label="物料名称" :rules="writable('name') ? [{ required: true, message: '请填写物料名称' }] : []"
                    ><a-input v-model:value="draft.name" :disabled="!writable('name') || busy" :maxlength="160" allow-clear />
                    <div v-if="!writable('name') && !blocked" class="denied">无修改权限</div></a-form-item
                  ></a-col
                >
                <a-col v-if="view('categoryId')" :xs="24" :md="24"
                  ><a-form-item
                    name="categoryId"
                    label="物料分类"
                    :rules="writable('categoryId') ? [{ required: true, message: '请填写物料分类' }] : []"
                    ><CategoryTreeSelect :archive="resource" material v-model:value="draft.categoryId" :disabled="!writable('categoryId') || busy" />
                    <div v-if="!writable('categoryId') && !blocked" class="denied">无修改权限</div></a-form-item
                  ></a-col
                >
                <a-col v-if="view('composition')" :xs="24" :md="24"
                  ><a-form-item name="composition" label="成分"
                    ><a-input
                      v-if="!draft.elements?.length"
                      v-model:value="draft.composition"
                      :disabled="!writable('composition') || busy"
                      :maxlength="200"
                      allow-clear
                    />
                    <span v-else>{{ compositionSummary || '根据下方成分明细自动汇总' }}</span>
                    <div v-if="!writable('composition') && !blocked" class="denied">无修改权限</div></a-form-item
                  ></a-col
                >
                <a-col v-if="view('gramWeight')" :xs="24" :md="24"
                  ><a-form-item name="gramWeight" label="克重（g/㎡）"
                    ><DecimalNumber
                      v-model:value="draft.gramWeight"
                      :disabled="!writable('gramWeight') || busy"
                      :precision="8"
                      :min="0"
                      style="width: 100%"
                    />
                    <div v-if="!writable('gramWeight') && !blocked" class="denied">无修改权限</div></a-form-item
                  ></a-col
                >
                <a-col v-if="view('fabricWidth')" :xs="24" :md="24"
                  ><a-form-item name="fabricWidth" label="幅宽（cm）"
                    ><DecimalNumber
                      v-model:value="draft.fabricWidth"
                      :disabled="!writable('fabricWidth') || busy"
                      :precision="8"
                      :min="0"
                      style="width: 100%"
                    />
                    <div v-if="!writable('fabricWidth') && !blocked" class="denied">无修改权限</div></a-form-item
                  ></a-col
                >
              </a-row></a-card
            >
          </template>
          <template #colors>
            <a-card v-if="view('colors')" size="small" title="颜色">
              <a-row :gutter="20">
                <a-col :span="24">
                  <a-form-item name="colors" label="颜色及色号">
                    <DictSelect
                      :value="draft.colors ?? []"
                      @update:value="draft.colors = $event ?? []"
                      mode="multiple"
                      width="100%"
                      :dict-code="MATERIAL_COLOR"
                      :options="colorOptions"
                      :disabled="!writable('colors') || busy"
                      placeholder="选择颜色及色号"
                    />
                  </a-form-item>
                </a-col>
              </a-row>
            </a-card>
          </template>
          <template #units>
            <a-row :gutter="20">
              <a-col v-if="view('purchaseUnitId')" :xs="24" :md="24"
                ><a-form-item
                  name="purchaseUnitId"
                  label="采购单位"
                  :rules="writable('purchaseUnitId') ? [{ required: true, message: '请填写采购单位' }] : []"
                  ><DictSelect
                    :value="draft.purchaseUnitId ?? undefined"
                    @update:value="draft.purchaseUnitId = $event"
                    :disabled="!writable('purchaseUnitId') || busy"
                    use-id
                    mode="default"
                    width="100%"
                    :dict-code="MATERIAL_UNIT"
                  />
                  <div v-if="!writable('purchaseUnitId') && !blocked" class="denied">无修改权限</div></a-form-item
                ></a-col
              >
              <a-col v-if="view('processUnitId')" :xs="24" :md="24"
                ><a-form-item
                  name="processUnitId"
                  label="工艺单位"
                  :rules="writable('processUnitId') ? [{ required: true, message: '请填写工艺单位' }] : []"
                  ><DictSelect
                    :value="draft.processUnitId ?? undefined"
                    @update:value="draft.processUnitId = $event"
                    :disabled="!writable('processUnitId') || busy"
                    use-id
                    mode="default"
                    width="100%"
                    :dict-code="MATERIAL_UNIT"
                  />
                  <div v-if="!writable('processUnitId') && !blocked" class="denied">无修改权限</div></a-form-item
                ></a-col
              >
            </a-row>
          </template>
        </MaterialVariants>
        <a-card v-if="view('shrinkWarp') || view('shrinkWeft') || view('lossRate')" size="small" data-section="规格与工艺" title="规格与工艺"
          ><a-row :gutter="20">
            <a-col v-if="view('shrinkWarp')" :xs="24" :md="12" :xl="8"
              ><a-form-item name="shrinkWarp" label="经缩率（%）"
                ><DecimalNumber
                  v-model:value="draft.shrinkWarp"
                  :disabled="!writable('shrinkWarp') || busy"
                  :precision="8"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!writable('shrinkWarp') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('shrinkWeft')" :xs="24" :md="12" :xl="8"
              ><a-form-item name="shrinkWeft" label="纬缩率（%）"
                ><DecimalNumber
                  v-model:value="draft.shrinkWeft"
                  :disabled="!writable('shrinkWeft') || busy"
                  :precision="8"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!writable('shrinkWeft') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('lossRate')" :xs="24" :md="12" :xl="8"
              ><a-form-item name="lossRate" label="损耗率（%）"
                ><DecimalNumber
                  v-model:value="draft.lossRate"
                  :disabled="!writable('lossRate') || busy"
                  :precision="8"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!writable('lossRate') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
          </a-row></a-card
        >
        <MaterialDetails
          ref="detailEditor"
          :elements="draft.elements"
          @update:elements="
            (rows) => {
              draft.elements = rows;
              if (!rows?.length && original.elements?.length) draft.composition = null;
            }
          "
          v-model:attributes="draft.attributes"
          v-model:risks="draft.risks"
          :view="view"
          :writable="writable"
          :busy="busy"
        />
        <a-card
          v-if="
            view('supplierName') ||
            view('supplierCode') ||
            view('costPrice') ||
            view('purchasePrice') ||
            view('netPrice') ||
            view('minOrder') ||
            view('leadDays') ||
            view('safetyStock')
          "
          size="small"
          data-section="采购信息"
          title="采购与库存"
          ><a-row :gutter="20">
            <a-col v-if="view('supplierName')" :xs="24" :md="12" :xl="8"
              ><a-form-item name="supplierName" label="供应商">
                <div class="supplier-choice">
                  <PartnerSelect
                    v-if="canReference('supplier') && (draft.supplierId || pickingSupplier)"
                    :value="draft.supplierId"
                    :label="draft.supplierName"
                    kind="supplier"
                    placeholder="搜索供应商档案"
                    :disabled="!writable('supplierName') || busy"
                    @pick="pickSupplier"
                  />
                  <a-input
                    v-else
                    v-model:value="draft.supplierName"
                    placeholder="手填供应商名称"
                    :disabled="!writable('supplierName') || busy"
                    :maxlength="160"
                    allow-clear
                  />
                  <a-button v-if="writable('supplierName') && canReference('supplier')" :disabled="busy" @click="toggleSupplier">
                    {{ draft.supplierId || pickingSupplier ? '转手填' : '选档案' }}
                  </a-button>
                </div>
                <div v-if="!writable('supplierName') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('supplierCode')" :xs="24" :md="12" :xl="8"
              ><a-form-item name="supplierCode" label="供应商料号"
                ><a-input v-model:value="draft.supplierCode" :disabled="!writable('supplierCode') || busy" :maxlength="80" allow-clear />
                <div v-if="!writable('supplierCode') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('costPrice')" :xs="24" :md="12" :xl="8"
              ><a-form-item name="costPrice" label="成本价"
                ><DecimalNumber
                  v-model:value="draft.costPrice"
                  :disabled="!writable('costPrice') || busy"
                  :precision="8"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!writable('costPrice') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('purchasePrice')" :xs="24" :md="12" :xl="8"
              ><a-form-item name="purchasePrice" label="含税采购价"
                ><DecimalNumber
                  v-model:value="draft.purchasePrice"
                  :disabled="!writable('purchasePrice') || busy"
                  :precision="8"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!writable('purchasePrice') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('netPrice')" :xs="24" :md="12" :xl="8"
              ><a-form-item name="netPrice" label="未税采购价"
                ><DecimalNumber
                  v-model:value="draft.netPrice"
                  :disabled="!writable('netPrice') || busy"
                  :precision="8"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!writable('netPrice') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('minOrder')" :xs="24" :md="12" :xl="8"
              ><a-form-item name="minOrder" label="起订量"
                ><DecimalNumber
                  v-model:value="draft.minOrder"
                  :disabled="!writable('minOrder') || busy"
                  :precision="8"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!writable('minOrder') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('leadDays')" :xs="24" :md="12" :xl="8"
              ><a-form-item name="leadDays" label="采购周期（天）"
                ><a-input-number
                  v-model:value="draft.leadDays"
                  :disabled="!writable('leadDays') || busy"
                  :precision="0"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!writable('leadDays') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('safetyStock')" :xs="24" :md="12" :xl="8"
              ><a-form-item name="safetyStock" label="安全库存"
                ><DecimalNumber
                  v-model:value="draft.safetyStock"
                  :disabled="!writable('safetyStock') || busy"
                  :precision="8"
                  :min="0"
                  style="width: 100%"
                />
                <div v-if="!writable('safetyStock') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
          </a-row></a-card
        >
        <a-card v-if="view('imageIds')" data-section="图片列表" size="small" title="图片列表">
          <a-row :gutter="20">
            <a-col v-if="view('imageIds')" :xs="24" :md="24"
              ><a-form-item name="imageIds" label="物料图片"
                ><FileUpload
                  :default-file-list="images"
                  :disabled="!writable('imageIds') || saving"
                  :folder="FILE_FOLDER_TYPE_ENUM.COMMON.value"
                  :max-upload-size="10"
                  :max-size="10"
                  multiple
                  @pending="pending += $event ? 1 : -1"
                  @change="changeFiles('imageIds', $event)"
                  accept=".jpg,.jpeg,.png,.webp"
                  button-text="添加图片"
                />
                <a-form-item-rest>
                  <FileNotes
                    :files="images"
                    v-model:notes="draft.imageNotes"
                    :disabled="busy || !writable('imageIds')"
                    @reorder="changeFiles('imageIds', $event)"
                  />
                </a-form-item-rest>
                <div v-if="!writable('imageIds') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
          </a-row>
        </a-card>
        <a-card data-section="文件列表" v-if="view('attachmentIds') || view('remark')" size="small" title="附件与备注"
          ><a-row :gutter="20">
            <a-col v-if="view('attachmentIds')" :xs="24" :md="24"
              ><a-form-item name="attachmentIds" label="附件"
                ><FileUpload
                  :default-file-list="attachments"
                  :disabled="!writable('attachmentIds') || saving"
                  :folder="FILE_FOLDER_TYPE_ENUM.COMMON.value"
                  :max-upload-size="10"
                  :max-size="10"
                  multiple
                  @pending="pending += $event ? 1 : -1"
                  @change="changeFiles('attachmentIds', $event)"
                  list-type="text"
                  button-text="上传附件"
                />
                <a-form-item-rest>
                  <FileNotes
                    :files="attachments"
                    v-model:notes="draft.attachmentNotes"
                    :disabled="busy || !writable('attachmentIds')"
                    @reorder="changeFiles('attachmentIds', $event)"
                  />
                </a-form-item-rest>
                <div v-if="!writable('attachmentIds') && !blocked" class="denied">无修改权限</div></a-form-item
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
          v-for="field in details.filter((f) =>
            ['disabledFlag', 'createByName', 'createBy', 'createTime', 'updateByName', 'updateBy', 'updateTime'].includes(f.key)
          )"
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
          v-privilege="
            accessory
              ? original.id
                ? 'material:accessory:update'
                : 'material:accessory:add'
              : original.id
              ? 'material:item:update'
              : 'material:item:add'
          "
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
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import MaterialDetails from './material-details.vue';
  import FileNotes from './file-notes.vue';
  import { fields } from '/@/constants/business/material/item/item-const';
  import { computed, ref, watch } from 'vue';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import MaterialVariants from '/@/views/business/material/item/components/material-variants.vue';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { MATERIAL_COLOR, MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import { FILE_FOLDER_TYPE_ENUM } from '/@/constants/support/file-const';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import { canReference } from '/@/components/business/partner/reference';
  import { useCatalogEditor } from '/@/components/business/product/catalog';
  import { inject } from 'vue';
  const accessory = inject('accessoryArchive', false);
  const resource = accessory ? 'materialAccessory' : 'materialItem';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id, updated?: boolean] }>();
  const dict = useDictStore();
  const colorOptions = computed(() =>
    dict.getDictData(MATERIAL_COLOR).map((row: { id: string; dataValue: string; dataLabel: string; disabledFlag: boolean }) => ({
      ...row,
      dataLabel: row.dataLabel === row.dataValue ? row.dataLabel : row.dataLabel + ' · ' + row.dataValue,
    }))
  );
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
    save: submit,
    showModal,
    close,
  } = useCatalogEditor(resource, fields, (id, updated) => emit('reloadList', id, updated));
  // 按实际挂载的授权区域构造导航。切换时保留上传、表单和校验状态。
  const sections = ref<string[]>([]);
  watch(
    formRef,
    (form, _, onCleanup) => {
      const root = form?.$el as HTMLElement | undefined;
      if (!root) {
        sections.value = [];
        return;
      }
      const collect = () => {
        sections.value = Array.from(root.querySelectorAll<HTMLElement>('[data-section]'), (el) => el.dataset.section!);
      };
      collect();
      const observer = new MutationObserver(collect);
      observer.observe(root, { childList: true });
      onCleanup(() => observer.disconnect());
    },
    { flush: 'post' }
  );
  function jump(label: string) {
    const root = formRef.value?.$el as HTMLElement | undefined;
    const target = root?.querySelector<HTMLElement>('[data-section="' + label + '"]');
    if (!target) return;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  }
  const pickingSupplier = ref(false);
  watch([open, () => original.value.id], () => {
    pickingSupplier.value = false;
  });
  function pickSupplier(row?: { id: Id; name: string }) {
    draft.value.supplierId = row?.id ?? null;
    draft.value.supplierName = row?.name ?? null;
  }
  function toggleSupplier() {
    pickingSupplier.value = !(draft.value.supplierId || pickingSupplier.value);
    if (!pickingSupplier.value) draft.value.supplierId = null;
  }
  const compositionSummary = computed(
    () =>
      draft.value.elements
        ?.filter((row) => row.levelName?.trim() && row.name?.trim() && Number(row.ratio) > 0)
        .map((row) => `${row.levelName?.trim()} ${row.name?.trim()}${Number(row.ratio)}%`)
        .join('、')
  );
  const detailEditor = ref<InstanceType<typeof MaterialDetails>>();
  async function save() {
    if (detailEditor.value?.validate() === false) return;
    return submit();
  }
  const pending = ref(0);
  const busy = computed(() => saving.value || pending.value > 0);

  const images = ref<UploadPreviewFile[]>([]);
  const attachments = ref<UploadPreviewFile[]>([]);
  watch(
    () => (original.value.id ? original.value : draft.value),
    (row) => {
      images.value = row.imageFiles ?? [];
      attachments.value = row.attachmentFiles ?? [];
    },
    { flush: 'sync' }
  );
  watch(
    () => [draft.value.imageFiles, draft.value.attachmentFiles] as const,
    ([photos, docs]) => {
      images.value = photos ?? [];
      attachments.value = docs ?? [];
    },
    { flush: 'sync' }
  );
  function changeFiles(key: 'imageIds' | 'attachmentIds', files: UploadPreviewFile[]) {
    if (!writable(key) || !open.value) return;
    const target = key === 'imageIds' ? images : attachments;
    target.value = [...files];
    const notes = key === 'imageIds' ? 'imageNotes' : 'attachmentNotes';
    if (draft.value[notes]) draft.value[notes] = draft.value[notes].filter((note) => files.some((file) => file.id === note.fileId));
    draft.value[key] = files.flatMap((file) => (file.id ? [file.id] : []));
  }

  defineExpose({ showModal, open, dirty, saving: busy, requestClose });
</script>
<style scoped lang="less">
  .material-nav {
    flex: none;
    display: flex;
    gap: 16px;
    overflow-x: auto;
    scrollbar-width: thin;
    padding-inline: 16px;
    border-bottom: 1px solid var(--record-border);
    button {
      flex-shrink: 0;
      cursor: pointer;
      padding: 8px 0;
      border: none;
      border-bottom: 2px solid transparent;
      color: inherit;
      background: none;
      &:focus-visible,
      &:hover {
        border-color: var(--record-primary);
        color: var(--record-primary);
      }
    }
  }
  .supplier-choice {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .material-form {
    container-type: inline-size;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    background: var(--ant-color-bg-layout, var(--di-muted));
    padding: 12px;
    @media (max-width: 540px) {
      padding: 0;
    }
  }
  .denied {
    color: var(--di-danger);
  }
</style>
