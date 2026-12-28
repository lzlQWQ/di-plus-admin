import { computed, ref, watch, type Ref } from 'vue';
import { qualityPlanApi } from '/@/api/business/quality/plan/plan-api';
import type { PlanMatch, QualityPlanVO } from '/@/api/business/quality/plan/plan-model';
import type { SupplyRow } from '/@/api/business/supply/supply-api';
import { inspectionAccess, planFields, planSources, type InspectionDraft, type InspectionKind } from '/@/api/business/supply/quality-model';
import { errorReporter } from '/@/lib/error-reporter';
import { captureSession, isCurrentSession } from '/@/lib/session-response';

export function usePlanPreview(
  kind: InspectionKind,
  open: Ref<boolean>,
  draft: Ref<InspectionDraft>,
  initial: Ref<InspectionDraft>,
  current: Ref<SupplyRow | undefined>,
  shown: (key: string) => boolean,
  write: (key: string) => boolean
) {
  const { canReadPlan, can } = inspectionAccess(kind);
  const retryPlan = ref(0);
  const plan = ref<QualityPlanVO | null>();
  const planFailed = ref(false);
  // 不因补录备注、理化项目或重新打开草稿而重新匹配历史版本。
  const lockedPlan = computed(() => !!current.value && draft.value.bizDate === initial.value.bizDate &&
    (draft.value.qualityCustomerId || '') === (initial.value.qualityCustomerId || ''));
  const request = computed<PlanMatch | undefined>(() => {
    const { bizDate, qualityCustomerId } = draft.value;
    if (!open.value || lockedPlan.value || !can('query') || !bizDate || !shown('bizDate') || !planFields.some(shown) ||
      !canReadPlan('kind', 'effectiveDate', 'published') || ((current.value || qualityCustomerId) && !shown('qualityCustomerId'))) return;
    return { kind: kind === 'FabricQuality' ? 'FABRIC' : 'ACCESSORY', inspectionDate: bizDate, customerId: qualityCustomerId || undefined };
  });
  // 批量检验后的草稿也可带入锁定版建议。按原主键读取，不按新发布时间重新匹配。
  const lockedId = computed(() => {
    const id = current.value?.qualityPlanId;
    if (!open.value || !lockedPlan.value || typeof id !== 'string' || !shown('qualityPlanId') ||
      draft.value.inspectionType !== 'SAMPLE' || !write('samplingLevel') || !write('qualityLevel') ||
      !canReadPlan('samplingLevel', 'qualityLevel')) return;
    return id;
  });
  watch([request, lockedId, retryPlan], ([args, id], _, cleanup) => {
    plan.value = undefined;
    planFailed.value = false;
    if (!args && !id) return;
    const session = captureSession();
    let active = true;
    const valid = () => active && isCurrentSession(session) && request.value === args && lockedId.value === id;
    const timer = setTimeout(async () => {
      try {
        const { data } = args ? await qualityPlanApi.match(args) : await qualityPlanApi.detail(id!);
        if (valid()) plan.value = data ?? null;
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
  });
  const planInfo = computed(() => planFields.filter(shown).flatMap(key => {
    const value = lockedPlan.value ? current.value?.[key] : plan.value?.[planSources[key]];
    return typeof value === 'string' && value ? [{ key, value }] : [];
  }));
  const tolerance = computed(() => planInfo.value.find(item => item.key === 'qualityTolerance')?.value);
  const recommendation = computed(() => {
    if (!plan.value?.samplingLevel || !plan.value.qualityLevel || draft.value.inspectionType !== 'SAMPLE' ||
      !shown('samplingLevel') || !shown('qualityLevel') || !canReadPlan('samplingLevel', 'qualityLevel')) return;
    const { samplingLevel, qualityLevel } = plan.value;
    return { samplingLevel, qualityLevel };
  });
  const canApplyLevels = computed(() => !!recommendation.value && write('samplingLevel') && write('qualityLevel') &&
    (draft.value.samplingLevel !== recommendation.value.samplingLevel || draft.value.qualityLevel !== recommendation.value.qualityLevel));
  function applyLevels() {
    if (canApplyLevels.value) Object.assign(draft.value, recommendation.value);
  }
  return { planInfo, tolerance, lockedPlan, planFailed, retryPlan, recommendation, canApplyLevels, applyLevels,
    matching: computed(() => !!request.value && plan.value === undefined && !planFailed.value),
    unmatched: computed(() => !!request.value && plan.value === null) };
}
