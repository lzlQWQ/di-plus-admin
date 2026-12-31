<!--
  * 工序分类新建与详情编辑面板（10 项开放字段、关联部门/款号/款号分类及变更记录）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <RecordPanel
    ref="panelRef"
    :dialog-width="760"
    :open="open"
    :draft="trackedDraft"
    :change-labels="CHANGE_LABELS"
    :tracking-ready="open && !loadingDetail"
    :save-changes="canSubmit && !blocked && !savedNotice ? handleSave : undefined"
    :title="savedNotice ? '工序分类' : panelTitle"
    :dirty="!savedNotice && isPanelDirty"
    :busy="saving || loadingDetail"
    @close="close"
  >
    <template v-if="savedId && canQueryLogs" #extra>
      <a-button :disabled="saving" @click="logPanelOpen = true">
        <template #icon><HistoryOutlined /></template>
        变更记录
      </a-button>
    </template>

    <a-spin :spinning="loadingDetail">
      <div class="category-form-body">
        <a-alert v-if="blocked || savedNotice" type="warning" show-icon :message="savedNotice || blocked" />
        <a-alert v-if="loadFailed" type="error" show-icon message="工序分类详情加载失败，请关闭重试" />

        <a-form
          v-if="open && !loadFailed && !savedNotice"
          ref="formRef"
          :model="draft"
          layout="vertical"
          :disabled="saving || formReadonly || !!blocked"
        >
          <a-row :gutter="16">
            <a-col v-if="canView('parentId')" :xs="24" :md="12">
              <a-form-item label="上级分类" name="parentId">
                <a-tree-select
                  v-model:value="draft.parentId"
                  :tree-data="parentTreeOptions"
                  v-bind="treeScrollProps(parentTreeOptions)"
                  :disabled="isParentDisabled || saving"
                  tree-default-expand-all
                  show-search
                  tree-node-filter-prop="title"
                  placeholder="不选择则为顶级分类"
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
              <a-form-item label="编码" name="code" :rules="codeRules">
                <a-input
                  v-model:value="draft.code"
                  :disabled="isCodeDisabled || saving"
                  :maxlength="64"
                  allow-clear
                  :placeholder="original ? '请输入分类编码' : '留空由系统自动生成 PC 编号，也可输入旧编码'"
                />
                <p v-if="codeReadonlyTip" class="field-readonly-tip">{{ codeReadonlyTip }}</p>
              </a-form-item>
            </a-col>

            <a-col v-if="canView('name')" :xs="24" :md="12">
              <a-form-item label="名称" name="name" :rules="nameRules">
                <a-input v-model:value="draft.name" :disabled="isFieldReadonly('name') || saving" :maxlength="100" allow-clear placeholder="请输入分类名称" />
                <p v-if="showNoEditTip('name')" class="field-readonly-tip">【无修改权限】</p>
              </a-form-item>
            </a-col>

            <a-col v-if="canView('sortOrder')" :xs="24" :md="12">
              <a-form-item label="排序号" name="sortOrder">
                <a-input-number
                  v-model:value="draft.sortOrder"
                  :disabled="isFieldReadonly('sortOrder') || saving"
                  :min="0"
                  :max="2147483647"
                  :precision="0"
                  placeholder="留空自动追加到同级末尾"
                  style="width: 100%"
                />
                <p v-if="showNoEditTip('sortOrder')" class="field-readonly-tip">【无修改权限】</p>
              </a-form-item>
            </a-col>

            <a-col v-if="canView('isSampleIe')" :xs="24" :md="12">
              <a-form-item label="是否样衣工序" name="isSampleIe">
                <a-switch
                  :checked="draft.isSampleIe === 1"
                  :disabled="isFieldReadonly('isSampleIe') || saving"
                  @change="draft.isSampleIe = $event ? 1 : 0"
                />
                <p v-if="showNoEditTip('isSampleIe')" class="field-readonly-tip">【无修改权限】</p>
              </a-form-item>
            </a-col>

            <a-col v-if="canView('isSampleAddIe')" :xs="24" :md="12">
              <a-form-item label="是否样衣额外工序" name="isSampleAddIe">
                <a-switch
                  :checked="draft.isSampleAddIe === 1"
                  :disabled="isFieldReadonly('isSampleAddIe') || saving"
                  @change="draft.isSampleAddIe = $event ? 1 : 0"
                />
                <p v-if="showNoEditTip('isSampleAddIe')" class="field-readonly-tip">【无修改权限】</p>
              </a-form-item>
            </a-col>

            <a-col v-if="canView('departmentIds')" :xs="24">
              <a-form-item label="关联部门" name="departmentIds">
                <DepartmentTreeSelect
                  v-if="canQueryDept"
                  :value="draft.departmentIds ?? []"
                  multiple
                  source="options"
                  :disabled="isFieldReadonly('departmentIds') || saving"
                  placeholder="请选择关联部门"
                  @update:value="handleDepartmentChange"
                />
                <div v-else class="readonly-relation-text">{{ formatNames(original?.departmentNames) }}</div>
                <p v-if="showNoEditTip('departmentIds')" class="field-readonly-tip">【无修改权限】</p>
              </a-form-item>
            </a-col>

            <a-col v-if="canView('itemCategoryIds')" :xs="24">
              <a-form-item label="关联款号分类" name="itemCategoryIds">
                <CommonSelect
                  v-if="canQueryProductCategory"
                  type="productCategory"
                  multiple
                  :value="draft.itemCategoryIds ?? []"
                  :disabled="isFieldReadonly('itemCategoryIds') || saving"
                  placeholder="请选择关联款号分类"
                  @update:value="handleItemCategoryChange"
                />
                <div v-else class="readonly-relation-text">{{ formatNames(original?.itemCategoryNames) }}</div>
                <p v-if="showNoEditTip('itemCategoryIds')" class="field-readonly-tip">【无修改权限】</p>
              </a-form-item>
            </a-col>

            <a-col v-if="canView('itemIds')" :xs="24">
              <a-form-item label="关联款号（单款号仅可归属一个工序分类）" name="itemIds">
                <a-select
                  v-if="canQueryProductItem"
                  mode="multiple"
                  allow-clear
                  show-search
                  :filter-option="false"
                  :loading="loadingItems"
                  :options="itemSelectOptions"
                  :value="draft.itemIds ?? []"
                  :disabled="isFieldReadonly('itemIds') || saving"
                  placeholder="输入编码或名称检索关联款号"
                  style="width: 100%"
                  @search="handleSearchItems"
                  @change="handleItemIdsChange"
                  @dropdown-visible-change="itemHint.dropdown"
                >
                  <template #option="{ label, value }">{{ label }}<ReferenceLabel :detail="itemHint.text(value)" /></template>
                </a-select>
                <div v-else class="readonly-relation-text">{{ formatNames(original?.itemNames) }}</div>
                <ReferenceLabel :detail="itemHint.selection()" />
                <p v-if="showNoEditTip('itemIds')" class="field-readonly-tip">【无修改权限】</p>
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
          <InlineFields :unsaved="isPanelDirty" v-if="!loadingDetail && !loadFailed" :disabled="formReadonly || saving || !!blocked" />
        </a-form>

        <ArchiveSummary v-if="open && !loadFailed && original && auditFields.length" :fields="auditFields" />
      </div>
    </a-spin>

    <template #footer="{ close: closePanel }">
      <div class="category-form-footer">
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

  <RecordPanel v-model:open="logPanelOpen" title="工序分类 - 变更记录" :dirty="false">
    <DataChangeLog
      v-if="logPanelOpen && savedId && canQueryLogs"
      :target-data-id="savedId"
      :business-type="DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.PROCESS_CATEGORY.value"
      :query-page="handleQueryLogs"
    />
  </RecordPanel>
