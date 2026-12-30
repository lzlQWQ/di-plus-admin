<!--
  * 部位档案新建与详情编辑面板（15 项开放字段含四语种、可选默认工序与只读变更记录）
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
    :title="savedNotice ? '部位档案' : panelTitle"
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
        <a-alert v-if="loadFailed" type="error" show-icon message="部位档案详情加载失败，请关闭重试或刷新列表" />

        <a-form
          v-if="open && !loadFailed && !savedNotice"
          ref="formRef"
          :model="draft"
          layout="vertical"
          :disabled="saving || formReadonly || !!blocked"
        >
          <!-- 板块一：基本资料 -->
          <div class="form-section-card">
            <div class="form-section-title">基础信息与层级归属</div>
            <a-row :gutter="16">
              <a-col v-if="canView('partType')" :xs="24" :md="12">
                <a-form-item label="部位类型" name="partType" :rules="partTypeRules">
                  <EnumSelect
                    :value="draft.partType ?? undefined"
                    enum-name="PROCESS_PART_TYPE_ENUM"
                    :options="PROCESS_PART_TYPE_OPTIONS"
                    :disabled="isPartTypeDisabled || saving"
                    placeholder="请选择部位类型"
                    @update:value="draft.partType = $event ?? null"
                  />
                  <p v-if="partTypeReadonlyTip" class="field-readonly-tip">{{ partTypeReadonlyTip }}</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('parentId')" :xs="24" :md="12">
                <a-form-item label="上级部位" name="parentId">
                  <a-tree-select
                    v-model:value="draft.parentId"
                    :tree-data="parentTreeOptions"
                    v-bind="treeScrollProps(parentTreeOptions)"
                    :disabled="isParentDisabled || saving"
                    tree-default-expand-all
                    show-search
                    tree-node-filter-prop="title"
                    placeholder="不选择则为顶级部位"
                    style="width: 100%"
                    @dropdown-visible-change="parentHint.dropdown"
                  >
                    <template #title="{ title, value }">{{ title }}<ReferenceLabel :detail="parentHint.text(value)" /></template>
                  </a-tree-select>
                  <ReferenceLabel :detail="parentHint.selection()" />
                  <p v-if="showNoEditTip('parentId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('code')" :xs="24" :md="12">
                <a-form-item label="部位编码" name="code" :rules="codeRules">
                  <a-input
                    v-model:value="draft.code"
                    :disabled="isCodeDisabled || saving"
                    :maxlength="64"
                    allow-clear
                    :placeholder="original ? '请输入部位编码' : '留空由系统自动生成 PT 编号，也可输入旧编码'"
                  />
                  <p v-if="codeReadonlyTip" class="field-readonly-tip">{{ codeReadonlyTip }}</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('shortCode')" :xs="24" :md="12">
                <a-form-item label="编码简称" name="shortCode">
                  <a-input v-model:value="draft.shortCode" :disabled="isFieldReadonly('shortCode') || saving" :maxlength="30" allow-clear />
                  <p v-if="showNoEditTip('shortCode')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('name')" :xs="24" :md="12">
                <a-form-item label="部位名称" name="name" :rules="nameRules">
                  <a-input v-model:value="draft.name" :disabled="isFieldReadonly('name') || saving" :maxlength="100" allow-clear placeholder="请输入部位名称" />
                  <p v-if="showNoEditTip('name')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('defaultOperationId')" :xs="24" :md="12">
                <a-form-item label="默认工序（仅作推荐，不改写工序关联部位）" name="defaultOperationId">
                  <CommonSelect
                    v-if="canQueryOperation"
                    type="processOperation"
                    :params="{ onlyEnabled: true }"
                    :value="draft.defaultOperationId"
                    :disabled="isFieldReadonly('defaultOperationId') || saving"
                    placeholder="请选择默认工序"
                    @update:value="handleDefaultOpChange"
                  />
                  <div v-else class="readonly-field-box">{{ original?.defaultOperationName || '—' }}</div>
                  <p v-if="isDisabledDefaultOp" class="field-hint">
                    当前已选默认工序「{{ original?.defaultOperationName || original?.defaultOperationCode || '历史工序' }}」已停用，保留原关联或重新选择启用工序。
                  </p>
                  <p v-if="showNoEditTip('defaultOperationId')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('partIdentification')" :xs="24" :md="8">
                <a-form-item label="部位标识" name="partIdentification">
                  <EnumSelect
                    :value="draft.partIdentification ?? undefined"
                    enum-name="PROCESS_PART_IDENTIFICATION_ENUM"
                    :options="PROCESS_PART_IDENTIFICATION_OPTIONS"
                    :disabled="isFieldReadonly('partIdentification') || saving"
                    placeholder="请选择部位标识"
                    @update:value="draft.partIdentification = $event ?? null"
                  />
                  <p v-if="showNoEditTip('partIdentification')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>

              <a-col v-if="canView('isAccessoryBomPart')" :xs="24" :md="8">
                <a-form-item label="是否为辅料BOM默认部位" name="isAccessoryBomPart">
                  <a-switch
                    :checked="draft.isAccessoryBomPart === 1"
                    :disabled="isFieldReadonly('isAccessoryBomPart') || saving"
                    @change="draft.isAccessoryBomPart = $event ? 1 : 0"
                  />
                  <p v-if="showNoEditTip('isAccessoryBomPart')" class="field-readonly-tip">【无修改权限】</p>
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
                    placeholder="留空自动追加末尾"
                    style="width: 100%"
                  />
                  <p v-if="showNoEditTip('sortOrder')" class="field-readonly-tip">【无修改权限】</p>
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
                  <a-input v-model:value="draft.nameEn" :disabled="isFieldReadonly('nameEn') || saving" :maxlength="200" allow-clear />
                  <p v-if="showNoEditTip('nameEn')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('nameTw')" :xs="24" :md="12">
                <a-form-item label="繁体名称" name="nameTw">
                  <a-input v-model:value="draft.nameTw" :disabled="isFieldReadonly('nameTw') || saving" :maxlength="200" allow-clear />
                  <p v-if="showNoEditTip('nameTw')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('nameVi')" :xs="24" :md="12">
                <a-form-item label="越南名称" name="nameVi">
                  <a-input v-model:value="draft.nameVi" :disabled="isFieldReadonly('nameVi') || saving" :maxlength="200" allow-clear />
                  <p v-if="showNoEditTip('nameVi')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
              <a-col v-if="canView('nameJa')" :xs="24" :md="12">
                <a-form-item label="日本名称" name="nameJa">
                  <a-input v-model:value="draft.nameJa" :disabled="isFieldReadonly('nameJa') || saving" :maxlength="200" allow-clear />
                  <p v-if="showNoEditTip('nameJa')" class="field-readonly-tip">【无修改权限】</p>
                </a-form-item>
              </a-col>
            </a-row>
          </div>
          <InlineFields :unsaved="isPanelDirty" v-if="!loadingDetail && !loadFailed" :disabled="formReadonly || saving || !!blocked" />
        </a-form>

        <ArchiveSummary v-if="open && !loadFailed && original && summaryFields.length" :fields="summaryFields" />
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
      :business-type="DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.PROCESS_PART.value"
      :query-page="handleQueryLogs"
    />
  </RecordPanel>
