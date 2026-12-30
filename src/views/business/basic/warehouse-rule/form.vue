<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :title="panelTitle"
    :navigation="loading || (original.id && original.id === navigation?.recordKey) ? navigation : undefined"
    :busy="saving"
    :draft="trackedDraft"
    :dirty="dirty"
    :tracking-ready="!loading"
    :change-labels="changeLabels"
    :save-changes="readOnly || blocked ? undefined : save"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" :message="blocked" show-icon />
      <template v-if="open && !loading && !unavailable">
        <a-form ref="formRef" :inert="saving || undefined" :model="draft" layout="vertical" class="basic-form" :disabled="saving || readOnly">
          <div class="basic-grid">
            <a-form-item v-if="view('name')" name="name" label="规则名称" :rules="required('name')">
              <a-input v-model:value="draft.name" :disabled="saving || !writable('name')" allow-clear :maxlength="100" placeholder="如 采购部面料收货" />
              <template v-if="!writable('name')" #extra><span v-if="!readOnly && !blocked" class="locked">无修改权限</span></template>
            </a-form-item>
            <a-form-item v-if="view('business')" name="business" label="业务类型" :rules="required('business')">
              <EnumSelect
                enum-name="WAREHOUSE_BUSINESS_ENUM"
                :filter-option="matchWarehouseBusiness"
                :value="draft.business ?? undefined"
                @update:value="draft.business = $event"
                :disabled="saving || !writable('business')"
                placeholder="选择需要带入仓库的业务"
              />
              <template v-if="!writable('business')" #extra><span v-if="!readOnly && !blocked" class="locked">无修改权限</span></template>
            </a-form-item>
            <a-form-item v-if="view('departmentId')" name="departmentId" label="适用部门">
              <CommonSelect
                v-if="writable('departmentId')"
                type="ruleDepartment"
                v-model:value="draft.departmentId"
                :historical-label="draft.departmentId === original.departmentId ? original.departmentName : undefined"
                remote-search
                :disabled="saving"
                placeholder="不限部门"
              />
              <a-input v-else disabled :value="original.departmentName || '—'" />
              <template v-if="!writable('departmentId')" #extra><span v-if="!readOnly && !blocked" class="locked">无修改权限</span></template>
            </a-form-item>
            <a-form-item
              v-if="view('categoryId') && (categoryAllowed || draft.categoryId || !business)"
              name="categoryId"
              label="物料分类"
              :rules="categoryRules"
            >
              <CommonSelect
                v-if="writable('categoryId') && categoryAllowed"
                :key="business"
                type="ruleCategory"
                :params="optionParams"
                v-model:value="draft.categoryId"
                @change="resetWarehouse"
                :historical-label="draft.categoryId === original.categoryId ? original.categoryName : undefined"
                remote-search
                :disabled="saving"
                placeholder="不限物料分类"
              />
              <a-input v-else disabled :value="original.categoryName || (business || !view('business') ? '—' : '请先选择业务类型')" />
              <ReferenceValues
                v-if="open && !loading && (!writable('categoryId') || !categoryAllowed)"
                source="materialCategory" label="物料分类" :id="draft.categoryId" :enabled="user.permissionsReady && user.hasPermission('basic:warehouseRule:query')"
              />
              <template v-if="!writable('categoryId')" #extra><span v-if="!readOnly && !blocked" class="locked">无修改权限</span></template>
              <template v-else-if="draft.categoryId && business && !categoryAllowed" #extra>
                <a-button type="link" @click="draft.categoryId = undefined">此业务不支持物料分类，点击清除</a-button>
              </template>
            </a-form-item>
            <a-form-item v-if="view('warehouseId')" name="warehouseId" label="默认仓库" :rules="required('warehouseId')">
              <CommonSelect
                v-if="writable('warehouseId') && business"
                :key="business + ':' + (warehouseParams.categoryId || '')"
                type="ruleWarehouse"
                :params="warehouseParams"
                v-model:value="draft.warehouseId"
                :historical-label="draft.warehouseId === original.warehouseId ? original.warehouseName : undefined"
                remote-search
                :disabled="saving"
                placeholder="选择可操作且用途匹配的仓库"
              />
              <a-input v-else disabled :value="original.warehouseName || (business || !view('business') ? '—' : '请先选择业务类型')" />
              <ReferenceValues
                v-if="open && !loading && (!writable('warehouseId') || !business)"
                source="basicWarehouse" label="默认仓库" :id="draft.warehouseId" :enabled="user.permissionsReady && user.hasPermission('basic:warehouseRule:query')"
              />
              <template v-if="!writable('warehouseId')" #extra><span v-if="!readOnly && !blocked" class="locked">无修改权限</span></template>
            </a-form-item>
            <a-form-item
              v-if="view('priority')"
              name="priority"
              label="优先级"
              :rules="original.id && writable('priority') ? [{ type: 'number', required: true, message: '请填写优先级' }] : []"
            >
              <a-input-number
                v-model:value="draft.priority"
                :disabled="saving || !writable('priority')"
                :min="0"
                :max="9999"
                :precision="0"
                placeholder="默认 100"
              />
              <template v-if="!readOnly && !blocked" #extra>
                <span v-if="!writable('priority')" class="locked">无修改权限</span>
                <span v-else>0–9999，数字越小越优先</span>
              </template>
            </a-form-item>
            <a-form-item v-if="view('remark')" class="notes" name="remark" label="备注">
              <a-textarea v-model:value="draft.remark" :maxlength="500" :auto-size="{ minRows: 2, maxRows: 4 }" :disabled="saving || !writable('remark')" />
              <template v-if="!writable('remark')" #extra><span v-if="!readOnly && !blocked" class="locked">无修改权限</span></template>
            </a-form-item>
          </div>
          <div class="guidance">
            <strong>匹配顺序</strong>
            <span>优先级相同时，先匹配物料分类，再匹配部门，仍相同时取最新创建的规则。只推荐有操作权限的仓库，手动选择优先。</span>
          </div>
        </a-form>
        <InlineFields :unsaved="dirty" :disabled="saving || readOnly || !!blocked" />
        <ArchiveSummary v-if="original.id" :fields="audit" />
      </template>
    </a-spin>
    <template #footer="{ close: leave }">
      <a-space wrap>
        <a-button :disabled="saving" @click="leave">{{ readOnly ? '关闭' : '取消' }}</a-button>
        <a-button
          v-if="!readOnly && !unavailable"
          type="primary"
          data-design-button="保存"
          :loading="saving"
          :disabled="loading || !!blocked || (!!original.id && !dirty)"
          @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, watch } from 'vue';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import { ruleFields, allowsMaterialCategory, matchWarehouseBusiness } from '/@/constants/business/basic/warehouse-rule/warehouse-rule-const';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { archiveSummaryFields } from '/@/components/business/archive-summary';
  import { useCatalogEditor } from '/@/components/business/product/catalog';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore();
  const fields = ruleFields.map(({ key, title, required }) => ({
    key,
    required,
    title: key === 'warehouseId' ? '默认仓库' : key === 'categoryId' ? '物料分类' : key === 'departmentId' ? '适用部门' : title,
  }));
  const {
    panel,
    open,
    original,
    loading,
    panelTitle,
    formRef,
    readOnly,
    saving,
    blocked,
    unavailable,
    draft,
    dirty,
    trackedDraft,
    changeLabels,
    view,
    writable,
    save,
    close,
    showModal,
    requestClose,
  } = useCatalogEditor('basicWarehouseRule', fields, (id) => emit('reloadList', id));

  const audit = computed(() => archiveSummaryFields(original.value, view, user.administratorFlag));
  const business = computed(() => (view('business') ? draft.value.business || undefined : undefined));
  const optionParams = computed(() => ({ business: business.value }));
  const categoryAllowed = computed(() => allowsMaterialCategory(business.value));
  const warehouseParams = computed(() => ({
    business: business.value,
    categoryId: categoryAllowed.value && view('categoryId') ? draft.value.categoryId ?? undefined : undefined,
  }));
  const categoryRules = computed(() =>
    business.value && !categoryAllowed.value && draft.value.categoryId && writable('categoryId')
      ? [{ validator: () => Promise.reject(new Error('请清除不适用的物料分类')) }]
      : []
  );
  function required(key: 'name' | 'business' | 'warehouseId') {
    return writable(key) ? [{ required: true, whitespace: true, message: '请填写' + changeLabels[key] }] : [];
  }
  // 业务或物料分类改变后重新匹配用途，不延用原仓库。回显与复制不触发分类的 change。
  function resetWarehouse() {
    if (!open.value || loading.value || saving.value || !writable('warehouseId')) return;
    draft.value.warehouseId = undefined;
    formRef.value?.clearValidate(['warehouseId', 'categoryId']);
  }
  watch(
    business,
    (value, previous) => {
      if (previous && value !== previous) resetWarehouse();
    },
    { flush: 'sync' }
  );
  defineExpose({ showModal, open, saving, dirty, requestClose });
</script>
<style scoped>
  .notes {
    grid-column: 1 / -1;
  }
  .locked {
    color: var(--ant-color-error, #cf3636);
  }
  .guidance {
    display: grid;
    gap: 4px;
    padding: 12px 16px;
    background: var(--di-canvas);
    border-radius: 6px;
    color: var(--di-secondary);
    line-height: 1.65;
  }
  .guidance strong {
    color: var(--di-text);
  }
</style>
