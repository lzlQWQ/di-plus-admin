<!--
  * 排产档案-生产流程主档新建与详情编辑面板（9 项主档口径、动态字段与只读审计）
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
      <div class="aps-workflow-form-body">
        <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
        <a-alert v-if="loadFailed && !submitBlocked" type="error" show-icon message="生产流程详情加载失败，请关闭重试或刷新列表" />

        <a-form
          v-if="open && !loadFailed"
          ref="formRef"
          :model="draft"
          layout="vertical"
          :disabled="saving || formReadonly"
          class="aps-workflow-form"
        >
          <!-- 板块一：基础信息 -->
          <div class="form-section-card">
            <div class="form-section-title">基础信息</div>
            <a-row :gutter="16">
              <a-col v-if="canView('name')" :xs="24" :md="12">
                <a-form-item label="流程名称" name="name" :rules="nameRules">
                  <a-input
                    v-model:value="draft.name"
                    :disabled="isFieldReadonly('name') || saving"
                    :maxlength="255"
                    allow-clear
                    placeholder="请输入生产流程名称"
                  />
                  <p v-if="showNoEditTip('name')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('orderType')" :xs="24" :md="12">
                <a-form-item label="适用订单类型" name="orderType" :rules="orderTypeRules">
                  <EnumSelect
                    :value="draft.orderType ?? undefined"
                    :options="APS_WORKFLOW_ORDER_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('orderType') || saving"
                    :allow-clear="false"
                    placeholder="请选择适用订单类型"
                    @update:value="draft.orderType = $event ?? 0"
                  />
                  <p v-if="showNoEditTip('orderType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('orderClass')" :xs="24" :md="12">
                <a-form-item label="订单类别" name="orderClass">
                  <DictSelect
                    :dict-code="APS_WORKFLOW_ORDER_CLASS_DICT"
                    :value="draft.orderClass ?? undefined"
                    :disabled="isFieldReadonly('orderClass') || saving"
                    placeholder="可留空"
                    @update:value="draft.orderClass = ($event as string | undefined) ?? null"
                  />
                  <p v-if="showNoEditTip('orderClass')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('billTag')" :xs="24" :md="12">
                <a-form-item label="单据标签" name="billTag">
                  <EnumSelect
                    :value="draft.billTag ?? undefined"
                    :options="APS_WORKFLOW_BILL_TAG_OPTIONS"
                    :disabled="isFieldReadonly('billTag') || saving"
                    placeholder="可留空"
                    @update:value="draft.billTag = $event ?? null"
                  />
                  <p v-if="showNoEditTip('billTag')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <!-- 板块二：排期与汇报口径 -->
          <div class="form-section-card">
            <div class="form-section-title">排期与汇报口径</div>
            <a-row :gutter="16">
              <a-col v-if="canView('reverseDateType')" :xs="24" :md="12">
                <a-form-item label="倒排依据" name="reverseDateType">
                  <EnumSelect
                    :value="draft.reverseDateType ?? undefined"
                    :options="APS_WORKFLOW_REVERSE_DATE_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('reverseDateType') || saving"
                    placeholder="默认出厂日期"
                    @update:value="draft.reverseDateType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('reverseDateType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('forwardDateType')" :xs="24" :md="12">
                <a-form-item label="正排依据" name="forwardDateType">
                  <EnumSelect
                    :value="draft.forwardDateType ?? undefined"
                    :options="APS_WORKFLOW_FORWARD_DATE_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('forwardDateType') || saving"
                    placeholder="默认开单日期"
                    @update:value="draft.forwardDateType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('forwardDateType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('startDateCalc')" :xs="24" :md="12">
                <a-form-item label="开始日期算法" name="startDateCalc">
                  <EnumSelect
                    :value="draft.startDateCalc ?? undefined"
                    :options="APS_WORKFLOW_START_DATE_CALC_OPTIONS"
                    :disabled="isFieldReadonly('startDateCalc') || saving"
                    placeholder="默认减准备和生产周期"
                    @update:value="draft.startDateCalc = $event ?? null"
                  />
                  <p v-if="showNoEditTip('startDateCalc')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('reportType')" :xs="24" :md="6">
                <a-form-item label="汇报方式" name="reportType">
                  <EnumSelect
                    :value="draft.reportType ?? undefined"
                    :options="APS_WORKFLOW_REPORT_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('reportType') || saving"
                    placeholder="默认按节点顺序"
                    @update:value="draft.reportType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('reportType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('delayDayType')" :xs="24" :md="6">
                <a-form-item label="延期天数口径" name="delayDayType">
                  <EnumSelect
                    :value="draft.delayDayType ?? undefined"
                    :options="APS_WORKFLOW_DELAY_DAY_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('delayDayType') || saving"
                    placeholder="默认最新日期"
                    @update:value="draft.delayDayType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('delayDayType')" class="field-readonly-tip">【无修改权限】</p>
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

        <!-- 只读审计信息 -->
        <ArchiveSummary v-if="open && !loadFailed && original && auditFields.length" :fields="auditFields" />
      </div>
    </a-spin>

    <template #footer="{ close: closePanel }">
      <div class="aps-workflow-form-footer">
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
  import { apsWorkflowApi } from '/@/api/business/aps/workflow/workflow-api';
  import type {
    ApsWorkflowAddDTO,
    ApsWorkflowUpdateDTO,
    ApsWorkflowVO,
  } from '/@/api/business/aps/workflow/workflow-model';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import DictSelect from '/@/components/support/dict-select/index.vue';
  import {
    APS_WORKFLOW_BILL_TAG_OPTIONS,
    APS_WORKFLOW_DELAY_DAY_TYPE_OPTIONS,
    APS_WORKFLOW_FORWARD_DATE_TYPE_OPTIONS,
    APS_WORKFLOW_ORDER_CLASS_DICT,
    APS_WORKFLOW_ORDER_TYPE_OPTIONS,
    APS_WORKFLOW_REPORT_TYPE_OPTIONS,
    APS_WORKFLOW_REVERSE_DATE_TYPE_OPTIONS,
    APS_WORKFLOW_START_DATE_CALC_OPTIONS,
  } from '/@/constants/business/aps/workflow/workflow-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  defineOptions({ name: 'ApsWorkflowForm' });

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [savedId?: Id] }>();

  const RESOURCE = 'apsWorkflow';
  const userStore = useUserStore();

  type WorkflowEditableField =
    | 'name'
    | 'orderType'
    | 'reverseDateType'
    | 'startDateCalc'
    | 'orderClass'
    | 'billTag'
    | 'reportType'
    | 'forwardDateType'
    | 'delayDayType';

  const EDITABLE_FIELDS: WorkflowEditableField[] = [
    'name',
    'orderType',
    'reverseDateType',
    'startDateCalc',
    'orderClass',
    'billTag',
    'reportType',
    'forwardDateType',
    'delayDayType',
  ];

  const CHANGE_LABELS: Record<string, string> = {
    name: '流程名称',
    orderType: '适用订单类型',
    reverseDateType: '倒排依据',
    startDateCalc: '开始日期算法',
    orderClass: '订单类别',
    billTag: '单据标签',
    reportType: '汇报方式',
    forwardDateType: '正排依据',
    delayDayType: '延期天数口径',
  };

  interface WorkflowDraft {
    name: string;
    orderType: number | null;
    reverseDateType: number | null;
    startDateCalc: number | null;
    orderClass: string | null;
    billTag: number | null;
    reportType: number | null;
    forwardDateType: number | null;
    delayDayType: number | null;
  }

  function createEmptyDraft(): WorkflowDraft {
    return {
      name: '',
      orderType: 0,
      reverseDateType: 0,
      startDateCalc: 0,
      orderClass: null,
      billTag: null,
      reportType: 1,
      forwardDateType: 1,
      delayDayType: 1,
    };
  }

  const extra = useInlineFields(RESOURCE);
  const open = ref(false);
  const loadingDetail = ref(false);
  const loadFailed = ref(false);
  const saving = ref(false);
  const original = ref<ApsWorkflowVO>();
  const draft = ref<WorkflowDraft>(createEmptyDraft());
  const baseline = ref<WorkflowDraft>(createEmptyDraft());
  const formRef = ref<FormInstance>();
  const panelRef = ref<InstanceType<typeof RecordPanel>>();
  let loadSeq = 0;

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const isCreate = computed(() => !original.value);
  const hasWriteOp = computed(() =>
    isCreate.value ? userStore.hasPermission('aps:workflow:add') : userStore.hasPermission('aps:workflow:update')
  );
  const hasAnyWritableField = computed(
    () => EDITABLE_FIELDS.some((f) => canEdit(f)) || extra.writable.value
  );
  const canSubmit = computed(() => hasWriteOp.value && hasAnyWritableField.value);
  const formReadonly = computed(() => !canSubmit.value);

  const submitBlocked = ref('');

  const blocked = computed(() => {
    if (submitBlocked.value) return submitBlocked.value;
    if (!open.value || !isCreate.value) return '';
    const missing: string[] = [];
    if (!canEdit('name')) missing.push('流程名称');
    if (!canEdit('orderType')) missing.push('适用订单类型');
    if (missing.length) {
      return `缺少新建必填字段填写权限：${missing.join('、')}，请补齐授权后再新建`;
    }
    return '';
  });

  const panelTitle = computed(() => {
    if (isCreate.value) return '新建生产流程';
    const name = canView('name') ? original.value?.name : '';
    return name ? `生产流程详情 · ${name}` : '生产流程详情';
  });

  function isFieldReadonly(field: WorkflowEditableField): boolean {
    return formReadonly.value || !canEdit(field);
  }

  function showNoEditTip(field: WorkflowEditableField): boolean {
    return hasWriteOp.value && canView(field) && !canEdit(field);
  }

  const nameRules = computed<Rule[]>(() =>
    !isFieldReadonly('name')
      ? [{ required: true, whitespace: true, message: '请输入生产流程名称', trigger: 'blur' }]
      : []
  );

  const orderTypeRules = computed<Rule[]>(() =>
    !isFieldReadonly('orderType')
      ? [{ required: true, type: 'number', message: '请选择适用订单类型', trigger: 'change' }]
      : []
  );

  const trackedDraft = computed(() => ({ ...draft.value }));

  const isStaticDirty = computed(() => {
    if (isCreate.value) {
      return EDITABLE_FIELDS.some((key) => draft.value[key] !== baseline.value[key]);
    }
    return EDITABLE_FIELDS.some((key) => {
      if (!canEdit(key)) return false;
      const cur = normalizeCompare(key, draft.value[key]);
      const base = normalizeCompare(key, baseline.value[key]);
      return cur !== base;
    });
  });

  const isPanelDirty = computed(() => isStaticDirty.value || extra.dirty.value);

  function normalizeCompare(key: WorkflowEditableField, value: unknown): unknown {
    if (key === 'name' || key === 'orderClass') {
      const text = typeof value === 'string' ? value.trim() : '';
      return text === '' ? null : text;
    }
    return value === undefined ? null : value;
  }

  const auditFields = computed(() => {
    const rec = original.value;
    if (!rec) return [];
    const items: Array<{ key: string; title: string; text: string }> = [];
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

  function mapVoToDraft(vo: ApsWorkflowVO): WorkflowDraft {
    return {
      name: vo.name ?? '',
      orderType: vo.orderType ?? 0,
      reverseDateType: vo.reverseDateType ?? null,
      startDateCalc: vo.startDateCalc ?? null,
      orderClass: vo.orderClass ?? null,
      billTag: vo.billTag ?? null,
      reportType: vo.reportType ?? null,
      forwardDateType: vo.forwardDateType ?? null,
      delayDayType: vo.delayDayType ?? null,
    };
  }

  async function showModal(id?: Id): Promise<void> {
    const seq = ++loadSeq;
    const session = captureSession();
    open.value = true;
    loadFailed.value = false;
    submitBlocked.value = '';
    formRef.value?.clearValidate();

    if (!id) {
      original.value = undefined;
      draft.value = createEmptyDraft();
      baseline.value = { ...draft.value };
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
      const res = await apsWorkflowApi.queryDetail(id);
      if (seq !== loadSeq || !isCurrentSession(session)) return;
      const detail = res.data;
      original.value = detail;
      draft.value = mapVoToDraft(detail);
      baseline.value = { ...draft.value };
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

  function buildCreatePayload(): ApsWorkflowAddDTO {
    const payload: ApsWorkflowAddDTO = {};
    for (const key of EDITABLE_FIELDS) {
      if (!canEdit(key)) continue;
      const val = draft.value[key];
      if (key === 'name' || key === 'orderClass') {
        const trimmed = typeof val === 'string' ? val.trim() : '';
        if (trimmed) {
          payload[key] = trimmed;
        }
      } else if (val !== null && val !== undefined) {
        (payload as Record<string, unknown>)[key] = val;
      }
    }
    const attached = extra.attach(payload);
    const rev = extra.design.schema.value?.revision;
    if (rev !== undefined) {
      attached.designRevision = rev;
    }
    return attached;
  }

  function buildUpdatePayload(): { payload: ApsWorkflowUpdateDTO; hasStaticDiff: boolean } {
    const rec = original.value!;
    const payload: ApsWorkflowUpdateDTO = {
      id: rec.id,
      version: rec.version,
    };
    let hasStaticDiff = false;
    for (const key of EDITABLE_FIELDS) {
      if (!canEdit(key)) continue;
      const cur = normalizeCompare(key, draft.value[key]);
      const base = normalizeCompare(key, baseline.value[key]);
      if (cur !== base) {
        (payload as unknown as Record<string, unknown>)[key] = cur;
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
      if (!id || !userStore.hasPermission('aps:workflow:query')) throw new Error('无法回读已保存记录');
      const { data: detail } = await apsWorkflowApi.queryDetail(id);
      if (!current()) return false;
      if (detail?.id !== id || detail.version == null || !userStore.hasPermission('aps:workflow:query')) throw new Error('记录已不可用');
      original.value = detail;
      draft.value = mapVoToDraft(detail);
      baseline.value = { ...draft.value };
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
        submitBlocked.value = '生产流程已保存，暂时无法读取最新记录。请关闭后从列表重新打开。';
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
        const res = await apsWorkflowApi.create(payload);
        if (!current()) return false;
        message.success('生产流程新建成功');
        return await refreshSaved(res.data, current, restore);
      }

      const { payload, hasStaticDiff } = buildUpdatePayload();
      if (!hasStaticDiff && !extra.dirty.value) {
        message.info('当前没有需要保存的修改');
        return true;
      }
      await apsWorkflowApi.update(payload);
      if (!current()) return false;
      message.success('生产流程保存成功');
      return await refreshSaved(payload.id, current, restore);
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return false;
      if (error && typeof error === 'object' && 'errorFields' in error) return false;
      errorReporter.captureError(error);
      const { code, msg } = readSaveFailure(error);
      if (!code || code === 30004) {
        submitBlocked.value = '请求结果未知，请刷新列表核对后再操作';
      } else if (code === 30038 || code === 30002 || code === 30005) {
        submitBlocked.value = msg || '生产流程数据或权限已发生变化，请关闭窗口后刷新核对';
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
  .aps-workflow-form-body {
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

  .aps-workflow-form-footer {
    display: flex;
    justify-content: flex-start;
  }
</style>
