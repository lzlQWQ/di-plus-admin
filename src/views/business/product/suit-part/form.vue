<!--
  * 套装部位档案新建与详情编辑面板（编码/名称/4语种/备注 + 审计信息与变更记录 Tab）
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
    :save-changes="canSubmit && !blocked ? handleSave : undefined"
    :title="panelTitle"
    :navigation="original ? navigation : undefined"
    :dirty="isPanelDirty"
    :busy="saving || loadingDetail"
    @close="close"
  >
    <template #sections>
      <ArchiveTabBar v-model="activeTab" :tabs="visibleTabs" />
    </template>

    <a-spin :spinning="loadingDetail">
      <div v-show="activeTab === TAB_BASIC" class="suit-part-form-body">
        <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
        <a-alert v-if="loadFailed" type="error" show-icon message="套装部位档案详情加载失败，请关闭重试或刷新列表" />

        <a-form
          v-if="open && !loadFailed && !refreshFailed"
          ref="formRef"
          :model="draft"
          layout="vertical"
          :disabled="saving || formReadonly"
          :inert="saving || undefined"
        >
          <div class="form-section-card">
            <div class="form-section-title">基础信息</div>
            <a-row :gutter="16">
              <a-col v-if="canView('code')" :xs="24" :md="12">
                <a-form-item label="编码" name="code" :rules="codeRules">
                  <a-input
                    v-model:value="draft.code"
                    :disabled="isCodeDisabled || saving"
                    :maxlength="50"
                    allow-clear
                    :placeholder="original ? '请输入套装部位编码' : '留空由系统自动生成 SP 编号，也可输入旧编码'"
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
                    placeholder="请输入套装部位名称"
                  />
                  <p v-if="showNoEditTip('name')" class="field-readonly-tip">【无修改权限】</p>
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
          </div>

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
          <InlineFields :unsaved="isPanelDirty" v-if="!loadingDetail && !loadFailed && !refreshFailed" :disabled="formReadonly || saving || !!blocked" />
        </a-form>

        <ArchiveSummary v-if="open && !loadFailed && original && auditFields.length" :fields="auditFields" />
      </div>

      <div v-if="activeTab === TAB_LOGS && savedId && canQueryLogs" class="suit-part-log-body">
        <DataChangeLog
          :key="savedId"
          :target-data-id="savedId"
          :business-type="DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM.PRODUCT_SUIT_PART.value"
          :query-page="handleQueryLogs"
        />
      </div>
    </a-spin>

    <template #footer="{ close: closePanel }">
      <div class="suit-part-form-footer">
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
</template>

