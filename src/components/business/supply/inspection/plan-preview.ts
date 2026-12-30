import { computed, ref, watch, type Ref } from 'vue';
import { qualityPlanApi } from '/@/api/business/quality/plan/plan-api';
import type { PlanMatch, QualityPlanVO } from '/@/api/business/quality/plan/plan-model';
import Decimal from 'decimal.js';
import { displayDecimal } from '/@/lib/decimal';
import type { InspectionSource, SupplyRow } from '/@/api/business/supply/supply-api';
import { inspectionAccess, planFields, planSources, type InspectionDraft, type InspectionKind } from '/@/api/business/supply/quality-model';
import { errorReporter } from '/@/lib/error-reporter';
import { captureSession, isCurrentSession } from '/@/lib/session-response';

// 数量最多 26 位整数、10 位小数。仅供预填，保存仍走原抽样校验，不修改 AQL 判断。
const Amount = Decimal.clone({ precision: 50 });
export function suggestedSample(quantity: string | null | undefined, plan: Pick<QualityPlanVO, 'inspectionMethod' | 'fixedQty' | 'inspectionRate'>) {
  if (!quantity || !/^\d{1,26}(?:\.\d{1,10})?$/.test(quantity)) return;
  const size = new Amount(quantity);
  if (!size.gt(0)) return;
  if (plan.inspectionMethod === 'RATE' && plan.inspectionRate) {
    const rate = new Amount(plan.inspectionRate);
    if (rate.gt(0) && rate.lte(100)) return size.mul(rate).div(100).toDecimalPlaces(10, Amount.ROUND_UP).toFixed();
  }
  if (plan.inspectionMethod === 'FIXED' && plan.fixedQty && new Amount(plan.fixedQty).gt(0)) {
    return Amount.min(size, plan.fixedQty).toFixed();
  }
}

