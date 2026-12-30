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
    :navigation="loading || (original.id && original.id === navigation?.recordKey) ? navigation : undefined"
    :dirty="dirty"
    :busy="saving"
    @close="close"
  >
    <template #sections>
      <ArchiveTabBar v-if="open && !loading && !unavailable" v-model="tab" :tabs="tabs" />
    </template>
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" :message="blocked" show-icon />
      <a-form v-if="open && !loading && !unavailable" class="basic-form" ref="formRef" :model="draft" layout="vertical" :disabled="saving || readOnly">
        <a-card
          size="small"
          :bordered="false"
          v-show="tab === '地区信息'"
          title="地区信息"
          v-if="view('name') || view('parentId') || view('shortCode') || view('enName') || view('sortOrder') || view('categoryIdentification')"
        >
          <div class="basic-grid">
            <a-form-item
              v-if="view('name')"
              label="国家地区名称"
              name="name"
              data-change-field="name"
              :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写国家地区名称' }] : []"
            >
              <a-input v-model:value="draft.name" :disabled="saving || !writable('name')" :maxlength="120" allow-clear />
            </a-form-item>
            <a-form-item
              v-if="view('parentId')"
              label="上级地区"
              :rules="writable('parentId') ? [{ required: true, message: '请选择上级地区' }] : []"
              name="parentId"
              data-change-field="parentId"
            >
              <CategoryTreeSelect
                v-model:value="draft.parentId"
                country
                :exclude-id="original.id"
                :disabled="saving || !writable('parentId')"
                placeholder="请选择上级地区"
              />
            </a-form-item>
            <a-form-item v-if="view('shortCode')" label="简称（短码）" name="shortCode" data-change-field="shortCode">
              <a-input v-model:value="draft.shortCode" :disabled="saving || !writable('shortCode')" :maxlength="48" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('enName')" label="英文名称" name="enName" data-change-field="enName">
              <a-input v-model:value="draft.enName" :disabled="saving || !writable('enName')" :maxlength="160" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('sortOrder')" label="排序号" name="sortOrder" data-change-field="sortOrder">
              <a-input-number
                v-model:value="draft.sortOrder"
                :disabled="saving || !writable('sortOrder')"
                :min="0"
                :max="2147483647"
                :precision="0"
                placeholder="数值越小越靠前"
              />
            </a-form-item>
            <a-form-item
              v-if="view('categoryIdentification')"
              label="分类标识"
              name="categoryIdentification"
              data-change-field="categoryIdentification"
            >
              <a-input
                v-model:value="draft.categoryIdentification"
                :disabled="saving || !writable('categoryIdentification')"
                :maxlength="80"
                allow-clear
              />
            </a-form-item>
          </div>
        </a-card>
        <a-card size="small" :bordered="false" v-show="tab === '产地证明与标签'" title="产地证明" v-if="view('gspFormName') || view('gspFormNo')">
          <div class="basic-grid">
            <a-form-item v-if="view('gspFormName')" label="产地证名称" name="gspFormName" data-change-field="gspFormName">
              <a-input v-model:value="draft.gspFormName" :disabled="saving || !writable('gspFormName')" :maxlength="160" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('gspFormNo')" label="产地证号码" name="gspFormNo" data-change-field="gspFormNo">
              <a-input v-model:value="draft.gspFormNo" :disabled="saving || !writable('gspFormNo')" :maxlength="80" allow-clear />
            </a-form-item>
          </div>
        </a-card>
        <a-card
          size="small"
          :bordered="false"
          v-show="tab === '产地证明与标签'"
          title="唛头与吊牌"
          v-if="view('mainLabel') || view('washedLabel') || view('sizeLabel') || view('listingLabel') || view('tagCategory')"
        >
          <div class="basic-grid">
            <a-form-item v-if="view('mainLabel')" label="主唛" name="mainLabel" data-change-field="mainLabel">
              <a-input v-model:value="draft.mainLabel" :disabled="saving || !writable('mainLabel')" :maxlength="120" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('washedLabel')" label="洗水唛" name="washedLabel" data-change-field="washedLabel">
              <a-input v-model:value="draft.washedLabel" :disabled="saving || !writable('washedLabel')" :maxlength="120" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('sizeLabel')" label="尺码唛" name="sizeLabel" data-change-field="sizeLabel">
              <a-input v-model:value="draft.sizeLabel" :disabled="saving || !writable('sizeLabel')" :maxlength="120" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('listingLabel')" label="吊牌" name="listingLabel" data-change-field="listingLabel">
              <a-input v-model:value="draft.listingLabel" :disabled="saving || !writable('listingLabel')" :maxlength="120" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('tagCategory')" label="吊牌类别" name="tagCategory" data-change-field="tagCategory">
              <a-input v-model:value="draft.tagCategory" :disabled="saving || !writable('tagCategory')" :maxlength="80" allow-clear />
            </a-form-item>
          </div>
        </a-card>
        <a-card
          size="small"
          :bordered="false"
          v-show="tab === '多语言名称'"
          title="多语言名称"
          v-if="view('nameEn') || view('nameTw') || view('nameVi') || view('nameJa')"
        >
          <div class="basic-grid">
            <a-form-item v-if="view('nameEn')" label="英文名" name="nameEn" data-change-field="nameEn">
              <a-input v-model:value="draft.nameEn" :disabled="saving || !writable('nameEn')" :maxlength="120" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('nameTw')" label="繁体中文名" name="nameTw" data-change-field="nameTw">
              <a-input v-model:value="draft.nameTw" :disabled="saving || !writable('nameTw')" :maxlength="120" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('nameVi')" label="越南语名" name="nameVi" data-change-field="nameVi">
              <a-input v-model:value="draft.nameVi" :disabled="saving || !writable('nameVi')" :maxlength="120" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('nameJa')" label="日文名" name="nameJa" data-change-field="nameJa">
              <a-input v-model:value="draft.nameJa" :disabled="saving || !writable('nameJa')" :maxlength="120" allow-clear />
            </a-form-item>
          </div>
        </a-card>
      </a-form>
      <InlineFields :unsaved="dirty" v-if="open && !loading && !unavailable && String(original.id)!=='1'" :disabled="saving || readOnly" />
      <template v-if="open && !loading && !unavailable">
        <ArchiveSummary v-if="(!tabs.length || tab === tabs[0]) && original.id && audit.length" :fields="audit" />
      </template>
    </a-spin>
    <template #footer="{ close: closePanel }">
      <a-space style="margin-right: auto">
        <a-button :disabled="saving" @click="closePanel()">{{ readOnly ? '关闭' : '取消' }}</a-button>
        <a-button
          v-if="!readOnly && !unavailable"
          v-privilege="original.id ? 'basic:country:update' : 'basic:country:add'"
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
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  import { computed } from 'vue';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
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
  } = useCatalogEditor(
    'basicCountry',
    [
      { key: 'name', title: '国家地区名称', required: true },
      { key: 'shortCode', title: '简称（短码）' },
      { key: 'enName', title: '英文名称' },
      { key: 'parentId', title: '上级地区', required: true },
      { key: 'sortOrder', title: '排序号' },
      { key: 'gspFormName', title: '产地证名称' },
      { key: 'gspFormNo', title: '产地证号码' },
      { key: 'categoryIdentification', title: '分类标识' },
      { key: 'tagCategory', title: '吊牌类别' },
      { key: 'mainLabel', title: '主唛' },
      { key: 'washedLabel', title: '洗水唛' },
      { key: 'sizeLabel', title: '尺码唛' },
      { key: 'listingLabel', title: '吊牌' },
      { key: 'nameEn', title: '英文名' },
      { key: 'nameTw', title: '繁体中文名' },
      { key: 'nameJa', title: '日文名' },
      { key: 'nameVi', title: '越南语名' },
    ],
    (id) => emit('reloadList', id)
  );

  const audit = computed(() =>
    details.value.filter(({ key }) =>
      ['createByName', 'createBy', 'createTime', 'updateByName', 'updateBy', 'updateTime', 'disabledFlag'].includes(key)
    )
  );
  defineExpose({ showModal, open, dirty, saving, requestClose });
</script>
