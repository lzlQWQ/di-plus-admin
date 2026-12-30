<template>
  <div>
    <a-alert type="info" show-icon message="按中标单价生成采购价草稿，开模费不计入单价。审批和财审沿用采购价流程。" />
    <div class="price">
      <!-- 采购价和审批分别保存草稿。父表不校验子表字段，转价前由 payload 核对采购价必填项、权限和日期。 -->
      <a-form-item label="物料" name="materialId" required class="wide" :validate-trigger="[]">
        <a-radio-group :value="accessory" @change="switchKind">
          <a-radio :value="false" :disabled="!material()">面料</a-radio>
          <a-radio :value="true" :disabled="!material(true)">辅料</a-radio>
        </a-radio-group>
        <ItemPicker
          v-if="material(accessory) && write('materialId')"
          :key="accessory ? 'accessory' : 'fabric'"
          :kind="accessory ? 'accessoryPurchase' : 'fabricPurchase'"
          :value="draft.materialId"
          :label="materialLabel"
          :disabled="disabled"
          show-code
          show-name
          @pick="pick"
        />
        <ReferenceValues
          v-if="draft.materialId" :source="accessory ? 'materialAccessory' : 'materialItem'" :label="accessory ? '辅料' : '面料'"
          :id="draft.materialId" :enabled="material(accessory) && access.view('materialId')" inline
        />
      </a-form-item>
      <a-form-item v-if="access.view('spec')" label="规格" name="spec" required :validate-trigger="[]">
        <a-input v-model:value.trim="draft.spec" :maxlength="128" :disabled="!write('spec')" />
      </a-form-item>
      <a-form-item v-if="access.view('minQty')" label="最小适用量（含）" name="minQty" required :validate-trigger="[]"
        ><DecimalNumber v-model:value="draft.minQty" :controls="false" :min="0" :disabled="!write('minQty')"
      /></a-form-item>
      <a-form-item label="中标单价" name="taxIncluded"
        ><span>{{ included ? '含税' : '未税' }}（沿用中标报价）</span></a-form-item
      >
      <a-form-item v-if="access.view('validFrom')" label="生效日" name="validFrom" required :validate-trigger="[]"
        ><a-date-picker v-model:value="draft.validFrom" :disabled="!write('validFrom')" value-format="YYYY-MM-DD"
      /></a-form-item>
      <a-form-item v-if="access.view('validTo')" label="截止日" name="validTo" required :validate-trigger="[]"
        ><a-date-picker v-model:value="draft.validTo" :disabled="!write('validTo')" value-format="YYYY-MM-DD"
      /></a-form-item>
    </div>
    <InlineFields :disabled="disabled" :unsaved="dirty" />
  </div>
</template>
<script setup lang="ts">
  import { computed, ref, onMounted } from 'vue';
  import { message } from 'ant-design-vue';
  import { pricingAccess } from '/@/components/business/material/pricing/rules';
  import type { PricingInput } from '/@/api/business/material/pricing/pricing-model';
  import { missingField, type PriceEntry } from '/@/api/business/srm/bid/bid-model';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import ItemPicker from '/@/components/business/order/item-picker.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  const props = defineProps<{ disabled: boolean; included: boolean }>();
  const user = useUserStore();
  const access = pricingAccess(user);
  const material = (accessory = false) =>
    access.material(accessory) && user.canViewField(accessory ? 'materialAccessory' : 'materialItem', 'categoryId');
  const extra = useInlineFields('materialPricing');
  const draft = ref<PriceEntry>({});
  const dirty = computed(() => Object.values(draft.value).some((value) => value != null && value !== '') || extra.dirty.value);
  const tracked = computed(() => ({ ...draft.value, extensions: extra.patch.value }));
  const materialLabel = ref('');
  const accessory = ref(!material());
  const write = (k: keyof PricingInput) => access.write(k, {});
  function pick(id: Id, code: string, name: string) {
    if (!material(accessory.value) || !write('materialId') || props.disabled) return;
    draft.value.materialId = id;
    materialLabel.value = [code, name].join(' · ');
  }
  function switchKind(event: { target: { value: boolean } }) {
    const next = event.target.value;
    if (props.disabled || !material(next)) return;
    accessory.value = next;
    draft.value.materialId = undefined;
    materialLabel.value = '';
  }
  function payload() {
    const row = draft.value;
    const error = missingField(row, ['materialId', 'spec', 'minQty', 'validFrom', 'validTo']);
    if (error) {
      message.warning(error);
      return;
    }
    if (
      !material(accessory.value) ||
      !(['materialId', 'spec', 'minQty', 'validFrom', 'validTo', 'currencyId', 'supplierId', 'unitName', 'price'] as const).every(write)
    ) {
      message.warning('采购价填写权限已变化，请重新核对');
      return;
    }
    if (row.validFrom! > row.validTo!) {
      message.warning('截止日不能早于生效日');
      return;
    }
    if (!extra.validate()) return;
    return extra.attach({ ...row, taxIncluded: props.included });
  }
  onMounted(() => extra.load());
  defineExpose({ payload, tracked, dirty });
</script>
<style scoped>
  .price {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
    gap: 12px 16px;
    margin-top: 16px;
  }
  .wide {
    grid-column: 1/-1;
  }
  .price :deep(.ant-form-item) {
    margin: 0;
    min-width: 0;
  }
  .price :deep(.ant-picker),
  .price :deep(.ant-input-number) {
    width: 100%;
  }
</style>