</template>

<script setup lang="ts">
  import { canQueryItem, canReadItem, itemStageAccess } from '/@/api/business/product/item/item-stage';
  import { treeOptionIds, useArchiveOptions } from '/@/components/business/basic/archive-reference';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { treeScrollProps } from '/@/utils/tree-select';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import type { FormInstance, Rule } from 'ant-design-vue/es/form';
  import { message } from 'ant-design-vue';
  import { HistoryOutlined } from '@ant-design/icons-vue';
  import type { PageResultModel } from '/@/api/base-model/page-result-model';
  import type { ResponseModel } from '/@/api/base-model/response-model';
  import { processCategoryApi } from '/@/api/business/process/operation/operation-api';
  import type {
    ProcessCategoryAddDTO,
    ProcessCategoryUpdateDTO,
    ProcessCategoryVO,
    ProcessOperationLogVO,
  } from '/@/api/business/process/operation/operation-model';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import DataChangeLog from '/@/components/support/data-change-log/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import DepartmentTreeSelect from '/@/components/system/department-tree-select/index.vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useProcessArchiveSave } from '/@/views/business/process/archive-save';
  import { captureSession, isCurrentSession, isStaleSessionError } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';

  defineOptions({ name: 'ProcessCategoryForm' });

  const props = defineProps<{ treeNodes: ProcessCategoryVO[] }>();
  const emit = defineEmits<{ reloadTree: [id?: Id] }>();

  const RESOURCE = 'processCategory';
  const userStore = useUserStore();

  type CategoryEditableField =
    | 'parentId'
    | 'code'
    | 'name'
    | 'sortOrder'
    | 'isSampleIe'
    | 'isSampleAddIe'
    | 'departmentIds'
    | 'itemIds'
    | 'itemCategoryIds'
    | 'remark';

  const SCALAR_FIELDS: CategoryEditableField[] = ['parentId', 'code', 'name', 'sortOrder', 'isSampleIe', 'isSampleAddIe', 'remark'];
  const ARRAY_FIELDS: CategoryEditableField[] = ['departmentIds', 'itemIds', 'itemCategoryIds'];
  const ALL_FIELDS: CategoryEditableField[] = [...SCALAR_FIELDS, ...ARRAY_FIELDS];
  const INT_FIELDS = new Set<CategoryEditableField>(['sortOrder', 'isSampleIe', 'isSampleAddIe']);

  const CHANGE_LABELS: Record<string, string> = {
    parentId: '上级分类',
    code: '编码',
    name: '名称',
    sortOrder: '排序号',
    isSampleIe: '是否样衣工序',
    isSampleAddIe: '是否样衣额外工序',
    departmentIds: '关联部门',
    itemIds: '关联款号',
    itemCategoryIds: '关联款号分类',
    remark: '备注',
  };

  interface CategoryDraft {
    parentId?: Id | null;
    code?: string | null;
    name?: string | null;
    sortOrder?: number | null;
    isSampleIe?: number | null;
    isSampleAddIe?: number | null;
    departmentIds?: Id[];
    itemIds?: Id[];
    itemCategoryIds?: Id[];
    remark?: string | null;
  }

  const panelRef = ref<InstanceType<typeof RecordPanel>>();
  const formRef = ref<FormInstance>();
  const open = ref(false);
  const loadingDetail = ref(false);
  const loadFailed = ref(false);
  const saving = ref(false);
  const blocked = ref('');
  const extra = useInlineFields('processCategory');
  const original = ref<ProcessCategoryVO | null>(null);
  const draft = ref<CategoryDraft>({});
  const logPanelOpen = ref(false);

  const deptTouched = ref(false);
  const itemCatTouched = ref(false);
  const itemIdsTouched = ref(false);

  const loadingItems = ref(false);
  const itemOptions = ref<Array<{ value: Id; label: string }>>([]);

  let mounted = true;
  let openSeq = 0;
  let logRequestSeq = 0;
  let itemSearchSeq = 0;

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canCreatePerm = computed(() => userStore.hasPermission('process:category:create'));
  const canUpdatePerm = computed(() => userStore.hasPermission('process:category:update'));
  const canMovePerm = computed(() => userStore.hasPermission('process:category:move'));
  const canQueryLogs = computed(() => userStore.hasPermission('process:operation:logQuery'));
  const canQueryDept = computed(() => userStore.hasPermission('system:department:query'));
  const canQueryProductCategory = computed(() => userStore.hasPermission('product:category:query'));
  const canQueryProductItem = computed(() => userStore.permissionsReady && canQueryItem(userStore));
  watch(() => JSON.stringify([itemStageAccess(userStore), canQueryProductItem.value, userStore.permissionVersion,
    userStore.canViewField('productItem', 'designFlag'), userStore.canViewField('productItem', 'code'), userStore.canViewField('productItem', 'name')]), () => {
    itemSearchSeq++;
    itemOptions.value = [];
    loadingItems.value = false;
    if (itemIdsTouched.value) {
      draft.value.itemIds = dedupeIds(original.value?.itemIds);
      itemIdsTouched.value = false;
    }
  }, { flush: 'sync' });

  const savedId = computed(() => original.value?.id);

  function isWritableField(field: CategoryEditableField): boolean {
    if (original.value && !canUpdatePerm.value) return false;
    if (!original.value && !canCreatePerm.value) return false;
    if (!canView(field) || !canEdit(field)) return false;
    if (field === 'parentId' && original.value && !canMovePerm.value) return false;
    if (field === 'departmentIds' && !canQueryDept.value) return false;
    if (field === 'itemCategoryIds' && !canQueryProductCategory.value) return false;
    if (field === 'itemIds' && !canQueryProductItem.value) return false;
    return true;
  }

  const canSubmit = computed(() => (!!original.value && canUpdatePerm.value && extra.writable.value) || ALL_FIELDS.some((f) => isWritableField(f)));
  const formReadonly = computed(() => !canSubmit.value);

  function isFieldReadonly(field: CategoryEditableField): boolean {
    return formReadonly.value || !isWritableField(field);
  }

  function showNoEditTip(field: CategoryEditableField): boolean {
    return canView(field) && !canEdit(field);
  }

  const isParentDisabled = computed(() => isFieldReadonly('parentId'));
  const isCodeDisabled = computed(() => isFieldReadonly('code'));
  const codeReadonlyTip = computed(() => {
    if (!canView('code')) return '';
    if (!canEdit('code')) return '【无修改权限】';
    return '';
  });

  const codeRules = computed<Rule[]>(() => {
    if (!original.value || isCodeDisabled.value) return [];
    return [{ required: true, whitespace: true, message: '请输入分类编码' }];
  });

  const nameRules = computed<Rule[]>(() => {
    if (isFieldReadonly('name')) return [];
    return [{ required: true, whitespace: true, message: '请输入分类名称' }];
  });

  const panelTitle = computed(() => {
    if (!original.value) return '新建工序分类';
    const title = [canView('code') ? original.value.code : '', canView('name') ? original.value.name : ''].filter(Boolean).join(' · ');
    return title ? `工序分类详情 - ${title}` : '工序分类详情';
  });

  function collectDescendantSet(nodes: ProcessCategoryVO[], targetId: Id, acc: Set<Id>) {
    for (const node of nodes) {
      if (node.id === targetId) {
        const mark = (cur: ProcessCategoryVO) => {
          acc.add(cur.id);
          cur.children?.forEach(mark);
        };
        mark(node);
        return;
      }
      if (node.children?.length) collectDescendantSet(node.children, targetId, acc);
    }
  }

  interface ParentTreeOption {
    value: Id;
    title: string;
    disabled?: boolean;
    children?: ParentTreeOption[];
  }

  const parentTreeOptions = computed<ParentTreeOption[]>(() => {
    const exclude = new Set<Id>();
    if (original.value) collectDescendantSet(props.treeNodes, original.value.id, exclude);
    const convert = (nodes: ProcessCategoryVO[]): ParentTreeOption[] =>
      nodes.map((node) => ({
        value: node.id,
        title: [canView('code') ? node.code : '', canView('name') ? node.name : ''].filter(Boolean).join(' · ') || '未命名分类',
        disabled: exclude.has(node.id),
        children: node.children?.length ? convert(node.children) : undefined,
      }));
    return [{ value: '0', title: '顶级分类' }, ...convert(props.treeNodes)];
  });

  const itemSelectOptions = computed(() => {
    const map = new Map<Id, string>();
    for (const opt of itemOptions.value) map.set(opt.value, opt.label);
    const ids = original.value?.itemIds ?? [];
    const names = original.value?.itemNames ?? [];
    ids.forEach((id, idx) => {
      if (!map.has(id) && draft.value.itemIds?.includes(id)) {
        map.set(id, names[idx] || id);
      }
    });
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  });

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

  function handleDepartmentChange(val: Id | Id[] | undefined) {
    deptTouched.value = true;
    draft.value.departmentIds = dedupeIds(Array.isArray(val) ? val : []);
  }

  function handleItemCategoryChange(val: Id | Id[] | undefined) {
    itemCatTouched.value = true;
    draft.value.itemCategoryIds = dedupeIds(Array.isArray(val) ? val : []);
  }

  function handleItemIdsChange(val: unknown) {
    if (!isWritableField('itemIds') || saving.value) return;
    const ids = dedupeIds(val);
    const current = new Set([...(draft.value.itemIds ?? []), ...itemOptions.value.map(option => option.value)]);
    if (ids.some(id => !current.has(id))) return;
    itemIdsTouched.value = true;
    draft.value.itemIds = ids;
  }

  async function loadItemOptions(keyword?: string) {
    if (!canQueryProductItem.value || !canView('itemIds')) return;
    const seq = ++itemSearchSeq;
    const session = captureSession();
    loadingItems.value = true;
    try {
      const res = await itemApi.page({ pageNum: 1, pageSize: PAGE_SIZE, keyword: keyword?.trim() || undefined });
      if (!mounted || seq !== itemSearchSeq || !isCurrentSession(session)) return;
      const list = Array.isArray(res.data?.list) ? res.data.list : [];
      const canViewItemCode = userStore.canViewField('productItem', 'code');
      const canViewItemName = userStore.canViewField('productItem', 'name');
      itemOptions.value = list.filter(item => canReadItem(userStore, item)).map((item) => {
        const parts = [canViewItemCode ? item.code : '', canViewItemName ? item.name : ''].filter(Boolean);
        return { value: item.id, label: parts.length ? parts.join(' · ') : item.id };
      });
    } catch (error) {
      if (!mounted || seq !== itemSearchSeq || !isCurrentSession(session) || isStaleSessionError(error)) return;
      errorReporter.captureError(error);
    } finally {
      if (mounted && seq === itemSearchSeq) loadingItems.value = false;
    }
  }

  function handleSearchItems(val: string) {
    void loadItemOptions(val);
  }

  function normalizeScalar(field: CategoryEditableField, raw: unknown): unknown {
    if (INT_FIELDS.has(field)) {
      if (raw === null || raw === undefined || raw === '') return null;
      const num = Number(raw);
      return Number.isFinite(num) ? Math.trunc(num) : null;
    }
    if (field === 'parentId') {
      return raw ? String(raw) : '0';
    }
    if (raw === null || raw === undefined) return null;
    const text = String(raw).trim();
    return text === '' ? null : text;
  }

  function sameIds(a?: Id[] | null, b?: Id[] | null): boolean {
    const left = dedupeIds(a);
    const right = dedupeIds(b);
    return left.length === right.length && left.every((id, i) => id === right[i]);
  }

  function isFieldChanged(field: CategoryEditableField): boolean {
    if (!original.value) return true;
    if (field === 'departmentIds' && !deptTouched.value) return false;
    if (field === 'itemCategoryIds' && !itemCatTouched.value) return false;
    if (field === 'itemIds' && !itemIdsTouched.value) return false;
    if (ARRAY_FIELDS.includes(field)) {
      return !sameIds(draft.value[field] as Id[], (original.value as unknown as Record<string, Id[]>)[field]);
    }
    return normalizeScalar(field, draft.value[field]) !== normalizeScalar(field, (original.value as unknown as Record<string, unknown>)[field]);
  }

  const isPanelDirty = computed(() => mainDirty.value || (open.value && extra.dirty.value));
  const mainDirty = computed(() => {
    if (!open.value || loadFailed.value || loadingDetail.value) return false;
    if (!original.value) {
      return Boolean(
        draft.value.code?.trim() ||
          draft.value.name?.trim() ||
          draft.value.remark?.trim() ||
          draft.value.isSampleIe === 1 ||
          draft.value.isSampleAddIe === 1 ||
          (draft.value.departmentIds?.length ?? 0) > 0 ||
          (draft.value.itemIds?.length ?? 0) > 0 ||
          (draft.value.itemCategoryIds?.length ?? 0) > 0
      );
    }
    return ALL_FIELDS.some((f) => isWritableField(f) && isFieldChanged(f));
  });

  function buildCreatePayload(): ProcessCategoryAddDTO {
    const payload: Record<string, unknown> = {};
    for (const field of SCALAR_FIELDS) {
      if (!isWritableField(field)) continue;
      const val = normalizeScalar(field, draft.value[field]);
      if (val !== null && val !== undefined) payload[field] = val;
    }
    for (const field of ARRAY_FIELDS) {
      if (!isWritableField(field)) continue;
      const arr = dedupeIds(draft.value[field]);
      if (arr.length) payload[field] = arr;
    }
    return payload as ProcessCategoryAddDTO;
  }

  function buildUpdatePayload(): { payload: ProcessCategoryUpdateDTO; hasChange: boolean } {
    const base = original.value!;
    const payload: Record<string, unknown> = { id: base.id, version: base.version };
    let hasChange = false;
    for (const field of SCALAR_FIELDS) {
      if (!isWritableField(field)) continue;
      if (isFieldChanged(field)) {
        payload[field] = normalizeScalar(field, draft.value[field]);
        hasChange = true;
      }
    }
    for (const field of ARRAY_FIELDS) {
      if (!isWritableField(field)) continue;
      if (isFieldChanged(field)) {
        payload[field] = dedupeIds(draft.value[field]);
        hasChange = true;
      }
    }
    return { payload: payload as unknown as ProcessCategoryUpdateDTO, hasChange };
  }

  async function showCreate(parentId: Id = '0') {
    if (saving.value) return;
    if (!canCreatePerm.value) {
      message.warning('无工序分类新建权限');
      return;
    }
    if (!canView('name') || !canEdit('name')) {
      message.warning('缺少必填字段「名称」的修改权限，无法新建工序分类');
      return;
    }
    const seq = ++openSeq;
    const session = captureSession();
    savedNotice.value = '';
    blocked.value = '';
    loadFailed.value = false;
    original.value = null;
    deptTouched.value = false;
    itemCatTouched.value = false;
    itemIdsTouched.value = false;
    draft.value = {
      parentId: canView('parentId') && canEdit('parentId') ? parentId : undefined,
      isSampleIe: canView('isSampleIe') && canEdit('isSampleIe') ? 0 : undefined,
      isSampleAddIe: canView('isSampleAddIe') && canEdit('isSampleAddIe') ? 0 : undefined,
      departmentIds: [],
      itemIds: [],
      itemCategoryIds: [],
    };
    open.value = true;
    await extra.load(undefined, undefined);
    if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
    void loadItemOptions();
    await nextTick();
    panelRef.value?.resetChanges?.();
  }

  function hydrateFromDetail(detail: ProcessCategoryVO) {
    deptTouched.value = false;
    itemCatTouched.value = false;
    itemIdsTouched.value = false;
    original.value = detail;
    draft.value = {
      parentId: detail.parentId ?? '0',
      code: detail.code ?? null,
      name: detail.name ?? null,
      sortOrder: detail.sortOrder ?? null,
      isSampleIe: detail.isSampleIe ?? null,
      isSampleAddIe: detail.isSampleAddIe ?? null,
      departmentIds: dedupeIds(detail.departmentIds),
      itemIds: dedupeIds(detail.itemIds),
      itemCategoryIds: dedupeIds(detail.itemCategoryIds),
      remark: detail.remark ?? null,
    };
    void loadItemOptions();
  }

  async function showDetail(id: Id) {
    if (saving.value || !userStore.permissionsReady || !userStore.hasPermission('process:category:query')) return;
    const seq = ++openSeq;
    logRequestSeq += 1;
    const session = captureSession();
    savedNotice.value = '';
    blocked.value = '';
    loadFailed.value = false;
    deptTouched.value = false;
    itemCatTouched.value = false;
    itemIdsTouched.value = false;
    open.value = true;
    loadingDetail.value = true;
    try {
      const res = await processCategoryApi.queryDetail(id);
      if (!mounted || seq !== openSeq || !isCurrentSession(session)) return;
      if (!userStore.hasPermission('process:category:query') || res.data?.id !== id || !Number.isSafeInteger(res.data.version)) {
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
    title: '工序分类',
    permission: 'process:category',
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
      itemSearchSeq++;
      itemOptions.value = [];
      loadingItems.value = false;
    },
    create: () => processCategoryApi.create(extra.attach(buildCreatePayload())),
    buildUpdatePayload,
    update: processCategoryApi.update,
    read: processCategoryApi.queryDetail,
    hydrate: hydrateFromDetail,
    reload: (id) => emit('reloadTree', id),
  });

  async function handleQueryLogs(
    param: Record<string, unknown>
  ): Promise<ResponseModel<PageResultModel<Record<string, unknown>>> | undefined> {
    const targetId = savedId.value;
    if (!targetId || !canQueryLogs.value) return undefined;
    const seq = ++logRequestSeq;
    const session = captureSession();
    const res: ResponseModel<PageResultModel<ProcessOperationLogVO>> = await processCategoryApi.queryLogs(targetId, {
      pageNum: Number(param.pageNum || 1),
      pageSize: Number(param.pageSize || PAGE_SIZE),
      keywords: typeof param.keywords === 'string' && param.keywords ? param.keywords : undefined,
    });
    if (!mounted || seq !== logRequestSeq || savedId.value !== targetId || !isCurrentSession(session)) return undefined;
    return res as unknown as ResponseModel<PageResultModel<Record<string, unknown>>>;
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
    itemSearchSeq += 1;
  });

  defineExpose({ showCreate, showDetail, close, open, saving, draft, handleSave });

  const parentHint = useArchiveOptions({
    source: 'processCategory', label: '上级分类', slot: 'parentCategory', view: 'detail',
    enabled: () => open.value && !loadingDetail.value && !loadFailed.value && !savedNotice.value &&
      userStore.hasPermission('process:category:query') && canView('parentId') && (canView('name') || canView('code')),
    selected: () => draft.value.parentId,
    options: () => treeOptionIds(parentTreeOptions.value),
  });

  const itemHint = useArchiveOptions({
    source: 'productItem', label: '关联款号', slot: 'item', view: 'detail',
    enabled: () => open.value && !loadingDetail.value && !loadFailed.value && !savedNotice.value &&
      userStore.hasPermission('process:category:query') && canView('itemIds') && canQueryProductItem.value &&
      (userStore.canViewField('productItem', 'code') || userStore.canViewField('productItem', 'name')),
    selected: () => draft.value.itemIds,
    names: () => itemSelectOptions.value,
    options: () => itemSelectOptions.value.map((item) => item.value),
  });
</script>

<style scoped lang="less">
  .category-form-body {
    display: flex;
    flex-direction: column;
    gap: var(--record-section-gap, 16px);
  }
  .field-readonly-tip {
    margin: 4px 0 0;
    font-size: 12px;
    line-height: 1.4;
    color: var(--record-danger, #ff4d4f);
  }
  .readonly-relation-text {
    min-height: 32px;
    padding: 4px 11px;
    border: 1px solid var(--di-line, #d9d9d9);
    border-radius: 6px;
    color: var(--di-secondary);
    background: var(--di-canvas, #fafafa);
  }
  .category-form-footer {
    width: 100%;
    display: flex;
    justify-content: flex-start;
  }
</style>
