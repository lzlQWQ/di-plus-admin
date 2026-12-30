<!--
  * 外发工序新建与详情编辑面板（21 项主档字段、交接点与特殊工艺联动、有序多选工序组/工序及只读变更记录）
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
    :save-changes="canSubmit && !blocked && !savedNotice ? handleSave : undefined"
    :title="savedNotice ? '外发工序' : panelTitle"
    :navigation="original && original.id === navigation?.recordKey ? navigation : undefined"
    :dirty="!savedNotice && isPanelDirty"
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
        <a-alert v-if="blocked || savedNotice" type="warning" show-icon :message="savedNotice || blocked" />
        <a-alert v-if="loadFailed" type="error" show-icon message="外发工序详情加载失败，请关闭重试或刷新列表" />

        <a-form
          v-if="open && !loadFailed && !savedNotice"
          ref="formRef"
          :model="draft"
          layout="vertical"
          :disabled="saving || formReadonly || !!blocked"
        >
          <!-- 板块一：基础信息与业务配置 -->
          <div class="form-section-card">
            <div class="form-section-title">基础信息与交接配置</div>
            <a-row :gutter="16">
              <a-col v-if="canView('outsourceType')" :xs="24" :md="8">
                <a-form-item label="加工类型" name="outsourceType" :rules="outsourceTypeRules">
                  <EnumSelect
                    :value="draft.outsourceType ?? undefined"
                    enum-name="PROCESS_OUTSOURCE_TYPE_ENUM"
                    :options="PROCESS_OUTSOURCE_TYPE_OPTIONS"
                    :disabled="isOutsourceTypeDisabled || saving"
                    placeholder="请选择加工类型"
                    @update:value="handleOutsourceTypeChange"
                  />
                  <p v-if="outsourceTypeReadonlyTip" class="field-readonly-tip">{{ outsourceTypeReadonlyTip }}</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('code')" :xs="24" :md="8">
                <a-form-item label="编码" name="code" :rules="codeRules">
                  <a-input
                    v-model:value="draft.code"
                    :disabled="isCodeDisabled || saving"
                    :maxlength="64"
                    allow-clear
                    :placeholder="original ? '请输入外发工序编码' : '留空由系统自动生成 OW 编号，也可输入旧编码'"
                  />
                  <p v-if="codeReadonlyTip" class="field-readonly-tip">{{ codeReadonlyTip }}</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('name')" :xs="24" :md="8">
                <a-form-item label="名称" name="name" :rules="nameRules">
                  <a-input v-model:value="draft.name" :disabled="isFieldReadonly('name') || saving" :maxlength="100" allow-clear placeholder="请输入外发工序名称" />
                  <p v-if="showNoEditTip('name')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('factoryTypeId')" :xs="24" :md="8">
                <a-form-item label="加工厂分类" name="factoryTypeId">
                  <CommonSelect
                    v-model:value="draft.factoryTypeId"
                    type="processOutsourceFactoryType"
                    :disabled="isFieldReadonly('factoryTypeId') || saving"
                    placeholder="请选择加工厂分类"
                  />
                  <p v-if="showNoEditTip('factoryTypeId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('sendType')" :xs="24" :md="8">
                <a-form-item label="交接点" name="sendType" :rules="sendTypeRules">
                  <EnumSelect
                    :value="draft.sendType ?? undefined"
                    enum-name="PROCESS_OUTSOURCE_SEND_TYPE_ENUM"
                    :options="PROCESS_OUTSOURCE_SEND_TYPE_OPTIONS"
                    :disabled="isSendTypeDisabled || saving"
                    placeholder="请选择交接点"
                    @update:value="draft.sendType = $event ?? null"
                  />
                  <p v-if="sendTypeReadonlyTip" class="field-readonly-tip">{{ sendTypeReadonlyTip }}</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('price')" :xs="24" :md="8">
                <a-form-item label="工价" name="price">
                  <DecimalNumber
                    v-model:value="draft.price"
                    :disabled="isFieldReadonly('price') || saving"
                    :min="0"
                    :precision="4"
                    style="width: 100%"
                    placeholder="请输入工价"
                  />
                  <p v-if="showNoEditTip('price')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('businessType')" :xs="24" :md="12">
                <a-form-item label="业务类型" name="businessType">
                  <EnumSelect
                    :value="draft.businessType ?? undefined"
                    enum-name="PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM"
                    :options="PROCESS_OUTSOURCE_BUSINESS_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('businessType') || saving"
                    placeholder="请选择业务类型"
                    @update:value="handleBusinessTypeChange"
                  />
                  <p v-if="showNoEditTip('businessType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('specialProcessType') && isSpecialBusiness" :xs="24" :md="12">
                <a-form-item label="特殊工艺类型" name="specialProcessType">
                  <EnumSelect
                    :value="draft.specialProcessType ?? undefined"
                    enum-name="PROCESS_SPECIAL_PROCESS_TYPE_ENUM"
                    :options="PROCESS_SPECIAL_PROCESS_TYPE_OPTIONS"
                    :disabled="isFieldReadonly('specialProcessType') || saving"
                    placeholder="请选择特殊工艺类型"
                    @update:value="draft.specialProcessType = $event ?? null"
                  />
                  <p v-if="showNoEditTip('specialProcessType')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <!-- 板块二：关联工序组与关联工序（有序多选） -->
          <div v-if="canView('groupIds') || canView('operationIds')" class="form-section-card">
            <div class="form-section-title">关联工序组与关联工序（按选择顺序保存）</div>
            <a-row :gutter="16">
              <a-col v-if="canView('groupIds')" :xs="24">
                <a-form-item label="关联工序组" name="groupIds">
                  <CommonSelect
                    v-if="canQueryGroup"
                    type="processGroup"
                    multiple
                    :value="draft.groupIds ?? []"
                    :disabled="isFieldReadonly('groupIds') || saving"
                    placeholder="请选择关联工序组"
                    @update:value="handleGroupIdsChange"
                  />
                  <div v-else class="readonly-field-box">{{ formatNames(original?.groupNames) }}</div>
                  <p v-if="showNoEditTip('groupIds')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('operationIds')" :xs="24">
                <a-form-item label="关联工序" name="operationIds">
                  <CommonSelect
                    v-if="canQueryOperation"
                    type="processOperation"
                    multiple
                    :params="{ onlyEnabled: true }"
                    :value="activeOperationIds"
                    :disabled="isFieldReadonly('operationIds') || saving"
                    placeholder="请选择关联工序"
                    @update:value="handleOperationIdsChange"
                  />
                  <div v-else class="readonly-field-box">{{ formatNames(original?.operationNames) }}</div>
                  <div v-if="disabledOpItems.length" class="disabled-ref-tags">
                    <span class="disabled-ref-label">历史已停用工序：</span>
                    <a-tag
                      v-for="item in disabledOpItems"
                      :key="item.id"
                      :closable="!isFieldReadonly('operationIds') && !saving"
                      @close="handleRemoveDisabledOp(item.id)"
                    >
                      {{ formatRefItemLabel(item) }}（已停用）<ReferenceLabel :detail="operationHistory.text(item.id)" />
                    </a-tag>
                  </div>
                  <p v-if="showNoEditTip('operationIds')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <!-- 板块三：业务开关与报价默认 -->
          <div v-if="visibleSwitchItems.length" class="form-section-card">
            <div class="form-section-title">业务开关与报价默认</div>
            <a-row :gutter="[16, 4]">
              <a-col v-for="item in visibleSwitchItems" :key="item.field" :xs="12" :md="8">
                <a-form-item :label="item.label" :name="item.field">
                  <a-switch
                    :checked="draft[item.field] === 1"
                    :disabled="isFieldReadonly(item.field) || saving"
                    @change="setSwitch(item.field, Boolean($event))"
                  />
                  <p v-if="showNoEditTip(item.field)" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>

          <!-- 板块四：备注 -->
          <div v-if="canView('remark')" class="form-section-card">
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
          </div>
          <InlineFields :unsaved="isPanelDirty" v-if="!loadingDetail && !loadFailed" :disabled="formReadonly || saving || !!blocked" />
        </a-form>

        <ArchiveSummary v-if="open && !loadFailed && original && auditFields.length" :fields="auditFields" />
      </div>
    </a-spin>

    <template #footer="{ close: closePanel }">
      <div class="process-form-footer">
        <a-space>
          <a-button :disabled="saving" @click="closePanel">{{ canSubmit && !savedNotice ? '取消' : '关闭' }}</a-button>
          <a-button
            v-if="canSubmit && !savedNotice"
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
      :business-type="DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.PROCESS_OUTSOURCE.value"
      :query-page="handleQueryLogs"
    />
  </RecordPanel>
