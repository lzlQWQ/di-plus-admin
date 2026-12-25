<!--
  * 工序组档案新建与详情编辑面板（13 项开放字段含四语种 + 审计信息与只读变更记录）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <RecordPanel
    ref="panelRef"
    :open="open"
    :draft="trackedDraft"
    :change-labels="CHANGE_LABELS"
    :tracking-ready="open && !loadingDetail"
    :save-changes="canSubmit ? handleSave : undefined"
    :title="panelTitle"
    :navigation="original ? navigation : undefined"
    :dirty="isPanelDirty"
    :busy="saving || loadingDetail"
    @close="close"
  >
    <template v-if="savedId && canQueryLogs" #extra>
      <a-button :disabled="saving" @click="openLogPanel">
        <template #icon><HistoryOutlined /></template>
        变更记录
      </a-button>
    </template>

    <a-spin :spinning="loadingDetail">
      <div class="process-form-body">
        <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
        <a-alert v-if="loadFailed" type="error" show-icon message="工序组档案详情加载失败，请关闭重试或刷新列表" />

        <a-form
          v-if="open && !loadFailed"
          ref="formRef"
          :model="draft"
          layout="vertical"
          :disabled="saving || formReadonly"
          class="process-form"
        >
          <!-- 板块一：基础信息与配置 -->
          <div class="form-section-card">
            <div class="form-section-title">基础信息与业务配置</div>
            <a-row :gutter="16">
              <a-col v-if="canView('code')" :xs="24" :md="12">
                <a-form-item label="编码" name="code" :rules="codeRules">
                  <a-input
                    v-model:value="draft.code"
                    :disabled="isCodeDisabled || saving"
                    :maxlength="64"
                    allow-clear
                    :placeholder="original ? '请输入工序组编码' : '留空由系统自动生成 PG 编号，也可输入旧编码'"
                  />
                  <p v-if="codeReadonlyTip" class="field-readonly-tip">{{ codeReadonlyTip }}</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('name')" :xs="24" :md="12">
                <a-form-item label="名称" name="name" :rules="nameRules">
                  <a-input v-model:value="draft.name" :disabled="isFieldReadonly('name') || saving" :maxlength="100" allow-clear placeholder="请输入工序组名称" />
                  <p v-if="showNoEditTip('name')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('type')" :xs="24" :md="8">
                <a-form-item label="类型" name="type">
                  <EnumSelect
                    :value="draft.type ?? undefined"
                    enum-name="PROCESS_GROUP_TYPE_ENUM"
                    :options="PROCESS_GROUP_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('type') || saving"
                    placeholder="请选择类型"
                    @update:value="draft.type = $event ?? null"
                  />
                  <p v-if="showNoEditTip('type')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('logisticsPoint')" :xs="24" :md="8">
                <a-form-item label="物流点" name="logisticsPoint">
                  <EnumSelect
                    :value="draft.logisticsPoint ?? undefined"
                    enum-name="PROCESS_LOGISTICS_POINT_ENUM"
                    :options="PROCESS_LOGISTICS_POINT_OPTIONS"
                    :disabled="isFieldReadonly('logisticsPoint') || saving"
                    placeholder="请选择物流点"
                    @update:value="draft.logisticsPoint = $event ?? null"
                  />
                  <p v-if="showNoEditTip('logisticsPoint')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('sortOrder')" :xs="24" :md="8">
                <a-form-item label="排序号" name="sortOrder">
                  <a-input-number
                    v-model:value="draft.sortOrder"
                    :disabled="isFieldReadonly('sortOrder') || saving"
                    :min="0"
                    :max="2147483647"
                    :precision="0"
                    placeholder="留空自动追加到末尾"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('sortOrder')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('isHanging')" :xs="24" :md="8">
                <a-form-item label="是否吊挂" name="isHanging">
                  <a-switch
                    :checked="draft.isHanging === 1"
                    :disabled="isFieldReadonly('isHanging') || saving"
                    @change="setFlag('isHanging', Boolean($event))"
                  />
                  <p v-if="showNoEditTip('isHanging')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('isDefaultGroupDefaultOp')" :xs="24" :md="8">
                <a-form-item label="默认工序组默认工序" name="isDefaultGroupDefaultOp">
                  <a-switch
                    :checked="draft.isDefaultGroupDefaultOp === 1"
                    :disabled="isFieldReadonly('isDefaultGroupDefaultOp') || saving"
                    @change="setFlag('isDefaultGroupDefaultOp', Boolean($event))"
                  />
                  <p v-if="showNoEditTip('isDefaultGroupDefaultOp')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('isSewingPrice')" :xs="24" :md="8">
                <a-form-item label="是否产量计划车缝价" name="isSewingPrice">
                  <a-switch
                    :checked="draft.isSewingPrice === 1"
                    :disabled="isFieldReadonly('isSewingPrice') || saving"
                    @change="setFlag('isSewingPrice', Boolean($event))"
                  />
                  <p v-if="showNoEditTip('isSewingPrice')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('remark')" :xs="24">
                <a-form-item label="备注" name="remark">
                  <a-textarea
                    v-model:value="draft.remark"
                    :disabled="isFieldReadonly('remark') || saving"
                    :maxlength="255"
                    :rows="3"
                    show-count
                    placeholder="请输入备注"
                  />
                  <p v-if="showNoEditTip('remark')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <!-- 板块二：多语言名称 -->
          <div v-if="hasVisibleIntlField" class="form-section-card">
            <div class="form-section-title">多语言名称</div>
            <a-row :gutter="16">
              <a-col v-if="canView('nameEn')" :xs="24" :md="12">
                <a-form-item label="英文名称" name="nameEn">
                  <a-input v-model:value="draft.nameEn" :disabled="isFieldReadonly('nameEn') || saving" :maxlength="100" allow-clear />
                  <p v-if="showNoEditTip('nameEn')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('nameTw')" :xs="24" :md="12">
                <a-form-item label="繁体名称" name="nameTw">
                  <a-input v-model:value="draft.nameTw" :disabled="isFieldReadonly('nameTw') || saving" :maxlength="100" allow-clear />
                  <p v-if="showNoEditTip('nameTw')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('nameVi')" :xs="24" :md="12">
                <a-form-item label="越南名称" name="nameVi">
                  <a-input v-model:value="draft.nameVi" :disabled="isFieldReadonly('nameVi') || saving" :maxlength="100" allow-clear />
                  <p v-if="showNoEditTip('nameVi')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('nameJa')" :xs="24" :md="12">
                <a-form-item label="日本名称" name="nameJa">
                  <a-input v-model:value="draft.nameJa" :disabled="isFieldReadonly('nameJa') || saving" :maxlength="100" allow-clear />
                  <p v-if="showNoEditTip('nameJa')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>
          <InlineFields :unsaved="isPanelDirty" v-if="!loadingDetail && !loadFailed" :disabled="formReadonly || saving || !!blocked" />
        </a-form>

        <!-- 只读审计信息 -->
        <ArchiveSummary v-if="open && !loadFailed && original && auditFields.length" :fields="auditFields" />
      </div>
    </a-spin>

    <template #footer="{ close: closePanel }">
      <div class="process-form-footer">
        <a-space>
          <a-button :disabled="saving" @click="closePanel">{{ canSubmit ? '取消' : '关闭' }}</a-button>
          <a-button
            v-if="canSubmit"
            type="primary"
            :loading="saving"
            :disabled="!!blocked || loadFailed || loadingDetail || !extra.ready.value"
            data-design-button="保存" @click="handleSave"
          >
            保存
          </a-button>
        </a-space>
      </div>
    </template>
  </RecordPanel>

  <RecordPanel v-model:open="logPanelOpen" :title="logPanelTitle" :dirty="false">
    <DataChangeLog
      v-if="logPanelOpen && savedId && canQueryLogs"
      :target-data-id="savedId"
      :business-type="DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.PROCESS_GROUP.value"
      :query-page="handleQueryLogs"
    />
  </RecordPanel>
