<template>
  <RecordPanel
    :dialog-width="850"
    ref="panel"
    :open="open"
    :draft="trackedDraft"
    :change-labels="changeLabels"
    :tracking-ready="!loading"
    :save-changes="busy || readOnly || blocked ? undefined : save"
    :title="panelTitle"
    :navigation="loading || original.id ? navigation : undefined"
    :dirty="dirty"
    :busy="busy"
    @close="close"
  >
    <template #sections>
      <ArchiveTabBar v-if="open && !loading && !unavailable" v-model="tab" :tabs="tabs" />
    </template>
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" :message="blocked" show-icon />
      <a-form v-if="open && !loading && !unavailable" ref="formRef" :model="draft" layout="vertical" :disabled="busy" class="material-form">
        <a-card v-if="tabs.includes('分类信息')" v-show="tab === '分类信息'" title="分类信息" size="small">
          <a-row :gutter="20">
            <a-col v-if="view('code')" :xs="24" :md="12"
              ><a-form-item
                name="code"
                label="分类编码"
                :rules="original.id && writable('code') ? [{ required: true, whitespace: true, message: '请填写分类编码' }] : []"
                ><a-input
                  v-model:value="draft.code"
                  :placeholder="original.id ? undefined : '留空自动生成，也可输入旧编码'"
                  :disabled="!writable('code') || busy"
                  :maxlength="32"
                  allow-clear
                />
                <div v-if="!readOnly && !writable('code') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('name')" :xs="24" :md="12"
              ><a-form-item name="name" label="分类名称" :rules="writable('name') ? [{ required: true, message: '请填写分类名称' }] : []"
                ><a-input v-model:value="draft.name" :disabled="!writable('name') || busy" :maxlength="100" allow-clear />
                <div v-if="!readOnly && !writable('name') && !blocked" class="denied">无修改权限</div></a-form-item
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
                <div v-if="!readOnly && !writable('parentId') && !blocked" class="denied">无修改权限</div></a-form-item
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
                <div v-if="!readOnly && !writable('kindId') && !blocked" class="denied">无修改权限</div></a-form-item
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
                <div v-if="!readOnly && !writable('sortOrder') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('remark')" :xs="24" :md="24"
              ><a-form-item name="remark" label="备注"
                ><a-textarea v-model:value="draft.remark" :disabled="!writable('remark') || busy" :maxlength="1000" :rows="3" show-count />
                <div v-if="!readOnly && !writable('remark') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
          </a-row>
        </a-card>
        <a-card v-if="tabs.includes('检验与管理')" v-show="tab === '检验与管理'" title="检验与管理" size="small">
          <a-row :gutter="20">
            <a-col v-if="view('inspectionFree')" :xs="24" :md="12"
              ><a-form-item name="inspectionFree" label="免检"
                ><a-switch
                  :checked="draft.inspectionFree ?? false"
                  @update:checked="draft.inspectionFree = !!$event"
                  :disabled="!writable('inspectionFree') || busy"
                />
                <div v-if="!readOnly && !writable('inspectionFree') && !blocked" class="denied">无修改权限</div></a-form-item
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
                <div v-if="!readOnly && !writable('shelfLife') && !blocked" class="denied">无修改权限</div></a-form-item
              ></a-col
            >
            <a-col v-if="view('qualifiedLine')" :xs="24" :md="12" :xl="8">
              <a-form-item name="qualifiedLine" label="分类合格线" data-change-field="qualifiedLine">
                <a-input-number
                  v-model:value="draft.qualifiedLine"
                  :disabled="!writable('qualifiedLine') || busy"
                  :min="0"
                  :max="2147483647"
                  :precision="0"
                  style="width: 100%"
                />
                <div v-if="!readOnly && !writable('qualifiedLine') && !blocked" class="denied">无修改权限</div>
              </a-form-item>
            </a-col>
            <a-col v-if="view('weaveType')" :xs="24" :md="12" :xl="8">
              <a-form-item name="weaveType" label="织法类型" data-change-field="weaveType">
                <a-select
                  v-model:value="draft.weaveType"
                  :disabled="!writable('weaveType') || busy"
                  :options="catalogOptions.weaveType"
                  allow-clear
                  placeholder="请选择"
                />
                <div v-if="!readOnly && !writable('weaveType') && !blocked" class="denied">无修改权限</div>
              </a-form-item>
            </a-col>
            <a-col v-if="view('inspectionMinutes')" :xs="24" :md="12" :xl="8">
              <a-form-item name="inspectionMinutes" label="检验时间（分钟）" data-change-field="inspectionMinutes">
                <a-input-number
                  v-model:value="draft.inspectionMinutes"
                  :disabled="!writable('inspectionMinutes') || busy"
                  :min="0"
                  :max="2147483647"
                  :precision="0"
                  style="width: 100%"
                />
                <div v-if="!readOnly && !writable('inspectionMinutes') && !blocked" class="denied">无修改权限</div>
              </a-form-item>
            </a-col>
            <a-col v-if="view('readyMaterials')" :xs="24" :md="12" :xl="8">
              <a-form-item name="readyMaterials" label="需要备料" data-change-field="readyMaterials">
                <BooleanSelect
                  :value="draft.readyMaterials ?? undefined"
                  :disabled="!writable('readyMaterials') || busy"
                  style="width: 100%"
                  @update:value="draft.readyMaterials = $event"
                />
                <div v-if="!readOnly && !writable('readyMaterials') && !blocked" class="denied">无修改权限</div>
              </a-form-item>
            </a-col>
            <a-col v-if="view('seasonal')" :xs="24" :md="12" :xl="8">
              <a-form-item name="seasonal" label="按季度管理" data-change-field="seasonal">
                <BooleanSelect
                  :value="draft.seasonal ?? undefined"
                  :disabled="!writable('seasonal') || busy"
                  style="width: 100%"
                  @update:value="draft.seasonal = $event"
                />
                <div v-if="!readOnly && !writable('seasonal') && !blocked" class="denied">无修改权限</div>
              </a-form-item>
            </a-col>
            <a-col v-if="view('fancyShape')" :xs="24" :md="12" :xl="8">
              <a-form-item name="fancyShape" label="异型钻" data-change-field="fancyShape">
                <BooleanSelect
                  :value="draft.fancyShape ?? undefined"
                  :disabled="!writable('fancyShape') || busy"
                  style="width: 100%"
                  @update:value="draft.fancyShape = $event"
                />
                <div v-if="!readOnly && !writable('fancyShape') && !blocked" class="denied">无修改权限</div>
              </a-form-item>
            </a-col>
            <a-col v-if="view('sizeRuleType')" :xs="24" :md="12" :xl="8">
              <a-form-item name="sizeRuleType" label="分码规则" data-change-field="sizeRuleType">
                <a-select
                  v-model:value="draft.sizeRuleType"
                  :disabled="!writable('sizeRuleType') || busy"
                  :options="catalogOptions.sizeRuleType"
                  allow-clear
                  placeholder="请选择"
                />
                <div v-if="!readOnly && !writable('sizeRuleType') && !blocked" class="denied">无修改权限</div>
              </a-form-item>
            </a-col>
          </a-row>
        </a-card>
        <a-card v-if="tabs.includes('多语言名称')" v-show="tab === '多语言名称'" title="多语言名称" size="small">
          <a-row :gutter="20">
            <a-col v-if="view('nameEn')" :xs="24" :md="12" :xl="8">
              <a-form-item name="nameEn" label="英文名" data-change-field="nameEn">
                <a-input v-model:value="draft.nameEn" :disabled="!writable('nameEn') || busy" :maxlength="500" allow-clear />
                <div v-if="!readOnly && !writable('nameEn') && !blocked" class="denied">无修改权限</div>
              </a-form-item>
            </a-col>
            <a-col v-if="view('nameTw')" :xs="24" :md="12" :xl="8">
              <a-form-item name="nameTw" label="繁体中文名" data-change-field="nameTw">
                <a-input v-model:value="draft.nameTw" :disabled="!writable('nameTw') || busy" :maxlength="500" allow-clear />
                <div v-if="!readOnly && !writable('nameTw') && !blocked" class="denied">无修改权限</div>
              </a-form-item>
            </a-col>
            <a-col v-if="view('nameVi')" :xs="24" :md="12" :xl="8">
              <a-form-item name="nameVi" label="越南语名" data-change-field="nameVi">
                <a-input v-model:value="draft.nameVi" :disabled="!writable('nameVi') || busy" :maxlength="500" allow-clear />
                <div v-if="!readOnly && !writable('nameVi') && !blocked" class="denied">无修改权限</div>
              </a-form-item>
            </a-col>
            <a-col v-if="view('nameJa')" :xs="24" :md="12" :xl="8">
              <a-form-item name="nameJa" label="日文名" data-change-field="nameJa">
                <a-input v-model:value="draft.nameJa" :disabled="!writable('nameJa') || busy" :maxlength="500" allow-clear />
                <div v-if="!readOnly && !writable('nameJa') && !blocked" class="denied">无修改权限</div>
              </a-form-item>
            </a-col>
          </a-row>
        </a-card>
      </a-form>
      <InlineFields :unsaved="dirty" v-if="open && !loading && !unavailable" :disabled="saving || readOnly" />
      <ArchiveSummary
        v-if="(!tabs.length || tab === tabs[0]) && open && !loading && original.id"
        :key="original.id"
        :fields="
          details.filter((f) => ['disabledFlag', 'createByName', 'createBy', 'createTime', 'updateByName', 'updateBy', 'updateTime'].includes(f.key))
        "
      />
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
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  import { fields } from '/@/constants/business/material/category/category-const';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import { MATERIAL_KIND } from '/@/constants/support/dict-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import { catalogOptions, useCatalogEditor } from '/@/components/business/product/catalog';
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
    tab,
    tabs,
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
  } = useCatalogEditor('materialCategory', fields, (id) => emit('reloadList', id));
  const busy = saving;

  defineExpose({ showModal, open, dirty, saving: busy, requestClose });
</script>
<style scoped lang="less">
  .material-form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    background: var(--ant-color-bg-layout, var(--di-muted));
    padding: 12px;
  }
  .denied {
    color: var(--di-danger);
  }
</style>
