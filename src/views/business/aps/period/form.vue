<!--
  * 排产档案-生产周期主档新建与详情编辑面板（生产流程必选、款号分类多选差异提交、动态字段与只读审计）
  *
  * @author lzl
  * @since 2026-12-28
  -->
<template>
  <RecordPanel
    ref="panelRef"
    :open="open"
    :draft="trackedDraft"
    :change-labels="CHANGE_LABELS"
    :tracking-ready="open && !loadingDetail && !loadFailed"
    :save-changes="canSubmit ? handleSave : undefined"
    :title="panelTitle"
    :navigation="original && (navigation?.recordKey == null || navigation.recordKey === original.id) ? navigation : undefined"
    :dirty="isPanelDirty"
    :busy="saving || loadingDetail"
    @close="close"
  >
    <a-spin :spinning="loadingDetail">
      <div class="aps-period-form-body">
        <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
        <a-alert
          v-else-if="isDisabledRecord"
          type="info"
          show-icon
          message="当前生产周期已禁用，仅可查看；如需编辑主档或节点参数，请先在列表恢复启用"
        />
        <a-alert v-if="loadFailed && !submitBlocked" type="error" show-icon message="生产周期详情加载失败，请关闭重试或刷新列表" />

        <a-form
          v-if="open && !loadFailed"
          ref="formRef"
          :model="draft"
          layout="vertical"
          :disabled="saving || formReadonly"
          class="aps-period-form"
        >
          <!-- 板块一：基础信息与适用款号分类 -->
          <div class="form-section-card">
            <div class="form-section-title">基础信息</div>
            <a-row :gutter="16">
              <a-col v-if="canView('name')" :xs="24" :md="12">
                <a-form-item label="周期名称" name="name" :rules="nameRules">
                  <a-input
                    v-model:value="draft.name"
                    :disabled="isFieldReadonly('name') || saving"
                    :maxlength="160"
                    allow-clear
                    placeholder="请输入生产周期名称"
                  />
                  <p v-if="showNoEditTip('name')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('workflowId')" :xs="24" :md="12">
                <a-form-item label="生产流程" name="workflowId" :rules="workflowRules">
                  <CommonSelect
                    v-model:value="draft.workflowId"
                    type="apsWorkflow"
                    :params="{ requireMainRow: true }"
                    :historical-labels="workflowHistoricalLabels"
                    :disabled="isFieldReadonly('workflowId') || saving"
                    placeholder="仅可选包含主排产节点的流程"
                    @change="handleWorkflowChange"
                  />
                  <p v-if="showNoEditTip('workflowId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('categoryIds')" :xs="24" :md="24">
                <a-form-item label="适用款号分类" name="categoryIds">
                  <CategoryTreeSelect
                    v-model:values="draft.categoryIds"
                    :multiple="true"
                    :disabled="isFieldReadonly('categoryIds') || saving"
                    placeholder="可多选适用款号分类，留空不限制"
                  />
                  <p v-if="showNoEditTip('categoryIds')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <!-- 板块二：机动期与预警天数配置（不含提前期输入） -->
          <div class="form-section-card">
            <div class="form-section-title">机动期与预警天数</div>
            <a-row :gutter="16">
              <a-col v-if="canView('flexibleDays')" :xs="24" :md="6">
                <a-form-item label="机动期（天）" name="flexibleDays">
                  <a-input-number
                    v-model:value="draft.flexibleDays"
                    :min="0"
                    :precision="0"
                    :disabled="isFieldReadonly('flexibleDays') || saving"
                    placeholder="默认 0"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('flexibleDays')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('fabricWarningDays')" :xs="24" :md="6">
                <a-form-item label="面料入库预警（天）" name="fabricWarningDays">
                  <a-input-number
                    v-model:value="draft.fabricWarningDays"
                    :min="0"
                    :precision="0"
                    :disabled="isFieldReadonly('fabricWarningDays') || saving"
                    placeholder="可留空"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('fabricWarningDays')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('accessoryWarningDays')" :xs="24" :md="6">
                <a-form-item label="辅料入库预警（天）" name="accessoryWarningDays">
                  <a-input-number
                    v-model:value="draft.accessoryWarningDays"
                    :min="0"
                    :precision="0"
                    :disabled="isFieldReadonly('accessoryWarningDays') || saving"
                    placeholder="可留空"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('accessoryWarningDays')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('expiryLeadDays')" :xs="24" :md="6">
                <a-form-item label="临期天数（天）" name="expiryLeadDays">
                  <a-input-number
                    v-model:value="draft.expiryLeadDays"
                    :min="0"
                    :precision="0"
                    :disabled="isFieldReadonly('expiryLeadDays') || saving"
                    placeholder="可留空"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('expiryLeadDays')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <!-- 板块三：企业动态字段 -->
          <InlineFields
            v-if="!loadingDetail && !loadFailed"
            :unsaved="isPanelDirty"
            :disabled="formReadonly || saving || !!blocked"
          />
        </a-form>

        <!-- 只读审计与状态信息 -->
        <ArchiveSummary v-if="open && !loadFailed && original && auditFields.length" :fields="auditFields" />
      </div>
    </a-spin>

    <template #footer="{ close: closePanel }">
      <div class="aps-period-form-footer">
        <a-space>
          <a-button :disabled="saving" @click="closePanel">{{ canSubmit ? '取消' : '关闭' }}</a-button>
          <a-button
            v-if="canSubmit"
            type="primary"
            :loading="saving"
            :disabled="!!blocked || loadFailed || loadingDetail || !extra.ready.value"
            data-design-button="保存"
            @click="handleSave"
          >
            保存
          </a-button>
        </a-space>
      </div>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { watch, computed, nextTick, onBeforeUnmount, ref } from 'vue';
  import type { FormInstance, Rule } from 'ant-design-vue/es/form';
  import { message } from 'ant-design-vue';
  import { apsPeriodApi } from '/@/api/business/aps/period/period-api';
  import type {
    ApsPeriodAddDTO,
    ApsPeriodUpdateDTO,
    ApsPeriodVO,
  } from '/@/api/business/aps/period/period-model';
  import { apsWorkflowApi } from '/@/api/business/aps/workflow/workflow-api';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import {
    APS_PERIOD_DISABLED_OPTIONS,
    describePeriodOption,
  } from '/@/constants/business/aps/period/period-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  defineOptions({ name: 'ApsPeriodForm' });

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [savedId?: Id] }>();

  const RESOURCE = 'apsPeriod';
  const userStore = useUserStore();

  type PeriodScalarField =
    | 'name'
    | 'workflowId'
    | 'flexibleDays'
    | 'fabricWarningDays'
    | 'accessoryWarningDays'
    | 'expiryLeadDays';

  const SCALAR_FIELDS: PeriodScalarField[] = [
    'name',
    'workflowId',
    'flexibleDays',
    'fabricWarningDays',
    'accessoryWarningDays',
    'expiryLeadDays',
  ];

  const CHANGE_LABELS: Record<string, string> = {
    name: '周期名称',
    workflowId: '生产流程',
    categoryIds: '适用款号分类',
    flexibleDays: '机动期',
    fabricWarningDays: '面料入库预警周期',
    accessoryWarningDays: '辅料入库预警周期',
    expiryLeadDays: '临期天数',
  };

  interface PeriodDraft {
    name: string;
    workflowId: Id | undefined;
    categoryIds: Id[];
    flexibleDays: number | null;
    fabricWarningDays: number | null;
    accessoryWarningDays: number | null;
    expiryLeadDays: number | null;
  }

  function createEmptyDraft(): PeriodDraft {
    return {
      name: '',
      workflowId: undefined,
      categoryIds: [],
      flexibleDays: 0,
      fabricWarningDays: null,
      accessoryWarningDays: null,
      expiryLeadDays: null,
    };
  }

  const extra = useInlineFields(RESOURCE);
  const open = ref(false);
  const loadingDetail = ref(false);
  const loadFailed = ref(false);
  const saving = ref(false);
  const original = ref<ApsPeriodVO>();
  const draft = ref<PeriodDraft>(createEmptyDraft());
  const baseline = ref<PeriodDraft>(createEmptyDraft());
  const selectedWorkflowVersion = ref<number>();
  const formRef = ref<FormInstance>();
  const panelRef = ref<InstanceType<typeof RecordPanel>>();
  let loadSeq = 0;

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const isCreate = computed(() => !original.value);
  const isDisabledRecord = computed(() => !isCreate.value && original.value?.disabledFlag === 1);
  const hasWriteOp = computed(() =>
    isCreate.value ? userStore.hasPermission('aps:period:add') : userStore.hasPermission('aps:period:update')
  );
  const hasAnyWritableField = computed(
    () => SCALAR_FIELDS.some((f) => canEdit(f)) || canEdit('categoryIds') || extra.writable.value
  );
  const canSubmit = computed(() => !isDisabledRecord.value && hasWriteOp.value && hasAnyWritableField.value);
  const formReadonly = computed(() => !canSubmit.value);

  const submitBlocked = ref('');

  const blocked = computed(() => {
    if (submitBlocked.value) return submitBlocked.value;
    if (!open.value || !isCreate.value) return '';
    const missing: string[] = [];
    if (!canEdit('name')) missing.push('周期名称');
    if (!canEdit('workflowId')) missing.push('生产流程');
    if (missing.length) {
      return `缺少新建必填字段填写权限：${missing.join('、')}，请补齐授权后再新建`;
    }
    return '';
  });

  const panelTitle = computed(() => {
    if (isCreate.value) return '新建生产周期';
    const name = canView('name') ? original.value?.name : '';
    return name ? `生产周期详情 · ${name}` : '生产周期详情';
  });

  const workflowHistoricalLabels = computed<Readonly<Record<Id, string>> | undefined>(() => {
    const wfId = original.value?.workflowId;
    const wfName = original.value?.workflowName;
    if (!wfId || !wfName) return undefined;
    return { [wfId]: wfName };
  });

  function isFieldReadonly(field: PeriodScalarField | 'categoryIds'): boolean {
    return formReadonly.value || !canEdit(field);
  }

  function showNoEditTip(field: PeriodScalarField | 'categoryIds'): boolean {
    return !isDisabledRecord.value && hasWriteOp.value && canView(field) && !canEdit(field);
  }

  const nameRules = computed<Rule[]>(() =>
    !isFieldReadonly('name')
      ? [{ required: true, whitespace: true, message: '请输入生产周期名称', trigger: 'blur' }]
      : []
  );

  const workflowRules = computed<Rule[]>(() =>
    !isFieldReadonly('workflowId')
      ? [{ required: true, message: '请选择包含主排产节点的生产流程', trigger: 'change' }]
      : []
  );

  const trackedDraft = computed(() => ({
    ...draft.value,
    categoryIds: [...draft.value.categoryIds],
  }));

  function sameIdSet(a: Id[], b: Id[]): boolean {
    const sa = new Set(a);
    const sb = new Set(b);
    if (sa.size !== sb.size) return false;
    for (const id of sa) {
      if (!sb.has(id)) return false;
    }
    return true;
  }

  function normalizeScalar(key: PeriodScalarField, value: unknown): unknown {
    if (key === 'name') {
      const text = typeof value === 'string' ? value.trim() : '';
      return text === '' ? null : text;
    }
    if (key === 'workflowId') {
      return value ?? null;
    }
    if (value === '' || value === undefined || value === null) {
      return null;
    }
    return Number(value);
  }

  const isStaticDirty = computed(() => {
    const scalarChanged = SCALAR_FIELDS.some((key) => {
      if (!isCreate.value && !canEdit(key)) return false;
      return normalizeScalar(key, draft.value[key]) !== normalizeScalar(key, baseline.value[key]);
    });
    const catChanged = (isCreate.value || canEdit('categoryIds')) && !sameIdSet(draft.value.categoryIds, baseline.value.categoryIds);
    return scalarChanged || catChanged;
  });

  const isPanelDirty = computed(() => isStaticDirty.value || extra.dirty.value);

  const auditFields = computed(() => {
    const rec = original.value;
    if (!rec) return [];
    const items: Array<{ key: string; title: string; text: string }> = [];
    if (canView('disabledFlag') && rec.disabledFlag !== undefined) {
      items.push({
        key: 'disabledFlag',
        title: '启禁用状态',
        text: describePeriodOption(APS_PERIOD_DISABLED_OPTIONS, rec.disabledFlag),
      });
    }
    if (canView('createBy') && rec.createByName) {
      items.push({ key: 'createByName', title: '创建人', text: rec.createByName });
    }
    if (canView('createTime') && rec.createTime) {
      items.push({ key: 'createTime', title: '创建时间', text: rec.createTime });
    }
    if (canView('updateBy') && rec.updateByName) {
      items.push({ key: 'updateByName', title: '更新人', text: rec.updateByName });
    }
    if (canView('updateTime') && rec.updateTime) {
      items.push({ key: 'updateTime', title: '更新时间', text: rec.updateTime });
    }
    if (userStore.administratorFlag) {
      if (canView('createBy') && rec.createBy && rec.createBy !== '0') {
        items.push({ key: 'createBy', title: '创建人ID', text: rec.createBy });
      }
      if (canView('updateBy') && rec.updateBy && rec.updateBy !== '0') {
        items.push({ key: 'updateBy', title: '更新人ID', text: rec.updateBy });
      }
    }
    return items;
  });

  function mapVoToDraft(vo: ApsPeriodVO): PeriodDraft {
    return {
      name: vo.name ?? '',
      workflowId: vo.workflowId,
      categoryIds: Array.isArray(vo.categoryIds) ? [...vo.categoryIds] : [],
      flexibleDays: vo.flexibleDays ?? 0,
      fabricWarningDays: vo.fabricWarningDays ?? null,
      accessoryWarningDays: vo.accessoryWarningDays ?? null,
      expiryLeadDays: vo.expiryLeadDays ?? null,
    };
  }

  async function handleWorkflowChange(workflowId?: Id | Id[]): Promise<void> {
    const targetId = Array.isArray(workflowId) ? workflowId[0] : workflowId;
    selectedWorkflowVersion.value = undefined;
    if (!targetId) return;
    const session = captureSession();
    try {
      const res = await apsWorkflowApi.queryDetail(targetId);
      if (!isCurrentSession(session)) return;
      if (draft.value.workflowId === targetId) {
        selectedWorkflowVersion.value = res.data?.version;
      }
    } catch {
      // 流程版本作为附加并发保护，若查询失败由服务端锁流程校验兜底
    }
  }

  async function showModal(id?: Id): Promise<void> {
    const seq = ++loadSeq;
    const session = captureSession();
    open.value = true;
    loadFailed.value = false;
    submitBlocked.value = '';
    selectedWorkflowVersion.value = undefined;
    formRef.value?.clearValidate();

    if (!id) {
      original.value = undefined;
      draft.value = createEmptyDraft();
      baseline.value = { ...draft.value, categoryIds: [] };
      loadingDetail.value = true;
      try {
        await extra.load();
        if (seq !== loadSeq || !isCurrentSession(session)) return;
        await nextTick();
        panelRef.value?.resetChanges();
      } catch (error) {
        if (seq === loadSeq && isCurrentSession(session) && !isStaleSessionError(error)) {
          loadFailed.value = true;
          errorReporter.captureError(error);
        }
      } finally {
        if (seq === loadSeq) loadingDetail.value = false;
      }
      return;
    }

    loadingDetail.value = true;
    try {
      const res = await apsPeriodApi.queryDetail(id);
      if (seq !== loadSeq || !isCurrentSession(session)) return;
      const detail = res.data;
      original.value = detail;
      selectedWorkflowVersion.value = detail.workflowVersion ?? undefined;
      draft.value = mapVoToDraft(detail);
      baseline.value = { ...draft.value, categoryIds: [...draft.value.categoryIds] };
      await extra.load(detail.id, detail.version);
      if (seq !== loadSeq || !isCurrentSession(session)) return;
      await nextTick();
      panelRef.value?.resetChanges();
    } catch (error) {
      if (seq === loadSeq && isCurrentSession(session) && !isStaleSessionError(error)) {
        loadFailed.value = true;
        errorReporter.captureError(error);
      }
    } finally {
      if (seq === loadSeq) loadingDetail.value = false;
    }
  }

  function buildCreatePayload(): ApsPeriodAddDTO {
    const payload: ApsPeriodAddDTO = {};
    for (const key of SCALAR_FIELDS) {
      if (!canEdit(key)) continue;
      const val = normalizeScalar(key, draft.value[key]);
      if (val !== null && val !== undefined) {
        (payload as Record<string, unknown>)[key] = val;
      }
    }
    if (canEdit('categoryIds') && draft.value.categoryIds.length) {
      payload.categoryIds = [...new Set(draft.value.categoryIds)];
    }
    if (selectedWorkflowVersion.value !== undefined) {
      payload.workflowVersion = selectedWorkflowVersion.value;
    }
    const attached = extra.attach(payload);
    const rev = extra.design.schema.value?.revision;
    if (rev !== undefined) {
      attached.designRevision = rev;
    }
    return attached;
  }

  function buildUpdatePayload(): { payload: ApsPeriodUpdateDTO; hasStaticDiff: boolean } {
    const rec = original.value!;
    const payload: ApsPeriodUpdateDTO = {
      id: rec.id,
      version: rec.version,
    };
    let hasStaticDiff = false;
    for (const key of SCALAR_FIELDS) {
      if (!canEdit(key)) continue;
      const cur = normalizeScalar(key, draft.value[key]);
      const base = normalizeScalar(key, baseline.value[key]);
      if (cur !== base) {
        (payload as unknown as Record<string, unknown>)[key] = cur;
        hasStaticDiff = true;
      }
    }
    if (payload.workflowId !== undefined && selectedWorkflowVersion.value !== undefined) {
      payload.workflowVersion = selectedWorkflowVersion.value;
    }
    if (canEdit('categoryIds')) {
      const beforeSet = new Set(baseline.value.categoryIds);
      const afterSet = new Set(draft.value.categoryIds);
      const added = [...afterSet].filter((id) => !beforeSet.has(id));
      const removed = [...beforeSet].filter((id) => !afterSet.has(id));
      if (added.length) {
        payload.addedCategoryIds = added;
        hasStaticDiff = true;
      }
      if (removed.length) {
        payload.removedCategoryIds = removed;
        hasStaticDiff = true;
      }
    }
    const attached = extra.attach(payload);
    const rev = extra.design.schema.value?.revision;
    if (rev !== undefined) {
      attached.designRevision = rev;
    }
    return { payload: attached, hasStaticDiff };
  }

  async function refreshSaved(id: Id | undefined, current: () => boolean, restore?: () => Promise<void>) {
    try {
      if (!id || !userStore.hasPermission('aps:period:query')) throw new Error('无法回读已保存记录');
      const { data: detail } = await apsPeriodApi.queryDetail(id);
      if (!current()) return false;
      if (detail?.id !== id || detail.version == null || !userStore.hasPermission('aps:period:query')) throw new Error('记录已不可用');
      original.value = detail;
      selectedWorkflowVersion.value = detail.workflowVersion ?? undefined;
      draft.value = mapVoToDraft(detail);
      baseline.value = { ...draft.value, categoryIds: [...draft.value.categoryIds] };
      await extra.load(id, detail.version, false, undefined, undefined, true);
      if (!current()) return false;
      if (!extra.ready.value || extra.problem.value) throw new Error('扩展资料不可用');
      await nextTick();
      if (!current()) return false;
      formRef.value?.clearValidate?.();
      panelRef.value?.resetChanges?.();
      await restore?.();
      return current();
    } catch {
      if (current()) {
        loadFailed.value = true;
        submitBlocked.value = '生产周期已保存，暂时无法读取最新记录。请关闭后从列表重新打开。';
      }
      return false;
    } finally {
      if (current()) emit('reloadList', id);
    }
  }
  async function handleSave(): Promise<boolean> {
    if (!open.value || loadFailed.value || saving.value || loadingDetail.value || !canSubmit.value || blocked.value || !extra.ready.value) {
      return false;
    }
    // 校验前即进入提交锁，消除异步校验期间连点窗口
    saving.value = true;
    const session = captureSession();
    const seq = loadSeq;
    const current = () => open.value && seq === loadSeq && isCurrentSession(session);
    const restore = panelRef.value?.captureScroll?.();
    try {
      if (!extra.validate()) {
        return false;
      }
      const onlyExtra = !isCreate.value && extra.dirty.value && !isStaticDirty.value;
      if (!onlyExtra) {
        await formRef.value?.validate();
      }

      if (!current() || !canSubmit.value) return false;
      if (isCreate.value) {
        const payload = buildCreatePayload();
        const res = await apsPeriodApi.create(payload);
        if (!current()) return false;
        message.success('生产周期新建成功');
        return await refreshSaved(res.data, current, restore);
      }

      const { payload, hasStaticDiff } = buildUpdatePayload();
      if (!hasStaticDiff && !extra.dirty.value) {
        message.info('当前没有需要保存的修改');
        return true;
      }
      await apsPeriodApi.update(payload);
      if (!current()) return false;
      message.success('生产周期保存成功');
      return await refreshSaved(payload.id, current, restore);
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return false;
      if (error && typeof error === 'object' && 'errorFields' in error) return false;
      errorReporter.captureError(error);
      const { code, msg } = readSaveFailure(error);
      if (!code || code === 30004) {
        submitBlocked.value = '请求结果未知，请刷新列表核对后再操作';
      } else if (code === 30038 || code === 30002 || code === 30005) {
        submitBlocked.value = msg || '生产周期数据或权限已发生变化，请关闭窗口后刷新核对';
      } else if (msg) {
        message.error(msg);
      }
      return false;
    } finally {
      saving.value = false;
    }
  }

  function close(): void {
    loadSeq += 1;
    open.value = false;
  }

  async function requestClose(): Promise<boolean> {
    if (!open.value) return true;
    return (await panelRef.value?.requestClose()) ?? true;
  }

  watch([() => userStore.loginStamp, () => userStore.permissionVersion, () => userStore.fieldPermissionMap], () => {
    if (open.value) close();
  });
  onBeforeUnmount(() => {
    loadSeq += 1;
  });

  defineExpose({ showModal, requestClose });
</script>

<style scoped lang="less">
  .aps-period-form-body {
    display: flex;
    flex-direction: column;
    gap: var(--record-section-gap, 16px);
  }

  .form-section-card {
    background: var(--ant-color-bg-container, #fff);
    border: 1px solid var(--ant-color-border-secondary, #f0f0f0);
    border-radius: 6px;
    padding: 16px;
  }

  .form-section-title {
    font-size: 14px;
    font-weight: 600;
    margin-bottom: 12px;
  }

  .field-readonly-tip {
    margin: 4px 0 0;
    font-size: 12px;
    color: var(--ant-color-error, #ff4d4f);
  }

  .aps-period-form-footer {
    display: flex;
    justify-content: flex-start;
  }
</style>
