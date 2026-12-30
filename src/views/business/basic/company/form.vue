<template>
  <RecordPanel
    :dialog-width="940"
    ref="panel"
    :open="open"
    :draft="trackedDraft"
    :change-labels="changeLabels"
    :tracking-ready="!loading"
    :save-changes="uploading || readOnly || blocked ? undefined : save"
    :title="panelTitle"
    :navigation="loading || (original.id && original.id === navigation?.recordKey) ? navigation : undefined"
    :dirty="dirty"
    :busy="saving || uploading"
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
          v-show="tab === '公司信息'"
          title="公司信息"
          v-if="view('name') || view('code') || view('shortName') || view('companyAddress') || view('linkName') || view('linkTel')"
        >
          <div class="basic-grid">
            <a-form-item
              v-if="view('name')"
              label="公司名称"
              name="name"
              data-change-field="name"
              :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写公司名称' }] : []"
            >
              <a-input v-model:value="draft.name" :disabled="saving || !writable('name')" :maxlength="160" allow-clear />
            </a-form-item>
            <a-form-item
              v-if="view('code')"
              label="公司编码"
              name="code"
              data-change-field="code"
              :rules="original.id && writable('code') ? [{ required: true, whitespace: true, message: '请填写公司编码' }] : []"
            >
              <a-input
                v-model:value="draft.code"
                :disabled="saving || !writable('code')"
                :maxlength="48"
                allow-clear
                :placeholder="original.id ? undefined : '留空自动生成，也可输入历史编码'"
              />
            </a-form-item>
            <a-form-item v-if="view('shortName')" label="简称" name="shortName" data-change-field="shortName">
              <a-input v-model:value="draft.shortName" :disabled="saving || !writable('shortName')" :maxlength="80" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('companyAddress')" label="公司地址" name="companyAddress" data-change-field="companyAddress">
              <a-input v-model:value="draft.companyAddress" :disabled="saving || !writable('companyAddress')" :maxlength="320" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('linkName')" label="联系人" name="linkName" data-change-field="linkName">
              <a-input v-model:value="draft.linkName" :disabled="saving || !writable('linkName')" :maxlength="60" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('linkTel')" label="联系电话" name="linkTel" data-change-field="linkTel">
              <a-input v-model:value="draft.linkTel" :disabled="saving || !writable('linkTel')" :maxlength="48" allow-clear />
            </a-form-item>
          </div>
        </a-card>
        <a-card
          size="small"
          :bordered="false"
          v-show="tab === '结算与开票'"
          title="结算与凭证"
          v-if="view('currencyId') || view('settleCurrencyId') || view('multipleVouchers')"
        >
          <div class="basic-grid">
            <a-form-item v-if="view('currencyId')" label="本位币" name="currencyId" data-change-field="currencyId">
              <CommonSelect
                v-if="writable('currencyId')"
                v-model:value="draft.currencyId"
                :historical-label="draft.currencyId === original.currencyId ? original.currencyName : undefined"
                type="basicCurrency"
                :disabled="saving"
                placeholder="选择有效币种"
              />
              <a-input v-else disabled :value="original.currencyName || '—'" />
              <ReferenceValues
                v-if="tab === '结算与开票' && !writable('currencyId')"
                source="basicCurrency" label="本位币" :id="original.currencyId" :enabled="currencyVisible"
              />
            </a-form-item>
            <a-form-item v-if="view('settleCurrencyId')" label="委外结算币种" name="settleCurrencyId" data-change-field="settleCurrencyId">
              <CommonSelect
                v-if="writable('settleCurrencyId')"
                v-model:value="draft.settleCurrencyId"
                :historical-label="draft.settleCurrencyId === original.settleCurrencyId ? original.settleCurrencyName : undefined"
                type="basicCurrency"
                :disabled="saving"
                placeholder="选择有效币种"
              />
              <a-input v-else disabled :value="original.settleCurrencyName || '—'" />
              <ReferenceValues
                v-if="tab === '结算与开票' && !writable('settleCurrencyId')"
                source="basicCurrency" label="委外结算币种" :id="original.settleCurrencyId" :enabled="currencyVisible"
              />
            </a-form-item>
            <a-form-item v-if="view('multipleVouchers')" label="凭证方式" name="multipleVouchers" data-change-field="multipleVouchers">
              <a-radio-group
                :value="draft.multipleVouchers ?? false"
                @update:value="draft.multipleVouchers = $event"
                :disabled="saving || !writable('multipleVouchers')"
              >
                <a-radio :value="false">单张</a-radio><a-radio :value="true">多张</a-radio>
              </a-radio-group>
            </a-form-item>
          </div>
        </a-card>
        <a-card
          size="small"
          :bordered="false"
          v-show="tab === '结算与开票'"
          title="开票与银行信息"
          v-if="view('taxNo') || view('bankName') || view('bankAccount') || view('bankAddress')"
        >
          <div class="basic-grid">
            <a-form-item v-if="view('taxNo')" label="税号" name="taxNo" data-change-field="taxNo">
              <a-input v-model:value="draft.taxNo" :disabled="saving || !writable('taxNo')" :maxlength="64" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('bankName')" label="开户银行" name="bankName" data-change-field="bankName">
              <a-input v-model:value="draft.bankName" :disabled="saving || !writable('bankName')" :maxlength="120" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('bankAccount')" label="银行账号" name="bankAccount" data-change-field="bankAccount">
              <a-input v-model:value="draft.bankAccount" :disabled="saving || !writable('bankAccount')" :maxlength="80" allow-clear />
            </a-form-item>
            <a-form-item v-if="view('bankAddress')" label="开户地址" name="bankAddress" data-change-field="bankAddress">
              <a-input v-model:value="draft.bankAddress" :disabled="saving || !writable('bankAddress')" :maxlength="320" allow-clear />
            </a-form-item>
          </div>
        </a-card>
        <a-card size="small" :bordered="false" v-show="tab === '公司印章'" title="公司印章" v-if="view('sealFileId')">
          <div class="basic-grid">
            <a-form-item v-if="view('sealFileId')" name="sealFileId" data-change-field="sealFileId">
              <ProductPhoto
                :key="original.id || 'new'"
                :file="draft.seal"
                :editable="writable('sealFileId') && !saving"
                :width="104"
                @change="setSeal"
                @pending="uploading = $event"
              />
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
      <InlineFields :unsaved="dirty" v-if="open && !loading && !unavailable" :disabled="saving || readOnly" />
      <template v-if="open && !loading && !unavailable">
        <ArchiveSummary v-if="(!tabs.length || tab === tabs[0]) && original.id && audit.length" :fields="audit" />
      </template>
    </a-spin>
    <template #footer="{ close: closePanel }">
      <a-space style="margin-right: auto">
        <a-button :disabled="saving || uploading" @click="closePanel()">{{ readOnly ? '关闭' : '取消' }}</a-button>
        <a-button
          v-if="!readOnly && !unavailable"
          v-privilege="original.id ? 'basic:company:update' : 'basic:company:add'"
          type="primary"
          :loading="saving"
          :disabled="uploading || loading || !!blocked"
          data-design-button="保存" @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  import { computed } from 'vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import ProductPhoto from '/@/components/business/product/product-photo.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { ref } from 'vue';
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
    'basicCompany',
    [
      { key: 'code', title: '公司编码' },
      { key: 'name', title: '公司名称', required: true },
      { key: 'shortName', title: '简称' },
      { key: 'linkName', title: '联系人' },
      { key: 'linkTel', title: '联系电话' },
      { key: 'companyAddress', title: '公司地址' },
      { key: 'currencyId', title: '本位币' },
      { key: 'settleCurrencyId', title: '委外结算币种' },
      { key: 'multipleVouchers', title: '多张凭证' },
      { key: 'taxNo', title: '税号' },
      { key: 'bankName', title: '开户银行' },
      { key: 'bankAccount', title: '银行账号' },
      { key: 'bankAddress', title: '开户地址' },
      { key: 'sealFileId', title: '公司印章' },
      { key: 'nameEn', title: '英文名' },
      { key: 'nameTw', title: '繁体中文名' },
      { key: 'nameJa', title: '日文名' },
      { key: 'nameVi', title: '越南语名' },
    ],
    (id) => emit('reloadList', id)
  );

  const user = useUserStore();
  const currencyVisible = computed(() => open.value && !loading.value && !unavailable.value && user.permissionsReady &&
    user.hasPermission('basic:company:query') && user.hasPermission('basic:currency:query') &&
    user.canViewField('basicCurrency', 'code') && user.canViewField('basicCurrency', 'name'));
  const audit = computed(() =>
    details.value.filter(({ key }) =>
      ['createByName', 'createBy', 'createTime', 'updateByName', 'updateBy', 'updateTime', 'disabledFlag'].includes(key)
    )
  );
  const uploading = ref(false);
  function setSeal(file?: UploadPreviewFile) {
    if (!writable('sealFileId')) return;
    draft.value.seal = file;
    draft.value.sealFileId = file?.id ?? null;
  }
  defineExpose({ showModal, open, dirty, saving, requestClose });
</script>
