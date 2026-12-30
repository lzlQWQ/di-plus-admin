<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :dialog-width="910"
    :busy="busy"
    :navigation="original && (navigation?.recordKey == null || navigation.recordKey === original.id) ? navigation : undefined"
    :title="title"
    :draft="draft"
    :change-labels="labels"
    :dirty="!savedIssue && dirty"
    :tracking-ready="!savedIssue && !loading"
    :save-changes="editableDraft ? save : undefined"
    @close="close"
  >
    <template v-if="original && historyAllowed" #extra>
      <a-button :disabled="busy" @click="showHistory">变更记录</a-button>
    </template>
    <a-spin :spinning="loading">
      <a-alert v-if="savedIssue" type="warning" show-icon :message="savedIssue" />
      <a-alert v-else-if="failed" type="error" show-icon message="方案加载失败，请关闭后重试" />
      <a-form v-else-if="isOpen && !loading" layout="vertical" :model="draft" class="plan-form" :disabled="busy" @finish="save">
        <a-alert
          v-if="original && view('published') && original.published === true"
          message="已发布的方案只读。如需调整，请从列表复制换版并设置新的生效日期。"
          type="info"
          show-icon
        />
        <a-alert
          v-else-if="editableDraft && draft.kind === 'AQL'"
          message="此档位仅覆盖指定检验水平、质量限和批量范围。其他批量仍按适用的已发布档位或旧版表抽检。"
          type="info"
          show-icon
        />
        <a-alert
          v-else-if="editableDraft"
          message="送检日优先匹配已生效的客户方案，无匹配时使用全公司通用方案。保存草稿后需在列表发布。"
          type="info"
          show-icon
        />
        <a-card v-for="group in groups" :key="group.title" size="small" :title="group.title">
          <a-row :gutter="16">
            <a-col v-for="key in group.keys" :key="key" :xs="24" :sm="key === 'requirement' ? 24 : 12" :md="key === 'requirement' ? 24 : 8">
              <a-form-item :name="key" :data-change-field="key" :required="mandatory(draft.kind).includes(key)">
                <template #label>{{ labels[key] }}<span v-if="editableDraft && !writable(key)" class="no-edit">【无修改权限】</span></template>
                <a-input v-if="key === 'name'" v-model:value="draft.name" :maxlength="80" :disabled="!writable(key)" placeholder="输入方案名称" />
                <EnumSelect v-else-if="key === 'kind'" v-model:value="draft.kind" :options="kindOptions" :disabled="!writable(key)" />
                <a-date-picker
                  v-else-if="key === 'effectiveDate'"
                  v-model:value="draft.effectiveDate"
                  value-format="YYYY-MM-DD"
                  :disabled="!writable(key)"
                  style="width: 100%"
                />
                <template v-else-if="key === 'customerId'">
                  <CommonSelect
                    v-if="writable(key)"
                    v-model:value="draft.customerId"
                    :historical-labels="customerLabels"
                    type="customer"
                    placeholder="留空表示全公司通用"
                    :disabled="busy"
                  />
                  <a-input v-else disabled :value="original?.customerName || '—'" />
                </template>
                <template v-else-if="key === 'brandId'">
                  <CommonSelect
                    v-if="writable(key)"
                    v-model:value="draft.brandId"
                    :historical-labels="brandLabels"
                    type="productBrand"
                    placeholder="留空表示不限品牌"
                    :disabled="busy"
                  />
                  <a-input v-else disabled :value="original?.brandName || '—'" />
                </template>
                <template v-else-if="key === 'categoryId'">
                  <CategoryTreeSelect
                    v-if="writable(key)"
                    v-model:value="draft.categoryId"
                    :historical-label="categoryLabel"
                    placeholder="含下级分类，留空表示不限分类"
                    :disabled="busy"
                  />
                  <a-input v-else disabled :value="original?.categoryName || '—'" />
                </template>
                <template v-else-if="key === 'materialCategoryId'">
                  <CategoryTreeSelect
                    v-if="writable(key)"
                    :key="draft.kind"
                    v-model:value="draft.materialCategoryId"
                    material
                    :archive="draft.kind === 'FABRIC' ? 'materialItem' : 'materialAccessory'"
                    :historical-label="materialLabel"
                    placeholder="留空作为默认分类"
                    :disabled="busy"
                  />
                  <a-input v-else disabled :value="original?.materialCategoryName || '—'" />
                </template>
                <EnumSelect
                  v-else-if="key === 'inspectionMethod'"
                  :value="draft.inspectionMethod ?? undefined"
                  :disabled="!writable(key)"
                  :options="methodOptions.filter((o) => draft.kind === 'ACCESSORY' || o.value !== 'AQL')"
                  @update:value="draft.inspectionMethod = $event"
                />
                <DecimalNumber
                  v-else-if="key === 'minQty' || key === 'maxQty' || key === 'inspectionRate' || key === 'fixedQty'"
                  v-model:value="draft[key]"
                  :min="0"
                  :disabled="!writable(key)"
                  style="width: 100%"
                  :placeholder="
                    key === 'maxQty'
                      ? '留空表示不限上限'
                      : key === 'minQty'
                      ? '留空作为默认批量'
                      : key === 'inspectionRate'
                      ? '例如 10 表示 10%'
                      : '请输入定额'
                  "
                />
                <a-input
                  v-else-if="key === 'flawStandard'"
                  v-model:value="draft.flawStandard"
                  :maxlength="100"
                  :disabled="!writable(key)"
                  placeholder="选填疵点判定标准"
                />
                <a-textarea
                  v-else-if="key === 'requirement'"
                  v-model:value="draft.requirement"
                  :maxlength="500"
                  :rows="3"
                  show-count
                  :disabled="!writable(key)"
                  placeholder="填写验收标准、理化要求等"
                />
                <DecimalNumber
                  v-else-if="key === 'tolerance'"
                  v-model:value="draft.tolerance"
                  :min="0"
                  :disabled="!writable(key)"
                  style="width: 100%"
                  placeholder="最多 6 位小数"
                />
                <EnumSelect
                  v-else-if="key === 'samplingLevel' || key === 'qualityLevel'"
                  :value="draft[key] ?? undefined"
                  :options="key === 'samplingLevel' ? levels : limits"
                  :disabled="!writable(key)"
                  @update:value="draft[key] = $event"
                />
                <a-input-number
                  v-else
                  v-model:value="draft[key]"
                  :disabled="!writable(key)"
                  :min="key === 'firstQty' || key === 'lastQty' ? 2 : key === 'acceptLimit' ? 0 : 1"
                  :max="key === 'acceptLimit' ? 99999998 : 99999999"
                  style="width: 100%"
                />
              </a-form-item>
            </a-col>
          </a-row>
        </a-card>
        <InlineFields :unsaved="dirty" :disabled="!editableDraft || busy" />
        <ArchiveSummary v-if="summary.length" :fields="summary" />
      </a-form>
    </a-spin>
    <template #footer>
      <a-space>
        <a-button :disabled="busy" @click="requestClose">{{ editableDraft ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="editableDraft"
          data-design-button="保存"
          type="primary"
          :loading="saving"
          :disabled="loading || !extra.ready.value"
          @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
  <RecordPanel v-if="original && historyAllowed" :open="logOpen" :dialog-width="550" title="方案变更记录" :dirty="false" @close="hideHistory">
    <a-spin :spinning="logLoading">
      <a-alert v-if="logFailed" type="error" message="变更记录加载失败，请关闭后重试" show-icon />
      <a-empty v-else-if="!logLoading && !logs.length" description="暂无变更记录" />
      <a-list v-else :data-source="logs" size="small">
        <template #renderItem="{ item }"
          ><a-list-item
            ><a-space
              >{{ item.time?.replace('T', ' ') }} <strong>{{ item.action }}</strong></a-space
            ></a-list-item
          ></template
        >
      </a-list>
    </a-spin>
    <template #footer><a-button @click="hideHistory">关闭</a-button></template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { ref, computed, nextTick, onBeforeUnmount } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { qualityPlanApi as api } from '/@/api/business/quality/plan/plan-api';
  import type { PlanFields, QualityPlanVO } from '/@/api/business/quality/plan/plan-model';
  import {
    resource,
    planAccess,
    labels,
    kindOptions,
    methodOptions,
    materialFields,
    levels,
    limits,
    mandatory,
    applies,
    tiers,
    audit,
    display,
    editable,
    changes,
    issue,
    uncertain,
    type Field,
  } from './plan';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ saved: [id?: Id] }>();
  const { can, view, write } = planAccess(useUserStore());
  const historyAllowed = computed(() => can('history') && view('published'));
  const extra = useInlineFields(resource);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const isOpen = ref(false),
    loading = ref(false),
    saving = ref(false),
    savedIssue = ref(''),
    failed = ref(false),
    copying = ref(false);
  const original = ref<QualityPlanVO>(),
    draft = ref<PlanFields>({});
  const customerLabels = ref<Record<Id, string>>({});
  const brandLabels = ref<Record<Id, string>>({});
  const categoryLabel = ref('');
  const materialLabel = ref('');
  const busy = computed(() => loading.value || saving.value);
  const editableDraft = computed(
    () =>
      !failed.value &&
      !loading.value &&
      (original.value
        ? can('update') && view('published') && original.value.published === false && view('kind') && !!original.value.kind
        : can('add'))
  );
  const writable = (key: Field) => editableDraft.value && write(key, !original.value);
  const title = computed(() =>
    loading.value || failed.value
      ? '品质方案'
      : original.value
      ? editableDraft.value
        ? '编辑方案草稿'
        : '方案详情'
      : copying.value
      ? '复制换版'
      : '新建方案'
  );
  const patch = computed(() => changes(draft.value, original.value, writable));
  const dirty = computed(() => editableDraft.value && (!!Object.keys(patch.value).length || extra.dirty.value));
  const groups = computed(() => {
    const schema: { title: string; keys: Field[] }[] = [
      { title: '适用范围', keys: ['name', 'kind', 'effectiveDate', 'customerId', 'brandId', 'categoryId', 'tolerance', 'requirement'] },
      { title: '面辅料抽检建议', keys: [...materialFields] },
      { title: '抽检设置', keys: [...tiers] },
    ];
    return schema
      .map((g) => ({ ...g, keys: g.keys.filter((key) => view(key) && (!original.value || view('kind') ? applies(key, draft.value.kind) : true)) }))
      .filter((g) => g.keys.length);
  });
  const summary = computed(() =>
    original.value ? audit.filter(view).map((key) => ({ key, title: labels[key], text: display(original.value!, key) })) : []
  );
  let sequence = 0;
  const logOpen = ref(false),
    logLoading = ref(false),
    logFailed = ref(false);
  const logs = ref<{ time: string; action: string }[]>([]);
  let logSequence = 0;
  function hideHistory() {
    ++logSequence;
    logOpen.value = false;
    logs.value = [];
  }
  async function showHistory() {
    if (!original.value || !historyAllowed.value || busy.value || logOpen.value) return;
    const token = ++logSequence,
      session = captureSession();
    logOpen.value = true;
    logLoading.value = true;
    logFailed.value = false;
    try {
      const { data } = await api.history(original.value.id);
      if (token === logSequence && isCurrentSession(session) && historyAllowed.value) logs.value = data;
    } catch (error) {
      if (token !== logSequence || !isCurrentSession(session)) return;
      logFailed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (token === logSequence) logLoading.value = false;
    }
  }
  function close() {
    sequence++;
    hideHistory();
    isOpen.value = false;
    draft.value = {};
    original.value = undefined;
    customerLabels.value = {};
    brandLabels.value = {};
    categoryLabel.value = '';
    materialLabel.value = '';
  }
  async function requestClose() {
    if (!isOpen.value) return true;
    if (busy.value) return false;
    return panel.value?.requestClose() ?? false;
  }
  async function fill(row: QualityPlanVO | undefined, adding: boolean, copy: boolean, baseline?: PlanFields, afterSave = false) {
    const source = baseline ? { ...baseline, kind: 'AQL' as const } : row;
    original.value = adding ? undefined : row;
    draft.value = {};
    if (source) {
      for (const key of editable) {
        if (!view(key) || (adding && (!write(key, true) || key === 'effectiveDate'))) continue;
        if (source[key] != null) Object.assign(draft.value, { [key]: source[key] });
      }
    }
    brandLabels.value = view('brandId') && row?.brandId && row.brandName ? { [row.brandId]: row.brandName } : {};
    materialLabel.value = view('materialCategoryId') ? row?.materialCategoryName || '' : '';
    categoryLabel.value = view('categoryId') ? row?.categoryName || '' : '';
    customerLabels.value = view('customerId') && row?.customerId && row.customerName ? { [row.customerId]: row.customerName } : {};
    await extra.load(row?.id, row?.version, copy && !!row, undefined, undefined, afterSave);
  }
  async function showModal(id?: Id, copy = false, baseline?: PlanFields) {
    if (busy.value || isOpen.value || !can('query')) return;
    const adding = !id || copy;
    if (adding && !can('add')) return;
    const seq = ++sequence,
      session = captureSession();
    const valid = () => seq === sequence && isCurrentSession(session);
    savedIssue.value = '';
    failed.value = false;
    copying.value = copy;
    loading.value = true;
    isOpen.value = true;
    try {
      const row = id ? (await api.detail(id)).data : undefined;
      if (!valid()) return;
      if (id && (!row || row.id !== id || row.version == null)) throw new Error('方案版本不可用');
      const source = baseline ? { ...baseline, kind: 'AQL' as const } : row;
      if (adding) {
        const missing = mandatory(source?.kind).filter((key) => !write(key, true));
        if (missing.length) {
          message.warning('缺少必填字段的新增权限，请联系管理员开通「' + missing.map((k) => labels[k]).join('、') + '」');
          close();
          return;
        }
        if (copy && row && (row.kind === 'FABRIC' || row.kind === 'ACCESSORY')) {
          const denied = materialFields.find((key) => !view(key) || (row[key] != null && !write(key, true)));
          if (denied) {
            message.warning('无法保留原' + labels[denied] + '，请检查查看和新增权限');
            close();
            return;
          }
        }
        if (copy && row?.kind === 'FINISHED') {
          for (const key of ['brandId', 'categoryId'] as const) {
            if (!view(key) || (row[key] && !write(key, true))) {
              message.warning('无法保留原' + labels[key] + '，请检查来源、查看和新增权限');
              close();
              return;
            }
          }
        }
        if (copy && row && row.kind !== 'AQL' && (!view('customerId') || (!!row.customerId && !write('customerId', true)))) {
          message.warning('无法保留原适用客户，请检查客户查看和新增权限');
          close();
          return;
        }
      }
      await fill(row, adding, copy, baseline);
      if (!valid()) return;
      loading.value = false;
      await nextTick();
      if (valid()) panel.value?.resetChanges();
    } catch (error) {
      if (!valid()) return;
      failed.value = true;
      errorReporter.captureError(error);
    } finally {
      if (seq === sequence || !isOpen.value) loading.value = false;
    }
  }
  async function save() {
    if (busy.value || !editableDraft.value || !isOpen.value) return false;
    saving.value = true;
    const session = captureSession(),
      seq = sequence;
    try {
      const row = original.value;
      const problem = issue(draft.value, row, view, writable);
      if (problem) {
        message.warning(problem);
        return false;
      }
      if (!extra.validate()) return false;
      const values = patch.value;
      if (copying.value) extra.design.markCopy();
      const config = extra.design.actionConfig();
      const restore = panel.value?.captureScroll?.();
      let id = row?.id;
      if (!row) id = (await api.create(extra.attach(values), config)).data;
      else if (Object.keys(values).length) await api.update(extra.attach({ ...values, id: row.id, version: row.version }), config);
      else if (extra.dirty.value) await extra.saveOnly();
      else {
        message.info('没有需要保存的修改');
        return true;
      }
      const current = () => seq === sequence && isOpen.value && isCurrentSession(session);
      if (!current()) return false;
      message.success('方案草稿已保存');
      try {
        if (!id || !can('query')) throw new Error('无法读取最新记录');
        const record = (await api.detail(id)).data;
        if (!current()) return false;
        if (record?.id !== id || record.version == null || !can('query')) throw new Error('记录已不可用');
        copying.value = false;
        await fill(record, false, false, undefined, true);
        if (!current()) return false;
        if (!extra.ready.value || extra.problem.value) throw new Error('扩展资料不可用');
        await nextTick();
        if (!current()) return false;
        panel.value?.resetChanges?.();
        await restore?.();
        return current();
      } catch {
        if (current()) {
          failed.value = true;
          savedIssue.value = '已保存，暂时无法读取最新记录。请关闭后从列表重新打开。';
          original.value = undefined;
          draft.value = {};
        }
        return false;
      } finally {
        if (current()) emit('saved', id);
      }
    } catch (error) {
      if (seq !== sequence || !isCurrentSession(session)) return false;
      errorReporter.captureError(error);
      if (uncertain(error)) {
        message.warning('保存结果或版本已变化，请刷新核对后再操作');
        failed.value = true;
        savedIssue.value = '保存结果或版本待核对。请关闭后从列表重新打开，确认后再操作。';
        emit('saved');
      }
      return false;
    } finally {
      saving.value = false;
    }
  }
  onBeforeUnmount(() => {
    sequence++;
    logSequence++;
  });
  defineExpose({ showModal, requestClose, isOpen, busy, dirty });
</script>
<style scoped>
  .plan-form {
    display: grid;
    gap: 14px;
    min-width: 0;
  }
  .no-edit {
    color: var(--record-danger, #cf1322);
    font-size: 12px;
  }
  .plan-form :deep(.ant-form-item) {
    margin-bottom: 14px;
  }
</style>