</template>

<script setup lang="ts">
  import { useArchiveOptions } from '/@/components/business/basic/archive-reference';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import Decimal from 'decimal.js';
  import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
  import type { FormInstance, Rule } from 'ant-design-vue/es/form';
  import { message } from 'ant-design-vue';
  import { HistoryOutlined } from '@ant-design/icons-vue';
  import type { PageResultModel } from '/@/api/base-model/page-result-model';
  import type { ResponseModel } from '/@/api/base-model/response-model';
  import { processOutsourceApi } from '/@/api/business/process/outsource/outsource-api';
  import type {
    ProcessOutsourceAddDTO,
    ProcessOutsourceLogVO,
    ProcessOutsourceRefItemVO,
    ProcessOutsourceUpdateDTO,
    ProcessOutsourceVO,
  } from '/@/api/business/process/outsource/outsource-model';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import DataChangeLog from '/@/components/support/data-change-log/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import {
    PROCESS_ENABLE_STATUS_ENUM,
    PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM,
    PROCESS_OUTSOURCE_BUSINESS_TYPE_OPTIONS,
    PROCESS_OUTSOURCE_SEND_TYPE_ENUM,
    PROCESS_OUTSOURCE_SEND_TYPE_OPTIONS,
    PROCESS_OUTSOURCE_TYPE_ENUM,
    PROCESS_OUTSOURCE_TYPE_OPTIONS,
    PROCESS_SPECIAL_PROCESS_TYPE_OPTIONS,
  } from '/@/constants/business/process/process-const';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useProcessArchiveSave } from '/@/views/business/process/archive-save';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  defineOptions({ name: 'ProcessOutsourceForm' });

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();

  const RESOURCE = 'processOutsource';
  const userStore = useUserStore();

  type SwitchField =
    | 'status'
    | 'isOutsourceCut'
    | 'isWholeSew'
    | 'isWholeOutsource'
    | 'backBySecondCard'
    | 'isOutsourcingIn'
    | 'isScanInFilter'
    | 'defaultQuote'
    | 'defaultItemQuote'
    | 'defaultOrderQuote';

  type ScalarField =
    | 'outsourceType'
    | 'code'
    | 'name'
    | 'factoryTypeId'
    | 'sendType'
    | 'price'
    | 'businessType'
    | 'specialProcessType'
    | 'remark'
    | SwitchField;

  type OutsourceEditableField = ScalarField | 'groupIds' | 'operationIds';

  const SWITCH_DEFS: Array<{ field: SwitchField; label: string; defaultValue: number; onlyOutsource?: boolean }> = [
    { field: 'status', label: '是否启用', defaultValue: 1 },
    { field: 'isOutsourceCut', label: '是否外厂裁剪', defaultValue: 0, onlyOutsource: true },
    { field: 'isWholeSew', label: '是否整件缝制', defaultValue: 0 },
    { field: 'isWholeOutsource', label: '是否整件外发', defaultValue: 0 },
    { field: 'backBySecondCard', label: '按二次发卡回收', defaultValue: 0 },
    { field: 'isOutsourcingIn', label: '是否外协入库', defaultValue: 1 },
    { field: 'isScanInFilter', label: '是否扫码入库时过滤', defaultValue: 0 },
    { field: 'defaultQuote', label: '默认报价单', defaultValue: 0 },
    { field: 'defaultItemQuote', label: '默认款号报价单', defaultValue: 0 },
    { field: 'defaultOrderQuote', label: '默认订单报价单', defaultValue: 0 },
  ];

  const SCALAR_FIELDS: ScalarField[] = [
    'outsourceType',
    'code',
    'name',
    'factoryTypeId',
    'sendType',
    'price',
    'businessType',
    'specialProcessType',
    'remark',
    ...SWITCH_DEFS.map((item) => item.field),
  ];

  const ALL_FIELDS: OutsourceEditableField[] = [...SCALAR_FIELDS, 'groupIds', 'operationIds'];
  const INT_FIELDS = new Set<OutsourceEditableField>([
    'outsourceType',
    'sendType',
    'businessType',
    'specialProcessType',
    ...SWITCH_DEFS.map((item) => item.field),
  ]);

  const CHANGE_LABELS: Record<string, string> = {
    outsourceType: '加工类型',
    code: '编码',
    name: '名称',
    factoryTypeId: '加工厂分类',
    sendType: '交接点',
    price: '工价',
    businessType: '业务类型',
    specialProcessType: '特殊工艺类型',
    groupIds: '关联工序组',
    operationIds: '关联工序',
    remark: '备注',
    ...Object.fromEntries(SWITCH_DEFS.map((item) => [item.field, item.label])),
  };

  interface OutsourceFormDraft {
    outsourceType?: number | null;
    code?: string | null;
    name?: string | null;
    factoryTypeId?: Id | null;
    sendType?: number | null;
    price?: string | null;
    businessType?: number | null;
    specialProcessType?: number | null;
    groupIds?: Id[];
    operationIds?: Id[];
    status?: number | null;
    isOutsourceCut?: number | null;
    isWholeSew?: number | null;
    isWholeOutsource?: number | null;
    backBySecondCard?: number | null;
    isOutsourcingIn?: number | null;
    isScanInFilter?: number | null;
    defaultQuote?: number | null;
    defaultItemQuote?: number | null;
    defaultOrderQuote?: number | null;
    remark?: string | null;
  }

  const panelRef = ref<InstanceType<typeof RecordPanel>>();
  const formRef = ref<FormInstance>();
  const open = ref(false);
  const loadingDetail = ref(false);
  const loadFailed = ref(false);
  const saving = ref(false);
  const blocked = ref('');
  const extra = useInlineFields('processOutsource');
  const original = ref<ProcessOutsourceVO | null>(null);
  const draft = ref<OutsourceFormDraft>({});
  const logPanelOpen = ref(false);
  const groupsTouched = ref(false);
  const operationsTouched = ref(false);
  const disabledOpItems = ref<ProcessOutsourceRefItemVO[]>([]);

  let mounted = true;
  let openSeq = 0;
  let logRequestSeq = 0;

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canCreatePerm = computed(() => userStore.hasPermission('process:outsource:create'));
  const canUpdatePerm = computed(() => userStore.hasPermission('process:outsource:update'));
  const canQueryLogs = computed(() => userStore.hasPermission('process:outsource:logQuery'));
  const canQueryGroup = computed(() => userStore.hasPermission('process:group:query'));
  const canQueryOperation = computed(() => userStore.hasPermission('process:operation:query'));

  const savedId = computed(() => original.value?.id);
  const isFabricType = computed(() => draft.value.outsourceType === PROCESS_OUTSOURCE_TYPE_ENUM.FABRIC.value);
  const isOutsourceMainType = computed(() => draft.value.outsourceType === PROCESS_OUTSOURCE_TYPE_ENUM.OUTSOURCE.value);
  const isSpecialBusiness = computed(() => draft.value.businessType === PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.SPECIAL_PROCESS.value);

  function isWritableField(field: OutsourceEditableField): boolean {
    if (original.value && !canUpdatePerm.value) return false;
    if (!original.value && !canCreatePerm.value) return false;
    if (!canView(field) || !canEdit(field)) return false;
    if (field === 'outsourceType' && original.value) return false;
    if (field === 'sendType' && isFabricType.value) return false;
    if (field === 'isOutsourceCut' && !isOutsourceMainType.value) return false;
    if (field === 'groupIds' && !canQueryGroup.value) return false;
    if (field === 'operationIds' && !canQueryOperation.value) return false;
    return true;
  }

  const canSubmit = computed(() => (!!original.value && canUpdatePerm.value && extra.writable.value) || ALL_FIELDS.some((field) => isWritableField(field)));
  const formReadonly = computed(() => !canSubmit.value);

  function isFieldReadonly(field: OutsourceEditableField): boolean {
    return formReadonly.value || !isWritableField(field);
  }

  function showNoEditTip(field: OutsourceEditableField): boolean {
    return canView(field) && !canEdit(field);
  }

  const isOutsourceTypeDisabled = computed(() => isFieldReadonly('outsourceType'));
  const outsourceTypeReadonlyTip = computed(() => {
    if (!canView('outsourceType')) return '';
    if (!canEdit('outsourceType')) return '【无修改权限】';
    if (original.value) return '加工类型保存后不可变更';
    return '';
  });

  const isCodeDisabled = computed(() => isFieldReadonly('code'));
  const codeReadonlyTip = computed(() => {
    if (!canView('code')) return '';
    if (!canEdit('code')) return '【无修改权限】';
    return '';
  });

  const isSendTypeDisabled = computed(() => isFieldReadonly('sendType'));
  const sendTypeReadonlyTip = computed(() => {
    if (!canView('sendType')) return '';
    if (!canEdit('sendType')) return '【无修改权限】';
    if (isFabricType.value) return '面料加工的交接点固定为「面料加工」';
    return '';
  });

  const outsourceTypeRules = computed<Rule[]>(() => (isOutsourceTypeDisabled.value ? [] : [{ required: true, message: '请选择加工类型' }]));
  const codeRules = computed<Rule[]>(() =>
    !original.value || isCodeDisabled.value ? [] : [{ required: true, whitespace: true, message: '请输入外发工序编码' }]
  );
  const nameRules = computed<Rule[]>(() =>
    isFieldReadonly('name') ? [] : [{ required: true, whitespace: true, message: '请输入外发工序名称' }]
  );
  const sendTypeRules = computed<Rule[]>(() => {
    if (isSendTypeDisabled.value || isFabricType.value) return [];
    return [{ required: true, message: '请选择交接点' }];
  });

  const visibleSwitchItems = computed(() =>
    SWITCH_DEFS.filter((item) => {
      if (!canView(item.field)) return false;
      if (item.onlyOutsource && !isOutsourceMainType.value) return false;
      return true;
    })
  );

  const disabledOpIdSet = computed(() => new Set(disabledOpItems.value.map((item) => item.id)));
  const activeOperationIds = computed<Id[]>(() => (draft.value.operationIds ?? []).filter((id) => !disabledOpIdSet.value.has(id)));

  const panelTitle = computed(() => {
    if (!original.value) return '新建外发工序';
    const label = [canView('code') ? original.value.code : '', canView('name') ? original.value.name : ''].filter(Boolean).join(' · ');
    return label ? `外发工序详情 - ${label}` : '外发工序详情';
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
    if (canView('createTime')) items.push({ key: 'createTime', title: '创建时间', text: rec.createTime || '—' });
    if (canView('updateBy')) {
      const idSuffix = userStore.administratorFlag && rec.updateBy && rec.updateBy !== '0' ? `（ID ${rec.updateBy}）` : '';
      items.push({ key: 'updateBy', title: '更新人', text: `${rec.updateByName || '—'}${idSuffix}` });
    }
    if (canView('updateTime')) items.push({ key: 'updateTime', title: '更新时间', text: rec.updateTime || '—' });
    return items;
  });

  const trackedDraft = computed(() => draft.value);

  function formatNames(names?: string[] | null): string {
    return Array.isArray(names) && names.length ? names.join('、') : '—';
  }

  function formatRefItemLabel(item: ProcessOutsourceRefItemVO): string {
    const parts = [
      userStore.canViewField('processOperation', 'code') ? item.code : '',
      userStore.canViewField('processOperation', 'name') ? item.name : '',
    ].filter(Boolean);
    return parts.length ? parts.join(' · ') : item.id;
  }

  function dedupeIds(values?: unknown): Id[] {
    if (!Array.isArray(values)) return [];
    const seen = new Set<Id>();
    const out: Id[] = [];
    for (const raw of values) {
      if (raw === null || raw === undefined || raw === '') continue;
      const id = String(raw) as Id;
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function handleOutsourceTypeChange(val: number | string | undefined) {
    const num = val === undefined ? null : Number(val);
    draft.value.outsourceType = num;
    if (num === PROCESS_OUTSOURCE_TYPE_ENUM.FABRIC.value) {
      draft.value.sendType = PROCESS_OUTSOURCE_SEND_TYPE_ENUM.FABRIC.value;
    } else if (num === PROCESS_OUTSOURCE_TYPE_ENUM.CUT_PIECE.value) {
      draft.value.sendType = PROCESS_OUTSOURCE_SEND_TYPE_ENUM.CUT_PIECE.value;
    } else if (num === PROCESS_OUTSOURCE_TYPE_ENUM.OUTSOURCE.value && draft.value.sendType === PROCESS_OUTSOURCE_SEND_TYPE_ENUM.FABRIC.value) {
      draft.value.sendType = null;
    }
    if (num !== PROCESS_OUTSOURCE_TYPE_ENUM.OUTSOURCE.value) {
      draft.value.isOutsourceCut = 0;
    }
  }

  function handleBusinessTypeChange(val: number | string | undefined) {
    const num = val === undefined ? null : Number(val);
    draft.value.businessType = num;
    if (num !== PROCESS_OUTSOURCE_BUSINESS_TYPE_ENUM.SPECIAL_PROCESS.value) {
      draft.value.specialProcessType = null;
    }
  }

  function setSwitch(field: SwitchField, checked: boolean) {
    draft.value[field] = checked ? 1 : 0;
  }

  function handleGroupIdsChange(val: Id | Id[] | undefined) {
    groupsTouched.value = true;
    draft.value.groupIds = dedupeIds(Array.isArray(val) ? val : []);
  }

  function handleOperationIdsChange(val: Id | Id[] | undefined) {
    operationsTouched.value = true;
    const activeIds = dedupeIds(Array.isArray(val) ? val : []);
    const disabledIds = disabledOpItems.value.map((item) => item.id);
    draft.value.operationIds = dedupeIds([...activeIds, ...disabledIds]);
  }

  function handleRemoveDisabledOp(opId: Id) {
    operationsTouched.value = true;
    disabledOpItems.value = disabledOpItems.value.filter((item) => item.id !== opId);
    draft.value.operationIds = (draft.value.operationIds ?? []).filter((id) => id !== opId);
  }

  function normalizeScalar(field: ScalarField, raw: unknown): unknown {
    if (field === 'price') {
      if (raw === null || raw === undefined) return null;
      const text = String(raw).trim();
      return text === '' ? null : text;
    }
    if (INT_FIELDS.has(field)) {
      if (raw === null || raw === undefined || raw === '') return null;
      const num = Number(raw);
      return Number.isFinite(num) ? Math.trunc(num) : null;
    }
    if (field === 'factoryTypeId') return raw ? String(raw) : null;
    if (raw === null || raw === undefined) return null;
    const text = String(raw).trim();
    return text === '' ? null : text;
  }

  function sameDecimalValue(left: string | null, right: string | null): boolean {
    if (left === right) return true;
    if (left === null || right === null) return false;
    try {
      return new Decimal(left).eq(new Decimal(right));
    } catch {
      return left === right;
    }
  }

  function sameIds(a?: Id[] | null, b?: Id[] | null): boolean {
    const left = dedupeIds(a);
    const right = dedupeIds(b);
    return left.length === right.length && left.every((id, i) => id === right[i]);
  }

  function isFieldChanged(field: OutsourceEditableField): boolean {
    if (!original.value) return true;
    if (field === 'groupIds') return groupsTouched.value && !sameIds(draft.value.groupIds, original.value.groupIds);
    if (field === 'operationIds') return operationsTouched.value && !sameIds(draft.value.operationIds, original.value.operationIds);
    const left = normalizeScalar(field, draft.value[field]);
    const right = normalizeScalar(field, (original.value as unknown as Record<string, unknown>)[field]);
    if (field === 'price') return !sameDecimalValue(left as string | null, right as string | null);
    return left !== right;
  }

  function buildCreatePayload(): ProcessOutsourceAddDTO {
    const payload: Record<string, unknown> = {};
    for (const field of SCALAR_FIELDS) {
      if (field === 'specialProcessType' && !isSpecialBusiness.value) continue;
      if (field === 'sendType' && isFabricType.value) {
        if (canView('sendType') && canEdit('sendType')) payload.sendType = PROCESS_OUTSOURCE_SEND_TYPE_ENUM.FABRIC.value;
        continue;
      }
      if (!isWritableField(field)) continue;
      const val = normalizeScalar(field, draft.value[field]);
      if (val !== null && val !== undefined) payload[field] = val;
    }
    if (isWritableField('groupIds')) {
      const ids = dedupeIds(draft.value.groupIds);
      if (ids.length) payload.groupIds = ids;
    }
    if (isWritableField('operationIds')) {
      const ids = dedupeIds(draft.value.operationIds);
      if (ids.length) payload.operationIds = ids;
    }
    return payload as ProcessOutsourceAddDTO;
  }

  function buildUpdatePayload(): { payload: ProcessOutsourceUpdateDTO; hasChange: boolean } {
    const base = original.value!;
    const payload: Record<string, unknown> = { id: base.id, version: base.version };
    let hasChange = false;
    for (const field of SCALAR_FIELDS) {
      if (field === 'outsourceType' || !isWritableField(field)) continue;
      if (field === 'specialProcessType' && !isSpecialBusiness.value) {
        if (base.specialProcessType !== null && base.specialProcessType !== undefined) {
          payload.specialProcessType = null;
          hasChange = true;
        }
        continue;
      }
      if (isFieldChanged(field)) {
        payload[field] = normalizeScalar(field, draft.value[field]);
        hasChange = true;
      }
    }
    if (isWritableField('groupIds') && isFieldChanged('groupIds')) {
      payload.groupIds = dedupeIds(draft.value.groupIds);
      hasChange = true;
    }
    if (isWritableField('operationIds') && isFieldChanged('operationIds')) {
      payload.operationIds = dedupeIds(draft.value.operationIds);
      hasChange = true;
    }
    return { payload: payload as unknown as ProcessOutsourceUpdateDTO, hasChange };
  }

  const isPanelDirty = computed(() => mainDirty.value || (open.value && extra.dirty.value));
  const mainDirty = computed(() => {
    if (!open.value || loadFailed.value || loadingDetail.value) return false;
    if (!original.value) {
      return Boolean(
        draft.value.code?.trim() ||
          draft.value.name?.trim() ||
          draft.value.price?.trim() ||
          draft.value.remark?.trim() ||
          draft.value.factoryTypeId ||
          draft.value.businessType !== undefined && draft.value.businessType !== null ||
          (draft.value.groupIds?.length ?? 0) > 0 ||
          (draft.value.operationIds?.length ?? 0) > 0
      );
    }
    return ALL_FIELDS.some((field) => field !== 'outsourceType' && isWritableField(field) && isFieldChanged(field));
  });

  async function showCreate(outsourceType: number) {
    if (saving.value) return;
    if (!canCreatePerm.value) {
      message.warning('无外发工序新建权限');
      return;
    }
    const missing: string[] = [];
    if (!canView('outsourceType') || !canEdit('outsourceType')) missing.push('加工类型');
    if (!canView('name') || !canEdit('name')) missing.push('名称');
    if (outsourceType === PROCESS_OUTSOURCE_TYPE_ENUM.OUTSOURCE.value && (!canView('sendType') || !canEdit('sendType'))) {
      missing.push('交接点');
    }
    if (missing.length) {
      message.warning(`缺少必填字段「${missing.join('、')}」的修改权限，无法新建外发工序`);
      return;
    }
    const seq = ++openSeq;
    const session = captureSession();
    savedNotice.value = '';
    blocked.value = '';
    loadFailed.value = false;
    original.value = null;
    groupsTouched.value = false;
    operationsTouched.value = false;
    disabledOpItems.value = [];

    const next: OutsourceFormDraft = {
      outsourceType,
      groupIds: [],
      operationIds: [],
    };
    if (outsourceType === PROCESS_OUTSOURCE_TYPE_ENUM.FABRIC.value) {
      next.sendType = PROCESS_OUTSOURCE_SEND_TYPE_ENUM.FABRIC.value;
    } else if (outsourceType === PROCESS_OUTSOURCE_TYPE_ENUM.CUT_PIECE.value && canView('sendType') && canEdit('sendType')) {
      next.sendType = PROCESS_OUTSOURCE_SEND_TYPE_ENUM.CUT_PIECE.value;
    }
    for (const def of SWITCH_DEFS) {
      if (canView(def.field) && canEdit(def.field)) {
        next[def.field] = def.defaultValue;
      }
    }
    draft.value = next;
    open.value = true;
    await extra.load(undefined, undefined);
    if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
    await nextTick();
    panelRef.value?.resetChanges?.();
  }

  function hydrateFromDetail(detail: ProcessOutsourceVO) {
    groupsTouched.value = false;
    operationsTouched.value = false;
    original.value = detail;
    const opItems = Array.isArray(detail.operationItems) ? detail.operationItems : [];
    disabledOpItems.value = opItems.filter((item) => item.status === PROCESS_ENABLE_STATUS_ENUM.DISABLED.value);
    draft.value = {
      outsourceType: detail.outsourceType ?? null,
      code: detail.code ?? null,
      name: detail.name ?? null,
      factoryTypeId: detail.factoryTypeId ?? null,
      sendType: detail.sendType ?? null,
      price: detail.price ?? null,
      businessType: detail.businessType ?? null,
      specialProcessType: detail.specialProcessType ?? null,
      groupIds: dedupeIds(detail.groupIds),
      operationIds: dedupeIds(detail.operationIds),
      status: detail.status ?? null,
      isOutsourceCut: detail.isOutsourceCut ?? null,
      isWholeSew: detail.isWholeSew ?? null,
      isWholeOutsource: detail.isWholeOutsource ?? null,
      backBySecondCard: detail.backBySecondCard ?? null,
      isOutsourcingIn: detail.isOutsourcingIn ?? null,
      isScanInFilter: detail.isScanInFilter ?? null,
      defaultQuote: detail.defaultQuote ?? null,
      defaultItemQuote: detail.defaultItemQuote ?? null,
      defaultOrderQuote: detail.defaultOrderQuote ?? null,
      remark: detail.remark ?? null,
    };
  }

  async function showDetail(id: Id) {
    if (saving.value || !userStore.permissionsReady || !userStore.hasPermission('process:outsource:query')) return;
    const seq = ++openSeq;
    logRequestSeq += 1;
    const session = captureSession();
    savedNotice.value = '';
    blocked.value = '';
    loadFailed.value = false;
    groupsTouched.value = false;
    operationsTouched.value = false;
    open.value = true;
    loadingDetail.value = true;
    try {
      const res = await processOutsourceApi.queryDetail(id);
      if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
      if (!userStore.hasPermission('process:outsource:query') || res.data?.id !== id || !Number.isSafeInteger(res.data.version)) {
        loadFailed.value = true;
        return;
      }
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

  const { handleSave, savedNotice } = useProcessArchiveSave({
    title: '外发工序',
    permission: 'process:outsource',
    open,
    saving,
    blocked,
    loadingDetail,
    loadFailed,
    formReadonly,
    original,
    mainDirty,
    extra,
    formRef,
    panelRef,
    generation: () => openSeq,
    close,
    clearRecord: () => {
      original.value = null;
      draft.value = {};
      disabledOpItems.value = [];
    },
    create: () => processOutsourceApi.create(extra.attach(buildCreatePayload())),
    buildUpdatePayload,
    update: processOutsourceApi.update,
    read: processOutsourceApi.queryDetail,
    hydrate: hydrateFromDetail,
    reload: (id) => emit('reloadList', id),
  });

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
    const res: ResponseModel<PageResultModel<ProcessOutsourceLogVO>> = await processOutsourceApi.queryLogs(targetId, {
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
    groupsTouched.value = false;
    operationsTouched.value = false;
    disabledOpItems.value = [];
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
    handleOutsourceTypeChange,
    handleBusinessTypeChange,
    handleGroupIdsChange,
    handleOperationIdsChange,
    handleRemoveDisabledOp,
    handleQueryLogs,
    openLogPanel,
    requestClose,
    close,
  });

  const operationHistory = useArchiveOptions({
    source: 'processOperation', label: '停用工序', slot: 'disabledOperation', view: 'detail',
    enabled: () => open.value && !loadingDetail.value && !loadFailed.value && !savedNotice.value &&
      userStore.hasPermission('process:outsource:query') && canView('operationIds') && canQueryOperation.value &&
      (userStore.canViewField('processOperation', 'code') || userStore.canViewField('processOperation', 'name')),
    selected: () => disabledOpItems.value.map((item) => item.id),
    options: () => [],
  });
</script>

<style scoped lang="less">
  @import '../form-sections.less';
  .disabled-ref-tags {
    margin-top: 6px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .disabled-ref-label {
    font-size: 12px;
    color: var(--di-secondary);
  }
  .readonly-field-box {
    min-height: 32px;
    padding: 4px 11px;
    border: 1px solid var(--di-line, #d9d9d9);
    border-radius: 6px;
    color: var(--di-secondary);
    background: var(--di-canvas, #fafafa);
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
