<!--
  * 工艺说明分类新建与详情编辑面板（5 项开放字段与审计信息）
  *
  * @author lzl
  * @since 2026-12-24
  -->
<template>
  <RecordPanel
    ref="panelRef"
    :dialog-width="640"
    :open="open"
    :draft="trackedDraft"
    :change-labels="CHANGE_LABELS"
    :tracking-ready="open"
    :save-changes="canSubmit && !blocked ? handleSave : undefined"
    :title="panelTitle"
    :dirty="isPanelDirty"
    :busy="saving"
    @close="close"
  >
    <div class="category-form-body">
      <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />

      <a-form v-if="open && !refreshFailed" ref="formRef" :inert="saving || undefined" :model="draft" layout="vertical" :disabled="saving || formReadonly">
        <a-row :gutter="16">
          <a-col v-if="canView('parentId')" :xs="24" :md="12">
            <a-form-item label="上级分类" name="parentId">
              <a-tree-select
                v-model:value="draft.parentId"
                :tree-data="parentTreeOptions"
                @dropdown-visible-change="referenceOpen = $event"
                v-bind="treeScrollProps(parentTreeOptions)"
                :disabled="isParentDisabled || saving"
                tree-default-expand-all
                show-search
                tree-node-filter-prop="title"
                placeholder="不选择则为顶级分类"
                style="width: 100%"
              >
                <template #title="{ title, value }">{{ title }}<ReferenceLabel :detail="parentFields(value)" /></template>
              </a-tree-select>
              <ReferenceValues v-if="draft.parentId && draft.parentId !== '0'" source="productCraftCategory" label="上级分类" :id="draft.parentId" :enabled="canView('parentId')" inline />
              <p v-if="showNoEditTip('parentId')" class="field-readonly-tip">【无修改权限】</p>
            </a-form-item>
          </a-col>

          <a-col v-if="canView('code')" :xs="24" :md="12">
            <a-form-item label="编码" name="code" :rules="codeRules">
              <a-input
                v-model:value="draft.code"
                :disabled="isCodeDisabled || saving"
                :maxlength="50"
                allow-clear
                :placeholder="original ? '请输入分类编码' : '留空由系统自动生成 CF 编号，也可输入旧编码'"
              />
              <p v-if="codeReadonlyTip" class="field-readonly-tip">{{ codeReadonlyTip }}</p>
            </a-form-item>
          </a-col>

          <a-col v-if="canView('name')" :xs="24" :md="12">
            <a-form-item label="名称" name="name" :rules="nameRules">
              <a-input
                v-model:value="draft.name"
                :disabled="isFieldReadonly('name') || saving"
                :maxlength="100"
                allow-clear
                placeholder="请输入分类名称"
              />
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

          <a-col v-if="canView('remark')" :xs="24">
            <a-form-item label="备注" name="remark">
              <a-textarea
                v-model:value="draft.remark"
                :disabled="isFieldReadonly('remark') || saving"
                :maxlength="500"
                :rows="3"
                show-count
                placeholder="请输入备注"
              />
              <p v-if="showNoEditTip('remark')" class="field-readonly-tip">【无修改权限】</p>
            </a-form-item>
          </a-col>
        </a-row>
        <InlineFields :unsaved="isPanelDirty" :disabled="formReadonly || saving || !!blocked" />
      </a-form>

      <ArchiveSummary v-if="open && original && auditFields.length" :fields="auditFields" />
    </div>

    <template #footer="{ close: closePanel }">
      <div class="category-form-footer">
        <a-space>
          <a-button :disabled="saving" @click="closePanel">{{ canSubmit ? '取消' : '关闭' }}</a-button>
          <a-button v-if="canSubmit" type="primary" :loading="saving" :disabled="!!blocked || !extra.ready.value" data-design-button="保存" @click="handleSave">
            保存
          </a-button>
        </a-space>
      </div>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import ReferenceLabel from '/@/components/business/design/reference-label.vue';
  import { useReferenceOptions } from '/@/components/business/design/reference-options';
  import { treeScrollProps } from '/@/utils/tree-select';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
  import type { FormInstance, Rule } from 'ant-design-vue/es/form';
  import { message } from 'ant-design-vue';
  import { productCraftCategoryApi } from '/@/api/business/product/craft/craft-api';
  import type {
    ProductCraftCategoryAddDTO,
    ProductCraftCategoryUpdateDTO,
    ProductCraftCategoryVO,
  } from '/@/api/business/product/craft/craft-model';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { findSavedNode, refreshSaved } from '../../refresh-saved';

  defineOptions({ name: 'ProductCraftCategoryForm' });

  const props = defineProps<{ treeNodes: ProductCraftCategoryVO[] }>();
  const emit = defineEmits<{ reloadTree: [nodes?: ProductCraftCategoryVO[]] }>();

  const RESOURCE = 'productCraftCategory';
  const userStore = useUserStore();

  type CraftCategoryEditableField = 'parentId' | 'code' | 'name' | 'sortOrder' | 'remark';

  const EDITABLE_FIELDS: CraftCategoryEditableField[] = ['parentId', 'code', 'name', 'sortOrder', 'remark'];

  const CHANGE_LABELS: Record<string, string> = {
    parentId: '上级分类',
    code: '编码',
    name: '名称',
    sortOrder: '排序号',
    remark: '备注',
  };

  interface CraftCategoryDraft {
    parentId?: Id | null;
    code?: string | null;
    name?: string | null;
    sortOrder?: number | null;
    remark?: string | null;
  }

  const panelRef = ref<InstanceType<typeof RecordPanel>>();
  const formRef = ref<FormInstance>();
  const open = ref(false);
  const saving = ref(false);
  const blocked = ref('');
  const refreshFailed = ref(false);
  const extra = useInlineFields('productCraftCategory');
  const original = ref<ProductCraftCategoryVO | null>(null);
  const draft = ref<CraftCategoryDraft>({});

  let mounted = true;

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canCreatePerm = computed(() => userStore.hasPermission('product:craftCategory:create'));
  const canUpdatePerm = computed(() => userStore.hasPermission('product:craftCategory:update'));
  const canMovePerm = computed(() => userStore.hasPermission('product:craftCategory:move'));


  function isWritableField(field: CraftCategoryEditableField): boolean {
    if (original.value && !canUpdatePerm.value) return false;
    if (!original.value && !canCreatePerm.value) return false;
    if (!canView(field) || !canEdit(field)) return false;
    if (field === 'parentId' && original.value && !canMovePerm.value) return false;
    return true;
  }

  const canSubmit = computed(() => !refreshFailed.value &&
    ((!!original.value && canUpdatePerm.value && extra.writable.value) || EDITABLE_FIELDS.some((field) => isWritableField(field))));
  const formReadonly = computed(() => !canSubmit.value);

  function isFieldReadonly(field: CraftCategoryEditableField): boolean {
    return formReadonly.value || !isWritableField(field);
  }

  function showNoEditTip(field: CraftCategoryEditableField): boolean {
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
    if (refreshFailed.value) return '工艺说明分类已保存';
    if (!original.value) return '新建工艺说明分类';
    const title = [canView('code') ? original.value.code : '', canView('name') ? original.value.name : ''].filter(Boolean).join(' · ');
    return title ? `工艺说明分类详情 - ${title}` : '工艺说明分类详情';
  });

  function collectDescendantSet(nodes: ProductCraftCategoryVO[], targetId: Id, acc: Set<Id>) {
    for (const node of nodes) {
      if (node.id === targetId) {
        const mark = (cur: ProductCraftCategoryVO) => {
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
    const convert = (nodes: ProductCraftCategoryVO[]): ParentTreeOption[] =>
      nodes.map((node) => ({
        value: node.id,
        title: [canView('code') ? node.code : '', canView('name') ? node.name : ''].filter(Boolean).join(' · ') || '未命名分类',
        disabled: exclude.has(node.id),
        children: node.children?.length ? convert(node.children) : undefined,
      }));
    return [{ value: '0', title: '顶级分类' }, ...convert(props.treeNodes)];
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

  function normalizeFieldValue(field: CraftCategoryEditableField, raw: unknown): unknown {
    if (field === 'sortOrder') {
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

  function isFieldChanged(field: CraftCategoryEditableField): boolean {
    if (!original.value) return true;
    return normalizeFieldValue(field, draft.value[field]) !== normalizeFieldValue(field, original.value[field]);
  }

  const isPanelDirty = computed(() => !refreshFailed.value && (mainDirty.value || (open.value && extra.dirty.value)));
  const mainDirty = computed(() => {
    if (!open.value) return false;
    if (!original.value) {
      return Boolean(draft.value.code?.trim() || draft.value.name?.trim() || draft.value.remark?.trim() || draft.value.sortOrder != null);
    }
    return EDITABLE_FIELDS.some((field) => isWritableField(field) && isFieldChanged(field));
  });

  function buildCreatePayload(): ProductCraftCategoryAddDTO {
    const payload: Record<string, unknown> = {};
    for (const field of EDITABLE_FIELDS) {
      if (!isWritableField(field)) continue;
      const val = normalizeFieldValue(field, draft.value[field]);
      if (val !== null && val !== undefined) payload[field] = val;
    }
    return payload as ProductCraftCategoryAddDTO;
  }

  function buildUpdatePayload(): { payload: ProductCraftCategoryUpdateDTO; hasChange: boolean } {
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
    return { payload: payload as unknown as ProductCraftCategoryUpdateDTO, hasChange };
  }

  let openSeq = 0;
  async function showCreate(parentId: Id = '0') {
    if (saving.value) return;
    if (!canCreatePerm.value) {
      message.warning('无工艺说明分类新建权限');
      return;
    }
    if (!canView('name') || !canEdit('name')) {
      message.warning('缺少必填字段「名称」的修改权限，无法新建工艺说明分类');
      return;
    }
    const seq = ++openSeq;
    blocked.value = '';
    refreshFailed.value = false;
    original.value = null;
    draft.value = {
      parentId: canView('parentId') && canEdit('parentId') ? parentId : undefined,
    };
    open.value = true;
    await extra.load(undefined, undefined);
    await nextTick();
    if (seq === openSeq) panelRef.value?.resetChanges?.();
  }

  async function showEdit(node: ProductCraftCategoryVO) {
    if (saving.value) return;
    const seq = ++openSeq;
    open.value = true;
    await hydrateNode(node);
    await nextTick();
    if (seq === openSeq) panelRef.value?.resetChanges?.();
  }

  async function hydrateNode(node: ProductCraftCategoryVO) {
    blocked.value = '';
    refreshFailed.value = false;
    original.value = node;
    draft.value = {
      parentId: node.parentId ?? '0',
      code: node.code ?? null,
      name: node.name ?? null,
      sortOrder: node.sortOrder ?? null,
      remark: node.remark ?? null,
    };
    await extra.load(node.id, node.version, false, undefined, undefined, saving.value);
  }

  async function handleSave(): Promise<boolean> {
    if (!open.value || !!blocked.value || saving.value || formReadonly.value) return false;
    saving.value = true;
    const session = captureSession();
    const seq = openSeq;
    const current = () => mounted && seq === openSeq && open.value && isCurrentSession(session);
    const canQuery = () => userStore.hasPermission('product:craftCategory:query');
    try {
      if (!extra.validate()) return false;
      const onlyExtra = !!original.value && extra.dirty.value && !mainDirty.value;
      if (!onlyExtra) await formRef.value?.validate();
      if (!current() || formReadonly.value || !canQuery()) return false;
      const restore = panelRef.value?.captureScroll?.();
      const previousVersion = original.value?.version;
      let id = original.value?.id;
      if (!original.value) {
        id = (await productCraftCategoryApi.create(extra.attach(buildCreatePayload())))?.data;
      } else {
        const { payload, hasChange } = buildUpdatePayload();
        if (!hasChange && !extra.dirty.value) {
          message.info('当前没有未保存的修改');
          return true;
        }
        if (hasChange) await productCraftCategoryApi.update(extra.attach(payload));
        else await extra.saveOnly();
      }
      if (!current()) return false;
      message.success(previousVersion === undefined ? '工艺说明分类已创建' : '工艺说明分类已保存');
      let tree: ProductCraftCategoryVO[] | undefined;
      const refreshed = await refreshSaved<ProductCraftCategoryVO>({
        id, previousVersion, current, canQuery, extra, restore,
        panel: panelRef.value,
        read: async (key) => {
          tree = (await productCraftCategoryApi.queryTree()).data;
          return findSavedNode(tree, key);
        },
        apply: hydrateNode,
        unavailable: (reason) => {
          refreshFailed.value = true;
          blocked.value = reason;
          original.value = null;
          draft.value = {};
        },
      });
      if (current()) emit('reloadTree', canQuery() ? tree : undefined);
      return refreshed;
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return false;
      if (error && typeof error === 'object' && 'errorFields' in error) return false;
      errorReporter.captureError(error);
      const { code, msg } = readSaveFailure(error);
      if (!code || code === 30004) {
        blocked.value = '请求结果未知，请刷新核对后再操作';
      } else if (code === 30038 || code === 30002 || code === 30005) {
        blocked.value = msg || '分类数据或权限已发生变化，请关闭窗口后刷新核对';
      }
      return false;
    } finally {
      if (mounted) saving.value = false;
    }
  }

  function close() {
    openSeq++;
    extra.discardLoad();
    open.value = false;
    blocked.value = '';
    refreshFailed.value = false;
    original.value = null;
    draft.value = {};
  }

  onBeforeUnmount(() => {
    mounted = false;
  });

  defineExpose({ showCreate, showEdit, handleSave, close, open, saving, draft });

  const referenceOpen = ref(false);
  const parentFields = useReferenceOptions({
    source: 'productCraftCategory', label: '上级分类',
    rows: () => parentTreeOptions.value,
    enabled: () => referenceOpen.value && open.value && !refreshFailed.value && canView('parentId') && userStore.hasPermission('product:craftCategory:query'),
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
  .category-form-footer {
    width: 100%;
    display: flex;
    justify-content: flex-start;
  }
</style>