</template>

<script setup lang="ts">
  import { treeOptionIds, useArchiveOptions } from '/@/components/business/basic/archive-reference';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { treeScrollProps } from '/@/utils/tree-select';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
  import type { FormInstance, Rule } from 'ant-design-vue/es/form';
  import { message } from 'ant-design-vue';
  import { HistoryOutlined } from '@ant-design/icons-vue';
  import type { PageResultModel } from '/@/api/base-model/page-result-model';
  import type { ResponseModel } from '/@/api/base-model/response-model';
  import { processPartApi } from '/@/api/business/process/part/part-api';
  import type {
    ProcessPartAddDTO,
    ProcessPartLogVO,
    ProcessPartUpdateDTO,
    ProcessPartVO,
  } from '/@/api/business/process/part/part-model';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import DataChangeLog from '/@/components/support/data-change-log/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import {
    PROCESS_ENABLE_STATUS_ENUM,
    PROCESS_PART_IDENTIFICATION_OPTIONS,
    PROCESS_PART_TYPE_OPTIONS,
  } from '/@/constants/business/process/process-const';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useProcessArchiveSave } from '/@/views/business/process/archive-save';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  defineOptions({ name: 'ProcessPartForm' });

  const props = defineProps<{
    navigation?: RecordNavigation;
    sameTypeTree: ProcessPartVO[];
  }>();

  const emit = defineEmits<{ reloadList: [id?: Id] }>();

  const RESOURCE = 'processPart';
  const userStore = useUserStore();

  type PartEditableField =
    | 'partType'
    | 'parentId'
    | 'code'
    | 'shortCode'
    | 'name'
    | 'nameEn'
    | 'nameTw'
    | 'nameVi'
    | 'nameJa'
    | 'defaultOperationId'
    | 'isAccessoryBomPart'
    | 'partIdentification'
    | 'sortOrder'
    | 'remark';

  const EDITABLE_FIELDS: PartEditableField[] = [
    'partType',
    'parentId',
    'code',
    'shortCode',
    'name',
    'nameEn',
    'nameTw',
    'nameVi',
    'nameJa',
    'defaultOperationId',
    'isAccessoryBomPart',
    'partIdentification',
    'sortOrder',
    'remark',
  ];

  const INT_FIELDS = new Set<PartEditableField>(['partType', 'isAccessoryBomPart', 'partIdentification', 'sortOrder']);

  const CHANGE_LABELS: Record<string, string> = {
    partType: '部位类型',
    parentId: '上级部位',
    code: '部位编码',
    shortCode: '编码简称',
    name: '部位名称',
    nameEn: '英文名称',
    nameTw: '繁体名称',
    nameVi: '越南名称',
    nameJa: '日本名称',
    defaultOperationId: '默认工序',
    isAccessoryBomPart: '是否为辅料BOM默认部位',
    partIdentification: '部位标识',
    sortOrder: '排序号',
    remark: '备注',
  };

  interface PartFormDraft {
    partType?: number | null;
    parentId?: Id | null;
    code?: string | null;
    shortCode?: string | null;
    name?: string | null;
    nameEn?: string | null;
    nameTw?: string | null;
    nameVi?: string | null;
    nameJa?: string | null;
    defaultOperationId?: Id | null;
    isAccessoryBomPart?: number | null;
    partIdentification?: number | null;
    sortOrder?: number | null;
    remark?: string | null;
  }

  const panelRef = ref<InstanceType<typeof RecordPanel>>();
  const formRef = ref<FormInstance>();
  const open = ref(false);
  const loadingDetail = ref(false);
  const loadFailed = ref(false);
  const saving = ref(false);
  const blocked = ref('');
  const extra = useInlineFields('processPart');
  const original = ref<ProcessPartVO | null>(null);
  const draft = ref<PartFormDraft>({});
  const logPanelOpen = ref(false);
  const defaultOpTouched = ref(false);

  let mounted = true;
  let openSeq = 0;
  let logRequestSeq = 0;

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canCreatePerm = computed(() => userStore.hasPermission('process:part:create'));
  const canUpdatePerm = computed(() => userStore.hasPermission('process:part:update'));
  const canMovePerm = computed(() => userStore.hasPermission('process:part:move'));
  const canQueryLogs = computed(() => userStore.hasPermission('process:part:logQuery'));
  const canQueryOperation = computed(() => userStore.hasPermission('process:operation:query'));

  const savedId = computed(() => original.value?.id);
  const hasVisibleIntlField = computed(() => ['nameEn', 'nameTw', 'nameVi', 'nameJa'].some((f) => canView(f)));
  const isDisabledDefaultOp = computed(
    () => Boolean(original.value?.defaultOperationId && original.value?.defaultOperationStatus === PROCESS_ENABLE_STATUS_ENUM.DISABLED.value)
  );

  function isWritableField(field: PartEditableField): boolean {
    if (original.value && !canUpdatePerm.value) return false;
    if (!original.value && !canCreatePerm.value) return false;
    if (!canView(field) || !canEdit(field)) return false;
    if (field === 'partType' && original.value) return false;
    if (field === 'parentId' && original.value && !canMovePerm.value) return false;
    if (field === 'defaultOperationId' && !canQueryOperation.value) return false;
    return true;
  }

  const canSubmit = computed(() => (!!original.value && canUpdatePerm.value && extra.writable.value) || EDITABLE_FIELDS.some((field) => isWritableField(field)));
  const formReadonly = computed(() => !canSubmit.value);

  function isFieldReadonly(field: PartEditableField): boolean {
    return formReadonly.value || !isWritableField(field);
  }

  function showNoEditTip(field: PartEditableField): boolean {
    return canView(field) && !canEdit(field);
  }

  // 部位类型新建态锁定与左侧当前页签一致（防止误选跨类型上级节点），编辑态永久锁定
  const isPartTypeDisabled = computed(() => true);
  const partTypeReadonlyTip = computed(() => {
    if (!canView('partType')) return '';
    if (!canEdit('partType')) return '【无修改权限】';
    if (original.value) return '部位类型保存后不可变更';
    return '与左侧所选部位类型保持一致';
  });

  const isParentDisabled = computed(() => isFieldReadonly('parentId'));
  const isCodeDisabled = computed(() => isFieldReadonly('code'));
  const codeReadonlyTip = computed(() => {
    if (!canView('code')) return '';
    if (!canEdit('code')) return '【无修改权限】';
    return '';
  });

  const partTypeRules = computed<Rule[]>(() => (isPartTypeDisabled.value ? [] : [{ required: true, message: '请选择部位类型' }]));
  const codeRules = computed<Rule[]>(() =>
    !original.value || isCodeDisabled.value ? [] : [{ required: true, whitespace: true, message: '请输入部位编码' }]
  );
  const nameRules = computed<Rule[]>(() =>
    isFieldReadonly('name') ? [] : [{ required: true, whitespace: true, message: '请输入部位名称' }]
  );

  interface ParentTreeOption {
    value: Id;
    title: string;
    disabled?: boolean;
    children?: ParentTreeOption[];
  }

  function collectDescendantIds(nodes: ProcessPartVO[], targetId: Id, acc: Set<Id>) {
    for (const node of nodes) {
      if (node.id === targetId) {
        const mark = (cur: ProcessPartVO) => {
          acc.add(cur.id);
          cur.children?.forEach(mark);
        };
        mark(node);
        return;
      }
      if (node.children?.length) collectDescendantIds(node.children, targetId, acc);
    }
  }

  const parentTreeOptions = computed<ParentTreeOption[]>(() => {
    const exclude = new Set<Id>();
    if (original.value) collectDescendantIds(props.sameTypeTree, original.value.id, exclude);
    const convert = (nodes: ProcessPartVO[]): ParentTreeOption[] =>
      nodes.map((node) => ({
        value: node.id,
        title: [canView('code') ? node.code : '', canView('name') ? node.name : ''].filter(Boolean).join(' · ') || '未命名部位',
        disabled: exclude.has(node.id),
        children: node.children?.length ? convert(node.children) : undefined,
      }));
    return [{ value: '0', title: '顶级部位' }, ...convert(props.sameTypeTree)];
  });

  const panelTitle = computed(() => {
    if (!original.value) return '新建部位档案';
    const label = [canView('code') ? original.value.code : '', canView('name') ? original.value.name : ''].filter(Boolean).join(' · ');
    return label ? `部位详情 - ${label}` : '部位详情';
  });

  const logPanelTitle = computed(() => `${panelTitle.value} - 变更记录`);

  const summaryFields = computed(() => {
    const rec = original.value;
    if (!rec) return [];
    const items: Array<{ key: string; title: string; text: string }> = [];
    if (canView('status')) {
      const text =
        rec.status === PROCESS_ENABLE_STATUS_ENUM.ENABLED.value
          ? PROCESS_ENABLE_STATUS_ENUM.ENABLED.desc
          : rec.status === PROCESS_ENABLE_STATUS_ENUM.DISABLED.value
            ? PROCESS_ENABLE_STATUS_ENUM.DISABLED.desc
            : '—';
      items.push({ key: 'status', title: '启用状态', text });
    }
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

  function handleDefaultOpChange(val: Id | Id[] | undefined) {
    defaultOpTouched.value = true;
    draft.value.defaultOperationId = typeof val === 'string' ? val : null;
  }

  function normalizeFieldValue(field: PartEditableField, raw: unknown): unknown {
    if (INT_FIELDS.has(field)) {
      if (raw === null || raw === undefined || raw === '') return null;
      const num = Number(raw);
      return Number.isFinite(num) ? Math.trunc(num) : null;
    }
    if (field === 'parentId') return raw ? String(raw) : '0';
    if (field === 'defaultOperationId') return raw ? String(raw) : null;
    if (raw === null || raw === undefined) return null;
    const text = String(raw).trim();
    return text === '' ? null : text;
  }

  function isFieldChanged(field: PartEditableField): boolean {
    if (!original.value) return true;
    if (field === 'defaultOperationId' && !defaultOpTouched.value) return false;
    const left = normalizeFieldValue(field, draft.value[field]);
    const right = normalizeFieldValue(field, (original.value as unknown as Record<string, unknown>)[field]);
    return left !== right;
  }

  function buildCreatePayload(): ProcessPartAddDTO {
    const payload: Record<string, unknown> = {};
    for (const field of EDITABLE_FIELDS) {
      if (!isWritableField(field)) continue;
      const val = normalizeFieldValue(field, draft.value[field]);
      if (val !== null && val !== undefined) payload[field] = val;
    }
    return payload as ProcessPartAddDTO;
  }

  function buildUpdatePayload(): { payload: ProcessPartUpdateDTO; hasChange: boolean } {
    const base = original.value!;
    const payload: Record<string, unknown> = { id: base.id, version: base.version };
    let hasChange = false;
    for (const field of EDITABLE_FIELDS) {
      if (field === 'partType' || !isWritableField(field)) continue;
      if (isFieldChanged(field)) {
        payload[field] = normalizeFieldValue(field, draft.value[field]);
        hasChange = true;
      }
    }
    return { payload: payload as unknown as ProcessPartUpdateDTO, hasChange };
  }

  const isPanelDirty = computed(() => mainDirty.value || (open.value && extra.dirty.value));
  const mainDirty = computed(() => {
    if (!open.value || loadFailed.value || loadingDetail.value) return false;
    if (!original.value) {
      return Boolean(
        draft.value.code?.trim() ||
          draft.value.shortCode?.trim() ||
          draft.value.name?.trim() ||
          draft.value.remark?.trim() ||
          draft.value.defaultOperationId ||
          draft.value.isAccessoryBomPart === 1 ||
          draft.value.partIdentification !== undefined && draft.value.partIdentification !== null
      );
    }
    return EDITABLE_FIELDS.some((field) => field !== 'partType' && isWritableField(field) && isFieldChanged(field));
  });

  async function showCreate(partType: number, parentId: Id = '0') {
    if (saving.value) return;
    if (!canCreatePerm.value) {
      message.warning('无部位档案新建权限');
      return;
    }
    const missing: string[] = [];
    if (!canView('partType') || !canEdit('partType')) missing.push('部位类型');
    if (!canView('name') || !canEdit('name')) missing.push('部位名称');
    if (missing.length) {
      message.warning(`缺少必填字段「${missing.join('、')}」的修改权限，无法新建部位档案`);
      return;
    }
    const seq = ++openSeq;
    const session = captureSession();
    savedNotice.value = '';
    blocked.value = '';
    loadFailed.value = false;
    original.value = null;
    defaultOpTouched.value = false;
    draft.value = {
      partType,
      parentId: canView('parentId') && canEdit('parentId') ? parentId : undefined,
      isAccessoryBomPart: canView('isAccessoryBomPart') && canEdit('isAccessoryBomPart') ? 0 : undefined,
    };
    open.value = true;
    await extra.load(undefined, undefined);
    if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
    await nextTick();
    panelRef.value?.resetChanges?.();
  }

  function hydrateFromDetail(detail: ProcessPartVO) {
    defaultOpTouched.value = false;
    original.value = detail;
    draft.value = {
      partType: detail.partType ?? null,
      parentId: detail.parentId ?? '0',
      code: detail.code ?? null,
      shortCode: detail.shortCode ?? null,
      name: detail.name ?? null,
      nameEn: detail.nameEn ?? null,
      nameTw: detail.nameTw ?? null,
      nameVi: detail.nameVi ?? null,
      nameJa: detail.nameJa ?? null,
      defaultOperationId: detail.defaultOperationId ?? null,
      isAccessoryBomPart: detail.isAccessoryBomPart ?? null,
      partIdentification: detail.partIdentification ?? null,
      sortOrder: detail.sortOrder ?? null,
      remark: detail.remark ?? null,
    };
  }

  async function showDetail(id: Id) {
    if (saving.value || !userStore.permissionsReady || !userStore.hasPermission('process:part:query')) return;
    const seq = ++openSeq;
    logRequestSeq += 1;
    const session = captureSession();
    savedNotice.value = '';
    blocked.value = '';
    loadFailed.value = false;
    defaultOpTouched.value = false;
    open.value = true;
    loadingDetail.value = true;
    try {
      const res = await processPartApi.queryDetail(id);
      if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
      if (!userStore.hasPermission('process:part:query') || res.data?.id !== id || !Number.isSafeInteger(res.data.version)) {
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
    title: '部位档案',
    permission: 'process:part',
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
    },
    create: () => processPartApi.create(extra.attach(buildCreatePayload())),
    buildUpdatePayload,
    update: processPartApi.update,
    read: processPartApi.queryDetail,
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
    const res: ResponseModel<PageResultModel<ProcessPartLogVO>> = await processPartApi.queryLogs(targetId, {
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
    defaultOpTouched.value = false;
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

  const parentHint = useArchiveOptions({
    source: 'processPart', label: '上级部位', slot: 'parentPart', view: 'detail',
    enabled: () => open.value && !loadingDetail.value && !loadFailed.value && !savedNotice.value &&
      userStore.hasPermission('process:part:query') && canView('parentId') && (canView('name') || canView('code')),
    selected: () => draft.value.parentId,
    options: () => treeOptionIds(parentTreeOptions.value),
  });
</script>

<style scoped lang="less">
  @import '../form-sections.less';
  .field-hint {
    margin: 4px 0 0;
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
