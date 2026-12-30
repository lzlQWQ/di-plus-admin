<!--
  往来单位分类新建、编辑与详情侧边面板（加工厂分类与供应商分类按固定身份复用）

  @author lzl
  @since 2026-12-23
-->
<template>
  <RecordPanel
    :dialog-width="720"
    ref="panel"
    :open="open"
    :draft="trackedDraft"
    :change-labels="changeLabels"
    :tracking-ready="open"
    :save-changes="readOnly || blocked ? undefined : save"
    :title="savedLocked ? title + '已保存' : !original.id ? '新建' + title : readOnly ? title + '详情' : '编辑' + title"
    :navigation="original.id ? navigation : undefined"
    :dirty="dirty"
    :busy="saving"
    @close="close"
  >
    <a-alert v-if="blocked" type="warning" :message="blocked" show-icon class="partner-category-alert" />

    <a-form v-if="open && !readOnly" ref="formRef" :model="draft" layout="vertical" :inert="saving || undefined" :disabled="saving">
      <a-row :gutter="20">
        <a-col v-if="view('parentId')" :xs="24" :md="12">
          <a-form-item
            :label="original.id && can('move') && edit('parentId') ? '上级分类（通过「移动」调整）' : '上级分类'"
            name="parentId"
            data-change-field="parentId"
          >
            <a-tree-select
              v-model:value="draft.parentId"
              :tree-data="parentTreeData"
              v-bind="treeScrollProps(parentTreeData)"
              :disabled="!writable('parentId')"
              allow-clear
              show-search
              tree-node-filter-prop="title"
              tree-default-expand-all
              :placeholder="original.id ? '一级分类' : '不选择则为一级分类'"
              style="width: 100%"
              tree-node-label-prop="title"
              @dropdown-visible-change="categoryOpen = $event"
            >
              <template #title="{ value, title }">
                <ArchiveOption :label="title" :extra="categoryText(value)" />
              </template>
            </a-tree-select>
            <ReferenceValues v-if="draft.parentId" :source="resourceCode" label="上级分类" :id="draft.parentId" :enabled="showCategory" />
            <div v-if="!original.id && !edit('parentId')" class="field-readonly-tip">【无修改权限】</div>
          </a-form-item>
        </a-col>

        <a-col v-if="view('code')" :xs="24" :md="12">
          <a-form-item
            label="分类编码"
            name="code"
            data-change-field="code"
            :rules="original.id && writable('code') ? [{ required: true, whitespace: true, message: '请填写分类编码' }] : []"
          >
            <a-input
              v-model:value="draft.code"
              :disabled="!writable('code')"
              :maxlength="64"
              allow-clear
              :placeholder="original.id ? '' : edit('code') ? '留空自动生成，可填写旧编码' : '保存时自动生成'"
            />
            <div v-if="!edit('code')" class="field-readonly-tip">【无修改权限】</div>
          </a-form-item>
        </a-col>

        <a-col v-if="view('name')" :xs="24" :md="12">
          <a-form-item
            label="分类名称"
            name="name"
            data-change-field="name"
            :rules="writable('name') ? [{ required: true, whitespace: true, message: '请填写分类名称' }] : []"
          >
            <a-input v-model:value="draft.name" :disabled="!writable('name')" :maxlength="160" allow-clear placeholder="请输入分类名称" />
            <div v-if="!edit('name')" class="field-readonly-tip">【无修改权限】</div>
          </a-form-item>
        </a-col>

        <a-col v-if="view('sortOrder')" :xs="24" :md="12">
          <a-form-item
            label="同级排序号"
            name="sortOrder"
            data-change-field="sortOrder"
            :rules="original.id && writable('sortOrder') ? [{ required: true, message: '请填写同级排序号' }] : []"
          >
            <a-input-number
              v-model:value="draft.sortOrder"
              :disabled="!writable('sortOrder')"
              :min="0"
              :max="2147483647"
              :precision="0"
              placeholder="默认为 0，越小越靠前"
              style="width: 100%"
            />
            <div v-if="!edit('sortOrder')" class="field-readonly-tip">【无修改权限】</div>
          </a-form-item>
        </a-col>

        <a-col v-if="view('customized')" :xs="24" :md="12">
          <a-form-item label="是否定制" name="customized" data-change-field="customized">
            <BooleanSelect :value="draft.customized ?? undefined" :disabled="!writable('customized')" style="width: 100%" @update:value="draft.customized = $event" />
            <div v-if="!edit('customized')" class="field-readonly-tip">【无修改权限】</div>
          </a-form-item>
        </a-col>
        <a-col v-if="view('industryCode')" :xs="24" :md="12">
          <a-form-item label="行业编码" name="industryCode" data-change-field="industryCode">
            <a-input v-model:value="draft.industryCode" :disabled="!writable('industryCode')" :maxlength="20" allow-clear />
            <div v-if="!edit('industryCode')" class="field-readonly-tip">【无修改权限】</div>
          </a-form-item>
        </a-col>
        <a-col v-if="view('remark')" :xs="24" :md="24">
          <a-form-item label="备注" name="remark" data-change-field="remark">
            <a-textarea v-model:value="draft.remark" :disabled="!writable('remark')" :maxlength="255" :rows="2" show-count />
            <div v-if="!edit('remark')" class="field-readonly-tip">【无修改权限】</div>
          </a-form-item>
        </a-col>
        <a-col v-if="view('erpMappingId')" :xs="24" :md="12">
          <a-form-item label="ERP 分类标识" name="erpMappingId" data-change-field="erpMappingId">
            <a-input
              v-model:value="draft.erpMappingId"
              :disabled="!writable('erpMappingId')"
              :maxlength="50"
              allow-clear
              placeholder="请输入外部 ERP 分类标识"
            />
            <div v-if="!edit('erpMappingId')" class="field-readonly-tip">【无修改权限】</div>
          </a-form-item>
        </a-col>

        <template v-if="useIntl">
          <a-col v-for="item in translationSpecs" :key="item.key" v-show="view(item.key)" :xs="24" :md="12">
            <a-form-item v-if="view(item.key)" :label="item.title" :name="item.key" :data-change-field="item.key">
              <a-input
                v-model:value="draft[item.key]"
                :disabled="!writable(item.key)"
                :maxlength="500"
                allow-clear
                :placeholder="'请输入' + item.title"
              />
              <div v-if="!edit(item.key)" class="field-readonly-tip">【无修改权限】</div>
            </a-form-item>
          </a-col>
        </template>
      </a-row>
    </a-form>

    <InlineFields :unsaved="dirty" v-if="open" :disabled="readOnly || !!blocked || saving" />

    <template v-if="open && original.id">
      <a-descriptions v-if="detailItems.length" :column="1" bordered size="small">
        <a-descriptions-item v-for="item in detailItems" :key="item.key" :label="item.title">
          <span class="partner-category-detail-text">{{ item.text }}</span>
        </a-descriptions-item>
      </a-descriptions>
      <a-empty v-else-if="readOnly && !extra.visible.value.length && extra.ready.value" description="暂无可查看字段" />
    </template>

    <template #footer="{ close: closePanel }">
      <a-space style="margin-right: auto">
        <a-button :disabled="saving" @click="closePanel()">{{ readOnly ? '关闭' : '取消' }}</a-button>
        <a-button v-if="!readOnly" type="primary" :loading="saving" :disabled="!!blocked || !extra.ready.value" data-design-button="保存" @click="save">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import ArchiveOption from '/@/components/business/partner/archive-option.vue';
  import { useCategoryOptions } from '/@/components/business/partner/archive-options';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { treeScrollProps } from '/@/utils/tree-select';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { savedKey, savedRecord, type ArchivePanel } from '../archive/saved-record';
  import { message, type FormInstance } from 'ant-design-vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import type { Id } from '/@/types/id';
  import { useUserStore } from '/@/store/modules/system/user';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { categoryApi } from '/@/api/business/partner/category/category-api';
  import {
    buildCategoryTree,
    formatCategoryLabel,
    getCategoryPermissionPrefix,
    getCategoryResourceCode,
    type PartnerArchiveType,
    type PartnerCategoryAddDTO,
    type PartnerCategoryUpdateDTO,
    type PartnerCategoryVO,
  } from '/@/api/business/partner/category/category-model';

  type EditableFieldKey = 'parentId' | 'code' | 'name' | 'sortOrder' | 'erpMappingId' | 'nameTw' | 'nameEn' | 'nameVi' | 'nameJa' | 'customized' | 'industryCode' | 'remark';
  type CategoryFieldKey = keyof PartnerCategoryVO;

  const props = withDefaults(
    defineProps<{
      archiveType: PartnerArchiveType;
      categories: PartnerCategoryVO[];
      useIntl?: boolean;
      navigation?: RecordNavigation;
    }>(),
    {
      useIntl: false,
      navigation: undefined,
    }
  );

  const emit = defineEmits<{ reloadList: [id?: Id, rows?: PartnerCategoryVO[]] }>();

  const userStore = useUserStore();
  const panel = shallowRef<ArchivePanel>();
  const formRef = ref<FormInstance>();
  const open = ref(false);
  const saving = ref(false);
  const blocked = ref('');
  const savedLocked = ref(false);
  const forceReadOnly = ref(false);
  const original = shallowRef<Partial<PartnerCategoryVO>>({});
  const initial = shallowRef<Partial<PartnerCategoryVO>>({});
  const draft = ref<Partial<PartnerCategoryVO>>({});

  let session = captureSession();
  let epoch = 0;

  const resourceCode = computed(() => getCategoryResourceCode(props.archiveType));
  const extra = useInlineFields(resourceCode.value);
  const permissionPrefix = computed(() => getCategoryPermissionPrefix(props.archiveType));
  const title = computed(() => (props.archiveType === 'factory' ? '加工厂分类' : '供应商分类'));

  const translationSpecs = [
    { key: 'nameTw', title: '繁体中文名' },
    { key: 'nameEn', title: '英文名' },
    { key: 'nameVi', title: '越南语名' },
    { key: 'nameJa', title: '日文名' },
  ] as const;

  const formFieldSpecs = computed<Array<{ key: EditableFieldKey; title: string; createRequired?: boolean; createOnly?: boolean }>>(() => {
    const base: Array<{ key: EditableFieldKey; title: string; createRequired?: boolean; createOnly?: boolean }> = [
      { key: 'parentId', title: '上级分类', createOnly: true },
      { key: 'code', title: '分类编码' },
      { key: 'name', title: '分类名称', createRequired: true },
      { key: 'sortOrder', title: '同级排序号' },
      { key: 'erpMappingId', title: 'ERP 分类标识' },
      { key: 'customized', title: '是否定制' },
      { key: 'industryCode', title: '行业编码' },
      { key: 'remark', title: '备注' },
    ];
    if (props.useIntl) {
      for (const spec of translationSpecs) {
        base.push({ key: spec.key, title: spec.title });
      }
    }
    return base;
  });

  const changeLabels = computed<Record<string, string>>(() =>
    Object.fromEntries(formFieldSpecs.value.map((item) => [item.key, item.title]))
  );

  const can = (action: string) => userStore.hasPermission(`${permissionPrefix.value}:${action}`);
  const view = (field: CategoryFieldKey) => userStore.canViewField(resourceCode.value, field.replace(/ByName$/, 'By'));
  const edit = (field: CategoryFieldKey) => userStore.canEditField(resourceCode.value, field);

  function canChangeField(key: EditableFieldKey): boolean {
    if (!can('query')) return false;
    if (original.value.id) {
      if (!can('update')) return false;
      // 上级变更通过独立移动操作完成。
      if (key === 'parentId') return false;
      return edit(key);
    }
    return can('create') && edit(key);
  }

  const readOnly = computed(
    () => forceReadOnly.value ||
      (!(original.value.id && can('update') && extra.writable.value) && !formFieldSpecs.value.some((spec) => canChangeField(spec.key)))
  );

  const writable = (key: EditableFieldKey) => !readOnly.value && !blocked.value && canChangeField(key);

  const parentTreeData = computed(() =>
    buildCategoryTree(
      props.categories,
      (row) => formatCategoryLabel(row, view('code'), view('name')),
      view('parentId'),
      original.value.id
    )
  );

  const { opened: categoryOpen, allowed: showCategory, describe: categoryText } = useCategoryOptions(
    () => resourceCode.value, () => parentTreeData.value,
    () => open.value && can('query') && view('parentId')
  );

  function normalizeFieldValue(value: unknown): string | number | boolean | null {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length ? trimmed : null;
    }
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : null;
    }
    return null;
  }

  function collectChangedFields(sourceDraft: Partial<PartnerCategoryVO>, baseRecord: Partial<PartnerCategoryVO>): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    for (const spec of formFieldSpecs.value) {
      if (!canChangeField(spec.key)) continue;
      const nextVal = normalizeFieldValue(sourceDraft[spec.key]);
      const baseVal = normalizeFieldValue(baseRecord[spec.key]);
      if (nextVal !== baseVal) {
        result[spec.key] = nextVal;
      }
    }
    return result;
  }

  const trackedDraft = computed(() => (open.value && !readOnly.value ? collectChangedFields(draft.value, initial.value) : {}));
  const dirty = computed(() => !savedLocked.value && (extra.dirty.value || Object.keys(trackedDraft.value).length > 0));

  const readonlyMetaSpecs: Array<{ key: CategoryFieldKey; title: string }> = [
    { key: 'sourceTenantId', title: '来源企业标识' },
    { key: 'sourceId', title: '来源分类标识' },
    { key: 'createByName', title: '创建人' },
    { key: 'createTime', title: '创建时间' },
    { key: 'updateByName', title: '更新人' },
    { key: 'updateTime', title: '更新时间' },
  ];

  const detailItems = computed(() => {
    if (!can('query') || !original.value.id) return [];
    const record = original.value;
    const specs: Array<{ key: CategoryFieldKey; title: string }> = readOnly.value
      ? [...formFieldSpecs.value.map(({ key, title: label }) => ({ key: key as CategoryFieldKey, title: label })), ...readonlyMetaSpecs]
      : readonlyMetaSpecs;
    return specs
      .filter(({ key }) => view(key) && key in record)
      .map(({ key, title: label }) => {
        const raw = record[key];
        let text = '—';
        if (key === 'parentId') {
          if (typeof raw === 'string' && raw) {
            const parent = props.categories.find((item) => item.id === raw);
            text = parent ? formatCategoryLabel(parent, view('code'), view('name')) : raw;
          } else {
            text = '一级分类';
          }
        } else if (typeof raw === 'boolean') {
          text = raw ? '是' : '否';
        } else if (typeof raw === 'number' || (typeof raw === 'string' && raw.length > 0)) {
          text = String(raw);
        }
        return { key, title: label, text };
      });
  });

  function missingCreateFields(): string[] {
    return formFieldSpecs.value.filter((spec) => spec.createRequired && !edit(spec.key)).map((spec) => spec.title);
  }

  function close() {
    epoch += 1;
    open.value = false;
    blocked.value = '';
    savedLocked.value = false;
    forceReadOnly.value = false;
    original.value = {};
    initial.value = {};
    draft.value = {};
  }

  onBeforeUnmount(close);

  watch(() => [props.archiveType, userStore.loginStamp, userStore.permissionVersion] as const, () => {
    if (open.value) close();
  });

  // 权限或登录态变化时即时回收草稿中已失权字段，防止复权后误写回
  watch(
    () => [
      userStore.permissionsReady,
      can('query'),
      can('create'),
      can('update'),
      ...formFieldSpecs.value.map((spec) => edit(spec.key)),
    ],
    () => {
      if (!open.value) return;
      if (!can('query') || (!original.value.id && (!can('create') || missingCreateFields().length > 0))) {
        close();
        return;
      }
      for (const spec of formFieldSpecs.value) {
        if (!canChangeField(spec.key)) {
          Object.assign(draft.value, { [spec.key]: initial.value[spec.key] });
        }
      }
    },
    { flush: 'sync' }
  );

  async function requestClose(): Promise<boolean> {
    if (!open.value) return true;
    return (await panel.value?.requestClose()) === true;
  }

  async function showModal(row?: PartnerCategoryVO, seed: Partial<PartnerCategoryVO> = {}, detailOnly = false): Promise<void> {
    if (saving.value || !can('query')) return;
    if (!row && (detailOnly || !can('create'))) return;
    if (!row) {
      const missing = missingCreateFields();
      if (missing.length) {
        message.warning('缺少必填字段修改权限：' + missing.join('、'));
        return;
      }
    }
    session = captureSession();
    close();
    forceReadOnly.value = detailOnly;
    if (row) {
      original.value = { ...row };
      initial.value = { ...row };
      draft.value = { ...row };
    } else {
      const nextDraft: Partial<PartnerCategoryVO> = {};
      for (const spec of formFieldSpecs.value) {
        if (canChangeField(spec.key) && seed[spec.key] !== undefined) {
          Object.assign(nextDraft, { [spec.key]: seed[spec.key] });
        }
      }
      original.value = {};
      initial.value = { ...nextDraft };
      draft.value = { ...nextDraft };
    }
    open.value = true;
    await extra.load(row?.id, row?.version);
  }

  async function save() {
    if (readOnly.value || blocked.value || !open.value || saving.value || !isCurrentSession(session)) return;
    const requestEpoch = epoch;
    const targetId = original.value.id;
    const targetVersion = original.value.version;
    const type = props.archiveType;
    const current = () => requestEpoch === epoch && type === props.archiveType && isCurrentSession(session) && open.value;
    const restore = panel.value?.captureScroll?.();
    let savedId = targetId;
    let committed = false;

    // 校验前即进入提交锁定状态，消除异步校验窗口期的重复点击风险
    saving.value = true;
    try {
      if (!extra.validate()) return;
      if (!targetId || !extra.dirty.value || Object.keys(trackedDraft.value).length) await formRef.value?.validateFields();
      if (requestEpoch !== epoch || !isCurrentSession(session) || readOnly.value) return;
      if (!can('query') || !can(targetId ? 'update' : 'create') || (!targetId && missingCreateFields().length > 0)) {
        return;
      }

      const delta = collectChangedFields(draft.value, original.value);
      if (targetId) {
        if (targetVersion === undefined) {
          throw new Error('分类缺少版本号，请刷新后再操作');
        }
        if (!Object.keys(delta).length && !extra.dirty.value) {
          message.info('没有需要保存的修改');
          return;
        }
        const payload: PartnerCategoryUpdateDTO = {
          id: targetId,
          version: targetVersion,
          ...delta,
        };
        if (Object.keys(delta).length) await categoryApi.update(props.archiveType, extra.attach(payload));
        else await extra.saveOnly();
      } else {
        const payload: PartnerCategoryAddDTO = { ...delta };
        const res = await categoryApi.create(props.archiveType, extra.attach(payload));
        savedId = res?.data;
      }

      if (!current()) return false;
      committed = true;
      message.success('保存成功');
      if (!savedKey(savedId) || !can('query')) throw new Error('无可用的分类主键或查询权限');
      const { data } = await categoryApi.queryTree(type);
      if (!current()) return false;
      const latest = data?.find((item) => item.id === savedId);
      if (!can('query') || !savedRecord(latest, savedId, targetVersion, !Object.keys(delta).length)) throw new Error('分类详情不可用');
      original.value = { ...latest };
      initial.value = { ...latest };
      draft.value = { ...latest };
      await extra.load(latest.id, latest.version, false, undefined, undefined, true);
      if (!current()) return false;
      if (!extra.ready.value || extra.problem.value) throw new Error('分类扩展资料不可用');
      emit('reloadList', savedId, data);
      await nextTick();
      if (!current()) return false;
      panel.value?.resetChanges?.();
      await restore?.();
      return true;
    } catch (error) {
      if (
        requestEpoch !== epoch ||
        !isCurrentSession(session) ||
        isStaleSessionError(error) ||
        (error && typeof error === 'object' && 'errorFields' in error)
      ) {
        return;
      }
      if (committed) {
        savedLocked.value = true;
        blocked.value = '分类已保存，未能读取最新资料。请关闭窗口并刷新核对。';
        initial.value = { ...draft.value };
        emit('reloadList', savedId);
        await nextTick();
        if (current()) panel.value?.resetChanges?.();
        return false;
      }
      errorReporter.captureError(error);
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) {
        blocked.value = '请求结果未知，请关闭窗口并刷新核对后再操作';
      } else if (code === 30038 || (targetId && (code === 30002 || code === 30005))) {
        blocked.value = '数据或权限已发生变化，请关闭窗口后重新查询核对';
      }
    } finally {
      saving.value = false;
    }
  }

  defineExpose({ showModal, open, dirty, saving, requestClose });
</script>

<style scoped lang="less">
  .partner-category-alert {
    margin-bottom: 12px;
  }

  .field-readonly-tip {
    color: var(--ant-color-error, #ff4d4f);
    font-size: 12px;
    line-height: 1.4;
    margin-top: 4px;
  }

  .partner-category-detail-text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