</template>

<script setup lang="ts">
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
  import type { FormInstance, Rule } from 'ant-design-vue/es/form';
  import { message } from 'ant-design-vue';
  import { HistoryOutlined } from '@ant-design/icons-vue';
  import type { PageResultModel } from '/@/api/base-model/page-result-model';
  import type { ResponseModel } from '/@/api/base-model/response-model';
  import { processGroupApi } from '/@/api/business/process/group/group-api';
  import type {
    ProcessGroupAddDTO,
    ProcessGroupLogVO,
    ProcessGroupUpdateDTO,
    ProcessGroupVO,
  } from '/@/api/business/process/group/group-model';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import DataChangeLog from '/@/components/support/data-change-log/index.vue';
  import {
    PROCESS_GROUP_TYPE_OPTIONS,
    PROCESS_LOGISTICS_POINT_OPTIONS,
  } from '/@/constants/business/process/process-const';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  defineOptions({ name: 'ProcessGroupForm' });

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [] }>();

  const RESOURCE = 'processGroup';
  const userStore = useUserStore();

  type GroupEditableField =
    | 'code'
    | 'name'
    | 'nameEn'
    | 'nameTw'
    | 'nameVi'
    | 'nameJa'
    | 'type'
    | 'sortOrder'
    | 'isHanging'
    | 'isDefaultGroupDefaultOp'
    | 'logisticsPoint'
    | 'isSewingPrice'
    | 'remark';

  type GroupFlagField = 'isHanging' | 'isDefaultGroupDefaultOp' | 'isSewingPrice';

  const EDITABLE_FIELDS: GroupEditableField[] = [
    'code',
    'name',
    'nameEn',
    'nameTw',
    'nameVi',
    'nameJa',
    'type',
    'sortOrder',
    'isHanging',
    'isDefaultGroupDefaultOp',
    'logisticsPoint',
    'isSewingPrice',
    'remark',
  ];

  const INT_FIELDS = new Set<GroupEditableField>([
    'type',
    'sortOrder',
    'isHanging',
    'isDefaultGroupDefaultOp',
    'logisticsPoint',
    'isSewingPrice',
  ]);
  const FLAG_DEFAULT_ZERO_FIELDS = new Set<GroupEditableField>(['isHanging', 'isDefaultGroupDefaultOp', 'isSewingPrice']);

  const CHANGE_LABELS: Record<string, string> = {
    code: '编码',
    name: '名称',
    nameEn: '英文名称',
    nameTw: '繁体名称',
    nameVi: '越南名称',
    nameJa: '日本名称',
    type: '类型',
    sortOrder: '排序号',
    isHanging: '是否吊挂',
    isDefaultGroupDefaultOp: '默认工序组默认工序',
    logisticsPoint: '物流点',
    isSewingPrice: '是否产量计划车缝价',
    remark: '备注',
  };

  interface GroupFormDraft {
    code?: string | null;
    name?: string | null;
    nameEn?: string | null;
    nameTw?: string | null;
    nameVi?: string | null;
    nameJa?: string | null;
    type?: number | null;
    sortOrder?: number | null;
    isHanging?: number | null;
    isDefaultGroupDefaultOp?: number | null;
    logisticsPoint?: number | null;
    isSewingPrice?: number | null;
    remark?: string | null;
  }

  const panelRef = ref<InstanceType<typeof RecordPanel>>();
  const formRef = ref<FormInstance>();
  const open = ref(false);
  const loadingDetail = ref(false);
  const loadFailed = ref(false);
  const saving = ref(false);
  const blocked = ref('');
  const extra = useInlineFields('processGroup');
  const original = ref<ProcessGroupVO | null>(null);
  const draft = ref<GroupFormDraft>({});
  const logPanelOpen = ref(false);

  let mounted = true;
  let openSeq = 0;
  let logRequestSeq = 0;

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canCreatePerm = computed(() => userStore.hasPermission('process:group:create'));
  const canUpdatePerm = computed(() => userStore.hasPermission('process:group:update'));
  const canQueryLogs = computed(() => userStore.hasPermission('process:group:logQuery'));

  const savedId = computed(() => original.value?.id);
  const isAutoCodeLocked = computed(() => Boolean(original.value && original.value.autoCode === 1));
  const hasVisibleIntlField = computed(() => ['nameEn', 'nameTw', 'nameVi', 'nameJa'].some((f) => canView(f)));

  function isWritableField(field: GroupEditableField): boolean {
    if (original.value && !canUpdatePerm.value) return false;
    if (!original.value && !canCreatePerm.value) return false;
    if (!canView(field) || !canEdit(field)) return false;
    if (field === 'code' && isAutoCodeLocked.value) return false;
    return true;
  }

  const canSubmit = computed(() => {
    if (original.value) {
      return canUpdatePerm.value && (extra.writable.value || EDITABLE_FIELDS.some((field) => isWritableField(field)));
    }
    return canCreatePerm.value && EDITABLE_FIELDS.some((field) => isWritableField(field));
  });

  const formReadonly = computed(() => !canSubmit.value);

  function isFieldReadonly(field: GroupEditableField): boolean {
    return formReadonly.value || !isWritableField(field);
  }

  function showNoEditTip(field: GroupEditableField): boolean {
    return canView(field) && !canEdit(field);
  }

  const isCodeDisabled = computed(() => isFieldReadonly('code'));
  const codeReadonlyTip = computed(() => {
    if (!canView('code')) return '';
    if (!canEdit('code')) return '【无修改权限】';
    if (isAutoCodeLocked.value) return '自动生成编码已锁定，不可修改';
    return '';
  });

  const codeRules = computed<Rule[]>(() => {
    if (!original.value || isCodeDisabled.value) return [];
    return [{ required: true, whitespace: true, message: '请输入工序组编码' }];
  });

  const nameRules = computed<Rule[]>(() => {
    if (isFieldReadonly('name')) return [];
    return [{ required: true, whitespace: true, message: '请输入工序组名称' }];
  });

  const panelTitle = computed(() => {
    if (!original.value) return '新建工序组档案';
    const label = [canView('code') ? original.value.code : '', canView('name') ? original.value.name : ''].filter(Boolean).join(' · ');
    return label ? `工序组详情 - ${label}` : '工序组详情';
  });

  const logPanelTitle = computed(() => `${panelTitle.value} - 变更记录`);

  const auditFields = computed(() => {
    const rec = original.value;
    if (!rec) return [];
    const items: Array<{ key: string; title: string; text: string }> = [];
    if (canView('createBy')) {
      const idSuffix = userStore.administratorFlag && rec.createBy && rec.createBy !== '0' ? `（ID ${rec.createBy}）` : '';
      items.push({ key: 'createBy', title: '创建人', text: `${rec.createByName || '—'}${idSuffix}` });
    }
    if (canView('createTime')) {
      items.push({ key: 'createTime', title: '创建时间', text: rec.createTime || '—' });
    }
    if (canView('updateBy')) {
      const idSuffix = userStore.administratorFlag && rec.updateBy && rec.updateBy !== '0' ? `（ID ${rec.updateBy}）` : '';
      items.push({ key: 'updateBy', title: '更新人', text: `${rec.updateByName || '—'}${idSuffix}` });
    }
    if (canView('updateTime')) {
      items.push({ key: 'updateTime', title: '更新时间', text: rec.updateTime || '—' });
    }
    return items;
  });

  const trackedDraft = computed(() => draft.value);

  function setFlag(field: GroupFlagField, checked: boolean) {
    draft.value[field] = checked ? 1 : 0;
  }

  function normalizeText(raw: unknown): string | null {
    if (raw === null || raw === undefined) return null;
    const text = String(raw).trim();
    return text === '' ? null : text;
  }

  function normalizeInt(raw: unknown): number | null {
    if (raw === null || raw === undefined || raw === '') return null;
    const num = Number(raw);
    return Number.isFinite(num) ? Math.trunc(num) : null;
  }

  function normalizeFieldValue(field: GroupEditableField, raw: unknown): unknown {
    return INT_FIELDS.has(field) ? normalizeInt(raw) : normalizeText(raw);
  }

  function isFieldChanged(field: GroupEditableField): boolean {
    if (!original.value) return true;
    const left = normalizeFieldValue(field, draft.value[field]);
    const right = normalizeFieldValue(field, (original.value as unknown as Record<string, unknown>)[field]);
    return left !== right;
  }

  function buildCreateDefaults(): GroupFormDraft {
    const next: GroupFormDraft = {};
    if (canView('isHanging') && canEdit('isHanging')) next.isHanging = 0;
    if (canView('isDefaultGroupDefaultOp') && canEdit('isDefaultGroupDefaultOp')) next.isDefaultGroupDefaultOp = 0;
    if (canView('isSewingPrice') && canEdit('isSewingPrice')) next.isSewingPrice = 0;
    return next;
  }

  function hydrateFromDetail(detail: ProcessGroupVO) {
    original.value = detail;
    draft.value = {
      code: detail.code ?? null,
      name: detail.name ?? null,
      nameEn: detail.nameEn ?? null,
      nameTw: detail.nameTw ?? null,
      nameVi: detail.nameVi ?? null,
      nameJa: detail.nameJa ?? null,
      type: detail.type ?? null,
      sortOrder: detail.sortOrder ?? null,
      isHanging: detail.isHanging ?? null,
      isDefaultGroupDefaultOp: detail.isDefaultGroupDefaultOp ?? null,
      logisticsPoint: detail.logisticsPoint ?? null,
      isSewingPrice: detail.isSewingPrice ?? null,
      remark: detail.remark ?? null,
    };
  }

  function buildCreatePayload(): ProcessGroupAddDTO {
    const payload: Record<string, unknown> = {};
    for (const field of EDITABLE_FIELDS) {
      if (!isWritableField(field)) continue;
      const val = normalizeFieldValue(field, draft.value[field]);
      if (val !== null && val !== undefined) {
        payload[field] = val;
      }
    }
    return payload as ProcessGroupAddDTO;
  }

  function buildUpdatePayload(): { payload: ProcessGroupUpdateDTO; hasChange: boolean } {
    const base = original.value!;
    const payload: Record<string, unknown> = { id: base.id, version: base.version };
    let hasChange = false;
    for (const field of EDITABLE_FIELDS) {
      if (!isWritableField(field)) continue;
      if (isFieldChanged(field)) {
        payload[field] = normalizeFieldValue(field, draft.value[field]);
        hasChange = true;
      }
    }
    return { payload: payload as unknown as ProcessGroupUpdateDTO, hasChange };
  }

  const isPanelDirty = computed(() => mainDirty.value || (open.value && extra.dirty.value));
  const mainDirty = computed(() => {
    if (!open.value || loadFailed.value || loadingDetail.value) return false;
    if (!original.value) {
      for (const field of EDITABLE_FIELDS) {
        if (!isWritableField(field)) continue;
        const val = normalizeFieldValue(field, draft.value[field]);
        if (FLAG_DEFAULT_ZERO_FIELDS.has(field)) {
          if (val !== null && val !== 0) return true;
        } else if (val !== null && val !== undefined) {
          return true;
        }
      }
      return false;
    }
    return EDITABLE_FIELDS.some((field) => isWritableField(field) && isFieldChanged(field));
  });

  async function showCreate() {
    if (!canCreatePerm.value) {
      message.warning('无工序组档案新建权限');
      return;
    }
    if (!canView('name') || !canEdit('name')) {
      message.warning('缺少必填字段「名称」的修改权限，无法新建工序组档案');
      return;
    }
    openSeq += 1;
    blocked.value = '';
    loadFailed.value = false;
    original.value = null;
    draft.value = buildCreateDefaults();
    open.value = true;
    await extra.load(undefined, undefined);
    await nextTick();
    panelRef.value?.resetChanges?.();
  }

  async function showDetail(id: Id) {
    const seq = ++openSeq;
    logRequestSeq += 1;
    const session = captureSession();
    blocked.value = '';
    loadFailed.value = false;
    open.value = true;
    loadingDetail.value = true;
    try {
      const res = await processGroupApi.queryDetail(id);
      if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
      hydrateFromDetail(res.data);
      await extra.load(id, original.value?.version);
      if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
      await nextTick();
      panelRef.value?.resetChanges?.();
    } catch (error) {
      if (!mounted || seq !== openSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      loadFailed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === openSeq) loadingDetail.value = false;
    }
  }

  async function handleSave(): Promise<boolean> {
    if (saving.value || formReadonly.value || loadFailed.value) return false;
    saving.value = true;
    const session = captureSession();
    try {
      if (!extra.validate()) return false;
      const onlyExtra = !!original.value && extra.dirty.value && !mainDirty.value;
      if (!onlyExtra) await formRef.value?.validate();
      if (!original.value) {
        const payload = buildCreatePayload();
        await processGroupApi.create(extra.attach(payload));
        if (!mounted || !isCurrentSession(session)) return false;
        message.success('工序组档案已创建');
        emit('reloadList');
        close();
        return true;
      }
      const { payload, hasChange } = buildUpdatePayload();
      if (!hasChange && !extra.dirty.value) {
        message.info('当前没有未保存的修改');
        return true;
      }
      if (hasChange) await processGroupApi.update(extra.attach(payload));
      else await extra.saveOnly();
      if (!mounted || !isCurrentSession(session)) return false;
      message.success('工序组档案已保存');
      emit('reloadList');
      close();
      return true;
    } catch (error) {
      if (!mounted || !isCurrentSession(session) || isStaleSessionError(error)) return false;
      if (error && typeof error === 'object' && 'errorFields' in error) return false;
      errorReporter.captureError(error);
      const { code, msg } = readSaveFailure(error);
      if (!code || code === 30004) {
        blocked.value = '请求结果未知，请刷新核对后再操作';
      } else if (code === 30038 || code === 30002 || code === 30005) {
        blocked.value = msg || '工序组数据或权限已发生变化，请关闭窗口后刷新核对';
      }
      return false;
    } finally {
      if (mounted) saving.value = false;
    }
  }

  function openLogPanel() {
    if (!savedId.value || !canQueryLogs.value) return;
    logPanelOpen.value = true;
  }

  async function handleQueryLogs(
    param: Record<string, unknown>
  ): Promise<ResponseModel<PageResultModel<Record<string, unknown>>> | undefined> {
    const targetId = savedId.value;
    if (!targetId || !canQueryLogs.value) return undefined;
    const seq = ++logRequestSeq;
    const session = captureSession();
    const res: ResponseModel<PageResultModel<ProcessGroupLogVO>> = await processGroupApi.queryLogs(targetId, {
      pageNum: Number(param.pageNum || 1),
      pageSize: Number(param.pageSize || 10),
      keywords: typeof param.keywords === 'string' && param.keywords ? param.keywords : undefined,
    });
    if (!mounted || seq !== logRequestSeq || savedId.value !== targetId || !isCurrentSession(session)) return undefined;
    return res as unknown as ResponseModel<PageResultModel<Record<string, unknown>>>;
  }

  async function requestClose(): Promise<boolean> {
    if (!open.value) return true;
    if (saving.value || loadingDetail.value) return false;
    if (panelRef.value) return panelRef.value.requestClose();
    close();
    return true;
  }

  function close() {
    openSeq += 1;
    logRequestSeq += 1;
    open.value = false;
    logPanelOpen.value = false;
    blocked.value = '';
    loadFailed.value = false;
    original.value = null;
    draft.value = {};
  }

  onBeforeUnmount(() => {
    mounted = false;
    openSeq += 1;
    logRequestSeq += 1;
  });

  defineExpose({
    open,
    saving,
    draft,
    original,
    logPanelOpen,
    showCreate,
    showDetail,
    handleSave,
    handleQueryLogs,
    openLogPanel,
    requestClose,
    close,
  });
</script>

<style scoped lang="less">
  .process-form-body {
    display: flex;
    flex-direction: column;
    gap: var(--record-section-gap, 16px);
  }
  .form-section-card {
    background: var(--di-surface, #fff);
    border: 1px solid var(--di-line, #f0f0f0);
    border-radius: 8px;
    padding: 16px 16px 4px;
  }
  .form-section-title {
    font-size: 14px;
    font-weight: 600;
    margin-bottom: 12px;
    color: var(--di-text);
  }
  .field-readonly-tip {
    margin: 4px 0 0;
    font-size: 12px;
    line-height: 1.4;
    color: var(--record-danger, #ff4d4f);
  }
  .process-form-footer {
    width: 100%;
    display: flex;
    justify-content: flex-start;
  }
</style>
