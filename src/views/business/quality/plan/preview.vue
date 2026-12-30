<template>
  <RecordPanel :open="visible" :dialog-width="650" title="送检日试算" :dirty="false" @close="close">
    <template v-if="visible">
      <a-form :model="criteria" layout="vertical" :disabled="loading" @finish="preview">
        <a-form-item required label="方案类型"><EnumSelect v-model:value="criteria.kind" :options="options" :disabled="loading" /></a-form-item>
        <a-form-item required label="送检日期"
          ><a-date-picker v-model:value="criteria.inspectionDate" value-format="YYYY-MM-DD" style="width: 100%"
        /></a-form-item>
        <a-form-item v-if="view('customerId')" label="适用客户">
          <CommonSelect v-model:value="criteria.customerId" type="customer" placeholder="不指定客户" :disabled="loading" />
        </a-form-item>
        <a-form-item v-if="criteria.kind === 'FINISHED' && view('brandId')" label="适用品牌">
          <CommonSelect v-model:value="criteria.brandId" type="productBrand" placeholder="不指定品牌" :disabled="loading" />
        </a-form-item>
        <a-form-item v-if="criteria.kind === 'FINISHED' && view('categoryId')" label="款号分类">
          <CategoryTreeSelect v-model:value="criteria.categoryId" placeholder="不指定分类" :disabled="loading" />
        </a-form-item>
        <a-form-item v-if="criteria.kind !== 'FINISHED' && view('materialCategoryId')" label="物料分类">
          <CategoryTreeSelect
            :key="criteria.kind"
            v-model:value="criteria.materialCategoryId"
            material
            :archive="criteria.kind === 'FABRIC' ? 'materialItem' : 'materialAccessory'"
            placeholder="不指定分类"
            :disabled="loading"
          />
        </a-form-item>
        <a-form-item v-if="criteria.kind !== 'FINISHED' && view('minQty') && view('maxQty')" label="送检数量">
          <DecimalNumber v-model:value="criteria.quantity" :min="0" style="width: 100%" placeholder="留空只试算默认批量" />
        </a-form-item>
        <a-button type="primary" :loading="loading" :disabled="!criteria.kind || !criteria.inspectionDate" @click="preview">匹配方案</a-button>
      </a-form>
      <p>仅试算已填写的条件。实际送检以来源单据为准。</p>
      <a-alert v-if="failed" type="error" message="匹配失败，请核对档案和权限后重试" show-icon />
      <a-alert v-else-if="result === null" type="info" message="没有符合条件的已发布方案" show-icon />
      <template v-else-if="result">
        <strong>适用版本</strong>
        <ReferenceValues source="qualityPlan" label="匹配方案" :id="result.id" :enabled="visible && view('name')" />
        <ReferenceValues v-if="result.customerId" source="customer" label="客户" :id="result.customerId" :enabled="shown.includes('customerId')" />
        <ReferenceValues v-if="result.brandId" source="productBrand" label="品牌" :id="result.brandId" :enabled="shown.includes('brandId')" />
        <ReferenceValues v-if="result.categoryId" source="productCategory" label="款号分类" :id="result.categoryId" :enabled="shown.includes('categoryId')" />
        <ReferenceValues v-if="result.materialCategoryId" source="materialCategory" label="物料分类" :id="result.materialCategoryId" :enabled="shown.includes('materialCategoryId')" />
        <p v-for="key in shown" :key="key">
          <b>{{ labels[key] }}</b> {{ display(result, key) }}
        </p>
      </template>
    </template>
    <template #footer><a-button @click="close">关闭</a-button></template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import { qualityPlanApi as api } from '/@/api/business/quality/plan/plan-api';
  import type { PlanMatch, PlanQuery, QualityPlanVO } from '/@/api/business/quality/plan/plan-model';
  import { planAccess, kindOptions, labels, display, editable, applies } from './plan';

  const { view } = planAccess(useUserStore());
  const options = kindOptions.filter((o) => o.value !== 'AQL');
  const visible = ref(false);
  const criteria = ref<PlanMatch>({ kind: 'FINISHED', inspectionDate: '' });
  const loading = ref(false);
  const failed = ref(false);
  const result = ref<QualityPlanVO | null>();
  const shown = computed(() => editable.filter((key) => view(key) && applies(key, criteria.value.kind)));
  let request = 0;
  function clear() {
    ++request;
    result.value = undefined;
    loading.value = false;
    failed.value = false;
  }
  watch(criteria, clear, { deep: true, flush: 'sync' });
  function close() {
    clear();
    visible.value = false;
  }
  function show(query: PlanQuery) {
    criteria.value = {
      kind: query.kind && query.kind !== 'AQL' ? query.kind : 'FINISHED',
      inspectionDate: '',
      customerId: view('customerId') ? query.customerId : undefined,
      brandId: view('brandId') ? query.brandId : undefined,
      categoryId: view('categoryId') ? query.categoryId : undefined,
      materialCategoryId: view('materialCategoryId') ? query.materialCategoryId : undefined,
    };
    visible.value = true;
  }
  async function preview() {
    const { kind, inspectionDate, customerId, brandId, categoryId, materialCategoryId, quantity } = criteria.value;
    if (!visible.value || loading.value || !kind || !inspectionDate) return;
    const session = captureSession();
    const seq = ++request;
    const valid = () => seq === request && isCurrentSession(session);
    loading.value = true;
    result.value = undefined;
    failed.value = false;
    try {
      const reply = await api.match({
        kind,
        inspectionDate,
        customerId: view('customerId') ? customerId : undefined,
        brandId: kind === 'FINISHED' && view('brandId') ? brandId : undefined,
        categoryId: kind === 'FINISHED' && view('categoryId') ? categoryId : undefined,
        materialCategoryId: kind !== 'FINISHED' && view('materialCategoryId') ? materialCategoryId : undefined,
        quantity: kind !== 'FINISHED' && view('minQty') && view('maxQty') ? quantity || undefined : undefined,
      });
      if (valid()) result.value = reply.data ?? null;
    } catch (error) {
      if (!valid()) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (valid()) loading.value = false;
    }
  }
  onBeforeUnmount(clear);
  defineExpose({ show, visible });
</script>
