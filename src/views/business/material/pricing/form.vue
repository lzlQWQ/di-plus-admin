<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :dialog-width="890"
    :title="title"
    :draft="tracked"
    :dirty="dirty"
    :change-labels="changeLabels"
    :tracking-ready="!loading"
    :navigation="initial.id ? navigation : undefined"
    :busy="busy"
    :save-changes="!busy && editable ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
      <a-form v-if="isOpen && !loading && !unavailable" layout="vertical" :model="draft" :disabled="busy" class="pricing-form">
        <a-space wrap>
          <a-tag v-if="view('status') && draft.status">{{ pricingStates[draft.status] }}</a-tag>
          <span v-if="view('status') && draft.purchaseDraft">采购审核引价，物料和供应商不可更换。已办理的报价请先停用，再反审采购单。</span>
          <a-radio-group v-if="!draft.id" :value="price" :disabled="busy" button-style="solid" @change="changeType">
            <a-radio-button :value="false" :disabled="!canLoss">阶梯损耗</a-radio-button>
            <a-radio-button :value="true" :disabled="!canPrice">供应商采购价</a-radio-button>
          </a-radio-group>
        </a-space>
        <a-alert
          type="info"
          show-icon
          :message="
            price
              ? '最小适用量含下限，按采购单位计价。币种留空只匹配未填币种的采购单。'
              : '按适用件数匹配。普通损耗含下限。公司启用区间损耗后，件数须大于起点且不超过终点，分类、上限和固定量才生效。分类留空仅限当前物料。损耗率与固定量二选一。'
          "
        />
        <a-row :gutter="16">
          <a-col v-for="key in fields" :key="key" :xs="24" :md="key === 'remark' ? 24 : key === 'materialId' ? 16 : 8">
            <a-form-item :name="key" :label="pricingLabels[key]" :required="writable(key) && required(key)" :data-change-field="key">
              <template v-if="!writable(key)">
                <div class="readonly">{{ display(key) }}</div>
                <span v-if="editable && draft.purchaseDraft && (key === 'materialId' || key === 'supplierId')" class="denied">采购来源锁定</span>
                <span v-else-if="editable" class="denied">【无{{ draft.id ? '修改' : '新增' }}权限】</span>
              </template>
              <div v-else-if="key === 'materialId'" class="material-choice">
                <a-form-item-rest>
                  <a-select :value="accessory ? 'accessory' : 'fabric'" :options="kinds" :disabled="busy" aria-label="物料类别" @change="changeKind" />
                </a-form-item-rest>
                <ItemPicker
                  :key="accessory ? 'accessory' : 'fabric'"
                  :kind="accessory ? 'accessoryPurchase' : 'fabricPurchase'"
                  :value="draft.materialId"
                  :label="materialLabel"
                  show-code
                  show-name
                  :disabled="busy || !material(accessory)"
                  @pick="pick"
                />
              </div>
              <a-select
                v-else-if="key === 'categoryId'"
                v-model:value="draft.categoryId"
                :options="categoryChoices"
                :loading="optionsLoading"
                :disabled="busy || !draft.materialId"
                @dropdown-visible-change="categoryDropdown"
                allow-clear
                placeholder="仅当前物料，或选择适用分类"
              >
                <template #option="{ label, value }">
                  {{ label }}
                  <small v-for="column in categoryOptionsRefs.columns.value" :key="column.key" class="reference-option">
                    {{ column.title }} {{ column.companyDisplay({ value }) }}
                  </small>
                </template>
              </a-select>
              <PartnerSelect
                v-else-if="key === 'supplierId'"
                kind="supplier"
                :disabled="busy"
                :value="draft.supplierId"
                :label="draft.supplierName"
                placeholder="选择供应商"
                @pick="pickSupplier"
              />
              <CommonSelect
                v-else-if="key === 'currencyId'"
                type="basicCurrency"
                :value="draft.currencyId"
                :historical-label="draft.currencyName"
                :disabled="busy"
                placeholder="未指定币种"
                @option-change="currency"
              />
              <DecimalNumber
                v-else-if="decimalKeys.includes(key)"
                v-model:value="draft[key]"
                :precision="8"
                :min="0"
                :controls="false"
                :aria-label="pricingLabels[key]"
                style="width: 100%"
              />
              <a-date-picker
                v-else-if="key === 'validFrom' || key === 'validTo'"
                v-model:value="draft[key]"
                value-format="YYYY-MM-DD"
                :placeholder="key === 'validFrom' ? '选择生效日' : '长期有效'"
                style="width: 100%"
              />
              <a-input
                v-else-if="key === 'supplierColor' || key === 'supplierColorCode'"
                v-model:value.trim="draft[key]"
                :maxlength="key === 'supplierColor' ? 180 : 100"
                allow-clear
                placeholder="可由已生效报价刷新"
              />
              <a-textarea v-else-if="key === 'remark'" v-model:value="draft.remark" :rows="2" :maxlength="300" show-count />
              <a-auto-complete
                v-else
                v-model:value="draft[key]"
                :options="options(key)"
                @focus="requestOptions(key)"
              >
                <a-input
                  allow-clear
                  :placeholder="key === 'unitName' ? '选择或填写单位' : '留空通用'"
                  :maxlength="key === 'unitName' ? 32 : key === 'spec' ? 128 : 64"
                />
              </a-auto-complete>
              <ReferenceValues v-if="key === 'categoryId' && draft.categoryId" source="materialCategory" label="当前适用分类"
                :enabled="category(accessory) && view(key)" :id="draft.categoryId" inline />
              <template v-else-if="!writable(key)">
                <ReferenceValues v-if="key === 'materialId' && draft.materialId && draft.accessoryFlag != null"
                  :source="draft.accessoryFlag ? 'materialAccessory' : 'materialItem'" :label="draft.accessoryFlag ? '当前辅料' : '当前面料'"
                  :enabled="material(draft.accessoryFlag) && view(key)" :id="draft.materialId" inline />
                <ReferenceValues v-else-if="key === 'supplierId' && draft.supplierId" source="partnerSupplier" label="当前供应商"
                  :enabled="view(key)" :id="draft.supplierId" inline />
                <ReferenceValues v-else-if="key === 'currencyId' && draft.currencyId" source="basicCurrency" label="当前币种"
                  :enabled="view(key)" :id="draft.currencyId" inline />
              </template>
            </a-form-item>
          </a-col>
        </a-row>
        <InlineFields :disabled="busy || !editable" :unsaved="dirty" />
        <a-descriptions v-if="audit.length" size="small" :column="2">
          <a-descriptions-item v-for="entry in audit" :key="entry.key" :label="entry.label">{{ entry.value }}</a-descriptions-item>
        </a-descriptions>
      </a-form>
    </a-spin>
    <template #footer="{ close: requestClose }">
      <a-space>
        <a-button :disabled="busy" @click="requestClose">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="editable"
          type="primary"
          data-design-button="保存"
          data-design-trigger="saved"
          :loading="saving"
          :disabled="busy || !dirty"
          @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, ref, shallowRef, nextTick, onBeforeUnmount, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import dayjs from 'dayjs';
  import Decimal from 'decimal.js';
  import { materialCategoryApi } from '/@/api/business/material/category/category-api';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import ItemPicker from '/@/components/business/order/item-picker.vue';
  import PartnerSelect from '/@/components/business/partner/reference-select.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { isRequired, missingRequired } from '/@/components/business/design/required-fields';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { useUserStore } from '/@/store/modules/system/user';
  import { useDictStore } from '/@/store/modules/system/dict';
  import { materialColorOptions } from '/@/api/business/material/item/item-model';
  import { MATERIAL_UNIT } from '/@/constants/support/dict-const';
  import { materialVariants } from '/@/components/business/order/components/po-grid';
  import { materialItemApi, materialAccessoryApi } from '/@/api/business/material/item/item-api';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { displayDecimal } from '/@/lib/decimal';
  import { categoryOptions, inputKeys, pricingAccess, pricingPatch, resource } from '/@/components/business/material/pricing/rules';
  import { auditLabels, pricingLabels, pricingStates, decimalKeys } from '/@/constants/business/material/pricing/pricing-const';
  import { materialPricingApi as api } from '/@/api/business/material/pricing/pricing-api';
  import type { PricingInput, MaterialPricingVO } from '/@/api/business/material/pricing/pricing-model';
  import type { Id } from '/@/types/id';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ saved: [id?: Id] }>();
  type Key = keyof PricingInput;
  const user = useUserStore(),
    dict = useDictStore();
  const { can, view, material, category, write } = pricingAccess(user);
  const extra = useInlineFields(resource);
  const appearance = computed(() => extra.design.schema.value?.appearance);
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const draft = ref<Partial<MaterialPricingVO>>({}),
    initial = shallowRef<Partial<MaterialPricingVO>>({});
  const isOpen = ref(false),
    loading = ref(false),
    saving = ref(false),
    unavailable = ref(false),
    blocked = ref(''),
    price = ref(false),
    accessory = ref(false);
  const busy = computed(() => loading.value || saving.value);
  const canLoss = computed(() => write('lossRate', {}) || write('fixedLoss', {}));
  const categories = ref<ReturnType<typeof categoryOptions>>([]);
  const categoryChoices = computed(() => {
    const { categoryId, categoryName } = draft.value;
    if (!categoryId || categories.value.some((option) => option.value === categoryId)) return categories.value;
    return [...categories.value, { value: categoryId, label: categoryName || '分类已失效', disabled: true }];
  });
  const canPrice = computed(() => write('supplierId', {}) && write('price', {}));
  const editable = computed(
    () =>
      isOpen.value &&
      can('query') &&
      !loading.value &&
      !blocked.value &&
      (draft.value.id ? can('update') && view('status') && draft.value.status === 'DRAFT' : can('add'))
  );
  const title = computed(() => (unavailable.value ? '' : draft.value.id ? (editable.value ? '编辑' : '查看') : '新建') + (price.value ? '供应商采购价' : '阶梯损耗'));
  const kinds = computed(() => [
    { value: 'fabric', label: '面料', disabled: !material() },
    { value: 'accessory', label: '辅料', disabled: !material(true) },
  ]);
  const materialLabel = computed(() => [draft.value.materialCode, draft.value.materialName].filter(Boolean).join(' · '));
  const audit = computed(() =>
    (Object.keys(auditLabels) as (keyof typeof auditLabels)[])
      .filter((key) => view(key) && draft.value[key])
      .map((key) => ({ key, label: auditLabels[key], value: draft.value[key] }))
  );
  const inScope = (key: Key) =>
    price.value
      ? !['lossRate', 'fixedLoss', 'categoryId', 'maxQty'].includes(key)
      : !['price', 'supplierId', 'currencyId', 'supplierColor', 'supplierColorCode'].includes(key) &&
        (key !== 'categoryId' || category(accessory.value));
  const fields = computed(() => inputKeys.filter((k) => inScope(k) && view(k) && extra.design.shown(k)));
  const writable = (key: Key) => editable.value && fields.value.includes(key) && write(key, initial.value);
  const pickingCategory = ref(false);
  const categoryOptionsRefs = useReferenceFields<{ value: Id }>({
    source: 'materialCategory', slot: 'categoryOptions', label: '分类', view: 'list',
    rows: () => categories.value, id: (option) => option.value,
    enabled: () => pickingCategory.value && writable('categoryId') && category(accessory.value),
  });
  function categoryDropdown(opened: boolean) {
    pickingCategory.value = opened;
    if (opened) requestOptions('categoryId');
  }
  const required = (k: Key) =>
    ['materialId', 'unitName', 'minQty', 'validFrom', 'supplierId', 'price'].includes(k) ||
    (k === 'lossRate' && draft.value.fixedLoss == null && !writable('fixedLoss')) ||
    (k === 'fixedLoss' && draft.value.lossRate == null && !writable('lossRate')) ||
    isRequired(appearance.value, k);
  const patch = computed(() => pricingPatch(draft.value, initial.value, writable));
  const dirty = computed(() => editable.value && (!!Object.keys(patch.value).length || extra.dirty.value));
  const changeLabels = { ...pricingLabels, extensions: '动态字段' };
  const tracked = computed(() => ({ ...draft.value, extensions: extra.patch.value }));
  function display(key: Key) {
    if (key === 'materialId') return materialLabel.value || '—';
    if (key === 'categoryId') return draft.value.categoryName || '仅当前物料';
    if (key === 'supplierId') return draft.value.supplierName || '—';
    if (key === 'currencyId') return draft.value.currencyName || '—';
    return decimalKeys.includes(key) ? displayDecimal(draft.value[key]) : draft.value[key] || '—';
  }
  function changeType(e: { target: { value: boolean } }) {
    const next = e.target.value;
    if (draft.value.id || busy.value || !(next ? canPrice.value : canLoss.value)) return;
    price.value = next;
    const row = draft.value;
    row.supplierColor = row.supplierColorCode = undefined;
    row.maxQty = row.fixedLoss = row.categoryId = row.categoryName = undefined;
    row.price = row.supplierName = row.supplierId = row.currencyName = row.currencyId = row.lossRate = undefined;
  }
  function changeKind(kind: string) {
    const next = kind === 'accessory';
    if (busy.value || !writable('materialId') || !material(next)) return;
    accessory.value = next;
    draft.value.materialId = draft.value.materialName = draft.value.materialCode = undefined;
    resetVariants();
  }
  function pickSupplier(row?: { id: Id; name: string }) {
    if (!writable('supplierId') || busy.value) return;
    draft.value.supplierId = row?.id;
    draft.value.supplierName = row?.name;
  }
  function currency(id?: Id, label?: string) {
    if (!writable('currencyId') || busy.value) return;
    draft.value.currencyId = id;
    draft.value.currencyName = label;
  }
  const specs = ref<string[]>([]),
    colors = ref<ReturnType<typeof materialColorOptions>>([]);
  const units = computed(() =>
    (dict.getDictData(MATERIAL_UNIT) as { id: Id; dataLabel: string; disabledFlag?: boolean; dictDisabledFlag?: boolean }[]).filter(
      (u) => !u.disabledFlag && !u.dictDisabledFlag
    )
  );
  function options(key: Key) {
    if (key === 'colorCode') return user.canViewField(accessory.value ? 'materialAccessory' : 'materialItem', 'colors') ? colors.value : [];
    return (key === 'unitName' ? units.value.map((u) => u.dataLabel) : specs.value).map((value) => ({ value }));
  }
  const optionsLoading = ref(false);
  let optionSeq = 0;
  let sourceCategory: Id | undefined;
  let variantsReady = false;
  let categoryRequested = false;
  let categoriesReady = false;
  function clearOptions() {
    ++optionSeq;
    pickingCategory.value = false;
    sourceCategory = undefined;
    variantsReady = categoryRequested = categoriesReady = optionsLoading.value = false;
    specs.value = [];
    colors.value = [];
    categories.value = [];
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], clearOptions, { flush: 'sync' });
  function resetVariants() {
    clearOptions();
    if (writable('categoryId')) draft.value.categoryId = draft.value.categoryName = undefined;
    for (const k of ['unitName', 'spec', 'colorCode'] as const) if (writable(k)) draft.value[k] = undefined;
  }
  function pick(id: Id, code: string, name: string) {
    if (!writable('materialId') || !material(accessory.value) || busy.value || id === draft.value.materialId) return;
    Object.assign(draft.value, { materialId: id, materialCode: code, materialName: name });
    resetVariants();
    void loadOptions(id, true);
  }
  function requestOptions(key: Key) {
    if (busy.value || !draft.value.materialId || !writable(key) || key === 'unitName') return;
    const source = accessory.value ? 'materialAccessory' : 'materialItem';
    if (key === 'spec' && !user.canViewField(source, 'specifications')) return;
    if (key === 'colorCode' && !user.canViewField(source, 'colors')) return;
    if (key === 'categoryId') categoryRequested = true;
    void loadOptions(draft.value.materialId, false);
  }
  async function loadOptions(id: Id, fill: boolean) {
    if (optionsLoading.value || (variantsReady && (!categoryRequested || categoriesReady || !sourceCategory))) return;
    const seq = optionSeq;
    const row = draft.value,
      session = captureSession(),
      flag = accessory.value;
    const source = (key: string) => user.canViewField(flag ? 'materialAccessory' : 'materialItem', key);
    const valid = () =>
      seq === optionSeq &&
      isOpen.value &&
      row === draft.value &&
      id === row.materialId &&
      flag === accessory.value &&
      material(flag) &&
      view('materialId') &&
      isCurrentSession(session);
    if (!valid() || !editable.value) return;
    if (fill && (row.unitName || !writable('unitName') || !source('purchaseUnitId'))) return;
    optionsLoading.value = true;
    try {
      if (!variantsReady) {
        const { data } = await (flag ? materialAccessoryApi : materialItemApi).queryDetail(id);
        if (!valid() || !editable.value || data?.id !== id || data.disabledFlag) return;
        const variants = materialVariants(data, source, (k) => k === 'spec' && writable('spec'));
        specs.value = variants.spec;
        colors.value = source('colors') && writable('colorCode') ? materialColorOptions(data.colors) : [];
        if (fill && !busy.value && !row.unitName && writable('unitName') && source('purchaseUnitId'))
          row.unitName = units.value.find((u) => u.id === data.purchaseUnitId)?.dataLabel;
        sourceCategory = category(flag) ? data.categoryId ?? undefined : undefined;
        variantsReady = true;
      }
      if (categoryRequested && sourceCategory && category(flag) && writable('categoryId')) {
        const categoryId = sourceCategory;
        const response = await materialCategoryApi.queryList();
        if (!valid() || !category(flag) || !writable('categoryId')) return;
        categories.value = categoryOptions(response.data || [], categoryId);
        categoriesReady = true;
      }
    } catch {
      if (valid()) message.warning('物料候选暂不可用，可手动填写');
    } finally {
      if (seq === optionSeq) optionsLoading.value = false;
    }
  }
  let generation = 0;
  function close() {
    ++generation;
    isOpen.value = false;
    initial.value = {};
    draft.value = {};
    clearOptions();
  }
  async function fill(row: MaterialPricingVO, saved = false) {
    clearOptions();
    initial.value = row;
    draft.value = { ...row };
    price.value = !!row.supplierId || row.price != null;
    accessory.value = row.accessoryFlag ?? !material();
    await extra.load(row.id, row.version, false, undefined, undefined, saved);
  }
  async function open(id?: Id) {
    if (busy.value || !can('query') || (!id && !can('add'))) return;
    const token = ++generation,
      session = captureSession();
    clearOptions();
    isOpen.value = loading.value = true;
    blocked.value = '';
    unavailable.value = false;
    try {
      if (id) {
        const { data } = await api.queryDetail(id);
        if (token !== generation || !isCurrentSession(session)) return;
        if (data?.id !== id || data.version == null || !can('query')) throw new Error('规则已变化');
        await fill(data);
      } else {
        draft.value = {};
        price.value = !canLoss.value && canPrice.value;
        accessory.value = !material();
        const missing = (['materialId', 'unitName', 'minQty', 'validFrom'] as const).filter((k) => !write(k, {}));
        if (missing.length || (!canPrice.value && !canLoss.value))
          blocked.value = '缺少新增权限，请检查' + (missing.map((k) => pricingLabels[k]).join('、') || '损耗率或供应商与采购单价');
        if (write('minQty', {})) draft.value.minQty = '0';
        if (write('validFrom', {})) draft.value.validFrom = dayjs().format('YYYY-MM-DD');
        initial.value = { ...draft.value };
        await extra.load();
      }
    } catch (error) {
      if (token !== generation || !isCurrentSession(session)) return;
      close();
      errorReporter.captureError(error);
    } finally {
      if (token === generation || !isOpen.value) loading.value = false;
    }
  }
  async function save() {
    if (busy.value || !editable.value || !dirty.value) return;
    saving.value = true;
    const token = generation,
      session = captureSession(),
      row = draft.value,
      old = initial.value;
    try {
      if (writable('colorCode') && row.colorCode && optionsLoading.value) {
        message.warning('正在核对物料色号，请稍后保存');
        return;
      }
      if (writable('colorCode') && user.canViewField(accessory.value ? 'materialAccessory' : 'materialItem', 'colors') && colors.value.some((o) => o.disabled && o.value === row.colorCode)) {
        message.warning('该色号对应多种颜色，请核对物料档案');
        return;
      }
      const key = fields.value.find((k) => writable(k) && required(k) && !String(row[k] ?? '').trim() && (!row.id || !!old[k]));
      const allowed = (k: string) => inputKeys.includes(k as Key) && writable(k as Key);
      const issue = mainViolation(appearance.value, row, old.id ? old : undefined, allowed);
      const missing = key || missingRequired(appearance.value, row, old.id ? old : undefined, allowed);
      if (issue || missing) {
        message.warning(issue?.message || '请填写' + pricingLabels[missing as Key]);
        return;
      }
      if (!price.value && ((row.lossRate != null && row.fixedLoss != null) || (!row.id && row.lossRate == null && row.fixedLoss == null))) {
        message.warning('损耗率和固定损耗量请填写其中一项');
        return;
      }
      if (row.maxQty != null && row.minQty != null && !new Decimal(row.maxQty).gt(row.minQty)) {
        message.warning('最大适用量须大于最小适用量');
        return;
      }
      if (row.validFrom && row.validTo && row.validTo < row.validFrom) {
        message.warning('失效日不能早于生效日');
        return;
      }
      if (!extra.validate()) return;
      // 新建时保留默认生效日和最小适用量，编辑只提交改动字段。
      const body = extra.attach(old.id ? patch.value : pricingPatch(row, {}, writable));
      const restore = panel.value?.captureScroll?.();
      let id = old.id;
      let unchanged = false;
      if (old.id && old.version != null) {
        if (!Object.keys(patch.value).length) await extra.saveOnly();
        else unchanged = (await api.update({ ...body, id: old.id, version: old.version })).data == null;
      } else if (!old.id) id = (await api.create(body))?.data;
      else return;
      if (typeof id !== 'string' || id.trim() !== id || id === '0' || !id) id = undefined;
      const current = () => token === generation && isOpen.value && isCurrentSession(session);
      if (!current()) return false;
      // 采购引价、普通编辑和单独保存扩展资料均从同一详情取得最新版本和权限。
      try {
        const detail = id && can('query') ? (await api.queryDetail(id)).data : undefined;
        if (!current()) return false;
        if (!detail || detail.id !== id || !Number.isSafeInteger(detail.version) || detail.version < (old.version ?? 0) || !can('query'))
          throw new Error();
        await fill(detail, true);
        if (!current()) return false;
        if (extra.problem.value || !extra.ready.value || !can('query')) throw new Error();
      } catch {
        if (!current()) return false;
        clearOptions();
        initial.value = draft.value = {};
        unavailable.value = true;
        blocked.value = (unchanged ? '规则未发生变化' : '规则已保存') + '，未能读取最新资料，请关闭后重新打开核对';
      }
      if (!current()) return false;
      emit('saved', id);
      await nextTick();
      if (!current()) return false;
      panel.value?.resetChanges?.();
      if (blocked.value) return false;
      if (unchanged) message.info('没有可保存的修改');
      else message.success('规则已保存');
      if (restore) await restore().catch((error) => errorReporter.captureError(error));
    } catch (error) {
      if (token !== generation || !isCurrentSession(session)) return;
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) blocked.value = '请求结果未知，请关闭窗口并刷新核对后再操作';
      else if ([30002, 30005, 30038].includes(code)) {
        unavailable.value = true;
        clearOptions();
        initial.value = draft.value = {};
        blocked.value = '数据或权限已变化，请重新查询';
      }
      return false;
    } finally {
      if (token === generation || !isOpen.value) saving.value = false;
    }
  }
  onBeforeUnmount(close);
  defineExpose({ open, isOpen, busy, dirty, requestClose: () => panel.value?.requestClose() ?? true });
</script>
<style scoped>
  .reference-option {
    display: block;
    color: var(--di-secondary);
    overflow-wrap: anywhere;
    white-space: normal;
  }
  .pricing-form {
    display: grid;
    gap: 16px;
  }
  .material-choice {
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr);
    gap: 8px;
  }
  .readonly {
    min-height: 32px;
    line-height: 32px;
    overflow-wrap: anywhere;
  }
  .denied {
    color: var(--ant-color-error, #cf1322);
  }
</style>