export function usePlanPreview(
  kind: InspectionKind,
  open: Ref<boolean>,
  draft: Ref<InspectionDraft>,
  initial: Ref<InspectionDraft>,
  current: Ref<SupplyRow | undefined>,
  shown: (key: string) => boolean,
  write: (key: string) => boolean,
  source: Ref<InspectionSource | undefined>
) {
  const { canReadPlan, can, view } = inspectionAccess(kind);
  const retryPlan = ref(0);
  const previewed = ref(false);
  const reviewedVersion = ref<string>();
  // 保存后仍在原页签，已确认的方案版本只属于提交前那一版检验单。
  watch([open, current], () => {
    previewed.value = false;
    reviewedVersion.value = undefined;
  }, { flush: 'sync' });
  const plan = ref<QualityPlanVO | null>();
  const planFailed = ref(false);
  // 不因补录备注、理化项目或重新打开草稿而重新匹配历史版本。
  const sameSource = computed(() => draft.value.sourceId === initial.value.sourceId &&
    (draft.value.sourceType || 'RECEIPT') === (initial.value.sourceType || 'RECEIPT'));
  const lockedPlan = computed(() => !!current.value && sameSource.value && draft.value.bizDate === initial.value.bizDate &&
    displayDecimal(draft.value.quantity) === displayDecimal(initial.value.quantity) &&
    (draft.value.qualityCustomerId || '') === (initial.value.qualityCustomerId || ''));
  const request = computed<PlanMatch | undefined>(() => {
    const { bizDate, qualityCustomerId } = draft.value;
    if (!open.value || lockedPlan.value || !can('query') || !view('qualityPlanId') || !bizDate || !shown('bizDate') || !planFields.some(shown) ||
      !canReadPlan('kind', 'effectiveDate', 'published') || ((current.value || qualityCustomerId) && !shown('qualityCustomerId'))) return;
    const selected = source.value?.materialId ?? (sameSource.value ? current.value?.materialId : undefined);
    const materialId = shown('materialId') && typeof selected === 'string' ? selected : undefined;
    const quantity = shown('quantity') && draft.value.quantity ? displayDecimal(draft.value.quantity) : undefined;
    return { kind: kind === 'FabricQuality' ? 'FABRIC' : 'ACCESSORY', inspectionDate: bizDate, customerId: qualityCustomerId || undefined,
      materialId, quantity: quantity && /^\d{1,26}(?:\.\d{1,10})?$/.test(quantity) && new Amount(quantity).gt(0) ? quantity : undefined };

  });
  // 批量检验后的草稿也可带入锁定版建议。按原主键读取，不按新发布时间重新匹配。
  const lockedId = computed(() => {
    const id = current.value?.qualityPlanId;
    if (!open.value || !lockedPlan.value || typeof id !== 'string' || !shown('qualityPlanId') ||
      !(canReadPlan('inspectionMethod') && shown('inspectionType') || draft.value.inspectionType === 'SAMPLE' &&
        write('samplingLevel') && write('qualityLevel') && canReadPlan('samplingLevel', 'qualityLevel'))) return;
    return id;
  });
  watch([request, lockedId, retryPlan], ([args, id], _, cleanup) => {
    plan.value = undefined;
    planFailed.value = false;
    if (!args && !id) return;
    const session = captureSession();
    let active = true;
    const valid = () => active && isCurrentSession(session) && view('qualityPlanId') && request.value === args && lockedId.value === id;
    const timer = setTimeout(async () => {
      try {
        if (!valid()) return;
        const { data } = args ? await qualityPlanApi.match(args) : await qualityPlanApi.detail(id!);
        if (valid()) {
          if (data != null && (typeof data.id !== 'string' || !/^[1-9]\d*$/.test(data.id) || (id && id !== data.id))) {
            throw new Error('检验方案版本无效');
          }
          plan.value = data ?? null;
          if (args) previewed.value = true;
        }
      } catch (error) {
        if (!valid()) return;
        planFailed.value = !id;
        errorReporter.captureError(error);
      }
    }, 250);
    cleanup(() => {
      active = false;
      clearTimeout(timer);
    });
  }, { flush: 'sync' });
  // 只有已完成的本次预览参与版本核对。历史单沿用已锁定的版本，不将旧建议作为新选择回传。
  const expectedPlanId = computed(() => {
    if (!request.value || plan.value === undefined || !view('qualityPlanId')) return;
    return plan.value === null ? '0' : plan.value.id;
  });
  // 预填后切换送检依据或切回历史版本，也必须核对新版本。无版本查看权时禁止沿用预填值。
  const activeVersion = computed(() => {
    const id = current.value?.qualityPlanId;
    return lockedPlan.value ? (typeof id === 'string' ? id : '0') : expectedPlanId.value;
  });
  const changedVersion = computed(() => reviewedVersion.value !== undefined &&
    activeVersion.value !== undefined && reviewedVersion.value !== activeVersion.value);
  function canSavePreview() {
    return reviewedVersion.value === undefined || (view('qualityPlanId') && activeVersion.value !== undefined);
  }
  function reloadPreview(expected: string) {
    reviewedVersion.value = expected;
    retryPlan.value++;
  }
  function confirmVersion() {
    if (view('qualityPlanId') && activeVersion.value !== undefined) reviewedVersion.value = activeVersion.value;
  }
  const checkingPlan = computed(() => !!request.value && (planFailed.value || (previewed.value && plan.value === undefined)));
  const planInfo = computed(() => planFields.filter(shown).flatMap(key => {
    const value = lockedPlan.value ? current.value?.[key] : plan.value?.[planSources[key]];
    return typeof value === 'string' && value ? [{ key, value }] : [];
  }));
  const tolerance = computed(() => planInfo.value.find(item => item.key === 'qualityTolerance')?.value);
  const advice = computed(() => {
    const row = plan.value;
    if (!row || !view('qualityPlanId') || !shown('inspectionType') || !canReadPlan('inspectionMethod')) return;
    const standard = canReadPlan('flawStandard') ? row.flawStandard : undefined;
    let method: string | undefined;
    if (row.inspectionMethod === 'FULL') method = '全检';
    if (row.inspectionMethod === 'AQL') method = 'AQL 抽检';
    if (row.inspectionMethod === 'RATE' && canReadPlan('inspectionRate') && row.inspectionRate) method = '比例抽检 ' + displayDecimal(row.inspectionRate) + '%';
    if (row.inspectionMethod === 'FIXED' && canReadPlan('fixedQty') && row.fixedQty) method = '定额抽检 ' + displayDecimal(row.fixedQty);
    if (!method && !standard) return;
    const sample = method && shown('quantity') && shown('sampleQuantity') && !draft.value.qualityLevel && !draft.value.samplingLevel
      ? suggestedSample(draft.value.quantity, row) : undefined;
    return { method, standard, sample };
  });
  const recommendation = computed(() => {
    if (!view('qualityPlanId') || !plan.value?.samplingLevel || !plan.value.qualityLevel || draft.value.inspectionType !== 'SAMPLE' ||
      !shown('samplingLevel') || !shown('qualityLevel') || !canReadPlan('samplingLevel', 'qualityLevel')) return;
    const { samplingLevel, qualityLevel } = plan.value;
    return { samplingLevel, qualityLevel };
  });
  const canApplyLevels = computed(() => !!recommendation.value && write('samplingLevel') && write('qualityLevel') &&
    (draft.value.samplingLevel !== recommendation.value.samplingLevel || draft.value.qualityLevel !== recommendation.value.qualityLevel));
  function applyLevels() {
    if (!canApplyLevels.value || !view('qualityPlanId') || !plan.value || !write('samplingLevel') || !write('qualityLevel')) return;
    reviewedVersion.value = plan.value.id;
    Object.assign(draft.value, recommendation.value);
  }
  function applySuggestedQuantity() {
    if (!advice.value?.sample || !view('qualityPlanId') || !plan.value || !write('sampleQuantity') || draft.value.inspectionType !== 'SAMPLE') return;
    reviewedVersion.value = plan.value.id;
    draft.value.sampleQuantity = advice.value.sample;
  }
  return { planInfo, advice, tolerance, lockedPlan, expectedPlanId, checkingPlan, changedVersion, reloadPreview, confirmVersion, planFailed, retryPlan, recommendation, canApplyLevels, applyLevels,
    applySuggestedQuantity, canSavePreview,
    matching: computed(() => !!request.value && plan.value === undefined && !planFailed.value),
    unmatched: computed(() => !!request.value && plan.value === null) };
}