<script setup lang="ts">
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import type { FormInstance, Rule } from 'ant-design-vue/es/form';
  import { message } from 'ant-design-vue';
  import type { PageResultModel } from '/@/api/base-model/page-result-model';
  import type { ResponseModel } from '/@/api/base-model/response-model';
  import { productSuitPartApi } from '/@/api/business/product/suit-part/suit-part-api';
  import type {
    ProductSuitPartAddDTO,
    ProductSuitPartLogVO,
    ProductSuitPartUpdateDTO,
    ProductSuitPartVO,
  } from '/@/api/business/product/suit-part/suit-part-model';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import ArchiveTabBar from '/@/components/business/archive-tab-bar.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import DataChangeLog from '/@/components/support/data-change-log/index.vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM } from '/@/constants/support/data-change-log-const';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import type { Id } from '/@/types/id';
  import { refreshSaved } from '../refresh-saved';

  defineOptions({ name: 'ProductSuitPartForm' });

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();

  const RESOURCE = 'productSuitPart';
  const TAB_BASIC = '基本信息';
  const TAB_LOGS = '变更记录';
  const userStore = useUserStore();

  type SuitPartEditableField = 'code' | 'name' | 'nameEn' | 'nameTw' | 'nameVi' | 'nameJa' | 'remark';

  const EDITABLE_FIELDS: SuitPartEditableField[] = ['code', 'name', 'nameEn', 'nameTw', 'nameVi', 'nameJa', 'remark'];

  const CHANGE_LABELS: Record<string, string> = {
    code: '编码',
    name: '名称',
    nameEn: '英文名称',
    nameTw: '繁体名称',
    nameVi: '越南名称',
    nameJa: '日本名称',
    remark: '备注',
  };

  interface SuitPartFormDraft {
    code?: string | null;
    name?: string | null;
    nameEn?: string | null;
    nameTw?: string | null;
    nameVi?: string | null;
    nameJa?: string | null;
    remark?: string | null;
  }

  const panelRef = ref<InstanceType<typeof RecordPanel>>();
  const formRef = ref<FormInstance>();
  const open = ref(false);
  const loadingDetail = ref(false);
  const loadFailed = ref(false);
  const saving = ref(false);
  const blocked = ref('');
  const refreshFailed = ref(false);
  const extra = useInlineFields('productSuitPart');
  const original = ref<ProductSuitPartVO | null>(null);
  const draft = ref<SuitPartFormDraft>({});
  const activeTab = ref(TAB_BASIC);

  let mounted = true;
  let openSeq = 0;
  let logRequestSeq = 0;

  const canView = (field: string) => userStore.canViewField(RESOURCE, field);
  const canEdit = (field: string) => userStore.canEditField(RESOURCE, field);

  const canCreatePerm = computed(() => userStore.hasPermission('product:suitPart:create'));
  const canUpdatePerm = computed(() => userStore.hasPermission('product:suitPart:update'));
  const canQueryLogs = computed(() => userStore.hasPermission('product:suitPart:logQuery'));

  const savedId = computed(() => original.value?.id);
  const hasVisibleIntlField = computed(() => ['nameEn', 'nameTw', 'nameVi', 'nameJa'].some((f) => canView(f)));

  const visibleTabs = computed(() => {
    const tabs = [TAB_BASIC];
    if (savedId.value && canQueryLogs.value) tabs.push(TAB_LOGS);
    return tabs;
  });

  watch(visibleTabs, (tabs) => {
    if (!tabs.includes(activeTab.value)) activeTab.value = TAB_BASIC;
  });

  function isWritableField(field: SuitPartEditableField): boolean {
    if (original.value && !canUpdatePerm.value) return false;
    if (!original.value && !canCreatePerm.value) return false;
    if (!canView(field) || !canEdit(field)) return false;
    return true;
  }

  const canSubmit = computed(() => !refreshFailed.value &&
    ((!!original.value && canUpdatePerm.value && extra.writable.value) || EDITABLE_FIELDS.some((field) => isWritableField(field))));
  const formReadonly = computed(() => !canSubmit.value);

  function isFieldReadonly(field: SuitPartEditableField): boolean {
    return formReadonly.value || !isWritableField(field);
  }

  function showNoEditTip(field: SuitPartEditableField): boolean {
    return canView(field) && !canEdit(field);
  }

  const isCodeDisabled = computed(() => isFieldReadonly('code'));
  const codeReadonlyTip = computed(() => {
    if (!canView('code')) return '';
    if (!canEdit('code')) return '【无修改权限】';
    return '';
  });

  const codeRules = computed<Rule[]>(() => {
    if (!original.value || isCodeDisabled.value) return [];
    return [{ required: true, whitespace: true, message: '请输入套装部位编码' }];
  });

  const nameRules = computed<Rule[]>(() => {
    if (isFieldReadonly('name')) return [];
    return [{ required: true, whitespace: true, message: '请输入套装部位名称' }];
  });

  const panelTitle = computed(() => {
    if (refreshFailed.value) return '套装部位档案已保存';
    if (!original.value) return '新建套装部位档案';
    const label = [canView('code') ? original.value.code : '', canView('name') ? original.value.name : ''].filter(Boolean).join(' · ');
    return label ? `套装部位详情 - ${label}` : '套装部位详情';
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

  function normalizeText(raw: unknown): string | null {
    if (raw === null || raw === undefined) return null;
    const text = String(raw).trim();
    return text === '' ? null : text;
  }

  function isFieldChanged(field: SuitPartEditableField): boolean {
    if (!original.value) return true;
    return normalizeText(draft.value[field]) !== normalizeText(original.value[field]);
  }

  function hydrateFromDetail(detail: ProductSuitPartVO) {
    original.value = detail;
    draft.value = {
      code: detail.code ?? null,
      name: detail.name ?? null,
      nameEn: detail.nameEn ?? null,
      nameTw: detail.nameTw ?? null,
      nameVi: detail.nameVi ?? null,
      nameJa: detail.nameJa ?? null,
      remark: detail.remark ?? null,
    };
  }

  function buildCreatePayload(): ProductSuitPartAddDTO {
    const payload: Record<string, unknown> = {};
    for (const field of EDITABLE_FIELDS) {
      if (!isWritableField(field)) continue;
      const val = normalizeText(draft.value[field]);
      if (val !== null) {
        payload[field] = val;
      }
    }
    return payload as ProductSuitPartAddDTO;
  }

  function buildUpdatePayload(): { payload: ProductSuitPartUpdateDTO; hasChange: boolean } {
    const base = original.value!;
    const payload: Record<string, unknown> = { id: base.id, version: base.version };
    let hasChange = false;
    for (const field of EDITABLE_FIELDS) {
      if (!isWritableField(field)) continue;
      if (isFieldChanged(field)) {
        payload[field] = normalizeText(draft.value[field]);
        hasChange = true;
      }
    }
    return { payload: payload as unknown as ProductSuitPartUpdateDTO, hasChange };
  }

  const isPanelDirty = computed(() => !refreshFailed.value && (mainDirty.value || (open.value && extra.dirty.value)));
  const mainDirty = computed(() => {
    if (!open.value || loadFailed.value || loadingDetail.value) return false;
    if (!original.value) {
      return EDITABLE_FIELDS.some((field) => isWritableField(field) && normalizeText(draft.value[field]) !== null);
    }
    return EDITABLE_FIELDS.some((field) => isWritableField(field) && isFieldChanged(field));
  });

  async function showCreate() {
    if (saving.value) return;
    if (!canCreatePerm.value) {
      message.warning('无套装部位档案新建权限');
      return;
    }
    if (!canView('name') || !canEdit('name')) {
      message.warning('缺少必填字段「名称」的修改权限，无法新建套装部位档案');
      return;
    }
    const seq = ++openSeq;
    activeTab.value = TAB_BASIC;
    blocked.value = '';
    refreshFailed.value = false;
    loadFailed.value = false;
    original.value = null;
    draft.value = {};
    open.value = true;
    await extra.load(undefined, undefined);
    await nextTick();
    if (seq === openSeq) panelRef.value?.resetChanges?.();
  }

  async function showDetail(id: Id) {
    if (saving.value) return;
    const seq = ++openSeq;
    logRequestSeq += 1;
    const session = captureSession();
    activeTab.value = TAB_BASIC;
    blocked.value = '';
    refreshFailed.value = false;
    loadFailed.value = false;
    open.value = true;
    loadingDetail.value = true;
    try {
      const res = await productSuitPartApi.queryDetail(id);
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
    if (!open.value || !!blocked.value || saving.value || formReadonly.value || loadingDetail.value || loadFailed.value) return false;
    saving.value = true;
    const session = captureSession();
    const seq = openSeq;
    const current = () => mounted && seq === openSeq && open.value && isCurrentSession(session);
    const canQuery = () => userStore.hasPermission('product:suitPart:query');
    try {
      if (!extra.validate()) {
        activeTab.value = TAB_BASIC;
        return false;
      }
      const onlyExtra = !!original.value && extra.dirty.value && !mainDirty.value;
      if (!onlyExtra) await formRef.value?.validate();
      if (!current() || formReadonly.value || !canQuery()) return false;
      const restore = panelRef.value?.captureScroll?.();
      const previousVersion = original.value?.version;
      let id = original.value?.id;
      if (!original.value) {
        id = (await productSuitPartApi.create(extra.attach(buildCreatePayload())))?.data;
      } else {
        const { payload, hasChange } = buildUpdatePayload();
        if (!hasChange && !extra.dirty.value) {
          message.info('当前没有未保存的修改');
          return true;
        }
        if (hasChange) await productSuitPartApi.update(extra.attach(payload));
        else await extra.saveOnly();
      }
      if (!current()) return false;
      message.success(previousVersion === undefined ? '套装部位档案已创建' : '套装部位档案已保存');
      emit('reloadList', id);
      return await refreshSaved<ProductSuitPartVO>({
        id, previousVersion, current, canQuery, extra, restore,
        panel: panelRef.value,
        read: async (key) => (await productSuitPartApi.queryDetail(key)).data,
        apply: async (detail) => {
          hydrateFromDetail(detail);
          await extra.load(detail.id, detail.version, false, undefined, undefined, true);
        },
        unavailable: (reason) => {
          refreshFailed.value = true;
          blocked.value = reason;
          original.value = null;
          draft.value = {};
        },
      });
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return false;
      if (error && typeof error === 'object' && 'errorFields' in error) {
        activeTab.value = TAB_BASIC;
        return false;
      }
      errorReporter.captureError(error);
      const { code, msg } = readSaveFailure(error);
      if (!code || code === 30004) {
        blocked.value = '请求结果未知，请刷新核对后再操作';
      } else if (code === 30038 || code === 30002 || code === 30005) {
        blocked.value = msg || '套装部位数据或权限已发生变化，请关闭窗口后刷新核对';
      }
      return false;
    } finally {
      if (mounted) saving.value = false;
    }
  }

  async function handleQueryLogs(
    param: Record<string, unknown>
  ): Promise<ResponseModel<PageResultModel<Record<string, unknown>>> | undefined> {
    const targetId = savedId.value;
    if (!targetId || !canQueryLogs.value) return undefined;
    const seq = ++logRequestSeq;
    const session = captureSession();
    const res: ResponseModel<PageResultModel<ProductSuitPartLogVO>> = await productSuitPartApi.queryLogs(targetId, {
      pageNum: Number(param.pageNum || 1),
      pageSize: Number(param.pageSize || PAGE_SIZE),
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
    extra.discardLoad();
    openSeq += 1;
    logRequestSeq += 1;
    open.value = false;
    activeTab.value = TAB_BASIC;
    blocked.value = '';
    refreshFailed.value = false;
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
    activeTab,
    showCreate,
    showDetail,
    handleSave,
    handleQueryLogs,
    requestClose,
    close,
  });
</script>

<style scoped lang="less">
  .suit-part-form-body {
    display: flex;
    flex-direction: column;
    gap: var(--record-section-gap, 16px);
  }
  .suit-part-log-body {
    min-width: 0;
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
  .suit-part-form-footer {
    width: 100%;
    display: flex;
    justify-content: flex-start;
  }
</style>
